// ═══════════════════════════════════════════════════════════════════════════
// configguard.mjs · 引擎配置「唯一合法写口 + 巡检自愈」内核（搬自 _config_guard\*.ps1）
//
// 病例（实测 2026-11-25 晚）：`$new = $raw -replace '"k8v4"', ...` 抛 BadReplaceArgument，
// $new 变 $null，下一条写文件语句照跑 → F:\Strata-0.2.21\strata-ud-q4_k_xl.json 被写成
// 3 字节 → 8080（＝这条聊天自己的后端）掉线约 40 分钟。
//
// 所以这里把「四步分离」做成不可绕的函数：
//   读原文 → 断言（能解析/args 数够）→ 先备份并**读回校验** → 内存里改对象
//   → 落盘前断言（非空＋能解析＋args 数不变＋目标值正确）→ 无 BOM 落盘
//   → 复读校验，不符立刻用刚才那份备份还原。
// 禁 -replace / 字符串拼接改配置内容 —— 这个模块里根本没有那种入口。
//
// 纪律（吃本包自己的药）：零依赖、源码零绝对路径字面量（路径全从设置/参数传入）、
// 任何异常都返回 {ok:false} 不抛错连累宿主。BOM 是硬线：JSON 带 BOM 会让宿主 JSON.parse 炸。
// ═══════════════════════════════════════════════════════════════════════════

import fs from "node:fs";
import path from "node:path";

const MIN_BYTES = 200;
const BOM = [0xef, 0xbb, 0xbf];

function stamp() { return new Date().toISOString().replace("T", " ").slice(0, 19); }

function hasBom(buf) { return buf.length >= 3 && buf[0] === BOM[0] && buf[1] === BOM[1] && buf[2] === BOM[2]; }

function writeBomFree(p, text) {
  fs.writeFileSync(p, text, { encoding: "utf8" }); // Node 的 utf8 本身不带 BOM
}

/** 配置体检：存在 → ≥200B → 无 BOM → 能解析 → .args 是数组且够长 → --kv 合法。 */
export function validateConfig(file, opts = {}) {
  const minArgs = Math.max(1, Number(opts.minArgs) || 5);
  let legal = opts.legalValues;
  if (typeof legal === "string") legal = legal.split(",").map((s) => s.trim()).filter(Boolean);
  if (!Array.isArray(legal)) legal = ["fp16", "int8", "q4_0", "k8v4"];
  let buf;
  try {
    if (!fs.existsSync(file)) return { ok: false, reason: "MISSING", file };
    buf = fs.readFileSync(file);
  } catch (e) {
    return { ok: false, reason: "READ-FAIL:" + (e && e.message), file };
  }
  if (buf.length < MIN_BYTES) return { ok: false, reason: "TINY:" + buf.length, file, bytes: buf.length };
  if (hasBom(buf)) return { ok: false, reason: "BOM", file, bytes: buf.length };
  let obj;
  try {
    obj = JSON.parse(buf.toString("utf8"));
  } catch (e) {
    return { ok: false, reason: "JSON-PARSE:" + (e && e.message), file, bytes: buf.length };
  }
  const args = obj && obj.args;
  if (!Array.isArray(args)) return { ok: false, reason: "NO-ARGS", file, bytes: buf.length };
  if (args.length < minArgs) return { ok: false, reason: "FEW-ARGS:" + args.length, file, bytes: buf.length, argsCount: args.length };
  const i = args.indexOf("--kv");
  const kv = i >= 0 ? String(args[i + 1] ?? "") : "";
  if (kv && legal.length && !legal.includes(kv)) return { ok: false, reason: "KV-ILLEGAL:" + kv, file, bytes: buf.length, argsCount: args.length, kv };
  return { ok: true, file, bytes: buf.length, argsCount: args.length, kv, bom: false, first3: [buf[0], buf[1], buf[2]].join(",") };
}

function makeLogger(logPath, injectLog) {
  return function w(msg) {
    const line = stamp() + "  " + msg;
    try {
      if (logPath) { fs.mkdirSync(path.dirname(logPath), { recursive: true }); fs.appendFileSync(logPath, line + "\n", "utf8"); }
    } catch {}
    if (typeof injectLog === "function") { try { injectLog("configguard: " + msg); } catch {} }
    return line;
  };
}

/**
 * 唯一合法写口：改一个顶层键。
 * @param {string} file           目标配置 JSON
 * @param {string} key            要改的键（支持 "--kv" 这种 args 数组里的开关，也支持 engine_silence_s 这类顶层键）
 * @param {string|number|boolean} value 新值
 * @param {number} minArgs        args 条数下限（默认 5）
 * @param {string|string[]} legalValues --kv 合法值表
 * @param {boolean} dryRun        只算不写
 */
export function safeWrite(file, key, value, opts = {}) {
  const log = makeLogger(opts.logPath, opts.injectLog);
  const minArgs = Math.max(1, Number(opts.minArgs) || 5);
  let legal = opts.legalValues;
  if (typeof legal === "string") legal = legal.split(",").map((s) => s.trim()).filter(Boolean);
  if (!Array.isArray(legal)) legal = ["fp16", "int8", "q4_0", "k8v4"];
  const k = String(key || "").trim();
  if (!file || !k) return { ok: false, text: "缺参数：file=配置文件、key=要改的键。" };

  const pre = validateConfig(file, { minArgs, legalValues: opts.legalValues });
  if (!pre.ok && pre.reason !== "KV-ILLEGAL") return { ok: false, text: "ABORT 改前体检就没过（" + pre.reason + "），一个字都没写。" };

  let obj;
  try { obj = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { return { ok: false, text: "ABORT 读不到/解析失败：" + (e && e.message) }; }
  const argsBefore = Array.isArray(obj.args) ? obj.args.length : -1;
  if (argsBefore < minArgs) return { ok: false, text: "ABORT args 条数 " + argsBefore + " < " + minArgs + "，不像完整配置，没写。" };

  // 先备份，并且**当场读回校验**（契约：备份做完必须读一遍再动手）
  const ts = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const bak = file + ".bak-cg-" + ts.slice(0, 8) + "-" + ts.slice(8);
  try {
    const raw = fs.readFileSync(file);
    writeBomFree(bak, raw.toString("utf8"));
    const back = fs.readFileSync(bak);
    if (back.length !== raw.length || hasBom(back)) {
      return { ok: false, text: "ABORT 备份校验没过（原 " + raw.length + "B / 备份 " + back.length + "B），没动原文件。" };
    }
  } catch (e) {
    return { ok: false, text: "ABORT 备份失败：" + (e && e.message) + "，没动原文件。" };
  }
  log("备份 ok " + bak + " bytes=" + fs.statSync(bak).size + " args=" + argsBefore);

  // 内存里改对象（禁字符串替换）
  const clone = JSON.parse(JSON.stringify(obj));
  const isFlag = k.startsWith("--");
  // args flag 的值必须是字符串（引擎 server.py 对 args 做 ' '.join()，遇到 JSON 数字直接
  // TypeError: sequence item N: expected str instance, float found，8080 起不来——
  // 2026-11-26 病例：--spec-min-p 被本函数写成裸浮点 0.5，iq3_s 崩了一整天）。
  // 只有顶层键（engine_silence_s 这类）才允许转数字。
  let numeric = value;
  if (!isFlag && typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value.trim())) numeric = Number(value);
  if (isFlag) numeric = String(value).trim();
  // 值域闸：--kv 只认引擎认识的四个值，写成别的引擎直接拒启（判据搬自 config-guard.ps1）。
  // 这条必须在落盘之前，不能只靠事后体检 —— 事后体检会把「我刚写坏的」当成「本来就坏的」再复原一遍，
  // 白折腾一轮还看不出是谁干的。
  if (isFlag && k.toLowerCase() === "--kv" && legal.length && !legal.includes(String(numeric))) {
    return { ok: false, text: "ABORT --kv=" + numeric + " 不在合法表里（只认 " + legal.join("/") + "），引擎会拒启，没写。备份在 " + bak };
  }
  if (isFlag) {
    const arr = clone.args;
    const i = arr.indexOf(k);
    if (i >= 0) arr[i + 1] = numeric; else arr.push(k, numeric);
  } else {
    clone[k] = numeric;
  }

  const origTxt = fs.readFileSync(file, "utf8");
  // 沿用原文件缩进（实测 Strata 配置不是 2 空格风格，硬套会把 3502B 重排成 2413B——
  // 语义没变但整份 diff 全红，看不出真正改了哪一行）。
  const m = origTxt.match(/^(\s+)"/m);
  const indent = m ? (m[1].includes("\t") ? "\t" : Math.min(8, Math.max(1, m[1].length))) : 2;
  const newTxt = JSON.stringify(clone, null, indent) + (origTxt.endsWith("\n") ? "\n" : "");
  // 落盘前断言
  let chk;
  try { chk = JSON.parse(newTxt); } catch (e) { return { ok: false, text: "ABORT 新内容解析不过（" + (e && e.message) + "），原文件未动，备份在 " + bak }; }
  if (!Array.isArray(chk.args) || chk.args.length !== argsBefore) {
    return { ok: false, text: "ABORT 新内容 args 条数变了（" + argsBefore + "→" + (chk.args ? chk.args.length : "无") + "），不写。备份在 " + bak };
  }
  const got = isFlag ? chk.args[chk.args.indexOf(k) + 1] : chk[k];
  if (String(got) !== String(numeric)) {
    return { ok: false, text: "ABORT 目标值没写进去（期望 " + numeric + " 实得 " + got + "），不写。备份在 " + bak };
  }
  if (opts.dryRun) return { ok: true, dryRun: true, text: "DRYRUN 通过：将写 " + k + "=" + numeric + "（args=" + argsBefore + "，备份已建 " + bak + "）" };

  try { writeBomFree(file, newTxt); } catch (e) {
    return { ok: false, text: "落盘异常：" + (e && e.message) + " → 尝试用备份还原 " + restoreFile(bak, file, log) };
  }
  const post = validateConfig(file, { minArgs, legalValues: opts.legalValues });
  if (!post.ok || post.argsCount !== argsBefore) {
    const r = restoreFile(bak, file, log);
    return { ok: false, text: "落盘后复读不过（" + (post.reason || "args 变了") + "）→ 已自动还原：" + r };
  }
  const line = "WROTE ok bytes=" + post.bytes + " args=" + post.argsCount + " " + k + "=" + String(numeric) + " BOM=False 回滚=" + bak;
  log(line);
  return { ok: true, text: line, bytes: post.bytes, argsCount: post.argsCount, backup: bak };
}

function restoreFile(bak, file, log) {
  try {
    const raw = fs.readFileSync(bak, "utf8");
    JSON.parse(raw);
    writeBomFree(file, raw);
    log("AUTO-ROLLBACK " + file + " <- " + bak);
    return "已还原（源 " + bak + "）";
  } catch (e) {
    log("ROLLBACK FAILED " + file + " " + (e && e.message));
    return "还原失败：" + (e && e.message);
  }
}

/** 巡检：逐个体检，坏了就从同目录最近的**能通过体检的** .bak-* 复原。 */
export function patrol(files, opts = {}) {
  const log = makeLogger(opts.logPath, opts.injectLog);
  const out = [];
  for (const f of files) {
    const p = String(f || "").trim();
    if (!p) continue;
    const v = validateConfig(p, { minArgs: opts.minArgs, legalValues: opts.legalValues });
    if (v.ok) { out.push("PASS " + p + " bytes=" + v.bytes + " args=" + v.argsCount + " kv=" + (v.kv || "-")); continue; }
    out.push("FAIL " + p + " reason=" + v.reason);
    if (!opts.autoRestore) { out.push("  （autoRestore=false，没动）"); continue; }
    const dir = path.dirname(p);
    const base = path.basename(p);
    let cands = [];
    try { cands = fs.readdirSync(dir).filter((n) => n.startsWith(base + ".bak")).map((n) => path.join(dir, n)).sort().reverse(); } catch {}
    let done = null;
    for (const c of cands.slice(0, 12)) {
      const cv = validateConfig(c, { minArgs: opts.minArgs, legalValues: opts.legalValues });
      if (cv.ok) { done = restoreFile(c, p, log); out.push("  AUTO-ROLLBACK <- " + c + "（" + cv.bytes + "B/" + cv.argsCount + " args）→ " + done); break; }
    }
    if (!done) out.push("  没有一份能通过体检的 .bak-*，需要人工（列了 " + cands.length + " 个候选）");
  }
  const text = out.join("\n");
  if (out.some((l) => l.startsWith("FAIL"))) log("巡检 " + out.filter((l) => l.startsWith("FAIL")).length + " 项异常\n" + text);
  return { ok: !out.some((l) => l.startsWith("FAIL")), text };
}

/** 只读查看：把当前关键值念出来。 */
export function inspect(file, keys = []) {
  const v = validateConfig(file, {});
  if (!v.ok) return { ok: false, text: "体检不过：" + v.reason + "（" + file + "）" };
  let obj; try { obj = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { return { ok: false, text: "解析失败：" + (e && e.message) }; }
  const lines = [file + "  bytes=" + v.bytes + " args=" + v.argsCount + " BOM=False 首3字节=" + v.first3];
  const want = keys.length ? keys : Object.keys(obj).filter((k) => k !== "args");
  for (const k of want) if (k !== "args") lines.push("· " + k + " = " + JSON.stringify(obj[k]));
  const a = obj.args || [];
  for (const f of ["--kv", "--spec", "--spec-min-p", "--ctx-size", "--n-gpu-layers", "--kv-resident"]) {
    const i = a.indexOf(f); if (i >= 0) lines.push("· " + f + " " + a[i + 1]);
  }
  try {
    const baks = fs.readdirSync(path.dirname(file)).filter((n) => n.startsWith(path.basename(file) + ".bak")).sort().reverse().slice(0, 6);
    lines.push("· 可回滚备份 " + baks.length + " 份（最近）：" + baks.join(", "));
  } catch {}
  return { ok: true, text: lines.join("\n") };
}
