// ═══════════════════════════════════════════════════════════════════════════
// DSH_X-Wide-Thought-Chain · dsh-xwide-thought-chain  v0.1.0
//
// 这是什么：把一条排障/交付的思考链固化成插件——
//   ① 冻结事实（已读数 / 未读数两栏） ② 量真形状（探针，不许猜 API）
//   ③ 最小复现 ④ 单变量对照 ⑤ 判定器 ⑥ 交活闸
// 外加零依赖开机自检（安装路径漂移 / 缺件 / 版本一致 / 崩溃日志通道），
// 逐项带说明的微调设置，以及「每个写动作先备份、可一键退回」的退回机制。
//
// 设计纪律（本包自己吃自己的药，自检 C2 会扫这些）：
//   · 运行时**零依赖**：只用 node 内置模块，不依赖任何其他 DSH 插件
//   · 源码里**零绝对路径字面量**：一律 import.meta.url / process.env 派生
//   · 默认不写盘：safety.allowMutate=false 时所有修复只给命令，不执行
//   · 写盘范围只有插件自己的 data\ 目录；profile 配置一律只读
//   · 自检失败绝不抛错阻塞启动（apply 全程 try/catch）
// ═══════════════════════════════════════════════════════════════════════════

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rulesStatus, rulesSnapshot, rulesMarkGood, rulesPublishPublic, rulesRestore, rulesPullPublic, goodList, DEFAULT_FILES, DEFAULT_DIRS, DEFAULT_PUBLIC_FILES, DEFAULT_PUBLIC_DIRS } from "./lib/rules-git.mjs";
import { createWatchdog, readActiveModel } from "./lib/watchdog.mjs";
import { safeWrite, validateConfig, patrol, inspect } from "./lib/configguard.mjs";
import { createVisionWarmer } from "./lib/visionwarm.mjs";
import { startLlmProxy } from "./lib/llmproxy.mjs";
import { diffCheck } from "./lib/diffcheck.mjs";
import { gateObey, readObeyState, obeyPromptLine } from "./lib/gateobey.mjs";
import { createHardGate } from "./lib/hardgate.mjs"; // 硬闸：把「说完成前必须过照做闸」变成宿主层拦截，不再只是提示词
import { loadUser, userLessonLines, readPending, addUser, pruneUser } from "./lib/lessons-user.mjs"; // 刀5：此前是孤儿模块（全插件没人 import），用户经验库＋复盘待办从没进主流程；刀6 补记入口
import { bootCheck } from "./lib/bootcheck.mjs";
import { requestRestart, restartLog, hostExe, autoGet, autoSet, needsRestart, cancelRestart, pendingState } from "./lib/restart.mjs"; // 0.1.41：界面上点一下就重启宿主（改了插件代码必须整进程重启才生效）

export const name = "dsh-xwide-thought-chain";
export const version = "0.1.48";

// 2026-12-03 一次性凭据（用户原话：「钉，加一次性凭据」）。病根：restart-auto 路由本身没闸,
//   任何能 POST 它的东西都能把 on 写成 true,勾一旦为真,后面重启就全"合法"了 —— 上一版的闸
//   只拦"用勾",没拦"造勾"。现在造勾必须先领一个每次开机随机、用过即废的 token：
//   页面加载时领（走浏览器同源会话），AI 从本机发请求拿不到（GUI 对非浏览器调用返 401）。
//   如实写明边界：这挡的是"不经界面的程序化造勾",不是密码学意义上的身份认证 ——
//   真拿到浏览器同源通道的人仍然能领。取消勾选(on=false)永远不需要凭据,那个方向是安全的。
let ARM_TOKEN = "";
const newArmToken = () => {
  ARM_TOKEN = (globalThis.crypto && globalThis.crypto.randomUUID)
    ? globalThis.crypto.randomUUID().replace(/-/g, "")
    : Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  return ARM_TOKEN;
};
newArmToken();

// 包根派生自自身位置（零盘符字面量纪律）。修既有 ReferenceError：watchdog 启动路径读 cordis.patch.yml 用到 PKG，此前从未定义 → 看门狗自 11-16 起每次装载即静默崩。
const PKG = path.dirname(fileURLToPath(import.meta.url));
export const inject = ["tools", "systemPrompt", "settings"];

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 卡片日期（0.1.40）：此前 lib/client.js:414 写死 "2026-11-30"，版本升了它也不动，用户拿它当「是不是新版」的判据会看错。
// 改成读本包 index.js 的落盘时间（本地日期），装载即取——改过包这个值就跟着变。
const BUILD_DATE = (() => {
  try {
    const d = new Date(fs.statSync(fileURLToPath(import.meta.url)).mtimeMs);
    const p = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  } catch { return ""; }
})();
const DATA = path.join(HERE, "data");
const BACKUPS = path.join(DATA, "backups");
const SETTINGS_FILE = path.join(DATA, "settings.json");
// 硬闸实例（0.1.38）：apply() 挂载后留在这里，供工具/状态查看读 armed 与日志
let HARDGATE = null;
// 经验库：这一版从「做错→做对」里蒸出来的规则（随包发布，只读；顶层函数不偷外层 config）
const LESSONS_FILE = path.join(HERE, "lib", "lessons.json");
function readLessons() {
  try {
    const j = JSON.parse(fs.readFileSync(LESSONS_FILE, "utf8"));
    return Array.isArray(j) ? j.filter(x => x && x.rule) : [];
  } catch { return []; }
}
// 环境事实表（2026-11-30）：界面小改开局查这张表——真身路径/陷阱副本/通配覆盖点/死标记/重启要求
const ENVMAP_FILE = path.join(HERE, "lib", "envmap.json");
function screenJudgeLines() {
  const out = ["🖥 细节活·屏幕判据（改字色/位置/加控件/挪位置这类，判定标准在用户屏幕上，不在日志里）："];
  out.push("① 动手前先交前言：从用户截图读出「现在是什么样」+ 写下「我要改成什么样」，改完拿这两句对照下一张图。");
  out.push("② 没有渲染证据（截图/DOM 读数）只许说「代码改了，等你看」，禁说「好了／已完成」。");
  out.push("③ 用户已给过的截图＝数据不是抱怨：先列读数（时间戳、指了哪个元素、变了什么没变），禁再让他确认第二次。");
  let m; try { m = JSON.parse(fs.readFileSync(ENVMAP_FILE, "utf8")); } catch { return out; }
  for (const [k, p] of Object.entries((m && m.panels) || {})) {
    out.push("· " + k + " 真身=" + p.served_file + (p.reload ? "；生效=" + p.reload : ""));
    for (const t of p.traps || []) out.push("   ⚠ 陷阱：" + t.path + " —— " + t.why);
    for (const h of p.override_hazards || []) out.push("   ⚠ 覆盖：" + h.at + " `" + h.key_text + "` —— " + h.effect);
    for (const r of p.render_points || []) if (/死标记|版本戳|inkSafe|自动对比度/.test(r.what)) out.push("   · " + r.what + " @" + r.at);
  }
  for (const g of (m && m.global_rules) || []) out.push("· " + g);
  return out;
}
function lessonLines(n) {
  const all = readLessons();
  const k = Math.max(0, Math.min(all.length, Number(n) || 0));
  return all.slice(0, k).map(x => "· " + x.rule);
}
const JOURNAL = path.join(DATA, "journal.jsonl");
const BOOT_LOG = path.join(DATA, "boot.log");
// 自检专用日志（0.1.40）：selfcheck 的 C3 会真 import + apply 本模块，把 "host: …" 写进正式 boot.log，
// 导致「日志里有 vX」被当成「宿主已装载 vX」（2026-12-01 实证：v0.1.40 那批 host 行全是自检产物，宿主其实还在 0.1.38）。
// 自检进程用 XWIDE_SELFCHECK=1 启动 → 改写 data\boot.selftest.log，正式 boot.log 只留真宿主。
const SELFTEST_LOG = path.join(DATA, "boot.selftest.log");
const bootLogPath = () => (process.env.XWIDE_SELFCHECK === "1" ? SELFTEST_LOG : BOOT_LOG);

// 自带日志通道（本机插件 console.log 进不了 harness.log，实测 5 B 死通道；照样本 dsh-ui-tools 的 ui-tools-host.log 做法）
function logBoot(msg) {
  try { fs.mkdirSync(DATA, { recursive: true }); fs.appendFileSync(bootLogPath(), new Date().toISOString() + " | v" + version + " | " + msg + "\n", "utf8"); } catch { /* 日志坏了不连累功能 */ }
}

// ── 微调设置：每项带说明＋分类（group）＋滑条区间（min/max），界面按分类分块渲染 ──────────────
export const SETTINGS_GROUPS = [
  { id: "ui", zh: "界面显示调节", desc: "不想看见的东西在这里关。关掉＝那条功能真停用（不是只藏起来留个看不见的开关）。改完需完全退出 DSH 再打开才见效。" },
  { id: "chain", zh: "① 思考链本体", desc: "六步链跑哪几步、每步报几条、几次失败算卡住" },
  { id: "selfcheck", zh: "② 开机自检·看守", desc: "升级/改名/换机后的路径漂移与缺件检查" },
  { id: "prompt", zh: "③ 注入与开销", desc: "每轮往 systemPrompt 注入多少字——本插件的开销都在这" },
  { id: "disk", zh: "④ 写入与退回", desc: "记账本、备份份数、以及“只报不自动改”的总开关" },
  { id: "rules", zh: "⑤ 规则库网上备份与发布", desc: "工作区的规则文件（AGENTS.md、词典、笔记、方法目录）→ 私有仓备份，随时可取回；勾了「好状态」并通过脱敏扫描，才允许把方法白名单发到公开仓。只在点按钮时跑 git，零自动同步。" },
  { id: "watchdog", zh: "⑥ 8080 看门狗", desc: "搬自 _strata_watchdog.ps1 的核心逻辑：TCP 真连接探活，连续确认 DOWN 后跑启动器拉起引擎，带冷却+小时上限防重启风暴，重启后复验端口。默认关——开启＝授权插件在引擎崩了时自动重启 8080（会杀当前聊天后端）。" },
  { id: "diffcheck", zh: "⑦ diff+语法检查，减少细细节修改的错误循环", desc: "治「说改了、实际没执行＝白烧算力」：AI 报改完后调本工具——claims 声称项逐个查 git 改动清单（说改了 X、盘上没有＝当场 FAIL），改动的 js/cjs/mjs/json/py 逐个过语法闸，全绿才 GATE PASS。模型说「改完了」不算数，diff+语法绿了才算。只读不改任何文件。" },
  { id: "visionwarm", zh: "⑧ 图像通道预热（治「发两次才回答」）", desc: "引擎冷启动后第一条带图消息要先拉图像编码器上 GPU；显存不够时 GPU 起不来，引擎会静默等满 STRATA_VISION_READY_S（老配置 300 秒）才转 CPU，期间占住唯一槽位 → 界面上就是「发两次才回答」。本项在引擎端口刚恢复、还没人聊天时，先发一张 32×32 测试图把编码器热起来，冷启动的等待发生在后台。同一轮引擎启动只热一次。" },
  { id: "configguard", zh: "⑩ 引擎配置守卫（唯一合法写口＋巡检自愈）", desc: "病例：2026-11-25 一条 -replace 抛错后变量是 $null，下一条语句照跑，把 F:\\Strata-*\\*.json 写成 3 字节，8080（这条聊天的后端）掉线约 40 分钟。本项把「备份→断言→无 BOM 落盘→复读」做成只有一个入口的工具，并定时体检：配置被写坏就自动从最近一份能通过体检的 .bak-* 复原。" },
  { id: "obey", zh: "⑪ 照做闸（治「用户指一处、AI 改另一处」）", desc: "病例 2026-11-29：用户说「按 P0 改，色块数字墨色深」「你改的这点字看不清，要不改成黑色底板」，AI 去改 inkSafe() 整个判定函数（自己的方案），然后报「改好了」，用户看到的还是白的。本项把「用户要的值有没有落到用户指的那一处」做成可机检的判据：C1 值真在盘上／C2 落在锚点作用域里／C3 用户方案里的字面量也落了／C4 运行产物版本戳对得上。全过才 PASS，没过＝本次交付不成立。只读文件，不改任何东西。" },
];
export const SETTINGS_SCHEMA = [
  { key: "chain.steps", type: "string", group: "chain", def: "1,2,3,4,5,6", desc: "六步链启用哪几步（逗号分隔）。例：只跑取证段填 \"1,2\"；跳过复现填 \"1,2,4,5,6\"。" },
  { key: "chain.maxFindings", type: "number", group: "chain", min: 1, max: 30, def: 12, desc: "一次自检最多报几条发现，防止刷屏。1–30。代价按作者机器实测：每条约 130 字，12 条≈780 token≈10 秒（decode 80.2 tok/s）；4 条≈4 秒。你的机器速度不同，面板「速度体检」里可自量。" },
  { key: "chain.stuckAfterFailures", type: "number", group: "chain", min: 1, max: 5, def: 2, desc: "同一假设连续失败几次就强制转 STUCK-5（停手、重列全景）。1–5。" },
  { key: "selfcheck.pathDrift", type: "boolean", group: "selfcheck", def: true, desc: "扫自身与 local-plugins 源码里的绝对路径字面量，逐个查存在性——安装目录改名后立刻报（本机曾因此静默失效一个月）。" },
  { key: "selfcheck.scanDirs", type: "string", group: "selfcheck", def: "", desc: "额外要扫的目录，分号分隔。留空＝插件自身 + profile 的 local-plugins。" },
  { key: "selfcheck.inventoryFile", type: "string", group: "selfcheck", def: "inventory.json", desc: "配方清单文件名（在插件 data\\ 下）。缺件检查按它逐条 existsSync。" },
  { key: "selfcheck.staleLogHours", type: "number", group: "selfcheck", min: 0, max: 336, def: 72, desc: "崩溃日志超过多少小时算陈旧（提示启动器没在用）。0＝不检查。" },
  { key: "selfcheck.routePort", type: "boolean", group: "selfcheck", def: true, desc: "路由端口对账：读 profile 的 cordis.patch.yml，凡 baseURL 写到的 localhost 端口都真去 TCP 连一次，没人监听就报红（判据搬自 _strata_guard_once.ps1；只检测不重启）。0＝关闭。" },
  { key: "selfcheck.syncPairs", type: "string", group: "selfcheck", def: "", desc: "C8 改动↔装载对账的目录对：格式「源码目录=>装载目录」分号分隔，支持 %USERPROFILE% 占位符。留空＝默认对「工作区 default-workspace => 本 profile 的 local-plugins」。治的病例：源码改了、装载拷贝还是旧的，我说『改好了』你重启没用。" },
  { key: "selfcheck.loadSmokeHours", type: "number", group: "selfcheck", min: 0, max: 336, def: 24, desc: "C9 缺件预检窗口：最近 N 小时动过的插件，逐条查 index.js 相对引用的文件在不在盘上（防 npm 包缺件装载即崩，病例 flip.js）。0＝关闭。" },
  { key: "selfcheck.webUrlFile", type: "string", group: "selfcheck", def: "", desc: "C10 GUI 无头验证通道：启动器把 stdout 重定向到的日志文件（例：你的启动 .bat 里加一行 \"启动器.bat > 日志路径 2>&1\"，这里填那个日志路径），支持 %USERPROFILE% 占位符。自检从里面找带 ?token= 的 GUI 地址——有＝我（AI）能自己开浏览器过设置页做 DOM 验收；没有就报怎么补。留空＝不检查。病例：GUI 每次启动随机铸 token 只打 stdout 不落盘，无头浏览器 401 进不去，界面验收只能靠你截图。" },
  { key: "ui.restartDelaySec", label: "重启倒数记时", type: "number", group: "ui", min: 5, max: 600, def: 30, desc: "交棒后界面那条倒计时条走多少秒（5–600，默认 30）。这段时间是给宿主把本轮收尾记账跑完的缓冲——调太小＝可能又杀在记账中途（弹「任务已停止·未完成的工具调用结果未知」），调太大＝等得久。改完需完全退出 DSH 再打开才生效。" },
  { key: "ui.delayBoxOnChat", type: "boolean", group: "ui", def: true, desc: "聊天输入条上那颗「倒计时 N 秒」小框（就在「自动重启」左边，能直接敲秒数）。关掉＝这颗不再显示；秒数本身照旧生效——交棒后那条倒计时还是按上面「重启倒数记时」的秒数走，只是不能在聊天条上直接改了。默认显示。" },
  { key: "ui.autoRestartToggle", type: "boolean", group: "ui", def: true, desc: "聊天输入条上那颗「自动重启」勾选框。显示时：勾上＝本轮结束插件自己重启（倒计时秒数＝上面「重启倒数记时」，默认 30 秒，可取消）；关掉＝这颗框不再显示，同时整条链停用——turn-stopping 不排表、交棒工具 dsh_xwide_thought_chain_restart_now 也会拒绝。默认显示。" },
  { key: "ui.summarizeButton", type: "boolean", group: "ui", def: true, desc: "聊天输入条上那颗「立即总结」按钮。关掉＝这颗不再显示（功能没删：设置页那颗按钮、以及在聊天里打「开始总结」照样能用）。默认显示。" },
  { key: "prompt.enabled", type: "boolean", group: "prompt", def: true, desc: "是否向 systemPrompt 注入这条链的一句话提醒。关掉后只剩工具。" },
  { key: "prompt.order", type: "number", group: "prompt", min: 0, max: 999, def: 138, desc: "systemPrompt 段落顺序（越小越靠前）。" },
  { key: "prompt.maxChars", type: "number", group: "prompt", min: 100, max: 1500, def: 700, desc: "注入文本最长字符数（每轮一次）。作者机器实测：700→420 字每轮约省 1.7 秒等量 prefill（冷读 112.8 tok/s）；前缀缓存命中约 90%，所以「稳定」比「短」更省。" },
  { key: "write.journal", type: "boolean", group: "disk", def: true, desc: "是否把每次改设置追加进 data\\journal.jsonl（退回机制的账本）。" },
  { key: "rules.privateRepo", type: "string", group: "rules", def: "", desc: "私有仓地址（GitHub 私有仓 https 或本地路径）。留空＝只在插件目录里 git 提交，零上传。" },
  { key: "rules.publicRepo", type: "string", group: "rules", def: "", desc: "公开仓地址（给插件使用者下的那份方法）。留空＝不发。发之前必须先勾「我认为这是好状态」＋脱敏扫描零命中。" },
  { key: "rules.files", type: "string", group: "rules", def: DEFAULT_FILES, desc: "私有快照收哪些文件（逗号分隔，支持前缀*）。默认值是示例（作者工作区的文件名），使用者按自己的规则文件增删；含个人病例与原话的文件建议只进私有仓。" },
  { key: "rules.dirs", type: "string", group: "rules", def: DEFAULT_DIRS, desc: "私有快照收哪些目录（尺子/规则书/契约卡）。" },
  { key: "rules.publicFiles", type: "string", group: "rules", def: DEFAULT_PUBLIC_FILES, desc: "公开库白名单：只放方法类文件。默认**不含**错题本、沟通词典、本机工具箱、数据源地图、台账、运作体系。" },
  { key: "rules.publicDirs", type: "string", group: "rules", def: DEFAULT_PUBLIC_DIRS, desc: "公开库目录白名单。" },
  { key: "rules.scanExtra", type: "string", group: "rules", def: "", desc: "脱敏扫描的附加词（逗号分隔，命中就拒绝发布）。默认留空——这里该填你自己机器上的私货（项目名、安装目录名、端口号这类）。内置已查：盘符路径、Administrator、npm_/ghp_ 令牌、密码字面、邮箱、手机号。" },
  { key: "rules.publicVersion", type: "string", group: "rules", def: "", desc: "发公开库时打的版本号（如 v1.0 → tag rules-v1.0）。留空＝用时间戳。" },
  { key: "rules.gitExe", type: "string", group: "rules", def: "git", desc: "git 可执行文件（PATH 里有就填 git；否则填绝对路径）。" },
  { key: "rules.workspace", type: "string", group: "rules", def: "", desc: "规则文件所在的工作区目录。留空＝自动从 homedir／DSH_WORKSPACE 推导（本包纪律：源码零绝对路径字面量）。" },
  { key: "prompt.lessons", type: "boolean", group: "prompt", def: true, desc: "把「这一版学到的规则」（lib\\lessons.json，做错→做对蒸出来的一句条）单独注入 systemPrompt 一段，让下个会话开工就带着这些坑。关掉只剩六步。" },
  { key: "prompt.lessonsCount", type: "number", group: "prompt", min: 0, max: 12, def: 6, desc: "注入前几条规则（0–12）。每条≈40 字（约 20 token）：6 条≈120 token；作者机器冷 prefill 112.8 tok/s（你的机器请自量）⇒ 一轮约多 1 秒，前缀缓存命中时几乎免费。全 12 条看得到面板里。" },
  { key: "write.maxBackups", type: "number", group: "disk", min: 1, max: 50, def: 10, desc: "settings.json 保留几份历史备份（data\\backups\\）。1–50。" },
  { key: "safety.allowMutate", type: "boolean", group: "disk", def: false, desc: "总开关：false＝自检只报问题 + 给命令，绝不自动改任何东西；true＝允许插件自己写文件（仍先备份，且只写插件自己的 data\\）。" },
  { key: "watchdog.enabled", type: "boolean", group: "watchdog", def: true, desc: "看门狗总开关。开＝周期探活，引擎崩了自动跑启动器拉起 8080（＝授权它杀当前聊天后端重启）；关＝完全不跑，等于没装。" },
  { key: "watchdog.port", type: "number", group: "watchdog", min: 1, max: 65535, def: 8080, advanced: true, desc: "要看守的端口（TCP 真连接探活）。本机聊天后端＝8080，一般别动。" },
  { key: "watchdog.intervalSec", type: "number", group: "watchdog", min: 15, max: 3600, def: 60, desc: "每隔多少秒探一次活（15–3600）。往小调（如 15–30）＝崩了发现得快、恢复快，代价是探测更频繁；往大调（如 300+）＝开销省，代价是崩了要等更久才被发现。默认 60＝一分钟一查，够稳。" },
  { key: "watchdog.downChecks", type: "number", group: "watchdog", min: 1, max: 10, def: 2, advanced: true, desc: "连续几次探不到才算真 DOWN（躲一次抖动）。1–10。设 1＝一探不到就重启（敏感，易误判）；越大越能扛网络抖动，但真挂了要多等几拍才动手。原脚本用 2。" },
  { key: "watchdog.cooldownSec", type: "number", group: "watchdog", min: 60, max: 7200, def: 300, desc: "两次自动重启之间至少隔多少秒（60–7200）。往小调＝重启挨得紧，引擎还没起来（冷启要 2-3 分钟）就又拉一次，易叠着失败；往大调＝给足启动时间，恢复慢些但稳。默认 300＝5 分钟，盖过引擎冷启。" },
  { key: "watchdog.maxPerHour", type: "number", group: "watchdog", min: 1, max: 60, def: 4, desc: "一个冷却窗内最多自动重启几次（1–60），超了就只报「需要人工」不再自动重启。往小调（如 1–2）＝更早刹车少折腾，但偶发连环崩时放弃得快；往大调＝容忍更多次自愈，代价是可能反复重启空烧。默认 4＝给 4 次机会还不行就交人工。" },
  { key: "watchdog.logPath", type: "string", group: "watchdog", def: "", advanced: true, desc: "看门狗日志文件。留空＝写插件自己的 data\\watchdog.log；写不进会退到 data\\watchdog.local.log。填绝对路径可指到你习惯看的位置。" },
  { key: "watchdog.dryRun", type: "boolean", group: "watchdog", def: false, advanced: true, desc: "true＝只记「本该跑哪个启动器」，不真拉起。用来先验判据对不对、不惊动引擎。" },
  { key: "watchdog.modelLaunchers", type: "string", group: "watchdog", def: "", advanced: true, desc: "自发现映射：JSON 对象 {模型id: 启动器绝对路径}，例 {\"swift-1.5-iq3_s\":\"<启动器目录>\\run-swift-iq3_s.bat\",\"qwen3.8-flash-next-ud-q4_k_xl\":\"<启动器目录>\\run-ud-q4_k_xl.bat\"}。看门狗健康期从 /v1/models 读当前活模型 id，DOWN 时按此表拉起对应模型的启动器（不再写死一个）。表里没有的模型退到 watchdog.launcher 兜底。" },
  { key: "watchdog.localRouteOnly", type: "boolean", group: "watchdog", def: true, advanced: true, desc: "true＝只在「聊天路由 baseURL 指向本地(localhost/127.0.0.1):本端口」时才看守；切到云端模型时自动休眠，不误重启你没用着的本地引擎。判据读 cordis.patch.yml。false＝不管路由一直守。" },
   { key: "watchdog.scanDir", type: "string", group: "watchdog", def: "", advanced: true, desc: "扫描目录：勾了上面「手动锁定」后，「扫描启动器」按钮去这个目录列 .bat/.cmd/.ps1/.lnk，给你下拉挑，省得手敲绝对路径。填你的启动器所在文件夹（例：你的启动器文件夹全路径）。" },
   { key: "watchdog.autoScan", type: "boolean", group: "watchdog", def: false, advanced: true, desc: "true＝进设置页自动扫一次 scanDir 填下拉；false（默认）＝不扫，只在你点「扫描启动器」按钮时才扫。性能敏感就别勾。" },
   { key: "watchdog.manualLock", type: "boolean", group: "watchdog", def: false, desc: "运行引擎总开关。false（默认）＝自动：看门狗自己从 /v1/models 认当前活模型，DOWN 时按 modelLaunchers 表拉对应启动器，你啥都不用选。true＝手动锁定：只看门狗拉你在下面下拉里挑的那个启动器（写进 watchdog.launcher）。想固定跑某个模型才勾。" },
   { key: "watchdog.launcher", type: "string", group: "watchdog", def: "", desc: "手动锁定要拉起的启动器绝对路径（勾「手动锁定」后，在下面勾选清单点谁就是谁，自动写这里；也可手敲绝对路径）。0.1.24 前这键没进 schema，导致勾选写了被后端拒、界面选不上——现补上。" },
   { key: "bootcheck.enabled", type: "boolean", group: "watchdog", def: true, desc: "重启前体检闸总开关。勾上（默认）＝界面显示「跑体检」按钮，点一下扫 local-plugins 全部插件语法＋harness.log 崩溃签名，绿了才提示可重启 DSH。不勾＝隐藏该功能（不想用就关掉，零开销，平时不扫不跑）。" },
    { key: "diffcheck.enabled", type: "boolean", group: "diffcheck", def: true, desc: "总开关：勾上（默认）＝工具可用；不勾＝AI 调它时直接返回「已关闭」。旁边「跑自检」按钮＝当场验一次管道通不通（拿插件自己的规则库仓库跑一次真验收）。" },
  { key: "obey.enabled", type: "boolean", group: "obey", def: true, desc: "照做闸总开关：勾上（默认）＝工具可用，且 systemPrompt 常驻一句「说完成之前必须过闸」；不勾＝完全关掉（工具返回已关闭，注入也不写）。" },
  { key: "obey.window", type: "number", group: "obey", min: 3, max: 400, def: 25, desc: "锚点是「选择器/字面量」时，作用域按该处上下各 N 行算（3–400，默认 25）。往小调＝判得严（跨语句写进共享函数会被判「落点错位」，正是要抓的那种）；往大调＝松，容易把旁边的改动也算成「落在锚点里」。锚点写成 fn:函数名 或 L123 时这条不生效。" },
  { key: "obey.inject", type: "boolean", group: "obey", def: true, desc: "是否把「照做闸红着」写进 systemPrompt。红的时候多花约 120 字（≈120 token），绿了不占；关掉＝只有工具输出里看得到状态。" },
  { key: "hardgate.enabled", type: "boolean", group: "obey", def: true, desc: "硬闸总开关（2026-12-01）：勾上（默认）＝本轮有交付却没过照做闸时，宿主不会结束这一轮，插件往下一步塞一条「先过闸再收工」的通知（最多塞 2 次防死锁，日志在 data\\hardgate\\hardgate.log）；不勾＝退回纯提示词，模型可以直接说「已完成」结束。" },
  { key: "visionwarm.enabled", type: "boolean", group: "visionwarm", def: true, desc: "总开关。勾上（默认）＝引擎端口掉线后重新恢复的那一刻，插件自动发一张 32×32 测试图把图像编码器热起来；关掉＝完全不发请求（引擎恢复原样，冷启动第一张图还是老行为）。" },
  { key: "visionwarm.port", type: "number", group: "visionwarm", min: 1, max: 65535, def: 8080, advanced: true, desc: "引擎端口（本机聊天后端＝8080，一般别动）。预热请求发到 http://127.0.0.1:该端口/v1/chat/completions。" },
  { key: "visionwarm.timeoutS", type: "number", group: "visionwarm", min: 10, max: 600, def: 200, advanced: true, desc: "预热请求最多等多少秒。CPU 回退热身实测要 119 秒，所以默认 200 秒给足；调到 30 秒以下基本只够测「编码器是不是热的」，不够等 CPU 热身完。" },
  { key: "visionwarm.intervalSec", type: "number", group: "visionwarm", min: 10, max: 600, def: 30, advanced: true, desc: "多久探一次端口（只做 TCP 连接，很轻）。15–30 秒＝引擎恢复后半分钟内就开始预热；调到 300 秒以上＝省开销，但恢复后要等更久才热。" },
  { key: "llmflow.enabled", type: "boolean", group: "llmflow", def: true, desc: "⑨ LLM 反代流水总开关（判据随需求改，第 1 次：原「同进程截 fetch」实测零命中，改成反代）。勾上（默认）＝插件在本机开一个转发口，把每条聊天请求（模型、max_tokens、几张图）和收回来的结果（用时、finish_reason、completion tokens、正文字符数）逐条写进 data\\llm_flow.jsonl，**专抓「跑完一轮但正文为空」**；关掉＝不开口。前提＝cordis.patch.yml 的 baseURL 指向 proxyPort 那个口。" },
  { key: "llmflow.proxyPort", type: "number", group: "llmflow", min: 1024, max: 65535, def: 8097, advanced: true, desc: "反代监听的端口（默认 8097）。cordis.patch.yml 里两处 baseURL 要写成 http://localhost:这个口/v1，宿主流量才会经过这里；改这个值记得同步改配置，否则聊天直接连不上。" },
  { key: "llmflow.port", type: "number", group: "llmflow", min: 1, max: 65535, def: 8080, advanced: true, desc: "真引擎端口（本机聊天后端＝8080，别动）。反代把请求原样转发到这个口。" },
  { key: "configguard.enabled", type: "boolean", group: "configguard", def: true, desc: "⑩ 巡检总开关：定时体检配置里列出的引擎配置文件（存在/≥200B/无 BOM/能解析/args 条数够/--kv 合法）。关掉＝只剩手动工具，盘上没人管。" },
  { key: "configguard.paths", type: "string", group: "configguard", def: "", desc: "要守的引擎配置文件，分号分隔（例：F:\\Strata-0.2.21\\strata-ud-q4_k_xl.json;F:\\Strata-0.2.21\\strata-swift.json）。留空＝巡检不跑任何东西（不会瞎猜路径）。" },
  { key: "configguard.intervalSec", type: "number", group: "configguard", min: 30, max: 3600, def: 120, desc: "巡检间隔秒。太短没意义（引擎只在重启时读配置），太长＝写坏后要等很久才自愈。默认 120 秒。" },
  { key: "configguard.autoRestore", type: "boolean", group: "configguard", def: true, desc: "体检不过时是否自动用最近一份**能通过体检的** .bak-* 复原。关掉＝只报不动（想自己看一眼再决定）。" },
  { key: "configguard.minArgs", type: "number", group: "configguard", min: 1, max: 200, def: 40, desc: "完整配置的 args 条数下限（低于它就判定「这不是完整配置，是被写坏了」）。本机 UD 配置实测 45 条；改小会漏判、改大会误判新配置。" },
  { key: "configguard.kvLegal", type: "string", group: "configguard", def: "fp16,int8,q4_0,k8v4", desc: "--kv 合法值表（逗号分隔）。引擎只认这四个；写成别的（如 k16v1）引擎直接拒启，这条判据就是治这个。" },
];

// ── 预设档位：一次点一下，把上面四类一次配好。数值来自本机实测（尺子台账：decode 80.2 tok/s、
// 冷 prefill 112.8 tok/s、前缀缓存命中 ~90%、xhigh 8192 token ≈ 102 秒/轮）
export const PRESETS = [
  { name: "本地模型·省上下文", note: "日常推荐：注入段压到 420 字（越稳越小越省缓存），六步全开，回显 6 条，记账本开" , values: { "prompt.enabled": true, "prompt.maxChars": 420, "chain.steps": "1,2,3,4,5,6", "chain.maxFindings": 6, "chain.stuckAfterFailures": 2, "selfcheck.pathDrift": true, "selfcheck.staleLogHours": 72, "write.journal": true } },
  { name: "快", note: "赶时间：注入段关掉（工具仍在），只跑取证四步，回显 4 条，跳过陈旧日志检查", values: { "prompt.enabled": false, "chain.steps": "1,2,4,5", "chain.maxFindings": 4, "chain.stuckAfterFailures": 2, "selfcheck.staleLogHours": 0, "write.journal": false } },
  { name: "准", note: "动真实文件/改配置那一刀：六步全开，回显 12 条，注入段 900 字，记账本开", values: { "prompt.enabled": true, "prompt.maxChars": 900, "chain.steps": "1,2,3,4,5,6", "chain.maxFindings": 12, "chain.stuckAfterFailures": 2, "selfcheck.pathDrift": true, "write.journal": true } },
  { name: "排障", note: "卡住时：连续失败 1 次就转 STUCK-5，回显 12 条，深扫路径漂移", values: { "prompt.enabled": true, "prompt.maxChars": 700, "chain.steps": "1,2,3,4,5,6", "chain.maxFindings": 12, "chain.stuckAfterFailures": 1, "selfcheck.pathDrift": true, "selfcheck.staleLogHours": 72 } },
];

function loadSettings(config = {}) {
  const disk = (() => { try { return JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8")); } catch { return {}; } })();
  const s = {};
  for (const m of SETTINGS_SCHEMA) {
    const v = config[m.key] ?? disk[m.key];
    s[m.key] = v === undefined || v === null ? m.def : v;
  }
  return s;
}

function stamp() { return new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14); }
function note(kind, obj) {
  try {
    fs.mkdirSync(DATA, { recursive: true });
    fs.appendFileSync(JOURNAL, JSON.stringify({ ts: new Date().toISOString(), plugin: name, version, kind, ...obj }) + "\n", "utf8");
  } catch { /* 记账失败不影响功能 */ }
}

// ── 六步链：把「怎么想」变成可填的表，逼着先量再改 ─────────────────────────
function chainRun(input, S) {
  const want = String(S["chain.steps"]).split(",").map(x => x.trim()).filter(Boolean);
  const steps = [
    { n: 1, title: "冻结事实", prompt: "两栏写清：已有读数（带来源）／还缺什么读数。不许在这步立假设。" },
    { n: 2, title: "量真形状", prompt: "探针打印真实结构（API 存在性 / 对象键 / 行数 / 文件大小）。猜出来的选择器、字段名一律不许进下一步。" },
    { n: 3, title: "最小复现", prompt: "能稳定复现故障的最短命令 + 落盘读数。复现不了＝假设没成立。" },
    { n: 4, title: "单变量对照", prompt: "一次只改一个变量，跑 A/B 两次，贴两次读数。多变量一起动＝结论作废。" },
    { n: 5, title: "判定器", prompt: "写下能判红绿的脚本再动手；判定器没说 OK 不许说「修好了」。绿灯只证明管道通，不证明好用。" },
    { n: 6, title: "交活闸", prompt: "四件套：改动:行号 ／ 备份路径 ／ 回滚命令 ／ 判定器原文 ＋ 一条否定证据 ＋ 一句「这次没验到什么」。" },
  ];
  const max = Math.max(1, Math.min(100, Number(S["chain.maxFindings"]) || 12));
  const picked = steps.filter(s => want.includes(String(s.n))).slice(0, max);
  const stuck = Number(S["chain.stuckAfterFailures"]) || 2;
  const lines = ["X-WIDE THOUGHT-CHAIN v" + version + "（当前第 " + (input && input.step ? input.step : "?") + " 步）"];
  if (input && input.problem) lines.push("问题：" + String(input.problem).slice(0, 300));
  for (const s of picked) {
    lines.push("\n[" + s.n + "] " + s.title);
    lines.push("  要做：" + s.prompt);
  }
  lines.push("\n停手红线：同一假设连续失败 " + stuck + " 次＝停当前方向，重列全景（禁叠第 " + (stuck + 1) + " 次）。");
  lines.push("出口纪律：状态词（已完成／生效了／下完了）只有你自己量过才许说；量不到就直说「量不到」。");
  return { text: lines.join("\n"), steps: picked.map(s => s.n) };
}

// ── 零依赖自检：委托 lib/selfcheck.mjs（同一份代码也能命令行直跑）──────────
async function runSelfcheck(S, args) {
  const mod = path.join(HERE, "lib", "selfcheck.mjs");
  if (!fs.existsSync(mod)) return { ok: false, text: "缺内核文件 lib\\selfcheck.mjs（安装不完整，退回＝重装本包）" };
  const modUrl = "file:///" + mod.replace(/\\/g, "/");
  const { selfcheck } = await import(modUrl);
  return selfcheck({ settings: S, schema: SETTINGS_SCHEMA, version, args: args || {} });
}

function setSetting(key, value, S) {
  const meta = SETTINGS_SCHEMA.find(m => m.key === key);
  if (!meta) return { ok: false, text: "没有这个设置项：" + key + "\n可选项见 dsh_xwide_thought_chain_config(show=true)" };
  let v = value;
  if (meta.type === "number") { v = Number(value); if (!Number.isFinite(v)) return { ok: false, text: "要数字，收到：" + value }; }
  if (meta.type === "boolean") v = value === true || value === "true" || value === 1;
  const disk = (() => { try { return JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8")); } catch { return {}; } })();
  const prev = disk[key] !== undefined ? disk[key] : meta.def;
  fs.mkdirSync(BACKUPS, { recursive: true });
  // 前缀 settings.write-＝改动前的快照，退回只认这一类；和 settings.pre-rollback-*（退回动作自己留的后悔药）分开。
  // 混用同一个前缀时第二次退回会取到「第一次退回时的快照」——判分器 T6 实测抓到（退完只剩一个键）
  const bak = path.join(BACKUPS, "settings.write-" + stamp() + ".json");
  if (fs.existsSync(SETTINGS_FILE)) fs.copyFileSync(SETTINGS_FILE, bak);
  else fs.writeFileSync(bak, JSON.stringify(disk, null, 2), "utf8");
  disk[key] = v;
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(disk, null, 2), "utf8");
  const keep = Math.max(1, Math.min(50, Number(S["write.maxBackups"]) || 10));
  const list = fs.readdirSync(BACKUPS).filter(f => f.startsWith("settings.write-")).sort();
  for (const old of list.slice(0, Math.max(0, list.length - keep))) { try { fs.unlinkSync(path.join(BACKUPS, old)); } catch { } }
  if (S["write.journal"]) note("setting.set", { key, from: prev, to: v, backup: bak });
  return { ok: true, text: key + " : " + JSON.stringify(prev) + " → " + JSON.stringify(v) + "\n备份（退回用）：" + bak + "\n退回：dsh_xwide_thought_chain_rollback(restore=true)" };
}

// ── 预设档位：内置四组＋使用者自存组（data\\presets.json），一次点一下批量写（先备份再写，进账本）──
const PRESETS_FILE = path.join(DATA, "presets.json");
const readCustomPresets = () => { try { const j = JSON.parse(fs.readFileSync(PRESETS_FILE, "utf8")); return Array.isArray(j) ? j : []; } catch { return []; } };
const writeCustomPresets = (list) => { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(PRESETS_FILE, JSON.stringify(list, null, 2), "utf8"); };

function allPresets() {
  const custom = readCustomPresets().map(p => ({ name: p.name, note: p.note || "使用者自存的档位", custom: true, values: p.values || {} }));
  return PRESETS.map(p => ({ name: p.name, note: p.note, values: p.values })).concat(custom);
}

function applyPreset(presetName, config) {
  const p = allPresets().find(x => x.name === presetName);
  if (!p) return { ok: false, text: "没有这组档名：" + presetName + "\n现有：" + allPresets().map(x => x.name).join(" / ") };
  const disk = (() => { try { return JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8")); } catch { return {}; } })();
  const S = loadSettings(config);
  fs.mkdirSync(BACKUPS, { recursive: true });
  const bak = path.join(BACKUPS, "settings.write-" + stamp() + ".json"); // 同 setSetting：退回只认 settings.write- 这一类
  if (fs.existsSync(SETTINGS_FILE)) fs.copyFileSync(SETTINGS_FILE, bak); else fs.writeFileSync(bak, JSON.stringify(disk, null, 2), "utf8");
  const changed = [];
  for (const [k, v] of Object.entries(p.values || {})) {
    const meta = SETTINGS_SCHEMA.find(m => m.key === k);
    if (!meta) continue;
    let val = v;
    if (meta.type === "number") { val = Number(v); if (!Number.isFinite(val)) continue; }
    if (meta.type === "boolean") val = v === true || v === "true" || v === 1;
    if (disk[k] !== val) changed.push(meta.key + " : " + JSON.stringify(disk[k] !== undefined ? disk[k] : meta.def) + " → " + JSON.stringify(val));
    disk[k] = val;
  }
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(disk, null, 2), "utf8");
  const keep = Math.max(1, Math.min(50, Number(S["write.maxBackups"]) || 10));
  const list = fs.readdirSync(BACKUPS).filter(f => f.startsWith("settings.write-")).sort();
  for (const old of list.slice(0, Math.max(0, list.length - keep))) { try { fs.unlinkSync(path.join(BACKUPS, old)); } catch { } }
  if (S["write.journal"]) note("preset.apply", { name: p.name, changed: changed.length, backup: bak });
  logBoot("route: 预设已应用「" + p.name + "」改 " + changed.length + " 项，备份 " + path.basename(bak));
  return { ok: true, text: "已应用档位「" + p.name + "」：改了 " + changed.length + " 项\n" + (changed.join("\n") || "（当前值已与这组一致）") + "\n备份（退回用）：" + bak, cur: loadSettings(config) };
}

function savePreset(presetName, config) {
  const nm = String(presetName || "").trim();
  if (!nm) return { ok: false, text: "档名不能为空" };
  if (PRESETS.some(p => p.name === nm)) return { ok: false, text: "「" + nm + "」是内置档位名，换一个（内置不可覆盖）" };
  const S = loadSettings(config);
  const values = {}; for (const m of SETTINGS_SCHEMA) values[m.key] = S[m.key];
  const list = readCustomPresets().filter(p => p.name !== nm);
  list.push({ name: nm, savedAt: new Date().toISOString(), values });
  writeCustomPresets(list);
  note("preset.save", { name: nm, keys: Object.keys(values).length });
  logBoot("route: 自存档位已保存「" + nm + "」（" + Object.keys(values).length + " 项）");
  return { ok: true, text: "已把当前这套存成档位「" + nm + "」（存 data\\presets.json，只写插件目录内）", presets: allPresets() };
}

function deletePreset(presetName) {
  const list = readCustomPresets();
  const next = list.filter(p => p.name !== presetName);
  if (next.length === list.length) return { ok: false, text: "没有这组自存档位：" + presetName + "（内置四组不可删）" };
  writeCustomPresets(next);
  note("preset.delete", { name: presetName });
  return { ok: true, text: "已删自存档位「" + presetName + "」", presets: allPresets() };
}

// 速度体检：只读盘上真值＋给命令，不写任何文件（safety.allowMutate 纪律不变）
const PROFILE_PATCH = path.resolve(HERE, "..", "..", "cordis.patch.yml");
function slowCheck(config) {
  const S = loadSettings(config);
  const lines = ["—— 速度体检（只读盘上真值，不改任何东西）——"];
  const mc = Number(S["prompt.maxChars"]) || 0;
  lines.push("本插件自己占的：注入段 " + (S["prompt.enabled"] ? "开，上限 " + mc + " 字/轮（≈ 最多 " + Math.ceil(mc / 2) + " token）" : "关（零开销，工具仍在）"));
  lines.push("工具回显：每步上限 " + S["chain.maxFindings"] + " 条；账本：" + (S["write.journal"] ? "开" : "关") + "；备份保留 " + S["write.maxBackups"] + " 份");
  if (!fs.existsSync(PROFILE_PATCH)) { lines.push("读不到 profile 的 cordis.patch.yml（路径：" + PROFILE_PATCH + "）——模型档位那部分测不到，直说。"); return { lines }; }
  const raw = fs.readFileSync(PROFILE_PATCH, "utf8").split(/\r?\n/);
  const hits = [];
  raw.forEach((l, i) => { if (/reasoningEffort|maxTokens/.test(l)) hits.push("  第 " + (i + 1) + " 行：" + l.trim()); });
  lines.push("profile 里的模型档位真值（慢的大头在这，不在本插件）：");
  if (hits.length) for (const h of hits.slice(0, 12)) lines.push(h);
  else lines.push("  （没匹配到 reasoningEffort / maxTokens 行）");
  lines.push("作者机器实测代价（尺子台账 2026-11-08；你的机器速度不同，这一行是示例不是你的数）：decode 80.2 tok/s、冷 prefill 112.8 tok/s、前缀缓存命中约 90%（命中省 96.2%）、引擎 total_slots:1 串行；xhigh 思考预算 8192 token ≈ 102 秒/轮。");
  lines.push("能立刻减本插件开销的一条：注入段关掉（prompt.enabled=false）或压到 420 字（预设「本地模型·省上下文」）。");
  lines.push("要动模型档位＝改 profile 的 cordis.patch.yml（启动关键文件，改错整个界面打不开）；生效范围＝新会话，旧会话是会话级覆盖。本插件不代改，只给读数与位置。");
  return { lines };
}

// 怎么运作·记忆在哪·怎么守错：全用盘上真读数（逐个 existsSync），不写任何文件
const DSH_HOME = path.resolve(HERE, "..", "..", "..");
// 工作区候选路径一律从 homedir／环境变量推导——本包纪律：源码零绝对路径字面量（自检 C2 与判分器 T5 都会抓，v0.1.9 首版就栽在这）
const HOME_DIR = (() => { try { return os.homedir(); } catch { return ""; } })();
const WS_CANDIDATES = [
  process.env.DSH_WORKSPACE || "",
  path.join(HOME_DIR, "Documents", "deepseek-harness", "default-workspace"),
  path.join(HOME_DIR, "Documents", "default-workspace"),
  path.join(HOME_DIR, "deepseek-harness", "default-workspace"),
].filter(Boolean);
// 规则库备份的运行时配置：顶层函数不偷外层作用域（经验库 L3），配置当参数传
function rulesCfg(S) {
  const ws = String(S["rules.workspace"] || "").trim() || WS_CANDIDATES.find(p => exists(p)) || WS_CANDIDATES[0];
  const split = (s) => String(s || "").split(",").map(x => x.trim()).filter(Boolean);
  return {
    workspace: ws, dataDir: DATA, gitExe: S["rules.gitExe"] || "git",
    privateRepo: String(S["rules.privateRepo"] || "").trim(),
    publicRepo: String(S["rules.publicRepo"] || "").trim(),
    files: split(S["rules.files"] || DEFAULT_FILES),
    dirs: split(S["rules.dirs"] || DEFAULT_DIRS),
    publicFiles: split(S["rules.publicFiles"] || DEFAULT_PUBLIC_FILES),
    publicDirs: split(S["rules.publicDirs"] || DEFAULT_PUBLIC_DIRS),
    scanExtra: split(S["rules.scanExtra"] || ""),
    publicVersion: String(S["rules.publicVersion"] || "").trim(),
  };
}
// 给界面用的一行式状态（去掉体积大的明细）
function rulesStateOf(cfg) {
  const st = rulesStatus(cfg);
  let snap = null;
  try { snap = JSON.parse(fs.readFileSync(path.join(DATA, "last-snapshot.json"), "utf8")); } catch { /* 没备份过 */ }
  return { ok: st.ok, lines: st.lines || [], changed: (st.changed || []).map(c => c.rel + "(" + c.state + ")"), good: goodList(cfg).slice(-3), snapshot: snap };
}
function exists(p) { try { return fs.existsSync(p); } catch { return false; } }
function countLines(p) { try { return fs.readFileSync(p, "utf8").trim().split(/\r?\n/).filter(Boolean).length; } catch { return 0; } }
function about(config) {
  const S = loadSettings(config); // 顶层函数不偷外层作用域：配置当参数传（经验库 L3）
  const lines = ["—— 这套东西怎么运作（只读盘上真值）——"];
  const baks = (() => { try { return fs.readdirSync(BACKUPS).filter(f => f.startsWith("settings.write-")).length; } catch { return 0; } })();
  lines.push("【本插件的值在哪】全在插件目录内，卸载＝删目录 + 清 profile 两处登记：");
  lines.push("  当前值：" + SETTINGS_FILE + (exists(SETTINGS_FILE) ? "" : "（还没写过，用的是内置默认）"));
  lines.push("  历史备份：" + BACKUPS + "（现 " + baks + " 份）→ 退回：dsh_xwide_thought_chain_rollback(restore=true)");
  {
    const ls = readLessons();
    lines.push("  经验库（做错→做对蒸出来的规则）：" + LESSONS_FILE + "（现 " + ls.length + " 条，" + (ls.length ? "读得到" : "读不到") + "）");
    for (const x of ls) lines.push("    · [" + x.id + "] " + x.rule);
    lines.push("  注入几条到每轮：prompt.lessonsCount（现 " + (S["prompt.lessonsCount"] === undefined ? 6 : S["prompt.lessonsCount"]) + "，0＝不注入；全量在设置页看）");
  }
  lines.push("  改动账本：" + JOURNAL + "（现 " + countLines(JOURNAL) + " 条：谁在什么时候把哪项从什么改成什么）");
  lines.push("  自存档位：" + PRESETS_FILE + (exists(PRESETS_FILE) ? "" : "（还没存过）") + "　装载读数：" + BOOT_LOG);
  lines.push("【怎么守住之前犯过的错】不在本插件里，在这几处（逐个实测存在性）：");
  const ws = WS_CANDIDATES.find(p => exists(p)) || WS_CANDIDATES[0];
  for (const f of ["错题本.md", "沟通词典.md", "卡点卡.md", "规则书\\卡点协议.md", "AGENTS.md"]) {
    lines.push("  " + (exists(path.join(ws, f)) ? "在  " : "读不到 ") + path.join(ws, f));
  }
  lines.push("  机制（要工作区里有这些文件才成立）：纠正助手 → 当场往 错题本/沟通词典 各追加一行 → 第二次重犯升成 AGENTS.md 硬线（每轮注入）。这些文件不在插件包里；上面标「读不到」＝这台机器没这套规则文件，本插件的工具与自检照常用。");
  lines.push("  记忆库（跨会话）：用工具查，不靠界面——soul_recall(query=…) 捞历史原文；cg(op=\"read\", query=…) 查结构化节点（约束/决策/产物）；DSH 侧另有 hindsight / 记忆按需注入 / weknora 三个独立插件（本插件不读写它们）。");
  const memDirs = (() => { try { return fs.readdirSync(DSH_HOME).filter(n => /mem|aeis|lingshu|storages/i.test(n)).map(n => n + (exists(path.join(DSH_HOME, n)) ? "" : "?")); } catch { return []; } })();
  lines.push("  " + DSH_HOME + " 下与记忆相关的目录：" + (memDirs.length ? memDirs.join(" / ") : "（没扫到）"));
  lines.push("【效率的三个入口，按代价从大到小】");
  lines.push("  1) 输出量 × 轮数——本机实测 decode 80.2 tok/s、xhigh 思考预算 8192 token ≈ 102 秒/轮。本插件能压的是「每步回显几条」：12 条≈780 token≈10 秒；4 条≈325 token≈4 秒。");
  lines.push("  2) 每轮固定注入——注入段 700 字→420 字，每轮约省 1.7 秒等量 prefill（冷 prefill 112.8 tok/s，前缀缓存命中约 90%）。");
  lines.push("  3) 模型档位与思考预算——在 profile 的 cordis.patch.yml（启动关键文件，本插件不代改；看行号用上面的「速度体检」）。");
  return { lines };
}

function rollbackLast() {
  if (!fs.existsSync(BACKUPS)) return { ok: false, text: "没有历史备份可退（data\\backups\\ 还不存在）" };
  // 只认改动快照 settings.write-*；退回自己留的 settings.pre-rollback-* 不参与，否则第二次退回会取到第一次退回时的快照
  const list = fs.readdirSync(BACKUPS).filter(f => f.startsWith("settings.write-")).sort();
  if (!list.length) return { ok: false, text: "没有「改动前快照」可退（data\\backups\\settings.write-*.json 一个都没有；先改一次设置再退）" };
  const latest = path.join(BACKUPS, list[list.length - 1]);
  if (fs.existsSync(SETTINGS_FILE)) fs.copyFileSync(SETTINGS_FILE, path.join(BACKUPS, "settings.pre-rollback-" + stamp() + ".json"));
  fs.copyFileSync(latest, SETTINGS_FILE);
  note("setting.rollback", { restoredFrom: latest });
  return { ok: true, text: "已退回上一份设置\n来源备份 = " + latest + "\n退回前状态另存于 data\\backups\\settings.pre-rollback-*.json（不参与下一次退回）" };
}

export function apply(ctx, config = {}) {
  try {
    if (config.enabled === false) { console.log("[" + name + "] disabled by config"); return; }
    const S = loadSettings(config);

    if (S["prompt.enabled"]) {
      const base = "X-Wide 思考链 v" + version + "：排障/交付按六步走 —— ①冻结事实（读数两栏）②量真形状（探针，禁猜 API）③最小复现 ④单变量对照（A/B 各一次）⑤判定器（没说 OK 不许说修好了）⑥交活闸（改动:行号／备份／回滚命令／判定器原文＋否定证据＋没验到的）。同一假设连败 " + S["chain.stuckAfterFailures"] + " 次＝停手重列全景。工具：dsh_xwide_thought_chain / dsh_xwide_thought_chain_selfcheck / dsh_xwide_thought_chain_config / dsh_xwide_thought_chain_rollback。";
      ctx.systemPrompt.section({
        name: "tool:xwide-thought-chain",
        order: Number(S["prompt.order"]) || 138,
        text: base.slice(0, Math.max(120, Number(S["prompt.maxChars"]) || 700)),
      });
    }

    // 经验库单独一段（不占六步那段的字数预算）：让下一个会话开工就带着这些坑
    if (S["prompt.enabled"] && S["prompt.lessons"]) {
      const ls = lessonLines(S["prompt.lessonsCount"] === undefined ? 6 : S["prompt.lessonsCount"]);
      if (ls.length) {
        ctx.systemPrompt.section({
          name: "tool:xwide-thought-chain-lessons",
          order: (Number(S["prompt.order"]) || 138) + 1,
          text: "X-Wide 思考链·这一版学到的规则（做错→做对蒸出来的，共 " + ls.length + " 条，全量见设置页）：\n" + ls.join("\n"),
        });
        logBoot("host: 经验注入 " + ls.length + " 条");
      }
    }

    // 刀5：用户侧经验库＋复盘默认动作（不再等斜杠命令才复盘；pending-review 有单优先清）
    if (S["prompt.enabled"]) {
      const uls = userLessonLines(loadUser(DATA), 3);
      const pend = readPending(DATA);
      const parts = [];
      if (uls.length) parts.push("【你自己攒的经验】\n" + uls.join("\n"));
      let review = "【复盘＝默认动作】开工先用一句话复盘上轮：信号（上轮被否的原话）→ 我当时的推理 → 错在哪步 → 这次怎么换路。";
      if (pend) review += " 有复盘待办「" + (pend.note || "复盘") + "」（" + String(pend.askedAt || "").slice(0, 10) + " 登记）＝先清它再干活。";
      else review += " 要立待办就喊「复盘：<事项>」。";
      parts.push(review);
      ctx.systemPrompt.section({
        name: "tool:xwide-thought-chain-review",
        order: (Number(S["prompt.order"]) || 138) + 3,
        text: parts.join("\n"),
      });
    }

    // 照做闸常驻一句：治「用户指一处、AI 改另一处」（2026-11-29 病例：他要黑色底板，我改了 inkSafe 全局函数）
    if (S["prompt.enabled"] && S["obey.enabled"]) {
      const obeyRule = "照做闸：用户给了具体方案就照做，禁自作主张换方案（他说「改成黑色底板」就改那块底板，别换成「对比度自适应」）。说「完成／改好了」之前必须调 dsh_xwide_thought_chain_obey(verbatim=用户原话, files=改过的文件, expect=要落的值, anchor=用户指的那一处)——它没 PASS ＝ 这次交付不成立。";
      const red = S["obey.inject"] ? obeyPromptLine(path.join(DATA, "gate-obey")) : "";
      ctx.systemPrompt.section({
        name: "tool:xwide-thought-chain-obey",
        order: (Number(S["prompt.order"]) || 138) + 2,
        text: (red ? red + "\n" : "") + obeyRule,
      });
      logBoot("host: 照做闸注入 " + (red ? "RED" : "规则") + "（obey.enabled=" + !!S["obey.enabled"] + "）");
    }

    // 细节活·屏幕判据段（2026-11-30）：治「界面小改反复返工」——把屏幕当判据 + 开局带上环境事实表
    if (S["prompt.enabled"]) {
      const sj = screenJudgeLines();
      ctx.systemPrompt.section({
        name: "tool:xwide-thought-chain-screenjudge",
        order: (Number(S["prompt.order"]) || 138) + 3,
        text: sj.join("\n"),
      });
      logBoot("host: 屏幕判据注入 " + sj.length + " 行");
    }

    // 硬闸（0.1.38）：照做闸的物理拦截。软提示会被无视，这里在宿主层顶住轮次，直到 GATE PASS 或注入上限。
    if (S["obey.enabled"] && S["hardgate.enabled"]) {
      try {
        HARDGATE = createHardGate({
          dataDir: DATA,
          stateDir: path.join(DATA, "gate-obey"),
          enabled: () => !!(S["obey.enabled"] && S["hardgate.enabled"]),
        });
        HARDGATE.install(ctx);
        logBoot("host: 硬闸挂载（tools/pre-execute + agent/turn-stopping）");
      } catch (e) {
        logBoot("host: 硬闸挂载失败（fail-open，退回纯提示词）：" + ((e && e.message) || e));
      }
    }

    // 0.1.41「自动重启」勾选（按会话，默认不勾）。判据＝插件自己的 host 代码比本进程启动时刻还新
    // （改了 index.js / lib\*.mjs 必须整进程重启才生效，Ctrl+R 不算）。勾了才动，没勾＝一个字都不做，
    // 由用户自己手动重启（用户 2026-12-01 原话：「勾上就是只要遇到需要重启的，它就自动重启，不勾上……就得你自己手动重启」）。
    let LAST_SID = "";
    // 补勾制（2026-12-03）：刚重启完那会儿宿主还没给过 sid（LAST_SID 只在 tools/pre-execute 里更新），
    //   这时点勾会因"没 sid"写不进去＝用户看到的「勾不上」。改成：先挂起，等宿主第一次给出权威 sid 当场自动落盘。
    //   只挂一个方向的一次意图；仍只认宿主权威 sid，不收前端猜的 id（串号那条路保持堵死）。
    let PENDING_ON = null; // null＝没有待办；true＝等着勾上；false＝等着取消
    // 暗号登记位（2026-12-03 第二次修正，读数定案）：交棒工具只写这里，7 秒表改由 turn-stopping 起。
    //   实测病根：交棒即排表时，倒计时从「我调工具」起跑（23:25:10.018 WMI ok），而本轮真结束在 23:25:17.940，
    //   脚本到点杀进程在本地 07:25:18——与本轮结束只差约 60ms，宿主收尾记账没跑完就被杀 ⇒ 界面弹「任务已停止·未完成的工具调用结果未知」。
    // 「重启倒数记时」秒数（2026-12-03 用户原话「做到设置里，一个『重启倒数记时』默认30秒」）：
    //   原来写死 7 秒（判据随需求改，第 1 次），现读设置项 ui.restartDelaySec，默认 30，夹到 5–600。
    const RESTART_DELAY = () => {
      const v = Number(loadSettings()["ui.restartDelaySec"]);
      return Number.isFinite(v) ? Math.max(5, Math.min(600, Math.round(v))) : 30;
    };
    let CODEWORD = "";
    const OFF_LOGGED = new Set(); // 停用状态每会话只记一条日志，不刷屏
    const firedSids = new Set(); // 一条对话一次进程内只排一次，防重启风暴
    // 实测宿主字段名是 session.header.id（见 @vectorize-io/hindsight-coding-agents/dist/dsh.js:19214 liveAgents.set(agent.session.header.id, …)）。
    // 之前读的 session.id 在这版宿主上不存在 → sid 恒为空串 → 整条自动重启链在第一个 return 就断了（2026-12-01 实测 bug）。
    const sidFromAgent = (agent) => {
      try {
        const s = agent && agent.session;
        const h = s && s.header;
        return String((h && (h.id || h.sessionId)) || (s && (s.id || s.sessionId)) || (agent && agent.id) || "");
      } catch { return ""; }
    };
    const lastSid = () => LAST_SID;
    if (typeof ctx.on === "function") {
      ctx.on("tools/pre-execute", (exec, next) => { const s = sidFromAgent(exec && exec.agent); if (s) LAST_SID = s; return next(); });
      ctx.on("agent/turn-stopping", (payload) => {
        try {
          // ⑫ 显隐总闸（用户 2026-12-03 原话：「这个的显示做一个开关，在设置里面，如果人家不用，就可以给它关了」）
          //   关掉＝整条自动重启链停用（不排表、交棒也拒绝），不是只藏起勾选框留一个看不见的勾。
          if (loadSettings()["ui.autoRestartToggle"] === false) {
            const s0 = sidFromAgent(payload && payload.agent);
            if (s0 && !OFF_LOGGED.has(s0)) { OFF_LOGGED.add(s0); logBoot("autoRestart 停用（设置 ui.autoRestartToggle=false）sid=" + s0); }
            return;
          }
          const agent = payload && payload.agent;
          const sid = sidFromAgent(agent);
          if (sid) LAST_SID = sid; else { logBoot("autoRestart 跳过：宿主没给 sid（payload 键=" + Object.keys(payload || {}).join(",") + "）"); return; }
          const onNow = autoGet({ dataDir: DATA, sid }).on;
          const nr = needsRestart({ pluginRoot: HERE });
          logBoot("autoRestart 检查 sid=" + sid + " 勾=" + onNow + " 需重启=" + nr.needed + (nr.file ? " 改动=" + path.basename(nr.file) : ""));
          // 暗号已对 ⇒ 就在这一刻（本轮真结束）才起表。起跑线仍是本轮结束；秒数已从写死 7 改成
          //   设置项 ui.restartDelaySec「重启倒数记时」（默认 30，判据随需求改，第 1 次：用户原话
          //   「把那个关机倒数记时，做到设置里，一个『重启倒数记时』默认30秒」）。
          //   这 N 秒全部落在宿主收尾之后，于是「任务已停止·未完成的工具调用结果未知」不该再出现。
          if (CODEWORD === sid) {
            CODEWORD = "";
            if (!onNow || !nr.needed) { logBoot("codeword 到点但条件已不成立（勾=" + onNow + " 需重启=" + nr.needed + "），不排表"); return; }
            const dSec = RESTART_DELAY();
            const r = requestRestart({ dataDir: DATA, delaySec: dSec, sid });
            logBoot("codeword 本轮收尾→现在起表 sid=" + sid + " ok=" + r.ok + (r.ok ? " → " + dSec + " 秒后整进程重启" : " 失败：" + r.text));
            return;
          }
          if (!onNow) return;
          if (!nr.needed) return;
          // 2026-12-03 暗号制（用户原话「勾上后，在整个调用工作结束之后，比如说强制让AI最后说一句『自动重启』，就像对个暗号一样……不勾的话就不说这个暗号」）。
          //   为什么不再在这里排表：turn-stopping 触发时我还没真说完——实测两次腰斩（armFire 空闲=24s / 31s 都在本轮结束之前），
          //   而一切外部"空闲"代理信号都被读数否掉了（工具心跳写长文时会停摆；会话盘 mtime 34s 不动；LLM 反代看不到流量：cordis.patch.yml baseURL 直连 8080）。
          //   现在：这里只提醒我该交棒了，排表交给工具 dsh_xwide_thought_chain_restart_now（工具跑起来 ⇒ pre-execute 已把 LAST_SID 更新成宿主权威 id，顺带治了"重启后没跑工具⇒无sid"）。
          if (firedSids.has(sid)) return;
          firedSids.add(sid);
          logBoot("autoRestart 待暗号 sid=" + sid + " 改动=" + (nr.file || "?") + " → 不自动排表，等 AI 调 dsh_xwide_thought_chain_restart_now");
          if (agent && typeof agent.inject === "function") {
            // 2026-12-02 修复：inject 必须传 message 对象（宿主持久化校验 inserted[] 每项须为 JSON 对象，
            // 裸字符串会写坏 session.v4.jsonl.zstd 导致整个会话加载失败——实测烧掉一个会话）。
            try {
              const txt = "【自动重启·待暗号】这条对话勾了「自动重启」，检测到插件 host 代码已改（" + path.basename(nr.file) + "）还没生效。本轮活干完后请调用工具 dsh_xwide_thought_chain_restart_now 交棒（＝对暗号），它才会排 7 秒倒计时整进程重启；没调就一律不重启，界面倒计时可点「取消」中止。";
              agent.inject({ content: [{ type: "text", text: txt }], source: { kind: "user" }, role: "user", id: (globalThis.crypto && globalThis.crypto.randomUUID) ? globalThis.crypto.randomUUID() : "xwide-restart-note-" + Date.now() });
            } catch (e) {}
          }
        } catch (e) { logBoot("autoRestart 异常（fail-open）：" + ((e && e.message) || e)); }
      });
      logBoot("host: 自动重启挂载（agent/turn-stopping，按会话勾选，默认不勾）");
    }

    const render = (_a, v) => [{ type: "text", text: String((v && v.text) || "") }];
    const out = { schema: { type: "object", additionalProperties: true }, render };

    const defs = [
      {
        name: "dsh_xwide_thought_chain",
        description: "取用 X-Wide 思考链的当前步骤清单（六步：冻结事实→量真形状→最小复现→单变量对照→判定器→交活闸）。传 problem=你正在查的问题，step=现在第几步。卡在某个点上、或者准备说「修好了」之前调用。",
        parameters: { type: "object", additionalProperties: false, properties: { problem: { type: "string", description: "一句话问题描述" }, step: { type: "number", description: "现在走到第几步（1–6）" } }, required: [] },
        output: out, timeoutMs: 20000, isConcurrencySafe: () => true,
        async execute(args) { const r = chainRun(args || {}, S); return { ok: true, text: r.text, steps: r.steps }; },
        presentCall: (a) => ({ card: "generic", title: "dsh_xwide_thought_chain", content: String((a && a.problem) || "取链") }),
        presentResult: (_a, r) => ({ card: "generic", title: "dsh_xwide_thought_chain", content: String((r && r.text) || "").slice(0, 2000) }),
      },
      {
        name: "dsh_xwide_thought_chain_selfcheck",
        description: "零依赖开机自检：①安装路径漂移（源码里的绝对路径字面量逐个查存在性）②配方清单缺件 ③版本三处一致 ④崩溃日志通道新鲜度 ⑤自身设置可读。DSH 升级／改名／换机后跑一次。默认只报问题 + 给命令，不自动改（safety.allowMutate=false）。",
        parameters: { type: "object", additionalProperties: false, properties: { json: { type: "boolean", description: "true=输出 JSON" }, deep: { type: "boolean", description: "true=顺带扫 profile 的 local-plugins（慢一点）" } }, required: [] },
        output: out, timeoutMs: 180000, isConcurrencySafe: () => true,
        async execute(args) { const a = args || {}; return await runSelfcheck(S, { json: !!a.json, deep: !!a.deep }); },
        presentCall: () => ({ card: "generic", title: "dsh_xwide_thought_chain_selfcheck", content: "开机自检" }),
        presentResult: (_a, r) => ({ card: "generic", title: "dsh_xwide_thought_chain_selfcheck", content: String((r && r.text) || "").slice(0, 3000) }),
      },
      {
        name: "dsh_xwide_thought_chain_config",
        description: "看/改本插件的微调设置（每项带说明）。show=true 列出全部项与当前值；set=某项名 + value=新值 当场生效并留备份（可用 dsh_xwide_thought_chain_rollback 退回）。",
        parameters: { type: "object", additionalProperties: false, properties: { show: { type: "boolean", description: "true=列出全部设置项 + 说明" }, set: { type: "string", description: "要改的项，如 selfcheck.pathDrift" }, value: { type: "string", description: "新值（布尔填 true/false）" } }, required: [] },
        output: out, timeoutMs: 20000, isConcurrencySafe: () => false,
        async execute(args) {
          const a = args || {};
          if (a.set !== undefined) return setSetting(String(a.set), a.value, S);
          const cur = loadSettings(config);
          const lines = ["X-Wide 思考链 v" + version + " 设置（存 data\\settings.json，profile 的 config 段可覆盖同名项）"];
          for (const m of SETTINGS_SCHEMA) lines.push("· " + m.key + " = " + JSON.stringify(cur[m.key]) + "（默认 " + JSON.stringify(m.def) + "）\n    " + m.desc);
          return { ok: true, text: lines.join("\n") };
        },
        presentCall: (a) => ({ card: "generic", title: "dsh_xwide_thought_chain_config", content: (a && a.set) ? String(a.set) : "列出设置" }),
        presentResult: (_a, r) => ({ card: "generic", title: "dsh_xwide_thought_chain_config", content: String((r && r.text) || "").slice(0, 3000) }),
      },
      {
        name: "dsh_xwide_thought_chain_rules",
        description: "规则库网上备份与发布（只有显式调用才跑 git，没有任何自动同步）。op=status 看工作区与上次快照差哪些行；snapshot=备份进私有仓（可传 note）；good=勾「我认为这是好状态」；publish=把方法白名单发公开仓（必须先 good，脱敏扫描零命中，且 confirm=true，否则拒绝）；restore=从私有仓拿回来（逐文件 .bak-时间戳＋sha256 校验，confirm=true）；pull-public=从公开库下载别人发布的那份方法到工作区（同样逐文件 .bak＋sha256 校验，需先填 rules.publicRepo，confirm=true）；list-good=列出已勾的好状态。",
        parameters: { type: "object", additionalProperties: false, properties: { op: { type: "string", description: "status|snapshot|good|publish|restore|list-good" }, note: { type: "string", description: "备注（snapshot/good 用）" }, tag: { type: "string", description: "restore：快照 tag；publish：要发的 good id" }, confirm: { type: "boolean", description: "publish/restore 必须 true 才动手" } }, required: ["op"] },
        output: out, timeoutMs: 300000, isConcurrencySafe: () => false,
        async execute(args) {
          const a = args || {};
          const cfg = rulesCfg(S);
          const op = String(a.op || "status");
          if (op === "status") { const r = rulesStatus(cfg); return { ok: r.ok, text: r.lines.join("\n") }; }
          if (op === "snapshot") { const r = rulesSnapshot(cfg, a.note); return { ok: r.ok, text: r.text }; }
          if (op === "good") { const r = rulesMarkGood(cfg, a.note); return { ok: r.ok, text: r.text }; }
          if (op === "list-good") { const g = goodList(cfg); return { ok: true, text: g.length ? g.map(x => x.id + " @ " + x.markedAt + (x.note ? " — " + x.note : "")).join("\n") : "还没勾过任何快照（勾了才允许发公开库）。" }; }
          if (op === "publish") { if (!a.confirm) return { ok: false, text: "发公开库＝往公网写东西，必须 confirm=true。先跑 op=status 看清要发什么；公开白名单见 rules.publicFiles。" }; const r = rulesPublishPublic(cfg, a.tag); return { ok: r.ok, text: r.text }; }
          if (op === "restore") { if (!a.confirm) return { ok: false, text: "恢复会写你工作区的规则文件（每个原件先 .bak-时间戳，sha256 全对才写）。先看 op=status，再 confirm=true。" }; const r = rulesRestore(cfg, a.tag); return { ok: r.ok, text: r.text }; }
          if (op === "pull-public") { if (!a.confirm) return { ok: false, text: "从公开库下载＝把别人发布的那份方法写进你工作区（每个原件先 .bak-时间戳，公开库内 sha256 全对才写）。先确认 rules.publicRepo 填对了，再 confirm=true。" }; const r = rulesPullPublic(cfg); return { ok: r.ok, text: r.text }; }
          return { ok: false, text: "不认识的 op：" + op + "（status|snapshot|good|publish|restore|list-good）" };
        },
        presentCall: (a) => ({ card: "generic", title: "dsh_xwide_thought_chain_rules", content: String((a && a.op) || "status") }),
        presentResult: (_a, r) => ({ card: "generic", title: "dsh_xwide_thought_chain_rules", content: String((r && r.text) || "").slice(0, 3000) }),
      },
      {
        name: "dsh_xwide_thought_chain_watchdog_scan",
        description: "扫一个目录里所有启动器（.bat/.cmd/.ps1/.lnk），并读当前活模型 id，吐出可直接粘进 watchdog.modelLaunchers 的候选清单——省得你手敲绝对路径。传 dir=启动器所在目录（例：你的启动器文件夹全路径）。只读不写、不拉起任何引擎。",
        parameters: { type: "object", additionalProperties: false, properties: { dir: { type: "string", description: "要扫的目录绝对路径" }, port: { type: "number", description: "读 /v1/models 的端口（默认取 watchdog.port）" } }, required: ["dir"] },
        output: out, timeoutMs: 20000, isConcurrencySafe: () => true,
        async execute(args) {
          const a = args || {};
          const dir = String(a.dir || "").trim();
          if (!dir) return { ok: false, text: "要传 dir=要扫的目录。" };
          let names;
          try { names = fs.readdirSync(dir); } catch (e) { return { ok: false, text: "扫目录失败：" + (e && e.message) + "（dir=" + dir + "）" }; }
          const exts = /\.(bat|cmd|ps1|lnk)$/i;
          const files = names.filter((n) => exts.test(n)).sort();
          const wdPort = Number(a.port) || S["watchdog.port"] || 8080;
          const active = await readActiveModel(wdPort, {});
          const lines = ["扫描目录：" + dir, "找到启动器 " + files.length + " 个："];
          for (const f of files) {
            const full = path.join(dir, f).replace(/\\/g, "\\");
            const nf = f.toLowerCase().replace(/[^a-z0-9]/g, "");
            const toks = active ? active.toLowerCase().split(/[-_.\s]+/).filter((t) => /[a-z]/.test(t) && t.length >= 3) : [];
            const mark = active && toks.some((t) => nf.indexOf(t.replace(/[^a-z0-9]/g, "")) >= 0) ? "  ← 疑似当前模型" : "";
            lines.push("· " + f + "  →  " + full + mark);
          }
          lines.push("");
          lines.push("把你要的填进 watchdog.modelLaunchers，形如：");
          lines.push(JSON.stringify(files.length ? { [active || "<模型id>"]: path.join(dir, files[0]).replace(/\\/g, "\\") } : {}, null, 0));
          lines.push("（每个模型 id 来自 /v1/models；当前活模型=" + (active || "(读不到，8080 没起)") + "）");
          return { ok: true, text: lines.join("\n"), files, active };
        },
        presentCall: (a) => ({ card: "generic", title: "dsh_xwide_thought_chain_watchdog_scan", content: String((a && a.dir) || "扫启动器") }),
        presentResult: (_a, r) => ({ card: "generic", title: "dsh_xwide_thought_chain_watchdog_scan", content: String((r && r.text) || "").slice(0, 3000) }),
      },
      {
        name: "dsh_xwide_thought_chain_diffcheck",
        description: "diff+语法检查，减少细细节修改的错误循环：治「说改了、实际没执行＝白烧算力」。对 git 仓库：claims 声称项逐个核验是否真出现在改动清单（说改了 X、git 里没有＝GATE FAIL），改动文件逐个过语法闸（js/cjs/mjs→node --check，json→JSON.parse，py→py_compile），全绿才 GATE PASS。AI 每说完一轮「我改了 X」立刻调一次，绿了才 commit。传 repo=仓库目录（留空用设置 diffcheck.repo）。只读不改任何文件。",
        parameters: { type: "object", additionalProperties: false, properties: { repo: { type: "string", description: "要验收的 git 仓库绝对路径（留空＝设置里的 diffcheck.repo）" }, claims: { type: "array", items: { type: "string" }, description: "AI 声称改过的文件清单（相对仓库路径或绝对路径），逐个核验盘上是否真有改动" } }, required: [] },
        output: out, timeoutMs: 60000, isConcurrencySafe: () => true,
        async execute(args) {
          const a = args || {};
          if (S["diffcheck.enabled"] === false) return { ok: false, text: "diffcheck 开关已关（设置页⑦组勾回开关才用）。" };
          return await diffCheck({ repo: String(a.repo || "").trim(), claims: Array.isArray(a.claims) ? a.claims : [] });
        },
        presentCall: (a) => ({ card: "generic", title: "dsh_xwide_thought_chain_diffcheck", content: String((a && a.repo) || "diff+语法检查") }),
        presentResult: (_a, r) => ({ card: "generic", title: "dsh_xwide_thought_chain_diffcheck", content: String((r && r.text) || "").slice(0, 3000) }),
      },
      {
        name: "dsh_xwide_thought_chain_obey",
        description: "照做闸（gate obey）：治「用户指着一处、AI 改了另一处」。它不看你说什么，只比对改后的盘上文件——C1 用户要的值真在盘上；C2 它落在用户指的锚点作用域里（不是旁边的共享函数）；C3 用户明说的方案里的字面量也落了（换方案＝红）；C4 运行产物里的版本戳对得上（防跑旧版）。全部通过才 GATE PASS；没过就是本次交付不成立，禁止说「完成／已改好」。说「改好了」之前必须调一次。给不了锚点或值＝NEED_EVIDENCE，不算过。",
        parameters: {
          type: "object", additionalProperties: false,
          properties: {
            verbatim: { type: "string", description: "用户原话（逐字复制他说的那句，别改写）。用于抽「他要什么值」和留痕。" },
            files: { type: "array", items: { type: "string" }, description: "你这一轮改过的文件（绝对路径或相对 repo）。闸只读这些文件。" },
            expect: { type: "string", description: "用户要落的具体值，逗号分隔（如 \"#17181A\" 或 \"max-height:55vh\"）。不填＝从 verbatim 里自动抽颜色/尺寸/引号值，抽不到就判 NEED_EVIDENCE。" },
            anchor: { type: "string", description: "用户指的那一处：CSS 选择器（.dsh-ann-num）、函数（fn:inkSafe）、行号（L1336 或 1330-1345）。必填，闸不猜。" },
            plan: { type: "string", description: "用户明说的实现方案（可选，如「把底色改成 #17181A」）。给了就查方案里的字面量有没有也落在锚点内——换方案会被判红。" },
            window: { type: "number", description: "锚点是选择器时上下各算几行（默认取设置 obey.window）。" },
            repo: { type: "string", description: "相对路径的基准目录（默认当前工作目录）。" },
            stamp: { type: "string", description: "（可选）版本戳，如 \"v1.7.5 · 2026-11-29\"。配 liveFile 用。" },
            liveFile: { type: "string", description: "（可选）运行产物/被加载的那份文件。stamp 不在里面＝界面跑的是旧版。" },
            shotFile: { type: "string", description: "（显示类必填）用户截图的绝对路径。改字色/位置/控件/对齐这类判据在屏幕上的活，C5 要核：没图＝NEED_EVIDENCE；图的时间早于改动落盘＝判红（拿旧图当验收）。" },
            display: { type: "boolean", description: "（可选）显式声明是否显示类交付；不填＝从 verbatim 自动判（含「看不清/颜色/位置/按钮/对齐」等词算显示类）。false＝不生成 C5 判据。" },
            op: { type: "string", description: "check（默认）｜status 只看上次状态｜reset 清空状态" },
          },
          required: [],
        },
        output: out, timeoutMs: 30000, isConcurrencySafe: () => true,
        async execute(args) {
          const a = args || {};
          if (!S["obey.enabled"] && String(a.op || "check") !== "status") return { ok: false, text: "照做闸已关闭（设置 obey.enabled=false）。" };
          const r = gateObey({
            verbatim: a.verbatim, files: a.files, expect: a.expect, anchor: a.anchor, plan: a.plan,
            window: a.window === undefined ? S["obey.window"] : a.window,
            repo: a.repo, stamp: a.stamp, liveFile: a.liveFile, op: a.op,
            shotFile: a.shotFile, display: a.display,
            stateDir: path.join(DATA, "gate-obey"),
          });
          logBoot("obey: " + (r.verdict || "?") + (a.anchor ? " anchor=" + String(a.anchor).slice(0, 40) : ""));
          let hard = "";
          if (String(a.op || "check") === "status") {
            // 硬闸状态（0.1.38）：能看到「本轮还压着一笔没结的交付」以及最近 3 条拦截记录
            try {
              const armed = HARDGATE ? HARDGATE.readArmed() : JSON.parse(fs.readFileSync(path.join(DATA, "hardgate", "armed.json"), "utf8"));
              hard = "\n\n【硬闸】" + (armed
                ? "压着 1 笔未结交付（" + (armed.ts || "") + " 记录，已注入 " + Number(armed.inject || 0) + " 次）：" + String(armed.verbatim || "").slice(0, 80)
                : "空（没有未结交付）") + "\n日志：" + path.join(DATA, "hardgate", "hardgate.log");
            } catch { hard = ""; }
          }
          return { ok: r.ok, text: r.text + hard, verdict: r.verdict };
        },
        presentCall: (a) => ({ card: "generic", title: "dsh_xwide_thought_chain_obey", content: String((a && a.anchor) || "照做闸") }),
        presentResult: (_a, r) => ({ card: "generic", title: "dsh_xwide_thought_chain_obey", content: String((r && r.text) || "").slice(0, 3000) }),
      },
      {
        name: "dsh_xwide_thought_chain_rollback",
        description: "退回机制：restore=true 把设置退到上一份备份；list=true 看账本（每次改动的 from/to 与备份路径）。本插件只写自己的 data\\ 目录，profile 配置一律只读。",
        parameters: { type: "object", additionalProperties: false, properties: { restore: { type: "boolean", description: "true=退回上一份设置备份" }, list: { type: "boolean", description: "true=打印改动账本" } }, required: [] },
        output: out, timeoutMs: 30000, isConcurrencySafe: () => false,
        async execute(args) {
          const a = args || {};
          if (a.restore) return rollbackLast();
          try {
            const raw = fs.readFileSync(JOURNAL, "utf8").trim().split(/\r?\n/).filter(Boolean);
            const tail = raw.slice(-Math.max(1, Number(S["chain.maxFindings"]) || 12));
            return { ok: true, text: "账本 " + raw.length + " 条，最近 " + tail.length + " 条：\n" + tail.map(l => l.slice(0, 240)).join("\n") };
          } catch { return { ok: true, text: "账本是空的（还没改过任何设置）" }; }
        },
        presentCall: (a) => ({ card: "generic", title: "dsh_xwide_thought_chain_rollback", content: (a && a.restore) ? "退回上一份" : "看账本" }),
        presentResult: (_a, r) => ({ card: "generic", title: "dsh_xwide_thought_chain_rollback", content: String((r && r.text) || "").slice(0, 3000) }),
      },
      {
        name: "dsh_xwide_thought_chain_configguard",
        description: "引擎配置（F:\\Strata-*\\*.json）的唯一合法写口 + 体检 + 回滚。治「一条 -replace 抛错、变量是 $null、下一条语句照跑，把 3500 字节配置写成 3 字节、8080 掉线 40 分钟」。改任何引擎参数都走这里：先备份并读回校验 → 内存里改对象（禁字符串替换）→ 断言 args 条数不变＋目标值正确 → 无 BOM 落盘 → 复读，不过就自动还原。传 path=配置文件；get=true 只读看当前值；validate=true 体检；patrol=true 巡检设置 configguard.paths 列的全部配置（坏的就近复原）；restore=某个 .bak-* 的完整路径做手工回滚；否则用 flag+value 改一个键（flag 填 \"--kv\" 这类开关或 \"engine_silence_s\" 这类顶层键）。dryRun=true 只算不写。",
        parameters: { type: "object", additionalProperties: false, properties: {
          path: { type: "string", description: "引擎配置 JSON 的绝对路径" },
          get: { type: "boolean", description: "true=只读：念出当前关键值与可回滚备份清单" },
          validate: { type: "boolean", description: "true=只做体检（存在/≥200B/无BOM/能解析/args够/--kv合法）" },
          patrol: { type: "boolean", description: "true=巡检设置 configguard.paths 里全部文件，坏的就近复原" },
          flag: { type: "string", description: "要改的键：\"--kv\" 这类 args 开关，或 \"engine_silence_s\" 这类顶层键" },
          value: { type: "string", description: "新值（数字也填字符串，内部按数值判）" },
          legalValues: { type: "string", description: "--kv 合法值表，逗号分隔；留空用设置里的表" },
          restore: { type: "string", description: "手工回滚：传某个 .bak-* 备份的完整路径" },
          dryRun: { type: "boolean", description: "true=走完全部断言但不落盘" }
        }, required: [] },
        output: out, timeoutMs: 30000, isConcurrencySafe: () => false,
        async execute(args) {
          const a = args || {};
          const opts = {
            minArgs: Number(S["configguard.minArgs"]) || 40,
            legalValues: String(a.legalValues || "").trim() || String(S["configguard.kvLegal"] || "fp16,int8,q4_0,k8v4"),
            logPath: path.join(DATA, "configguard.log"),
            injectLog: logBoot,
            autoRestore: S["configguard.autoRestore"] !== false,
          };
          if (a.patrol) {
            const list = String(S["configguard.paths"] || "").split(/[;\n]/).map((s) => s.trim()).filter(Boolean);
            if (!list.length) return { ok: false, text: "设置 configguard.paths 是空的——巡检不知道守谁（故意不瞎猜路径）。" };
            const r = patrol(list, opts);
            return { ok: r.ok, text: "巡检 " + list.length + " 个文件：\n" + r.text };
          }
          const file = String(a.path || "").trim();
          if (!file) return { ok: false, text: "缺 path=引擎配置 JSON 的绝对路径。" };
          if (a.restore) {
            const bak = String(a.restore).trim();
            const bv = validateConfig(bak, opts);
            if (!bv.ok) return { ok: false, text: "拒绝回滚：那份备份自己体检就没过（" + bv.reason + "）。" };
            try {
              fs.writeFileSync(file, fs.readFileSync(bak, "utf8"), "utf8");
              const pv = validateConfig(file, opts);
              return pv.ok
                ? { ok: true, text: "已回滚 " + file + " <- " + bak + "（复读体检 PASS，bytes=" + pv.bytes + " args=" + pv.argsCount + "）" }
                : { ok: false, text: "回滚后复读体检不过：" + pv.reason };
            } catch (e) { return { ok: false, text: "回滚失败：" + (e && e.message) }; }
          }
          if (a.validate) {
            const v = validateConfig(file, opts);
            return { ok: v.ok, text: (v.ok ? "PASS " : "FAIL reason=" + v.reason + " ") + file + " bytes=" + (v.bytes || "?") + " args=" + (v.argsCount || "?") + " kv=" + (v.kv || "-") + " 首3字节=" + (v.first3 || "-") };
          }
          if (a.get || !a.flag) return inspect(file, []);
          if (!a.value && a.value !== 0) return { ok: false, text: "改了 flag 就得给 value。想只读就传 get=true。" };
          const r = safeWrite(file, a.flag, a.value, { ...opts, dryRun: !!a.dryRun });
          return { ok: r.ok, text: r.text };
        },
        presentCall: (a) => ({ card: "generic", title: "dsh_xwide_thought_chain_configguard", content: String((a && (a.flag ? a.flag + "=" + a.value : a.path)) || "引擎配置守卫") }),
        presentResult: (_a, r) => ({ card: "generic", title: "dsh_xwide_thought_chain_configguard", content: String((r && r.text) || "").slice(0, 3000) }),
      },
      {
        // 刀6：用户侧经验库的记入口。被纠正当场记一条（触发/做错/做对/读数/规则），第二次重犯自动升硬线，下一轮注入段就带出来
        name: "dsh_xwide_thought_chain_lesson",
        description: "记一条「做错→做对」经验进用户经验库（data\\lessons-user.json）。被用户纠正、或复盘找到可复用的教训时当场调用；五字段要齐，缺了会打回。同一件事再犯第二次自动合并计数并升为硬线条目（下一轮注入带上）。传 prune=条数 则裁到最近 N 条。",
        parameters: { type: "object", additionalProperties: false, properties: { when: { type: "string", description: "触发场景（什么时候会撞上这件事）" }, wrong: { type: "string", description: "做错了什么（当时的实际行为）" }, right: { type: "string", description: "做对的做法" }, evidence: { type: "string", description: "读数证据（截图/DOM/日志/字节数，别写印象）" }, rule: { type: "string", description: "蒸出来的规则（一句可执行的话，下次照做）" }, prune: { type: "number", description: "传数字＝不新增，裁到最近 N 条（旧的删掉）" } }, required: [] },
        output: out, timeoutMs: 10000, isConcurrencySafe: () => false,
        async execute(args) {
          const a = args || {};
          if (a.prune) return pruneUser(DATA, a.prune);
          const r = addUser(DATA, a);
          if (r.ok) note("lesson.add", { rule: String(a.rule || "").slice(0, 80) });
          return r;
        },
        presentCall: (a) => ({ card: "generic", title: "dsh_xwide_thought_chain_lesson", content: String((a && a.rule) || (a && a.prune ? "裁剪到 " + a.prune + " 条" : "记经验")) }),
        presentResult: (_a, r) => ({ card: "generic", title: "dsh_xwide_thought_chain_lesson", content: String((r && r.text) || "").slice(0, 1000) }),
      },
      {
        // 暗号闸（2026-12-03 用户定）：勾了＝授权，本工具被调用＝时机。活真干完我才调它，于是再也不会腰斩。
        name: "dsh_xwide_thought_chain_restart_now",
        description: "交棒重启宿主（暗号）。只在「本轮活已全部干完、且这条对话勾了『自动重启』」时调用一次：调用＝对暗号登记，倒计时（秒数＝设置项 ui.restartDelaySec「重启倒数记时」，默认 30 秒）在**本轮真正结束时**才起算（不是调用那一刻，所以不会打断输出）。没勾＝拒绝；不需要重启时不登记。绝不在活没干完时调用。",
        parameters: { type: "object", additionalProperties: false, properties: { note: { type: "string", description: "一句话说明为什么现在可以重启（改动落在哪个文件）" } }, required: [] },
        output: out, timeoutMs: 15000, isConcurrencySafe: () => false,
        async execute(args) {
          const sid = lastSid();
          if (!sid) return { ok: false, text: "REFUSED 没有权威会话 id（宿主还没给过 sid），不排表" };
          const onNow = autoGet({ dataDir: DATA, sid }).on;
          if (loadSettings()["ui.autoRestartToggle"] === false) { logBoot("codeword 拒绝（设置里已关掉自动重启）sid=" + sid); return { ok: false, refused: "ui-off", text: "REFUSED 设置里已关掉「自动重启」（⑫ 界面显隐），这条链停用" }; }
          if (!onNow) return { ok: false, text: "REFUSED sid=" + sid + " 这条对话没勾「自动重启」，不排表" };
          const nr = needsRestart({ pluginRoot: HERE });
          if (!nr.needed) return { ok: true, text: "不需要重启（host 代码没有未生效的改动），没排表" };
          // 只登记，不在此起表——起跑线挪到本轮结束的 turn-stopping（见上面 CODEWORD 注释的实测病根）
          CODEWORD = sid;
          logBoot("codeword 暗号命中（登记，等本轮结束起表）sid=" + sid + " 改动=" + (nr.file || "?") + " note=" + String((args && args.note) || "").slice(0, 80));
          return { ok: true, text: "已对暗号：本轮结束时才起 " + RESTART_DELAY() + " 秒倒计时（秒数＝设置项 ui.restartDelaySec，默认 30；不是现在起算），界面可点「取消」中止。改动=" + (nr.file || "?") };
        },
        presentCall: (a) => ({ card: "generic", title: "dsh_xwide_thought_chain_restart_now", content: "交棒重启宿主（暗号）" + String((a && a.note) || "") }),
        presentResult: (_a, r) => ({ card: "generic", title: "dsh_xwide_thought_chain_restart_now", content: String((r && r.text) || "").slice(0, 600) }),
      },
    ];

    for (const d of defs) ctx.tools.register(d);
    logBoot("host: apply 开跑，注册 " + defs.length + " 个工具");
    console.log("[" + name + "] v" + version + " 已注册 " + defs.length + " 个工具（零依赖内核 lib\\selfcheck.mjs）");

    // ⑥ 8080 看门狗：默认关（自杀红线——开启＝授权自动重启聊天后端）。逻辑全在 lib/watchdog.mjs。
    if (S["watchdog.enabled"]) {
      try {
        const wdLog = String(S["watchdog.logPath"] || "").trim() || path.join(DATA, "watchdog.log");
        const wdPort = S["watchdog.port"];
        const localRouteOnly = !!S["watchdog.localRouteOnly"];
        // 云端路由休眠闸：读 cordis.patch.yml，判当前聊天 baseURL 是否指向本地(localhost/127.0.0.1):wdPort。
        // 读不到文件/解析失败 → 当作本地（保持看守，安全侧偏保守）。判据搬自 selfcheck C7。
        const patchYml = path.join(PKG, "..", "..", "cordis.patch.yml");
        function routeIsLocal() {
          if (!localRouteOnly) return true;
          try {
            const txt = fs.readFileSync(patchYml, "utf8");
            const re = /https?:\/\/(?:localhost|127\.0\.0\.1):(\d{1,5})/g;
            let m, hit = false;
            while ((m = re.exec(txt))) { if (Number(m[1]) === Number(wdPort)) { hit = true; break; } }
            return hit;
          } catch { return true; }
        }
        const wd = createWatchdog({
          port: wdPort, downChecks: S["watchdog.downChecks"], cooldownSec: S["watchdog.cooldownSec"],
          maxPerHour: S["watchdog.maxPerHour"], launcher: String(S["watchdog.launcher"] || "").trim(),
          modelLaunchers: String(S["watchdog.modelLaunchers"] || "").trim(),
          dryRun: !!S["watchdog.dryRun"], logPath: wdLog, fallbackLog: path.join(DATA, "watchdog.local.log"), injectLog: logBoot,
        });
        const iv = Math.max(15, Number(S["watchdog.intervalSec"]) || 60) * 1000;
        let asleepLogged = false;
        const timer = setInterval(() => {
          if (!routeIsLocal()) {
            if (!asleepLogged) { logBoot("host: 看门狗休眠（路由 baseURL 不指向本地 " + wdPort + "，疑似云端模型）"); asleepLogged = true; }
            return;
          }
          if (asleepLogged) { logBoot("host: 看门狗苏醒（路由指回本地 " + wdPort + "）"); asleepLogged = false; }
          wd.tick();
        }, iv);
        if (typeof timer.unref === "function") timer.unref(); // 别让看守定时器拖住宿主退出
        logBoot("host: 看门狗已启动 port=" + wdPort + " interval=" + iv / 1000 + "s launcher=" + (S["watchdog.launcher"] || "(未配置，仅探测)") + " modelLaunchers=" + (String(S["watchdog.modelLaunchers"] || "").trim() ? "已配" : "无") + " localRouteOnly=" + localRouteOnly + " dryRun=" + !!S["watchdog.dryRun"]);
        console.log("[" + name + "] 看门狗已启动（自发现选模型），port=" + wdPort);
      } catch (e) {
        logBoot("host: 看门狗启动失败：" + (e && e.message));
        console.log("[" + name + "] 看门狗启动失败（不影响启动）：" + (e && e.message));
      }
    } else {
      logBoot("host: 看门狗未启用（watchdog.enabled=false）");
    }

    // ⑩ 引擎配置巡检：治「配置被写坏 → 引擎起不来 → 聊天掉线」。
    // 判据搬自 _config_guard\config-guard.ps1，自愈搬自 guard-loop.ps1，区别是它随宿主活著，
    // 不用另开一个 powershell 常驻进程（那个一重启就死、也没人拉它）。
    if (S["configguard.enabled"]) {
      try {
        const cgList = String(S["configguard.paths"] || "").split(/[;\n]/).map((s) => s.trim()).filter(Boolean);
        const cgOpts = {
          minArgs: Number(S["configguard.minArgs"]) || 40,
          legalValues: String(S["configguard.kvLegal"] || "fp16,int8,q4_0,k8v4"),
          logPath: path.join(DATA, "configguard.log"),
          injectLog: logBoot,
          autoRestore: S["configguard.autoRestore"] !== false,
        };
        if (!cgList.length) {
          logBoot("host: 引擎配置巡检没跑——configguard.paths 是空的（填 F:\\Strata-*\\*.json 才生效）");
        } else {
          const first = patrol(cgList, cgOpts);
          const cgIv = Math.max(30, Number(S["configguard.intervalSec"]) || 120) * 1000;
          const ctimer = setInterval(() => { try { patrol(cgList, cgOpts); } catch {} }, cgIv);
          if (typeof ctimer.unref === "function") ctimer.unref();
          logBoot("host: 引擎配置巡检已启动 files=" + cgList.length + " interval=" + cgIv / 1000 + "s autoRestore=" + cgOpts.autoRestore + " 首轮=" + (first.ok ? "全 PASS" : "有异常（见 configguard.log）"));
          console.log("[" + name + "] 引擎配置巡检已启动，守 " + cgList.length + " 个配置文件");
        }
      } catch (e) {
        logBoot("host: 引擎配置巡检启动失败：" + (e && e.message));
      }
    } else {
      logBoot("host: 引擎配置巡检未启用（configguard.enabled=false）");
    }

    // ⑧ 图像通道预热：引擎端口「断→通」时先热 vision，治冷启动第一张图卡 300 秒（默认开）。
    // 只发一张 32×32 测试图；同一轮引擎启动只热一次；任何失败只记日志不抛错。
    if (S["visionwarm.enabled"]) {
      try {
        const vwPort = Number(S["visionwarm.port"]) || 8080;
        const vwTimeout = Number(S["visionwarm.timeoutS"]) || 200;
        const warmer = createVisionWarmer({ port: vwPort, timeoutS: vwTimeout, settleSec: 2, log: logBoot });
        const vwIv = Math.max(10, Number(S["visionwarm.intervalSec"]) || 30) * 1000;
        const vtimer = setInterval(() => { Promise.resolve(warmer.tick()).catch(() => {}); }, vwIv);
        if (typeof vtimer.unref === "function") vtimer.unref(); // 别拖住宿主退出
        Promise.resolve(warmer.tick()).catch(() => {});          // 装载时先探一次（引擎已在跑就当场热）
        logBoot("host: 图像通道预热已启动 port=" + vwPort + " interval=" + vwIv / 1000 + "s timeout=" + vwTimeout + "s");
        console.log("[" + name + "] 图像通道预热已启动，port=" + vwPort);
      } catch (e) {
        logBoot("host: 图像通道预热启动失败：" + (e && e.message));
        console.log("[" + name + "] 图像通道预热启动失败（不影响启动）：" + (e && e.message));
      }
    } else {
      logBoot("host: 图像通道预热未启用（visionwarm.enabled=false）");
    }

    // ⑨ LLM 反代流水：本机 proxyPort 收请求 → 转发真引擎 → 逐条记 data\llm_flow.jsonl，专抓「正文为空 / compTok=0」。
    // 前提＝cordis.patch.yml 的 baseURL 指到本端口；反代挂了宿主会直接报连不上（不静默）。
    if (S["llmflow.enabled"]) {
      try {
        const r = startLlmProxy({ listenPort: Number(S["llmflow.proxyPort"]) || 8097, upstreamPort: Number(S["llmflow.port"]) || 8080, file: path.join(DATA, "llm_flow.jsonl"), log: logBoot });
        logBoot("host: LLM 反代 " + r);
      } catch (e) {
        logBoot("host: LLM 反代启动失败：" + (e && e.message));
      }
    } else {
      logBoot("host: LLM 反代未启用（llmflow.enabled=false）");
    }

    // 界面设置面板：命名空间＝entry id（xwide-thought-chain），schema 由 SETTINGS_SCHEMA 生成，每项带说明
    try {
      if (typeof ctx.inject === "function") {
        ctx.inject(["settings"], (sctx) => {
          const settings = sctx && sctx.settings;
          if (typeof (settings && settings.register) !== "function") { logBoot("host: 无 settings.register 服务，跳过命名空间注册"); console.log("[" + name + "] 本机宿主无 settings.register，跳过界面设置"); return; }
          const props = {}, base = {};
          // 标题优先用中文 label（2026-12-03 用户原话「一个『重启倒数记时』默认30秒」：他要的是看得懂的名字，
          //   不是键名）；没写 label 的项照旧显示键名，并在括号里带上键名便于对账。
          for (const m of SETTINGS_SCHEMA) { props[m.key] = { type: m.type, default: m.def, title: m.label ? m.label + "（" + m.key + "）" : m.key, description: m.desc }; base[m.key] = S[m.key]; }
          try {
            settings.register("xwide-thought-chain", { type: "object", additionalProperties: false, title: "X-Wide 思考链 v" + version, properties: props }, { base });
            logBoot("host: settings.register OK（命名空间 xwide-thought-chain，" + Object.keys(props).length + " 项）");
          } catch (e2) { logBoot("host: settings.register 抛异常：" + (e2 && e2.message)); throw e2; }
        });
      }
    } catch (e) { logBoot("host: settings 分支失败：" + (e && e.message)); console.log("[" + name + "] settings.register 失败（不影响启动）：" + (e && e.message)); }

    // 界面表单的读写通道：POST /api/xwide/settings。鉴权全在内核（Host/Origin 栅栏＋cookie，
    // 非 owner 直接 403），插件侧不加第二道——照样本实测结论：加了会因为拿不到 peer 参数把功能整个关死。
    try {
      ctx.inject(["connection"], (sctx) => {
        const c = sctx && sctx.connection;
        if (!c || !c.fetch || typeof c.fetch.register !== "function") { logBoot("host: 无 connection.fetch.register 服务，跳过读写通道"); console.log("[" + name + "] 本机宿主无 connection.fetch.register，跳过界面读写通道"); return; }
        const reply = (obj) => new Response(JSON.stringify(obj), { status: 200, headers: { "content-type": "application/json; charset=utf-8" } });
        const dispose = c.fetch.register({
          path: "/api/xwide/settings",
          methods: ["POST"],
          requestBody: "buffered",
          async fetch(request) {
            try {
              const body = await request.json().catch(() => ({}));
              const action = String((body && body.action) || "get");
              // 客户端心跳与自报错误：证明 web 侧真装载了（以及槽注册时抛了什么）
              if (action === "ping") { logBoot("client: 心跳到达（客户端半部已装载）"); return reply({ ok: true, version }); }
              if (action === "client-error") { logBoot("client: 注册报错自报 -> " + String((body && body.msg) || "").slice(0, 400)); return reply({ ok: true }); }
              logBoot("route: action=" + action + (body && body.key ? " key=" + body.key : ""));
              if (action === "set") {
                const r = setSetting(String(body.key), body.value, S);
                return reply({ ok: r.ok, text: r.text, cur: loadSettings(config) });
              }
              if (action === "apply-preset") return reply(applyPreset(String(body.name || ""), config));
              if (action === "save-preset") return reply(savePreset(String(body.name || ""), config));
              if (action === "delete-preset") return reply(deletePreset(String(body.name || "")));
              if (action === "slowcheck") { const r = slowCheck(config); return reply({ ok: true, lines: r.lines, cur: loadSettings(config) }); }
              if (action === "about") { const r = about(config); return reply({ ok: true, lines: r.lines, cur: loadSettings(config) }); }
              if (action === "rules") {
                const cfgR = rulesCfg(loadSettings(config));
                const op = String(body.op || "status");
                let r;
                if (op === "snapshot") r = rulesSnapshot(cfgR, body.note);
                else if (op === "good") r = rulesMarkGood(cfgR, body.note);
                else if (op === "publish") r = body.confirm === true ? rulesPublishPublic(cfgR, body.tag) : { ok: false, text: "发公开库需要 confirm=true：界面上先勾「我认为这是好状态」再点发布。" };
                else if (op === "restore") r = body.confirm === true ? rulesRestore(cfgR, body.tag) : { ok: false, text: "恢复会写你工作区的规则文件（原件先 .bak），需二次确认。" };
                else if (op === "pull-public") r = body.confirm === true ? rulesPullPublic(cfgR) : { ok: false, text: "从公开库下载会写你工作区的方法文件（原件先 .bak，sha256 全对才写），需二次确认。" };
                else { const st0 = rulesStatus(cfgR); r = { ok: st0.ok, text: st0.lines.join("\n") }; }
                logBoot("route: rules op=" + op + " ok=" + r.ok);
                return reply({ ok: r.ok, text: r.text, rulesState: rulesStateOf(cfgR), cur: loadSettings(config) });
              }
              if (action === "scan-launchers") {
                const dir = String(body.dir || S["watchdog.scanDir"] || "").trim();
                if (!dir) return reply({ ok: false, text: "要先填扫描目录（watchdog.scanDir）。", files: [] });
                let names = [];
                try { names = fs.readdirSync(dir); } catch (e) { return reply({ ok: false, text: "扫目录失败：" + ((e && e.message) || e) + "（dir=" + dir + "）", files: [] }); }
                const exts = body.all ? /\.(bat|cmd|ps1|lnk)$/i : /\.(bat|cmd)$/i;
                // 默认筛掉「明显不是启动器」的垃圾项（卸载/安装/自测/停止/状态/复制/ readme 这类），列表短好挑。
                // 勾「含杂项」(body.all)＝逃生门：连脚本一起列、且不筛垃圾，全给你看。
                const NOISE = /(uninstall|setup|install|readme|license|copy|backup|update|upgrade|version|selftest|self-test|doctor|status|stop|kill|shutdown|reboot|cleanup|reset)/i;
                const files = names.filter((n) => exts.test(n))
                  .filter((n) => body.all || !NOISE.test(n)).sort()
                  .map((n) => ({ name: n, path: path.join(dir, n) }));
                const wdPort = Number(S["watchdog.port"]) || 8080;
                const active = await readActiveModel(wdPort, {});
                logBoot("route: scan-launchers dir=" + dir + " 命中=" + files.length + " active=" + (active || "(无)"));
                return reply({ ok: true, files, active, dir });
              }
              if (action === "bootcheck") {
                if (S["bootcheck.enabled"] === false) return reply({ ok: false, lines: ["体检闸已关闭（勾上「重启前体检闸」开关才用）。"], checked: 0, badCount: 0, crashHits: 0 });
                const r = bootCheck({});
                logBoot("route: bootcheck ok=" + r.ok + " checked=" + r.checked + " bad=" + r.badCount + " crashHits=" + r.crashHits);
                return reply({ ok: r.ok, lines: r.lines, checked: r.checked, badCount: r.badCount, crashHits: r.crashHits });
              }
              if (action === "diffcheck-selftest") {
                const r = await diffCheck({ repo: path.join(HERE, "data", "rules-private"), claims: [] });
                logBoot("route: diffcheck-selftest verdict=" + (r.verdict || "?"));
                return reply({ ok: !!r.ok, text: r.text });
              }
              // 0.1.41「重启宿主」：改了 local-plugins 的 host 代码必须整进程重启（Ctrl+R 不重载插件模块）。
              // 勾选＝按会话记，落盘（用户原话：「只针对当前对话…下回重启当前对话，勾上了就是勾上了，没勾就是没勾」）
              // → 真源＝restart.mjs 的进程内存 Map；auto-restart.json 只是影子/审计，闸门不读它（A，2026-12-03）。
              if (action === "restart-state") {
                // 2026-12-02 病根：前端传的 sid 是从 URL/DOM 猜的（实测写成 b5fc9f8a…/session-10b3f346…），
                //   而 turn-stopping 检查用的是宿主真 id（session-2a18c327…）→ 两边不同键，勾选永远 false。
                //   host 侧 LAST_SID 才是权威，改成优先用它，前端传的只兜底。
                const sid = lastSid(); // 2026-12-03 授权收口：只认宿主权威 sid，不收 body.sid —— 收了就等于让调用方自选「按哪个会话的勾选」判断（实测传裸 uuid 脏键能把闸顶开）
                if (PENDING_ON !== null && sid) {
                  const want = PENDING_ON;
                  PENDING_ON = null;
                  const pr = autoSet({ dataDir: DATA, sid, on: want });
                  logBoot("route: 补勾 落盘 on=" + want + " sid=" + sid + " ok=" + pr.ok + "（点勾时宿主还没给 sid，现在补上）");
                }
                const a = autoGet({ dataDir: DATA, sid });
                const nr = needsRestart({ pluginRoot: HERE });
                return reply({ ok: true, sid, on: a.on, needed: nr.needed, file: nr.file, log: restartLog({ dataDir: DATA, n: 6 }).lines });
              }
              if (action === "arm-token") {
                // 领一次性凭据：只发新不旧,领一次换一次
                return reply({ ok: true, token: newArmToken() });
              }
              if (action === "restart-auto") {
                const wantOn = body.on === true;
                if (wantOn && String(body.armToken || "") !== ARM_TOKEN) {
                  logBoot("route: restart-auto 拒绝(缺一次性凭据或凭据已废) sid=" + lastSid());
                  return reply({ ok: false, on: false, text: "缺少有效的一次性凭据，未写入勾选" });
                }
                if (wantOn) newArmToken(); // 用过即废
                // 2026-12-02 病根：前端传的 sid 是从 URL/DOM 猜的（实测写成 b5fc9f8a…/session-10b3f346…），
                //   而 turn-stopping 检查用的是宿主真 id（session-2a18c327…）→ 两边不同键，勾选永远 false。
                //   host 侧 LAST_SID 才是权威，改成优先用它，前端传的只兜底。
                const sid = lastSid(); // 2026-12-03 授权收口：只认宿主权威 sid，不收 body.sid —— 收了就等于让调用方自选「按哪个会话的勾选」判断（实测传裸 uuid 脏键能把闸顶开）
                if (!sid) {
                  // 刚重启完、一个工具都没跑 ⇒ 宿主还没给 sid。以前这里直接 ok:false ⇒ 界面看着就是「勾不上」。
                  //   现在挂起这一次意图，等 restart-state（界面每秒在轮询）拿到权威 sid 时补落盘。
                  //   注：勾上方向的凭据已在上一步验过并作废，补勾不再二次验凭据（意图来自已过闸的那次点击，且仍只写宿主权威 sid）。
                  PENDING_ON = body.on === true;
                  logBoot("route: restart-auto 暂无 sid，挂起 on=" + PENDING_ON + " → 等界面轮询 restart-state 时补勾");
                  return reply({ ok: false, pending: true, on: PENDING_ON, text: "宿主还没给出会话 id，已挂起；我这边一跑起来就自动补勾（不用你再点）" });
                }
                const r = autoSet({ dataDir: DATA, sid, on: body.on === true });
                logBoot("route: restart-auto sid=" + sid + " on=" + (body.on === true) + " ok=" + r.ok + " 前端勾选框原值=" + (body.cbState === true ? "开" : body.cbState === false ? "关" : "?"));
                return reply({ ok: r.ok, on: body.on === true, sid, text: r.text });
              }
              // dryRun＝只验证脱离进程能活过宿主被杀，不动任何进程；手动真重启要 confirm=true（防误点掉会话）
              if (action === "restart") {
                // 2026-12-03 用户读数（原话）：「如果要是我没有勾的话，你也能调用它去重启，这是不对的。
                //   如果要是我没有勾选，你是不能够被调用的。」旧写法只认 confirm===true —— 任何能 POST
                //   这条路由的东西（包括 AI 自己发本机请求）都能拉起整进程重启，勾选形同虚设。
                //   现在把「本会话是否勾选」当硬闸：没勾一律拒绝并留日志。试运行同样要勾（它也会拉起 PowerShell）。
                //   人的正常操作不受影响：倒计时条上的「立即重启」只在自动链已排程时出现，而排程前提就是已勾选。
                const sidGate = lastSid(); // 同上：闸只认宿主权威 sid，AI 传任何 sid 都无效
                if (autoGet({ dataDir: DATA, sid: sidGate }).on !== true) {
                  logBoot("route: restart 拒绝（该会话未勾选自动重启）sid=" + sidGate + " dry=" + (body.dryRun === true) + " confirm=" + (body.confirm === true));
                  return reply({ ok: false, refused: "not-armed", text: "这条对话没勾「自动重启」，不允许从这里触发重启。" });
                }
                const dry = body.dryRun === true;
                if (!dry && body.confirm !== true) return reply({ ok: false, text: "重启会关掉当前窗口（本会话要重新打开），需二次确认。" });
                const r = requestRestart({ dataDir: DATA, delaySec: dry ? 6 : Number(body.delaySec) || 5, dryRun: dry, sid: sidGate });
                logBoot("route: restart dry=" + dry + " ok=" + r.ok + (r.exe ? " exe=" + r.exe : "") + (r.text ? " " + r.text : ""));
                return reply({ ok: r.ok, text: r.text, exe: r.exe || "", log: restartLog({ dataDir: DATA, n: 6 }).lines });
              }
              if (action === "restart-log") return reply({ ok: true, lines: restartLog({ dataDir: DATA, n: 12 }).lines, file: restartLog({ dataDir: DATA, n: 1 }).file, exe: hostExe() });
              // 2026-12-02 倒计时功能：界面轮询排程状态（还剩几秒），以及点「取消」终止排程。
              if (action === "restart-pending") return reply(Object.assign({ ok: true, show: loadSettings()["ui.autoRestartToggle"] !== false, showSum: loadSettings()["ui.summarizeButton"] !== false, showDbox: loadSettings()["ui.delayBoxOnChat"] !== false }, pendingState({ dataDir: DATA })));
              if (action === "dom-probe") { const txt = String((body && body.text) || "").slice(0, 400); logBoot("dom-probe 设置页实到组标题[" + txt.length + "]: " + txt); return reply({ ok: true }); }
              if (action === "restart-cancel") { const r = cancelRestart({ dataDir: DATA }); logBoot("route: restart-cancel ok=" + r.ok + " " + r.text); return reply({ ok: r.ok, text: r.text }); }
              return reply({
                ok: true, version, versionDate: BUILD_DATE,
                groups: SETTINGS_GROUPS,
                items: SETTINGS_SCHEMA.map(m => ({ key: m.key, type: m.type, group: m.group, min: m.min, max: m.max, def: m.def, desc: m.desc })),
                presets: allPresets(),
                lessons: readLessons(),
                rulesState: rulesStateOf(rulesCfg(loadSettings(config))),
                cur: loadSettings(config),
              });
            } catch (e) { logBoot("route: 异常 " + (e && e.message)); return reply({ ok: false, text: String((e && e.message) || e) }); }
          }
        });
        logBoot("host: 读写通道已注册 POST /api/xwide/settings");
        console.log("[" + name + "] 界面读写通道已注册 POST /api/xwide/settings（dispose=" + typeof dispose + "）");
      });
    } catch (e) { logBoot("host: 读写通道注册失败：" + (e && e.message)); console.log("[" + name + "] 界面读写通道注册失败（不影响启动）：" + (e && e.message)); }
    logBoot("host: apply 跑完");
  } catch (e) {
    // 装载失败绝不阻塞启动
    logBoot("host: 装载失败：" + (e && e.message));
    console.log("[" + name + "] 装载失败（不影响 DSH 启动）：" + (e && e.message));
  }
}

// 2026-12-03 暗号制验收探针（无害注释，唯一用途＝让 needsRestart 变 true，好跑通「交棒→7 秒倒计时」这条正向链）

// 2026-12-03 起跑线验收探针（无害注释）
