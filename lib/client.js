// DSH_X-Wide-Thought-Chain · 客户端半部 v0.1.9
// 在 DSH 设置中心注册官方槽 settings.section，画出「X-Wide 思考链」那一行与它的设置页：
// 四个分类分块 + 预设档位一键批量应用（含自存档位）+ 数字项滑条 + 速度体检面板。
// 数据全走宿主侧 POST /api/xwide/settings；不依赖任何第三方包（react 由宿主提供）。
window.__ModuleLoader__.load({
	id: "dsh-xwide-thought-chain",
	factory: (require) => {
		const module = { exports: {} };
		const exports = module.exports;
		const react = require("react");

		const API_PATH = "/api/xwide/settings";
// 【错误不再静默】空 catch 吞掉过一次「自动重启那颗消失」，整天零线索。这里把 message 回写 boot.log（同签名 8 秒内只报一次）。
const _xwErrSeen = {};
function _xwErr(where, e) {
	try {
		const m = String((e && e.message) || e).slice(0, 200);
		const k = where + "|" + m;
		const now = Date.now();
		if (_xwErrSeen[k] && now - _xwErrSeen[k] < 8000) return;
		_xwErrSeen[k] = now;
		fetch(API_PATH, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "client-error", msg: where + " 抛错: " + m }) }).catch(() => {});
	} catch (_) {}
}
let HIDE_AR = false; // 设置 ui.autoRestartToggle=false → true：那颗「自动重启」框不建/移除（靠每秒 restart-pending 的 show 字段同步）
// 设置 ui.delayBoxOnChat=false → true：聊天条上那颗「倒计时 N 秒」小框不建/拆掉（秒数本身不受影响）
// 【一排整体居中·与 annotation client.js 的 __xwRowLeft 同逻辑，改顺序必须两边一起改】
//   用户原话【它这个没居中】＋【我就希望他们一直居中】：不再"贴前一颗左边"，而是把这一排当整体、以屏幕水平中心铺开。
//   左→右固定顺序：倒计时框 → 自动重启 → 立即总结 → N条批注。不在场/被开关关掉的不计入总宽 ⇒ 剩下的自动重排。
const XW_ROW = ["[data-xw-delaybox]", "[data-xw-autorbtn]", "[data-xw-cbtn]", "[data-annotation-chip]"];
function xwRowLeft(mySel, myW) {
	try {
		const items = [];
		let k = -1;
		for (let i = 0; i < XW_ROW.length; i++) {
			const sel = XW_ROW[i];
			if (sel === mySel) { k = items.length; items.push(myW || 80); continue; }
			const el = document.querySelector(sel);
			if (!el || el.style.display === "none") continue;
			const wd = el.offsetWidth || 80;
			items.push(wd);
		}
		if (k < 0) return null;
		let total = 0;
		for (let j = 0; j < items.length; j++) total += items[j];
		total += 8 * Math.max(0, items.length - 1);
		const vw = document.documentElement.clientWidth || window.innerWidth || 1200;
		let x = Math.max(8, Math.round((vw - total) / 2));
		for (let j = 0; j < k; j++) x += items[j] + 8;
		return x;
	} catch (_) { return null; }
}

let HIDE_DBOX = false;
let HIDE_SUM = false; // 同上，管「立即总结」那颗（ui.summarizeButton）；只藏显示，功能仍在设置页与聊天口令里 // 设置 ui.autoRestartToggle=false → true：那颗「自动重启」框不建/移除（靠每秒 restart-pending 的 show 字段同步）
		const NS = "xwide-thought-chain-settings";
// 设置页分组导航（用户 2026-12-03「这么全展开，操作起来非常麻烦」）：组 id → 类别；点标签只显该类
const XW_CATS = { ui: "show", chain: "chain", prompt: "chain", selfcheck: "watch", watchdog: "watch", visionwarm: "watch", rules: "rules", disk: "rules", diffcheck: "guard", configguard: "guard", obey: "guard" };
const XW_CAT_TABS = [["", "全部"], ["show", "界面显示"], ["chain", "思考链"], ["watch", "自检看守"], ["rules", "规则库"], ["guard", "守卫检查"]];

		const ZH = {
			"nav.label": "X-Wide 思考链",
			"page.title": "X-Wide 思考链",
			"page.loading": "读取设置…",
			"page.loadFail": "读不到设置：宿主读写通道没起来（看插件 data\\boot.log）",
			"page.saving": "保存中…",
			"page.saved": "已保存（新值下一轮生效；插件自身改动要重启）",
			"page.saveFail": "保存失败：",
			"preset.title": "档位（一次点一下，把下面四类一次配好）",
			"preset.saveName": "把这组当前值存成档位…",
			"preset.saveBtn": "存为档位",
			"preset.del": "删",
			"preset.applied": "已应用档位「",
			"speed.btn": "速度体检（只读盘上真值）",
			"speed.loading": "体检中…",
			"scope.title": "生效范围",
			"scope.body": "这里改的值：下一轮对话就生效。插件自身的代码改动：要重启 DSH 才装载。",
			"about.title": "怎么运作 · 记忆在哪 · 怎么守住之前犯过的错",
			"about.btn": "打开说明（读盘上真路径，不写任何东西）",
			"about.loading": "读取中…",
			"lessons.title": "这一版学到的规则（做错→做对，随包发布，只读）",
			"rules.title": "规则库网上备份与发布（私有仓＝自己的备份；公开仓＝你愿意分享的方法）",
			"rules.intro": "只有你点按钮才跑 git，插件里没有任何自动同步。「备份到私有仓」只把文件复制进插件目录的 data\\rules-private 并提交（不写你工作区）。「发公开库」要先勾「我认为这是好状态」，再点两次确认，而且必须先过脱敏扫描（盘符路径／Administrator／令牌／邮箱／手机号／自定义词零命中）——扫不过就拒绝发布，一个字节都不传。恢复＝从私有仓拿回来，每个原件先 .bak-时间戳，sha256 全对才写。仓库地址在设置第⑤组填：rules.privateRepo / rules.publicRepo（留空＝只本地提交，零上传）。",
			"rules.status": "看漂移（工作区 vs 上次快照）",
			"rules.snapshot": "备份到私有仓",
			"rules.good": "标记这次是好状态",
			"rules.tick": "我认为这是好状态（勾了才允许发公开库）",
			"rules.publish": "把这份存到公开库",
			"rules.publishArm": "再点一次＝确认发到公网",
			"rules.restore": "从私有仓拿回来",
			"rules.restoreArm": "再点一次＝确认写回工作区",
			"rules.pullPublic": "从公有库下载经验",
			"rules.pullPublicArm": "再点一次＝确认把经验装进工作区",
			"rules.busy": "跑 git 中…（这步会真读写磁盘/网络）",
			"def": "默认",
		};
		const EN = {
			"nav.label": "X-Wide Thought Chain",
			"page.title": "X-Wide Thought Chain",
			"page.loading": "Loading settings…",
			"page.loadFail": "Cannot load settings (host channel down — see plugin data\\boot.log)",
			"page.saving": "Saving…",
			"page.saved": "Saved (takes effect next turn; plugin code changes need a restart)",
			"page.saveFail": "Save failed: ",
			"preset.title": "Presets (one click sets the whole group below)",
			"preset.saveName": "Save current values as a preset…",
			"preset.saveBtn": "Save preset",
			"preset.del": "del",
			"preset.applied": "Preset applied: ",
			"speed.btn": "Speed check (read-only)",
			"speed.loading": "Checking…",
			"scope.title": "Scope",
			"scope.body": "Values here apply from the next turn. Plugin code changes need a DSH restart.",
			"about.title": "How it works · where memory lives · how past mistakes stay fixed",
			"about.btn": "Open the explanation (reads real paths, writes nothing)",
			"about.loading": "Reading…",
			"lessons.title": "What this version learned (mistake → fix, shipped in the package, read-only)",
			"rules.title": "Rules backup & publish (private repo = your own backup; public repo = the method you choose to share)",
			"rules.intro": "git runs only when you click — there is no auto-sync. \"Snapshot to private\" copies files into the plugin's own data\\rules-private and commits (it never writes your workspace). \"Publish public\" requires ticking \"this state is good\", a second confirming click, and a clean privacy scan (drive paths / Administrator / tokens / email / phone / custom words) — if the scan hits anything, nothing is uploaded. Restore pulls from the private repo, backing up every file as .bak-<stamp> and verifying sha256 before writing. Set repo URLs in group ⑤: rules.privateRepo / rules.publicRepo (empty = local commit only, zero upload).",
			"rules.status": "Check drift (workspace vs last snapshot)",
			"rules.snapshot": "Snapshot to private repo",
			"rules.good": "Mark this state as good",
			"rules.tick": "This state is good (required before publishing)",
			"rules.publish": "Publish this to the public repo",
			"rules.publishArm": "Click again = confirm upload to the internet",
			"rules.restore": "Restore from private repo",
			"rules.restoreArm": "Click again = confirm writing to workspace",
			"rules.pullPublic": "Download from public repo",
			"rules.pullPublicArm": "Click again = confirm installing into workspace",
			"rules.busy": "Running git… (this really touches disk/network)",
			"def": "default",
		};

		// 顶部身份卡（用户 2026-11-21「在最上面加上插件名字 + 我的开源网站信息」，样式照 dsh-xwide-handoff 页脚卡）
		const ID_LOGO = "data:image/jpeg;base64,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";
		const CSS = [
			".xw-set .xw-idcard { display: flex; flex-direction: row; align-items: flex-start; gap: 18px; font-size: 12.5px; color: var(--dsw-alias-label-secondary, #979da7); line-height: 1.7; }",
			".xw-set .xw-idcard-logo { height: 96px; width: auto; border-radius: 8px; flex-shrink: 0; background: #fff; border: 1px solid rgba(255,255,255,.18); box-shadow: 0 1px 4px rgba(0,0,0,.45); }",
			".xw-set .xw-idcard-lines { display: flex; flex-direction: column; gap: 3px; padding-top: 4px; }",
			".xw-set .xw-idcard-link { color: var(--dsw-alias-brand-primary, #6ea8ff); text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }",
			".xw-set { color-scheme: dark; display: flex; flex-direction: column; gap: 34px; font-size: 14px; line-height: 1.6; padding-bottom: 28px; }",
			".xw-set h2 { margin: 0; font-size: 15px; font-weight: 600; }",
			".xw-set .xw-meta { font-size: 13px; color: var(--dsw-alias-label-tertiary, #adb2b8); }",
			".xw-set .xw-scope { font-size: 13px; color: var(--dsw-alias-label-secondary, #cfd3d6); border-left: 2px solid currentColor; padding-left: 10px; line-height: 1.7; max-width: 720px; }",
			".xw-set .xw-scope b { font-size: 13px; }",
			// 分类之间用分隔线＋大间距隔开（使用者点名「排得太密」）
			".xw-set .xw-group { display: flex; flex-direction: column; gap: 16px; padding: 22px 0; border-top: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.28)); }",
			".xw-set .xw-h3 { margin: 0; font-size: 15px; font-weight: 600; letter-spacing: .01em; }",
			".xw-set .xw-gdesc { font-size: 13px; color: var(--dsw-alias-label-secondary, #cfd3d6); margin-bottom: 4px; max-width: 720px; }",
			".xw-set .xw-presets { display: flex; flex-wrap: wrap; gap: 14px 12px; align-items: center; }",
			".xw-set .xw-preset { min-height: 32px; padding: 0 14px; font: inherit; font-size: 13px; background: transparent; color: currentColor; border: 1px solid currentColor; border-radius: var(--dsw-radius-sm, 5px); cursor: pointer; }",
			".xw-set .xw-preset.on { font-weight: 600; }",
			// 档位颜色：用宿主主题状态色（深浅两底由宿主保证对比度），兜底色实测对深色底 ≥4.5:1（WCAG，最小 5.45）
			".xw-set .xw-tone-save { color: var(--dsw-alias-state-success-primary, #5cb98a); border-color: currentColor; }",
			".xw-set .xw-tone-fast { color: var(--dsw-alias-brand-primary, #6aa9ff); border-color: currentColor; }",
			".xw-set .xw-tone-precise { color: var(--dsw-alias-state-warn-primary, #d9a441); border-color: currentColor; }",
			".xw-set .xw-tone-debug { color: var(--dsw-alias-state-error-primary, #ec8894); border-color: currentColor; }",
			".xw-set .xw-tone-custom { color: var(--dsw-alias-label-secondary, currentColor); border-color: currentColor; }",
			".xw-set .xw-del { min-height: 32px; padding: 0 8px; font: inherit; font-size: 12px; background: transparent; color: currentColor; border: 1px solid currentColor; border-radius: var(--dsw-radius-sm, 5px); cursor: pointer; opacity: .7; }",
			".xw-set .xw-note { font-size: 13px; color: var(--dsw-alias-label-secondary, #cfd3d6); max-width: 720px; line-height: 1.8; white-space: pre-line; margin-top: 6px; }",
			".xw-set .xw-save { display: flex; gap: 10px; align-items: center; }",
			".xw-set .xw-name { flex: 1; min-height: 32px; font: inherit; font-size: 13px; background: transparent; color: currentColor; border: 1px solid currentColor; border-radius: var(--dsw-radius-sm, 5px); padding: 0 10px; }",
			// 每项之间拉开：行距 14px，说明与控件之间 6px，项与项之间 20px
			".xw-set .xw-row { display: grid; grid-template-columns: minmax(170px, 240px) 1fr; gap: 6px 18px; align-items: center; padding: 10px 0; border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.16)); }",
			".xw-set .xw-key { font-size: 14px; }",
			".xw-set .xw-desc { grid-column: 1 / 3; font-size: 13px; color: var(--dsw-alias-label-secondary, #cfd3d6); line-height: 1.7; max-width: 720px; }",
			".xw-set .xw-input { min-height: 32px; font: inherit; font-size: 14px; background: transparent; color: currentColor; border: 1px solid currentColor; border-radius: var(--dsw-radius-sm, 5px); padding: 0 10px; width: 100%; }",
			".xw-set .xw-check { width: 32px; height: 32px; margin-left: -6px; justify-self: start; accent-color: var(--dsw-alias-brand-primary, #7aaaff); }",
			".xw-set .xw-num { display: flex; align-items: center; gap: 12px; width: 100%; }",
			".xw-set .xw-range { flex: 1; height: 32px; background: transparent; color: currentColor; accent-color: currentColor; cursor: pointer; }",
			".xw-set .xw-bubble { font-size: 13px; width: 96px; min-width: 96px; text-align: right; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-secondary, #cfd3d6); }",
			".xw-set .xw-status { font-size: 13px; color: var(--dsw-alias-label-tertiary, #adb2b8); white-space: pre-wrap; line-height: 1.7; padding: 12px 0; border-top: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.28)); }",
			".xw-set .xw-pre { margin: 4px 0 0; font-size: 13px; font-family: ui-monospace, Consolas, monospace; white-space: pre-wrap; overflow-x: auto; line-height: 1.8; border-left: 2px solid currentColor; padding-left: 12px; }",
			// 视觉验收 2026-11-09（UI 视觉验收设计师 HOLD）补的六条：现有 xw-* 里没有等价类，逐条声明必要性
			".xw-set .xw-fold { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 32px; padding: 6px 8px; margin-left: -8px; background: transparent; border: 0; color: inherit; font: inherit; font-size: 15px; font-weight: 600; text-align: left; cursor: pointer; border-radius: var(--dsw-radius-sm, 8px); }",
			".xw-set .xw-fold:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #7aaaff); outline-offset: 2px; }",
			".xw-set .xw-caret { width: 16px; flex: none; font-size: 12px; color: var(--dsw-alias-label-tertiary, #adb2b8); }",
			".xw-set div.xw-h3.xw-fold::before { content: \"▸\"; width: 16px; flex: none; font-size: 12px; color: var(--dsw-alias-label-tertiary, #adb2b8); }",
			".xw-set div.xw-h3.xw-fold[aria-expanded='true']::before { content: \"▾\"; }",
			".xw-set .xw-preset.primary { background: var(--dsw-alias-brand-primary, #7aaaff); border-color: currentColor; color: #0b0d10; font-weight: 600; }",
			".xw-set .xw-ghost { min-height: 32px; padding: 0 10px; font: inherit; font-size: 12px; background: transparent; border: 1px solid var(--dsw-alias-border-l2, rgba(255,255,255,.12)); color: var(--dsw-alias-label-secondary, #cfd3d6); border-radius: var(--dsw-radius-sm, 8px); cursor: pointer; }",
			".xw-set .xw-catbar { position: sticky; top: 0; z-index: 3; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 8px 10px; margin-bottom: 4px; background: var(--dsw-alias-bg-l1,#1b1d20); border: 1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.10)); border-radius: 10px; }",
".xw-set .xw-catbar .xw-cattip { font-size: 12px; color: var(--dsw-alias-label-tertiary,#adb2b8); margin-right: 2px; }",
".xw-set .xw-catbar .xw-cat { min-height: 30px; padding: 0 12px; font: inherit; font-size: 12px; border-radius: 999px; cursor: pointer; background: transparent; border: 1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.16)); color: var(--dsw-alias-label-secondary,#cfd3d6); }",
".xw-set .xw-catbar .xw-cat[aria-pressed='true'] { background: var(--dsw-alias-brand-primary,#7aaaff); border-color: currentColor; color: #0b0d10; font-weight: 600; }",
".xw-set[data-cat] > .xw-group { display: none; }",
".xw-set[data-cat='show'] > .xw-group[data-cats~='show'], .xw-set[data-cat='chain'] > .xw-group[data-cats~='chain'], .xw-set[data-cat='watch'] > .xw-group[data-cats~='watch'], .xw-set[data-cat='rules'] > .xw-group[data-cats~='rules'], .xw-set[data-cat='guard'] > .xw-group[data-cats~='guard'] { display: flex; }",
".xw-set .xw-group[data-gid='ui'] { border-left: 3px solid var(--dsw-alias-brand-primary,#7aaaff); padding-left: 14px; margin-top: 6px; border-radius: 8px; background: linear-gradient(90deg, rgba(122,170,255,.12), rgba(122,170,255,0) 62%); }",
".xw-set .xw-group[data-gid='ui'] > .xw-h3 { color: var(--dsw-alias-brand-primary,#7aaaff); }",
".xw-set .xw-toolbar { position: sticky; top: 0; z-index: 2; display: flex; gap: 8px; align-items: center; min-height: 40px; padding: 8px 0; background: var(--dsw-alias-bg-elevated, rgba(23,24,26,.92)); }",
			".xw-set .xw-adv { display: grid; grid-template-columns: minmax(170px, 240px) 1fr 96px; gap: 8px 16px; align-items: center; padding: 12px 0; border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(255,255,255,.06)); }",
		].join("\n");

		function post(body) {
			return fetch(API_PATH, {
				method: "POST",
				credentials: "same-origin",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(body),
			}).then((r) => r.json());
		}

		function Row(props) {
			const meta = props.meta, value = props.value, onSet = props.onSet;
			const local = react.useState(String(value));
			const draft = local[0], setDraft = local[1];
			if (meta.type === "boolean") {
				return react.createElement("div", { className: "xw-row", key: meta.key },
					react.createElement("label", { className: "xw-key" }, meta.key),
					react.createElement("input", {
						className: "xw-check", type: "checkbox", checked: !!value,
						onChange: (e) => onSet(meta.key, e.target.checked),
					}),
					react.createElement("div", { className: "xw-desc" }, meta.desc));
			}
			if (meta.type === "number" && typeof meta.min === "number" && typeof meta.max === "number") {
				const shown = Number(value);
				return react.createElement("div", { className: "xw-row", key: meta.key },
					react.createElement("label", { className: "xw-key" }, meta.key),
					react.createElement("div", { className: "xw-num" },
						react.createElement("input", {
							className: "xw-range", type: "range", min: meta.min, max: meta.max, step: 1, value: shown,
							onInput: (e) => setDraft(e.target.value),
							onPointerUp: () => { const v = Number(draft); if (v !== shown) onSet(meta.key, v); },
							onKeyUp: () => { const v = Number(draft); if (v !== shown) onSet(meta.key, v); },
							onChange: (e) => setDraft(e.target.value),
						}),
						// 【滑杆＋填数·第二处】同上，这处是草稿态：敲完失焦/回车才落盘，夹到 min–max。
react.createElement("input", {
						className: "xw-input", type: "number", min: meta.min, max: meta.max, step: 1, value: draft,
						style: { width: "78px", marginLeft: "8px" },
						title: "可直接敲数字（" + meta.min + "–" + meta.max + (String(meta.key).indexOf("Sec") >= 0 ? " 秒" : "") + "）",
						onChange: (e) => setDraft(e.target.value),
						onBlur: () => { const v = Math.min(meta.max, Math.max(meta.min, Number(draft))); if (v !== shown) onSet(meta.key, v); else setDraft(String(shown)); },
						onKeyDown: (e) => { if (e.key === "Enter") e.target.blur(); },
					}),
					react.createElement("span", { className: "xw-bubble" }, String(meta.key).indexOf("Sec") >= 0 ? "秒" : meta.min + "-" + meta.max)),
					react.createElement("div", { className: "xw-desc" }, meta.desc));
			}
			return react.createElement("div", { className: "xw-row", key: meta.key },
				react.createElement("label", { className: "xw-key" }, meta.key),
				react.createElement("input", {
					className: "xw-input", type: "text", value: draft,
					onChange: (e) => setDraft(e.target.value),
					onBlur: () => { if (draft !== String(value)) onSet(meta.key, draft); },
				}),
				react.createElement("div", { className: "xw-desc" }, meta.desc));
		}

		// 高亮「当前模型」用的匹配：取模型 id 里 ≥3 位的字母段（swift / iq3），任一命中文件名（去符号后）即算。
		// 例 active="swift-1.5-iq3_s" → 令 run-swift-iq3_s.bat / 切到-IQ3_S.bat 亮，run-ud-q4_k_xl.bat 不亮。
		function hlMatch(name, active) {
			if (!active) return false;
			const nf = String(name).toLowerCase().replace(/[^a-z0-9]/g, "");
			const toks = String(active).toLowerCase().split(/[-_.\s]+/).filter((t) => /[a-z]/.test(t) && t.length >= 3);
			return toks.some((t) => nf.indexOf(t.replace(/[^a-z0-9]/g, "")) >= 0);
		}

		// 「运行引擎」选择器（用户 2026-11-16）：全局「思维链跑在哪个后台模型上」。放页面最前面，不埋在 watchdog 组。
		// 不勾手动锁定（默认）＝自动认当前活模型，啥都不用选；勾上＝出扫描目录+扫描按钮+下拉，挑一个锁死拉起它。
		function WdLauncherPicker(props) {
			const cur = props.cur, onSet = props.onSet;
			const lock = cur["watchdog.manualLock"] === true;
			const fs = react.useState([]); const files = fs[0], setFiles = fs[1];
			const bz = react.useState(false); const busy = bz[0], setBusy = bz[1];
			const ms = react.useState(""); const msg = ms[0], setMsg = ms[1];
			const ac = react.useState(""); const active = ac[0], setActive = ac[1];
			// 扫描目录用本地状态接管（修「打字进去不生效、点扫描说没填」——旧版 onChange 是空函数）：onChange 即时写本地 + 落盘
			const ds = react.useState(String(cur["watchdog.scanDir"] || "")); const dir = ds[0], setDir = ds[1];
			// 「含杂项」：默认不勾＝只列 .bat/.cmd（启动器本体）；勾上＝连 .ps1/.lnk 一起列（逃生门）
			const al = react.useState(false); const incAll = al[0], setIncAll = al[1];
			// 「过滤」：打字实时筛下拉（子串、不分大小写）——列表由你说了算，插件不猜哪个"有用"
			const fl = react.useState(""); const flt = fl[0], setFlt = fl[1];
			// 过滤即时生效（纯前端，不重扫）：空＝全列
			const shown = (() => { const q = String(flt || "").trim().toLowerCase(); return q ? files.filter((f) => String(f.name).toLowerCase().includes(q)) : files; })();
			const scan = (d) => {
				const target = String(d !== undefined ? d : dir).trim();
				if (!target) { setMsg("先在「扫描目录」里真打一行路径（例：你的启动器文件夹全路径），再点扫描"); return; }
				setBusy(true); setMsg("扫描中…");
				post({ action: "scan-launchers", dir: target, all: incAll })
					.then((r) => {
						setBusy(false);
						if (r && r.ok) { setFiles(r.files || []); setActive(r.active || ""); setMsg("扫到 " + (r.files || []).length + " 个启动器" + (r.active ? "；当前活模型＝" + r.active : "（8080 没起，读不到活模型）")); }
						else { setFiles([]); setMsg(((r && r.text) || "扫描失败")); }
					})
					.catch((e) => { setBusy(false); setFiles([]); setMsg("扫描失败：" + String((e && e.message) || e)); });
			};
			react.useEffect(() => { if (lock && cur["watchdog.autoScan"] === true && String(cur["watchdog.scanDir"] || "").trim()) scan(String(cur["watchdog.scanDir"])); }, []);
			return react.createElement("div", { className: "xw-group" },
				react.createElement("div", { className: "xw-h3" }, "运行引擎 · 思维链跑在哪个后台模型上"),
				react.createElement("label", { className: "xw-desc" },
					react.createElement("input", { type: "checkbox", checked: lock, style: { marginRight: "6px", width: "20px", height: "20px", padding: "6px", boxSizing: "content-box", accentColor: "var(--dsw-alias-brand-primary,#7aaaff)", verticalAlign: "middle" }, onChange: (e) => onSet("watchdog.manualLock", e.target.checked) }),
					"手动锁定启动器：不勾（默认）＝自动，插件自己认当前活模型（从 /v1/models），你不用选；勾上＝引擎崩了时只看门狗拉你下面挑的那个启动器，锁死跑它。（注：这里选的是「崩了拉起谁」＋高亮当前活模型，切换正在跑的模型本身要在启动表/端口那边做，界面点不动。）"),
				lock ? react.createElement(react.Fragment, null,
					react.createElement("div", { className: "xw-row" },
						react.createElement("label", { className: "xw-key" }, "扫描目录"),
						react.createElement("input", { className: "xw-input", type: "text", value: dir, placeholder: "例：你的启动器文件夹全路径（这里要真打字，灰字只是示例不算填）", onChange: (e) => { setDir(e.target.value); onSet("watchdog.scanDir", e.target.value); } }),
						react.createElement("div", { className: "xw-desc" }, "你的启动器（.bat/.cmd/.ps1/.lnk）所在文件夹。插件不假设引擎叫什么、不写死任何路径——这行由你填，扫出来才进下拉。")),
					react.createElement("label", { className: "xw-desc" },
						react.createElement("input", { type: "checkbox", checked: cur["watchdog.autoScan"] === true, style: { marginRight: "6px", width: "20px", height: "20px", padding: "6px", boxSizing: "content-box", accentColor: "var(--dsw-alias-brand-primary,#7aaaff)", verticalAlign: "middle" }, onChange: (e) => onSet("watchdog.autoScan", e.target.checked) }),
						"自动扫描：勾上＝每次进这页自动扫一次填下拉；不勾（默认）＝只在你点下面按钮时才扫（省性能）。"),
					react.createElement("label", { className: "xw-desc" },
						react.createElement("input", { type: "checkbox", checked: incAll, style: { marginRight: "6px", width: "20px", height: "20px", padding: "6px", boxSizing: "content-box", accentColor: "var(--dsw-alias-brand-primary,#7aaaff)", verticalAlign: "middle" }, onChange: (e) => setIncAll(e.target.checked) }),
						"含杂项（逃生门）：不勾（默认）＝下拉只列 .bat/.cmd，且自动筛掉卸载/安装/readme/停止/自测这类明显不是启动器的垃圾，列表短好挑；勾上＝连 .ps1/.lnk 脚本一起列、且不筛垃圾全给你看（怀疑筛掉了才勾）。改完重扫一次才生效。"),
					react.createElement("div", { className: "xw-row" },
						react.createElement("label", { className: "xw-key" }, "过滤"),
						react.createElement("input", { className: "xw-input", type: "text", value: flt, placeholder: "打字实时筛：例「切到」「run」「RESTART」（不分大小写，空＝全列）", style: { maxWidth: "460px" }, onChange: (e) => setFlt(e.target.value) }),
						react.createElement("div", { className: "xw-desc" }, "只显示名字含这几个字的——列表长短你说了算，插件不猜哪个有用。")),
					// 常驻「已锁定」行：读 watchdog.launcher，独立于过滤/勾选清单，筛没了也看得见、能直接解
					react.createElement("div", { className: "xw-row", style: { marginTop: "6px", alignItems: "center", gap: "10px" } },
						react.createElement("div", { className: "xw-desc", style: { margin: 0 } },
							String(cur["watchdog.launcher"] || "")
								? "已锁定拉起：" + String(cur["watchdog.launcher"]).split(/[\\/]/).pop() + "　（完整路径：" + cur["watchdog.launcher"] + "）"
								: "已锁定拉起：（无·当前走自动认模型）"),
						String(cur["watchdog.launcher"] || "")
							? react.createElement("button", { className: "xw-preset", style: { flex: "0 0 auto" }, onClick: () => onSet("watchdog.launcher", "") }, "清除锁定")
							: null),
					react.createElement("div", { className: "xw-row", style: { marginTop: "8px", alignItems: "flex-start" } },
						react.createElement("button", { className: "xw-preset on xw-tone-fast", disabled: busy, onClick: () => scan(), style: { flex: "0 0 auto" } }, busy ? "扫描中…" : "扫描启动器"),
						files.length === 0
							? react.createElement("div", { className: "xw-desc", style: { marginLeft: "12px", alignSelf: "center" } }, "（先点「扫描启动器」，扫出来这里才出勾选清单）")
							: react.createElement("div", { style: { marginLeft: "12px", maxHeight: "300px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "4px", minWidth: "0" }, className: "xw-input" },
								shown.length === 0 ? react.createElement("div", { className: "xw-desc" }, "过滤把 " + files.length + " 项全筛没了——改改字或清空") : null,
								shown.map((f) => {
									const sel = String(cur["watchdog.launcher"] || "") === f.path;
									return react.createElement("label", { key: f.path, style: { display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", whiteSpace: "nowrap" } },
										react.createElement("input", { type: "checkbox", checked: sel, style: { width: "20px", height: "20px", padding: "6px", boxSizing: "content-box", accentColor: "var(--dsw-alias-brand-primary,#7aaaff)", flex: "0 0 auto" }, onChange: (e) => onSet("watchdog.launcher", e.target.checked ? f.path : "") }),
										f.name + (hlMatch(f.name, active) ? " ←当前模型" : "") + (sel ? "（已锁定拉起）" : ""));
								}))),
					msg ? react.createElement("div", { className: "xw-note" }, msg) : null,
					react.createElement("div", { className: "xw-desc" }, "下拉选中的文件写进 watchdog.launcher＝看门狗 DOWN 时锁死拉起它。要按模型分别拉起（自动模式用），把扫到的路径填进 watchdog.modelLaunchers 那张 JSON 表。")) : null);
		}

		// 重启前体检闸（作用②，用户 2026-11-16）：别让写程序把 DSH 写坏到开不了机。
		// 开关默认开；点「跑体检」＝语法扫 local-plugins 全部插件 JS + tail harness.log 崩溃签名，绿了才提示可重启。
		function WdBootCheckRow(props) {
			const cur = props.cur, onSet = props.onSet;
			const on = cur["bootcheck.enabled"] !== false;
			const bz = react.useState(false); const busy = bz[0], setBusy = bz[1];
			const rs = react.useState(null); const res = rs[0], setRes = rs[1];
			const run = () => { setBusy(true); setRes(null); post({ action: "bootcheck" }).then((r) => { setBusy(false); setRes(r && (r.lines ? r : { ok: false, lines: [(r && r.text) || "失败"] }) ); }).catch((e) => { setBusy(false); setRes({ ok: false, lines: ["失败：" + String((e && e.message) || e)] }); }); };
			return react.createElement("div", { className: "xw-group" },
				react.createElement("div", { className: "xw-h3" }, "重启前体检闸 · 别让写坏的代码把 DSH 砸到开不了机"),
				react.createElement("label", { className: "xw-desc" },
					react.createElement("input", { type: "checkbox", checked: on, style: { marginRight: "6px", width: "20px", height: "20px", padding: "6px", boxSizing: "content-box", accentColor: "var(--dsw-alias-brand-primary,#7aaaff)", verticalAlign: "middle" }, onChange: (e) => onSet("bootcheck.enabled", e.target.checked) }),
					"启用体检闸（勾上＝默认）：不勾＝整块关掉、零开销。这功能平时不扫不跑，只在你点「跑体检」那一刻才动。"),
				on ? react.createElement(react.Fragment, null,
					react.createElement("div", { className: "xw-desc" }, "你重启 DSH 之前手动点一下，跑两道关：① 语法——扫 profile 的 local-plugins 目录下【全部插件】的 .js/.mjs（DSH 启动时装载的就是这些；任何一个语法不过＝下次装载必炸＝开不了机）。② 崩溃日志——tail harness.log 尾部，找已知装载崩溃签名（plugin tree failed to load / loader entry / Cannot find module / SyntaxError）。两道全绿才提示「可以重启」。全程只读，不碰活的 DSH。"),
					react.createElement("div", { className: "xw-row", style: { marginTop: "6px", alignItems: "center", gap: "10px" } },
						react.createElement("button", { className: "xw-preset on xw-tone-fast", disabled: busy, onClick: run }, busy ? "体检中…" : "跑体检"),
						res ? react.createElement("div", { className: "xw-desc", style: { margin: 0, color: res.ok ? "var(--success, #2e7d32)" : "var(--error, #c62828)", fontWeight: 600 } }, res.ok ? "✅ 通过" : "⛔ 未过") : null),
					res && res.lines && res.lines.length ? react.createElement("pre", { className: "xw-input", style: { marginTop: "6px", maxHeight: "200px", overflowY: "auto", fontSize: "12px", whiteSpace: "pre-wrap" } }, res.lines.join("\n")) : null) : null);
		}

		// 高级设置折叠（用户 2026-11-16）：标了 advanced:true 的项收进这里，默认收起，只露常用项。
		function WdAdvanced(props) {
			const items = props.items, cur = props.cur, onSet = props.onSet;
			const op = react.useState(false); const open = op[0], setOpen = op[1];
			return react.createElement("div", { style: { marginTop: "10px" } },
				react.createElement("button", { className: "xw-preset", onClick: () => setOpen(!open) }, (open ? "▾ 收起高级设置" : "▸ 高级设置（" + items.length + " 项，一般不用动）")),
				open ? react.createElement(react.Fragment, null,
					items.map((m) => react.createElement(Row, { key: m.key, meta: m, value: cur[m.key] !== undefined ? cur[m.key] : m.def, onSet: onSet }))) : null);
		}

		function DcSelfTestRow() {
			const bz = react.useState(false); const busy = bz[0], setBusy = bz[1];
			const rs = react.useState(null); const res = rs[0], setRes = rs[1];
			const run = () => { setBusy(true); setRes(null); post({ action: "diffcheck-selftest" }).then((r) => { setBusy(false); setRes(r && r.text ? r : { ok: false, text: "失败：无返回" }); }).catch((e) => { setBusy(false); setRes({ ok: false, text: "失败：" + String((e && e.message) || e) }); }); };
			return react.createElement("div", null,
				react.createElement("div", { className: "xw-row", style: { alignItems: "center", gap: "10px" } },
					react.createElement("button", { className: "xw-preset on xw-tone-fast", disabled: busy, onClick: run, style: { flex: "0 0 auto" } }, busy ? "自检中…" : "跑自检"),
					res ? react.createElement("div", { className: "xw-desc", style: { margin: 0, color: res.ok ? "var(--success, #2e7d32)" : "var(--error, #c62828)", fontWeight: 600 } }, res.ok ? "✅ 管道通：验收闸在工作" : "⛔ 见下方输出") : null),
				res && res.text ? react.createElement("pre", { className: "xw-input", style: { marginTop: "6px", maxHeight: "200px", overflowY: "auto", fontSize: "12px", whiteSpace: "pre-wrap" } }, res.text) : null);
		}

		// 档位配色（使用者要求「省/快/准用颜色区分」）：走宿主主题状态色，深浅两底都由宿主保证对比度
		const PRESET_TONE = { "本地模型·省上下文": "xw-tone-save", "快": "xw-tone-fast", "准": "xw-tone-precise", "排障": "xw-tone-debug" };
		const toneOf = (p) => (p && p.custom ? "xw-tone-custom" : (PRESET_TONE[p && p.name] || "xw-tone-custom"));

		function XwSettingsSection(props) {
			const t = props.t;
			const st = react.useState(null);
			const data = st[0], setData = st[1];
			const su = react.useState("");
			const status = su[0], setStatus = su[1];
			const pn = react.useState("");
			const presetName = pn[0], setPresetName = pn[1];
			const sp = react.useState(null);
			const slow = sp[0], setSlow = sp[1];
			const ab = react.useState(null);
			const about = ab[0], setAbout = ab[1];
			const rsx = react.useState("");
			const rulesMsg = rsx[0], setRulesMsg = rsx[1];
			const gd = react.useState(false);
			const goodTicked = gd[0], setGoodTicked = gd[1];
			const arm = react.useState("");
			const armed = arm[0], setArmed = arm[1];

			react.useEffect(() => {
				post({ action: "get" }).then((r) => { if (r && r.ok) setData(r); else setStatus(t("page.loadFail")); }).catch(() => setStatus(t("page.loadFail")));
			}, []);

			const refresh = () => post({ action: "get" }).then((r) => { if (r && r.ok) setData(r); });

			const onSet = (key, value) => {
				setStatus(t("page.saving"));
				post({ action: "set", key, value })
					.then((r) => { if (r && r.ok) { setData((d) => (d ? { ...d, cur: r.cur } : d)); setStatus(t("page.saved") + "\n" + (r.text || "")); } else setStatus(t("page.saveFail") + ((r && r.text) || "")); })
					.catch((e) => setStatus(t("page.saveFail") + e));
			};

			const applyPreset = (name) => {
				setStatus(t("page.saving"));
				post({ action: "apply-preset", name })
					.then((r) => {
						if (r && r.ok) { setData((d) => (d ? { ...d, cur: r.cur } : d)); setStatus(t("preset.applied") + name + "」\n" + (r.text || "")); }
						else setStatus(((r && r.text) || "应用失败"));
					})
					.catch((e) => setStatus(t("page.saveFail") + e));
			};

			const savePreset = () => {
				if (!presetName.trim()) return;
				post({ action: "save-preset", name: presetName.trim() })
					.then((r) => { if (r && r.ok) { setPresetName(""); refresh(); setStatus(r.text || ""); } else setStatus((r && r.text) || "保存失败"); })
					.catch((e) => setStatus(t("page.saveFail") + e));
			};

			const delPreset = (name) => {
				post({ action: "delete-preset", name })
					.then((r) => { if (r && r.ok) { refresh(); setStatus(r.text || ""); } else setStatus((r && r.text) || "删除失败"); })
					.catch((e) => setStatus(t("page.saveFail") + e));
			};

			const runSlow = () => {
				setSlow(t("speed.loading"));
				post({ action: "slowcheck" })
					.then((r) => setSlow(((r && r.lines) || []).join("\n")))
					.catch((e) => setSlow(String(e)));
			};

			const runAbout = () => {
				setAbout(t("about.loading"));
				post({ action: "about" })
					.then((r) => setAbout(((r && r.lines) || []).join("\n")))
					.catch((e) => setAbout(String(e)));
			};

			const runRules = (op, confirmIt) => {
				setRulesMsg(t("rules.busy"));
				post({ action: "rules", op, confirm: !!confirmIt })
					.then((r) => {
						setArmed("");
						if (r && r.rulesState) setData((d) => (d ? { ...d, rulesState: r.rulesState } : d));
						setRulesMsg(String((r && r.text) || ""));
						if (op === "good" && r && r.ok) setGoodTicked(true);
					})
					.catch((e) => { setArmed(""); setRulesMsg(String(e)); });
			};

			if (data === null) return react.createElement("div", { className: "xw-set" }, t("page.loading"));

			const groups = data.groups || [];
			const items = data.items || [];
			const presets = data.presets || [];
			const lessons = data.lessons || [];
			const lessonsText = lessons.length
				? lessons.map((l) => "[" + l.id + "] " + l.rule + "\n\t触发：" + (l.when || "")).join("\n")
				: "（这个包里没有 lib\\lessons.json，经验库是空的）";
			const rulesState = data.rulesState || null;
			const rulesHead = rulesState
				? ((rulesState.lines || []).join("\n") + "\n" + (rulesState.snapshot ? "最近快照：" + rulesState.snapshot.tag + "（" + rulesState.snapshot.files + " 个文件）" : "最近快照：还没有一次") + "\n已勾的好状态：" + ((rulesState.good || []).map((g) => g.id).join("、") || "无"))
				: "（读不到状态）";
			const cur = data.cur || {};

			return react.createElement("div", { className: "xw-set" },
				react.createElement("h2", null, t("page.title")),
				react.createElement("div", { className: "xw-idcard" },
					react.createElement("img", { className: "xw-idcard-logo", src: ID_LOGO, alt: "X-WIDE", title: "X-WIDE" }),
					react.createElement("div", { className: "xw-idcard-lines" },
						react.createElement("div", null, "dsh-xwide-thought-chain v" + data.version + (data.versionDate ? " · " + data.versionDate : "") + " · MIT"),
						react.createElement("div", null, "支持的 DeepSeek Harness：本机实测 0.2.2-rc.5（零运行时依赖，本地/云模型同用）"),
						react.createElement("div", null, "作者 ", react.createElement("a", { className: "xw-idcard-link", href: "https://github.com/XWIDE", target: "_blank", rel: "noreferrer noopener" }, "X-WIDE"), " · B站 ", react.createElement("a", { className: "xw-idcard-link", href: "https://space.bilibili.com/374064919", target: "_blank", rel: "noreferrer noopener" }, "374064919"), " · 联系方式见发布页"),
						react.createElement("div", null, "发布页 ", react.createElement("a", { className: "xw-idcard-link", href: "https://github.com/XWIDE/DSH_X-Wide-Thought-Chain", target: "_blank", rel: "noreferrer noopener" }, "github.com/XWIDE/DSH_X-Wide-Thought-Chain")))),
				react.createElement("div", { className: "xw-meta" }, "v" + data.version + " · " + items.length + " 项 · " + groups.length + " 个分类"),
				react.createElement("div", { className: "xw-scope" }, react.createElement("b", null, t("scope.title") + "："), t("scope.body")),
				// 运行引擎选择器放页面最前面（用户 2026-11-16「他就应该是在最前面」）：全局「思维链跑在哪个后台模型上」的选择，不埋在 watchdog 组
				react.createElement(WdLauncherPicker, { cur, onSet }),
				react.createElement(WdBootCheckRow, { cur, onSet }),
				// 用户 2026-11-09 19:48「那这个放到最上面」：自学习这组挪到页首（原来挂在面板末尾）
				react.createElement(XwToolbar, null),
				react.createElement(SlSection, null),
				react.createElement("div", { className: "xw-group" },
					react.createElement("div", { className: "xw-h3" }, t("about.title")),
					react.createElement("div", { className: "xw-presets" },
						react.createElement("button", { className: "xw-preset", onClick: runAbout }, t("about.btn"))),
					about !== null ? react.createElement("pre", { className: "xw-pre" }, about) : null),
				react.createElement("div", { className: "xw-group" },
					react.createElement("div", { className: "xw-h3" }, t("lessons.title")),
					react.createElement("div", { className: "xw-note" }, lessonsText)),
				react.createElement("div", { className: "xw-group" },
					react.createElement("div", { className: "xw-h3" }, t("rules.title")),
					react.createElement("div", { className: "xw-note" }, t("rules.intro")),
					react.createElement("pre", { className: "xw-pre" }, rulesHead),
					react.createElement("div", { className: "xw-presets" },
						react.createElement("button", { className: "xw-preset", onClick: () => runRules("status") }, t("rules.status")),
						react.createElement("button", { className: "xw-preset on xw-tone-save", onClick: () => runRules("snapshot") }, t("rules.snapshot")),
						react.createElement("button", { className: "xw-preset", onClick: () => runRules("good") }, t("rules.good")),
						react.createElement("label", { className: "xw-desc" },
							react.createElement("input", { type: "checkbox", checked: goodTicked, onChange: (e) => setGoodTicked(e.target.checked), style: { marginRight: "6px" } }),
							t("rules.tick")),
						goodTicked ? react.createElement("button", { className: "xw-preset on xw-tone-fast", onClick: () => (armed === "publish" ? runRules("publish", true) : setArmed("publish")) }, armed === "publish" ? t("rules.publishArm") : t("rules.publish")) : null,
						react.createElement("button", { className: armed === "restore" ? "xw-preset on xw-tone-debug" : "xw-preset", onClick: () => (armed === "restore" ? runRules("restore", true) : setArmed("restore")) }, armed === "restore" ? t("rules.restoreArm") : t("rules.restore")),
						react.createElement("button", { className: armed === "pull" ? "xw-preset on xw-tone-fast" : "xw-preset", onClick: () => (armed === "pull" ? runRules("pull-public", true) : setArmed("pull")) }, armed === "pull" ? t("rules.pullPublicArm") : t("rules.pullPublic"))),
					rulesMsg ? react.createElement("div", { className: "xw-note" }, rulesMsg) : null),
				react.createElement("div", { className: "xw-group" },
					react.createElement("div", { className: "xw-h3" }, t("preset.title")),
					react.createElement("div", { className: "xw-presets" },
						presets.map((p) => react.createElement("span", { key: p.name, style: { display: "inline-flex", gap: "4px", alignItems: "center" } },
							react.createElement("button", { className: "xw-preset on " + toneOf(p), title: p.note || "", onClick: () => applyPreset(p.name) }, p.name),
							p.custom ? react.createElement("button", { className: "xw-del", onClick: () => delPreset(p.name) }, t("preset.del")) : null)),
						react.createElement("div", { className: "xw-save" },
							react.createElement("input", { className: "xw-name", type: "text", placeholder: t("preset.saveName"), value: presetName, onChange: (e) => setPresetName(e.target.value) }),
							react.createElement("button", { className: "xw-preset", onClick: savePreset }, t("preset.saveBtn")))),
					react.createElement("div", { className: "xw-note" }, presets.map((p) => p.name + " — " + (p.note || "")).join("\n")),
					// 状态读数放档位组内（用户 2026-11-16 图3红框）：点档位后这条反馈紧跟在档位说明下方
					status ? react.createElement("div", { className: "xw-status" }, status) : null),
				react.createElement("div", { className: "xw-group" },
					react.createElement("div", { className: "xw-h3" }, t("speed.btn")),
					react.createElement("div", { className: "xw-presets" },
						react.createElement("button", { className: "xw-preset", onClick: runSlow }, t("speed.btn"))),
					slow !== null ? react.createElement("pre", { className: "xw-pre" }, slow) : null),
				react.createElement("div", { className: "xw-catbar" },
					react.createElement("span", { className: "xw-cattip" }, "分类"),
					XW_CAT_TABS.map(([k, zh]) => react.createElement("button", {
						key: k || "all", type: "button", className: "xw-cat", "aria-pressed": k === "" ? "true" : "false",
						onClick: (ev) => {
							const root = ev.currentTarget.closest(".xw-set"); if (!root) return;
							if (k) root.setAttribute("data-cat", k); else root.removeAttribute("data-cat");
							Array.from(ev.currentTarget.parentNode.querySelectorAll(".xw-cat")).forEach((b) => b.setAttribute("aria-pressed", String(b === ev.currentTarget)));
						}
					}, zh))),
				groups.map((g) => {
					const gi = items.filter((m) => (m.group || "chain") === g.id);
					const adv = gi.filter((m) => m.advanced);
					return react.createElement("div", { className: "xw-group", key: g.id, "data-gid": g.id, "data-cats": XW_CATS[g.id] || "more" },
						react.createElement("div", { className: "xw-h3" }, g.zh || g.id),
						g.desc ? react.createElement("div", { className: "xw-gdesc" }, g.desc) : null,
						gi.filter((m) => !m.advanced).map((m) => react.createElement(Row, { key: m.key, meta: m, value: cur[m.key] !== undefined ? cur[m.key] : m.def, onSet: onSet })),
						adv.length ? react.createElement(WdAdvanced, { items: adv, cur, onSet }) : null,
						g.id === "diffcheck" ? react.createElement(DcSelfTestRow, null) : null);
				}));
		}

		function apply(ctx) {
			// 自报通道：心跳＝证明 web 侧真装载了；注册报错原文 POST 回宿主，写进插件 data\boot.log
			const report = (body) => { try { fetch(API_PATH, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => {}); } catch (e) {} };
			report({ action: "ping" });
			// 取证探针（2026-12-03）：设置页到底渲染出哪些组标题，由界面自己报，不靠猜/不靠用户截图逐条对。
			if (typeof document !== "undefined" && typeof setInterval === "function") {
				let lastProbe = "";
				setInterval(() => {
					try {
						const hs = Array.from(document.querySelectorAll(".xw-set .xw-group > .xw-h3")).map((e) => String(e.textContent || "").trim()).filter(Boolean);
						const tabs = Array.from(document.querySelectorAll(".xw-set .xw-catbar .xw-cat")).map((e) => String(e.textContent || "").trim());
						if (tabs.length) hs.unshift("〔分类条 " + tabs.join("/") + "〕");
						const txt = hs.join(" | ");
						if (txt && txt !== lastProbe) { lastProbe = txt; report({ action: "dom-probe", text: txt }); }
					} catch (e) {}
				}, 4000);
			}
			try {
				if (!ctx || !ctx.slots || typeof ctx.slots.inject !== "function") { report({ action: "client-error", msg: "无 ctx.slots.inject；形状=" + Object.keys(ctx || {}).join(",") }); return; }
				ctx.effect(() => {
					if (typeof document === "undefined") return;
					const tagId = "dsh-xwide-thought-chain/styles";
					const existing = document.querySelector('style[data-plugin-css="' + tagId + '"]');
					if (existing !== null) return () => existing.remove();
					const tag = document.createElement("style");
					tag.dataset.plugin = "dsh-xwide-thought-chain";
					tag.dataset.pluginCss = tagId;
					tag.textContent = CSS;
					document.head.appendChild(tag);
					return () => tag.remove();
				});
				// 2026-12-03 根因修：宿主 LocaleRuntime 对同一 namespace 重复注册 zh 会抛错，而这行下面就是
				// 「立即总结／自动重启」两颗按钮的挂载(:514)与设置页注入(:747)——抛一次＝下游全没，实测日志 121 次。
				// 改成幂等：重复注册就跳过，绝不许掐断后面的挂载；非「already has」的真错误照旧上报。
				try { ctx.locale.register(NS, { zh: ZH, en: EN }); } catch (e) {
					const msg = String((e && e.message) || e);
					if (!/already has/i.test(msg)) report({ action: "client-error", msg: "locale 注册失败：" + msg });
				}
				const t = (k) => (ZH[k] !== undefined ? ZH[k] : k);
				try { startXwCollapse(); } catch (e) {}
				// 用户 2026-11-29「把这个立即总结做成一个按钮放到外面来」，选定：聊天输入框旁边 / 只显示「立即总结」四个字。
				// 锚点复用批注插件线上验证过的 [data-composer-card]（annotation client.js:3747），不猜新选择器。
				// React 会清掉插进去的节点（本文件 :597 踩过这坑＝清一次闪一次），所以轮询补挂而不是一次性插入。
				ctx.effect(() => {
					if (typeof document === "undefined") return;
					const tick = () => {
						try {
							const card = document.querySelector("[data-composer-card]");
							// 对齐「N 条批注」那颗：它自己是 position:fixed 浮层（annotation client.js:5538 / 定位式 :5629-5639），
						// 所以这里同款 fixed，读它的矩形贴左边 8px、垂直居中；那颗不在（没批注/被开关关掉）就回落卡片右上角原位。
						const place = (el) => {
							const chip = document.querySelector("[data-annotation-chip]");
							const cr = (chip && chip.style.display !== "none" && chip.offsetWidth) ? chip.getBoundingClientRect() : null;
							const w = el.offsetWidth || 76, h = el.offsetHeight || 24;
							if (cr) {
								const Lx = xwRowLeft("[data-xw-cbtn]", w); el.style.left = (Lx === null ? Math.max(8, cr.left - w - 8) : Lx) + "px"; // 【一排整体居中】
								el.style.top = Math.max(8, cr.top + (cr.height - h) / 2) + "px";
							} else {
								// 【回落也居中】用户原话【我把其中一个关掉，它又回到之前那个位置不对呀，我就希望他们一直居中】。
								//   旧回落式 r.right-w-56 是"贴右让开圆钮"，锚点（批注颗）一被隐藏就跳回右上角。
								const r = card.getBoundingClientRect();
								const Lf = xwRowLeft("[data-xw-cbtn]", w); el.style.left = (Lf === null ? Math.max(8, r.left + (r.width - w) / 2) : Lf) + "px"; // 【一排整体居中·回落也走整排公式】
								el.style.top = Math.max(8, r.top - h - 6) + "px";
							}
						};
						const ex = document.querySelector("[data-xw-cbtn]");
						if (!card || HIDE_SUM) { if (ex) ex.remove(); return; } // ⑫ 设置里关掉＝拆掉这颗
						if (ex) { place(ex); return; }
							const b = document.createElement("button");
							b.type = "button";
							b.setAttribute("data-xw-cbtn", "1");
							b.textContent = "立即总结";
							b.title = "现在就把这段时间被否的做法蒸成打法（同设置页那颗；也等于在聊天里打「开始总结」）";
							b.style.cssText = "position:fixed;z-index:10;padding:2px 10px;border-radius:999px;height:24px;box-sizing:border-box;"
								+ "border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.16));"
								+ "background:var(--dsw-alias-bg-l1,rgba(127,127,127,.14));color:#eaeaea;"
								+ "font-size:11px;font-weight:600;line-height:1.5;cursor:pointer;white-space:nowrap;opacity:.75;";
							b.addEventListener("click", (ev) => {
								ev.preventDefault(); ev.stopPropagation();
								if (b.disabled) return;
								const old = b.textContent;
								b.disabled = true; b.textContent = "总结中…";
								fetch("/api/selflearn/settings", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "summary" }) })
									.then((r) => r.json())
									.then((j) => { b.textContent = (j && j.text) ? String(j.text).slice(0, 24) : "已总结"; })
									.catch(() => { b.textContent = "失败"; })
									.then(() => setTimeout(() => { b.textContent = old; b.disabled = false; }, 2500));
							});
							// 绝对定位要有定位父：卡片本身已是定位元素就别动它（不破坏宿主布局），只有 static 才补 relative
							if (getComputedStyle(card).position === "static") card.style.position = "relative"; // 回落原位时仍要定位父
							document.body.appendChild(b); place(b);
						} catch (e) { _xwErr("summarize tick", e); }
					};
					tick();
					const iv = setInterval(tick, 1500);
					return () => clearInterval(iv);
				});
				// 0.1.41「自动重启」勾选（用户 2026-12-01 指着聊天输入条上「立即总结」左边那块空位＝红框，
				// 原话：「做成一个勾选，勾上就是只要遇到需要重启的，它就自动重启，不勾上……就得你自己手动重启」
				// ＋「只针对当前对话。你下回重启当前对话，你勾上了就是勾上了，没勾就是没勾」
				// ＋「它这是插件的一部分…要按 local-plugins 插件的规范来做，能随插件一起分发」）。
				// 所以：① 状态存在宿主侧 data\restart\auto-restart.json（键＝会话 id，整进程重启后读得回来）；
				//      ② 界面只是这个状态的显示与开关，判断「要不要重启」「真去重启」都在宿主侧 lib\restart.mjs；
				//      ③ 默认不勾＝新会话没记录＝插件绝不自作主张关窗口。
				// 落点＝贴在上面那颗 [data-xw-cbtn] 左边、垂直居中；那颗不在就回落到卡片右上角原位再左移一格。
				ctx.effect(() => {
					if (typeof document === "undefined") return;
					// 会话 id：界面这边尽力从地址/localStorage 里捞一个（宿主拿得到就用宿主的 lastSid 兜底）
					const sidHint = () => {
						try {
							const m = String(location.hash || "") + " " + String(location.search || "");
							const g = m.match(/session[-_]?id=([^&#]+)/i) || m.match(/[?&#/](session-[0-9a-f-]{8,})/i);
							if (g) return decodeURIComponent(g[1]);
							for (let i = 0; i < localStorage.length; i++) {
								const k = localStorage.key(i) || "";
								if (!/session/i.test(k)) continue;
								const v = String(localStorage.getItem(k) || "");
								const g2 = v.match(/session-[0-9a-f-]{8,}/i);
								if (g2) return g2[0];
							}
						} catch (e) {}
						return "";
					};
					const tick = () => {
						try {
							const card = document.querySelector("[data-composer-card]");
							const ex = document.querySelector("[data-xw-autorbtn]");
							// ensureDbox(anchor): reentrant delay-box builder. v1 only ran on the create path, so the settings
							//   switch could neither close it nor bring it back (user: cannot open or close).
							const ensureDbox = function (anchor) {
								try {

												let el = document.querySelector("[data-xw-delaybox]");
								// 【显示开关】用户原话【加个勾控制，显不显示这个倒计时调节】：关掉就把这颗拆了、也不再建
								if (HIDE_DBOX) { if (el) el.remove(); return null; }
												if (!el) {
													el = document.createElement("div");
													el.setAttribute("data-xw-delaybox", "1");
													el.style.cssText = "position:fixed;z-index:10;display:flex;align-items:center;gap:4px;height:24px;padding:0 7px;border-radius:999px;box-sizing:border-box;"
														+ "border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.16));background:var(--dsw-alias-bg-l1,rgba(127,127,127,.14));" 
														+ "font-size:11px;font-weight:600;color:#eaeaea;white-space:nowrap;opacity:.85;";
													el.title = "交棒后那条倒计时走多少秒（5–600，默认 30）。改完要完全退出 DSH 再打开才生效。";
													const cap = document.createElement("span"); cap.textContent = "倒计时";
													const inp = document.createElement("input");
													inp.type = "number"; inp.min = "5"; inp.max = "600"; inp.step = "1"; inp.value = "30";
													inp.style.cssText = "width:42px;height:19px;padding:0 3px;border-radius:5px;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.18));background:rgba(0,0,0,.28);color:#eaeaea;font-size:11px;font-weight:700;text-align:center;";
													const un = document.createElement("span"); un.textContent = "秒";
													el.appendChild(cap); el.appendChild(inp); el.appendChild(un);
													document.body.appendChild(el);
													// 读盘上真值（slowcheck 回全量 cur），别拿默认 30 当现状
													fetch(API_PATH, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "slowcheck" }) })
														.then((r) => r.json()).then((j) => { const v = j && j.cur ? Number(j.cur["ui.restartDelaySec"]) : NaN; if (Number.isFinite(v)) inp.value = String(Math.min(600, Math.max(5, v))); }).catch(() => {});
													const commit = () => {
														const n = Math.min(600, Math.max(5, Math.round(Number(inp.value) || 0)));
														inp.value = String(n);
														el.style.borderColor = "rgba(122,170,255,.55)";
														fetch(API_PATH, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "set", key: "ui.restartDelaySec", value: n }) })
															.then((r) => r.json())
															.then((j) => { el.title = (j && j.ok) ? ("已记下 " + n + " 秒（完全退出 DSH 再打开才生效）") : ("没记下：" + String((j && j.text) || "").slice(0, 30)); })
															.catch(() => { el.title = "写入失败"; })
															.then(() => setTimeout(() => { el.style.borderColor = "var(--dsw-alias-border-l2,rgba(255,255,255,.16))"; }, 900));
													};
													inp.addEventListener("change", commit);
													inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); commit(); inp.blur(); } });
													// 别被那颗胶囊的捕获点击吞掉，也别让点框子触发勾选
													["click", "mousedown", "pointerdown"].forEach((t) => el.addEventListener(t, (e) => { if (e.target !== inp) e.stopPropagation(); }, true));
												}
												const w2 = el.offsetWidth || 104, h2 = el.offsetHeight || 24;
												const lr = anchor.getBoundingClientRect();
												el.style.left = (function () { const Lb = xwRowLeft("[data-xw-delaybox]", w2); return (Lb === null ? Math.max(8, lr.left - w2 - 8) : Lb) + "px"; })();
												el.style.top = Math.max(8, lr.top + (lr.height - h2) / 2) + "px";
												return el;
											
								} catch (eD) { _xwErr("delaybox", eD); }
							};
							if (!card || HIDE_AR) { if (ex) ex.remove(); const dbAR = document.querySelector("[data-xw-delaybox]"); if (dbAR) dbAR.remove(); const tp = document.querySelector("[data-xw-autortip]"); if (tp) tp.remove(); return; } // ⑫ 设置里关掉＝跟卡片不在一样，拆掉重建的可能
							const place = (el) => {
								const sib = document.querySelector("[data-xw-cbtn]");
								const w = el.offsetWidth || 96, h = el.offsetHeight || 24;
								const sr = (sib && sib.style.display !== "none" && sib.offsetWidth) ? sib.getBoundingClientRect() : null;
								if (sr) {
									const Lx = xwRowLeft("[data-xw-autorbtn]", w); el.style.left = (Lx === null ? Math.max(8, sr.left - w - 8) : Lx) + "px"; // 【一排整体居中】
									el.style.top = Math.max(8, sr.top + (sr.height - h) / 2) + "px";
								} else {
									// 【回落也居中·第二处】走到这里＝「立即总结」那颗也不在了（只剩这一颗），居中不会撞车。
									const r = card.getBoundingClientRect();
									const Lf = xwRowLeft("[data-xw-autorbtn]", w); el.style.left = (Lf === null ? Math.max(8, r.left + (r.width - w) / 2) : Lf) + "px"; // 【一排整体居中·回落也走整排公式】
									el.style.top = Math.max(8, r.top - h - 6) + "px";
								}
							};
							// follow now runs INSIDE the guard. v1 read ex before 'if (ex)', so once that pill was removed
															// every tick threw and the pill could never be rebuilt (user: after off it never opens again).
															if (ex) { place(ex); ensureDbox(ex); return; }
							const lab = document.createElement("label");
							lab.setAttribute("data-xw-autorbtn", "1");
							// 悬浮说明的文案随勾选状态变（原生 title 停 1 秒才出、系统灰框不跟主题，改成自绘）
							const tipFor = (on) => on
								? "勾上＝这条对话里改了「必须整进程重启才生效」的插件代码，本轮结束插件就自己关本体再拉起来。只对当前这条对话有效；重新打开还是勾着。"
								: "不勾＝插件不会自己重启，需要时你自己关掉再打开。只对当前这条对话有效：别的对话各记各的，新对话默认不勾。";
							lab.style.cssText = "position:fixed;z-index:10;display:flex;align-items:center;gap:4px;height:24px;padding:0 8px;border-radius:999px;box-sizing:border-box;"
								+ "border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.16));"
								+ "background:var(--dsw-alias-bg-l1,rgba(127,127,127,.14));color:#eaeaea;"
								+ "font-size:11px;font-weight:600;line-height:1.5;cursor:pointer;white-space:nowrap;opacity:.8;user-select:none;";
							const cb = document.createElement("input");
							cb.type = "checkbox";
							cb.setAttribute("data-xw-autorchk", "1");
							cb.style.cssText = "width:13px;height:13px;margin:0;accentColor:var(--dsw-alias-brand-primary,#7aaaff);cursor:pointer;";
							const tx = document.createElement("span");
							tx.textContent = "自动重启";
							lab.appendChild(cb); lab.appendChild(tx);
							// 自绘悬浮说明：鼠标一停就出，暗底跟主题，文案跟着勾没勾变
							let tip = document.querySelector("[data-xw-autortip]");
							if (!tip) {
								tip = document.createElement("div");
								tip.setAttribute("data-xw-autortip", "1");
								tip.style.cssText = "position:fixed;z-index:10;display:none;max-width:300px;padding:6px 9px;border-radius:8px;box-sizing:border-box;"
									+ "background:rgba(22,24,28,.97);border:1px solid rgba(255,255,255,.18);color:#f2f2f2;"
									+ "font-size:11px;line-height:1.5;white-space:normal;pointer-events:none;box-shadow:0 6px 18px rgba(0,0,0,.35);";
								document.body.appendChild(tip);
							}
							const showTip = () => {
								tip.textContent = tipFor(cb.checked);
								tip.style.display = "block";
								const r = lab.getBoundingClientRect();
								let top = r.top - tip.offsetHeight - 6;
								if (top < 6) top = r.bottom + 6;
								tip.style.left = Math.max(8, Math.min(window.innerWidth - tip.offsetWidth - 8, r.left)) + "px";
								tip.style.top = top + "px";
							};
							const hideTip = () => { tip.style.display = "none"; };
							lab.addEventListener("mouseenter", showTip);
							lab.addEventListener("mouseleave", hideTip);
							lab.addEventListener("focusin", showTip);
							lab.addEventListener("focusout", hideTip);
							cb.addEventListener("change", () => { if (tip.style.display === "block") showTip(); });
							// 2026-12-02 根治「勾了却发成关」：状态以盘上为准记在 known 里，切换一律取 known 的反，
							//   不再信 cb.checked 的读取时机（异步 restart-state 会在点击后回来覆盖界面，
							//   出现「看着开着、发出去是关」）。写入进行中的任何 restart-state 响应一律丢弃。
							let known = false;
							let writing = false;
							const setState = (on, note) => {
								known = !!on;
								cb.checked = !!on;
								tx.textContent = note || (on ? "自动重启 开" : "自动重启");
								lab.style.borderColor = on ? "rgba(122,170,255,.55)" : "var(--dsw-alias-border-l2,rgba(255,255,255,.16))";
							};
							// 进页面先读一次真实状态（盘上说的算，不是界面记的）
							fetch(API_PATH, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "restart-state", sid: sidHint() }) })
								.then((r) => r.json())
								.then((j) => { if (j && j.ok && !writing) setState(j.on, j.on ? "自动重启 开" : "自动重启"); })
								.catch(() => {});
							// 2026-12-03 一刀：取消勾选没落盘（盘上读数：restart-auto 最后一次只有 14:43 的 on=true，
							//   用户点「取消」后 host 一条都没收到）。原绑法是 cb 的 change——点击被 label/宿主样式吃掉
							//   或写入锁 2600ms 期间点了就静默丢失。改成在整块 lab 上捕 click，自己算 want、
							//   preventDefault 掉原生切换，锁只用来防重复发（不再吞点击）。
							const sendToggle = () => {
								if (writing) return;
								const want = !known;
								writing = true;
								cb.checked = want;
								// 2026-12-03 一次性凭据：只有「勾上」需要先领 token（取消勾选永远免凭据）。
								const postToggle = (token) => fetch(API_PATH, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "restart-auto", sid: sidHint(), on: want, cbState: !want, armToken: token || "" }) });
								const getArmToken = () => fetch(API_PATH, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "arm-token" }) }).then((r) => r.json()).then((j) => (j && j.ok ? j.token : "")).catch(() => "");
								(want ? getArmToken() : Promise.resolve("")).then(postToggle)
									.then((r) => r.json())
									.then((j) => {
										if (j && j.ok) setState(want, want ? "已勾：需要就自动重启" : "已取消：你自己手动重启");
										else if (j && j.pending) { cb.checked = want; setState(want, want ? "待补勾：我一跑起来就自动勾上" : "待补取消"); let tries = 0; const re = setInterval(() => { if (++tries > 40) { clearInterval(re); setState(known, "补勾超时：让我跑一步再点一次"); return; } fetch(API_PATH, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "restart-state", sid: sidHint() }) }).then((r) => r.json()).then((q) => { if (q && q.ok && q.on === want) { clearInterval(re); setState(want, want ? "已补勾：需要就自动重启" : "已补取消"); } }).catch(() => {}); }, 1500); } else setState(known, "没记下：" + String((j && j.text) || "").slice(0, 16));
									})
									.catch(() => setState(known, "写入失败"))
									.then(() => setTimeout(() => { writing = false; tx.textContent = known ? "自动重启 开" : "自动重启"; }, 900));
							};
							lab.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); sendToggle(); }, true);
							if (getComputedStyle(card).position === "static") card.style.position = "relative";
							document.body.appendChild(lab); place(lab);
							// 【倒计时秒数·放到外面】用户原话【填数 放到外面，方便自己改重启倒计数时间】：不用进取设置页，
							//   聊天条上「自动重启」左边直接敲秒数。必须挂在 lab 之外（lab 捕获阶段吞点击，里面打不了字）。
											// 【单独包一层】倒计时框崩了只影响它自己，绝不连累「自动重启」那颗（上一版同在一个 try 里，抛错被外层空 catch 吞掉）。
													ensureDbox(lab);
						} catch (e) { _xwErr("autorbtn tick", e); }
					};
					tick();
					const iv = setInterval(tick, 1500);
					return () => clearInterval(iv);
				});
				// 2026-12-02 重启倒计时浮层（用户原话：「勾上按规则要执行，就会有进度条和重启和取消」）：
				//   每秒轮询 restart-pending；一旦有排程就在屏幕底部居中亮倒计时进度条＋「立即重启」＋「取消」。
				ctx.effect(() => {
					if (typeof document === "undefined") return;
					const bar = document.createElement("div");
					bar.setAttribute("data-xw-restartbar", "1");
					bar.style.cssText = "position:fixed;left:50%;bottom:48px;transform:translateX(-50%);z-index:1300;display:none;"
						+ "align-items:center;gap:12px;padding:10px 14px;border-radius:12px;box-sizing:border-box;"
						+ "background:rgba(22,24,28,.97);border:1px solid rgba(122,170,255,.5);color:#f2f2f2;"
						+ "font-size:13px;font-weight:600;line-height:1.4;box-shadow:0 8px 24px rgba(0,0,0,.45);";
					bar.innerHTML = '<span data-xw-rstxt>重启倒计时…</span>'
						+ '<span style="position:relative;width:120px;height:6px;border-radius:999px;background:rgba(255,255,255,.16);overflow:hidden;">'
						+ '<i data-xw-rsfill style="position:absolute;left:0;top:0;height:100%;width:100%;background:#7aaaff;transition:width .9s linear;"></i></span>'
						+ '<button data-xw-rsnow type="button" style="cursor:pointer;border:none;border-radius:8px;padding:6px 12px;background:#7aaaff;color:#0b0d10;font-weight:700;font-size:12px;">立即重启</button>'
						+ '<button data-xw-rscancel type="button" style="cursor:pointer;border:1px solid rgba(255,255,255,.28);border-radius:8px;padding:6px 12px;background:transparent;color:#eaeaea;font-weight:600;font-size:12px;">取消</button>';
					document.body.appendChild(bar);
					const txt = bar.querySelector("[data-xw-rstxt]");
					const fill = bar.querySelector("[data-xw-rsfill]");
					let total = 7;
					bar.querySelector("[data-xw-rscancel]").addEventListener("click", () => {
						fetch(API_PATH, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "restart-cancel" }) }).catch(() => {});
						bar.style.display = "none";
					});
					bar.querySelector("[data-xw-rsnow]").addEventListener("click", () => {
						fetch(API_PATH, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "restart", confirm: true, delaySec: 1 }) }).catch(() => {});
					});
					const poll = () => {
						fetch(API_PATH, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "restart-pending" }) })
							.then((r) => r.json())
							.then((j) => {
								if (j && typeof j.show === "boolean") HIDE_AR = !j.show; // ⑫ 设置里关了就不建那颗框
          if (j && typeof j.showSum === "boolean") HIDE_SUM = !j.showSum;
								if (j && typeof j.showDbox === "boolean") HIDE_DBOX = !j.showDbox; // 「倒计时 N 秒」那颗同理 // ⑫ 「立即总结」那颗同理
          if (j && j.ok && j.pending) {
									total = Math.max(1, j.remainSec || total);
									txt.textContent = (j.dryRun ? "试运行 · " : "") + (j.remainSec) + " 秒后重启本体";
									fill.style.width = "100%";
									requestAnimationFrame(() => { fill.style.transition = "width " + (j.remainSec - 0.1) + "s linear"; fill.style.width = "0%"; });
									bar.style.display = "flex";
								} else if (bar.style.display !== "none") {
									bar.style.display = "none";
								}
							})
							.catch(() => {});
					};
					poll();
					const iv = setInterval(poll, 1000);
					return () => clearInterval(iv);
				});
				ctx.slots.inject("settings.section", () => ctx.slots.register({
					name: "settings.section",
					id: "xwide-thought-chain",
					order: 140,
					label: () => t("nav.label"),
					locale: NS,
					inject: () => ({ t })
				}, XwSettingsSection));
				console.log("[dsh-xwide-thought-chain] 客户端设置页已注册进 settings.section（id xwide-thought-chain）");
			} catch (e) {
				report({ action: "client-error", msg: String((e && e.stack) || (e && e.message) || e).slice(0, 400) });
				console.log("[dsh-xwide-thought-chain] 客户端设置页注册失败（不影响启动）：" + (e && e.message));
			}
		}

		// 「自学习」并进本页（用户 2026-11-09 原话「自学习 放入到思考链里」＋截图圈出导航里多出一行）：
		// 不新起导航行，就在本面板末尾加一组；读写走自学习插件自己的 HTTP 通道，两边共用盘上设置。
		function SlGroup() {
			const st = react.useState(null); const d = st[0], setD = st[1];
			const ms = react.useState(""); const msg = ms[0], setMsg = ms[1];
			const bs = react.useState(false); const busy = bs[0], setBusy = bs[1];
			const call = async (body) => { const r = await fetch("/api/selflearn/settings", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); if (!r.ok) throw new Error("HTTP " + r.status); return await r.json(); };
			const load = react.useCallback(async () => { try { setD(await call({ action: "get" })); } catch (e) { setMsg("自学习读数失败：" + String((e && e.message) || e) + "（插件没装载，或改动后没重启 DSH）"); } }, []);
			react.useEffect(() => { load(); }, [load]);
			const setMode = async (on) => {
				setBusy(true);
				try {
					const r = await call({ action: "set", key: "mode", value: on ? "auto" : "manual" });
					const txt = r.ok ? (on ? "已开：自动总结（每轮活读，当场生效）" : "已关：只记录，不注入任何东西") : ("写入失败：" + (r.text || ""));
					setMsg(txt);
					await load();
				} catch (e) { setMsg("写入失败：" + String((e && e.message) || e)); }
				setBusy(false);
			};
			const now = async () => {
				setBusy(true); setMsg("总结中…（扫这段时间的被否记录）");
				try { const r = await call({ action: "summary" }); setMsg(r.text || "已总结"); await load(); }
				catch (e) { setMsg("失败：" + String((e && e.message) || e)); }
				setBusy(false);
			};
			if (!d) return react.createElement("div", { className: "xw-group" }, react.createElement("div", { className: "xw-h3" }, "自学习"), react.createElement("div", { className: "xw-note" }, msg || "读取中…"));
			const cur = d.cur || {}, cards = d.cards || [];
			return react.createElement("div", { className: "xw-group" },
				react.createElement("div", { className: "xw-h3" }, "自学习"),
				react.createElement("label", { className: "xw-desc" },
					react.createElement("input", { type: "checkbox", checked: cur.mode !== "manual", disabled: busy, style: { marginRight: "6px", width: "20px", height: "20px", padding: "6px", boxSizing: "content-box", accentColor: "var(--dsw-alias-brand-primary,#7aaaff)", verticalAlign: "middle" }, onChange: (e) => setMode(e.target.checked) }),
					"自动总结：勾上＝我自动把被你否过的做法蒸成规矩，带进下一场新会话；不勾＝只记录、一个字都不注入。改这项当场生效，不用重启。"),
				react.createElement("div", { className: "xw-presets" },
					react.createElement("button", { className: "xw-preset on xw-tone-save", disabled: busy, onClick: now }, "立即总结")),
				// 用户 2026-11-09 19:48「在聊天里打一次『开始总结』和点里面这个按钮一样，这个上回说明里有」＝说明要写明两条路等价
				react.createElement("div", { className: "xw-desc" }, "点这个＝在聊天里打「开始总结」：两条路走同一个动作，都是现在就把这段时间被否的东西蒸成打法。"),
				react.createElement("div", { className: "xw-note" }, "现有打法 " + cards.length + " 条 · 同类被否满 " + (cur["learn.minCorrections"] !== undefined ? cur["learn.minCorrections"] : 2) + " 次自动升级 · 生效范围：勾＝当场，打法注入＝下一场新会话"),
				msg ? react.createElement("div", { className: "xw-note" }, msg) : null);
		}

		// 整页折叠（用户 2026-11-09 20:31「整个思维链里面的每一个块块都能做折叠…上面那两个按钮全打开。全折叠是指所有的整个的，因为现在整个页面太他妈长了」）
		// 做法＝不重构 JSX，挂载后给每个 .xw-group 的标题装上把手；状态存 localStorage（下次进页还在），React 重渲染后 MutationObserver 重新装。
		const XW_LS = "dsh-xwide-collapse-v1";
		let xwMo = null; // 自己写的 DOM 记录要丢掉，否则增强器把自己当变化重跑＝一闪一闪
		const xwRead = () => { try { return JSON.parse(localStorage.getItem(XW_LS) || "{}") || {}; } catch (e) { return {}; } };
		const xwWrite = (m) => { try { localStorage.setItem(XW_LS, JSON.stringify(m)); } catch (e) {} };
		// key 必须稳定：把手字符（▸/▾）会混进 textContent，第一次见到就把 key 钉进 dataset，之后只认 dataset
		const xwKey = (g, i) => {
			if (g.dataset.xwkey) return g.dataset.xwkey;
			const h = g.querySelector(".xw-h3");
			const t = h ? String(h.textContent || "").trim().replace(/^[▸▾]\s*/g, "").trim() : "";
			const k = t || ("组" + (i + 1));
			g.dataset.xwkey = k;
			return k;
		};
		const xwReport = (total, collapsed) => { try { fetch("/api/selflearn/settings", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "client-dom", dom: JSON.stringify({ phase: "collapse", groups: total, collapsed: collapsed, toolbar: typeof document !== "undefined" && !!document.querySelector(".xw-set > .xw-toolbar") }) }) }).catch(() => {}); } catch (e) {} };
		function xwEnhancePage() {
			if (typeof document === "undefined") return 0;
			const set = document.querySelector(".xw-set");
			if (!set) return 0;
			const groups = Array.from(set.children).filter((el) => el.classList && el.classList.contains("xw-group"));
			if (!groups.length) return 0;
			const st = xwRead();
			let collapsed = 0;
			groups.forEach((g, i) => {
				const key = xwKey(g, i);
				let fold = g.querySelector(":scope > .xw-h3.xw-fold");
				if (!fold) fold = g.querySelector(":scope > .xw-h3");
				if (!fold) { g.style.display = ""; return; }
				if (!fold.classList.contains("xw-fold")) {
					fold.classList.add("xw-fold");
					fold.setAttribute("role", "button");
					fold.setAttribute("tabindex", "0");
					// 把手交给 CSS ::before（只写 aria-expanded），不动文本节点——React 重渲染会把我塞进去的 span 清掉，清一次闪一次
					const flip = () => { const s2 = xwRead(); s2[key] = !s2[key]; xwWrite(s2); xwApply(); };
					fold.addEventListener("click", flip);
					fold.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); } });
				}
				const isCol = !!st[key];
				fold.setAttribute("aria-expanded", isCol ? "false" : "true");
				// （不再写把手字符：aria-expanded 驱动 CSS ::before）
				Array.from(g.children).forEach((ch) => { if (ch === fold) return; const want = isCol ? "none" : ""; if (ch.style.display !== want) ch.style.display = want; });
				if (isCol) collapsed++;
			});
			// 两颗按钮改由 React 那半渲染（XwToolbar）＝DOM 节点插进 React 容器会被清掉，清一次闪一次
			try { if (xwMo) xwMo.takeRecords(); } catch (e) {}
			return { total: groups.length, collapsed: collapsed, toolbar: !!set.querySelector(":scope > .xw-toolbar") };
		}
		function xwApply() { return xwEnhancePage(); }
		const xwSetAll = (toOpen) => {
			const s2 = xwRead();
			Array.from(document.querySelectorAll(".xw-set > .xw-group")).forEach((g, i) => { const k = xwKey(g, i); if (toOpen) delete s2[k]; else s2[k] = true; });
			xwWrite(s2);
			const r = xwEnhancePage();
			xwReport(r.total, r.collapsed);
		};
		// 页首两颗＝React 渲染（不是 DOM 插节点）：这样 React 重渲染不会把它们清掉，也就不会一闪一闪
		function XwToolbar() {
			return react.createElement("div", { className: "xw-toolbar" },
				react.createElement("button", { type: "button", className: "xw-ghost", onClick: () => xwSetAll(true) }, "全打开"),
				react.createElement("button", { type: "button", className: "xw-ghost", onClick: () => xwSetAll(false) }, "全折叠"));
		}
		function startXwCollapse() {
			if (typeof document === "undefined") return;
			let deb = 0, lastKey = "";
			const run = (report) => {
				const r = xwEnhancePage();
				if (!r || !r.total) return;
				const k = r.total + "/" + r.collapsed;
				if (report && k !== lastKey) { lastKey = k; xwReport(r.total, r.collapsed); }
			};
			setTimeout(() => run(true), 700);
			if (typeof MutationObserver === "function") {
				// 只听 childList（我写的是 style/文本＝attribute/characterData，不进回调），＋熔断：8 秒内超过 30 次就停表
				let hits = 0, win = Date.now();
				xwMo = new MutationObserver(() => {
					const now = Date.now();
					if (now - win > 8000) { win = now; hits = 0; }
					if (++hits > 30) { try { xwMo.disconnect(); } catch (e) {} return; }
					clearTimeout(deb); deb = setTimeout(() => run(false), 300);
				});
				xwMo.observe(document.documentElement, { childList: true, subtree: true });
			}
		}

		// 用户 2026-11-09 20:03 定案：「自学习 是 X-Wide 思考链 一部份」＋「这么长的一条能成折叠的组吗？然后有两个菜单加 全展开、全折叠」
		// → 完整面板整块搬进本页（5 组，点标题折叠；顶上两颗全展开/全折叠），读写走自学习插件自己的 HTTP 通道。
		function SlSection() {
			const st = react.useState(null); const data = st[0], setData = st[1];
			const ms = react.useState(""); const msg = ms[0], setMsg = ms[1];
			const bs = react.useState(false); const busy = bs[0], setBusy = bs[1];
			const os = react.useState({ g1: true, g2: true, g3: false, g4: false, g5: false }); const open = os[0], setOpen = os[1];
			const call = async (body) => { const r = await fetch("/api/selflearn/settings", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); if (!r.ok) throw new Error("HTTP " + r.status); return await r.json(); };
			const load = react.useCallback(async () => { try { setData(await call({ action: "get" })); } catch (e) { setMsg("自学习读数失败：" + String((e && e.message) || e) + "（插件没装载，或改动后没重启 DSH）"); } }, []);
			react.useEffect(() => {
				load();
				setTimeout(async () => {
					try {
						const root = document.querySelector(".sl-xwsec");
						if (!root) return;
						const box = root.querySelector('input[type=checkbox]');
						const r = box ? box.getBoundingClientRect() : null;
						await call({ action: "client-dom", dom: JSON.stringify({ phase: "panel", boxes: root.querySelectorAll('input[type=checkbox]').length, sliders: root.querySelectorAll('input[type=range]').length, boxH: r ? Math.round(r.height) : 0, boxVis: box ? box.offsetParent !== null : false, btn: !!root.querySelector("button") }) });
					} catch (e) {}
				}, 900);
			}, [load]);
			const onSet = async (key, value) => {
				setBusy(true);
				try { const r = await call({ action: "set", key, value }); setMsg(r.ok ? "已写入：" + key + " = " + value + "（当场生效）" : ("写入失败：" + (r.text || ""))); if (r.cur) setData((d) => ({ ...d, cur: r.cur })); }
				catch (e) { setMsg("写入失败：" + String((e && e.message) || e)); }
				setBusy(false);
			};
			const runNow = async () => {
				setBusy(true); setMsg("总结中…（扫这段时间的被否记录）");
				try { const r = await call({ action: "summary" }); setMsg(r.text || "已总结"); await load(); }
				catch (e) { setMsg("失败：" + String((e && e.message) || e)); }
				setBusy(false);
			};
			if (!data) return react.createElement("div", { className: "xw-group sl-xwsec" }, react.createElement("div", { className: "xw-h3" }, "自学习"), react.createElement("div", { className: "xw-note" }, msg || "读取中…"));
			const cur = data.cur || {}, items = data.items || [], cards = data.cards || [], tot = data.totals || {};
			const byKey = {}; for (const m of items) byKey[m.key] = m;
			const advKeys = ["enabled", "prompt.enabled", "rules.autoApply", "learn.minCorrections", "learn.stuckAfter", "record.scanWindow", "prompt.maxChars"];
			const autoOn = cur.mode !== "manual";
			const tog = (k) => setOpen((o) => ({ ...o, [k]: !o[k] }));
			// 视觉验收 P0：标题＝真 button＋固定把手槽（命中区 32px、Tab 可达、aria-expanded）
			const h3 = (k, label) => react.createElement("button", { type: "button", className: "xw-h3 xw-fold", "aria-expanded": open[k], title: open[k] ? "点击折叠" : "点击展开", onClick: () => tog(k), onKeyDown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tog(k); } } }, react.createElement("span", { className: "xw-caret" }, open[k] ? "▾" : "▸"), label);
			const all = (v) => setOpen({ g1: v, g2: v, g3: v, g4: v, g5: v });
			return react.createElement("div", { className: "xw-group sl-xwsec" },
				react.createElement("div", { className: "xw-h3" }, "自学习"),
				// 局部两颗「全展开/全折叠」已撤：页首 .xw-toolbar 那两颗（全打开／全折叠）管整页，不留两套同名控件
				react.createElement("div", null,
					h3("g1", "① 自动总结（主开关）"),
					open.g1 ? react.createElement("label", { className: "xw-desc", style: { marginTop: "8px" } },
						react.createElement("input", { type: "checkbox", checked: autoOn, disabled: busy, style: { marginRight: "6px", width: "20px", height: "20px", padding: "6px", boxSizing: "content-box", accentColor: "var(--dsw-alias-brand-primary,#7aaaff)", verticalAlign: "middle" }, onChange: (e) => onSet("mode", e.target.checked ? "auto" : "manual") }),
						"勾上＝我自动把被你否过的做法蒸成规矩，带进下一场新会话；不勾＝只记录、一个字都不注入。改这项当场生效，不用重启。") : null),
				react.createElement("div", { style: { marginTop: "16px" } },
					h3("g2", "② 立即总结"),
					open.g2 ? react.createElement(react.Fragment, null,
						react.createElement("div", { className: "xw-presets", style: { marginTop: "8px" } },
							react.createElement("button", { className: "xw-preset on primary", disabled: busy, onClick: runNow }, "立即总结")),
						react.createElement("div", { className: "xw-desc" }, "点这个＝在聊天里打「开始总结」：两条路走同一个动作，都是现在就把这段时间被否的东西蒸成打法。")) : null),
				react.createElement("div", { style: { marginTop: "16px" } },
					h3("g3", "③ 现有打法 " + cards.length + " 条（带进下一场新会话）"),
					open.g3 ? (cards.length
						? react.createElement("pre", { className: "xw-pre" }, cards.map((c) => "【" + c.label + " ×" + c.count + "】" + c.rule + "\n 来源：" + (c.source === "harvest" ? "手动收割" : c.source === "trigger" ? "你喊的总结" : "自动蒸") + " · 已注入 " + (c.injectCount || 0) + " 场 · 依据原话：" + (c.quote || "")).join("\n\n"))
						: react.createElement("div", { className: "xw-note" }, "还没有打法：同类被否满 " + (cur["learn.minCorrections"] !== undefined ? cur["learn.minCorrections"] : 2) + " 次会自动升级，点上面「立即总结」现在就能蒸。")) : null),
				react.createElement("div", { style: { marginTop: "16px" } },
					h3("g4", "④ 累计"),
					open.g4 ? react.createElement("div", { className: "xw-note" },
						"被否 " + (tot.corrections || 0) + " 次 · 空口完成 " + (tot.fakeDone || 0) + " 次 · 跨会话 " + (tot.sessions || 0) + " 个" + (data.latestStuck ? " · 最新卡点 " + data.latestStuck.label + " ×" + data.latestStuck.count : "")) : null),
				react.createElement("div", { style: { marginTop: "16px" } },
					h3("g5", "⑤ 高级设置（7 项）"),
					open.g5 ? advKeys.map((k) => {
						const m = byKey[k]; if (!m) return null;
						const val = cur[k];
						if (m.type === "boolean") return react.createElement("label", { key: k, className: "xw-desc", style: { display: "block", padding: "8px 0", borderBottom: "1px solid var(--dsw-alias-border-l1, rgba(255,255,255,.06))" } },
							react.createElement("input", { type: "checkbox", checked: val === true, disabled: busy, style: { marginRight: "8px", width: "20px", height: "20px", padding: "6px", boxSizing: "content-box", accentColor: "var(--dsw-alias-brand-primary,#7aaaff)", verticalAlign: "middle" }, onChange: (e) => onSet(k, e.target.checked) }),
							react.createElement("b", null, k), " — " + m.desc);
						if (m.type === "number" && m.min !== undefined) return react.createElement("div", { key: k, style: { padding: "8px 0", borderBottom: "1px solid var(--dsw-alias-border-l1, rgba(255,255,255,.06))" } },
							react.createElement("div", { style: { display: "flex", alignItems: "center", gap: "12px" } },
								react.createElement("b", { style: { minWidth: "170px" } }, k),
								react.createElement("input", { type: "range", min: m.min, max: m.max, step: 1, value: Number(val), disabled: busy, style: { flex: "1", height: "32px", background: "transparent", accentColor: "var(--dsw-alias-state-business-primary,#7aaaff)", cursor: "pointer" }, onChange: (e) => onSet(k, Number(e.target.value)) }),
								// 【滑杆＋填数】用户原话【改成滑杆 加填数 单位秒】：原来右边是只读文本「70 / 5-600」，只能拖不能敲。
react.createElement("input", {
									type: "number", min: m.min, max: m.max, step: 1, value: Number(val), disabled: busy,
									title: "可直接敲数字（" + m.min + "–" + m.max + (String(k).indexOf("Sec") >= 0 ? " 秒" : "") + "）",
									style: { width: "78px", height: "28px", padding: "0 6px", boxSizing: "border-box", borderRadius: "6px", border: "1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.16))", background: "var(--dsw-alias-bg-l1,rgba(127,127,127,.14))", color: "#eaeaea", fontSize: "13px" },
									onChange: (e) => { const n = Number(e.target.value); if (Number.isFinite(n)) onSet(k, Math.min(m.max, Math.max(m.min, n))); },
								}),
								react.createElement("span", { className: "xw-bubble" }, String(k).indexOf("Sec") >= 0 ? "秒（范围 " + m.min + "-" + m.max + "）" : m.min + "-" + m.max)),
							react.createElement("div", { className: "xw-desc" }, m.desc));
						return react.createElement("div", { key: k, className: "xw-desc" }, react.createElement("b", null, k), " — " + String(val));
					}) : null),
				msg ? react.createElement("div", { className: "xw-status" }, msg) : null,
				react.createElement("div", { className: "xw-note" }, "生效范围：勾和阈值＝当场生效（每轮活读盘上设置）；打法注入＝下一场新会话带上；插件代码改动＝要重启 DSH 才装载。"));
		}

		exports.apply = apply;
		// 依赖必须显式声明：真宿主实测抛 `Error: cannot get property "slots" without inject`
		// （v0.1.7 的 boot.log 第 22 行，堆栈来自 dsh-app://app/plugins/…/client.js）。
		// 样本 dsh-ui-tools 的客户端入口声明是 ["slots","modelDirectories","sessions","locale","workspaces"]（:129），
		// 本插件只用到 slots（注册槽）与 locale（文案），按需最小声明。
		exports.inject = ["slots", "locale"];
		return module.exports;
	}
});
