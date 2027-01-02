# Changelog

本项目的所有重要版本演进、客户端漂移适配、汉化扩充与跨平台架构加固均记录于此文件。

---

## [v6.5.3] - 2027-01-02

> **适用版本**：Antigravity **`2.43.1+` / `2.43.0+` / `2.42.0+` / `2.41.3+` / `2.40.x` / Insiders** 及 `2.39.0+` ~ `2.34.0+`（macOS × Windows 11 × Linux · 合并社区 PR [#113](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/113) `@ghang` 与 PR [#115](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/115) `@lris-xxx`：修复对话页 `/c/...` 嵌套模型胶囊漏翻与冷启动缺少编排器三原色图标，补齐原生中文模型选择器悬浮提示气泡汉化与动态模型描述规则，并完成胶囊原生间距对齐与顶层浮层安全边界加固）

### Fixed (Conversation-Page Orchestrator Pill, Cold-Boot Icon & Model Hover Tooltips)
- **修复对话页（`/c/...`）底部模型胶囊漏翻与冷启动缺少编排器三原色图标**（PR [#113](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/113) by `@ghang`，中英双仓共享 `src/runtime/03-host-guards.js` + 中文仓 `src/runtime/07-i18n-engine.js`）：
  - **根因**：Antigravity `2.43.1` 在具体聊天会话页（`/c/...`）将底部输入框与模型选择按钮（`[data-testid="model-selector-trigger"]`）嵌套于 `[data-testid="conversation-view"]` 内，导致旧版隔离墙将底部胶囊一并跳过；同时冷启动默认选中 `Orchestrator` 且尚未采样兄弟模型图标时，因 `cachedTriggerBrandSpec` 为空未渲染三原色图标。
  - **修复与合入微调**：拆分 `TARGETED_POLISH_CONTENT_ANC_SEL` / `ORCH_CONTENT_ANC_SEL`，仅对叶子按钮 `[data-testid="model-selector-trigger"]` 精准放行（聊天流式正文区继续保持 0 监听 0 回调）；新增 `DEFAULT_TRIGGER_ORCH_SPEC`（`14×14`）冷启动兜底与 `popstate` 路由切换监听成对清理；合入时为底部胶囊前置图标补齐 `data-icon=""` 属性，激活官方原生 `[&:has(>[data-icon]:first-child)]:pl-1.5` 紧凑圆角左边距，与 `Gemini` / `Claude` 视觉留白 1:1 齐平。
- **补齐原生简体中文下模型选择器悬浮提示气泡（Tooltip）汉化与 `Hydrogen`/动态模型描述规则**（PR [#115](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/115) by `@lris-xxx`，`src/i18n/base-zh-CN.json` + `src/runtime/07-i18n-engine.js`）：
  - **新增词条与动态规则**：词典扩充至 `4,647` 条（新增 `"The precursor to Helium for speed and efficiency"` → `"Helium 的前代高速高效模型"`），并在 `dictLookup()` 之后新增两条全英文锚定动态句式规则（`RE_PRECURSOR_MODEL_SPEED` / `RE_USE_MODEL_FOR_BETTER`），完整保留 `user/i18n.override.json` 自定义词典与英文锁最高优先级。
  - **悬浮浮层定点观察与安全边界收紧**：扩展 `TARGETED_POLISH_PORTAL_SEL` 覆盖 `[role="tooltip"]` / `[data-slot="tooltip-content"]` / `[data-slot="tooltip-popup"]` / `[data-slot="tooltip-positioner"]` 及 `[data-floating-ui-portal]` / `[data-base-ui-portal]` 浮层，并新增限定于模型菜单域的 `pointerover` 成对监听；合入时将直接挂载于 `document.body` 下的裸浮层判定收紧为必须具备真实浮动定位或 Tooltip 属性信号，并显式排除 `role="status"` / `alert` / `aria-live` 通知条与插件自有气泡，避免误伤其他顶层浮层。

---

## [v6.5.2] - 2026-12-30

> **适用版本**：Antigravity **`2.43.1+` / `2.43.0+` / `2.42.0+` / `2.41.3+` / `2.40.x` / Insiders** 及 `2.39.0+` ~ `2.34.0+`（macOS × Windows 11 × Linux · 修复 `v6.5.1` 中模型选择菜单 `Orchestrator / 编排器` 三原色图标因跳过 Antigravity 原生 `14×14` 空占位 `<span>` 导致的整体右移错位回归，实机验收 `0.0px` 像素级齐平）

### Fixed (Orchestrator Icon Native Spacer Reuse & 0.0px Alignment)
- **修复 `Orchestrator / 编排器` 模型行图标与文字整体向右错位一格的回归问题**（中英双仓共享 · `src/runtime/03-host-guards.js`）：
  - **根因**：Antigravity `2.43.1` 客户端在 `Gemini` / `Claude` 模型行直接裸放 `<img data-testid="model-selector-icon">`（无外层专用槽，`peerSpec.hasDedicatedSlot === false`），而在 `Orchestrator`（含子菜单行及独立 `Orchestrator (Neon)/(Carbon)` 叶子行）标题前保留了一个等尺寸空占位 `<span class="inline-block shrink-0" style="width: 14px; height: 14px;"></span>`。`v6.5.1` 收紧形态 A 空槽复用条件时强制要求 `hasDedicatedSlot === true`，导致跳过该原生空占位并在其后额外插入补丁 `<img>`，使图标落到原本文字对齐列、文字再右移 `20px`。
  - **修复与防误塞加固**：在 `extractBrandIconSpecFromPeer` 同步记录兄弟品牌图标在 LCA 容器中的子索引 `iconBranchIndex` 与行内尺寸兜底，新增 `readIconBoxPx` 与 `isNativeIconPlaceholderSlot`——当兄弟行为裸图标时，精准识别位于同一槽位索引、无 `data-state` / `indicator` / `check` / `radio` 语义且尺寸匹配（`10–32px` 近似正方形、与兄弟图标差值 `≤ 4px`）的原生空占位 `<span>` 并原地填入三原色矢量图标，同时通过槽位索引校验与非图标细占位过滤彻底杜绝误塞左侧 radio 对勾槽；热重载与卸载 100% 原样还原原生行内尺寸且零残留，并补齐真机 `2.43.1` DOM 与对抗负例回归测试。

---

## [v6.5.1] - 2026-12-29

> **适用版本**：Antigravity **`2.43.1+` / `2.43.0+` / `2.42.0+` / `2.41.3+` / `2.40.x` / Insiders** 及 `2.39.0+` ~ `2.34.0+`（macOS × Windows 11 × Linux · Windows 非 ASCII/中文路径「在浏览器中打开」Unicode 修复 [Fixes #112]、原生简体中文下模型选择器 `Orchestrator` 与用量限额 `Weekly limit` / `5h limit` 定点微创汉化兜底 [Fixes #111]、模型菜单 `Orchestrator` 官方三原色纯矢量图标像素级补齐，经 Claude Opus 5.5 High 独立对抗审计加固与实机验收闭环）

### Fixed & Enhanced (Win32 Unicode Browser Launch, Native-Zh Targeted Micro-Polish & Orchestrator 3-Color Vector Icon)
- **Windows 本地含中文等非 ASCII 路径右键「在浏览器中打开」静默失效修复**（Fixes [#112](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/112) by `@dafeiyu201008` · 中英双仓 `core/daemon.mjs`）：
  - **根治 `url.dll` ANSI 解码乱码**：淘汰对非 ASCII `file:///` 百分号编码按本地 ANSI 代码页（如 ACP 936）错误解码的旧式 `rundll32.exe url.dll,FileProtocolHandler` 调用；对含中文/日韩文/特殊符号路径改用子进程私有环境变量 `$env:__AG_OPEN_TARGET` 配合 Windows PowerShell 原生 Unicode `Invoke-Item -LiteralPath`（彻底免疫方括号 `[]` 通配符展开与元字符注入，剥离 `\\?\` 长路径前缀，配备 `15s` 超时保护且不带 `-ExecutionPolicy Bypass` 避免企业 EDR 误报），同时为纯 ASCII 英文路径保留 `rundll32.exe` 零冷启动延迟快路径及预览扩展名白名单（`.html`/`.htm`/`.pdf`/`.svg`）二次校验。
- **原生简体中文下的模型菜单 `Orchestrator` 与用量限额 `Weekly limit` / `5h limit` 定点微创汉化兜底**（Fixes [#111](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/111) by `@GuyunLuke` · `src/runtime/00-bootstrap.js` / `07-i18n-engine.js` / `src/i18n/base-zh-CN.json`）：
  - **窄域白名单微创叠加（主聊天区严格 0 观察回调开销）**：针对宿主在原生简体中文下未接入 `chrome.i18n.getMessage` 的硬编码模型名与后端动态下发配额桶标签，在保持全局 DOM 扫描休眠（冷启动 `#root` 与编辑器补全框双向祖先/子孙硬隔离，流式输出 `0` 回调开销）的前提下，仅对模型选择器（底部触发胶囊 + 弹出菜单）与用量配额区（`[data-testid="models-quota-section"]` 及菜单浮层）执行微任务零闪烁汉化——自动将 `Orchestrator` → `编排器`、`Gemini Models` → `Gemini 模型`、`Claude and GPT models` → `Claude 与 GPT 模型`、`Weekly limit(s)` → `每周限额`、`5h limit` → `5 小时限额` 全部补齐（词库扩充至 `4,646` 条零大小写冲突），并完整支持 `user/i18n.override.json` 个人词典覆盖；
  - **严格遵循「自定义汉化优化」开关边界**：开启「自定义汉化优化」时实时汉化；关闭开关时观察器立即停用并将已挂载的模型菜单与用量卡片毫秒级无损还原为 Google 官方原貌（不干涉官方原生是否翻译），同时彻底清除 `data-ag-model-key` 内部标记杜绝胶囊切换模型残留。
- **模型选择菜单 `Orchestrator` 官方三原色纯矢量图标像素级对齐补齐**（中英双仓共享 · `src/runtime/03-host-guards.js`）：
  - **1:1 纯矢量复刻与自适应同层对齐**：内置 `1.1 KB` 纯矢量 SVG 复刻官网 `orchestrator.svg` 三原色三圆交叠图标（顶部 Google/Gemini 四色柔光球 + `#D97757` Claude 陶土橙月牙 + `#10A37F` GPT 翠绿月牙），校准紧凑视口（`viewBox="1.5 1.35 21 21"`）与 `display: block` 消除行高基线下沉偏移，通过 `getComputedStyle`（免疫弹出菜单 `scale` 入场动画缩水）与 LCA 最近公共祖先同层定位，1:1 匹配相邻 `Gemini` / `Claude` 模型图标的精确布局尺寸与槽位；若未来客户端原生渲染了 `Orchestrator` 图标则自动退让零重影，热升级与卸载 100% 零 DOM 残留。

---

## [v6.5.0] - 2026-12-26

> **适用版本**：Antigravity **`2.43.1+` / `2.43.0+` / `2.42.0+` / `2.41.3+` / `2.40.x` / Insiders** 及 `2.39.0+` ~ `2.34.0+`（macOS × Windows 11 × Linux · 官方多语言菜单零误解单开关融合、「自定义汉化优化」与三模式 Vibe Coding 自定义词库槽 [Fixes #110]，以及按需自动浮现的 `user/themes/` L2 第三方/自定义子主题扩展槽 [Fixes #102]，经 Claude Opus 5.5 High 多轮对抗审计与实机 UI 闭环验证）

### Added, Changed & Hardened (Single Language Switch Harmony, 3-Mode Custom Dictionary Slot & L2 `user/themes/` Sub-Theme Slot)
- **单一语言总开关与「自定义汉化优化」三模式 Vibe Coding 自定义词库槽**（Fixes [#110](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/110) by `@GuyunLuke` · `core/daemon.mjs` / `src/runtime/00-bootstrap.js` / `05-settings-switcher.js` / `07-i18n-engine.js` / `scripts/sync-official-i18n.mjs`）：
  - **顶部单一语言总开关零冲突**：检测到客户端已开启官方顶部 `#appearance-language` 语言菜单（Cohort A，通过跨版本持久锁 `ag-official-lang-ui` 记忆）时，自动隐藏补丁原有的 `[ EN | 中文 ]` 行，全界面仅保留顶部唯一语言总开关——官方选 `English` 即 100% 纯净英文绝不误留中文；仅在尚未下发官方语言菜单的灰度账号（Cohort B）保留兜底 `[ EN | 中文 ]` 切换；同步 `2.43.1` 新增词条至 `4,639` 条（零大小写冲突）；
  - **「自定义汉化优化」内存级 `chrome.i18n` 精校叠加（默认开启）**：在简体中文状态下通过 `window.chrome.i18n.getMessage` 与 `/i18n/zh-CN.json`（`7,577` 条）内存目录映射叠加船板精校术语（单次 `.then()` 订阅门闩杜绝冷启动微任务风暴、静态词条不驱逐账本 + 动态 LRU 双层防爆、占位符缺失自动回退防吞变量），关闭开关即可免重启秒回 Google 官方原生中文译文；
  - **三模式 Vibe Coding 自定义词库槽（`user/i18n.override.json` & `user/i18n/*.json`）**：外观页提供 **`[编辑词库 ↗]`** 一键打开带 AI 改词引导模板的个人词库，采用四层洋葱优先级（官方 `zh-CN` → 船板词库 → `user/i18n/*.json` 独立词包 → `user/i18n.override.json`），支持 **① `terms` 单趟全局词汇微调**（智能处理中英边界空格）、**② `byZh` 按当前界面任意中文句子直接替换**（同时命中船板译文与官方原译）、**③ `byEn` / 扁平英文键精准增补**，配备 JSON 语法错误 LKG 保活徽标、0 字节双拍确认与 `WeakMap` 文本/属性双向 100% 实时热还原。
- **L2 第三方与自定义子主题扩展槽（`user/themes/*.jsonc` + 同名 `.css` 零残留装卸与按需浮现单选栏）**（Fixes [#102](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/102) by `@GuyunLuke` · `core/daemon.mjs` / `src/runtime/01-theme-bridge.js` / `02-stylesheets.js` / `04-preset-state.js` / `05-settings-switcher.js` / `09-user-hooks.js` / `src/styles/03-settings-widgets.css`）：
  - **100% 兼容官方 `/theme` JSONC 与 3→18 色全栈自动推导**：启动自动在 `user/themes/` 生成 `_template.jsonc` 模板（下划线开头文件默认忽略不占界面）；用户或社区主题仅需提供 `background`、`foreground`、`primary` 3 个核心色，即可数学自动推导全部 18 项空间阴影种子、火漆输入框、左下角配额卡、Win32 标题栏、Swarm 子帧及 `Token 统计` Sidecar 实时联动配色，并支持 `x_chuanban` 双语名称与衬线/无衬线排版声明（同一份文件可同时用于官方 `/theme` 与船板高级主题双生态）；
  - **同名 `<id>.css` 零残留装卸与双重安全沙盒**：可选伴生 `user/themes/<id>.css` 严格锁定于 `<head>` 中 `theme.css` 之后、`user/custom.css` 之前，仅在该主题激活时挂载，切回其他主题或 `A 原版配色` 时 100% 零残留卸载；守护进程与前端 Chromium CSSOM `sheet.cssRules` 双重剥离远程 `@import`、外链 `url()` 与 `image-set()`，壁纸资源强制 `realpathSync` 目录囚笼、无脚本 SVG 校验与 SHA-256 热更新摘要，内置 41 项保留别名与原型键防碰撞及 LKG 容错保活；
  - **默认零打扰隐身、放入配置即 `<1s` 免刷新浮现单选栏**：当 `user/themes/` 无用户主题文件时外观设置保持 0 新增行清爽界面；一旦放入自定义皮肤文件，无需刷新即在顶排 7 格下方自动浮现 **「自定义主题」** 单一下拉框与 **`[主题目录 ↗]`** 按钮（激活自定义皮肤时顶排 7 格自动全灭零误导，支持跨极性一键深浅翻转、跟随系统日夜配对及双路径一键切回船板主主题），并向 `user/custom.js` 开放 `ctx.userThemes`、`ctx.activeTheme`、`ctx.setLightPreset` 与 `ctx.setDarkPreset`。

---

## [v6.4.0] - 2026-12-24

> **适用版本**：Antigravity **`2.43.0+` / `2.42.0+` / `2.41.3+` / `2.40.x` / Insiders** 及 `2.39.0+` ~ `2.34.0+`（macOS × Windows 11 × Linux · 官方原生 `chrome.i18n` 汉化与「高级主题 × 官方基础主题」双层架构下的 `v6.4` 稳定里程碑版：新增社区插件轻量元数据登记与受控 GitHub Release 只读更新检查/提醒能力 [Fixes #101]，并完成 Opus 5.5 High 对抗式代码审查与双端稳定性加固）

### Added & Hardened (Official Native `chrome.i18n` Era Stable Milestone & Community Plugin Read-Only Update Check)
- **新增社区插件轻量元数据登记与受控只读更新检查/提醒能力（Fixes [#101](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/101) by `@GuyunLuke` · `core/daemon.mjs` / `install.mjs` / `src/runtime/00-bootstrap.js` / `04-preset-state.js` / `05-settings-switcher.js` / `07-i18n-engine.js` / `09-user-hooks.js` / `src/styles/03-settings-widgets.css`）**：
  - **严格安全边界与未装插件真零开销**：以 `user/plugins.json` 为唯一显式登记真值源，无该文件时冷启动与稳态 `0` 目录扫描、`0` 缓存落盘与 `0` 网络请求；有登记时仅允许严格的 GitHub `<owner>/<repo>` 白名单（拒绝任意第三方域名、非空端口/账密、路径穿越、原型污染键及主仓自引用，独立严格行首行尾 SemVer 校验，单行 `updateHint` 严格拦截全部 C0/C1 控制字符、ANSI 转义、零宽字符与 Bidi 双向覆盖符并在 UI 代码框中明文可见展示防盲复制），仅只读请求 `https://github.com/<owner>/<repo>/releases/latest` 的 `302 Location` 标签（兼容带 `v`、无 `v` 及 `<id>-vX.Y.Z` 前缀 SemVer Tag 与尚无 Release 仓库，HTTP 404/429 精准分流不重复请求，零 GitHub REST API 配额消耗、绝不自动下载或执行外部代码）；
  - **守护进程低频串行代查、防竞态合并与 CLI 保形原子登记**：支持新登记 `1.5s` 防抖自动首查、跟随外观页手动点击「检查更新」或 `24h` 低频周期串行检查（写盘前临界区实时合并 `dismissedVersion` 消除后台检查期间忽略状态丢失竞态，且插件检查期间不阻塞主补丁自身一键热升级；支持 `modules.pluginUpdateCheck: false` 独立关闭）；`install.mjs` 新增 `register-plugin` / `unregister-plugin` 原子 CLI 子命令（完整保留对象/数组/`{plugins}` 外壳与 `_comment` 元键，遇语法损坏 JSON 严格报错拒写绝不误删，兼容 UTF-8 BOM）及同源 `doctor` `update.communityPlugins` 诊断段；
  - **外观设置页克制提醒与深冻结 `ctx.pluginUpdates` 钩子**：仅当存在未忽略新版时在外观版本行下方展开 `[data-ag-plugin-update-row="1"]` 只读更新卡片并点亮侧栏 `Appearance` 提示红点（支持按插件独立隔离复制反馈、安全锁死域名的发布页跳转与逐项忽略/恢复；全部最新时自动收拢为单句状态摘要，零多余高度膨胀），同时向 `user/custom.js` 暴露深冻结只读快照 `ctx.pluginUpdates` 与 `ctx.onPluginUpdatesChange(fn)` 微任务订阅。

---

## [v6.3.21] - 2026-12-23

> **适用版本**：Antigravity **`2.43.0+` / `2.42.0+` / `2.41.3+` / `2.40.x` / Insiders** 及 `2.39.0+` ~ `2.34.0+`（macOS × Windows 11 × Linux · 全面适配 Antigravity `2.43.0`：确立「船板高级主题 × 官方基础主题 (`/theme`)」双层解耦架构并自动清理旧宿主主题插件残留、打通官方原生 `chrome.i18n` `agy.locale` 零闪烁中英桥接与 DOM 汉化观察器智能休眠、修复侧栏配额卡跳转至新拆分的 `Settings > Agent > Usage` 页并在其底部嵌入「本地 Token 深度统计大盘 ↗」快捷卡片、扩充 `2.43.0` 新增词条至 `4,613` 条）

### Added, Changed & Fixed (Antigravity `2.43.0` Compatibility, Two-Tier Theme Architecture & Native `chrome.i18n` Bridge)
- **「船板高级主题 × 官方基础主题 (`/theme`)」双层彻底解耦架构（`src/runtime/01-theme-bridge.js` / `05-settings-switcher.js` / `src/styles/01-typography-and-surfaces.css` / `03-settings-widgets.css` / `install.mjs`）**：
  - **开关与菜单分层纯净**：将 `chuanban-antigravity-themes` 移入 `RETIRED_OFFICIAL_PLUGINS`，升级/安装时自动清理 `~/.gemini/config/plugins/chuanban-antigravity-themes` 并平滑归位残留的 `Chuanban ·` 官方预设键，使官方 `Settings > Appearance > Preset` 下拉菜单**仅展示官方内置 15 套基础主题与用户通过 `/theme` 创建的自定义壁纸主题**；船板 6 套高级主题（含衬线排版、6 级凹陷空间层次、单层 `2px` 火漆输入框）专走顶栏 7 格胶囊全栈引擎。
  - **界面双层说明与防呆自动切「Antigravity 基础主题」**：在顶栏标注 `高级主题` / `Antigravity 基础主题` 双态徽标与分层说明，在下方官方 `Light/Dark Theme` 区域挂载 `官方基础主题` 状态引导栏；当用户在设置页主动改动官方 `Preset` 或三色取色器时，自动将顶栏切至 `A`（`Antigravity 基础主题`）使其即刻生效；高级主题激活期间通过 CSS 自动隔离隐藏非船板的官方基础壁纸防串色，并对齐 `2.43.0` `title-menu-bar` `--menu-border` 令牌及 CSV 表格预览器（`[data-testid="csv-scroll-viewport"]` / `[data-testid="csv-file-viewer"]`）免误翻与右键透传保护。
- **官方原生 `chrome.i18n` (`7,577` 条内置 `zh-CN`) 零闪烁桥接与 DOM 观察器智能挂起（`src/runtime/00-bootstrap.js` / `05-settings-switcher.js` / `07-i18n-engine.js`）**：
  - 点击外观框 `[ EN | 中文 ]` 时，若宿主具备 `2.43.0+` 官方 `chrome.i18n` 与 `nativeStorage`，直接联动写入 `agy.locale` 驱动官方原生多语言引擎零闪烁切换；当宿主处于原生非英语（如 `<html lang="zh-CN">`）时，自动挂起补丁全页 DOM `TreeWalker` 与 `MutationObserver`（**零扫描 CPU 开销**），并通过 `<html lang>` 属性监听与官方 `#appearance-language` 下拉框保持双向实时同步；对未开启 `enable-i18n` 的宿主无缝回退 `4,613` 条 `core/i18n.json` 兜底词库。
- **配额卡重路由至 `2.43.0` 新 `Usage` 页并嵌入「本地 Token 深度统计大盘 ↗」入口卡片（`src/runtime/08b-sidebar-quota.js` / `05-settings-switcher.js`）**：
  - 适配 `2.43.0` 将 `Models & Usage` 拆分为 `Models` 与 `Usage` 的变更，侧栏配额详卡底部按钮自适应升级为 `用量与配额`（`Usage`）并优先导航至 `settings-nav-item-Usage`（向下兼容旧版 `Models`），同时修复详卡 `Token 统计` 按钮与 `__ag_open_token_analytics_sidecar` 的联动并在官方 `Usage` 页底部挂载原生风格「本地 Token 深度统计大盘 ↗」快捷卡片。

---

## [v6.3.20] - 2026-12-22

> **适用版本**：Antigravity **`2.42.0+` / `2.41.3+` / `2.40.x` / Insiders** 及 `2.39.0+` / `2.38.0+` / `2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+`（`minInsidersBuild: 20261101000000`，macOS × Windows 11 × Linux · 根治 Windows 外部编辑器隐藏窗口常驻后台 [#106 / PR #107]、修复 `2.42.0` 斜杠菜单长描述 Skill 鼠标单点失效并摘除常驻观察器 [#108]、补齐 Windows 右侧内置 xterm 终端字体美化与双层 `rAF` PTY 行列同步 [#104]，以及修正 Windows 输入框等宽字体回退错序 [#105]）

### Fixed & Hardened (Windows External Editor Detached Launch, `2.42.0` Slash Menu Click Reliability & Built-in Terminal Typography)
- **修复 Windows 外部编辑器桥接冷启动隐藏窗口常驻后台并升级为 `spawn` 脱离进程启动（Fixes [#106](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/106) by `@WangziQAQ`, Integrates & Hardens [PR #107](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/107) by `@BalderSKY` · `core/daemon.mjs`）**：
  - 将 `launchSafeFileInDetectedEditor()` 由 `execFile(..., { windowsHide: true })` 升级为 `spawn(..., { env: cleanEnv, detached: true, stdio: 'ignore', windowsHide: false })` + `child.once('error', ...)` + `child.unref()`（Win32 入口显式门禁 `.exe` 规避 Node 22+ `CVE-2024-27980` 同步 `EINVAL`），彻底解决 VS Code 等单实例 Electron 编辑器首次冷启动被 `SW_HIDE` 隐藏、后续双击 `.md` 关联文件“无反应”的缺陷，同时消除 `execFile` 1 MB `maxBuffer` 误杀长驻 IDE 及守护进程重启连带杀进程隐患。
- **修复 Antigravity `2.42.0` 开启非原版皮肤后斜杠菜单长描述 Skill 项鼠标单点失效，并摘除聚焦输入框观察器与 Fiber 遍历（Fixes [#108](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/108) by `@minhao4068-art` · `src/styles/02-composer-and-perf.css` / `src/runtime/02-stylesheets.js` / `00-bootstrap.js`）**：
  - 移除 `02-composer-and-perf.css` 中改变 `[role="option"]` 行高的多行折行样式，恢复宿主原生单行几何高度，确保长描述 Skill 鼠标单点 100% 一次落框；
  - 摘除 `02-stylesheets.js` 中常驻聚焦输入框的 `menuObserver` 与 `__reactFiber$` 遍历，改用零布局侵入的 `mouseover` 事件委托为无原生 hoverCard（跳过 `[data-hover-option-key]`）的超宽截断描述按需动态设置/刷新原生 `title` 提示，并在切换 `A 原版配色 (native)` 或卸载时自动清零。
- **补齐内置 xterm 终端字体美化与双层 `rAF` PTY 行列同步，根治 Windows 右侧终端回退中易宋体（Fixes [#104](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/104) by `@necan` · `src/styles/01-typography-and-surfaces.css` / `src/runtime/02-stylesheets.js`）**：
  - 针对宿主创建 xterm DOM 渲染器实例时未传 `fontFamily`（默认 `courier-new` 在 Windows 上中文回落宋体）的机制，补充 `--terminal-font-family` / `--vscode-editor-font-family`、受 `[data-ag-xterm-font="1"]` 门控的 `.xterm-rows` 样式（未命中实例时绝不强盖避免光标错位）及零开销 `@keyframes ag-xterm-probe` 挂载哨兵；
  - 运行时通过 `WeakMap` 零泄漏同步 `term.options.fontFamily`，并以 `calc(100% - 1px)` + 双层 `requestAnimationFrame`（跨过 HTML §8.1.7.3 同帧 step 14 `ResizeObserver` 采样点）驱动宿主 `useAutoResize` 即时重算 `cols × rows` 与 PTY 窗口尺寸，切换 `native` 或卸载时精确还原。
- **修复 Windows 输入框与占位提示字体栈回退错序（Addresses [#105](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/105) by `@necan` · `src/styles/01-typography-and-surfaces.css`）**：
  - 在保留输入框等宽排版基线的前提下，将 Windows 输入框字体栈修正为 `'Sarasa Mono Slab SC', 'Anthropic Mono', 'Anthropic Mono Web', 'Cascadia Mono', Consolas, 'Microsoft YaHei UI', 'Microsoft YaHei', ui-monospace, monospace !important`，防止未安装更纱黑体时中文被 `ui-monospace` 截胡回落至中易宋体。

---

## [v6.3.19] - 2026-12-19

> **适用版本**：Antigravity **`2.42.0+` / `2.41.3+` / `2.40.x` / Insiders** 及 `2.39.0+` / `2.38.0+` / `2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+`（`minInsidersBuild: 20261101000000`，macOS × Windows 11 × Linux · 完成 Antigravity `2.42.0` 与 `2.41.3` 双端漂移合流：适配 Electron `nativeStorage` 高对比度与主题礼让镜像、重构设置侧栏分组防误翻守卫与 `4,583` 条术语合规词库、收录 `Gemini Helium` `1556`/`1557` 并统一归并 `2.42.0` 模型显示名、补齐深浅双态 `.agy-sidebar-raised`/`--glass-highlight` 表面令牌及 Windows 零 WMI PEB 进程命令行回退）

### Fixed, Added & Hardened (Antigravity `2.42.0` & `2.41.3` Dual-Platform Drift Closure)
- **适配 `2.41.3+ / 2.42.0` 宿主 Electron `window.nativeStorage` 存储迁移与深浅双态表面令牌（`src/runtime/01-theme-bridge.js` / `00-bootstrap.js` / `src/styles/01-typography-and-surfaces.css` / `02-composer-and-perf.css` / `install.mjs`）**：
  - **6 键 `nativeStorage` 实时镜像与高对比度恢复（`D1`）**：针对桌面端 `jetski.contrast`、`jetski.pluginThemePresetCache.v1`、`theme-preset-light/dark`、`theme-mode`、`jetski.typeface` 迁入 `app_storage.json` 且移除 `body[data-agy-contrast="strong"]` 的架构变更，新增 `getItems()` + `onChanged()` 轻量镜像（支持热重载自动解绑），高对比度下自动同步 `html[data-ag-contrast="strong"]` 并退去主画布/右栏内凹阴影高光；
  - **深浅双态 `--glass-highlight`、`.agy-sidebar-raised` 与编辑器选区令牌合入内核（`D2`）**：消除浅色暖纸皮肤下冷白顶边高光与冷蓝代码选区渗漏，同时为暖纸深色/幽林深色/深海石青补齐暗色 `.agy-sidebar-raised(:hover)` 边框与高光令牌；
  - **官方主题插件灰度门控只读诊断（`D3`）**：保持宿主 `enable-plugin-themes` 云端灰度开关原样不越权改写，在 `install.mjs doctor` 中新增四态 `officialPlugins.themeDelivery` 状态说明；并将季节飘雪画布 `[data-testid="holiday-snow-overlay"]` 纳入 PDF 哨兵白名单（`D6`）。
- **适配 `2.42.0` 新版系统设置侧栏架构、修复用户同名工作区防误翻并扩充词典至 `4,583` 条（`src/runtime/07-i18n-engine.js` / `00-bootstrap.js` / `core/daemon.mjs` / `src/i18n/base-zh-CN.json`）**：
  - **上下文精准消歧与分组结构防误翻守卫（`242-1` / `242-2`）**：设置侧栏分组 `<h2>` 精准渲染 `偏好设置 / Agent / 系统`，顶层 `Voice` 导航与主标题渲染为 `语音设置`（保留内部「音色」与外观「跟随系统」）；基于 `2.42.0` 真实 DOM 分组头（`Workspaces / 工作区`、`Projects / 项目管理`）识别用户工作区与项目导航项，即便项目真名为 `Browser` / `Voice` / `Models` 亦 100% 不误翻，且不阻塞未来官方新增内置设置页；
  - **新增 25 项 `2.41.3 / 2.42.0` 用户数据 `excludeI18n` 选择器与 `daemon.mjs` 自动迁移（`242-3` & `M-New-2`）**：覆盖远程配对码/设备行、自定义 MCP 名称/URL/Client ID/Secret、应用策略路径/签名、上传文件信息、输入框附加/压缩目录、权限目录参数与外部链接确认 URI；
  - **扩充 98 条 macOS & Windows `2.42.0` 高频 UI 词条并全量对齐 6 条全局术语铁律（`242-4` & `M-New-1/3`）**：补齐 `多 Agent`、`工作区文件夹 / 项目文件夹`、macOS 终端沙盒、访达、Computer Use、原生音频听写、远程控制与自定义 MCP 文案，并清洗全库 `Agent / 子 Agent / 沙盒 / Worktree / Hooks` 规范译名（`4,583` 条零大小写碰撞）。
- **Token 统计 Sidecar 收录 `Gemini Helium`（`1556` High / `1557` Medium）并统一归并 `2.42.0` 去 `"4"` 模型标签（`plugins/chuanban-token-analytics/sidecars/token_analytics/sqlite_reader.mjs`）**：
  - 实机补齐 Protobuf `enumId: 1556`（`Gemini Helium (High)`）、`1557`（`Gemini Helium (Medium)`）、`gemini-4-neon-control` 及历史漏录 `1403`/`1427`/`1537`，对齐 Helium 官方费率（`$1.50 / $0.075 / $7.50` 每百万 Token）；
  - 将 `2.42.0` 新版不带 `4` 的 `Gemini Carbon / Neon / Hydrogen / Argon` 标签与历史 `Gemini 4 ...` 自动归一化为同一模型行（`SIDECAR_TA_CACHE_REV = 3`），同时兼容 `Orchestrator` 标签提取与双向 `tokenPricing` 自定义单价匹配。
- **Windows 零 WMI PEB 命令行读取、CLI 多编码解码、缩放快捷键去重与热升级全局 `SKILL.md` 同步（`W1` / `W2` / `W3` / `M1`）**：
  - 在 `install.mjs` 与 `core/daemon.mjs` 共享块新增 `buildWin32PebCmdHelperPs()`，在 WMI `0x800700a4` 故障时直读进程 PEB 命令行保障 M2 冷启动接力与 `doctor` 准确识别；补齐 `decodeWin32CliBuffer()` UTF-16LE/UTF-8/GB18030 解码、Windows `Ctrl+=/Ctrl+-/Ctrl+0` `60ms` 防双倍缩放窗口，以及非沙盒 `install`/`upgrade` 自动同步全局已注册 `SKILL.md`。

---

## [v6.3.18] - 2026-12-18

> **适用版本**：Antigravity **`2.41.3+` / `2.40.x` / Insiders** 及 `2.39.0+` / `2.38.0+` / `2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+`（`minInsidersBuild: 20261101000000`，macOS × Windows 11 × Linux · 合入 PR #99 根治 Windows 低置信度缓存锁死旧版版本号并闭环 Issue #103，新增 `ctx.injectStyle` 与 `ctx.onAppearanceBoxReady` 修复 Issue #100 并收敛 Issue #102 观察器开销，同步完成 Antigravity `2.41.3` 漂移核验与词典补全）

### Fixed & Added (PR #99 + Issue #103 Win32 Version Detection Self-Healing, Issue #100/#102 Plugin Hooks & Antigravity `2.41.3` Drift Closure)
- **合入 PR #99（by `@Kanade-Tachibana2525`）并补强 PATH 扫描优选，彻底解决 Windows 多版本共存下毒化缓存永久锁死旧版客户端版本号的问题（Fixes #103 by `@guyishuo` · `core/daemon.mjs` / `install.mjs` / `scripts/verify-win32-host-exe.mjs`）**：
  - **低置信度缓存不再遮蔽规范默认安装目录**：区分高置信度来源（`running-process` / `default-dir` / `ps-registry`）与低置信度启发式来源（`path-scan` / `lnk-heuristic` / `ps-lnk`）；一旦规范 `default-dir` 存在，自动命中并洗掉毒化缓存，同时保留无默认安装目录时对纯便携版的回退兼容；
  - **运行中进程优先与即时自愈**：`daemon.mjs` `resolveHostAppVersionsAsync()` 与 `install.mjs` `readHostVersionAndProcesses()` 优先采用存活宿主主进程的 `ExecutablePath` 与 `ProductVersion`，覆写旧缓存版本号并回写 `running-process`；
  - **Antigravity 2.x `resources/app.asar` 优选加固**：`scanWin32PathForHostExe()` 在 PATH 同时存在旧版 1.x（仅 `resources/app`）与新版 2.x（含 `resources/app.asar`）时优先命中 `app.asar`，无 `app.asar` 候选时平滑回退至 `legacyFallback`（Tests 1–5 全通过）。
- **新增 `ctx.injectStyle` 与 `ctx.onAppearanceBoxReady`，修复 `native` 原版配色下社区插件 UI 样式丢失并消除插件全子树观察器开销（Fixes #100 & 收敛 #102 讨论点 2 by `@GuyunLuke` · `src/runtime/00-bootstrap.js` / `02-stylesheets.js` / `05-settings-switcher.js` / `09-user-hooks.js`）**：
  - **`ctx.injectStyle(id, css, { persistInNative = true, autoCleanup = true })`**：为社区插件提供独立受管的 `<style id="ag-plugin-style-<id>" data-ag-plugin-style="...">` 注入接口，默认在 `A 原版配色`（`native`）模式下保持启用（不随 `antigravity-user-custom-style` 皮肤层一刀切禁用），自动接入 `ctx.onCleanup` 回收且不触发 `ensureStylesAtEndOfHead()` 重复搬移；
  - **`ctx.onAppearanceBoxReady(fn)`**：复用主仓既有设置页挂载时机，在 `[data-ag-plugin-settings-box="1"]` 就绪或重新创建时通过 `WeakSet` 去重微任务通知社区插件（热重载已打开设置页时立即触发一次，返回 `unsubscribe` 并自动回收），零新增 `MutationObserver`。
- **Antigravity `2.41.3` 静态漂移审计与增量适配（`src/runtime/00-bootstrap.js` / `07-i18n-engine.js` / `core/daemon.mjs` / `src/i18n/base-zh-CN.json`）**：
  - 验证全部 `22` 个宿主核心类名在 `2.41.3` 中 `0` 丢失；
  - 同步新增 `6` 个动态用户/资源名称 `excludeI18n` 白名单（`custom-view-pane-title`、`plugin-view-title-bar-title`、`voice-picker-name`、`voice-settings-name`、`bottom-terminal-panel-title`、`url-security-host`，含 `daemon.mjs` 自动迁移）；
  - 从 `2.41.3` 官方 `/i18n/en.json` 精选补齐 `92` 条高频无歧义多词 UI 词条（覆盖插件市场、Skills & MCP、实施计划审批、浏览器/电脑操作状态、搜索占位符与思考强度/储备重置库，词典扩充至 `4,486` 条，0 大小写冲突）。

---

## [v6.3.17] - 2026-12-16

> **适用版本**：Antigravity **`2.40.1+` / `2.40.0+` / Insiders** 及 `2.39.0+` / `2.38.0+` / `2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+`（`minInsidersBuild: 20261101000000`，macOS × Windows 11 × Linux · 打包闭环解决 Issue #90 与 Issue #97，并完成 Antigravity `2.40.1` 流式性能、右键菜单让位、汉化与多子 Agent 内存收敛加固）

### Added, Improved & Fixed (Issue #90 Zero-VDOM-Mutation Single-Tilde Guard + Issue #97 Bottom-Row Alignment + Antigravity `2.40.1` Hardening)
- **新增 CJK / 数字区间 / 路径约数单波浪号 `~` 误渲染为 `<del>` 删除线的零 VDOM 破坏还原与剪贴板无损补回（解决 Issue #90 by `@Lxxyx` · `src/runtime/03b-cjk-tilde-guard.js` / `src/styles/04-metrics-and-ctxmenu.css`）**：
  - **100% 零 React VDOM 破坏**：针对宿主 Markdown 解析器 `singleTilde: true` 将同段两处单波浪号（如 `准备 2~3 个方案，对比 2~3 组结果`、`~/Documents 和 ~/Downloads`、`~5ms vs ~10ms`、`好的呀~下午见啦~`）吞掉并包入 `<del>` 渲染为删除线的问题，摒弃直接 `replaceChild` 拆毁 DOM 节点的危险做法（避免流式输出期 React Fiber Reconciler 抛 `NotFoundError: removeChild` 导致气泡崩溃），仅向命中 `<del>` 写入 `data-ag-tilde-restored="1"` 并通过常驻 CSS `::before / ::after { content: "~" }` 原位还原视觉与字色；
  - **React Fiber 真值快路径 + 左右双接缝（Two-Sided Seam）高精度判定**：优先校验 HAST 偏移宽度或归属当前消息且剥离代码段后的原始 Markdown 字符串；无 Fiber 时要求左接缝 `classifyLeftSeam` 与右接缝 `classifyRightSeam` 同时独立命中合法区间/约数/路径/语气模式并豁免单值更正（如 `价格~~¥199~~¥99`、`我们统一~~一次性提交~~`、长句 `~~删除线~~` 均 100% 保留不误杀）；
  - **真实 Chromium 首尾叶子选区对齐与剪贴板净复制**：在原生 `copy` 事件与右键菜单降级复制分支中按 `<del>` 内部首尾文本叶子精确比对选区四态边界（兼容鼠标拖选行首/行尾 `<del>` 时 Range 落在 `(#text, 0)` / `(#text, len)` 的 Blink 行为），在离屏克隆上解包补回 `~`、剥离宿主 `class`/`data-*` 并保留 `<ul><li>` / `<pre>` 语义上下文（零真实 DOM 属性写入，右键打开菜单零序列化开销）；支持 `user/config.json` 中 `modules.cjkTildeFix: false`（别名 `tildeStrikeGuard`，含 `--safe-mode` 排障保留）一键关闭。
- **修复无权限选择器按钮时输入框底栏遥测胶囊与语音/发送按钮整体偏左的问题（解决 Issue #97 by `@cwh-forge` · `src/styles/04-metrics-and-ctxmenu.css`）**：
  - 为 `div[data-ag-row-mode] > div:last-child` 补齐 `justify-content: flex-end !important`：有 `[data-testid="permissions-selector-trigger"]` 时其 `margin-right: auto !important` 继续占满中间弹性空间（权限按钮贴左、胶囊与操作按钮贴右不变）；无工作区或未渲染权限选择器按钮时，同时根治 `middle` 宽栏与 `bottom` 窄栏模式下胶囊及语音/发送按钮靠左贴合、右侧留空的问题。
- **Antigravity `2.40.1` 流式观察器零回调优化、右键原生让位、新词条补齐与多子 Agent 内存收敛（`src/runtime/02-stylesheets.js` / `06-metrics-pill.js` / `07-i18n-engine.js` / `08-context-menu-and-amark.js` / `core/daemon.mjs`）**：
  - **打字与流式刷新 `0` 托盘观察器回调**：`shelfStateObs` 对输入框宿主仅监听 `{ childList: true }` 并单独观察非 `.surface-composer-card` 的托盘子节点，彻底消除 Lexical 编辑器打字与胶囊流式跳动期间的冗余观察器回调；
  - **右键菜单扩展原生让位**：`PASS_THROUGH_SEL` 新增 `.file-viewer-root` 与 `[data-testid="plugin-nav-items"]`，并对无文本选区的非本地 URL/书签型 `[data-testid="artifact-card"]` 无损让位给宿主原生 Base UI 菜单；
  - **`2.40.1` 防误翻白名单与支线/子 Agent 动态词条**：同步 `side-question-tab-header-name`、`subagent-tab-header-title`、`branch-pill-label` 等 10 个新增用户数据 `excludeI18n` 选择器（含 `daemon.mjs` 迁移），新增支线提问 `Topic: <title>` 与子 Agent 侧栏 `Message <name>` 作用域动态双语往返翻译（词典扩充至 `4,394` 条）；
  - **多子 Agent 血缘签名压缩与前端缓存封顶**：守护进程子会话复合签名改为紧凑 SHA-1 摘要（200 子 Agent 签名 `< 120B`），前端 `metricsById` 增加 `32` 条 LRU 上限（自动保护活跃监控分屏永不驱逐）。

---

## [v6.3.16] - 2026-12-12

> **适用版本**：Antigravity **`2.40.0+` / Insiders** 及 `2.39.0+` / `2.38.0+` / `2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+`（`minInsidersBuild: 20261101000000`，macOS × Windows 11 × Linux · 完成 Antigravity `2.40.0` 全链路漂移适配，并打包闭环解决 Issue #89 与 Issue #94）

### Added, Improved & Fixed (Antigravity `2.40.0` Drift Closure + Issue #89 & Issue #94 Comprehensive i18n & Diagnostic Upgrade)
- **适配 Antigravity `2.40.0` 官方右键菜单体系，保持 `Shift + 右键` 与穿透区无损让位（`src/runtime/08-context-menu-and-amark.js`）**：
  - 经 Electron 主进程与 `2.40.0` 渲染层核验，桌面端主窗口未挂载 `webContents` 默认原生菜单，宿主官方菜单（含 Base UI 菜单与 `window.electronNative.showContextMenu` 原生系统 IPC 菜单）以及 Monaco/xterm 编辑器菜单均由渲染层事件链触发；补丁在 `window` 捕获层检测到 `e.shiftKey` 或命中 `PASS_THROUGH_SEL`（侧栏对话行、标题栏、标签栏、Monaco/xterm）时，仅在自绘菜单已展开（`if (menuEl)`）时调用 `closeMenu()` 并直接 `return`（**不调用** `preventDefault()` 或 `stopImmediatePropagation()`），确保普通右键使用紧凑主题菜单、`Shift + 右键` 无损让位给 Antigravity `2.40.0` 官方菜单与编辑器自身菜单，避免桌面端死点击。
- **彻底解决设置页左侧项目描述与请求授权弹框/内联权限卡漏汉化（解决 Issue #89 by `@Jonathan-Rao` · `src/runtime/07-i18n-engine.js` / `src/i18n/base-zh-CN.json`）**：
  - **补齐全部 20 种项目/工作区设置页副标题描述（`DIc` / `EIc`）与左侧栏待批会话摘要（`kjb` / `m$c`）**：完整覆盖本地/云端项目资源、文件夹、Agent 设置与权限说明，以及 `Permission: <action>`、`Waiting for approval to <verb>: <target>`、`Managed by the <name> plugin|automation` 等动态状态行；
  - **零 DOM 结构破坏兼容授权弹框三段式拆分按钮（`i3("__PERMISSION_TARGET_SLOT__")`）**：在 `[data-testid^="inline-permission-scope-"]` 作用域内精准翻译被 React 拆分为 `#text` + `<strong>目标</strong>` + `#text` 的全部 9 类权限范围选项（如 `是，并在当前对话中始终允许 'git status'`、`是，保存 'git *' 的全局允许规则`、`是，允许从 github.com 下载（仅本次运行）`），不增删移动任何 React 子节点且支持 `[ EN | 中文 ]` 无损双向往返；同步补齐动态请求提问（`Allow …?` / `Save rule to always allow …?` / `Requesting permission to …` / `Trust folders in …?` / `Always open <scheme> links without asking` 等）。
- **精选合入 `2.39.0`–`2.40.0` 大规模漏译词库、修正遥测隐私提示并新增 `doctor` 汉化状态诊断（解决 Issue #94 by `@zhtak47` · `src/i18n/base-zh-CN.json` / `src/runtime/07-i18n-engine.js` / `install.mjs`）**：
  - **严审并合入 1,950+ 条新词条（总词典由 `2,438` 扩充至 `4,391` 条，0 大小写碰撞）**：逐条交叉核验并修复候选词库中 12 条批次错位串行项（剔除品牌专名 `Google Chat` 与高风险残片，统一 `Agent` 术语规范），为 25 个通用单字动词/名词建立 `CONTROL_SCOPED_SHORT_WORDS` 控件/对话框作用域防误伤守卫；
  - **修正遥测开关隐私说明译文**：将 `When toggled on, Antigravity collects usage data to help Google enhance performance and features.` 准确译为「开启后，Antigravity 将收集使用数据，帮助 Google 改进性能和功能。」（去除原文未承诺的“匿名”表述）；
  - **补齐 `2.40.0` 新增 UI 词条、属性规则与防误翻白名单**：新增支线提问标题 `Side Question Conversation Log`、侧栏插件折叠 `Collapse/Expand Plugins`、动态 `More options for <name>` / `Open Subagent: <name>` 无障碍属性翻译、重抽与套餐错误提示，并将 `2.40.0` 新 `[data-testid="sidebar-agent-row-provisioning-status"]` 同步纳入三层 `excludeI18n` 与 `daemon.mjs` 配置迁移；
  - **`node install.mjs doctor` 新增独立 `i18n` 加载状态诊断段**：显式输出 `installed` / `enabledInConfig` / `loadedInWindow` / `observerActive` / `liveDictCount` 与 `status`（精准区分 `active`、`disabled_by_user`、`english_edition`、`window_not_running`、`daemon_not_injected` 与 `dict_empty_or_observer_stopped`，在窗口已就绪但守护进程未注入时给出明确告警与修复命令）。

---

## [v6.3.15] - 2026-12-11

> **适用版本**：Antigravity **`2.39.0+` / Insiders** 及 `2.38.0+` / `2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+`（`minInsidersBuild: 20261101000000`，macOS × Windows 11 × Linux · 响应 Issue #91 将客户端冷启动初始配额水合从「按消耗自动刷新」中独立解耦，下调冷启动缓存门槛至 `90s` 短冷却，并补齐常驻守护进程跨客户端会话生命周期感知）

### Improved & Fixed (Issue #91 Session-Scoped Decoupled Cold-Boot Quota Hydration & `90s` Short Cooldown)
- **客户端启动首次配额拉取与「按消耗自动刷新」二级开关独立解耦（回应 Issue #91 by `@GuyunLuke` · `core/daemon.mjs` / `src/runtime/08b-sidebar-quota.js` / `src/runtime/00-bootstrap.js`）**：
  - **分层双门控设计**：拆分为 `isQuotaColdBootGateOpen()` 与 `isQuotaSmartRefreshGateOpen()`——未开启「左下角配额卡片」（默认 `false`）或处于 `--safe-mode` / `--once` 时维持 100% 零调用；只要用户主动开启了「左下角配额卡片」（包括运行期首次在设置页打开卡片开关），即便保持二级开关「按消耗自动刷新」为关闭（默认 `OFF`），也会在客户端启动且窗口可见后延迟 `2.5s` 自动执行 `1` 次官方 `agy usage --json` 初始同步（单次尝试，若离线超时静默跳过、绝不在后台轮询重试，日常使用期仍严格仅在点击/悬停时查询）；
  - **常驻守护进程客户端会话生命周期感知与 `90s` 短冷却**：将冷启动缓存过期门槛由 `30 分钟 (1800s)` 下调为 **`90s`**（兼顾双机切换/重开软件即时刷新与改配置连续重启防抖）；修复常驻 `daemon.mjs` 在客户端完全退出后未重置 `coldBootEvaluated` 的问题——当 BrowserWS 长连接与 CDP 通道全部断开（客户端完全退出）或 macOS 关闭全部窗口留驻 Dock 达 `5s` 时自动重置会话首拉状态，同时对单拍 `450ms` HTTP 心跳偶发超时（BrowserWS 仍存活）及同一次运行期内多开项目窗口 / `Reload Window` 保持免刷保护（`0` 次多余 CLI 派生）；
  - **前端 `document_start` 可见性补报、免重注心跳自愈与三语文案对齐**：补齐 `document.body === null` 时的 `DOMContentLoaded` 挂载与 `__ag_report_quota_visibility_fn` 心跳自愈钩子，同步更新中/日/英三语的一级卡片与二级智能刷新说明文案，并将回归套件扩充至 `38/38` 场景全绿。

---

## [v6.3.14] - 2026-12-11

> **适用版本**：Antigravity **`2.39.0+` / Insiders** 及 `2.38.0+` / `2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+`（`minInsidersBuild: 20261101000000`，macOS × Windows 11 × Linux · 合入并加固 PR #85 根治 Issue #83 Windows 闪窗与 Clearcut 退出拖尾，并新增默认关闭的「按消耗自动刷新」蓄水池事件驱动机制以优雅回应 Issue #82）

### Added & Performance (PR #85 + Issue #82 & #83 Streaming Quota CLI, Zero-Flash Auto-Update Suppression & Usage-Gated Reservoir Auto-Refresh)
- **流式解析官方 `agy usage --json` 提前返回、透传 `AGY_CLI_DISABLE_AUTO_UPDATE=true` 与单实例收尾互斥锁（合入并加固 PR #85 by `@lingengyuan`，解决 Issue #83 by `@GuyunLuke` · `core/daemon.mjs` / `plugins/chuanban-token-analytics/sidecars/token_analytics/quota_cli.mjs`）**：
  - **根治 Windows 11 空白终端闪窗抢焦点（Issue #83）**：在 `daemon.mjs` 与 Token 统计 Sidecar `quota_cli.mjs` 派生 `agy usage --json` 时统一透传官方内置环境变量 `AGY_CLI_DISABLE_AUTO_UPDATE=true`，从源头阻断 `--bg-updater` → `agy --version` 无隐藏控制台派生；
  - **`spawn` + `StringDecoder` 流式解析提前返回（提速 ~57%）**：检测到顶层完整合法 JSON（`status === 'SUCCESS'` 且 `groups.length > 0`）即刻返回并广播全窗口（绕开官方 CLI 退出阶段 `clearcut.(*Client).FlushAndStop()` 5s 超时拖尾），同时 `unref()` 让子进程自然收尾；
  - **单实例收尾互斥锁（Single-Instance Drain Guard）**：跟踪提前返回后仍在后台自然收尾的 `agy` 子进程句柄（附 `6.5s` 上限兜底回收），下一次查询在旧进程完全 `close` 前等待互斥锁释放，物理确保本机任何时刻最多仅存活 `1` 个 `agy` 进程实例。
- **新增默认关闭的「按消耗自动刷新（Smart Auto-Refresh on Usage）」二级开关与本地 Token 消耗蓄水池状态机（回应 Issue #82 · `core/daemon.mjs` / `src/runtime/08b-sidebar-quota.js` / `05-settings-switcher.js` / `00-bootstrap.js` / `05-sidebar-quota.css`）**：
  - **严守默认零后台动作边界**：`user/config.json` 顶层 `quotaBarSmartRefresh` 默认严格 `false`（100% 维持仅点击/悬停手势查询，零自动进程派生）；仅在用户于「设置 → 外观界面 → 左下角配额卡片」主动开启该二级开关后启用；
  - **全局消耗蓄水池 + 停笔释放（空闲零轮询）**：基于各活跃会话（含子 Agent 树）的单调高水位差分（首次观测建基线记 $\Delta = 0$，翻看历史旧会话零误触；即使关闭实时指标胶囊亦支持无 DOM 标量采集），按 $\Delta W = \Delta\text{billedOut}\times 5 + \Delta\text{inTok}\times 1 + \Delta\text{cacheRead}\times 0.1$ 累加消耗；仅在**同时满足**① 满池（$W \ge 60,000$ 或新增调用步数 $S \ge 8$）、② 停笔静默 $\ge 8\text{s}$ 且无子索引扫描、③ 距上次刷新 $\ge 180\text{s}$、④ 至少一个窗口前台可见（后台最小化时进入 `Armed` 挂起态，切回前台瞬间释放）时触发 `1` 次查询，任意手动/自动刷新成功后双向联动清空蓄水池；
  - **低频边界水合与故障静默退避**：开启状态下补充支持冷启动陈旧缓存（$\ge 30\text{ 分钟}$）`2.5s` 延迟水合与配额池跨过 `resetSec + 5s` 重置线单次满血刷新；自动查询遇到未安装/过旧/未登录 CLI 时立即硬锁停止自动重试且绝不弹出打扰 Toast。

---

## [v6.3.13] - 2026-12-11

> **适用版本**：Antigravity **`2.39.0+` / Insiders** 及 `2.38.0+` / `2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+`（`minInsidersBuild: 20261101000000`，macOS × Windows 11 × Linux · 合入并加固社区 PR #88，根治常驻守护进程运行期间升级 Node 后点击「立即热升级」报 `ENOENT` 及 LaunchAgent `plist` 退化问题）

### Fixed (PR #88 Hot-Upgrade Stale `process.execPath` Recovery & Cross-Formula Symlink Guard)
- **修复常驻守护进程运行期间升级/清理 Node（如 `brew upgrade node` / `fnm` / `nvm` / `volta` / `mise` / `asdf`）后点击面板「立即热升级」报 `ENOENT` 失败的问题（合入并加固 PR #88 by `@jaredwang` · `core/daemon.mjs` / `scripts/verify-daemon-upgrade-node.mjs`）**：
  - **Homebrew `Cellar` 同公式稳定软链优先解析与跨公式防劫持（Opus 审阅加固 `R1`）**：常驻 `daemon` 从 `Cellar/<formula>/<ver>/bin/node` 启动时，优先解析回同前缀稳定入口（普通 `node` 优先 `<brewPrefix>/bin/node`，keg-only 如 `node@22` 优先 `<brewPrefix>/opt/<formula>/bin/node`），并通过 `realpathSync` 核验候选软链确实指向同一 `Cellar/<formula>/`（兼容 `/var` → `/private/var` 软链前缀），既避免 `brew cleanup` 删除旧版本后 `spawn` 报 `ENOENT` 及 `HOMEBREW_NO_INSTALL_CLEANUP=1` 下 `LaunchAgent plist` 退化为具体版本号路径，又防止 `bin/node` 被跨公式链接（如 `node@20`）劫持降级；
  - **多版本管理器旧目录清理后的零阻塞恢复**：当旧 `process.execPath` 已被删除时，按 `AG_STABLE_NODE_CANDIDATES` → Homebrew `Cellar` → 同源版本管理器稳定入口（`fnm` 含旧版 `~/.fnm`、`nvm` 按最高 semver 回退、`mise`、`asdf`、`volta` 跨平台推导入口）→ `PATH`（含 Windows 引号路径与 `.exe` 校验）→ 平台标准路径顺序回退解析，全程纯同步文件系统元数据检查（`<0.1 ms`，零外部子进程阻塞），发生路径切换时自动记录 `logDaemonEvent` 诊断日志；
  - **双仓自动化回归门禁**：新增 `scripts/verify-daemon-upgrade-node.mjs`，覆盖 Homebrew 清理/保留、跨公式软链防劫持、keg-only 卸载回退、6 类版本管理器推导、真实文件系统悬空/跨公式软链及双仓隔离沙箱 `daemon.mjs --once` 子进程冒烟测试。

---

## [v6.3.12] - 2026-12-10

> **适用版本**：Antigravity **`2.39.0+` / Insiders** 及 `2.38.0+` / `2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+`（`minInsidersBuild: 20261101000000`，macOS × Windows 11 × Linux · 合入社区 PR #87 并彻底根治 Issue #86 macOS PDF 预览滚动 JS/CSS/drawImage 全链路开销）

### Performance & Refactored (Issue #86 & PR #87 True O(1) PDF Scroll Architecture & Zero-Positional/Empty CSS)
- **重构 PDF 预览子树识别为「静态分层缓存 + 事件驱动 `pdfSentinel` 脏标记」真 O(1) 架构（合入并深化 PR #87 by `@Kagura-0001`，根治 Issue #86 JS 侧开销 · `src/runtime/00-bootstrap.js` / `05-settings-switcher.js` / `06-metrics-pill.js` / `07-i18n-engine.js` / `core/daemon.mjs`）**：
  - **静态优先短路与双层 WeakMap 隔离**：将 `staticPdfCache`（精确匹配 `.pdf-sdk-root` / `.pdf-viewport` / `.page-container` / `.textLayer` 等 10 项静态选择器）与 `dynamicPdfCache`（无类名动态大 `<canvas>` 容器）物理解耦；`isPdfSubtree()` 优先查静态缓存与 `parentElement` 静态命中（同一 `.textLayer` 下第 2~N 个文本 `span` 零 `closest`、零 `refresh`），官方 PDF 虚拟滚动回收双缓冲 `<canvas>` 时**调用 `refreshDynamicPdfRoots()` 次数为 `0`、清空聊天侧负缓存次数为 `0`**；
  - **最先注册 `pdfSentinel` MutationObserver 消除 `HTMLCollection` 全文档遍历税**：在 `§0.9` 首位创建轻量哨兵观察器，仅当非静态 `<canvas>` 增删或 `width`/`height` 属性变化时置 `pdfRootsDirty = true`，彻底消除每次 DOM 变更后读取 `document.getElementsByTagName('canvas').length` 引发的 Blink C++ 全文档遍历（日常对话流式输出同样受益）；
  - **动态扫描零强制布局 + O(1) Guard 祖先集**：在 PR #87 单次 `document.querySelectorAll(PDF_NON_PREVIEW_GUARD_SEL)` + `contains()` 基础上预构建 `guardAncestors` `Set` 并按 `cv.parentElement` 去重，前置跳过已被静态容器覆盖的 `<canvas>`，彻底移除 `cv.clientWidth / cv.clientHeight` 强制同步布局读取（20 页高密度 PDF 连续滚动补丁纯 JS 耗时从 `62.3–103.8 ms` 压降至 `0.7 ms`）。
- **彻底根治 Issue #86 非 JS 侧 `RecalcStyle` 翻倍与 PDF `drawImage` 暴涨（`src/styles/02-composer-and-perf.css` / `01-typography-and-surfaces.css` / `src/runtime/02-stylesheets.js` / `scripts/build.mjs` / `scripts/verify-pdf-perf-zero-has.mjs`）**：
  - **根因定位**：`02-composer-and-perf.css` 顶栏托盘规则中的 `div:nth-child(1 of div:not(...)...:not(:empty))` 落入 Blink 全局 `tag_rules_["div"]` 桶，给 PDF 虚拟页列表与 `.textLayer` 打上粘性 `ChildrenAffectedByForwardPositionalRules` + `ChildrenAffectedByEmpty` 重样式标志，使滚动增删子节点触发级联样式失效，并令 `<canvas>` 在 `ctx.drawImage()` C++ 调用内被迫同步执行 `UpdateStyleAndLayoutTreeForNode`；同时跨类型祖先 `:is([id="antigravity.agentSidePanelInputBox"], .agy-floating-composer-expanded .surface-composer)` 因分支交集为空导致 Blink `SelectorFilter` Bloom 过滤器失效，迫使每个 PDF `span` 回溯整条祖先链；
  - **修复与永久门禁**：移除 `THEME_ONLY_CSS` 全部 `:nth-*(` 与 `:empty` 伪类，改为由 `02-stylesheets.js` 仅限作曲框宿主的局部微观察器 + `@keyframes ag-composer-host-probe` 同步 `data-ag-composer-tray="1"|"extra"`（PDF 滚动与对话流式期间 0 回调）；拆开跨类型祖先 `:is()` 恢复 O(1) Bloom 快速拒绝，清理多处含组合子 `:is()` 通用桶退化并补充 PDF 视图 `text-shadow: none`；在 `scripts/build.mjs` 与 `scripts/verify-pdf-perf-zero-has.mjs` 新增零 `:nth-*/:empty`、零 `HTMLCollection` 遍历与零强制布局永久门禁（实测 `RecalcStyle` 下降 `50.8%`、`drawImage` 回落至原生区间、最大帧 `29.4 ms`、`>50ms` 卡顿帧归零）。

---

## [v6.3.11] - 2026-12-10

> **适用版本**：Antigravity **`2.39.0+` / Insiders** 及 `2.38.0+` / `2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+`（`minInsidersBuild: 20261101000000`，macOS × Windows 11 × Linux · 经 macOS `2.39.0` & Windows 11 `2.39.0.0` 双端全量实机验收零缺陷签收，彻底根治 Issue #84 PDF 预览假死/卡顿问题）

### Performance & Refactored (Issue #84 PDF Preview Hang/Lag Fix & Zero `:has()` CSS Architecture)
- **彻底清零 `core/theme.css` 全部 21 处活跃 `:has()` 规则并建立永久构建门禁（解决 Issue #84 by `@AAustinFAN` · `src/styles/01-typography-and-surfaces.css` / `02-composer-and-perf.css` / `04-metrics-and-ctxmenu.css` / `src/runtime/02-stylesheets.js` / `05-settings-switcher.js` / `06-metrics-pill.js` / `scripts/build.mjs`）**：
  - 消除 Blink `RuleFeatureSet::uses_has_` 引发的整页 style invalidation 连锁拖慢，将全部 21 处 `:has()` 迁移为轻量 `data-*` 属性与零常驻 Observer 方案：
    - 插件单色图标（10 条，含常驻 `#ag-ui-widgets` 后代 `:has()`）：改用 `data-ag-mono-icon="token-analytics"|"amark"` + `@keyframes ag-mono-icon-probe` 挂载探针及微粒度 `src`/`childList` 观察器，切 tab 自动清理；
    - 官方上下文弹窗展开态（2 条）：`syncOfficialCtxExpandedState(box)` 仅监听 `[data-testid="context-usage-indicator"]` 单属性 `aria-expanded`，实时同步 `data-ag-ctx-open="1"`；
    - 指标浮层复制按钮交互放行（1 条）：`syncMetricsTooltipCopyAttr(tt)` 在写入 `innerHTML` 时同步 `data-has-copy-btn="1"`（零 Observer）；
    - Lexical 输入框占位符字体（3 条）：替换为 `.surface-composer-card p.pointer-events-none` 配合 `[data-lexical-editor="true"] ~ p.pointer-events-none`；
    - 斜杠命令双行折行（2 条，PR #74）：复用聚焦输入框微观察器 `syncSlashMenus()` 精准同步 `data-ag-slash-wrap-row`，不误折行带右侧快捷键项；
    - 悬浮输入框收起态状态架（3 条）：改用 `:not([data-ag-closed-shelf-wrap="1"])` + `@keyframes ag-composer-shelf-probe` 同步 `shelf[data-open]`；
  - 附带 CSS 减负：移除 `.pdf-sdk-root` 三处字体变量强制覆写（完整保留 PDF 原生文本层度量），并移除 `:not([data-markdown-root] *)` 跨层祖先否定匹配（macOS 改用正向 `[data-markdown-root] :where(.font-sans)`，Windows 保持 UI `400` / 正文 `400`/`600` 零晕墨）；
  - 在 `scripts/build.mjs` `validateCompiledCss()` 新增硬门禁：编译产物去注释后若出现任何 `:has(`，构建直接失败。
- **新增统一 O(1) 缓存 PDF 子树识别与全链路 Observer/事件短路（`src/runtime/00-bootstrap.js` / `02-stylesheets.js` / `03-host-guards.js` / `05-settings-switcher.js` / `06-metrics-pill.js` / `07-i18n-engine.js` / `08b-sidebar-quota.js` / `core/daemon.mjs`）**：
  - 实现 `window.__ag_is_pdf_subtree`：静态精确白名单（`.pdf-sdk-root` / `.pdf-viewer` / `.pdfViewer` / `.textLayer` / `.annotationLayer` / `.canvasWrapper` / `[data-page-number]` / `canvas`）叠加 300ms 节流动态大 `<canvas>` 容器识别（排除终端、编辑器、对话视图、侧栏与 Token 统计），使用同时缓存 `true`/`false` 的 `WeakMap` + `WeakRef` 首尾追踪（打开或关闭 PDF 自动重建失效陈旧缓存，防止复用侧栏误隔离）；
  - 全链路接入 `i18n`（含 `DEFAULT_EXCLUDE_I18N`、`CONTAINER_IMMUTABLE_EXCLUDE_SELECTOR`、`daemon.mjs` 存量配置自动迁移、`FAST_EXCL_TAGS` 加入 `CANVAS`，并在 `flushTranslations()` 超过 1500 节点全量扫描兜底前先过滤断连与 PDF 节点）、`appearance`（关闭设置弹窗时跳过 PDF 增删且 `ensureAppearanceWarmNightToggle` 直接早退零扫描）、`metrics` 及所有文档级 `click`/`focusin` 监听；
  - 新增 `scripts/verify-pdf-perf-zero-has.mjs` 双仓离线 + V8 VM 专项回归脚本（14/14 回归门禁全绿，Windows 11 `2.39.0.0` 15 页 3,266 span PDF 实机 61 帧滚动平均 `13.35 ms`、保持 PDF 打开打字平均 `5.15 ms`、英文文本零误翻）。

---

## [v6.3.10] - 2026-12-08

> **适用版本**：Antigravity **`2.39.0+` / Insiders** 及 `2.38.0+` / `2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+`（`minInsidersBuild: 20261101000000`，macOS × Windows 11 × Linux · 汇总 Insiders 2.39 P0 侧栏配额卡挂载修复与漂移适配、Issue #80「卡片褪色」开关、Issue #81 原版 `ghang` 标记冲突三层闭环、Windows 11 实机 `F-W6310-1 ~ F-W6310-2` 收口与 README 调整）

### Fixed & Added (Antigravity 2.39+/Insiders P0 Mount Fix, Quota Card Fade Toggle & Legacy `ghang` Conflict Closure)
- **【P0】修复 Antigravity `2.39+` / Insiders（含 Windows `showWslLabel`）侧栏配额卡错挂至水平设置按钮行内的问题（`src/runtime/08b-sidebar-quota.js` / `scripts/verify-sidebar-quota-mount.mjs`）**：
  - 适配 `2.39+` 为左侧栏底部设置按钮新增的水平包裹行（`div.flex.items-center.min-w-0`），挂载与自愈时自动跳过水平包裹层、精准插入外层垂直 `flex-col` 容器内设置行上方；
  - 支持热升级与运行时 React 重包裹自动自愈，同步新增 `scripts/verify-sidebar-quota-mount.mjs` 6 组回归测试。
- **同步 Antigravity `2.39+` / Insiders 漂移适配与 14 条新汉化词条（`src/runtime/00-bootstrap.js` / `07-i18n-engine.js` / `08-context-menu-and-amark.js` / `core/daemon.mjs` / `src/i18n/base-zh-CN.json` / `scripts/verify-insiders-239-drift.mjs`）**：
  - 同步新建标签页按钮选择器，补齐 `sidebar-agent-row-summary`、`conversation-hover-card-machine-name`、`mobile-deployment-name`、`breadcrumb-collapsible-label` 四项 `excludeI18n` 防误翻守卫，扩充 `14` 条新词条（总计 `2,438` 条）并配套 `scripts/verify-insiders-239-drift.mjs` 漂移校验。
- **新增左下角配额卡片「卡片褪色」独立开关（解决 Issue #80 by `@GuyunLuke` · `src/styles/05-sidebar-quota.css` / `src/runtime/08b-sidebar-quota.js` / `05-settings-switcher.js`）**：
  - 在「系统设置 → 外观界面」配额子项区（紧跟「同时展示 5h 倒计时」下方）新增 **`卡片褪色`** 开关（默认开启，解说：`开启褪色时卡片不干扰用户注意力，关闭时恢复色泽，更清晰可见`）；
  - 开启时保持当前静置灰白 + 悬停显色效果不变；关闭时仅解除主界面非接触态的常时褪色，恢复加褪色前的原版正常深黑数字与各主题语义色泽（进度条/圆环/极简双环），鼠标悬停浮起、22° 斜向棱镜扫光、按压回弹及扫光后显示效果均完全保持原样；支持 `localStorage` + 向后兼容 5 段 `ag_qb_prefs` Cookie 持久化与跨窗口同步。
- **三层闭环根治旧版原版 `ghang` 标记残留导致的“新皮旧核”静默冲突（解决 Issue #81 by `@GuyunLuke` · `install.mjs` / `core/daemon.mjs` / `src/runtime/08b-sidebar-quota.js` / `05-settings-switcher.js`）**：
  - **安装/升级自动备份清理**：`migrateLegacyChuanbanQuotaUserBlocks()` 补齐 `user/custom.js` 与 `user/custom.css` 中原版 `/* __AG_PLUGIN_QUOTA_BAR_START__ */` ～ `/* __AG_PLUGIN_QUOTA_BAR_END__ */` 的自动备份剥离；
  - **守护进程内存态兜底过滤（含 `F-W6310-1` 跨平台加固）**：`rebuildBundleIfNeeded()` 读取 `user/custom.{css,js}` 时在内存中实时剥离残留旧块，改由 `console.warn` + `logDaemonEvent` 双路输出防刷屏告警（修复初版调用未定义 `log()` 导致热更新遇旧块时 `ReferenceError` 崩溃的问题，配套新增 `scripts/verify-legacy-quota-cleanup.mjs` 双仓真进程沙箱回归）；
  - **内置 `teardown` 闭包隔离防夺权**：内部卸载改走闭包与显式协议 `{ takeoverProtocol: 'chuanban-quota-v2' }`，旧版脚本无参调用 `window.__ag_teardown_quota_bar_fn()` 直接忽略并输出告警。
- **修复左下角配额卡片悬停顶边棱线与点击物理回弹 CSS 权重遮蔽（`F-W6310-2` · `src/styles/05-sidebar-quota.css` / 双仓 `core/theme.css`）**：
  - 为 `#ag-sidebar-quota-btn:hover::before`、`:hover::after`、`[aria-expanded="true"]::after`、`:active` / `[data-pressed="1"]` 及 `:active::after` 统一补齐 `#ag-sidebar-quota-wrap` 前缀，消除被 `(2,0,0)` / `(2,0,1)` 规则压制导致的顶边棱线不显及 `bar`/`ring` 样式点击无物理回弹问题（`compact` 样式 `(2,3,0)` 规则及 `prefers-reduced-motion` 保持零冲突）。
- **更新双仓 `README.md` 扩展与致谢说明**：将原版 `ghang-antigravity-local-ui` 撤出可选插件列表移入致谢区（说明已内置纯手动安全版，避免重复安装冲突），并将 **Amark** 置顶于插件说明第 1 位阐明定位与随时跳过/卸载边界。

---

## [v6.3.9] - 2026-12-07

> **适用版本**：Antigravity **`2.38.0+`** / `2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+` 及 Insiders `1.0.20261101+`（`minInsidersBuild: 20261101000000`，macOS × Windows 11 × Linux · 吸纳 PR #79、Issue #78 与 Windows 11 原版态中文字体回退实机热修）

### Fixed & Hardened (macOS LaunchAgent LWCR Auto-Heal, Windows Native CJK Font Fallback & Project/SSH i18n)
- **修复 macOS Node 升级导致 LaunchAgent LWCR cdhash 失配卡死（合入并加固 PR #79 by `@jaredwang` · `install.mjs` / `scripts/verify-darwin-launchagent.mjs`）**：
  - 当通过 Homebrew 等方式原地升级稳定软链（如 `/opt/homebrew/bin/node`）背后的 `node` 二进制时，plist 文本未变化但 macOS `launchd` 缓存的 LWCR cdhash 失效，`launchctl kickstart -k` 会持续陷入 `job state = spawn failed` / `last exit code = 78: EX_CONFIG` / `needs LWCR update`；
  - 新增 `parseDarwinLaunchctlPrint()`、`queryDarwinLaunchAgentState()`、`resolveDarwinLaunchAgentTarget()` 与 `ensureDarwinLaunchAgentRunning()`：健康不变时保持 `kickstart -k` 快路径并等待旧 PID 退清，一旦检测到 `spawnFailed` / `78: EX_CONFIG` / `needs LWCR update` 或未拉起新 PID，自动执行 `bootout` → `bootstrap` 自愈（`RunAtLoad` 拉起成功后不再多余二次杀进程，未拉起时自动补发 `kickstart -k`），并剔除历史上残留 `last exit code = 78` 对当前运行态的误判；
  - 移除 `registerSystemService()` 误导性的 `.loaded` 兜底，使 `runningNow` 真实反映活跃 PID 并上报 `serviceWarning` / `spawnFailed` / `lastExitCode`；`runRollback()` 复用同套自愈器，`node install.mjs doctor` 在 macOS 新增 `launchAgent` 诊断段（与 Windows `keepAliveTask` 对齐）；配套新增 `scripts/verify-darwin-launchagent.mjs` 回归测试。
- **修复 Windows 原版配色与原版字体模式下小部件中文落回新宋体（`NSimSun`）的问题（`src/styles/01-typography-and-surfaces.css` / `03-settings-widgets.css` / `04-metrics-and-ctxmenu.css`）**：
  - 在 `A 原版配色`（`html[data-ag-preset="native"]`）模式下，保留的实时指标胶囊（`.ag-live-metrics-pill` / `.ag-live-metrics-text`）、悬浮详卡（`#ag-live-metrics-tooltip` / `.ag-tt-warn-cmd`）、设置页版本徽标与更新命令框（`.ag-patch-ver-badge` / `.ag-patch-update-cmd-box`）以及右键菜单懒加载段标题（`.ag-ctx-card .ag-ctx-header`）显式指定 `'Google Sans Code', 'Cascadia Mono', Consolas, 'PingFang SC', 'Microsoft YaHei UI', 'Microsoft YaHei', sans-serif`，西文数字保持官方 `Google Sans Code` 等宽对齐，Windows 中文直落系统预置 `Microsoft YaHei UI`、macOS 走 `PingFang SC`，彻底消除 `NSimSun` 细宋体锯齿（经 Windows 11 实机 CDP `CSS.getPlatformFontsForNode` 与 200% HiDPI 截屏验真）；
  - 同步修正 `01-typography-and-surfaces.css` 中 Windows `--editor-font-family` 及 `html[data-ag-font-mode="native"]` 纯原版字体模式的字体栈顺序，将具体等宽与预置 CJK 字体前置到 `ui-monospace, monospace` 之前，消除未安装更纱黑体或纯原版字体模式下的 `NSimSun` 漏网。
- **补齐项目菜单与 SSH 设置漏汉化词条（解决 Issue #78 by `@suiahae` · `src/i18n/base-zh-CN.json`）**：
  - 补全 `Pin Project`（置顶项目）、`Copy Project Name`（复制项目名称）、`SSH Host`（SSH 主机）、`SSH Config`（SSH 配置）、`Search Hosts...` / `Search Hosts…`（搜索主机...），汉化词典增至 `2,424` 条。

---

## [v6.3.8] - 2026-12-06

> **适用版本**：Antigravity **`2.38.0+`** / `2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+` 及 Insiders `1.0.20261101+`（`minInsidersBuild: 20261101000000`，macOS × Windows 11 × Linux · 经 macOS & Windows 11 双端全量实机验收与多视角对抗审议加固）

### Added & Refined (Recessed Well Bevel, Native Context Quota Ring Toggle, Full Win11 Audit Fixes & Hardening)
- **新增主界面与右侧栏「以影代线」内凹阴影光学质感（`src/styles/02-composer-and-perf.css`）**：
  - 将对话主画布（`[data-main-content-body]`）与右侧分栏（`[data-side-panel-body]`）原有的实心分界线柔和替换为近乎透明的 `0.5px` 超细发丝线 + 6 层紧收内凹阴影及微弱外底高光（与左上角凸起「新建对话」按钮形成对称的凹凸纸槽层次，完整适配 5 浅 3 深全部 8 套皮肤）；
  - 采用 CSS 变量门控分发（`--ag-well-hl` / `--ag-well-inner`）：原版主题（`data-ag-preset="native"`）自动零侵入回退原生外观；强对比度模式（`body[data-agy-contrast="strong"]`）自动回退清晰的 `1px var(--card-border)` 高对比边框；完整保留宿主分屏拖拽分隔线（`::before` sash-trace）的悬停/拖拽发光反馈。
- **新增「官方原生配额查询圆环」外观一键总开关（`core/daemon.mjs` / `src/runtime/00-bootstrap.js` / `05-settings-switcher.js` / `06-metrics-pill.js` / `07-i18n-engine.js` / `src/styles/03-settings-widgets.css` / `04-metrics-and-ctxmenu.css` / `user/config.json`）**：
  - 在「设置 → 外观界面」绿色插件自定义区内新增 **`官方原生配额查询圆环`**（EN: `Native Context Quota Ring Button` · `modules.metricsOfficialBtn`，出厂默认开启，附三点灰字使用建议，经 CDP Binding `__agSetMetricsOfficialBtnEnabled` 原子持久化至 `user/config.json` 并实时广播多窗口）；
  - 关闭后完整保留右下角实时速度/上下文数字、圆环及自制 `260ms` 悬浮详卡，同时彻底静默悬停外框、按压/展开特效、手型光标、鼠标点击与键盘 Tab/Enter/Space 聚焦激活官方选项卡；切向关闭瞬间自动安全收起已展开的官方弹窗，并支持热更新原地无缝替换旧版 pill 闭包零闪烁生效。
- **Windows 11 全量实机验收收口与跨平台深度加固（`F-W638-0 ~ F-W638-6` + 多视角审议加固 · `core/daemon.mjs` / `install.mjs` / `plugins/.../quota_cli.mjs` / `src/runtime/03-host-guards.js` / `08b-sidebar-quota.js` / `src/styles/04-metrics-and-ctxmenu.css`）**：
  - **修复跨平台缩放按键异常（`F-W638-0`）**：修正 `03-host-guards.js` 缩放监听误写小写 `detectedOs` 为 `DETECTED_OS`，消除每次 `keydown` 抛出的 `ReferenceError` 并恢复缩放快捷键；
  - **全面打通并加固官方 `agy usage --json` 跨平台链路（`F-W638-1/2/3/5` + 审议加固）**：修正 `daemon.mjs` 宿主目录反查函数名笔误 `resolveWin32HostExecutableFast` → `resolveWin32HostExeFast`；补齐 Windows 官方默认路径 `%LOCALAPPDATA%\agy\bin\agy.exe` 并理顺候选优先级（独立官方 CLI → 宿主 `stable`/`insiders` → 标准路径 → `PATH`，`realpathSync` 去重）与 `cli_outdated` 单次顺延重试、4s 快速失败短负缓存；Win32 `.cmd`/`.bat` 启用 `windowsVerbatimArguments: true` 支持空格/中文路径并拦截含 `%`/`"` 路径；补齐 `NO_COLOR: '1'`、macOS/Linux `PATH` 补全、Win32 超时 `taskkill /T /F` 杀进程树、`cli_not_logged_in` 与 `agy < 1.5.22` 旧版升级提示及 hover/click 并发失败 toast 反馈；
  - **加固 Win32 计划任务 `doctor` 诊断（`F-W638-4` + 审议加固）**：在 CIM/WMI 失败（如 `0x800700a4`）时始终经零 WMI `schtasks /Query /TN AntigravityThemeDaemon /XML` 兜底核验，准确区分超时/拒绝访问/无触发器与真正未注册并透传 `cimError`；
  - **补齐全页顶栏原味纯色图标与潜伏缺陷清理（`F-W638-6` + 审议加固）**：为全页打开的 `Token 统计` 与 `Amark` 顶栏（`[data-testid="plugin-view-title-bar"]`）补齐成对 `:only-child` 约束的原味纯色线条图标覆写；修复 `08b-sidebar-quota.js` 潜伏未声明变量 `cachedRawAccountStatus` → `quotaState.rawAccountStatus` 与 `modules.metricsOfficialBtn` 启动配置值归一。

---

## [v6.3.7] - 2026-12-06

> **适用版本**：Antigravity **`2.38.0+`** / `2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+` 及 Insiders `1.0.20261101+`（`minInsidersBuild: 20261101000000`，macOS × Windows 11 × Linux）

### Added & Refined (Monochrome Native Plugin Icons, Default Clean State, Settings Nav Cleanup, Context Bar & Telemetry Pill Tactile Polish)
- **新增「侧栏插件图标」二段切换开关，默认采用原生「原味」纯色线条风格（解决 Issue #76 · `core/daemon.mjs` / `src/runtime/00-bootstrap.js` / `05-settings-switcher.js` / `src/styles/03-settings-widgets.css` / `04-metrics-and-ctxmenu.css`）**：
  - 在「设置 → 外观界面」绿色插件自定义区内新增 **`侧栏插件图标 [ 彩色 | 原味 ]`**（EN: `Plugin Icons [ Color | Native ]`），同步覆盖左侧栏与标签页的 **Token 统计**（`1.85px` 描边 Lucide 柱状图）与 **Amark**（`1.85px` 描边 `A.` 线条图标）；
  - 默认启用 **`原味`（`tokenIconStyle: "monochrome"`）**，通过 `html[data-ag-token-icon="monochrome"]` + CSS `mask-image` + `background-color: currentColor` 实现 `0ms` 无刷新热切、全套 8 款皮肤 + 原生浅/深色自动匹配，并经 CDP Binding `__agSetTokenIconStyle` 原子持久化至 `user/config.json` 且多窗同步；切回 `彩色` 可恢复外置插件原有的深底多彩标识。
- **左下角配额卡片改为默认关闭（`core/daemon.mjs` / `src/runtime/00-bootstrap.js` / `05-settings-switcher.js` / `08b-sidebar-quota.js` / `user/config.json`）**：
  - 新装或未显式开启过配额卡的配置默认 `modules.quotaBar: false`（彻底不挂载、零 DOM / 零定时器开销），有需要的用户可随时在「设置 → 外观界面」一键开启；已在本地显式开启的用户配置保持不变。
- **移除设置弹窗左侧导航旧版「Token 统计 ↗」快捷入口（`src/runtime/08-context-menu-and-amark.js`）**：
  - 删除 `ensureSettingsTokenSidecarNavBtn()` 及对应的 `450ms` 设置导航定时巡检，保持设置侧栏清爽精简，并自动清理升级前遗留的 `#ag-token-analytics-nav-btn`（主侧边栏原生「Token 统计」入口完整保留）。
- **修复上下文进度条高水位与图例色块不一致，并优化实时速度/上下文胶囊按钮手感（`core/daemon.mjs` / `src/styles/04-metrics-and-ctxmenu.css`）**：
  - 移除上下文悬停卡中「对话上下文」条（`.ag-tt-ctx-seg-conv`）的黄/红覆盖，使其始终保持主题绿色并与下方绿色图例方块一一对应，高水位警戒色仅保留在右上角已用百分比与数值；
  - 移除输入框右下角速度/上下文数字（`.ag-live-metrics-pill`）悬停时的文字变色效果，改为克制半透细外框 + 轻淡背景的悬停按钮提示，以及点击按下（`:active`）和官方上下文选项卡展开态（`aria-expanded="true"`）的浅色按压按钮反馈。

---

## [v6.3.6] - 2026-12-06

> **适用版本**：Antigravity **`2.38.0+`** / `2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+` 及 Insiders `1.0.20261101+`（`minInsidersBuild: 20261101000000`，macOS × Windows 11 × Linux）

### Added & Fixed (Official `agy` CLI Quota Migration, Master Quota Toggle, Appearance Group Frame & Compact Margin Fix)
- **左下角配额卡片全面切换为官方第一方公开 CLI `agy usage --json`（解决 Issue #75 by `@codeOct` · `core/daemon.mjs` / `src/runtime/08b-sidebar-quota.js` / `README.md`）**：
  - 彻底移除 `08b-sidebar-quota.js` 中全部 React Fiber 反射遍历与内部私有接口调用（`findFrontendServices` / `cloudCodeService.retrieveUserQuotaSummary` / `authService` 归零），全链路实现与 `README.md` 合规边界完全一致；
  - 在 `core/daemon.mjs` 新增按需 CDP Binding `__agQueryOfficialQuota`：仅在用户单击卡片、详情浮窗刷新按钮或悬停卡片停留 `260ms`（与棱镜扫光同步，`30s` 独立悬停防抖冷却）时经 `execFile` 固定参数调用官方第一方 `agy usage --json`（附 `15s` 点击冷却、并发去重、跨平台 `agy` 路径发现及 Windows 自定义盘 `bin\agy.exe` 探测，并同步广播多窗口；未装 `agy` 时给出温和提示，绝不静默回退私有接口）；
  - 新增全样式通用冷却/查询轻提示气泡（`#ag-quota-cd-toast`）：在进度条、圆环、极简及窄边栏折叠态下，查询中或 `15s` 冷却期内多次点按卡片均不重复发请求，并在卡片/浮窗上方清晰提示剩余冷却秒数（如 `冷却中 · 12s 后可再次查询`），`1.8s` 自动柔和淡出。
- **新增「左下角配额卡片」外观总开关与零开销懒启停（`core/daemon.mjs` / `src/runtime/00-bootstrap.js` / `05-settings-switcher.js` / `08b-sidebar-quota.js`）**：
  - 在「设置 → 外观界面」新增常驻总开关 `左下角配额卡片`（支持中/英/日三语与 `A 原版配色`），经 `__agSetQuotaBarEnabled` Binding 原子持久化至 `user/config.json` `modules.quotaBar` 并实时多窗同步；
  - 关闭时 `0ms` 卸载左下角卡片、浮窗、定时器并自动收起下方「配额样式 / 同时展示 5h 倒计时」两行子项（重启后整块模块跳过加载，真正 `0` DOM / `0` 定时器 / `0` 运行时开销）；重新开启时通过幂等懒启动器 `0ms` 原地复活。
- **重排外观界面分组顺序并新增微偏绿插件外框线（`src/runtime/05-settings-switcher.js` / `08b-sidebar-quota.js` / `src/styles/03-settings-widgets.css`）**：
  - 零移动官方 React 节点（杜绝 React 卸载冲突），通过独立自定义分组容器 `[data-ag-plugin-settings-box="1"]` 与 CSS `flex-direction: column` + `order` 将界面顺滑排布为：**主题模式（1）→ 插件自定义项集合（2）→ 官方原生其余菜单项（3）**；
  - 为插件自定义项集合加设一圈柔和微偏色松烟绿圆角细外框线与极淡青意底色（针对浅色、草墨石砚、深色与幽林深色精细调色），与官方灰色外框形成克制而清晰的视觉区分。
- **修复侧栏配额卡在「极简」样式下与「系统设置」按钮重叠（修复 Issue #77 by `@jint233` · `src/styles/05-sidebar-quota.css`）**：
  - 将 `#ag-sidebar-quota-wrap[data-style-mode="compact"]:not([data-compact="1"])` 的 `margin: 0 !important;` 修正为 `margin: 2px 0 4px 0 !important;`，恢复与进度条/圆环一致的 `5px` 安全间距，消除悬浮阴影、按压下移与系统设置焦点框的重叠碰撞。

---

## [v6.3.5] - 2026-12-05

> **适用版本**：Antigravity **`2.38.0+`** / `2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+` 及 Insiders `1.0.20261101+`（`minInsidersBuild: 20261101000000`，macOS × Windows 11 × Linux）

### Added & Fixed (Win32 Native Sidecar Bypass, Slash Menu i18n & Wrap, Quota Card Click-to-Query, Legacy Titlebar Pill Removal, Auto User-Layer Cleanup & Optional Amark Onboarding)
- **Windows 中文用户目录原生绕过 #68 Sidecar 启动失败（修复 Issue #73 by `@dreamchaserszc` · `install.mjs`）**：
  - 针对 Antigravity `2.38.0` 宿主在 Windows 生成 `%APPDATA%\Antigravity\bin\agy-node.cmd` 时踩中纯 LF 与 UTF-8 非 ASCII 路径双坑导致 `"command": "node"` 启动失败的根因，在 `syncBundledOfficialPlugins()` 向宿主插件目录同步 `chuanban-token-analytics` 后，当 `process.platform === 'win32'` 时自动将宿主侧副本 `sidecars/token_analytics/sidecar.json` 的 `"command"` 原子切换为可用 `Node >= 22.13.0` 的 **`"node.exe"`**（若 `PATH` 命中旧版或缺失，则自动回退锁定当前满足 `node:sqlite` 的 `process.execPath` 绝对路径），完全跳过故障 `agy-node.cmd` 让原生侧边栏「Token 统计」直接恢复可用，且后续热升级自动保持不被覆写；仓库与 macOS/Linux 保持跨平台 `"node"` 不变。
- **补齐 Antigravity `2.38.0` 内置 `/` 斜杠命令汉化并支持窄分栏自适应两行排版（合入并加固 PR #74 by `@shixiaogaoya` · `src/i18n/base-zh-CN.json` / `src/runtime/02-stylesheets.js` / `src/styles/02-composer-and-perf.css`）**：
  - 补齐 `/agy-customizations`、`/antigravity-guide`、`/generative_ui`、`/mcp-app-development`、`/migrate-agent-settings`、`/migrate-workflows`、`/run-workflow`、`/permissioned-github` 共 8 条内置技能说明并精简 `/swarm`、`/automation`、`/plugin` 长译文（词典总计 **`2,418`** 条零碰撞）；
  - 通过 React Fiber 补全触发符精准区分 `/` 与 `@` 菜单（仅对 `/` 菜单打上 `data-ag-slash-wrap`，不污染 `@` 提及单行菜单），宽栏同行、窄分栏自动两行完整展示；合入时追加空值/断连 `try/catch` 防护、焦点落入菜单内防跳动保护与 `MutationObserver` 元素变更加速过滤。
- **彻底移除左下角内置配额卡遗留的顶栏胶囊与空转轮询（修复 Issue #72 by `@kyazan` · `src/runtime/08b-sidebar-quota.js` / `src/styles/05-sidebar-quota.css`）**：
  - 删除从原外部脚本遗留的 `renderTitlebarPill()`、`findTitlebarMountContainer()`、`getIndependentPillLabel()` 及 `#ag-titlebar-quota-pill` CSS 样式块，切换至 Claude / GPT / Argon 对话时不再于顶栏标题旁插入彩色胶囊（初始化与卸载均保留对旧版 `#ag-titlebar-quota-pill` 残留节点的兜底清理）；
  - 移除 `1.5s` 定时轮询中无谓的 `readActiveModelName()` 与已停用回合结束信号（`detectTurnFinishedSignal` / `turnWatchState`）DOM 扫描，仅在展开详情浮窗时实时读取当前模型以维持 `data-active="1"` 池卡片高亮；并补齐 `teardownQuotaBar()` 漏卸的 `document` `mousedown` 事件监听，消除热重载泄漏。
- **重塑左下角侧栏配额卡片交互：点击即激活查询 + `260ms` 悬浮查看详情（`src/runtime/08b-sidebar-quota.js` / `src/styles/05-sidebar-quota.css`）**：
  - 进度条、圆环、极简三种样式下，单击卡片任意区域（含 `Enter` / `Space`）均统一直接触发手动查询 `fetchQuota(true, { manual: true })`，不再弹出设置弹窗或详情菜单；
  - 鼠标悬停详情浮窗增加 **`260ms`** 悬浮意图延迟（与底栏指标胶囊一致），点击卡片时立即取消悬浮计时器避免闪弹浮窗，悬停停留仍可完整查看各模型池明细与 `Models & Usage` 入口；
  - 自动将 `localStorage` / `cookie` 中历史遗留的 `click: "settings"` / `"popover"` 无感迁移为 `"refresh"`（保留用户原有 `style` 与 `reset5h` 偏好），并精简外观设置页中易误导的「配额点击」三段开关行。
- **安装/热升级自动清理 `v6.3.2` 之前用户层遗留试验块（`install.mjs`）**：
  - 新增精准、可恢复的 `migrateLegacyChuanbanQuotaUserBlocks()`：仅在检测到 `user/custom.js` / `user/custom.css` 中残留本补丁早期试验标记（`__CHUANBAN_GHANG_MANUAL_QUOTA_START__` / `__CHUANBAN_GHANG_MANUAL_QUOTA_CSS_START__` / `__CHUANBAN_PRISM_TACTILE_OVERRIDE_START__`）时，先将原文件备份至 `backups/<timestamp>-legacy-quota-user/`，再仅剥离对应标记块（支持一次性清除多份叠加残块），100% 保留用户自写代码及其他社区扩展，避免旧试验脚本静默覆盖接管新版内置配额卡。
- **Skill 初始化安装引导新增可选独立插件 Amark 推荐（`SKILL.md`）**：
  - 严格保持主体代码零合并、零捆绑；仅在首次初始化安装主题且本机尚未安装 Amark 时询问是否一并从独立渠道（`latest.json` 双源 + SHA-256 校验，免编译直装）安装 **Amark**，安装后自动向用户交付极简功能说明与菜单内独立更新路径（`⚙ 设置 → 版本与一键更新`）。

---

## [v6.3.4] - 2026-12-05

> **适用版本**：Antigravity **`2.38.0+`** / `2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+` 及 Insiders `1.0.20261101+`（`minInsidersBuild: 20261101000000`，macOS × Windows 11 × Linux）

### Added & Fixed (Token Analytics Consecutive Theme Sync, Win32 Custom-Drive Discovery & Amark Theme-State Bridge)
- **彻底修复 Token 统计页连续切换主题失效与 `oklch()` 浅色误判（合入并协议加固 PR #71 by `@37chengshan` · `src/runtime/04-preset-state.js` / `src/runtime/00-bootstrap.js` / `plugins/chuanban-token-analytics/`）**：
  - **私有协议零报错广播（`ag-sidecar-theme`）**：宿主向非 Swarm Sidecar 广播改用 `{ type: 'ag-sidecar-theme', payload: { cssVariables, themeType, theme }, chuanbanSync: true }`（首帧 + rAF + 80ms 稳定帧 + `iframe load` 补发），规避官方 Sidecar SDK `/preload.js` 无可选链访问 `event.data.payload.cssVariables` 触发未捕获 `TypeError` 的协议冲突，且对 Amark 及第三方 Sidecar 零干扰；移除 `MutationObserver` 内的强制同步调用与重入守卫，避免无关 `body.class` 抖动引发同步回流；
  - **统计页双协议兼容与精确亮度解析**：`token_analytics/app.js` 同时兼容 `ag-sidecar-theme` 与官方 `theme-change`（统一解包 `msg.payload ?? msg`，增加 `event.source === window.parent` 校验，补齐 `--font-family` 与 16 键清理对齐），重写颜色亮度解析支持 `#hex`、`rgb()`、`color()`、`oklch()`、`oklab()`、`lab()/lch()` 及 Canvas 兜底；`styles.css` 补齐 `[data-theme="dark"]` 表面兜底令牌与 `html, body` 的 `!important` 保护；
  - **严格回归守护**：新增 `scripts/verify-token-analytics-theme-sync.mjs`，内嵌与官方 `/preload.js` 逐字一致的无可选链监听桩，断言 9 步连续切换 + 10ms 间隔 5 连点快速切换全程 `0 uncaught error` 且第三方 Sidecar 零变量污染。
- **彻底修复 Windows 非默认盘/便携目录 `relaunch` 返回 `executable_not_found` 及关联自愈盲区（修复 Issue #70 by `@chenzhong11` · `install.mjs` / `core/daemon.mjs`）**：
  - **7 层安全探测与单文件回滚不变式**：在保持 `install.mjs` 与 `core/daemon.mjs` 零本地模块静态依赖的前提下（保障 `rollback` 仅回滚 `core/` 时零断链），通过 `build.mjs` 强制校验两处共享纯函数块逐字节一致；`install.mjs` 按「显式 `--app-exe` / `ANTIGRAVITY_EXE` / `ANTIGRAVITY_INSIDERS_EXE` / `user/config.json` > 运行中进程 > `.cache/win32-host-exe.json`（`schema: 1`，客户端更新自动刷新元数据不误清，失效目录自动剔除）> 默认三目录（补全 `%ProgramFiles(x86)%` 与 Insiders `%ProgramFiles%`）> `PATH` 纯 `fs` 扫描（含 `bin\` 上级反查）> 纯 Node `.lnk` UTF-16LE/latin1 启发式 > 合并进 `psProbe` 的 `.lnk TargetPath` 与原生 `Get-ItemProperty` 枚举 `App Paths` / `Uninstall\*`（全程禁 `reg.exe` 与 `[Microsoft.Win32.Registry]`，免疫受限语言/组策略拦截）」顺序发现可执行文件；`core/daemon.mjs` 全程零 PowerShell 完成前 6 层解析；
  - **连带修复 4 处高危隐患**：修复 `runningProcesses` 跨通道错误回填（杜绝 `auto` 模式下 Insiders 进程错拉 Stable）；将 `executeClientRelaunchCore` 的 `executable_not_found` 守卫前移至终止旧进程之前，找不到 exe 时绝不误杀运行中客户端并输出 `--app-exe` / `ANTIGRAVITY_EXE` 提示；`core/daemon.mjs` 的宿主版本探测与 M1 快捷方式自动更新自愈签名改为基于自定义盘 exe 计算；`doctor` 在计划任务缺失或读取失败时明确提示安全策略拦截 `schtasks.exe` 导致 `cdpAutoRelaunch` 未常驻的根因；新增 `scripts/verify-win32-host-exe.mjs` 离线回归测试。
- **新增 Amark 零耦合实时主题状态桥接（`core/daemon.mjs`）**：
  - 当检测到已安装 Amark 插件时（未安装时 `0` 监听、`0` IO），`_theme_bridge_caps.json` 升级至 `version: 3`（新增 `themeSync: true`），并实时去重原子维护 `focus/_host_theme_state.json`（含 `schema: 1`、`pid`、`mode`、`lightPreset`、`darkPreset`、`activePreset`），守护进程退出时自动清理，为 Amark `v0.5.6+` 多皮肤实时联动提供零耦合数据源。

---

## [v6.3.3] - 2026-12-04

> **适用版本**：Antigravity **`2.38.0+`** / `2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+` 及 Insiders `1.0.20261101+`（`minInsidersBuild: 20261101000000`，macOS × Windows 11 × Linux）

### Added & Fixed (Antigravity `2.38.0` Shimmer Track Sync, Distraction-Free Green Metrics, Meadow Popover Palette & Win32 Sidecar Fallback)
- **彻底修复 Antigravity `2.38.0+` 切后台步骤流光标题晃动（合并 PR #69 by `@ghang` · `src/styles/02-composer-and-perf.css`）**：
  - 在 `data-ag-window-hidden="1"` 后台暂停规则中补齐 Antigravity `2.38.0` 新增的三层流光中间层 `.shimmer-text-track`，确保外/中/内三层在隐藏态同步 `paused`，同时兼容 `2.37.0` 与 `2.38.0+`。
- **底栏上下文数字无干扰绿阶与「草墨石砚 / 幽林深色」配额弹出卡色板修正（`src/styles/04-metrics-and-ctxmenu.css` / `src/styles/05-sidebar-quota.css`）**：
  - 移除底栏上下文数字（`span.ag-ctx-ok` / `span.ag-ctx-warn` / `span.ag-ctx-crit`）的刺眼红/琥珀警示色，改为浅绿→中绿→沉稳深绿渐进分层，降低长对话视觉干扰；
  - 补齐 `meadow`（草墨石砚）与 `forest-night`（幽林深色）配额弹出卡片专属色板：`meadow` 弹出卡底色由回退的暖黄 `#FAF8F3` 调整为介于中间主页（`#FAFBF9`）与左侧栏（`#E9EDE9`）之间的过渡冷绿白 `#F3F6F3`，内部子卡改为 `rgba(250, 252, 250, 0.84)`，`Ultra` 徽章同步去掉橙红改为草墨松绿 `#2D5A3E`；`forest-night` 同步补齐暗林绿 `#1C211D` 与浅苔绿徽章 `#8AD7A5`。
- **Windows + Antigravity `2.38.0` 中文用户目录 Sidecar 截断回归体检与独立浏览器兜底（针对 Issue #68 by `@wannaberosy` + Windows 11 实机 `F-W633-1/2` 加固 · `install.mjs` / `plugins/chuanban-token-analytics/sidecars/token_analytics/main.mjs`）**：
  - **`install.mjs doctor` 主动诊断**：新增 `officialPlugins.sidecarDiagnostics`，切片读取 `sidecar.log` 最近一次会话并内建逐行 UTF-8 严格解码 + Node 22 原生 `gb18030` 回退（解决简体中文 Windows `CP936/GBK` 报错乱码与超长中文名/卷标语法报错漏判），命中宿主 `cmd.exe` 命令截断（如 `'TRON_RUN_AS_NODE'` 等任意截断变体）时标注 `knownHostBug: "win32_sidecar_non_ascii_cmd_truncation"` 且明确 `isPatchFailure: false`，并复用了 `formatCliPathArg()` 生成干净无双反斜杠的一键兜底命令；
  - **一键独立浏览器模式**：新增 `node install.mjs token-analytics [--port <port>] [--no-open]` 快捷命令（转发 `SIGINT`/`SIGTERM` 无残留孤儿进程），并在 `main.mjs --standalone` 新增 `--open` 自动唤起系统默认浏览器，在真实中文用户目录下彻底绕过 `cmd.exe` 截断即开即用；同步补齐 `README.md` 与 `SKILL.md` 排障指引。

---

## [v6.3.2] - 2026-12-04

> **适用版本**：Antigravity **`2.38.0+`** / `2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+` 及 Insiders `1.0.20261101+`（`minInsidersBuild: 20261101000000`，macOS × Windows 11 × Linux）

### Added & Fixed (Built-in Manual Sidebar Quota Card, GPU-Safe Hover Sheen & Streamlined Bottom Metrics Pill)
- **正式内置左下角侧栏纯手动配额卡片（获原作者 `@ghang` 授权合入自 `ghang-antigravity-local-ui` · `src/runtime/08b-sidebar-quota.js` / `src/styles/05-sidebar-quota.css`）**：
  - **纯手动点击刷新 + 零后台轮询安全策略**：彻底移除全部自动轮询与被动触发路径，日常静置只读本地缓存快照；仅在用户显式单击卡片或详情浮窗左下角刷新按钮时触发一次主动查询（附 15 秒冷却保护），并在 `core/daemon.mjs` 预留 `modules.quotaBar: false` 独立开关及 `window.__ag_teardown_quota_bar_fn` 外部插件无缝接管防冲突钩子；
  - **静息褪灰 + 悬浮棱镜扫光逐帧显色**：卡片常时底色贴合 `var(--sidebar)`，绿色进度条与百分比数字自动褪成柔和浅灰，零视觉干扰；鼠标悬停时伴随 `-22deg` 棱镜微光从左向右掠过卡片，绿色进度条（第 1/2 行 `35ms` 倾角错峰 `scaleX` 扫绿）与右侧百分比数字紧贴光带前沿渐次恢复主题色彩，移出时柔和淡出复位；
  - **根治 Windows / 核显 / 分数 DPI 悬停横条纹花屏（GPU 合成加固）**：移除扫光伪元素上的 `filter: blur(0.4px)`、`will-change` 与负边距，移除卡片 `isolation: isolate` 与悬停亚像素 `scale(1.003)`（改为整数 `translateY(-1px)` 与 `1px` 顶线），并将进度条染色动画从 `will-change: clip-path` 改为零离屏风险的 `transform: scaleX(0→1)`，彻底消除 Chromium / ANGLE 离屏纹理撕裂横纹；
  - **加高卡片与高瘦精简排版**：卡片整体加高至约 `86px`，汉字与数字采用高瘦字形栈（`SF Compact Display` / 窄宽轴 `Google Sans Flex` `"wdth" 80` + `仓耳云黑` / `AgSarasaUI`），内外卡片百分比数字统一降至轻盈 `400` 字重；移除展开卡片内多余的红色「当前」气泡标签，完整归入 `CORE_WIDGETS` 层兼容 8 套皮肤与 `A 原版配色`（浅/深色）。
- **精简输入框底栏指标胶囊并清理用量面板多余入口（`core/daemon.mjs` / `src/styles/04-metrics-and-ctxmenu.css` / `src/runtime/08-context-menu-and-amark.js`）**：
  - **底栏胶囊改为 `{tok/s} · {已用}/{上限} [○]`**：移除行内缓存率文字，直接展示实时生成速度与上下文比值（如 `35tok/s · 256/512k`，同为 `k` 单位自动省略前一个 `k`），并将上下文圆环移至最右侧紧邻语音/发送区（完整模式同步调整为 `{tok/s} · {已用}/{上限} · Out ... [○]`）；
  - **移除原生用量面板顶栏 `Token 统计 ↗` 按钮**：保持 Antigravity 原生 `[data-testid="model-quota-panel"]` 面板纯粹整洁（设置侧栏及独立入口保持不变）。

---

## [v6.3.1] - 2026-12-04

> **适用版本**：Antigravity **`2.38.0+`** / `2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+` 及 Insiders `1.0.20261101+`（`minInsidersBuild: 20261101000000`，macOS × Windows 11 × Linux）

### Added & Fixed (Unified Bottom-Bar Metrics & Quota Bridge + Gemini 4 Official API Rates)
- **输入框底栏融合胶囊与上下文明细升级（`core/daemon.mjs` / `src/runtime/06-metrics-pill.js` / `src/styles/04-metrics-and-ctxmenu.css`）**：
  - **单一融合胶囊 + 悬停明细 / 点击直达官方配额弹窗**：底栏胶囊升级为紧凑圆环占用率 + 缓存命中率（完整模式含 `tok/s` 与 `Out`）及 `step_type=23` 自动压缩后的 `已压 / Cmp` 徽标；鼠标悬停弹出全新**上下文窗口三段拆解条**（`指令与工具` / `对话上下文` / `剩余可用`，按 `gen_metadata` breakdown 精确对齐 API 已用总量）与缓存/速度/耗时/思考占比卡片；左键点击胶囊则将隐形零占位官方 `[data-testid="context-usage-indicator"]` 锚点对齐至胶囊中心并透传唤起 Antigravity 原生「上下文 + 实时模型配额」弹窗（二次点击经 `pointerdown` 状态锁干净收起、无回弹，弹窗开启时自动屏蔽自定义浮层防重叠；无官方按钮时自动退化为点击固定咱们卡片 + `Esc` 关闭）；
  - **按输入框粒度（per-box）接管，杜绝远程 SSH / 空白对话双盲区**：仅在对应输入框实际挂载并显示胶囊时打上 `data-ag-pill-visible="1"` 接管底栏排布与官方圆环；远程 SSH 工作区、空白新对话或关闭指标模块时自动卸下属性与内联定位，100% 保留 Antigravity 原生底栏与官方上下文圆圈；
  - **右侧底栏排布与折行精度优化**：以 `measureNaturalRightWidth` 跳过隐形官方节点、将 `permissions-selector-trigger` 置左、胶囊居中、发送区靠右，同时收紧折行阈值（`108px / 124px`）减少窄分屏误折行。
- **更新「Token 统计」Gemini 4 2026-12-01 最新官方公开单价（参考 PR #67 by `@37chengshan` · `plugins/chuanban-token-analytics/`）**：
  - 将 `resolveModelPricing` 更新为 2026-12-01 生效的 Google 官方标准 API 费率：`Gemini 4 Carbon / Argon` **`$4.00 / $0.20 / $20.00`**、`Gemini 4 Neon` **`$3.00 / $0.15 / $15.00`**、`Gemini 4 Hydrogen` **`$1.50 / $0.075 / $7.50`**，并细化 `Orchestrator (<Model>)` 匹配与 `approx` 标记（`user/config.json` 自定义 `tokenPricing` 依然最高优先）；
  - 首张 KPI 卡保持原有四卡等高清爽结构，仅将右侧价签文案明确为「API 参考价 / API Estimate」，并补齐对应单测。

---

## [v6.3.0] - 2026-12-04

> **适用版本**：Antigravity **`2.38.0+`** / `2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+` 及 Insiders `1.0.20261101+`（`minInsidersBuild: 20261101000000`，macOS × Windows 11 × Linux）

### Added & Fixed (Antigravity `2.38.0` Full Alignment, Windows Perf/Registry Fixes & Token Analytics Upgrades)
- **全面适配 Antigravity `2.38.0`（根治冰雪特效遮挡输入框、默认开启官方配额圆环、汉化与防误译追平）**：
  - **修复 `2.38.0` 冬季飘雪彩蛋层遮挡输入框（#64 by `@Kanade-Tachibana2525` · `src/styles/02-composer-and-perf.css`）**：对 5 条输入框顶栏托盘与顶部控件选择器统一追加 `:not(:where([data-testid^="holiday-"], .pointer-events-none.absolute.inset-0))`（零特异性膨胀），彻底避免 `holiday-snow-overlay`（`z-[2] inset-0`）被误判为托盘涂满实色背景盖住输入框、削平卡片顶圆角或污染 `Hide snow` 胶囊样式；
  - **默认安全开启官方右下角「上下文与配额指示器」圆环 + 预警色保护与浮窗互跳（`install.mjs` / `04-metrics-and-ctxmenu.css` / `08-context-menu-and-amark.js`）**：安装/热升级时通过 `ensureHostContextUsageIndicatorDefault()`（自动解析软链并记录 `.cache/host-config-changes.json` 留痕）仅在 `~/.gemini/config/config.json` 未设置 `userSettings.contextUsageIndicatorEnabled` 时原子开启 `true`（若用户已手动关闭 `false` 则严格尊重绝不覆写，`uninstall` 时精准回滚由补丁开启的默认值，`doctor` 汇报状态，并支持 `user/config.json` `modules.autoEnableContextUsageIndicator: false` 显式关闭）；排除 `[data-testid="context-usage-indicator"]` 保留 `>=80%` 琥珀色警告环，并在原生配额浮窗 `[data-testid="model-quota-panel"]` 顶栏轻量挂载 **`Token 统计 ↗`** 跳转按钮（位于核心控件样式区，原生主题模式下同样正常显示）；
  - **补齐 `2.38.0` 汉化与防误译白名单（`00-bootstrap.js` / `07-i18n-engine.js` / `base-zh-CN.json`）**：针对 `[data-testid="context-usage-panel"]` 做作用域精准汉化（修正 `Conversation` 被全局译为“对话操作”的误译，精准译为 `对话上下文`、`Free` → `剩余可用`、`% used` → `% 已用`），补齐 `Seasonal touches` / `Banked Resets` / `Hide name and email` / 自动化 `Runs in` 等 18 条词条与动态正则（词典总计 **`2,410`** 条零碰撞），并将 7 个 `2.38.0` 新增用户路径/URI/命令 `data-testid` 及 `.pdf-sdk-root` 纳入免翻隔离。
- **根治 Windows 侧边栏 PDF 严重卡顿、Win32 30s PowerShell 死循环与 UI 细节缺陷**：
  - **根治 `v6.2.2` 非原版配色下侧边栏打开 PDF（`.pdf-sdk-root`）严重卡顿（#61 by `@isshiki615` · `01-typography-and-surfaces.css` / `01-theme-bridge.js` / `00-bootstrap.js` / `07-i18n-engine.js`）**：移除 `body` 根级 `:not(:has([data-plugin-theme-wallpaper="chat"]))` 改为由 `01-theme-bridge.js` 同步普通属性 `body[data-ag-has-chat-wallpaper="1"]`（辅以零开销 `animationstart` 哨兵与 `yield` 模式路由卸载同步，无 subtree MutationObserver），消除 Blink 全文档 `:has()` 祖先失效风暴，同时将 `.pdf-sdk-root` 纳入免翻白名单；
  - **优化 Win32 右键注册表自愈并根治每 30 秒 PowerShell 死循环（#63 by `@rsea2z` · `core/daemon.mjs` / `install.mjs`）**：将 PowerShell `Registry` Provider 逐键查询替换为直调 .NET `[Microsoft.Win32.Registry]` API、适度放宽超时至 `30s`/`15s`，并在 `daemon.mjs` 为连续失败引入 `[60s, 300s, 900s, 3600s]` 指数退避与日志记录；
  - **修复切后台后步骤流光标题晃动与右键复制代码带出多余换行空格（#65 by `@ghang` · `02-composer-and-perf.css` / `08-context-menu-and-amark.js`）**：在 `perfShield` 隐藏态同步暂停外层 `.shimmer-text-mask` 保证内外层同相，并在右键复制选中文本时优先走原生 `document.execCommand('copy')`（失败回退 `copyText`）；
  - **支持 Antigravity Insiders 时间戳构建号分通道更新兼容性校验（#60 by `@linziyanleo` & 本地融合 · `core/daemon.mjs` / `install.mjs` / `05-settings-switcher.js` / `verify-insiders-update.mjs`）**：在 `core/manifest.json` / `latest.json` 中显式声明 `minInsidersBuild: "20261101000000"`，区分正式版 `2.34.0+` 与 macOS Insiders `1.0.YYYYMMDDHHMMSS` 构建号独立下限，设置页按阻塞通道精准展示最低版本/构建要求；注：macOS 仅安装 Insiders 且当前为 `v6.2.2` 及以下的老用户需先通过完整包或 `git pull` 运行一次 `node install.mjs install` 完成过渡；
  - **加固 Amark 全屏一键新建对话工作区定向匹配（`08-context-menu-and-amark.js`）**：显式排除会话行与非新建对话的悬停菜单/置顶/折叠图标，避免误点侧栏项目折叠按钮或已有会话行。
- **升级「Token 统计」原生 Sidecar 看板（多端统计、多日并集筛选与合规按需官方配额）**：
  - **支持 `step_type=23` 压缩计价、持久化磁盘索引与 `All / App / Stable / Insiders / CLI` 4 桶数据源切换（#59 by `@37chengshan`）**；
  - **每日趋势（26 周热力图 & 近 14 天柱图）支持免修饰键直接点选多日期并集联动筛选（#62 by `@37chengshan`）**，顶栏连续日期自动合并折叠并支持一键清除；
  - **新增可选按需「官方实时模型池额度」卡片（`quota_cli.mjs` / `main.mjs` / `app.js` / `styles.css`）**：默认保持 100% 纯离线零请求、零后台轮询；仅在用户主动点击顶栏 `实时配额` 或 `查询实时配额` 时经 `execFile` 调用官方公开 CLI **`agy usage --json`**（`60s` 缓存 + `15s` 防抖），以响应式双池进度条、周期剩余时间参考竖线、周限额归零自动锁灰 `5h` 条与「筛选此池」联动展示 `Gemini` 与 `Claude & GPT` 实时余量；
  - **文档同步（#58 by `@shixiaogaoya`）**：`README.md` 收录 `chuanban-antigravity-diag` v2.0.0 并明确离线与实时配额风险边界。

---

## [v6.2.2] - 2026-12-02

> **适用版本**：Antigravity `2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+`（macOS `2.37.0` & Insiders × Windows 11 `2.37.0` / `2.36.0+` × Linux）

### Fixed & Hardened (M1 + M2 Auto-Load & Zero-AI-Intervention Robustness Overhaul)
- **全面重构 `M1 + M2` 自动接管状态机，根治新装/重开/开机慢启动/右键打开时“自动加载不上补丁、被迫找 AI 辅助 `relaunch`”的顽疾（`install.mjs` / `core/daemon.mjs`）**：
  - **终端执行 `install` 空闲自动接管（内置三态进程树识别）**：新增 `detectAntigravityHostSessionContext()` 精准区分「外部系统终端」、「客户端内建底部终端」与「客户端 AI Agent 会话（`ANTIGRAVITY_SOURCE_METADATA`）」。当用户在外部终端执行 `node install.mjs install` 且已打开的客户端未带 CDP 参数、近 15s 无活跃对话写入时，当场自动平滑重启并完成注入验收（装完即生效）；在内建底部终端执行时先安全退出 `0` 再异步派发 `1.2s` 独立接力；在 AI Agent 会话内调用则自动暂缓绝不中断当前对话；
  - **消除 `.db-wal` 冷启动误判永久拉黑，改「一击出局」为「流式暂缓自愈」**：新增 `hasSustainedConversationWalActivity()` 跨采样拍增量追踪（含 `prev.seenAtMs < procBirthMs` 跨重启前序进程旧快照归零隔离），自动豁免客户端每次冷启动前 `4.5s` 恢复历史工作区产生的单次 `.db-wal` 触碰；即使真有活跃对话流式写入，也仅暂缓本拍（`defer`，彻底废除在 WAL 门禁中写入 `exemptedHostPidByChannel` 永久拉黑），待流式结束仍在接管窗口内即无感接管；
  - **多场景自适应冷启动接管时间窗 + Windows `PT1M`（1 分钟）极速保活**：新增 `computeColdStartTakeoverWindowSec()`，将常规冷启动窗口由 `12s` 扩至 **`35s`**、守护进程刚复活补救窗设为 **`65s`**、客户端更新重启窗由 `25s` 扩至 **`90s`**、系统开机早期登录窗设为 **`120s`**；同时将 Windows 计划任务 `TimeTrigger` 保活周期由 `PT5M` 收紧至 **`PT1M`**（守护在线时 `--keep-alive` `25ms` 零开销退出，意外被杀后 `<=60s` 自愈复活）；
  - **Windows M1 全入口补齐（资源管理器右键菜单 + `antigravity://` 协议 + 自启 `.lnk` + 更新后自愈）**：`install.mjs` 与 `daemon.mjs` 同步扫描并修补 `Directory\shell`、`Directory\Background\shell`、`*\shell`、`Drive\shell`、`Applications\Antigravity*.exe\shell\open` 及 `antigravity(-insiders)\shell\open` 注册表命令（支持机器级 `HKLM` 安装的无提权 `HKCU` 覆盖、预带参 `HKLM` 幂等跳过及 `uninstall` 零残留还原）以及 `Startup` 自启目录 `.lnk`；
  - **解除健康重启误触发熔断、双通道独立自愈与旧版侧栏标签自动替换**：将熔断器精确限定为「5 分钟内连续 **未确认失败** 达 `3` 次才熔断」（健康确认连通后自动清零 `unconfirmedStreak`），允许正常高频开关客户端；已确认冷却缩至 `4s`、未确认冷却缩至 `20s` 且优先 `defer`，修复 `stable` 与 `insiders` 同时安装运行时的单通道短路盲区，并在 `openTokenAnalyticsInAuxPane()` 自动关闭并重建从 `v6.2.0` 升级残留的失效 `__/` 旧路由侧栏标签；
  - **升级「Token 统计」原生多彩统计看板图标、恢复原版防风控说明文案并优化模型选择器思考强度间距（`plugins/chuanban-token-analytics/` / `src/runtime/07-i18n-engine.js` / `src/styles/02-composer-and-perf.css`）**：新增 `assets/logo.svg` 多彩柱状趋势看板图标（联动左侧扩展栏、右侧分屏标签、插件管理页、看板顶栏与设置快捷入口替换默认黑色拼图图标），将顶栏副标题恢复为原版「不主动查询官方接口，仅识别本地数据库进行离线被动计算，降低违规风险」，并修复底部模型选择器（如 `Gemini 4 Carbon` + `中`）汉化时前导空格被吞导致模型名与思考强度紧贴的问题，补充均匀视觉呼吸间距。

---

## [v6.2.1] - 2026-12-02

> **适用版本**：Antigravity `2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+`（macOS `2.37.0` & Insiders × Windows 11 `2.37.0` / `2.36.0+` × Linux）

### Fixed & Optimized
- **修复主界面（`HOME_VIEW` 未打开对话时）点击设置内「`Token 统计 ↗`」无法弹出看板的问题，并升级为「对话内右栏 + 主界面全宽看板 / 左侧扩展栏常驻」双入口协同（`plugins/chuanban-token-analytics/` / `src/runtime/08-context-menu-and-amark.js`）**：
  - **双入口零冲突路径注册**：针对 Antigravity `2.37.0` 主界面（`/` `div.agy-home`）不挂载右侧辅助边栏 `aux_pane` 的宿主架构，在 `sidecar.json` 同时声明互不为前缀的 `/pane`（`SIDECAR_UI_ENTRYPOINT_AUX_PANE`）与 `/global`（`SIDECAR_UI_ENTRYPOINT_SIDEBAR`）双视图，`main.mjs` 同步服务 `/`、`/pane`、`/global` 全路由；
  - **全场景一键瞬达**：当处于 `/c/<cid>` 对话视图时，点击设置「`Token 统计 ↗`」仍在**右侧辅助边栏**秒弹；当处于主界面（未打开对话）时，点击设置「`Token 统计 ↗`」自动走全局路由（`140ms`）直接在主界面展开全宽 4 列原生看板，同时左侧主边栏「扩展插件」分区原生常驻 **`Token 统计`** 一键直达项（左栏收起时自动降级 `pushState + popstate` 无刷新直达）。

---

## [v6.2.0] - 2026-12-02

> **适用版本**：Antigravity `2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+`（macOS `2.37.0` & Insiders × Windows 11 `2.37.0` / `2.36.0+` × Linux）

### Architecture Overhaul (Antigravity `2.37.0` Native Engine Alignment)
- **全面重构为「同源令牌 SSoT + 双态原生变量注入 (`bridge` ↔ `yield`) + 原生双插件协同」三层架构（`tokens/` / `src/` / `plugins/` / `scripts/build.mjs`）**：
  - **8 套全量皮肤同源化（`tokens/themes/*.json`）**：将浅色 5 槽（`morandi` 莫兰迪矿灰、`absolutely` Absolutely!、`claude-desktop-purewhite` 素绢浅雾、`vintage-deep` 敦煌古壁、`meadow` 草墨石砚）与深色 3 槽（`onyx` 深海石青、`claude-warm` 暖纸深色、`forest-night` 幽林深色）统一定义为对齐 `exa.cortex_pb.PluginThemeItem` 的 18 槽 `seeds` + 18 槽 `syntax` + 双槽高清壁纸单一事实源（覆盖 41 个历史预设别名，老用户 `user/config.json` 100% 无缝继承），同步自动编译产出纯净合规的官方主题插件 `plugins/chuanban-antigravity-themes/`；
  - **零静态色表 & 双态注入引擎（`core/theme.css` `-68.5%`）**：彻底移除旧版 ~190 KB 硬编码静态色表与按皮肤重复覆盖规则，`core/theme.css` 由 `277 KB` 精炼至 `87 KB` 纯语义变量驱动样式表（清零全部右端 `> *` 通配选择器）；前端新增 `01-theme-bridge.js`，在 `bridge` 过渡态下通过单张 `#ag-theme-bridge-vars` 原子注入 18 槽官方变量、Onyx 层级阶梯与 18 槽 `--syntax-*`（切回「原版配色」一键卸载零内联残留），并支持检测 `jetski.pluginThemePresetCache.v1` 在官方开放日零重写自动退让至 `yield` 态；
  - **深度对齐 `2.37.0` 三大容器特性**：原生联动 `jetski.contrast = "2"` / `body[data-agy-contrast="strong"]` 强对比度 4 槽色板与草墨石砚 `2560×1792` 壁纸 `55%` 遮罩面纱（`data-strong-contrast-veil`）；实时监听 `body[data-has-*-browser-hole]` 在内置三层 WCV 浏览器开孔时自动撤离壁纸并直读 `--background` 零延迟同步 `wcvBrowser.setThemeColor`；检测 `electronNative.customWindowControls === true` 自动跳过原生 `setTitleBarOverlay`；新增 `2.37.0` 界面汉化词条并增加构建期大小写唯一性硬门禁（总词典 `2,392` 条，Windows PowerShell 5.1 `ConvertFrom-Json` 零碰撞），支持 `scripts/build.mjs --edition zh|en` 跨操作系统逐字节确定性同源编译中/英双仓发行包。
- **「Token 统计」正式升级为零 CDP 官方原生右侧栏 UI Plugin (`plugins/chuanban-token-analytics/`)**：
  - **剥离主窗重型 Modal 并 100% 继承 `v6.1.7` 全功能体验**：全量 1,100+ 本地 SQLite 历史聚合完整迁入基于官方 `sidecar_sdk` 的只读原生辅助分屏插件（`SIDECAR_UI_ENTRYPOINT_AUX_PANE`，中文仓侧栏标题 `Token 统计` / 英文仓 `Token Analytics`），完整保留 5 档时间（`今天 / 7天 / 30天 / 90天 / 全部`）、4 档口径（默认 `等效成本` / `总 Token` / `净增消耗` / `调用次数`）、响应式零截断 4 格 KPI 与双行离线 API 参考估价胶囊、26 周月/周刻度热力图与近 14 天趋势柱状图（支持点击单日下钻）、`#ag-ta-cursor-tip` 零延迟跟随明细气泡、三色构成堆叠条、`Claude & GPT` 共享配额池说明、`#ag-ta-search-input` 实时搜索（`80ms` 防抖）、`Shift+点击` 无缓存全量重扫、`user/config.json` `tokenPricing` 自定义覆盖以及外观 `[ EN | 中文 ]` 免刷同步切换；`core/daemon.mjs` 净减 `64.6 KB`、`core/runtime.js` 移除 2,760 行旧弹窗状态机，并在系统设置左侧栏提供首击瞬弹的「`Token 统计 ↗`」快捷入口（兼容右栏收起态与已开终端/扩展标签页态）；
  - **一键安装、NTFS 无锁覆盖与 `v6.1.x → v6.2.0` 无感热升级闭环（`install.mjs`）**：`install`、`upgrade`（经 Bootstrap Handoff）、`uninstall` 与 `doctor` 全生命周期采用 Windows NTFS 运行态无锁原地同步（`syncDirInPlace` / `removeDirSafe`）与 Sidecar 磁盘更新自热载守卫，自动纳管 `~/.gemini/config/plugins/{chuanban-antigravity-themes,chuanban-token-analytics}` 跨平台部署与健康检查，存量 `v6.1.x` 用户直接在线零重启热升级即可自动就位全部原生插件。

---

## [v6.1.7] - 2026-12-01

> **适用版本**：Antigravity `2.37.0` / `2.36.0+` / `2.35.x` / `2.34.0+`（macOS `2.37.0` & Insiders × Windows 11 `2.36.0+` × Linux）

### Fixed & Optimized
- **修复更新客户端后 60 秒内二次重启撞上 M2 冷却锁导致新进程被永久豁免、主题掉线的缺陷（`core/daemon.mjs` / `install.mjs`）**：
  - **双态冷却与按通道隔离**：宿主主窗一旦通过 `promoteToHost()` 确认接力后 CDP 成功连通，自动在 `ag-cdp-relaunch-guard.json` 按通道写入 `cdpConfirmedAtMs` 结案标记，将已成功接力的防抖冷却由 `60s` 收敛至 `8s`（且确认后至少稳定 `3s`），彻底避免更新后短时间再次重开（如 40s 内二次重启）误撞死循环保护门；未确认 CDP 连通的失败/进行中接力仍严格保持 `60s` 硬冷却，并新增「单通道 5 分钟最多自动接力 3 次」滑动窗口硬熔断杜绝外源循环重启；
  - **窗内暂缓不误拉黑 & 标准日志可观测**：若命中短暂冷却且剩余冷却时间小于当前冷启动窗口，改为本拍暂缓（不写入 `ignoredUnflaggedHostPids` / `exemptedHostPidByChannel`），待下一拍冷却到期直接完成接力；真正触发豁免时同步打印至守护进程标准日志并给出 `install.mjs relaunch` 恢复提示。
- **修复「Token 统计」中 `/btw` 支线提问快照库（`trajectory_type = 22`）重复计入父会话历史消耗与无标题孤儿行问题（#57 · `core/daemon.mjs` / `core/runtime.js`）**：
  - **双层去重彻底消除分叉克隆水分（`TA_CACHE_SCHEMA_REV = 6`）**：单库解析期直接拦截 `kv.cascade_id !== dbId` 的跨会话克隆 `gen_metadata` 记录，并在聚合期按「主会话 → 子 Agent → `/btw` 支线」优先级维护全局 `request_id` 去重集，同时杜绝删父会话后的历史消耗「幽灵复活」与慢盘分批扫描跳变；
  - **防回溯误判的父会话归属解析与零额外 I/O 提问摘要提取**：倒序解析 `parent_references` 首条异会话记录（`field 6 !== dbId`）精准锚定父主会话与分叉步（100% 兼容主会话与支线内部的编辑回溯），顺带从分叉后首条用户消息提取提问摘要，将 `/btw` 自动折叠挂载至父主会话子行（独立 `/btw` 徽标与支线计数，不污染「子 Agent」数量 KPI 与「子智能体协作」场景分布）。
- **修复文件胶囊右键「用 Amark 打开」被宿主 `brain/` 产物路由截胡及 `.txt` 不唤起右侧栏的问题（`core/runtime.js`）**：
  - 发送 `__agOpenInAmark` 预载后不再模拟左键 `clickableEl.click()`（避免 `brain/<cid>/*.md` 被宿主硬编码拦截进原生 Artifact 审批预览，或 `.txt` 无法触发面板打开），改为直接调用 `ensureAmarkOpenInAuxPane({ waitForConversationRoute: false })` 定向展开/切换至右侧栏 `Amark` 标签页（同时优先从 `/c/<cid>` 提取主会话 ID，兼容在 `/btw` 支线或子面板内右键打开）；
  - 恢复 `.md` 文件右键菜单中的「在编辑器中打开」共存项，使左键/原生编辑器打开（查看带 `Proceed` 按钮的原生 Artifact 视图）与右键「用 Amark 打开」互不抢道。

---

## [v6.1.6] - 2026-12-01

> **适用版本**：Antigravity `2.36.0+` / `2.35.x` / `2.34.0+`（macOS `2.36.0` & Insiders × Windows 11 `2.36.0+` × Linux）

### Fixed & Optimized
- **修复 `Amark` 全屏发起新对话提示词双次注入竞态，并支持全屏新建对话后自动退居右侧辅助分屏（`core/runtime.js` / `core/daemon.mjs`）**：
  - **根治 Lexical 输入框提示词双次拼接**：`injectTextIntoEditable()` 改为先清空草稿选区、首选派发同步 `ClipboardEvent('paste')` 并以 `ev.defaultPrevented` 即时判定消费状态，彻底消除 `execCommand('insertText')` 返回 `false` 与异步 DOM 刷新导致的二次 `beforeinput` 重复写入；
  - **全屏新建对话自动滑出右侧 `aux_pane` 继续工作（能力信标升级 `version: 2` / `openAuxPane: true`）**：新增 `ensureAmarkOpenInAuxPane()`（全链路基于 `data-testid` 零语言耦合，兼容 `2.36.0` `new-tab-search-input` 启动面板与经典扩展菜单），在全屏或反向激活新会话切入 `/c/<newCid>`（及空提示词新建对话页）时自动展开右侧栏并激活 `Amark` 标签页。

---

## [v6.1.5] - 2026-12-01

> **适用版本**：Antigravity `2.36.0+` / `2.35.x` / `2.34.0+`（macOS `2.36.0` & Insiders × Windows 11 `2.36.0+` × Linux）

### Added & Fixed
- **补齐 `Amark` 插件前半程一键新建对话桥接与实时能力信标（`core/daemon.mjs` / `core/runtime.js`）**：
  - 在现有零耦合 `amarkFocusWatchers` 中维护 `focus/_theme_bridge_caps.json` 实时能力信标（含 `pid` 存活校验，主题禁用/卸载或守护进程退出时自动清理）并顺带监听 `focus/_create_chat_request.json`（零额外 watcher）；
  - 新增 `window.__ag_amark_create_conversation` 及 `amark:create-conversation` `postMessage` 双通道（按 `requestId` 强去重，严防误写入老对话 `/c/...` 输入框），使全屏 Amark（`global` 视图）在开启主题时即可一键定位对应工作区新建对话并填入/发送首轮指令，配合 Amark Hook 自动接力挂载文档。
- **修复最大化副栏展开态悬浮输入框 / 语音听写框顶部直角白边刺出、多余分割线、扁平贴底及副栏底部状态栏压线问题（`core/theme.css`）**：
  - **展开态与语音听写外包状态架 `0fr` 精确豁免**：针对展开态 `.agy-floating-composer-expanded` 内 `Evb` 将收起态状态架包裹在 `<div class="relative z-[1]"><div class="agy-floating-composer-shelf-wrap" data-open="false">` 内的 DOM 结构，补齐 `:not(:has(> .agy-floating-composer-shelf-wrap:not([data-open="true"])))` 守卫并显式锁定外框 `21px` 同心圆角，根治状态架未展开时 `.surface-composer-card` 顶部被削成 `0px` 直角刺破圆角边框及顶部出现多余分割线的渲染缺陷（展开状态栏时仍平滑衔接托盘）；同时为输入框 `.border-b` 语音录制条豁免 `.text-red-500`，保留录音红标原色；
  - **恢复悬浮高程立体投影与 `36px` 底部安全避让**：为昼夜全预设下的 `.agy-floating-composer-pill` 与 `.agy-floating-composer-expanded` 叠加悬浮层立体阴影（兼容聚焦环），并将 `.agy-floating-composer-host` 底部基准统一微抬至 `36px`（高于 `Amark` 等副栏插件 `27px` 底部状态栏 `9px` 呼吸间距）。

---

## [v6.1.4] - 2026-11-30

> **适用版本**：Antigravity `2.36.0+` / `2.35.x` / `2.34.0+`（macOS `2.36.0` & Insiders × Windows 11 `2.36.0+` × Linux）

### Added & Refined
- **「Token 消耗分析」新增官方 API 参考估价（方案 A）、竖长双行对齐胶囊、零特效实时跟随气泡与零网络被动统计说明（`core/runtime.js` / `core/theme.css` / `core/daemon.mjs`）**：
  - **100% 离线官方 API 参考估价（`折算约 / $xxx`）**：内置 2026 年 Anthropic Claude（Opus 5.5/4.6、Sonnet 5.5/4.6、Haiku 5.5/4.5）、Google Gemini（Gemini 3 Pro / 2.5 Pro、3.8/3.5 Flash、Flash-Lite 及 Carbon/Neon/Argon/Hydrogen 同档公开参考费率）与 GPT-OSS 120B/20B（Vertex MaaS）单价映射表，支持通过 `user/config.json` 的 `tokenPricing` 自定义覆盖；首张主指标 KPI 卡片右上角采用双行竖长胶囊（`56×47px`，上沿与「等效成本」标题平齐、下沿与大号 Token 数字平齐，零悬停形变特效），并在「按模型统计 / 配额池」每行右侧（CSS `subgrid` 5/4 列对齐，`13:7` 黄金栏宽比兼顾双端 `1022px` 弹窗下全部长模型名与右侧中文场景名双侧零截断）及按日热力图同步展示估价明细，随时间窗与跨维筛选实时联动；
  - **无特效零延迟实时跟随说明气泡（`#ag-ta-cursor-tip`）**：彻底替代偶发吞提示的 Electron 原生 `title`，采用灰黑底低透明极简气泡（`rgba(28, 29, 32, 0.94)`，零投影、零过渡动画、`display` 瞬显瞬隐 + 纯 `translate3d` 跟手移动，兼容面板 DOM 局部刷新不掉气泡）；
  - **四栏指标切换通俗化改名与低风险被动统计副标题**：指标切换统一更新为 **`等效成本 ｜ 总 Token 数 ｜ 净增消耗 ｜ 调用次数`**（英文：`Equiv. Cost ｜ Total Tokens ｜ Net New ｜ Calls`），顶部副标题更新为面向普通用户的直白说明（`不主动查询官方接口，仅识别本地数据库进行离线被动计算，降低违规风险`）；
  - **可选 `Amark` 插件零耦合静默联动（`core/daemon.mjs` / `core/runtime.js`）**：按需探测 `~/.gemini/config/plugins/amark/plugin.json`——仅当用户已安装 Amark 右侧栏插件时，在 `.md/.markdown` 文件胶囊右键菜单显示 `用 Amark 打开`（英文 `Open in Amark`）并监听 `_activated_chat.json` 完成会话反向聚焦（关闭/热卸载补丁时完整回收全局路由钩子）；未安装 Amark 的设备保持零监听、零全局变量、零菜单项。

### Optimized & Fixed
- **主页发起对话 / 开启分支对话弹出零迟滞优化 + CSS 选择器二期深挖减税（`core/theme.css` / `core/runtime.js`）**：
  - **消除主页跳入对话页时的根级 `<html data-ag-page-type>` 翻转全树重算（弹出补丁开销 `-99.2%`）**：将主页输入框顶栏去分界线选择器由 `html[data-ag-page-type="home"]` 改为直接锚定 `div.agy-home`（保持 `(0,1,1)` 等价特异性并消除异步属性写入竞态），移除主窗口路由切换时对根级 `<html>` 的 `data-ag-page-type="home|chat"` 同步属性翻转；macOS `2.36.0` ABBA 实测主页发起对话弹出帧补丁额外耗时由 **`+17.23ms` 骤降至 `+0.13ms`**；
  - **清零全部 `33` 处 `.select-text:not([role="dialog"] *)` 全祖先链回溯与 `29/32` 处 `[class*=]` 子串扫描（全树重算税再降 `-67.1%`）**：日常聊天态恢复纯 `.select-text`（激活 Blink 64-bit `SelectorFilter` 布隆过滤器快速剪枝），将 `[role="dialog"] .select-text` 的无衬线继承重置移入冷样式表 `#ag-ui-widgets-settings`（仅弹窗打开期激活）；将全表 Tailwind/UI `[class*=]` 子串匹配（仅保留 `3` 处限定 `code/pre[class*="language-"]`）精准替换为 `class_rules_` O(1) 原子类，并将输入框底栏 `:is(.agy-composer-footer, ...)` 拆分为独立正祖先选择器（Quarter 1 重算增量由 `+4.79ms` 降至 `+0.63ms`），`640` 项跨预设样式断言零意外回归；
  - **分支对话滑出期让出动画帧与 `2.36.0` `[data-peek-surface]` 二段停顿轻量收敛（`modules.perfShield`）**：扩展 `isAuxSplitEl` 覆盖 `2.36.0` 新增 `[data-split-sized]` 与 `[data-peek-surface]` 过渡（`checkRouteAndMountMetrics` 在滑出动画期自动挂起、结束后单次补齐，`DEFAULT_EXCLUDE_I18N` 清除子串选择器并补齐 `FAST_EXCL_TAGS` O(1) 快筛）；在 `perfShield` 下将官方原版 `.agy-inset-shell [data-peek-surface] > *` 硬编码的 `330ms` 延迟空白期（导致 `200ms` 外框滑完后内容再停顿 `130ms` 才显现）平滑收敛为 `90ms / 65ms`，并将 `.agy-sidebar-row` 的 `transition: all` 收窄为纯色彩/阴影属性，零侵入消除新建会话插行引发的侧栏几何过渡；
  - **修复 `🌱 草墨石砚 / 🌲 幽林深色` 输入 `/` 斜杠指令或 `@` 引用时输入框内光标下方出现空白方框的缺陷（`core/theme.css`）**：精准收窄实色菜单护盾选择器，将泛化的 `[role="listbox"]` 替换为 `[data-select-popup]` 与 `[data-mention-menu]:where([role="listbox"])` / `[data-chat-mention-menu]:where([role="listbox"])`，避免 Lexical `LexicalTypeaheadMenuPlugin` 挂载在光标下方的透明定位锚点 `#typeahead-menu[role="listbox"]`（以及下拉框内部滚动列表）被误赋予实色背景与 `1px` 边框。

---

## [v6.1.3] - 2026-11-30

> **适用版本**：Antigravity `2.36.0+` / `2.35.x` / `2.34.0+`（macOS `2.36.0` & Insiders × Windows 11 `2.36.0+` × Linux）

### Fixed & Hardened
- **根治系统设置「对话管理 → 展开明细」偶发误跳至「Token 统计」的跨层级状态机抢占与 `2.36.0` Base UI 弹窗驻留缺陷（`core/runtime.js` / `core/theme.css`）**：
  - **确立 DOM 单一事实源（Single Source of Truth）**：移除 `syncSettingsModal()` 末尾用闭包变量 `tabActive` 反向覆写 `modal[data-ag-token-tab-active="1"]` 的危险路径，仅允许显式导航动作（`setTokenTabActive(modal, true)` 或消费单次 `pendingOpenTokenTab`）开启面板；当 DOM 未挂载激活属性时自动回收悬空 `tabActive`，彻底阻断脏标志在后续任意局部重渲染中劫持设置页；
  - **将原生设置右侧滚动容器 `[data-ag-native-settings-scroll="1"]` 纳入 `MODAL_FAST_SKIP_SEL` O(1) 快筛**：在非紧急挂载期直接跳过设置正文内部的局部节点增删（如「对话管理 → 自定义项 → 展开 N 项明细」树展开、表单折叠等），消除无意义的 `syncSettingsModal()` 重入；
  - **修复 Antigravity `2.36.0` Base UI 弹窗 `data-closed` / `data-ending-style` / `inert` 驻留态漏判与全开关冷样式表休眠**：`findActiveSettingsModal()`、`syncSettingsAppearanceUpdateDot()` 与 `SETTINGS_SURFACE_SEL` 对齐 Base UI `Kcb()` 关闭态断言（排除 `[data-closed]` / `[data-ending-style]` / `[inert]` / `[hidden]`），`backdropObs` 与全局 `settingsSurfaceAttrObs` 同步监听关闭属性（含 `modules.tokenAnalytics: false` 纯外观模式），弹窗关闭时立即剥离残留 `[data-ag-token-tab-active]` 并回收 `#ag-ui-widgets-settings` 冷样式表，同时为后台隐藏窗口（`document.hidden`）补齐 `16ms` 定时器降级同步；
  - **解耦全屏抽屉模式（`modalFullScreen`）与 `< 640px` 窄屏（`mobileLayout`）挂载生命周期**：允许在侧栏抽屉尚未展开时独立挂载 `#ag-token-analytics-panel` 并在侧栏挂载后补采基准导航项，点击抽屉内「Token 统计」或从「Token 统计」切回原 Redux 选中页（如 `Conversations -> Token 统计 -> Conversations`）时均自动精准收起 `.surface-opaque.absolute.bg-sidebar` 侧滑抽屉与黑底遮罩；当窗口处于窄屏栈式视图时自动清理悬空 `tabActive` 与 `pendingOpenTokenTab`；
  - **消除陈旧 DOM 闭包引用、搜索过滤空基准盲区与无入口盲等窗口**：动态查询实时 `[data-testid="settings-sidebar"]` 与当前活动 `.settings-modal-container`（排除侧栏「展开全部」折叠按钮误退页；点击任意原生导航项无论 DOM 属性是否存在均强制归零 `tabActive`），修复搜索过滤态下 `__ag_ta_prev_active_nav === ''` 无法感知原生 Tab 切换的盲区，并在 `window.__ag_open_token_analytics_tab()` 中前置校验 `[data-testid="settings-button"]` 可达性（超时窗口由 `3500ms` 收紧至 `1200ms`）。

---

## [v6.1.2] - 2026-11-29

> **适用版本**：Antigravity `2.36.0+` / `2.35.x` / `2.34.0+`（macOS `2.36.0` & Insiders × Windows 11 `2.36.0+` × Linux）

### Optimized & Fixed
- **双端（macOS × Windows）渲染管线减税重构：Blink 哈希分桶等价解包、跨平台死分支裁剪与六样式表冷热分片（`core/daemon.mjs` / `core/theme.css` / `core/runtime.js` / `install.mjs`）**：
  - **Blink 哈希桶特异性恒等解包与平台专属裁剪**：新增 `optimizeCssForBlinkBuckets()` 构建期优化器（含前缀 `:where()` 特异性借位、`:is(*, ag-s#__ag_s.__ag_s)` 精确补位、展开后特异性恒等硬断言与组合器/伪元素守卫），将末尾无外层锚点的 `:is(...)` 安全展开至 `tag_rules_` / `class_rules_` / `attr_rules_` 哈希桶，并在 `darwin` / `win32` 自动剔除对侧 OS 专属分支；清理 `theme.css` 中 `:is(*, ...)` 通配写法（1.6 万节点会话下砍掉约 `38%~41%` 补丁样式重算税）；
  - **修复 7 处 `html[data-ag-os="..."] :is(html[...])` 失效嵌套选择器与 `applyThemeVars` 变量覆盖**：修复 Windows 下 `meadow`（草墨石砚）/ `forest-night`（幽林深色）正文粗体 `600` 视觉字重规则与 macOS `forest-night` 微润光变量因 `html html` 死选择器未生效的缺陷，并移除 `[data-markdown-root] *` 全子树通配遍历；
  - **六样式表生命周期冷热分片与回滚无残留清理**：将样式拆分为 `#ag-font-faces`、`#ag-custom-fonts`（浅色核心，`native` 模式首帧直接禁用防闪烁）、`#ag-custom-fonts-dark`（浅色态 `disabled = true`，暗色态微任务同步激活）、`#ag-ui-widgets`（热路径胶囊）、`#ag-ui-widgets-settings`（外观与 Token 统计 275 条冷规则，仅在 `[role="dialog"]` / `.settings-modal-container` 打开期激活）与 `#ag-ui-widgets-ctxmenu`（仅右键菜单打开期激活），并在 `install.mjs rollback` 前自动执行 `--cleanup-only` 清除新增样式标签；
  - **零强制回流指标胶囊观测与路由/焦点优化**：`syncMetricsResizeObserver` 统一使用 border-box 口径缓存（`borderBoxSize[0].inlineSize` ↔ `offsetWidth`）与胶囊文本宽度缓存（随语言/预设/`themeVars` 切换自动失效），消除同步强制回流；`scheduleRouteCheck` 同帧同步更新 `data-ag-page-type`，`focusin` 采用 `WeakRef` + 会话/Tab 复合键短路过滤。
- **新增 `modules.perfShield` 原版渲染瓶颈轻量护盾（默认开启，支持 `user/config.json` 关闭；实验性 `contain` 独立为默认关闭的 `modules.perfShieldContain: false`）**：隔离 `status-loading-spinner`（`contain: layout style`，不裁切光晕）并在隐藏窗口（`document.hidden`）暂停无限动画；在 `@media (prefers-reduced-motion: no-preference)` 下仅将右侧分支副栏 `aux-pane-split` 与 `margin-right` 的 `500ms` 逐帧宽度重排收敛为 `var(--ag-aux-slide-duration, 200ms)`（严格保留左侧栏 `margin-left` `500ms` 同步开合、不加菜单常驻 `will-change` 以保护 Windows ClearType 亚像素锐度、不摘除 `meadow` 纸纹防闪断），滑动期通过纯 JS 标志冻结胶囊搬移并在过渡结束后单帧补齐。

---

## [v6.1.1] - 2026-11-29

> **适用版本**：Antigravity `2.36.0+` / `2.35.x` / `2.34.0+`（macOS `2.36.0` & Insiders × Windows 11 `2.36.0+` × Linux）

### Fixed & Hardened
- **根治热升级发行包时间戳漂移（#55）、CDN 旧缓存抢答与全量包自动回退（`install.mjs` / `core/daemon.mjs`）**：`buildManifest()` 改为内容无变更不改写磁盘 `mtime`，双平台 `packAndVerifyZip()` 统一归一化归档时间戳（`2026-01-01T00:00:00Z`，macOS/Linux `-X` 剥离扩展属性，Windows `.NET 4.8` `ZipArchiveMode::Create` 先设 `LastWriteTime` 再写流）并新增 `dist/latest.json` 落盘自检门禁，确保 `README.md`/`assets/` 更新重打时 `core-update` SHA-256 100% 比特级恒定；拉取 `latest.json` 追加分钟级防缓存参数并将 `firstTruthyAsync` 升级为双源 SemVer 2.0 最高版本择优仲裁（严格尊重 `--mirror`）；当增量包 `coreUpdateBundle` 校验失败时自动降级尝试 `fullBundle`。
- **支持 SemVer 2.0 预发布版本号（`-rc.N`）严格隔离、热升级状态机防闪跳与回滚首帧报错加固（`install.mjs` / `core/daemon.mjs` / `core/runtime.js` / `core/theme.css`）**：全链路版本比较器支持 `6.1.1-rc.1 < 6.1.1-rc.2 < 6.1.1-rc.10 < 6.1.1`，测试候选包显式携带 `-rc.N` 后缀并在外观面板渲染琥珀色 `RC 测试版` 胶囊徽标，正式发版后自动激活 UI 热升级；阶段 B 实机窗口验活收紧为精确正则边界 `-v<ver>-(stable|insiders)-<hash>[-disabled]`；阶段 A `--once` 提交期锁定保持「正在热升级…」防假闪「已是最新」；全平台 `rollback` 补传 `--skip-service-restart`（先写 `last-upgrade-result.json` 后恢复守护）并将更新预载签名纳入 Bundle 缓存签名，确保失败回滚首帧即时呈现具体红字原因。

---

## [v6.1.0] - 2026-11-28

> **适用版本**：Antigravity `2.36.0+` / `2.35.x` / `2.34.0+`（macOS `2.36.0` `CL=1031268331` & Insiders `CL=1031464033` × Windows 11 `2.36.0+` × Linux）

### Added & Optimized
- **新增「🌱 草墨石砚 (`meadow`)」与「🌲 幽林深色 (`forest-night`)」两套独立现代扁平草木皮肤，外观面板升级为七段式自由日夜配对（`core/theme.css` / `core/runtime.js` / `core/daemon.mjs` / `install.mjs`）**：
  - **🌱 草墨石砚 (`meadow` · 独立浅色预设)**：主画布 `#FAFBF9` 铺设离线浏览器原生各向同性烘焙的 `256×256` 无损不透明（`alpha: false`）无缝细磨石灰石微肌理 WebP 位图（灰阶仅 `248..251`、`std = 0.50`，`0ms` 滤镜 CPU 开销、100% Opaque 合成层、彻底消除斜向摩尔干涉条纹），外框与侧边栏采用 `#E9EDE9` 石砚青灰自然拉开层次区分；搭配 `#386B4B` 折中森草绿主色、`#80C776` 亮草绿功能点缀与 `1px` 单层现代扁平输入框；
  - **🌲 幽林深色 (`forest-night` · 独立暗色预设)**：暖松针炭黑画布 `#181B18` × 深苔外框侧栏 `#131614` × 实色浮层 `#202420` × 翠草绿主色 `#469155` / 亮草绿 `#74CF7B`，与浅色预设完全解耦，可在「跟随系统」开启时与 `草墨石砚`、`莫兰迪色` 或 `Absolutely！` 任意自由组合且零样式串染；全浮层菜单强制 `backdrop-filter: none` 100% 实色不透明，并彻底摒弃彩虹流光；
  - **无衬线正文排版与 macOS / Windows 平台严格分层笔触**：两套新皮肤下对话正文统一切换为 `Google Sans Flex`（释放 `wdth: 100` 标准舒展字宽与 `slnt: -10` 真斜体轴）+ 更纱黑体现代无衬线栈，代码块与 `.inline-pill` 严格保留 `Anthropic Mono` 等宽；**macOS (`darwin`)** 开启细腻活字润墨（粗体 `575` 光学补偿），**Windows (`win32`)** 严格强制零晕墨（`--ag-ink-shadow-*: none !important; text-shadow: none !important;`）并将粗体还原为整数 `600` 精准匹配 `Sarasa UI SC SemiBold` 静态字重，确保 DirectWrite ClearType 边缘锐利清脆、零 `SuperTTC` 冻结；
  - **七段式外观胶囊、宿主 `localStorage` 掩码与全绿色系遥测详情卡**：外观切换栏扩展为 `[ A | ✳️ | MO | 🌱 | 🌲 | 📖 | 🌙 ]`（窄弹窗自适应防溢出，支持中/英/日三语悬停提示与 `--preset meadow` / `--dark-preset forest-night` CLI 参数），同步适配 Windows `TitleBarOverlay`、`--custom-window-controls`、Swarm 子帧及 Token 统计面板；对 `forest-night` 写入宿主 `localStorage['theme-preset-dark']` 实施 `'Default Dark'` 原生枚举掩码保护（防卸载后宿主回退失灵），并为实时指标胶囊悬停详情卡 `#ag-live-metrics-tooltip` 定制全绿色系进度条与缓存徽标（`>= 90%` 极限阈值仍严格保留 `.ag-ctx-crit` 红色预警；底栏模型/权限触发器与思考步骤折叠行保持原装无框透明）。

---

## [v6.0.7] - 2026-11-28

> **适用版本**：Antigravity `2.36.0+` / `2.35.x` / `2.34.0+`（macOS `2.36.0` `CL=1031268331` × Windows 11 `2.36.0+` × Linux）  
> **社区致谢**：特别感谢 [@shixiaogaoya](https://github.com/shixiaogaoya)（[PR #53](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/53) 内置 `/` 斜杠命令与技能描述汉化、[PR #54](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/54) 双镜像低频更新检测、外观面板一键热升级与 CLI 事务性自举升级）与 [@wysxxx](https://github.com/wysxxx)（[Issue #52](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/52) `user/` 层侧边栏效率衍生组件分享）！

### Added, Fixed & Optimized
- **新增双镜像低频只读更新检测、外观面板一键原地热升级与 CLI 两阶段事务性自举升级（`install.mjs` / `core/daemon.mjs` / `core/runtime.js` / `core/theme.css`，合入并深度加固 [#54](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/54)）**：
  - **轻量增量包与双源并发探测**：`install.mjs pack` 新增产出 `~350 KB` `core-update-v<version>.zip` 与 `dist/latest.json`（包级 + `core/*` 四件套双重 SHA-256 校验、防路径穿越与符号链接/Junction 拦截）；守护进程每 24 小时最多执行一次低频只读检测（支持 `modules.updateCheck: false` 完整关闭），外观卡片底部新增版本提示行、「立即热升级」、「更新内容」抽屉与「忽略此版本」；
  - **两阶段实机验活交接与自动回滚加固**：重构 `node install.mjs upgrade` 为「阶段 A `--skip-service-restart` 仅替换 `core/` 并单次重注 → 阶段 B 强校验目标窗口真实版本号 `-v<toVersion>-`（兼容 `enabled: false` `-disabled` 禁用态，拦截旧 DOM 假阳性）→ 阶段 C 验收通过后再落盘状态并平滑重启系统常驻服务」，避免提前重启服务杀死父守护进程导致回滚报错丢失，并将结构化结果持久化至 `.cache/last-upgrade-result.json`；同步补齐远端与暂存包双重 `manifest.name` 防跨仓串包强校验、Linux Insiders 宿主版本探测、侧栏 `Appearance / General` 提示圆点双兼容及自绘更新节点观察器/免翻隔离。
- **全面适配 Antigravity `2.36.0`（`CL=1031268331`）最大化副栏悬浮输入框、设置搜索框、模型配额面板与 `2,371` 条零冲突词典（`core/theme.css` / `core/runtime.js` / `core/daemon.mjs` / `core/i18n.json`，合入 [#53](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/53)）**：
  - **修复最大化副栏悬浮胶囊 `.agy-floating-composer-pill` 圆角裁切与展开框适配**：排除收起态 `0fr` 状态折叠架 `.agy-floating-composer-shelf-wrap:not([data-open="true"])`，根治常态悬浮胶囊顶部被削成直角与多余底边线问题，对齐常态（`22px`）与带状态栏（`18px`）同心圆角、展开框顶栏配色及分屏 `resolveBoxCascadeId` 会话 UUID 反查；
  - **修复系统设置顶部搜索框与「本地扩展 → Token 统计」Tab 切换死锁**：支持点击搜索下拉选项 `<li role="option">` 或在搜索框按 `Enter` 回车自动退出 Token 统计页显示目标设置项，并排除点击搜索框 `×` 清空按钮（`Clear search` / `清除搜索`）误退页；
  - **气泡代码底色 `@layer base` 防覆盖与新增用户敏感字段/社区插件免翻隔离**：针对 `2.36.0` Tailwind v4 `@layer utilities` 内置 `!bg-background/70`（Cascade L5 分层 `!important` 优先级反转），在 `@layer base` 中为 `[data-testid="agent-message-bubble"]` 下的行内代码与 `.md-code-surface` 统一补齐四套主题 `!important` 底色并开放 `--ag-bubble-*` 自定义变量；将 `Credentials` 凭据作用域/允许域名、`@mention` 芯片、会话发言人以及 `user/` 社区插件标准隔离属性（`[data-ag-plugin-ui]` / `[data-ag-no-i18n]` / `[data-ag-sb-ui]` / `[data-ag-quota-ui]`，同步收录社区扩展 [#52](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/52)）纳入 `DEFAULT_EXCLUDE_I18N` 与观察器快速旁路；
  - **词典零冲突扩充至 `2,371` 条（`+143` 条）**：合入 `18` 条内置 `/` 斜杠命令描述，新增 `125` 条 `2.36.0` 模型配额面板、悬浮输入框、设置搜索、`Credentials` 凭据管理、`File/Zoom` 菜单（含上下文作用域守卫）、Git Worktree 分叉、侧栏 Agent 显隐及 Feeds / 讨论串词条与 5 组零回溯动态模板。

---

## [v6.0.6] - 2026-11-27

> **适用版本**：Antigravity `2.35.2+` / `2.35.1` / `2.35.0` / `2.34.0+`（macOS `2.35.2` `CL=1029311855` × Windows 11 `2.35.2+`）  
> **社区致谢**：特别感谢 [@valeamoris](https://github.com/valeamoris)（[Issue #50](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/50) & [PR #51](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/51) `Review / Diff` 虚拟化代码行标识符误汉化根因定位与修复 PR）！

### Fixed & Optimized
- **修复 `Review / Working Directory / Agent Edits` Diff 视图中代码标识符被汉化词典误替换的问题（`core/runtime.js` / `core/daemon.mjs`，修复 [#50](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/50)，合入并收口 [#51](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/51)）**：
  - **代码行精准隔离与旧配置迁移**：针对 Antigravity 自定义虚拟化代码行容器（`.code-line .line-content` / `.code-line .token`）及 `.view-lines`，将其同步纳入 `DEFAULT_EXCLUDE_I18N`、`CONTAINER_IMMUTABLE_EXCLUDE_SELECTOR`、`[data-markdown-root]` 内嵌属性守卫与 `daemon.mjs` 旧版 `selectors.excludeI18n` 自动迁移兜底，彻底阻断语法高亮拆分 `<span class="token">` 后英文标识符（如 `Allow`、`Copy`、`Default` 等）命中 UI 词典被渲染为中文的问题，同时保留外层 `Review` 栏与文件头操作控件的正常汉化；
  - **免重启热恢复与祖先去重**：升级重注入时对当前已打开 Diff 视图中的代码节点自动执行 `restoreAllTranslations` 原位还原英文代码，并引入 `!isUiEnglish()` 门控与父级 `closest(...)` 祖先去重守卫，消除单行内多个 `.token` 子节点的重复 `TreeWalker` 遍历；
  - **Diff 虚拟滚动全局观察器加速**：将 `.code-line` 与 `.view-lines`（含 `.monaco-diff-editor`）同步补入 `APPEARANCE_SKIP_SELECTOR`、`METRICS_DOM_SKIP_SEL` 与 `MODAL_FAST_SKIP_SEL` 三处全局 `MutationObserver` 的 O(1) 快速短路列表，消除大文件 Diff 高频虚拟滚动时的无关子树扫描。

---

## [v6.0.5] - 2026-11-26

> **适用版本**：Antigravity `2.35.2+` / `2.35.1` / `2.35.0` / `2.34.0+`（macOS `2.35.2` `CL=1029311855` × Windows 11 `2.35.2+`）  
> **社区致谢**：特别感谢 [@honlam996](https://github.com/honlam996)（[PR #49](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/49) Windows + WSL2 下 Token 统计面板 400ms UNC 退避死锁排查与渐进预热方案）、[@HIJKkds](https://github.com/HIJKkds)（[Issue #48](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/48) 深色模式下直接切回「A 原版配色」残留深色态定位）与 [@pumblus](https://github.com/pumblus)（[PR #47](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/47) 模型选择器 `Leaving Soon` 徽标与下线日期动态提示汉化）！

### Added & Fixed
- **根治 Windows + WSL2 多会话库下「Token 统计」与实时胶囊触发 `400ms` UNC 连环退避死锁，新增前台可抢占、零活锁后台渐进预热（`core/daemon.mjs` / `core/runtime.js`，合入并深度加固 [#49](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/49)）**：
  - 解耦多文件协作式切片与单次 9P I/O 真挂起熔断：常驻血缘巡检 `refreshLineageIndex` 引入游标分片（UNC 每拍 `120ms` `stat` + 最多 4 库血缘读取，已建档节点免 `statSync` 跳过），批量 Token 统计采用局部扫描截止预算（前台 `stat <= 4s`、`parse <= 6s`）并按 `conversation_summaries.db` 最新修改时间倒序优先扫描近期会话，彻底消除 WSL2 `>160` 库下的连环 45s `wslUncBackoffUntil` 封禁；
  - 经内部对抗审阅与 Windows 11 真机压测完成四重收口：1) 后台微批 `_bgWarmup` 与 `4s` 静默收敛轮询免 `statSync` 跳过已入库文件，仅按真实新增入库数（`newlyCachedCount > 0`）续跑并跳过聚合直返；2) 快照前序 Promise 根除自等待死锁，支持 `tokenAnalyticsBgAbort` 与 `tokenAnalyticsFgAbortSeq` 前台即时抢占；3) 批量与血缘查询开启 `bypassStagingLru` 物理隔离，6 槽位 `wslSqliteStagingCache` 仅驻留含活跃 `-wal` 的热会话并按单条目 10 分钟空闲独立回收；4) 统一 `dbCount` 分母口径消除倒挂，预热期自动显示 `· 预热中…` 并静默收敛刷新；同步补齐侧栏右键 `Standalone`（`独立对话`）、`2.35.2` 5 项动态用户内容排除选择器与跨仓切回 `installedLocale` 自愈。
- **修复深色模式下直接点击「A 原版配色」残留原生深色及关闭「跟随系统」状态机缺口（`core/runtime.js`，修复 [#48](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/48)）**：
  - 在未开启「跟随系统」时点击第 1 格 `A 原版配色`，自动通过内部标志补触发原生 `light` 按钮切回干净的原版浅色；开启「跟随系统」时则严格保持系统日夜跟随（`原版浅色 · 原版深色`）不误退；同时补齐在夜间原版深色下关闭「跟随系统」开关时的预设回落闭环。
- **补齐 `2.35.2` 模型选择器 `Leaving Soon` 徽标与下线日期动态后缀汉化（`core/i18n.json` / `core/runtime.js`，`2,228` 条词典，合入 [#47](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/47)）**：
  - 新增 `Leaving Soon`（`即将下线`）与 `Gemini 3.8 Flash` 换代提示词条，扩展 `formatEnglishDateZh()` 兼容无年份月日（如 `Nov 30` → `11 月 30 日`），并支持任意静态/动态模型说明拼接 `. Leaving on <Date>.` 的自动拆解翻译。
- **Token 统计面板全界面 `[ EN | 中文 ]` 双语化、`Claude & GPT` 池标注与右键菜单钩子 `REV=3` 加固（`core/runtime.js` / `core/daemon.mjs` / `core/i18n.json`）**：
  - 补齐「Token 消耗分析」整套面板在英文界面模式下的原生英文文案，模型配额池升级标注为 `Claude & GPT` 并纳入 `gpt-` 系列未单独上报思考 Token 识别；
  - 原生右键菜单 IPC 钩子升级至 `REV=3`（请求递增序号防并发串包 + 10 分钟 TTL 自动恢复熔断 + 打通 `user/i18n.override.json` 最高优先级覆盖），并修复原生 `<select>` 汉化 `<option>` 时重置选中值的问题。

---

## [v6.0.4] - 2026-11-26

> **适用版本**：Antigravity `2.35.2+` / `2.35.1` / `2.35.0` / `2.34.0+`（macOS `2.35.2` `CL=1029311855` × Windows 11 `2.35.1+`）  
> **多语言平行版**：自 `v6.0.4` 起同步推出物理分仓的 **[Global 纯英文轻量版 (`chuanban-antigravity-theme`)](https://github.com/Anarcadia/chuanban-antigravity-theme)**（零汉化词典、免更纱黑体、`<1 MB` 字体或 `0 MB` 原生模式，中文主线零交叉污染）  
> **社区致谢**：特别感谢 [@shixiaogaoya](https://github.com/shixiaogaoya)（[PR #46](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/46) 仿 Claude 紧凑右键浮窗卡片、全场景汉化与安全浏览器/外部 IDE 桥接）与 [@Oct1AtJoe](https://github.com/Oct1AtJoe)（[Issue #44](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/44) 左侧会话栏原生右键菜单 IPC 未汉化排查）！

### Added & Fixed
- **适配 Antigravity `2.35.2`（`CL=1029311855`）运行期模型选择器解锁与词典扩充（`core/i18n.json` / `core/runtime.js`，`2,226` 条词典）**：
  - 补齐 `2.35.2` 解锁任务执行期模型下拉框后新增的悬停提示词条（`Applies to messages sent after this turn`、`Applies to /btw and messages sent after this turn`）及自定义页导航无障碍标签；升级 `RE_ARIA_MODEL` 动态解析逻辑，兼容句号拼接的新运行态尾巴，保持模型名与思考档位精准翻译。
- **新增 Electron 原生右键菜单（`showContextMenu`）跨隔离世界三级免 GC 汉化（`core/daemon.mjs` / `core/runtime.js` / `core/i18n.json`，修复 [#44](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/44)）**：
  - 针对左侧会话栏、Monaco 编辑器等走 `window.electronNative.showContextMenu` 原生系统菜单的场景，在 `Electron Isolated Context` 通过 `0.3ms` 符号缓存 → `5.9ms` 免 GC `[[Scopes]]` 闭包定位 → 带指数退避熔断的 SSH 兜底包裹 `IpcRenderer.prototype.invoke`；
  - 采用零 DOM 变更的双同步 `CustomEvent`（`__ag_cm_req` / `__ag_cm_res`）握手 + `mergeLabelsOnly` 结构防篡改校验 + `CM_SCOPED_DICT` 菜单专属词表（保留 `user/i18n.override.json` 最高优先级并豁免用户分组/项目名），与下方 PR #46 自绘浮窗卡片实现全区域右键菜单 100% 汉化闭环。
- **新增仿 Claude 紧凑右键浮窗卡片、全场景汉化与安全浏览器/外部 IDE 桥接（`core/runtime.js` / `core/theme.css` / `core/daemon.mjs`，合入 [#46](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/46)）**：
  - 接管对话正文、代码块、网页外链、对话内图片（复制图片/另存图片）、本地文件胶囊与右侧文件栏、底部输入框右键菜单，全面适配 5 浅 + 3 深配色预设与中英双语实时切换（`Shift + 右键` 随时透传官方原生菜单，支持 `modules.contextMenu: false` 完整剥离载荷）；
  - 守护进程新增带磁盘缓存与异步并发 `HKCR` 查询的实盘外部 IDE 探测（`VS Code`、`Cursor`、`Windsurf`、`Zed`、`JetBrains` 全系、`Sublime Text`）及无 Shell `execFile` 本地安全桥接（`__agOpenInBrowser` / `__agOpenInEditor`）。
- **新增 Cloudflare R2 / GitHub Release 下载分流镜像与飞书中国大陆免代理兜底通道（`install.mjs` / `SKILL.md` / `README.md`）**：
  - 脚本自动下载升级为 **Cloudflare R2 直链主源 → GitHub Release 镜像 (`fonts-sarasa-v1.0.43`) → Google Drive** 三级自动回退，遇 Google Drive 配额超限 HTML 页立即熔断切源并强制校验字体二进制魔数与 SHA-256；
  - 新增面向中国大陆用户的免登录免代理 **[飞书配套字体高速下载页](https://www.feishu.cn/wiki/V2lbwB8ykiLLXrkzY41cXjQ1nXc)** 与 **[飞书主题图文落地页](https://www.feishu.cn/wiki/EQyqwJEqmi1LH3k11tzcmkMHnYd)**，并在 `SKILL.md` 首屏及 CLI 诊断输出内置境内下载遇阻、过慢与事后重新修复安装的引导 SOP（手动下载至同一目录后由 `install-fonts --from` 自动解压注册）。
- **新增物理分仓的 Global 纯英文瘦身皮肤仓库 [`Anarcadia/chuanban-antigravity-theme`](https://github.com/Anarcadia/chuanban-antigravity-theme)**：
  - 独立平行发布纯英文轻量版：物理剥离 CJK 词典、`MutationObserver` 翻译引擎与百兆更纱黑体依赖（整包仅 `~238 KB`，支持 `<1 MB` Anthropic 字体或 `--font-mode native` `0 MB` 零下载瞬装），Token 统计、状态胶囊与右键菜单全量英文化，与中文汉化主仓完全解耦、零交叉污染。

---

## [v6.0.3] - 2026-11-25

> **适用版本**：Antigravity `2.35.1+` / `2.35.0` / `2.34.0+`（macOS `2.35.1` `CL=1029194470` × Windows 11 `2.35.1.0`，向下完全兼容 `2.33.x` / `2.32.x` / `2.31.x` / `2.30.0`）  
> **核验基线**：macOS `2.35.1`（`562` 实机会话库 · `61` 次真实上下文压缩 · `Swarm` 蜂群真机实测） × Windows 11 `2.35.1.0`（PowerShell `5.1` · 系统代理 · `W603-Check 1 ~ 7` 双端真机全绿） × 内部 `Claude Opus 5.5 (High)` 六专题两轮独立对抗审阅  
> **社区致谢**：特别感谢 [@Sereneoned](https://github.com/Sereneoned)（[PR #39](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/39) Windows 重拉系统代理保留与 `.lnk` 扫描限深）、[@abaca43n](https://github.com/abaca43n)（[PR #40](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/40) Token 统计面板响应式等高布局与底栏胶囊 `260ms` 悬浮意图防误触）、[@ghang](https://github.com/ghang)（[PR #41](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/41) 外观面板独立「跟随系统」日夜配对开关），以及 [@yjz211](https://github.com/yjz211)（[Issue #42](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/42) Windows 标题栏浅色切换与悬停反馈排障）与 [@henrychou0312](https://github.com/henrychou0312)（[Issue #38](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/38) Remote SSH 无本地库胶囊常驻反馈）！

### Added, Fixed & Perf（Antigravity `2.35.1` 全链路漂移对齐 + 外观「跟随系统」开关 + Token 统计与指标胶囊交互升级 + Windows 11 标题栏/代理/参数接力专项修复 + `2,210` 条零冲突词典）
- **新增外观界面独立「跟随系统 / Follow System」开关，保留浅色/深色预设配对（`core/runtime.js` / `core/theme.css`，合入并加固 [#41](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/41)）**：
  - 在「系统设置 → 外观界面」顶部新增零配置膨胀的独立「跟随系统」拨动开关（复用客户端自身 `localStorage['antigravity-theme'] = 'system'`，不污染 `user/config.json`）：开启后随系统昼夜自动切换用户各自选定的浅色 `preset`（如 `MO 莫兰迪色` / `✳️ Absolutely！`）与深色 `darkPreset`（如 `📖 暖纸深色` / `🌙 深色`），并将 `A 原版配色` 与跟随系统解耦为纯粹的手动原版直通档；
  - 开启跟随期间点击同极性预设原地更新对应配对，点击相反极性预设立即切换预览并自动退出跟随模式（开关悬停气泡内建双语交互说明）；补齐 `DEFAULT_EXCLUDE_I18N` 双语免翻守卫与 `Swarm` 子帧 `native` 原版档跟随系统双向极性同步（`F-W603-1`）。
- **设置弹窗「Token 统计」布局重构、模型/场景归因升级与底栏胶囊 `260ms` 悬浮意图机制（`core/runtime.js` / `core/theme.css` / `core/daemon.mjs`，合入并加固 [#40](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/40)）**：
  - **底栏指标胶囊 `260ms` 悬浮意图与双胶囊零竞争**：为 `.ag-live-metrics-pill` 引入 `260ms` 悬停意图检测与 `120ms` 移入卡片宽限期，彻底消除光标从消息流滑向输入框时意外闪出大号浮层的打断感，并修复分屏多胶囊快速切换的指针状态机竞争；
  - **`@container` 响应式 `4:3` 布局与等高翻页舞台**：将弹窗宽度监听升级为纯 CSS `container-type: inline-size` + `@container (max-width: 720px)`，基于 CSS `subgrid` 对齐 KPI 指标卡底边，通过 `ResizeObserver` 锁定会话表翻页最小高度防滚动条跳动，并在关闭设置弹窗或热重载时即时 `disconnect()` 释放监听（`F-W603-2`）；模型配额池徽标精简为 `Claude` 并附 `Claude 与 GPT-OSS 共享配额池` 悬停说明；
  - **`2.35.0 / 2.35.1` SQLite 模型、Swarm 协作者与上下文口径精准对齐（`TA_CACHE_SCHEMA_REV = 5`）**：扩充模型映射表至 **55 个模型标识**（覆盖 `Gemini 4 Hydrogen / Argon / Carbon / Neon`、`Claude Opus/Sonnet 5.5`、思考预算合并变体与 `GPT-OSS`）；解析 `Swarm` 协作数据库为会话明细赋予 `@worker (Model)` 真实协作者名称，支持零 Token 父级中继会话的 `invoke_subagent` 子轨迹穿透归集；修复后台任务唤醒场景下连续多条 `[Message]` 步骤漏合并问题（精准排除 `/task-` 斜杠命令与 `sender=system` 系统回执，`M-Fix-1`），并经 `562` 库 `61` 次真实压缩实证保留 `last.ctx` 实时末轮上下文占用口径（`M-Fix-2`）。
- **Windows 11 原生标题栏 `TitleBarOverlay` 零过渡污染修复与 `2.35.0+` 自绘窗口控制键适配（`core/runtime.js` / `core/theme.css` / `install.mjs` / `core/daemon.mjs`，修复 [#42](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/42)）**：
  - **根治切回 `Absolutely！` 浅色后顶栏按钮灰暗看不清**：修复 `syncWinTitleBarOverlay()` 在 `theme.css` `150ms` 过渡首帧（`2.4%` 插值）读取中间态背景色 `#EEEBDF` 并因缺少过渡结束复核而永久锁死错误 `symbolColor` 的缺陷，改为 CSS 变量直读优先 + 相对亮度对比度兜底守卫 + `transitionend` / `180ms` 双保险重核；
  - **查明并适配 Windows 11 系统深色模式原生标题栏悬停限制**：定位 Antigravity Electron 主进程未同步设置 `nativeTheme.themeSource` 导致 Win11 系统深色模式下原生 `WindowsCaptionButton` 最小化/最大化悬停半透明白底在浅色顶栏上不可见的宿主限制，完整适配 `2.35.0+` 新增的 `--custom-window-controls` 标志，在三套暖纸浅色预设下提供高对比石青/暖褐悬停块与 `#C42B1C` 关闭红底反馈。
- **跨平台 `M2` 重拉启动参数保留、Windows 系统代理继承与 `.lnk` 限深扫描（`install.mjs` / `core/daemon.mjs`，合入并加固 [#39](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/39)）**：
  - **OS 分层无损保留自定义启动参数与工作区路径**：`relaunch` 与守护进程 `M2` 冷启动接力现自动提取并保留原进程命令行参数（如 `--custom-window-controls`、`--profile`、`--proxy-server` 及待打开工作区目录；Windows 走 PowerShell `CommandLineToArgvW` 精准解析含空格参数，Linux 走 `/proc/<pid>/cmdline` NUL 分隔，macOS 剥离 `.app` 路径前缀保留全部 `--flag` 并透传 `env`）；
  - **Windows 重拉系统代理注入与回环保护**：在 Windows 下重拉客户端时若当前进程未显式设置代理环境变量，自动读取 `HKCU\...\Internet Settings` 注入 `HTTP_PROXY` / `HTTPS_PROXY` / `NO_PROXY`（强制保底 `127.0.0.1,localhost,::1` 防止回环 CDP/本地插件被代理劫持，自动跳过空值注册表项并将 `<local>` 与 CIDR 网段归一化），同时将开始菜单 `.lnk` 递归扫描深度收紧至 `maxDepth = 3` 消除深层目录阻塞；
  - **`doctor` 源码同步诊断**：新增 `sourceSync` 字段，当在仓库源码目录运行 `node install.mjs doctor` 时自动比对仓库 `core/*` 与已安装目录 SHA-256，防止本地改码漏跑 `install` 造成排障误判。
- **Remote SSH 指标胶囊静默门禁、`Swarm` `1.5s` 轮询零闪烁翻译护盾与 `2,210` 条零冲突汉化（`core/daemon.mjs` / `core/runtime.js` / `core/i18n.json`，修复 [#38](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/38)）**：
  - **Remote SSH 无本地库胶囊隐身（[#38](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/38)）**：在 `querySessionMetrics` 区分「本地库已落盘但首轮尚未产出 `gen_metadata`（`dbFound: true`）」与「Remote SSH 会话库位于远端主机（`dbFound: false`）」，远端会话自动隐藏胶囊不再无限常驻显示 `采样中…`；
  - **`Swarm` 蜂群面板零闪烁护盾与 `2.35.0 / 2.35.1` 全面汉化**：针对 `Swarm` 面板每 `1.5s` 全量重绘 `innerHTML` 引发的英文闪回，在插件子帧内挂载实例级 `Element.prototype.innerHTML` / `Node.prototype.textContent` 写入前同步预翻译护盾（切 `EN` 自动卸载还原），修复 `step-plan-chip` 步骤进度芯片、空闲状态文本、标点后缀剥离回退、`narrator` 播报 `srcdoc` 主题同步及用户消息区免翻隔离，将零冲突基准词典从 `1,965` 条扩充至 **`2,210` 条**（同步补齐 macOS `Cmd` 与 Windows `Ctrl` 快捷键变体）。

---

## [v6.0.2] - 2026-11-23

> **适用版本**：Antigravity `2.34.0+` / `2.33.x`（向下完全兼容 `2.32.x` / `2.31.x` / `2.30.0`）  
> **核验基线**：macOS `2.34.0` × Windows 11 `2.34.0.0`（PowerShell `5.1` · 无环境变量仅系统代理 `127.0.0.1:7897` · 中文路径 · `W-Font-Check 1 ~ 6` 双端真机实测全绿）

### Added & Fixed（新用户一键直链自动下载字体、ZIP 自动解压、Windows UTF-16 注册表写入与全链路字体边缘场景加固）
- **内置零依赖跨平台字体自动下载器，根治新用户直接复制 Prompt 报「字体缺失」（`install.mjs` / `SKILL.md` / `README.md`）**：
  - 新增 `node install.mjs download-fonts` 与 `node install.mjs install-fonts --auto-download` 子命令：内置 3 枚 Anthropic 字体与 `170 MB` 拆分版更纱黑体 `Windows-Sarasa-Split-SC-TTF-v1.0.43.zip` 的 `drive.usercontent.google.com/download?id=...&export=download&confirm=t` 直链清单，绕过 Google Drive 文件夹 SPA 网页与 >100 MB 病毒扫描 HTML 拦截页；
  - **代理感知三级下载回退 + 二进制魔数校验**：优先使用 `curl` / `curl.exe`（Windows 未配 `HTTP_PROXY`/`HTTPS_PROXY` 时自动读取 `HKCU\...\Internet Settings` 系统代理），失败自动回退 Windows `.NET HttpClient`（原生继承 WinINET/PAC 代理并流式落盘）与 Node `22+` `fetch`；强校验 ZIP（`PK\x03\x04`）与 TTF/OTF/TTC 文件头魔数及最小字节数，显式拦截 HTML 拦截页/配额页，支持缓存命中与按缺失项增量精准下载。
- **`install-fonts --from` 原生支持 `.zip` 自动解压与防静默假成功（`install.mjs`）**：
  - `--from` 现支持直接传入 `.zip` 压缩包（及目录内自动发现字体 `.zip` 解压，Windows 走 `.NET ZipFile`，macOS/Linux 走 `unzip` / `ditto` / `python3 -m zipfile`），同时兼容中文路径；
  - 若目标目录内未找到任何字体文件（`0` 个）或 Windows 注册表写入失败，明确返回 `ok: false` 与非零退出码（不再假报 `ok: true`），并在 `--auto-download` 中精准入队下载产物与漏注册文件、按规范化目标路径去重。
- **Windows 字体检测、UTF-16 注册表写入与 DirectWrite 重启感知加固（`install.mjs`）**：
  - 将 `runInstallFonts()` 写注册表从 `reg.exe` 升级为单次 PowerShell `.NET Microsoft.Win32.Registry.CurrentUser.CreateSubKey(...)` UTF-16 原生写入并合并 `AddFontResource` + `WM_FONTCHANGE`，彻底消除中文用户名下的 CP936 路径乱码与首次建键/静默吞错问题，兼容 PowerShell 5.1 单元素数组序列化；
  - 区分 `C:\Windows\Fonts` 与 `%LOCALAPPDATA%\Microsoft\Windows\Fonts`（`F-W602-1`），精准识别「手动复制文件但漏写 `HKCU\...\Fonts` 注册表」的伪已装字体并输出 `fonts.unregisteredWarning`（已装拆分 SC TTF 时自动过滤已退订/遗留 `.ttc`，`F-W602-3`）；`readWinHkcuFontRegistryEntries()` 超时提升至 `12s` 并补 `reg query` 兜底；
  - 修复 Windows `Get-CimInstance Win32_Process` 遇线程耗尽 `0x800700a4` 时 `runningProcesses` 静默为空的隐患，增加 `Get-Process` 主窗体兜底（`F-W602-2`），确保运行期装字体准确提示 `restartAntigravityRequired: true`；
  - 抽离公共 `buildFontReport()` 统一注入 `doctor` / `install` / `verify` 输出，并在 `SKILL.md` / `README.md` 同步升级新用户一键自动安装与断网手动兜底引导。

---

## [v6.0.1] - 2026-11-23

> **适用版本**：Antigravity `2.34.0+` / `2.33.x`（向下完全兼容 `2.32.x` / `2.31.x` / `2.30.0`）

### Fixed（「书卷暖纸 `claude-warm`」Claude 暖陶色系回滚与新建会话/窗口指标胶囊自愈加固）
- **回滚 `📖 暖纸深色`（`claude-warm`）配色漂移，恢复纯正 Claude 暖炭陶橙色系（`core/theme.css` / `core/runtime.js` / `README.md`）**：
  - 将 `v6.0.0` 中误跟随莫兰迪冷石青色系的 `claude-warm` 输入框与界面点缀完整回滚至 `v5.5.5` 纯正 Claude 暖色基准：暖炭棕画布 `#242320` + 侧栏 `#1B1A18` + 象牙白正文 `#F3F0E4` + 未聚焦暖陶暗褐 `#6E4436` → 聚焦 100% 实色陶土暖橙 `#D97757` 单层 `2px` 合并输入框与 `#D97757` 发送按钮；
  - 同步对齐 `claude-warm`（及 `Absolutely！`）底栏上下文圆环进度条、选区高亮、行内代码、文件胶囊、Token 统计热力图及 Windows 11 原生标题栏/`Swarm` 子帧背景色。
- **根治新建会话/窗口底部实时指标胶囊间歇缺失与重挂载空白（`core/runtime.js` / `core/daemon.mjs`）**：
  - **订阅回执自愈闭环**：仅在 `__agRequestMetrics` 绑定调用成功后锁定 `watchedSig`，并对尚未收到守护进程回执的活跃会话自动重发订阅，配合守护进程端 `syncMetricsForSession` 单飞合并锁，彻底消除早期注入或跨窗切换导致的「必须切去其他会话再切回才出指标」锁死问题；
  - **输入框重建单帧（`<40ms`）自动补挂**：新增零流式开销的输入框结构观察器（自动跳过 `[data-markdown-root]` 等高频文本流），当呼出 `Swarm` / Artifact 侧栏或权限卡切换触发 React 重建输入框时单帧自动恢复胶囊，消除最长 `3s` 的轮询空窗期；
  - **新会话首轮「采样中…」占位与停笔即时拉取**：新开会话首轮尚无历史 `gen_metadata` 时展示圆环 + `采样中…` / `Measuring…` 低干扰状态，并在模型停笔瞬间（`100ms`）主动触发 SQLite 指标拉取，无需等待 `2.5s` 后台轮询；同时收窄 `resolveBoxCascadeId` 优先匹配 `conversation-view` 防止内层非 UUID 属性遮蔽。

---

## [v6.0.0] - 2026-11-23

> **适用版本**：Antigravity `2.34.0+` / `2.33.x`（向下完全兼容 `2.32.x` / `2.31.x` / `2.30.0`）  
> **核验基线**：macOS `2.34.0` × Windows 11 `2.34.0.0`（`2.4x` HiDPI `DirectWrite` · PowerShell `5.1` · `W-Exp-Final-Check 1 ~ 5` 双端真机全绿）× 内部 `Claude Opus 5.5 High` 架构与代码级多轮对抗审阅

### Added, Changed & Perf（默认「莫兰迪古典矿物」全 UI 配色体系、外观五段式主题秒切、独立 `[ EN | 中文 ]` 二元语言切换、单层合并矿物输入框与跨端渲染/写盘加固）
- **全新默认「莫兰迪古典矿物（`morandi`）」全 UI 配色与单层合并 `2px` 对话框（`core/theme.css` / `user/config.json` / `install.mjs`）**：
  - 全域采用「暖宣纸灰画布 `#F4F1EA` + 亚麻石膏侧栏 `#E8E3D9` + 烟岚石青/青瓷/藤赭古典矿物语义色」冷暖互补体系；安装与旧版 `"high-contrast"` 升级自动平滑对齐至默认 `"morandi"`；
  - 重构主对话、新建对话首页与子 Agent 侧栏输入框：彻底移除内外双层套框，合并为单层 `2px` 同心内曲率粗线（`MO` 下未聚焦雾霭青灰 `#A3B5BA` → 聚焦 100% 实色烟岚石青 `#3D6470` 配深石青主按钮；`Absolutely！` 下保留 `#DFAC98 → #A64229` 暖橙火漆框与 `#D97757` 按钮；新建对话主界面保留深色顶栏底色并消除中间 `1px` 分界线）；
  - 升级底部实时指标胶囊为上下文圆环进度与精简 4 行矿石色悬停卡片。
- **外观界面原生五段式主题胶囊 `[ A | ✳️ | MO | 📖 | 🌙 ]` 与 `<1ms` 原版旁路（`core/runtime.js` / `core/theme.css`）**：
  - 在「系统设置 → 外观界面」集成 `A 原版配色`（Antigravity 流线四色渐变标）、`✳️ Absolutely！`、`MO 莫兰迪色`、`📖 暖纸深色`、`🌙 深色` 五段唯一高亮胶囊，内置点击后指针停留原生英文气泡防逃逸压制；
  - 将 `@font-face` 抽离至永不卸载的 `#ag-font-faces` 常驻样式表，切入 `A 原版配色` 时直接通过 `style.disabled = true` 硬件级旁路主题与字体覆盖（切换耗时 `<1ms`，根治 Skia/DirectWrite 字形图集重建缺字），并自动清理 `Swarm` 插件子帧残留内联变量恢复官方原貌。
- **外观界面独立 `[ EN | 中文 ]` 零重刷二元语言热切换与 `1,965` 条零碰撞汉化（`core/runtime.js` / `core/daemon.mjs` / `core/i18n.json`）**：
  - 在外观 `.agy-card` 新增「界面语言 / Language」`[ EN | 中文 ]` 切换行（预留 `installedLocale` 扩展槽位）：切至 `EN` 即刻断开 `MutationObserver` 实现常时零监听开销、无损还原全页文本与属性并同步指标胶囊/`Swarm` 子帧；切回 `中文` 毫秒级全量重扫恢复，无需重新编译注入包；
  - 补齐子 Agent 全视图、蜂群协作者（`Swarm Worker`）、最大化面板等副栏文案至 **`1,965` 条**（通过 Windows PowerShell `5.1` `ConvertFrom-Json` 零碰撞校验），修复 `subagent-node` 复数 `'s'` 剥离对 `(12s)` 耗时的误伤并保护用户自定义子 Agent 名称不被误翻。
- **双端渲染性能与系统稳健性收口（`core/theme.css` / `core/daemon.mjs` / `core/runtime.js`）**：
  - 全面清除 `body:has()` 与全局 `:nth-child():has()` 桶并为侧栏虚拟滚动容器补齐不透明实色底，根治快速上下滚动白屏闪烁并将单帧样式重算峰值再降 `40%`；
  - 收敛 `--nux-focus-ring` 与下拉菜单 `Esc` `returnFocus` 伪焦点橙框（保留纯键盘柔和底色提示），将胶囊容器改为 `overflow-x: clip; overflow-y: visible` 防描边裁切；
  - 为 Windows 配置落盘抽象 `atomicWriteTextFileSync`（`EPERM`/`EBUSY` 5 次短退避重试与兜底写盘），升级 Windows 11 顶栏菜单实色优先 `TitleBarOverlay` 五态同步。

---

## [v5.5.5] - 2026-11-22

> **适用版本**：Antigravity `2.34.0+` / `2.33.x`（向下完全兼容 `2.32.x` / `2.31.x` / `2.30.0`）  
> **社区致谢**：特别感谢 [@shixiaogaoya](https://github.com/shixiaogaoya)（[PR #30](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/30) 与 [PR #32](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/32) 修复 Windows 计划任务安装后至下次登录前的 5 分钟保活触发盲区、补齐致命异常/启动恢复落盘日志、削减 `--keep-alive` 健康检查构建开销并解除后台 `spawn` 工作目录锁定）的代码贡献！

### Fixed, Perf & Localization（Windows 5 分钟计划任务保活全时段闭环、健康检查减负、`2.34.0` 编排器汉化补齐与 MIT 开源协议声明）
- **Windows 计划任务 `TimeTrigger` 5 分钟保活闭环与 `doctor` / `install` 任务完整性自检（`install.mjs`，合入 [#30](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/30)）**：
  - 将 `AntigravityThemeDaemon` 计划任务的 `PT5M` 周期重复从 `<LogonTrigger>` 独立迁移至 `<TimeTrigger>`（省略 `<Duration>` 无限期重复），修复在已登录会话中执行 `install` / 升级后至下次注销或重启前守护进程意外退出无人拉起的盲区；同步新增 `<SessionStateChangeTrigger>`（`SessionUnlock` 锁屏解锁补拉）与 `<StartWhenAvailable>true</StartWhenAvailable>`；
  - 新增 `inspectWindowsTaskXmlTriggers` 与 `inspectWindowsKeepAliveTask`：在 `doctor` 诊断报告中输出 `keepAliveTask` 状态，并在旧版管理员创建任务无法覆盖、缺少定时重复触发器或任务被全局禁用（`<Settings><Enabled>false</Enabled>`）时在 `install` 中显式告警并返回非零退出码指引修复。
- **守护进程 `--keep-alive` 健康检查减负、后台 `spawn` 工作目录脱钩与崩溃/恢复全链路落盘（`core/daemon.mjs` / `install.mjs`，合入 [#30](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/30) & [#32](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/32)）**：
  - 将 `--keep-alive` 模式下的 `rebuildBundleIfNeeded()` 延后至单实例 PID 锁接管之后执行，消除主守护进程存活时每 5 分钟健康检查无谓拼装 `core/*` 与 `user/*` 的 I/O 空转（单次探测耗时降低约 `12.7%`）；
  - 为 `install.mjs` 中全部 3 处 `detached: true` 后台进程拉起路径显式指定 `cwd: os.homedir()`，防止长驻进程继承并锁死调用终端所在的临时或项目目录；
  - 新增 `process.on('uncaughtExceptionMonitor')` 与非零退出码旁路日志记录（不改变原生崩溃退出语义），并在守护进程接管 PID 锁启动时落盘记录启动方式与前任 PID 状态至 `%TEMP%\ag-theme-daemon.log`。
- **`2.34.0` 编排器漏译补齐与开源协议声明（`core/i18n.json` / `LICENSE`）**：
  - 补齐「系统设置 → 模型 → 编排器设置」说明文案与对话框模型选择器编排器行悬停气泡两处漏译，基准词典扩充至 **`1,942` 条**；
  - 仓库根目录与发行包正式补充 **MIT `LICENSE`** 开源许可协议文件。

---

## [v5.5.4] - 2026-11-22

> **适用版本**：Antigravity `2.34.0+` / `2.33.x`（向下完全兼容 `2.32.x` / `2.31.x` / `2.30.0`）  
> **核验基线**：macOS `2.34.0` (`534` 实机会话库 · `968 MB` SQLite 压测) × Windows 11 `2.34.0.0` (`Node 22.14.0` · `WSL2 UNC` · `CP936` · `DirectWrite` `W554-Check 1 ~ 5` `28/28` 真机全绿) × 内部 `Claude Opus 5.5 High` + `Claude Sonnet 5.5 High` 双轮对抗审阅  
> **社区致谢**：特别感谢 [@shixiaogaoya](https://github.com/shixiaogaoya)（[PR #28](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/28) 修复 Token 统计面板长标题/模型列溢出与热力图浮层粘滞、新增新版 Orchestrator 规划步归因与 Windows WSL2 休眠免唤醒会话扫描）以及 [@ghang](https://github.com/ghang)（[PR #25](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/25) Token 统计面板底座）的代码贡献！

### Perf & Fixed（「Token 统计」全链路毫秒级加速、磁盘持久化索引、Node 22.14 GC 崩溃根治、Windows WSL2 异步零唤醒探测与双端渲染器零闲置开销）
- **「Token 统计」SQLite 扫描、Node `22.13~22.14` 崩溃根治、磁盘持久化缓存与归因精度全面升级（`core/daemon.mjs` / `install.mjs`）**：
  - **92% SQLite 溢出页 I/O 削减、Node `22.14` V8 GC 防崩与活跃会话增量追加**：保留完整 `steps.metadata`（100% 无损保留超大 `metadata` 下的 `f=4` `tool_call` 与 `exit_plan_mode` 规划归因），通过 SQL `CASE` 跳过占总库体积 92% 的 `step_type = 132` 冗余 `step_payload` 溢出页，并统一采用 `.all()` 消除 Node.js `v22.13 ~ v22.14` 下 `StatementSync.iterate()` 链式临时包装器遭 V8 GC 提前析构引发的 `0xC0000005` 原生崩溃（`F-W554-1`）；对 0 调用空库直接短路，对近 24h 活跃库按 `WHERE idx >= ?` 配合冻结行 `hex` 锚点校验（精准防 Undo 重写漏算与 `planTimeline` `idx` 覆盖漂移）仅增量重读尾部新增步骤；
  - **带 `cacheSalt` 的单飞异步原子磁盘缓存（`.cache/token-analytics-index.json`）**：在 `10 分钟` 空闲内存 GC 或守护进程重启后直接从本地索引秒级恢复（macOS `534` 库重开耗时从 `2,200ms` 压至 **`~20ms`**，Windows 11 `58` 库重开 **`19.3ms`**）；内置 `TA_CACHE_SALT` 算法指纹校验（升级自动失效重算）、损坏 JSON 自动自愈、单飞防抖落盘、Windows Defender 文件锁 `EPERM`/`EBUSY`/`EACCES` 异步退避重试、`runTokenAnalyticsQuery` 悬空 Promise 防崩保护、`--safe-mode` 豁免，以及按住 `Shift` 点击「刷新」强制忽略磁盘缓存全量重算（`uninstall` 自动清理 `.cache/`）；
  - **精准场景与新模型映射修正**：将 `memory`（记忆与上下文整理）收窄为仅解析工具 JSON 入参中的目标路径字段（`Path` / `TargetFile` / `uri`），彻底消除正文提及关键词导致的 `77.8%` 假阳性；补齐 `gemini-pro-orchestrator-argon`（`M47`）与 `gpt-oss-120b-medium` 映射；合并守护进程内重复 Protobuf 解码器并将 IPC 回包升级为缓存化 `JSON.parse("<escaped>")` V8 快速通道。
- **Windows WSL2 零阻塞异步探测、空闲零子进程守卫与跨盘 SQLite Staging 基库复用（`core/daemon.mjs`，合入并深度加固 [#28](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/28)）**：
  - **异步 SWR 探测 + 非 WSL 空闲零子进程 + `Stopped` 休眠零唤醒（`F-W554-2`）**：新增 `inspectWin32WslProbeDemand`（无 `wsl_state.json` 或客户端未挂载窗口时 **`0` 次 `wsl.exe` / `reg.exe` 派生**），将运行态探测（`UTF-16LE` BOM 清洗 + `docker-desktop*` 过滤）与 `Lxss` 注册表枚举（兼容中文 `CP936` 字节流）全面改为异步 `execFile` 单飞刷新，将 `regSig|runSig` 编入缓存键并在 `!runningWsl.ok` 或发行版休眠时严格阻断 UNC 触碰（100% 杜绝冷唤醒 `Stopped` 虚拟机），同时在 WSL 休眠离线或 `400ms` 超时退避期间自动保留既有磁盘/内存缓存中的 WSL 历史统计不闪烁清零；
  - **WSL P9 UNC 活跃大库 `O(1)` LRU 基库复用与 Checkpoint 一致性校验**：在 `withReadOnlyDb` 中按主 `.db` 签名在 `%TEMP%` 复用基库副本，流式对话期间每拍仅跨 P9 网络拷贝轻量 `-wal`（内置并发 checkpoint 主库重核、`-wal`/`-shm` 即刻清理及进程启动孤儿临时文件清扫）。
- **前端视图计算 `O(1)` 化、按需全局监听与流式零分配观察器短路（`core/runtime.js` / `core/theme.css`）**：
  - 将日期窗口过滤从逐条 `new Date()` 构造改为单次预计算 `YYYY-MM-DD` 字符串边界（含跨午夜实时时钟防漂移），缓存预置 `_searchHay` 的 `baseSessions` 视图模型并为搜索框增加 `80ms` 防抖，使搜索/排序/展开子 Agent 时零重复遍历 `facts`；
  - 将热力图 Tooltip 的 6 个 `window`/`document` 级事件监听器改为悬停显隐时动态挂载/卸载（日常编码与未悬停状态下全局监听器数量为 **`0`**）；
  - 在设置弹窗观察器中前置 `MODAL_FAST_SKIP_SEL` 短路、消除 `isOwnTokenMutation` 的 `[...addedNodes, ...removedNodes]` 数组展开分配，并收敛 `tabActive` 重绘触发条件；同时用 CSS 层叠特异度替代输入框蜡封样式中的 `:not(:has(...))` 反向子树匹配（保留 100% 双端字体与视觉表现）。

---

## [v5.5.3] - 2026-11-21

> **适用版本**：Antigravity `2.34.0+` / `2.33.x`（macOS `2.34.0` `CL=1026637980` × Windows 11 `2.34.0.0` `2.34.0-5887025308631040`，向下完全兼容 `2.33.x` / `2.32.x` / `2.31.x` / `2.30.0`）  
> **核验基线**：macOS `2.34.0` (`504` 实机会话库压测) × Windows 11 `2.34.0.0` (`CP936` · `HiDPI DirectWrite` `W553-Check 1 ~ 5` 真机全绿联合定版)  
> **社区致谢**：特别感谢 [@ghang](https://github.com/ghang)（[PR #25](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/25)「系统设置 → 本地扩展 → Token 统计」多维 SQLite 归因面板）与 [@wysxxx](https://github.com/wysxxx)（[Issue #27](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/27) 遗漏词条反馈）！

### Added, Fixed & Perf（设置弹窗「Token 统计」多维归因面板 + Antigravity `2.34.0` 双端功能漂移对齐 + 守护进程零子进程空闲短路与 Windows 自愈保活 + 渲染器观察器/样式重算/布局抖动根治 + `1,940` 条词典）
- **新增「系统设置 → 本地扩展 → Token 统计」多维增量分析面板，并完成四项生产级性能与载荷手术（`core/daemon.mjs` / `core/runtime.js` / `core/theme.css` / `user/config.json`，合入并加固 [#25](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/25)）**：
  - **多维本地轨迹归因与全预设视觉适配**：基于 `node:sqlite` 只读增量聚合本机 `conversations/*.db` 与 `conversation_summaries.db`（兼容 Windows WSL2 UNC 只读与 `400ms` 预算保护），提供加权等效 / 总 Tokens / 净新消耗 / 调用次数 4 指标切换、7/30/90/全部天窗口、26 周贡献热力图与近 14 日堆叠柱状图、具体模型与配额池（`Argon` / `Claude & GPT` / `Gemini`，补齐 `2.34.0` `Carbon` / `Neon` / `Sonnet 5.5` 映射）、6 类工作场景（工具执行 / 子 Agent / 纯对话 / 规划 / 记忆压缩 / CLI 与内部）以及支持展开子 Agent 子轨迹的会话/项目明细与低缓存命中（`<80%`）预警，无缝适配三套暖纸白天预设、`onyx` 冷碳黑与 `claude-warm` 暖纸深夜；
  - **零噪声弹窗观察器、异步分片非阻塞扫描与 `~100 KB` 动态载荷裁剪**：移除对 `document.body` 的全量 `class`/`aria-hidden` 属性监听（日常流式对话与悬停触发 `syncSettingsModal` 次数 **`0`**，仅在检测到设置弹窗节点时定向绑定 `backdropObs`）；将后端 `queryTokenAnalytics` 改造为按最新 `mtime` 优先、每 8 个未命中库或 `16ms` CPU 切片自动 `setImmediate` 让出事件循环的异步管线（预结算紧凑 `baseScenario` 使缓存内存占用缩减 `>75%`，空闲 10 分钟自动回收缓存，彻底保护实时指标胶囊与 `BrowserWatcher` 零卡顿）；同时对 `Swarm` 子 `iframe` 及 `modules.tokenAnalytics: false` 状态自动在注入前剥离 Token 统计 CSS/JS（单子帧立省 `~100 KB` 且保持统一版本哈希）。
- **修复 Antigravity `2.34.0` 双端界面漂移、上下文守卫与 `1,940` 条词典扩充（`core/theme.css` / `core/runtime.js` / `core/daemon.mjs` / `core/i18n.json`，含 [#27](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/27)）**：
  - **行内文件胶囊字体隔离与 `Quote` / `Comment` 交互上下文守卫**：针对 `2.33.0+` / `2.34.0` 将可点击文件芯片重构为 `button.inline-pill[data-uri="file:///..."] > span.select-text` 的变更，显式恢复 `[data-uri^="file:"]` / `[data-uri^="vscode-"]` 的 `Anthropic Mono` 等宽栈与 i18n 不可变排除缓存（非文件类 `.inline-pill` 保持 `Google Sans Flex` UI 栈），并将高频单词 `Quote` / `Comment` 从无上下文全局静态词表移入 `computeTextTranslation` 交互控件上下文门禁（仅翻译按钮、菜单项与划词胶囊，100% 免疫文件树与普通文本中的同名标识符）；
  - **`…` ↔ `...` 双向省略号容错、无括号模型努力度后缀与 `1,940` 条零冲突词典**：在 `dictLookup()` 底层支持单字符 `…`（`\u2026`）与三点 `...` 双向无感回退匹配，扩展 `RE_MODEL_EFFORT_LABEL` 识别 `2.34.0` 模型选择器无括号努力度标签（如 `Gemini 4 Neon Extra High` → `Gemini 4 Neon · 超高`），并合入 macOS / Windows `2.34.0` 设置新项（自动展开步骤、聊天外观、队列发送模式、代码自动格式化、命令安全名单、任务计划提醒等）与 [#27](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/27) 实机命中词条共 80 条至 **`1,940` 条**；
  - **`2.34.0` 内置浏览器三层透明打孔与 `Swarm` 子帧外链字体去重**：为 `body` 与 `.bg-sidebar` 补齐 `:not([data-has-three-layer-browser-hole="true"])`，将内嵌框打孔豁免升级为 `O(1)` 自身属性 `:not([data-has-browser-hole="true"])`；升级 `dedupFallbackGoogleFontsLink()` 识别任意原生 `Google+Sans+Flex` `<link>`，根除 `plugin://swarm--` 子帧重建时重复挂载 86 条 `@font-face`。
- **根治后台守护进程空闲 CPU 空转，并加固 Windows 计划任务保活、`M2` 死端口穿透与更新后 `.lnk` 自愈（`install.mjs` / `core/daemon.mjs`）**：
  - **全平台客户端关闭态 / 豁免态 `0` 子进程短路与 `BrowserWatcher` 83% 轮询降频**：macOS / Linux 基于 `SingletonLock` 软链 PID 存活预检（空闲态 `0.01ms`、**`0` 次 `ps` 派生**），Windows 基于无锁 `userDataDir/lockfile` 存在性预检（关闭态 **`0` 次 `tasklist.exe`**）；`BrowserWatcher` 在线时跳过 5/6 拍的 `/json/list` HTTP 轮询，并为 `stale_inode` 增加旧 PID 存活门控、为空会话库增加 5 分钟 `noMetaPending` 自动毕业；
  - **Windows 5 分钟无扰保活（`PT5M` + `--keep-alive`）、`M2` 死端口穿透与 `.lnk` 自动自愈**：在 Windows `AntigravityThemeDaemon` 计划任务 `<LogonTrigger>` 内新增 `PT5M` 5 分钟重复唤醒，并为 `daemon.mjs` 与启动 VBS 新增 `--keep-alive`（`--if-not-running`）标志（健康守护在线时立即 `exit(0)` 保留原 `PID` 与全量 SQLite 内存缓存，意外退出/被误杀后无黑框秒级复活）；将 `sync()` 实测可达集合 `reachableChannels` 传入 `M2` 冷启动接力以穿透崩溃残留死 `DevToolsActivePort`，按新进程启动时刻 `procBirthMs` 过滤上一轮会话残留 `.db-wal` 防误拦截，并在检测到 `Antigravity.exe` 更新签名变化或 `--updated` 重启后异步幂等自愈 5 处 `.lnk` 快捷方式参数。
- **消除渲染进程样式重算热点、大子树全页重扫与流式指标同步重排（`core/theme.css` / `core/runtime.js`）**：
  - 清零 `theme.css` 全量末尾 `*` 通配符并以 `:where(...)` 低特异度规则替代 8 重 `:not(*)` 祖先回溯（Lexical 打字祖先回溯降至 **0**）；在 `__ag_i18n_observer` 入口增加自写入 `O(1)` 短路（消除二次 `flushTranslations()` 放大），在 `dirtyRoots <= 1500` 时先做祖先去重再按顶层根阈值（`> 120`）决定是否回退全页扫描，并将指标胶囊宽度复测合批推入单次 `requestAnimationFrame`。

---

## [v5.5.2] - 2026-11-20

> **适用版本**：Antigravity `2.33.0+`（macOS `CL=1023160026` × Windows 11 `CL=1028566590`，向下完全兼容 `2.32.x` / `2.31.x` / `2.30.0`）  
> **核验基线**：macOS `2.33.0` (`Track M`) × Windows 11 `2.33.0` (`2.4x HiDPI DirectWrite` · 中文 `CP936` `W552-Check 1 ~ 4` 真机 CDP 全绿联合定版)  
> **社区致谢**：特别感谢 [@aci825223](https://github.com/aci825223)（[#19](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/19)）、[@CaramelizedCUDA](https://github.com/CaramelizedCUDA)（[#19](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/19) C++ `FontDataManager` 追踪定位）、[@we23345](https://github.com/we23345)（[#23](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/23)）、[@hyt315](https://github.com/hyt315)（[#19](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/19) 拆分字体实测、[#22](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/22)、[#24](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/24)）、[@shixiaogaoya](https://github.com/shixiaogaoya)（[#21](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/21)）与 [@CiaoBye](https://github.com/CiaoBye)（[#20](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/20)）的深度排障与代码贡献！

### Fixed & Perf（Windows 二级菜单/弹窗冻结双层根治、Browser 级 CDP 事件驱动发现、冷启动重载防误拉黑与 macOS Homebrew 稳定路径解析）
- **根治 Windows 端切换二级菜单、设置弹窗与对话时的渲染卡顿（`core/theme.css` / `core/runtime.js` / `install.mjs`，修复 [#19](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/19)、[#23](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/23)，合入并增强 [#24](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/24)）**：
  - **`win32` 跨字号零拷贝直连栈（存量 `SuperTTC` 用户零改动即刻止血）**：在 `html[data-ag-os="win32"]` 下绕过 `AgSarasaUI` `@font-face local()`（其在 Windows Chromium `LocalFontFaceSource` 下不跨字号复用 `SkTypeface`，遇 `791.4MB` `Sarasa-SuperTTC.ttc` 每新字号在 `CrRendererMain` 同步阻塞 `1.2s–10.5s`）并剔除冗余同源族名别名（`更纱黑体 UI SC` / `等距更纱黑体 Slab SC` / `Sarasa Gothic SC`），直连 `'Sarasa UI SC'` 并将 `win32` 主窗与 Swarm 子帧默认 UI 字重设为 `400`（防止 `350` 跌入 `Light 300` 发虚，跨字号切换耗时从 `~1,200ms` 压至 `3.3~5.5ms`）；
  - **拆分版 14 字重精简包上架与 `--retire-super-ttc` UTF-16 原生注册表退订（彻底释放 `23.2GB` 虚存与冷加载耗时）**：在对外公开资源仓上架 [`Windows-Sarasa-Split-SC-TTF-v1.0.43.zip`](https://drive.google.com/file/d/1iVVvZXtwUcDiHy42tJ25X6N-JlOf3l7A/view?usp=sharing)；`install.mjs` 通过 `.NET` `Microsoft.Win32.Registry` UTF-16 接口精准读取并删除 `HKCU\...\Fonts` 中 ASCII 与中文复合键名（如 `"更紗黑體 CL & 更纱黑体 SC & ..."`，规避中文 Windows `CP936` `reg.exe` 乱码残留）及 `_0.ttc` 副本，合并执行 `RemoveFontResourceW` + `WM_FONTCHANGE`。Windows 11 真机冷启动 31 组全字重/字号布局总耗时从 `23,831.8 ms` 降至 **`142.6 ms`（提速 `167.1×`）**，渲染器 `WorkingSet` 从 `4,515.1 MB` 降至 **`336.2 MB`（`-92.6%`）**；
  - **渲染器微开销同步收敛**：在宿主 `#agy-new-themes-fonts` 就绪后自动移除保底 `#ag-google-sans-flex-fonts`（消除 `document.fonts` 86 条重复字体面，并支持 `modules.googleFonts: false` 离线关闭）；为 `syncChuanbanPreset()` 增加状态签名短路（弹窗滚动锁触发 `getComputedStyle` 次数 `8 -> 0`）；为 `__ag_appearance_toggle_observer` 增加对话正文/代码/历史列表容器 `O(1)` 豁免（300 节点消息流 `toggle-group` 扫描 `301 -> 0`，设置弹窗仍 `0.3ms` 同微任务挂载）；移除 `theme.css` `win32` 等宽规则末尾的 `*` 通配符。
- **新增 Browser 级 CDP 事件驱动目标发现，并修复冷启动切端口过渡期误触发 `non_host` 永久拉黑（`core/daemon.mjs`，合入并融合加固 [#21](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/21) 与 [#22](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/22)）**：
  - 订阅 `Target.setDiscoverTargets` 将托盘重开、新建窗口与 `plugin://swarm--` 子帧挂载延迟从 `0–2.5s` 轮询压缩至毫秒级（Windows 11 真机系统托盘唤醒重开主窗 **`150.0 ms`**、Swarm 子帧 **`69.5 ms`** 即时完成注入），支持托盘 `0` 窗口态（`HTTP 200 []`）保活、`sync()` 旧快照防竞态误杀、3000ms WS 握手超时保护及 `/json/version` `Browser + User-Agent` 联合校验（放行 Electron 44 / Antigravity `2.33.0`，精准隔离 `fallbackPort` 外部 Chrome/Edge 以免误拦 M2 冷启动自愈）；
  - 将 `about:` / `chrome-error:` / `data:` 瞬时过渡文档在 `HOST_PROBE_EXPRESSION` 中识别为 `'pending'`，并在事件流与轮询共享入口统一接入 `isSkippedNonHost()` 有限退避复检（标题切入 `Antigravity` `150ms` 快速解封 + 最多 5 次 3s 重试，普通本地访客页最多 2 次 8s 复检后静默跳过）。
- **修复 macOS / Linux 下系统服务将 Homebrew Node 固化为版本化 `Cellar` 路径的问题（`install.mjs`，修复 [#20](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/20)）**：
  - 新增 `resolveStableNodeExecPath()`，动态兼容 Homebrew 标准链接公式（`Cellar/node/<ver>/bin/node -> bin/node`）、Keg-only 版本化公式（如 `node@22 -> opt/node@22/bin/node`）及 `fnm` 默认持久软链（`aliases/default/bin/node`），经 `fs.realpathSync` 严格校验同一实体后写入 `LaunchAgent` plist 与 `systemd` unit，避免 `brew upgrade node && brew cleanup` 后守护进程启动失败。

---

## [v5.5.1] - 2026-11-19

> **适用版本**：Antigravity `2.33.0+`（向下完全兼容 `2.32.x` / `2.31.x` / `2.30.0`）  
> **社区致谢**：特别感谢 [@2217173240](https://github.com/2217173240)（[PR #18](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/18)）定位并修复自定义 `contextLimit` 场景下守护进程启动阶段的暂时性死区（TDZ）崩溃问题！

### Fixed（非默认 `contextLimit` 配置下守护进程启动崩溃修复）
- **修复 `user/config.json` 中 `contextLimit` 或 `contextLimitOverride` 非内置默认值（`256000` / `0`）时守护进程冷启动即崩溃退出的缺陷（`core/daemon.mjs` / `core/manifest.json`，合入 [#18](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/18)）**：
  - 将 `lastBestEffortPayloadCache` 的声明提前至顶层同步调用 `rebuildBundleIfNeeded()` 之前（与 `metricsCache` 并列），消除启动阶段对比非默认 `contextLimit` 清理缓存时触发的 `ReferenceError: Cannot access 'lastBestEffortPayloadCache' before initialization`。

---

## [v5.5.0] - 2026-11-19

> **适用版本**：Antigravity `2.33.0+`（macOS `CL=1023160026` / Windows `CL=1028566590`，向下完全兼容 `2.32.x` / `2.31.x` / `2.30.0`）  
> **核验基线**：macOS `2.33.0` × Windows 11 `2.33.0`（`2.4x HiDPI DirectWrite` `W550-Check 1 ~ 5` 真机 CDP 全绿联合定版）  
> **核心定位**：`2.33.0` `cdpPipe` 迁移后的**单图标纯净模式 + `M1 + M2` 零侵入双保险 CDP Opt-in 启动架构** + **UI 西文原生切换 `Google Sans Flex` 可变字体引擎 × 中文更纱黑体精密字重桥接（含防脱靶保底）** + **macOS 浅色全域活字润墨与 UI 视觉字重微平衡** + **Windows `DirectWrite` 正文字重轴与多进程零开销短路加固** + **`1,860` 条零冲突词典**

### Changed & Added（`2.33.0+` 单图标 `M1 + M2` 启动接力、UI `Google Sans Flex` 迁移与防脱靶保底、macOS 全域润墨平衡与 `1,860` 条词典）
- **落地单图标纯净模式 + `M1 + M2` 双保险零侵入 CDP Opt-in 启动接力机制，根治 `2.33.0` 默认移除 `DevToolsActivePort` 导致的注入断联（`install.mjs` / `core/daemon.mjs` / `user/config.json`）**：
  - **根因背景**：Antigravity `2.33.0` 将内置浏览器操控通道切换至匿名管道 `cdpPipe.js`，主进程移除无条件 `appendSwitch('remote-debugging-port', '0')` 并在未传参启动时调用 `removeStaleActivePortFile()` 清理 `DevToolsActivePort`（显式传入 `--remote-debugging-port=0` 时则原生保留 `0o600` 端口文件）；同时 Windows `electron-updater` `quitAndInstall()` 更新重启会以 `--updated --force-run` 吞掉快捷方式参数；
  - **M1（单图标原地打标与一键平滑接力 `relaunch`）**：Windows 端自动幂等扫描并原地修补桌面、公共桌面、开始菜单与任务栏 5 处 `Antigravity.lnk` 快捷方式参数（支持 UTF-8 中文用户名/桌面目录与 `CloseMainWindow() + WaitForExit(1800)` 优雅刷盘退出），Linux 端写入 `~/.local/share/applications/antigravity.desktop`；macOS 端默认采用**单图标纯净模式**（不生成第二个应用图标，仅在显式传 `--with-launcher` 时才按需生成带 `LSUIElement` 的启动器，默认安装时自动注销并回收历史 `(Theme).app`）；新增 `node install.mjs relaunch [--channel ...] [--force]` 子命令（默认内置 15s `.db-wal` 活跃对话防误杀门禁、SingletonLock 释放等待与重注验收）；
  - **M2（后台守护进程早期冷启动无感自动接力 `cdpAutoRelaunch` + Windows 双层零开销短路 + `sidecar_sdk` 伴生进程过滤）**：当 `daemon.mjs` 处于 0 活跃 CDP 目标时（Windows 端内置 `exemptedHostPidByChannel` 内存级 `0.02ms` 短路 + `knownNonHostPids` 同名渲染子进程缓存，实现空闲态 **0 次 `tasklist`、0 次 PowerShell**，并在全平台精准过滤 `--import=|sidecar_sdk|--ms-enable-electron-run-as-node` 插件伴生进程防误判），若探测到无 `--remote-debugging-port` 启动的客户端处于严苛冷启动窗口内（常规启动 `<= 12s`、更新重启 `--updated <= 25s`）、近 15s 无活跃会话 `.db-wal` 写入且未触发 60s 冷却防死锁，自动优雅终止并补挂 `--remote-debugging-port=0` 接力拉起；对运行已超窗口期的存量会话严格豁免（每 PID 仅输出单行提醒，绝不刷屏、绝不误杀）。
- **UI 西文排版全面切换至官方原生 `Google Sans Flex` 可变字体引擎，内置防脱靶加固并保留更纱黑体与对话正文 `Anthropic Serif`（`core/theme.css` / `core/runtime.js` / `install.mjs`）**：
  - 移除 `Anthropic Sans` `@font-face` 与 UI 负字距覆盖，完整放行官方 `Google Sans Flex` 的可变字重阶梯（`350 / 450 / 550 / 650`）、`wdth: 92`、`ROND: 0/20` 与 `slnt: -10` 光学斜体轴（同时保留用户切换官方 `Inter` 偏好的分支）；
  - **防脱靶保底设施（`#ag-google-sans-flex-fonts`）**：无论宿主因历史 `System UI` 旧存档、VS Code `settings.json` 自定义 `font.family`、`hasEditor` 编辑器标签页还是 `Swarm` 独立子帧而漏挂 `#agy-new-themes-fonts` 或拔掉 `data-agy-font`，运行时均自动补挂 `Google Sans Flex` 字体表并保底驱动 `body:not([data-agy-font="inter"])` 字宽/字重轴（同时严格隔离 Monaco、Xterm、KaTeX 与图标字体）；
  - 新增内部桥接族 `AgSarasaUI` `@font-face`（`100..299 -> Light`、`300..499 -> Regular`、`500..639 -> SemiBold`、`640..900 -> Bold` 及其斜体），紧随 `'Google Sans Flex', 'Google Sans'` 之后、排在 `system-ui / Segoe UI` 之前，彻底解决官方 `350` 字重导致 `Sarasa-SuperTTC` 向下误落 `Light (300)` 发虚及 Windows `FontLink` 微软雅黑截胡两大隐患；
  - 对话正文与 Markdown/Artifact（`[data-markdown-root]` 等）100% 保持 `Anthropic Serif` + `Sarasa Mono Slab SC` 经典书卷衬线，局部隔离外层 `wdth: 92` 窄轴污染，并在 Windows `DirectWrite`（`html[data-ag-os="win32"]`）下为 `<p> / <li> / <blockquote> / <td>` 全量补齐 `'wght' 400/500/600, 'opsz' 16` 轴驱动，防止子节点回落 `300 Display Light`。
- **macOS 浅色模式全域活字润墨与 UI 视觉字重微平衡（严格限定 `html[data-ag-os="darwin"]`，Windows 保持零改动）（`core/theme.css`）**：
  - 采用自适配文字本身颜色的 `color-mix(in srgb, currentColor ..., transparent)` 微光晕，为 macOS `CoreText` 暖纸浅色模式下的 UI 全局、对话正文与 Markdown 标题/加粗赋予温润活字纸面压印感（代码块、Monaco 编辑器、终端与微字号指标胶囊保持零阴影锐利边缘）；
  - 针对润墨带来的笔画光学扩张，精细微调 macOS 浅色 UI 初始字重（UI 标准字重极轻微下调 `350 -> 340` / 侧栏行 `400 -> 388`，UI 中黑与加粗字重适度收细 `450 -> 430` / 控件 `500 -> 455` / 选中项 `520 -> 488` / UI 粗体 `650 -> 545~560`），兼顾纸墨温度与笔画呼吸感。
- **修复 `2.33.0` 移除 `data-newux-theme="onyx"` 后的选择器失配与 `doctor` 假绿盲区（`core/theme.css` / `install.mjs`）**：
  - 为浅色/深色/暖炭深色侧栏选中项 `.agy-sidebar-row[data-selected="true"]` 与 `.surface-composer-card` 补齐无 `data-newux-theme` 的 `body[data-agy-theme]` 并列选择器，防止 `2.33.0` 新增原生内阴影微框穿透暖纸侧栏；
  - `node install.mjs doctor` 按通道精确核对运行中主进程参数与 `cdpStatus`（`ready` / `missing_opt_in_flag` / `app_not_running`），未带端口运行时明确返回 `ok: false` 与 `remediation` 引导，消除静默假绿。
- **扩充静态汉化词典 70 条至 `1,860` 条（`core/i18n.json`）**：
  - 覆盖 `2.33.0` 新增插件组合包（`Bundles`）、内置浏览器数据与按站点管理 Cookie、快捷键方案（`Keybinding Scheme`）、外观字体 `System UI` / `Appears larger on mobile`、支线提问插入主对话、语音听写麦克风状态、虚拟机初始化流程（`Setup Script`）与蜂群回放对比文案，严格保持 0 大小写与弯直引号碰撞。

---

## [v5.4.3] - 2026-11-18

> **适用版本**：Antigravity `2.32.2+` / `2.32.1`（`CL=1022991777`，向下完全兼容 `2.32.0` / `2.31.x` / `2.30.0`）  
> **核验基线**：macOS `2.32.2` × Windows 11 `2.32.2`（Electron `44.9.1` `wcv` 三层堆栈、多路平铺分屏、`/btw` 支线提问与子 Agent 侧栏实时指标胶囊、`Gemini 4 Carbon` 512k 动态上下文及全链路 CDP 断言验收）  
> **社区致谢**：特别感谢 [@CaramelizedCUDA](https://github.com/CaramelizedCUDA)（[Issue #16](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/16) · [PR #17](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/17)）对多路分屏、`/btw` 支线提问侧栏独立指标胶囊与窄栏动态折行阈值的完整根因分析与高质量实现！

### Fixed（多路分屏/`/btw`/子 Agent 侧栏独立指标胶囊、Swarm 深色预设瞬时中继、冷启动自锁修复、历史标题隔离与标题补丁交互复制闭环）
- **支持双/三/四分屏对话、`/btw`（支线提问）与子 Agent 侧栏对话标签页独立实时指标胶囊及窄分屏动态折行（`core/daemon.mjs` / `core/runtime.js` / `core/theme.css` / `install.mjs`，合入 [#17](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/17) 修复 [#16](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/16)）**：
  - 将单输入框单例挂载升级为全输入框遍历（`getAllInputBoxes()` + `.ag-live-metrics-pill`，仅当前聚焦面板保留唯一 `#ag-live-metrics-pill` 向后兼容），通过 `conversation-view[data-cascade-id]`、`side-question-tab-conversation[data-cascade-id]`、`subagent-tab-conversation[data-cascade-id]`（含 `[data-media-drop-scope="subpane"]`）及 `[data-active-tab-id^="side_question__"]` / `[data-active-tab-id^="subagent_convo__"]` 精准绑定各分屏、`/btw` 与子 Agent 标签页独立会话（未发送空白草稿与混合新建首页零串染，无模型选择器面板自动隐藏胶囊左分割竖线），并基于 `WeakMap` 隔离各面板 `ResizeObserver` 与悬浮详情卡（无缝兼容标题外挂 `160ms` 复制按钮悬停桥接，流式刷新期间自动保持 `✓ 已复制` 状态不冲刷）；
  - `daemon.mjs` 将每个 CDP 目标的标量订阅升级为 `watchedCascadeIds[]` 与 `perCascadeState` 映射表，单拍批量推送多路会话指标；`runtime.js` 依据胶囊自然 `scrollWidth` 动态上调 `middle -> bottom` 折行阈值（保留 `+16px` 滞回与极窄单行省略兜底），根治窄分屏下 `+N sub` 被过早截断的问题。
- **加固 `plugin://swarm--` 子帧 `darkPreset`（📖 ↔ 🌙）`<1ms` 瞬时同步与重载/损坏配置防回退保护（`core/daemon.mjs` / `core/runtime.js`）**：
  - 新增 `targetDarkPresets` 宿主预设状态表、`resolveParentDarkPreset()`、`syncDarkPresetToChildIframes()` 与 `window.__ag_set_host_dark_preset` / `window.__ag_host_dark_preset` 预置契约，同步写入子帧 `NewDocument` 注入签名，彻底消除切换「Claude 暖纸深夜」时的 ~200ms 异色闪烁以及 `--safe-mode` 或 `user/config.json` 损坏保护态下新开/重载子帧回退冷碳黑的分裂缺陷。
- **修复 `coldBootHealer` 二次复检（`attempt === 2`）被自身 `HEAD /main.js` 探测条目污染导致自锁 `no-perf-entry` 的缺陷（`core/runtime.js`）**：
  - 根治第 1 轮 `fetch('/main.js', { method: 'HEAD' })` 向 `PerformanceResourceTiming` 写入 `initiatorType: "fetch"`（`decodedBodySize: 0`）后，第 2 轮复检 `entries[entries.length - 1]` 误取 0 字节 `HEAD` 条目而提前退出（`skippedReason: "no-perf-entry"`）的隐藏缺陷；
  - 新增 `resolveInitialMainBundleSize()` 优先筛选 `initiatorType === 'script'` 非零条目并在模块初始化时持久化快照 `window.__ag_coldboot_initial_main_size`，同时免疫长会话 250 条 `ResourceTiming` 环形缓冲淘汰。
- **升级中文标题外挂状态提示与悬浮详情卡「一键复制修复命令」闭环（`core/daemon.mjs` / `core/runtime.js` / `core/theme.css`）**：
  - 修正 `daemon.mjs` 对 `antigravity-zh-title-patch.py` v2.1 输出 `中文标题补丁写入磁盘成功` 的自动修补日志识别；
  - 针对客户端自动升级（如 `2.32.2`）后的 `tcc_blocked`（macOS「App 管理」权限拦截）与 `stale_inode`（磁盘已修补但后台 `language_server` 仍驻留旧镜像）两类状态，重构 `#ag-live-metrics-tooltip .ag-tt-warn` 告警卡片：支持完整自动换行防截断、清晰说明拦截/重载原因、展示完整可执行终端命令，并新增 `160ms` 悬停桥接与 `.ag-tt-copy-btn` **「复制命令」一键交互按钮**（无告警时继续保持 `pointer-events: none` 零遮挡）。
- **补齐历史对话列表 `[data-testid="conversation-row-history"]` 汉化隔离保护与排版对称（`core/runtime.js` / `core/daemon.mjs` / `core/theme.css`）**：
  - 同步排除 `[data-testid="conversation-row-history"]` 下的会话链接 `aria-label` 与 `.truncate` 标题节点，防止用户在历史对话列表中的英文会话标题（如 `Settings` / `Overview` / `Tasks`）被词典误翻。
- **新增 macOS / Linux `LaunchAgent` 后台日志体积原位自截断保护（`core/daemon.mjs`）**：
  - 针对 `2.32.2` 切换会话重建 `plugin://swarm--*` OOPIF 子帧产生的挂载日志，每 ~60s 巡检 `/tmp/antigravity-font-daemon.log`（及 `.err`），超过 `256 KB` 时保留最新 `64 KB` 完整行原位覆写（保持相同 `inode`，兼容 `O_APPEND` 句柄），杜绝长周期常驻日志无限膨胀。

### Added（Antigravity `2.32.2` 与 `Gemini 4 Carbon` 模型矩阵汉化扩充至 `1,790` 条）
- **新增 50 条 `2.32.2` 静态 UI 词条至 `1,790` 条（`core/i18n.json`）与 5 组精准动态规则（`core/runtime.js`）**：
  - 补齐账号与订阅页后端动态下发文案（`Your Plan`、`Your Plan: <Tier>` → `当前套餐：<Tier>`、`You are subscribed to the best Google AI plan.`、`Available AI Credits: <N>`、`Invite a Friend`、`Authenticated via / Managed by Enterprise Gateway`）、模型低配额告警（`Your quota for this model is running low.`）、Best-of-N 退出反馈问卷全套 8 条、MCP 参数重启说明、Google Drive `@drive:` 指引、远程会话手机扫码接续及校验超时提示，保持 100% 原始 JSON 零重复键、零大小写与弯直引号碰撞；
  - 新增 `RE_MODEL_EFFORT_LABEL` 并扩展 `RE_EFFORT_SUFFIX` / `EFFORT_MAP`（在 `Best of N` 多选、模型选择器 `aria-label`、单档位模型行与配额弹窗中自动将 `Gemini 4 Carbon (Minimal)` / `Gemini 4 Carbon (Medium)` / `GPT-OSS 120B (Medium)` / `Gemini 4 Hydrogen (XHigh)` 译为 `(最低)` / `(中)` / `(超高)`）及 `RE_SUMMARY_EXITED_CODE` / `RE_EXITED_CODE_ONLY`（将聊天流失败命令状态尾巴 `· Exited with code <N>` 实时译为 `· 退出码 <N>`）。

---

## [v5.4.2] - 2026-11-17

> **适用版本**：Antigravity `2.32.1+` / `2.32.0`（向下完全兼容 `2.31.x` / `2.30.0`）  
> **核验基线**：macOS `2.32.1` × Windows 11 `2.32.1`（`W542-Check 1 ~ 4` 真机验收 + `Claude Sonnet 5.5 High` 对抗性代码审查闭环）双端联合发版  
> **社区致谢**：特别感谢 [@honlam996](https://github.com/honlam996)（[Issue #14](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/14) · [PR #15](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/15)）对 `plugin://swarm--` 跨进程子帧双向主题失步的精准根因定位与高质量实况中继实现！

### Fixed（`plugin://swarm--` 跨进程子帧实时主题中继、判据重排、浅色内联变量兜底与配置防覆写加固）
- **宿主主窗口 → `plugin://swarm--*` OOPIF 子帧实时主题同步与零闪白预置（`core/daemon.mjs` / `core/runtime.js`，合入 [#15](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/15) 修复 [#14](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/14)）**：
  - `daemon.mjs` 将 `sync()` 与 `__agSetDarkPreset` 热重注编排为「先同步父级 `page`、后同步子级 `iframe`」，按 `parentId` 链路与所属通道（`stable` / `insiders` 严格隔离，支持同通道多窗口精确归属与断链同通道自愈）将主窗口真实解析主题通过新增 CDP 绑定 `__agSyncHostThemeMode` 即时中继至下属 Swarm 子帧（`<300ms`），同步串行预置子帧 `NewDocument` 脚本消除 `THEME_MODE_INHERIT` 下新开/重载子帧闪白，并在 `~15s` 心跳对账中补齐 `NewDocument` 脚本超时自愈；
  - `runtime.js` 修正 `IS_SWARM_PLUGIN_FRAME` 判据优先级（守护进程实况中继 `__ag_host_theme_mode` > `config.json` 显式 `dark/light` > 内联 `--background` 亮度 > `data-theme="dark"` > `systemPrefersDark`），剔除对 Swarm 前端初始默认 `<html data-theme="light">` 的误信，同步维护子帧 `colorScheme` 与原始 `data-theme` 快照并在 `enabled: false` 无损卸载时完整清理还原。
- **Swarm 插件子帧白天模式次级表面变量兜底（`core/theme.css`）**：
  - 在 `html[data-ag-page-type="plugin"]:not([data-ag-theme-mode="dark"])`（及 `vintage-deep` 复古暖棕变体）下补齐 `--primary-foreground`、`--secondary`、`--muted`、`--placeholder`、`--error` 覆盖，零侵入主窗口样式，彻底消除深切浅后残留深色半透明内联变量透出问题。
- **`user/config.json` UTF-8 BOM 兼容与异常 JSON 防覆写保护（`core/daemon.mjs` / `install.mjs`）**：
  - `readJsonSafe`、`persistDarkPresetToUserConfig` 与 `install.mjs` 自动剥离 Windows 记事本写入的 UTF-8 BOM（`\uFEFF`）；当用户正在手动编辑 `user/config.json` 导致临时语法不完整或文件被锁定时，外观面板点击 📖 / 🌙 按钮自动跳过落盘并清理 `.tmp-*` 临时文件，100% 保护已有 `themeVars` / `modules` 自定义配置零丢失。

---

## [v5.4.1] - 2026-11-17

> **适用版本**：Antigravity `2.32.1+` / `2.32.0`（向下完全兼容 `2.31.x` / `2.30.0`）  
> **致谢跟进**：围绕 [@CaramelizedCUDA](https://github.com/CaramelizedCUDA)（[Issue #13](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/13)）共创的 `claude-warm` 暖纸深夜预设补充客户端原生 UI 一键切换闭环！

### Added（「系统设置 → 外观界面」原生四段式胶囊 📖 书卷一键切换钮与自动持久化记忆）
- **新增客户端原生外观面板「暖纸深色 (📖)」可视化切换按钮（`core/daemon.mjs` / `core/runtime.js` / `core/theme.css`）**：
  - 在「系统设置 → 外观界面 → 主题模式」右侧的 `[data-slot="toggle-group"]` 胶囊中，采用末尾物理追加 + CSS Flexbox `order` 排序（100% 保护 React Fiber 前序兄弟节点指针），在 **☀️ 浅色** 与 **🌙 深色** 正中间无损嵌入同规格官方 `MenuBookIcon` **📖 书卷按钮**，形成四段式胶囊 **`[ 🖥️ | ☀️ | 📖 | 🌙 ]`**（悬停浮现不受 `.agy-card` 裁切的「暖纸深色」气泡）；
  - **0ms 瞬切与自动落盘永久记忆**：点击 **📖 书卷** 即刻切换至 `"darkPreset": "claude-warm"`（若当前在浅色或跟随系统模式，自动联动客户端切入底层真 `Dark` 模式，圆底高亮单独亮在 **📖** 上），并通过新增 CDP 绑定 `__agSetDarkPreset` 原子写回 `user/config.json` 并广播同步所有窗口与 `plugin://swarm--` 子帧；点击 **🌙 月亮** 即刻切回原版冷碳黑 `"onyx"` 并落盘；当 `enabled: false` 时完整清理还原原生三键胶囊。

---

## [v5.4.0] - 2026-11-17

> **适用版本**：Antigravity `2.32.1+` / `2.32.0`（向下完全兼容 `2.31.x` / `2.30.0`）  
> **核验基线**：macOS `2.32.1` × Windows 11 `2.32.1`（`winsqlite3.dll` 四斜杠 VFS 实证、内置浏览器 `127.0.0.1` 零误注、`claude-warm` 原生标题栏联动与真·中完整性 `S-1-16-8192` 全链路验收）双端联合发版  
> **社区致谢**：特别感谢 [@CaramelizedCUDA](https://github.com/CaramelizedCUDA)（[Issue #11](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/11) · [PR #12](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/12) · [Issue #13](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/13)）、[@lkw0831](https://github.com/lkw0831)（[Issue #10](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/10)）、[@suiahae](https://github.com/suiahae)（[Issue #8](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/8)）、[@peterhon168](https://github.com/peterhon168)（[Issue #9](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/9)）及 [@Misaka1ooo6](https://github.com/Misaka1ooo6) 的详尽复现、源码级根因定位与高质量代码贡献！

### Added（可选同族深色预设 `darkPreset: "claude-warm"` 与 `darkThemeVars` 定制）
- **新增可选深色模式预设 `darkPreset`（默认保持 `"onyx"` 零变化，新增 `"claude-warm"` 暖纸深夜，合入 [#13](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/13)）**：
  - 在 `user/config.json`（及 `install.mjs install --dark-preset <onyx|claude-warm>`）新增可选字段 `"darkPreset"`：缺省或设为 `"onyx"` 时 100% 保持原版冷碳黑 + `#2F71E3` 品牌蓝；设为 `"claude-warm"` 时启用与白天暖纸预设同族的 **「Claude 暖纸深夜」**（`#242320` 暖炭棕画布 + `#1B1A18` 侧栏外框 + `#2B2A26` 抬升卡片 + `#F3F0E4` 柔和象牙白文字 + `#D97757` 陶土暖橙按钮/蜡封聚焦框 `--ag-dark-wax-seal-hover`/暖陶 `+N sub` 徽标），2.5 秒热重载即时联动 Windows 原生标题栏、`curtainView` 幕布底色与 `plugin://swarm--` 蜂群子帧；
  - `user/config.json` 同步支持可选 `"darkThemeVars"` 对象（注入深色作用域 `#ag-user-theme-vars`），无需手写数百行 `custom.css` 即可按需微调任意深色核心表面变量。

### Fixed（宿主独占指纹门禁、WSL2 默认发行版与双轨 WAL 读取、Windows 跨完整性 `.pid` 围栏与 `ME` SDDL 自启）
- **守护进程宿主独占指纹先探后注与 `NewDocument` 0ms 防闪白空指针修复（`core/daemon.mjs` / `core/runtime.js` / `install.mjs`，合入 [#12](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/12) 修复 [#11](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/11)）**：
  - `daemon.mjs` 对 `127.0.0.1` / `localhost` 目标先执行无副作用三态探针 `HOST_PROBE_EXPRESSION`（校验 `window.__APP_CONFIG__.productName === 'antigravity'`、跨平台 `electronNative` Preload 桥接及 `/jetbox.css` / `data-agy-theme` 独占特征，显式放行 `plugin://swarm--*` 与 `vscode-file://`），确认非宿主的内置浏览器本地网页零注入、零绑定并按 `(targetId, origin)` 缓存跳过；
  - `runtime.js` 修复 `Page.addScriptToEvaluateOnNewDocument` 极早期 `document.documentElement === null` 导致的 `line 502` 空指针异常，并在 Preload 宿主命中时通过 `MutationObserver` 微秒级瞬时挂载样式消除冷启动/强刷闪白；`install.mjs` `inspectLiveWindow()` 同步跳过内置浏览器标签页。
- **Windows WSL2 默认发行版 `Lxss` 注册表兜底与 SQLite WAL 双轨只读读取（`core/daemon.mjs`，修复 [#10](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/10)）**：
  - 修复默认 WSL 发行版下 `%APPDATA%\Antigravity\wsl_state.json` 写入 `{"distro":""}` 导致跳过探测的问题：自动从 `HKCU\Software\Microsoft\Windows\CurrentVersion\Lxss` 精确读取 `DefaultDistribution`（命中后立即终止探测，0 休眠非默认 VM 误唤醒，无 `wsl_state.json` 的纯本地用户 0 调用）；
  - 新增 `withReadOnlyDb()` 与 `canUseSqliteFileUri()` 惰性探测根治 Windows `node:sqlite` 直连 `\\wsl.localhost` 9P 文件系统必报 `database is locked (5)` 的缺陷：对无非空 `-wal` 的历史/完结子库在 `Node >= 22.15 / 24` 下走四斜杠 `file:////...?immutable=1` 零锁零拷贝按需读页（`Node 22.13 ~ 22.14` 零异常平滑走本地快照），对存在活跃 `-wal` 的实时会话库自动快照 `.db` + `-wal` 至本地 NTFS `os.tmpdir()` 读取并即时清理。
- **Windows 登录自启跨周期 `.pid` 协作围栏与非提权 `schtasks /XML` `ME` SDDL 原生创建（`core/daemon.mjs` / `install.mjs`，修复 [#8](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/8)）**：
  - 根治 Windows 重启或快速启动（`HiberbootEnabled=1`）后遗留 `.pid` 撞上系统/跨完整性进程抛 `EPERM -> 'uncertain'` 导致守护进程静默 `exit(0)` 及 `install.mjs` 重装跳过删锁的死锁：穿透 `EPERM` 执行 `tasklist` 与 Win32 `Get-Process.StartTime` 出生时间戳比对，引入 `${pid}\nSTOP` 协作式所有权围栏（`45ms` 优雅让位、`80ms` 误删自愈、启动绝不自杀）与 `128KB` 滚动诊断日志 `%TEMP%\ag-theme-daemon.log`；
  - 将 Windows 计划任务升级为携带当前用户 `<UserId>` 与中完整性 `S:(ML;;NW;;;ME)` SDDL 的单次 UTF-16LE `schtasks /Create /XML`（非提权终端 `35ms` 零报错创建并支持跨完整性双向覆盖，彻底告别降级 `HKCU\Run`）。

---

## [v5.3.0] - 2026-11-15

> **适用版本**：Antigravity `2.32.1+` / `2.32.0`（`CL=1021296516`，向下完全兼容 `2.31.x` / `2.30.0`）  
> **核验基线**：macOS `2.32.1`（`846` 真实会话库 / `320` 子 Agent 大树压测） × Windows 11 `2.32.1`（`850` 库 NTFS + `\\wsl.localhost` 慢路径压测 & `DirectWrite` CDP 真机验收）双端联合发版  
> **社区致谢**：特别感谢 [@honlam996](https://github.com/honlam996)（[Issue #3](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/3) · [Issue #4](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/4) · [Issue #5](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/5) · [PR #6](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/6) · [PR #7](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/7)）的深入定位与高质量代码贡献！

### Added（子 Agent / 本地 `/swarm` 血缘遥测聚合、动态上下文上限与 `1,740` 条 `2.32.1` 词典）
- **子 Agent 与本地 `/swarm` 派生会话血缘索引及消耗汇总（`core/daemon.mjs` / `core/theme.css`，合入 [#7](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/7) 并追加规模化加固）**：
  - 读取会话 `.db` 中 `trajectory_metadata_blob` 的 Protobuf `field 5 (parentId)` 与 `field 6 (rootId)` 构建全树血缘图，支持根会话及任意中间节点向下递归汇总全部后代子 Agent 的调用次数、输入/缓存/思考/回复 Token；
  - 底部指标胶囊新增昼夜双色 `<span class="ag-sub-badge">+N sub</span>` 徽标，悬浮详情卡新增「子 Agent (`N`)」明细行并将「累计输出量」升级为 `总计 X (主 Y + 子 Z)`；
  - **846~850 库 / 320 子 Agent 规模化加固**：将 `childMetricsCache` LRU 容量由 `256` 扩充至 `4,096`（内存 `< 600 KB`，根除 `> 256` 子 Agent 按序遍历 100% 循环驱逐，单拍热态耗时由 `105.9ms` 降至 `2.26ms`）；为冷启动目录扫描与单会话未命中缓存读取增加每拍双重预算（`<= 45 DB / 60ms`）与损坏子库负缓存，渐进排空期展示 `· 同步中` 直至精确收敛。
- **模型真实动态上下文窗口读取与缓冲型调用速率守卫（`core/daemon.mjs`，合入 [#6](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/6)）**：
  - 从 `gen_metadata` `chat(9) -> chatStart(10) -> ctxWin(4)` 动态解析模型真实上下文上限（如 `256k` / `840k` / `1M`），新增 `user/config.json` `contextLimitOverride`（三级优先级：`contextLimitOverride > maxCtx > contextLimit`），支持 2.5 秒热重载即时生效；
  - 引入 `streamRatio` 物理判别拦截工具批量刷出导致的虚高流式 `tok/s`，非流式调用在胶囊内联展示等宽 `Hold X.Xs`，并在悬浮卡区分「端到端（含等待）」与「等待 | 刷出 | 总计」。
- **Antigravity `2.32.1` 双平台全量汉化覆盖，词典扩充至 `1,740` 条（`core/i18n.json` / `core/runtime.js`）**：
  - 新增 **110 条** `2.32.1` 静态词条（`1,630 -> 1,740` 条，保持 0 原始重复键、0 大小写与弯直引号碰撞），全覆盖 Swarm 2.0 蜂群概览/时间线/纪要员视图、MCP 交互卡片、图片附件与评论草稿恢复、WSL 远程连接面板、SSH 机器切换器、Windows 终端沙盒可用性警告及设置作用域标签；
  - 新增 **28 条**精准动态正则与 **26 条** `SWARM_FRAME_ONLY_DICT` 子帧隔离短词典（保护主窗口零误伤），以及严格限定 `[data-testid="ssh-machine-switcher-status"]` 的 `Connected to <host>` 动态规则；
  - **Markdown 渲染区内嵌 UI 控件属性白名单穿透（`core/runtime.js`）**：在保持 `[data-markdown-root]` 正文/代码块文本节点与用户 `<a title>` 零遍历（流式输出 `O(1)` 零开销）的前提下，定向汉化表格操作菜单（`Table options` / `Scrollable table`）、外部链接提示（`Opens external link: ...`）及内嵌对话/插件跳转按钮无障碍提示。

### Fixed（WSL2 UNC `0-I/O` 熔断闭环、`2.32.1` `.pdf-sdk-root` / 连字修复与 macOS 标题补丁健康提示）
- **Windows WSL2 UNC 慢路径 `45s` 熔断器全链路 `0-I/O` 闭环（`core/daemon.mjs`）**：
  - 闭合 `resolveConversationDbPath`、`getDbState`、`refreshLineageIndex`（含 `!backoffSkipped` 半截扫描保护，防止误删未扫血缘节点）、`parseConversationMetrics` 与 `syncMetricsForSession` 在 `\\wsl.localhost` / `\\wsl$` 挂起时的穿透漏点，拆分 `'missing'` / `'unc_deferred'` 内部哨兵消除双平台缺失子库二次 `statSync`，冷却期内实现 `0` 次底层 UNC 文件系统阻塞调用。
- **`2.32.1` `.pdf-sdk-root` 局部字体变量穿透、全局连字恢复与 Swarm 标题字重轴保护（`core/theme.css`）**：
  - 接管 `2.32.1` `jetbox.css` `@scope (.pdf-sdk-root)` 新增的 `--sdk-font-family`、`--sdk-font-family-mono`、`--sdk-comment-font-family` 与 `--agy-gsf-fvs`；
  - 显式声明 `font-variant-ligatures: normal !important`，中和 `2.32.1` `compiled_tailwind.css` 与 `swarm_styles.css` 新增 `no-contextual` 对全局连字的继承误关，并重置 Swarm 插件子帧标题的 Google Sans Flex 专有可变轴（保护 `Anthropic Sans` 粗体渲染）。
- **macOS 本地中文标题外挂脚本非侵入健康状态感知（`core/daemon.mjs` / `core/theme.css`）**：
  - 在 `darwin` 平台且本机存在可选外挂脚本状态时，自动识别后台热更新导致的 `language_server` 内存旧 `inode` 驻留或 macOS TCC 权限拦截，在指标胶囊渲染轻量橙点并在悬浮卡底部给出单行恢复指引（Windows 与未装外挂环境零开销、零显示）。

---

## [v5.2.0] - 2026-11-14

> **适用版本**：Antigravity `2.32.0+` / `2.31.2`（向下完全兼容 `2.31.1` / `2.31.0` / `2.30.0`）  
> **核验基线**：macOS Antigravity `2.32.0` 二进制与实机 CDP 全栈零漂移核验 + `1,630` 条全词库系统性去机翻精校验收

### Changed（全词库系统性去机翻精校与五大高频术语统一）
- **环境选择器机翻修正与非 Git 目录说明补全（`core/i18n.json` / `core/runtime.js`）**：
  - 将输入框底部运行环境选择器的生硬直译 `"Local Checkout"`（原译 `本地检出`）修正为简洁准确的 **`本地`**，配套将 `"Keeps your checkout untouched"` 润色为 **`不影响当前本地目录`**，动态副标题 `Work locally on <target>` 润色为 `在本地 <target> 中工作`；
  - 补齐非 Git 普通文件夹点开环境选择器时的禁用说明与分支标签等 9 条漏翻项（`Worktrees are available for Git repositories`、`Worktrees are not available for this project`、`Worktrees are a git feature. This folder is shared as is.`、`Search past worktrees...`、`Search past workspaces...`、`Unknown Worktree`、`Base branch for new worktree`、`Worktree branch`、`Remote branch`）。
- **全界面核心术语一致性统一（`core/i18n.json` / `core/runtime.js`）**：
  - **`Artifact` 约定俗成原文保留**：废除工业机翻感较重的“交付工件 / 工件”，全界面（右侧栏标签、对话过程流式状态、设置与评论提示）统一保留 **`Artifact`**（如 `已编辑文件与 Artifact`、`正在编辑 Artifact`、`Artifact 审阅策略`），并在 `runtime.js` 新增 `joinZhVerbNoun()` 自动保持中英文间标准空格；
  - **`支线提问`（`/btw`）统一**：废除电路术语“旁路提问”，全量 15 处相关文案统一为 **`支线提问`**（如 `支线提问 (/btw)`、`新建支线提问`）；
  - **`Worktree` 统一**：消除同一菜单内“工作树”与“Worktree”半中半英混用，全量统一保留 **`Worktree`**（如 `新建 Worktree`、`在新建 Worktree 中运行`）；
  - **`Agent / 子 Agent` 统一**：全库 104 处混用的“智能体 / 代理 / 子代理 / 子智能体”及无障碍轮次角色统一为 **`Agent` / `子 Agent`**；
  - **按钮去冗余英文括号尾巴与细节硬伤修正**：清理 23 处日常按钮与预设选项后的冗余英文括号尾巴（如 `极速模式`、`自动判断`、`自动判断（预览）`、`始终直接执行`、`请求审阅`、`蜂群协作`、`协调器`、`错误反馈`，仅保留 `Best of N`、`Hooks` 等必要专名）；修正 `"Execute URLs"`（`执行网址` → `可操控网址`）、顶栏 `"Review"`（`代码审查` → `审阅`）、`"Review plans and walkthroughs"`（`演练报告` → `完成总结`）、首页问候 `"what should we build today?"`（`构建些什么` → `今天想做点什么？`），并统一 `Conversation → 对话`、`沙箱 → 沙盒`、Swarm `Narrator → 纪要员`。

### Added（Antigravity `2.32.0` 新增 UI 静态词条与动态模板全覆盖）
- **新增 34 条 `2.32.0` 客户端原生 UI 词条至 `1,630` 条（`core/i18n.json`）**：
  - 覆盖 `2.32.0` 新增的提示词跳转与备用发送快捷键（`Jump to Previous/Next Prompt`、`Submit Prompt (Alternate to Enter)`、`Code Search`）、SSH 连接与切回本机（`Connect to SSH Host…`、`Stop SSH Server…`、`Switch to This Computer`）、内置浏览器下载拦截状态（`Blocked: file type not allowed`、`Canceled`、`Interrupted`）、网页登录失败手动授权码兜底与企业账号登录向导（`Trouble signing in? Enter authorization code`、`Copy sign-in link`、`Use Business Account` 等 9 条）、终端沙盒与插件 MCP 服务启动状态徽章（`1 MCP server failed to start`、`Setup required` 等 6 条）以及 `Remote` 远程 GitHub 仓库克隆至本地向导（`Only GitHub repos are included in Remote`、`Clone to a local folder` 等 8 条），保持 100% 原始 JSON 零重复键、零大小写与弯直引号冲突。
- **新增 2 条 `2.32.0` 动态正则模板（`core/runtime.js`）**：
  - 新增 `RE_MCP_FAILED_START`（`<N> MCP servers failed to start` → `<N> 个 MCP 服务器启动失败`）与 `RE_USES_LOCAL_CLONE`（`Uses your local clone, <project>` → `使用本地克隆：<project>`）。

---

## [v5.1.9] - 2026-11-14

> **适用版本**：Antigravity `2.31.2+`（`CL=1019359392`，向下完全兼容 `2.31.1` / `2.31.0` / `2.30.0`）  
> **核验基线**：Windows 11 `2.31.2` 发版后全链路回归审计热修（Batch `#007`）+ macOS `2.31.2` 沙箱与真机 CDP 双重验收

### Fixed（Windows PowerShell 5.1 二维数组兼容、回滚安全校验与 `--target-dir` 沙箱隔离）
- **Windows PowerShell `5.1` `ConvertFrom-Json` 嵌套二维数组兼容修复（`install.mjs`）**：
  - 修复 `buildDistZip()`（`pack` 子命令）与 `runInstallFonts()`（`install-fonts` 子命令）在 Windows PowerShell `5.1` 下因 `@(Get-Content ... | ConvertFrom-Json)` 将 JSON 数组包装为单元素外层 `Object[][]` 导致的成员枚举扁平化异常（此前在 Windows PowerShell 5.1 下运行 `pack` 会必现抛出 `System.NotSupportedException`，运行 `install-fonts` 安装 `>=2` 个字体时会导致 Win32 `AddFontResourceW` 收到空格拼接路径而静默注册 `0` 个字体）；
  - `runInstallFonts()` 新增 `AddFontResourceW > 0` 真实会话注册计数（`fontRegisteredCount`）与 `SendNotifyMessage` 返回值联合校验，并补充 `--from` 指向已安装字体目录时的同路径自拷贝保护。
- **`rollback` 核心备份完整性校验与 `--sync-user` 备份目录隔离（`install.mjs`）**：
  - 修复启用 `--sync-user` 生成 `backups/<timestamp>-user/` 后，若在缺失 `core.prev` 的极端情况下执行 `rollback`，按字典序倒序枚举会误命中 `<timestamp>-user` 并将仅含用户配置的目录覆盖至 `core/` 的高危隐患；现强制排除 `-user` 后缀并通过 `isValidCoreBackup()` 校验 `daemon.mjs` 与 `runtime.js` 同时存在。
- **`--target-dir` 自定义沙箱测试目录全生命周期隔离与软链接路径等价识别（`install.mjs`）**：
  - 当显式传入非默认 `--target-dir`（且未带 `--register-service`）执行 `install`、`rollback` 或 `uninstall` 时，自动跳过全局 `~/.antigravity/argv.json` 修改、`~/.gemini/antigravity/scripts/antigravity-font-daemon.mjs` 包装脚本重写以及宿主系统 `LaunchAgent` / `systemd` / `schtasks` 常驻服务启停销毁，确保沙箱演练对正式运行环境零惊扰；
  - `isSameTargetPath()` 结合 `fs.realpathSync.native`（含父目录软链接回退）与大小写归一化，完整兼容 macOS `/tmp` ↔ `/private/tmp` 软链接及 Windows 大小写不敏感路径比对。
- **冷启动兜底包自愈器非文本 `<input>` 控件误判排除（`core/runtime.js`）**：
  - `isWindowUntouchedAndIdleForColdHeal()` 在原有 `hidden` / `checkbox` / `radio` 豁免基础上，进一步排除自带非空默认 `.value` 的 `range`（默认 `"50"`）、`color`（默认 `"#000000"`）、`button`、`submit`、`reset` 与 `file` 类型 `<input>`，避免首屏挂载滑块或取色控件时误阻断冷启动自愈。

### Added（1,587 条零冲突词典、动态人名首页问候与 Worktree / Swarm 细节汉化）
- **扩充 `2.31.2` 首页卡片与 Worktree 分支词条至 1,587 条（`core/i18n.json`）**：
  - 新增 `Local Checkout`、`New Fig Workspace`、`Unknown Environment`、`Worktree Branches`、`Configure Branches`、`Loading worktrees…`、`Announcements and tips`、`Previous card`、`Next card` 及无署名首页问候语等 12 条静态词条，保持 100% 原始 JSON 零重复键、零大小写与弯直引号冲突。
- **新增 7 条首页动态人名问候与 Worktree / Fig 工作区副标题动态汉化（`core/runtime.js`）**：
  - 支持带用户昵称的 `2.31.2` 首页问候（`Hey <name>, what should we build today?`、`Welcome back, <name>. Where should we pick up?`、`Good to see you, <name>. What's next?`）动态汉化；
  - 支持新建对话分支选择器动态副标题（`Work locally on <branch>`、`Work in <target>`、`Worktree from <branch>[, and reuse <env>]`、`Automatically create a new Fig/Piper/JJ workspace...`）及 Swarm 面板分段控件 `aria-label="File"`（`文件`）精准汉化。

---

## [v5.1.8] - 2026-11-14

> **适用版本**：Antigravity `2.31.2+`（`CL=1019359392`，向下完全兼容 `2.31.1` / `2.31.0` / `2.30.0`）  
> **核验基线**：社区 Issue `#1` / PR `#2` 实机源码核验与择优吸收 + macOS `2.31.2` CDP 全断言回归验证  
> **社区致谢**：特别感谢 [@webber181](https://github.com/webber181)（[Issue #1](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/1)）与 [@pumblus](https://github.com/pumblus)（Eric Zhou · [PR #2](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/2)）的详实排查与共建贡献！

### Fixed（冷启动内嵌兜底包无感自愈、无障碍正则修复与字体回退兜底）
- **冷启动 `embedded assets` 旧版兜底包零流量安全自愈（`core/daemon.mjs` / `core/runtime.js`）**：
  - 针对 Antigravity 冷启动期 `language_server` 先返回内置旧版兜底包（导致偶发缺失 `Remote` 远程项目入口）、约 1~5 秒后才切换至 Mendel/Fastpush 新版 `/main.js` 的官方竞态缺陷（由 [@webber181](https://github.com/webber181) 在 [#1](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/1) 定位反馈），新增受 `modules.coldBootHealer`（默认 `true`）控制的零流量安全自愈器；
  - 采用 `PerformanceResourceTiming` 已加载字节数与 `HEAD /main.js`（`ETag` 十六进制体积头 / `Content-Length`，**0 字节响应体下载开销**）比对，并在重载前强制校验六重安全门禁（仅限冷启动前 `25s` 窗口、未发生任何键盘输入/粘贴/输入法组合、所有 Lexical/输入框草稿为空、无打开弹窗或运行中任务、`sessionStorage` 单会话单次锁），通过 `daemon.mjs` `__agRequestHardReload` 绑定执行 `Page.reload({ ignoreCache: true })`（`60s` 冷却保护），彻底杜绝额外拉取 ~12MB 脚本或误清用户草稿的风险。
- **带括号权限预设名称（`Auto (Preview)`）的无障碍标签匹配修复（`core/runtime.js`）**：
  - 修复 `RE_ARIA_PERM_FIXED` 在匹配 `"Agent permissions preset: Auto (Preview), Automatically decide if commands run."` 时因模式名自身含括号被提前截断导致漏翻的正则缺陷，并补齐运行态会话行 `[data-testid="running-row-stop"]` 的 `"Stop <会话名>"` 动态无障碍标签翻译。
- **未安装更纱黑体时的输入框中文字形防点阵退化与桌面版 Anthropic 字体别名兼容（`core/theme.css`）**：
  - 在 `Anthropic Serif` / `Anthropic Sans` `@font-face` 中追加 `Anthropic Serif Text`、`Anthropic Sans Text` 及对应 `Bold` 桌面版 `local()` 别名兜底（由 [@pumblus](https://github.com/pumblus) 在 [#2](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/2) 建议，置于现有 Web 可变字体声明之后，对 Google Drive 官方字体包与 Windows `DirectWrite` 零干扰）；
  - 在输入框编辑区（Lexical / `contenteditable` / `textarea`）字体栈末尾 `monospace` 之前补充 `'PingFang SC'`、`'Hiragino Sans GB'`、`'Microsoft YaHei UI'`、`'Microsoft YaHei'`，确保未安装 `Sarasa-SuperTTC.ttc` 的 Windows 用户在输入框中文排版时优雅回退至微软雅黑，不再跌落至新宋体（`NSimSun`）。

### Added（1,575 条零冲突词典补全、`--sync-user` 安全同步开关与备用字体源指引）
- **补齐 21 条 `2.31.2` 原生漏翻 UI 词条至 1,575 条（`core/i18n.json`）**：
  - 基于 [@pumblus](https://github.com/pumblus) 在 [#2](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/2) 的提议核验并补齐跨平台对称词条：文件管理器定位（`Reveal in Finder` / `Show in File Explorer` / `Show in File Manager`）、会话已读状态与调试菜单（`Mark Read` / `Mark Unread` / `View Debug`）、项目与工作区排序筛选（`Sort Projects` / `Sort Workspaces` / `Filter` / `Display`）、思考与复制状态（`Thinking...` / `Thinking…` / `Thought Process` / `Copy code` / `Copy error messages` / `Copied` / `Stop`）及生命周期钩子事件名（`Pre/Post Tool Use`、`Pre/Post Invocation`），保持 100% 大小写与弯直引号不敏感唯一性。
- **`install.mjs install --sync-user` 可选非破坏性同步参数（`install.mjs`）**：
  - 默认继续严格保护已有 `user/` 改装层永不覆盖；当进阶用户或调试场景显式传入 `--sync-user` 时，自动先将原 `target/user/` 备份至 `backups/<timestamp>-user/`，再按 4 模板白名单同步最新 `user/` 模板（源自 [#2](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/2) 建议并加固自动备份）。
- **文档补充 `Sarasa-SuperTTC.ttc` 官方开源备用源与冷启动排障说明（`README.md` / `SKILL.md`）**：
  - 针对 `791 MB` `Sarasa-SuperTTC.ttc` 偶发触发 Google Drive 24 小时单文件下载配额限制的问题（[@webber181](https://github.com/webber181) 在 [#1](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/1) 反馈），补充 macOS（`brew install --cask font-sarasa-gothic`）与 Windows/Linux（[`be5invis/Sarasa-Gothic` GitHub Releases](https://github.com/be5invis/Sarasa-Gothic/releases)）备用获取方式及冷启动 `Cmd/Ctrl + Shift + R` 手动强刷提示。

### Contributors（本版社区贡献致谢）
- **[@webber181](https://github.com/webber181)**（[Issue #1](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/issues/1)）：定位反馈 Antigravity `language_server` 冷启动 `embedded assets` 与 Mendel/Fastpush 切换时序竞态根因及 `Sarasa-SuperTTC.ttc` Google Drive 下载配额备用源建议。
- **[@pumblus](https://github.com/pumblus)**（Eric Zhou · [PR #2](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/pull/2)）：贡献桌面版 Anthropic 字体别名映射、未装更纱时输入框中文回退、漏翻 UI 词条线索与 `install.mjs --sync-user` 参数。

---

## [v5.1.7] - 2026-11-14

> **适用版本**：Antigravity `2.31.2+`（`CL=1019359392`，向下完全兼容 `2.31.1` / `2.31.0` / `2.30.0`）  
> **核验基线**：Windows `2.31.2` 实机排障热修合流 + macOS `2.31.2` 实机 CDP 全断言回归 + `Claude Sonnet 5.5 (High)` 独立对抗审查闭环加固

### Fixed（Windows `2.31.2` 专有缺陷根治与双平台对称加固）
- **Windows `DirectWrite` 可变字体 `wght/opsz` 双轴全字重/斜体修复（`core/theme.css`）**：
  - 针对 `AnthropicSerif-*.ttf` 默认 `wght=300` 轴导致 Windows `DirectWrite` 将 `nameID 4/6` 暴露为 `'Anthropic Serif Web Text Light'` / `'AnthropicSerifWebWeb-TextLight'` 进而使 `600 900` 粗体回退至 `Sarasa Mono Slab SC` 的底层缺陷，补齐 `Anthropic Serif` 与 `Anthropic Sans` `@font-face` `local()` 全名声明；
  - 在 `html[data-ag-os="win32"]` 下显式注入 `:is(p, li, ...)` 正文（`'wght' 400, 'opsz' 16`）、`:is(i, em, .italic)` 斜体（`'wght' 400`）、`.font-medium` 中黑（`'wght' 500`）、`:is(strong, b, h1~h6, th, .font-semibold, .font-bold)` 粗体及粗斜体嵌套（`'wght' 600, 'opsz' 16`）与代码块内嵌 `normal` 还原规则，同时对 macOS `CoreText` 保持 0 干扰。
- **Windows 计划任务电池断电强杀与 72 小时时限修复（`install.mjs`）**：
  - `registerSystemService()` 在创建 `AntigravityThemeDaemon` 后通过 PowerShell `Set-ScheduledTask` 关闭 `DisallowStartIfOnBatteries`、`StopIfGoingOnBatteries`、清除 `ExecutionTimeLimit='PT0S'` 72 小时上限并设置 `MultipleInstances='Parallel'`，根治笔记本拔电休眠唤醒后守护进程失活；同步在 `install` 流程向安装目录拷入 `CHANGELOG.md`。
- **Windows/Linux `0ms` 长按连发缩放、异步 `resize` 水位追踪与欧式键盘保护（`core/runtime.js`）**：
  - 保留 macOS 主键盘 `60ms` `NSMenu` 原生菜单加速双倍跳变防抖窗口，将无原生 `NSMenu` 加速器的 Windows / Linux 及 macOS 数字小键盘与 `_` 改为 `0ms` 即时执行（彻底修复长按 `Ctrl + =/-` `e.repeat` `33ms` 周期被 `60ms` 定时器重置吞键的缺陷）；
  - 修复 `void ipcRenderer.invoke('window:zoom-*')` 异步缩放期间 `__ag_zoom_resize_fn` 水位吸收逻辑，补齐 `plugin://swarm--` 子帧小键盘 `Ctrl + Numpad0`、`_` 及中文输入法归一化转发，并收窄 `isCjkImeKey`（移除 `Dead` 重音死键）防止误伤德语 QWERTZ `Ctrl+ß` / `Ctrl+´`。
- **Windows 原生标题栏按钮 `setTitleBarOverlay` 昼夜反差同步与 `2.31.2` 主题优先级对齐（`core/runtime.js`）**：
  - 新增支持 `color-mix()` / `oklch()` 零 DOM 污染离屏解析的 `resolveCssColorToHex6()` 与仅在 `win32` 顶层窗口激活的 `syncWinTitleBarOverlay()`，实时同步标题栏最小化/最大化/关闭按钮反差，禁用/卸载（含 `<head>` 早注阶段）时精准还原宿主原生色值；
  - 修正跨版本升级场景下旧版 `localStorage['theme-mode']` 残留压过 `2.31.2` 实时 `colorScheme` 与 `hostThemeMode` 的优先级缺陷。
- **Windows WSL 会话库按需懒探测、休眠退避与双游标零重扫（`core/daemon.mjs`）**：
  - 新增基于 `%APPDATA%\Antigravity\wsl_state.json`（及 `ANTIGRAVITY_WSL_DISTRO` 环境变量）缓存、未命中短冷却负缓存与 `>400ms` 慢响应 `45s` 自动熔断退避的 WSL `\\wsl.localhost\<distro>` / `\\wsl$\<distro>` 按需懒解析（本地会话命中时 0 UNC 网络探测，避免休眠 WSL2 VM 被轮询唤醒或阻塞主线程），并合并 `getDbState` 消除单轮重复 `statSync`。
- **Windows 守护进程三态 PID 防误杀、字体占用容错与 `.NET ZipFile` 打包（`install.mjs` / `core/daemon.mjs`）**：
  - `checkDaemonPidState()` 引入 `'confirmed' | 'not_daemon' | 'uncertain'` 三态校验与 `12s` WMI 超时重试，既杜绝系统重启后 PID 复用误杀无关 `node.exe`，又防止登录高负载超时误删 `.pid` 制造孤儿双守护进程；
  - `install-fonts` 捕获客户端运行期 `EBUSY/EPERM/EACCES` 字体内存映射锁并归入 `skippedLocked`，通过 `25s` 超时的 `gdi32!AddFontResource` 与异步 `SendNotifyMessage(HWND_BROADCAST, WM_FONTCHANGE)` 即时广播刷新；
  - `buildDistZip()` 双端共享 `user/` 4 模板白名单，Windows 下采用 `.NET System.IO.Compression.ZipFile` 原生流式生成 POSIX `/` 路径规范压缩包，彻底告别 `Compress-Archive` 30 秒卡顿与反斜杠归档污染。

### Added（Swarm 隐藏预加载感知、弯引号归一与 1,554 条词典扩充）
- **`plugin://swarm--` OOPIF 顶层重注入与宿主 `config.json` 主题兜底（`core/daemon.mjs` / `core/runtime.js`）**：
  - 修复 `daemon.mjs` `Page.frameNavigated` 在 OOPIF 子帧上因携带 `frame.parentId` 漏触发重注入的问题；
  - `daemon.mjs` 新增 `~/.gemini/config/config.json` `userSettings.themeMode` `mtime` 缓存读取并注入 `bootPayload.hostThemeMode`（纳入热更新签名），解决 Swarm 面板隐藏预加载期 `hostLum === null` 时的初始深浅色对齐。
- **弯引号（`\u2018`/`\u2019`）双向归一化与 1,554 条零冲突词典（`core/i18n.json` / `core/runtime.js`）**：
  - `dictLookup()` 新增 `DICT_APOS` 双向弯单引号（`’`/`‘` ↔ `'`）归一化映射（同时兼容宿主弯引号 DOM 与用户 `i18n.override.json` 弯引号覆盖，且保持 `dictCount` 精确恒定）；
  - `core/i18n.json` 扩充 54 条新词条至 **1,554 条**（保持 100% 大小写不敏感与弯直引号不敏感唯一性），支持带多词后缀的 `Version X.Y.Z · <Channel>` 版本号文本与 4 组 Swarm 任务/讨论计数动态正则（`X of Y tasks done`、`Up next · N`、`N posts`、`N members`）。

---

## [v5.1.6] - 2026-11-13

> **适用版本**：Antigravity `2.31.2+`（`CL=1019359392`，向下完全兼容 `2.31.1` / `2.31.0` / `2.30.0`）  
> **核验基线**：实机 CDP 回归断言全绿 + `Claude Sonnet 5.5 (High)` 独立只读对抗审查闭环加固

### Added（新增特性与新模型/新模块全量汉化）
- **云端动态下发新模型家族与提示汉化（`core/runtime.js` / `core/i18n.json`）**：
  - 支持 `Orchestrator (<Model>)` 动态译为 `编排器 (<Model>)`（含列表项与底部选择器 `aria-label` 当前模型联动）；
  - 新增编排器分流气泡动态规则（`"<Model> that may offload routine steps to <Sub>. Same <Model>-level quality, fewer tokens used."` → `"可将常规步骤分流至 <Sub> 执行的 <Model> 编排模型。保持 <Model> 同等质量，消耗更少 Token。"`）；
  - 补齐 `Gemini 4 Hydrogen Extra` / `Extra High` / `XHigh` 超高思考档位（列表文案与无障碍标签均映射为 `超高`）、模型下线预告（`"<Model> will be removed from Antigravity on <Date>."`）与模型周期限额标题（`"<Model> Weekly/Daily/Monthly Limit"`）；
  - 智能区分操作按钮与模型/卡片徽标中的 `"New"`：独立操作按钮（含 `.rounded-full` 胶囊形 `+ New`）译为 `新建`，模型选择器及特性胶囊徽标译为 `新`，`Fast` / `Notice` 徽标分别译为 `极速` / `提示`。
- **1,500 条严格零大小写冲突词典（较 `v5.1.5` 净增 406 条）与 26 组新增动态正则**：
  - 全覆盖 `2.31.2` 新增的 **Swarm 蜂群协作面板**（`Swarm` / `Roster` / `Board` / `Coordinator` / `Spawn worker` 等）、**Automations 自动化任务**、**Coordinators 协调员**、**Environments 运行环境**、**Marketplace 插件市场**、**会话排序与归档筛选器**、**语音通话录音清理弹窗** 与 **消息排队发送快捷键提示**；
  - 保持 100% 大小写不敏感键唯一性（`len(keys) == len(lower_keys) == 1500`），原生兼容 Windows PowerShell 5.1 `ConvertFrom-Json`。
- **`plugin://swarm--` 蜂群协作 OOP 子帧全栈接管（`core/daemon.mjs` / `core/runtime.js` / `core/theme.css`）**：
  - `daemon.mjs` 支持挂载并热注入 `type === "iframe"` 且 Origin 匹配 `plugin://swarm--` 的官方内置协作面板（继续严格隔离 Artifact / HTML 预览子帧），并在 `user/config.json` 自定义 `allowedOrigins` 时与内置白名单取并集；
  - `theme.css` 补齐 `--font-family` 变量映射以接管 `2.31.2` `[data-agy-font]` 与 Swarm 面板字体栈；
  - 严格隔离保护 Swarm 面板中的 `.msg-body`、`#raw`、`[data-testid="swarm-raw"]` 与 `#swarm-title` 用户/Agent 正文零误伤，并跳过对子帧的无意义 SQLite 指标轮询。
- **`2.31.2` BaseWindow `curtainView` 原生幕布底色主动桥接（`core/runtime.js`）**：
  - 新增 `syncCurtainSurfaceColor()`（支持 `#RGB`、`#RRGGBB`、`rgb()/rgba()` 与 `color(srgb ...)` 解析），通过 `electronNative.wcvBrowser.setThemeColor` 将主题 `--background` 实时同步至 Electron 主进程 `curtainView` 与 `app_storage.json`，消除启动与切换会话时的原生背景色差闪白；禁用/卸载时自动还原原生底色与标题栏覆盖色。

### Fixed（功能漂移与对抗审阅缺陷修复）
- **根治 `2.31.2` 原生菜单缩放快捷键双倍跳变（`core/runtime.js`）**：
  - 针对 `2.31.2` `dist/menu.js` / `dist/hubZoom.js` 新增的原生 `View` 菜单加速器，引入轻量 `resize` 缩放水位跟踪（`__ag_settled_zoom` + `80ms` 前置外部缩放检测 + `60ms` 延迟差值复核），无论主进程菜单先于或后于渲染层 `keydown` 触发均确保单次按键只缩放一档，同时完整保留数字小键盘、欧式键盘与 Windows 无菜单栏兜底能力，并在调用 `preventDefault()` 前先行校验原生方法存在。
- **修复 Swarm 子帧深浅色反向锁死与描边选择器越界（`core/runtime.js` / `core/theme.css`）**：
  - Swarm 子帧直接读取 `preload.js` 注入 `document.documentElement.style` 的内联宿主 `--background` 计算亮度并双向同步 `data-theme` 与 `data-ag-theme-mode`，避免被样式表浅色 `!important` 反向锁死；
  - `theme.css` Part II 浅色模式通用描边规则补齐 `:not([data-ag-theme-mode="dark"])`，防止在无 `body.dark` 类名的深色子帧中误命中。
- **移除宿主 `data-agy-theme` 布尔空属性误判依赖（`core/runtime.js`）**：
  - `2.31.2` 在深浅色下均向 `body` 写入空值 `data-agy-theme=""`；移除旧版 `bodyAgyTheme === 'onyx'` 判定与冗余属性监听，消除潜在模式误判。
- **内置浏览器 `WebContentsView` 抽屉打孔与 `.agy-titlebar` 透明保护（`core/theme.css`）**：
  - 新增 `body[data-has-drawer-browser-hole="true"]`、`.surface-opaque`、`.browser-hole-ancestor` 透明保护及 `[data-browser-hole="true"]::after` 内嵌描边豁免；对 `.agy-sheet .agy-titlebar.bg-sidebar` 豁免实色背景覆盖。
- **无障碍属性翻译精准放行与动态正则性能门控（`core/runtime.js`）**：
  - 放开 Lexical `[contenteditable="true"]` 输入框与对话轮次导航点（`[data-testid="conversation-navigator-turn"]`）自身的 `aria-label` / `placeholder` / `title` 翻译，同时严密隔离其内部文本节点；
  - 收紧 `RE_MODEL_PERIOD_LIMIT` 至显式模型家族前缀并为跨首字母动态正则增加长度与特征子串前置短路，消除长文本回溯与常规英语短语误伤。
- **macOS `LaunchAgent` 启停竞态消除与 TCC 权限日志收敛（`install.mjs` / `core/daemon.mjs`）**：
  - `install.mjs` 在 `registerSystemService()` 中核验真实运行 `pid` 并轮询等待异步 `bootout` 完成；`runUninstall()` 先卸载 `LaunchAgent` 并确认退出后再清理残留进程，杜绝 `KeepAlive` 复活竞态；
  - `daemon.mjs` 在 macOS App Management TCC 拦截 `/Applications/Antigravity.app` 写入时降级打印单次说明，不再每轮重连重复刷屏。

---

## [v5.1.5] - 2026-11-12

- 融合 macOS 与 Windows PC 双端针对 Antigravity `2.31.1` 的实机漂移审计修复（Batch #003）。
- `core/runtime.js` 新增首字母大写不敏感兜底索引 `DICT_CI`（自动兼容 `Toggle Sidebar` / `Toggle sidebar` 等大小写漂移且零误伤小写代码标识符），补齐 `No more older messages, showing X of Y` 与 `Go to turn X of Y` 动态无障碍翻译。
- `core/i18n.json` 扩充至 **1,094 条严格零大小写冲突词条**（覆盖 Fork、Best of N、Scheduled Tasks、快捷键编辑器、沙箱与浏览器权限、命令面板标签并统一「置顶 / 取消置顶」用语）。
- `core/theme.css` 兼容 `2.31.1` 布尔空属性 `[data-active=""]`；`install.mjs` 屏蔽 Node 22 `node:sqlite` `ExperimentalWarning` 噪声。

---

## [v5.1.4] - 2026-11-11

- 修复 `2.31.0` `.surface-composer-card`（`flex-direction: column`）下折行实时指标胶囊 `flex-basis: 100%` 纵向撑高溢出输入框底边的缺陷。
- 回调常规窗口恒定同行阈值（`< 165px` 窄栏折行、`>= 180px` 滞回恢复），为 `ResizeObserver` 补齐左右按钮组宽度签名监听与会话路由切换强制重算。

---

## [v5.1.3] - 2026-11-11

- 合并 Windows `2.31.0` 前端适配、3 轮性能对抗审计与 macOS `v5.1.2` Opus 安全加固：适配 `[data-markdown-root]`、Lexical 等距 Slab 输入框、`input-cancel-button` 昼夜双态、Base UI `[role="listbox"]` 与 `electronNative.resetZoom`，词典扩充至 900 条。
- `core/daemon.mjs` SQLite 遥测升级为双游标独立坐标系 `O(1)` 增量读取；`core/runtime.js` 引入 `WeakMap` 不可变容器 `O(1)` 缓存短路与 `ctx.onCleanup(fn)` 生命周期钩子；`install.mjs` 升级为 JSONC 安全解析与 Windows 单一权威 `schtasks` 自启。

---

## [v5.1.2] - 2026-11-11

- 修复 `2.31.0` 内置浏览器 `data-has-browser-hole="true"` 透明打孔兼容、`html[style]` 昼夜切换竞争、`<input>` 占位符翻译、`applyThemeVars` 样式层叠顺序及 macOS `LaunchAgent` 孤立进程 `PATH` 注入。

---

## [v5.1.1] - 2026-11-10

- 修复 Windows `DirectWrite` 双轴可变字体 `STAT` 表家族解析（`'Anthropic Serif/Sans Web Display Light'`）、消除 `Georgia` 高低数字与微软雅黑截胡，接入 Windows `schtasks` 常驻与 `.gitattributes` `LF` 护栏。

---

## [v5.1.0] - 2026-11-10

- 实现昼夜双模式独立解耦：白天模式保留三套暖纸预设与古朴暗红蜡封，黑夜模式 `0ms` 还原官方 `onyx` Default Dark 碳黑配色（`#070708` / `#111114` / `#15151A` / `#2F71E3`），CSS 变量化精简 47% 体积。

---

## [v5.0.0 ~ v5.0.1] - 2026-11-04 ~ 2026-11-10

- 重构为「`core/` 只读黄金内核 + `user/` 2.5 秒可逆热重载改装层 + `install.mjs` 跨平台生命周期 CLI」模块化架构，完整适配 Antigravity `2.30.0`。
