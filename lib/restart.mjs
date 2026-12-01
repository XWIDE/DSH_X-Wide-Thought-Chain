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
import { spawn } from "node:child_process";

const HELPER = "restart-host.ps1";
// 本进程启动时刻＝「改动是否已经生效」的分界线：比它新的 host 代码＝本次运行还没吃到，需要重启。
const BOOT_MS = Date.now();
export { BOOT_MS };

// 认宿主可执行文件：env 覆盖优先（开发态/改名场景），否则用当前进程的路径
export function hostExe(env = process.env) {
  const pick = (p) => (typeof p === "string" && p.trim() && fs.existsSync(p.trim()) ? path.resolve(p.trim()) : "");
  return pick(env.DSH_HOST_EXE) || pick(process.execPath) || "";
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
    "param([string]$Exe,[int]$DelaySec=4,[string]$LogFile,[int]$DryRun=0)",
    "$ErrorActionPreference='Continue'",
    "function Log($m){ try{ Add-Content -Path $LogFile -Value (('['+(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')+'] ')+$m) -Encoding ASCII }catch{} }",
    "Log ('start delay='+$DelaySec+' dry='+$DryRun+' exe='+$Exe)",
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
export function requestRestart({ dataDir, delaySec = 4, dryRun = false } = {}) {
  if (process.platform !== "win32") return { ok: false, text: "当前系统不是 Windows，重启能力未启用。" };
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
  const args = ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", helper, "-Exe", exe, "-DelaySec", String(Math.max(1, delaySec | 0)), "-LogFile", logFile, "-DryRun", dryRun ? "1" : "0"];
  const ps = psExe();
  try {
    const child = spawn(ps, args, { detached: true, stdio: "ignore", windowsHide: true, cwd: dir });
    // spawn 的失败是异步的（ENOENT/EACCES 走 error 事件，不是 throw）——不挂监听就静默吞掉
    child.on("error", (e2) => { try { fs.appendFileSync(logFile, "[" + new Date().toISOString() + "] SPAWN-FAIL " + String((e2 && e2.message) || e2) + " ps=" + ps + "\n", "ascii"); } catch (e) {} });
    child.unref();
    return { ok: true, dryRun, exe, helper, logFile, ps, text: (dryRun ? "试运行已排程（不动进程）：" : "重启已排程：") + Math.max(1, delaySec | 0) + " 秒后关本体再拉起。" };
  } catch (e) { return { ok: false, text: "拉起重启进程失败：" + String(e && e.message || e), exe, helper, logFile, ps }; }
}

// 读重启回执日志尾部（判定器：OK new_main_pid= / FAIL …）
export function restartLog({ dataDir, n = 8 } = {}) {
  const f = path.join(dataDir || "", "restart", "restart.log");
  try {
    const lines = fs.readFileSync(f, "utf8").split(/\r?\n/).filter(Boolean);
    return { file: f, lines: lines.slice(-n) };
  } catch (e) { return { file: f, lines: ["（还没有重启日志：" + String(e && e.code || e) + "）"] }; }
}

// ── 「自动重启」勾选：按会话记，落盘（用户 2026-12-01 原话：「只要一旦勾上，只针对当前对话。
// 你下回重启当前对话，你勾上了就是勾上了，没勾就是没勾」）→ 所以键＝sessionId，存插件自己的盘上，
// 整进程重启后读回来；新会话没记录＝不勾（默认关）。
const AUTO_FILE = "auto-restart.json";
const autoPath = (dataDir) => path.join(dataDir || "", "restart", AUTO_FILE);

function readAutoMap(dataDir) {
  try {
    const o = JSON.parse(fs.readFileSync(autoPath(dataDir), "utf8"));
    return (o && typeof o === "object" && !Array.isArray(o)) ? o : {};
  } catch { return {}; }
}

export function autoGet({ dataDir, sid = "" }) {
  const m = readAutoMap(dataDir);
  return { on: !!m[String(sid)], map: Object.keys(m).filter((k) => m[k]).length, file: autoPath(dataDir) };
}

export function autoSet({ dataDir, sid = "", on = false }) {
  const key = String(sid || "");
  if (!key) return { ok: false, text: "没有会话 id，记不下这个勾选（界面拿不到 sid，宿主也没活跃会话）。" };
  const f = autoPath(dataDir);
  const m = readAutoMap(dataDir);
  if (on) m[key] = { at: new Date().toISOString() }; else delete m[key];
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
  return { needed: !!file, file, newest, bootMs };
}

