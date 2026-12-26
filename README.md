# 船板的 Antigravity 主题、字体与汉化补丁 (v6.5.0)

[![Version](https://img.shields.io/badge/version-6.5.0-3D6470.svg)](https://github.com/Anarcadia/chuanban-antigravity-theme-patch)
[![Antigravity](https://img.shields.io/badge/Antigravity-2.43.1%2B-3F6E7A.svg)](https://github.com/Anarcadia/chuanban-antigravity-theme-patch)
[![Node](https://img.shields.io/badge/node-%3E%3D22.0.0%20(22.13%2B%20Full)-339933.svg)](https://nodejs.org/)
[![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-lightgrey.svg)](https://github.com/Anarcadia/chuanban-antigravity-theme-patch)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

> **Language Editions / 语言平行版**：**简体中文完整汉化版（当前仓库）** · **[Global English Lightweight Edition (`chuanban-antigravity-theme` · 0 CJK Dict / `<1 MB` Fonts)](https://github.com/Anarcadia/chuanban-antigravity-theme)**
> 
> **🇨🇳 中国大陆免代理直连镜像（飞书公开知识库 · 免登录）**：[**主题图文整体落地页**](https://www.feishu.cn/wiki/EQyqwJEqmi1LH3k11tzcmkMHnYd) · [**配套字体国内高速下载页**](https://www.feishu.cn/wiki/V2lbwB8ykiLLXrkzY41cXjQ1nXc)（若终端自动拉取字体过慢、遇阻或需事后补装修复，直接用浏览器打开下载后交给脚本安装即可）

面向 Google Antigravity（支持 `2.36.0+` / `2.35.x` / `2.34.0+`）的轻量级外观、排版、汉化与本地只读统计增强补丁。专注于纯粹的界面审美与信息可读性优化，由 AI Agent 一键部署，支持热重载个性化定制、双镜像一键原地热升级与随时无损还原。

> 供 AI Agent 读取的完整部署与改装契约见仓库根目录 `SKILL.md`，历史版本记录见 `CHANGELOG.md`。

---

## ✨ 核心特性

-   **多套深度调教皮肤，绝非简单换色**：「草墨石砚」负责清新愉快，「莫兰迪古典矿物风格」负责典雅、书卷暖白风格「`Absolutely！`」负责Claude味儿、「温润书卷夜间风格」负责夜晚护眼，独立的 **「跟随系统」** 自动日夜配对开关，支持一键切回官方原版冰蓝色皮肤。
-   **母语级汉化与中英一键双切**：`4,613` **条**自然中文汉化，提供 `[ EN | 中文 ]` 独立按钮，可随时一键退回英文。
-   **字体美化与润墨感特效**：精选书卷衬线长文、现代无衬线界面与人文等宽代码字体组合，并在浅色纸面融入细腻的活字微润墨效果。
-   **精细中西文混排调校**：分层桥接中西文字重比例，消除中英文混排发虚与字重断层。
-   **极简美观的上下文信息胶囊**：输入框底栏内嵌迷你信息胶囊，支持Token生成速率、首字延迟与上下文占用圆环，悬停可见详细信息。
-   **后台深度信息概括面板**：系统设置中集成「Token 统计」面板，按时间趋势、模型与配额池、工作场景及父子会话维度直观概括历史消耗与缓存命中表现。
-   **纯粹克制与非侵入式低风险设计**：仅通过本机回环（`127.0.0.1`）CDP 通道向前端渲染层注入 CSS 样式与静态汉化词条，不解包、不修改 `app.asar` 安装包，完整保留客户端官方数字签名与系统公证；内置的 Token 统计与指标胶囊仅离线只读解析本机已落盘的 SQLite 会话库，不读取系统钥匙串与 OAuth 凭据、不调用 Google 内部私有配额接口（如 `retrieveUserQuotaSummary`；左下角侧栏配额卡片开启后除客户端启动首次同步（`90s` 短冷却）外，与 Token 统计面板默认均仅在点击或悬停时按需调用官方第一方公开 CLI `agy usage --json`，零后台定时轮询；另提供默认关闭的「按消耗自动刷新」二级开关，开启后亦仅在本地累计消耗达标且对话停笔后触发，并可在外观设置一键彻底卸载关闭）、不伪造客户端身份标识（`User-Agent` / `clientInfo`），亦不涉及任何 CDP 对话流自动化操控、网络代理拦截、多账号切换或跨工具目录扫描等其他技术手段（注：纯前端运行时渲染层注入虽不涉及网络请求与鉴权凭据交互，但在客户端服务条款字面上仍属未显式授权的本地修改灰区，并非绝对零风险，支持随时一键彻底卸载并无损还原）。
-   **流畅不卡顿的渲染优化**
-   **本地只读增量解析**：基于 Node.js 原生 SQLite 接口对本地（及 WSL2）会话库做只读增量读取与本地索引缓存，快速响应且不阻塞主界面渲染。
-   **内核与配置分离的热重载架构**：轻量后台守护运行，内核 `core/` 与用户配置 `user/` 分离，方便个性插件部署；自动一键更新补丁版本，升级也不会不覆盖个人设置。

---

## 🎨 配色体系与实机预览

在「系统设置 → 外观界面」可直接通过七段式胶囊 **`[ A | ✳️ | MO | 🌱 | 🌲 | 📖 | 🌙 ]`** 秒切全局风格，并可开启独立的 **「跟随系统」** 开关自动按系统昼夜自由组合浅色/深色预设（点击相反极性预设可即时预览并自动退出跟随；点击下方缩略图可查看高清原图）：

<table width="100%">
  <tr>
    <td width="50%" valign="top">
      <a href="assets/preview-meadow-workbench.png"><img src="assets/preview-meadow-workbench.png" width="100%" alt="草墨石砚主界面与绿色遥测详情卡演示" /></a>
      <p><b><code>🌱</code> 草墨石砚</b> (<code>meadow</code>) — <b>细磨石砚 · 清爽草木现代风</b><br/>极微细磨灰石画布配石砚青灰外框、森草绿 <code>1px</code> 扁平输入框与现代无衬线正文（macOS 开启活字润墨，Windows 严格零晕墨保持清脆），胶囊悬停展开全绿色系指标卡。</p>
    </td>
    <td width="50%" valign="top">
      <a href="assets/preview-forest-night-workbench.png"><img src="assets/preview-forest-night-workbench.png" width="100%" alt="幽林深色夜间主界面演示" /></a>
      <p><b><code>🌲</code> 幽林深色</b> (<code>forest-night</code>) — <b>暖松炭黑 · 草木扁平夜间</b><br/>深林松针炭底配苔藓实色浮层、翠草绿点缀与现代无衬线正文，100% 去除毛玻璃与荧光污染，可与任意浅色预设自由日夜配对。</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="assets/preview-morandi-workbench.png"><img src="assets/preview-morandi-workbench.png" width="100%" alt="默认莫兰迪古典矿物主界面与遥测详情卡演示" /></a>
      <p><b><code>MO</code> 莫兰迪色</b> (<code>morandi</code> · <em>默认</em>) — <b>暖底冷器 · 耐看静物感</b><br/>暖宣纸浅灰画布搭配亚麻侧栏，对话采用书卷衬线体，输入框与主按钮采用沉稳醒目的烟岚石青单线收口，长时间读写温润不刺眼。</p>
    </td>
    <td width="50%" valign="top">
      <a href="assets/preview-absolutely-workbench.png"><img src="assets/preview-absolutely-workbench.png" width="100%" alt="Absolutely！主题主界面与子 Agent 汉化演示" /></a>
      <p><b><code>✳️</code> Absolutely！</b> (<code>absolutely</code>) — <b>仿 Claude 经典暖白</b><br/>微暖亮白纸面配暖燕麦侧栏，搭配信封火漆暖橙输入框与陶土橙按钮，明快鲜明，完整覆盖分屏与子 Agent 汉化副栏。</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="assets/preview-dark-workbench.png"><img src="assets/preview-dark-workbench.png" width="100%" alt="暖纸深色与深色夜间模式及代码审阅视图" /></a>
      <p><b><code>📖</code> 暖纸深色</b> (<code>claude-warm</code>) / <b><code>🌙</code> 深色</b> (<code>onyx</code>) — <b>经典双夜间模式</b><br/><code>📖</code> 仿 Claude 暖炭纸底配象牙白字色与陶土暖橙点缀，适合夜间沉浸写作；<code>🌙</code> 深海青黛暗底配石青点缀，冷静克制，适合代码 Diff 审阅。</p>
    </td>
    <td width="50%" valign="top">
      <a href="assets/preview-theme-lang-switcher.png"><img src="assets/preview-theme-lang-switcher.png" width="100%" alt="外观皮肤预设与中英语言切换面板" /></a>
      <p><b><code>A</code> 原版配色</b> (<code>native</code>) &amp; <b>外观双切面板</b> — <b>官方直通与一键双切</b><br/><code>A</code> 键 <code>&lt;1ms</code> 旁路补丁配色与自定义字体回归官方原貌（保留汉化与统计可用）；同面板集成「跟随系统」开关、<code>[ EN | 中文 ]</code> 零重刷双切与一键原地热升级。</p>
    </td>
  </tr>
</table>

---

## 🚀 安装、升级与日常定制

### 一、新用户首次安装

1.  **环境准备**：安装 **Node.js** `>= 22.0.0`（推荐 `>= 22.13.0` 以启用信息胶囊与 Token 统计）。必备字体支持 Agent 通过脚本**一键自动下载并注册**（默认优先从 **Cloudflare R2** 镜像高速拉取，更纱黑体支持 **Cloudflare R2 → GitHub Release 镜像 → Google Drive** 多源自动回退与 SHA-256 校验，规避 Google Drive 公开文件配额超限）；**若身处中国大陆境内且终端下载遇阻、速度过慢或需事后补装修复字体**，可直接用浏览器免代理打开 [**飞书国内高速字体下载页**](https://www.feishu.cn/wiki/V2lbwB8ykiLLXrkzY41cXjQ1nXc)（图文说明见 [**飞书主题整体落地页**](https://www.feishu.cn/wiki/EQyqwJEqmi1LH3k11tzcmkMHnYd)）手动下载。
2.  **复制以下引导词发给你的 AI Agent（Antigravity / Claude Code / Codex / Cursor 等）**：

> **💬 复制发给 Agent（新用户一键安装）**：
> 请帮我克隆 `https://github.com/Anarcadia/chuanban-antigravity-theme-patch.git`（或读取我已下载解压的补丁目录），先完整阅读仓库内的 `SKILL.md`，再按以下顺序部署并处理边缘情况：
> 
> 1.  若本机有 `nvm` / `fnm` / `volta`，优先切换至 `Node >= 22.13.0` 执行命令；运行 `node install.mjs doctor` 检查 `fonts.allRequiredInstalled` 与 `fonts.unregisteredWarning`。
> 2.  若缺少字体（或 Windows 提示有未写注册表的用户字体）：
>     
>     -   若我本地已下载好字体目录或 `.zip`，直接执行 `node install.mjs install-fonts --from "<字体目录或.zip路径>"`（支持自动解压目录内多个 `.zip`，Windows 下自动用 UTF-16 注册表写入并广播，勿仅手动复制文件）；
>     -   若本地尚未下载，**直接执行** `node install.mjs install-fonts --auto-download`（若 Windows 检出旧版 `SuperTTC` 请追加 `--retire-super-ttc`），脚本会自动下载缺失的 `Anthropic Serif/Mono` 与 `170 MB` 精简拆分版更纱黑体 `.zip` 并完成注册；
>     -   **若我在中国大陆境内导致终端下载遇阻、超时或速度过慢**，请勿反复卡死重试，直接推荐我在浏览器免代理打开 **[飞书国内免代理字体下载页 (`feishu.cn`)](https://www.feishu.cn/wiki/V2lbwB8ykiLLXrkzY41cXjQ1nXc)**（海外网络亦可用 [Cloudflare R2 直链](https://img.chuanban.cc/fonts/chuanban-suite/Windows-Sarasa-Split-SC-TTF-v1.0.43.zip)、[GitHub Release 镜像 (`fonts-sarasa-v1.0.43`)](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/releases/tag/fonts-sarasa-v1.0.43) 或 Google Drive）将页面内全部字体与 `.zip` 下载到同一文件夹（无需手动解压），再交由 `install-fonts --from "<下载目录>"` 一键安装（macOS 缺少更纱也可用 `brew install --cask font-sarasa-gothic`）。
> 3.  运行 `node install.mjs install` 完成安装（默认启用 `"morandi"` 莫兰迪风格；macOS 默认单图标模式 `launcherInstalled: false` 属正常设计）。
> 4.  检查输出中的 `cdpStatus`（以及 Windows 新装字体后的 `restartAntigravityRequired`）：若为 `"missing_opt_in_flag"` 或 Windows 刚新装完字体，**如果你当前正在 Antigravity 内部对话中运行，请勿执行** `--force` **强行重启自断会话**，只需把空闲时执行的命令 `node ~/.gemini/antigravity/theme-patch/install.mjs relaunch`（Windows 为 `node "$HOME\.gemini\antigravity\theme-patch\install.mjs" relaunch`，或提示我手动退出重开一次客户端）发给我；如果你在外部独立终端运行且客户端空闲，请直接执行 `node install.mjs relaunch`。
> 5.  在端口就绪后运行 `node install.mjs verify`，确认 `"ok": true`、`"hasStyle": true` 且 `fonts.allRequiredInstalled: true` 即完成验收。

### 二、老用户升级至 v6.1.4（支持 `upgrade` 一键增量热升级）

已部署包含 `upgrade` 能力的版本后，后续更新可直接点击「系统设置 → 外观界面」底部版本行的 **「立即热升级」** 或执行 `node install.mjs upgrade`（加 `--check` 可仅做只读检查）：安装器会从 Cloudflare R2 / GitHub Release 自动拉取 `~350 KB` 增量更新包并校验双重 SHA-256、备份旧版 `core/` 与保留 `user/` 配置后由新版脚本自举接管完成热重注（实机验活目标版本号不通过自动回滚，**绝不强杀重启客户端**）。若当前环境早于该机制、尚未内置 `upgrade` 子命令，首次接入仍按下方引导拉取仓库执行一次 `node install.mjs install` 即可启用：

> **macOS Insiders 通道升级提示**：正式版继续按语义化版本检查（`2.34.0+`），Antigravity Insiders 按发布清单中的 `minInsidersBuild` 构建号独立检查；两版同时安装且使用 `auto` 时，单版运行按运行中通道检查，双版同开或均未运行时要求共用的 `core/` 满足全部目标通道要求（也可用 `--channel stable` / `--channel insiders` 单独检查或升级）。**若此前使用的是 `v6.2.2` 及以下版本且仅安装了 macOS Insiders**，旧版安装器仍会将 Insiders 时间戳构建号与正式版 `2.34.0` 比较导致热升级被拦，需先通过最新完整安装包或 `git pull` 执行一次 `node install.mjs install` 完成过渡，后续即可恢复正常一键热升级。

> **💬 复制发给 Agent（老用户无缝升级）**：
> 请帮我拉取最新的 `https://github.com/Anarcadia/chuanban-antigravity-theme-patch.git`（或读取最新解压目录），阅读其中的 `SKILL.md` 后直接运行 `node install.mjs install` 升级至 `v6.1.4`（若我此前使用的是早期单文件版脚本且有自定义字号/配色，请先迁移到 `~/.gemini/antigravity/theme-patch/user/`）。若安装后 `cdpStatus` 为 `"missing_opt_in_flag"` 且你正在 Antigravity 内部会话中运行，请勿直接中断当前对话，告诉我空闲时运行 `node ~/.gemini/antigravity/theme-patch/install.mjs relaunch`（或手动重开一次客户端）即可；端口已就绪则直接运行 `node install.mjs verify` 验收。

### 三、日常定制与排障话术

-   **🎨 切换风格、语言、官方圆环或微调字号**：日常切换主题可在「系统设置 → 外观界面」点击顶排七段按钮；在已开启官方顶部语言菜单（`2.43.1+`）的客户端上自动收拢为单一顶部语言总开关（选 `English` 即纯净全英文，选 `简体中文` 时配合下方默认开启的 **「自定义汉化优化」** 开关叠加船板精校词库，关闭即秒回官方原生中文）；安装时若宿主未配置官方右下角上下文/额度圆环，将自动安全开启（卸载时自动还原，亦可在 `user/config.json` 设 `"autoEnableContextUsageIndicator": false`）；如需微调字号可修改 `user/config.json`（如 `"--ag-chat-font-size"`）。
-   **🎭 自定义 / 第三方 L2 子主题配置槽（`user/themes/` · 按需自动浮现）**：支持与官方 `/theme` 100% 兼容的 `.json` / `.jsonc` 主题文件（最少仅需填 `background`、`foreground`、`primary` 3 个颜色即可自动推导全套 18 项空间阴影、火漆输入框、配额卡与 `Token 统计` Sidecar 配色，并支持放入同名 `<id>.css` 实现切换 100% 零残留装卸；目录下已自动生成带 Vibe Coding 引导词的 `_template.jsonc`）。平时无自定义文件时界面保持零打扰隐身；一旦往 `~/.gemini/antigravity/theme-patch/user/themes/` 放入皮肤配置文件，「外观界面」会在 `<1s` 内自动浮现 **「自定义主题」** 单选下拉框供随时与顶排船板主主题自由切换。
-   **🇨🇳 三模式 Vibe Coding 自定义词库槽（`user/i18n.override.json` & `user/i18n/*.json`）**：点击外观页「自定义汉化优化」右侧的 **`[编辑词库 ↗]`** 即可打开带 AI 提示词模板的 `user/i18n.override.json`（亦支持在 `user/i18n/` 放入多份独立词包），支持 **① `terms` 傻瓜式全局词汇微调**（一处修改全站长短句同步生效）、**② `byZh` 按界面任意中文句子直接改词**（官方原译或船板默认译文均可命中）、**③ `byEn` / 扁平键按英文原词精准增补**，保存后 `2.5s` 自动热生效且删改 100% 实时还原。
-   **🔤 字体缺失或事后重新修复安装**：若首次安装跳过了字体、更换新电脑或 Windows 提示字体未注册，可在浏览器打开 [**飞书国内免代理字体下载页**](https://www.feishu.cn/wiki/V2lbwB8ykiLLXrkzY41cXjQ1nXc) 将全部字体文件下载到同一目录（无需解压），再让 Agent 运行 `node ~/.gemini/antigravity/theme-patch/install.mjs install-fonts --from "<下载目录>"` 一键补装注册。
-   **🔍 故障定界、一键更新、社区插件只读版本提醒、回滚与卸载**：可在「系统设置 → 外观界面」底部版本行直接点击 **「立即热升级」**（或让 Agent 运行 `node install.mjs upgrade --check` / `upgrade`）事务性原地升级，亦可随时关闭 `modules.updateCheck`；社区插件可通过 `node install.mjs register-plugin`（或 `user/plugins.json`）登记轻量元数据以接入守护进程受控的 GitHub Release 只读新版本提醒（绝不自动下载或执行外部代码）；运行 `node install.mjs doctor` 与 `node install.mjs verify --safe-mode` 排查配置冲突；退回上一版本运行 `node install.mjs rollback`，彻底卸载还原运行 `node install.mjs uninstall`。
-   **🪟 Windows 中文用户名打开「Token 统计」提示 `sidecar process failed: exit status 1` 兜底**：若在 Windows + Antigravity `2.38.0` 且系统用户目录含中文字符时遇到 Sidecar 启动失败（`sidecar.log` 报 `'TRON_RUN_AS_NODE'` 等命令截断），这属于 Antigravity 宿主启动器已知回归（连官方内置 `swarm_board` 亦会触发），并非补丁安装异常；运行 `node install.mjs doctor` 可一键确认，并直接运行 `node ~/.gemini/antigravity/theme-patch/install.mjs token-analytics` 在系统浏览器中打开完整的本地「Token 统计」面板。

---

## 🌱 社区衍生与进阶扩展（可选插件）

### 💡 什么是「添加社区插件」？

本仓库的定位是保持极简、稳定的**外观与汉化底座**。在此之上，社区开发者开发的进阶功能可以通过 **「预留的 `user/` 扩展插槽」** 或 **「客户端原生的 `plugins/` 独立插件槽」** 像搭积木一样按需加装（并自动继承本补丁的配色与已打通的端口）——**不用重装或改动本补丁主内核，以后正常升级主仓库不会丢失插件，不想要了也能随时一键关停或让 Agent 干净拆掉，互不干扰。**

### 1\. 内置 AI 协同 Markdown 编辑器 — [`Anarcadia/Amark-antigravity-editor`](https://github.com/Anarcadia/Amark-antigravity-editor)（Amark · 安装引导默认推荐配套）

> **说明**：本节仅作功能定位介绍。安装引导（`SKILL.md`）在首次部署本主题时会自动向你推荐一并安装 **Amark**；它与本主题补丁独立维护、不合并代码，后续更新直接在 Amark 面板右上角 `⚙ 设置 → 版本与一键更新` 中独立完成。

#### 💡 为何安装引导默认推荐一并安装？

-   **补齐内置文档编辑短板**：在对话右侧辅助分屏点击 **`+` → Amark** 或直接点击聊天中的 `.md` 文件即可原地阅读与编辑，无需频繁切出客户端。
-   **专为 AI 协同与中文阅读打磨**：支持**划选句子直接提问或开新对话提问**、一键翻译、一键 Unicode / Markdown / Obsidian 排版转换与优化，并内置针对汉字 CJK 排版的深度视觉优化。
-   **与本主题深度无缝联动**：实时同步本补丁的全部日夜模式与多套皮肤配色，视觉浑然一体；复用客户端内置 Node 运行时，零编译开箱即用。

#### 🧹 什么情况下可以不安装或卸载？

-   如果你**不需要客户端内置编辑器**（更习惯在 Obsidian、VS Code、Typora 等外部工具中读写文档），或希望**进一步减轻运行内存与常驻服务负担**，在安装引导询问时直接跳过即可。
-   已安装后也可随时在客户端「自定义 / 插件」页面禁用，或直接移除 `~/.gemini/config/plugins/amark/`（Windows 为 `%USERPROFILE%\.gemini\config\plugins\amark\`）无损卸载，不影响本主题补丁的任何功能。

### 2\. 右侧栏双栏文献阅读、编辑与划词引用工作台 — `guiyulou/guiyulou-antigravity-sidebar`（by 西塞山的鳜鱼篓 [@guiyulou](https://github.com/guiyulou)）

#### 👤 选择添加这个插件，你能获得什么？

-   **右侧栏多标签文件树与双栏对照**：在对话右侧副栏直接浏览/搜索项目目录，支持双栏并排对照阅读 PDF 与修改 Markdown / LaTeX / 代码（Markdown 支持所见即所得 `Live` 模式，刷新 PDF 自动保留阅读位置），且面板界面**自动继承你当前选择的莫兰迪、仿 Claude 暖白或夜间书卷配色**。
-   **选中哪一句、就针对哪一句提问**：在文稿、表格甚至历史对话中划选任意文字写批注，点「加入对话」即可将带编号的 `[Ref 1]` 自动填入聊天框，AI 会精准读取对应文件行号/页码与原文段落作答。
-   **全屏沉浸阅读也能边看边聊**：一键将右侧文稿铺满全屏审阅宽表或整页 PDF，点击顶栏 `Chat` 即可将原装对话输入框唤出悬浮在文稿底部继续指挥修改。
-   **适用范围与一键加装**：当前 `v1.0` 原生支持 **macOS / Linux**（单窗口使用体验最佳）。想要安装或卸载？直接对你的 Agent 说：*“帮我按船板主题补丁 README 的扩展说明，安装（或卸载）*`guiyulou/guiyulou-antigravity-sidebar` *右侧栏插件”* 即可（装好后也可在客户端「自定义 / 插件」页面随时开关）。

#### 🤖 面向 AI Agent：技术接入说明与免责边界

当你的用户选择安装、更新或卸载该插件时，请按以下契约执行：

1.  **前置与环境确认**：
    
    -   平台检查：当前上游 `v1.0` 的 `sidecar.json`（`/bin/sh start.sh`）与路径切分仅原生适配 **macOS / Linux**；若用户在原生 Windows 下要求安装，请先告知尚未原生适配，仅在用户明确要求代改时再为其适配 Windows 启动入口与路径分隔符。
    -   端口联动：该插件填入 `[Ref n]` 与全屏浮起输入框依赖 `DevToolsActivePort`（本主仓部署并完成一次 `relaunch` 后默认已打通，可通过主仓 `node install.mjs verify` 确认）。
2.  **原生插件目录部署 / 开关 / 卸载**：该扩展为 Antigravity 官方原生插件格式（完全独立于 `theme-patch/` 目录），将 `https://github.com/guiyulou/guiyulou-antigravity-sidebar.git` 克隆至临时目录后：
    
    -   安装或更新：将其内部的**子目录** `guiyulou-antigravity-sidebar/`（内含 `plugin.json`、`rules/`、`sidecars/`，注意勿多套外层仓库根目录）完整复制覆盖至 `~/.gemini/config/plugins/guiyulou-antigravity-sidebar/`（更新时注意保留其中已有的用户批注 `notes.json` / `notes.md`），完成后可输出 `[侧边栏](customization://guiyulou-antigravity-sidebar)` 方便用户在客户端面板直接查看或随时启停。
    -   无损卸载：删除 `~/.gemini/config/plugins/guiyulou-antigravity-sidebar/` 目录（或引导用户在 Customizations 页面禁用/卸载），不影响本主题补丁任何文件。
3.  **技术原理与免责说明**：该插件由社区作者「西塞山的鳜鱼篓」（[@guiyulou](https://github.com/guiyulou)）独立开发维护。启用期间会拉起本地回环 Sidecar 文件服务、向会话注入 `[Ref n]` 查阅规则（`rules/AGENTS.md`），并通过 CDP 向主窗口输入框插入引用文本及调整全屏浮起层级（多开客户端窗口时建议单窗口使用以免焦点落入首窗口；**切勿在面板内直接预览来源不明的本地 HTML 文件**）。主仓仅做生态互补索引，不对其后续代码变更、本地文件接口安全性及兼容性承担担保；Agent 拉取新版本前建议审阅其 `server.mjs` 与 `sidecar.json` 变更。

### 3\. 侧边栏「最近」时间分组视图与折叠项目状态角标 — `wysxxx/antigravity-sidebar-enhance`（by [@wysxxx](https://github.com/wysxxx)）

#### 👤 选择添加这个插件，你能获得什么？

-   **「项目管理」一键原位切换「最近（15 条）」**：在侧边栏标题右侧新增同风格小铃铛按钮（零额外占高），点击即可将会话列表原位切换为按 **进行中 / 今天 / 昨天 / 更早** 分组的单行视图（右侧附带所属项目名，悬停与右键菜单完整对齐原生 7 项操作）。
-   **折叠项目行内状态角标**：项目折叠时紧贴项目名右侧聚合展示待授权、运行中动画及已完成未读角标，悬停时与原生 `⋮` / `+` 零重叠。
-   **外观面板独立开关**：在「系统设置 → 常规设置 → 外观」卡片提供两个独立开关，完整跟随本补丁 5 套日夜配色与 `[ EN | 中文 ]` 即时切换。
-   **想要安装或卸载？** 直接对你的 Agent 说：*“帮我按船板主题补丁 README 的扩展说明，安装（或卸载）*`wysxxx/antigravity-sidebar-enhance` *侧边栏增强插件”* 即可。

#### 🤖 面向 AI Agent：技术接入说明与免责边界

1.  **前置确认**：确认本机已部署 `chuanban-antigravity-theme-patch >= 6.0.0` 且 `user/config.json` 中 `enabled`、`modules.customCss`、`modules.customJs` 未被禁用（WSL 操作 Windows 宿主时传 `--target-dir` 指向 Windows 用户目录）。
2.  **幂等安装 / 更新 / 卸载**：克隆 `https://github.com/wysxxx/antigravity-sidebar-enhance.git` 后执行 `node install.mjs install --json`（以 `__AG_PLUGIN_SIDEBAR_ENHANCE_START__` 标记块原子维护 `user/custom.{js,css}`，与其他扩展标记块互不冲突，守护进程 `2.5s` 自动热生效）；查看状态或无损卸载运行 `node install.mjs status --json` / `uninstall --json`。
3.  **技术原理与免责说明**：该插件由 [@wysxxx](https://github.com/wysxxx) 独立开发维护，通过只读遍历前端 React Fiber / Redux Store 聚合会话状态并复用宿主自身路由回调（零外部网络请求、通过 `ctx.onCleanup` 回收监听；本主仓 `>= v6.0.7` 已在底座层为 `[data-ag-sb-ui]` / `[data-ag-plugin-ui]` / `[data-ag-quota-ui]` 内置免误翻保护与观察器零开销旁路）。主仓仅做友情索引，不对其后续提交及客户端大版本内部 Store 结构变更风险承担担保。

### 4. 模型池配额预测、掉缓存请求诊断与人民币汇率 — [`shixiaogaoya/chuanban-antigravity-diag`](https://github.com/shixiaogaoya/chuanban-antigravity-diag)（by [@shixiaogaoya](https://github.com/shixiaogaoya)）

#### 👤 选择添加这个插件，你能获得什么？
- **原生双入口 & 自动兼容新旧版**：面向 **Antigravity `2.37.0+`** 与本补丁 **`>= 6.2.0`** 基于官方 `sidecar_sdk` 提供**左侧扩展栏全宽看板（`/global`）+ 对话右侧辅助分屏（`/pane`）**双入口，自动继承宿主全部主题变量与 `[ EN | 中文 ]` 双语切换（零侵入 `user/custom.*` 并自动清理 `v1.0.0` 旧标记块；`< 6.2.0` 旧版仍自动回退「系统设置 → Token 统计」顶栏嵌入模式，也支持无主题补丁独立安装）。
- **实时模型池配额与耗尽预测**：展示各模型池 `5h / 周限额` 进度条、时间参考线、直白耗尽预警及「本周已用 / 预计剩余 / 预计总额」拆解（周限额归零时自动置空进度条并停算同池 `5h` 预测），点击任意周期行可联动筛选下方请求明细（未开启 `DevToolsActivePort` 时下方本地诊断仍完整可用）。
- **三端本地请求诊断、掉缓存标红与压缩计价**：合并只读桌面端、`agy` CLI 与运行态 WSL2 会话库（绝不冷唤醒休眠 WSL），补齐 `step_type = 23` 上下文压缩计价并支持 `/btw`（`trajectory_type = 22`）去重与父会话归属折叠；短间隔异常掉缓存自动标红并估算额外损耗，支持 `1h / 今天 / 7天 / 30天 / 全部` 切换、多维筛选与 `20/50/100/200` 分页跳转。
- **24h 人民币实时汇率切换**：免 Key 公开汇率自动刷新（三源回退 + 磁盘缓存 + 手动锁定），支持在本诊断面板顶栏一键切换 `$ USD` / `¥ CNY`（`v6.2.0+` 上船板官方 `Token 统计` 位于独立跨源沙盒，汇率换算仅作用于本诊断面板内金额；`< 6.2.0` 仍保持双面板联动）。
- **想要安装或卸载？** 直接对你的 Agent 说：*“帮我按船板主题补丁 README 的扩展说明，安装（或卸载）`shixiaogaoya/chuanban-antigravity-diag` 额度与请求诊断插件”* 即可。

#### 🤖 面向 AI Agent：技术接入说明与免责边界
当你的用户选择安装、更新或卸载该插件时，请按以下契约执行：
1. **前置确认**：确认本机已安装 **Node.js `>= 22.13.0`**（依赖内置 `node:sqlite`，零外部 npm 依赖）。配合 `chuanban-antigravity-theme-patch >= 6.2.0` 或独立运行时走原生 Sidecar Web UI（`DevToolsActivePort` 就绪时可读取实时配额，未开启也不阻塞本地 SQLite 诊断）；如本机部署的是 `theme-patch 6.0–6.1.x` 则确认 `user/config.json` 中 `enabled`、`modules.customCss`、`modules.customJs` 未被禁用。*(注：在 WSL 终端操作 Windows 宿主时，传入 `--target-dir "/mnt/c/Users/<Windows用户名>/.gemini/antigravity/theme-patch/user"` 或 `--home "/mnt/c/Users/<Windows用户名>"`，安装器会自动推导宿主 `.gemini` 根目录。)*
2. **幂等安装 / 更新 / 卸载**：将 `https://github.com/shixiaogaoya/chuanban-antigravity-diag.git` 克隆至临时目录后运行：
   - 安装或更新：`node install.mjs install --json`（自动检测 `theme-patch/core/manifest.json` 版本：`>= 6.2.0` 或未装补丁时纯原生部署至 `~/.gemini/config/plugins/chuanban-diag/` 并自动清理旧 `/* __AG_PLUGIN_DIAG_START__ */` 标记块；`< 6.2.0` 时保留双端幂等维护；与其他社区插件互不冲突）
   - 查看状态 / 无损卸载：`node install.mjs status --json` / `node install.mjs uninstall --json`（加 `--purge` 可一并清除本地索引、配额缓存与汇率缓存；若首次安装后在侧边栏未见到新面板，空闲时重启一次 Antigravity 即可）
   - 冲突定界：若在旧版标记块模式下界面异常，可在主仓目录执行 `node install.mjs verify --safe-mode` 旁路 `user/` 层快速定界。
3. **技术原理与免责说明**：该插件由 [@shixiaogaoya](https://github.com/shixiaogaoya) 独立开发维护，组合使用了基于官方 `sidecar_sdk` 的只读本地 SQLite 解析 Web UI Sidecar、通过本地 `DevToolsActivePort` 调用宿主前端 React Fiber `cloudCodeService.retrieveUserQuotaSummary()` / `authService` 获取实时配额摘要，以及每 24 小时一次的免 Key 公开汇率拉取（`open.er-api` / `frankfurter` / `currency-api`）；不修改客户端安装包与船板 `core/`、不代理模型请求、不接触磁盘鉴权凭据。**注意：其实时配额预测能力会经宿主前端内部服务发起官方配额摘要查询，与本主仓内置官方「Token 统计」坚持零网络、不主动查询官方接口的纯离线被动统计策略在风险边界上不同，请用户知悉并按需自选安装。** 主仓仅做友情索引，不对其后续提交、兼容性及客户端条款风险承担担保；Agent 拉取新版本前建议审阅其 `install.mjs`、`server.mjs` 与 `src/ui/sidecar/app.js` 变更。

### 5. VS Code 经典 Quiet Light 静谧柔白浅色皮肤 — [`GuyunLuke/antigravity-quiet-light-theme`](https://github.com/GuyunLuke/antigravity-quiet-light-theme)（by [@GuyunLuke](https://github.com/GuyunLuke)）

#### 👤 选择添加这个插件，你能获得什么？
- **还原 VS Code 经典 Quiet Light 视觉体验**：主画布 `#F5F5F5`、薰衣草淡紫灰侧栏 `#EDEDF5`、纯白卡片 `#FFFFFF`、冷灰边框 `#C9D0D9`，搭配标志性紫罗兰主色 `#705697` / 聚焦描边 `#9769DC` 及经典语法高亮（字符串绿 `#448C27`、关键字蓝 `#4B69C6`、函数红 `#AA3731`、类型紫 `#7A3E9D`、常量棕 `#9C5D27`），同时适配强对比度、无衬线正文与 Windows 零晕墨渲染。
- **双轨无缝挂载，升级主仓不丢失**：在「系统设置 → 外观界面」扩展框顶部新增独立的 **`QL` Quiet Light 配色**开关（保留船板全部汉化、字体、配额条与实时指标胶囊），并同步部署独立原生插件 `~/.gemini/config/plugins/quiet-light-theme/`；支持与任意夜间模式预设自由配对，点击主仓 7 格胶囊中的其他浅色预设时自动切出、互不冲突。
- **想要安装或卸载？** 直接对你的 Agent 说：*“帮我按船板主题补丁 README 的扩展说明，安装（或卸载）`GuyunLuke/antigravity-quiet-light-theme` Quiet Light 浅色配色插件”* 即可。

#### 🤖 面向 AI Agent：技术接入说明与免责边界
当你的用户选择安装、更新或卸载该插件时，请按以下契约执行：
1. **前置确认**：确认本机已安装 **Node.js `>= 22.0.0`**（零第三方 npm 依赖）。配合 `chuanban-antigravity-theme-patch >= 6.0.0` 使用时，确认 `user/config.json` 中 `enabled`、`modules.customCss`、`modules.customJs` 未被禁用（若仅需 Antigravity 原生插件主题而不写入 `user/` 槽位，可加 `--no-user-slot`）。*(注：在 WSL 终端操作 Windows 宿主时，传入 `--target-dir "/mnt/c/Users/<Windows用户名>/.gemini/antigravity/theme-patch/user"`。)*
2. **幂等安装 / 更新 / 卸载**：将 `https://github.com/GuyunLuke/antigravity-quiet-light-theme.git` 克隆至临时目录后运行：
   - 安装或更新：`node install.mjs install --json`（以 `/* __AG_PLUGIN_QUIET_LIGHT_START__ */` 标记块原子维护 `user/custom.{css,js}`，并同步独立原生主题插件至 `~/.gemini/config/plugins/quiet-light-theme/`，与其他社区插件互不冲突，守护进程约 `2.5s` 自动热重载生效）
   - 查看状态 / 无损卸载：`node install.mjs status --json` / `node install.mjs uninstall --json`（仅剥离本插件标记块并移除独立插件目录，不触碰用户其余 `user/*` 配置）
   - 冲突定界：若界面样式异常，可在主仓目录执行 `node install.mjs verify --safe-mode` 旁路 `user/` 层快速定界。
3. **技术原理与免责说明**：该插件由 [@GuyunLuke](https://github.com/GuyunLuke) 独立开发维护，纯前端静态 CSS 变量覆盖（`user/custom.css`）+ 轻量开关脚本（`user/custom.js`，声明 `data-ag-plugin-ui="1"` / `data-ag-no-i18n="1"` 并通过 `ctx.onCleanup` 完整回收）与独立 Antigravity 原生主题插件 JSON；**零网络请求、零私有接口调用、不修改客户端安装包与船板 `core/`**，并以 MIT 协议完整保留上游 VS Code `theme-quietlight`（Microsoft）及 Ian Beck（`@onecrayon`）的许可声明。主仓仅做友情索引，不对其后续提交与兼容性承担担保；Agent 拉取新版本前建议快速审阅其 `install.mjs` 与 `src/quiet-light.{css,js}` 变更。

### 6. 在 Antigravity 里调用 Codex / Claude Code / Pi 等 Agent 审查和开发，用一个看板跟进 — [agy-orch](https://github.com/linziyanleo/agy-orch)（by [@linziyanleo](https://github.com/linziyanleo)）

#### 👤 选择添加这个插件，你能获得什么？

- **聊完方案、改完界面，顺手让 Claude / ChatGPT 等再看一眼。** 不用切到另一个终端重新交代背景。在 Antigravity 里按需调用本机已配置的 Agent，复核方案、查 Bug，或做只读代码审查。需要动手时，也能把指定的改动交给独立 Git worktree，不和当前工作区抢文件。
- **多个 Agent 跑到哪了，在一个看板里看。** 左侧全宽看板适合看全局，对话右侧分屏适合边聊边看。任务进度、审查意见和返回结果都在 Orch 控制台里，阻塞项可以逐条处理。面板跟随宿主和船板的日夜主题，没装船板也能用。
- **想试一下？** 对你的 Agent 说：「按 [agy-orch 安装指南](https://github.com/linziyanleo/agy-orch/blob/main/INSTALL.md) 帮我安装，运行 `doctor` 告诉我检查结果，先不要重启 Antigravity。」

#### 🤖 面向 AI Agent：技术接入说明与免责边界

1. 确认系统、Shell、Git、Node.js ≥ 22.18.0，以及至少一个已配置的本机 CLI Agent。原生看板需要 Antigravity ≥ 2.34.0，推荐 2.37.0+（Insiders 构建号 ≥ 20261101000000）。
2. 按 [INSTALL.md](https://github.com/linziyanleo/agy-orch/blob/main/INSTALL.md) 选择对应平台的安装步骤，运行 `doctor` 并汇报检查结果。Windows 使用真实目录，不用 Junction；安装、更新和卸载走 agy-orch 自己的安装器，不改船板补丁。
3. agy-orch 独立开发维护，主仓仅提供社区索引。原生 Sidecar 通过本机回环通信，只读访问会话索引；安装、诊断和状态命令只探测已存在的本机调试端口是否可用，不用 CDP 操作对话或拦截请求，不读取宿主 OAuth 凭据。委派任务会启动用户已配置的 CLI Agent，写入须由用户授权。详见 [SECURITY.md](https://github.com/linziyanleo/agy-orch/blob/main/SECURITY.md)。

---

## 🔗 资源入口

| 入口 | 地址 | 说明 |
| :--- | :--- | :--- |
| **1\. 飞书国内免代理镜像（中国大陆推荐）** | [**飞书主题图文落地页**](https://www.feishu.cn/wiki/EQyqwJEqmi1LH3k11tzcmkMHnYd) · [**配套字体国内高速下载页**](https://www.feishu.cn/wiki/V2lbwB8ykiLLXrkzY41cXjQ1nXc) | 面向中国大陆用户的免登录、免代理直连通道：落地页提供完整图文预览与部署指引；字体下载页内嵌 `Anthropic Serif/Mono` 与更纱黑体拆分包共 5 张直下卡片，浏览器满速下载至同一目录后交由 `install-fonts --from` 即可自动解压注册。 |
| **2\. 脚本自动多源镜像（防配额超限）** | [**Cloudflare R2 更纱拆分包**](https://img.chuanban.cc/fonts/chuanban-suite/Windows-Sarasa-Split-SC-TTF-v1.0.43.zip) · [**GitHub Release 镜像**](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/releases/tag/fonts-sarasa-v1.0.43) | `install.mjs --auto-download` 默认走 **Cloudflare R2 → GitHub Release → Google Drive** 多源自动回退并做 SHA-256 校验，规避 Google Drive 公开大文件 24 小时下载配额超限（macOS 更纱黑体亦可直接 `brew install --cask font-sarasa-gothic`）。 |
| **3\. Google Drive 资源包（海外备用源）** | [**Google Drive 共享文件夹**](https://drive.google.com/drive/folders/1NX92SgVUqtSjWg6bt6sIJXy-cn7J_boC) | 含最新正式包与全套字体备用文件：`AnthropicSerif-Regular/Bold.ttf`、`AnthropicMono-Regular.ttf`、`Windows-Sarasa-Split-SC-TTF-v1.0.43.zip` 及 `Sarasa-SuperTTC.ttc`。 |
| **4\. GitHub 代码仓库（双语平行版）** | **[中文主仓 (`theme-patch`)](https://github.com/Anarcadia/chuanban-antigravity-theme-patch)** · **[Global 英文轻仓 (`theme`)](https://github.com/Anarcadia/chuanban-antigravity-theme)** | 预封装内核 `core/`、个人改装层 `user/`、生命周期 CLI `install.mjs`、`SKILL.md` 与 `CHANGELOG.md`。 |
| **5\. Notion 引导页** | [**chuanban-antigravity-theme-patch**](https://chuanban.notion.site/chuanban-antigravity-theme-patch-db7c5846f37546be9481cd791aed0554) | 图文说明与安装引导海外镜像页。 |

---

## 🙏 致谢

-   **内置左下角配额卡片** — 改编并整合自 [@ghang](https://github.com/ghang) 的 [`ghang/ghang-antigravity-local-ui`](https://github.com/ghang/ghang-antigravity-local-ui)。本主仓现已在「系统设置 → 外观界面」内置基于官方 `agy usage --json` 的安全配额卡（开启卡片后启动首次自动同步，平时默认点击/悬停查询，另带默认关闭的「按消耗自动刷新」事件驱动开关，零后台定时轮询），开箱即用，**无需再外部安装旧版插件**；若你确有 60s 后台自动轮询或顶栏独立池胶囊等进阶需求，可自行前往其仓库了解可选模块 `quota-bar-pro`（自动轮询风控风险需自担）。

---

## 🛡️ 开发红线、合规边界与免责声明

-   **开发红线（致贡献者与 AI Agent）**：本仓库 `main` 分支的后续全部功能迭代（包括但不限于 Token 统计、UI 扩展与主题增强）**坚决不加入**任何自动发送消息/自动化操控对话流、绕过配额或模型限制、拦截或篡改网络请求与请求头、读取/导出 OAuth 凭据、屏蔽官方遥测，以及修改/破解客户端 `.asar` 或二进制签名的功能，从源头杜绝触发账号风控与安全合规风险。
-   **合规边界与免责声明**：本项目为独立的非官方社区视觉、汉化与本地只读统计辅助补丁，与 Google 没有任何关联、背书或合作关系。补丁仅在本地渲染层注入样式/界面文案并以只读方式解析本地会话 SQLite，不修改客户端安装包与代码签名、不代理模型请求、不接触鉴权凭据。鉴于商业客户端软件服务条款（ToS）对运行时前端修改存在字面灰区，且官方客户端策略与调试端口机制可能随时变更，本项目按「现状（AS IS）」提供，不对其长期可用性或合规状态作任何担保；使用者需自行评估并承担相应风险，亦可随时运行 `node install.mjs uninstall` 彻底卸载并还原为官方原版状态。
