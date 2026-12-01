// 照做闸（gate obey）：治「用户指着一处、AI 改了另一处」。
//
// 为什么要有它：用户说「把第 7 项那个方块改成黑色底板」，AI 去改了 inkSafe() 整个
// 判定函数（"更优雅的方案"），然后报「改好了」——用户看到的还是白的。这不是理解
// 偏差，是执行偏差，靠"再写一条规则"治不了，只能靠**比对**：用户要的值有没有落到
// 用户指的那一处。
//
// 判据全部落在改后的盘上文件里，一条都不采信 AI 自述：
//   C1 存在    用户要的值真的出现在盘上了（不是"函数可能算出来"）
//   C2 落点    它落在用户指的锚点作用域内，而不是旁边的共享函数
//   C3 不换方案 用户明说的方案里的字面量必须也在锚点内出现（换方案＝红）
//   C4 产物    源文件里的版本戳必须也出现在运行产物里（防「跑的是旧版」）
//   C5 渲染证据 显示类交付（字色/位置/控件/对齐）必须有截图，且截图时间戳晚于改动落盘（防「拿旧图当验收」）
//
// 纪律：零运行时依赖、源码零绝对路径字面量、顶层函数只吃参数不偷外层作用域。
import fs from "node:fs";
import path from "node:path";

// ── 小工具（全部纯函数，可单测）──────────────────────────────────────────────
function clamp(n, lo, hi) { const v = Number(n); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo; }

function normList(v) {
  const arr = Array.isArray(v) ? v : String(v == null ? "" : v).split(/[,\n;；|]/);
  const out = [];
  for (const x of arr) {
    const s = String(x == null ? "" : x).trim();
    if (s && out.indexOf(s) < 0) out.push(s);
  }
  return out;
}

// 可机检的字面量：颜色、带单位的尺寸、引号里的短值
export function literalsOf(text) {
  const s = String(text || "");
  const out = [];
  const push = (x) => { const v = String(x).trim(); if (v && out.indexOf(v) < 0) out.push(v); };
  for (const m of s.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) push(m[0]);
  for (const m of s.matchAll(/\b\d+(?:\.\d+)?(?:px|vh|vw|%|rem|em|pt)(?![\w])/g)) push(m[0]);
  for (const m of s.matchAll(/[「『"'`]([^」』"'`\n]{1,40})[」』"'`]/g)) {
    const v = m[1].trim();
    // 只认像"值"的引号内容：纯中文长句多半是需求描述，不当字面量
    if (/[#\d]/.test(v) || /^[a-zA-Z0-9_.:#-]{1,40}$/.test(v)) push(v);
  }
  return out;
}

function readText(file) {
  try {
    const st = fs.statSync(file);
    if (st.size > 16 * 1024 * 1024) return { ok: false, why: "文件太大（" + st.size + " B），不做整文件比对" };
    return { ok: true, text: fs.readFileSync(file, "utf8"), bytes: st.size, mtime: st.mtimeMs };
  } catch (e) { return { ok: false, why: "读不到：" + ((e && e.message) || e) }; }
}

function lineStarts(text) {
  const arr = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) arr.push(i + 1);
  return arr;
}
function lineOf(starts, idx) {
  let lo = 0, hi = starts.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= idx) lo = mid; else hi = mid - 1; }
  return lo + 1;
}
function lastLineEnd(starts, text) { return text.length; }

// 跳过字符串字面量：返回结束位置（不含）
function strEnd(text, i) {
  const q = text[i];
  for (let j = i + 1; j < text.length; j++) {
    if (text[j] === "\\") { j++; continue; }
    if (text[j] === q) return j + 1;
  }
  return text.length;
}
// 花括号平衡取函数体：open 必须指向 '{'；跳过字符串与注释，避免被文案里的括号带偏
function braceBody(text, open) {
  if (open < 0 || text[open] !== "{") return null;
  let d = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'" || c === "`") { i = strEnd(text, i) - 1; continue; }
    if (c === "/" && text[i + 1] === "/") { const n = text.indexOf("\n", i); i = n < 0 ? text.length : n; continue; }
    if (c === "/" && text[i + 1] === "*") { const n = text.indexOf("*/", i + 2); i = n < 0 ? text.length : n + 1; continue; }
    if (c === "{") d++;
    else if (c === "}") { d--; if (d === 0) return { from: open, end: i + 1 }; }
  }
  return null;
}
function esc(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

// 锚点 → 作用域。三种写法都接受，命中即算：
//   L1336 / 1336 / 1330-1345  → 行窗口
//   fn:inkSafe                → 函数体
//   .dsh-ann-num / #dshap-list / 任意字面量 → 该处 ±window 行
export function resolveScope(text, anchor, win) {
  const starts = lineStarts(text);
  const a = String(anchor || "").trim();
  if (!a) return { ok: false, why: "没给锚点" };

  const mLine = /^(?:L)?(\d{1,7})(?:\s*-\s*(?:L)?(\d{1,7}))?$/i.exec(a);
  if (mLine) {
    const fromL = Number(mLine[1]);
    const toL = Number(mLine[2] || mLine[1]);
    if (fromL < 1 || toL < fromL) return { ok: false, why: "行号不合法：" + a };
    const from = starts[Math.min(fromL - 1, starts.length - 1)];
    const to = toL < starts.length ? starts[toL] : lastLineEnd(starts, text);
    return { ok: true, kind: "lines " + fromL + "-" + toL, from, to, starts };
  }

  const mFn = /^(?:fn|function)\s*:\s*([A-Za-z_$][\w$]*)$/i.exec(a);
  if (mFn) {
    const name = mFn[1];
    const pats = [
      new RegExp("function\\s+" + esc(name) + "\\s*\\(", "g"),
      new RegExp("(?:var|let|const)\\s+" + esc(name) + "\\s*=\\s*function\\b", "g"),
      new RegExp("(?:var|let|const)\\s+" + esc(name) + "\\s*=\\s*\\(", "g"),
      new RegExp("\\b" + esc(name) + "\\s*\\([^()]{0,300}\\)\\s*\\{", "g"),
    ];
    for (const re of pats) {
      const m = re.exec(text);
      if (!m) continue;
      const open = text.indexOf("{", m.index + m[0].length - 1);
      const b = braceBody(text, open);
      if (b) return { ok: true, kind: "fn:" + name, from: b.from, to: b.end, starts };
    }
    return { ok: false, why: "找不到函数 " + name + "（写成 fn:名字 我按函数体取范围）" };
  }

  // 字面量锚点（选择器 / id / 任意串）：所有出现处各开一个 ±win 行窗口
  const ranges = [];
  let i = text.indexOf(a);
  let n = 0;
  while (i >= 0 && n < 50) {
    const line = lineOf(starts, i);
    const fromL = Math.max(1, line - win);
    const toL = Math.min(starts.length, line + win);
    ranges.push({ from: starts[fromL - 1], to: toL < starts.length ? starts[toL] : text.length });
    n++;
    i = text.indexOf(a, i + a.length);
  }
  if (!ranges.length) return { ok: false, why: "锚点「" + a + "」在文件里一次都没出现（你指的这处不在你改的文件里？）" };
  return { ok: true, kind: "text:" + a + " ±" + win + " 行（命中 " + ranges.length + " 处）", ranges, starts };
}

function inScope(scope, idx) {
  if (scope.ranges) return scope.ranges.some((r) => idx >= r.from && idx < r.to);
  return idx >= scope.from && idx < scope.to;
}

// ── 主闸 ────────────────────────────────────────────────────────────────────
export function gateObey(opts) {
  const o = opts || {};
  const stateDir = String(o.stateDir || "").trim();
  const op = String(o.op || "check").toLowerCase();
  if (op === "status") return statusOf(stateDir);
  if (op === "reset") { clearState(stateDir); return { ok: true, verdict: "RESET", text: "照做闸状态已清空（下一次 check 重新判）。" }; }

  const repo = String(o.repo || "").trim() || process.cwd();
  const verbatim = String(o.verbatim || "").trim();
  const anchor = String(o.anchor || "").trim();
  const plan = String(o.plan || "").trim();
  // 窗口：没给＝25；给了就按 3–400 收。3 行这种紧窗口才抓得住「写进旁边那个共享函数」
  const winNum = Number(o.window);
  const win = Number.isFinite(winNum) && winNum > 0 ? Math.round(Math.min(Math.max(winNum, 3), 400)) : 25;
  const files = normList(o.files).map((f) => (path.isAbsolute(f) ? f : path.resolve(repo, f)));
  let expects = normList(o.expect);
  let derived = false;
  if (!expects.length && verbatim) { expects = literalsOf(verbatim); derived = true; }

  const checks = [];
  const add = (id, title, ok, detail, level) => checks.push({ id, title, ok, detail: detail || "", level: level || (ok ? "ok" : "fail") });

  // 前置：没有可机检的值，这道闸拒绝放行（"黑色底板"这种纯中文方案必须翻成字面量）
  if (!expects.length) {
    add("C0", "可机检的值", false, "用户原话里没有可机检的字面量（比如只说了「改成黑色底板」）。先把它翻成一个具体值再判：颜色写成 #17181A、尺寸写成 55vh 这种。", "need");
    return finish({ ok: false, verdict: "GATE NEED_EVIDENCE", checks, verbatim, expects, anchor, files, stateDir, op, repo });
  }
  add("C0", "可机检的值", true, expects.join(" / ") + (derived ? "（从用户原话里抽的）" : ""));

  if (!files.length) {
    add("C1", "存在性", false, "没给 files＝不知道你改了哪个文件。闸不猜文件。", "need");
    return finish({ ok: false, verdict: "GATE NEED_EVIDENCE", checks, verbatim, expects, anchor, files, stateDir, op, repo });
  }

  // 读盘
  const loaded = files.map((f) => ({ file: f, ...readText(f) }));
  const readFails = loaded.filter((x) => !x.ok);
  if (readFails.length === loaded.length) {
    add("C1", "存在性", false, "一个文件都读不到：" + readFails.map((x) => path.basename(x.file) + "（" + x.why + "）").join("；"), "need");
    return finish({ ok: false, verdict: "GATE NEED_EVIDENCE", checks, verbatim, expects, anchor, files, stateDir, op, repo });
  }

  // C1 存在：每个值都要在盘上真的出现
  const hits = []; // {token, file, idx, line}
  const missing = [];
  for (const tk of expects) {
    let found = 0;
    for (const L of loaded) {
      if (!L.ok) continue;
      const starts = lineStarts(L.text);
      let i = L.text.indexOf(tk);
      let guard = 0;
      while (i >= 0 && guard < 200) {
        hits.push({ token: tk, file: L.file, idx: i, line: lineOf(starts, i) });
        found++; guard++;
        i = L.text.indexOf(tk, i + tk.length);
      }
    }
    if (!found) missing.push(tk);
  }
  add("C1", "存在性", missing.length === 0,
    missing.length ? "要的值盘上没有：" + missing.join(" / ") + "（说了要改，盘上没这个值＝没改）" : expects.map((tk) => tk + " 命中 " + hits.filter((h) => h.token === tk).length + " 处").join("；"));

  // C2 落点：值必须落在锚点作用域里
  let c2ok = true, c2detail = "";
  if (!anchor) {
    c2ok = false; c2detail = "没给 anchor＝不知道该落在哪一处。用户指哪儿就填哪儿（.dsh-ann-num / fn:inkSafe / L1336）。";
    add("C2", "落点", false, c2detail, "need");
  } else {
    const scopeErrors = [];
    const landed = [];
    for (const L of loaded) {
      if (!L.ok) continue;
      const sc = resolveScope(L.text, anchor, win);
      if (!sc.ok) { scopeErrors.push(path.basename(L.file) + "：" + sc.why); continue; }
      for (const tk of expects) {
        const hs = hits.filter((h) => h.token === tk && h.file === L.file);
        const good = hs.filter((h) => inScope(sc, h.idx));
        if (good.length) landed.push(tk + " @ " + path.basename(L.file) + ":" + good[0].line + "（" + sc.kind + "）");
      }
    }
    if (!landed.length) {
      c2ok = false;
      const where = hits.length ? "值现在只出现在：" + hits.slice(0, 6).map((h) => path.basename(h.file) + ":" + h.line).join("、") + "（都在锚点外）" : "值根本不在盘上";
      // 锚点在你交代的文件里一次都没出现 → 不是「改错一处」，是「可能改错文件」，这属于证据不足、不许当通过也不当成定案
      const okFiles = loaded.filter((L) => L.ok).length;
      if (scopeErrors.length && scopeErrors.length >= okFiles && okFiles > 0) {
        c2detail = "锚点在你给的文件里一次都没出现 —— " + scopeErrors[0] + "。要么你改的不是它指的那个文件，要么这一处根本没被碰过。把改对文件再判。";
        add("C2", "落点", false, c2detail, "need");
      } else {
        c2detail = "落在锚点外 —— " + (scopeErrors[0] || where) + "。你说的这处没改，改的是别处。";
        add("C2", "落点", false, c2detail);
      }
    } else {
      add("C2", "落点", true, landed.slice(0, 6).join("；"));
    }
  }

  // C3 不换方案：用户明说的方案字面量，也要落在锚点内
  if (plan) {
    const pl = literalsOf(plan);
    if (!pl.length) {
      add("C3", "不换方案", false, "用户给的方案「" + plan.slice(0, 40) + "」里没有可机检的字面量（颜色/尺寸/关键字）。把方案翻成具体值再传 plan，否则这道闸无法证明你照做了。", "need");
    } else {
      const dead = [];
      for (const tk of pl) {
        const hs = hits.filter((h) => h.token === tk);
        if (!hs.length) { dead.push(tk + "（盘上没有）"); continue; }
        if (anchor) {
          const anyIn = hs.some((h) => {
            const L = loaded.find((x) => x.file === h.file && x.ok);
            if (!L) return false;
            const sc = resolveScope(L.text, anchor, win);
            return sc.ok && inScope(sc, h.idx);
          });
          if (!anyIn) dead.push(tk + "（盘上有，但没落在锚点里）");
        }
      }
      add("C3", "不换方案", dead.length === 0, dead.length ? "用户方案里的值没照做：" + dead.join("；") + " —— 这属于「我有更好的方案」，不是照做。" : "用户方案里的 " + pl.join(" / ") + " 都落在锚点内");
    }
  }

  // C4 产物：源里的版本戳必须也在运行产物里（今天 v1.7.4 vs v1.7.5 就是这个坑）
  const stamp = String(o.stamp || "").trim();
  const liveFile = String(o.liveFile || "").trim();
  if (stamp && liveFile) {
    const live = readText(path.isAbsolute(liveFile) ? liveFile : path.resolve(repo, liveFile));
    if (!live.ok) add("C4", "产物", false, "读不到运行产物：" + live.why, "need");
    else add("C4", "产物", live.text.indexOf(stamp) >= 0,
      live.text.indexOf(stamp) >= 0 ? "运行产物里确有「" + stamp + "」" : "运行产物里没有「" + stamp + "」＝界面跑的还是旧版本（改了源没生效）");
  }

  // C5 渲染证据：显示类交付（改字色/位置/加控件/对齐/看不清）的判据在用户屏幕上，不在我的日志里。
  //   证据＝一张截图，且它的时间戳必须晚于本次被改文件的落盘时间——早于改动＝拿旧图当验收，不算数。
  const DISPLAY_RE = /(颜色|色|字号|字体|位置|对齐|挪|放到|按钮|进度条|图标|看不清|看不见|显示|渲染|样式|宽度|高度|间距|圆角)/;
  const isDisplay = o.display === true || (o.display !== false && (DISPLAY_RE.test(verbatim) || DISPLAY_RE.test(plan)));
  const shotFile = String(o.shotFile || "").trim();
  if (isDisplay) {
    const baseName = (p) => String(p).split(/[\\/]/).pop();
    let newest = 0, newestName = "";
    for (const L of loaded) {
      if (!L.ok) continue;
      try { const t = fs.statSync(L.file).mtimeMs; if (t > newest) { newest = t; newestName = baseName(L.file); } } catch { /* 量不到就算 0 */ }
    }
    if (!shotFile) {
      add("C5", "渲染证据", false, "显示类交付（判据在用户屏幕上），但没给截图。node --check 只证明语法能跑，不证明界面看得见。把用户截图路径传 shotFile 再判。", "need");
    } else {
      const sp = path.isAbsolute(shotFile) ? shotFile : path.resolve(repo, shotFile);
      let st = null; try { st = fs.statSync(sp); } catch { /* 读不到走下面 need */ }
      if (!st) add("C5", "渲染证据", false, "读不到截图：" + sp, "need");
      else if (!newest) add("C5", "渲染证据", true, "截图在（" + baseName(sp) + "）；改动文件时间量不到，只核了存在性");
      else if (st.mtimeMs < newest) add("C5", "渲染证据", false, "这张图（" + new Date(st.mtimeMs).toISOString() + "）早于改动落盘（" + newestName + " " + new Date(newest).toISOString() + "）＝拿旧图当验收，改完没人看过它。", "fail");
      else add("C5", "渲染证据", true, "截图晚于改动：" + baseName(sp) + "（" + new Date(st.mtimeMs).toISOString() + " ≥ " + newestName + " " + new Date(newest).toISOString() + "）");
    }
  }

  const failed = checks.filter((c) => c.level === "fail");
  const need = checks.filter((c) => c.level === "need");
  const verdict = failed.length ? "GATE FAIL" : (need.length ? "GATE NEED_EVIDENCE" : "GATE PASS");
  return finish({ ok: verdict === "GATE PASS", verdict, checks, verbatim, expects, anchor, files, stateDir, op, repo });
}

function finish(r) {
  const okCount = r.checks.filter((c) => c.level === "ok").length;
  const lines = [];
  lines.push("照做闸 · " + r.verdict + "（" + r.checks.length + " 条判据，过 " + okCount + " 条）");
  if (r.verbatim) lines.push("用户原话：" + r.verbatim.slice(0, 160));
  lines.push("");
  for (const c of r.checks) {
    const mark = c.level === "ok" ? "✅" : (c.level === "need" ? "⚠️" : "❌");
    lines.push(mark + " " + c.id + " " + c.title + (c.detail ? "：" + c.detail : ""));
  }
  if (r.verdict !== "GATE PASS") {
    lines.push("");
    lines.push("下一步：照做闸没 PASS ＝ 没交付。先把用户要的值落到用户指的那一处（锚点），再跑一次本闸；不许在这之前说「完成／已改好／修好了」。");
  }
  const text = lines.join("\n");
  if (r.stateDir) {
    try {
      fs.mkdirSync(r.stateDir, { recursive: true });
      fs.writeFileSync(path.join(r.stateDir, "gate-obey.json"), JSON.stringify({
        at: Date.now(),
        ts: new Date().toISOString(), verdict: r.verdict, ok: r.ok,
        checks: r.checks, verbatim: r.verbatim, expects: r.expects, anchor: r.anchor,
        files: r.files, repo: r.repo,
      }, null, 2), "utf8");
    } catch { /* 状态写不进不连累判定 */ }
  }
  return { ok: r.ok, verdict: r.verdict, text, checks: r.checks };
}

export function obeyStatePath(stateDir) { return path.join(String(stateDir || "."), "gate-obey.json"); }

export function readObeyState(stateDir) {
  if (!stateDir) return null;
  try { return JSON.parse(fs.readFileSync(obeyStatePath(stateDir), "utf8")); } catch { return null; }
}

export function clearState(stateDir) {
  if (!stateDir) return;
  try { fs.unlinkSync(obeyStatePath(stateDir)); } catch { /* 没有就算了 */ }
}

function statusOf(stateDir) {
  const s = readObeyState(stateDir);
  if (!s) return { ok: true, verdict: "NONE", text: "照做闸还没跑过（本轮没有受检的交付）。" };
  const lines = ["照做闸当前状态：" + s.verdict, "时间：" + s.ts, "用户原话：" + String(s.verbatim || "").slice(0, 160), "锚点：" + (s.anchor || "(未给)")];
  for (const c of (s.checks || [])) lines.push((c.level === "ok" ? "✅" : (c.level === "need" ? "⚠️" : "❌")) + " " + c.id + " " + c.title + "：" + c.detail);
  if (s.verdict !== "GATE PASS") lines.push("→ 红着：不许宣称完成，先把值落到锚点再跑一次。");
  return { ok: s.verdict === "GATE PASS", verdict: s.verdict, text: lines.join("\n") };
}

// 给 systemPrompt 用的一行（红的时候更狠、并点名差在哪）
// 只认 30 分钟内的红：否则上一场的红会挂进后面每一次新会话的提示词里（2026-12-01 用户：「要对应每一个对话」）。
export function obeyPromptLine(stateDir) {
  const s = readObeyState(stateDir);
  if (!s || s.verdict === "GATE PASS") return "";
  const at = Number(s.at) || Date.parse(String(s.ts || "")) || 0;
  if (!at || Date.now() - at > 30 * 60 * 1000) return "";
  const bad = (s.checks || []).filter((c) => c.level !== "ok").map((c) => c.id + " " + c.title);
  return "🔴 照做闸 RED（" + String(s.verdict || "").replace("GATE ", "") + "）：" + (bad.join("、") || "有判据没过") +
    "。用户原话＝「" + String(s.verbatim || "").slice(0, 60) + "」。在 dsh_xwide_thought_chain_obey 判 PASS 之前，禁止说「完成／已改好／修好了」；先把值落到锚点「" + String(s.anchor || "") + "」。";
}
