---
name: chuanban-antigravity-theme-patch
description: 船板的 Antigravity 2.0 主题、字体与汉化补丁（v6.5.1 · 自定义词库与 L2 子主题扩展里程碑版，全面对齐 Antigravity 2.43.1+ / 2.43.0+ / 2.42.0+ / 2.41.3+ / 2.40.1+ / 2.40.0+ / 2.39.0+ / 2.38.0+ / 2.37.0+ / 2.36.0+ / 2.35.x / 2.34.0+ 新架构：单一语言总开关防误解与「自定义汉化优化 (i18nPolish)」内存级 chrome.i18n 精校覆盖及模型菜单/用量限额窄域微创兜底 + Orchestrator 官方三原色纯矢量图标补齐 + 三模式 Vibe Coding 自定义词库槽 (user/i18n.override.json & user/i18n/*.json：terms 全局词汇微调 / byZh 中文原句替换 / byEn 英文词条添加) + 按需自动浮现的 L2 第三方/自定义子主题扩展槽 (user/themes/*.jsonc 兼容官方 /theme 3 色自动推导 18 项空间令牌与同名 <id>.css 零残留装卸) + 「船板高级主题 × 官方基础主题」双层解耦架构 + 社区插件轻量元数据登记 (user/plugins.json & register-plugin CLI) 与受控 GitHub Release 只读更新提醒 + 侧栏配额卡精准重路由至 Settings > Agent > Usage 页及嵌入式 Token 统计卡片 + 零 CSS `:has()` 真 O(1) PDF 预览子树隔离 + 单波浪号 `~` 零 VDOM 破坏还原 + 4,646 条零冲突词典 + 分屏/支线提问(/btw)/子Agent侧栏独立实时指标胶囊）。采用「core/ 只读内核 + plugins/ Token 统计 Sidecar + user/ 永不覆盖改装层 + install.mjs CLI」，支持 Agent 一键部署与热重载定制。当用户提到“安装船板 Antigravity 主题”、“升级/修复 Antigravity 汉化与字体”、“定制 Antigravity 界面样式、第三方主题或汉化词条”时触发。
---

# 船板的 Antigravity 主题、字体与汉化补丁（v6.5.1 · AI Agent 部署与改装契约）

> **核心摘要（致执行端 AI Agent）**：
> - **功能边界**：纯运行时本地回环 CDP 轻量注入 + 官方原生插件协同（不改 `.asar`、不破系统签名、零第三方 npm 依赖），适配 Google Antigravity **`2.37.0+` / `2.36.0+` / `2.35.x` / `2.34.0+`**：
>   - **七段式主题、跟随系统开关、双语热切换与一键热升级**：默认启用 **`"morandi"`（莫兰迪古典矿物：暖宣纸底 × 烟岚石青单层 `2px` 输入框与按钮）**，并新增现代扁平草木双皮肤 **`"meadow"`（草墨石砚：潜意识级细磨石灰石画布 × 石砚青灰外框 × 森草绿 `1px` 扁平输入框与无衬线正文，macOS 开启活字润墨、Windows 严格零晕墨清脆渲染）** 与 **`"forest-night"`（幽林深色：暖松炭黑 × 翠草绿扁平夜间模式，Windows 严格零晕墨）**；在「系统设置 → 外观界面」嵌入 **`[ A 原版配色 | ✳️ Absolutely！ | MO 莫兰迪色 | 🌱 草墨石砚 | 🌲 幽林深色 | 📖 暖纸深色 | 🌙 深色 ]`** 七段式切换（`A` 原版配色 `<1ms` 零开销回退官方配色与原版字体）、独立 **「跟随系统」** 日夜配对开关（保留浅色 `preset` 与深色 `darkPreset` 任意自由配对，点击相反极性预设即时预览并自动退出跟随）、独立 **`[ EN | 中文 ]`** 二元语言切换（`EN` 态观察器零开销休眠）及底部 **「主题补丁版本 / 立即热升级」** 行（支持 CLI `node install.mjs upgrade` 两阶段实机验活与失败自动回滚，绝不强杀重启客户端），自动持久化至 `user/config.json` 并同步 Windows 原生标题栏（含 `--custom-window-controls` 高对比自绘控制键）与 `Swarm` 子帧；
>   - **四层排版与双层遥测**：UI 西文直连官方 `Google Sans Flex` 可变字体（`#ag-font-faces` 常驻隔离防切换缺字）× 中文 `AgSarasaUI` 更纱黑体字重桥接；对话正文在书卷系皮肤下采用 `Anthropic Serif` + `Sarasa Mono Slab SC` 衬线，在 `草墨石砚` / `幽林深色` 下自动切换为 `Google Sans Flex`（释放 `wdth: 100` 舒展轴与 `slnt: -10` 斜体轴）+ 更纱黑体现代无衬线；代码与 `.inline-pill[data-uri]` 文件胶囊采用 `Anthropic Mono` 等宽；输入框采用单层合并边框（完整适配 `2.36.0` 最大化副栏悬浮胶囊）；内置 `2,418` 条零冲突汉化（含 `/` 斜杠命令描述与 Swarm 面板 `1.5s` 轮询零闪烁实例级护盾）、多路分屏/`/btw`/子 Agent 侧栏独立 SQLite 实时指标胶囊（`260ms` 悬浮意图防误触 + Remote SSH 无本地库自动隐身），以及「系统设置 → 本地扩展 → Token 统计」全量多维归因面板（支持 `modules.tokenAnalytics: false` 动态裁剪 ~100 KB 载荷）。
> - **真注入肉眼验真三特征（防 `2.33.0` 原生 `Google Sans Flex` 视觉假象）**：
>   1. 对话正文在 `MO` / `Absolutely！` / `暖纸深色` / `深色` 下为 `Anthropic Serif` 衬线体，在 `🌱 草墨石砚` / `🌲 幽林深色` 下为现代无衬线配草木绿点缀（`A` 原版配色恢复原生外观）；
>   2. 主输入框为单层合并边框（`MO` 下为 `2px` 烟岚石青 `#A3B5BA → #3D6470`，`Absolutely！` 下为 `2px` 暖橙火漆 `#DFAC98 → #A64229`，`草墨石砚` 下为 `1px` 细磨森草绿 `#CBD4CB → #386B4B`）；
>   3. 输入框底栏挂载实时指标胶囊（`.ag-live-metrics-pill`），外观面板显示七段式主题与 `界面语言 [ EN | 中文 ]` 行。
> - **两条执行红线**：
>   1. **严禁从头手写或篡改 `core/` 内核**：全部样式、词典、DOM 引擎与守护进程已预封装在 `core/`（受 `core/manifest.json` SHA-256 校验保护），直接通过 `node install.mjs` 部署；
>   2. **所有个性化定制仅在 `user/` 层修改**：`user/` 目录升级时永不覆盖，保存后守护进程在 `2.5s` 内自动检测 `mtimeMs` 热重载生效。
> - **🇨🇳 中国大陆境内网络与字体下载兜底铁律（Agent 启动即载入 · 必读）**：
>   - **常驻预知国内免代理双链接**：
>     - **飞书配套字体国内免代理下载页（核心兜底）**：<https://www.feishu.cn/wiki/V2lbwB8ykiLLXrkzY41cXjQ1nXc>（内嵌 `AnthropicMono-Regular.ttf`、`AnthropicSerif-Regular.ttf`、`AnthropicSerif-Bold.ttf`、`SarasaUiSC-TTF-v1.0.43.zip`、`SarasaMonoSlabSC-TTF-v1.0.43.zip` 共 5 张免登录直下卡片）
>     - **飞书主题图文整体落地页**：<https://www.feishu.cn/wiki/EQyqwJEqmi1LH3k11tzcmkMHnYd>
>   - **能力边界与主动推荐规则**：飞书知识库附件仅支持人类真实浏览器免登录满速点击下载（无 Cookie 终端 `curl/fetch` 无法直拉）。一旦遇到**① 中国大陆境内终端未配代理导致 `--auto-download` 连接报错/超时**、**② 跨境拉取 `170 MB` 更纱字体包速度过慢/长时间卡住**、或 **③ 用户安装后发现缺字体 / 事后重新修复安装字体**，Agent **切勿盲目循环重试慢速终端下载**，应第一时间主动向用户推荐打开上方**飞书配套字体国内下载页**将文件手动下载至本地同一文件夹（无需手动解压 `.zip`），再执行 `node install.mjs install-fonts --from "<下载目录>"` 一键自动解压并完成注册！

---

## 一、核心资源链接与示例基准

1. **多源字体镜像与国内飞书免代理兜底（Cloudflare R2 主源 + GitHub Release 备源 + Google Drive + 飞书国内浏览器分流）**：
   - 必备字体：`AnthropicSerif-Regular.ttf`、`AnthropicSerif-Bold.ttf`、`AnthropicMono-Regular.ttf`，以及更纱黑体中文包（`v5.5.0` UI 西文直连官方 `Google Sans Flex`，**不再依赖 `AnthropicSans-*.ttf`**）。
   - **🇨🇳 中国大陆浏览器手动下载首选兜底（免代理、免登录满速）**：
     - **飞书配套字体国内下载页**：<https://www.feishu.cn/wiki/V2lbwB8ykiLLXrkzY41cXjQ1nXc>（页面内含 3 个 `Anthropic*.ttf` 与拆分为 `SarasaUiSC-TTF-v1.0.43.zip` + `SarasaMonoSlabSC-TTF-v1.0.43.zip` 的 14 字重更纱包；全部下载到同一目录后无需解压，`install-fonts --from "<下载目录>"` 会自动识别并解压两个 `.zip` 及全部 `.ttf`）
     - **飞书端主题整体落地页（图文介绍与指引）**：<https://www.feishu.cn/wiki/EQyqwJEqmi1LH3k11tzcmkMHnYd>
   - **全平台首选脚本一键自动下载与安装**：`install.mjs` 内置多镜像自动回退下载器（优先走 **Cloudflare R2** `https://img.chuanban.cc/fonts/chuanban-suite/`，更纱黑体自动按 **Cloudflare R2 → GitHub Release (`fonts-sarasa-v1.0.43`) → Google Drive** 顺序切换；遇到 Google Drive 配额超限 HTML 页立即熔断切源并强制校验二进制魔数与 SHA-256，Windows 自动探测系统代理并自动解压 `.zip`），直接运行 **`node install.mjs install-fonts --auto-download`**（Windows 退订旧 `SuperTTC` 加 `--retire-super-ttc`；如需指定优先源可加 `--mirror cloudflare-r2|github-release|google-drive`）即可补齐全部缺失字体。
   - **海外及其他手动下载镜像（Windows 强烈推荐拆分版 SC TTF）**：若需从海外镜像浏览器下载，可从 **[Cloudflare R2 直链 (`Windows-Sarasa-Split-SC-TTF-v1.0.43.zip`)](https://img.chuanban.cc/fonts/chuanban-suite/Windows-Sarasa-Split-SC-TTF-v1.0.43.zip)**、**[GitHub Release 镜像 (`fonts-sarasa-v1.0.43`)](https://github.com/Anarcadia/chuanban-antigravity-theme-patch/releases/tag/fonts-sarasa-v1.0.43)** 或 [Google Drive 共享目录](https://drive.google.com/drive/folders/1NX92SgVUqtSjWg6bt6sIJXy-cn7J_boC) 获取（避免 791 MB `Sarasa-SuperTTC.ttc` 在 DirectWrite/Chromium 引起卡顿与 >2GB 虚存占用，见 #19）；无需手动解压即可运行 `node install.mjs install-fonts --from "<下载目录或.zip路径>" --retire-super-ttc`（macOS 更纱黑体亦可用 `brew install --cask font-sarasa-gothic`）。
2. **GitHub 代码仓库**：<https://github.com/Anarcadia/chuanban-antigravity-theme-patch>
3. **飞书主题整体落地页（国内免代理）**：<https://www.feishu.cn/wiki/EQyqwJEqmi1LH3k11tzcmkMHnYd>（嵌套字体下载子页：<https://www.feishu.cn/wiki/V2lbwB8ykiLLXrkzY41cXjQ1nXc>）
4. **Notion 引导页**：<https://chuanban.notion.site/chuanban-antigravity-theme-patch-db7c5846f37546be9481cd791aed0554>

### 实机样式基准参考
- **默认莫兰迪浅色主界面视图（暖宣纸画布 + 烟岚石青单线输入框 + 实时遥测悬停详情卡）**：[`assets/preview-morandi-workbench.png`](assets/preview-morandi-workbench.png)
- **外观皮肤预设与 `[ EN | 中文 ]` 语言切换视图（`v6.1.0` 已扩展为七段式）**：[`assets/preview-theme-lang-switcher.png`](assets/preview-theme-lang-switcher.png)
- **`Absolutely！` 主题主界面视图（书卷暖白高对比工作台 + 暖橙蜡封输入框 + 子 Agent 副栏汉化）**：[`assets/preview-absolutely-workbench.png`](assets/preview-absolutely-workbench.png)
- **黑夜界面视图（暖纸深色 / 深海碳黑 + 代码审阅 Diff 视图）**：[`assets/preview-dark-workbench.png`](assets/preview-dark-workbench.png)

---

## 二、Node.js 运行时分级要求

> **多版本环境提示**：若用户电脑装有 `nvm` / `fnm` / `volta` / Homebrew Node，请优先选用 **`Node.js >= 22.13.0`** 执行 `node install.mjs install`（安装器会将当前 `process.execPath` 绝对路径固化写入系统自启服务）。

| 运行时版本 | 七段式主题 + 跟随系统 / 单线边框 / 四层字体 | 2,418 条汉化 + `[ EN \| 中文 ]` 零重刷切换 | 死锁/冷启动自愈 + M2 端口与参数接力 + 缩放修复 | SQLite 实时指标胶囊 + 设置「Token 统计」 (`node:sqlite`) |
| :--- | :---: | :---: | :---: | :---: |
| **Node.js `>= 22.13.0`**（推荐） | ✅ 全量启用 | ✅ 全量启用 | ✅ 全量启用 | ✅ **自动启用**（实时胶囊 + 全量多维 Token 归因统计） |
| **Node.js `22.0.0 ~ 22.12.x`** | ✅ 全量启用 | ✅ 全量启用 | ✅ 全量启用 | ⚠️ 自动优雅关闭（后台零报错） |
| **Node.js `< 22.0.0`** | ❌ `install.mjs` 拦截提示 | ❌ 需升级至 Node 22+ | — | — |

---

## 三、目录结构：`core/` 只读内核 + `user/` 无损改装层

运行态默认安装路径：`~/.gemini/antigravity/theme-patch/`（macOS / Linux）或 `%USERPROFILE%\.gemini\antigravity\theme-patch\`（Windows）：

```text
chuanban-antigravity-theme-patch/
├── install.mjs                 # 生命周期 CLI（install / relaunch / download-fonts / install-fonts / doctor / verify / rollback / uninstall / pack）
├── SKILL.md                    # 面向 AI Agent 的部署与二次改装契约（本文件）
├── README.md                   # 面向用户的项目说明与快速上手指南
├── CHANGELOG.md                # 版本演进记录
├── LICENSE                     # MIT 开源许可协议
├── plugins/                    # 【官方原生插件包】install / upgrade 自动同步至 ~/.gemini/config/plugins/
│   ├── chuanban-antigravity-themes/ # Layer 1：8 套合规 PluginThemeItem 官方主题插件（18 seeds + 18 syntax + wallpapers）
│   └── chuanban-token-analytics/    # Layer 2：零 CDP 原生右侧栏 Token Analytics UI Plugin (Sidecar)
├── core/                       # 【只读内核】随版本升级原子替换，Agent 严禁直接修改
│   ├── manifest.json           # 版本号（6.5.1）、bundledPlugins 与 core/* 四件套 SHA-256 校验清单
│   ├── daemon.mjs              # Node CDP 守护进程（宿主独占指纹门禁、2.33.0+~2.36.0+ M2 冷启动自动接力重启与 OS 分层启动参数/Windows 系统代理保留、双镜像低频只读更新检测与一键热升级桥接、Windows .lnk 限深更新自愈、NTFS 原子写盘退避防锁、SingletonLock/lockfile 全平台零子进程空闲短路、SQLite O(1) 增量胶囊与全量 Token 统计归因、WSL2 双轨只读读取、Swarm 子帧同步与载荷裁剪、2.5s 热重载感知）
│   ├── runtime.js              # 浏览器端注入引擎（七段式外观主题 +「跟随系统」日夜配对开关 + `[ EN | 中文 ]` 二元语言零重刷切换 + 补丁版本行与一键热升级、#ag-font-faces 常驻字库防缺字、Windows TitleBarOverlay 零过渡污染同步、Swarm 子帧 1.5s 轮询零闪烁护盾与原版底色还原、O(1) 观察器短路、指标胶囊 260ms 悬浮意图与 rAF 合批）
│   ├── theme.css               # 样式表（莫兰迪古典矿物默认视觉、草墨石砚无损细磨石纹无衬线浅色皮肤与幽林深色草木夜间皮肤、烟岚石青/火漆/森草绿单层合并输入框与 2.36.0 悬浮胶囊同心圆角适配、`Absolutely！` 与暖纸/深海深色预设、2.35.0+ 自绘窗口控制键高对比适配、指标胶囊与 Token 统计 `@container` 自适应面板）
│   └── i18n.json               # 2,438 条零冲突标准 JSON 基准词典（兼容 PowerShell 5.1 ConvertFrom-Json，挂载至 Object.create(null)）
└── user/                       # 【用户改装层】升级 100% 保留，守护进程每 2.5s 检测 mtimeMs 热重载注入
    ├── config.json             # 开关配置（enabled / channel / preset / darkPreset / contextLimit / contextLimitOverride / modules / themeVars / darkThemeVars）
    ├── custom.css              # 自定义追加 CSS（独立挂载于 #antigravity-user-custom-style）
    ├── themes/                 # L2 自定义与第三方子主题槽（_template.jsonc 模板；放入 .json/.jsonc + 可选同名 .css 即自动浮现「自定义主题」单选栏）
    ├── i18n/                   # 可选独立自定义词包目录（*.json，按文件名顺序叠加于船板词库之上）
    ├── i18n.override.json      # 三模式自定义汉化词库槽（terms 全局词汇微调 / byZh 中文句替换 / byEn 或扁平英文键覆盖，最高优先级）
    └── custom.js               # 前端自定义 JS 钩子（支持 ctx.onCleanup(fn)、ctx.userThemes、ctx.setLightPreset / setDarkPreset 等）
```

---

## 四、AI Agent 标准部署流程与关键边缘场景处理

### Step 1：环境与字体前置检查
```bash
node install.mjs doctor
```
重点检查输出中的 `fonts.allRequiredInstalled`、`fonts.missing`、`fonts.unregisteredWarning`（Windows 手动复制漏写注册表告警）与 `fonts.superTtcWarning`：
- **若 `fonts.allRequiredInstalled === false`（或 `fonts.unregisteredWarning` 非空）**：
  1. **若用户本地已下载好字体目录或 `.zip` 压缩包（如 `~/Downloads`）**：直接一键安装（支持自动识别并解压目录内字体 `.zip`，Windows 下采用 `.NET Microsoft.Win32.Registry` UTF-16 写入 `HKCU\...\Fonts` 并广播 `WM_FONTCHANGE`，规避中文用户名乱码）：
     ```bash
     node install.mjs install-fonts --from "<字体目录或.zip路径>"
     ```
     *（关键：在 Windows 10/11 下，单纯复制字体文件到用户字体目录不会写 `HKCU\...\Fonts` 注册表，Chromium `local()` 将无法识别字体，**必须**通过 `install-fonts` 注册；若 `doctor` 提示 `fonts.unregisteredWarning`，直接对 `%LOCALAPPDATA%\Microsoft\Windows\Fonts` 运行 `install-fonts --from` 即可原地补写注册表。）*
  2. **若本地尚未下载（新用户首选，全自动下载 + 解压 + 注册）**：
     ```bash
     # 自动下载缺失的 Anthropic Serif/Mono + 170 MB 精简拆分版更纱黑体 .zip 并安装注册
     node install.mjs install-fonts --auto-download

     # 若 Windows 此前装过 791 MB SuperTTC，追加 --retire-super-ttc 一并退订
     node install.mjs install-fonts --auto-download --retire-super-ttc
     ```
     *（内部采用 **Cloudflare R2 → GitHub Release (`fonts-sarasa-v1.0.43`) → Google Drive** 多源自动回退，遇到 Google Drive 配额超限 HTML 页会立即熔断切换下一个镜像源；Windows 下自动探测系统代理并支持 `curl.exe` → `.NET HttpClient` → `fetch` 三级传输回退，且强制校验二进制魔数与 SHA-256。若仅需先下载不安装，可运行 `node install.mjs download-fonts [--mirror cloudflare-r2|github-release|google-drive]`。）*
  3. **🇨🇳 中国大陆境内下载遇阻、下载过慢或事后重新修复安装的模拟处置SOP（高频实战必读）**：
     - **典型触发信号（模拟现场）**：
       - **信号 A（下载遇阻/报错）**：用户位于中国大陆境内且终端未挂载代理，`node install.mjs install-fonts --auto-download` 连接 Cloudflare R2 / GitHub Release / Google Drive 连续超时或返回 `ok: false`；
       - **信号 B（跨境过慢卡顿）**：`--auto-download` 在拉取 `170 MB` 更纱字体包时长时间停滞、速率极低（如超过 `45~60s` 仍未完成），继续硬等会严重拖慢安装体验；
       - **信号 C（事后修复/补装）**：用户此前先装了主题但跳过了字体，或换机后发现正文字体回退系统默认宋黑体、Windows 手动拷字体漏写注册表，事后要求“修复/重装主题字体”。
     - **Agent 标准应对动作（禁止死磕重试，主动分流引导）**：
       1. **切勿在终端反复死磕跨境重试或试图用 `curl` 抓取飞书页面**（飞书附件依赖真实浏览器游客 Session，命令行无 Cookie 无法直下）；
       2. 若当前处于首次安装流程，**可先继续执行 Step 2（`node install.mjs install`）将主题配色、汉化与后台守护先行部署就绪**，不因字体下载阻塞主流程；
       3. **立即向用户发送飞书国内免代理下载指引（可直接参考以下标准话术）**：
          > 检测到当前终端跨境拉取字体包受阻/较慢。你可以直接用浏览器（无需代理、无需登录）打开**飞书国内免代理字体镜像下载页**：  
          > 👉 **<https://www.feishu.cn/wiki/V2lbwB8ykiLLXrkzY41cXjQ1nXc>**（主题整体图文落地页：<https://www.feishu.cn/wiki/EQyqwJEqmi1LH3k11tzcmkMHnYd>）  
          > 将页面内的 5 个文件（`AnthropicMono-Regular.ttf`、`AnthropicSerif-Regular.ttf`、`AnthropicSerif-Bold.ttf` 以及 `SarasaUiSC-TTF-v1.0.43.zip`、`SarasaMonoSlabSC-TTF-v1.0.43.zip`）全部点击下载到同一个文件夹（如系统的「下载 / `Downloads`」目录，**无需手动解压 `.zip`**），下载完成后告诉我就行，我帮你一键解压并写入系统字体库！
       4. 用户确认下载完毕后，直接运行（`install-fonts` 会自动并发识别并解压目录内全部 `.zip` 与 `.ttf`，Windows 自动完成 UTF-16 注册表写入）：
          ```bash
          # 首次安装目录内执行（或事后修复时替换为 ~/.gemini/antigravity/theme-patch/install.mjs）
          node install.mjs install-fonts --from "<用户下载目录路径>"
          # 若在海外网络需手动下载，仍可回退 Cloudflare R2 / GitHub Release (fonts-sarasa-v1.0.43) / Google Drive；macOS 亦可用 brew install --cask font-sarasa-gothic
          ```
  4. **Windows 重启生效提示**：若 `install-fonts` 返回 `restartAntigravityRequired: true`，说明 Antigravity 正在运行且 DirectWrite 已缓存旧字体列表，需在 Step 2 完成后重启一次客户端（`relaunch` 或手动重开）使新字体立即生效。
- **若老用户此前使用早期 `v1 ~ v4` 单文件版 `~/.gemini/antigravity/scripts/antigravity-font-daemon.mjs`**：先读取旧文件检查是否有用户手改过的字号或配色值，安装完成后将其迁入 `~/.gemini/antigravity/theme-patch/user/config.json` 或 `user/custom.css`。

### Step 2：安装内核与注册系统常驻服务
```bash
# 默认安装（channel="auto"，单守护进程同时自动兼容 Stable 正式版与 Insiders 预览版窗口）
node install.mjs install

# 可选：安装时直接指定初始白天预设或黑夜预设
node install.mjs install --preset morandi --dark-preset claude-warm

# （仅在需要重置 user/ 模板时使用）先备份旧 user/ 至 backups/<timestamp>-user/，再同步最新模板
node install.mjs install --sync-user
```
**关键行为与边缘判读（必读）**：
1. **单图标纯净模式（双平台均无多余图标）**：
   - Windows 自动原地为桌面/公共桌面/开始菜单/任务栏 5 处 `Antigravity.lnk` 幂等追加 `--remote-debugging-port=0`（`"launcherMode": "in-place-lnk"`）；Linux 写入 `~/.local/share/applications/antigravity.desktop`；
   - **macOS 默认不创建第二个 `.app` 图标**：`doctor` / `install` 返回 `"launcherMode": "single-icon-m2-relay"` 且 `"launcherInstalled": false` **属于正常预期设计，切勿误判为安装失败**（仅显式传 `--with-launcher` 时才生成可选启动器）。
2. **Antigravity `2.33.0+` 调试端口接力与防 Agent 自断会话**：
   - Antigravity `2.33.0+` 默认不生成 `DevToolsActivePort`，需携带 `--remote-debugging-port=0` 启动。后台守护进程内置 **M2 冷启动接力**：当用户日常点击原版图标或 Windows 热更新（`--updated`）重启时，守护进程会在冷启动前 `12s`（更新重启 `25s`）内自动无感补参重拉，且**对运行已超时间窗的存量会话 100% 豁免绝不强杀**。
   - **若 `install` 或 `doctor` 返回 `"cdpStatus": "missing_opt_in_flag"`**：
     - **场景 A（当前 Agent 正运行在 Antigravity 内部对话中）**：**严禁加 `--force` 同步调用 `relaunch` 自杀中断当前回复！**（不带 `--force` 调用也会被 15 秒 `.db-wal` 活跃会话门禁以退出码 `2` 安全拦截）。请直接告知用户补丁与后台守护已部署就绪，等本轮对话结束后**手动退出重开一次 Antigravity**（`M2` 将自动接力），或在外部终端执行：
       - macOS / Linux：`node ~/.gemini/antigravity/theme-patch/install.mjs relaunch`
       - Windows PowerShell：`node "$HOME\.gemini\antigravity\theme-patch\install.mjs" relaunch`
     - **场景 B（当前 Agent 运行在外部独立终端，如 Claude Code / Codex / iTerm2 / Windows Terminal，且 Antigravity 无正在输出的对话）**：可直接运行 `node install.mjs relaunch` 自动完成平滑重启与重注。

### Step 3：CDP 实机注入验收
```bash
node install.mjs verify
```
当输出 `"ok": true`、`"bodyReady": true`、`"hasStyle": true`、`"dictCount": 2418` 且 `fonts.allRequiredInstalled: true`（在源码仓库目录运行 `doctor` 时还会返回 `sourceSync.inSync: true` 校验仓库与已安装内核是否一致）时，代表主题、字体、汉化与指标胶囊已全部实机生效。

### Step 4（可选）：配套独立写作插件 Amark 安装引导

> **架构边界（严禁合并代码）**：本主题补丁仓库**不包含、不合并、也不托管** Amark 源码或安装包；两款项目完全独立维护与发版，仅在用户首次初始化安装主题时提供可选的一并安装引导。

1. **触发与静默跳过条件**：
   - **仅在首次初始化安装**，且本机尚未安装 Amark（即 `~/.gemini/config/plugins/amark/plugin.json` 或 Windows `%USERPROFILE%\.gemini\config\plugins\amark\plugin.json` 不存在）时询问一次；
   - 若本机已安装 Amark，或当前属于热升级、修复字体、排障等非初始化流程，**静默跳过，切勿重复推荐**；
   - 若当前在 Antigravity 内部执行安装且 Step 2 返回 `missing_opt_in_flag` 需要用户重启客户端，建议在提醒重开前完成本步询问，用户同意则先装完 Amark，后续只需重开一次客户端即可同时启用。
2. **极简询问话术（尊重用户选择，随时可跳过）**：
   > 主题补丁已部署就绪！顺便问一下：是否需要一并安装船板开源的独立写作插件 **Amark**？（专为 Google Antigravity 打造的右侧栏/全屏 AI 协同 Markdown 编辑器，支持直接划句子提问或开新对话提问、一键翻译、一键 Unicode / Markdown / Obsidian 排版转换与优化，外加针对汉字 CJK 排版的深度优化，并可与刚装好的主题实时联动换肤；完全独立安装、不合并在主题补丁内，不需要可直接跳过。）
3. **用户同意后的零编译独立安装流程（免 `pnpm` / 免构建，复用 Antigravity 内置 Node）**：
   - 动态读取 Amark 最新版清单 `latest.json`（附加时间戳 `?t=<timestamp>` 绕开边缘缓存，双源回退）：
     - 国内高速源：`https://img.chuanban.cc/plugins/amark/latest.json?t=<timestamp>`
     - GitHub 官方回退：`https://github.com/Anarcadia/Amark-antigravity-editor/releases/latest/download/latest.json`
   - 按平台选取发行包（macOS / Linux 取 `updateBundle` `.tar.gz`，Windows 取 `fullBundle` `.zip`），优先 `cloudflare-r2` 镜像、失败回退 `github-release`，校验下载文件 `SHA-256` 与清单一致后解压至 Antigravity 插件目录：
     - **macOS / Linux**：解压至 `~/.gemini/config/plugins/`（`mkdir -p ~/.gemini/config/plugins && tar -xzf <bundle>.tar.gz -C ~/.gemini/config/plugins/`）
     - **Windows（PowerShell）**：解压至 `$HOME\.gemini\config\plugins\`（`Expand-Archive -Path <bundle>.zip -DestinationPath "$HOME\.gemini\config\plugins" -Force`）
   - 核验 `<plugins>/amark/plugin.json` 已落盘即安装完成。
4. **安装完成后必须向用户交付的两项极简说明**：
   - **Amark 极简介绍**：Amark 是面向长文与日常文档创作的 Antigravity 独立 AI 协同 Markdown 编辑器（在右侧辅助分屏点击 **`+` → Amark** 或直接点击对话中的 `.md` 文件即可打开），支持直接划句子提问或开新对话提问、一键翻译、一键 Unicode / Markdown / Obsidian 排版转换与优化，外加针对汉字 CJK 排版的深度优化，并自动与本主题联动切换昼夜与多套皮肤。
   - **独立更新方法（必讲）**：Amark **与本主题补丁独立维护，不会随主题补丁一起更新**；后续如需升级，请直接在 Amark 面板右上角打开 **`⚙ 设置 → 版本与一键更新`**，点击 **「检查更新」** 即可在线热更新（内置国内 R2 + GitHub 双源、SHA-256 校验与一键回滚）。独立仓库：<https://github.com/Anarcadia/Amark-antigravity-editor> 。

---

## 五、个性化改装与故障排障规范

永远在 `~/.gemini/antigravity/theme-patch/user/`（Windows 为 `%USERPROFILE%\.gemini\antigravity\theme-patch\user\`）下修改，**无需重启守护进程或客户端**（保存后 `2.5s` 自动热生效）。

### 1. 修改配色预设、字号变量或模块开关（`user/config.json`）
```json
{
  "enabled": true,
  "channel": "auto",
  "preset": "morandi",
  "darkPreset": "onyx",
  "installedLocale": "zh-CN",
  "contextLimit": 256000,
  "modules": {
    "i18n": true,
    "metrics": true,
    "tokenAnalytics": true,
    "composerWaxSeal": true,
    "cjkTildeFix": true,
    "contextMenu": true,
    "deadlockHealer": true,
    "coldBootHealer": true,
    "zoomShortcuts": true,
    "cdpAutoRelaunch": true,
    "updateCheck": true,
    "customCss": true,
    "customJs": true
  },
  "themeVars": {
    "--ag-chat-font-size": "16px"
  }
}
```
- **`preset`（浅色与原版预设）**：`"morandi"`（默认莫兰迪古典矿物）、`"meadow"`（**草墨石砚**：潜意识级细磨灰石画布 × 石砚青灰外框 × 森草绿现代扁平配无衬线正文，macOS 开启活字润墨、Windows 严格零晕墨）、`"absolutely"`（致敬 Claude 书卷暖白）、`"native"`（官方原版配色与原版字体）、`"claude-desktop-purewhite"`（莫兰迪素绢浅雾）、`"vintage-deep"`（莫兰迪敦煌古壁）；旧版 `"high-contrast"` 升级时自动平滑映射至 `"morandi"`。
- **`darkPreset`（黑夜配色预设）**：默认 `"onyx"`（深海石青碳黑）；设为 `"forest-night"`（**幽林深色**：暖松炭黑 × 翠草绿现代扁平无衬线夜间，外观面板 **🌲 松树按钮**）或 `"claude-warm"`（**暖纸深色**：书卷暖炭夜间，外观面板 **📖 书卷按钮**）并自动持久化。
- **`modules.i18n`（界面汉化开关）**：默认 `true`（也可直接在外观界面点击 **`[ EN | 中文 ]`** 一键切换并自动落盘，无需重新编译注入包）。
- **`contextLimit` / `contextLimitOverride`**：默认从会话元数据动态识别真实模型上下文窗口（`256k` / `512k` / `840k` / `1M+`），缺失时回退 `contextLimit`；如需全局强制锁定固定上限，可设正整数 `"contextLimitOverride": 1000000`。
- **`modules`**：支持独立开关各模块（如设 `"cjkTildeFix": false` 或别名 `"tildeStrikeGuard": false` 关闭对话 Markdown 中单波浪号 `~` 区间/路径/约数误渲染为 `<del>` 删除线的零 VDOM 破坏还原保护——该保护在 `"native"` 原版配色下默认同样生效，设 `"tokenAnalytics": false` 关闭设置弹窗「Token 统计」Tab 并动态剥离 ~100 KB CSS/JS 注入载荷，设 `"contextMenu": false` 关闭主题化右键菜单并还原原生系统菜单，设 `"updateCheck": false` 关闭每 24 小时一次的后台只读更新检测、外观面板版本行与一键「立即热升级」入口，设 `"cdpAutoRelaunch": false` 关闭冷启动自动补参重拉，或将顶层 `"enabled": false` 保存以在 `2.5s` 内无损卸载全部样式并还原英文界面）。
- **`themeVars` / `darkThemeVars`**：自动注入 `<style id="ag-user-theme-vars">`；普通色彩变量（如 `--sidebar`）仅作用于白天模式，如需微调黑夜模式核心色彩变量请写入可选对象 `"darkThemeVars": { "--background": "#1B1A18" }`。

### 2. 追加自定义 CSS（`user/custom.css`）
编写标准原生 CSS（零反斜杠转义），保存后 `2.5s` 自动挂载于最高优先级的 `<style id="antigravity-user-custom-style">`；仅针对单模式微调时请加 `body:not(.dark)` 或 `body.dark` 前缀。
- **注意（`native` 原版配色旁路契约）**：当用户切换至 `A 原版配色`（`preset: "native"`）时，`#antigravity-user-custom-style` 会随皮肤层样式表一同设为 `disabled = true`（确保配色覆盖干净退场）。**若社区插件需要在 `native` 模式下继续保留自身 UI 控件（如设置行/开关）样式，请通过下方 `ctx.injectStyle(id, css, { persistInNative: true })` 注入独立样式表**。

### 3. 三模式自定义汉化词库槽（`user/i18n.override.json` & `user/i18n/*.json` · `v6.5.0+`）
配合外观页默认开启的 **「自定义汉化优化」**（`i18nPolish: true`）与 **`[编辑词库 ↗]`** 按钮，采用「官方 `zh-CN` → 船板精校词库 → `user/i18n/*.json` 词包 → `user/i18n.override.json`」四层洋葱叠加：
- **`"terms": { "旧词汇": "新词汇" }`**：傻瓜式单趟全局词汇替换（自动处理中英混排空格，一处修改全站长短句同步生效）；
- **`"byZh": { "界面上看到的任意中文": "你的新译文" }`**：同时匹配船板当前译文与官方原生 `zh-CN` 译文（容忍末尾标点差异）；
- **`"byEn": { "English Source": "自定义中文" }`**（兼容顶层扁平键与 `"exact"`）：按英文原词增补或精准覆盖。所有增删改在 `2.5s` 内对已渲染文字与 `title`/`placeholder`/`aria-label` 属性 100% 实时生效或无损还原。

### 3.5. L2 第三方与自定义子主题配置槽（`user/themes/*.json[c]` + 可选 `<id>.css` · `v6.5.0+`）
- **双生态单文件兼容与 3 色自动推导**：100% 兼容官方 `/theme` JSONC 格式（含注释与尾逗号），最少仅需 `id`、`mode`（`"light"` | `"dark"`）及 `seeds` 中的 `background`、`foreground`、`primary` 3 个十六进制颜色，内核即自动数学推导全部 18 项空间阴影种子、火漆印输入框、侧栏配额卡、Win32 标题栏、Swarm 子帧与 `Token 统计` Sidecar 配色；可选 `x_chuanban` 块支持 `zhLabel` / `enLabel`、`typography.proseMode`（`"editorial-serif"` | `"native-sans"`）及 `composer` / `onyxExactOverrides` 精细覆写。
- **同名 `<id>.css` 零残留沙盒装卸与按需 UI 浮现**：同目录可选同名 `<id>.css` 仅在该主题激活期挂载于 `#ag-user-theme-scoped-css`（位于 `theme.css` 之后、`user/custom.css` 之前，自动剥离远程 `@import` / 外链 `url()` / `image-set()`），切走或切至 `A 原版配色` 时 100% 零残留卸载。目录下无用户主题文件（仅 `_template.jsonc`）时外观页保持零新增行隐身；放入主题文件后 `<1s` 自动浮现单一 **「自定义主题」** 下拉栏，亦支持在 `user/config.json` 的 `preset` / `darkPreset` 指定或通过 `ctx.setLightPreset(id)` / `ctx.setDarkPreset(id)` 编程切换。

### 4. 前端自定义 JS 扩展（`user/custom.js`）
在独立 `try/catch` 沙箱执行，入参 `ctx` 提供 `ctx.version`、`ctx.preset`、`ctx.darkPreset`、`ctx.activeTheme`（只读快照，含 `mode`/`activePreset`/`isUserTheme`）、`ctx.userThemes`（已加载 `user/themes/` 只读元数据列表）、`ctx.setLightPreset(id, persist)`、`ctx.setDarkPreset(id, persist)`、`ctx.config`、`ctx.modules`、`ctx.dict`、`ctx.metrics`、`ctx.syncPreset()`、`ctx.ensureMetricsPill(true)`、`ctx.injectStyle(id, css, options)`、`ctx.onAppearanceBoxReady(fn)` 与 `ctx.onCleanup(fn)`。
- **`ctx.injectStyle(id, css, { persistInNative = true, autoCleanup = true })`**（`v6.3.18+`）：为社区插件挂载独立的 `<style id="ag-plugin-style-<id>" data-ag-plugin-style="...">` 标签并自动接入 `ctx.onCleanup` 热重载清理；默认 `persistInNative: true`（在 `A 原版配色` 下仍保持生效，解决插件控件样式丢失），显式传 `{ persistInNative: false }` 则随原版配色自动旁路。
- **`ctx.onAppearanceBoxReady(fn)`**（`v6.3.18+`）：当「系统设置 → 外观界面」的 `[data-ag-plugin-settings-box="1"]` 容器就绪（含打开后热重载或反复关闭/重开设置页）时自动回调 `fn(box, card)` 并返回 `unsubscribe()`（热重载自动解绑），**社区插件无需再往 `document.body` 挂载全子树 `MutationObserver`**。
- **社区插件轻量元数据登记与只读更新提醒（`v6.4.0+` · `user/plugins.json` & `ctx.pluginUpdates`）**：社区插件安装脚本可执行 `node ~/.gemini/antigravity/theme-patch/install.mjs register-plugin --id <id> --name "<名称>" --version <x.y.z> --repo <owner/repo> [--update-hint "<单行升级指令>"]`（卸载时执行 `unregister-plugin --id <id>`；亦支持直接维护单一显式真值文件 `user/plugins.json`）。无 `user/plugins.json` 时 `0` 额外开销；有登记时由守护进程在新登记 `1.5s` 防抖首查、手动点击「检查更新」（手动检查会同步清除已忽略版本标记）或 `24h` 低频周期串行读取 `https://github.com/<owner>/<repo>/releases/latest` 的 `302` 版本号（纯只读提醒、明文代码框展示自声明升级指令，绝不拉取或执行外部代码，可通过 `modules.pluginUpdateCheck: false` 单独关闭），结果同步至外观设置页及前端只读冻结快照 `ctx.pluginUpdates` / `ctx.onPluginUpdatesChange(fn)`。
- **`user/` 社区插件免误翻与观察器零开销旁路契约**：第三方或用户自建 `user/` UI 组件只需在挂载容器上声明 **`data-ag-plugin-ui="1"`** 或 **`data-ag-no-i18n="1"`**（内核已内置兼容社区插件 `[data-ag-sb-ui]` 与 `[data-ag-quota-ui]`），主仓 `MutationObserver` 即自动将其整棵子树纳入 `DEFAULT_EXCLUDE_I18N` 与弹窗快速跳过白名单，既防止英文会话标题/项目名被词典误翻，也彻底消除观察器互踩开销。

### 5. 故障定界、回滚与卸载
```bash
# 安全模式：绕过 user/ 层仅注入纯净 core/ 内核，快速定界是否为自定义配置冲突
node install.mjs verify --safe-mode

# 检查环境、字体完整性、进程参数、core/* SHA-256 与窗口实时状态
node install.mjs doctor

# 事后修复/补装字体（推荐国内用户在浏览器打开 https://www.feishu.cn/wiki/V2lbwB8ykiLLXrkzY41cXjQ1nXc 下载全部文件至同一目录后执行）：
node ~/.gemini/antigravity/theme-patch/install.mjs install-fonts --from "<下载目录路径>"

# 检查更新或原地事务性热升级（从 Cloudflare R2 / GitHub Release 拉取增量包 + 自举交接 + 失败自动回滚，绝不重启客户端）
node install.mjs upgrade --check
node install.mjs upgrade

# 一键回滚至上一次自动备份的快照版本并立即重注
node install.mjs rollback

# 卸载：停止自启服务与后台守护进程，并将当前已打开窗口即时还原为官方原貌（保留 user/ 配置）
node install.mjs uninstall
```

---

## 六、平台专项排障要点（Windows / macOS）

1. **Windows 杀毒软件拦截 `wscript.exe` 自启时的无黑框备选注册**：
   - `install.mjs` 默认以非提权中完整性（`ME` SDDL）注册 `AntigravityThemeDaemon` 计划任务调用静默 `.vbs`。若第三方安全软件拦截 `wscript.exe`，改用 `powershell.exe -WindowStyle Hidden` 并显式加 `/RL LIMITED`（防止高完整性任务产生 `.pid` 权限锁冲突）：
     ```powershell
     schtasks /create /tn "AntigravityThemeDaemon" /sc onlogon /rl LIMITED /tr "powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -Command \"& '$env:ProgramFiles\nodejs\node.exe' --disable-warning=ExperimentalWarning '$HOME\.gemini\antigravity\scripts\antigravity-font-daemon.mjs' --keep-alive\"" /f
     ```
2. **Windows WSL2 远程工作区指标胶囊说明**：
   - 守护进程会自动从注册表 `Lxss` 识别默认 WSL2 发行版，对历史库采用四斜杠只读 URI、对活跃 `-wal` 会话库采用临时快照双轨读取，并在 UNC 不可达时自动触发 `45s` `0-I/O` 熔断避免唤醒休眠虚拟机。
3. **Windows + Antigravity `2.38.0` 中文用户名目录导致 Sidecar 启动失败（`exit status 1` / `'TRON_RUN_AS_NODE'`）**：
   - **现象与定界**：当 Windows 用户目录包含中文/非 ASCII 字符（如 `C:\Users\<中文用户名>`）时，Antigravity `2.38.0` 宿主 `language_server.exe` 在 `cmd.exe` 拉起所有 Node Sidecar（包括官方内置 `swarm/swarm_board` 与本补丁 `chuanban-token-analytics`）时会出现命令截断（如 `'TRON_RUN_AS_NODE' is not recognized...`），**属于客户端上游宿主回归，而非补丁安装失败**；`node install.mjs doctor` 会自动检测 `sidecar.log` 并在 `officialPlugins.sidecarDiagnostics.knownHostBug` 中标注 `"win32_sidecar_non_ascii_cmd_truncation"`。
   - **即时兜底方案（浏览器独立打开完整「Token 统计」面板）**：运行以下命令即可在本地 `127.0.0.1` 启动独立服务并自动打开浏览器（按 `Ctrl+C` 退出）：
     ```powershell
     node "$HOME\.gemini\antigravity\theme-patch\install.mjs" token-analytics
     # 或直接调用后端（不自动弹窗可去掉 --open）：
     node "$HOME\.gemini\config\plugins\chuanban-token-analytics\sidecars\token_analytics\main.mjs" --standalone --port 0 --open
     ```
4. **macOS 中文会话标题外挂权限说明（可选）**：
   - 若用户本机额外部署了可选脚本 `antigravity-zh-title-patch.py`，客户端升级后若指标胶囊旁出现提示小点，悬停胶囊点击「复制命令」在终端执行一次即可恢复（未部署该外挂的用户无任何影响）。
