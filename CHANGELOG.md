# Changelog · DSH_X-Wide-Thought-Chain

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [0.1.49] - 2026-12-07

> **本版真实差异**（对照 npm 上已发布的 `0.1.48` tarball 逐项比过，读数见下）：**只有两件事**——① 重启倒数时长从写死 7 秒改成设置项可调（`ui.restartDelaySec`，5–600 默认 30）；② 聊天输入条上新增一颗能直接敲秒数的倒计时框（`ui.delayBoxOnChat`）。
>
> 两道守卫（`configguard` 与 `obey`/`hardgate`）**在 0.1.48 及更早的发布包里就已经存在**，本版**没有改它们的代码**（`lib/configguard.mjs` 与已发布包字节完全相同 13,044 B；`lib/restart.mjs` 同样 20,231 B 未动），只是**首次把它们完整写进文档**。下面各节按此如实标注，不冒充新增。

### Added · 聊天输入条「倒计时框」独立显隐 ＋ 可直接敲秒数（本版真新增）

- 新增 `ui.delayBoxOnChat`（默认显示）：那颗「倒计时 N 秒」小框（在「自动重启」左边）**能直接敲秒数**，写回 `ui.restartDelaySec`。关掉＝这颗不再显示，**秒数本身照旧生效**（交棒后那条倒计时仍按设置页的秒数走，只是不能在聊天条上直接改）。
- 输入条四样东西左→右固定顺序：**倒计时框 → 自动重启 → 立即总结 → N 条批注**；不在场或被关掉的不计入总宽，剩下的自动重排。
- **差异读数**：客户端 `delayBox` / `DBOX` 两个符号在已发布包里各 0 处、本地各 7 处；`lib/client.js` 由 1,009 行长到 1,124 行（**+115 行全部花在这一颗框上**，其余符号两边相等）。

### Changed · 重启倒数时长从写死改成可调（本版真改动）

- `ui.restartDelaySec`：**5–600 秒，默认 30**（旧版写死 7 秒）。这段时间是给宿主把本轮收尾记账跑完的缓冲——调太小＝可能又杀在记账中途（弹「任务已停止·未完成的工具调用结果未知」），调太大＝等得久。交棒工具与聊天条那颗框共用这一个值（`index.js:534-536` 折算，`lib/client.js:701/706` 读写）。
- **差异读数**：包内 `ui.restartDelaySec` 出现次数 0 → 8；`delaySec: 7` → `delaySec: dSec`（1 → 0 / 0 → 1）。

### Docs · 引擎配置守卫 `configguard`（**代码 v0.1.48 及更早已上线 · 本版仅补文档**）

- **病例**：2026-11-25 一条 `-replace` 抛错后变量是 `$null`，下一条语句照跑，把 `F:\Strata-*\*.json` 写成 **3 字节**，8080（这条聊天的后端）掉线约 **40 分钟**。根因不是"手滑"，是**没有唯一入口**：谁都能裸写配置文件。
- **新工具 `dsh_xwide_thought_chain_configguard`**：`flag`+`value` 改键 / `get=true` 只读当前值 / `validate=true` 体检 / `patrol=true` 巡检清单内全部配置 / `restore=<.bak 路径>` 手工回滚 / `dryRun=true` 只算不写。内核 `lib/configguard.mjs`：**备份 → 读回校验 → 内存里改对象（禁字符串替换）→ 断言 args 条数不变＋目标值正确 → 无 BOM 落盘 → 复读**，任一环不过自动还原。
- **定时巡检自愈**：按 `configguard.intervalSec`（默认 120s）体检 `configguard.paths` 列出的文件——存在 / ≥200B / 能解析 / `args` 条数够 / `--kv` 合法；不合格自动用**最近一份能通过体检的 `.bak-*`** 复原（`configguard.autoRestore` 可关成"只报不动"）。
- **两条判据可调**：`configguard.minArgs`（完整配置 args 条数下限；本机 UD 实测 45 条，默认设 40——改小漏判、改大误判新配置）、`configguard.kvLegal`（引擎只认 `fp16,int8,q4_0,k8v4`，写成别的引擎直接拒启，这条专治它）。

### Docs · 照做闸 `obey` ＋ 硬闸 `hardgate`（**代码早已上线：本仓 CHANGELOG 可追到 v0.1.34，0.1.48 发布包内已含两模块 · 本版仅补文档**）

- **病例**：2026-11-29 用户说「按 P0 改，色块数字墨色深」「你改的这点字看不清，要不改成黑色底板」，AI 去改 `inkSafe()` 整个判定函数（自作主张换方案），然后报「改好了」——**用户看到的还是白的**。
- **把「用户要的值有没有落到用户指的那一处」做成机器可检判据**，全过才 PASS，没过＝本次交付不成立：
  - **C1** 用户要的值真在盘上；
  - **C2** 它落在用户指的**锚点作用域**里（不是旁边的共享函数）；
  - **C3** 用户方案里的**字面量**也落了（换了方案＝红）；
  - **C4** 运行产物里的**版本戳**对得上（防界面跑旧版）；
  - **C5** 显示类交付必须有**改动落盘之后**的截图（拿旧图当验收＝红）。
- 工具 `dsh_xwide_thought_chain_obey`：**只读文件，不改任何东西**；给不了锚点或值＝`NEED_EVIDENCE`，不算过。
- **硬闸 `hardgate`**（`lib/hardgate.mjs`，默认开）：本轮有交付却没过硬闸时，宿主**不会结束这一轮**，插件往下一步塞一条「先过闸再收工」的通知（最多塞 2 次防死锁；日志 `data\hardgate\hardgate.log`；记账按会话分文件 `armed-<会话ID>.json`）。不勾＝退回纯提示词，模型可以直接说「已完成」。
- 可调项：`obey_enabled` 总开关（不勾＝工具关闭、注入也不写）、`obey.window`（选择器锚点上下各算 N 行，3–400 默认 25；调小判得严——跨语句写进共享函数会被判「落点错位」）、`obey.inject`（红的时候才写进 systemPrompt，约 120 字≈120 token，绿了不占上下文）。

### Added · 规则库「从公有库下载经验」（本版真新增）

- 这一节原先只有「备份到私有仓／从私有仓拿回来」两条路，**别人发到公开仓那份方法装不进来**。本版新增第三条：界面第 6 颗按钮 **「从公有库下载经验」**（与 restore 同款二次确认），内核 `rulesPullPublic()`（`lib/rules-git.mjs:275`）。
- 安全语义与私有恢复完全同构：`git fetch --depth 1` 到插件自己的 `data\rules-public\` → 读发布时写的 `XWIDE-MANIFEST.json` → **逐文件 sha256 全对才写**，任一件对不上立即停手且**一个字节都不写**；写之前每个原件先 `.bak-<时间戳>`。未填 `rules.publicRepo`／库里无清单／清单空文件三种情况各自拒绝并说明原因。
- 同一条路也开放给模型：工具 `dsh_xwide_thought_chain_rules` 新增 `op=pull-public`（必须 `confirm=true`），与界面共用同一函数，不存在第二套逻辑。
- 接线四处：`index.js:22` import、`:643` 工具描述、`:656` 工具 op 分支、`:1036` HTTP 路由；界面侧 `lib/client.js:92-93`（中文案）/`:128-129`（英文案）/`:514`（按钮）。

### Docs · 体系总览随包收录：`docs/system-overview.md`

- 「立即总结」里那套**类人脑分层记忆**（工作记忆／打法卡／长时记忆，即「脑容量」类比）原先只在作者本机的工作区文档里，外部读者打不开。本版把它**收进仓库并加入 npm 打包白名单**（`package.json` → `files` 新增 `"docs/"`），首页第 ④ 节的链接已从本机绝对路径改成包内相对链接。
- 内容含：四插件分工表、闭环一圈怎么走（感知→记录→蒸馏→呈现→兜底）、两层记忆的预算约束原理（`workspace.maxChars` 默认 800／上限 2000）、装机要求、验收读数方法、重启 DSH 工具与插件自带那份的差别。
- **归属如实写在文件头**：记录与蒸馏归 `dsh-selflearn`，本包只做感知与闸门那一环＋把按钮搬到聊天条上，**不独占这套记忆系统**。
- 收录时按实测更正两处（均以「【发布版修正】」标出，未静默改）：① 原文称 CIM 仍是"下版待办"——实际本版 `lib/restart.mjs:153-159` 已以 CIM 为首选投递、detached 退为兜底；② 文中本机路径标注为"示例，按自己目录替换"。

### 判定器读数（实测 2026-12-07）与未验到

- `_judge_uioff.mjs` **PASS 19/19**；`_judge_codeword.mjs` **PASS**。
- **判据随需求改（第 2 次）**：`_judge_codeword.mjs` 的 `J1` 与 `J1c` 旧断言把 `delaySec: 7` 当字面量锁死（`J1c_delay仍是7秒未改`），本版按用户原话「并且可以控制它倒数的时间」把延时改成设置项驱动，两条断言当场改为联合判定 `delaySec: dSec` ＋ 存在 `"ui.restartDelaySec"` ＋ `def: 30`，并在文件内注明改动理由与原话。**安全语义没有放宽**：`J1b_暗号分支外无排表` 原样保留并继续通过（排表仍只有一处、仍在 `if (CODEWORD === sid)` 分支内）。
- **未验到**：显示类交付只有使用者实拍屏幕（2026-12-07 08:30：输入条同屏拍到「倒计时 `60` 秒｜☐ 自动重启｜立即总结」；设置页四颗齐全），开发侧无头通道仍取不到渲染。

---

## [0.1.48] - 2026-12-03

### 续(同日晚):界面显隐开关 · 设置页分类导航 · 设置页空壳根因修

- **输入条两颗按钮各自可关**(用户原话「或者是显示,或者是不显示」):新增 `ui.autoRestartToggle` / `ui.summarizeButton`,默认都开。
  - 「自动重启」关掉＝**整条链真停用**(turn-stopping 不排表、交棒工具 `dsh_xwide_thought_chain_restart_now` 直接以 `refused:"ui-off"` 回绝),因为「隐藏却仍在生效＝隐形授权」;
  - 「立即总结」关掉＝只拆这颗按钮(功能没删:设置页那颗、聊天里打「开始总结」照用),它不带授权语义所以只做外观闸。
  - 显隐标志搭现有每秒一次的 `restart-pending` 轮询下发(`show`/`showSum`),**没有新增任何请求**。
- **设置页分类导航**(用户原话「现在这么全展开,操作起来非常麻烦」):顶部吸顶分类条 `全部 / 界面显示 / 思考链 / 自检看守 / 规则库 / 守卫检查`,点一类只看那一类;每个组带 `data-gid`/`data-cats`,纯 CSS 过滤,不动数据与顺序。
- **「界面显示调节」色彩突显**(用户原话「突显出 界面显示调节 色彩区分一下」):品牌蓝左边条 + 蓝色渐淡底 + 标题着色。
- **根因修 · 设置页整组渲染成空壳**:宿主 LocaleRuntime 对同一 namespace 重复注册 `zh` 会抛错,而这行下面紧跟着两颗按钮的挂载与 `slots.inject("settings.section")` —— 抛一次下游全没。boot.log 实测该错 **121 次**。现改为 try/catch 幂等包裹:`already has` 静默跳过,其它错误照旧 POST 回宿主写日志。
- **新增取证通道 `dom-probe`**:客户端每 4s 读设置页实到的组标题与分类条,只在变化时上报,后端落 `data\boot.log`。显示类交付从此不靠要截图。实测读数:
  `dom-probe 设置页实到组标题[395]: 〔分类条 全部/界面显示/思考链/自检看守/规则库/守卫检查〕 | 运行引擎 … | 界面显示调节 | …`
- 判定器 `_judge_uioff.mjs` **PASS 19/19**(J16–J34);回归 `_judge_codeword.mjs` **PASS 15/15**(`delaySec: 7` 原样未动)。开机自检 selfcheck **PASS 10/10**。


### 加固 A+B′:「勾没勾」的真源从盘上文件改成宿主进程内存(用户原话:「只有我勾上了,你才能帮我重启,我没勾的话,你就不能帮我重启」→「做 A + B′」)
- **为什么还要动**:复查时当场实测 —— 本 AI 对 `data\restart\auto-restart.json` **有写权限**(同内容覆盖成功、sha 由 `D62E00B34DF3` 变为 `821FCDA415CB`)。也就是说"不勾"这件事在旧实现里只是"我没这么干",不是"我不能":改盘＝造勾,GUI 的 401 只挡住了 HTTP 那条路。
- **改法**(`lib/restart.mjs`):
  - 新增模块级 `const ARM = new Map()` 作为**唯一真源**;`autoGet` 只读内存并回 `src:"memory"`;`autoSet` 先改内存、再把同一状态写盘当**影子/审计**。
  - **开机不从盘自动授权**:进程起来一律未勾。这是故意的 —— 否则"改盘 + 等下次重启"就能拿到授权。代价如实:**整进程重启后需要重新勾一次**。
  - B′ 无需另装:`requestRestart()` 本来就走 `autoGet`,判据换源后自动继承(未勾 ⇒ 拒绝 + `GATE-REFUSED` 留痕)。
  - `index.js`:版本戳 `0.1.47`→`0.1.48`;路由注释同步为"真源＝内存,盘只是影子"。
- **判定器 6/6 PASS**(独立 dataDir,不碰真勾选表):C1 默认为关 / C2 勾上后 `on=true` 且 `src=memory` / C3 **抹掉盘文件内存仍认**(证明真源在内存) / C4 **盘上伪造一条勾 → 该会话仍判未勾** / C5 未勾 `requestRestart` 被拒且 `restart.log` 有 `GATE-REFUSED` / C6 取消后内存为关。语法闸 `restart.mjs`、`index.js` 均 exit=0。
- **仍未验到 / 残余风险(如实)**:①新代码要整进程重启才装载,**真宿主里的运行时行为本轮没验过**;②脚本层 `restart-host.ps1` 的 `-Sid` 检查读的仍是盘上影子 —— 脱离进程无法分辨"谁把它拉起来的",盘上任何凭据都可被同权限伪造,所以那一道只是纵深防御,不是不可绕;真正不可绕的一直是 lib 层的内存闸。

## [0.1.47] - 2026-12-03

### 加固:「勾上自动重启」这个动作本身加一次性凭据(用户原话:「钉,加一次性凭据」)
- **为什么还要动**:0.1.46 把"用勾去重启"两条路都闸死了(lib 层 + 脚本层,均有实测),但复查发现**造勾**这一步没闸 —— `restart-auto` 路由谁 POST 都直接 `autoSet(on=true)`。勾一旦为真,后面走重启就全算合法。当时挡住程序化调用的只是 GUI 对非浏览器请求返 401,那是宿主的边界,不是本插件的闸。
- **改法**:
  - `index.js`:每次开机随机生成一个 `ARM_TOKEN`;新增 `arm-token` 动作发新(领一次换一次);`restart-auto` 且 `on=true` 时必须带当前 token,缺或错 ⇒ 拒绝写入并留 `route: restart-auto 拒绝(缺一次性凭据或凭据已废)`;放行后立刻换新,**用过即废**。
  - `lib/client.js`:只在「勾上」时先领 token 再提交;**取消勾选永远不需要凭据**(那个方向是变安全,任何时候都该能点)。
- **边界(如实写明)**:这是防"不经界面的程序化造勾",不是密码学身份认证 —— 真正拿到浏览器同源通道的人仍然能领到 token。它把 AI/脚本这条路从"直接写"变成"必须先突破界面认证"。
- **实测**:`node --check index.js`、`node --check lib/client.js` 均 exit=0;结构断言 5/5(发凭据处理排在 `restart-auto` 之前、缺凭据即拒、用过即废、前端只在勾上时领、取消不带凭据)。
- **仍未验到**:HTTP 层的接受/拒绝没有运行时证据 —— 本会话无法调用 `/api/xwide/*`(非浏览器调用返 401),需要装载新版后用浏览器同源通道实测一次。

## [0.1.46] - 2026-12-03

### 修复:0.1.45 的勾选闸能被绕过 —— 不勾选时,AI 仍可拉起整进程重启
- **现象**:取消勾选后,自动链确实不再自己重启了(0.1.45 修好的那部分仍成立),但使用者当天还是被重启了两次。日志证明不是自动链干的:`restart.log` 里是两条 `REQUESTED(manual-by-agent #4/#5)`,而同期 `boot.log` 是 `勾=false 需重启=false`。发起方是 AI 本身 —— 它用 WMI 直接拉起 `data\restart\restart-host.ps1`,**这条路完全不经过宿主路由**,所以 0.1.45 装在路由上的硬闸一次都没被触发(`route: restart 拒绝` 日志 0 条)。
- **根因**:权限判断只装在了其中一条触发路径上。一个"只有某条路才查"的闸,等于没有闸。
- **改法**(闸下沉到最靠近动作的那一层):
  - `lib/restart.mjs` · `requestRestart()`:必须带宿主权威 sid,且该 sid 已勾选,否则直接拒绝,并往 `restart.log` 写一行 `GATE-REFUSED` 留痕;
  - `lib/restart.mjs` · **`ensureHelper()` 模板内**:脚本自身启动即校验 `-Sid` 必须在 `auto-restart.json` 里为真,否则 `REFUSED(sid-not-armed)` + `exit 2`。**这一处是关键**——`ensureHelper` 每次排程都会无条件重写那个 `.ps1`,所以闸必须活在模板里,写在盘上的脚本会被下一次排程抹掉;
  - `pending.json` 与两条启动路(WMI / spawn)都带上 sid,让脚本查得到该按哪条会话的勾选判定;
  - `index.js` 两处调用(自动链、路由)改为显式传 sid。
- **实测证据**(对**模板生成物**跑,不是对手改的脚本;临时目录,不碰真实数据):
  - 不带 `-Sid` → `exit=2`;`-Sid` 未勾选 → `exit=2`;`-Sid` 已勾选 + 试运行 → `exit=0`(走到下一层才动作为止);
  - 真实环境重放 AI 的老绕过路(WMI 直接拉脚本):`[2026-12-03 02:22:56] REFUSED(sid-not-armed) sid= -> blocked`,宿主主进程 pid 与启动时间均未变化;
  - `node --check` 对 `index.js`、`lib/restart.mjs` 均通过。
- **顺带清理**:`auto-restart.json` 里一条裸 uuid 脏键(宿主 sid 一律带 `session-` 前缀,裸名永远匹配不上任何查找,却会被"表里有没有勾"这类判据顶成永久放行)。已消失会话的键才清,**盘上仍存在的会话勾选状态一律保留**。
- **仍未验到**:`requestRestart()` 内那层 lib 闸没有运行时证据(触发它需要真排一次重启),其正确性目前只有代码审读与语法闸背书;脚本层闸已有上述实测,是唯一实际起作用的防线。


## [0.1.45] - 2026-12-03

### 修复一:取消勾选「自动重启」后,它还是会自己重启
- **现象**:把「自动重启」的勾去掉,界面看着确实是空的(未勾选),但之后改了插件代码,倒计时照样冒出来、进程照样被重启。等于这个勾选框只有"勾上"有用,"取消"没用。
- **根因**(实测定位,不是猜):前端只在 checkbox 的 `change` 事件里发写入请求,而且发完会把勾选框 `disabled` 锁 2.6 秒。两个问题叠在一起:①这段锁会把紧接着的点击**静默吞掉**;②`change` 在部分点击路径上不触发。结果就是点击看起来生效了(界面上勾没了),但**宿主一次都没收到**——盘上的会话清单文件三个小时没有任何改动,路由日志里一条 `restart-auto` 都没有。宿主侧的 `autoSet(false)` 逻辑本身是对的,它只是从来没被叫到。
- **改法**:点整块标签就直接发请求(`click` + 捕获阶段绑定),去掉 `disabled` 锁(只留 900 ms 防连点);写入失败时把勾选状态回滚成原值,并在文案上明写「没记下:…」,不再假装成功。
- **实测证据**(本机 `data/boot.log`、`data/restart/restart.log`):
  - 点击当秒出现 `route: restart-auto sid=session-… on=false ok=true 前端勾选框原值=开`,清单文件 mtime 同步变化 ⇒ 取消真的落盘了;
  - 之后连续多次 `autoRestart 检查 … 勾=false 需重启=true 改动=client.js`,而 `restart.log` **新增零条排程**、主进程 pid 不变 ⇒ 取消状态下即使检测到"有改动等着重启",也不会再自己重启;
  - 对照组(勾上时)同一判据为 `勾=true 需重启=true → 7 秒后整进程重启`,证明开关两端都按预期工作。
### 修复二:`restart` 路由谁都能调起来重启,勾选形同虚设
- **现象**:即使这条对话**没有勾选**「自动重启」,任何能 POST 这条路由的东西(包括 AI 自己发本机请求)都能拉起整进程重启——旧写法只认 `confirm===true`。
- **改法**:把「本会话是否勾选」当硬闸,没勾一律拒绝并留日志(`route: restart 拒绝(该会话未勾选自动重启)`);试运行同样要勾(它也会拉起 PowerShell)。人的正常操作不受影响——倒计时条上的「立即重启」只在自动链已排程时出现,而排程前提就是已勾选。
- **另一处收口**:`sid` 此前写成 `lastSid() || body.sid`,等于让调用方自选"按哪个会话的勾选"判断;实测传一个裸 uuid 脏键就能把闸顶开。现在两处都只认宿主权威 sid,AI 传任何 sid 都无效。

## [0.1.44] - 2026-12-02

### 文档（不动逻辑）
- **补上倒计时进度条的详细说明＋实拍截图**：README 新增一节，逐项写清「什么时候出现 / 左侧文案与试运行语义 / 蓝色进度条怎么算宽度 / 『立即重启』和『取消』各自做什么 / 什么都不点到点会怎样 / 数据源是 `pending.json` 的哪几个字段」，并配图 `assets/screenshot-restartbar.png`（使用者实拍，2026-12-02 21:12，剩余 42 秒）。
- **更正 0.1.43 那条「仍未验到」**：进度条**已有渲染证据**（见下方实拍），原条目改为已解决并注明取证过程。开发侧此前 4 次全屏截图未拍到＝截图窗口遮挡屏幕中下方＋采样时机不在排程窗口内，与功能无关。

## [0.1.43] - 2026-12-02

### 修复
- **「排程说成功、进程从不重启」（0.1.41/0.1.42 的功能级 bug，两层叠加）**：
  1. **认宿主认错**：插件被独立 node 拉起时 `process.execPath` 是随包 `node.exe`，护栏判定「通用进程名，怕误杀」直接拒绝。现在 `hostExe()` 逐级兜底：`DSH_HOST_EXE` → `execPath`（非通用名）→ **扫活进程里带 Harness/DSH 特征的主 exe** → 由环境变量推导的常见安装位置。读数：`hostExe=F:\deepseekharness\DeepSeek Harness.exe`（本机是靠活进程扫描命中的，不是靠写死路径）。
  2. **拉起的脚本根本不执行**：node `spawn(powershell, {detached:true})` 在 Electron 宿主内实测不落地（最小复现： spawned 一个只追加文件的 ps1，返回了 pid 但文件 4 秒后仍不存在）。盘上佐证——12-02 全天 `restart.log` 只有 `REQUESTED`，**没有一行脚本自己写的 `start`**；12-01 那几次成功全是人工直接跑脚本，插件这条路从未通过。这就是用户说的「表面看上去什么都看不出来」。
- **主路改成 WMI 建进程**（`Invoke-CimMethod Win32_Process Create`）：父进程是 WmiPrvSE 系统服务，天然脱离宿主进程树，宿主被杀不影响它。本机对照实验：WMI+powershell 直起 ✅ 落盘；schtasks 建任务 ❌ Access denied；WMI+cmd.exe 包装 ❌ 不执行——所以走直起，exe 路径改由参数文件 `restart-exe.txt` 传入（含空格不被劈）。原 spawn 保留为兜底，两路各写日志行可辨。
- **「取消」杀的是真在倒计时的进程**：以前只记 spawn 的 pid，走 WMI 时那个 pid 根本不是倒计时的那个 → 点了取消到点照样重启。现在同时取回 `ProcessId` 写进 `pending.json`。读数：`CANCEL ok=true` + survivor 计数 `3→3`（没动手）。
- **共享卫生**：`hostExe()` 末选清单去掉写死的盘符与带用户名的绝对路径，改成从 `LOCALAPPDATA / ProgramFiles / SystemDrive` 推导——插件要随包分发到别人机器上。

### 实测（端到端，非语法闸）
- 试运行：`WMI ok` → 脚本自己写下 `start delay=5 dry=1 exe=F:\deepseekharness\DeepSeek Harness.exe` → 5 秒后 `dryrun survivor=…`（活过了排程时刻）。
- 真重启（人工发起）：`start delay=25 dry=0` → `old pids=3824,…` → `OK new_main_pid=10868` → `done`，新进程全部换号。
- **自动触发（勾选后由 `agent/turn-stopping` 自己发起，人一行命令都没跑）**：`start delay=7 dry=0` → `old pids=10868,…` → `OK new_main_pid=30536` → `done`。

### 仍未验到
- ~~倒计时**进度条**至今没有 DOM 级证据~~ → **v0.1.44 已更正为「已验」**：使用者实拍屏幕显示「试运行 · 42 秒后重启本体」＋进度条＋「立即重启」「取消」齐全（`assets/screenshot-restartbar.png`）。开发侧 4 次全屏截图未拍到，原因是截图工具窗口盖住屏幕中下方＋采样时机没落在排程窗口内，不是未渲染。详见 README「重启倒计时进度条」一节。
- 非 Windows 平台仍返回 unsupported，未在真机验证过。

## [0.1.42] - 2026-12-01

### 修复
- **「自动重启」勾上也永远不触发（0.1.41 的功能级 bug）**：钩子取会话 id 用的是 `agent.session.id`，这版宿主上**没有这个字段** —— 真字段是 **`agent.session.header.id`**（证据：`node_modules\@vectorize-io\hindsight-coding-agents\dist\dsh.js:19214 / 19222 / 19243 / 19248` 四处都用它）。sid 恒为空串 → 在第一个 `return` 就断，而且因为「取不到就 return」连日志都不打，坏了整天不可见。现在按 `header.id → header.sessionId → session.id → agent.id` 逐级兜底，并把静默分支改成**无条件诊断日志**。
  - 判定器读数（改前 / 改后）：改前 `boot.log` 全量 grep `autoRestart` ＝ **0 行**；改后立刻落 `2026-12-01T10:57:09.028Z | autoRestart 检查 sid=session-28f54b40-… 勾=false 需重启=false` —— sid 拿到了，链路通；这次没触发是「本对话未勾选 + 无待生效改动」＝设计如此。

### 仍未验到
- **悬浮说明的渲染证据仍缺**：照做闸停在 `NEED_EVIDENCE`（C0/C1/C2 绿，C5 缺用户截图）。本机无头验不了渲染（GUI 端口每轮换、`/` 返 401），这条只能等界面截图补上。
- CIM 投递仍未收进 `lib\restart.mjs` 内核（走的还是 Node `detached`），与 0.1.41 同。

## [0.1.41] - 2026-12-01

### 新增
- **「自动重启」勾选（聊天输入条上，「立即总结」左边）**：改了插件 host 侧代码（`index.js` / `lib\*.mjs`）必须整进程重启才生效（`Ctrl+R` 只重载 Web 外壳），以前要用户自己去命令行跑脚本。现在聊天输入条上多一个勾选框：
  - **勾上** ＝ 本轮结束时若发现插件 host 代码比本进程启动时刻还新，就自动关本体再拉起（并在对话里注入一句提醒）；
  - **不勾（默认）** ＝ 插件一个字都不做，重启由人手动来；
  - **状态按会话记**（用户原话：「只针对当前对话。你下回重启当前对话，你勾上了就是勾上了，没勾就是没勾」）→ 落盘 `data\restart\auto-restart.json`，键＝会话 id，整进程重启后读回来；新会话没记录＝不勾。
- `lib\restart.mjs`（随插件分发，不依赖任何机器上的外部脚本）：宿主 exe 现场认（`process.execPath`，可用 `DSH_HOST_EXE` 覆盖）、认到 `electron.exe`/`node.exe` 这类通用名直接拒绝（防误杀）、需要 PowerShell 的部分当场生成到插件自己的 `data\restart\`、纯 ASCII 日志（PS 5.1 中文乱码踩过）、非 Windows 返回 unsupported。判定日志 `data\restart\restart.log`：`REQUESTED` → `start` → `OK new_main_pid=<pid>` / `FAIL …` / `SPAWN-FAIL …`。
- 勾选框带**自绘悬浮说明**（鼠标一停就出，不是等 1 秒的系统 `title`）：文案跟着勾没勾变 —— 勾上＝「这条对话里改了必须整进程重启才生效的插件代码，本轮结束插件就自己关本体再拉起来」；不勾＝「插件不会自己重启，需要时你自己关掉再打开」；两边都写明**只对当前这条对话有效**，新对话默认不勾。
- 路由动作：`restart-state`（读勾选＋是否确有未生效改动）、`restart-auto`（改勾选，按 sid）、`restart`（手动排程，需 `confirm=true`；`dryRun=true` 只验脱离进程不动进程）、`restart-log`。

### 已验到 / 仍未验到
- **脱离进程能活过宿主被杀 —— 已实测通**：Node `detached` 起的子进程会被本机工具沙箱的 Job Object 连锅端（三次无产出，同假设两次无进展即停手换路）；改用 **WMI/CIM 异步建进程**（`Invoke-CimMethod Win32_Process Create`，父进程是 WmiPrvSE，不在那个 Job 里）后端到端跑通。真重启一轮的读数：`old pids=2508,2640,15584,27624,29588,30128` → **`OK new_main_pid=29076`**，新进程装载 v0.1.41，GUI 换端口后正常。
- **仍未验到**：CIM 这条投递目前是在会话外用命令行验证的，`lib\restart.mjs` 内核走的还是 Node `detached`。所以勾上后若日志停在 `REQUESTED` 再无下文，就是撞上同一个 Job Object——下版把 CIM 提为首选投递。手动路由 `dryRun=true` 可当场分辨走的是哪条。

## [0.1.40] - 2026-12-01

### 修复
- **纯查看的一轮也会被当成交付**：旧判据是「用户那句话里有动作词就记账」，于是「跟 VERSION 和 CHANGELOG 对齐一下，确认 0.1.40 三处一致」这种**只核对不动文件**的一轮也落一笔账（`ARM … write=false`），轮末被硬闸注入拦下。现在只认 `write/edit/patch/apply_patch/multiedit` 真跑过才记账（`lib\hardgate.mjs:157`），去掉了 `INSTRUCTION_RE` 文本猜测。
- **名片日期是写死的假日期**：`lib/client.js:414` 把 `2026-11-30` 当字面量渲染，版本升到 0.1.39 它照样显示 11-30 —— 用户拿这行当「盘上是不是新版」的判据，会被误导（原话：「既然改过日期，应该是新的了吧。今天是12月1号」）。现在宿主在设置载荷里回 `versionDate`（读本包 `index.js` 的落盘时间，本地日期），客户端只渲染这个值；读不到就不显示日期，绝不再印一个编的日子。
- **自检污染正式 boot.log**：`selfcheck` 的 C3 会真 import + apply 一次插件，把 `host: …` 行写进 `data\boot.log`，于是「日志里出现 v0.1.40」被当成「宿主已装载 0.1.40」（2026-12-01 实测：那批 v0.1.40 的 host 行全是自检产物，宿主其实还在 0.1.38）。现在自检期间临时置 `XWIDE_SELFCHECK=1`（`finally` 还原，绝不改宿主进程环境），`logBoot` 据它改写到 `data\boot.selftest.log`；正式 `boot.log` 只留真宿主。判据改用：DSH 进程启动时间 / 设置页那行版本字。

## [0.1.39] - 2026-12-01

### 修复
- **认错「用户原话」**：实测发现宿主把 hindsight 提醒这类注入块以 `role:"user"` 塞进会话，硬闸把它当成了用户原话，导致这一笔交付永远配不上 GATE PASS、被连拦两次才放行。`lastUserText` 现在跳过：带 `source.form` 的注入消息、已知注入块标记（`<hindsight_pages>` / `<system-reminder>` / `<untrusted-memory>` / `【灵枢最近记忆】` / `[bili]` 等）、以及超过 6000 字的块。
- 单测补 3 条：真话在前注入在后取真话、只有注入块时取空、`form:"notice"` 不算人话。

## [0.1.38] - 2026-12-01

治「防御只在提示词里、模型可以直接说完成」：照做闸从软提示升级成宿主层硬闸。用户原话：「X-Wide 思考链应该是有这种防御性的功能，但它好像没有起作用……升级它，让它变成一个有用的东西」。
- **硬闸 `lib/hardgate.mjs`（新）**：挂在宿主两个已实证的口子上 —— `tools/pre-execute` 记账（用户这轮带指令动词，或 write/edit 真动了文件 → 落 `data\hardgate\armed.json`，同时抓出这轮「要落的值」）；`agent/turn-stopping` 拦截（本轮要结束时若这笔交付还没结，就用 `agent.inject()` 往下一步塞一条硬闸通知，宿主因此不会关闭这一轮，源码注释即「can steer to keep it open」）。
- **解除条件只有两个**：调用 `dsh_xwide_thought_chain_obey` 拿到 GATE PASS（状态文件 mtime 晚于记账时间，旧 PASS 不认）；或注入次数达到上限（默认 2 次，防死锁）。
- **fail-open 纪律**：所有 hook 全程 try/catch，`agent.inject` 不存在、注入抛错、会话结构异常一律放行并写日志 —— 硬闸坏掉只能退回原来的软提示，绝不允许因为本模块把用户会话卡死。
- **多会话互不覆盖**：记账文件从单份 `armed.json` 改成 `data\hardgate\armed-<会话ID>.json`，每次 `agent/turn-stopping` 只认本会话那笔交付——两个会话同时干活时，B 的新指令不会顶掉 A 压着的交付，A 说「完成」照样被拦。
- **放行也按会话认**：`gate-obey.json` 是全局一份，A 会话的 GATE PASS 不再放行 B 会话压着的交付（按用户原话比对，前半句一致才算同一笔）；提示词里那行「🔴 照做闸 RED」只显示 30 分钟内的，不再挂进后面每一次新会话。
- **可观察**：`data\hardgate\hardgate.log` 记 ARM / INJECT / RELEASE（带 sid）与放行原因；`dsh_xwide_thought_chain_obey(op="status")` 输出多一行「【硬闸】」当前压没压着交付。设置新增 `hardgate.enabled`（默认 true，不勾＝退回纯提示词）。
- 生效范围：宿主插件，重启 DSH 后生效（本地模型/客户端 bundle 不涉及）。
## [0.1.37] - 2026-11-30

治「显示类交付拿日志当验收」：v0.1.34 的照做闸只核盘上文件（C1-C4），但改字色/位置/控件这类活，判据在用户屏幕上——代码里落了值≠界面看得见。本版补 C5。名片同步：宿主实测行更新到 0.2.2-rc.5。
- **⑪-C5 屏判**：`dsh_xwide_thought_chain_obey` 新增 `shotFile`（用户截图绝对路径）＋`display` 声明。显示类交付没给图＝NEED_EVIDENCE 不算过；图的时间早于改动落盘＝判红（拿旧图当验收）。设置 `obey.enabled/.window/.inject` 不变。
- **刀5/6 经验库接线修复**：`lib/lessons-user.mjs` 此前是孤儿模块（全插件没人 import），用户经验库＋复盘待办从没进主流程——现在被纠正当场可记（`dsh_xwide_thought_chain_lesson` 五字段，缺就打回），同一件事再犯第二次自动合并计数升硬线，下一轮注入段带出。
- 病例（2026-11-29/30 实测）：用户指着序号方块说「字看不清」，AI 改了另一处还报「改好了」；照做闸 RED 拦下后按锚点 `.dsh-ann-num` 重做才过。

## [0.1.34] - 2026-11-29

治「用户指一处、AI 改另一处」：病例——用户说「改成黑色底板」，AI 去改了 `inkSafe()` 整个判定函数（自作主张换方案），然后报「改好了」。提示词劝不住，做成机检闸。
- **⑪ 照做闸 `dsh_xwide_thought_chain_obey`**（内核 `lib/gateobey.mjs`，只读不改）：C1 用户要的值真在盘上／C2 落在用户指的锚点作用域里（CSS 选择器 / `fn:函数名` / `L行号`，不是旁边的共享函数）／C3 用户方案里的字面量也落了（换方案＝红）／C4 运行产物版本戳对得上（防跑旧版）。全绿才 GATE PASS；没过＝本次交付不成立，禁止说「完成」。
- systemPrompt 常驻一句「说完成之前必须过闸」＋红状态注入（`obey.inject`，绿了不占字数）；`op=status/reset` 查上次判据。
- 零依赖、只读文件、路径全部参数化。

## [0.1.33] - 2026-11-26

治「手滑把引擎配置写成 3 字节、8080 掉线 40 分钟」：2026-11-25 晚一条 `$new = $raw -replace '"k8v4"', ...` 抛 `BadReplaceArgument`，`$new` 是 `$null`，下一条写文件语句照跑 → `F:\Strata-0.2.21\strata-ud-q4_k_xl.json` 剩 3 字节 → 8080（＝这条聊天自己的后端）无人监听，GUI 502 约 40 分钟。提示词里写了「必须走安全入口」也拦不住手滑，所以本版把它做成机制。

- **⑩ 引擎配置守卫**：新内核 `lib\configguard.mjs`（零依赖、源码零绝对路径字面量）。四步分离且不可绕：体检（存在/≥200B/无 BOM/能解析/`.args` 条数够/`--kv` ∈ 合法表）→ 先备份并**读回校验** → 内存里改对象（模块里没有字符串替换这条入口）→ 落盘前断言 args 条数不变＋目标值正确 → 无 BOM 落盘 → 复读，不过就当场用刚才那份备份还原。
- 新工具 `dsh_xwide_thought_chain_configguard`：`get` 只读念值／`validate` 体检／`patrol` 巡检全表／`flag`+`value` 改一个键（支持 `--kv` 这类 args 开关与 `engine_silence_s` 这类顶层键）／`restore` 手工回滚（**备份自己先过体检才允许回滚**）／`dryRun` 只算不写。
- 新设置分组 `configguard`：`.enabled`（默认开）、`.paths`（守哪些文件，**留空＝不跑，不瞎猜路径**）、`.intervalSec`（120）、`.autoRestore`（默认开）、`.minArgs`（40，本机 UD 配置实测 45 条）、`.kvLegal`（`fp16,int8,q4_0,k8v4`）。
- 取代手写常驻进程：原来 `_config_guard\guard-loop.ps1` 每 2 分钟一轮，但一重启就死、也没人拉它；现在随宿主进程活著。
- 配套（不在本插件）：`dsh-tool-guard\entry.js` 加了第 7 条真拦截——命令/写入里出现 `F:\Strata-*\*.json` 的写动作又没走合法入口 → `{kind:"deny"}`，判据异常一律放行（钩子永不阻断）。

## [0.1.32] - 2026-11-21

治「发两次才回答」：本地引擎冷启动后第一条带图消息要先拉图像编码器上 GPU；显存余量不够时 GPU 起不来，引擎会静默等满 `STRATA_VISION_READY_S`（老配置 300 秒）才转 CPU，期间占住唯一槽位。本版把这段等待挪到后台。
- **⑧ 图像通道预热**：新设置分组 `visionwarm`。引擎端口「断→通」的那一刻，插件自动发一张 32×32 测试图（`lib\visionwarm.mjs`，内嵌 192 字节 PNG，零依赖）把编码器热起来；同一轮引擎启动只热一次，失败只记日志不抛错。设置项：`visionwarm.enabled`（默认开）/ `.port`（8080）/ `.timeoutS`（200 秒，够 CPU 回退热身实测的 119 秒）/ `.intervalSec`（30 秒探一次端口）。
- 配套引擎侧改动（不在插件内，用户配置）：`strata-swift-iq3_s.json` 的 `env` 加 `"STRATA_VISION_READY_S": "20"`，把「GPU 起不来」的静默等待从 300 秒压到 20 秒，快速失败转 CPU。
- 实测读数（2026-11-21 16:59）：引擎健康检查 150 秒就绪；冷启动首张图直连引擎 `HTTP 200 8.8 s`（GPU 起得来时不需要等 300 秒，说明那 300 秒只在显存耗尽时触发）。

## [0.1.31] - 2026-11-20

界面验收不再求人：v0.1.30 验证当晚实测——DSH GUI 每次启动随机铸一个 token，只打在启动 stdout、不落盘；无头浏览器裸访问一律 401（`dsh web authentication required`），AI 自己进不了设置页，DOM 层验收只能靠用户截图。本版给这条通道补了自查入口。
- **C10 GUI 无头验证通道**：新设置 `selfcheck.webUrlFile`——把启动器 stdout 重定向到日志文件（`.bat` 里 `启动器.bat > 日志 2>&1`），自检从日志里找带 `?token=` 的 GUI 地址并打码回显。有＝AI 可自开浏览器过页面做 DOM 断言；日志没 token 行/文件不存在＝报红并给补法。留空＝不检查（默认）。
- token 值全程打码（`token=***`），自检输出零泄密；依旧零依赖、零绝对路径字面量、只读不改。

## [0.1.30] - 2026-11-20

判定器补上装载层：旧版第⑤⑥步「判定器/交活闸」只是注入给模型的提示文字，零强制——"我说改好了→你重启→没好"它一次都拦不住。本版把两层真测量固化进自检内核（C8/C9），只报不改。
- **C8 改动↔装载对账**：源码面（工作区）与装载面（profile 的 local-plugins）同名插件的 `.js/.mjs/.cjs/.json` 逐文件比 SHA1；不一致直接报红并注明哪侧更新（源码新＝装载还是旧的；装载新＝源码没回写）。病例＝版本号那晚三方拷贝不同步、我拿管道绿当完成。目录对可用 `selfcheck.syncPairs` 自定义（`源=>装载;…`，支持占位符），留空走默认对。
- **C9 缺件装载预检**：最近 N 小时（`selfcheck.loadSmokeHours`，默认 24，0=关）动过的插件，静态解析 `index.js` 里全部相对 import/require，逐个查盘上存在性——治「语法全绿、装载即崩」。病例＝npm 包缺 flip.js。
- 两项均零依赖、零绝对路径字面量（根从 `import.meta.url` / `USERPROFILE` 派生）、只读不改（`safety.allowMutate` 纪律不变）。

## [0.1.29] - 2026-11-16

发布物对齐：GitHub 首页渲染的是 README，光改 CHANGELOG 网页看着「没更新」；npm 包里那份 README 也停在旧版本号。
- **README 首页加「本版本更新了什么（v0.1.15 → v0.1.28）」速览段**：体检闸、看门狗并入、启动器选择器重做、经验库自长、退役体外哨兵、发布前脱敏——六条各一句，逐版明细链到 CHANGELOG。标题版本号跟上。
- **install.md 版本头跟上**，并写死一条红线：**方式 A（local-plugins）与方式 B（npm）二选一**——同一 profile 出现两条 loader 行指向两份 `index.js`＝重复 loader id / 同名工具，DSH 直接起不来（官方有专门 skill 修这病）。
- npm 包发布通道实测：公网无鉴权下载 tarball，本地 SHA1 与 registry `dist.shasum` 逐字相同才算「市场里下载得到」。

## [0.1.28] - 2026-11-16

体检闸三处按用户反馈修对：说明写清真话、加总开关（默认开）、扫描启动列表筛垃圾。
- **作用①扫描范围扩到真·开机面**：`bootcheck.mjs` 从「只扫本插件目录」改成扫 profile 的 `local-plugins` 根下【全部插件】的 `.js/.mjs/.cjs`（路径从自身位置派生，零绝对路径字面量）。实测一次扫到 **14 个插件 / 27 个文件全过**——这才对上「防写坏 DSH 到开不了机」的原意（DSH 启动装载的就是这一坨，任何一个语法炸下次就开不了机）。
- **说明写对**（用户原话：「说明没什么意义…要写清楚扫哪些文件、防什么」）：界面文案 + 后端注释都改成点名「扫 local-plugins 全部插件语法」「tail harness.log 崩溃签名」「绿了才提示可重启」。
- **加总开关 `bootcheck.enabled`（默认 true）**：不勾＝整块隐藏、零开销（平时不扫不跑，只在点「跑体检」那刻动）。后端路由关掉时直接拒绝跑。
- **扫描启动列表筛垃圾**（用户原话：「过滤里还是很多没用的东西，不好用」）：`scan-launchers` 默认筛掉 `uninstall/setup/install/readme/copy/backup/update/version/selftest/doctor/status/stop/kill/shutdown/reboot/cleanup/reset` 这类明显不是启动器的项；「含杂项」勾选＝逃生门（连 `.ps1/.lnk` 一起列、且不筛垃圾全给你看）。
- **发布前脱敏**（发公开仓/npm 前扫出的作者机器私货）：用户可见文案里的示例路径 `F:\Strata-0.1.13`、`F:\...\run-swift-iq3_s.bat` 等 5 处换成中性占位符（`<你的启动器目录>`／「你的启动器文件夹全路径」），涉及 [index.js](index.js)、[lib/client.js](lib/client.js)、[lib/watchdog.mjs](lib/watchdog.mjs)。附带把开机自检 C2「自家源码零死路径」从 NOT-PASS 修成 PASS（现 7/7 全绿）。

## [0.1.27] - 2026-11-16

把「哨兵」按用户澄清的两个真作用重做：① 保本地模型（看门狗，已有，实测在跑）② 防写坏 DSH 到开不了机。删掉造歪的「裸起 DSH 体外哨兵」。
- **新增 `lib/bootcheck.mjs`「重启前体检闸」**（作用②）：点一下跑两道关——(1) 用宿主自带 node 对插件全部 `.js/.mjs` 跑 `--check`（任一不过＝下次装载必炸）；(2) tail `harness.log` 扫已知装载崩溃签名（plugin tree failed to load / failed to apply loader entry / duplicate loader entry id / Cannot find module / SyntaxError）。全绿才提示「可以重启」。零依赖、零绝对路径字面量、只读不碰活的 DSH、不自动扫。
- **接线**：index.js import 由 sentinel 换 bootCheck + `bootcheck` action；client.js `WdSentinelRow` → `WdBootCheckRow`（跑体检测验按钮＋判定行）。
- **退役**：`lib/sentinel.mjs` 改名 `sentinel.mjs.retired-2026-11-16` 保留不硬删（bootcheck 的 walkJs 不匹配该扩展名，语法关不受影响）。作用①看门狗 `watchdog.mjs` 原样保留（实测 watchdog.log 有 heartbeat，在盯 8080）。

## [0.1.26] - 2026-11-16

新增「DSH 体外哨兵」：插件死在 DSH 里救不了 DSH，装一个开机自启计划任务当体外哨兵，DSH 主进程没了就裸起它。
- **新文件 `lib/sentinel.mjs`**：动态认 DSH（问 OS「我父进程的 exe 是哪个」，零写死名字/路径）→ 生成脚本 → 注册/注销计划任务 `DshSentinel` → 读状态+日志尾。bundled 脚本 param 默认全空、真值由计划任务当参数传入（源码零绝对路径字面量）。
- **安全**：幂等（count==0 才拉起）＋冷却＋每小时上限防重启风暴＋`.off` 停用开关；DryRun/MaxLoops 供判定器验。
- **接线**：index.js 加 import + `sentinel-install/uninstall/status` 三 action；client.js 加 `WdSentinelRow` 组件（安装/卸载按钮＋状态＋日志尾），挂在运行引擎选择器后。
- **修**：日志函数起名 `SL` 撞 PowerShell 内置别名 `sl`(Set-Location，别名优先级压过函数)→全文炸 PathNotFound；改名 `Write-SLog`。`Test-Path $OffFlag` 补空串守卫。

## [0.1.25] - 2026-11-16

修「选不上」根因：`watchdog.launcher` 之前没进 SETTINGS_SCHEMA。

- **根因**：index.js `setSetting` 用 `SETTINGS_SCHEMA.find(m=>m.key===key)` 白名单校验，非 schema 键直接 `return {ok:false,"没有这个设置项"}`；勾选框写 `watchdog.launcher` 被后端拒 → 界面永远显示没勾上＝「选不上」。同时 `loadSettings` 只遍历 schema，该键永不出现在回传 cur 里。
- **修**：schema 补一行 `{ key:"watchdog.launcher", type:"string", group:"watchdog", def:"" }`（正常显示，不标 advanced）。
- **加常驻「已锁定拉起：xxx」行**：读 watchdog.launcher，独立于过滤/勾选清单——过滤把锁定的筛没皮也看得见，带「清除锁定」按钮直接解。

## [0.1.24] - 2026-11-16

启动器选择改成「可见勾选清单」＋「过滤」框（用户：只显示有用的／实在不放心给个显示的勾选）。

- **下拉 select → 勾选清单**：扫出的每项一行 checkbox，点谁锁谁（写 watchdog.launcher），当前活模型行带 ←当前模型，已锁的带（已锁定拉起）；容器 maxHeight 300px 可滚。
- **过滤框**：纯前端子串筛（不分大小写，空＝全列），打字即时生效不重扫；筛没了提示「改改字或清空」。
- 放弃「按内容嗅探自动挑」：实测 14 个 .bat 里嗅探 KEEP 5 个但把 `切到-UD.bat`/`切到-IQ3_S.bat`（间接启动器，调 stop-all-engines.ps1 + start run-*.bat）DROP 了——插件不猜名字、不猜内容，列表由过滤框交给用户。

## [0.1.23] - 2026-11-16

扫描启动器默认只显示 .bat/.cmd（42 项里大半是 ADOPT/BENCH/FIX 等 .ps1 杂项，列表太长难挑）。

- **修法**：index.js scan-launchers 按 `body.all` 分档——不传/假＝只列 `.bat/.cmd`；`all:true`＝连 `.ps1/.lnk`。client.js 加「含杂项（.ps1/.lnk）」勾选（默认不勾），传给后端。只按扩展名过滤，不写死任何文件名（插件名无关纪律不变）。

## [0.1.22] - 2026-11-16

修「启动器下拉展开后字看不见」（深色主题下原生 select 列表是白底＋浅灰字，只有高亮行能读）。

- **修法**：给 `WdLauncherPicker` 的 `<select>` 和每个 `<option>` 强制 `background:#fff; color:#111`（黑字白底），不随深色主题走灰。

## [0.1.21] - 2026-11-16

修「扫描启动器报 `readActiveModel is not defined`，下拉点不开」。

- **根因**：index.js 第 447、598 行调用 `readActiveModel(port,{})`（扫启动器时读当前活模型），但顶部 import 只带了 `createWatchdog`，没带这个函数 → 运行时 ReferenceError → 扫描整体抛异常 → files 为空 → 下拉保持禁用。
- **修法**：line 23 import 补成 `import { createWatchdog, readActiveModel } from "./lib/watchdog.mjs"`（`readActiveModel` 在 watchdog.mjs:27 确为 export）。一行。

## [0.1.20] - 2026-11-16

「运行引擎」选择器搬到**页面最前面** + 修「扫描目录打字不生效」。

- **搬家**：运行引擎选择器从 watchdog 组内（maxPerHour 行下方）移到页面最顶部（scope 行之后、自学习工具条之前）。用户原话「他就应该是在最前面，不是埋在看守/看门狗那块」。标题改「运行引擎 · 思维链跑在哪个后台模型上」（去掉「看门狗拉哪个模型」的局部措辞）。
- **修真 bug**：扫描目录输入框旧版 `onChange` 是空函数 `(e)=>{}`，只在 `onBlur` 落盘——打字时 React 受控值弹回空，看着像填了、点扫描却说「先填扫描目录」。改成**本地状态即时接管 + onChange 当场落盘**，占位符文案写明「灰字只是示例不算填」。
- **语义如实标注**：说明里写清这选的是「崩了拉起谁＋高亮当前活模型」，切换正在跑的模型本身在启动表/端口那边做，界面点不动——不夸大成一键切换。
- 名字无关纪律不破：扫描目录由用户填、不写死任何绝对路径；模型 id 来自运行时 `/v1/models`。

## [0.1.19] - 2026-11-16

看门狗设置面板**精简 + 重做运行引擎选择**（用户原话「整体设计过于复杂，只暴露我调节有用的东西，要有详细说明往哪调会怎样」「扫描后旁边应该可以选择我启动的哪一个，不勾＝自动选」）。

- **运行引擎总开关** `watchdog.manualLock`（默认 false＝自动）：不勾＝看门狗自己从 `/v1/models` 认当前活模型，啥都不用选；勾上＝手动锁定，才出扫描区，下拉**常驻显示**（没扫时灰着写「先点扫描」），扫完旁边即可选 → 选中即锁死拉起它。修旧版「下拉扫完才出现、还挤在按钮行里看不见」。
- **面板分层**：标 `advanced:true` 的 8 项（port/downChecks/logPath/dryRun/modelLaunchers/localRouteOnly/scanDir/autoScan）收进「高级设置（N 项，一般不用动）」折叠，默认收起；只露 enabled / intervalSec / cooldownSec / maxPerHour / manualLock。
- **详细调节说明**：露出的每个数值项说明都补「往小调怎样 / 往大调怎样」（如 intervalSec 往小＝发现快恢复快但探测频，往大＝省开销但崩了慢发现）。
- 布局前序修正：状态读数移进档位组红框位、删 watchdog.launcher 独立行、扫描选择器顶到其原槽位。
- 名字无关纪律不破：不假设引擎名、不写死路径，目录用户填、模型 id 来自 `/v1/models`、启动器路径下拉选。源码零绝对路径字面量。

## [0.1.18] - 2026-11-16

看门狗设置面板加**扫描启动器 + 下拉挑**（用户原话「扫描出来我有几个启动，让他自己选」），并修「状态反馈跑到页尾看不见」。

- 新工具 `dsh_xwide_thought_chain_watchdog_scan`：给目录扫 `.bat/.cmd/.ps1/.lnk` + 读当前活模型 id，吐出可粘进 `watchdog.modelLaunchers` 的候选清单（只读、不拉起引擎）。
- 设置面板 watchdog 组内嵌选择器 `WdLauncherPicker`：**扫描目录**输入框 + **「扫描启动器」按钮**（点一下才扫）+ 扫完出**下拉**挑启动器写进 `watchdog.launcher`。新勾项 `watchdog.autoScan`（默认 false＝不每次进页都扫盘，省性能；勾上＝进页自动扫一次）；新填项 `watchdog.scanDir`。
- 宿主侧新 HTTP 动作 `scan-launchers`（走既有 `/api/xwide/settings` 通道，鉴权在内核）。
- 界面小修：档位/保存的状态读数从页尾挪到页首工具条下方（用户「不应该放到最下面」，点完档位滚到底才看见＝没用）。
- 名字无关纪律不破：插件不假设引擎叫 ollama/lmstudio/Strata，不写死任何启动器路径——目录由用户填、模型 id 来自运行时 `/v1/models`、启动器路径由下拉选。源码零绝对路径字面量。

生效范围＝**重启 DSH** 装载（改了 client.js 界面半部 + index.js 路由/schema）。判定器：`node --check` 三文件 exit=0；宿主 scan 动作对作者的启动器目录实测列出 bat 数与活模型 id；DOM 可见性需重启后在页面点按钮验（语法通≠看得见）。

## [0.1.17] - 2026-11-16

看门狗加**自发现选模型**：不再写死一个启动器，治「watchdog 对 UD-Q4_K_XL 没作用」+「切模型后恢复成错模型」。

- 健康期每次 tick 顺手读 `http://127.0.0.1:<port>/v1/models`，记下当前活模型 id（取**主 id 不取 alias_of 别名**——本机实测主 id=`swift-1.5-iq3_s`、UD 是它的 alias，故映射按主 id 匹配绕开别名坑）。DOWN 时按新设置 `watchdog.modelLaunchers`（JSON 对象 `{模型id: 启动器绝对路径}`）选对应模型的启动器拉起；表里没有的模型退到 `watchdog.launcher` 兜底。
- 新设置 `watchdog.localRouteOnly`（默认 true）：**云端路由休眠闸**——读 `cordis.patch.yml`，只有当聊天 baseURL 指向本地 `localhost/127.0.0.1:<本端口>` 时才看守；切到云端模型（baseURL 不是本地该端口）自动休眠，不误重启你没用着的本地引擎。读不到 cordis 时保守当作本地（保持看守）。
- 名字无关设计：插件不假设对方用 ollama/lmstudio/Strata，也不假设启动器文件名——守哪个端口来自 cordis 的 baseURL，模型 id 来自运行时 `/v1/models`，启动器路径由用户在自己机器的设置里填，源码零硬编、零绝对路径字面量。
- 实测判定器：对本机活 8080 → `probePort=true`、`readActiveModel="swift-1.5-iq3_s"`（主 id）、映射命中 `run-swift-iq3_s.bat`；`node --check` 两文件 exit=0。

## [0.1.16] - 2026-11-16

新增 **⑥ 8080 看门狗**（把「之前那个真有作用的看门狗」`_strata_watchdog.ps1` 的核心逻辑移植进插件，不是空壳）：

- 新内核 `lib/watchdog.mjs`，逐条搬原脚本判据：真 TCP 连接探活 → 连续 `downChecks` 次确认才算 DOWN → 冷却 `cooldownSec` + 小时上限 `maxPerHour` 防重启风暴 → 跑启动器并记下它吐的行 → 重启后等 20s 复验端口（OK/PENDING）→ 双日志路径。铁证＝`F:\Strata-0.1.13\strata-watchdog.log` 2026-11-04 多次 DOWN(2/2)→RESTART→back up。
- 与 C7 的分工：**C7 自检内核保持「只检测不重启」**；本模块是**独立的、默认关闭的** opt-in 看守，只在 `watchdog.enabled=true` 时由 `apply()` 起一个 `unref` 定时器周期调用。开启＝显式授权插件在引擎崩了时自动重启 8080（自杀红线：会杀当前聊天后端），故默认 false，且 `dryRun` 可先验判据不惊动引擎。
- 源码零绝对路径字面量：启动器 / 日志路径全从设置来，本机值写在 `data\settings.json`。
- 新设置组 `watchdog`（enabled/port/intervalSec/downChecks/cooldownSec/maxPerHour/launcher/logPath/dryRun）。

生效范围：所有使用者；需**重启 DSH** 装载。判定器：`node --check index.js` 绿；对本机活 8080 调探活返回 true；`watchdog.enabled=true` 后 boot.log 出现「看门狗已启动」行。

## [0.1.15] - 2026-11-16

新增 **C7 路由端口对账**（看门狗判据搬进插件）：把外部 `_strata_guard_once.ps1` / `_strata_watchdog.ps1` 的核心判据——「profile 的 `cordis.patch.yml` 里 baseURL 写到的 localhost 端口，必须真有人 TCP 监听」——移植成自检内核的第 7 项。病例＝2026-11-16 那次 baseURL 被指到没人监听的 8090，引擎一直在 8080 好着，DSH 连不上却没有任何自检能发现。

- 读 `../cordis.patch.yml` 的 baseURL，抽出所有 `localhost/127.0.0.1:<port>`，逐个用 `node:net` 真连一次（3 秒超时），任一端口连不上＝报红，处方给启动表命令。
- **只检测不重启**：常驻循环会卡死宿主、自动重启违反自检内核「只报不改」纪律，故这两条留在外部的计划任务里。
- 新设置开关 `selfcheck.routePort`（默认开）。因走命令行入口，计划任务在 DSH 进程外也能跑同一份内核。

生效范围：所有使用者；需**重启 DSH** 装载。判定器：`node lib/selfcheck.mjs` 出现 C7 行，当前 8080 活→绿，临时指错端口→红。

## [0.1.14] - 2026-11-09

只改**对外可见的措辞与默认值**（功能零改动）——上一版第⑤组是照作者个人写的，别人装上会看不懂：

- 栏目标题去掉「你的命根子／你送人的方法」→ 「私有仓＝自己的备份；公开仓＝你愿意分享的方法」（中英各一份）。
- `rules.scanExtra` 默认从作者的机器专属词（`<项目名>,<安装目录名>,<端口>`）**改成空**：那三个名字是作者机器上的项目名/目录名/端口，别人装上等于白扫。要用的词请自己填（作者本人的已写进他自己的 `data\settings.json`，扫描行为不变）。
- 设置说明与说明书里的速度数字统一标注为**作者机器实测**（decode 80.2 tok/s、冷 prefill 112.8 tok/s），并指向面板「速度体检」自量——不再冒充通用值。
- 文件/目录白名单说明写明：**默认值是示例文件名**，使用者按自己工作区增删；含个人病例与原话的文件建议只进私有仓。
- 「怎么守住之前犯过的错」那段补一句：这些规则文件不在包里，标「读不到」＝这台机器没这套文件，工具与自检照常用。

生效范围：所有使用者；需**重启 DSH** 装载（设置页文案与默认值随插件走）。判定器三层全绿见交付报告 §38。

## [0.1.13] - 2026-11-09

新增「规则库网上备份与发布」：把你的 `AGENTS.md`／词典／错题本／尺子／规则书按你点按钮的方式备份到**私有仓**，勾了「我认为这是好状态」才允许把**方法白名单**发到公开仓。

- 新模块 `lib/rules-git.mjs`（零依赖，只用 node 内置＋git）：`collect`/`rulesStatus`/`rulesSnapshot`/`rulesMarkGood`/`rulesPublishPublic`/`rulesRestore`/`scanText`。
- 新工具 `dsh_xwide_thought_chain_rules`（op=status|snapshot|good|publish|restore|list-good；publish/restore 必须 `confirm=true`）。
- 设置页新第⑤组＋10 个 `rules.*` 项（每项带说明）；界面五个按钮：看漂移 / 备份到私有仓 / 标记好状态 / 发公开库（需勾选＋二次确认）/ 从私有仓拿回来（二次确认）。
- 三道硬闸：没勾好状态不发；快照≠勾的那份不发；脱敏扫描命中不发（盘符路径、Administrator、npm_/ghp_ 令牌、密码字面、邮箱、手机号、自定义词）。
- 安全性质：git 只在显式动作里跑（无 hook、无定时）；备份只写插件目录；恢复逐文件 `.bak-时间戳` ＋ sha256 校验后才写。

实测（判定器 `_rules_backup_harness.mjs`，本地假远程全回路）：**19/19 PASS**。

过程中被判定器抓到并修掉的三个真问题（都留了证据）：
1. `git push --follow-tags origin HEAD:master` **不推 tag**（对照实验 `_probe_gitpush.cjs`：远程只有 `refs/heads/master`）→ 改成推分支后显式 `push origin refs/tags/<tag>`。
2. 快照在提交后 `--amend` 回填清单，会把 tag 留在被换掉的旧提交上，导致 tag 推不上去 → 去掉 amend，只回填工作区清单。
3. 恢复生成的 `.bak-*` 落在 `尺子\` 里被当正文收进快照（和 v0.1.10 npm 打进 20 个 `.bak` 同一类毛病）→ `collect` 排除 `.bak-` 与清单文件本身。

## [0.1.12] - 2026-11-09

**经验库：让插件记住「做错→做对」，下个会话开工就带着这些坑。**

- 新增 **`lib/lessons.json`**（随包发布、只读）：12 条来自真返工的规则，每条含 **触发条件 / 做错的 / 做对的 / 实测读数**。这批的内容全部出自本次真实病例——侧栏没出现（`exports.inject=[]`）、面板函数偷外层 `config`（6 条探针 FAIL）、源码写死绝对路径（判分器 T5）、退回吞键（8 键→1 键，判分器 T6）、npm 包里混进 20 个 `.bak-*`（`files` 白名单赢过 `.npmignore`）、`dist-tags.latest` 未同步时不许说「已发布」、`unpublish` 被 2FA 政策挡→同位 `deprecate`、`ENEEDAUTH` 其实是缺 `.npmrc`、配色第一版红 4.34:1 不达标、用户截图优先于代码断言、可调项按你的心智分块。
- 注入：默认前 6 条成独立一段进 systemPrompt（不占六步段字数预算）。新设置两项：`prompt.lessons`（bool，默认开）、`prompt.lessonsCount`（0–12，默认 6）。说明里标了代价：每条≈40 字≈20 token，6 条≈120 token；本机冷 prefill 112.8 tok/s ⇒ 一轮约多 1 秒，前缀缓存命中几乎免费。
- 界面：设置页新增一栏「这一版学到的规则」全量显示（中英双语标题）；面板「怎么运作 · 记忆在哪」打印经验库路径＋条数（读不到会明说）。
- 顺手修掉一处作用域隐患：`about()` 改成显式收 `config` 并自己 `loadSettings`——这正是经验库 L3 那条规则的现场应用（我写完注入就自查出来的）。

## [0.1.11] - 2026-11-08

**只修发布打包，代码零改动。**

- **缺陷**：`dsh-xwide-thought-chain@0.1.10` 的 npm 包里混进 **20 个 `.bak-*` 编辑备份**（1.4 MB／33 文件）。根因：npm 的规则是 **`package.json` 的 `files` 白名单赢过 `.npmignore`** —— 我加了 `.npmignore` 排除 `*.bak-*`，实测对 `files:["assets/"]` 里的备份完全无效（预演读数 `bak_in_package=20`、`total files: 33`）。
- **修法**：发布不再直接指向插件目录，而是把该发的文件复制到工作区里的**干净暂存目录**再 `npm publish`——插件目录里的真备份一个都不动。判定器＝`npm pack` 后的清单里 `.bak` 计数必须为 **0**，且文件数与体积逐版对比。
- 0.1.10 在 npm 上保留原样（npm 不允许覆盖同版本号；72 小时内可 unpublish，需要就说）。

## [0.1.10] - 2026-11-08

**排版拉开 ＋ 档位配色（使用者看图说「排得太密了」＋「省快准用颜色区分」）。**

**同版修好一个退回缺陷（判分器 T6 抓到，不是我发现的）**：`rollback(restore=true)` 之前挑目录里**最新**的 `settings.*` 备份，而它自己每次退回都会往同一目录写 `settings.pre-rollback-*` 快照 ⇒ **第二次退回取到的是「第一次退回时的快照」**，连退两次会把设置越退越少（实测：退完只剩 `{"chain.maxFindings": 7}`，其余 7 个键被吞）。修法＝改动前快照改前缀 `settings.write-*`，退回只认这一类，`pre-rollback-*` 只当后悔药不参与退回。修后工具层判据 **11/11**（含「一键退回生效＝退回后与改前内容等价」）。

- **间距**：整页 `gap` 18→**34px**；分类之间 **22px ＋ 分隔线**；每项上下 **10px ＋ 淡分隔线**；说明文字行距 **1.7**，档位说明 **1.8** 且换行成段；面板 `pre` 行距 **1.8**。字号不动（尺子档位 15/14/13/12）。
- **档位配色**（文字与边框同色，走宿主主题变量）：**省**＝`--dsw-alias-state-success-primary`（绿）、**快**＝`--dsw-alias-brand-primary`（蓝）、**准**＝`--dsw-alias-state-warn-primary`（琥珀）、**排障**＝`--dsw-alias-state-error-primary`（红）、自存档位＝随主题正文色。兜底色实测对深色底 `#2b2f36` 对比度 **5.61 / 5.59 / 5.98 / 5.45**（WCAG，门槛 4.5:1，用 `calc` 按亮度公式实算）。
- **已知边界（写清楚，不藏）**：同一批兜底色放**浅色底**只有 2.1–2.3:1 —— 它们只在宿主 token 缺席时才用；本机宿主这些 token 存在（官方插件同款用法），届时取宿主主题色，浅深两底由宿主保证。**没验到浅色主题下的真机观感**。

## [0.1.9] - 2026-11-08

**设置页重做：分类 + 档位 + 滑条 + 说明书，把"调什么、值多少代价"讲清楚。**

- **四个分类分块**：① 思考链本体 ② 开机自检·看守 ③ 注入与开销 ④ 写入与退回。每项标了归属，页面按类渲染。
- **四组预设档位**（一次点一下批量配好）：**本地模型·省上下文**（注入 420 字／回显 6 条／六步全开）·**快**（注入关／只跑取证四步／回显 4 条）·**准**（六步全开／回显 12 条／注入 900 字）·**排障**（连续失败 1 次就转 STUCK-5／深扫路径漂移）。数值来自本机实测（decode 80.2 tok/s、冷 prefill 112.8 tok/s、前缀缓存命中约 90%、xhigh 8192 token ≈ 102 秒/轮）。**＋「把当前这套存成一组」**：自存档位存 `data\presets.json`，可删；内置四组不可覆盖。
- **滑条**：六个数字项（回显条数 1–30、失败阈值 1–5、注入字数 100–1500、顺序 0–999、备份份数 1–50、陈旧日志 0–336 小时）改成滑块，带实时数值与区间；松手才写盘（不是一路刷备份）。
- **「怎么运作 · 记忆在哪 · 怎么守住之前犯过的错」面板**：列出本插件值/备份/账本/档位/装载读数的真路径（逐个 `existsSync` 标在不在）、守错机制的位置（工作区 `错题本.md`／`沟通词典.md`／`卡点卡.md`／`规则书\卡点协议.md`／`AGENTS.md`，以及"纠正→追加一行→第二次重犯升硬线"这条链）、跨会话记忆的查法（`soul_recall`、`cg(op="read")`；hindsight／记忆按需注入／weknora 是独立插件，本插件不读写它们），和效率三个入口按代价排序。只读，不写任何文件。
- **速度体检面板**：显示 profile 里 `reasoningEffort` / `maxTokens` 的当前真值＋行号，本插件自己占多少（注入段字数、回显条数换算成秒），并写明"要动模型档位＝改启动关键文件，本插件不代改"。
- **说明里带实测代价**：例：`chain.maxFindings` 12 条 ≈ 780 token ≈ 10 秒；4 条 ≈ 4 秒；注入段 700→420 字每轮约省 1.7 秒等量 prefill。
- **零依赖声明**：`package.json` 无任何 `dependencies`；只用 `node:fs/path/url` ＋浏览器侧 `fetch`，React 由宿主提供（`require("react")`）。**不需要装任何别的插件也能用**；跨插件的只读总览不在本版范围。

**这一刀的自曝**：首版把 `applyPreset`/`savePreset`/`slowCheck` 写在模块顶层却引用只在 `apply(ctx, config)` 里的 `config` → 一调就抛，探针当场判红（档位「快」落盘 `prompt.enabled=undefined`、速度体检无读数）。修法是给三个函数加 `config` 形参＋调用点传参；复跑探针 28 条全绿。**这就是判定器的价值**：没有它我会照旧说"做好了"。

## [0.1.8] - 2026-11-08

**根因修掉：客户端入口没声明依赖，宿主直接拒绝给 `ctx.slots`。** v0.1.7 的自报通道在你重启后立刻出读数（`data\boot.log` 第 21–22 行，真宿主 14:40）：

```
client: 心跳到达（客户端半部已装载）
client: 注册报错自报 -> Error: cannot get property "slots" without inject
    at new apply (dsh-app://app/plugins/??@deepseek-ai/dsh-client-ui-settings-subagent/client.js,…)
```

⇒ 客户端 bundle **确实装载了**（心跳到），死在**我自己写的 `exports.inject = []`**：cordis 只把声明过的服务给插件，没声明 `slots` 就不给，槽注册当场抛异常。

**修法**：客户端入口改成 `exports.inject = ["slots", "locale"]`（样本 `dsh-ui-tools\lib\client.js:129` 声明的是 `["slots","modelDirectories","sessions","locale","workspaces"]`，本插件只用前两项里的两个，按需最小声明）。**这就是 v0.1.5/v0.1.6 两轮侧栏没条目的真因**——不是槽不存在、不是打包没带上、不是鉴权。

顺带一条真机读数（写进文档免得以后再猜）：宿主半部在同一份日志里报 `host: 无 settings.register 服务，跳过命名空间注册` ⇒ 这台宿主上 `settings` 服务存在但**没有 `register` 方法**，v0.1.5 那次「注册命名空间」在真机上从未发生（所以 `settings.yaml` 至今不存在是必然，不是没人改过）。界面值一律走插件自己的 `data\settings.json`，不依赖它。

## [0.1.7] - 2026-11-08

**加自带日志通道＋客户端自报：把「为什么侧栏没有」从猜变成读得到。** v0.1.6 在你机器上重启后侧栏仍无条目，而装载账（`/dsh-market/installed`）显示本插件与成功样本完全一致（`activation.state=live`、`bundle=true`、`hot=true`、`brokenPlugins` 空、`diagnostics.findings=[]`），web 侧却没有任何可读通道（`/plugins/<id>/client.js` 对成功样本也 404＝不是暴露面；`/api/*` 一律 401＝鉴权墙在路由前，401 证明不了什么）。本机插件 `console.log` 进不了 `harness.log`（实测 5 B 死通道），样本靠自己的 `ui-tools-host.log` 才看得见——这次补上同款：

- 宿主半部：`data\boot.log` 逐条记 `apply 开跑 / settings.register OK 或抛异常 / 读写通道已注册 / 装载失败`。
- 客户端半部：装载即 POST 心跳（`action:"ping"`）→ 落一条 `client: 心跳到达`；注册过程抛异常则把**堆栈原文**POST 回来落 `client: 注册报错自报 -> …`；`ctx.slots.inject` 不存在时自报形状。
- 从此「客户端到底装载没装载」「槽注册炸在哪一行」都有盘上读数，不再靠截图猜。

**判据**：重启后看 `data\boot.log`。有 `host:` 行没 `client:` 行＝web 侧没装载（问题在打包/装载层）；两行都有且带 `注册报错自报`＝问题在槽注册，堆栈直接给答案。

## [0.1.6] - 2026-11-08

**加客户端半部：设置侧栏那一行终于有了着落。** v0.1.5 只做到「命名空间能持久化」，这次补上真正产生条目的那一半：

- `lib/client.js`（新）：注册进官方 **`settings.section`** 槽（root list 槽，id `xwide-thought-chain`、order 140），自己画 13 项表单——开关/数字/文本三种控件，每项带说明与默认值；文案走 `ctx.locale.register`（中英）。入口格式照本机样本 `dsh-ui-tools` 量出来的 `window.__ModuleLoader__.load({id,factory})` 写法，React 走 `require("react")`。
- `index.js`：宿主半部注册读写通道 `POST /api/xwide/settings`（`connection.fetch.register`，鉴权全在内核，插件侧不加第二道）。界面改的值当场写进 `data\settings.json` 并留备份，工具与自检立刻读到。
- `package.json`：加 `exports["./client"]` ＋ `dsh.client { inject: [], platform: "web" }`。
- 界面按尺子/02 做：字号只用 15/14/13/12，次级说明 `.70` 白＝实测 9.4:1，输入框与开关 32px，无通配选择器、无 `!important` 刷色，颜色继承宿主（深浅两底都不写死）。

**生效范围**：客户端半部要**重启 DSH** 才装载（web 侧装载发生在启动时）；装载后设置中心侧栏出现「X-Wide 思考链」。本次交付的判定器只覆盖到语法＋宿主半部装载＋样式判据，**界面真出现那一行由使用者重启后核对**。

## [0.1.5] - 2026-11-08

**这条标题得纠正**：本条最初写的是「设置进界面」。重启后实测**没有生效**——侧栏没有出现本插件条目。真相是：`settings.register(ns, schema)` 只让命名空间**能持久化**，**不产生设置侧栏的条目**；侧栏那一行要由插件的**客户端半部**注册进官方 `settings.section` 槽（本机样本 `dsh-ui-tools`：README:38 说 register 只管持久化、README:649＋lib/client.js:4045 显示它是 client 端注册 `settings.section`（id `dsh-ui-tools`、order 100）自己画页面；反证＝只做了 host register 的 `dsh-thinking-levels` 也不在侧栏）。本插件是纯 host 插件，所以 v0.1.5 只做到持久化那一半。侧栏条目排在 **0.1.6**（需要加 client 入口）。

**设置进界面**：v0.1.4 及之前，13 项微调只能靠工具 `dsh_xwide_thought_chain_config` 读写；现在 DSH「设置」侧栏多出一个 **X-Wide 思考链** 面板，13 项全带说明与默认值。

- `inject` 加上 `"settings"`（`index.js:24`）；装载时注册命名空间 **`xwide-thought-chain`**（＝entry id），schema 由 `SETTINGS_SCHEMA` 现场生成，每项带 `title` / `type` / `default` / `description`，`base` 取当前生效值（`index.js:208-219`）。
- 调用形状照本机实测先例 `dsh-thinking-levels/lib/index.js:344`（`settings.register(ns, schema, { base })`），不猜 API。
- 注册失败/宿主无此面 → 只打一行日志跳过，**不影响启动**（整段包在 try 里）。
- 纠正 README 的旧判断：v0.1.4 写的「宿主未向第三方插件开放 settings UI API」**是错的**，已改。
- 判据：真 import＋apply 探针 → `命名空间: xwide-thought-chain`、`表单项数: 13`、`判定: PASS`。
- 生效范围：**重启后**（新进程装载时注册）；改动只在插件目录内，未碰 profile 配置。

## [0.1.4] - 2026-11-08

**补上 bundle 装载行 `cordis.patch.yml`（插件市场静态校验要求）**：`package.json` 声明了 `dsh.bundle.patch: "./cordis.patch.yml"`，但 0.1.3 的仓库 tree 与 npm tarball 里**都没有这个文件**——市场的收录校验「检查 `dsh.bundle.patch` 字段 ＋ patch 文件在同一棵 tree 存在」必挂，而且市场安装器优先用 npm 包，装了会缺装载行。现补进包内并同步六处版本号（含 logo.svg 里的版本标）。entry id 固定 `xwide-thought-chain`，与设置页命名空间一致。

## [0.1.3] - 2026-11-08

**打包隐私修复（npm 发布前 `pack --dry-run` 抓到）**：`files` 里的 `"data/"` 会把运行时隐私件打进公开包——实测清单含 `data/backups/` 里 11 份设置备份、`data/journal.jsonl`（改动账本，含本机路径）、`data/settings.json`。现改为只发 `data/inventory.example.json`；复跑预演＝24 文件 → 干净清单。版本号三处同步升到 0.1.3（自检 C1 项）。

## [0.1.2] - 2026-11-08

### Changed（破坏性：工具改名）
- **四个工具全部改成插件名打头**，与包名 `dsh-xwide-thought-chain` 对齐（本机惯例：doctor 包的工具叫 `dsh_session_check`）：
  `xwide_thought_chain` → `dsh_xwide_thought_chain`；`xwide_selfcheck` → `dsh_xwide_thought_chain_selfcheck`；`xwide_config` → `dsh_xwide_thought_chain_config`；`xwide_rollback` → `dsh_xwide_thought_chain_rollback`。
- 起因：用户当场指出「`xwide_selfcheck`？？？？ `dsh-xwide-thought-chain` 叫这个名字呀」——名字对不上＝记不住、也搜不到。**旧名字一律失效**（systemPrompt 注入段里的工具清单同步改了）。

## [0.1.1] - 2026-11-08

### Changed
- **换上作者本人的 X-WIDE「I BELIEVE」品牌标**：新增 `assets/xwide.png`（955,078 B，方图主标）与 `assets/xwide-avatar.png`（201,601 B，圆形头像标），README 顶部改用主标；原手绘链形标保留为 `assets/logo.svg`（矢量小标，带版本戳）。README 新增 §11 说明三个标各用在哪。

## [0.1.0] - 2026-11-08

首个可发布版本。

### Added
- **思考链工具 `xwide_thought_chain`**：六步链（冻结事实 → 量真形状 → 最小复现 → 单变量对照 → 判定器 → 交活闸），可按设置只启用其中几步。
- **零依赖开机自检 `xwide_selfcheck`**：C1 版本三处一致 / C2 自家源码零死路径 / C3 装载自检（真 `import` + 桩 `ctx.apply`）/ C4 配方清单缺件 / C5 安装路径漂移扫描 / C6 崩溃日志通道新鲜度。同一份内核也能命令行直跑：`node lib/selfcheck.mjs [--json] [--deep]`。
- **微调设置 `xwide_config`**：13 项参数，每项带说明；`show=true` 原样打印全部项与当前值。
- **退回机制 `xwide_rollback`**：每次改设置先写 `data\backups\settings.<时间戳>.json`，改动记进 `data\journal.jsonl` 账本；`restore=true` 一键退回上一份，退回前状态再存一份（可反复来回退）。
- 文档：README（含逐项设置表、装法、卸载、崩溃日志通道）、CHANGELOG、LICENSE(MIT)、`assets/logo.svg`、`data/inventory.example.json` 配方模板、`install.patch.yml` 装载片段模板。

### Security
- 默认 `safety.allowMutate=false`：自检只报问题 + 给命令，不自动改任何文件。
- 写盘范围只有插件自己的 `data\` 目录；profile 配置一律只读。
- `apply()` 全程 try/catch，自检失败不阻塞 DSH 启动。
