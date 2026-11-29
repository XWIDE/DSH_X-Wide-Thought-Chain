// 装载闸：真 import 插件、真跑 apply（桩 ctx），确认照做闸这个工具注册成功且能判
import path from "node:path";
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const CLIENT = path.join("C:", "Users", "Administrator", ".dsh", "profiles", "desktop", "node_modules", "dsh-xwide-annotation", "client.js");
const rec = { tools: [], sections: [], injectErr: [] };

function stubCtx() {
  const base = {
    tools: { register: (d) => { rec.tools.push(d); } },
    systemPrompt: { section: (s) => { rec.sections.push(s); } },
    settings: { register: () => undefined },
    logger: { info() {}, warn() {}, error() {}, debug() {} },
    on: () => undefined,
    effect: () => undefined,
    inject: (names, cb) => { try { cb(stubCtx()); } catch (e) { rec.injectErr.push(String((e && e.message) || e)); } },
  };
  return new Proxy(base, { get: (t, k) => (k in t ? t[k] : () => undefined), has: () => true });
}

let err = "";
let mod = null;
try { mod = await import(pathToFileURL(path.join(ROOT, "index.js")).href); }
catch (e) { err = String((e && e.message) || e); }

const rows = [];
const ok = (cond, msg) => { rows.push((cond ? "✅ " : "❌ ") + msg); return !!cond; };
let good = 0, bad = 0;
const check = (c, m) => { if (ok(c, m)) good++; else bad++; };

check(!err, "import index.js 不抛错" + (err ? "：" + err : ""));
// 判据随需求改（第1次）：v0.1.37 发布，版本号断言钉到 0.1.37（用户原话「本机的版本号还没有更新到最新的」）
check(mod && mod.version === "0.1.37", "版本号 = 0.1.37（实得 " + (mod && mod.version) + "）");
if (mod && mod.apply) {
  let applyErr = "";
  try { mod.apply(stubCtx(), {}); } catch (e) { applyErr = String((e && e.message) || e); }
  check(!applyErr, "apply(桩 ctx) 不抛错" + (applyErr ? "：" + applyErr : ""));
  const t = rec.tools.find((d) => d && d.name === "dsh_xwide_thought_chain_obey");
  check(!!t, "照做闸已注册（工具总数 " + rec.tools.length + "）");
  check(!!rec.sections.find((s) => String(s.name || "").indexOf("obey") >= 0), "照做闸的常驻提示词已注入（section 数 " + rec.sections.length + "）");
  if (t && t.execute) {
    // 判据随需求改（刀3 新增 C5，原话「显示类交付必须断言渲染证据」）：显示类用例必须带晚于改动的截图才许 PASS。
    let r = null, exErr = "";
    const SHOT = path.join(ROOT, "data", "_loadgate_fresh_shot.png");
    try { fs.writeFileSync(SHOT, Buffer.from([0x89, 0x50, 0x4e, 0x47]), "utf8"); } catch { /* 判定器自己会报读不到 */ }
    try { r = await t.execute({ verbatim: "序号方块的字看不清", files: [CLIENT], expect: "#17181A", anchor: "fn:inkSafe", shotFile: SHOT }); }
    catch (e) { exErr = String((e && e.message) || e); }
    check(!exErr, "工具 execute 不抛错" + (exErr ? "：" + exErr : ""));
    check(r && r.verdict === "GATE PASS", "真文件 + fn:inkSafe + 新截图 → GATE PASS（实得 " + (r && r.verdict) + "）");
    let rn = null;
    try { rn = await t.execute({ verbatim: "序号方块的字看不清", files: [CLIENT], expect: "#17181A", anchor: "fn:inkSafe" }); } catch { /* 上面已覆盖 */ }
    check(rn && rn.verdict === "GATE NEED_EVIDENCE", "显示类没给截图 → NEED_EVIDENCE（刀3 C5 新判据，实得 " + (rn && rn.verdict) + "）");
    let r2 = null;
    try { r2 = await t.execute({ verbatim: "序号方块的字看不清", files: [CLIENT], expect: "#17181A", anchor: ".dsh-ann-num", window: 3 }); } catch { /* 上面已覆盖 */ }
    check(r2 && r2.verdict === "GATE FAIL", "同一份文件换到紧锚点 → GATE FAIL（实得 " + (r2 && r2.verdict) + "）");
  }
} else check(false, "没有导出 apply");
check(!rec.injectErr.length, "ctx.inject 回调没有抛错" + (rec.injectErr.length ? "：" + rec.injectErr[0] : ""));

console.log(rows.join("\n"));
console.log("\nPASS=" + good + " FAIL=" + bad + (bad ? "" : " GATE PASS"));
process.exit(bad ? 1 : 0);
