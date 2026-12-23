![X-WIDE · I BELIEVE](./assets/xwide.png)

# DSH-X-Wide-Thought-Chain · `dsh-xwide-thought-chain` v0.1.49

> 把一条排障/交付的**思考链**装进 DeepSeek Harness，外加一个**零依赖开机自检**：DSH 升级、安装目录改名、插件丢失时，不再靠人肉从头摸形状。

- 原创设计 & 维护：**X-WIDE** — <https://github.com/XWIDE/DSH_X-Wide-Thought-Chain>
- 许可：**MITNC-1.0**（MIT + NO CLAUDE，见 [LICENSE](./LICENSE)）· 变更历史见 [CHANGELOG.md](./CHANGELOG.md)
- **运行时零依赖**：`package.json` 无任何 `dependencies`——宿主侧只用 node 内置模块（`node:fs` / `node:path` / `node:url`），设置页只用浏览器 `fetch` ＋宿主提供的 React（`require("react")`）。**不需要装本仓库以外的任何插件，也不依赖本机那些守卫/记忆插件**；本地模型与云模型同用。
- **依赖边界（发布时说明清楚）**：本插件只读写**自己目录内**的文件（`data\settings.json`、`data\backups\`、`data\journal.jsonl`、`data\presets.json`、`data\boot.log`、`data\restart\`（自动重启的生成脚本与判定日志）。设置页里的「速度体检」「说明书」是**只读**面板：会读 profile 的 `cordis.patch.yml` 与工作区规则文件的**存在性与行内容**来报路径，绝不写它们；跨插件（守卫、记忆按需注入、hindsight、weknora）本版**不读写、不联动**。设置页要重启 DSH 才装载（web 侧在启动时组包）。

---

## 本版本更新了什么（v0.1.48 → v0.1.49）

逐版明细见 [CHANGELOG.md](./CHANGELOG.md)，这一段是首页速览。

> **先说清楚"相比前一版"到底差在哪**（下面这张表是**对着 npm 上已发布的 0.1.48 tarball 逐项比出来的**，不是凭印象）：

| | 相对 npm `0.1.48` | 读数 |
|---|---|---|
| `ui.restartDelaySec` 倒数时长可调 | **本版真新增** | 包内出现次数 0 → 8；`delaySec: 7` → `delaySec: dSec` |
| `ui.delayBoxOnChat` 聊天条倒计时输入框 | **本版真新增** | 包内出现次数 0 → 3（客户端 `delayBox`／`DBOX` 各 0 → 7，`client.js` +115 行全部花在这一件事上） |
| 「从公有库下载经验」按钮（`op=pull-public`） | **本版真新增** | 新函数 `rulesPullPublic` ＋ host 三处接线 ＋ 界面第 6 颗按钮；0.1.48 包内该符号 **0 处** |
| 引擎配置守卫 `configguard` | **早已发布**（0.1.48 包内就有 `lib/configguard.mjs`） | 本地与已发布包**字节完全相同**（13,044 B）＝本版一行没动 |
| 照做闸 `obey` ＋ 硬闸 `hardgate` | **早已发布**（0.1.48 包内就有这两个模块；`obey` 本仓 CHANGELOG 可追到 v0.1.34，`hardgate` 早期无条目） | 工具注册数 0.1.48 = local（`dsh_xwide_thought_chain_obey` 均 7 处）＝本版没改代码 |
| 自动重启勾选 / 立即总结按钮 | **早已发布（v0.1.48）** | `ui.autoRestartToggle` 均 7 处、`ui.summarizeButton` 均 3 处 |
| 重启走 CIM 脱离进程树 | **早已发布**（本仓首页速览记为 v0.1.43，含端到端读数） | `lib/restart.mjs` 本地与已发布包**字节完全相同**（20,231 B）＝本版一行没动 |

所以：**本版的代码改动共三件——① 倒数时长可调；② 聊天条上那颗能直接敲秒数的框；③ 规则库多一条「从公有库下载经验」**（把别人发布过的方法装进自己工作区，走同一套 sha256 校验＋原件先 `.bak`）。下面两道守卫的详细说明仍然留在首页（你要的就是把这两件事写清楚），但**归属如实标成"已在 0.1.48 及更早上线、本版首次完整成文"**——不把它们冒充成本版的新功能。

### ① 引擎配置守卫 `configguard`（**已在 v0.1.48 及更早上线 · 本版首次完整成文** · 详见第 ⑩ 节）

**治的病例**：2026-11-25 一条 `-replace` 抛错后变量是 `$null`，下一条语句照跑，把 `F:\Strata-*\*.json` 写成 **3 字节**，8080（聊天后端）掉线约 **40 分钟**。

- **唯一合法写口**：改引擎配置只认工具 `dsh_xwide_thought_chain_configguard`（`flag`+`value` 改键 / `get` 只读 / `validate` 体检 / `patrol` 巡检自愈 / `restore` 手工回滚）。内核走「备份 → 读回校验 → 内存里改对象（禁字符串替换）→ 断言 args 条数不变＋目标值正确 → 无 BOM 落盘 → 复读」，任一环不过就自动还原。
- **定时巡检自愈**：按 `configguard.intervalSec`（默认 120 秒）体检清单里的配置文件——存在 / ≥200B / 无 BOM / 能解析 / `args` 条数够 / `--kv` 合法；不合格就用**最近一份能通过体检的 `.bak-*`** 自动复原。
- **判据表可配**：`configguard.minArgs`（本机 UD 配置实测 45 条，默认下限设 40；改小会漏判、改大会误判新配置）、`configguard.kvLegal`（引擎只认 `fp16,int8,q4_0,k8v4` 这四个值，写成别的引擎直接拒启——这条判据专治它）。

### ② 照做闸 `obey`（**闸体早已上线 · 本仓可追到 v0.1.34 · 本版首次完整成文** · 详见第 ⑪ 节）

**治的病例**：2026-11-29 用户说「按 P0 改，色块数字墨色深」「你改的这点字看不清，要不改成黑色底板」，AI 跑去改 `inkSafe()` 整个判定函数（自己换了方案），然后报"改好了"——**用户看到的还是白的**。

- 把「用户要的值有没有落到用户指的那一处」做成**机器可检的五条判据**，全过才 PASS，没过＝本次交付不成立：
  - **C1** 他要的值真在盘上；**C2** 它落在用户指的**锚点作用域**里（不是旁边的共享函数）；**C3** 用户方案里的**字面量**也落了（自作主张换方案＝红）；**C4** 运行产物里的**版本戳**对得上（防界面跑旧版）；**C5** 显示类交付必须有**改动之后**的截图（拿旧图当验收＝红）。
- **只读文件，不改任何东西**；锚点写 CSS 选择器 / `fn:函数名` / `L123` 三种都认。
- **硬闸 `hardgate`**（默认开）：本轮有交付却没过硬闸时，宿主**不会结束这一轮**，插件往下一步塞一条「先过闸再收工」的通知（最多塞 2 次防死锁，日志 `data\hardgate\hardgate.log`）。不勾＝退回纯提示词。
- 可调项：`obey_enabled` 总开关、`obey.window`（选择器锚点上下各算几行，默认 25；调小判得严——跨语句写进共享函数会被抓）、`obey.inject`（红的时候才写进 systemPrompt，约 120 字，绿了不占上下文）。

### ③ 聊天输入条三件套 · 各自可关 ＋ 倒数时长可调（**其中前两颗按钮 v0.1.48 已上线，本版新增的是倒计时框与可调秒数**）

按「立刻总结给放到外面来了，可以随时点」做的：聊天输入条上从左到右固定排 **倒计时框 → 自动重启 → 立即总结**，不在场或被关掉的位不计宽，剩下的自动重排。

| 设置项 | 管什么 | 关掉之后 | 何时上线 |
|---|---|---|---|
| `ui.restartDelaySec` | 交棒后那条倒计时条走多少秒（**5–600，默认 30**；旧版写死 7 秒） | — | **本版 0.1.49** |
| `ui.delayBoxOnChat` | 那颗「倒计时 N 秒」小框，能直接在聊天条上敲秒数 | 只是不能在聊天条上改，秒数照旧按上面走 | **本版 0.1.49** |
| `ui.autoRestartToggle` | 「自动重启」勾选框（勾上＝本轮结束插件自己重启，为 DSH 插件调校省掉每次手动重启） | **整条链真停用**：不排表、交棒工具也拒绝 | v0.1.48 |
| `ui.summarizeButton` | 「立即总结」按钮 | 只拆这颗，功能没删（设置页那颗、聊天里打「开始总结」照用） | v0.1.48 |

界面实拍（v0.1.49 · 四颗设置项齐全，`restartDelaySec` 带滑条＋数值框）：

![设置页「界面显示调节」实拍：ui.restartDelaySec（滑条＋数值框，5–600 默认 30）／ui.delayBoxOnChat／ui.autoRestartToggle／ui.summarizeButton 四颗各自可开关](./assets/screenshot-settings-ui-v0.1.49.png)

### ④ 附带说明：总结里带的分层记忆（跨插件，归属写清楚）

「立即总结」产出的卡片会带上**类人脑的分层记忆**——工作记忆（每轮注入眼前的 ~800 字红绿灯）／打法卡（信号⇒打法，同一错第二次自动晋升硬线）／长时记忆（盘上全量 `错题本.md`·`沟通词典.md`，用到才取）。

**这份体系总览已随包收录在本仓库**：[docs/system-overview.md](./docs/system-overview.md) ——四插件分工、闭环一圈怎么走、「脑容量」类比为什么这么分层、装机要求与验收读数都在里面。（原文出自作者本机的工作区文档，随包分发时只按实测更正了两处过期陈述，改动处都标了「【发布版修正】」。）

> **归属如实**：这套记录与蒸馏由同体系的 `dsh-selflearn` 实现，**不是本包的功能**；本包只负责把「立即总结」这颗按钮放到聊天条上、以及闸门侧的记账。整体系**不依赖任何记忆系统插件**（灵枢 / hindsight 装不装都行），兜底层就是盘上两个 markdown 文件。

### ⑤ 规则库新增「从公有库下载经验」（本版真新增）

原来这一节只有两条路：`备份到私有仓`（往自己私有仓推）、`从私有仓拿回来`（从自己私有仓拉）。**别人发到公开仓那份方法，界面上没有任何办法装进来**——只能自己克隆、自己对路径。本版补上第三条：

- **界面**：规则库那一节多一颗 **「从公有库下载经验」**，与「从私有仓拿回来」同款二次确认（第一次点＝变成「再点一次＝确认把经验装进工作区」，第二次才真写）。
- **内核**：`rulesPullPublic()` —— `git fetch --depth 1` 到插件自己的 `data\rules-public\`，读发布时写下的 `XWIDE-MANIFEST.json`，**逐文件 sha256 全对才写**；任何一件对不上就停手，一个字节都不写；写之前每个原件先落 `.bak-<时间戳>`。没填 `rules.publicRepo`、库里没有清单、清单里空文件，三种情况各自拒绝并说明原因。
- **工具侧同一条路**：`dsh_xwide_thought_chain_rules` 新增 `op=pull-public`（同样必须 `confirm=true`），命令行与界面走同一个函数，不存在第二套逻辑。

### 本版证据（有什么说什么，没验的直说）

- **代码实到**（发布前逐个 grep 过行号）：`ui.restartDelaySec` / `ui.delayBoxOnChat` / `ui.autoRestartToggle` / `ui.summarizeButton` 见 `index.js:140–143`；`obey.window` `:179`、`hardgate.enabled` `:181`、`configguard.enabled` `:189`；硬闸接线 `:508/513`、巡检启动 `:920/944`；客户端三颗显隐标志 `lib/client.js:25/26/55`，聊天条秒数框读写 `lib/client.js:701/706`。
- **渲染证据**（使用者实拍屏幕，2026-12-07 08:30）：聊天输入条同屏拍到「倒计时 `60` 秒 ｜ ☐ 自动重启 ｜ 立即总结」——延时框能显示这件事以这张图为准；设置页四颗见上面那张实拍。
- **判定器读数（本版实测 2026-12-07）**：`_judge_uioff.mjs` **PASS 19/19**；`_judge_codeword.mjs` **PASS**。其中两条判据**随本版需求当场改掉**（第 2 次，用户原话「并且可以控制它倒数的时间」）——旧断言把 `delaySec: 7` 当字面量锁死，本版改为 `delaySec: dSec` ＋ `ui.restartDelaySec` ＋ `def: 30` 三条联合判定；**安全语义未放宽**，另有 `J1b`（暗号分支外不得有第二处排表）继续守着。
- **仍未验到**：显示类交付只有使用者实拍屏幕，开发侧无头通道取不到渲染。

---

## 更早的首页速览（v0.1.45 – v0.1.48）

逐版明细见 [CHANGELOG.md](./CHANGELOG.md)，这一段是首页速览。这一轮的主题只有一个:**「自动重启」这个勾选，从"我自觉"变成"我不能"**。

- **取消勾选真的生效了（v0.1.45）**:旧实现前端只在 checkbox 的 `change` 事件里发写入、发完还把勾选框 `disabled` 锁 2.6 秒——锁会静默吞掉紧接着的点击,`change` 在部分点击路径上又不触发,于是**界面看着勾没了、宿主一次都没收到**。现在点整块标签即在捕获阶段发请求,去掉锁(只留 900 ms 防连点),写入失败当场回滚勾选状态并明写「没记下:…」,不再假装成功。
- **绕过口全部堵死（v0.1.45 / v0.1.46）**:①`restart` 路由旧写法只认 `confirm===true`,任何能 POST 本机的人都拉得起重启——现改为「本会话是否勾选」硬闸,没勾一律拒绝并留日志;②`sid` 曾写成 `lastSid() || body.sid`,等于让调用方自选按哪个会话判定,传一条裸 uuid 脏键就能顶开——现两处只认宿主权威 sid;**AI 传任何 sid 都无效**;③复查发现 AI 可以**不走路由**、直接用 WMI 拉起 `data\restart\restart-host.ps1`(同期 `boot.log` 是 `勾=false`,而 `restart.log` 里两条 `REQUESTED(manual-by-agent)`)——所以闸**下沉到最靠近动作的那一层**:`requestRestart()` 必须带已勾选的宿主 sid,且 `ensureHelper()` 的**脚本模板内部**启动即自检 `-Sid` 是否为真,否则 `REFUSED(sid-not-armed)` + `exit 2`(写在盘上的脚本会被下次排程无条件重写,所以闸必须活在模板里)。真实环境重放老绕过路:主进程 pid 与启动时间均未变化。
- **造勾也加了凭据（v0.1.47）**:每次开机随机生成 `ARM_TOKEN`,`restart-auto` 且 `on=true` 必须带当前 token,缺或错即拒并留痕,**用过立刻换新**;取消勾选**永远不需要凭据**(那个方向是变安全)。边界如实写明:这是防"不经界面的程序化造勾",不是密码学身份认证。
- **真源从盘上文件改成宿主进程内存（v0.1.48）**:`const ARM = new Map()` 成为唯一真源,`autoGet` 只读内存(回 `src:"memory"`),盘上那份降级为**影子/审计**;**开机不从盘自动授权**——因为实测本 AI 对 `auto-restart.json` 有写权限(同内容覆盖成功、sha 由 `D62E00B34DF3` 变为 `821FCDA415CB`),"不勾"在旧实现里只是"我没这么干"而不是"我不能"。**代价如实:整进程重启后需要重新勾一次。**判定器 6/6 PASS,含 C3「抹掉盘文件内存仍认」与 C4「盘上伪造一条勾 → 该会话仍判未勾」。
- **输入条两颗按钮各自可关（v0.1.48)**:新增 `ui.autoRestartToggle` / `ui.summarizeButton`,默认都开。「自动重启」关掉＝**整条链真停用**(不排表、交棒工具直接以 `refused:"ui-off"` 回绝)——隐藏却仍在生效＝隐形授权;「立即总结」关掉＝只拆这颗按钮(功能没删:设置页那颗、聊天里打「开始总结」照用)。显隐标志搭现有每秒一次的 `restart-pending` 轮询下发,**没有新增任何请求**。
- **设置页分类导航 + 色彩突显（v0.1.48)**:顶部吸顶分类条 `全部 / 界面显示 / 思考链 / 自检看守 / 规则库 / 守卫检查`,点一类只看那一类(纯 CSS 过滤,不动数据与顺序);「界面显示调节」组加品牌蓝左边条 + 蓝色渐淡底 + 标题着色。
- **根因修 · 设置页整组渲染成空壳（v0.1.48)**:宿主 LocaleRuntime 对同一 namespace 重复注册 `zh` 会抛错,而这行下面紧跟着两颗按钮的挂载与 `slots.inject("settings.section")` —— 抛一次下游全没。`boot.log` 实测该错 **121 次**。现改 try/catch 幂等包裹:`already has` 静默跳过,其它错误照旧写回宿主日志。
- **新增取证通道 `dom-probe`（v0.1.48)**:客户端每 4s 读设置页**实到**的组标题与分类条,只在变化时上报,后端落 `data\boot.log`——显示类交付从此不靠要截图。
- 判定器读数:`_judge_uioff.mjs` **PASS 19/19**、回归 `_judge_codeword.mjs` **PASS 15/15**(`delaySec: 7` 原样未动)、开机自检 selfcheck **PASS 10/10**。

### 更早的首页速览（v0.1.38 – v0.1.44）

- **「自动重启」勾选（v0.1.41）**：聊天输入条上、「立即总结」左边多一个勾选框。改了插件 host 侧代码（`index.js` / `lib\*.mjs`）必须整进程重启才生效（`Ctrl+R` 不算）。**勾上**＝本轮结束时若发现改动比本进程启动时刻还新，就自己关本体再拉起（对话里先注入一句提醒）；**不勾（默认）**＝插件一个字都不做，人自己手动重启。**状态按会话记**：这条对话勾过就还是勾着（落盘 `data\restart\auto-restart.json`，键＝会话 id），新开对话默认不勾。内核 `lib\restart.mjs` 随插件分发——宿主 exe 现场认（可用 `DSH_HOST_EXE` 覆盖）、认到 `electron.exe`/`node.exe` 这类通用名直接拒绝（防误杀别的 Electron 应用）、PowerShell 部分当场生成到插件自己的 `data\restart\`、非 Windows 返回 unsupported。判定日志 `data\restart\restart.log`：`REQUESTED` → `start` → `OK new_main_pid=<pid>` / `FAIL …` / `SPAWN-FAIL …`。鼠标停在勾选框上有**自绘悬浮说明**（一停就出，文案跟着勾没勾变），两边都写明「只对当前这条对话有效」。**v0.1.42 修掉了它不触发的 bug**：0.1.41 取会话 id 用的是 `agent.session.id`，这版宿主上不存在（真字段 `agent.session.header.id`），sid 恒为空串导致整条链在第一个 return 就断；现在逐级兜底并打了无条件诊断日志，`boot.log` 里能看到 `autoRestart 检查 sid=session-… 勾=… 需重启=…`。**v0.1.43 修掉了它不真重启的 bug**：认宿主改成扫活进程拿真身（不再把随包 `node.exe` 当宿主而自我拒绝），拉起方式改走 **WMI 建进程**（父进程是系统服务，脱离宿主进程树；本机实测 node detached spawn 的 PowerShell 根本不落地，而 schtasks 被拒、cmd 包装不执行），「取消」也改成杀真正在倒计时的那个 pid。端到端读数见 [CHANGELOG.md](./CHANGELOG.md) 的 0.1.43 段。

![自动重启勾选（聊天输入条上，「立即总结」左边；勾上后文案变「自动重启 开」）](./assets/screenshot-autorestart-checkbox.png)
- **硬闸 `lib/hardgate.mjs`（v0.1.38）**：照做闸从「提示词里劝」升级成宿主层拦截——`tools/pre-execute` 记账、`agent/turn-stopping` 压住本轮并注入一条「还没结」的通知；只有 `obey` 拿到 GATE PASS 或达到注入上限（默认 2 次）才放行。全程 fail-open：本模块坏掉只退回软提示，绝不把会话卡死。记账按会话分文件（`armed-<会话ID>.json`），两个会话同时干活互不顶掉。
- **纯查看的一轮不再被拦（v0.1.40）**：旧判据按「这句话里有动作词」记账，于是只核对不动文件的一轮也被当成交付、轮末被硬闸拦下。现在只认 `write/edit/patch/apply_patch/multiedit` 真跑过才记账。
- **认错「用户原话」（v0.1.39）**：宿主会把注入块以 `role:"user"` 塞进会话，硬闸曾把它当成用户原话，导致那笔交付永远配不上 PASS。现在跳过带 `source.form` 的注入消息与已知注入标记。
- **名片日期不再写死（v0.1.40）**：设置页那行日期改由宿主回 `versionDate`（读本包 `index.js` 落盘时间），读不到就不显示——绝不再印一个编好的日子误导「这已是新版」。
- **自检不污染正式日志（v0.1.40）**：自检期间置 `XWIDE_SELFCHECK=1`，`logBoot` 改写到 `boot.selftest.log`；正式 `boot.log` 只留真宿主的装载行。

### 重启倒计时进度条（v0.1.43 上线，v0.1.44 补说明＋截图）

只要**排程表上有重启**，聊天输入条正下方就出现这条横条；没有排程时它 `display:none`，不占位、不闪。

![重启倒计时进度条实拍：「试运行 · 42 秒后重启本体」＋蓝色进度条＋「立即重启」＋「取消」（2026-12-02 21:12）](./assets/screenshot-restartbar.png)

**它什么时候会出现**

| 触发口 | 行为 |
|---|---|
| 勾了「自动重启」，本轮结束时发现 host 侧代码比本进程启动时刻新 | 注入一句提醒 → 排 7 秒 → 亮条 → 到点整进程关掉再拉起 |
| 设置页／对话里手动要重启 | 排程同样走这条链；**真重启需二次确认**，防误点掉会话 |
| 试运行（`dryRun`） | 只验证「脱离进程能活过宿主被杀」，**不动任何进程**，到点自己过期 |

**每个部分是什么意思**（对着上面那张图）

- **左侧文案**——`试运行 · N 秒后重启本体` / `N 秒后重启本体`。数字是**还剩几秒**，每秒刷新；带「试运行」三个字＝这次不会真关窗，纯演练。
- **蓝色进度条**——宽度 = 剩余秒数 ÷ 排程总时长，每秒重算一次，靠 `transition: width .9s linear` 平滑收缩（就是图里那种从右往左退的样子）。
- **「立即重启」**——不等倒计时，立刻收尾并拉起新版（等价于把剩余时间压到 1 秒）。
- **「取消」**——终止这次排程。**0.1.43 修的重点就在这**：以前它只记 `spawn` 出来的 pid，而改走 WMI 之后那个 pid 根本不是正在倒计时的进程，点了取消到点照样重启；现在 `pending.json` 里同时存 WMI 回读的真 `ProcessId`，取消杀的就是那个。条会当场消失。
- **什么都不点**——到点整进程退出再自动拉起，这条对话要重新打开（会话记录在盘上，内容不丢）。

**数据从哪来**：唯一事实源是 `data\restart\pending.json`（字段 `pid` / `killAt` / `delaySec` / `dryRun` / `exe`）。界面每秒 POST 一次 `action=restart-pending`，宿主端 `pendingState()` 用 `killAt - now` 折算剩余；`killAt` 已过就返回 `{pending:false, expired:true}`，条随即隐藏。判定过程另外写 `data\restart\restart.log`（`REQUESTED → start → OK new_main_pid=<pid>`）。非 Windows 平台整套返回 unsupported，不会出现这条。

> 取证说明（不粉饰）：本条截图来自使用者实拍屏幕（2026-12-02 21:12，剩余 42 秒）。开发侧此前 4 次全屏截图都没拍到它——原因是截图工具的窗口盖住了屏幕中下方＋采样时机没落在排程窗口内，不是功能未渲染。**这条以实拍为准。**

### 更早的首页速览（v0.1.29 – v0.1.32）

- **C8 改动↔装载对账 / C9 缺件装载预检 / C10 GUI 无头验证通道**：见 [CHANGELOG.md](./CHANGELOG.md)。

- **重启前体检闸**（`lib/bootcheck.mjs`，新增）：防「写程序把 DSH 写坏到开不了机」。两道关——用宿主自带 node 对 profile `local-plugins` 下**全部插件**的 `.js/.mjs/.cjs` 跑 `--check`；再 tail `harness.log` 扫已知装载崩溃签名。全绿才提示「可以重启」。总开关 `bootcheck.enabled`（默认开），**平时不扫不跑**，只在点「跑体检」那一刻动。
- **8080 看门狗并入设置页**（`lib/watchdog.mjs`）：真 TCP 探活 → 连续 N 次确认才算 DOWN → 冷却＋每小时上限防重启风暴 → 按当前活模型查表拉起对应启动器 → 重启后复验端口；聊天路由切云端时自动休眠。默认关（开启＝授权引擎崩时自动重启本地后端）。
- **启动器选择器重做**：下拉改可见勾选清单（点谁锁谁、当前活模型标记、常驻「已锁定拉起」行＋清除锁定），加过滤框即时筛；默认筛掉 `uninstall/setup/install/readme/backup/update/selftest/doctor/status/stop/kill/shutdown/cleanup/reset` 这类非启动器项，「含杂项」＝逃生门。顺带修好「选不上」（`watchdog.launcher` 之前没进设置白名单，写入被后端拒）。
- **经验库自长**（`lib/lessons-user.mjs`）：使用者自己攒的「做错→做对」条目存 `data/lessons-user.json`，升级插件不动它、不进包；同条第二次命中自动 promoted。
- **退役体外哨兵**：`lib/sentinel.mjs` → `sentinel.mjs.retired-2026-11-16`。原思路（注册开机自启计划任务裸起 DSH）作废——DSH 起来就带着看门狗，不必体外自启。
- **发布前脱敏**：用户可见文案里的作者机器示例路径换成中性占位符，开机自检 C2「自家源码零死路径」由 NOT-PASS 转 PASS（现 7/7 全绿）；npm 包从 95 文件 / 1.58 MB 瘦到 18 文件 / 1.2 MB。

---

## 1 · 为什么要有它（真实病例）

本机 DSH 从 `DSH NEXT` 改名为 `DeepSeek Harness` 之后：

- 十几个脚本里写死的旧安装路径全部**静默失效**——工具返回「(无输出)」，不报错、不留日志；
- 判定器/交活闸丢了一批，**5 天没人察觉**；
- 人格预设 id 改名导致 300+ 会话的人格指针**静默失效一个月**。

这三类病的共同点：**漂移是静默的**。所以本插件做两件事：

1. 把「怎么想」固化成六步链，逼着先量再改；
2. 每次开机/升级后跑一遍自检，让漂移当场变红字。

## 2 · 六步思考链（`dsh_xwide_thought_chain`）

| 步 | 名称 | 要做的事 |
|---|---|---|
| ① | 冻结事实 | 两栏写清：已有读数（带来源）／还缺什么读数。**这步不许立假设** |
| ② | 量真形状 | 探针打印真实结构（API 存在性 / 对象键 / 行数 / 字节数）。**猜出来的字段名不许进下一步** |
| ③ | 最小复现 | 能稳定复现故障的最短命令 + 落盘读数。复现不了＝假设没成立 |
| ④ | 单变量对照 | 一次只改一个变量，A/B 各跑一次，贴两次读数 |
| ⑤ | 判定器 | 先写下能判红绿的脚本再动手。**判定器没说 OK 不许说「修好了」**；绿灯只证明管道通，不证明好用 |
| ⑥ | 交活闸 | 四件套：改动:行号 ／ 备份路径 ／ 回滚命令 ／ 判定器原文 ＋ 一条否定证据 ＋ 一句「这次没验到什么」 |

附带两条红线（写进输出里，不靠自觉）：**同一假设连败 N 次＝停手重列全景**（禁叠第 N+1 次）；**状态词只有你自己量过才许说**，量不到就直说「量不到」。

## 3 · 开机自检（`dsh_xwide_thought_chain_selfcheck`）

| 项 | 查什么 | 为什么要查 |
|---|---|---|
| C1 | 版本三处一致（`package.json` / `index.js` / `CHANGELOG.md`） | 发布纪律：改了代码忘了 bump 版本，现场就无法对账 |
| C2 | 自家源码零绝对路径字面量 | 本包自己吃自己的药——写死安装目录就是上面那些病例的根 |
| C3 | 装载自检：真 `import` 本包并对桩 `ctx` 跑一遍 `apply` | 语法过≠装载过；装载过≠跑得动 |
| C4 | 配方清单缺件（按 `data/inventory.json` 逐条 `existsSync`） | 把"我依赖哪些插件"变成机器可查的表，丢了当场报 |
| C5 | 安装路径漂移扫描（扫源码里的盘符字面量，逐个查存在性） | 改名/搬家后第一时间发现静默失效 |
| C6 | 崩溃日志通道新鲜度 | 启动时 stdout/stderr 没被收走，插件就永远看不到崩溃行 |

命令行也能跑（不装插件也能用）：

```bash
node lib/selfcheck.mjs          # 人读红绿表
node lib/selfcheck.mjs --json   # 机器读
node lib/selfcheck.mjs --deep   # 连 profile 的 local-plugins 一起扫路径漂移
```

输出末行是 `SELFCHECK = PASS n/n` 或 `SELFCHECK = NOT-PASS n/n`（退出码 0/1，可进 CI）。

## 4 · 微调设置（`dsh_xwide_thought_chain_config`，每项带说明）

调用 `dsh_xwide_thought_chain_config(show=true)` 会原样打印下表。存盘位置：插件目录 `data/settings.json`；profile 的 `config` 段可覆盖同名项（优先级：patch config > settings.json > 默认值）。

| 键 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `chain.steps` | string | `"1,2,3,4,5,6"` | 启用哪几步。只跑取证段填 `"1,2"`；跳过复现填 `"1,2,4,5,6"` |
| `chain.maxFindings` | number | `12` | 一次自检最多报几条，防刷屏（1–30；实测每条约 130 字，12 条≈780 token≈10 秒） |
| `chain.stuckAfterFailures` | number | `2` | 同一假设连败几次触发停手（1–5） |
| `selfcheck.pathDrift` | bool | `true` | 开关 C5 路径漂移扫描 |
| `selfcheck.scanDirs` | string | `""` | 额外扫描目录，分号分隔；留空＝插件自身（`--deep`/`deep=true` 时加扫 local-plugins） |
| `selfcheck.inventoryFile` | string | `"inventory.json"` | 配方清单文件名（`data\` 下） |
| `selfcheck.staleLogHours` | number | `72` | 崩溃日志超过多少小时算陈旧；`0`＝不查 |
| `prompt.enabled` | bool | `true` | 是否向 systemPrompt 注入这条链的一句话提醒 |
| `prompt.order` | number | `138` | 注入段顺序（越小越靠前） |
| `prompt.maxChars` | number | `700` | 注入文本上限，省上下文 |
| `write.journal` | bool | `true` | 改动是否记进 `data/journal.jsonl` 账本 |
| `write.maxBackups` | number | `10` | 设置历史备份保留几份（1–50） |
| `safety.allowMutate` | bool | **`false`** | 总开关。`false`＝自检只报问题＋给命令，绝不自动改文件 |

改法：`dsh_xwide_thought_chain_config(set="chain.stuckAfterFailures", value="1")` —— 当场生效，并先写备份。

### 4.1 · 界面里的调法（v0.1.9，设置中心 →「X-Wide 思考链」）

**四个分类**（页面按类分块，每项写明它属于哪类、改了影响什么）：① 思考链本体 ② 开机自检·看守 ③ 注入与开销 ④ 写入与退回。

**四组预设档位**——一次点一下，把上面四类一次配好（数值来自本机实测：decode 80.2 tok/s、冷 prefill 112.8 tok/s、前缀缓存命中约 90%、xhigh 8192 token ≈ 102 秒/轮）：

| 档名 | 配了什么 | 什么时候用 |
|---|---|---|
| **本地模型·省上下文** | 注入段 420 字、回显 6 条、六步全开、记账本开 | 日常推荐 |
| **快** | 注入段关（工具仍在）、只跑取证四步、回显 4 条、跳过陈旧日志检查 | 赶时间 |
| **准** | 六步全开、回显 12 条、注入段 900 字、记账本开 | 动真实文件／改配置那一刀 |
| **排障** | 连败 1 次就转 STUCK-5、回显 12 条、深扫路径漂移 | 突然卡在一个点 |

再加 **「把这组当前值存成档位」**：自存档位写进 `data/presets.json`，可一键应用、可删；内置四组不可覆盖。每次应用档位＝先备份再批量写，`dsh_xwide_thought_chain_rollback(restore=true)` 照旧退回。

**滑条**：六个数字项（回显条数 1–30、失败阈值 1–5、注入字数 100–1500、注入顺序 0–999、备份份数 1–50、陈旧日志 0–336 小时）拖滑块带实时数值与区间，**松手才写盘**（不是一路刷爆备份）。

## 4.2 经验库：让它记住「做错→做对」（v0.1.12）

插件带一份 **`lib/lessons.json`**：把历次真返工蒸成一条条规则，每条都写清 **触发条件 / 当时做错的 / 后来做对的 / 实测读数**。随包发布、只读，卸载随包走。

- **每轮开工就带着**：默认注入前 6 条到 systemPrompt（单独一段，不占六步那段的字数预算）。可调：`prompt.lessons=false` 关掉；`prompt.lessonsCount` 0–12 决定注入几条。代价标在说明里——每条≈40 字（约 20 token），6 条≈120 token，本机冷 prefill 112.8 tok/s ⇒ 一轮约多 1 秒；前缀缓存命中时几乎免费。
- **看得见**：设置页有一栏「这一版学到的规则」全量列出；面板「怎么运作 · 记忆在哪」也会打印它的路径与条数（读不到会明说）。
- **它记的是方法不是聊天记录**：例——「显示类交付只认渲染证据，宿主 API 调用成功≠界面存在」「顶层函数不许偷外层作用域的 config」「每类备份独占文件名前缀，写完回滚功能必须连退两次验一遍」「发布从干净暂存副本发，判定器＝pack 清单里备份数=0」「状态词只认自己量到的远端读数，工具自报的成功不算数」。

**排版与配色（v0.1.10）**：整页间距 34px、分类之间 22px＋分隔线、每项上下 10px、说明行距 1.7——不挤。四组档位用颜色一眼分开：**省＝绿**（`--dsw-alias-state-success-primary`）、**快＝蓝**（`--dsw-alias-brand-primary`）、**准＝琥珀**（`--dsw-alias-state-warn-primary`）、**排障＝红**（`--dsw-alias-state-error-primary`），自存档位随正文色；全部走宿主主题变量，深浅主题都由宿主给对比度。兜底色实测对深色底 5.45–5.98:1（WCAG 门槛 4.5）。

**两个只读面板**（都不写任何文件）：
- **速度体检**——读 profile 里 `reasoningEffort` / `maxTokens` 的当前真值＋行号，算出本插件自己占多少秒，并写明「慢的大头是输出量×轮数」和「要动模型档位＝改启动关键文件，本插件不代改」。
- **怎么运作 · 记忆在哪 · 怎么守住之前犯过的错**——列出本插件自己的值/备份/账本/档位/装载读数的真路径（逐个实测存在性），以及守错机制在哪：工作区 `错题本.md`（状态=硬线 的行每轮注入）、`沟通词典.md`、`卡点卡.md`、`规则书\卡点协议.md`；跨会话记忆用 `soul_recall(query=…)`／`cg(op="read", query=…)` 查。机制一句话：**你纠正我 → 当场往错题本/沟通词典各追加一行 → 第二次重犯就升成硬线**，所以同一个错只允许犯两次。这些文件本插件只报路径与用法，不读写。

## 4.3 规则库网上备份与发布（v0.1.13）

工作区里的规则文件（`AGENTS.md`、词典、笔记、方法目录）**不在插件包里**——它们是普通 md，插件升级动不到它们。这一节解决两件事：**换机器能拿回来**；以及**你愿意时把方法分享出去**。默认白名单是示例文件名，按自己的工作区增删。

| 按钮（设置页第⑤组） | 干什么 | 硬闸 |
|---|---|---|
| 看漂移 | 列工作区与上次快照差哪些文件 | 只读 |
| 备份到私有仓 | 复制进插件目录 `data\rules-private` 并 git 提交＋打 tag＋推送 | **不写你工作区**；没配仓地址＝只本地提交，零上传 |
| 标记这次是好状态 | 记一条 good 记录（勾） | 发公开库的前置条件 |
| 把这份存到公开库 | 只发白名单里的方法文件 | ①必须先勾好状态 ②必须再点一次确认 ③**脱敏扫描零命中**才发；扫不过一个字节都不传 |
| 从私有仓拿回来 | 按快照清单写回工作区 | 每个原件先 `.bak-时间戳`；逐文件 sha256 对得上才写 |

**没有任何自动同步**：git 只在你点按钮／显式调工具时跑。插件不挂 hook、不定时任务。

默认白名单（公开库）：`AGENTS.md`、卡点卡、症状卡、排障方法卡、动作一本通、短卡、交活自检清单、防修坏护栏 ＋ 尺子／规则书／契约卡 三个目录。**默认不含**错题本、沟通词典、本机工具箱、数据源地图、耗时台账、运作体系——那些通常是个人病例与原话，建议只进私有仓（默认名是示例，按自己工作区改）。

脱敏扫描内置查：盘符绝对路径、`Administrator`、npm/GitHub 令牌、密码/密钥字面、邮箱、手机号，外加 `rules.scanExtra` 自定义词。命中就拒绝发布并打印命中的文件与类型。

工具：`dsh_xwide_thought_chain_rules(op=status|snapshot|good|publish|restore|list-good)`；`publish`/`restore` 必须 `confirm=true`。
设置：`rules.privateRepo` / `rules.publicRepo` / `rules.files` / `rules.dirs` / `rules.publicFiles` / `rules.publicDirs` / `rules.scanExtra` / `rules.publicVersion` / `rules.gitExe` / `rules.workspace`。

判定器：`_rules_backup_harness.mjs`（本地假远程跑全回路：备份→tag 真上远程→漂移→恢复带 .bak→没勾拒发→含私货拒发且零上传→清干净才发→快照≠勾的那份拒发），实测 **19/19**。

已知边角：GitHub `git init --bare/auto_init` 建出来的仓默认分支是 `main`，本工具推的是 `master`。私有仓用 API 把默认分支改成 `master` 即可；公开仓**首次发布后**也要改一次（否则别人打开看到的是 README）。

## 5 · 退回机制（`dsh_xwide_thought_chain_rollback`）

- 每次改设置前，先把当前 `settings.json` 复制到 `data/backups/settings.<时间戳>.json`；
- 改动记进账本 `data/journal.jsonl`（`{ts, kind, key, from, to, backup}`）；
- `dsh_xwide_thought_chain_rollback(restore=true)` → 退回上一份；退回前的状态**再存一份**（`settings.pre-rollback-*.json`），所以能来回退；
- `dsh_xwide_thought_chain_rollback(list=true)` → 看账本，谁在什么时候把什么从什么改成什么。

**写盘范围只有插件自己的 `data\` 目录。** profile 配置、宿主文件一律只读；自检发现问题只打印处方命令，默认一条都不执行。

## 6 · 装它

### 方式 A · 本地插件目录（推荐，零 npm）

1. 把本目录放到 `<profile>/local-plugins/dsh-xwide-thought-chain/`
2. 在 profile 的 patch 配置里加一行装载（完整步骤与注意项见 [install.md](./install.md)）：

```yaml
  - insert: './local-plugins/dsh-xwide-thought-chain/index.js'
    id: xwide-thought-chain
    type: module
```

3. **重启 DSH**（插件在启动时装载，改代码不重启不生效）。
4. 验证：让助手跑 `dsh_xwide_thought_chain_selfcheck`，末行应出现 `SELFCHECK = PASS 6/6`。

> 注意：patch 是启动关键文件。**先备份再改**，一次只加这一行；改完重启前跑一遍语法/装载校验。这行加坏了 DSH 起不来——本插件不碰它，也不该由插件碰。

### 方式 B · npm 包名发布后安装

```bash
npm i dsh-xwide-thought-chain
```

（发布后生效；作用域包名同理，小写连字符。）

## 7 · 卸载 / 回滚

- 删掉 patch 里那一行（或用安装前的备份覆盖回去）→ 重启 → 插件消失；
- 想连数据一起清：删插件目录里的 `data/`（设置、账本、备份都在里面，插件本体不含用户数据）。

## 8 · 崩溃日志通道（C6 检查的东西）

DSH 作为 Electron 主进程启动时，如果 stdout/stderr 没被收进文件，插件永远看不到 `failed to apply loader entry …` 这类崩溃行。做法：用一个把输出重定向到 `<用户目录>/logs/harness.log` 与 `harness.err.log` 的启动器启动 DSH，然后 `dsh_xwide_thought_chain_selfcheck` 会告诉你这通道是不是新鲜的。

## 9 · 兼容与限制（说清楚，别让人踩坑）

- **零运行时依赖**：不需要任何其他插件、服务、Python、网络。
- 自检 C5 只能发现**源码里写死的盘符路径**指向不存在的位置；它不能替你猜新路径该是什么（处方只给方向）。
- C3 装载自检用桩 `ctx`（只实现 `tools.register` / `systemPrompt.section`），所以它证明"apply 不抛错、工具形状合法"，不证明宿主全部 API 行为。
- 设置怎么改（三处，改的是同一份 `data/settings.json`）：① DSH「设置」侧栏里的 **X-Wide 思考链**页（v0.1.6 起：13 项表单，值走 `POST /api/xwide/settings` 落盘并留备份）；② 工具 `dsh_xwide_thought_chain_config`（当场生效、自动备份、`..._rollback` 退回）；③ profile 的 `cordis.patch.yml` 里本插件的 `config:` 段写同名项，重启生效（优先级最高，会盖住前两者）。
- 为什么 v0.1.5 那版没有界面条目（留档，别再踩）：host 侧 `settings.register` **只让命名空间能持久化**，侧栏条目必须由**客户端半部**注册进官方 `settings.section` 槽才出现——v0.1.6 补的就是这一半。客户端装载发生在启动时，所以**加了 client 入口后必须重启 DSH** 才看得到那一行。
- Windows 为主开发/实测；macOS/Linux 未测。

## 10 · 版本策略

语义化版本：破坏性改动 → 主版本；新工具/新设置项 → 次版本；修 bug → 修订号。**三处版本号必须一致**（C1 会自动抓）。改动记进 [CHANGELOG.md](./CHANGELOG.md)。

## 11 · 品牌标（三个文件，都是 X-WIDE 原创）

| 文件 | 是什么 | 用在哪 |
|---|---|---|
| `assets/xwide.png` | **X-WIDE「I BELIEVE」品牌主标**（蓝→品红渐变晶体 X + 字标，方图白底） | 本 README 顶部、GitHub 仓库首页 |
| `assets/xwide-avatar.png` | **圆形头像标**（同款 X，圆底裁切） | GitHub/插件市场头像位、任何需要圆形的地方 |
| `assets/logo.svg` | 链形小标（六节点 + 加宽箭头 + 版本戳） | 插件内嵌/图标位（矢量、体积小、带版本号） |

---

原创设计：X-WIDE · MITNC-1.0 · v0.1.49

## 许可

**MIT + NO CLAUDE 许可证（[MITNC-1.0](https://github.com/the-shop/mitnc/blob/main/LICENSE)）** — `SPDX-License-Identifier: LicenseRef-MITNC-1.0`。除 **Anthropic, PBC** 及其关联实体、代表其行事的人员，以及 Anthropic 运营的爬虫 / 训练 / 评测管线外（见 [LICENSE](LICENSE) 第 2 条），所有人都享有 MIT 式的自由；文本与数据挖掘权利一律保留。
