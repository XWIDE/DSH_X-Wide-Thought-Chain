// 硬闸（hardgate）：把「说完成之前必须过照做闸」从 systemPrompt 的一句软提示，变成宿主层面的物理拦截。
//
// 为什么需要它（2026-12-01 用户原话）：
//   「X-Wide 思考链应该是有这种防御性的功能，但它好像没有起作用……升级它，让它变成一个有用的东西」
// 软提示的病：模型可以无视 systemPrompt 直接说「已完成」，一轮就此关掉，没有人复查。
//
// 做法（只用宿主已实证的两个口子，不猜 API）：
//   ① tools/pre-execute —— 用户这一轮带指令动词、或写类工具真的动了文件时，把「本轮有交付」记到盘上（armed）。
//   ② agent/turn-stopping —— 本轮要结束时若 armed 还在、且没有更晚的 GATE PASS，就用 agent.inject()
//      往 next-step 塞一条硬闸通知，宿主因此不会关闭这一轮（源码 loop_index.js：「can steer to keep it open」）。
//   解除条件只有两个：调用 dsh_xwide_thought_chain_obey 拿到 GATE PASS（状态文件 mtime 晚于 armed 时间）；
//   或注入次数达到上限（防死锁，宁可放过也不把会话挂死）。
//
// 安全边界：所有 hook 全程 try/catch，任何异常都当作「不拦」处理（fail-open）——硬闸坏掉只能退回软提示，
// 绝不允许因为本模块抛错把用户的会话卡死。
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { literalsOf, readObeyState, obeyStatePath } from "./gateobey.mjs";

// 判据是「真写了文件」，不再看用户那句话里有没有动词（0.1.40 旧判据见 .bak-20261201-1608）
const WRITE_TOOLS = ["write", "edit", "patch", "apply_patch", "multiedit"];
const MAX_INJECT = 2;
const ARMED_TTL_MS = 30 * 60 * 1000; // 半小时没动静自动作废，防止跨会话残留

function nowStr() { return new Date().toISOString().replace("T", " ").slice(0, 19); }

function mkdirp(d) { try { fs.mkdirSync(d, { recursive: true }); } catch { /* ignore */ } }

function readJsonSafe(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; }
}

function writeJsonSafe(file, obj) {
  try {
    mkdirp(path.dirname(file));
    const tmp = file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), "utf8");
    fs.renameSync(tmp, file);
    return true;
  } catch { return false; }
}

function textOfMessage(m) {
  if (!m || !Array.isArray(m.content)) return "";
  return m.content
    .map((b) => (b && b.type === "text" ? String(b.text || "") : ""))
    .filter(Boolean)
    .join("\n");
}

// 从 deriveMessages() 里找最后一条真正的用户消息（跳过注入的 runtime-context / 审批回执）
export function lastUserText(messages) {
  if (!Array.isArray(messages)) return "";
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!m || m.role !== "user") continue;
    const src = m.source || {};
    const kind = src.kind;
    if (kind === "runtime-context" || kind === "tool-registry" || kind === "user-approval") continue;
    if (src.form) continue; // 带 form 的基本是宿主注入（notice / instructions / snapshot…），不是人打的
    const t = textOfMessage(m).trim();
    if (!t) continue;
    if (isMachinery(t)) continue;
    return t;
  }
  return "";
}

// 宿主和别的插件往会话里塞的「看着像用户话」的东西。
// 本机实测（2026-12-01）：hindsight 提醒以 user 角色整块进来，之前把这一大坨当成了「用户原话」，
// 结果闸认错句子、永远配不上 GATE PASS → 同一笔交付被连拦两次才放行。
const MACHINERY_RE = /^<\s*(hindsight_pages|hindsight_page_refresh|system-reminder|untrusted-memory|acp|bili|local-command)[\s>]/i;
function isMachinery(t) {
  if (t.length > 6000) return true; // 真正的人话很少这么长；注入块动辄上万字
  if (MACHINERY_RE.test(t)) return true;
  if (t.indexOf("【灵枢最近记忆】") === 0) return true;
  if (t.indexOf("[bili]") === 0) return true;
  return false;
}

function sidOf(agent) {
  try {
    const s = agent && agent.session;
    if (!s) return "";
    return String(s.id || s.sessionId || (s.identity && s.identity.id) || "");
  } catch { return ""; }
}

export function createHardGate(opts = {}) {
  const dataDir = String(opts.dataDir || ".");
  const dir = path.join(dataDir, "hardgate");
  const armedFile = path.join(dir, "armed.json");
  const logFile = path.join(dir, "hardgate.log");
  const stateDir = String(opts.stateDir || path.join(dataDir, "gate-obey"));
  const maxInject = Number.isFinite(opts.maxInject) ? Number(opts.maxInject) : MAX_INJECT;
  const enabled = typeof opts.enabled === "function" ? opts.enabled : () => opts.enabled !== false;

  const log = (line) => {
    try {
      mkdirp(dir);
      const t = nowStr() + " " + line;
      fs.appendFileSync(logFile, t + "\n", "utf8");
      try { if (fs.statSync(logFile).size > 512 * 1024) fs.writeFileSync(logFile, t + "\n", "utf8"); } catch { /* ignore */ }
    } catch { /* ignore */ }
  };

  // 记账文件按会话分开（2026-12-01）：原本只有一份 armed.json，两个会话同时干活会互相覆盖——
  // B 会话一句新指令就把 A 会话压着的交付顶掉，A 说了「完成」就没人拦。现在每个 sid 一份，互不干扰。
  const safeSid = (sid) => String(sid || "").replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 80);
  const armedPathOf = (sid) => path.join(dir, "armed" + (sid ? "-" + safeSid(sid) : "") + ".json");
  const readOne = (file) => {
    const a = readJsonSafe(file);
    if (!a || typeof a !== "object") return null;
    if (!a.at || Date.now() - Number(a.at) > ARMED_TTL_MS) return null;
    return a;
  };
  const listArmed = () => {
    try {
      return fs.readdirSync(dir)
        .filter((f) => /^armed.*\.json$/.test(f))
        .map((f) => readOne(path.join(dir, f)))
        .filter(Boolean)
        .sort((x, y) => Number(y.at) - Number(x.at));
    } catch { return []; }
  };
  const readArmed = (sid) => (sid ? readOne(armedPathOf(sid)) : (listArmed()[0] || null));
  const clearArmed = (sid) => {
    try {
      if (sid) { fs.unlinkSync(armedPathOf(sid)); return; }
      for (const f of fs.readdirSync(dir)) if (/^armed.*\.json$/.test(f)) fs.unlinkSync(path.join(dir, f));
    } catch { /* ignore */ }
  };

  // 用户消息缓存（3 秒）：deriveMessages() 会把整个会话折成消息列表，长会话里每条工具调用都折一遍会拖慢响应。
  // 同一会话 3 秒内复用上一次的结果——用户新的一句话只可能在新的一步里出现，3 秒足够覆盖同一批工具调用。
  const ucache = { sid: "", at: 0, text: "" };
  const userTextOf = (agent, sid) => {
    const now = Date.now();
    if (ucache.sid === sid && now - ucache.at < 3000) return ucache.text;
    let messages = [];
    try { messages = agent && agent.session && agent.session.deriveMessages ? agent.session.deriveMessages() : []; } catch { messages = []; }
    const t = lastUserText(messages);
    ucache.sid = sid; ucache.at = now; ucache.text = t;
    return t;
  };

  // ① 记账：这一轮有交付
  const arm = (exec) => {
    const name = String((exec && exec.name) || "");
    const args = (exec && exec.arguments) || {};
    const isWrite = WRITE_TOOLS.indexOf(name) >= 0;
    let file = "";
    if (isWrite) file = String(args.file_path || args.path || args.target || "");
    const agent = exec && exec.agent;
    const sid = sidOf(agent);
    const userText = userTextOf(agent, sid);
    if (!userText) return;
    // 只记「真写过文件」的轮次：纯核对/查看的一轮（用户说「对齐一下」「确认一下」）
    // 不是交付，记上去会把「只问了一句」也当成待结的活，然后被注入拦下
    // （2026-12-01 实证：read-only 轮 ARM write=false → 下一轮末 INJECT n=1）。
    if (!isWrite) return;
    const fp = crypto.createHash("sha1").update(sid + "\u0000" + userText).digest("hex").slice(0, 16);
    const armedFile = armedPathOf(sid);
    const prev = readArmed(sid);
    if (prev && prev.fp === fp) {
      // 同一轮：只追加动过的文件，不重置注入计数
      if (file && (prev.files || []).indexOf(file) < 0) {
        prev.files.push(file);
        writeJsonSafe(armedFile, prev);
      }
      return;
    }
    const expects = literalsOf(userText);
    writeJsonSafe(armedFile, {
      fp, at: Date.now(), ts: nowStr(), sid, inject: 0,
      verbatim: userText.slice(0, 2000),
      expects,
      files: file ? [file] : [],
    });
    log("ARM fp=" + fp + " write=" + isWrite + " expects=" + expects.length + " file=" + file);
  };

  // ② 判断这条交付结没结
  // 只认「这一笔交付自己」的 PASS：gate-obey.json 是 profile 全局一份，别的会话跑出的 PASS
  // 不能放行本会话压着的那笔活（2026-12-01 用户：「要对应每一个对话」）。
  const normv = (s) => String(s || "").replace(/\s+/g, "").slice(0, 240);
  const sameDelivery = (armed, st) => {
    const a = normv(armed.verbatim), b = normv(st.verbatim);
    if (!a && !b) return true;
    if (!a || !b) return false;
    if (a === b) return true;
    if (b.length >= 8 && a.indexOf(b) >= 0) return true; // 模型只把用户那一句原话传进来
    if (a.length >= 8 && b.indexOf(a) >= 0) return true;
    const head = a.slice(0, 24);
    return head.length >= 12 && b.indexOf(head) >= 0; // 前半句一致也算同一笔
  };

  const obeyed = (armed) => {
    const st = readObeyState(stateDir);
    if (!st) return null;
    let mt = 0;
    try { mt = fs.statSync(obeyStatePath(stateDir)).mtimeMs; } catch { return null; }
    if (mt <= Number(armed.at || 0)) return null; // 闸是在用户这轮之前跑的，不算
    if (!sameDelivery(armed, st)) return null; // 别的会话的 PASS，不放行这一笔
    return st;
  };

  const notice = (armed) => {
    const q = String(armed.verbatim || "").replace(/\s+/g, " ").slice(0, 240);
    const ex = (armed.expects || []).join("、");
    const fl = (armed.files || []).slice(0, 6).join("、");
    return [
      "【硬闸·X-Wide】这一轮不许就这么结束：你手上还有一次没结的交付。",
      "用户原话：「" + q + "」",
      ex ? "要落的值：" + ex : "要落的值：这句没写死字面量，至少要在盘上指出你改的那一处（文件+行号）。",
      fl ? "动过的文件：" + fl : "",
      "规则：说「完成／改好了」之前必须调 dsh_xwide_thought_chain_obey(verbatim=用户原话, files=改过的文件, expect=要落的值, anchor=用户指的那一处)，返回 GATE PASS 才算数；GATE FAIL ＝ 先修，GATE NEED_EVIDENCE ＝ 你给的证据不够，补证据再来。",
      "确实做不完就明说「没验到」并列出缺哪一样证据——但不要用「已完成」结束这一轮。",
    ].filter(Boolean).join("\n");
  };

  // agent/turn-stopping 处理器（可被单测直接调用）
  const onTurnStopping = (payload) => {
    if (!enabled()) return;
    const agent = payload && payload.agent;
    const sid = sidOf(agent); // 只认本会话那笔交付：别的会话压着的活不该拦这一轮
    const armed = readArmed(sid);
    if (!armed) return;
    const armedFile = armedPathOf(sid);
    const st = obeyed(armed);
    if (st && String(st.verdict || "").indexOf("GATE PASS") >= 0) {
      clearArmed(sid);
      log("RELEASE fp=" + armed.fp + " sid=" + sid + " by GATE PASS");
      return;
    }
    if (!agent || typeof agent.inject !== "function") {
      clearArmed(sid);
      log("RELEASE fp=" + armed.fp + " sid=" + sid + " agent.inject 不可用（fail-open）");
      return;
    }
    const n = Number(armed.inject || 0);
    if (n >= maxInject) {
      clearArmed(sid);
      log("RELEASE fp=" + armed.fp + " sid=" + sid + " 注入上限 " + maxInject + " 已到（防死锁）");
      return;
    }
    const msg = {
      id: "hardgate-" + crypto.randomUUID(),
      role: "user",
      content: [{ type: "text", text: notice(armed) }],
      source: { kind: "runtime-context", form: "notice", summary: "X-Wide 硬闸：这次交付还没过照做闸" },
    };
    try {
      agent.inject(msg);
    } catch (e) {
      clearArmed(sid);
      log("RELEASE fp=" + armed.fp + " sid=" + sid + " inject 抛错：" + ((e && e.message) || e));
      return;
    }
    armed.inject = n + 1;
    writeJsonSafe(armedFile, armed);
    log("INJECT fp=" + armed.fp + " sid=" + sid + " n=" + armed.inject + (st ? " 当前闸=" + st.verdict : " 闸还没跑"));
  };

  // 扫掉过期记账（每会话一份，不扫会越积越多；过期的本来也不会生效，只是别留垃圾）
  const prune = () => {
    let n = 0;
    try {
      for (const f of fs.readdirSync(dir)) {
        if (!/^armed.*\.json$/.test(f)) continue;
        if (!readOne(path.join(dir, f))) { fs.unlinkSync(path.join(dir, f)); n++; }
      }
    } catch { /* ignore */ }
    return n;
  };

  // 把 hook 挂到宿主 ctx 上（ctx.on 若不存在 = 单测环境，安静跳过）
  const install = (ctx) => {
    if (!ctx || typeof ctx.on !== "function") return false;
    const dropped = prune();
    if (dropped) log("PRUNE " + dropped + " 份过期记账");
    ctx.on("tools/pre-execute", (exec, next) => {
      try { arm(exec); } catch (e) { log("ARM-ERR " + ((e && e.message) || e)); }
      return next();
    });
    ctx.on("agent/turn-stopping", (payload) => {
      try { onTurnStopping(payload); } catch (e) { log("STOP-ERR " + ((e && e.message) || e)); }
    });
    return true;
  };

  return { install, onTurnStopping, arm, readArmed, clearArmed, listArmed, armedPathOf, notice, log, dir, logFile };
}
