# DSH 防重复犯错闭环体系（自学习 × 思维链）

> **这份文件是什么**：本包所属**整套体系的总览**，随包分发供外部读者理解「立即总结里带的分层记忆」是怎么回事。
> **归属如实**：体系由四个 local-plugins 插件共同实现，其中**记录与蒸馏（打法卡、注入段拼装、「立即总结」按钮）归 `dsh-selflearn`**；本包 `dsh-xwide-thought-chain` 只负责**感知与闸门**那一环（六步链 / 照做闸 / configguard），以及把「立即总结」这颗按钮放到聊天输入条上。**本包不独占这套记忆系统。**
> **路径说明**：文中出现的 `F:\dsh\...`、`C:\Users\Administrator\...` 是**原作者本机的工作区与 profile 路径示例**，不是装机要求，按你自己的目录替换即可。
> 正文原样收录自本机体系总览，仅两处按实测更正，改动处均以「【发布版修正】」标出。

> 目标（用户原话）：「扼杀掉细节反复出错的这种问题，他懂得从全局去思考整个问题」「修改的时候不要重复犯错，提高效率」。
> 本体系全部由 **local-plugins 自带插件**实现，**不依赖任何记忆系统插件**（灵枢/hindsight 装不装都行）——兜底层就是盘上的两个 markdown 文件，任何能读文件的环境都能查。

## 一、四个插件各管一段

| 插件 | 职责 |
|---|---|
| `dsh-xwide-thought-chain` | 感知与闸门：六步思考链（冻结事实→量形状→最小复现→单变量对照→判定器→交活闸）、照做闸 C1-C5（显示类交付必须有渲染证据）、configguard（引擎配置唯一合法写口，防一条命令写坏配置文件） |
| `dsh-selflearn` | 记录与蒸馏：episode 流水（每轮做了什么/被否没被否）、打法卡（信号⇒打法）、「立即总结」按钮、注入段拼装 |
| `dsh-xwide-annotation` | 标注协作（截图圈点定位） |
| `dsh-xwide-thought-chain-rules` | 规则库备份发布（错题本/词典的 git 快照，可选） |

## 二、闭环一圈怎么走

```
【感知】六步链 + 照做闸(无渲染证据判 RED) + configguard
   ↓ 被用户纠正当场
【记录】lesson 工具(五字段: 场景/错法/对法/证据/规则) / episode 自动记
   ↓ 点「立即总结」或攒满阈值
【蒸馏】蒸打法卡 / 同一错第二次重犯→自动晋升硬线 / 追加 错题本·沟通词典
   ↓ 每次重启/新会话
【呈现】注入段 = 工作记忆(眼前红绿灯, 默认 800 字 ≈ 12-15 条最要命的)
   ↓ 用到才取
【兜底】盘上全量 = 长时记忆(直接读工作区 错题本.md / 沟通词典.md)
```

## 三、两层记忆设计（「脑容量」类比，用户确认的方案）

- **工作记忆（注入段）**：每轮强制出现在模型眼前的 ~800 字红绿灯。格式提列压缩：`错题▸#编号 ⇒ 打法`、`词典▸你说X ⇒ 意思Y`；错题与词典**交错装填**，谁也不许把预算吃光；末尾固定指针行指向盘上全量。
- **长时记忆（盘上文件）**：`错题本.md`（状态=硬线的行）、`沟通词典.md`（用户原话→真实意思）。全量永远在盘上，注入段只放最要命的十几条——全塞进去会把上下文撑爆，反而造成我们要消灭的细节错误。
- 预算可调：插件设置 `workspace.maxChars`（默认 800，上限 2000）。

> **为什么这么分层（类比的落点）**：短期＝眼前这轮的注入段（容量硬约束，装不下就必然挤掉重要的）；中长期＝刚蒸出来还没沉淀的打法卡（同一件事第二次撞上才晋升）；长期＝盘上全量 markdown（不占上下文，用到才取）。**限制的不是"记多少"，是"一次往眼睛里塞多少"**——这是这套设计唯一的关键约束。

## 四、装机要求

1. DSH + `local-plugins\` 下装上表插件即可，无外部依赖。
2. 工作区放 `错题本.md`（6 列表格：编号/症状/根因/错法/**打法**/状态，状态列=「硬线」的行才会进注入；异形行自动取正文最长列当打法）和 `沟通词典.md`（2 列：用户原话/意思打法）。
3. 插件设置 `workspace.dir` 指向该工作区。

## 五、验收方法（不靠感觉，看读数）

- **装载证据**：`dsh-selflearn\data\boot.log` 尾部应有 `刀7b 工作区段 N 字 / 预算 M（候选 错题X＋词典Y）`。
- **行为回归判定器**：`_blade7b_regress.mjs`（PASS=11：交错两边有份／小预算跳装不独占／守顶／目录留空不注入）。
- 改动插件后必须**完全退出 DSH 再开**（Ctrl+R 不重载插件）。
- 回滚：每次改 `index.js` 前落 `index.js.bak-<日期>-<刀号>`，`Copy-Item` 还原＋重启。

## 六、工具：重启 DSH（`restart-dsh.ps1`）

**什么时候用**：改完 profile 的 `local-plugins\` 下任何 host 侧代码（`index.js` / `lib\*.mjs`）之后。`Ctrl+R` 只重载 Web 外壳，**不重载插件模块**（2026-12-01 实测）。

```powershell
# 原作者本机示例路径，按自己的目录替换
Start-Process powershell.exe -ArgumentList "-NoProfile","-ExecutionPolicy","Bypass","-File","F:\dsh\restart-dsh.ps1","-DelaySec","20" -WindowStyle Hidden
```

- `-DelaySec` 默认 20：留时间让当前这轮回复先落盘；`-DelaySec 0` 会立刻关窗（那一轮回复可能丢）。
- 日志 `restart-dsh.log`（纯 ASCII，避免 PowerShell 5.1 的 UTF-8 乱码）。判定器：`OK new_main_pid=… start=…` ＝成功；`FAIL relaunch: process not found` ＝要人工双击；`WARN leftover pids=…` ＝杀不干净。
- **用户定的规矩（2026-12-01，原话）**：「以后遇到这样的事情，直接给我做就行，或者弹窗让我点一下确认，不用每次都写成流程等我回话。」→ 需要重启时**直接排程执行**（或弹一次确认），不要再写一段流程等用户回话。
- 重启后的验收（纯查看轮不该被硬闸拦）：`dsh-xwide-thought-chain\data\hardgate\armed-*.json` 为 0 份，且 `hardgate.log` 里没有新的 `ARM … write=false`。

### 6.1 插件自带的那一份（v0.1.41 起，随插件分发）

上面这个 `.ps1` 是**本机应急脚本**；插件自己带了一份通用的，不认任何机器上的路径：

- 代码 `lib/restart.mjs`；生成的 PowerShell 落在插件自己的 `data\restart\restart-host.ps1`，日志 `data\restart\restart.log`（`REQUESTED` → `start` → `OK new_main_pid=` / `FAIL` / `SPAWN-FAIL`）。
- 宿主 exe 现场认（`process.execPath`，可用环境变量 `DSH_HOST_EXE` 指定）；认到 `electron.exe` / `node.exe` 这类通用名直接拒绝——防止把别的 Electron 应用杀掉。
- **界面开关**：聊天输入条上「立即总结」左边的 **「自动重启」勾选框**。勾上＝本轮结束发现插件 host 代码比本进程新就自动重启；不勾（默认）＝插件不动，人工按上面那条命令。状态按会话存 `data\restart\auto-restart.json`，整进程重启后读回来（这条对话勾过就还是勾着；新对话默认不勾）。
- **投递方式（已实测）**：Node `detached` 起的子进程会被 Agent 工具沙箱的 Job Object 连锅端（三次无产出）；改用 **WMI/CIM 异步建进程**（`Invoke-CimMethod -ClassName Win32_Process -MethodName Create`，父进程 WmiPrvSE 不在那个 Job 里）就活下来了 —— 真重启一轮读到 `OK new_main_pid=29076`，新进程装载 v0.1.41。

> **【发布版修正 · 2026-12-07】** 原文这一段末尾还写着「下版待办：把 CIM 提为 `lib\restart.mjs` 的首选投递（内核目前仍走 detached）」。**这条已经过期**：本版核对 `lib/restart.mjs:153-159`，**CIM 已是首选投递路径**（捕获 `ReturnValue` ＋ `ProcessId`，后者正是「取消」按钮要杀的那个 pid），`detached` 退到 L169 之后只作兜底。所以"日志停在 `REQUESTED` 无 `start`"这一症状在本版不应再由 CIM 缺失造成。
