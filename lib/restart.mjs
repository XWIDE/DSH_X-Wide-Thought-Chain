// restart.mjs — 「重启宿主 DSH」能力（随插件分发，不依赖任何机器上的外部脚本）
//
// 为什么要它：改了 local-plugins 的 host 侧代码（index.js / lib\*.mjs）必须整进程重启才生效，
// Ctrl+R 只重载 Web 外壳、不重载插件模块（2026-12-01 实测）。以前让用户去命令行跑脚本＝多一道人工。
//
// 分发纪律（用户 2026-12-01 原话：「它这是插件的一部分…要按 local-plugins 插件的规范来做，能随插件一起分发」）：
//   ① 宿主 exe 一律现场认（process.execPath），绝不写死某台机器的盘符路径；
//   ② 需要 PowerShell 的部分由本模块**当场生成**到插件自己的 data\restart\，不落第三方目录；
//   ③ 生成的脚本纯 ASCII（Windows PowerShell 5.1 会把中文日志写成乱码——踩过）；
//   ④ 非 Windows / 认不出宿主（例如 electron.exe 开发态）→ 直接返回 unsupported，不动任何进程。
import fs from "node:fs";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";

const HELPER = "restart-host.ps1";
// 本进程启动时刻＝「改动是否已经生效」的分界线：比它新的 host 代码＝本次运行还没吃到，需要重启。
const BOOT_MS = Date.now();
export { BOOT_MS };

// 认宿主可执行文件：env 覆盖优先（开发态/改名场景），否则用当前进程的路径。
// 2026-12-02 补兜底（实测本机宿主装在 F:\deepseekharness\DeepSeek Harness.exe，而插件被独立 node
//   拉起跑时 process.execPath=node.exe → guard 拒绝 → 「排程 ok 但永不重启」）：
//   execPath 是通用名时，按候选安装目录探测真实本体；再不行扫活进程里带 DSH 特征的主 exe。
const GENERIC = /^(electron|node|nvim|code)\.exe$/i;
export function hostExe(env = process.env) {
  const pick = (p) => (typeof p === "string" && p.trim() && fs.existsSync(p.trim()) ? path.resolve(p.trim()) : "");
  const direct = pick(env.DSH_HOST_EXE) || pick(process.execPath);
  if (direct && !GENERIC.test(path.basename(direct))) return direct;
  // 次选：扫活进程里带 DSH 特征的主 exe（不依赖任何写死的盘符，随插件分发到别的机器也成立）
  try {
    const out = String(execFileSync("powershell.exe", ["-NoProfile", "-Command",
      "Get-Process | Where-Object { $_.Path -match 'Harness|DSH' } | Select-Object -First 1 -ExpandProperty Path"
    ], { encoding: "utf8", timeout: 8000 }) || "").trim().split(/\r?\n/)[0];
    const p = pick(out); if (p && !GENERIC.test(path.basename(p))) return p;
  } catch { /* 扫不到就算了 */ }
  // 末选：从环境变量推导常见安装位置。共享插件禁写死盘符/用户名（本机曾装在 F:\deepseekharness，
  //   但那只是本机事实，别人机器靠上面的活进程扫描命中；这里只留通用形状）。
  const trim = (v) => String(v || "").replace(/[\\/]+$/, "");
  const bases = [trim(env.LOCALAPPDATA) + "\\Programs", trim(env.ProgramFiles), trim(env["ProgramFiles(x86)"]), trim(env.SystemDrive) + "\\"].filter((s) => s && s !== "\\");
  const dirs = ["DeepSeek Harness", "DSH NEXT", "deepseekharness"];
  const names = ["DeepSeek Harness.exe", "DSH NEXT.exe"];
  for (const base of bases) for (const d of dirs) for (const n of names) {
    const p = pick(path.join(base, d, n)); if (p) return p;
  }
  return direct || "";
}

// 危险护栏：认出来的东西如果是个通用名字（electron/node），杀它会误伤别的程序 → 拒绝
function guard(exe) {
  const base = path.basename(exe).toLowerCase();
  if (/^(electron|node|nvim|code)\.exe$/.test(base)) return "认出的宿主是通用进程名 " + base + "（开发态？），为避免误杀其它程序已拒绝。要用的话设环境变量 DSH_HOST_EXE 指向真正的 DSH exe。";
  return "";
}

// 当场生成重启脚本（纯 ASCII；参数走命令行，不拼进脚本文本＝不会被路径里的引号打断）
function ensureHelper(dir, logFile) {
  const ps1 = [
    "param([string]$Exe,[int]$DelaySec=4,[string]$LogFile,[int]$DryRun=0,[string]$ExeFile='',[string]$Sid='')",
    "$ErrorActionPreference='Continue'",
    "function Log($m){ try{ Add-Content -Path $LogFile -Value (('['+(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')+'] ')+$m) -Encoding ASCII }catch{} }",
    // exe 路径含空格，命令行传参会被劈开；优先环境变量 DSH_RESTART_EXE（spawn 路），其次参数文件 ExeFile（WMI 路，本机 cmd.exe 包装被拦故不经 cmd）。
    "if($env:DSH_RESTART_EXE){$Exe=$env:DSH_RESTART_EXE}",
    "if($ExeFile -and (Test-Path -LiteralPath $ExeFile)){$Exe=((Get-Content -LiteralPath $ExeFile -TotalCount 1) -as [string]).Trim()}",
    "Log ('start delay='+$DelaySec+' dry='+$DryRun+' exe='+$Exe)",
    // 2026-12-03 authorization gate (moved into the template because L89 overwrites the .ps1 on every request;
    //   an AI launching this script straight via WMI never touches the host route, so the gate must live here).
    //   Requires an explicit -Sid that is present in auto-restart.json; otherwise refuse and leave a trace.
    "$gateFile=Join-Path (Split-Path -Parent $LogFile) 'auto-restart.json'",
    "try{",
    "  $armed=$false",
    "  if($Sid -and (Test-Path -LiteralPath $gateFile)){",
    "    $m=(Get-Content -LiteralPath $gateFile -Raw -Encoding UTF8 | ConvertFrom-Json)",
    "    if($m.PSObject.Properties.Name -contains $Sid){ $armed=$true }",
    "  }",
    "  if(-not $armed){ Log ('REFUSED(sid-not-armed) sid='+$Sid+' -> blocked: session not armed (also blocks AI launching this script via WMI)'); exit 2 }",
    "}catch{ Log ('REFUSED(gate-unreadable) '+$_.Exception.Message); exit 2 }",
    "if(-not (Test-Path $Exe)){ Log 'FAIL exe not found'; exit 1 }",
    "Start-Sleep -Seconds ([Math]::Max(1,$DelaySec))",
    "if($DryRun -eq 1){",
    "  $m = Join-Path (Split-Path -Parent $LogFile) ('survivor-'+(Get-Date -Format 'HHmmss')+'.txt')",
    "  Set-Content -Path $m -Value ('alive '+(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')) -Encoding ASCII",
    "  Log ('dryrun survivor='+$m); exit 0",
    "}",
    "$name=[System.IO.Path]::GetFileNameWithoutExtension($Exe)",
    "$pids=@()",
    "try{ $pids=@(Get-Process -Name $name -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id) }catch{}",
    "Log ('old pids='+($pids -join ','))",
    "try{ if($pids.Count -gt 0){ Stop-Process -Id $pids -Force -ErrorAction SilentlyContinue } }catch{}",
    "Start-Sleep -Seconds 5",
    "try{ Get-Process -Name $name -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue }catch{}",
    "Start-Sleep -Seconds 2",
    "try{",
    "  $p=Start-Process -FilePath $Exe -WorkingDirectory (Split-Path -Parent $Exe) -PassThru",
    "  Start-Sleep -Seconds 12",
    "  if(Get-Process -Id $p.Id -ErrorAction SilentlyContinue){ Log ('OK new_main_pid='+$p.Id) } else { Log 'FAIL relaunch died' }",
    "}catch{ Log ('FAIL relaunch: '+$_.Exception.Message) }",
    "Log 'done'",
    "",
  ].join("\r\n");
  const f = path.join(dir, HELPER);
  fs.writeFileSync(f, ps1, { encoding: "ascii" });
  return f;
}

// powershell.exe 的绝对路径：裸名靠 PATH，受限环境（沙箱/服务态）里 PATH 可能没有它，
// 那时 spawn 只会异步抛 ENOENT，父进程早退了根本看不见（2026-12-01 实测：日志一个字都没落）。
function psExe() {
  const roots = [process.env.SystemRoot || "C:\\Windows", "C:\\Windows"];
  for (const r of roots) {
    const p = path.join(r, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    if (fs.existsSync(p)) return p;
  }
  return "powershell.exe";
}

// 请求重启。dryRun=true 只验证「这个脱离进程能不能活过宿主被杀」，不动任何进程。
// 闸拒绝时留痕：写进 restart.log，让任何一次"想重启但没资格"都留下不可擦除的记录
function refuseRestart(dataDir, why) {
  try { fs.appendFileSync(path.join(dataDir || "", "restart", "restart.log"), "[" + new Date().toISOString() + "] GATE-REFUSED " + why + "\n", "utf8"); } catch (e) {}
  return { ok: false, refused: "not-armed", text: "已拒绝排程重启：" + why + "（这条对话没勾「自动重启」，只能你自己手动重启。）" };
}

export function requestRestart({ dataDir, delaySec = 4, dryRun = false, sid = "" } = {}) {
  if (process.platform !== "win32") return { ok: false, text: "当前系统不是 Windows，重启能力未启用。" };
  // 2026-12-03 授权收口（用户原话：「不是只要不勾那个勾，不管怎么样，只能手动重启吗」）：
  //   v0.1.45 的硬闸只装在宿主路由上，AI 用 WMI 直接拉起 restart-host.ps1 就绕过去了（实测
  //   restart.log 两条 manual-by-agent #4/#5 而 boot.log 同期 勾=false）。闸下沉到本函数：
  //   没有权威 sid、或该 sid 没勾选 ⇒ 一律拒绝，且这条拒绝写进 restart.log 留痕。
  const gateSid = String(sid || "");
  if (!gateSid) return refuseRestart(dataDir, "缺少会话 id，拒绝排程重启（不许匿名请求）");
  if (!autoGet({ dataDir, sid: gateSid }).on) return refuseRestart(dataDir, "会话 " + gateSid.slice(0, 28) + " 未勾选自动重启，拒绝排程");
  const exe = hostExe();
  if (!exe) return { ok: false, text: "认不出宿主 exe（process.execPath 不存在）。设 DSH_HOST_EXE 指向 DSH 本体后重试。" };
  const bad = guard(exe);
  if (bad) return { ok: false, text: bad, exe };
  let dir;
  try {
    dir = path.join(dataDir, "restart");
    fs.mkdirSync(dir, { recursive: true });
  } catch (e) { return { ok: false, text: "建 data\\restart 失败：" + String(e && e.message || e) }; }
  const logFile = path.join(dir, "restart.log");
  let helper;
  try { helper = ensureHelper(dir, logFile); } catch (e) { return { ok: false, text: "生成重启脚本失败：" + String(e && e.message || e) }; }
  // 先在盘上记一笔「谁在什么时候请求了重启」：脱离进程万一没活下来，这行就是唯一证据
  const stamp = () => { try { fs.appendFileSync(logFile, "[" + new Date().toISOString() + "] REQUESTED dry=" + (dryRun ? 1 : 0) + " delay=" + delaySec + " exe=" + exe + "\n", "ascii"); } catch (e) {} };
  stamp();
  // exe 含空格：spawn 路走环境变量 DSH_RESTART_EXE；WMI 路走参数文件 ExeFile
  //   （本机实测 WMI+cmd.exe 包装被拦、WMI+powershell -File 可用，故不经 cmd）。
  const ps = psExe();
  const exeFile = path.join(dir, "restart-exe.txt");
  try { fs.writeFileSync(exeFile, exe + "\n", { encoding: "ascii" }); } catch (e) { return { ok: false, text: "写 restart-exe.txt 失败：" + String((e && e.message) || e) }; }
  let taskOk = false; let taskText = ""; let wmiPid = 0;
  try {
    const wargs = ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", helper, "-DelaySec", String(Math.max(1, delaySec | 0)), "-LogFile", logFile, "-DryRun", dryRun ? "1" : "0", "-ExeFile", exeFile, "-Sid", gateSid];
    const cl = '"' + ps + '" ' + wargs.map((a) => (/\s/.test(a) ? '"' + a + '"' : a)).join(" ");
    // 同时取 ReturnValue（是否创建成功）和 ProcessId——取消按钮要杀的就是这个进程，不杀它到点照样重启
    const out = String(execFileSync(ps, ["-NoProfile", "-Command",
      "Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine='" + cl + "'} | ForEach-Object { $_.ReturnValue.ToString() + ' ' + $_.ProcessId.ToString() }",
    ], { encoding: "utf8", timeout: 20000 }) || "").trim();
    const parts = out.split(/\s+/);
    taskOk = parts[0] === "0";
    wmiPid = parseInt(parts[1], 10) || 0;
    taskText = taskOk ? "已交给 WMI（系统服务）拉起 pid=" + wmiPid : "WMI ReturnValue=" + out.slice(0, 40);
  } catch (e) { taskText = "WMI 失败：" + String((e && e.message) || e).slice(0, 160); }
  try { fs.appendFileSync(logFile, "[" + new Date().toISOString() + "] WMI " + (taskOk ? "ok" : "FAIL " + taskText) + "\n", "ascii"); } catch (e) {}
  const args = ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", helper, "-DelaySec", String(Math.max(1, delaySec | 0)), "-LogFile", logFile, "-DryRun", dryRun ? "1" : "0", "-Sid", gateSid];
  let childPid = 0;
  try {
    const child = spawn(ps, args, { detached: true, stdio: "ignore", windowsHide: true, cwd: dir, env: Object.assign({}, process.env, { DSH_RESTART_EXE: exe }) });
    // spawn 的失败是异步的（ENOENT/EACCES 走 error 事件，不是 throw）——不挂监听就静默吞掉
    child.on("error", (e2) => { try { fs.appendFileSync(logFile, "[" + new Date().toISOString() + "] SPAWN-FAIL " + String((e2 && e2.message) || e2) + " ps=" + ps + "\n", "ascii"); } catch (e) {} });
    child.unref();
    childPid = child.pid || 0;
  } catch (e) { try { fs.appendFileSync(logFile, "[" + new Date().toISOString() + "] SPAWN-THROW " + String(e && e.message || e) + "\n", "ascii"); } catch (e2) {} }
  // 倒计时：把「第几秒动手」落盘，供界面轮询显示进度条 + 「取消」时终止
  try {
    fs.writeFileSync(path.join(dir, "pending.json"), JSON.stringify({
      pid: wmiPid || childPid, killAt: Date.now() + Math.max(1, delaySec | 0) * 1000,
      delaySec: Math.max(1, delaySec | 0), dryRun: !!dryRun, exe, task: taskOk, at: new Date().toISOString(), sid: gateSid,
    }), "utf8");
  } catch (e) {}
  if (!taskOk && !childPid) return { ok: false, text: "两条路都没起来：" + taskText, exe, helper, logFile, ps };
  return { ok: true, dryRun, exe, helper, logFile, ps, pid: childPid, task: taskOk, text: (taskOk ? taskText : "任务计划没成、改用直接拉起兜底：") + Math.max(1, delaySec | 0) + " 秒后" + (dryRun ? "（试运行，不动进程）收尾。" : "关本体再拉起。") };
}

// 读重启回执日志尾部（判定器：OK new_main_pid= / FAIL …）
export function restartLog({ dataDir, n = 8 } = {}) {
  const f = path.join(dataDir || "", "restart", "restart.log");
  try {
    const lines = fs.readFileSync(f, "utf8").split(/\r?\n/).filter(Boolean);
    return { file: f, lines: lines.slice(-n) };
  } catch (e) { return { file: f, lines: ["（还没有重启日志：" + String(e && e.code || e) + "）"] }; }
}

// 2026-12-02 倒计时功能：查询「是否已排程、还剩几秒」，供界面画倒计时进度条。
export function pendingState({ dataDir } = {}) {
  const f = path.join(dataDir || "", "restart", "pending.json");
  try {
    const p = JSON.parse(fs.readFileSync(f, "utf8"));
    const remainMs = (p.killAt || 0) - Date.now();
    if (remainMs <= 0) return { pending: false, expired: true };
    return { pending: true, remainSec: Math.ceil(remainMs / 1000), killAt: p.killAt, dryRun: !!p.dryRun };
  } catch (e) { return { pending: false }; }
}

// 2026-12-02 倒计时功能：取消排程——按 PID 终止那个倒计时的 PowerShell（连带其子进程）。
//   已过 killAt＝本体已在关闭流程里，取消无效，如实返回。
export function cancelRestart({ dataDir } = {}) {
  const dir = path.join(dataDir || "", "restart");
  const f = path.join(dir, "pending.json");
  let p;
  try { p = JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { return { ok: false, text: "没有待取消的重启排程。" }; }
  try { fs.appendFileSync(path.join(dir, "restart.log"), "[" + new Date().toISOString() + "] CANCEL pid=" + p.pid + " remainMs=" + ((p.killAt || 0) - Date.now()) + "\n", "ascii"); } catch (e) {}
  if ((p.killAt || 0) <= Date.now()) { try { fs.unlinkSync(f); } catch (e) {} return { ok: false, text: "倒计时已结束，本体正在关闭，取消太晚了。" }; }
  let killed = false; let kErr = "";
  if (p.pid) {
    const tk = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "taskkill.exe");
    try { execFileSync(fs.existsSync(tk) ? tk : "taskkill", ["/PID", String(p.pid), "/T", "/F"], { windowsHide: true }); killed = true; } catch (e) { kErr = String((e && e.message) || e); }
    // taskkill 成功/目标已不存在都会以非零码或抛错形式返回：只要输出里有「成功/已终止/SUCCESS/没找到/not found」即视为达成
    if (!killed && /成功|已终止|SUCCESS|没有找到|not found|128/i.test(kErr)) killed = true;
  }
  try { fs.unlinkSync(f); } catch (e) {}
  return { ok: killed, text: killed ? "已取消：重启排程已终止。" : ("已清除排程记录，但没杀到进程：" + kErr.slice(0, 60)), err: kErr };
}

// ── 「自动重启」勾选：按会话记，落盘（用户 2026-12-01 原话：「只要一旦勾上，只针对当前对话。
// 整进程重启后读回来；新会话没记录＝不勾（默认关）。
const AUTO_FILE = "auto-restart.json";
const autoPath = (dataDir) => path.join(dataDir || "", "restart", AUTO_FILE);

function readAutoMap(dataDir) {
  try {
    const o = JSON.parse(fs.readFileSync(autoPath(dataDir), "utf8"));
    return (o && typeof o === "object" && !Array.isArray(o)) ? o : {};
  } catch { return {}; }
}

// A（用户 2026-12-03 原话：「只有我勾上了，你才能帮我重启，我没勾的话，你就不能帮我重启」＋「做 A + B′」）：
//   判据的唯一真源＝本进程内存。盘上 auto-restart.json 降级为「影子/审计」——闸门不再读它。
//   为什么必须这样：实测 AI 对本文件有写权限（同内容覆盖成功、sha 改变），所以"盘上有勾"不能等于"授权"。
//   代价（如实）：整进程重启后勾选全部失效，需要重新勾一次；这是故意设计——否则 AI 改盘等下次重启就自动拿到授权。
const ARM = new Map();

export function autoGet({ dataDir, sid = "" }) {
  const key = String(sid);
  return { on: ARM.has(key) && !!ARM.get(key), map: ARM.size, file: autoPath(dataDir), src: "memory" };
}

export function autoSet({ dataDir, sid = "", on = false }) {
  const key = String(sid || "");
  if (!key) return { ok: false, text: "没有会话 id，记不下这个勾选（界面拿不到 sid，宿主也没活跃会话）。" };
  const f = autoPath(dataDir);
  if (on) ARM.set(key, { at: new Date().toISOString() }); else ARM.delete(key);
  const m = readAutoMap(dataDir);
  if (on) m[key] = ARM.get(key); else delete m[key];
  try {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify(m, null, 2), "utf8");
    return { ok: true, on: !!on, sid: key, text: on ? "已勾上：这条对话遇到需要重启的就自动重启。" : "已取消：这条对话不再自动重启，要你自己手动重启。" };
  } catch (e) { return { ok: false, text: "写勾选失败：" + String((e && e.message) || e) }; }
}

// 需要重启＝插件自己的 host 侧代码比本次进程启动时还新（改了 index.js / lib\*.mjs 必须整进程重启才生效）。
// 只扫插件目录，不碰用户工作区；client.js 也算（它跟着 bundle 走，同样要重启才重建）。
export function needsRestart({ pluginRoot, bootMs = BOOT_MS } = {}) {
  const roots = [pluginRoot, path.join(pluginRoot || "", "lib")].filter(Boolean);
  const seen = new Set();
  let newest = 0, file = "";
  for (const r of roots) {
    let names = [];
    try { names = fs.readdirSync(r); } catch { continue; }
    for (const n of names) {
      if (!/\.(js|mjs|cjs|json)$/.test(n)) continue;
      if (/\.bak|\.retired|node_modules/i.test(n)) continue;
      const f = path.join(r, n);
      if (seen.has(f)) continue;
      seen.add(f);
      try {
        const st = fs.statSync(f);
        if (st.isFile() && st.mtimeMs > bootMs && st.mtimeMs > newest) { newest = st.mtimeMs; file = f; }
      } catch {}
    }
  }
  // 2026-12-02 追加：标注插件的 client.js 同样要整进程重启才生效，也盯上（用户点名「加」）。
  // 路径按本机 profile 结构相对推导，不写死绝对路径；文件不存在就静默跳过。
  try {
    const extra = path.join(pluginRoot || "", "..", "..", "node_modules", "dsh-xwide-annotation", "client.js");
    const st = fs.statSync(extra);
    if (st.isFile() && st.mtimeMs > bootMs && st.mtimeMs > newest) { newest = st.mtimeMs; file = extra; }
  } catch {}
  return { needed: !!file, file, newest, bootMs };
}

