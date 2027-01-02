/**
 * chuanban-antigravity-theme-patch · Browser Runtime Engine (core/runtime.js)
 * 纯正浏览器端注入脚本（零模板字符串双重转义）。
 * 由 core/daemon.mjs 读取并将文件末尾的启动载荷占位符替换为实时配置与资源对象。
 */
(function runBoot(boot, fromDcl) {
  // 0. 顶层窗口隔离：仅允许主窗口与官方内置 Swarm 协作侧栏插件帧（绝不注入 Artifact / HTML 预览等子 iframe）
  const IS_SWARM_PLUGIN_FRAME = !!(
    window.location &&
    ((window.location.protocol === 'plugin:' && /^swarm--/i.test(window.location.hostname || '')) ||
      /^plugin:\/\/swarm--/i.test(String(window.location.href || '')))
  );
  if (window.top !== window && !IS_SWARM_PLUGIN_FRAME) return;
  if (!boot || typeof boot !== 'object') return;

  if (window.__ag_boot_dcl_handler) {
    try {
      window.removeEventListener('DOMContentLoaded', window.__ag_boot_dcl_handler);
    } catch (e) {}
    window.__ag_boot_dcl_handler = null;
  }
  if (window.__ag_boot_doc_observer) {
    try {
      window.__ag_boot_doc_observer.disconnect();
    } catch (e) {}
    window.__ag_boot_doc_observer = null;
  }

  const isPreloadHost = () => {
    if (IS_SWARM_PLUGIN_FRAME || (window.location && window.location.protocol === 'vscode-file:')) {
      return true;
    }
    if (window.__APP_CONFIG__ && window.__APP_CONFIG__.productName === 'antigravity') {
      return true;
    }
    return !!(
      window.electronNative &&
      ((typeof window.electronNative.setTitleBarOverlay === 'function' &&
        window.nativeStorage &&
        typeof window.nativeStorage.getItems === 'function') ||
        (typeof window.electronNative.getZoomLevel === 'function' &&
          window.electronNative.wcvBrowser &&
          typeof window.electronNative.wcvBrowser.setThemeColor === 'function'))
    );
  };

  const isAntigravityHost = () => {
    if (isPreloadHost()) return true;
    return !!(
      typeof document !== 'undefined' &&
      typeof document.querySelector === 'function' &&
      document.querySelector(
        'link[href*="/jetbox.css"], body[data-agy-theme], body[data-newux-theme], [id="antigravity.agentSidePanelInputBox"]'
      )
    );
  };

  const scheduleBootOnDcl = () => {
    if (typeof window.addEventListener !== 'function') return;
    window.__ag_boot_dcl_handler = () => {
      window.__ag_boot_dcl_handler = null;
      runBoot(boot, true);
    };
    window.addEventListener('DOMContentLoaded', window.__ag_boot_dcl_handler, { once: true });
  };

  if (typeof document === 'undefined' || !document.documentElement) {
    if (typeof document !== 'undefined') {
      // 主窗口 Preload 桥接已就绪但 <html> 尚未创建（NewDocument 0ms）：监听节点诞生微秒级瞬时挂载防闪白
      if (isPreloadHost() && typeof MutationObserver === 'function') {
        try {
          const obs = new MutationObserver(() => {
            if (document.documentElement) {
              try {
                obs.disconnect();
              } catch (e) {}
              window.__ag_boot_doc_observer = null;
              runBoot(boot, false);
            }
          });
          window.__ag_boot_doc_observer = obs;
          obs.observe(document, { childList: true });
        } catch (e) {}
      }
      if (!fromDcl && document.readyState === 'loading') {
        scheduleBootOnDcl();
      }
    }
    return;
  }

  if (!isAntigravityHost()) {
    if (!fromDcl && document.readyState === 'loading') {
      scheduleBootOnDcl();
      return;
    }
    window.__ag_skip_non_host = true;
    return;
  }

  if (window.__ag_skip_non_host) {
    try {
      delete window.__ag_skip_non_host;
    } catch (e) {
      window.__ag_skip_non_host = false;
    }
  }

  const PATCH_VERSION = boot.version || '20261201-v6.1.7';
  const DETECTED_OS =
    boot.platform || (/Win/i.test(navigator.platform || '') ? 'win32' : /Mac/i.test(navigator.platform || '') ? 'darwin' : 'linux');
  const ENABLED = boot.enabled !== false;
  const CSS_TEXT = boot.cssText || '';
  const CUSTOM_CSS_TEXT = boot.customCss || '';
  const THEME_VARS = boot.themeVars && typeof boot.themeVars === 'object' ? boot.themeVars : {};
  const DARK_THEME_VARS = boot.darkThemeVars && typeof boot.darkThemeVars === 'object' ? boot.darkThemeVars : {};
  const MODULES = Object.assign(
    {
      i18n: true,
      metrics: true,
      metricsOfficialBtn: true,
      quotaBar: false,
      tokenAnalytics: true,
      googleFonts: true,
      composerWaxSeal: true,
      perfShield: true,
      perfShieldContain: false,
      cjkTildeFix: true,
      contextMenu: true,
      deadlockHealer: true,
      coldBootHealer: true,
      zoomShortcuts: true,
      cdpAutoRelaunch: true,
      updateCheck: true,
      customCss: true,
      customJs: true
    },
    boot.modules || {}
  );
  let currentUpdateStatus = !IS_SWARM_PLUGIN_FRAME
    ? boot.preserveUpdateUiDuringCommit &&
      window.__ag_cached_update_status &&
      typeof window.__ag_cached_update_status === 'object'
      ? window.__ag_cached_update_status
      : boot.updateStatus && typeof boot.updateStatus === 'object'
        ? boot.updateStatus
        : null
    : null;
  if (!IS_SWARM_PLUGIN_FRAME && currentUpdateStatus) {
    window.__ag_cached_update_status = currentUpdateStatus;
  }
  let updateChangelogOpen = false;
  let updateCopyTimer = null;
  let updateCopyDone = false;

  const DEFAULT_PRESET = boot.preset || 'morandi';
  const DEFAULT_DARK_PRESET = boot.darkPreset || 'onyx';
  const USER_THEMES_SLOT =
    boot.userThemesSlot && typeof boot.userThemesSlot === 'object'
      ? boot.userThemesSlot
      : { themes: [], wallpaperDataUris: {}, parseErrors: [], count: 0 };
  window.__ag_user_themes_slot = USER_THEMES_SLOT;
  const FONT_MODE = boot.fontMode === 'native' ? 'native' : 'anthropic';
  const RAW_INSTALLED_LOCALE = String(boot.installedLocale || 'zh-CN').trim() || 'zh-CN';
  // 当前第一阶段仅实装 zh-CN 词典与无词典 none；非法预留值统一回落至 zh-CN 防按钮与词典语言错配
  const INSTALLED_LOCALE = RAW_INSTALLED_LOCALE === 'none' || RAW_INSTALLED_LOCALE === 'zh-CN' ? RAW_INSTALLED_LOCALE : 'zh-CN';
  const HAS_LOCALE_PACK =
    INSTALLED_LOCALE !== 'none' &&
    !!(boot.i18nDict && typeof boot.i18nDict === 'object' && Object.keys(boot.i18nDict).length > 0);

  // 预留多语种单选扩展元数据表（当前阶段使用 zh-CN；下一版本支持安装期单选 ja 或 none）
  const LOCALE_META = {
    'zh-CN': {
      btnLabel: '中文',
      tooltip: '简体中文',
      rowLabel: '界面语言',
      enTooltip: '英文原版',
      themeTooltips: {
        native: 'Antigravity 基础主题（释放给下方官方 Preset 与 /theme 自定义壁纸）',
        absolutely: 'Absolutely！',
        morandi: '莫兰迪色',
        meadow: '草墨石砚',
        forestNight: '幽林深色',
        pureWhite: '素绢浅雾',
        vintageDeep: '敦煌古壁',
        warmDark: '暖纸深色',
        onyx: '深色'
      },
      advThemeBadge: '高级主题',
      advThemeBaseActiveBadge: 'Antigravity 基础主题',
      advThemeSubDesc: '船板全栈排版、凹陷空间层次与专属控件质感；切至「Antigravity 基础主题」启用下方官方预设与 /theme 壁纸',
      advThemeBaseActiveSubDesc: '当前使用下方官方预设与 /theme 壁纸；点击右侧任意船板图标即可切回船板高级主题',
      baseThemeBadge: '官方基础主题',
      baseThemeActiveBadge: '当前生效中',
      baseThemeYieldedDesc:
        '当前由上方「船板高级主题」接管全局配色与质感。修改下方官方 Preset / 色值或点击右侧按钮，将自动切至「Antigravity 基础主题」以启用官方预设与 /theme 自定义壁纸。',
      baseThemeActiveDesc:
        '已交由官方基础预设与 /theme 自定义壁纸接管（船板右键菜单、IDE 跳转与配额遥测仍保持运行）；点击上方任意船板图标即可切回高级主题。',
      baseThemeSwitchBtn: '切至 Antigravity 基础主题',
      langOfficialBridgeNote: '已联动官方原生多语言引擎（零 DOM 扫描开销）',
      usageTokenCardTitle: '本地 Token 深度统计大盘',
      usageTokenCardDesc: '只读解析本机会话 SQLite 数据库：26 周热力图、逐模型与配额池归因、子 Agent 消耗及等效 API 成本估算（零后台轮询）',
      usageTokenCardBtn: '打开 Token 统计 ↗',
      extHeading: '本地扩展',
      tokenTab: 'Token 统计',
      claudePoolTitle: 'Claude 与 GPT-OSS 共享配额池',
      followSystemLabel: '跟随系统',
      followSystemLightPrefix: '浅色：',
      followSystemDarkPrefix: '深色：',
      followSystemPairSep: ' · ',
      followSystemNativeDesc: '原版浅色 · 原版深色',
      followSystemTooltip: '随操作系统自动切换浅色与深色预设（点击反极性预设将立即切换预览并退出跟随）',
      quotaBarEnableLabel: '左下角配额卡片',
      quotaBarEnableDesc: '启动时首次自动同步配额，平时默认点击或悬停查询（可选按消耗自动刷新），关闭后彻底卸载零占用',
      metricsOfficialBtnLabel: '官方原生配额查询圆环',
      metricsOfficialBtnDesc:
        '1、官方原生在右下角提供上下文查询圆环按钮，点击后会显示选项卡。2、这个和左下角的配额查询常驻选项卡功能有所重复，推荐选择一个打开即可，但两个都打开也不会引起任何问题。3、全都关闭的话，也可以在模型选择处查询用量，界面也会更加快速清爽。',
      tokenIconLabel: '侧栏插件图标',
      tokenIconColor: '彩色',
      tokenIconMono: '原味',
      tokenIconColorTip: '让外置插件以彩色图标显示，更明确其外部插件的身份',
      tokenIconMonoTip: '让插件统一使用 Antigravity 原生纯色线条的风格，更一体美观',
      updateRowLabel: '主题补丁版本',
      updateUpToDate: '已是最新',
      updatePrereleaseBadge: 'RC 测试版',
      updateDismissedSuffix: '（已忽略）',
      updateNeedHostSuffix: '（需升级客户端）',
      updateNeedNodeSuffix: '（需升级 Node）',
      updateIncompatHostDesc: '新版 v{lat} 需 Antigravity >= {min}（当前 {cur}），请先升级客户端',
      updateIncompatHostNoCurDesc: '新版 v{lat} 需 Antigravity >= {min}，请先升级客户端',
      updateIncompatNodeDesc: '新版 v{lat} 需 Node.js >= {min}，请先升级 Node 运行时',
      updateAvailableBadge: '有新版',
      updateNoRestartNote: '支持一键原地热升级或 CLI 升级，无需重启客户端',
      updateCheckedPrefix: '上次检查：',
      updateNotChecked: '尚未检查（后台启动 30s 后低频检测一次，每 24 小时最多一次）',
      updateCheckBtn: '检查更新',
      updateCheckingBtn: '检查中…',
      updateUpgradeNowBtn: '立即热升级',
      updateUpgradingBtn: '正在热升级…',
      updateErrorPrefix: '升级未完成：',
      updateShowNewBtn: '查看新版',
      updateCopyCmdBtn: '复制升级命令',
      updateCopiedBtn: '已复制 ✓',
      updateChangelogBtn: '更新内容',
      updateHideChangelogBtn: '收起内容',
      updateReleaseBtn: '发布页',
      updateDismissBtn: '忽略此版本',
      pluginUpdateTitle: '社区扩展更新',
      pluginUpdateCountBadge: '{n} 项可更新',
      pluginUpdateReadOnlyNote: '只读版本比对（绝不自动下载或执行外部代码）；上方指令由已登记扩展自声明，复制后请核对再执行',
      pluginUpdateCopyCmdBtn: '复制更新指令',
      pluginUpdateReleaseBtn: '发布页 ↗',
      pluginUpdateDismissBtn: '忽略',
      pluginUpdateAllLatestSuffix: ' · 已登记 {n} 个社区扩展（均已是最新）',
      pluginUpdateUncheckedSuffix: ' · 已登记 {n} 个社区扩展（待检查）',
      pluginUpdateIgnoredSuffix: ' · {n} 个扩展更新已忽略',
      pluginUpdateRestoreBtn: '恢复扩展提醒',
      i18nPolishLabel: '自定义汉化优化',
      i18nPolishDesc: '采用船板汉化精校术语词库，适用于对官方翻译不满的用户（支持 user/ 自定义词库）',
      i18nPolishInactiveSuffix: ' · 当前为英文界面，上方切至简体中文后生效',
      i18nPolishCustomBadge: '已加载 {n} 条自定义',
      i18nPolishParseErrBadge: '词库语法有误（暂保上一版）',
      i18nPolishSkippedSuffix: '（另有 {n} 条因缺失占位符被安全跳过）',
      i18nEditDictBtn: '编辑词库 ↗',
      i18nEditDictOpenedBtn: '已打开 ✓',
      i18nEditDictTip:
        '打开 user/i18n.override.json（内附 Vibe Coding 改词模板，保存后约 2.5 秒自动热生效；亦可在 user/i18n/ 放入独立词包）',
      extThemesLabel: '自定义主题',
      extThemesDesc: '已识别 user/themes/ 自定义皮肤配置，可随时与上方船板主主题自由切换（同名 .css 切换零残留）',
      extThemesActiveBadge: '生效中',
      extThemesCountBadge: '已载入 {n} 套',
      extThemesParseErrBadge: '主题 JSON 语法有误（暂保上一版）',
      extThemesOffOpt: '未启用（使用上方主主题）',
      extThemesOpenDirBtn: '主题目录 ↗',
      extThemesOpenedDirBtn: '已打开 ✓',
      extThemesOpenDirTip:
        '打开 user/themes/ 目录（含 _template.jsonc Vibe Coding 模板；放入 .json/.jsonc 及可选同名 .css 保存即热生效）'
    },
    ja: {
      btnLabel: '日本語',
      tooltip: '日本語',
      rowLabel: '表示言語',
      enTooltip: 'Original English',
      themeTooltips: {
        native: 'Antigravity ベーステーマ（下部の公式 Preset と /theme 壁紙を使用）',
        absolutely: 'Absolutely!',
        morandi: 'モランディ',
        meadow: '草墨石硯',
        forestNight: 'フォレストダーク',
        pureWhite: 'ピュアホワイト',
        vintageDeep: 'ヴィンテージ',
        warmDark: '暖色ダーク',
        onyx: 'ダーク'
      },
      advThemeBadge: '高度なテーマ',
      advThemeBaseActiveBadge: 'Antigravity ベーステーマ',
      advThemeSubDesc: '組版エンジン・空間陰影・専用UI質感；「Antigravity ベーステーマ」で下部の公式 Preset と /theme 壁紙に切替',
      advThemeBaseActiveSubDesc: '下部の公式 Preset と /theme 壁紙が有効です；右の船板アイコンでいつでも高度なテーマに戻せます',
      baseThemeBadge: '公式ベーステーマ',
      baseThemeActiveBadge: '有効中',
      baseThemeYieldedDesc:
        '現在は上部の高度なテーマが配色を管理しています。下部の公式 Preset／色を変更するか右のボタンを押すと自動的に「Antigravity ベーステーマ」へ切り替わります。',
      baseThemeActiveDesc:
        '公式ベースプリセットと /theme カスタム壁紙が有効です（右クリックメニュー・IDE連携・クォータ統計は継続稼働）。上部のアイコンでいつでも戻せます。',
      baseThemeSwitchBtn: 'Antigravity ベーステーマへ切替',
      langOfficialBridgeNote: '公式ネイティブ多言語エンジンと連動中（DOM走査ゼロ）',
      usageTokenCardTitle: 'ローカル Token 統計ダッシュボード',
      usageTokenCardDesc: 'ローカル SQLite 会話DBを読み取り専用解析：26週ヒートマップ・モデル別帰属・サブエージェント消費・APIコスト試算',
      usageTokenCardBtn: 'Token 統計を開く ↗',
      extHeading: 'ローカル拡張',
      tokenTab: 'Token 統計',
      claudePoolTitle: 'Claude と GPT-OSS の共有クォータプール',
      followSystemLabel: 'システムに合わせる',
      followSystemLightPrefix: 'ライト：',
      followSystemDarkPrefix: 'ダーク：',
      followSystemPairSep: ' · ',
      followSystemNativeDesc: '純正ライト · 純正ダーク',
      followSystemTooltip: 'OSの設定に合わせてライト／ダークを自動切替（反対極性のプリセットを選ぶと追従を解除して即時切替）',
      quotaBarEnableLabel: 'サイドバークォータカード',
      quotaBarEnableDesc: '起動時に初回自動同期、通常はクリック・ホバー時に取得（消費量に応じた自動更新も選択可）、オフ時は完全アンロード',
      metricsOfficialBtnLabel: '公式コンテキストクォータリングボタン',
      metricsOfficialBtnDesc:
        '1. 右下には公式のコンテキストクォータリングボタンがあり、クリックで公式ポップオーバーが開きます。2. 左下のサイドバークォータカードと機能が重複するため片方のみオン推奨ですが、両方オンでも問題ありません。3. 両方オフでもモデル選択から使用量を確認でき、より軽快でスッキリします。',
      tokenIconLabel: 'プラグインアイコン',
      tokenIconColor: 'カラー',
      tokenIconMono: '線画',
      tokenIconColorTip: '外部プラグインをカラーアイコンで表示し、外部プラグインであることを明確に識別',
      tokenIconMonoTip: 'Antigravity ネイティブの単色ラインスタイルに統一し、一体感のある美しい外観に',
      updateRowLabel: 'パッチバージョン',
      updateUpToDate: '最新',
      updatePrereleaseBadge: 'RC テスト版',
      updateDismissedSuffix: '（非表示中）',
      updateNeedHostSuffix: '（クライアント更新必要）',
      updateNeedNodeSuffix: '（Node 更新必要）',
      updateIncompatHostDesc: 'v{lat} には Antigravity >= {min} が必要です（現在 {cur}）',
      updateIncompatHostNoCurDesc: 'v{lat} には Antigravity >= {min} が必要です',
      updateIncompatNodeDesc: 'v{lat} には Node.js >= {min} が必要です',
      updateAvailableBadge: '更新あり',
      updateNoRestartNote: 'ボタンまたは CLI でホット更新可能（再起動不要）',
      updateCheckedPrefix: '最終確認: ',
      updateNotChecked: '未確認（24時間ごとに低頻度チェック）',
      updateCheckBtn: '更新を確認',
      updateCheckingBtn: '確認中…',
      updateUpgradeNowBtn: '今すぐ更新',
      updateUpgradingBtn: '更新中…',
      updateErrorPrefix: '更新失敗：',
      updateShowNewBtn: '詳細を見る',
      updateCopyCmdBtn: '更新コマンドをコピー',
      updateCopiedBtn: 'コピー済み ✓',
      updateChangelogBtn: '変更内容',
      updateHideChangelogBtn: '閉じる',
      updateReleaseBtn: 'リリース',
      updateDismissBtn: 'この版をスキップ',
      pluginUpdateTitle: 'コミュニティ拡張の更新',
      pluginUpdateCountBadge: '{n} 件の更新',
      pluginUpdateReadOnlyNote: '読み取り専用の版数確認（外部コードの自動取得・実行はしません）。上記コマンドは拡張自身の宣言値のため確認後に実行してください',
      pluginUpdateCopyCmdBtn: '更新コマンドをコピー',
      pluginUpdateReleaseBtn: 'リリース ↗',
      pluginUpdateDismissBtn: 'スキップ',
      pluginUpdateAllLatestSuffix: ' · 拡張 {n} 件登録済み（すべて最新）',
      pluginUpdateUncheckedSuffix: ' · 拡張 {n} 件登録済み（未確認）',
      pluginUpdateIgnoredSuffix: ' · 拡張更新 {n} 件を非表示中',
      pluginUpdateRestoreBtn: '拡張通知を再表示',
      i18nPolishLabel: 'カスタム中国語用語最適化',
      i18nPolishDesc: '公式の中国語翻訳に不満がある方向けの精校用語辞書（user/ カスタム辞書対応）',
      i18nPolishInactiveSuffix: ' · 簡体字中国語選択時のみ有効',
      i18nPolishCustomBadge: 'カスタム {n} 件',
      i18nPolishParseErrBadge: 'JSON構文エラー（前版維持中）',
      i18nPolishSkippedSuffix: '（変数欠落 {n} 件スキップ）',
      i18nEditDictBtn: '辞書を編集 ↗',
      i18nEditDictOpenedBtn: '開きました ✓',
      i18nEditDictTip: 'user/i18n.override.json をエディタで開きます（保存後約 2.5 秒で自動反映）',
      extThemesLabel: 'カスタムテーマ',
      extThemesDesc: 'user/themes/ のカスタムテーマ設定を検出（上部のメインテーマと自由に切替・同名 .css ゼロ残留）',
      extThemesActiveBadge: '有効中',
      extThemesCountBadge: '{n} 件読込済',
      extThemesParseErrBadge: 'テーマ JSON 構文エラー（前版維持中）',
      extThemesOffOpt: 'オフ（上部のメインテーマを使用）',
      extThemesOpenDirBtn: 'テーマフォルダ ↗',
      extThemesOpenedDirBtn: '開きました ✓',
      extThemesOpenDirTip:
        'user/themes/ フォルダを開きます（_template.jsonc テンプレート同梱；.json/.jsonc と同名 .css 保存で即時反映）'
    }
  };
  const EN_UI_STRINGS = {
    rowLabel: 'Language',
    enTooltip: 'Original English',
    themeTooltips: {
      native: 'Antigravity Base Theme (yields to official Preset & /theme wallpapers below)',
      absolutely: 'Absolutely!',
      morandi: 'Morandi',
      meadow: 'Meadow Inkstone',
      forestNight: 'Forest Night',
      pureWhite: 'Silk Mist',
      vintageDeep: 'Dunhuang Fresco',
      warmDark: 'Warm Dark',
      onyx: 'Dark'
    },
    advThemeBadge: 'Advanced',
    advThemeBaseActiveBadge: 'Antigravity Base Theme',
    advThemeSubDesc: 'Editorial typography, recessed spatial depth & custom surfaces; switch to Antigravity Base Theme for official presets & /theme wallpapers',
    advThemeBaseActiveSubDesc: 'Using official presets & /theme wallpapers below; click any Chuanban icon on the right to return to Advanced Themes',
    baseThemeBadge: 'Official Base Theme',
    baseThemeActiveBadge: 'Active',
    baseThemeYieldedDesc:
      'Colors & surfaces are currently managed by Chuanban Advanced Theme above. Selecting an official Preset / color below or clicking Switch activates Antigravity Base Theme for official presets & /theme wallpapers.',
    baseThemeActiveDesc:
      'Managed by official base presets & /theme custom wallpapers (Chuanban context menus, IDE jump & quota telemetry remain active); click any Chuanban icon above to return to Advanced Themes.',
    baseThemeSwitchBtn: 'Switch to Antigravity Base Theme',
    langOfficialBridgeNote: 'Bridged to native official i18n engine (zero DOM scan overhead)',
    usageTokenCardTitle: 'Local Token Analytics Dashboard',
    usageTokenCardDesc: 'Read-only local SQLite telemetry: 26-week heatmap, per-model & quota-pool attribution, subagent breakdown & offline API cost estimation',
    usageTokenCardBtn: 'Open Token Analytics ↗',
    extHeading: 'Local Extensions',
    tokenTab: 'Token Analytics',
    claudePoolTitle: 'Shared quota pool for Claude & GPT-OSS',
    followSystemLabel: 'Follow System',
    followSystemLightPrefix: 'Light: ',
    followSystemDarkPrefix: 'Dark: ',
    followSystemPairSep: ' · ',
    followSystemNativeDesc: 'Original Light · Original Dark',
    followSystemTooltip: 'Auto-switch light/dark presets with OS (clicking an opposite-polarity preset previews immediately and exits follow mode)',
    quotaBarEnableLabel: 'Sidebar Quota Card',
    quotaBarEnableDesc: 'Auto-syncs once on startup, then queries on click/hover by default (optional usage-gated auto-refresh); completely unloaded when off',
    metricsOfficialBtnLabel: 'Native Context Quota Ring Button',
    metricsOfficialBtnDesc:
      '1. Antigravity natively provides a clickable context quota ring button in the bottom-right corner that opens the official popover. 2. This overlaps with the bottom-left Sidebar Quota Card—enabling just one is recommended, though keeping both on causes no issues. 3. Turning both off keeps the UI faster and cleaner, and you can still check usage in the model selector.',
    tokenIconLabel: 'Plugin Icons',
    tokenIconColor: 'Color',
    tokenIconMono: 'Native',
    tokenIconColorTip: 'Display external plugins with colorful icons to clearly distinguish them as third-party plugins',
    tokenIconMonoTip: "Unify plugins with Antigravity's native monochrome line icon style for a cohesive look",
    updateRowLabel: 'Patch Version',
    updateUpToDate: 'Up to date',
    updatePrereleaseBadge: 'Pre-release',
    updateDismissedSuffix: ' (Ignored)',
    updateNeedHostSuffix: ' (Host update required)',
    updateNeedNodeSuffix: ' (Node update required)',
    updateIncompatHostDesc: 'v{lat} requires Antigravity >= {min} (current {cur})',
    updateIncompatHostNoCurDesc: 'v{lat} requires Antigravity >= {min}',
    updateIncompatNodeDesc: 'v{lat} requires Node.js >= {min}',
    updateAvailableBadge: 'Update',
    updateNoRestartNote: 'Hot-upgrades in place via button or CLI without restarting Antigravity',
    updateCheckedPrefix: 'Last checked: ',
    updateNotChecked: 'Not checked yet (passive check runs at most once per 24h)',
    updateCheckBtn: 'Check Updates',
    updateCheckingBtn: 'Checking…',
    updateUpgradeNowBtn: 'Upgrade Now',
    updateUpgradingBtn: 'Upgrading…',
    updateErrorPrefix: 'Upgrade failed: ',
    updateShowNewBtn: 'View Update',
    updateCopyCmdBtn: 'Copy Upgrade Cmd',
    updateCopiedBtn: 'Copied ✓',
    updateChangelogBtn: 'Changelog',
    updateHideChangelogBtn: 'Hide Details',
    updateReleaseBtn: 'Release Page',
    updateDismissBtn: 'Ignore Version',
    pluginUpdateTitle: 'Community Plugin Updates',
    pluginUpdateCountBadge: '{n} available',
    pluginUpdateReadOnlyNote: 'Read-only version check (never auto-fetches or executes remote code); command above is self-declared by the registered plugin—review before running',
    pluginUpdateCopyCmdBtn: 'Copy Update Cmd',
    pluginUpdateReleaseBtn: 'Release ↗',
    pluginUpdateDismissBtn: 'Ignore',
    pluginUpdateAllLatestSuffix: ' · {n} community plugin(s) up to date',
    pluginUpdateUncheckedSuffix: ' · {n} community plugin(s) registered',
    pluginUpdateIgnoredSuffix: ' · {n} plugin update(s) ignored',
    pluginUpdateRestoreBtn: 'Show Ignored Plugins',
    i18nPolishLabel: 'Custom Chinese Term Polish',
    i18nPolishDesc:
      "Uses Chuanban's curated terminology dictionary for users unsatisfied with stock Chinese translations (supports user/ custom dictionary)",
    i18nPolishInactiveSuffix: ' · Active when UI language above is set to Simplified Chinese',
    i18nPolishCustomBadge: '{n} custom rule(s)',
    i18nPolishParseErrBadge: 'JSON Syntax Error (keeping last valid)',
    i18nPolishSkippedSuffix: ' ({n} skipped due to missing placeholder)',
    i18nEditDictBtn: 'Edit Dict ↗',
    i18nEditDictOpenedBtn: 'Opened ✓',
    i18nEditDictTip:
      'Open user/i18n.override.json (includes Vibe Coding prompt guide; auto-reloads ~2.5s after save, or drop wordpacks into user/i18n/)',
    extThemesLabel: 'Custom Theme',
    extThemesDesc: 'Detected custom theme configs in user/themes/; switch freely with main themes above (zero-residual .css)',
    extThemesActiveBadge: 'Active',
    extThemesCountBadge: '{n} loaded',
    extThemesParseErrBadge: 'Theme JSON Syntax Error (keeping last valid)',
    extThemesOffOpt: 'Off (Use main theme above)',
    extThemesOpenDirBtn: 'Themes Dir ↗',
    extThemesOpenedDirBtn: 'Opened ✓',
    extThemesOpenDirTip:
      'Open user/themes/ folder (includes _template.jsonc Vibe Coding template; drop .json/.jsonc + optional matching .css to hot-reload)'
  };

  const I18N_CUSTOM_SLOT =
    boot.i18nCustomSlot && typeof boot.i18nCustomSlot === 'object'
      ? boot.i18nCustomSlot
      : { terms: {}, byZh: {}, byEn: {}, packFiles: [], customEntryCount: 0 };
  window.__ag_i18n_custom_slot = I18N_CUSTOM_SLOT;

  if (
    !window.__ag_persist_preset_timer &&
    !(window.__ag_pending_persist_map && window.__ag_pending_persist_map.i18nPolish !== undefined)
  ) {
    window.__ag_i18n_polish_enabled = boot.i18nPolish !== false;
  } else if (typeof window.__ag_i18n_polish_enabled !== 'boolean') {
    window.__ag_i18n_polish_enabled = boot.i18nPolish !== false;
  }

  function isI18nPolishEnabled() {
    return window.__ag_i18n_polish_enabled !== false;
  }

  function getHostNativeLocale() {
    try {
      const docLang = document.documentElement?.getAttribute('lang');
      if (typeof docLang === 'string' && docLang.trim()) return docLang.trim();
    } catch (e) {}
    try {
      const uiLang = window.chrome?.i18n?.getUILanguage?.();
      if (typeof uiLang === 'string' && uiLang.trim()) return uiLang.trim();
    } catch (e) {}
    return 'en';
  }

  function hasHostOfficialI18nEngine() {
    return Boolean(
      typeof window !== 'undefined' &&
        typeof window.chrome?.i18n?.getMessage === 'function' &&
        typeof window.chrome?.i18n?.getUILanguage === 'function'
    );
  }

  function isHostNativeNonEnLocale() {
    const loc = getHostNativeLocale().toLowerCase();
    return Boolean(loc && loc !== 'en' && !loc.startsWith('en-'));
  }

  function isHostNativeChineseLocale() {
    const loc = getHostNativeLocale().toLowerCase();
    return loc === 'zh' || loc.startsWith('zh-');
  }

  function isHostNativeSimplifiedChineseLocale() {
    const loc = getHostNativeLocale().toLowerCase();
    if (!loc.startsWith('zh')) return false;
    if (loc.startsWith('zh-tw') || loc.startsWith('zh-hk') || loc.startsWith('zh-mo') || loc.startsWith('zh-hant')) {
      return false;
    }
    return true;
  }

  function setOfficialLanguageSwitchDetected(detected) {
    const boolVal = Boolean(detected);
    if (window.__ag_official_lang_switch_present === boolVal) return;
    window.__ag_official_lang_switch_present = boolVal;
    try {
      if (typeof localStorage !== 'undefined' && typeof Storage !== 'undefined') {
        if (boolVal) Storage.prototype.setItem.call(localStorage, 'ag-official-lang-ui', '1');
        else Storage.prototype.removeItem.call(localStorage, 'ag-official-lang-ui');
      }
    } catch (e) {}
  }

  function isOfficialLanguageSwitchActive() {
    if (isHostNativeNonEnLocale()) {
      if (window.__ag_official_lang_switch_present !== true) {
        setOfficialLanguageSwitchDetected(true);
      }
      return true;
    }
    if (typeof document !== 'undefined' && typeof document.getElementById === 'function') {
      if (document.getElementById('appearance-language')) {
        if (window.__ag_official_lang_switch_present !== true) {
          setOfficialLanguageSwitchDetected(true);
        }
        return true;
      }
      if (typeof document.querySelector === 'function') {
        try {
          if (document.querySelector('[data-testid="auto-locale-butter-bar"]')) {
            setOfficialLanguageSwitchDetected(true);
            return true;
          }
          // When Appearance Settings card is open in DOM without #appearance-language, official switch is gated off on this cohort
          if (document.querySelector('.agy-card[data-ag-appearance-card="1"]')) {
            if (window.__ag_official_lang_switch_present === true) {
              setOfficialLanguageSwitchDetected(false);
            }
            return false;
          }
        } catch (e) {}
      }
    }
    if (typeof window.__ag_official_lang_switch_present === 'boolean') {
      return window.__ag_official_lang_switch_present;
    }
    try {
      if (
        hasHostOfficialI18nEngine() &&
        typeof localStorage !== 'undefined' &&
        typeof Storage !== 'undefined' &&
        Boolean(Storage.prototype.getItem.call(localStorage, 'ag-official-lang-ui'))
      ) {
        window.__ag_official_lang_switch_present = true;
        return true;
      }
    } catch (e) {}
    return false;
  }

  if (
    !window.__ag_persist_preset_timer &&
    !(window.__ag_pending_persist_map && window.__ag_pending_persist_map.uiLang !== undefined)
  ) {
    if (!HAS_LOCALE_PACK) {
      window.__ag_runtime_ui_lang = isHostNativeChineseLocale() ? 'target' : 'en';
    } else if (isHostNativeChineseLocale()) {
      window.__ag_runtime_ui_lang = 'target';
    } else if (window.__ag_host_ui_lang === 'en' || window.__ag_host_ui_lang === 'target') {
      window.__ag_runtime_ui_lang = window.__ag_host_ui_lang;
    } else {
      window.__ag_runtime_ui_lang = MODULES.i18n === false ? 'en' : 'target';
    }
  } else if (!HAS_LOCALE_PACK && !isHostNativeChineseLocale()) {
    window.__ag_runtime_ui_lang = 'en';
  }

  function isEffectiveSimplifiedChinese() {
    if (isOfficialLanguageSwitchActive()) {
      return isHostNativeSimplifiedChineseLocale();
    }
    if (isHostNativeSimplifiedChineseLocale()) return true;
    return HAS_LOCALE_PACK && window.__ag_runtime_ui_lang !== 'en';
  }

  function isUiEnglish() {
    if (isOfficialLanguageSwitchActive()) {
      return !isHostNativeChineseLocale();
    }
    if (isHostNativeChineseLocale()) return false;
    return (!HAS_LOCALE_PACK && !isHostNativeChineseLocale()) || window.__ag_runtime_ui_lang === 'en';
  }

  let cachedPolishedSelfStringsKey = '';
  let cachedPolishedSelfStringsObj = null;
  function applyUserCustomPolishToSelfObject(obj, fn) {
    if (!obj || typeof obj !== 'object') return obj;
    const out = Array.isArray(obj) ? [] : {};
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === 'string') out[k] = fn(v);
      else if (v && typeof v === 'object') out[k] = applyUserCustomPolishToSelfObject(v, fn);
      else out[k] = v;
    }
    return out;
  }

  function getSelfUiStrings() {
    if (isUiEnglish()) return EN_UI_STRINGS;
    const base = LOCALE_META[INSTALLED_LOCALE] || LOCALE_META['zh-CN'];
    if (
      INSTALLED_LOCALE === 'zh-CN' &&
      isI18nPolishEnabled() &&
      Number(I18N_CUSTOM_SLOT?.customEntryCount) > 0 &&
      typeof window.__ag_polish_self_ui_str === 'function'
    ) {
      const cacheKey = `${PATCH_VERSION}:${window.__ag_i18n_render_epoch || 0}`;
      if (cachedPolishedSelfStringsKey !== cacheKey || !cachedPolishedSelfStringsObj) {
        cachedPolishedSelfStringsKey = cacheKey;
        cachedPolishedSelfStringsObj = applyUserCustomPolishToSelfObject(base, window.__ag_polish_self_ui_str);
      }
      return cachedPolishedSelfStringsObj;
    }
    return base;
  }

  if (ENABLED && document.documentElement) {
    document.documentElement.setAttribute('data-ag-lang', isUiEnglish() ? 'en' : INSTALLED_LOCALE);
    if (FONT_MODE === 'native') {
      document.documentElement.setAttribute('data-ag-font-mode', 'native');
    } else {
      document.documentElement.removeAttribute('data-ag-font-mode');
    }
  }

  const DEFAULT_EXCLUDE_I18N =
    'code, pre, kbd, samp, textarea, input, style, script, noscript, [contenteditable="true"], [data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, .monaco-editor, .monaco-diff-editor, .view-lines, .xterm, .pdf-sdk-root, .pdf-viewer, .pdfViewer, .pdf-viewport, .page-container, .textLayer, .annotationLayer, .canvasWrapper, [data-page-number], canvas, .code-line .line-content, .code-line .token, [class*="onyx-key"], .prose, .markdown, .group\\/file-title, [data-uri^="file:"], [data-uri^="vscode-"], a.inline-pill[href^="file:"], a.inline-pill[href^="vscode-"], [data-testid="conversation-row-sidebar"] a[href^="/c/"], [data-testid="conversation-row-sidebar"] span.truncate, [data-testid="conversation-row-history"] a[href^="/c/"], [data-testid="conversation-row-history"] span.truncate, [data-testid^="conversation-group-"], [data-testid^="conversation-project-"], [data-testid^="sidebar-agent-row-"] span.truncate, [data-testid="sidebar-agent-hover-card-title"], [data-testid="coordinator-hover-card-title"], [data-testid="coordinator-card-title"], [data-testid="coordinator-card-latest-line"], [data-testid="context-provider-hover-card-title"], [data-testid="ask-question-header-text"], [data-testid="ask-question-option-text"], [data-testid="doc-row-title"], [data-testid="conversation-navigator-turn"], [data-testid="side-question-followup-user"], [data-testid="comment-card-text"], [data-testid="automation-name"], [data-testid="automation-instructions-text"], [data-testid="automation-command-text"], [data-testid="dynamic-oauth-callback-uri"], [data-testid="live-browser-tab-address"], [data-testid="workspace-trust-folder"], [data-testid="computer-confirmation-agent"], [data-testid="computer-confirmation-message"], [data-testid="computer-app-policy-message"], [data-testid="step-plan-item"], [data-testid="live-transcript"], [data-testid="voice-transcript-summary-lead"], [data-testid="voice-transcript-summary-point"], [data-testid="project-header"] span.truncate, [data-testid^="credential-row-"] [data-testid="credential-scope-display"], [data-testid="credential-host-chips"], [data-testid="chat-credential-card-hosts"], [data-testid="chat-mention-chip"], [data-testid^="chat-mention-option-"], [data-testid="session-speaker-label"], [data-testid="session-ref-title"], [data-testid="sidebar-agent-row-summary"], [data-testid="sidebar-agent-row-provisioning-status"], [data-testid="sidebar-agent-row-trailing"], [data-testid="sidebar-wsl-label"], [data-testid="credential-scope-display"], [data-testid="computer-app-policy-path"], [data-testid="computer-app-policy-signer"], [data-testid="configure-branches-folder-label"], [data-testid="custom-mcp-server-name"], [data-testid="custom-mcp-server-url"], [data-testid="custom-mcp-server-url-readonly"], [data-testid="custom-mcp-server-client-id"], [data-testid="custom-mcp-server-client-secret"], [data-testid="permission-upload-file-label"], [data-testid="permission-upload-file-path"], [data-testid="permission-upload-file-stem"], [data-testid="permission-upload-file-tail"], [data-testid="rc-pairing-code"], [data-testid^="rc-device-row-"], [data-testid="chat-composer-context-folder"], [data-testid="chat-composer-zipping-folder"], [data-testid="declared-permissions-arg-folder"], [data-testid="external-link-confirm-uri"], [data-testid="coordinator-settings-name"], [data-testid="mobile-plugin-view-title"], [data-testid="new-sidecar-name"], [data-testid="new-sidecar-project"], [data-testid="conversation-hover-card-machine-name"], [data-testid="mobile-deployment-name"], [data-testid="breadcrumb-collapsible-label"], [data-testid="side-question-tab-header-name"], [data-testid="subagent-tab-header-title"], [data-testid="branch-pill-label"], [data-testid="branch-repo-label"], [data-testid="file-title-name"], [data-testid="builtin-browser-download-dir-value"], [data-testid="webview-download-filename"], [data-testid="background-task-command"], [data-testid="ssh-host-label"], [data-testid="ssh-config-file-name"], [data-testid="custom-view-pane-title"], [data-testid="plugin-view-title-bar-title"], [data-testid="voice-picker-name"], [data-testid="voice-settings-name"], [data-testid="bottom-terminal-panel-title"], [data-testid="url-security-host"], [data-testid="csv-scroll-viewport"], .msg-body, #raw, [data-testid="swarm-raw"], #swarm-title, #ag-live-metrics-pill, .ag-live-metrics-pill, [data-ag-metrics-pill], #ag-live-metrics-tooltip, #ag-token-nav-section, #ag-token-analytics-panel, #ag-quota-panel-token-btn, #ag-ta-tooltip, [data-ag-token-ui], [data-ag-lang-row="1"], [data-ag-i18n-polish-row="1"], [data-ag-ext-themes-row="1"], [data-ag-sys-follow-row="1"], [data-ag-token-icon-row="1"], [data-ag-metrics-official-btn-row="1"], [data-ag-quota-enable-row="1"], [data-ag-patch-update-row="1"], [data-ag-patch-update-drawer="1"], [data-ag-plugin-update-row="1"], [data-ag-update-nav-dot="1"], [data-ag-adv-theme-badge="1"], [data-ag-adv-theme-desc="1"], [data-ag-base-theme-banner="1"], [data-ag-usage-token-card="1"], [data-ag-no-i18n], [data-ag-plugin-ui], [data-ag-sb-ui], [data-ag-quota-ui], #ag-sb-recent-list-wrap, #ag-sb-kebab-menu, #ag-sb-kebab-submenu, #ag-sb-delete-backdrop';

  function cleanupTokenAnalyticsDom() {
    try {
      document.querySelectorAll('.settings-modal-container[data-ag-token-tab-active]').forEach((el) => {
        el.removeAttribute('data-ag-token-tab-active');
      });
      document.querySelectorAll('[data-ag-native-settings-scroll]').forEach((el) => {
        el.removeAttribute('data-ag-native-settings-scroll');
      });
      const navSec = document.getElementById('ag-token-nav-section');
      if (navSec) navSec.remove();
      const quotaTokenBtn = document.getElementById('ag-quota-panel-token-btn');
      if (quotaTokenBtn) quotaTokenBtn.remove();
      const panelEl = document.getElementById('ag-token-analytics-panel') || window.__ag_ta_last_panel_el;
      if (panelEl) {
        if (panelEl._agTaResizeObs) {
          try {
            panelEl._agTaResizeObs.disconnect();
          } catch (e) {}
          panelEl._agTaResizeObs = null;
        }
        if (panelEl.parentNode) panelEl.remove();
      }
      window.__ag_ta_last_panel_el = null;
      const hmTip = document.getElementById('ag-ta-tooltip');
      if (hmTip) hmTip.remove();
      const curTip = document.getElementById('ag-ta-cursor-tip');
      if (curTip) curTip.remove();
    } catch (e) {}
    try {
      delete window.__ag_on_token_analytics;
      delete window.__ag_open_token_analytics_tab;
      delete window.__ag_sync_token_analytics_fn;
    } catch (e) {
      window.__ag_on_token_analytics = null;
      window.__ag_open_token_analytics_tab = null;
      window.__ag_sync_token_analytics_fn = null;
    }
  }

  function cleanupContextMenuDom() {
    try {
      const m = document.getElementById('ag-custom-context-menu');
      if (m) m.remove();
      const s = document.getElementById('ag-custom-context-submenu');
      if (s) s.remove();
      window.__ag_core_context_menu_active = false;
    } catch (e) {}
  }

  const SELECTORS = Object.assign(
    {
      inputBoxId: 'antigravity.agentSidePanelInputBox',
      branchPillInBox:
        '[data-testid="branch-pill-trigger"], [data-testid="project-branch-picker"], [data-testid="project-selector-trigger"], [data-testid="location-selector-trigger"], [aria-label^="Select project"], [aria-label^="选择项目"]',
      homeGreeting: '[data-testid="home-greeting"], [data-testid="home-splash-content"]',
      excludeI18n: DEFAULT_EXCLUDE_I18N
    },
    boot.selectors || {}
  );

  // 执行上一轮 user/custom.js 或内部注册的生命周期清理函数（防止热重载或卸载逃逸）
  if (Array.isArray(window.__ag_cleanup_fns) && window.__ag_cleanup_fns.length > 0) {
    const prevCleanups = window.__ag_cleanup_fns.splice(0, window.__ag_cleanup_fns.length);
    for (let i = 0; i < prevCleanups.length; i++) {
      try {
        if (typeof prevCleanups[i] === 'function') prevCleanups[i]();
      } catch (e) {}
    }
  }
  window.__ag_cleanup_fns = [];
  window.__ag_appearance_box_listeners = new Set();
  window.__ag_plugin_update_listeners = new Set();
  if (window.__ag_plugin_copy_timer) {
    try {
      clearTimeout(window.__ag_plugin_copy_timer);
    } catch (e) {}
    window.__ag_plugin_copy_timer = null;
  }
  if (window.__ag_metrics_ro) {
    try {
      window.__ag_metrics_ro.disconnect();
    } catch (e) {}
    window.__ag_metrics_ro = null;
    window.__ag_metrics_ro_target = null;
    window.__ag_metrics_ro_observed = null;
    window.__ag_last_metrics_layout_sig = '';
  }
  if (window.__ag_metrics_raf) {
    try {
      cancelAnimationFrame(window.__ag_metrics_raf);
    } catch (e) {}
    window.__ag_metrics_raf = 0;
  }
  window.__ag_watched_cascade_sig = undefined;
  try {
    document.querySelectorAll('#ag-live-metrics-pill, .ag-live-metrics-pill, [data-ag-metrics-pill]').forEach((el) => {
      if (el.getAttribute('data-ag-pill-ver') !== PATCH_VERSION) {
        el.remove();
      }
    });
    const staleTt = document.getElementById('ag-live-metrics-tooltip');
    if (staleTt && staleTt.getAttribute('data-ag-tt-ver') !== PATCH_VERSION) {
      staleTt.remove();
    }
    cleanupTokenAnalyticsDom();
    cleanupContextMenuDom();
  } catch (e) {}
  if (window.__ag_dcl_handler) {
    try {
      window.removeEventListener('DOMContentLoaded', window.__ag_dcl_handler);
    } catch (e) {}
    window.__ag_dcl_handler = null;
  }
  if (window.__ag_user_231_observer) {
    try {
      window.__ag_user_231_observer.disconnect();
    } catch (e) {}
    window.__ag_user_231_observer = null;
  }
  if (window.__ag_coldboot_timer) {
    try {
      clearTimeout(window.__ag_coldboot_timer);
    } catch (e) {}
    window.__ag_coldboot_timer = null;
  }
  if (window.__ag_metrics_tt_hide_timer) {
    try {
      clearTimeout(window.__ag_metrics_tt_hide_timer);
    } catch (e) {}
    window.__ag_metrics_tt_hide_timer = null;
  }
  if (window.__ag_metrics_tt_show_timer) {
    try {
      clearTimeout(window.__ag_metrics_tt_show_timer);
    } catch (e) {}
    window.__ag_metrics_tt_show_timer = null;
  }
  window.__ag_metrics_tt_intent_pill = null;
  if (window.__ag_surface_settle_timer) {
    try {
      clearTimeout(window.__ag_surface_settle_timer);
    } catch (e) {}
    window.__ag_surface_settle_timer = null;
  }
  if (window.__ag_surface_sync_raf) {
    try {
      cancelAnimationFrame(window.__ag_surface_sync_raf);
    } catch (e) {}
    window.__ag_surface_sync_raf = null;
  }
  if (window.__ag_sidecar_settle_timer) {
    try {
      clearTimeout(window.__ag_sidecar_settle_timer);
    } catch (e) {}
    window.__ag_sidecar_settle_timer = null;
  }
  if (window.__ag_sidecar_sync_raf) {
    try {
      cancelAnimationFrame(window.__ag_sidecar_sync_raf);
    } catch (e) {}
    window.__ag_sidecar_sync_raf = null;
  }

  // 全局持久化的原始英文文本映射表（支持 i18n.override.json 热重载增删改与一键还原）
  if (!window.__ag_orig_text_map) {
    window.__ag_orig_text_map = new WeakMap();
  }
  const origTextMap = window.__ag_orig_text_map;

  function restoreAllTranslations(root = document.body) {
    if (!root) return;
    try {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        const rec = origTextMap.get(node);
        if (rec) {
          if (node.nodeValue === rec.lastVal) {
            node.nodeValue = rec.origRaw;
          }
          origTextMap.delete(node);
        }
      }
      const attrNames = ['title', 'placeholder', 'aria-label'];
      const attrEls = root.querySelectorAll
        ? root.querySelectorAll(
            '[data-ag-orig-title], [data-ag-orig-title-last], [data-ag-orig-placeholder], [data-ag-orig-placeholder-last], [data-ag-orig-aria-label], [data-ag-orig-aria-label-last]'
          )
        : [];
      for (let i = 0; i < attrEls.length; i++) {
        const el = attrEls[i];
        for (let j = 0; j < attrNames.length; j++) {
          const attr = attrNames[j];
          const origAttr = 'data-ag-orig-' + attr;
          const lastAttr = origAttr + '-last';
          if (el.hasAttribute(origAttr) || el.hasAttribute(lastAttr)) {
            const savedOrig = el.getAttribute(origAttr);
            const savedLast = el.getAttribute(lastAttr);
            const cur = el.getAttribute(attr);
            if (savedOrig !== null && (savedLast === null || cur === savedLast)) {
              el.setAttribute(attr, savedOrig);
            }
            el.removeAttribute(origAttr);
            el.removeAttribute(lastAttr);
            delete el['__ag_attr_ver_' + attr];
          }
        }
        delete el.__ag_attr_ver;
      }
      if (root.querySelectorAll) {
        const modelKeyEls = root.querySelectorAll('[data-ag-model-key], [data-ag-model-key-val]') || [];
        for (let i = 0; i < modelKeyEls.length; i++) {
          modelKeyEls[i].removeAttribute('data-ag-model-key');
          modelKeyEls[i].removeAttribute('data-ag-model-key-val');
        }
      }
    } catch (e) {}
  }

  function applyThemeVars(varsObj, darkVarsObj = {}) {
    // 清理早期版本遗留的内联 style 属性，避免压制 body.dark 或被原生 iY() 冲掉
    const prevKeys = Array.isArray(window.__ag_applied_theme_vars) ? window.__ag_applied_theme_vars : [];
    for (let i = 0; i < prevKeys.length; i++) {
      const k = prevKeys[i];
      document.documentElement.style.removeProperty(k);
      if (document.body) document.body.style.removeProperty(k);
    }
    window.__ag_applied_theme_vars = [];

    const keys = Object.keys(varsObj || {});
    const globalDecls = [];
    const lightDecls = [];
    const darkDecls = [];

    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = varsObj[k];
      if (!k.startsWith('--') || v === null || v === undefined || String(v).trim() === '') continue;
      const cleanVal = String(v).trim().replace(/[;{}]/g, '');
      if (k.startsWith('--ag-dark-')) {
        darkDecls.push(`${k}: ${cleanVal} !important;`);
      } else if (k.startsWith('--ag-')) {
        globalDecls.push(`${k}: ${cleanVal} !important;`);
      } else {
        lightDecls.push(`${k}: ${cleanVal} !important;`);
      }
    }

    const darkKeys = Object.keys(darkVarsObj || {});
    for (let i = 0; i < darkKeys.length; i++) {
      const k = darkKeys[i];
      const v = darkVarsObj[k];
      if (!k.startsWith('--') || v === null || v === undefined || String(v).trim() === '') continue;
      const cleanVal = String(v).trim().replace(/[;{}]/g, '');
      darkDecls.push(`${k}: ${cleanVal} !important;`);
    }

    let varStyle = document.getElementById('ag-user-theme-vars');
    if (globalDecls.length === 0 && lightDecls.length === 0 && darkDecls.length === 0) {
      if (varStyle) {
        varStyle.remove();
        window.__ag_style_rev = (window.__ag_style_rev || 0) + 1;
      }
    } else {
      const head = document.head || document.getElementsByTagName('head')[0] || document.documentElement;
      if (!varStyle) {
        varStyle = document.createElement('style');
        varStyle.id = 'ag-user-theme-vars';
      }
      if (head) {
        const customStyleEl = document.getElementById('antigravity-user-custom-style');
        if (customStyleEl && customStyleEl.parentNode === head) {
          head.insertBefore(varStyle, customStyleEl);
        } else if (varStyle.parentNode !== head) {
          head.appendChild(varStyle);
        }
      }
      const blocks = [];
      if (globalDecls.length > 0) {
        blocks.push(
          `:root, html[data-ag-os][data-ag-wax-seal]:not([data-ag-disabled]), html[data-ag-os][data-ag-wax-seal]:not([data-ag-disabled]) body { ${globalDecls.join(' ')} }`
        );
      }
      if (lightDecls.length > 0) {
        blocks.push(
          `html[data-ag-os][data-ag-wax-seal]:not([data-ag-theme-mode="dark"]), html[data-ag-os][data-ag-wax-seal]:not([data-ag-theme-mode="dark"]) body:not(.dark) { ${lightDecls.join(' ')} }`
        );
      }
      if (darkDecls.length > 0) {
        blocks.push(
          `html[data-ag-os][data-ag-wax-seal]:not([data-ag-disabled])[data-ag-theme-mode="dark"], html[data-ag-os][data-ag-wax-seal]:not([data-ag-disabled])[data-ag-theme-mode="dark"] body, html[data-ag-os][data-ag-wax-seal]:not([data-ag-disabled]) body.dark { ${darkDecls.join(' ')} }`
        );
      }
      // 常态主防线位于 theme.css；此处仅在存在用户自定义 themeVars/darkThemeVars 时作为后置 #ag-user-theme-vars 同表尾部纵深兜底
      if (DETECTED_OS === 'win32') {
        const winZeroInk =
          '--ag-ink-shadow-xs: none !important; --ag-ink-shadow-sm: none !important; --ag-ink-shadow-md: none !important; --ag-ink-shadow-prose: none !important; --ag-ink-shadow-prose-bold: none !important;';
        blocks.push(
          `html[data-ag-os="win32"][data-ag-os="win32"]:not([data-ag-disabled])[data-ag-preset="meadow"]:not([data-ag-theme-mode="dark"]), html[data-ag-os="win32"][data-ag-os="win32"]:not([data-ag-disabled])[data-ag-preset="meadow"]:not([data-ag-theme-mode="dark"]) body:not(.dark):not(.theme-dark), html[data-ag-os="win32"][data-ag-os="win32"]:not([data-ag-disabled])[data-ag-dark-preset="forest-night"]:not([data-ag-preset="native"])[data-ag-theme-mode="dark"], html[data-ag-os="win32"][data-ag-os="win32"]:not([data-ag-disabled])[data-ag-dark-preset="forest-night"]:not([data-ag-preset="native"])[data-ag-theme-mode="dark"] body, html[data-ag-os="win32"][data-ag-os="win32"]:not([data-ag-disabled])[data-ag-dark-preset="forest-night"]:not([data-ag-preset="native"]) body.dark, html[data-ag-os="win32"][data-ag-os="win32"]:not([data-ag-disabled])[data-ag-dark-preset="forest-night"]:not([data-ag-preset="native"]) body.theme-dark, html[data-ag-os="win32"][data-ag-os="win32"]:not([data-ag-disabled])[data-ag-zero-ink-bleed="true"]:not([data-ag-preset="native"]), html[data-ag-os="win32"][data-ag-os="win32"]:not([data-ag-disabled])[data-ag-zero-ink-bleed="true"]:not([data-ag-preset="native"]) body { ${winZeroInk} }`
        );
      }
      const nextCss = blocks.join('\n');
      if (varStyle.textContent !== nextCss) {
        varStyle.textContent = nextCss;
        window.__ag_style_rev = (window.__ag_style_rev || 0) + 1;
      }
    }

    if (varsObj && varsObj['--ag-chat-font-size']) {
      document.documentElement.setAttribute('data-ag-custom-font-size', 'true');
    } else {
      document.documentElement.removeAttribute('data-ag-custom-font-size');
    }
    if (typeof document.querySelectorAll === 'function') {
      document.querySelectorAll('.ag-live-metrics-pill').forEach((p) => {
        p.__ag_cached_needed_w = 0;
      });
    }
  }

  // Antigravity 2.31.2+ BaseWindow + curtainView 底色同步与宿主内联色彩亮度解析
  function parseColorToRgb(rawColor, requireOpaque = false) {
    const s = String(rawColor || '').trim();
    if (!s) return null;
    if (/^#[0-9a-fA-F]{6}$/.test(s)) {
      return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
    }
    if (/^#[0-9a-fA-F]{3}$/.test(s)) {
      return [parseInt(s[1] + s[1], 16), parseInt(s[2] + s[2], 16), parseInt(s[3] + s[3], 16)];
    }
    const mRgb = s.match(/^rgba?\(\s*([\d.]+%?)\s*[,\s]\s*([\d.]+%?)\s*[,\s]\s*([\d.]+%?)(?:\s*[,/]\s*([\d.%]+))?\s*\)$/i);
    if (mRgb) {
      if (mRgb[4] !== undefined) {
        const a = mRgb[4].endsWith('%') ? parseFloat(mRgb[4]) / 100 : parseFloat(mRgb[4]);
        if (!Number.isFinite(a) || (requireOpaque && a < 1)) return null;
      }
      const c255 = (v) =>
        Math.max(0, Math.min(255, Math.round(v.endsWith('%') ? parseFloat(v) * 2.55 : Number(v))));
      return [c255(mRgb[1]), c255(mRgb[2]), c255(mRgb[3])];
    }
    const mSrgb = s.match(/^color\(\s*srgb\s+([\d.]+%?)\s+([\d.]+%?)\s+([\d.]+%?)(?:\s*\/\s*([\d.%]+))?\s*\)$/i);
    if (mSrgb) {
      if (mSrgb[4] !== undefined) {
        const a = mSrgb[4].endsWith('%') ? parseFloat(mSrgb[4]) / 100 : parseFloat(mSrgb[4]);
        if (!Number.isFinite(a) || (requireOpaque && a < 1)) return null;
      }
      const f255 = (v) =>
        Math.max(0, Math.min(255, Math.round(v.endsWith('%') ? parseFloat(v) * 2.55 : parseFloat(v) * 255)));
      return [f255(mSrgb[1]), f255(mSrgb[2]), f255(mSrgb[3])];
    }
    return null;
  }

  function parseColorToHex6(rawColor) {
    const rgb = parseColorToRgb(rawColor, true);
    if (!rgb) return null;
    const h2 = (v) => v.toString(16).padStart(2, '0');
    return ('#' + h2(rgb[0]) + h2(rgb[1]) + h2(rgb[2])).toUpperCase();
  }

  function computeColorLuminance(rawColor) {
    const rgb = parseColorToRgb(rawColor, false);
    if (!rgb) return null;
    return (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
  }

  let colorProbeCanvasCtx = null;
  function parseCssColorViaCanvasHex6(rawColor) {
    if (!rawColor || typeof document === 'undefined') return null;
    try {
      if (!colorProbeCanvasCtx) {
        const c = document.createElement('canvas');
        c.width = 1;
        c.height = 1;
        colorProbeCanvasCtx = c.getContext('2d', { willReadFrequently: true });
      }
      if (!colorProbeCanvasCtx) return null;
      colorProbeCanvasCtx.clearRect(0, 0, 1, 1);
      colorProbeCanvasCtx.fillStyle = 'rgba(0, 0, 0, 0)';
      colorProbeCanvasCtx.fillStyle = rawColor;
      colorProbeCanvasCtx.fillRect(0, 0, 1, 1);
      const d = colorProbeCanvasCtx.getImageData(0, 0, 1, 1).data;
      if (!d || d[3] < 242) return null;
      const h2 = (v) => v.toString(16).padStart(2, '0');
      return ('#' + h2(d[0]) + h2(d[1]) + h2(d[2])).toUpperCase();
    } catch (e) {
      return null;
    }
  }

  function resolveCssColorToHex6(propName, targetEl, fallbackHex) {
    try {
      const el = targetEl || document.body || document.documentElement;
      if (!el || typeof getComputedStyle !== 'function') return fallbackHex;
      const cs = getComputedStyle(el);
      let cur = (cs.getPropertyValue(propName) || '').trim();
      let hex = parseColorToHex6(cur);
      for (let depth = 0; depth < 4 && !hex && cur && cur.includes('var('); depth++) {
        cur = cur
          .replace(/var\(\s*(--[A-Za-z0-9_-]+)(?:\s*,\s*([^)]+))?\s*\)/g, (_, vName, fb) => {
            return (cs.getPropertyValue(vName) || fb || '').trim();
          })
          .trim();
        hex = parseColorToHex6(cur);
      }
      if (!hex && cur && !cur.includes('var(')) {
        hex = parseCssColorViaCanvasHex6(cur);
      }
      if (!hex && cur) {
        const host = document.head || document.documentElement;
        if (host) {
          const probe = document.createElement('span');
          probe.style.cssText =
            'position:fixed!important;left:-9999px!important;top:-9999px!important;pointer-events:none!important;display:none!important;';
          probe.style.setProperty('color', cur.includes('var(') ? `var(${propName})` : cur, 'important');
          host.appendChild(probe);
          try {
            const resolved = getComputedStyle(probe).color;
            hex = parseColorToHex6(resolved) || parseCssColorViaCanvasHex6(resolved);
          } finally {
            probe.remove();
          }
        }
      }
      return hex || fallbackHex;
    } catch (e) {
      return fallbackHex;
    }
  }

  function syncWinTitleBarOverlay(isDark, force = false, customFallbacks = null) {
    if (IS_SWARM_PLUGIN_FRAME || DETECTED_OS !== 'win32') return;
    if (window.electronNative?.customWindowControls === true) return;
    try {
      const setOverlay = window.electronNative?.setTitleBarOverlay;
      if (typeof setOverlay !== 'function') return;
      const targetEl = document.body || document.documentElement;
      if (!targetEl || typeof getComputedStyle !== 'function') return;
      const curPreset = document.documentElement ? document.documentElement.getAttribute('data-ag-preset') : '';
      const curDarkPreset = document.documentElement ? document.documentElement.getAttribute('data-ag-dark-preset') : '';
      const regLightEntry =
        curPreset && curPreset !== 'native' && typeof window.__ag_find_theme_entry_fn === 'function'
          ? window.__ag_find_theme_entry_fn(curPreset, 'light')
          : null;
      const regDarkEntry =
        curDarkPreset && curPreset !== 'native' && typeof window.__ag_find_theme_entry_fn === 'function'
          ? window.__ag_find_theme_entry_fn(curDarkPreset, 'dark')
          : null;
      const defaultLightBg =
        curPreset === 'native'
          ? '#FAFAFA'
          : (regLightEntry && parseColorToHex6(regLightEntry.seeds?.sidebar)) ||
            (regLightEntry && parseColorToHex6(regLightEntry.seeds?.background)) ||
            (curPreset === 'meadow'
              ? '#E9EDE9'
              : curPreset === 'absolutely'
                ? '#F7F5F0'
                : curPreset === 'vintage-deep'
                  ? '#E3D9C8'
                  : curPreset === 'claude-desktop-purewhite'
                    ? '#EFECE5'
                    : '#E8E3D9');
      const defaultDarkBg =
        curPreset === 'native'
          ? '#18181A'
          : (regDarkEntry && parseColorToHex6(regDarkEntry.seeds?.sidebar)) ||
            (regDarkEntry && parseColorToHex6(regDarkEntry.seeds?.background)) ||
            (curDarkPreset === 'claude-warm'
              ? '#1B1A18'
              : curDarkPreset === 'forest-night'
                ? '#131614'
                : '#101417');
      const defaultLightFg =
        curPreset === 'native'
          ? '#0A0A0C'
          : (regLightEntry && parseColorToHex6(regLightEntry.seeds?.foreground)) ||
            (curPreset === 'meadow'
              ? '#141614'
              : curPreset === 'absolutely' || curPreset === 'claude-desktop-purewhite'
                ? '#1F1E1D'
                : curPreset === 'vintage-deep'
                  ? '#26221C'
                  : '#24221F');
      const defaultDarkFg =
        curPreset === 'native'
          ? '#FAFAFA'
          : (regDarkEntry && parseColorToHex6(regDarkEntry.seeds?.foreground)) ||
            (curDarkPreset === 'claude-warm'
              ? '#F3F0E4'
              : curDarkPreset === 'forest-night'
                ? '#EAEFEA'
                : '#E4E8E9');
      const fbBg = (customFallbacks && customFallbacks.bg) || (isDark ? defaultDarkBg : defaultLightBg);
      const fbFg = (customFallbacks && customFallbacks.fg) || (isDark ? defaultDarkFg : defaultLightFg);
      // 优先读取不参与 CSS transition 插值的自定义属性 --sidebar / --foreground，从根源避开切换瞬间 2.4%~60% 半过渡色帧（Issue #42）
      const menuItem = document.querySelector('[data-testid="title-menu-bar-item"]');
      const titleBarEl = menuItem && menuItem.closest ? menuItem.closest('.bg-sidebar, header') : null;
      const sidebarEl = document.querySelector('[data-testid="conversation-list-sidebar"]');
      const varBgHex = resolveCssColorToHex6('--sidebar', targetEl, '');
      const varFgHex = resolveCssColorToHex6('--foreground', targetEl, '');
      const titleBarBgHex = titleBarEl ? parseColorToHex6(getComputedStyle(titleBarEl).backgroundColor) : null;
      const sidebarBgHex = sidebarEl ? parseColorToHex6(getComputedStyle(sidebarEl).backgroundColor) : null;
      const directFgHex = parseColorToHex6(getComputedStyle(targetEl).color);
      const rawBgHex = varBgHex || titleBarBgHex || sidebarBgHex || fbBg;
      const rawFgHex = varFgHex || directFgHex || fbFg;
      // 明暗极性 + 前后景对比度双守卫（Issue #42）：防止浅底浅字或中灰过渡帧锁死
      const bgLum = computeColorLuminance(rawBgHex);
      const fgLum = computeColorLuminance(rawFgHex);
      const bgPolarityOk = bgLum !== null && (isDark ? bgLum <= 0.45 : bgLum >= 0.45);
      const fgPolarityOk = fgLum !== null && (isDark ? fgLum >= 0.48 : fgLum <= 0.42);
      const bgHex = bgPolarityOk ? rawBgHex : fbBg;
      const finalBgLum = computeColorLuminance(bgHex);
      const contrastOk = finalBgLum !== null && fgLum !== null && Math.abs(finalBgLum - fgLum) >= 0.4;
      const fgHex = fgPolarityOk && contrastOk ? rawFgHex : fbFg;
      const sig = bgHex + '|' + fgHex;
      if (force || window.__ag_last_overlay_sig !== sig) {
        window.__ag_last_overlay_sig = sig;
        Promise.resolve(setOverlay({ color: bgHex, symbolColor: fgHex })).catch(() => {});
      }
    } catch (e) {}
  }

  function syncCurtainSurfaceColor(force = false) {
    if (IS_SWARM_PLUGIN_FRAME) return;
    try {
      const setThemeColor = window.electronNative?.wcvBrowser?.setThemeColor;
      if (typeof setThemeColor !== 'function') return;
      const targetEl = document.body || document.documentElement;
      if (!targetEl || typeof getComputedStyle !== 'function') return;
      let hex = resolveCssColorToHex6('--background', targetEl, null);
      if (!hex) {
        const cs = getComputedStyle(targetEl);
        hex = parseColorToHex6(cs.backgroundColor);
      }
      if (hex && (force || window.__ag_last_curtain_hex !== hex)) {
        window.__ag_last_curtain_hex = hex;
        Promise.resolve(setThemeColor(hex)).catch(() => {});
      }
    } catch (e) {}
  }

  // 若用户在 user/config.json 中将 enabled 设为 false，执行无损卸载还原
  if (!ENABLED) {
    for (const rmId of [
      'ag-font-faces',
      'ag-custom-fonts',
      'ag-theme-bridge-vars',
      'ag-user-theme-scoped-css',
      'ag-custom-fonts-dark',
      'ag-ui-widgets',
      'ag-ui-widgets-settings',
      'ag-ui-widgets-ctxmenu',
      'ag-user-theme-vars',
      'antigravity-user-custom-style',
      'ag-swarm-google-fonts',
      'ag-google-sans-flex-fonts'
    ]) {
      const el = document.getElementById(rmId);
      if (el) el.remove();
    }
    try {
      document.querySelectorAll('style[data-ag-plugin-style]').forEach((el) => el.remove());
    } catch (e) {}
    window.__ag_appearance_box_listeners = null;
    try {
      document.querySelectorAll('#ag-live-metrics-pill, .ag-live-metrics-pill, [data-ag-metrics-pill]').forEach((el) => el.remove());
      document.querySelectorAll('[data-ag-row-mode]').forEach((el) => el.removeAttribute('data-ag-row-mode'));
    } catch (e) {}
    const tt = document.getElementById('ag-live-metrics-tooltip');
    if (tt) tt.remove();
    if (window.__ag_metrics_tt_hide_timer) {
      try {
        clearTimeout(window.__ag_metrics_tt_hide_timer);
      } catch (e) {}
      window.__ag_metrics_tt_hide_timer = null;
    }
    if (window.__ag_metrics_tt_show_timer) {
      try {
        clearTimeout(window.__ag_metrics_tt_show_timer);
      } catch (e) {}
      window.__ag_metrics_tt_show_timer = null;
    }
    window.__ag_metrics_tt_intent_pill = null;
    window.__ag_active_tooltip_pill = null;
    window.__ag_pill_tooltip_map = null;
    window.__ag_metrics_focusin_fn = null;
    window.__ag_metrics_click_fn = null;
    window.__ag_metrics_by_id = null;
    window.__ag_watched_cascade_ids = null;
    window.__ag_watched_cascade_id = '';
    window.__ag_watched_cascade_sig = '';
    window.__ag_last_metrics = null;
    cleanupTokenAnalyticsDom();
    cleanupContextMenuDom();
    const themeBtnTt = document.getElementById('ag-theme-btn-tooltip');
    if (themeBtnTt) themeBtnTt.remove();
    if (window.__ag_theme_btn_tt_timer) {
      try {
        clearTimeout(window.__ag_theme_btn_tt_timer);
      } catch (e) {}
      window.__ag_theme_btn_tt_timer = null;
    }
    if (window.__ag_appearance_toggle_observer) {
      try {
        window.__ag_appearance_toggle_observer.disconnect();
      } catch (e) {}
      window.__ag_appearance_toggle_observer = null;
    }
    if (window.__ag_appearance_btn_attr_observer) {
      try {
        window.__ag_appearance_btn_attr_observer.disconnect();
      } catch (e) {}
      window.__ag_appearance_btn_attr_observer = null;
    }
    try {
      document.querySelectorAll('[data-ag-sys-follow-row="1"], [data-ag-token-icon-row="1"], [data-ag-metrics-official-btn-row="1"], [data-ag-quota-enable-row="1"]').forEach((el) => el.remove());
      document.documentElement.removeAttribute('data-ag-token-icon');
      document.documentElement.removeAttribute('data-ag-metrics-official-btn');
      document.querySelectorAll('[data-ag-mono-icon]').forEach((el) => el.removeAttribute('data-ag-mono-icon'));
      document.querySelectorAll('[data-ag-closed-shelf-wrap]').forEach((el) => el.removeAttribute('data-ag-closed-shelf-wrap'));
      document.querySelectorAll('[data-ag-composer-tray]').forEach((el) => el.removeAttribute('data-ag-composer-tray'));
      document.querySelectorAll('[data-ag-ctx-open]').forEach((el) => el.removeAttribute('data-ag-ctx-open'));
      document.querySelectorAll('[data-ag-slash-wrap]').forEach((el) => el.removeAttribute('data-ag-slash-wrap'));
      document.querySelectorAll('[data-ag-slash-wrap-row]').forEach((el) => el.removeAttribute('data-ag-slash-wrap-row'));
      document.querySelectorAll('[data-ag-slash-title]').forEach((el) => {
        el.removeAttribute('title');
        el.removeAttribute('data-ag-slash-title');
      });
      document.querySelectorAll('[data-ag-xterm-font]').forEach((el) => el.removeAttribute('data-ag-xterm-font'));
      window.__ag_is_pdf_subtree = null;
      document.querySelectorAll('[data-ag-orig-tabindex]').forEach((el) => {
        const orig = el.getAttribute('data-ag-orig-tabindex');
        if (orig === '') el.removeAttribute('tabindex');
        else if (orig !== null) el.setAttribute('tabindex', orig);
        el.removeAttribute('data-ag-orig-tabindex');
      });
      window.__ag_ctx_close_bypass = false;
      window.__ag_sync_official_ctx_btn_state = null;
      window.__ag_reset_metrics_official_btn_ui = null;
      document.querySelectorAll('[data-ag-lang-row="1"], [data-ag-i18n-polish-row="1"], [data-ag-ext-themes-row="1"]').forEach((el) => el.remove());
      if (typeof window.__ag_unhook_chrome_i18n === 'function') {
        try {
          window.__ag_unhook_chrome_i18n();
        } catch (e) {}
      }
      document.querySelectorAll('[data-ag-patch-update-row="1"], [data-ag-patch-update-drawer="1"], [data-ag-plugin-update-row="1"], [data-ag-update-nav-dot="1"]').forEach((el) => el.remove());
      document.querySelectorAll('[data-ag-adv-theme-badge="1"], [data-ag-adv-theme-desc="1"], [data-ag-base-theme-banner="1"], [data-ag-usage-token-card="1"]').forEach((el) => el.remove());
      document.querySelectorAll('[data-ag-plugin-settings-box="1"]').forEach((el) => el.remove());
      document.querySelectorAll('[data-ag-appearance-card="1"]').forEach((el) => el.removeAttribute('data-ag-appearance-card'));
      document.querySelectorAll('[data-ag-appearance-theme-row="1"]').forEach((el) => el.removeAttribute('data-ag-appearance-theme-row'));
      window.__ag_on_update_status = null;
      window.__ag_cached_update_status = null;
      window.__ag_clone_plugin_updates_snapshot = null;
      try {
        delete window.__ag_navigate_to_conversation;
        delete window.__ag_amark_create_conversation;
        delete window.__ag_ensure_amark_aux_pane;
      } catch (e) {
        window.__ag_navigate_to_conversation = undefined;
        window.__ag_amark_create_conversation = undefined;
        window.__ag_ensure_amark_aux_pane = undefined;
      }
      if (window.__ag_cm_translate_listener) {
        try {
          document.removeEventListener('__ag_cm_req', window.__ag_cm_translate_listener);
        } catch (e) {}
        window.__ag_cm_translate_listener = null;
      }
      window.__ag_translate_context_menu_items = null;
      window.__ag_lookup_user_override = null;
      if (document.documentElement) {
        document.documentElement.removeAttribute('data-ag-lang');
        document.documentElement.removeAttribute('data-ag-font-mode');
      }
      document.querySelectorAll('button[data-ag-warm-night-btn], button[data-ag-morandi-btn], button[data-ag-meadow-btn], button[data-ag-forest-night-btn]').forEach((el) => el.remove());
      document.querySelectorAll('svg[data-ag-agy-logo="1"], svg[data-ag-claude-spark="1"]').forEach((el) => el.remove());
      document.querySelectorAll('button[data-ag-native-theme-slot="system"]').forEach((btn) => {
        btn.removeAttribute('data-ag-grad-id');
        if (typeof btn.__ag_orig_sys_aria === 'string') {
          if (btn.__ag_orig_sys_aria) btn.setAttribute('aria-label', btn.__ag_orig_sys_aria);
          else btn.removeAttribute('aria-label');
        }
      });
      document.querySelectorAll('button[data-ag-native-theme-slot="light"]').forEach((btn) => {
        if (typeof btn.__ag_orig_light_aria === 'string') {
          if (btn.__ag_orig_light_aria) btn.setAttribute('aria-label', btn.__ag_orig_light_aria);
          else btn.removeAttribute('aria-label');
        }
      });
      document.querySelectorAll('button[data-ag-native-theme-slot="dark"]').forEach((btn) => {
        if (typeof btn.__ag_orig_dark_aria === 'string') {
          if (btn.__ag_orig_dark_aria) btn.setAttribute('aria-label', btn.__ag_orig_dark_aria);
          else btn.removeAttribute('aria-label');
        }
      });
      document.querySelectorAll('[data-ag-theme-toggle-group]').forEach((g) => {
        g.removeAttribute('data-ag-theme-toggle-group');
        g.removeAttribute('data-ag-active-slot');
        g.removeAttribute('data-ag-active-night');
        g.removeAttribute('data-ag-active-light');
        g.removeAttribute('data-ag-active-native');
      });
      document.querySelectorAll('[data-ag-native-theme-slot]').forEach((b) => {
        b.removeAttribute('data-ag-native-theme-slot');
      });
    } catch (e) {}
    if (window.__ag_tt_guard_interval) {
      try {
        clearInterval(window.__ag_tt_guard_interval);
      } catch (e) {}
      window.__ag_tt_guard_interval = null;
    }
    window.__ag_tt_suppressed_btn = null;
    if (document.documentElement && document.documentElement.hasAttribute('data-ag-suppress-native-tt')) {
      document.documentElement.removeAttribute('data-ag-suppress-native-tt');
    }
    window.__ag_tt_global_dismiss_fn = null;
    window.__ag_tt_global_dismiss_v2_fn = null;
    if (window.__ag_surface_sync_raf) {
      try {
        cancelAnimationFrame(window.__ag_surface_sync_raf);
      } catch (e) {}
      window.__ag_surface_sync_raf = null;
    }
    if (window.__ag_surface_settle_timer) {
      try {
        clearTimeout(window.__ag_surface_settle_timer);
      } catch (e) {}
      window.__ag_surface_settle_timer = null;
    }
    if (window.__ag_sidecar_sync_raf) {
      try {
        cancelAnimationFrame(window.__ag_sidecar_sync_raf);
      } catch (e) {}
      window.__ag_sidecar_sync_raf = null;
    }
    if (window.__ag_sidecar_settle_timer) {
      try {
        clearTimeout(window.__ag_sidecar_settle_timer);
      } catch (e) {}
      window.__ag_sidecar_settle_timer = null;
    }
    if (window.__ag_sidecar_req_handler && typeof window.removeEventListener === 'function') {
      try {
        window.removeEventListener('message', window.__ag_sidecar_req_handler);
      } catch (e) {}
      window.__ag_sidecar_req_handler = null;
    }
    if (!IS_SWARM_PLUGIN_FRAME && typeof document.querySelectorAll === 'function') {
      try {
        const curDark = !!(
          document.documentElement.getAttribute('data-theme') === 'dark' ||
          (document.body && document.body.classList && document.body.classList.contains('dark'))
        );
        const resetMsg = {
          type: 'ag-sidecar-theme',
          payload: {
            themeType: curDark ? 'dark' : 'light',
            theme: curDark ? 'Default Dark' : 'Default Light',
            cssVariables: {}
          },
          chuanbanSync: true
        };
        const frames = document.querySelectorAll('iframe[data-testid="sidecar-iframe"], iframe[src^="plugin://"]');
        for (let i = 0; i < frames.length; i++) {
          const fr = frames[i];
          const src = String((fr && fr.getAttribute && fr.getAttribute('src')) || (fr && fr.src) || '');
          if (/^plugin:\/\/swarm--/i.test(src)) continue;
          if (fr && fr.contentWindow && typeof fr.contentWindow.postMessage === 'function') {
            try {
              fr.contentWindow.postMessage(resetMsg, '*');
            } catch (e) {}
          }
        }
      } catch (e) {}
    }
    window.__ag_broadcast_sidecar_theme_fn = null;
    window.__ag_last_sidecar_theme_sig = '';
    if (window.__ag_mode_obs_raf) {
      try {
        cancelAnimationFrame(window.__ag_mode_obs_raf);
      } catch (e) {}
      window.__ag_mode_obs_raf = null;
    }
    if (window.__ag_mode_obs_timer) {
      try {
        clearTimeout(window.__ag_mode_obs_timer);
      } catch (e) {}
      window.__ag_mode_obs_timer = null;
    }
    if (window.__ag_appearance_scan_raf) {
      try {
        cancelAnimationFrame(window.__ag_appearance_scan_raf);
      } catch (e) {}
      window.__ag_appearance_scan_raf = null;
    }
    if (window.__ag_appearance_scan_timer) {
      try {
        clearTimeout(window.__ag_appearance_scan_timer);
      } catch (e) {}
      window.__ag_appearance_scan_timer = null;
    }
    if (window.__ag_persist_preset_timer) {
      try {
        clearTimeout(window.__ag_persist_preset_timer);
      } catch (e) {}
      window.__ag_persist_preset_timer = null;
    }
    window.__ag_pending_persist_map = null;
    window.__ag_set_dark_preset_fn = null;
    window.__ag_set_light_preset_fn = null;
    window.__ag_set_host_light_preset = null;
    window.__ag_handle_native_theme_btn_click = null;
    window.__ag_handle_native_theme_btn_hover = null;
    window.__ag_handle_custom_theme_btn_click = null;
    window.__ag_handle_sys_follow_toggle = null;
    window.__ag_sync_warm_night_btn_fn = null;
    window.__ag_ensure_warm_night_btn_fn = null;
    if (window.__ag_i18n_observer) {
      try {
        window.__ag_i18n_observer.disconnect();
      } catch (e) {}
      window.__ag_i18n_observer = null;
    }
    if (window.__ag_user_231_observer) {
      try {
        window.__ag_user_231_observer.disconnect();
      } catch (e) {}
      window.__ag_user_231_observer = null;
    }
    if (window.__ag_metrics_ro) {
      try {
        window.__ag_metrics_ro.disconnect();
      } catch (e) {}
      window.__ag_metrics_ro = null;
      window.__ag_metrics_ro_target = null;
      window.__ag_metrics_ro_observed = null;
      window.__ag_last_metrics_layout_sig = '';
    }
    if (window.__ag_metrics_route_watcher) {
      try {
        clearInterval(window.__ag_metrics_route_watcher);
      } catch (e) {}
      window.__ag_metrics_route_watcher = null;
    }
    if (window.__ag_theme_mode_observer) {
      try {
        window.__ag_theme_mode_observer.disconnect();
      } catch (e) {}
      window.__ag_theme_mode_observer = null;
    }
    if (window.__ag_mql_cleanup) {
      try {
        window.__ag_mql_cleanup();
      } catch (e) {}
      window.__ag_mql_cleanup = null;
    }
    if (window.__ag_zoom_timer) {
      try {
        clearTimeout(window.__ag_zoom_timer);
      } catch (e) {}
      window.__ag_zoom_timer = null;
    }
    if (window.__ag_self_zoom_timer) {
      try {
        clearTimeout(window.__ag_self_zoom_timer);
      } catch (e) {}
      window.__ag_self_zoom_timer = null;
    }
    window.__ag_self_zooming = false;
    window.__ag_zoom_keydown_fn = null;
    window.__ag_zoom_resize_fn = null;
    window.__ag_settings_click_fn = null;
    window.__ag_sync_preset_fn = null;
    window.__ag_host_theme_mode = null;
    window.__ag_host_dark_preset = null;
    window.__ag_host_light_preset = null;
    window.__ag_set_host_theme_mode = null;
    window.__ag_set_host_dark_preset = null;
    window.__ag_resolved_theme_mode = null;
    window.__ag_last_surface_sync_key = '';
    window.__ag_body_ready = false;
    applyThemeVars({}, {});
    if (typeof window.__ag_clear_v620_bridge === 'function') window.__ag_clear_v620_bridge();
    const legacyBridgeWp = document.querySelector('[data-chuanban-bridge-wallpaper]');
    if (legacyBridgeWp) legacyBridgeWp.remove();
    for (const a of ['data-ag-v7-mode', 'data-ag-v7-theme', 'data-ag-prose', 'data-ag-flat-surface', 'data-ag-zero-ink-bleed', 'data-ag-contrast']) document.documentElement.removeAttribute(a);
    document.documentElement.removeAttribute('data-ag-preset');
    document.documentElement.removeAttribute('data-ag-dark-preset');
    document.documentElement.removeAttribute('data-ag-theme-mode');
    document.documentElement.removeAttribute('data-ag-page-type');
    document.documentElement.removeAttribute('data-ag-wax-seal');
    document.documentElement.removeAttribute('data-ag-perf-shield');
    document.documentElement.removeAttribute('data-ag-tilde-fix');
    try {
      document.querySelectorAll('del[data-ag-tilde-restored]').forEach((el) => el.removeAttribute('data-ag-tilde-restored'));
    } catch (e) {}
    document.documentElement.removeAttribute('data-ag-window-hidden');
    document.documentElement.removeAttribute('data-ag-pane-animating');
    window.__ag_is_pane_animating = false;
    document.documentElement.removeAttribute('data-ag-suppress-native-tt');
    document.documentElement.removeAttribute('data-ag-os');
    const restoreNativeSurfaces = () => {
      syncCurtainSurfaceColor(true);
      if (IS_SWARM_PLUGIN_FRAME) {
        if (typeof window.__ag_cleanup_swarm_dom_shields === 'function') {
          try {
            window.__ag_cleanup_swarm_dom_shields(true);
          } catch (e) {}
        }
        if (document.documentElement) {
          document.documentElement.style.removeProperty('--ag-swarm-theme-rev');
        }
        delete window.__ag_last_swarm_theme_sig;
        if (window.__ag_swarm_owned_cs && document.documentElement) {
          document.documentElement.style.removeProperty('color-scheme');
          window.__ag_swarm_owned_cs = false;
        }
        window.__ag_swarm_wrote_native_dark_vars = false;
        if (window.__ag_swarm_orig_data_theme !== undefined && document.documentElement) {
          if (window.__ag_swarm_orig_data_theme === null) {
            document.documentElement.removeAttribute('data-theme');
          } else {
            document.documentElement.setAttribute('data-theme', window.__ag_swarm_orig_data_theme);
          }
          delete window.__ag_swarm_orig_data_theme;
        }
      } else {
        const hEl = document.documentElement;
        const bEl = document.body;
        const sysDark = !!(
          typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches
        );
        const hDataTheme = hEl ? hEl.getAttribute('data-theme') : null;
        const bHydrated = !!(bEl && (bEl.hasAttribute('data-agy-theme') || bEl.hasAttribute('data-newux-theme')));
        let nativeDark = false;
        if (
          hDataTheme === 'dark' ||
          (bEl && (bEl.classList.contains('dark') || bEl.classList.contains('theme-dark') || bEl.classList.contains('dark-theme')))
        ) {
          nativeDark = true;
        } else if (
          hDataTheme === 'light' ||
          (bEl && (bEl.classList.contains('theme-light') || bEl.classList.contains('light-theme') || bEl.classList.contains('light')))
        ) {
          nativeDark = false;
        } else if (hEl && hEl.style.colorScheme === 'dark') {
          nativeDark = true;
        } else if (hEl && hEl.style.colorScheme === 'light') {
          nativeDark = false;
        } else if (bHydrated) {
          nativeDark = false;
        } else if (boot.hostThemeMode === 'dark') {
          nativeDark = true;
        } else if (boot.hostThemeMode === 'light') {
          nativeDark = false;
        } else {
          nativeDark = sysDark;
        }
        syncWinTitleBarOverlay(nativeDark, true, {
          bg: nativeDark ? '#18181A' : '#FAFAFA',
          fg: nativeDark ? '#FAFAFA' : '#0A0A0C'
        });
      }
    };
    restoreAllTranslations(document.body);
    restoreNativeSurfaces();
    if (!document.body && typeof document.addEventListener === 'function') {
      if (window.__ag_disabled_dcl_fn) {
        document.removeEventListener('DOMContentLoaded', window.__ag_disabled_dcl_fn);
      }
      window.__ag_disabled_dcl_fn = () => {
        window.__ag_disabled_dcl_fn = null;
        restoreAllTranslations(document.body);
        restoreNativeSurfaces();
      };
      document.addEventListener('DOMContentLoaded', window.__ag_disabled_dcl_fn, { once: true });
    }
    window.__ag_patch_version = PATCH_VERSION + '-disabled';
    return;
  }

  if (window.__ag_disabled_dcl_fn && typeof document.removeEventListener === 'function') {
    document.removeEventListener('DOMContentLoaded', window.__ag_disabled_dcl_fn);
    window.__ag_disabled_dcl_fn = null;
  }

  // ============================================================================
  // 0.9 统一真 O(1) 分层缓存 + 事件驱动哨兵 PDF 预览子树识别（Issue #84 / #86 / PR #87）
  // - 静态精确白名单（含 .pdf-viewport / .page-container）独立缓存于 staticPdfCache，永不随 <canvas> 回收失效；
  // - 同一 .textLayer 父节点命中后，后续数千个文本 span 直接通过 parentElement WeakMap O(1) 短路（0 次 closest、0 次 refresh）；
  // - 最先注册的 pdfSentinel MutationObserver 仅在非静态 <canvas> 增删/尺寸属性变动时置脏标记，彻底消除日常流式输出与 PDF 滚动时的 HTMLCollection 全文档遍历与强制同步布局。
  // ============================================================================
  const PDF_SUBTREE_SELECTOR =
    '.pdf-sdk-root, .pdf-viewer, .pdfViewer, .pdf-viewport, .page-container, .textLayer, .annotationLayer, .canvasWrapper, [data-page-number], canvas';
  const PDF_STATIC_CONTAINER_SEL =
    '.pdf-sdk-root, .pdf-viewer, .pdfViewer, .pdf-viewport, .page-container, .textLayer, .canvasWrapper';
  const PDF_CONTAINER_BOUNDARY_SEL =
    '[data-side-panel-body], [data-main-content-body], [data-pane-id], [data-tiling-pane], [data-split-root], .agy-inset-shell, .agy-sheet, [role="dialog"], .settings-modal-container, header, nav, aside, main';
  const PDF_NON_PREVIEW_GUARD_SEL =
    '[id="antigravity.agentSidePanelInputBox"], [data-testid="agent-input-box"], [data-testid="conversation-view"], [data-testid="conversation-list-sidebar"], [data-testid="settings-button"], [data-side-panel-strip], [role="dialog"], .settings-modal-container, [data-testid="side-question-tab-conversation"], [data-testid="subagent-tab-conversation"], [data-testid="home-greeting"], .agy-home, #ag-sidebar-quota-wrap, [data-testid="holiday-snow-overlay"]';
  const PDF_IGNORE_CANVAS_ANCESTOR_SEL =
    '[data-testid="conversation-view"], [data-testid="conversation-list-sidebar"], [role="dialog"], .settings-modal-container, .xterm, .monaco-editor, .monaco-diff-editor, #ag-token-analytics-panel, [data-testid="holiday-snow-overlay"]';

  let staticPdfCache = typeof WeakMap === 'function' ? new WeakMap() : null;
  let staticCheckedSet = typeof WeakSet === 'function' ? new WeakSet() : null;
  let dynamicPdfCache = typeof WeakMap === 'function' ? new WeakMap() : null;
  let dynamicPdfRootSet = new Set();
  let pdfRootsDirty = true;
  let lastPdfCanvasScanTs = 0;
  let lastPdfCanvasCount = -1;
  let lastPdfCanvasFirst = null;
  let lastPdfCanvasLast = null;
  const PDF_CANVAS_SCAN_THROTTLE_MS = 300;
  const PDF_CANVAS_MAX_INSPECT = 64;

  // Same result as el.querySelector(PDF_NON_PREVIEW_GUARD_SEL) !== null, without scanning el's subtree (PR #87 by @Kagura-0001),
  // further accelerated to O(1) per ancestor via pre-collected guard ancestor Set when multiple canvases are inspected.
  function buildGuardAncestorSet(guards) {
    const anc = new Set();
    for (let i = 0; i < guards.length; i++) {
      for (let p = guards[i] ? guards[i].parentElement : null; p; p = p.parentElement) {
        if (anc.has(p)) break;
        anc.add(p);
      }
    }
    return anc;
  }

  function containsAnyGuard(el, guards, guardAncestors) {
    if (guardAncestors) return guardAncestors.has(el);
    for (let i = 0; i < guards.length; i++) {
      if (guards[i] !== el && el.contains(guards[i])) return true;
    }
    return false;
  }

  function pdfRootSetsEqual(a, b) {
    if (a.size !== b.size) return false;
    for (const item of a) {
      if (!b.has(item)) return false;
    }
    return true;
  }

  function nodeTouchesDynamicCanvas(n) {
    if (!n || n.nodeType !== 1) return false;
    if (staticPdfCache && staticPdfCache.get(n) === true) return false;
    if (n.tagName === 'CANVAS') return true;
    if (dynamicPdfRootSet.size > 0 && dynamicPdfRootSet.has(n)) return true;
    if (n.firstElementChild && typeof n.getElementsByTagName === 'function') {
      const inner = n.getElementsByTagName('canvas');
      if (inner && inner.length > 0) return true;
    }
    return false;
  }

  const pdfSentinelObs =
    typeof MutationObserver === 'function' && typeof document !== 'undefined' && document.documentElement
      ? new MutationObserver((mutations) => {
          if (pdfRootsDirty) return;
          for (let i = 0; i < mutations.length; i++) {
            const m = mutations[i];
            const t = m.target;
            if (t && staticPdfCache && staticPdfCache.get(t) === true) continue;
            if (m.type === 'attributes') {
              if (t && t.nodeType === 1 && t.tagName === 'CANVAS') {
                pdfRootsDirty = true;
                return;
              }
              continue;
            }
            if (m.type === 'childList') {
              const added = m.addedNodes;
              for (let j = 0; j < added.length; j++) {
                if (nodeTouchesDynamicCanvas(added[j])) {
                  pdfRootsDirty = true;
                  return;
                }
              }
              const removed = m.removedNodes;
              for (let k = 0; k < removed.length; k++) {
                if (nodeTouchesDynamicCanvas(removed[k])) {
                  pdfRootsDirty = true;
                  return;
                }
              }
            }
          }
        })
      : null;

  if (pdfSentinelObs) {
    try {
      pdfSentinelObs.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['width', 'height']
      });
    } catch (e) {}
  }

  function refreshDynamicPdfRoots(fromObserver) {
    if (fromObserver && !pdfRootsDirty) return;
    if (typeof document === 'undefined' || typeof document.getElementsByTagName !== 'function') return;
    const canvases = document.getElementsByTagName('canvas');
    const count = canvases ? canvases.length : 0;
    if (count === 0) {
      if (dynamicPdfRootSet.size > 0) {
        dynamicPdfRootSet.clear();
        if (typeof WeakMap === 'function') dynamicPdfCache = new WeakMap();
      }
      pdfRootsDirty = false;
      lastPdfCanvasCount = 0;
      lastPdfCanvasFirst = null;
      lastPdfCanvasLast = null;
      return;
    }
    const firstCv = canvases[0] || null;
    const lastCv = canvases[count - 1] || null;
    const sameCollectionEnds =
      count === lastPdfCanvasCount &&
      firstCv === lastPdfCanvasFirst &&
      lastCv === lastPdfCanvasLast &&
      Boolean(!firstCv || firstCv.isConnected) &&
      Boolean(!lastCv || lastCv.isConnected);
    const now =
      typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
    const throttleMs = dynamicPdfRootSet.size > 0 ? PDF_CANVAS_SCAN_THROTTLE_MS : 80;
    if (!pdfRootsDirty && sameCollectionEnds && now - lastPdfCanvasScanTs < throttleMs) {
      return;
    }
    pdfRootsDirty = false;
    lastPdfCanvasScanTs = now;
    lastPdfCanvasCount = count;
    lastPdfCanvasFirst = firstCv;
    lastPdfCanvasLast = lastCv;

    const nextRoots = new Set();
    const seenParents = new Set();
    let guardEls = null;
    let guardAncestors = null;
    const limit = Math.min(count, PDF_CANVAS_MAX_INSPECT);
    for (let i = 0; i < limit; i++) {
      const cv = canvases[i];
      if (!cv || !cv.isConnected) continue;
      // Zero forced-layout reads: rely strictly on intrinsic canvas bitmap attributes/properties (never clientWidth/clientHeight)
      const w = Number(cv.width) || 0;
      const h = Number(cv.height) || 0;
      if (w < 120 || h < 120) continue;
      if (
        typeof cv.hasAttribute === 'function' &&
        !cv.hasAttribute('width') &&
        !cv.hasAttribute('height') &&
        w === 300 &&
        h === 150
      ) {
        continue;
      }
      const startParent = cv.parentElement;
      if (!startParent || seenParents.has(startParent)) continue;
      seenParents.add(startParent);
      if (staticPdfCache && staticPdfCache.get(startParent) === true) continue;
      // Canvases already inside official static PDF roots need zero dynamic tracking (prevents cache wipes on page canvas recycling)
      if (cv.closest && (cv.closest(PDF_STATIC_CONTAINER_SEL) || cv.closest(PDF_IGNORE_CANVAS_ANCESTOR_SEL))) {
        continue;
      }

      let best = null;
      let cur = startParent;
      for (let depth = 0; depth < 16 && cur && cur !== document.body && cur !== document.documentElement; depth++) {
        if (cur.matches && (cur.matches(PDF_CONTAINER_BOUNDARY_SEL) || cur.matches(PDF_NON_PREVIEW_GUARD_SEL))) {
          break;
        }
        if (guardEls === null) {
          guardEls = document.querySelectorAll(PDF_NON_PREVIEW_GUARD_SEL);
          guardAncestors = buildGuardAncestorSet(guardEls);
        }
        if (containsAnyGuard(cur, guardEls, guardAncestors)) {
          break;
        }
        best = cur;
        cur = cur.parentElement;
      }
      if (best) nextRoots.add(best);
    }

    if (!pdfRootSetsEqual(nextRoots, dynamicPdfRootSet)) {
      dynamicPdfRootSet = nextRoots;
      if (typeof WeakMap === 'function') dynamicPdfCache = new WeakMap();
    }
  }

  function isPdfSubtreeInternal(node, fromObserver) {
    if (!node) return false;
    const el = node.nodeType === 3 ? node.parentElement : node;
    if (!el || el.nodeType !== 1) return false;
    if (el.tagName === 'CANVAS') return true;

    // 1. Fast O(1) static cache hit (0 closest calls, 0 HTMLCollection reads, immune to canvas recycling)
    if (staticPdfCache && staticPdfCache.get(el) === true) return true;

    // 2. For never-seen nodes, check parent static cache (O(1) for 2nd..Nth .textLayer spans) then static selector BEFORE refresh
    if (!staticCheckedSet || !staticCheckedSet.has(el)) {
      const parentEl = el.parentElement;
      if (parentEl && staticPdfCache && staticPdfCache.get(parentEl) === true) {
        staticPdfCache.set(el, true);
        return true;
      }
      try {
        const staticRoot = typeof el.closest === 'function' ? el.closest(PDF_SUBTREE_SELECTOR) : null;
        if (staticRoot) {
          if (staticPdfCache) {
            staticPdfCache.set(el, true);
            for (let p = parentEl; p && p.nodeType === 1 && p !== staticRoot.parentElement; p = p.parentElement) {
              if (staticPdfCache.get(p) === true) break;
              staticPdfCache.set(p, true);
            }
          }
          return true;
        }
      } catch (e) {}
      if (staticCheckedSet && el.isConnected) {
        staticCheckedSet.add(el);
      }
    }

    // 3. Only non-static candidates consult dynamic unnamed-<canvas> roots
    refreshDynamicPdfRoots(fromObserver);

    if (dynamicPdfCache) {
      const cached = dynamicPdfCache.get(el);
      if (cached !== undefined) return cached;
    }

    let matched = false;
    const walked = [];
    if (dynamicPdfRootSet.size > 0) {
      for (
        let p = el;
        p && p.nodeType === 1 && p !== document.body && p !== document.documentElement;
        p = p.parentElement
      ) {
        if (dynamicPdfRootSet.has(p)) {
          matched = true;
          break;
        }
        if (dynamicPdfCache) {
          const pc = dynamicPdfCache.get(p);
          if (pc !== undefined) {
            matched = pc;
            break;
          }
        }
        walked.push(p);
      }
    }

    if (dynamicPdfCache && (matched || el.isConnected)) {
      dynamicPdfCache.set(el, matched);
      for (let i = 0; i < walked.length; i++) {
        const wEl = walked[i];
        if (matched || (wEl.isConnected && !(wEl.matches && wEl.matches(PDF_CONTAINER_BOUNDARY_SEL)))) {
          dynamicPdfCache.set(wEl, matched);
        }
      }
    }
    return matched;
  }

  function isPdfSubtree(node) {
    return isPdfSubtreeInternal(node, true);
  }

  window.__ag_is_pdf_subtree = function isPdfSubtreePublic(node) {
    return isPdfSubtreeInternal(node, false);
  };
  window.__ag_cleanup_fns.push(() => {
    if (pdfSentinelObs) {
      try {
        pdfSentinelObs.disconnect();
      } catch (e) {}
    }
    dynamicPdfRootSet.clear();
    if (typeof WeakMap === 'function') {
      staticPdfCache = new WeakMap();
      dynamicPdfCache = new WeakMap();
    }
    if (typeof WeakSet === 'function') {
      staticCheckedSet = new WeakSet();
    }
    pdfRootsDirty = true;
    lastPdfCanvasScanTs = 0;
    lastPdfCanvasCount = -1;
    lastPdfCanvasFirst = null;
    lastPdfCanvasLast = null;
    window.__ag_is_pdf_subtree = null;
  });


  // ============================================================================
  // 0.8 v6.2.0 Single-Source-of-Truth Theme Bridge (`bridge` ↔ `yield` Dual-Mode)
  // ============================================================================
  const BRIDGE_USER_THEMES_SLOT =
    typeof USER_THEMES_SLOT !== 'undefined' && USER_THEMES_SLOT
      ? USER_THEMES_SLOT
      : (typeof window !== 'undefined' && window.__ag_user_themes_slot) || null;
  const CHUANBAN_THEMES_BUNDLE = {"schemaVersion":2,"pluginName":"chuanban-antigravity-themes","pluginVersion":"6.5.2","defaultLightPresetId":"chuanban-morandi-light","defaultDarkPresetId":"chuanban-onyx-slate-dark","warmNightPresetId":"chuanban-claude-warm-dark","presetLookup":{"absolutely":"chuanban-absolutely-light","absolutely!":"chuanban-absolutely-light","absolutely！":"chuanban-absolutely-light","absoulutely-chuanban":"chuanban-vintage-deep-light","chuanban-absolutely-light":"chuanban-absolutely-light","chuanban-claude-purewhite-light":"chuanban-claude-purewhite-light","chuanban-claude-warm-dark":"chuanban-claude-warm-dark","chuanban-forest-night-dark":"chuanban-forest-night-dark","chuanban-meadow-light":"chuanban-meadow-light","chuanban-morandi-light":"chuanban-morandi-light","chuanban-onyx-slate-dark":"chuanban-onyx-slate-dark","chuanban-vintage-deep-light":"chuanban-vintage-deep-light","chuanban-warm-white":"chuanban-morandi-light","claude-desktop-official":"chuanban-claude-purewhite-light","claude-desktop-purewhite":"chuanban-claude-purewhite-light","claude-orange":"chuanban-absolutely-light","claude-warm":"chuanban-claude-warm-dark","claudedesktop 净白":"chuanban-claude-purewhite-light","deep-slate":"chuanban-onyx-slate-dark","forest-night":"chuanban-forest-night-dark","grass-green":"chuanban-meadow-light","high-contrast":"chuanban-morandi-light","meadow":"chuanban-meadow-light","morandi":"chuanban-morandi-light","onyx":"chuanban-onyx-slate-dark","qoder":"chuanban-meadow-light","qoder-dark":"chuanban-forest-night-dark","qoder-light":"chuanban-meadow-light","vintage-deep":"chuanban-vintage-deep-light","warm-night":"chuanban-claude-warm-dark","复古深色":"chuanban-vintage-deep-light","幽林深色":"chuanban-forest-night-dark","敦煌古壁":"chuanban-vintage-deep-light","暖岩矿彩":"chuanban-claude-warm-dark","暖纸深色":"chuanban-claude-warm-dark","深海石青":"chuanban-onyx-slate-dark","清野草绿":"chuanban-meadow-light","素绢浅雾":"chuanban-claude-purewhite-light","草墨石砚":"chuanban-meadow-light","莫兰迪宣纸矿灰":"chuanban-morandi-light","莫兰迪矿灰":"chuanban-morandi-light"},"themes":[{"id":"chuanban-morandi-light","label":"Chuanban Morandi Mineral","mode":"light","seeds":{"background":"#F4F1EA","foreground":"#24221F","primary":"#C86D51","primaryForeground":"#FAF8F3","codeForeground":"#2A2824","link":"#3F6E7A","success":"#2B5E53","warning":"#9A6B28","error":"#B84A3E","sidebar":"#E8E3D9","card":"#FAF8F3","homeGlow":"#3F6E7A0D","border":"#36312B3D","cardBorder":"#36312B38","sidebarStrong":"#DFD9CD","cardStrong":"#FCFBF7","borderStrong":"#36312B59","cardBorderStrong":"#36312B52"},"syntax":{"comment":"#857E73","punctuation":"#6E685E","property":"#6E5679","deleted":"#B84A3E","inserted":"#2B5E53","tag":"#655070","constant":"#6E5679","number":"#8A6228","string":"#2B5E53","attrName":"#386B5F","builtin":"#386B5F","operator":"#7D5E3C","variable":"#9A6B28","attrValue":"#3F6E7A","keyword":"#3F6E7A","function":"#B3583D","className":"#9E4A32","regex":"#8A6228"},"x_chuanban":{"legacyPresetId":"morandi","aliases":["high-contrast","chuanban-warm-white","莫兰迪矿灰","莫兰迪宣纸矿灰"],"zhLabel":"莫兰迪矿灰","enLabel":"Morandi Mineral","shortBadge":"MO","order":10,"typography":{"proseMode":"editorial-serif","monoFont":"Anthropic Mono"},"composer":{"trayBg":"#E4E6E4","trayDivider":"rgba(61, 100, 112, 0.16)","cardBg":"#FAF8F3","sealBorder":"#A3B5BA","sealHoverBorder":"#78949D","sealFocusBorder":"#3D6470","sealFocusShadow":"0 6px 20px -4px rgba(61, 100, 112, 0.16)","sendBtnBg":"#3D6470","sendBtnHoverBg":"#2E4F59"},"onyxExactOverrides":{"onyxFrame":"#DDD7CA","onyxWell":"#E8E3D9","onyxRaised":"#FAF8F3","onyxSelected":"#DAD3C6","onyxKey":"#FAF8F3","sidebarSecondary":"#DAD3C6","sidebarMuted":"#E1DCD1","glass":"#F7F4ED"}}},{"id":"chuanban-absolutely-light","label":"Chuanban Absolutely!","mode":"light","seeds":{"background":"#FCFCFB","foreground":"#1F1E1D","primary":"#D97757","primaryForeground":"#FFFFFF","codeForeground":"#262422","link":"#B85B3C","success":"#15803D","warning":"#B45309","error":"#DC2626","sidebar":"#F7F5F0","card":"#FFFFFF","homeGlow":"#00000000","border":"#00000061","cardBorder":"#00000059","sidebarStrong":"#EFECE5","cardStrong":"#FFFFFF","borderStrong":"#00000073","cardBorderStrong":"#0000006B"},"syntax":{"comment":"#847C73","punctuation":"#6A645D","property":"#7B4E6E","deleted":"#C63A32","inserted":"#1D6F42","tag":"#A64229","constant":"#8B5424","number":"#8B5424","string":"#1D6F42","attrName":"#2F6B5D","builtin":"#2F6B5D","operator":"#7A5A3A","variable":"#9B5E1F","attrValue":"#2B647A","keyword":"#2B647A","function":"#B85134","className":"#9E3F26","regex":"#8B5424"},"x_chuanban":{"legacyPresetId":"absolutely","aliases":["claude-orange","absolutely!","absolutely！"],"zhLabel":"Absolutely!","enLabel":"Absolutely!","shortBadge":"✳️","order":20,"typography":{"proseMode":"editorial-serif","monoFont":"Anthropic Mono"},"composer":{"trayBg":"#F7EFE6","trayDivider":"rgba(166, 66, 41, 0.16)","cardBg":"#FFFFFF","sealBorder":"#DFAC98","sealHoverBorder":"#CC876E","sealFocusBorder":"#A64229","sealFocusShadow":"0 6px 20px -4px rgba(166, 66, 41, 0.15)","sendBtnBg":"#D97757","sendBtnHoverBg":"#C86646"},"onyxExactOverrides":{"onyxFrame":"#ECE9E1","onyxWell":"#F7F5F0","onyxRaised":"#FFFFFF","onyxSelected":"#ECE9E1","onyxKey":"#FFFFFF","sidebarSecondary":"#ECE9E1","sidebarMuted":"#F2EFE7","glass":"#F9F7F2"}}},{"id":"chuanban-claude-purewhite-light","label":"Chuanban Silk Mist","mode":"light","seeds":{"background":"#F8F6F1","foreground":"#262421","primary":"#C86D51","primaryForeground":"#FCFBF8","codeForeground":"#2A2824","link":"#3F6E7A","success":"#2B5E53","warning":"#9A6B28","error":"#B84A3E","sidebar":"#EFECE5","card":"#FCFBF8","homeGlow":"#3F6E7A0A","border":"#36312B26","cardBorder":"#36312B24","sidebarStrong":"#E6E2D9","cardStrong":"#FFFFFF","borderStrong":"#36312B42","cardBorderStrong":"#36312B3D"},"syntax":{"comment":"#857E73","punctuation":"#6E685E","property":"#6E5679","deleted":"#B84A3E","inserted":"#2B5E53","tag":"#655070","constant":"#6E5679","number":"#8A6228","string":"#2B5E53","attrName":"#386B5F","builtin":"#386B5F","operator":"#7D5E3C","variable":"#9A6B28","attrValue":"#3F6E7A","keyword":"#3F6E7A","function":"#B3583D","className":"#9E4A32","regex":"#8A6228"},"x_chuanban":{"legacyPresetId":"claude-desktop-purewhite","aliases":["claude-desktop-official","claudedesktop 净白","素绢浅雾"],"zhLabel":"素绢浅雾","enLabel":"Silk Mist","shortBadge":"PW","order":30,"typography":{"proseMode":"editorial-serif","monoFont":"Anthropic Mono"},"composer":{"trayBg":"#ECE8DF","trayDivider":"rgba(61, 100, 112, 0.14)","cardBg":"#FCFBF8","sealBorder":"#A3B5BA","sealHoverBorder":"#78949D","sealFocusBorder":"#3D6470","sealFocusShadow":"0 6px 20px -4px rgba(61, 100, 112, 0.15)","sendBtnBg":"#3D6470","sendBtnHoverBg":"#2E4F59"},"onyxExactOverrides":{"onyxFrame":"#E3DED4","onyxWell":"#EFECE5","onyxRaised":"#FCFBF8","onyxSelected":"#E2DDD3","onyxKey":"#FCFBF8","sidebarSecondary":"#E2DDD3","sidebarMuted":"#E9E5DC","glass":"#FCFBF8"}}},{"id":"chuanban-vintage-deep-light","label":"Chuanban Dunhuang Fresco","mode":"light","seeds":{"background":"#EFE8DC","foreground":"#28241F","primary":"#C2664A","primaryForeground":"#FAF6EE","codeForeground":"#312C25","link":"#3F6E7A","success":"#2B5E53","warning":"#9A6B28","error":"#B84A3E","sidebar":"#E3D9C8","card":"#F6F0E6","homeGlow":"#3F6E7A0D","border":"#3C302033","cardBorder":"#3C302033","sidebarStrong":"#D9CCB8","cardStrong":"#FAF5EC","borderStrong":"#3C302052","cardBorderStrong":"#3C30204D"},"syntax":{"comment":"#857E73","punctuation":"#6E685E","property":"#6E5679","deleted":"#B84A3E","inserted":"#2B5E53","tag":"#655070","constant":"#6E5679","number":"#8A6228","string":"#2B5E53","attrName":"#386B5F","builtin":"#386B5F","operator":"#7D5E3C","variable":"#9A6B28","attrValue":"#3F6E7A","keyword":"#3F6E7A","function":"#B3583D","className":"#9E4A32","regex":"#8A6228"},"x_chuanban":{"legacyPresetId":"vintage-deep","aliases":["absoulutely-chuanban","复古深色","敦煌古壁"],"zhLabel":"敦煌古壁","enLabel":"Dunhuang Fresco","shortBadge":"VD","order":40,"typography":{"proseMode":"editorial-serif","monoFont":"Anthropic Mono"},"composer":{"trayBg":"#DCE0DC","trayDivider":"rgba(56, 93, 104, 0.18)","cardBg":"#F6F0E6","sealBorder":"#98ACB1","sealHoverBorder":"#6F8B93","sealFocusBorder":"#385D68","sealFocusShadow":"0 6px 20px -4px rgba(56, 93, 104, 0.18)","sendBtnBg":"#3D6470","sendBtnHoverBg":"#2E4F59"},"onyxExactOverrides":{"onyxFrame":"#D6C9B6","onyxWell":"#E3D9C8","onyxRaised":"#F6F0E6","onyxSelected":"#D6C9B6","onyxKey":"#F6F0E6","sidebarSecondary":"#D6C9B6","sidebarMuted":"#DCD1BF","glass":"#F6F0E6"}}},{"id":"chuanban-meadow-light","label":"Chuanban Meadow Inkstone","mode":"light","seeds":{"background":"#FAFBF9","foreground":"#141614","primary":"#386B4B","primaryForeground":"#FDFDFD","codeForeground":"#1C211D","link":"#337044","success":"#4E9E60","warning":"#C98A2C","error":"#D64843","sidebar":"#E9EDE9","card":"#FFFFFF","homeGlow":"#00000000","border":"#D6DDD6","cardBorder":"#D8E0D8","sidebarStrong":"#DFE5DF","cardStrong":"#FFFFFF","borderStrong":"#B7C4B7","cardBorderStrong":"#BCC8BC"},"syntax":{"comment":"#838C84","punctuation":"#5E665F","property":"#2B629E","deleted":"#C9423D","inserted":"#357A42","tag":"#256847","constant":"#685094","number":"#9C5A25","string":"#357A42","attrName":"#2B6E57","builtin":"#2B6E57","operator":"#526155","variable":"#2A5C43","attrValue":"#2E6B7E","keyword":"#256847","function":"#2B629E","className":"#8F5B24","regex":"#8A5A28"},"wallpapers":{"home":{"src":"assets/wallpapers/meadow-limestone-wallpaper.webp","rendering":"auto","opacity":0.72},"chat":{"src":"assets/wallpapers/meadow-limestone-wallpaper.webp","rendering":"auto","opacity":0.92}},"x_chuanban":{"legacyPresetId":"meadow","aliases":["qoder","qoder-light","grass-green","草墨石砚","清野草绿"],"zhLabel":"草墨石砚","enLabel":"Meadow Inkstone","shortBadge":"🌱","order":50,"typography":{"proseMode":"native-sans","monoFont":"Anthropic Mono"},"renderHints":{"disableBackdropBlur":true,"zeroInkBleedWin32":true,"tileFallbackAsset":"assets/meadow-limestone-tile.webp"},"composer":{"trayBg":"#F5F8F5","trayDivider":"#E5ECE5","cardBg":"#FFFFFF","sealBorder":"#D6DFD6","sealHoverBorder":"#9CC298","sealFocusBorder":"#386B4B","sealFocusShadow":"0 0 0 3px rgba(128, 199, 118, 0.20)","sendBtnBg":"#386B4B","sendBtnHoverBg":"#2D593D"},"onyxExactOverrides":{"onyxFrame":"#DCE2DC","onyxWell":"#E9EDE9","onyxRaised":"#FFFFFF","onyxSelected":"#D5E2D5","onyxKey":"#FFFFFF","sidebarSecondary":"#D5E2D5","sidebarMuted":"#DFE6DF","glass":"#FFFFFF"}}},{"id":"chuanban-onyx-slate-dark","label":"Chuanban Deep Mineral Slate","mode":"dark","seeds":{"background":"#15191C","foreground":"#E4E8E9","primary":"#4C7C89","primaryForeground":"#F5F8F9","codeForeground":"#DCE2E4","link":"#86B0BC","success":"#8EC0AF","warning":"#D6B475","error":"#D97368","sidebar":"#101417","card":"#1B2125","homeGlow":"#6E9AA61A","border":"#DCE6E918","cardBorder":"#DCE6E91C","sidebarStrong":"#0C0F12","cardStrong":"#20272C","borderStrong":"#DCE6E92E","cardBorderStrong":"#DCE6E933"},"syntax":{"comment":"#7D8B90","punctuation":"#95A3A8","property":"#BEA9CA","deleted":"#E08075","inserted":"#93C4B0","tag":"#B49EC0","constant":"#BEA9CA","number":"#DFBE82","string":"#93C4B0","attrName":"#85B8A6","builtin":"#85B8A6","operator":"#C7B293","variable":"#DFBE82","attrValue":"#8EB6C2","keyword":"#8EB6C2","function":"#E59B82","className":"#E08567","regex":"#CFA063"},"x_chuanban":{"legacyPresetId":"onyx","aliases":["deep-slate","深海石青"],"zhLabel":"深海石青","enLabel":"Deep Mineral Slate","shortBadge":"🌙","order":60,"typography":{"proseMode":"editorial-serif","monoFont":"Anthropic Mono"},"composer":{"trayBg":"#141A1E","trayDivider":"rgba(115, 156, 168, 0.20)","cardBg":"#1B2125","sealBorder":"#344950","sealHoverBorder":"#4B6A74","sealFocusBorder":"#739CA8","sealFocusShadow":"0 16px 36px -10px rgba(0, 0, 0, 0.56)","sendBtnBg":"#4C7C89","sendBtnHoverBg":"#5B8C9A"},"onyxExactOverrides":{"onyxFrame":"#101417","onyxWell":"#13181B","onyxRaised":"#1C2226","onyxSelected":"#252E34","onyxKey":"#2C363D","sidebarSecondary":"rgba(220, 230, 233, 0.085)","sidebarMuted":"rgba(220, 230, 233, 0.05)","glass":"#191F23"}}},{"id":"chuanban-claude-warm-dark","label":"Chuanban Warm Parchment Night","mode":"dark","seeds":{"background":"#242320","foreground":"#F3F0E4","primary":"#D97757","primaryForeground":"#FFFBF2","codeForeground":"#EDE9D9","link":"#DFA07E","success":"#93AE78","warning":"#DFAF5F","error":"#E0735C","sidebar":"#1B1A18","card":"#2B2A26","homeGlow":"#D977571A","border":"#F3F0E417","cardBorder":"#F3F0E41A","sidebarStrong":"#151412","cardStrong":"#32302B","borderStrong":"#F3F0E42E","cardBorderStrong":"#F3F0E433"},"syntax":{"comment":"#8E8979","punctuation":"#A8A292","property":"#C8B0D2","deleted":"#E08075","inserted":"#9FC49A","tag":"#C2A8CE","constant":"#C8B0D2","number":"#E4C083","string":"#9FC49A","attrName":"#8EC0AF","builtin":"#8EC0AF","operator":"#CBB697","variable":"#E4C083","attrValue":"#9BC0CA","keyword":"#9BC0CA","function":"#E89B80","className":"#E28668","regex":"#D4A366"},"x_chuanban":{"legacyPresetId":"claude-warm","aliases":["warm-night","暖纸深色","暖岩矿彩"],"zhLabel":"暖纸深色","enLabel":"Warm Parchment Night","shortBadge":"📖","order":70,"typography":{"proseMode":"editorial-serif","monoFont":"Anthropic Mono"},"composer":{"trayBg":"#1B1A18","trayDivider":"rgba(217, 119, 87, 0.22)","cardBg":"#2B2A26","sealBorder":"#6E4436","sealHoverBorder":"#965944","sealFocusBorder":"#D97757","sealFocusShadow":"0 16px 36px -10px rgba(0, 0, 0, 0.60)","sendBtnBg":"#D97757","sendBtnHoverBg":"#E08A6B"},"onyxExactOverrides":{"onyxFrame":"#1B1A18","onyxWell":"#201F1C","onyxRaised":"#2B2A26","onyxSelected":"#37342E","onyxKey":"#403D36","sidebarSecondary":"rgba(243, 240, 228, 0.08)","sidebarMuted":"rgba(243, 240, 228, 0.05)","glass":"#282724"}}},{"id":"chuanban-forest-night-dark","label":"Chuanban Forest Night","mode":"dark","seeds":{"background":"#181B18","foreground":"#EAEFEA","primary":"#469155","primaryForeground":"#F7FBF7","codeForeground":"#E4EBE4","link":"#7AD482","success":"#73CD94","warning":"#E5A93C","error":"#EC625E","sidebar":"#131614","card":"#202420","homeGlow":"#00000000","border":"#2D342E","cardBorder":"#2F3730","sidebarStrong":"#0E110F","cardStrong":"#252B25","borderStrong":"#404B42","cardBorderStrong":"#455247"},"syntax":{"comment":"#768277","punctuation":"#94A195","property":"#8AC2F7","deleted":"#F0807C","inserted":"#9BE6B3","tag":"#80D488","constant":"#C5A8F0","number":"#E5B976","string":"#9BE6B3","attrName":"#82CFA8","builtin":"#82CFA8","operator":"#A8B8AA","variable":"#B2E2BE","attrValue":"#7AD6BA","keyword":"#80D488","function":"#7EB8F7","className":"#E5B976","regex":"#D9AD6B"},"x_chuanban":{"legacyPresetId":"forest-night","aliases":["qoder-dark","幽林深色"],"zhLabel":"幽林深色","enLabel":"Forest Night","shortBadge":"🌲","order":80,"typography":{"proseMode":"native-sans","monoFont":"Anthropic Mono"},"renderHints":{"disableBackdropBlur":true,"zeroInkBleedWin32":true},"composer":{"trayBg":"#191D1A","trayDivider":"#2A322B","cardBg":"#202420","sealBorder":"#333D35","sealHoverBorder":"#4B6650","sealFocusBorder":"#5CB870","sealFocusShadow":"0 0 0 3px rgba(92, 184, 112, 0.18)","sendBtnBg":"#469155","sendBtnHoverBg":"#54A364"},"onyxExactOverrides":{"onyxFrame":"#131614","onyxWell":"#171A17","onyxRaised":"#232824","onyxSelected":"#2B382D","onyxKey":"#313E33","sidebarSecondary":"#243026","sidebarMuted":"#1C231D","glass":"#202420"}}}]};
  const CHUANBAN_WALLPAPER_DATA_URIS = Object.assign(
    {},
    {"assets/wallpapers/meadow-limestone-wallpaper.webp":"data:image/webp;base64,UklGRkQjAABXRUJQVlA4IDgjAABQyAOdASoACgAHPikUiUOhoSEQBAAYAoS0t3C7sI2UC//793egAT2Ae+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77VgAA/v/4sWf5gBdwMBkgAAAAAs8DAZIAAAAAAGKIWIWIWIWIWIWIWIWBAAAAAAAAAAAAAKcQsQsQsQsQsQsQsQsQsCAAAAABQN4mG8TDeJhvEw3iYbxMN4mG8TDeJhvAQAAAAAB8iFiFiFiFiFiFiFiFiFgQAAAAAD9ELELELELELELELELELAgAAAAAAAAAAAAKxuP1NNx+ppuP1NNx+ppuP1NNx+ppuP1NNx+ppuP1NNx+gQAAAAAAAAAAAAWohYhYhYhYhYhYhYhYhYLCIWIWIWIWIWIWIWIWIWBAAAAAAAAAAAAAsRCxCxCxCxCxCxCxCxCwIAAAAAFA3iYbxMN4mG8TDeJhvEw3iYbxMN4mG8BAAAAAAHyIWIWIWIWIWIWIWIWIWBAAAAAAP0QsQsQsQsQsQsQsQsQsCAAAAAAAAAAAAArG4/U03H6mm4/U03H6mm4/U03H6mm4/U03H6mm4/U03H6BAAAAAAAAAAAABaiFiFiFiFiFiFiFiFiFgsIhYhYhYhYhYhYhYhYhYEAAAAAAAAAAAACxELELELELELELELELELAgAAAAAUDeJhvEw3iYbxMN4mG8TDeJhvEw3iYbwEAAAAAAfIhYhYhYhYhYhYhYhYhYEAAAAAA/RCxCxCxCxCxCxCxCxCwIAAAAAAAAAAAACsbj9TTcfqabj9TTcfqabj9TTcfqabj9TTcfqabj9TTcfoEAAAAAAAAAAAAFqIWIWIWIWIWIWIWIWIWCwiFiFiFiFiFiFiFiFiFgQAAAAAAAAAAAALEQsQsQsQsQsQsQsQsQsCAAAAABQN4mG8TDeJhvEw3iYbxMN4mG8TDeJhvAQAAAAAB8iFiFiFiFiFiFiFiFiFgQAAAAAD9ELELELELELELELELELAgAAAAAAAAAAAAKxuP1NNx+ppuP1NNx+ppuP1NNx+ppuP1NNx+ppuP1NNx+gQAAAAAAAAAAAAWohYhYhYhYhYhYhYhYhYLCIWIWIWIWIWIWIWIWIWBAAAAAAAAAAAAAsRCxCxCxCxCxCxCxCxCwIAAAAAFA3iYbxMN4mG8TDeJhvEw3iYbxMN4mG8BAAAAAAHyIWIWIWIWIWIWIWIWIWBAAAAAAP0QsQsQsQsQsQsQsQsQsCAAAAAAAAAAAAArG4/U03H6mm4/U03H6mm4/U03H6mm4/U03H6mm4/U03H6BAAAAAAAAAAAABaiFiFiFiFiFiFiFiFiFgsIhYhYhYhYhYhYhYhYhYEAAAAAAAAAAAACxELELELELELELELELELAgAAAAAUDeJhvEw3iYbxMN4mG8TDeJhvEw3iYbwEAAAAAAfIhYhYhYhYhYhYhYhYhYEAAAAAA/RCxCxCxCxCxCxCxCxCwIAAAAAAAAAAAACsbj9TTcfqabj9TTcfqabj9TTcfqabj9TTcfqabj9TTcfoEAAAAAAAAAAAAFqIWIWIWIWIWIWIWIWIWCwiFiFiFiFiFiFiFiFiFgQAAAAAAAAAAAALEQsQsQsQsQsQsQsQsQsCAAAAABQN4mG8TDeJhvEw3iYbxMN4mG8TDeJhvAQAAAAAB8iFiFiFiFiFiFiFiFiFgQAAAAAD9ELELELELELELELELELAgAAAAAAAAAAAAKxuP1NNx+ppuP1NNx+ppuP1NNx+ppuP1NNx+ppuP1NNx+gQAAAAAAAAAA"} || {},
    (BRIDGE_USER_THEMES_SLOT && BRIDGE_USER_THEMES_SLOT.wallpaperDataUris) || {}
  );

  const BRIDGE_VARS_STYLE_ID = 'ag-theme-bridge-vars';
  const BRIDGE_SCOPED_CSS_STYLE_ID = 'ag-user-theme-scoped-css';
  const BRIDGE_WALLPAPER_ATTR = 'data-chuanban-bridge-wallpaper';

  const BRIDGE_SYNTAX_VAR_MAP = {
    comment: '--syntax-comment',
    punctuation: '--syntax-punctuation',
    property: '--syntax-property',
    deleted: '--syntax-deleted',
    inserted: '--syntax-inserted',
    tag: '--syntax-tag',
    constant: '--syntax-constant',
    number: '--syntax-number',
    string: '--syntax-string',
    attrName: '--syntax-attr-name',
    builtin: '--syntax-builtin',
    operator: '--syntax-operator',
    variable: '--syntax-variable',
    attrValue: '--syntax-attr-value',
    keyword: '--syntax-keyword',
    function: '--syntax-function',
    className: '--syntax-class-name',
    regex: '--syntax-regex'
  };

  const BRIDGE_EXTENDED_SEED_TOKENS = [
    { key: 'link', tokens: ['--link', '--color-link'] },
    { key: 'success', tokens: ['--success', '--color-success'] },
    { key: 'warning', tokens: ['--warning', '--color-warning'] },
    { key: 'error', tokens: ['--error', '--color-error'] },
    { key: 'homeGlow', tokens: ['--home-glow'] },
    { key: 'sidebar', strongKey: 'sidebarStrong', tokens: ['--sidebar', '--shell', '--vscode-sideBar-background'] },
    { key: 'card', strongKey: 'cardStrong', tokens: ['--card', '--glass'] },
    { key: 'border', strongKey: 'borderStrong', tokens: ['--border', '--sidebar-border'] },
    { key: 'cardBorder', strongKey: 'cardBorderStrong', tokens: ['--card-border', '--card-edge', '--sash-line', '--glass-border'] }
  ];

  const BRIDGE_DARK_ONYX_BASE = [4.8, 6.6];
  const BRIDGE_DARK_ONYX_STEPS = [
    ['--onyx-frame', [2.4, 3.0]],
    ['--onyx-well', [4.0, 4.6]],
    ['--onyx-raised', [5.6, 7.0]],
    ['--onyx-selected', [9.6, 11.0]],
    ['--onyx-key', [11.4, 13.0]]
  ];

  const CHUANBAN_THEMES_BY_ID = new Map();
  const USER_THEME_LOOKUP = Object.create(null);
  const CHUANBAN_KNOWN_PATCH_BG_HEXES = new Set();
  if (CHUANBAN_THEMES_BUNDLE && Array.isArray(CHUANBAN_THEMES_BUNDLE.themes)) {
    for (let i = 0; i < CHUANBAN_THEMES_BUNDLE.themes.length; i++) {
      const t = CHUANBAN_THEMES_BUNDLE.themes[i];
      CHUANBAN_THEMES_BY_ID.set(t.id, t);
      if (t.seeds?.background) CHUANBAN_KNOWN_PATCH_BG_HEXES.add(String(t.seeds.background).toUpperCase());
      if (t.seeds?.sidebar) CHUANBAN_KNOWN_PATCH_BG_HEXES.add(String(t.seeds.sidebar).toUpperCase());
    }
  }
  if (BRIDGE_USER_THEMES_SLOT && Array.isArray(BRIDGE_USER_THEMES_SLOT.themes)) {
    for (let i = 0; i < BRIDGE_USER_THEMES_SLOT.themes.length; i++) {
      const ut = BRIDGE_USER_THEMES_SLOT.themes[i];
      if (!ut || !ut.id || CHUANBAN_THEMES_BY_ID.has(ut.id)) continue;
      CHUANBAN_THEMES_BY_ID.set(ut.id, ut);
      USER_THEME_LOOKUP[String(ut.id).toLowerCase()] = ut.id;
      if (ut.seeds?.background) CHUANBAN_KNOWN_PATCH_BG_HEXES.add(String(ut.seeds.background).toUpperCase());
      if (ut.seeds?.sidebar) CHUANBAN_KNOWN_PATCH_BG_HEXES.add(String(ut.seeds.sidebar).toUpperCase());
    }
  }

  function getLiveUserThemesSlot() {
    return (typeof window !== 'undefined' && window.__ag_user_themes_slot) || BRIDGE_USER_THEMES_SLOT || null;
  }

  function findRegisteredChuanbanThemeEntry(rawPresetKey, mode) {
    const isDark = mode === 'dark';
    const wantMode = isDark ? 'dark' : 'light';
    const lookup = CHUANBAN_THEMES_BUNDLE?.presetLookup || {};
    const key = String(rawPresetKey || '').trim().toLowerCase();
    if (!key) return null;
    if (Object.prototype.hasOwnProperty.call(lookup, key)) {
      const builtinHit = CHUANBAN_THEMES_BY_ID.get(lookup[key]);
      if (builtinHit && builtinHit.mode === wantMode) return builtinHit;
    }
    const directBuiltin = CHUANBAN_THEMES_BY_ID.get(rawPresetKey);
    if (directBuiltin && directBuiltin.mode === wantMode && !directBuiltin.isUserTheme) {
      return directBuiltin;
    }
    // Always consult live `window.__ag_user_themes_slot` dynamically so hot-reloads while Appearance
    // Settings is open never miss newly added themes or retain stale deleted themes across closures.
    const liveSlot = getLiveUserThemesSlot();
    const liveThemes = liveSlot && Array.isArray(liveSlot.themes) ? liveSlot.themes : [];
    for (let i = 0; i < liveThemes.length; i++) {
      const ut = liveThemes[i];
      if (!ut || !ut.id || ut.mode !== wantMode) continue;
      if (ut.id === rawPresetKey || String(ut.id).toLowerCase() === key) {
        if (ut.seeds?.background) CHUANBAN_KNOWN_PATCH_BG_HEXES.add(String(ut.seeds.background).toUpperCase());
        if (ut.seeds?.sidebar) CHUANBAN_KNOWN_PATCH_BG_HEXES.add(String(ut.seeds.sidebar).toUpperCase());
        return ut;
      }
    }
    return null;
  }
  window.__ag_find_theme_entry_fn = findRegisteredChuanbanThemeEntry;

  function resolveChuanbanThemeEntry(rawPresetKey, mode) {
    const hit = findRegisteredChuanbanThemeEntry(rawPresetKey, mode);
    if (hit) return hit;
    const isDark = mode === 'dark';
    const fallbackId = isDark
      ? CHUANBAN_THEMES_BUNDLE?.defaultDarkPresetId || 'chuanban-onyx-slate-dark'
      : CHUANBAN_THEMES_BUNDLE?.defaultLightPresetId || 'chuanban-morandi-light';
    return CHUANBAN_THEMES_BY_ID.get(fallbackId) || CHUANBAN_THEMES_BUNDLE?.themes?.[0] || null;
  }

  const BRIDGE_MIRROR_KEYS = new Set([
    'jetski.contrast',
    'jetski.pluginThemePresetCache.v1',
    'theme-preset-light',
    'theme-preset-dark',
    'theme-mode',
    'jetski.typeface',
    'agy.locale'
  ]);

  function getBridgeNativeStorageMirror() {
    if (!window.__ag_native_storage_mirror || typeof window.__ag_native_storage_mirror !== 'object') {
      window.__ag_native_storage_mirror = Object.create(null);
    }
    return window.__ag_native_storage_mirror;
  }

  function readBridgeStorageItem(key) {
    try {
      const mirror = window.__ag_native_storage_mirror;
      if (mirror && Object.prototype.hasOwnProperty.call(mirror, key)) {
        const mv = mirror[key];
        if (typeof mv === 'string') return mv;
        if (mv != null) return String(mv);
      }
    } catch (e) {}
    try {
      return Storage.prototype.getItem.call(localStorage, key);
    } catch (e) {}
    return null;
  }

  function readHostContrastLevel() {
    try {
      const raw = readBridgeStorageItem('jetski.contrast');
      if (raw === '2' || raw === '"2"' || raw === 'strong') return 2;
      if (document.body && document.body.getAttribute('data-agy-contrast') === 'strong') return 2;
      if (document.documentElement && document.documentElement.getAttribute('data-agy-contrast') === 'strong') return 2;
    } catch (e) {}
    return 1;
  }

  // v6.3.21 Two-Tier Decoupled Architecture:
  // Chuanban Advanced Themes NEVER yield to or mix with official `Preset` dropdown entries.
  // Official `Preset` / `/theme` custom wallpapers run exclusively when the user switches to `[A]` (`native` Base Mode).
  function detectOfficialPluginThemeActive() {
    return false;
  }

  function computeChuanbanThemeVariables(theme, contrast, yieldOfficial) {
    const isStrong = Number(contrast) === 2;
    const cIdx = isStrong ? 1 : 0;
    const isDark = theme.mode === 'dark';
    const seeds = theme.seeds || {};
    const ext = theme.x_chuanban || {};

    const rootVars = {};
    const syntaxVars = {};

    if (!yieldOfficial) {
      if (seeds.background) {
        rootVars['--background'] = seeds.background;
        rootVars['--body-background'] = seeds.background;
        rootVars['--content'] = seeds.background;
        rootVars['--vscode-editor-background'] = seeds.background;
      }
      if (seeds.foreground) {
        rootVars['--foreground'] = seeds.foreground;
        rootVars['--vscode-foreground'] = seeds.foreground;
        const baseBg = seeds.background || (isDark ? '#15191C' : '#FFFFFF');
        const mix = (pct) => `color-mix(in srgb, ${seeds.foreground} ${pct}, ${baseBg})`;
        rootVars['--secondary-foreground'] = mix(isDark ? (isStrong ? '91%' : '76%') : isStrong ? '88%' : '78%');
        rootVars['--muted-foreground'] = mix(isDark ? (isStrong ? '68%' : '56%') : isStrong ? '70%' : '58%');
        rootVars['--placeholder'] = mix(isDark ? (isStrong ? '52%' : '40%') : isStrong ? '57%' : '45%');
        rootVars['--secondary'] = `color-mix(in srgb, ${seeds.foreground} 7%, transparent)`;
        rootVars['--muted'] = `color-mix(in srgb, ${seeds.foreground} 5%, transparent)`;
      }
      if (seeds.primary) {
        rootVars['--primary'] = seeds.primary;
        rootVars['--accent'] = seeds.primary;
        rootVars['--cta'] = seeds.primary;
      }
      if (seeds.primaryForeground) {
        rootVars['--primary-foreground'] = seeds.primaryForeground;
        rootVars['--cta-foreground'] = seeds.primaryForeground;
      }
      if (seeds.codeForeground) {
        rootVars['--code-foreground'] = seeds.codeForeground;
      }

      for (let i = 0; i < BRIDGE_EXTENDED_SEED_TOKENS.length; i++) {
        const entry = BRIDGE_EXTENDED_SEED_TOKENS[i];
        const val = (isStrong && entry.strongKey && seeds[entry.strongKey]) || seeds[entry.key];
        if (val) {
          for (let j = 0; j < entry.tokens.length; j++) {
            rootVars[entry.tokens[j]] = val;
          }
        }
      }

      const effCard = (isStrong && seeds.cardStrong) || seeds.card;
      if (effCard) {
        rootVars['--popover'] = effCard;
        rootVars['--popover-foreground'] = seeds.foreground || (isDark ? '#F3F0E4' : '#1F1E1D');
        if (isDark) {
          const basePct = BRIDGE_DARK_ONYX_BASE[cIdx];
          for (let i = 0; i < BRIDGE_DARK_ONYX_STEPS.length; i++) {
            const varName = BRIDGE_DARK_ONYX_STEPS[i][0];
            const pctPair = BRIDGE_DARK_ONYX_STEPS[i][1];
            const delta = Math.round(Math.max(0, pctPair[cIdx] - basePct) * 10) / 10;
            rootVars[varName] = delta === 0 ? effCard : `color-mix(in srgb, #ffffff ${delta}%, ${effCard})`;
          }
        } else {
          rootVars['--onyx-frame'] = effCard;
          rootVars['--onyx-well'] = (isStrong && seeds.sidebarStrong) || seeds.sidebar || effCard;
          rootVars['--onyx-raised'] = effCard;
          rootVars['--onyx-selected'] = effCard;
          rootVars['--onyx-key'] = effCard;
        }
      }

      if (!isDark) {
        rootVars['--glass-highlight'] = `color-mix(in srgb, ${effCard || '#FAF8F3'} 82%, transparent)`;
        rootVars['--editor-selection-background'] = `color-mix(in srgb, ${seeds.link || '#3F6E7A'} 22%, transparent)`;
        rootVars['--editor-comment-selection-background'] = `color-mix(in srgb, ${seeds.link || '#3F6E7A'} 13%, transparent)`;
      } else {
        rootVars['--glass-highlight'] = `color-mix(in srgb, ${seeds.foreground || '#F3F0E4'} 7.5%, transparent)`;
        rootVars['--editor-selection-background'] = `color-mix(in srgb, ${seeds.primary || '#C86D51'} 26%, transparent)`;
        rootVars['--editor-comment-selection-background'] = `color-mix(in srgb, ${seeds.primary || '#C86D51'} 16%, transparent)`;
      }

      if (!isStrong && ext.onyxExactOverrides) {
        const ox = ext.onyxExactOverrides;
        if (ox.onyxFrame) rootVars['--onyx-frame'] = ox.onyxFrame;
        if (ox.onyxWell) rootVars['--onyx-well'] = ox.onyxWell;
        if (ox.onyxRaised) rootVars['--onyx-raised'] = ox.onyxRaised;
        if (ox.onyxSelected) rootVars['--onyx-selected'] = ox.onyxSelected;
        if (ox.onyxKey) rootVars['--onyx-key'] = ox.onyxKey;
        if (ox.sidebarSecondary) rootVars['--sidebar-secondary'] = ox.sidebarSecondary;
        if (ox.sidebarMuted) rootVars['--sidebar-muted'] = ox.sidebarMuted;
        if (ox.glass) rootVars['--glass'] = ox.glass;
      }

      if (theme.syntax) {
        for (const [k, cssVar] of Object.entries(BRIDGE_SYNTAX_VAR_MAP)) {
          if (theme.syntax[k]) syntaxVars[cssVar] = theme.syntax[k];
        }
        syntaxVars['--syntax-default-fg'] = seeds.codeForeground || 'var(--foreground)';
      }
    }

    const comp = ext.composer || {};
    if (!yieldOfficial) {
      const effCardForComp = (isStrong && seeds.cardStrong) || seeds.card || (isDark ? '#1B2125' : '#FFFFFF');
      const effSidebarForComp = (isStrong && seeds.sidebarStrong) || seeds.sidebar || (isDark ? '#101417' : '#E8E3D9');
      const effFgForComp = seeds.foreground || (isDark ? '#F3F0E4' : '#1F1E1D');
      const effPriForComp = seeds.primary || (isDark ? '#4F8F9F' : '#3D6470');

      rootVars['--ag-composer-tray-bg'] =
        comp.trayBg || `color-mix(in srgb, ${effSidebarForComp} 65%, ${effCardForComp})`;
      rootVars['--ag-composer-tray-divider'] =
        comp.trayDivider || `color-mix(in srgb, ${effFgForComp} 12%, transparent)`;
      rootVars['--ag-composer-card-bg'] = comp.cardBg || effCardForComp;
      rootVars['--ag-seal-chat-border'] =
        comp.sealBorder || `color-mix(in srgb, ${effFgForComp} ${isDark ? '18%' : '20%'}, ${effCardForComp})`;
      rootVars['--ag-seal-chat-hover-border'] =
        comp.sealHoverBorder || `color-mix(in srgb, ${effPriForComp} 46%, ${effCardForComp})`;
      rootVars['--ag-seal-chat-focus-border'] = comp.sealFocusBorder || effPriForComp;
      rootVars['--ag-seal-chat-focus-shadow'] =
        comp.sealFocusShadow || `0 6px 20px -4px color-mix(in srgb, ${effPriForComp} 20%, transparent)`;
      rootVars['--ag-send-btn-bg'] = comp.sendBtnBg || effPriForComp;
      rootVars['--ag-send-btn-hover-bg'] =
        comp.sendBtnHoverBg || `color-mix(in srgb, ${isDark ? '#FFFFFF' : '#000000'} 14%, ${effPriForComp})`;

      // Auto-harmonize Sidebar Quota Card tokens (`--ag-qb-*`) for user sub-themes & extended presets without dedicated CSS blocks
      if (theme.isUserTheme || ext.legacyPresetId === 'vintage-deep') {
        const effOk = seeds.success || (isDark ? '#4CC38A' : '#1A7F37');
        const effWarn = seeds.warning || (isDark ? '#E5A93C' : '#B45309');
        const effCrit = seeds.error || (isDark ? '#F85149' : '#CF222E');
        rootVars['--ag-qb-card-bg'] = isDark
          ? `color-mix(in srgb, ${effFgForComp} 4.5%, transparent)`
          : `color-mix(in srgb, ${effCardForComp} 82%, transparent)`;
        rootVars['--ag-qb-card-hover-bg'] = isDark
          ? `color-mix(in srgb, ${effFgForComp} 8.5%, transparent)`
          : `color-mix(in srgb, ${effCardForComp} 96%, transparent)`;
        rootVars['--ag-qb-border'] = `color-mix(in srgb, ${effFgForComp} 12%, transparent)`;
        rootVars['--ag-qb-border-hover'] = `color-mix(in srgb, ${effFgForComp} 23%, transparent)`;
        rootVars['--ag-qb-text'] = effFgForComp;
        rootVars['--ag-qb-muted'] = rootVars['--muted-foreground'] || `color-mix(in srgb, ${effFgForComp} 58%, transparent)`;
        rootVars['--ag-qb-track'] = `color-mix(in srgb, ${effFgForComp} 11%, transparent)`;
        rootVars['--ag-qb-ring-track'] = `color-mix(in srgb, ${effFgForComp} 15%, transparent)`;
        rootVars['--ag-qb-ok'] = effOk;
        rootVars['--ag-qb-warn'] = effWarn;
        rootVars['--ag-qb-crit'] = effCrit;
        rootVars['--ag-qb-tt-bg'] = effCardForComp;
        rootVars['--ag-qb-badge-bg'] = `color-mix(in srgb, ${effPriForComp} 13%, transparent)`;
        rootVars['--ag-qb-badge-text'] = effPriForComp;
        rootVars['--ag-qb-pill-bg'] = `color-mix(in srgb, ${effFgForComp} 6%, transparent)`;
        rootVars['--ag-qb-pill-hover-bg'] = `color-mix(in srgb, ${effFgForComp} 11%, transparent)`;
        rootVars['--ag-qb-seg-active-bg'] = isDark
          ? `color-mix(in srgb, ${effFgForComp} 15%, transparent)`
          : effCardForComp;
        rootVars['--ag-qb-compact-outer-ok'] = effPriForComp;
        rootVars['--ag-qb-compact-inner-ok'] = effOk;
        rootVars['--ag-qb-compact-warn'] = effWarn;
        rootVars['--ag-qb-compact-crit'] = effCrit;
        rootVars['--ag-qb-compact-track'] = `color-mix(in srgb, ${effFgForComp} 15%, transparent)`;
        rootVars['--ag-qb-compact-hover-bg'] = `color-mix(in srgb, ${effFgForComp} 6.5%, transparent)`;
      }
    }

    const attrs = {
      'data-ag-v7-mode': yieldOfficial ? 'yield' : 'bridge',
      'data-ag-v7-theme': theme.id,
      'data-ag-user-theme': theme.isUserTheme ? '1' : '0',
      'data-ag-prose': ext.typography?.proseMode || 'editorial-serif',
      'data-ag-flat-surface': ext.renderHints?.disableBackdropBlur ? 'true' : 'false',
      'data-ag-zero-ink-bleed': ext.renderHints?.zeroInkBleedWin32 ? 'true' : 'false'
    };

    return { rootVars, syntaxVars, attrs };
  }

  function hasActiveWcvBrowserHole() {
    if (!document.body) return false;
    const b = document.body;
    if (
      b.getAttribute('data-has-browser-hole') === 'true' ||
      b.getAttribute('data-has-drawer-browser-hole') === 'true' ||
      b.getAttribute('data-has-three-layer-browser-hole') === 'true'
    ) {
      return true;
    }
    return Boolean(document.querySelector && document.querySelector('.theme-standalone[data-has-browser-hole="true"]'));
  }

  function syncChatWallpaperBodyAttr(bridgeMounted = false) {
    if (IS_SWARM_PLUGIN_FRAME || !document.body) return;
    let hasChatWp = Boolean(bridgeMounted);
    if (!hasChatWp && typeof document.querySelector === 'function') {
      try {
        hasChatWp = Boolean(document.querySelector('[data-plugin-theme-wallpaper="chat"]'));
      } catch (e) {}
    }
    if (hasChatWp) {
      if (document.body.getAttribute('data-ag-has-chat-wallpaper') !== '1') {
        document.body.setAttribute('data-ag-has-chat-wallpaper', '1');
      }
    } else if (document.body.hasAttribute('data-ag-has-chat-wallpaper')) {
      document.body.removeAttribute('data-ag-has-chat-wallpaper');
    }
  }

  function syncChuanbanBridgeWallpaper(theme, contrast, yieldOfficial, isNative) {
    if (IS_SWARM_PLUGIN_FRAME || !document.body) return;
    const existing = document.querySelector('[' + BRIDGE_WALLPAPER_ATTR + ']');
    const wp = !isNative && !yieldOfficial && theme?.wallpapers?.chat ? theme.wallpapers.chat : null;
    const liveWpMap = getLiveUserThemesSlot()?.wallpaperDataUris;
    const dataUri = wp
      ? (liveWpMap && liveWpMap[wp.src]) || CHUANBAN_WALLPAPER_DATA_URIS[wp.src] || null
      : null;

    if (!wp || !dataUri || hasActiveWcvBrowserHole()) {
      if (existing) existing.remove();
      syncChatWallpaperBodyAttr(false);
      return;
    }

    const isStrong = Number(contrast) === 2;
    const wpSig = `${theme.id}|${wp.src}|${wp.opacity ?? 1}|${wp.rendering || 'auto'}|${isStrong ? 2 : 1}`;
    if (existing && existing.getAttribute('data-ag-wp-sig') === wpSig) {
      syncChatWallpaperBodyAttr(true);
      return;
    }

    const host = existing || document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.setAttribute('data-plugin-theme-wallpaper', 'chat');
    host.setAttribute(BRIDGE_WALLPAPER_ATTR, theme.id);
    host.setAttribute('data-ag-wp-sig', wpSig);
    host.style.cssText =
      'position:fixed;inset:0;z-index:-1;overflow:hidden;pointer-events:none;user-select:none;contain:strict;';

    const opacity = typeof wp.opacity === 'number' ? wp.opacity : 1;
    const rendering = wp.rendering === 'pixelated' ? 'pixelated' : 'auto';
    host.innerHTML =
      `<img src="${dataUri}" alt="" draggable="false" style="width:100%;height:100%;object-fit:cover;object-position:center;opacity:${opacity};image-rendering:${rendering};" />` +
      (isStrong
        ? `<div data-strong-contrast-veil="" style="position:absolute;inset:0;background-color:color-mix(in srgb, var(--background) 55%, transparent);"></div>`
        : '');

    if (!existing) {
      if (document.body.prepend) document.body.prepend(host);
      else document.body.appendChild(host);
    }
    syncChatWallpaperBodyAttr(true);
  }

  function clearChuanbanThemeBridge() {
    const styleEl = document.getElementById(BRIDGE_VARS_STYLE_ID);
    if (styleEl) styleEl.remove();
    const scopedCssEl = document.getElementById(BRIDGE_SCOPED_CSS_STYLE_ID);
    if (scopedCssEl) scopedCssEl.remove();
    const wpEl = document.querySelector && document.querySelector('[' + BRIDGE_WALLPAPER_ATTR + ']');
    if (wpEl) wpEl.remove();
    syncChatWallpaperBodyAttr(false);
    if (document.documentElement) {
      for (const a of [
        'data-ag-v7-mode',
        'data-ag-v7-theme',
        'data-ag-user-theme',
        'data-ag-prose',
        'data-ag-flat-surface',
        'data-ag-zero-ink-bleed',
        'data-ag-contrast'
      ]) {
        document.documentElement.removeAttribute(a);
      }
    }
    window.__ag_v620_bridge_state = { active: false, mode: 'native', themeId: null, isUserTheme: false };
  }
  window.__ag_clear_v620_bridge = clearChuanbanThemeBridge;

  function applyChuanbanThemeBridge({ isNative, isDark, lightPreset, darkPreset }) {
    if (isNative) {
      clearChuanbanThemeBridge();
      return window.__ag_v620_bridge_state;
    }

    const mode = isDark ? 'dark' : 'light';
    const chosenKey = isDark ? darkPreset : lightPreset;
    const theme = resolveChuanbanThemeEntry(chosenKey, mode);
    if (!theme) {
      clearChuanbanThemeBridge();
      return window.__ag_v620_bridge_state;
    }

    const contrast = readHostContrastLevel();
    const yieldOfficial = detectOfficialPluginThemeActive(theme);
    const { rootVars, syntaxVars, attrs } = computeChuanbanThemeVariables(theme, contrast, yieldOfficial);

    const rootDecls = Object.entries(rootVars)
      .map(([k, v]) => `  ${k}: ${v} !important;`)
      .join('\n');
    const syntaxDecls = Object.entries(syntaxVars)
      .map(([k, v]) => `  ${k}: ${v} !important;`)
      .join('\n');

    const cssBlocks = [];
    if (rootDecls) {
      cssBlocks.push(`:root,\nhtml,\nbody,\nbody[data-agy-theme] {\n${rootDecls}\n}`);
    }
    if (syntaxDecls) {
      cssBlocks.push(`:root,\nbody,\nbody[data-agy-theme] {\n${syntaxDecls}\n}`);
    }
    const nextCss = cssBlocks.join('\n\n');

    const h = document.head || document.getElementsByTagName('head')[0] || document.documentElement;
    let styleEl = document.getElementById(BRIDGE_VARS_STYLE_ID);
    if (!styleEl && h) {
      styleEl = document.createElement('style');
      styleEl.id = BRIDGE_VARS_STYLE_ID;
      const anchor = document.getElementById('ag-user-theme-vars') || document.getElementById('antigravity-user-custom-style');
      if (anchor && anchor.parentNode === h) {
        h.insertBefore(styleEl, anchor);
      } else {
        h.appendChild(styleEl);
      }
    }
    if (styleEl && styleEl.textContent !== nextCss) {
      styleEl.textContent = nextCss;
      window.__ag_style_rev = (window.__ag_style_rev || 0) + 1;
    }
    if (styleEl && styleEl.disabled) {
      styleEl.disabled = false;
    }

    // L2 Scoped Companion `<id>.css` Sandbox: active ONLY while this theme is active; zero residual on switch!
    const scopedCssText = !yieldOfficial && typeof theme.scopedCss === 'string' ? theme.scopedCss.trim() : '';
    let scopedCssEl = document.getElementById(BRIDGE_SCOPED_CSS_STYLE_ID);
    if (scopedCssText && h) {
      if (!scopedCssEl) {
        scopedCssEl = document.createElement('style');
        scopedCssEl.id = BRIDGE_SCOPED_CSS_STYLE_ID;
        const userAnchor =
          document.getElementById('ag-user-theme-vars') || document.getElementById('antigravity-user-custom-style');
        if (userAnchor && userAnchor.parentNode === h) {
          h.insertBefore(scopedCssEl, userAnchor);
        } else {
          h.appendChild(scopedCssEl);
        }
      }
      scopedCssEl.setAttribute('data-ag-scoped-theme', theme.id);
      if (scopedCssEl.textContent !== scopedCssText) {
        scopedCssEl.textContent = scopedCssText;
        // Post-parse Chromium CSSOM scrubber (`Opus R2 D3`): browser-normalized `cssRules` defeats `\75rl`, `@\69mport`, `image-set`, and quote tricks!
        try {
          const scrubRuleList = (ruleList) => {
            if (!ruleList) return;
            for (let ri = ruleList.length - 1; ri >= 0; ri--) {
              const r = ruleList[ri];
              if (!r) continue;
              if (r.type === 3 || /^@import\b/i.test(String(r.cssText || ''))) {
                try {
                  (r.parentRule || r.parentStyleSheet)?.deleteRule(ri);
                } catch (e) {}
                continue;
              }
              if (r.cssRules && r.cssRules.length > 0) {
                scrubRuleList(r.cssRules);
              }
              if (r.style && typeof r.style.length === 'number') {
                const propsToRemove = [];
                for (let pi = 0; pi < r.style.length; pi++) {
                  const pName = r.style[pi];
                  const pVal = String(r.style.getPropertyValue(pName) || '');
                  if (/image-set\s*\(/i.test(pVal)) {
                    propsToRemove.push(pName);
                  } else if (/url\s*\(/i.test(pVal)) {
                    const urls = pVal.match(/url\(\s*(['"]?)([^)'"]*)\1\s*\)/gi) || [];
                    const hasNonDataImg = urls.some((u) => !/^url\(\s*['"]?\s*data:image\//i.test(u));
                    if (hasNonDataImg || urls.length === 0) propsToRemove.push(pName);
                  }
                }
                for (let k = 0; k < propsToRemove.length; k++) {
                  r.style.removeProperty(propsToRemove[k]);
                }
              }
            }
          };
          if (scopedCssEl.sheet && scopedCssEl.sheet.cssRules) {
            scrubRuleList(scopedCssEl.sheet.cssRules);
          }
        } catch (e) {}
        window.__ag_style_rev = (window.__ag_style_rev || 0) + 1;
      }
      if (scopedCssEl.disabled) {
        scopedCssEl.disabled = false;
      }
    } else if (scopedCssEl) {
      scopedCssEl.remove();
      window.__ag_style_rev = (window.__ag_style_rev || 0) + 1;
    }

    const htmlEl = document.documentElement;
    if (htmlEl) {
      for (const [k, v] of Object.entries(attrs)) {
        if (htmlEl.getAttribute(k) !== v) {
          htmlEl.setAttribute(k, v);
        }
      }
      if (Number(contrast) === 2) {
        if (htmlEl.getAttribute('data-ag-contrast') !== 'strong') {
          htmlEl.setAttribute('data-ag-contrast', 'strong');
        }
      } else {
        htmlEl.removeAttribute('data-ag-contrast');
      }
    }

    syncChuanbanBridgeWallpaper(theme, contrast, yieldOfficial, false);

    window.__ag_v620_bridge_state = {
      active: true,
      mode: yieldOfficial ? 'yield' : 'bridge',
      themeId: theme.id,
      themeLabel: theme.label || theme.id,
      isUserTheme: Boolean(theme.isUserTheme),
      hasScopedCss: Boolean(scopedCssText),
      legacyPresetId: theme.x_chuanban?.legacyPresetId || chosenKey,
      contrast
    };
    return window.__ag_v620_bridge_state;
  }

  // Watch `body[data-has-*-browser-hole]` so embedded 2.37.0 WCV browser punches through cleanly
  if (!IS_SWARM_PLUGIN_FRAME && typeof MutationObserver !== 'undefined') {
    const attachBrowserHoleWatcher = () => {
      if (!document.body || window.__ag_wcv_hole_obs) return;
      try {
        const obs = new MutationObserver(() => {
          const st = window.__ag_v620_bridge_state;
          if (!st || !st.active || !st.themeId) return;
          const nextContrast = readHostContrastLevel();
          if (nextContrast !== (st.contrast || 1)) {
            if (typeof window.__AG_PATCH_CTX__?.syncPreset === 'function') {
              window.__AG_PATCH_CTX__.syncPreset();
            } else {
              const theme = CHUANBAN_THEMES_BY_ID.get(st.themeId);
              if (theme) {
                applyChuanbanThemeBridge({
                  isNative: false,
                  isDark: theme.mode === 'dark',
                  lightPreset: theme.mode === 'light' ? st.legacyPresetId || theme.id : undefined,
                  darkPreset: theme.mode === 'dark' ? st.legacyPresetId || theme.id : undefined
                });
              }
            }
            return;
          }
          const theme = CHUANBAN_THEMES_BY_ID.get(st.themeId);
          if (theme) {
            syncChuanbanBridgeWallpaper(theme, nextContrast, st.mode === 'yield', false);
          }
        });
        obs.observe(document.body, {
          attributes: true,
          attributeFilter: [
            'data-has-browser-hole',
            'data-has-drawer-browser-hole',
            'data-has-three-layer-browser-hole',
            'data-agy-contrast'
          ]
        });
        window.__ag_wcv_hole_obs = obs;
        const onChatWpProbeAnim = (ev) => {
          if (ev && ev.animationName === 'ag-chat-wp-probe') {
            const st = window.__ag_v620_bridge_state;
            syncChatWallpaperBodyAttr(Boolean(st && st.active && st.mode === 'bridge' && document.querySelector('[' + BRIDGE_WALLPAPER_ATTR + ']')));
          }
        };
        document.addEventListener('animationstart', onChatWpProbeAnim, true);
        // Lightweight unmount sync strictly for yield mode (official plugin chat wallpapers mount/unmount across routes)
        const yieldWpSyncTimer = setInterval(() => {
          if (document.hidden) return;
          const st = window.__ag_v620_bridge_state;
          if (!st || !st.active || st.mode !== 'yield') return;
          syncChatWallpaperBodyAttr(false);
        }, 1000);
        window.__ag_cleanup_fns.push(() => {
          try {
            obs.disconnect();
          } catch (e) {}
          try {
            document.removeEventListener('animationstart', onChatWpProbeAnim, true);
          } catch (e) {}
          clearInterval(yieldWpSyncTimer);
          window.__ag_wcv_hole_obs = null;
        });
      } catch (e) {}
    };
    if (document.body) {
      attachBrowserHoleWatcher();
    } else if (typeof document.addEventListener === 'function') {
      document.addEventListener('DOMContentLoaded', attachBrowserHoleWatcher, { once: true });
    }
  }

  // 2.41.3+ Windows/Desktop moved `jetski.contrast` / pluginThemePresetCache into Electron IPC nativeStorage (`app_storage.json`)
  if (!IS_SWARM_PLUGIN_FRAME) {
    try {
      const ns = window.nativeStorage;
      if (ns && typeof ns.getItems === 'function') {
        let bridgeStorageDisposed = false;
        let bridgeSyncQueued = null;
        let bridgeInitialSnapshotLoaded = false;
        let internalStorageSanitizing = false;
        const mirror = getBridgeNativeStorageMirror();

        const sanitizeRetiredChuanbanOfficialPresets = (items) => {
          if (!items || typeof items !== 'object' || typeof ns.updateItems !== 'function') return;
          const cleanupPatch = {};
          let needsCleanup = false;
          if (typeof items['theme-preset-light'] === 'string' && /^Chuanban\s*·/i.test(items['theme-preset-light'].trim())) {
            cleanupPatch['theme-preset-light'] = 'Default Light';
            needsCleanup = true;
          }
          if (typeof items['theme-preset-dark'] === 'string' && /^Chuanban\s*·/i.test(items['theme-preset-dark'].trim())) {
            cleanupPatch['theme-preset-dark'] = 'Default Dark';
            needsCleanup = true;
          }
          if (typeof items['jetski.pluginThemePresetCache.v1'] === 'string' && items['jetski.pluginThemePresetCache.v1'].includes('Chuanban ·')) {
            try {
              const parsed = JSON.parse(items['jetski.pluginThemePresetCache.v1']);
              let dirtyCache = false;
              if (parsed && typeof parsed === 'object') {
                if (parsed.light && typeof parsed.light.name === 'string' && /^Chuanban\s*·/i.test(parsed.light.name.trim())) {
                  delete parsed.light;
                  dirtyCache = true;
                }
                if (parsed.dark && typeof parsed.dark.name === 'string' && /^Chuanban\s*·/i.test(parsed.dark.name.trim())) {
                  delete parsed.dark;
                  dirtyCache = true;
                }
                if (dirtyCache) {
                  cleanupPatch['jetski.pluginThemePresetCache.v1'] =
                    parsed.light || parsed.dark ? JSON.stringify(parsed) : null;
                  needsCleanup = true;
                }
              }
            } catch (e) {}
          }
          if (needsCleanup) {
            internalStorageSanitizing = true;
            Promise.resolve(ns.updateItems(cleanupPatch))
              .catch(() => {})
              .finally(() => {
                setTimeout(() => {
                  internalStorageSanitizing = false;
                }, 120);
              });
          }
        };

        const didUserChangeOfficialBasePreset = (changes, prevSnapshot) => {
          if (!bridgeInitialSnapshotLoaded || internalStorageSanitizing || !changes || typeof changes !== 'object') {
            return false;
          }
          const presetKeys = ['theme-preset-light', 'theme-preset-dark', 'jetski.pluginThemePresetCache.v1'];
          for (let i = 0; i < presetKeys.length; i++) {
            const k = presetKeys[i];
            if (!Object.prototype.hasOwnProperty.call(changes, k)) continue;
            const nextRaw = changes[k] == null ? '' : String(changes[k]);
            const prevRaw = prevSnapshot[k] == null ? '' : String(prevSnapshot[k]);
            if (nextRaw === prevRaw) continue;
            if (/^Chuanban\s*·/i.test(nextRaw.trim())) continue;
            return true;
          }
          return false;
        };

        const triggerBridgeStorageSync = () => {
          if (bridgeStorageDisposed || bridgeSyncQueued) return;
          bridgeSyncQueued = setTimeout(() => {
            bridgeSyncQueued = null;
            if (bridgeStorageDisposed) return;
            try {
              if (typeof window.__AG_PATCH_CTX__?.syncPreset === 'function') {
                window.__AG_PATCH_CTX__.syncPreset();
              } else if (typeof window.__ag_sync_preset_fn === 'function') {
                window.__ag_sync_preset_fn();
              } else {
                const st = window.__ag_v620_bridge_state;
                const theme = st && st.active && st.themeId ? CHUANBAN_THEMES_BY_ID.get(st.themeId) : null;
                if (theme) {
                  applyChuanbanThemeBridge({
                    isNative: false,
                    isDark: theme.mode === 'dark',
                    lightPreset: theme.mode === 'light' ? st.legacyPresetId || theme.id : undefined,
                    darkPreset: theme.mode === 'dark' ? st.legacyPresetId || theme.id : undefined
                  });
                }
              }
            } catch (e) {}
          }, 0);
        };

        const applyNativeStorageBatch = (entries) => {
          if (!entries || typeof entries !== 'object') return false;
          let changed = false;
          for (const key of BRIDGE_MIRROR_KEYS) {
            if (!Object.prototype.hasOwnProperty.call(entries, key)) continue;
            const raw = entries[key];
            if (raw === null || raw === undefined) {
              if (Object.prototype.hasOwnProperty.call(mirror, key)) {
                delete mirror[key];
                changed = true;
              }
            } else {
              const nextStr = typeof raw === 'string' ? raw : String(raw);
              if (mirror[key] !== nextStr) {
                mirror[key] = nextStr;
                changed = true;
              }
            }
          }
          return changed;
        };

        Promise.resolve(ns.getItems())
          .then((items) => {
            if (bridgeStorageDisposed) return;
            const changed = applyNativeStorageBatch(items);
            bridgeInitialSnapshotLoaded = true;
            sanitizeRetiredChuanbanOfficialPresets(items);
            if (changed) {
              triggerBridgeStorageSync();
            }
          })
          .catch(() => {
            bridgeInitialSnapshotLoaded = true;
          });

        let unsubNativeStorage = null;
        if (typeof ns.onChanged === 'function') {
          unsubNativeStorage = ns.onChanged((changes) => {
            if (bridgeStorageDisposed) return;
            const prevSnapshot = Object.assign(Object.create(null), mirror);
            const userPickedOfficialBase = didUserChangeOfficialBasePreset(changes, prevSnapshot);
            const hostLocaleChanged = Boolean(
              changes &&
                Object.prototype.hasOwnProperty.call(changes, 'agy.locale') &&
                String(changes['agy.locale'] ?? '') !== String(prevSnapshot['agy.locale'] ?? '')
            );
            const changed = applyNativeStorageBatch(changes);
            if (hostLocaleChanged) {
              setTimeout(() => {
                if (typeof window.__ag_apply_i18n_dom_state === 'function') {
                  window.__ag_apply_i18n_dom_state();
                }
                if (typeof window.__ag_refresh_self_ui_lang === 'function') {
                  window.__ag_refresh_self_ui_lang();
                }
              }, 0);
            }
            if (userPickedOfficialBase) {
              const curPreset = document.documentElement?.getAttribute('data-ag-preset');
              const settingsDialogOpen = Boolean(
                document.querySelector && document.querySelector('[role="dialog"]:not([data-closed]):not([hidden])')
              );
              if (settingsDialogOpen && curPreset && curPreset !== 'native' && typeof window.__ag_auto_yield_to_base_theme === 'function') {
                window.__ag_auto_yield_to_base_theme();
                return;
              }
            }
            if (changed) {
              triggerBridgeStorageSync();
            }
          });
        }

        if (Array.isArray(window.__ag_cleanup_fns)) {
          window.__ag_cleanup_fns.push(() => {
            bridgeStorageDisposed = true;
            if (bridgeSyncQueued) {
              clearTimeout(bridgeSyncQueued);
              bridgeSyncQueued = null;
            }
            if (typeof unsubNativeStorage === 'function') {
              try {
                unsubNativeStorage();
              } catch (e) {}
              unsubNativeStorage = null;
            }
          });
        }
      }
    } catch (e) {}
  }

  // ============================================================================
  // 1. 注入 Google Sans Flex 防脱靶保底样式表与 v6.2.0 懒加载分表架构
  // ============================================================================
  const headTarget = document.head || document.getElementsByTagName('head')[0] || document.documentElement;

  const legacySwarmFont = document.getElementById('ag-swarm-google-fonts');
  if (legacySwarmFont) legacySwarmFont.remove();
  const legacyDarkSheet = document.getElementById('ag-custom-fonts-dark');
  if (legacyDarkSheet) legacyDarkSheet.remove();

  function hasNativeGoogleSansFlexStylesheet() {
    if (document.getElementById('agy-new-themes-fonts')) return true;
    if (!document.querySelectorAll) return false;
    const links = document.querySelectorAll('link[rel="stylesheet"][href*="fonts.googleapis.com"]');
    for (let i = 0; i < links.length; i++) {
      const lnk = links[i];
      if (lnk.id === 'ag-google-sans-flex-fonts') continue;
      const href = String(lnk.getAttribute('href') || '');
      if (href.includes('Google+Sans+Flex') || href.includes('Google%20Sans%20Flex')) {
        return true;
      }
    }
    return false;
  }

  function dedupFallbackGoogleFontsLink() {
    if (MODULES.googleFonts === false || hasNativeGoogleSansFlexStylesheet()) {
      const dupGsf = document.getElementById('ag-google-sans-flex-fonts');
      if (dupGsf) dupGsf.remove();
      return true;
    }
    return false;
  }

  if (!dedupFallbackGoogleFontsLink() && headTarget && !document.getElementById('ag-google-sans-flex-fonts')) {
    try {
      const gfLink = document.createElement('link');
      gfLink.id = 'ag-google-sans-flex-fonts';
      gfLink.rel = 'stylesheet';
      gfLink.href =
        'https://fonts.googleapis.com/css2?family=Google+Sans:ital,wght@0,400..700;1,400..700&family=Google+Sans+Code:ital,wght@0,300..800;1,300..800&family=Google+Sans+Flex:ROND,opsz,slnt,wdth,wght@0..100,6..144,-10..0,92..100,100..1000&family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&display=swap';
      gfLink.onerror = () => {
        try {
          gfLink.remove();
        } catch (e) {}
      };
      headTarget.appendChild(gfLink);
    } catch (e) {}
  }

  // v6.2.0 分层样式表隔离：
  // 1) #ag-font-faces（纯 @font-face 注册表，常驻永不 disabled，保护 Skia 字形缓存）
  // 2) #ag-theme-bridge-vars（由 01-theme-bridge.js 按需原子生成 18 槽色板 + 语法变量，零静态色表）
  // 3) #ag-custom-fonts（纯变量驱动的排版、蜡封输入框几何与 perfShield）
  // 4) #ag-ui-widgets（常驻轻量挂件：窗口控制按钮 + 实时指标胶囊）
  // 5) #ag-ui-widgets-settings（设置弹窗冷样式表，仅在 [role="dialog"] 打开期激活）
  // 6) #ag-ui-widgets-ctxmenu（紧凑右键菜单冷样式表，仅在右键菜单打开期激活）
  const THEME_RULES_SPLIT_MARKER = '/* __AG_THEME_RULES_START__ */';
  const WIDGETS_CSS_SPLIT_MARKER = '/* __AG_WIDGETS_CSS_START__ */';
  const CORE_WIDGETS_SPLIT_MARKER = '/* __AG_CORE_WIDGETS_CSS_START__ */';
  const TA_CSS_START_MARKER = '/* __AG_TOKEN_ANALYTICS_CSS_START__ */';
  const TA_CSS_END_MARKER = '/* __AG_TOKEN_ANALYTICS_CSS_END__ */';
  const CM_CSS_START_MARKER = '/* __AG_CONTEXT_MENU_CSS_START__ */';
  const CM_CSS_END_MARKER = '/* __AG_CONTEXT_MENU_CSS_END__ */';

  const rulesSplitIdx = CSS_TEXT.indexOf(THEME_RULES_SPLIT_MARKER);
  const widgetsSplitIdx = CSS_TEXT.indexOf(WIDGETS_CSS_SPLIT_MARKER);
  const FONT_FACES_ONLY_CSS = rulesSplitIdx >= 0 ? CSS_TEXT.slice(0, rulesSplitIdx) : '';
  const THEME_ONLY_CSS =
    rulesSplitIdx >= 0
      ? widgetsSplitIdx >= 0
        ? CSS_TEXT.slice(rulesSplitIdx, widgetsSplitIdx)
        : CSS_TEXT.slice(rulesSplitIdx)
      : widgetsSplitIdx >= 0
        ? CSS_TEXT.slice(0, widgetsSplitIdx)
        : CSS_TEXT;

  const FULL_WIDGETS_CSS = widgetsSplitIdx >= 0 ? CSS_TEXT.slice(widgetsSplitIdx) : '';
  let WIDGETS_CORE_CSS = FULL_WIDGETS_CSS;
  let WIDGETS_SETTINGS_CSS = '';
  let WIDGETS_CTXMENU_CSS = '';
  if (FULL_WIDGETS_CSS && !IS_SWARM_PLUGIN_FRAME) {
    const coreIdx = FULL_WIDGETS_CSS.indexOf(CORE_WIDGETS_SPLIT_MARKER);
    const appearancePart = coreIdx >= 0 ? FULL_WIDGETS_CSS.slice(0, coreIdx) : '';
    let restWidgets = coreIdx >= 0 ? FULL_WIDGETS_CSS.slice(coreIdx) : FULL_WIDGETS_CSS;

    const cmStart = restWidgets.indexOf(CM_CSS_START_MARKER);
    const cmEnd = restWidgets.indexOf(CM_CSS_END_MARKER);
    if (cmStart >= 0 && cmEnd > cmStart) {
      WIDGETS_CTXMENU_CSS = restWidgets.slice(cmStart, cmEnd + CM_CSS_END_MARKER.length);
      restWidgets = restWidgets.slice(0, cmStart) + restWidgets.slice(cmEnd + CM_CSS_END_MARKER.length);
    }

    const taStart = restWidgets.indexOf(TA_CSS_START_MARKER);
    const taEnd = restWidgets.indexOf(TA_CSS_END_MARKER);
    let taPart = '';
    if (taStart >= 0 && taEnd > taStart) {
      taPart = restWidgets.slice(taStart, taEnd + TA_CSS_END_MARKER.length);
      restWidgets = restWidgets.slice(0, taStart) + restWidgets.slice(taEnd + TA_CSS_END_MARKER.length);
    }

    WIDGETS_CORE_CSS = restWidgets.trim();
    WIDGETS_SETTINGS_CSS = (appearancePart + '\n' + taPart).trim();
  }

  function setStyleSheetDisabledState(el, off) {
    if (!el) return;
    const flag = !!off;
    if (el.disabled !== flag) el.disabled = flag;
    if (el.sheet && el.sheet.disabled !== flag) {
      try {
        el.sheet.disabled = flag;
      } catch (e) {}
    }
  }

  function mountOrUpdateStyleTag(id, cssContent, initialDisabled = false) {
    let el = document.getElementById(id);
    if (!cssContent) {
      if (el) el.remove();
      return null;
    }
    if (!el) {
      el = document.createElement('style');
      el.id = id;
      if (headTarget) headTarget.appendChild(el);
    }
    if (el.textContent !== cssContent) {
      el.textContent = cssContent;
      window.__ag_style_rev = (window.__ag_style_rev || 0) + 1;
    }
    setStyleSheetDisabledState(el, initialDisabled);
    return el;
  }

  if (FONT_FACES_ONLY_CSS) {
    mountOrUpdateStyleTag('ag-font-faces', FONT_FACES_ONLY_CSS, false);
  }

  const SETTINGS_OPEN_MODAL_SEL =
    '.settings-modal-container:not([data-closed]):not([data-ending-style]):not([inert]):not([aria-hidden="true"]):not([hidden])';
  const SETTINGS_SURFACE_SEL =
    '[role="dialog"]:not([data-closed]):not([data-ending-style]):not([inert]):not([aria-hidden="true"]):not([hidden]), ' +
    SETTINGS_OPEN_MODAL_SEL;
  const initialIsNative =
    document.documentElement.getAttribute('data-ag-preset') === 'native' ||
    String(boot.preset || '').trim().toLowerCase() === 'native';
  mountOrUpdateStyleTag('ag-custom-fonts', THEME_ONLY_CSS, initialIsNative);
  mountOrUpdateStyleTag('ag-ui-widgets', WIDGETS_CORE_CSS, false);

  const initialHasSettingsModal = Boolean(
    !IS_SWARM_PLUGIN_FRAME && document.body && document.querySelector(SETTINGS_SURFACE_SEL)
  );
  mountOrUpdateStyleTag('ag-ui-widgets-settings', WIDGETS_SETTINGS_CSS, !initialHasSettingsModal);

  const initialHasCtxMenu = Boolean(
    !IS_SWARM_PLUGIN_FRAME && document.getElementById('ag-custom-context-menu')
  );
  mountOrUpdateStyleTag('ag-ui-widgets-ctxmenu', WIDGETS_CTXMENU_CSS, !initialHasCtxMenu);

  let settingsStyleOffTimer = 0;
  const observedSettingsSurfaceEls = typeof WeakSet !== 'undefined' ? new WeakSet() : null;
  const settingsSurfaceAttrObs =
    !IS_SWARM_PLUGIN_FRAME && typeof MutationObserver !== 'undefined'
      ? new MutationObserver(() => {
          if (
            typeof window.__ag_set_settings_style_active === 'function' &&
            !document.querySelector(SETTINGS_SURFACE_SEL)
          ) {
            window.__ag_set_settings_style_active(false);
          }
        })
      : null;
  function observeSettingsSurfaceCloseAttrs() {
    if (!settingsSurfaceAttrObs || !observedSettingsSurfaceEls) return;
    const els = document.querySelectorAll('[role="dialog"], .settings-modal-container, .settings-modal-backdrop');
    for (let i = 0; i < els.length; i++) {
      const targetEl = els[i];
      if (!observedSettingsSurfaceEls.has(targetEl)) {
        observedSettingsSurfaceEls.add(targetEl);
        settingsSurfaceAttrObs.observe(targetEl, {
          attributes: true,
          attributeFilter: ['data-open', 'data-closed', 'data-ending-style', 'inert', 'aria-hidden', 'hidden']
        });
      }
    }
  }
  if (initialHasSettingsModal) {
    observeSettingsSurfaceCloseAttrs();
  }
  window.__ag_set_settings_style_active = (active) => {
    if (IS_SWARM_PLUGIN_FRAME) return;
    if (settingsStyleOffTimer) {
      clearTimeout(settingsStyleOffTimer);
      settingsStyleOffTimer = 0;
    }
    const el = document.getElementById('ag-ui-widgets-settings');
    if (!el) return;
    if (active) {
      setStyleSheetDisabledState(el, false);
      observeSettingsSurfaceCloseAttrs();
    } else {
      settingsStyleOffTimer = setTimeout(() => {
        settingsStyleOffTimer = 0;
        if (!document.querySelector(SETTINGS_SURFACE_SEL)) {
          setStyleSheetDisabledState(document.getElementById('ag-ui-widgets-settings'), true);
        }
      }, 220);
    }
  };

  let ctxMenuStyleOffTimer = 0;
  window.__ag_set_ctxmenu_style_active = (active) => {
    if (IS_SWARM_PLUGIN_FRAME) return;
    if (ctxMenuStyleOffTimer) {
      clearTimeout(ctxMenuStyleOffTimer);
      ctxMenuStyleOffTimer = 0;
    }
    const el = document.getElementById('ag-ui-widgets-ctxmenu');
    if (!el) return;
    if (active) {
      setStyleSheetDisabledState(el, false);
    } else {
      ctxMenuStyleOffTimer = setTimeout(() => {
        ctxMenuStyleOffTimer = 0;
        if (!document.getElementById('ag-custom-context-menu')) {
          setStyleSheetDisabledState(document.getElementById('ag-ui-widgets-ctxmenu'), true);
        }
      }, 150);
    }
  };

  window.__ag_cleanup_fns.push(() => {
    if (settingsStyleOffTimer) {
      clearTimeout(settingsStyleOffTimer);
      settingsStyleOffTimer = 0;
    }
    if (ctxMenuStyleOffTimer) {
      clearTimeout(ctxMenuStyleOffTimer);
      ctxMenuStyleOffTimer = 0;
    }
    if (settingsSurfaceAttrObs) {
      try {
        settingsSurfaceAttrObs.disconnect();
      } catch (e) {}
    }
    window.__ag_set_settings_style_active = null;
    window.__ag_set_ctxmenu_style_active = null;
  });

  document.documentElement.setAttribute('data-ag-wax-seal', MODULES.composerWaxSeal === false ? 'off' : 'on');
  document.documentElement.setAttribute('data-ag-perf-shield', MODULES.perfShield === false ? 'off' : 'on');
  document.documentElement.setAttribute(
    'data-ag-tilde-fix',
    MODULES.cjkTildeFix === false || MODULES.tildeStrikeGuard === false ? 'off' : 'on'
  );
  if (document.hidden) {
    document.documentElement.setAttribute('data-ag-window-hidden', '1');
  } else {
    document.documentElement.removeAttribute('data-ag-window-hidden');
  }
  document.documentElement.setAttribute('data-ag-os', DETECTED_OS);
  applyThemeVars(THEME_VARS, DARK_THEME_VARS);

  window.__ag_is_pane_animating = false;
  document.documentElement.removeAttribute('data-ag-pane-animating');
  if (!IS_SWARM_PLUGIN_FRAME && MODULES.perfShield !== false && typeof document.addEventListener === 'function') {
    let paneAnimClearTimer = 0;
    const clearPaneAnimating = () => {
      if (paneAnimClearTimer) {
        clearTimeout(paneAnimClearTimer);
        paneAnimClearTimer = 0;
      }
      if (window.__ag_is_pane_animating) {
        window.__ag_is_pane_animating = false;
        if (typeof window.__ag_flush_deferred_pill_after_pane_anim === 'function') {
          window.__ag_flush_deferred_pill_after_pane_anim();
        }
      }
    };
    const isAuxSplitEl = (t) => {
      if (!t || t.nodeType !== 1) return false;
      if (
        t.hasAttribute('data-main-content-body') ||
        t.hasAttribute('data-split-sized') ||
        t.hasAttribute('data-peek-surface')
      ) {
        return true;
      }
      const p = t.parentElement;
      return Boolean(
        p &&
          p.getAttribute &&
          (p.getAttribute('data-testid') === 'aux-pane-split' || p.hasAttribute('data-peek-surface'))
      );
    };
    const isSplitAnimProp = (prop) =>
      prop === 'width' ||
      prop === 'height' ||
      prop === 'margin-right' ||
      prop === 'left' ||
      prop === 'right' ||
      prop === 'clip-path';
    const onSplitTransitionRun = (ev) => {
      if (!ev || !isSplitAnimProp(ev.propertyName) || !isAuxSplitEl(ev.target)) return;
      window.__ag_is_pane_animating = true;
      if (paneAnimClearTimer) clearTimeout(paneAnimClearTimer);
      paneAnimClearTimer = setTimeout(clearPaneAnimating, 280);
    };
    const onSplitTransitionEnd = (ev) => {
      if (!ev || !isSplitAnimProp(ev.propertyName) || !isAuxSplitEl(ev.target)) return;
      if (paneAnimClearTimer) clearTimeout(paneAnimClearTimer);
      paneAnimClearTimer = setTimeout(clearPaneAnimating, 24);
    };
    document.addEventListener('transitionrun', onSplitTransitionRun, true);
    document.addEventListener('transitionend', onSplitTransitionEnd, true);
    document.addEventListener('transitioncancel', onSplitTransitionEnd, true);
    window.__ag_cleanup_fns.push(() => {
      document.removeEventListener('transitionrun', onSplitTransitionRun, true);
      document.removeEventListener('transitionend', onSplitTransitionEnd, true);
      document.removeEventListener('transitioncancel', onSplitTransitionEnd, true);
      if (paneAnimClearTimer) {
        clearTimeout(paneAnimClearTimer);
        paneAnimClearTimer = 0;
      }
      window.__ag_is_pane_animating = false;
    });
  }

  // Slash commands and @ mentions share the same menu markup and can open together (PR #74 hardened, zero-:has() row tagging for Issue #84).
  if (!IS_SWARM_PLUGIN_FRAME) {
    // Issue #108: keep native single-line slash menu geometry so 2.42.0+ mouse clicks never miss on long Skill descriptions.
    // Provide zero-layout-impact hover tooltips via delegated mouseover (no MutationObserver or React Fiber traversal).
    const SLASH_TITLE_ATTR = 'data-ag-slash-title';
    const clearManagedSlashTitles = () => {
      try {
        document.querySelectorAll(`[${SLASH_TITLE_ATTR}]`).forEach((el) => {
          el.removeAttribute('title');
          el.removeAttribute(SLASH_TITLE_ATTR);
        });
      } catch (e) {}
    };

    try {
      document.querySelectorAll('[data-ag-slash-wrap]').forEach((el) => el.removeAttribute('data-ag-slash-wrap'));
      document.querySelectorAll('[data-ag-slash-wrap-row]').forEach((el) => el.removeAttribute('data-ag-slash-wrap-row'));
    } catch (e) {}

    const onSlashDescMouseOver = (ev) => {
      if (document.documentElement && document.documentElement.getAttribute('data-ag-preset') === 'native') return;
      const t = ev && ev.target;
      if (!t || t.nodeType !== 1 || typeof t.closest !== 'function') return;
      const desc = t.closest('[data-testid="menu-option-description"]');
      if (!desc || !desc.closest('[data-mention-menu][role="listbox"]')) return;
      // Skip options that already own a native hover card to avoid overlapping popups.
      if (desc.closest('[data-hover-option-key]')) {
        if (desc.hasAttribute(SLASH_TITLE_ATTR)) {
          desc.removeAttribute('title');
          desc.removeAttribute(SLASH_TITLE_ATTR);
        }
        return;
      }
      const isOverflowing = desc.scrollWidth > desc.clientWidth + 1;
      if (isOverflowing) {
        const text = (desc.textContent || '').trim();
        if (text) {
          if (desc.getAttribute('title') !== text) desc.setAttribute('title', text);
          if (!desc.hasAttribute(SLASH_TITLE_ATTR)) desc.setAttribute(SLASH_TITLE_ATTR, '1');
        }
      } else if (desc.hasAttribute(SLASH_TITLE_ATTR)) {
        desc.removeAttribute('title');
        desc.removeAttribute(SLASH_TITLE_ATTR);
      }
    };
    document.addEventListener('mouseover', onSlashDescMouseOver, true);
    window.__ag_clear_slash_titles_fn = clearManagedSlashTitles;
    window.__ag_cleanup_fns.push(() => {
      document.removeEventListener('mouseover', onSlashDescMouseOver, true);
      clearManagedSlashTitles();
      window.__ag_clear_slash_titles_fn = null;
    });

    // Issue #104: zero-MutationObserver xterm.js options.fontFamily sync via @keyframes ag-xterm-probe.
    // Note: host creates xterm DOM-renderer instances without fontFamily (defaulting to courier-new -> SimSun for CJK on Win32)
    // and resizes/syncs PTY via a ResizeObserver on xtermEl.parentElement. Keep zero strong Set refs to avoid leaking disposed Terminals;
    // if a future host update sets a user-chosen fontFamily after initial capture, toggling native restores the initially captured value.
    const XTERM_FONT_ATTR = 'data-ag-xterm-font';
    const xtermCache = typeof WeakMap === 'function' ? new WeakMap() : null;
    const xtermOrigFontMap = typeof WeakMap === 'function' ? new WeakMap() : null;
    const pendingRoNudges = typeof Map === 'function' ? new Map() : null;

    const getFallbackMonoFont = () => {
      const osTag = document.documentElement ? document.documentElement.getAttribute('data-ag-os') : '';
      if (osTag === 'win32') {
        return "'Anthropic Mono', 'Anthropic Mono Web', 'anthropic-mono', 'Sarasa Mono Slab SC', 'Cascadia Mono', Consolas, 'Microsoft YaHei UI', 'Microsoft YaHei', ui-monospace, monospace";
      }
      return "'Anthropic Mono', 'Anthropic Mono Web', 'anthropic-mono', 'Sarasa Mono Slab SC', '等距更纱黑体 Slab SC', ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Monaco, Consolas, monospace";
    };

    const resolveTargetXtermFont = () => {
      try {
        if (typeof getComputedStyle === 'function' && document.documentElement) {
          const cs = getComputedStyle(document.documentElement);
          for (const prop of ['--terminal-font-family', '--font-mono', '--editor-font-family']) {
            const val = (cs.getPropertyValue(prop) || '').trim();
            if (val && !/^var\(/i.test(val)) return val;
          }
        }
      } catch (e) {}
      return getFallbackMonoFont();
    };

    const isXtermTerminalInstance = (obj) =>
      Boolean(
        obj &&
          typeof obj === 'object' &&
          obj.options &&
          typeof obj.options === 'object' &&
          typeof obj.options.fontFamily === 'string' &&
          typeof obj.refresh === 'function' &&
          typeof obj.resize === 'function'
      );

    const isXtermFitAddon = (obj) =>
      Boolean(obj && typeof obj === 'object' && typeof obj.fit === 'function' && typeof obj.proposeDimensions === 'function');

    const findXtermHandlesFromElement = (xtermEl) => {
      if (!xtermEl) return null;
      if (xtermCache && xtermCache.has(xtermEl)) {
        const cached = xtermCache.get(xtermEl);
        if (cached && cached.term) return cached;
      }
      let term = null;
      let fitAddon = null;
      const inspectCandidate = (val) => {
        if (!val || typeof val !== 'object') return;
        if (!term && isXtermTerminalInstance(val)) term = val;
        if (!fitAddon && isXtermFitAddon(val)) fitAddon = val;
        if (val.current && typeof val.current === 'object') {
          if (!term && isXtermTerminalInstance(val.current)) term = val.current;
          if (!fitAddon && isXtermFitAddon(val.current)) fitAddon = val.current;
        }
      };
      const inspectObjectFields = (obj) => {
        if (!obj || typeof obj !== 'object') return;
        inspectCandidate(obj);
        try {
          const keys = Object.keys(obj);
          for (let k = 0; k < keys.length && k < 24; k++) {
            inspectCandidate(obj[keys[k]]);
            if (term && fitAddon) break;
          }
        } catch (e) {}
      };
      try {
        let domNode = xtermEl;
        for (let depth = 0; domNode && depth < 6 && !term; depth++, domNode = domNode.parentElement || domNode.parentNode) {
          const keys = Object.keys(domNode);
          const fiberKey = keys.find((k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'));
          if (!fiberKey) continue;
          let fiber = domNode[fiberKey];
          for (let fDepth = 0; fiber && fDepth < 14 && (!term || !fitAddon); fDepth++, fiber = fiber.return) {
            inspectObjectFields(fiber.stateNode);
            inspectObjectFields(fiber.memoizedProps);
            let hook = fiber.memoizedState;
            for (let hDepth = 0; hook && typeof hook === 'object' && hDepth < 18 && (!term || !fitAddon); hDepth++, hook = hook.next) {
              inspectCandidate(hook.memoizedState);
            }
          }
        }
      } catch (e) {}
      if (!term) return null;
      const handles = { term, fitAddon };
      if (xtermCache) xtermCache.set(xtermEl, handles);
      return handles;
    };

    const restoreRoNudge = (host, rec) => {
      if (!host || !rec) return;
      try {
        if (rec.isRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rec.timerId);
        else if (!rec.isRaf) clearTimeout(rec.timerId);
      } catch (e) {}
      try {
        if (rec.origVal) host.style.setProperty('height', rec.origVal, rec.origPrio || '');
        else host.style.removeProperty('height');
      } catch (e) {}
      if (pendingRoNudges) pendingRoNudges.delete(host);
    };

    // Nudge the host's ResizeObserver on xtermEl.parentElement so both xterm cols/rows and the PTY recalculate after font metrics change.
    // Must use 1px (avoids 100%-DPI 0.5px rounding) + double-rAF: per HTML §8.1.7.3 "Update the rendering", rAF runs at step 13 BEFORE
    // ResizeObserver delivery at step 14, so a single-rAF restore reverts height before Blink ever samples the changed box size.
    const RO_NUDGE_SENTINEL = 'calc(100% - 1px)';
    const nudgeXtermResizeObserver = (xtermEl) => {
      const host = xtermEl && (xtermEl.parentElement || xtermEl.parentNode);
      if (!host || !host.style || typeof host.style.setProperty !== 'function') return;
      if (pendingRoNudges && pendingRoNudges.has(host)) return;
      let origVal = '';
      let origPrio = '';
      try {
        origVal = typeof host.style.getPropertyValue === 'function' ? host.style.getPropertyValue('height') : (host.style.height || '');
        if (origVal === RO_NUDGE_SENTINEL || origVal === 'calc(100% - 0.5px)') return;
        origPrio = typeof host.style.getPropertyPriority === 'function' ? host.style.getPropertyPriority('height') : '';
        host.style.setProperty('height', RO_NUDGE_SENTINEL);
      } catch (e) {
        return;
      }
      const rec = { origVal, origPrio, timerId: 0, isRaf: false };
      if (pendingRoNudges) pendingRoNudges.set(host, rec);
      const finish = () => {
        if (!pendingRoNudges || pendingRoNudges.get(host) !== rec) return;
        pendingRoNudges.delete(host);
        try {
          if (origVal) host.style.setProperty('height', origVal, origPrio || '');
          else host.style.removeProperty('height');
        } catch (e) {}
      };
      if (typeof requestAnimationFrame === 'function') {
        rec.isRaf = true;
        rec.timerId = requestAnimationFrame(() => {
          if (!pendingRoNudges || pendingRoNudges.get(host) !== rec) return;
          rec.timerId = requestAnimationFrame(finish);
        });
      } else {
        rec.timerId = setTimeout(finish, 32);
      }
    };

    const syncXtermElementFont = (xtermEl, isNative, precomputedFont) => {
      if (!xtermEl || !xtermEl.isConnected) return false;
      const handles = findXtermHandlesFromElement(xtermEl);
      if (!handles || !handles.term) {
        if (xtermEl.hasAttribute && xtermEl.hasAttribute(XTERM_FONT_ATTR)) {
          xtermEl.removeAttribute(XTERM_FONT_ATTR);
        }
        return false;
      }
      const { term, fitAddon } = handles;
      if (xtermOrigFontMap && !xtermOrigFontMap.has(term)) {
        xtermOrigFontMap.set(term, term.options.fontFamily);
      }
      const nextFont = isNative
        ? (xtermOrigFontMap ? xtermOrigFontMap.get(term) : term.options.fontFamily)
        : (precomputedFont || resolveTargetXtermFont());
      if (isNative) {
        if (xtermEl.hasAttribute && xtermEl.hasAttribute(XTERM_FONT_ATTR)) {
          xtermEl.removeAttribute(XTERM_FONT_ATTR);
        }
      } else if (nextFont) {
        if (!xtermEl.hasAttribute || xtermEl.getAttribute(XTERM_FONT_ATTR) !== '1') {
          xtermEl.setAttribute(XTERM_FONT_ATTR, '1');
        }
      }
      if (!nextFont || term.options.fontFamily === nextFont) return false;
      try {
        term.options.fontFamily = nextFont;
        const lastRow = Math.max(0, (Number(term.rows) || 1) - 1);
        term.refresh(0, lastRow);
        if (fitAddon) {
          fitAddon.fit();
        } else {
          nudgeXtermResizeObserver(xtermEl);
        }
        return true;
      } catch (e) {
        return false;
      }
    };

    const syncAllXtermTerminalFonts = (isNative) => {
      const off = !!isNative;
      try {
        const nodes = document.querySelectorAll('.xterm');
        if (!nodes || !nodes.length) return;
        const targetFont = off ? '' : resolveTargetXtermFont();
        for (let i = 0; i < nodes.length; i++) {
          syncXtermElementFont(nodes[i], off, targetFont);
        }
      } catch (e) {}
    };

    window.__ag_sync_xterm_fonts_fn = syncAllXtermTerminalFonts;

    const onXtermProbeAnim = (ev) => {
      if (!ev || ev.animationName !== 'ag-xterm-probe') return;
      const t = ev.target;
      const xtermEl = t && typeof t.closest === 'function' ? t.closest('.xterm') : null;
      if (!xtermEl) return;
      const isNativeNow = document.documentElement && document.documentElement.getAttribute('data-ag-preset') === 'native';
      syncXtermElementFont(xtermEl, isNativeNow);
    };
    document.addEventListener('animationstart', onXtermProbeAnim, true);

    const initNative = document.documentElement && document.documentElement.getAttribute('data-ag-preset') === 'native';
    syncAllXtermTerminalFonts(initNative);

    window.__ag_cleanup_fns.push(() => {
      document.removeEventListener('animationstart', onXtermProbeAnim, true);
      if (pendingRoNudges && pendingRoNudges.size > 0) {
        for (const [host, rec] of [...pendingRoNudges.entries()]) {
          restoreRoNudge(host, rec);
        }
      }
      syncAllXtermTerminalFonts(true);
      try {
        document.querySelectorAll(`[${XTERM_FONT_ATTR}]`).forEach((el) => el.removeAttribute(XTERM_FONT_ATTR));
      } catch (e) {}
      window.__ag_sync_xterm_fonts_fn = null;
    });

    // Zero-:has() & zero-:nth-child(of)/:not(:empty) scoped composer top-tray & closed floating shelf tagging
    // (`data-ag-closed-shelf-wrap="1"` for Issue #84 + `data-ag-composer-tray="1"|"extra"` for Issue #86).
    // Scoped strictly to 1–3 composer host subtrees (0 callbacks during PDF scrolling or chat message streaming).
    const COMPOSER_HOST_SEL =
      '#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"], .surface-composer';
    const CLOSED_SHELF_ATTR = 'data-ag-closed-shelf-wrap';
    const COMPOSER_TRAY_ATTR = 'data-ag-composer-tray';
    const observedComposerHosts = typeof WeakSet === 'function' ? new WeakSet() : null;
    const observedTrayChildren = typeof WeakSet === 'function' ? new WeakSet() : null;
    const observedShelfEls = typeof WeakSet === 'function' ? new WeakSet() : null;
    const observedShelfParents = typeof WeakSet === 'function' ? new WeakSet() : null;

    const observeComposerTrayChild = (el) => {
      if (!shelfStateObs || !el || el.nodeType !== 1 || el.tagName !== 'DIV') return;
      const cl = el.classList;
      if (cl && (cl.contains('surface-composer-card') || cl.contains('voice-glow-ring'))) return;
      if (observedTrayChildren && observedTrayChildren.has(el)) return;
      if (observedTrayChildren) observedTrayChildren.add(el);
      try {
        shelfStateObs.observe(el, {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: true,
          attributeFilter: ['class', 'hidden', 'aria-hidden', 'data-open', 'data-testid']
        });
      } catch (e) {}
    };

    const isNonEmptyElement = (el) => {
      if (!el) return false;
      if (el.firstElementChild) return true;
      for (let n = el.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 3 && n.nodeValue && n.nodeValue.length > 0) return true;
        if (n.nodeType === 1) return true;
      }
      return false;
    };

    const isQualifyingComposerTrayDiv = (el) => {
      if (!el || el.nodeType !== 1 || el.tagName !== 'DIV') return false;
      if (el.hasAttribute('hidden') || el.getAttribute('aria-hidden') === 'true') return false;
      if (el.getAttribute(CLOSED_SHELF_ATTR) === '1') return false;
      const tid = el.getAttribute && el.getAttribute('data-testid');
      if (tid && tid.indexOf('holiday-') === 0) return false;
      const cl = el.classList;
      if (cl) {
        if (cl.contains('surface-composer-card') || cl.contains('voice-glow-ring')) return false;
        if (cl.contains('pointer-events-none') && cl.contains('absolute') && cl.contains('inset-0')) return false;
        if (cl.contains('agy-floating-composer-shelf-wrap') && el.getAttribute('data-open') !== 'true') return false;
      }
      return isNonEmptyElement(el);
    };

    const syncClosedShelfWrapperOnly = (wrapEl, parentIsHost) => {
      if (!wrapEl || wrapEl.nodeType !== 1) return;
      const isDirectComposerDiv =
        wrapEl.tagName === 'DIV' &&
        (parentIsHost || Boolean(wrapEl.parentElement && wrapEl.parentElement.matches && wrapEl.parentElement.matches(COMPOSER_HOST_SEL)));
      if (!isDirectComposerDiv) {
        if (wrapEl.hasAttribute(CLOSED_SHELF_ATTR)) wrapEl.removeAttribute(CLOSED_SHELF_ATTR);
        return;
      }
      let hasClosedShelf = false;
      const ch = wrapEl.children;
      for (let i = 0; i < ch.length; i++) {
        const c = ch[i];
        if (c.classList && c.classList.contains('agy-floating-composer-shelf-wrap') && c.getAttribute('data-open') !== 'true') {
          hasClosedShelf = true;
          break;
        }
      }
      if (hasClosedShelf) {
        if (wrapEl.getAttribute(CLOSED_SHELF_ATTR) !== '1') wrapEl.setAttribute(CLOSED_SHELF_ATTR, '1');
      } else if (wrapEl.hasAttribute(CLOSED_SHELF_ATTR)) {
        wrapEl.removeAttribute(CLOSED_SHELF_ATTR);
      }
    };

    const syncComposerHostTrays = (hostEl) => {
      if (!hostEl || hostEl.nodeType !== 1 || !(hostEl.matches && hostEl.matches(COMPOSER_HOST_SEL))) return;
      const ch = hostEl.children;
      let foundFirst = false;
      for (let i = 0; i < ch.length; i++) {
        const d = ch[i];
        if (!d || d.nodeType !== 1 || d.tagName !== 'DIV') continue;
        observeComposerTrayChild(d);
        syncClosedShelfWrapperOnly(d, true);
        if (isQualifyingComposerTrayDiv(d)) {
          const want = foundFirst ? 'extra' : '1';
          foundFirst = true;
          if (d.getAttribute(COMPOSER_TRAY_ATTR) !== want) d.setAttribute(COMPOSER_TRAY_ATTR, want);
        } else if (d.hasAttribute(COMPOSER_TRAY_ATTR)) {
          d.removeAttribute(COMPOSER_TRAY_ATTR);
        }
      }
    };

    const syncClosedShelfWrapper = (wrapEl) => {
      if (!wrapEl || wrapEl.nodeType !== 1) return;
      const parent = wrapEl.parentElement;
      if (parent && parent.matches && parent.matches(COMPOSER_HOST_SEL)) {
        syncComposerHostTrays(parent);
      } else {
        syncClosedShelfWrapperOnly(wrapEl, false);
      }
    };

    const shelfStateObs =
      typeof MutationObserver === 'function'
        ? new MutationObserver((mutations) => {
            const dirtyHosts = new Set();
            for (let i = 0; i < mutations.length; i++) {
              const m = mutations[i];
              const t = m.target;
              if (!t || (t.nodeType !== 1 && t.nodeType !== 3)) continue;
              const el = t.nodeType === 3 ? t.parentElement : t;
              if (!el) continue;
              if (m.attributeName === CLOSED_SHELF_ATTR || m.attributeName === COMPOSER_TRAY_ATTR) continue;
              if (el.closest && el.closest('.surface-composer-card')) continue;
              if (el.matches && el.matches(COMPOSER_HOST_SEL)) {
                dirtyHosts.add(el);
                continue;
              }
              const host = el.closest ? el.closest(COMPOSER_HOST_SEL) : el.parentElement;
              if (host && host.matches && host.matches(COMPOSER_HOST_SEL)) {
                dirtyHosts.add(host);
              } else if (m.type === 'attributes' && el.parentElement) {
                syncClosedShelfWrapper(el.parentElement);
              } else if (m.type === 'childList') {
                syncClosedShelfWrapper(el);
              }
            }
            for (const h of dirtyHosts) {
              syncComposerHostTrays(h);
            }
          })
        : null;

    const bindComposerHost = (hostEl) => {
      if (!hostEl || hostEl.nodeType !== 1) return;
      syncComposerHostTrays(hostEl);
      if (shelfStateObs && observedComposerHosts && !observedComposerHosts.has(hostEl)) {
        observedComposerHosts.add(hostEl);
        try {
          // Only watch direct childList on the composer host itself; non-card tray divs are observed
          // individually via observeComposerTrayChild so keystrokes inside Lexical and streaming updates
          // on .ag-live-metrics-pill inside .surface-composer-card incur 0 MutationObserver callbacks.
          shelfStateObs.observe(hostEl, { childList: true });
        } catch (e) {}
      }
    };

    const bindFloatingShelf = (shelfEl) => {
      if (!shelfEl || shelfEl.nodeType !== 1) return;
      const wrapEl = shelfEl.parentElement;
      if (!wrapEl || wrapEl.nodeType !== 1) return;
      const hostEl = wrapEl.parentElement;
      if (hostEl && hostEl.matches && hostEl.matches(COMPOSER_HOST_SEL)) {
        bindComposerHost(hostEl);
      } else {
        syncClosedShelfWrapper(wrapEl);
      }
      if (shelfStateObs) {
        if (observedShelfEls && !observedShelfEls.has(shelfEl)) {
          observedShelfEls.add(shelfEl);
          try {
            shelfStateObs.observe(shelfEl, { attributes: true, attributeFilter: ['data-open'] });
          } catch (e) {}
        }
        if (observedShelfParents && !observedShelfParents.has(wrapEl)) {
          observedShelfParents.add(wrapEl);
          try {
            shelfStateObs.observe(wrapEl, { childList: true });
          } catch (e) {}
        }
      }
    };

    const syncAllClosedShelfWrappers = (rootScope) => {
      try {
        const scope = rootScope && rootScope.querySelectorAll ? rootScope : document;
        const hosts = scope.querySelectorAll(COMPOSER_HOST_SEL);
        for (let i = 0; i < hosts.length; i++) {
          bindComposerHost(hosts[i]);
        }
        const shelves = scope.querySelectorAll('.agy-floating-composer-shelf-wrap');
        for (let i = 0; i < shelves.length; i++) {
          bindFloatingShelf(shelves[i]);
        }
      } catch (e) {}
    };

    const onShelfProbeAnim = (ev) => {
      if (!ev || !ev.target || ev.target.nodeType !== 1) return;
      if (ev.animationName === 'ag-composer-shelf-probe') {
        bindFloatingShelf(ev.target);
      } else if (ev.animationName === 'ag-composer-host-probe') {
        bindComposerHost(ev.target);
      }
    };

    document.addEventListener('animationstart', onShelfProbeAnim, true);
    window.__ag_sync_composer_shelves_fn = syncAllClosedShelfWrappers;
    syncAllClosedShelfWrappers();
    window.__ag_cleanup_fns.push(() => {
      try {
        document.removeEventListener('animationstart', onShelfProbeAnim, true);
      } catch (e) {}
      if (shelfStateObs) {
        try {
          shelfStateObs.disconnect();
        } catch (e) {}
      }
      try {
        document.querySelectorAll(`[${CLOSED_SHELF_ATTR}]`).forEach((el) => el.removeAttribute(CLOSED_SHELF_ATTR));
        document.querySelectorAll(`[${COMPOSER_TRAY_ATTR}]`).forEach((el) => el.removeAttribute(COMPOSER_TRAY_ATTR));
      } catch (e) {}
      window.__ag_sync_composer_shelves_fn = null;
    });
  }

  let userStyle = document.getElementById('antigravity-user-custom-style');
  if (MODULES.customCss && CUSTOM_CSS_TEXT.trim()) {
    if (!userStyle) {
      userStyle = document.createElement('style');
      userStyle.id = 'antigravity-user-custom-style';
      if (headTarget) headTarget.appendChild(userStyle);
    }
    if (userStyle.textContent !== CUSTOM_CSS_TEXT) {
      userStyle.textContent = CUSTOM_CSS_TEXT;
      window.__ag_style_rev = (window.__ag_style_rev || 0) + 1;
    }
  } else if (userStyle) {
    userStyle.remove();
    window.__ag_style_rev = (window.__ag_style_rev || 0) + 1;
  }

  function syncThemeStyleSheetEnabled(isNative) {
    const off = !!isNative;
    for (const id of [BRIDGE_VARS_STYLE_ID, 'ag-custom-fonts', 'ag-user-theme-vars', 'antigravity-user-custom-style']) {
      setStyleSheetDisabledState(document.getElementById(id), off);
    }
    try {
      const pluginStyles = document.querySelectorAll('style[data-ag-plugin-style]');
      for (let i = 0; i < pluginStyles.length; i++) {
        const ps = pluginStyles[i];
        const persistInNative = ps.getAttribute('data-ag-persist-native') !== '0';
        setStyleSheetDisabledState(ps, persistInNative ? false : off);
      }
    } catch (e) {}
    const gsfFallback = document.getElementById('ag-google-sans-flex-fonts');
    if (gsfFallback && gsfFallback.disabled) {
      gsfFallback.disabled = false;
    }
    if (off) {
      document.documentElement.setAttribute('data-ag-wax-seal', 'off');
      document.documentElement.removeAttribute('data-ag-custom-font-size');
      if (typeof window.__ag_clear_slash_titles_fn === 'function') {
        try {
          window.__ag_clear_slash_titles_fn();
        } catch (e) {}
      }
    } else {
      document.documentElement.setAttribute('data-ag-wax-seal', MODULES.composerWaxSeal === false ? 'off' : 'on');
      if (THEME_VARS && THEME_VARS['--ag-chat-font-size']) {
        document.documentElement.setAttribute('data-ag-custom-font-size', 'true');
      }
    }
    if (typeof window.__ag_sync_xterm_fonts_fn === 'function') {
      try {
        window.__ag_sync_xterm_fonts_fn(off);
      } catch (e) {}
    }
  }

  const MANAGED_TAIL_STYLE_IDS = [
    BRIDGE_VARS_STYLE_ID,
    'ag-custom-fonts',
    'ag-ui-widgets',
    'ag-ui-widgets-settings',
    'ag-ui-widgets-ctxmenu',
    'ag-user-theme-scoped-css',
    'ag-user-theme-vars',
    'antigravity-user-custom-style'
  ];
  const MANAGED_STYLE_ID_SET = new Set(['ag-font-faces', ...MANAGED_TAIL_STYLE_IDS]);

  function ensureStylesAtEndOfHead() {
    dedupFallbackGoogleFontsLink();
    const h = document.head || document.getElementsByTagName('head')[0];
    if (!h) return;
    const base = document.getElementById('ag-custom-fonts');
    if (!base) return;
    let needsMove = base.parentNode !== h;
    if (!needsMove) {
      for (let sib = base.nextElementSibling; sib; sib = sib.nextElementSibling) {
        const isManagedPluginStyle = !!(sib.hasAttribute && sib.hasAttribute('data-ag-plugin-style'));
        if (!MANAGED_STYLE_ID_SET.has(sib.id) && !isManagedPluginStyle && (sib.tagName === 'LINK' || sib.tagName === 'STYLE')) {
          needsMove = true;
          break;
        }
      }
    }
    if (needsMove) {
      const settingsWasDisabled = document.getElementById('ag-ui-widgets-settings')?.disabled ?? true;
      const ctxWasDisabled = document.getElementById('ag-ui-widgets-ctxmenu')?.disabled ?? true;
      for (const id of MANAGED_TAIL_STYLE_IDS) {
        const el = document.getElementById(id);
        if (el) h.appendChild(el);
      }
      try {
        const pluginStyles = h.querySelectorAll('style[data-ag-plugin-style]');
        for (let i = 0; i < pluginStyles.length; i++) {
          h.appendChild(pluginStyles[i]);
        }
      } catch (e) {}
      syncThemeStyleSheetEnabled(document.documentElement.getAttribute('data-ag-preset') === 'native');
      setStyleSheetDisabledState(document.getElementById('ag-ui-widgets-settings'), settingsWasDisabled);
      setStyleSheetDisabledState(document.getElementById('ag-ui-widgets-ctxmenu'), ctxWasDisabled);
    }
  }
  ensureStylesAtEndOfHead();

  // ============================================================================
  // 2. 防死锁守护：Antigravity 原生 TanStack Router 缺陷修复（支持热重载更新回调）
  // ============================================================================
  window.__ag_settings_click_fn = (e) => {
    if (IS_SWARM_PLUGIN_FRAME || MODULES.deadlockHealer === false) return;
    if (e && e.target && isPdfSubtree(e.target)) return;
    const btn = e.target && e.target.closest && e.target.closest('[data-testid="settings-button"]');
    if (!btn) return;

    const hasDialog = !!document.querySelector('[role="dialog"]');
    const urlHasSettings = window.location.search.includes('settingsOpen=true');

    if (!hasDialog && urlHasSettings) {
      const url = new URL(window.location.href);
      url.searchParams.delete('settingsOpen');
      url.searchParams.delete('settingsScreen');
      window.history.replaceState(window.history.state, '', url.toString());
    }
  };

  if (!IS_SWARM_PLUGIN_FRAME && !window.__ag_settings_guard_installed) {
    window.__ag_settings_guard_installed = true;
    document.addEventListener(
      'click',
      (e) => {
        if (typeof window.__ag_settings_click_fn === 'function') {
          window.__ag_settings_click_fn(e);
        }
      },
      true
    );
  }

  // ============================================================================
  // 2.05 冷启动内嵌兜底包漂移安全自愈（HEAD ETag 零流量比对 + 六重空输入/零交互安全门禁）
  // ============================================================================
  if (
    !IS_SWARM_PLUGIN_FRAME &&
    window.top === window &&
    MODULES.deadlockHealer !== false &&
    MODULES.coldBootHealer !== false &&
    /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/i.test(String(window.location.origin || ''))
  ) {
    const markUserDirty = () => {
      window.__ag_user_interacted_dirty = true;
      if (window.__ag_coldboot_timer) {
        try {
          clearTimeout(window.__ag_coldboot_timer);
        } catch (e) {}
        window.__ag_coldboot_timer = null;
      }
    };

    if (!window.__ag_user_dirty_guard_installed) {
      window.__ag_user_dirty_guard_installed = true;
      const PURE_MOD_KEYS = new Set(['Meta', 'Control', 'Alt', 'Shift', 'CapsLock', 'NumLock', 'ScrollLock', 'Fn']);
      document.addEventListener(
        'keydown',
        (e) => {
          const k = String(e.key || '');
          if (PURE_MOD_KEYS.has(k)) return;
          if ((e.metaKey || e.ctrlKey) && !e.altKey && (k === '-' || k === '_' || k === '=' || k === '+' || k === '0')) {
            return;
          }
          markUserDirty();
        },
        { capture: true, passive: true }
      );
      for (const evtName of ['paste', 'drop', 'compositionstart', 'input']) {
        document.addEventListener(evtName, markUserDirty, { capture: true, passive: true });
      }
    }

    const readSessionHealedFlag = () => {
      try {
        return window.sessionStorage.getItem('__ag_coldboot_bundle_healed') === '1';
      } catch (e) {
        return true;
      }
    };

    const isWindowUntouchedAndIdleForColdHeal = () => {
      if (!ENABLED || MODULES.deadlockHealer === false || MODULES.coldBootHealer === false) return false;
      if (window.__ag_user_interacted_dirty) return false;
      if (typeof performance === 'undefined' || typeof performance.now !== 'function' || performance.now() >= 25000) {
        return false;
      }
      if (readSessionHealedFlag()) return false;
      if (
        document.querySelector(
          '[role="dialog"], [data-testid="input-cancel-button"], [data-testid*="running-"], button[aria-label="Stop execution"], button[aria-label="停止执行"], button[aria-label*="Cancel ("], button[aria-label*="取消生成"]'
        )
      ) {
        return false;
      }
      const editableList = document.querySelectorAll(
        '[data-lexical-editor="true"], [contenteditable="true"], textarea, input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="file"])'
      );
      for (let i = 0; i < editableList.length; i++) {
        const el = editableList[i];
        if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
          if (el.tagName === 'INPUT') {
            const itype = String(el.type || '').toLowerCase();
            if (
              itype === 'hidden' ||
              itype === 'checkbox' ||
              itype === 'radio' ||
              itype === 'range' ||
              itype === 'color' ||
              itype === 'button' ||
              itype === 'submit' ||
              itype === 'reset' ||
              itype === 'file'
            ) {
              continue;
            }
          }
          if (String(el.value || '').trim() !== '') return false;
        } else {
          const txt = String(el.textContent || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
          if (txt !== '') return false;
        }
      }
      return true;
    };

    const resolveInitialMainBundleSize = () => {
      try {
        if (typeof performance.getEntriesByType === 'function') {
          const allMain = performance
            .getEntriesByType('resource')
            .filter((e) => /\/main\.js(?:\?|$)/.test(String(e.name || '')));
          // 优先读取 <script src="/main.js"> 条目，排除本自愈器发起的 0 字节 HEAD fetch 条目防止二次复检自锁
          const scriptEntries = allMain.filter(
            (e) =>
              e.initiatorType === 'script' &&
              ((Number(e.decodedBodySize) || 0) > 0 || (Number(e.encodedBodySize) || 0) > 0)
          );
          const nonZeroEntries =
            scriptEntries.length > 0
              ? scriptEntries
              : allMain.filter(
                  (e) =>
                    e.initiatorType !== 'fetch' &&
                    ((Number(e.decodedBodySize) || 0) > 0 || (Number(e.encodedBodySize) || 0) > 0)
                );
          if (nonZeroEntries.length > 0) {
            const picked = nonZeroEntries[nonZeroEntries.length - 1];
            const sizeObj = {
              decoded: Number(picked.decodedBodySize) || 0,
              encoded: Number(picked.encodedBodySize) || 0
            };
            window.__ag_coldboot_initial_main_size = sizeObj;
            return sizeObj;
          }
        }
      } catch (e) {}
      if (
        window.__ag_coldboot_initial_main_size &&
        (window.__ag_coldboot_initial_main_size.decoded > 0 || window.__ag_coldboot_initial_main_size.encoded > 0)
      ) {
        return window.__ag_coldboot_initial_main_size;
      }
      return { decoded: 0, encoded: 0 };
    };

    // 模块初始化时即捕获初始 script 体积快照，免疫后续 ResourceTiming 250 条环形缓冲淘汰与 HEAD 探测干扰
    resolveInitialMainBundleSize();

    const probeColdBootBundleDrift = async (attempt) => {
      window.__ag_coldboot_timer = null;
      if (!isWindowUntouchedAndIdleForColdHeal()) {
        window.__ag_coldboot_probe_done = true;
        window.__ag_coldboot_healer_state = { probeDone: true, drifted: false, skippedReason: 'gate-blocked' };
        return;
      }
      try {
        const initSize = resolveInitialMainBundleSize();
        const loadedDecoded = initSize.decoded;
        const loadedEncoded = initSize.encoded;
        if (loadedDecoded <= 0 && loadedEncoded <= 0) {
          window.__ag_coldboot_probe_done = true;
          window.__ag_coldboot_healer_state = { probeDone: true, drifted: false, skippedReason: 'no-perf-entry' };
          return;
        }

        const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
        const abortTimer = ctrl ? setTimeout(() => ctrl.abort(), 2500) : null;
        let res = null;
        try {
          res = await fetch('/main.js', {
            method: 'HEAD',
            cache: 'no-store',
            signal: ctrl ? ctrl.signal : undefined
          });
        } finally {
          if (abortTimer) clearTimeout(abortTimer);
        }
        if (!res || !res.ok) {
          window.__ag_coldboot_probe_done = true;
          window.__ag_coldboot_healer_state = { probeDone: true, drifted: false, skippedReason: 'head-failed' };
          return;
        }

        const etag = String(res.headers.get('etag') || '').trim();
        const mEtag = etag.match(/^(?:W\/)?"([0-9a-f]+)-[0-9a-f]+"$/i);
        const serverDecoded = mEtag ? parseInt(mEtag[1], 16) : 0;
        const serverEncoded = Number(res.headers.get('content-length')) || 0;

        let hasDrift = false;
        if (serverDecoded > 0 && loadedDecoded > 0) {
          hasDrift = Math.abs(serverDecoded - loadedDecoded) > 1024;
        } else if (serverEncoded > 0 && loadedEncoded > 0) {
          hasDrift = Math.abs(serverEncoded - loadedEncoded) > 1024;
        }

        if (!isWindowUntouchedAndIdleForColdHeal()) {
          window.__ag_coldboot_probe_done = true;
          window.__ag_coldboot_healer_state = {
            probeDone: true,
            loadedDecoded,
            serverDecoded,
            drifted: hasDrift,
            skippedReason: 'dirty-after-head'
          };
          return;
        }

        if (hasDrift) {
          window.__ag_coldboot_probe_done = true;
          window.__ag_coldboot_healer_state = {
            probeDone: true,
            loadedDecoded,
            serverDecoded,
            drifted: true,
            healed: true
          };
          try {
            window.sessionStorage.setItem('__ag_coldboot_bundle_healed', '1');
          } catch (e) {
            return;
          }
          const driftTag = `decoded:${loadedDecoded}->${serverDecoded || serverEncoded}`;
          if (typeof window.__agRequestHardReload === 'function') {
            try {
              window.__agRequestHardReload(driftTag);
            } catch (e) {}
          }
          window.__ag_coldboot_timer = setTimeout(() => {
            window.__ag_coldboot_timer = null;
            if (!window.__ag_user_interacted_dirty) {
              window.location.reload();
            }
          }, 280);
          return;
        }

        const hasAppMountAnchor = !!document.querySelector(
          '[data-testid="project-selector-trigger"], [data-testid="location-selector-trigger"], [data-testid="conversation-view"], [data-testid="home-greeting"], [data-testid="home-splash-content"]'
        );
        if (attempt === 1 && !hasAppMountAnchor && performance.now() < 16000) {
          window.__ag_coldboot_healer_state = {
            probeDone: false,
            attempt: 1,
            loadedDecoded,
            serverDecoded,
            drifted: false
          };
          window.__ag_coldboot_timer = setTimeout(() => {
            probeColdBootBundleDrift(2);
          }, 5500);
          return;
        }

        window.__ag_coldboot_probe_done = true;
        window.__ag_coldboot_healer_state = {
          probeDone: true,
          attempt,
          loadedDecoded,
          serverDecoded,
          drifted: false
        };
      } catch (e) {
        window.__ag_coldboot_probe_done = true;
        window.__ag_coldboot_healer_state = { probeDone: true, drifted: false, skippedReason: 'exception' };
      }
    };

    if (!window.__ag_coldboot_probe_done && isWindowUntouchedAndIdleForColdHeal() && performance.now() < 20000) {
      const delayMs = Math.max(1500, Math.round(5800 - Math.min(4300, performance.now())));
      window.__ag_coldboot_healer_state = { armed: true, delayMs, probeDone: false };
      window.__ag_coldboot_timer = setTimeout(() => {
        probeColdBootBundleDrift(1);
      }, delayMs);
    } else if (!window.__ag_coldboot_healer_state) {
      window.__ag_coldboot_healer_state = {
        armed: false,
        probeDone: true,
        skippedReason: performance.now() >= 20000 ? 'warm-window' : 'gate-blocked'
      };
    }
  }

  // ============================================================================
  // 2.1 缩放快捷键修复与 2.31.2 原生菜单快捷键防双倍缩放保护（兼容 Numpad、欧式键盘与 Windows BaseWindow）
  // ============================================================================
  try {
    const initZoom = window.electronNative?.getZoomLevel?.();
    if (typeof initZoom === 'number' && typeof window.__ag_settled_zoom !== 'number') {
      window.__ag_settled_zoom = initZoom;
    }
  } catch (e) {}

  window.__ag_zoom_resize_fn = () => {
    const native = window.electronNative;
    if (!native || typeof native.getZoomLevel !== 'function') return;
    try {
      const cur = native.getZoomLevel();
      if (typeof cur === 'number') {
        if (window.__ag_self_zooming) {
          window.__ag_settled_zoom = cur;
          return;
        }
        if (typeof window.__ag_settled_zoom === 'number' && Math.abs(cur - window.__ag_settled_zoom) > 0.003) {
          window.__ag_last_ext_zoom_ts = typeof performance !== 'undefined' ? performance.now() : Date.now();
        }
        window.__ag_settled_zoom = cur;
      }
    } catch (e) {}
  };

  window.__ag_zoom_keydown_fn = (e) => {
    if (MODULES.zoomShortcuts === false || MODULES.deadlockHealer === false) return;
    if (e.isComposing) return;
    const isMac = DETECTED_OS === 'darwin';
    const modKey = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
    if (!modKey || e.altKey) return;

    const k = String(e.key || '');
    const isCjkImeKey =
      k === 'Process' || k === 'Unidentified' || /[\uFF00-\uFFEF\u3000-\u303F]/.test(k);

    let action = null;
    if (
      k === '-' ||
      k === '_' ||
      e.code === 'NumpadSubtract' ||
      (!e.shiftKey && e.code === 'Minus' && isCjkImeKey)
    ) {
      action = 'out';
    } else if (
      k === '=' ||
      k === '+' ||
      e.code === 'NumpadAdd' ||
      (e.code === 'Equal' && isCjkImeKey)
    ) {
      action = 'in';
    } else if (!e.shiftKey && (k === '0' || e.code === 'Numpad0' || (e.code === 'Digit0' && isCjkImeKey))) {
      action = 'reset';
    }
    if (!action) return;

    // Swarm 子帧内：当 e.key 非宿主 sidecar-key-event 直接识别的 '+'/'='/'-'/'0'（如 Numpad0 'Insert'、'_'、中文输入法 'Process'/全角符号）时归一化转发
    if (IS_SWARM_PLUGIN_FRAME) {
      if (k !== '+' && k !== '=' && k !== '-' && k !== '0' && window.parent && window.parent !== window) {
        e.preventDefault();
        e.stopPropagation();
        try {
          window.parent.postMessage(
            {
              type: 'sidecar-key-event',
              payload: {
                eventType: 'keydown',
                key: action === 'in' ? '=' : action === 'out' ? '-' : '0',
                code: e.code,
                ctrlKey: !!e.ctrlKey,
                metaKey: !!e.metaKey,
                shiftKey: action === 'reset' ? false : !!e.shiftKey,
                altKey: false,
                repeat: !!e.repeat
              }
            },
            '*'
          );
        } catch (err) {}
      }
      return;
    }

    const native = window.electronNative;
    if (!native) return;

    const actionFn =
      action === 'out'
        ? native.zoomOut
        : action === 'in'
        ? native.zoomIn
        : typeof native.resetZoom === 'function'
        ? native.resetZoom
        : native.zoomReset;
    if (typeof actionFn !== 'function') return;

    const nowTs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const curFactor = typeof native.getZoomLevel === 'function' ? native.getZoomLevel() : null;
    const settledBefore = typeof window.__ag_settled_zoom === 'number' ? window.__ag_settled_zoom : curFactor;

    e.preventDefault();
    e.stopPropagation();

    // 若原生菜单加速器已在 keydown 到达渲染进程前刚完成缩放（macOS NSMenu），直接同步状态并跳过补触发
    if (
      !window.__ag_self_zooming &&
      ((typeof curFactor === 'number' && typeof settledBefore === 'number' && Math.abs(curFactor - settledBefore) > 0.003) ||
        nowTs - (window.__ag_last_ext_zoom_ts || 0) < (isMac ? 80 : 40))
    ) {
      if (typeof curFactor === 'number') window.__ag_settled_zoom = curFactor;
      return;
    }

    // preload.js 中 getZoomLevel() 底层为 webFrame.getZoomFactor()，100% 原始大小恒为 1.0
    if (action === 'reset' && typeof curFactor === 'number' && Math.abs(curFactor - 1) < 0.005) {
      return;
    }

    const markSelfZoomWindow = (ms) => {
      window.__ag_self_zooming = true;
      if (window.__ag_self_zoom_timer) clearTimeout(window.__ag_self_zoom_timer);
      window.__ag_self_zoom_timer = setTimeout(() => {
        window.__ag_self_zoom_timer = null;
        try {
          const latest = typeof native.getZoomLevel === 'function' ? native.getZoomLevel() : null;
          if (typeof latest === 'number') window.__ag_settled_zoom = latest;
        } catch (err) {}
        window.__ag_self_zooming = false;
      }, ms);
    };

    const runZoomAction = () => {
      markSelfZoomWindow(250);
      try {
        const ret = actionFn.call(native);
        const syncNext = typeof native.getZoomLevel === 'function' ? native.getZoomLevel() : null;
        if (
          typeof syncNext === 'number' &&
          (typeof curFactor !== 'number' || Math.abs(syncNext - curFactor) > 0.003)
        ) {
          window.__ag_settled_zoom = syncNext;
        }
        if (ret && typeof ret.then === 'function') {
          ret.then(
            () => {
              try {
                const asyncNext = typeof native.getZoomLevel === 'function' ? native.getZoomLevel() : null;
                if (typeof asyncNext === 'number') window.__ag_settled_zoom = asyncNext;
              } catch (err) {}
              markSelfZoomWindow(80);
            },
            () => {
              markSelfZoomWindow(40);
            }
          );
        }
      } catch (err) {
        markSelfZoomWindow(40);
      }
    };

    // macOS 原生菜单未绑定小键盘与 '_'，Windows/Linux 的长按连发 (e.repeat)、CJK IME 按键、小键盘与 '_' 零延迟即时执行；
    // 标准单次 Ctrl+= / Ctrl+- / Ctrl+0 与 macOS NSMenu 一致进入 60ms 观察窗，防止 2.41.3 Windows 菜单加速器 CmdOrCtrl+= 触发双重缩放
    if (
      String(e.code || '').startsWith('Numpad') ||
      k === '_' ||
      (!isMac && (e.repeat || isCjkImeKey))
    ) {
      runZoomAction();
      return;
    }

    // 保留 60ms 原生菜单加速器防双倍缩放观察窗口
    if (window.__ag_zoom_timer) {
      clearTimeout(window.__ag_zoom_timer);
      window.__ag_zoom_timer = null;
    }

    window.__ag_zoom_timer = setTimeout(() => {
      window.__ag_zoom_timer = null;
      try {
        const afterFactor = typeof native.getZoomLevel === 'function' ? native.getZoomLevel() : null;
        if (
          !window.__ag_self_zooming &&
          ((typeof curFactor === 'number' && typeof afterFactor === 'number' && Math.abs(afterFactor - curFactor) > 0.003) ||
            (typeof performance !== 'undefined' ? performance.now() : Date.now()) - (window.__ag_last_ext_zoom_ts || 0) < 80)
        ) {
          if (typeof afterFactor === 'number') window.__ag_settled_zoom = afterFactor;
          return;
        }
        runZoomAction();
      } catch (err) {}
    }, 60);
  };

  if (!window.__ag_zoom_guard_installed) {
    window.__ag_zoom_guard_installed = true;
    if (!IS_SWARM_PLUGIN_FRAME) {
      window.addEventListener(
        'resize',
        () => {
          if (typeof window.__ag_zoom_resize_fn === 'function') {
            window.__ag_zoom_resize_fn();
          }
        },
        { passive: true }
      );
    }
    window.addEventListener(
      'keydown',
      (e) => {
        if (typeof window.__ag_zoom_keydown_fn === 'function') {
          window.__ag_zoom_keydown_fn(e);
        }
      },
      true
    );
  }

  // ============================================================================
  // 2d. Orchestrator 官方三原色纯矢量图标补齐守卫（双仓共享 · 原生缺位自动对齐补齐，原生自带自动退让）
  // 几何与色值 1:1 复刻自 Antigravity 官方 orchestrator.svg（顶部 Google/Gemini 四色柔光球 + #D97757 Claude 橙 + #10A37F GPT 绿）
  // ============================================================================
  if (typeof window.__ag_orch_icon_cleanup === 'function') {
    try {
      window.__ag_orch_icon_cleanup();
    } catch (e) {}
    window.__ag_orch_icon_cleanup = null;
  }

  if (!IS_SWARM_PLUGIN_FRAME && ENABLED && typeof document !== 'undefined') {
    const ORCHESTRATOR_ICON_DATA_URI =
      "data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20width='24'%20height='24'%20viewBox='1.5%201.35%2021%2021'%20fill='none'%3E%3Cdefs%3E%3CradialGradient%20id='g1'%20cx='22%25'%20cy='18%25'%20r='78%25'%3E%3Cstop%20offset='0%25'%20stop-color='%23FB443D'/%3E%3Cstop%20offset='38%25'%20stop-color='%23E9C21F'%20stop-opacity='0.72'/%3E%3Cstop%20offset='100%25'%20stop-color='%233689E9'%20stop-opacity='0'/%3E%3C/radialGradient%3E%3CradialGradient%20id='g2'%20cx='30%25'%20cy='92%25'%20r='65%25'%3E%3Cstop%20offset='0%25'%20stop-color='%231CB377'/%3E%3Cstop%20offset='55%25'%20stop-color='%2370CE50'%20stop-opacity='0.45'/%3E%3Cstop%20offset='100%25'%20stop-color='%233689E9'%20stop-opacity='0'/%3E%3C/radialGradient%3E%3ClinearGradient%20id='gb'%20x1='15%25'%20y1='10%25'%20x2='88%25'%20y2='85%25'%3E%3Cstop%20offset='0%25'%20stop-color='%23E94E58'/%3E%3Cstop%20offset='48%25'%20stop-color='%233689E9'/%3E%3Cstop%20offset='100%25'%20stop-color='%233587FF'/%3E%3C/linearGradient%3E%3C/defs%3E%3Ccircle%20cx='12'%20cy='8'%20r='5.5'%20fill='url(%23gb)'/%3E%3Ccircle%20cx='12'%20cy='8'%20r='5.5'%20fill='url(%23g2)'/%3E%3Ccircle%20cx='12'%20cy='8'%20r='5.5'%20fill='url(%23g1)'/%3E%3Cpath%20d='M13.498%2014.838A5.5%205.5%200%201%201%205.349%2010.181A7%207%200%200%200%2013.498%2014.838Z'%20fill='%23D97757'/%3E%3Cpath%20d='M18.651%2010.181A5.5%205.5%200%201%201%2013.172%2019.717A7%207%200%200%200%2014.969%2014.339A7%207%200%200%200%2018.651%2010.181Z'%20fill='%2310A37F'/%3E%3C/svg%3E";

    const MODEL_MENU_CONTAINER_SEL =
      '[role="menu"], [role="listbox"], [data-radix-menu-content], [data-select-popup], [data-radix-popper-content-wrapper]';
    const MODEL_ROW_ITEM_SEL = '[role="menuitemradio"], [role="menuitem"], [role="option"]';
    const ORCH_CONTENT_ANC_SEL =
      '[data-markdown-root], .monaco-editor, .monaco-diff-editor, .xterm, .pdf-sdk-root, [data-mention-menu]';
    const ORCH_HEAVY_ANC_SEL = `[data-testid="conversation-view"], ${ORCH_CONTENT_ANC_SEL}`;
    const DEFAULT_TRIGGER_ORCH_SPEC = {
      widthPx: 14,
      heightPx: 14,
      iconClass: 'shrink-0 object-contain select-none',
      hasDedicatedSlot: false,
      slotClass: '',
      marginRight: '',
      uncheckedLeadingCount: 0,
      stepsUpFromTitleToLca: 1,
      iconBranchIndex: 0
    };

    function triggerSupportsLeadingIcon(trig) {
      if (!trig || !trig.getAttribute) return false;
      const cls = trig.getAttribute('class') || '';
      return /\[&:has\(>\[data-icon\]:first-child\)\]/.test(cls);
    }
    const ORCH_HEAVY_DESC_SEL =
      '#root, #app, .monaco-workbench, .agy-home, [data-testid="conversation-view"], [id="antigravity.agentSidePanelInputBox"], [data-markdown-root], .monaco-editor, .monaco-diff-editor, .xterm, .pdf-sdk-root';
    const ORCH_APP_ROOT_ID_RE = /^(?:root|app|workbench)$/i;
    const KNOWN_PEER_MODEL_RE = /\b(Gemini|Claude|GPT)\b/i;
    const ORCH_TITLE_EXACT_RE = /^(?:Orchestrator|编排器)(?:\s*\([^)]+\))?$/i;
    const ORCH_SETTINGS_EXCLUDE_RE = /(?:Settings|设置)/i;

    let orchPortalObs = null;
    let orchSubtreeObs = null;
    let orchObservedRoots = new WeakSet();
    let orchShallowPortalSet = new WeakSet();
    let orchRafId = null;
    let cachedTriggerBrandSpec = null;
    const ORCH_SUBTREE_OBS_OPTS = {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['data-ag-model-key', 'aria-checked', 'data-state']
    };

    function isNodePreceding(a, b) {
      if (!a || !b || a === b) return false;
      if (typeof a.compareDocumentPosition === 'function') {
        return Boolean(a.compareDocumentPosition(b) & 4); // DOCUMENT_POSITION_FOLLOWING
      }
      return false;
    }

    function isBrokenRasterImg(el) {
      if (!el || el.nodeType !== 1 || !el.tagName || el.tagName.toUpperCase() !== 'IMG') return false;
      const src = (el.getAttribute('src') || '').trim();
      if (!src) return false;
      if (/\.svg(?:[?#]|$)/i.test(src) || /^data:image\/svg\+xml/i.test(src)) return false;
      return Boolean(el.complete && typeof el.naturalWidth === 'number' && el.naturalWidth === 0);
    }

    function isVisiblyHealthyNativeIcon(el) {
      if (!el || el.nodeType !== 1) return false;
      if (el.getAttribute('data-ag-orch-icon') === '1' || el.getAttribute('data-ag-orch-hidden-broken') === '1') {
        return false;
      }
      const tag = el.tagName.toUpperCase();
      if (tag === 'IMG') {
        const src = (el.getAttribute('src') || '').trim();
        if (!src) return false;
        if (isBrokenRasterImg(el)) {
          return false;
        }
        return true;
      }
      if (tag === 'SVG') {
        if (el.querySelector && !el.querySelector('path, circle, rect, polygon, polyline, line, ellipse, image, use')) {
          return false;
        }
        return true;
      }
      return false;
    }

    function hasValidOrchestratorModelKey(el) {
      if (!el || !el.getAttribute || el.getAttribute('data-ag-model-key') !== 'orchestrator') return false;
      const expected = el.getAttribute('data-ag-model-key-val');
      const curTxt = (el.textContent || '').trim();
      if (expected && curTxt !== expected) {
        if (el.removeAttribute) {
          el.removeAttribute('data-ag-model-key');
          el.removeAttribute('data-ag-model-key-val');
        }
        return false;
      }
      return Boolean(curTxt);
    }

    function findPrimaryTextElement(rowEl, matchFn) {
      if (!rowEl || rowEl.nodeType !== 1) return null;
      if (rowEl.querySelector) {
        const marked = rowEl.querySelector('[data-ag-model-key="orchestrator"]');
        if (marked && hasValidOrchestratorModelKey(marked) && matchFn((marked.textContent || '').trim(), marked)) {
          return marked;
        }
      }
      if (typeof document.createTreeWalker === 'function') {
        const w = document.createTreeWalker(rowEl, 4 /* NodeFilter.SHOW_TEXT */);
        while (w.nextNode()) {
          const tn = w.currentNode;
          const t = (tn.nodeValue || '').trim();
          if (!t) continue;
          const p = tn.parentElement || rowEl;
          if (matchFn(t, p)) return p;
        }
      }
      return null;
    }

    function findOrchestratorTitleEl(rowEl) {
      if (!rowEl || rowEl.nodeType !== 1) return null;
      const fullTxt = (rowEl.textContent || '').trim();
      if (!fullTxt || ORCH_SETTINGS_EXCLUDE_RE.test(fullTxt)) return null;
      return findPrimaryTextElement(rowEl, (t, el) => {
        if (hasValidOrchestratorModelKey(el)) return true;
        return ORCH_TITLE_EXACT_RE.test(t);
      });
    }

    function findPeerModelTitleEl(rowEl) {
      if (!rowEl || rowEl.nodeType !== 1) return null;
      if (findOrchestratorTitleEl(rowEl)) return null;
      return findPrimaryTextElement(rowEl, (t) => KNOWN_PEER_MODEL_RE.test(t));
    }

    function collectLeadingGraphics(rowEl, titleEl) {
      const list = [];
      if (!rowEl || !titleEl || !rowEl.querySelectorAll) return list;
      const candidates = rowEl.querySelectorAll('img, svg');
      for (let i = 0; i < candidates.length; i++) {
        const g = candidates[i];
        if (g.getAttribute('data-ag-orch-icon') === '1') continue;
        if (titleEl.contains(g) && g !== titleEl) {
          if (isNodePreceding(g, titleEl.firstChild || titleEl)) {
            list.push(g);
          }
          continue;
        }
        if (isNodePreceding(g, titleEl)) {
          list.push(g);
        }
      }
      return list;
    }

    function isRowChecked(rowEl) {
      if (!rowEl || !rowEl.getAttribute) return false;
      return (
        rowEl.getAttribute('aria-checked') === 'true' ||
        rowEl.getAttribute('aria-selected') === 'true' ||
        rowEl.getAttribute('data-state') === 'checked'
      );
    }

    function extractBrandIconSpecFromPeer(peerRow, peerTitleEl) {
      const graphics = collectLeadingGraphics(peerRow, peerTitleEl).filter(isVisiblyHealthyNativeIcon);
      if (graphics.length === 0) return null;
      // 紧邻模型标题左侧的图标即为品牌图标（若最左侧另有单选对勾 indicator，它排在 index 0，品牌图标排在末尾）
      const refIcon = graphics[graphics.length - 1];
      const uncheckedLeadingCount = !isRowChecked(peerRow) ? graphics.length : null;
      let widthPx = 0;
      let heightPx = 0;
      let cs = null;
      if (typeof window.getComputedStyle === 'function') {
        try {
          cs = window.getComputedStyle(refIcon);
          const cw = parseFloat((cs && cs.width) || '');
          const ch = parseFloat((cs && cs.height) || '');
          // getComputedStyle 不受弹出菜单入场动画 transform: scale(0.95) 影响，返回真实布局 CSS 像素
          if (cw >= 10 && cw <= 32) widthPx = Math.round(cw * 100) / 100;
          if (ch >= 10 && ch <= 32) heightPx = Math.round(ch * 100) / 100;
        } catch (e) {}
      }
      if (!widthPx || !heightPx) {
        const attrW = parseFloat(refIcon.getAttribute('width') || '');
        const attrH = parseFloat(refIcon.getAttribute('height') || '');
        if (!widthPx && attrW >= 10 && attrW <= 32) widthPx = attrW;
        if (!heightPx && attrH >= 10 && attrH <= 32) heightPx = attrH;
      }
      if ((!widthPx || !heightPx) && refIcon.style) {
        const sw = parseFloat(refIcon.style.width || '');
        const sh = parseFloat(refIcon.style.height || '');
        if (!widthPx && sw >= 10 && sw <= 32) widthPx = sw;
        if (!heightPx && sh >= 10 && sh <= 32) heightPx = sh;
      }
      const rawIconClass = (refIcon.getAttribute('class') || '').trim();
      const parentSlot = refIcon.parentElement;
      const hasDedicatedSlot = Boolean(
        parentSlot &&
          parentSlot !== peerRow &&
          !parentSlot.contains(peerTitleEl) &&
          parentSlot.children.length === 1 &&
          !(parentSlot.textContent || '').trim()
      );
      let marginRight = '';
      if (!hasDedicatedSlot && cs) {
        if (cs.marginInlineEnd && cs.marginInlineEnd !== '0px') {
          marginRight = cs.marginInlineEnd;
        } else if (cs.marginRight && cs.marginRight !== '0px') {
          marginRight = cs.marginRight;
        }
      }
      let stepsUpFromTitleToLca = 1;
      let iconBranchIndex = -1;
      {
        const iconAncestors = new Set();
        let a = refIcon;
        while (a) {
          iconAncestors.add(a);
          if (a === peerRow) break;
          a = a.parentElement;
        }
        let curT = peerTitleEl;
        let steps = 0;
        while (curT && !iconAncestors.has(curT)) {
          curT = curT.parentElement;
          steps++;
        }
        if (steps >= 1 && steps <= 6) {
          stepsUpFromTitleToLca = steps;
        }
        if (curT && iconAncestors.has(curT)) {
          let iconBranch = refIcon;
          while (iconBranch && iconBranch.parentElement && iconBranch.parentElement !== curT) {
            iconBranch = iconBranch.parentElement;
          }
          if (iconBranch && iconBranch.parentElement === curT && curT.children) {
            iconBranchIndex = Array.prototype.indexOf.call(curT.children, iconBranch);
          }
        }
      }
      return {
        widthPx: widthPx || (rawIconClass ? 0 : 16),
        heightPx: heightPx || (rawIconClass ? 0 : 16),
        iconClass: rawIconClass,
        hasDedicatedSlot,
        slotTag: hasDedicatedSlot ? parentSlot.tagName.toLowerCase() : 'span',
        slotClass: hasDedicatedSlot ? (parentSlot.getAttribute('class') || '').trim() : '',
        marginRight,
        uncheckedLeadingCount,
        stepsUpFromTitleToLca,
        iconBranchIndex
      };
    }

    function createOrchestratorIconImg(spec, fillExistingSlot = false) {
      const img = document.createElement('img');
      img.setAttribute('data-ag-orch-icon', '1');
      img.setAttribute('alt', '');
      img.setAttribute('aria-hidden', 'true');
      img.setAttribute('decoding', 'async');
      img.src = ORCHESTRATOR_ICON_DATA_URI;
      if (spec && spec.iconClass) {
        img.className = spec.iconClass;
      }
      if (spec && spec.widthPx > 0) {
        img.style.width = `${spec.widthPx}px`;
      } else if (fillExistingSlot) {
        img.style.width = '100%';
      } else if (!spec || !spec.iconClass) {
        img.style.width = '16px';
      }
      if (spec && spec.heightPx > 0) {
        img.style.height = `${spec.heightPx}px`;
      } else if (fillExistingSlot) {
        img.style.height = '100%';
      } else if (!spec || !spec.iconClass) {
        img.style.height = '16px';
      }
      img.style.flexShrink = '0';
      // 必须使用 block 而非 inline-block，彻底消除继承菜单 line-height 产生的行盒基线(strut)下沉 3px 偏移
      img.style.display = 'block';
      img.style.alignSelf = 'center';
      img.style.objectFit = 'contain';
      if (spec && !spec.hasDedicatedSlot && !fillExistingSlot && spec.marginRight) {
        img.style.marginInlineEnd = spec.marginRight;
      }
      return img;
    }

    function findDirectChildBranch(ancestor, target) {
      let cur = target;
      while (cur && cur.parentElement && cur.parentElement !== ancestor) {
        cur = cur.parentElement;
      }
      return cur && cur.parentElement === ancestor ? cur : null;
    }

    function findTitleRowFlexParent(rowEl, titleEl, peerSpec) {
      if (peerSpec && peerSpec.stepsUpFromTitleToLca >= 1) {
        let cur = titleEl;
        let steps = 0;
        while (cur && cur !== rowEl && cur.parentElement && steps < peerSpec.stepsUpFromTitleToLca - 1) {
          cur = cur.parentElement;
          steps++;
        }
        if (cur && cur !== rowEl && cur.parentElement) {
          const p = cur.parentElement;
          const pClass = (p.getAttribute && p.getAttribute('class')) || '';
          if (!/\bflex-col\b|\bgrid-rows\b/.test(pClass)) {
            return { container: p, beforeBranch: cur };
          }
        }
      }
      let cur = titleEl;
      while (cur && cur !== rowEl && cur.parentElement) {
        const p = cur.parentElement;
        // 如果父容器是竖排包裹了标题 + 副标题（如 flex-col）或内联基线文字组（items-baseline），继续向上找横排行容器
        const pClass = (p.getAttribute && p.getAttribute('class')) || '';
        const isInnerTextWrap = /\bflex-col\b|\bgrid-rows\b|\bitems-baseline\b/.test(pClass);
        if (!isInnerTextWrap) {
          return { container: p, beforeBranch: cur };
        }
        cur = p;
      }
      const branch = findDirectChildBranch(rowEl, titleEl);
      return { container: rowEl, beforeBranch: branch };
    }

    function readIconBoxPx(el) {
      let w = 0;
      let h = 0;
      if (!el || el.nodeType !== 1) return { w, h };
      if (typeof window.getComputedStyle === 'function') {
        try {
          const cs = window.getComputedStyle(el);
          const cw = parseFloat((cs && cs.width) || '');
          const ch = parseFloat((cs && cs.height) || '');
          if (Number.isFinite(cw) && cw > 0) w = Math.round(cw * 100) / 100;
          if (Number.isFinite(ch) && ch > 0) h = Math.round(ch * 100) / 100;
        } catch (e) {}
      }
      if ((!w || !h) && el.style) {
        const sw = parseFloat(el.style.width || '');
        const sh = parseFloat(el.style.height || '');
        if (!w && Number.isFinite(sw) && sw > 0) w = sw;
        if (!h && Number.isFinite(sh) && sh > 0) h = sh;
      }
      if (!w || !h) {
        const cls = (el.getAttribute && el.getAttribute('class')) || '';
        const mw = cls.match(/(?:^|\s)w-(\d+(?:\.\d+)?|\[\d+(?:\.\d+)?px\])(?:\s|$)/);
        const mh = cls.match(/(?:^|\s)h-(\d+(?:\.\d+)?|\[\d+(?:\.\d+)?px\])(?:\s|$)/);
        const parseTw = (m) => {
          if (!m) return 0;
          if (m[1].startsWith('[')) return parseFloat(m[1].slice(1));
          return parseFloat(m[1]) * 4;
        };
        if (!w && mw) w = parseTw(mw);
        if (!h && mh) h = parseTw(mh);
      }
      return { w, h };
    }

    function isNativeIconPlaceholderSlot(prevSib, container, peerSpec, uncheckedPeer) {
      if (!prevSib || prevSib.nodeType !== 1 || !peerSpec) return false;
      const tag = prevSib.tagName ? prevSib.tagName.toUpperCase() : '';
      if (tag !== 'SPAN' && tag !== 'DIV' && tag !== 'I') return false;
      if (prevSib.children && prevSib.children.length > 0) return false;
      if ((prevSib.textContent || '').trim()) return false;
      // 绝不把单选/多选状态指示器槽（含 data-state / indicator / check / radio 语义）误当成品牌图标空占位
      if (
        prevSib.hasAttribute &&
        (prevSib.hasAttribute('data-state') ||
          prevSib.hasAttribute('aria-checked') ||
          prevSib.hasAttribute('aria-selected'))
      ) {
        return false;
      }
      const prevClass = (prevSib.getAttribute && prevSib.getAttribute('class')) || '';
      const prevTestId = (prevSib.getAttribute && prevSib.getAttribute('data-testid')) || '';
      if (/\b(?:indicator|check|checkmark|radio)\b/i.test(prevClass + ' ' + prevTestId)) {
        return false;
      }
      // 槽位索引对齐校验：前驱空节点必须与兄弟模型行品牌图标在 LCA 中处于相同子索引（杜绝误塞进品牌图标之前的 radio 对勾槽）
      const prevIndex = container && container.children ? Array.prototype.indexOf.call(container.children, prevSib) : -1;
      if (peerSpec.iconBranchIndex >= 0 && prevIndex >= 0 && prevIndex !== peerSpec.iconBranchIndex) {
        return false;
      }
      if (
        uncheckedPeer &&
        prevSib === container.firstElementChild &&
        uncheckedPeer.firstElementChild &&
        uncheckedPeer.firstElementChild.children.length === 0 &&
        !(uncheckedPeer.firstElementChild.textContent || '').trim()
      ) {
        return false;
      }
      // 情况 1：兄弟模型行本身有专用图标包裹槽 -> 类名一致即可复用
      if (peerSpec.hasDedicatedSlot) {
        return !peerSpec.slotClass || prevClass.trim() === peerSpec.slotClass;
      }
      // 情况 2：兄弟模型行直接裸放 <img>/<svg>（如 Antigravity 2.43.1 `model-selector-icon`），
      // 编排器行则用等尺寸空 <span>（如 `<span class="inline-block shrink-0" style="width:14px;height:14px">`）占位对齐文字
      const box = readIconBoxPx(prevSib);
      if (box.w < 10 || box.w > 32 || box.h < 10 || box.h > 32) return false;
      if (Math.abs(box.w - box.h) > 4) return false;
      const targetW = peerSpec.widthPx > 0 ? peerSpec.widthPx : 16;
      const targetH = peerSpec.heightPx > 0 ? peerSpec.heightPx : 16;
      return Math.abs(box.w - targetW) <= 4 && Math.abs(box.h - targetH) <= 4;
    }

    function ensureOrchestratorIconOnRow(orchRow, orchTitleEl, peerSpec, uncheckedPeer) {
      if (!orchRow || !orchTitleEl) return;
      if (orchRow.querySelector && orchRow.querySelector('[data-ag-orch-icon="1"]')) return;

      const allLeading = collectLeadingGraphics(orchRow, orchTitleEl);
      const healthyLeading = allLeading.filter(isVisiblyHealthyNativeIcon);
      const brokenImgs = allLeading.filter(isBrokenRasterImg);

      // 计算该行若自带单选选中勾时应占用的非品牌前缀图标数（通常未选中 0 个、选中且带左侧 radio check 时 1 个）
      let expectedCheckIcons = 0;
      if (isRowChecked(orchRow) && peerSpec && peerSpec.uncheckedLeadingCount === 1) {
        // 未选中兄弟行有 1 个图形（即品牌图标，说明未选中无 check svg）；
        // 检查当前菜单是否有选中兄弟行拥有 2 个图形，若是则左侧多出的 1 个是选中对勾
        if (healthyLeading.length >= 2) {
          return; // 既有对勾又有原生品牌图标 -> 自动退让
        }
        if (healthyLeading.length === 1) {
          const g0 = healthyLeading[0];
          const p0 = g0.parentElement;
          const looksLikeCheckIndicator = Boolean(
            (p0 && p0.hasAttribute && (p0.hasAttribute('data-state') || /indicator/i.test(p0.className || ''))) ||
              (g0.tagName.toUpperCase() === 'SVG' &&
                !g0.querySelector('circle, image, linearGradient, radialGradient') &&
                g0.querySelectorAll('path, polyline').length === 1)
          );
          if (!looksLikeCheckIndicator) {
            return; // 这 1 个图标本身就是原生品牌图标 -> 自动退让
          }
          expectedCheckIcons = 1;
        }
      } else if (healthyLeading.length > expectedCheckIcons) {
        return; // 原生已渲染正常可见的品牌图标 -> 自动退让
      }

      const iconImg = createOrchestratorIconImg(peerSpec);
      const wantsLeadingDataIcon = triggerSupportsLeadingIcon(orchRow);

      // 形态 B：存在加载失败的 0 宽高原生 <img>，原位隐藏并替换
      if (brokenImgs.length > 0) {
        const broken = brokenImgs[brokenImgs.length - 1];
        if (!iconImg.className && broken.className) {
          iconImg.className = broken.className;
        }
        if (broken.hasAttribute && broken.hasAttribute('data-icon')) {
          iconImg.setAttribute('data-icon', broken.getAttribute('data-icon') || '');
        }
        broken.setAttribute('data-ag-orch-hidden-broken', '1');
        broken.style.display = 'none';
        if (broken.parentNode) {
          broken.parentNode.insertBefore(iconImg, broken.nextSibling);
          return;
        }
      }

      const { container, beforeBranch } = findTitleRowFlexParent(orchRow, orchTitleEl, peerSpec);
      if (!container) return;

      // 形态 A：复用原生品牌图标空占位槽（支持专用包裹槽，以及 Antigravity 2.43.1 原生 14x14 空占位 <span>，同时防误塞 radio 对勾槽）
      const prevSib = beforeBranch ? beforeBranch.previousElementSibling : null;
      if (isNativeIconPlaceholderSlot(prevSib, container, peerSpec, uncheckedPeer)) {
        const slotImg = createOrchestratorIconImg(peerSpec, true);
        slotImg.style.margin = 'auto';
        if (prevSib.style && !prevSib.style.display) {
          prevSib.setAttribute('data-ag-orch-filled-slot', '1');
          prevSib.style.display = 'inline-flex';
          prevSib.style.alignItems = 'center';
          prevSib.style.justifyContent = 'center';
        }
        prevSib.appendChild(slotImg);
        return;
      }

      // 形态 C：原生直接省略了品牌图标节点，按兄弟模型行规格复刻槽位或直接前置插入
      if (peerSpec && peerSpec.hasDedicatedSlot) {
        const slot = document.createElement(peerSpec.slotTag || 'span');
        slot.setAttribute('data-ag-orch-icon-slot', '1');
        slot.setAttribute('aria-hidden', 'true');
        if (wantsLeadingDataIcon && container === orchRow) {
          slot.setAttribute('data-icon', '');
        }
        if (peerSpec.slotClass) {
          slot.className = peerSpec.slotClass;
        } else {
          slot.style.display = 'inline-flex';
          slot.style.alignItems = 'center';
          slot.style.justifyContent = 'center';
          slot.style.flexShrink = '0';
        }
        slot.appendChild(iconImg);
        container.insertBefore(slot, beforeBranch || container.firstChild);
      } else {
        if (wantsLeadingDataIcon && container === orchRow) {
          iconImg.setAttribute('data-icon', '');
        }
        if (!peerSpec || (!peerSpec.slotClass && !peerSpec.iconClass && !peerSpec.marginRight)) {
          iconImg.style.marginInlineEnd = '6px';
        }
        container.insertBefore(iconImg, beforeBranch || container.firstChild);
      }
    }

    function syncModelMenuContainer(menuEl) {
      if (!menuEl || menuEl.nodeType !== 1 || !menuEl.isConnected || !menuEl.querySelectorAll) return;
      if (menuEl.querySelector('[data-testid="conversation-view"]')) return;

      let rows = Array.from(menuEl.querySelectorAll(MODEL_ROW_ITEM_SEL));
      if (rows.length === 0) {
        rows = Array.from(menuEl.querySelectorAll('button'));
      }
      if (rows.length === 0) return;

      let peerSpec = null;
      let uncheckedPeerRow = null;
      const orchEntries = [];

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const orchTitle = findOrchestratorTitleEl(r);
        if (orchTitle) {
          orchEntries.push({ row: r, titleEl: orchTitle });
          continue;
        }
        const peerTitle = findPeerModelTitleEl(r);
        if (peerTitle) {
          const spec = extractBrandIconSpecFromPeer(r, peerTitle);
          if (spec) {
            if (!isRowChecked(r)) {
              peerSpec = spec;
              uncheckedPeerRow = r;
            } else if (!peerSpec) {
              peerSpec = spec;
            }
          }
        }
      }

      if (orchEntries.length === 0) return;
      const isConfirmedModelMenu = Boolean(
        peerSpec ||
          (menuEl.matches && menuEl.matches('[data-testid*="model-selector"], [data-testid*="orchestrator"]')) ||
          menuEl.querySelector('[data-testid*="model-selector"], [data-testid*="orchestrator"]')
      );
      if (!isConfirmedModelMenu) return;

      for (let i = 0; i < orchEntries.length; i++) {
        ensureOrchestratorIconOnRow(orchEntries[i].row, orchEntries[i].titleEl, peerSpec, uncheckedPeerRow);
      }
    }

    function syncModelSelectorTriggers() {
      if (!document.body || !document.body.querySelectorAll) return;
      const triggers = document.body.querySelectorAll('[data-testid="model-selector-trigger"]');
      for (let i = 0; i < triggers.length; i++) {
        const trig = triggers[i];
        const orchTitle = findOrchestratorTitleEl(trig);
        if (!orchTitle) {
          // 当前选中的是其他模型（如 Gemini / Claude）：顺手采样宿主是否在胶囊左侧展示品牌图标，并清理旧的 Orchestrator 补齐图标
          const staleSlot = trig.querySelector('[data-ag-orch-icon-slot="1"]');
          if (staleSlot) staleSlot.remove();
          const staleImg = trig.querySelector('[data-ag-orch-icon="1"]');
          if (staleImg) staleImg.remove();
          const peerTitle = findPeerModelTitleEl(trig);
          if (peerTitle) {
            const spec = extractBrandIconSpecFromPeer(trig, peerTitle);
            if (spec) cachedTriggerBrandSpec = spec;
          }
          continue;
        }
        // 当前胶囊选中的是 Orchestrator：若宿主胶囊对其他模型本来有左侧品牌图标（或胶囊内有裂图），则同步补齐
        const leading = collectLeadingGraphics(trig, orchTitle);
        const hasBroken = leading.some(isBrokenRasterImg);
        const triggerSpec = cachedTriggerBrandSpec || (triggerSupportsLeadingIcon(trig) ? DEFAULT_TRIGGER_ORCH_SPEC : null);
        if (triggerSpec || hasBroken) {
          ensureOrchestratorIconOnRow(trig, orchTitle, triggerSpec, null);
        }
      }
    }

    function isAppShellRootForOrch(el) {
      if (!el || el.nodeType !== 1) return false;
      const id = (el.getAttribute && el.getAttribute('id')) || '';
      if (id && ORCH_APP_ROOT_ID_RE.test(id)) return true;
      if (el.classList && el.classList.contains('monaco-workbench')) return true;
      if (el.tagName === 'MAIN') return true;
      return false;
    }

    function isEligibleModelMenuSurface(el) {
      if (!el || el.nodeType !== 1 || el === document.body || el === document.documentElement) return false;
      if (isAppShellRootForOrch(el)) return false;
      if (el.closest && el.closest(ORCH_HEAVY_ANC_SEL)) return false;
      if (el.querySelector && el.querySelector(ORCH_HEAVY_DESC_SEL)) return false;
      return true;
    }

    function observeMenuRootForOrchIcon(el) {
      if (!el || el.nodeType !== 1 || !el.isConnected) return;
      if (!isEligibleModelMenuSurface(el)) return;
      if (orchSubtreeObs && !orchObservedRoots.has(el)) {
        orchObservedRoots.add(el);
        try {
          orchSubtreeObs.observe(el, ORCH_SUBTREE_OBS_OPTS);
        } catch (e) {}
      }
      syncModelMenuContainer(el);
    }

    function inspectPortalNodeForOrchIcon(n) {
      if (!n || n.nodeType !== 1 || !n.isConnected || isAppShellRootForOrch(n)) return;
      if (n.closest && n.closest(ORCH_HEAVY_ANC_SEL)) return;
      if (n.matches && n.matches(MODEL_MENU_CONTAINER_SEL) && isEligibleModelMenuSurface(n)) {
        observeMenuRootForOrchIcon(n);
        return;
      }
      if (
        n.parentElement === document.body &&
        n.tagName !== 'SCRIPT' &&
        n.tagName !== 'STYLE' &&
        n.tagName !== 'LINK' &&
        !(n.querySelector && n.querySelector(ORCH_HEAVY_DESC_SEL)) &&
        orchPortalObs &&
        !orchShallowPortalSet.has(n)
      ) {
        orchShallowPortalSet.add(n);
        try {
          orchPortalObs.observe(n, { childList: true, subtree: false });
        } catch (e) {}
      }
      if (n.querySelectorAll) {
        const subMenus = n.querySelectorAll(MODEL_MENU_CONTAINER_SEL) || [];
        for (let k = 0; k < subMenus.length; k++) {
          observeMenuRootForOrchIcon(subMenus[k]);
        }
      }
    }

    function scanAllModelSurfacesForOrchIcon() {
      if (!document.body || typeof document.body.querySelectorAll !== 'function') return;
      syncModelSelectorTriggers();
      const menus = document.body.querySelectorAll(MODEL_MENU_CONTAINER_SEL) || [];
      for (let i = 0; i < menus.length; i++) {
        observeMenuRootForOrchIcon(menus[i]);
      }
      const triggers = document.body.querySelectorAll('[data-testid="model-selector-trigger"]') || [];
      for (let i = 0; i < triggers.length; i++) {
        const trig = triggers[i];
        if (trig.closest && trig.closest(ORCH_CONTENT_ANC_SEL)) continue;
        if (orchSubtreeObs && !orchObservedRoots.has(trig)) {
          orchObservedRoots.add(trig);
          try {
            orchSubtreeObs.observe(trig, ORCH_SUBTREE_OBS_OPTS);
          } catch (e) {}
        }
      }
    }

    function scheduleOrchIconScan() {
      if (orchRafId !== null) return;
      const sched = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn) => setTimeout(fn, 16);
      orchRafId = sched(() => {
        orchRafId = null;
        scanAllModelSurfacesForOrchIcon();
      });
    }

    function teardownOrchestratorIconGuard() {
      if (orchRafId !== null) {
        try {
          if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(orchRafId);
          else clearTimeout(orchRafId);
        } catch (e) {}
        orchRafId = null;
      }
      if (orchPortalObs) {
        try {
          orchPortalObs.disconnect();
        } catch (e) {}
        orchPortalObs = null;
      }
      if (orchSubtreeObs) {
        try {
          orchSubtreeObs.disconnect();
        } catch (e) {}
        orchSubtreeObs = null;
      }
      orchObservedRoots = new WeakSet();
      orchShallowPortalSet = new WeakSet();
      try {
        document.removeEventListener('pointerdown', scheduleOrchIconScan, true);
        document.removeEventListener('click', scheduleOrchIconScan, true);
        if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
          window.removeEventListener('popstate', scheduleOrchIconScan);
        }
      } catch (e) {}
      if (document.body && document.body.querySelectorAll) {
        document.body.querySelectorAll('[data-ag-orch-icon-slot="1"]').forEach((el) => el.remove());
        document.body.querySelectorAll('[data-ag-orch-icon="1"]').forEach((el) => el.remove());
        document.body.querySelectorAll('[data-ag-orch-filled-slot="1"]').forEach((el) => {
          el.removeAttribute('data-ag-orch-filled-slot');
          el.style.removeProperty('display');
          el.style.removeProperty('align-items');
          el.style.removeProperty('justify-content');
        });
        document.body.querySelectorAll('[data-ag-orch-hidden-broken="1"]').forEach((el) => {
          el.removeAttribute('data-ag-orch-hidden-broken');
          el.style.removeProperty('display');
        });
      }
    }

    function startOrchestratorIconGuard() {
      if (!document.body || typeof MutationObserver === 'undefined') return;
      if (!orchSubtreeObs) {
        orchSubtreeObs = new MutationObserver(() => {
          scheduleOrchIconScan();
        });
      }
      if (!orchPortalObs) {
        orchPortalObs = new MutationObserver((mutations) => {
          for (let i = 0; i < mutations.length; i++) {
            const m = mutations[i];
            if (m.type !== 'childList' || !m.addedNodes) continue;
            for (let j = 0; j < m.addedNodes.length; j++) {
              const n = m.addedNodes[j];
              if (n && n.nodeType === 1) {
                inspectPortalNodeForOrchIcon(n);
              }
            }
          }
        });
        try {
          orchPortalObs.observe(document.body, { childList: true, subtree: false });
        } catch (e) {}
      }
      try {
        document.addEventListener('pointerdown', scheduleOrchIconScan, true);
        document.addEventListener('click', scheduleOrchIconScan, true);
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
          window.addEventListener('popstate', scheduleOrchIconScan);
        }
      } catch (e) {}
      scanAllModelSurfacesForOrchIcon();
    }

    window.__ag_orch_icon_cleanup = teardownOrchestratorIconGuard;
    window.__ag_sync_orchestrator_icons = scanAllModelSurfacesForOrchIcon;
    if (Array.isArray(window.__ag_cleanup_fns)) {
      window.__ag_cleanup_fns.push(teardownOrchestratorIconGuard);
    }

    if (document.body) {
      startOrchestratorIconGuard();
    } else if (typeof window.addEventListener === 'function') {
      window.addEventListener('DOMContentLoaded', startOrchestratorIconGuard, { once: true });
    }
  }


  // ============================================================================
  // 2.2 CJK / 数字区间 / 路径约数单波浪号 ~ 误渲染为 <del> 删除线的零 VDOM 破坏保护（Issue #90）
  //   - 严禁调用 replaceChild / removeChild 摘除 React 托管的 <del> 节点，避免流式输出期间
  //     React Fiber Reconciler 抛出 NotFoundError: removeChild 导致会话气泡白屏崩溃。
  //   - 仅通过 data-ag-tilde-restored="1" 属性配合 CSS ::before/::after 原位还原视觉 '~'，
  //     并在原生 copy 事件与右键降级复制时在离屏克隆片段中按真实文本叶子边界精准补回 '~'（零真实 DOM 写入）。
  //   - 启发式采用「左右双接缝独立成立（leftSeam && rightSeam）+ 单值更正豁免」，杜绝单侧邻接误杀合法 ~~删除线~~。
  //   - 全局 tildeTreeObs 仅在 addedNodes 实际包含 <del> 时调度；局部 tildeParentObs 严格限制在叶子排版块并做局部重扫。
  // ============================================================================
  {
    const TILDE_RESTORED_ATTR = 'data-ag-tilde-restored';
    const tildeFixOn = ENABLED && MODULES.cjkTildeFix !== false && MODULES.tildeStrikeGuard !== false;

    const clearAllRestoredTildeAttrs = () => {
      try {
        const list = document.querySelectorAll('del[' + TILDE_RESTORED_ATTR + ']');
        for (let i = 0; i < list.length; i++) {
          list[i].removeAttribute(TILDE_RESTORED_ATTR);
        }
      } catch (e) {}
    };

    window.__ag_serialize_selection_range = null;

    if (!tildeFixOn) {
      clearAllRestoredTildeAttrs();
    } else if (typeof document.getElementsByTagName === 'function') {
      const MD_CONTAINER_SEL =
        '[data-markdown-root], .prose, .markdown, [data-testid="user-message-content"], .agy-user-bubble, .msg-body';
      const EXCLUDE_DEL_ANCESTOR_SEL =
        'code, pre, kbd, samp, textarea, input, [contenteditable="true"], .monaco-editor, .monaco-diff-editor, .xterm, .diff-viewer, [data-testid*="diff"]';
      // 仅匹配真正的行内排版叶子块（不含宽泛的 div/section/article/main，防止局部观察器扩大到整个会话列表）
      const LEAF_BLOCK_SEL = 'p, li, td, th, dt, dd, h1, h2, h3, h4, h5, h6, blockquote, pre';
      const IGNORE_MUTATION_ANCESTOR_SEL =
        '.surface-composer-card, #ag-live-metrics-pill, .ag-live-metrics-pill, [data-ag-metrics-pill], #ag-live-metrics-tooltip, .monaco-editor, .monaco-diff-editor, .xterm';
      const BLOCK_TAG_IN_COPY_SEL =
        'p, div, li, ul, ol, pre, blockquote, table, tr, br, h1, h2, h3, h4, h5, h6, hr, section, article';
      const SEMANTIC_COPY_CONTEXT_SEL = 'li, pre, blockquote, h1, h2, h3, h4, h5, h6';

      // 双侧接缝（Seam）正则定义：被 singleTilde 误吞的 <del> 必然吃掉了左右各一个原本用作区间/约数/路径/语气的单 '~'
      const RE_NUM_END =
        /(?:\d(?:[%％‰℃℉°]|[kKmMgGtTbBpP][bB]?|ms|px|em|rem|vh|vw|pt|[smhdwySMHDWY]|[万亿千百十]|[秒分时天日周月年岁代期步层轮次条项个位名组套篇章节页行字元角块折倍成度级版号点])?|[A-Za-z]\d+|:\d{2})$/;
      const RE_NUM_START = /^(?:[¥￥$€£+\-±vVqQhHpP第]?\d)/;

      // 中文数词/星期序列：排除 "统一/唯一/万一/逐一/之一" 等以 "一" 结尾的非数词固定词
      const RE_CJK_END =
        /(?:(?:周|星期)[一二三四五六日天末]|[一二三四五六七八九十零〇两百千万]+|第[一二三四五六七八九十零〇两百千万]+[章节层级周期步条项]?)$/;
      const RE_CJK_FIXED_NON_NUM_END = /(?:统一|唯一|万一|逐一|之一|不一|专一|如一|单一|划一)$/;
      const RE_CJK_START =
        /^(?:(?:周|星期)[一二三四五六日天末]|[一二三四五六七八九十零〇两百千万]+(?:$|[^\u4e00-\u9fff]|[层级章节周期步条项个组号点成倍折楼栋室])|第[一二三四五六七八九十零〇两百千万])/;

      const RE_ALPHA_END = /(?:^|[^A-Za-z0-9_])[A-Za-z]$/;
      const RE_ALPHA_START = /^[A-Za-z](?:[^A-Za-z0-9_]|$)/;

      const RE_APPROX_END = /(?:[约近超逾]|大概|大约|将近|至少|至多)$/;
      const RE_TOKEN_GAP_LEFT = /(?:^|[\s(（\[【:：,，;；])$/;
      const RE_TOKEN_GAP_RIGHT = /[\s(（\[【:：,，;；]$/;
      const RE_TOKEN_HEAD = /^(?:\d|\/|\.\/)/;
      const RE_MODAL_END = /[呀啦呢哦喔嘛哇噢哈嘿嗯呗哒滴捏吖]$/;

      // 单一短值更正豁免（如 "从 1~~2~~3"、"原价1~~¥199~~¥99" 中 <del> 仅含单个数字/价格/版本号/星期，不含区间分隔词；保留 "1~2/3~4" 等双区间）
      const RE_SINGLE_SHORT_VALUE_TOKEN =
        /^(?:[¥￥$€£+\-±vVqQhHpP]?\d+(?:\.\d+)*(?:[%％‰℃℉°]|[A-Za-z]{1,4}|[元角块万亿千百十个件条项次倍折层版号])?|(?:周|星期)[一二三四五六日天末])$/;

      const liveDelTags = document.getElementsByTagName('del');
      const evalCache = typeof WeakMap === 'function' ? new WeakMap() : null;
      const observedParents = typeof WeakSet === 'function' ? new WeakSet() : null;
      const dirtyScopes = new Set();
      let pendingFullScan = false;
      let isSerializingCopy = false;
      let scanTimer = 0;
      let tailTimer = 0;
      let tildeTreeObs = null;
      let tildeParentObs = null;

      const resolveInlineBoundaryRoot = (del) => {
        const leafBlock = del.closest && del.closest(LEAF_BLOCK_SEL);
        if (leafBlock) {
          const mdRoot = del.closest(MD_CONTAINER_SEL);
          if (!mdRoot || mdRoot.contains(leafBlock)) {
            return leafBlock;
          }
        }
        return del.parentElement;
      };

      const collectInlineEdgeText = (node, fromStart, limit) => {
        if (!node || limit <= 0) return '';
        if (node.nodeType === 3) {
          const val = node.nodeValue || '';
          if (!val) return '';
          return fromStart ? val.slice(0, limit) : val.slice(-limit);
        }
        if (node.nodeType !== 1) return '';
        const tag = node.tagName;
        if (tag === 'BR' || tag === 'HR' || tag === 'IMG' || tag === 'SCRIPT' || tag === 'STYLE') {
          return '\n';
        }
        if (tag === 'DIV' || (node.matches && node.matches(LEAF_BLOCK_SEL))) {
          return '\n';
        }
        let acc = '';
        if (fromStart) {
          for (let c = node.firstChild; c && acc.length < limit; c = c.nextSibling) {
            const part = collectInlineEdgeText(c, true, limit - acc.length);
            const nlIdx = part.indexOf('\n');
            if (nlIdx >= 0) {
              acc += part.slice(0, nlIdx);
              break;
            }
            acc += part;
          }
        } else {
          for (let c = node.lastChild; c && acc.length < limit; c = c.previousSibling) {
            const part = collectInlineEdgeText(c, false, limit - acc.length);
            const nlIdx = part.lastIndexOf('\n');
            if (nlIdx >= 0) {
              acc = part.slice(nlIdx + 1) + acc;
              break;
            }
            acc = part + acc;
          }
        }
        return acc;
      };

      const getAdjacentInlineSlice = (del, dir, maxChars) => {
        const blockRoot = resolveInlineBoundaryRoot(del);
        if (!blockRoot) return '';
        const isPrev = dir === 'prev';
        let acc = '';
        let cur = del;
        while (cur && cur !== blockRoot && acc.length < maxChars) {
          let sib = isPrev ? cur.previousSibling : cur.nextSibling;
          while (sib && acc.length < maxChars) {
            if (sib.nodeType === 1) {
              const tag = sib.tagName;
              if (tag === 'BR' || tag === 'HR' || tag === 'DIV' || (sib.matches && sib.matches(LEAF_BLOCK_SEL))) {
                return acc;
              }
            }
            const needed = maxChars - acc.length;
            const part = collectInlineEdgeText(sib, !isPrev, needed);
            if (isPrev) {
              const nlIdx = part.lastIndexOf('\n');
              if (nlIdx >= 0) {
                return part.slice(nlIdx + 1) + acc;
              }
              acc = part + acc;
            } else {
              const nlIdx = part.indexOf('\n');
              if (nlIdx >= 0) {
                return acc + part.slice(0, nlIdx);
              }
              acc += part;
            }
            sib = isPrev ? sib.previousSibling : sib.nextSibling;
          }
          cur = cur.parentElement;
        }
        return acc;
      };

      const extractLongestTextLeafSample = (root) => {
        let best = '';
        const walk = (n) => {
          if (!n) return;
          if (n.nodeType === 3) {
            const t = (n.nodeValue || '').trim();
            if (t.length > best.length) best = t;
            return;
          }
          if (n.nodeType === 1) {
            for (let c = n.firstChild; c; c = c.nextSibling) walk(c);
          }
        };
        walk(root);
        return best.slice(0, 24);
      };

      const stripMarkdownCodeSpans = (md) =>
        md.replace(/```[\s\S]*?```/g, '').replace(/~~~[\s\S]*?~~~/g, '').replace(/`[^`\n]+`/g, '');

      const inspectHastNodeDelimiter = (hastNode) => {
        if (!hastNode || typeof hastNode !== 'object') return null;
        if (hastNode.tagName !== 'del' && hastNode.type !== 'delete') return null;
        const sOff = hastNode.position && hastNode.position.start && hastNode.position.start.offset;
        const eOff = hastNode.position && hastNode.position.end && hastNode.position.end.offset;
        if (typeof sOff !== 'number' || typeof eOff !== 'number' || eOff <= sOff) return null;
        const kids = hastNode.children;
        if (Array.isArray(kids) && kids.length > 0) {
          const c0Start = kids[0] && kids[0].position && kids[0].position.start && kids[0].position.start.offset;
          if (typeof c0Start === 'number' && c0Start > sOff) {
            const openWidth = c0Start - sOff;
            if (openWidth === 1) return true;
            if (openWidth >= 2) return false;
          }
        }
        return null;
      };

      const checkReactFiberSingleTilde = (del, text) => {
        try {
          const ownKeys = Object.keys(del);
          let fiber = null;
          for (let i = 0; i < ownKeys.length; i++) {
            const k = ownKeys[i];
            if (k.startsWith('__reactProps$')) {
              const p = del[k];
              if (p && p.node) {
                const verdict = inspectHastNodeDelimiter(p.node);
                if (verdict !== null) return verdict;
              }
            } else if (k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')) {
              fiber = del[k];
            }
          }
          if (!fiber) return null;

          const anchorSample = extractLongestTextLeafSample(del) || text.trim().slice(0, 16);
          if (!anchorSample) return null;

          let cur = fiber;
          for (let depth = 0; cur && depth < 14; depth++, cur = cur.return) {
            const mp = cur.memoizedProps;
            if (!mp || typeof mp !== 'object') continue;
            if (depth <= 4 && mp.node) {
              const verdict = inspectHastNodeDelimiter(mp.node);
              if (verdict !== null) return verdict;
            }
            const rawCandidates = [mp.children, mp.content, mp.markdown, mp.source, mp.text, mp.value];
            for (let j = 0; j < rawCandidates.length; j++) {
              const cand = rawCandidates[j];
              if (typeof cand !== 'string' || cand.length < text.length + 2 || cand.length > 250000) continue;
              // 强制验证该候选源码确实归属当前包含此 <del> 的消息，防止误读外层无关标题/摘要属性
              if (!cand.includes(anchorSample)) continue;

              const proseOnly = stripMarkdownCodeSpans(cand);
              if (!proseOnly.includes('~')) continue;
              if (/<\s*del\b/i.test(proseOnly)) return null;

              if (!proseOnly.includes('~~')) {
                return true;
              }
              const strippedDouble = proseOnly.replace(/~{2,}/g, '');
              const firstTilde = strippedDouble.indexOf('~');
              if (firstTilde < 0 || strippedDouble.indexOf('~', firstTilde + 1) < 0) {
                return false;
              }
              const hasDoubleExact = proseOnly.includes('~~' + text + '~~');
              const withoutDoubleSpans = proseOnly.replace(/~~[\s\S]*?~~/g, '');
              const hasSingleExact = withoutDoubleSpans.includes('~' + text + '~');
              if (hasSingleExact && !hasDoubleExact) return true;
              if (hasDoubleExact && !hasSingleExact) return false;
              return null;
            }
          }
        } catch (e) {}
        return null;
      };

      const classifyLeftSeam = (prev, text) => {
        if (RE_NUM_END.test(prev) && RE_NUM_START.test(text)) return 'num';
        if (RE_CJK_END.test(prev) && !RE_CJK_FIXED_NON_NUM_END.test(prev) && RE_CJK_START.test(text)) return 'cjk';
        if (RE_ALPHA_END.test(prev) && RE_ALPHA_START.test(text)) return 'alpha';
        if (RE_APPROX_END.test(prev) && /^\d/.test(text)) return 'approx';
        if (RE_TOKEN_GAP_LEFT.test(prev) && RE_TOKEN_HEAD.test(text)) return 'tokenhead';
        if (RE_MODAL_END.test(prev)) return 'modal';
        return null;
      };

      const classifyRightSeam = (text, next) => {
        if (RE_NUM_END.test(text) && RE_NUM_START.test(next)) return 'num';
        if (RE_CJK_END.test(text) && !RE_CJK_FIXED_NON_NUM_END.test(text) && RE_CJK_START.test(next)) return 'cjk';
        if (RE_ALPHA_END.test(text) && RE_ALPHA_START.test(next)) return 'alpha';
        if (RE_APPROX_END.test(text) && /^\d/.test(next)) return 'approx';
        if (RE_TOKEN_GAP_RIGHT.test(text) && RE_TOKEN_HEAD.test(next)) return 'tokenhead';
        if (RE_MODAL_END.test(text) && (next === '' || /^[\s，、；。！？：,;.!?）)\]】”’"']/.test(next))) {
          return 'modal';
        }
        return null;
      };

      const shouldRestoreSingleTilde = (del, prevSlice, text, nextSlice) => {
        const fiberVerdict = checkReactFiberSingleTilde(del, text);
        if (fiberVerdict !== null) return fiberVerdict;

        const leftKind = classifyLeftSeam(prevSlice, text);
        if (!leftKind) return false;
        const rightKind = classifyRightSeam(text, nextSlice);
        if (!rightKind) return false;

        // 豁免单一短值更正（如 "共1~~3~~5个"、"改为周一~~周二~~周三"），此类 <del> 内无跨区间分隔文本
        if (RE_SINGLE_SHORT_VALUE_TOKEN.test(text.trim())) {
          return false;
        }

        return true;
      };

      const observeParentBlockForStreaming = (del) => {
        if (!tildeParentObs || !observedParents) return;
        const hostBlock = resolveInlineBoundaryRoot(del);
        if (!hostBlock || observedParents.has(hostBlock)) return;
        observedParents.add(hostBlock);
        try {
          tildeParentObs.observe(hostBlock, {
            childList: true,
            characterData: true,
            subtree: true
          });
        } catch (e) {}
      };

      const evaluateSingleDelElement = (del) => {
        if (!del || del.nodeType !== 1) return;
        if (
          isPdfSubtree(del) ||
          !del.closest ||
          !del.closest(MD_CONTAINER_SEL) ||
          del.closest(EXCLUDE_DEL_ANCESTOR_SEL)
        ) {
          if (del.hasAttribute(TILDE_RESTORED_ATTR)) {
            del.removeAttribute(TILDE_RESTORED_ATTR);
          }
          return;
        }

        observeParentBlockForStreaming(del);

        const text = del.textContent || '';
        if (!text) {
          if (del.hasAttribute(TILDE_RESTORED_ATTR)) {
            del.removeAttribute(TILDE_RESTORED_ATTR);
          }
          return;
        }

        const prevSlice = getAdjacentInlineSlice(del, 'prev', 10);
        const nextSlice = getAdjacentInlineSlice(del, 'next', 10);
        const sig =
          prevSlice +
          '\u0000' +
          text.length +
          ':' +
          text.slice(0, 12) +
          ':' +
          text.slice(-12) +
          '\u0000' +
          nextSlice;

        let restore = false;
        const cached = evalCache ? evalCache.get(del) : null;
        if (cached && cached.sig === sig) {
          restore = cached.restore;
        } else {
          restore = shouldRestoreSingleTilde(del, prevSlice, text, nextSlice);
          if (evalCache) {
            evalCache.set(del, { sig, restore });
          }
        }

        if (restore) {
          if (del.getAttribute(TILDE_RESTORED_ATTR) !== '1') {
            del.setAttribute(TILDE_RESTORED_ATTR, '1');
          }
        } else if (del.hasAttribute(TILDE_RESTORED_ATTR)) {
          del.removeAttribute(TILDE_RESTORED_ATTR);
        }
      };

      const scanAllCandidateDels = () => {
        if (isSerializingCopy || !tildeFixOn) return;
        const count = liveDelTags.length;
        for (let i = 0; i < count; i++) {
          evaluateSingleDelElement(liveDelTags[i]);
        }
      };

      const flushScheduledScans = () => {
        if (isSerializingCopy || !tildeFixOn) {
          dirtyScopes.clear();
          pendingFullScan = false;
          return;
        }
        if (pendingFullScan || dirtyScopes.size > 16) {
          dirtyScopes.clear();
          pendingFullScan = false;
          scanAllCandidateDels();
          return;
        }
        const scopes = Array.from(dirtyScopes);
        dirtyScopes.clear();
        for (let i = 0; i < scopes.length; i++) {
          const sc = scopes[i];
          if (!sc || sc.nodeType !== 1) continue;
          if (sc.tagName === 'DEL') {
            evaluateSingleDelElement(sc);
            continue;
          }
          const localDels = sc.getElementsByTagName ? sc.getElementsByTagName('del') : [];
          for (let j = 0; j < localDels.length; j++) {
            evaluateSingleDelElement(localDels[j]);
          }
        }
      };

      const scheduleTildeScan = (scopeEl, withTailSettle) => {
        if (isSerializingCopy || !tildeFixOn) return;
        if (scopeEl && scopeEl.nodeType === 1) {
          dirtyScopes.add(scopeEl);
        } else {
          pendingFullScan = true;
        }
        if (!scanTimer) {
          scanTimer = setTimeout(() => {
            scanTimer = 0;
            flushScheduledScans();
          }, 60);
        }
        if (withTailSettle) {
          if (tailTimer) clearTimeout(tailTimer);
          tailTimer = setTimeout(() => {
            tailTimer = 0;
            scanAllCandidateDels();
          }, 320);
        }
      };

      // 查找 <del> 内部首个与末个文本叶子边界，兼容 Chromium 鼠标拖选整行时 Range 端点落在 (#text, 0) / (#text, len) 的行为
      const findFirstTextLeaf = (root) => {
        for (let c = root.firstChild; c; c = c.nextSibling) {
          if (c.nodeType === 3 && (c.nodeValue || '').length > 0) return c;
          if (c.nodeType === 1) {
            const hit = findFirstTextLeaf(c);
            if (hit) return hit;
          }
        }
        return null;
      };

      const findLastTextLeaf = (root) => {
        for (let c = root.lastChild; c; c = c.previousSibling) {
          if (c.nodeType === 3 && (c.nodeValue || '').length > 0) return c;
          if (c.nodeType === 1) {
            const hit = findLastTextLeaf(c);
            if (hit) return hit;
          }
        }
        return null;
      };

      const sanitizeCopiedFragmentHtml = (container, commonAncestor) => {
        const cleanClone = container.cloneNode(true);
        const els = cleanClone.querySelectorAll ? cleanClone.querySelectorAll('*') : [];
        for (let i = 0; i < els.length; i++) {
          const el = els[i];
          el.removeAttribute('class');
          el.removeAttribute('style');
          if (el.attributes) {
            const toRemove = [];
            for (let j = 0; j < el.attributes.length; j++) {
              const an = el.attributes[j].name;
              if (an.startsWith('data-')) toRemove.push(an);
            }
            for (let j = 0; j < toRemove.length; j++) el.removeAttribute(toRemove[j]);
          }
        }
        let html = cleanClone.innerHTML;
        const ancEl =
          commonAncestor && commonAncestor.nodeType === 1
            ? commonAncestor
            : commonAncestor
              ? commonAncestor.parentElement
              : null;
        const ctxBlock = ancEl && ancEl.closest ? ancEl.closest(SEMANTIC_COPY_CONTEXT_SEL) : null;
        if (ctxBlock) {
          const tag = ctxBlock.tagName.toLowerCase();
          if (tag === 'li') {
            const listParent = ctxBlock.parentElement;
            const listTag = listParent && listParent.tagName === 'OL' ? 'ol' : 'ul';
            html = `<${listTag}><li>${html}</li></${listTag}>`;
          } else if (tag === 'pre') {
            html = `<pre><code>${html}</code></pre>`;
          } else {
            html = `<${tag}>${html}</${tag}>`;
          }
        }
        return html;
      };

      // 选区与剪贴板无损补回 '~'（按文档序一一映射，0 真实 DOM 属性写入）
      const buildRestoredSelectionPayload = (range) => {
        if (!range || range.collapsed || !tildeFixOn) return null;
        const restoredDels = document.querySelectorAll('del[' + TILDE_RESTORED_ATTR + '="1"]');
        if (!restoredDels || restoredDels.length === 0) return null;

        const touchedModes = [];
        for (let i = 0; i < restoredDels.length; i++) {
          const d = restoredDels[i];
          try {
            if (typeof range.intersectsNode === 'function' && !range.intersectsNode(d)) continue;
            const firstLeaf = findFirstTextLeaf(d);
            const lastLeaf = findLastTextLeaf(d);
            const innerRange = document.createRange();
            if (firstLeaf && lastLeaf) {
              innerRange.setStart(firstLeaf, 0);
              innerRange.setEnd(lastLeaf, (lastLeaf.nodeValue || '').length);
            } else {
              innerRange.selectNodeContents(d);
            }
            // W3C Range: END_TO_START 比较 this.start vs src.end；START_TO_END 比较 this.end vs src.start
            // 严格排除仅在边界点零宽度相贴但未选入任何内部字符的相邻选区
            if (
              range.compareBoundaryPoints(Range.END_TO_START, innerRange) >= 0 ||
              range.compareBoundaryPoints(Range.START_TO_END, innerRange) <= 0
            ) {
              continue;
            }
            const hasLeft = range.compareBoundaryPoints(Range.START_TO_START, innerRange) <= 0;
            const hasRight = range.compareBoundaryPoints(Range.END_TO_END, innerRange) >= 0;
            touchedModes.push(hasLeft && hasRight ? 'both' : hasLeft ? 'left' : hasRight ? 'right' : 'none');
          } catch (e) {}
        }
        if (touchedModes.length === 0) return null;

        isSerializingCopy = true;
        let offscreenHost = null;
        try {
          const frag = range.cloneContents();
          const wrap = document.createElement('div');
          wrap.appendChild(frag);
          const clonedDels = wrap.querySelectorAll('del[' + TILDE_RESTORED_ATTR + '="1"]');
          if (!clonedDels || clonedDels.length === 0) {
            return null;
          }

          for (let i = 0; i < clonedDels.length; i++) {
            const cd = clonedDels[i];
            const parent = cd.parentNode;
            if (!parent) continue;
            const sides = i < touchedModes.length ? touchedModes[i] : 'both';
            const rep = document.createDocumentFragment();
            if (sides === 'both' || sides === 'left') {
              rep.appendChild(document.createTextNode('~'));
            }
            while (cd.firstChild) {
              rep.appendChild(cd.firstChild);
            }
            if (sides === 'both' || sides === 'right') {
              rep.appendChild(document.createTextNode('~'));
            }
            parent.replaceChild(rep, cd);
          }

          const html = sanitizeCopiedFragmentHtml(wrap, range.commonAncestorContainer);
          let plain = '';
          if (!wrap.querySelector(BLOCK_TAG_IN_COPY_SEL)) {
            plain = wrap.textContent || '';
          } else if (document.body) {
            offscreenHost = document.createElement('div');
            offscreenHost.setAttribute('aria-hidden', 'true');
            offscreenHost.setAttribute('data-ag-no-i18n', '1');
            offscreenHost.style.cssText =
              'position:fixed !important;left:-99999px !important;top:0 !important;opacity:0 !important;pointer-events:none !important;white-space:normal !important;';
            offscreenHost.appendChild(wrap);
            document.body.appendChild(offscreenHost);
            plain = typeof offscreenHost.innerText === 'string' ? offscreenHost.innerText : offscreenHost.textContent || '';
          } else {
            plain = wrap.textContent || '';
          }
          return { plain, html };
        } catch (e) {
          return null;
        } finally {
          if (offscreenHost && offscreenHost.parentNode) {
            try {
              offscreenHost.parentNode.removeChild(offscreenHost);
            } catch (err) {}
          }
          isSerializingCopy = false;
        }
      };

      window.__ag_serialize_selection_range = (range, fallbackText) => {
        const res = buildRestoredSelectionPayload(range);
        return res && typeof res.plain === 'string' ? res.plain : fallbackText;
      };

      const onDocumentCopy = (e) => {
        try {
          if (isSerializingCopy || !tildeFixOn || !e || !e.clipboardData) return;
          const t = e.target;
          if (
            t &&
            t.nodeType === 1 &&
            (t.tagName === 'INPUT' ||
              t.tagName === 'TEXTAREA' ||
              (t.closest && t.closest('[contenteditable="true"], .monaco-editor, .xterm')))
          ) {
            return;
          }
          const sel = window.getSelection ? window.getSelection() : null;
          if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
          const payload = buildRestoredSelectionPayload(sel.getRangeAt(0));
          if (!payload) return;
          e.clipboardData.setData('text/plain', payload.plain);
          if (payload.html) {
            e.clipboardData.setData('text/html', payload.html);
          }
          e.preventDefault();
          if (typeof e.stopImmediatePropagation === 'function') {
            e.stopImmediatePropagation();
          }
        } catch (err) {}
      };

      document.addEventListener('copy', onDocumentCopy, true);

      if (typeof MutationObserver === 'function') {
        tildeParentObs = new MutationObserver((mutations) => {
          if (isSerializingCopy) return;
          for (let i = 0; i < mutations.length; i++) {
            const mt = mutations[i].target;
            const el = mt && mt.nodeType === 1 ? mt : mt ? mt.parentElement : null;
            const scope = (el && el.closest && el.closest(LEAF_BLOCK_SEL)) || el;
            if (scope) {
              scheduleTildeScan(scope, false);
            }
          }
        });

        tildeTreeObs = new MutationObserver((mutations) => {
          if (isSerializingCopy) return;
          for (let i = 0; i < mutations.length; i++) {
            const m = mutations[i];
            const added = m.addedNodes;
            if (!added || added.length === 0) continue;
            const mt = m.target;
            if (mt && mt.nodeType === 1) {
              if (
                mt.id === 'ag-live-metrics-pill' ||
                isPdfSubtree(mt) ||
                (mt.closest && mt.closest(IGNORE_MUTATION_ANCESTOR_SEL))
              ) {
                continue;
              }
            }
            for (let j = 0; j < added.length; j++) {
              const n = added[j];
              if (!n || n.nodeType !== 1) continue;
              if (n.tagName === 'DEL') {
                scheduleTildeScan(resolveInlineBoundaryRoot(n) || n, true);
              } else if (typeof n.getElementsByTagName === 'function' && n.getElementsByTagName('del').length > 0) {
                scheduleTildeScan(n, true);
              }
            }
          }
        });

        const startObserving = () => {
          const root = document.body || document.documentElement;
          if (!root || !tildeTreeObs) return;
          try {
            tildeTreeObs.observe(root, { childList: true, subtree: true });
          } catch (e) {}
          if (liveDelTags.length > 0) {
            scanAllCandidateDels();
          }
        };

        if (document.body) {
          startObserving();
        } else {
          window.addEventListener('DOMContentLoaded', startObserving, { once: true });
        }
      } else if (liveDelTags.length > 0) {
        scanAllCandidateDels();
      }

      window.__ag_scan_cjk_tildes_fn = scanAllCandidateDels;

      window.__ag_cleanup_fns.push(() => {
        if (scanTimer) {
          clearTimeout(scanTimer);
          scanTimer = 0;
        }
        if (tailTimer) {
          clearTimeout(tailTimer);
          tailTimer = 0;
        }
        dirtyScopes.clear();
        pendingFullScan = false;
        if (tildeTreeObs) {
          try {
            tildeTreeObs.disconnect();
          } catch (e) {}
          tildeTreeObs = null;
        }
        if (tildeParentObs) {
          try {
            tildeParentObs.disconnect();
          } catch (e) {}
          tildeParentObs = null;
        }
        document.removeEventListener('copy', onDocumentCopy, true);
        window.__ag_serialize_selection_range = null;
        window.__ag_scan_cjk_tildes_fn = null;
      });
    }
  }

  // ============================================================================
  // 3. 专属色彩预设状态联动（v6.2.0 驱动 `01-theme-bridge.js` SSoT 动态令牌注入）
  // ============================================================================
  const PRESETS = {
    NATIVE: 'native',
    MORANDI: 'morandi',
    ABSOLUTELY: 'absolutely',
    MEADOW: 'meadow',
    HIGH_CONTRAST: 'high-contrast',
    CLAUDE_PUREWHITE: 'claude-desktop-purewhite',
    VINTAGE_DEEP: 'vintage-deep',
    LEGACY_WARM_WHITE: 'chuanban-warm-white',
    LEGACY_OFFICIAL: 'claude-desktop-official',
    LEGACY_CHUANBAN: 'absoulutely-chuanban'
  };

  const DARK_PRESETS = {
    ONYX: 'onyx',
    CLAUDE_WARM: 'claude-warm',
    FOREST_NIGHT: 'forest-night'
  };

  // Keep legacy host `theme-preset-light/dark` sanitizer strictly scoped to built-in legacy v5.x IDs
  // so user theme IDs (which may share an id/label with an official `/theme` plugin in `[A]` Base Mode) are never swallowed (`Opus D7`).
  const ALL_CUSTOM_PRESET_NAMES = new Set(Object.values(PRESETS));
  const CUSTOM_DARK_PRESET_NAMES = new Set([DARK_PRESETS.CLAUDE_WARM, DARK_PRESETS.FOREST_NIGHT]);
  window.__ag_custom_light_preset_set = ALL_CUSTOM_PRESET_NAMES;
  window.__ag_custom_dark_preset_set = CUSTOM_DARK_PRESET_NAMES;

  function isKnownDarkPreset(val) {
    if (
      val === DARK_PRESETS.CLAUDE_WARM ||
      val === DARK_PRESETS.ONYX ||
      val === DARK_PRESETS.FOREST_NIGHT
    ) {
      return true;
    }
    return Boolean(val && typeof findRegisteredChuanbanThemeEntry === 'function' && findRegisteredChuanbanThemeEntry(val, 'dark'));
  }

  function resolveNormalizedLightPreset(rawVal) {
    const s = String(rawVal || '').trim().toLowerCase();
    if (s === PRESETS.NATIVE || s === 'stock' || s === 'original' || s === '原版配色') {
      return PRESETS.NATIVE;
    }
    const hit =
      typeof findRegisteredChuanbanThemeEntry === 'function'
        ? findRegisteredChuanbanThemeEntry(s, 'light')
        : resolveChuanbanThemeEntry(s, 'light');
    if (hit) {
      return hit.x_chuanban?.legacyPresetId || hit.id;
    }
    return PRESETS.MORANDI;
  }

  function resolveNormalizedDarkPreset(rawVal) {
    const s = String(rawVal || '').trim().toLowerCase();
    const hit =
      typeof findRegisteredChuanbanThemeEntry === 'function'
        ? findRegisteredChuanbanThemeEntry(s, 'dark')
        : resolveChuanbanThemeEntry(s, 'dark');
    if (hit) {
      return hit.x_chuanban?.legacyPresetId || hit.id;
    }
    return DARK_PRESETS.ONYX;
  }

  if (!window.__ag_last_non_native_light) {
    try {
      const savedNonNative = Storage.prototype.getItem.call(localStorage, 'theme-last-non-native-light');
      if (savedNonNative) {
        const normSaved = resolveNormalizedLightPreset(savedNonNative);
        if (normSaved !== PRESETS.NATIVE) {
          window.__ag_last_non_native_light = normSaved;
        }
      }
    } catch (e) {}
  }

  const hasPendingLightPersist =
    !!window.__ag_persist_preset_timer ||
    !!(window.__ag_pending_persist_map && window.__ag_pending_persist_map.light !== undefined);
  const hasPendingDarkPersist =
    !!window.__ag_persist_preset_timer ||
    !!(window.__ag_pending_persist_map && window.__ag_pending_persist_map.dark !== undefined);

  const effectiveBootLightPreset = resolveNormalizedLightPreset(
    IS_SWARM_PLUGIN_FRAME && window.__ag_host_light_preset ? window.__ag_host_light_preset : DEFAULT_PRESET
  );
  if (effectiveBootLightPreset !== PRESETS.NATIVE && !window.__ag_last_non_native_light) {
    window.__ag_last_non_native_light = effectiveBootLightPreset;
  }
  if (!hasPendingLightPersist && effectiveBootLightPreset && window.__ag_last_boot_preset !== effectiveBootLightPreset) {
    window.__ag_last_boot_preset = effectiveBootLightPreset;
    window.__ag_runtime_light_preset = effectiveBootLightPreset;
    try {
      Storage.prototype.setItem.call(localStorage, 'theme-color-flavor', effectiveBootLightPreset);
    } catch (e) {}
  }

  const effectiveBootDarkPreset = resolveNormalizedDarkPreset(
    IS_SWARM_PLUGIN_FRAME && isKnownDarkPreset(window.__ag_host_dark_preset)
      ? window.__ag_host_dark_preset
      : DEFAULT_DARK_PRESET
  );
  if (!hasPendingDarkPersist && effectiveBootDarkPreset && window.__ag_last_boot_dark_preset !== effectiveBootDarkPreset) {
    window.__ag_last_boot_dark_preset = effectiveBootDarkPreset;
    window.__ag_runtime_dark_preset = effectiveBootDarkPreset;
    try {
      Storage.prototype.setItem.call(localStorage, 'theme-dark-flavor', effectiveBootDarkPreset);
    } catch (e) {}
  }

  let lastSyncedHostMode = null;
  const darkColorSchemeMql =
    typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  const SIDECAR_THEME_VAR_KEYS = [
    '--background',
    '--foreground',
    '--card',
    '--card-border',
    '--border',
    '--muted',
    '--muted-foreground',
    '--secondary',
    '--secondary-foreground',
    '--primary',
    '--primary-foreground',
    '--success',
    '--warning',
    '--error',
    '--editor-font-family',
    '--font-family'
  ];

  function buildSidecarThemeMessage(targetMode, activeThemeName) {
    const targetEl = document.body || document.documentElement;
    const cs = targetEl && typeof getComputedStyle === 'function' ? getComputedStyle(targetEl) : null;
    const rootCs =
      document.documentElement && typeof getComputedStyle === 'function'
        ? getComputedStyle(document.documentElement)
        : null;
    const cssVariables = {};
    if (cs && typeof cs.getPropertyValue === 'function') {
      for (let i = 0; i < SIDECAR_THEME_VAR_KEYS.length; i++) {
        const k = SIDECAR_THEME_VAR_KEYS[i];
        const val = (cs.getPropertyValue(k) || (rootCs && rootCs.getPropertyValue(k)) || '').trim();
        if (val && !val.includes('var(')) {
          cssVariables[k] = val;
        }
      }
    }
    if (!cssVariables['--background']) {
      const resolvedBg = resolveCssColorToHex6('--background', targetEl, '');
      if (resolvedBg) cssVariables['--background'] = resolvedBg;
    }

    // Use private message type `ag-sidecar-theme` with official `payload` envelope so
    // official Sidecar SDK `/preload.js` (which expects `event.data.payload.cssVariables`
    // strictly on `theme-change`) ignores it cleanly with zero uncaught TypeErrors and zero
    // interference to Amark or other third-party Sidecars.
    return {
      type: 'ag-sidecar-theme',
      payload: {
        themeType: targetMode,
        theme: activeThemeName || (targetMode === 'dark' ? 'Default Dark' : 'Default Light'),
        cssVariables
      },
      chuanbanSync: true
    };
  }

  function broadcastThemeToSidecarFrames(targetMode, activeThemeName, syncSig) {
    if (IS_SWARM_PLUGIN_FRAME || typeof document.querySelectorAll !== 'function') return;
    try {
      const rawFrames = document.querySelectorAll('iframe[data-testid="sidecar-iframe"], iframe[src^="plugin://"]');
      if (!rawFrames || rawFrames.length === 0) return;
      const frames = [];
      for (let i = 0; i < rawFrames.length; i++) {
        const fr = rawFrames[i];
        const src = String((fr && fr.getAttribute && fr.getAttribute('src')) || (fr && fr.src) || '');
        if (/^plugin:\/\/swarm--/i.test(src)) continue;
        if (fr && fr.contentWindow && typeof fr.contentWindow.postMessage === 'function') {
          frames.push(fr);
        }
      }
      if (frames.length === 0) return;

      const message = buildSidecarThemeMessage(targetMode, activeThemeName);
      for (let i = 0; i < frames.length; i++) {
        const fr = frames[i];
        try {
          fr.contentWindow.postMessage(message, '*');
          if (syncSig) fr.__ag_sidecar_theme_sig = syncSig;
          if (!fr.__ag_sidecar_load_hooked && typeof fr.addEventListener === 'function') {
            fr.__ag_sidecar_load_hooked = true;
            fr.addEventListener('load', () => {
              if (typeof window.__ag_broadcast_sidecar_theme_fn === 'function') {
                window.__ag_broadcast_sidecar_theme_fn();
              }
            });
          }
        } catch (e) {}
      }
    } catch (e) {}
  }

  // Handshake responder for late-mounted / reopened Sidecar panels (e.g. Token Analytics opened after host boot)
  if (!IS_SWARM_PLUGIN_FRAME && typeof window.addEventListener === 'function') {
    if (window.__ag_sidecar_req_handler && typeof window.removeEventListener === 'function') {
      try {
        window.removeEventListener('message', window.__ag_sidecar_req_handler);
      } catch (e) {}
    }
    window.__ag_sidecar_req_handler = (ev) => {
      try {
        const msg = ev && ev.data;
        if (!msg || typeof msg !== 'object' || msg.type !== 'ag-sidecar-theme-request') return;
        const srcWin = ev.source;
        if (!srcWin || typeof srcWin.postMessage !== 'function') return;
        const curDark = document.documentElement.getAttribute('data-ag-theme-mode') === 'dark';
        const curMode = curDark ? 'dark' : 'light';
        const curPreset = document.documentElement.getAttribute('data-ag-preset') || '';
        const curDarkPreset = document.documentElement.getAttribute('data-ag-dark-preset') || '';
        const st = window.__ag_v620_bridge_state;
        const tName =
          curPreset === PRESETS.NATIVE
            ? curDark
              ? 'Default Dark'
              : 'Default Light'
            : (st && st.themeId) || (curDark ? curDarkPreset : curPreset);
        srcWin.postMessage(buildSidecarThemeMessage(curMode, tName), '*');
      } catch (e) {}
    };
    window.addEventListener('message', window.__ag_sidecar_req_handler);
  }

  function syncChuanbanPreset() {
    try {
      const storedLight = Storage.prototype.getItem.call(localStorage, 'theme-preset-light');
      if (ALL_CUSTOM_PRESET_NAMES.has(storedLight)) {
        try {
          Storage.prototype.setItem.call(localStorage, 'theme-preset-light', 'Default Light');
        } catch (e) {}
      }
      const storedDark = Storage.prototype.getItem.call(localStorage, 'theme-preset-dark');
      if (CUSTOM_DARK_PRESET_NAMES.has(storedDark) || ALL_CUSTOM_PRESET_NAMES.has(storedDark)) {
        try {
          Storage.prototype.setItem.call(localStorage, 'theme-preset-dark', 'Default Dark');
        } catch (e) {}
      }

      const liveHostLightPreset =
        IS_SWARM_PLUGIN_FRAME && window.__ag_host_light_preset ? window.__ag_host_light_preset : null;
      const flavor =
        liveHostLightPreset ||
        window.__ag_runtime_light_preset ||
        Storage.prototype.getItem.call(localStorage, 'theme-color-flavor') ||
        DEFAULT_PRESET ||
        PRESETS.MORANDI;

      const targetPreset = resolveNormalizedLightPreset(flavor);

      const prevPreset = document.documentElement.getAttribute('data-ag-preset');
      const lightPresetChanged = prevPreset !== targetPreset;
      if (lightPresetChanged) {
        document.documentElement.setAttribute('data-ag-preset', targetPreset);
      }
      if (targetPreset !== PRESETS.NATIVE) {
        if (window.__ag_last_non_native_light !== targetPreset) {
          window.__ag_last_non_native_light = targetPreset;
          try {
            Storage.prototype.setItem.call(localStorage, 'theme-last-non-native-light', targetPreset);
          } catch (e) {}
        }
      }

      let storedDarkFlavor = null;
      try {
        storedDarkFlavor = Storage.prototype.getItem.call(localStorage, 'theme-dark-flavor');
      } catch (e) {}
      const liveHostDarkPreset =
        IS_SWARM_PLUGIN_FRAME && isKnownDarkPreset(window.__ag_host_dark_preset)
          ? window.__ag_host_dark_preset
          : null;
      const targetDarkPreset = resolveNormalizedDarkPreset(
        liveHostDarkPreset || window.__ag_runtime_dark_preset || storedDarkFlavor || DEFAULT_DARK_PRESET
      );
      const prevDarkPreset = document.documentElement.getAttribute('data-ag-dark-preset');
      if (prevDarkPreset !== targetDarkPreset) {
        document.documentElement.setAttribute('data-ag-dark-preset', targetDarkPreset);
      }

      const htmlEl = document.documentElement;
      const bodyEl = document.body;
      const htmlDataTheme = htmlEl ? htmlEl.getAttribute('data-theme') : null;
      const hostThemeMode = boot.hostThemeMode || null;
      const systemPrefersDark = !!(darkColorSchemeMql && darkColorSchemeMql.matches);
      let isDark = false;
      if (IS_SWARM_PLUGIN_FRAME) {
        const liveParentMode =
          window.__ag_host_theme_mode === 'dark' || window.__ag_host_theme_mode === 'light'
            ? window.__ag_host_theme_mode
            : null;
        const inlineHostBg = htmlEl ? (htmlEl.style.getPropertyValue('--background') || '').trim() : '';
        const hostLum = computeColorLuminance(inlineHostBg);
        if (liveParentMode) {
          isDark = liveParentMode === 'dark';
        } else if (hostThemeMode === 'dark') {
          isDark = true;
        } else if (hostThemeMode === 'light') {
          isDark = false;
        } else if (hostThemeMode === 'inherit') {
          isDark = systemPrefersDark;
        } else if (hostLum !== null) {
          isDark = hostLum < 0.5;
        } else if (htmlDataTheme === 'dark') {
          isDark = true;
        } else {
          isDark = systemPrefersDark;
        }
        const swarmMode = isDark ? 'dark' : 'light';
        if (htmlEl && htmlEl.getAttribute('data-theme') !== swarmMode) {
          if (window.__ag_swarm_orig_data_theme === undefined) {
            window.__ag_swarm_orig_data_theme = htmlEl.hasAttribute('data-theme')
              ? htmlEl.getAttribute('data-theme')
              : null;
          }
          htmlEl.setAttribute('data-theme', swarmMode);
        }
        if (htmlEl && htmlEl.style.colorScheme !== swarmMode) {
          htmlEl.style.colorScheme = swarmMode;
          window.__ag_swarm_owned_cs = true;
        }
        if (htmlEl && targetPreset === PRESETS.NATIVE) {
          const curInlineBg = (htmlEl.style.getPropertyValue('--background') || '').trim().toUpperCase();
          const curInlineFont = (htmlEl.style.getPropertyValue('--editor-font-family') || '').trim();
          const hasPatchInlineVars =
            CHUANBAN_KNOWN_PATCH_BG_HEXES.has(curInlineBg) || /Anthropic Mono/i.test(curInlineFont);
          const curInlineBgLum = curInlineBg ? computeColorLuminance(curInlineBg) : null;
          const needWriteNativeDark =
            isDark &&
            (hasPatchInlineVars ||
              !curInlineBg ||
              (curInlineBgLum !== null && curInlineBgLum >= 0.5));
          const needClearForNativeLight =
            !isDark &&
            (hasPatchInlineVars ||
              window.__ag_swarm_wrote_native_dark_vars === true ||
              (curInlineBgLum !== null && curInlineBgLum < 0.5));
          if (needWriteNativeDark || needClearForNativeLight) {
            const propsToClear = [];
            for (let i = 0; i < htmlEl.style.length; i++) {
              const prop = htmlEl.style[i];
              if (prop && prop.startsWith('--')) propsToClear.push(prop);
            }
            for (let i = 0; i < propsToClear.length; i++) {
              htmlEl.style.removeProperty(propsToClear[i]);
            }
            if (needWriteNativeDark) {
              const nativeDarkVars = {
                '--background': '#131313',
                '--foreground': '#FAFAFA',
                '--content': '#131313',
                '--card': '#1C1C1E',
                '--sidebar': '#18181A',
                '--border': 'rgba(255, 255, 255, 0.12)',
                '--card-border': 'rgba(255, 255, 255, 0.12)',
                '--secondary': 'rgba(255, 255, 255, 0.08)',
                '--secondary-foreground': '#E4E4E7',
                '--muted': 'rgba(255, 255, 255, 0.06)',
                '--muted-foreground': '#A1A1AA',
                '--primary': '#2F71E3',
                '--primary-foreground': '#FFFFFF',
                '--accent': '#2F71E3',
                '--vscode-editor-background': '#131313',
                '--vscode-foreground': '#FAFAFA'
              };
              for (const [k, v] of Object.entries(nativeDarkVars)) {
                htmlEl.style.setProperty(k, v);
              }
              window.__ag_swarm_wrote_native_dark_vars = true;
            } else {
              window.__ag_swarm_wrote_native_dark_vars = false;
            }
          }
        }
      } else {
        const bodyExplicitDark = !!(
          htmlDataTheme === 'dark' ||
          (bodyEl &&
            (bodyEl.classList.contains('dark') ||
              bodyEl.classList.contains('theme-dark') ||
              bodyEl.classList.contains('dark-theme')))
        );
        const bodyExplicitLight = !!(
          htmlDataTheme === 'light' ||
          (bodyEl &&
            (bodyEl.classList.contains('theme-light') ||
              bodyEl.classList.contains('light-theme') ||
              bodyEl.classList.contains('light')))
        );
        let storedThemeMode = null;
        try {
          storedThemeMode = Storage.prototype.getItem.call(localStorage, 'theme-mode');
        } catch (e) {}
        const hasColorSchemeDark = !!(htmlEl && htmlEl.style.colorScheme === 'dark');
        const hasColorSchemeLight = !!(htmlEl && htmlEl.style.colorScheme === 'light');
        const bodyHydrated = !!(
          bodyEl && (bodyEl.hasAttribute('data-agy-theme') || bodyEl.hasAttribute('data-newux-theme'))
        );
        if (bodyExplicitDark) {
          isDark = true;
        } else if (bodyExplicitLight) {
          isDark = false;
        } else if (hasColorSchemeDark) {
          isDark = true;
        } else if (hasColorSchemeLight) {
          isDark = false;
        } else if (bodyHydrated) {
          isDark = false;
        } else if (hostThemeMode === 'dark') {
          isDark = true;
        } else if (hostThemeMode === 'light') {
          isDark = false;
        } else if (hostThemeMode === 'inherit') {
          isDark = systemPrefersDark;
        } else if (storedThemeMode === 'dark') {
          isDark = true;
        } else if (storedThemeMode === 'light') {
          isDark = false;
        } else {
          isDark = systemPrefersDark;
        }
      }

      const targetMode = isDark ? 'dark' : 'light';
      const prevMode = document.documentElement.getAttribute('data-ag-theme-mode');
      const darkPresetChanged = prevDarkPreset !== targetDarkPreset;
      if (prevMode !== targetMode || prevPreset !== targetPreset || darkPresetChanged) {
        document.documentElement.setAttribute('data-ag-theme-mode', targetMode);
      }

      // v6.2.0 Core Injection: Atomically apply SSoT 18-seed + 18-syntax tokens & wallpaper
      applyChuanbanThemeBridge({
        isNative: targetPreset === PRESETS.NATIVE,
        isDark,
        lightPreset: targetPreset,
        darkPreset: targetDarkPreset
      });

      syncThemeStyleSheetEnabled(targetPreset === PRESETS.NATIVE);
      window.__ag_resolved_theme_mode = targetMode;
      dedupFallbackGoogleFontsLink();

      if (IS_SWARM_PLUGIN_FRAME && document.documentElement) {
        const swarmThemeSig = `${targetMode}|${targetPreset}|${targetDarkPreset}`;
        if (window.__ag_last_swarm_theme_sig !== swarmThemeSig) {
          window.__ag_last_swarm_theme_sig = swarmThemeSig;
          const nextRev = (window.__ag_swarm_theme_rev || 0) + 1;
          window.__ag_swarm_theme_rev = nextRev;
          document.documentElement.style.setProperty('--ag-swarm-theme-rev', String(nextRev));
        }
      }
      if (!IS_SWARM_PLUGIN_FRAME && lastSyncedHostMode !== targetMode) {
        lastSyncedHostMode = targetMode;
        if (typeof window.__agSyncHostThemeMode === 'function') {
          try {
            window.__agSyncHostThemeMode(targetMode);
          } catch (e) {}
        }
      }

      if (!IS_SWARM_PLUGIN_FRAME) {
        const bridgeSt = window.__ag_v620_bridge_state;
        const activeThemeName =
          targetPreset === PRESETS.NATIVE
            ? isDark
              ? 'Default Dark'
              : 'Default Light'
            : (bridgeSt && bridgeSt.themeId) || (isDark ? targetDarkPreset : targetPreset);
        const sidecarSig = `${targetMode}|${targetPreset}|${targetDarkPreset}|${(bridgeSt && bridgeSt.mode) || 'native'}|${(bridgeSt && bridgeSt.contrast) || 1}|${window.__ag_style_rev || 0}`;
        window.__ag_broadcast_sidecar_theme_fn = () => {
          const curDark = document.documentElement.getAttribute('data-ag-theme-mode') === 'dark';
          const curMode = curDark ? 'dark' : 'light';
          const curPreset = document.documentElement.getAttribute('data-ag-preset') || targetPreset;
          const curDarkPreset = document.documentElement.getAttribute('data-ag-dark-preset') || targetDarkPreset;
          const st = window.__ag_v620_bridge_state;
          const tName =
            curPreset === PRESETS.NATIVE
              ? curDark
                ? 'Default Dark'
                : 'Default Light'
              : (st && st.themeId) || (curDark ? curDarkPreset : curPreset);
          broadcastThemeToSidecarFrames(curMode, tName, window.__ag_last_sidecar_theme_sig || sidecarSig);
        };
        if (window.__ag_last_sidecar_theme_sig !== sidecarSig) {
          window.__ag_last_sidecar_theme_sig = sidecarSig;
          broadcastThemeToSidecarFrames(targetMode, activeThemeName, sidecarSig);
          if (!window.__ag_sidecar_sync_raf && typeof requestAnimationFrame === 'function') {
            window.__ag_sidecar_sync_raf = requestAnimationFrame(() => {
              window.__ag_sidecar_sync_raf = null;
              if (typeof window.__ag_broadcast_sidecar_theme_fn === 'function') {
                window.__ag_broadcast_sidecar_theme_fn();
              }
            });
          }
          if (window.__ag_sidecar_settle_timer) {
            clearTimeout(window.__ag_sidecar_settle_timer);
          }
          window.__ag_sidecar_settle_timer = setTimeout(() => {
            window.__ag_sidecar_settle_timer = null;
            if (typeof window.__ag_broadcast_sidecar_theme_fn === 'function') {
              window.__ag_broadcast_sidecar_theme_fn();
            }
          }, 80);
        }
      }

      const bodyStateFlag = bodyEl ? (bodyEl.hasAttribute('data-agy-theme') || bodyEl.hasAttribute('data-newux-theme') ? 2 : 1) : 0;
      const surfaceForce = darkPresetChanged || lightPresetChanged;
      const surfaceSyncKey = `${targetMode}|${targetPreset}|${targetDarkPreset}|${bodyStateFlag}|${window.__ag_style_rev || 0}`;
      if (surfaceForce || window.__ag_last_surface_sync_key !== surfaceSyncKey) {
        if (bodyEl) {
          window.__ag_last_surface_sync_key = surfaceSyncKey;
        }
        window.__ag_pending_surface_dark = isDark;
        window.__ag_pending_surface_force = !!(window.__ag_pending_surface_force || surfaceForce);
        if (!window.__ag_surface_sync_raf && typeof requestAnimationFrame === 'function') {
          window.__ag_surface_sync_raf = requestAnimationFrame(() => {
            window.__ag_surface_sync_raf = null;
            const dFlag = !!window.__ag_pending_surface_dark;
            const fFlag = !!window.__ag_pending_surface_force;
            window.__ag_pending_surface_force = false;
            syncWinTitleBarOverlay(dFlag, fFlag);
            syncCurtainSurfaceColor(fFlag);
          });
        } else if (typeof requestAnimationFrame !== 'function') {
          window.__ag_pending_surface_force = false;
          syncWinTitleBarOverlay(isDark, surfaceForce);
          syncCurtainSurfaceColor(surfaceForce);
        }
        if (window.__ag_surface_settle_timer) {
          clearTimeout(window.__ag_surface_settle_timer);
        }
        window.__ag_surface_settle_timer = setTimeout(() => {
          window.__ag_surface_settle_timer = null;
          const settledDark =
            document.documentElement.getAttribute('data-ag-theme-mode') === 'dark' ||
            !!(document.body && document.body.classList.contains('dark'));
          syncWinTitleBarOverlay(settledDark, true);
          syncCurtainSurfaceColor(false);
        }, 220);
      }
      if (typeof window.__ag_sync_warm_night_btn_fn === 'function') {
        window.__ag_sync_warm_night_btn_fn();
      }
      if (typeof document.querySelectorAll === 'function') {
        document.querySelectorAll('.ag-live-metrics-pill').forEach((p) => {
          p.__ag_cached_needed_w = 0;
        });
      }
    } catch (e) {}
  }

  window.__ag_sync_preset_fn = syncChuanbanPreset;
  window.__ag_set_host_theme_mode = (mode) => {
    if (mode !== 'dark' && mode !== 'light') return;
    window.__ag_host_theme_mode = mode;
    if (typeof window.__ag_sync_preset_fn === 'function') {
      window.__ag_sync_preset_fn();
    }
  };
  window.__ag_set_host_dark_preset = (nextDarkPreset) => {
    if (
      !IS_SWARM_PLUGIN_FRAME &&
      window.__ag_pending_persist_map &&
      window.__ag_pending_persist_map.dark !== undefined
    ) {
      return;
    }
    window.__ag_runtime_dark_preset = resolveNormalizedDarkPreset(nextDarkPreset);
    if (IS_SWARM_PLUGIN_FRAME) {
      window.__ag_host_dark_preset = window.__ag_runtime_dark_preset;
    }
    try {
      Storage.prototype.setItem.call(localStorage, 'theme-dark-flavor', window.__ag_runtime_dark_preset);
    } catch (e) {}
    if (typeof window.__ag_sync_preset_fn === 'function') {
      window.__ag_sync_preset_fn();
    }
  };
  window.__ag_set_host_light_preset = (nextLightPreset) => {
    if (
      !IS_SWARM_PLUGIN_FRAME &&
      window.__ag_pending_persist_map &&
      window.__ag_pending_persist_map.light !== undefined
    ) {
      return;
    }
    window.__ag_runtime_light_preset = resolveNormalizedLightPreset(nextLightPreset);
    if (IS_SWARM_PLUGIN_FRAME) {
      window.__ag_host_light_preset = window.__ag_runtime_light_preset;
    }
    try {
      Storage.prototype.setItem.call(localStorage, 'theme-color-flavor', window.__ag_runtime_light_preset);
    } catch (e) {}
    if (typeof window.__ag_sync_preset_fn === 'function') {
      window.__ag_sync_preset_fn();
    }
  };
  window.__ag_set_host_ui_lang = (nextUiLang) => {
    if (
      !IS_SWARM_PLUGIN_FRAME &&
      window.__ag_pending_persist_map &&
      window.__ag_pending_persist_map.uiLang !== undefined
    ) {
      return;
    }
    const norm = !HAS_LOCALE_PACK || String(nextUiLang || '').trim().toLowerCase() === 'en' ? 'en' : 'target';
    window.__ag_host_ui_lang = norm;
    if (typeof window.__ag_set_ui_lang_fn === 'function') {
      window.__ag_set_ui_lang_fn(norm, false);
    } else {
      window.__ag_runtime_ui_lang = norm;
      if (document.documentElement) {
        document.documentElement.setAttribute('data-ag-lang', isUiEnglish() ? 'en' : INSTALLED_LOCALE);
      }
      if (typeof window.__ag_apply_i18n_dom_state === 'function') {
        window.__ag_apply_i18n_dom_state();
      }
      if (typeof window.__ag_refresh_self_ui_lang === 'function') {
        window.__ag_refresh_self_ui_lang();
      }
    }
  };
  function clonePluginUpdatesSnapshot(raw) {
    const src = raw && typeof raw === 'object' ? raw : null;
    const itemsOut = {};
    if (src && src.items && typeof src.items === 'object') {
      const keys = Object.keys(src.items);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const it = src.items[k];
        if (!it || typeof it !== 'object') continue;
        itemsOut[k] = Object.freeze({
          id: String(it.id || k),
          name: String(it.name || k),
          repo: String(it.repo || ''),
          currentVersion: String(it.currentVersion || ''),
          latestVersion: it.latestVersion ? String(it.latestVersion) : null,
          updateAvailable: Boolean(it.updateAvailable),
          dismissed: Boolean(it.dismissed),
          dismissedVersion: it.dismissedVersion ? String(it.dismissedVersion) : null,
          checkedAt: it.checkedAt ? String(it.checkedAt) : null,
          releaseUrl: it.releaseUrl ? String(it.releaseUrl) : null,
          updateHint: it.updateHint ? String(it.updateHint) : null
        });
      }
    }
    return Object.freeze({
      enabled: src ? src.enabled !== false : MODULES.updateCheck !== false && MODULES.pluginUpdateCheck !== false,
      checking: Boolean(src && src.checking),
      checkedAt: src && src.checkedAt ? String(src.checkedAt) : null,
      count: Number.isFinite(Number(src && src.count)) ? Number(src.count) : Object.keys(itemsOut).length,
      availableCount: Number.isFinite(Number(src && src.availableCount)) ? Number(src.availableCount) : 0,
      dismissedCount: Number.isFinite(Number(src && src.dismissedCount)) ? Number(src.dismissedCount) : 0,
      items: Object.freeze(itemsOut)
    });
  }
  window.__ag_clone_plugin_updates_snapshot = clonePluginUpdatesSnapshot;
  let lastNotifiedPluginUpdatesSig = JSON.stringify((currentUpdateStatus && currentUpdateStatus.pluginUpdates) || null);

  window.__ag_on_update_status = (nextStatus) => {
    if (IS_SWARM_PLUGIN_FRAME || !nextStatus || typeof nextStatus !== 'object') return;
    currentUpdateStatus = nextStatus;
    window.__ag_cached_update_status = nextStatus;
    try {
      if (typeof window.__ag_sync_warm_night_btn_fn === 'function') {
        window.__ag_sync_warm_night_btn_fn();
      }
      if (typeof document.querySelectorAll === 'function') {
        document.querySelectorAll('.ag-live-metrics-pill').forEach((p) => {
          p.__ag_cached_needed_w = 0;
        });
      }
      const nextPluginSig = JSON.stringify(nextStatus.pluginUpdates || null);
      if (nextPluginSig !== lastNotifiedPluginUpdatesSig) {
        lastNotifiedPluginUpdatesSig = nextPluginSig;
        if (window.__ag_plugin_update_listeners instanceof Set && window.__ag_plugin_update_listeners.size > 0) {
          const snapshot = clonePluginUpdatesSnapshot(nextStatus.pluginUpdates);
          const listeners = Array.from(window.__ag_plugin_update_listeners);
          const schedule = typeof queueMicrotask === 'function' ? queueMicrotask : (cb) => Promise.resolve().then(cb);
          schedule(() => {
            for (let i = 0; i < listeners.length; i++) {
              const fn = listeners[i];
              if (typeof fn !== 'function') continue;
              if (!(window.__ag_plugin_update_listeners instanceof Set) || !window.__ag_plugin_update_listeners.has(fn)) {
                continue;
              }
              try {
                fn(snapshot);
              } catch (err) {
                console.error('[Antigravity Patch] Error in onPluginUpdatesChange:', err);
              }
            }
          });
        }
      }
    } catch (e) {}
  };

  if (!window.__ag_preset_hook_installed_v2) {
    window.__ag_preset_hook_installed_v2 = true;
    window.__ag_preset_hook_installed = true;
    try {
      const rawGetItem = Storage.prototype.getItem.bind(localStorage);
      localStorage.getItem = function (key) {
        const val = rawGetItem(key);
        const lightSet = window.__ag_custom_light_preset_set || ALL_CUSTOM_PRESET_NAMES;
        const darkSet = window.__ag_custom_dark_preset_set || CUSTOM_DARK_PRESET_NAMES;
        if (key === 'theme-preset-light' && lightSet.has(val)) {
          return 'Default Light';
        }
        if (key === 'theme-preset-dark' && (darkSet.has(val) || lightSet.has(val))) {
          return 'Default Dark';
        }
        return val;
      };

      const rawSetItem = Storage.prototype.setItem.bind(localStorage);
      localStorage.setItem = function (key, val) {
        const lightSet = window.__ag_custom_light_preset_set || ALL_CUSTOM_PRESET_NAMES;
        const darkSet = window.__ag_custom_dark_preset_set || CUSTOM_DARK_PRESET_NAMES;
        if (key === 'theme-preset-light' && lightSet.has(val)) {
          val = 'Default Light';
        }
        if (key === 'theme-preset-dark' && (darkSet.has(val) || lightSet.has(val))) {
          val = 'Default Dark';
        }
        rawSetItem(key, val);
        if (
          key === 'theme-preset-light' ||
          key === 'theme-preset-dark' ||
          key === 'theme-mode' ||
          key === 'theme-color-flavor' ||
          key === 'jetski.contrast' ||
          key === 'jetski.pluginThemePresetCache.v1'
        ) {
          setTimeout(() => {
            if (typeof window.__ag_sync_preset_fn === 'function') window.__ag_sync_preset_fn();
          }, 50);
        }
      };
    } catch (e) {}
  }

  if (window.__ag_theme_mode_observer) {
    try {
      window.__ag_theme_mode_observer.disconnect();
    } catch (e) {}
    window.__ag_theme_mode_observer = null;
  }
  if (window.__ag_mode_obs_raf) {
    try {
      cancelAnimationFrame(window.__ag_mode_obs_raf);
    } catch (e) {}
    window.__ag_mode_obs_raf = null;
  }
  if (window.__ag_mode_obs_timer) {
    try {
      clearTimeout(window.__ag_mode_obs_timer);
    } catch (e) {}
    window.__ag_mode_obs_timer = null;
  }
  if (typeof MutationObserver !== 'undefined') {
    try {
      const scheduleModeSync = () => {
        if (document.hidden || typeof requestAnimationFrame !== 'function') {
          if (!window.__ag_mode_obs_timer) {
            window.__ag_mode_obs_timer = setTimeout(() => {
              window.__ag_mode_obs_timer = null;
              if (typeof window.__ag_sync_preset_fn === 'function') window.__ag_sync_preset_fn();
            }, 0);
          }
        } else if (!window.__ag_mode_obs_raf) {
          window.__ag_mode_obs_raf = requestAnimationFrame(() => {
            window.__ag_mode_obs_raf = null;
            if (typeof window.__ag_sync_preset_fn === 'function') window.__ag_sync_preset_fn();
          });
        }
      };
      const modeObs = new MutationObserver(scheduleModeSync);
      if (document.body) {
        modeObs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
      }
      if (document.documentElement) {
        modeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
      }
      window.__ag_theme_mode_observer = modeObs;
    } catch (e) {}
  }
  if (window.__ag_mql_cleanup) {
    try {
      window.__ag_mql_cleanup();
    } catch (e) {}
    window.__ag_mql_cleanup = null;
  }
  if (typeof window.matchMedia === 'function') {
    try {
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      const onSchemeChange = () => {
        if (typeof window.__ag_sync_preset_fn === 'function') window.__ag_sync_preset_fn();
      };
      mql.addEventListener?.('change', onSchemeChange);
      window.__ag_mql_cleanup = () => mql.removeEventListener?.('change', onSchemeChange);
    } catch (e) {}
  }

  syncChuanbanPreset();
  window.__ag_patch_version = PATCH_VERSION;

  // ============================================================================
  // 3.2 外观界面「主题模式」四段式胶囊：在浅色(☀️)与深色(🌙)间无损挂载「暖纸深色(📖)」书卷按钮
  // ============================================================================
  if (!IS_SWARM_PLUGIN_FRAME) {
    const MENU_BOOK_SVG_PATH =
      'M557.69-570.15v-52.61q32.62-15.15 68.27-22.73T700-653.08q24.08,0 46.77,3.42t45.54,9.04v50.15q-22.46-7.85-44.65-11.38T700-605.39q-38.38,0-74.35,9.12t-67.96,26.12Zm0,219.23v-53.38q31.85-15.15 68.08-22.73T700-434.61q24.08,0 46.77,3.42t45.54,9.04V-372q-22.46-7.85-44.65-11.38T700-386.92q-38.38,0-74.35,9.19t-67.96,26.81Zm0-109.23v-53.38q32.62-15.15 68.27-22.73T700-543.85q24.08,0 46.77,3.42t45.54,9.04v50.15q-22.46-7.85-44.65-11.38T700-496.15q-38.38,0-74.35,9.5t-67.96,26.5ZM260-319.23q49.69,0 96.69,11.27T450-272.61V-665.85q-42.15-27.46-91.23-41.19T260-720.77q-36,0-67.27,5.65t-64.27,18.5q-4.62,1.54-6.54,4.42T120-685.85v378.31q0,5.39 3.85,7.89t8.46,0.58q28.46-9.69 60.08-14.92T260-319.23Zm250,46.62q46.31-24.08 93.31-35.35T700-319.23q36,0 67.62,5.23t60.08,14.92q4.62,1.92 8.46-0.58t3.85-7.89V-685.85q0-3.46-1.92-6.15t-6.54-4.62q-33-12.85-64.27-18.5T700-720.77q-49.69,0-98.77,13.73T510-665.85v393.23Zm-30,88q-48.38-35.69-104.38-55.15T260-259.23q-36.61,0-71.92,8.12T120-227.23q-21.38,9.85-40.69-3.12T60-267.08v-434.3q0-12.92 6.65-24.27T85.85-742q40.61-19.77 84.65-29.27t89.5-9.5q58.38,0 114.08,15.96T480-717.69q50.23-31.15 105.92-47.12T700-780.77q45.46,0 89.5,9.5T874.15-742q12.54,5 19.19,16.35T900-701.38v434.3q0,23.77-20.08,36.35T837.69-228q-32.38-15.38-67.11-23.31T700-259.23q-59.62,0-115.62,19.46T480-184.62ZM285-496.69Z';

    function releaseNativeTooltipSuppress() {
      if (window.__ag_tt_guard_interval) {
        try {
          clearInterval(window.__ag_tt_guard_interval);
        } catch (e) {}
        window.__ag_tt_guard_interval = null;
      }
      window.__ag_tt_suppressed_btn = null;
      if (document.documentElement && document.documentElement.hasAttribute('data-ag-suppress-native-tt')) {
        document.documentElement.removeAttribute('data-ag-suppress-native-tt');
      }
    }

    function keepSuppressNativeTooltip(anchorBtn) {
      if (!anchorBtn || !document.documentElement) return;
      if (window.__ag_tt_guard_interval) {
        try {
          clearInterval(window.__ag_tt_guard_interval);
        } catch (e) {}
        window.__ag_tt_guard_interval = null;
      }
      window.__ag_tt_suppressed_btn = anchorBtn;
      document.documentElement.setAttribute('data-ag-suppress-native-tt', '1');
      window.__ag_tt_guard_interval = setInterval(() => {
        const btn = window.__ag_tt_suppressed_btn;
        const stillActive =
          !!(
            btn &&
            btn.isConnected &&
            typeof btn.matches === 'function' &&
            btn.matches(':hover, :focus-visible')
          );
        if (!stillActive) {
          hideThemeBtnTooltip(false);
        }
      }, 350);
    }

    function hideThemeBtnTooltip(keepSuppressIfHovered = false) {
      if (window.__ag_theme_btn_tt_timer) {
        try {
          clearTimeout(window.__ag_theme_btn_tt_timer);
        } catch (e) {}
        window.__ag_theme_btn_tt_timer = null;
      }
      const tt = document.getElementById('ag-theme-btn-tooltip');
      if (tt) {
        tt.removeAttribute('data-visible');
      }
      if (keepSuppressIfHovered === true) {
        const btn = window.__ag_tt_suppressed_btn;
        const stillActive =
          !!(
            btn &&
            btn.isConnected &&
            typeof btn.matches === 'function' &&
            (btn.matches(':hover, :focus-visible') || document.activeElement === btn)
          );
        if (stillActive) return;
      }
      releaseNativeTooltipSuppress();
    }

    // 废弃早期无参全局监听回调，交由带事件参数的 v2 监听统一分派，避免热重载后点击按钮提前解除原生气泡压制
    window.__ag_tt_global_dismiss_fn = null;
    window.__ag_tt_global_dismiss_v2_fn = (ev) => {
      if (ev && ev.type === 'pointerdown') {
        const target = ev.target;
        const slotBtn =
          target && typeof target.closest === 'function'
            ? target.closest('button[data-ag-native-theme-slot]')
            : null;
        if (slotBtn) {
          keepSuppressNativeTooltip(slotBtn);
          hideThemeBtnTooltip(true);
          return;
        }
      }
      hideThemeBtnTooltip(false);
    };
    if (!window.__ag_tt_global_listener_v2_installed && typeof window.addEventListener === 'function') {
      window.__ag_tt_global_listener_v2_installed = true;
      const onDismissV2 = (ev) => {
        if (typeof window.__ag_tt_global_dismiss_v2_fn === 'function') {
          window.__ag_tt_global_dismiss_v2_fn(ev);
        }
      };
      window.addEventListener('pointerdown', onDismissV2, true);
      window.addEventListener('keydown', onDismissV2, true);
      window.addEventListener('blur', onDismissV2);
    }

    function scheduleThemeBtnTooltip(anchorBtn, text, suppressNative = false) {
      hideThemeBtnTooltip(false);
      if (suppressNative && document.documentElement) {
        keepSuppressNativeTooltip(anchorBtn);
      }
      window.__ag_theme_btn_tt_timer = setTimeout(() => {
        window.__ag_theme_btn_tt_timer = null;
        if (!anchorBtn || !anchorBtn.isConnected || !document.body) {
          hideThemeBtnTooltip(false);
          return;
        }
        let tt = document.getElementById('ag-theme-btn-tooltip');
        if (!tt) {
          tt = document.createElement('div');
          tt.id = 'ag-theme-btn-tooltip';
          tt.setAttribute('role', 'tooltip');
          document.body.appendChild(tt);
        }
        tt.textContent = text;
        const r = anchorBtn.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return;
        tt.style.left = `${Math.round(r.left + r.width / 2)}px`;
        tt.style.top = `${Math.round(r.top - 7)}px`;
        tt.setAttribute('data-visible', '1');
      }, 260);
    }

    function schedulePresetPersist(kind, val) {
      if (!window.__ag_pending_persist_map) {
        window.__ag_pending_persist_map = {};
      }
      window.__ag_pending_persist_map[kind] = val;
      if (window.__ag_persist_preset_timer) {
        clearTimeout(window.__ag_persist_preset_timer);
      }
      window.__ag_persist_preset_timer = setTimeout(() => {
        window.__ag_persist_preset_timer = null;
        const map = window.__ag_pending_persist_map || {};
        window.__ag_pending_persist_map = {};
        if (map.light !== undefined && typeof window.__agSetLightPreset === 'function') {
          try {
            window.__agSetLightPreset(map.light);
          } catch (e) {}
        }
        if (map.dark !== undefined && typeof window.__agSetDarkPreset === 'function') {
          try {
            window.__agSetDarkPreset(map.dark);
          } catch (e) {}
        }
        if (map.uiLang !== undefined && typeof window.__agSetUiLang === 'function') {
          try {
            window.__agSetUiLang(map.uiLang);
          } catch (e) {}
        }
        if (map.i18nPolish !== undefined && typeof window.__agSetI18nPolish === 'function') {
          try {
            window.__agSetI18nPolish(String(Boolean(map.i18nPolish)));
          } catch (e) {}
        }
      }, 120);
    }

    function refreshSelfOwnedUiLang() {
      if (typeof document.querySelectorAll === 'function') {
        document.querySelectorAll('.ag-live-metrics-pill').forEach((p) => {
          p.__ag_cached_needed_w = 0;
        });
      }
      if (typeof window.__ag_sync_warm_night_btn_fn === 'function') {
        window.__ag_sync_warm_night_btn_fn();
      }
      if (typeof window.__ag_rerender_token_analytics_lang === 'function') {
        try {
          window.__ag_rerender_token_analytics_lang();
        } catch (e) {}
      }
      if (typeof window.__ag_check_route_fn === 'function') {
        try {
          window.__ag_check_route_fn();
        } catch (e) {}
      }
    }
    window.__ag_refresh_self_ui_lang = refreshSelfOwnedUiLang;

    function setRuntimeI18nPolish(nextEnabled, persist = true) {
      const want = Boolean(nextEnabled);
      const prev = isI18nPolishEnabled();
      window.__ag_i18n_polish_enabled = want;
      hideThemeBtnTooltip(false);
      if (prev !== want && typeof window.__ag_apply_i18n_dom_state === 'function') {
        window.__ag_apply_i18n_dom_state();
      }
      if (typeof window.__ag_sync_warm_night_btn_fn === 'function') {
        window.__ag_sync_warm_night_btn_fn();
      }
      if (persist) {
        schedulePresetPersist('i18nPolish', want);
      }
    }
    window.__ag_set_i18n_polish_fn = setRuntimeI18nPolish;

    function setRuntimeUiLang(nextUiLang, persist = true) {
      const wantEn = (!HAS_LOCALE_PACK && !hasHostOfficialI18nEngine()) || String(nextUiLang || '').trim().toLowerCase() === 'en';
      const normalized = wantEn ? 'en' : 'target';
      const prev = isUiEnglish() ? 'en' : 'target';
      window.__ag_runtime_ui_lang = normalized;
      window.__ag_host_ui_lang = normalized;

      if (document.documentElement) {
        document.documentElement.setAttribute(
          'data-ag-lang',
          isUiEnglish() ? 'en' : INSTALLED_LOCALE !== 'none' ? INSTALLED_LOCALE : 'zh-CN'
        );
      }
      hideThemeBtnTooltip(false);
      if ((prev !== normalized || isHostNativeNonEnLocale()) && typeof window.__ag_apply_i18n_dom_state === 'function') {
        window.__ag_apply_i18n_dom_state();
      }
      refreshSelfOwnedUiLang();
      if (persist) {
        schedulePresetPersist('uiLang', normalized);
      }
    }
    window.__ag_set_ui_lang_fn = setRuntimeUiLang;

    // Watch `<html lang>` mutations driven by Antigravity 2.43.1+ native `Settings > Appearance > Language`
    // Top official `Language` dropdown is the single source of truth whenever enabled: selecting `English`
    // immediately yields 100% pure English UI without any conflict from Chuanban's polish layer.
    if (typeof MutationObserver !== 'undefined' && document.documentElement) {
      let lastObservedDocLang = getHostNativeLocale();
      const docLangObs = new MutationObserver(() => {
        const curDocLang = getHostNativeLocale();
        if (curDocLang === lastObservedDocLang) return;
        lastObservedDocLang = curDocLang;
        const low = curDocLang.toLowerCase();
        if (low && low !== 'en' && !low.startsWith('en-')) {
          setOfficialLanguageSwitchDetected(true);
        }
        if (document.documentElement) {
          document.documentElement.setAttribute(
            'data-ag-lang',
            isUiEnglish() ? 'en' : INSTALLED_LOCALE !== 'none' ? INSTALLED_LOCALE : 'zh-CN'
          );
        }
        if (typeof window.__ag_apply_i18n_dom_state === 'function') {
          window.__ag_apply_i18n_dom_state();
        }
        refreshSelfOwnedUiLang();
      });
      docLangObs.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
      if (Array.isArray(window.__ag_cleanup_fns)) {
        window.__ag_cleanup_fns.push(() => {
          try {
            docLangObs.disconnect();
          } catch (e) {}
        });
      }
    }

    function setRuntimeDarkPreset(nextPreset, persist = true) {
      const normalized = resolveNormalizedDarkPreset(nextPreset);
      window.__ag_runtime_dark_preset = normalized;
      try {
        Storage.prototype.setItem.call(localStorage, 'theme-dark-flavor', normalized);
      } catch (e) {}
      syncChuanbanPreset();
      if (typeof window.__ag_sync_warm_night_btn_fn === 'function') {
        window.__ag_sync_warm_night_btn_fn();
      }
      if (persist) {
        schedulePresetPersist('dark', normalized);
      }
    }

    function setRuntimeLightPreset(nextPreset, persist = true) {
      const normalized = resolveNormalizedLightPreset(nextPreset);
      window.__ag_runtime_light_preset = normalized;
      try {
        Storage.prototype.setItem.call(localStorage, 'theme-color-flavor', normalized);
      } catch (e) {}
      syncChuanbanPreset();
      if (typeof window.__ag_sync_warm_night_btn_fn === 'function') {
        window.__ag_sync_warm_night_btn_fn();
      }
      if (persist) {
        schedulePresetPersist('light', normalized);
      }
    }

    // Antigravity 官方流线 A 形标志、仿 Claude 近似放射性星芒与 MO 徽标路径
    const AGY_BRAND_GLYPH_PATH =
      'M12 3.55C9.45 3.55 7.95 7.85 6.85 12.35C5.95 16.05 4.85 17.65 3.55 18.95C3.05 19.45 3.45 20.3 4.2 20.2C5.45 20.05 6.65 18.45 7.95 15.95C9.2 13.55 10.4 12.4 12 12.4C13.6 12.4 14.8 13.55 16.05 15.95C17.35 18.45 18.55 20.05 19.8 20.2C20.55 20.3 20.95 19.45 20.45 18.95C19.15 17.65 18.05 16.05 17.15 12.35C16.05 7.85 14.55 3.55 12 3.55Z';
    const CLAUDE_SPARK_RAYS_PATH =
      'M12 9.7L12 2.6M13.12 10.08L16.1 5.35M13.92 10.92L20.15 7.6M14.2 12.06L19.85 12.26M13.88 13.18L19.9 17.1M13.02 13.94L15.48 18.52M11.94 14.2L11.8 21.25M10.82 13.88L7.76 18.5M10.06 13.06L3.9 16.32M9.8 11.94L4.25 11.74M10.12 10.82L4.1 7.0M10.94 10.06L8.38 5.45';
    const MO_BADGE_PATH_M =
      'M1.35 12.45V3.55h1.9l2.75 5.35 2.75-5.35h1.9v8.9H9.0V6.5L6.52 11.3H5.48L3.0 6.5v5.95H1.35Z';
    const MO_BADGE_PATH_O =
      'M16.55 3.4c2.48 0 4.18 1.9 4.18 4.6s-1.7 4.6-4.18 4.6-4.18-1.9-4.18-4.6 1.7-4.6 4.18-4.6Zm0 1.6c-1.42 0-2.42 1.2-2.42 3.0s1.0 3.0 2.42 3.0 2.42-1.2 2.42-3.0-1.0-3.0-2.42-3.0Z';
    const MEADOW_LEAF_OUTLINE_PATH =
      'M19.5 4.5C13.2 4.5 7.5 8.1 6.2 14.3C5.9 15.8 6.1 17.2 6.7 18.3C7.8 18.9 9.2 19.1 10.7 18.8C16.9 17.5 20.5 11.8 20.5 5.5C20.5 4.95 20.05 4.5 19.5 4.5Z';
    const MEADOW_LEAF_VEIN_PATH = 'M4.5 20.5L13.5 11.5';
    const FOREST_PINE_CROWN_PATH = 'M12 3L6.2 10.5H9.6L5 16.8H19L14.4 10.5H17.8L12 3Z';
    const FOREST_PINE_TRUNK_PATH = 'M12 16.8V21';

    function identifyNativeThemeButtons(group) {
      if (!group || group.nodeType !== 1) return null;
      const nativeBtns = [];
      for (let i = 0; i < group.children.length; i++) {
        const ch = group.children[i];
        if (
          ch &&
          ch.tagName === 'BUTTON' &&
          !ch.hasAttribute('data-ag-warm-night-btn') &&
          !ch.hasAttribute('data-ag-morandi-btn') &&
          !ch.hasAttribute('data-ag-meadow-btn') &&
          !ch.hasAttribute('data-ag-forest-night-btn')
        ) {
          nativeBtns.push(ch);
        }
      }
      if (nativeBtns.length !== 3) return null;
      const classifyBtn = (btn) => {
        const tagged = btn.getAttribute('data-ag-native-theme-slot');
        if (tagged === 'system' || tagged === 'light' || tagged === 'dark') return tagged;
        const pathEl = btn.querySelector('svg path');
        const d = pathEl ? String(pathEl.getAttribute('d') || '') : '';
        const aria = String(btn.getAttribute('aria-label') || '').trim().toLowerCase();
        if (
          d.startsWith('M263.85-140') ||
          aria === 'system' ||
          aria === '跟随系统' ||
          aria === '原版配色' ||
          aria === 'original theme' ||
          aria === '純正テーマ' ||
          aria.startsWith('antigravity 基础主题') ||
          aria.startsWith('antigravity base theme') ||
          aria.startsWith('antigravity ベーステーマ')
        ) {
          return 'system';
        }
        if (
          d.startsWith('M565-395') ||
          aria === 'light' ||
          aria === '浅色' ||
          aria === '浅色主题' ||
          aria === 'absolutely！' ||
          aria === 'absolutely!'
        ) {
          return 'light';
        }
        if (
          d.startsWith('M481.15-140') ||
          aria === 'dark' ||
          aria === '深色' ||
          aria === '深色主题' ||
          aria === 'ダーク'
        ) {
          return 'dark';
        }
        return null;
      };
      const k0 = classifyBtn(nativeBtns[0]);
      const k1 = classifyBtn(nativeBtns[1]);
      const k2 = classifyBtn(nativeBtns[2]);
      if (k0 === 'system' && k1 === 'light' && k2 === 'dark') {
        return { sysBtn: nativeBtns[0], lightBtn: nativeBtns[1], darkBtn: nativeBtns[2] };
      }
      return null;
    }

    function isThemeBtnPressed(btn) {
      return !!(btn && (btn.hasAttribute('data-pressed') || btn.getAttribute('aria-pressed') === 'true'));
    }

    function isCurrentThemeModeDark() {
      if (document.body) {
        const cl = document.body.classList;
        if (cl.contains('dark') || cl.contains('theme-dark')) return true;
        if (cl.contains('light') || cl.contains('theme-light')) return false;
        return document.documentElement.getAttribute('data-ag-theme-mode') === 'dark';
      }
      return document.documentElement.getAttribute('data-ag-theme-mode') === 'dark';
    }

    function resolvePresetLocalizedLabel(uiStr, presetId, mode) {
      if (presetId === PRESETS.NATIVE) {
        return uiStr.advThemeBaseActiveBadge || 'Antigravity Base Theme';
      }
      if (mode === 'dark') {
        if (presetId === DARK_PRESETS.CLAUDE_WARM) return uiStr.themeTooltips.warmDark;
        if (presetId === DARK_PRESETS.FOREST_NIGHT) return uiStr.themeTooltips.forestNight;
        if (presetId === DARK_PRESETS.ONYX) return uiStr.themeTooltips.onyx;
      } else {
        if (presetId === PRESETS.ABSOLUTELY) return uiStr.themeTooltips.absolutely;
        if (presetId === PRESETS.MEADOW) return uiStr.themeTooltips.meadow;
        if (presetId === PRESETS.CLAUDE_PUREWHITE) return uiStr.themeTooltips.pureWhite;
        if (presetId === PRESETS.VINTAGE_DEEP) return uiStr.themeTooltips.vintageDeep;
        if (presetId === PRESETS.MORANDI) return uiStr.themeTooltips.morandi;
      }
      const entry =
        typeof findRegisteredChuanbanThemeEntry === 'function'
          ? findRegisteredChuanbanThemeEntry(presetId, mode)
          : null;
      if (entry) {
        return isUiEnglish()
          ? entry.x_chuanban?.enLabel || entry.label || entry.id
          : entry.x_chuanban?.zhLabel || entry.label || entry.id;
      }
      return mode === 'dark' ? uiStr.themeTooltips.onyx : uiStr.themeTooltips.morandi;
    }

    function formatFollowSystemDesc(uiStr, currentPreset, currentDarkPreset) {
      if (currentPreset === PRESETS.NATIVE) {
        return uiStr.followSystemNativeDesc;
      }
      const lightName = resolvePresetLocalizedLabel(uiStr, currentPreset, 'light');
      const darkName = resolvePresetLocalizedLabel(uiStr, currentDarkPreset, 'dark');
      return `${uiStr.followSystemLightPrefix}${lightName}${uiStr.followSystemPairSep}${uiStr.followSystemDarkPrefix}${darkName}`;
    }

    function isUserCustomThemeId(presetId) {
      if (!presetId || presetId === PRESETS.NATIVE) return false;
      const slot = window.__ag_user_themes_slot;
      const list = slot && Array.isArray(slot.themes) ? slot.themes : [];
      for (let i = 0; i < list.length; i++) {
        if (list[i] && list[i].id === presetId) return true;
      }
      return false;
    }

    if (!window.__ag_last_builtin_light) {
      try {
        const svL = Storage.prototype.getItem.call(localStorage, 'theme-last-builtin-light');
        if (svL && svL !== PRESETS.NATIVE && !isUserCustomThemeId(svL)) {
          const normL = resolveNormalizedLightPreset(svL);
          if (normL && normL !== PRESETS.NATIVE && !isUserCustomThemeId(normL)) {
            window.__ag_last_builtin_light = normL;
          }
        }
      } catch (e) {}
    }
    if (!window.__ag_last_builtin_dark) {
      try {
        const svD = Storage.prototype.getItem.call(localStorage, 'theme-last-builtin-dark');
        if (svD && !isUserCustomThemeId(svD)) {
          const normD = resolveNormalizedDarkPreset(svD);
          if (normD && !isUserCustomThemeId(normD)) {
            window.__ag_last_builtin_dark = normD;
          }
        }
      } catch (e) {}
    }

    function populateUserThemeSingleSelect(userSel, uiStr, activeEffPreset, isNativePreset, userThemesList) {
      if (!userSel) return;
      const userLights = userThemesList.filter((t) => t && t.mode !== 'dark');
      const userDarks = userThemesList.filter((t) => t && t.mode === 'dark');
      const ordered = [...userLights, ...userDarks];
      const useEn = isUiEnglish();
      const offLabel = uiStr.extThemesOffOpt || 'Off (Use main theme above)';
      const renderedOptions = ordered.map((ut) => {
        const isDarkUt = ut.mode === 'dark';
        const displayName = useEn
          ? ut.x_chuanban?.enLabel || ut.label || ut.id
          : ut.x_chuanban?.zhLabel || ut.label || ut.id;
        return {
          value: ut.id,
          text: `${isDarkUt ? '🌙' : '☀'} ${displayName}`
        };
      });
      const optSig = [
        useEn ? 'en' : 'zh',
        offLabel,
        renderedOptions.map((item) => `${item.value}=${item.text}`).join('|')
      ].join('||');

      if (
        userSel.getAttribute('data-ag-opt-sig') !== optSig ||
        userSel.children.length !== renderedOptions.length + 1
      ) {
        userSel.setAttribute('data-ag-opt-sig', optSig);
        userSel.textContent = '';

        const offOpt = document.createElement('option');
        offOpt.value = '__builtin__';
        offOpt.textContent = offLabel;
        userSel.appendChild(offOpt);

        for (let i = 0; i < renderedOptions.length; i++) {
          const item = renderedOptions[i];
          const o = document.createElement('option');
          o.value = item.value;
          o.textContent = item.text;
          userSel.appendChild(o);
        }
      }

      userSel.disabled = renderedOptions.length === 0;
      const wantVal =
        !isNativePreset && renderedOptions.some((item) => item.value === activeEffPreset)
          ? activeEffPreset
          : '__builtin__';
      if (userSel.value !== wantVal) {
        userSel.value = wantVal;
      }
    }

    window.__ag_handle_user_theme_select_change = (ev, userSel, group) => {
      if (!userSel) return;
      const nextVal = String(userSel.value || '').trim();
      if (!nextVal) return;
      if (nextVal === '__builtin__') {
        const curL = document.documentElement.getAttribute('data-ag-preset') || PRESETS.MORANDI;
        const curD = document.documentElement.getAttribute('data-ag-dark-preset') || DEFAULT_DARK_PRESET;
        const fbLightRaw = window.__ag_last_builtin_light;
        const fbLight =
          fbLightRaw && fbLightRaw !== PRESETS.NATIVE && !isUserCustomThemeId(fbLightRaw)
            ? fbLightRaw
            : PRESETS.MORANDI;
        const fbDarkRaw = window.__ag_last_builtin_dark;
        const fbDark =
          fbDarkRaw && !isUserCustomThemeId(fbDarkRaw) ? fbDarkRaw : DARK_PRESETS.ONYX;
        if (isUserCustomThemeId(curL)) {
          setRuntimeLightPreset(fbLight, true);
        }
        if (isUserCustomThemeId(curD)) {
          setRuntimeDarkPreset(fbDark, true);
        }
        requestAnimationFrame(() => {
          if (typeof window.__ag_sync_warm_night_btn_fn === 'function') {
            window.__ag_sync_warm_night_btn_fn();
          }
        });
        return;
      }
      const slot = window.__ag_user_themes_slot;
      const list = slot && Array.isArray(slot.themes) ? slot.themes : [];
      const hit = list.find((t) => t && t.id === nextVal);
      if (!hit) return;
      const liveGroup =
        group && group.isConnected
          ? group
          : userSel.closest?.('.agy-card')?.querySelector('[data-slot="toggle-group"][data-ag-theme-toggle-group="1"]');
      window.__ag_handle_custom_theme_btn_click?.(
        ev,
        liveGroup,
        hit.id,
        hit.mode === 'dark' ? 'dark' : 'light',
        false
      );
    };

    function mountUserThemesSlotRowIfNeeded(pluginBox, themeRow, group) {
      if (!pluginBox) return;
      const slotInfo = window.__ag_user_themes_slot || {};
      const utList = Array.isArray(slotInfo.themes) ? slotInfo.themes : [];
      const utErrs = Array.isArray(slotInfo.parseErrors) ? slotInfo.parseErrors : [];
      if (utList.length === 0 && utErrs.length === 0) {
        pluginBox.querySelectorAll('[data-ag-ext-themes-row="1"]').forEach((el) => el.remove());
        return;
      }
      if (pluginBox.querySelector('[data-ag-ext-themes-row="1"]')) return;

      const uiStr = getSelfUiStrings();
      const curPresetAttr = document.documentElement.getAttribute('data-ag-preset') || PRESETS.MORANDI;
      const curDarkAttr = document.documentElement.getAttribute('data-ag-dark-preset') || DEFAULT_DARK_PRESET;
      const isNativeInit = curPresetAttr === PRESETS.NATIVE;
      const isDarkInit = isCurrentThemeModeDark();
      const effInit = isDarkInit ? curDarkAttr : curPresetAttr;
      const isCustomActiveInit = !isNativeInit && utList.some((t) => t && t.id === effInit);

      const extRow = document.createElement('div');
      extRow.setAttribute('data-ag-ext-themes-row', '1');
      extRow.className =
        (themeRow && themeRow.className) || 'py-2 px-3 w-full bg-transparent flex justify-between gap-4 items-center';

      const eLeft = document.createElement('div');
      eLeft.className = 'flex-1 flex flex-col gap-0.5';
      const eHead = document.createElement('div');
      eHead.className = 'flex items-center gap-1.5 flex-wrap';
      const eLabel = document.createElement('span');
      eLabel.setAttribute('data-ag-ext-themes-label', '1');
      eLabel.textContent = uiStr.extThemesLabel || '自定义主题';
      eHead.appendChild(eLabel);

      const eBadge = document.createElement('span');
      eBadge.setAttribute('data-ag-ext-themes-badge', '1');
      if (utErrs.length > 0 && uiStr.extThemesParseErrBadge) {
        eBadge.className = 'ag-tier-badge ag-tier-badge--warn';
        eBadge.textContent = uiStr.extThemesParseErrBadge;
        eBadge.setAttribute('data-ag-badge-tip', utErrs.map((e) => `${e.file}: ${e.message}`).join(' | '));
      } else if (isCustomActiveInit && uiStr.extThemesActiveBadge) {
        eBadge.className = 'ag-tier-badge ag-tier-badge--active';
        eBadge.textContent = uiStr.extThemesActiveBadge;
      } else if (utList.length > 0 && uiStr.extThemesCountBadge) {
        eBadge.className = 'ag-tier-badge ag-tier-badge--muted';
        eBadge.textContent = uiStr.extThemesCountBadge.replace('{n}', () => String(utList.length));
      } else {
        eBadge.className = 'ag-tier-badge ag-tier-badge--muted';
        eBadge.setAttribute('hidden', '');
      }
      eBadge.addEventListener('mouseenter', () => {
        const tip = eBadge.getAttribute('data-ag-badge-tip');
        if (tip) scheduleThemeBtnTooltip(eBadge, tip, false);
      });
      eBadge.addEventListener('mouseleave', hideThemeBtnTooltip);
      eHead.appendChild(eBadge);

      const eDesc = document.createElement('span');
      eDesc.setAttribute('data-ag-ext-themes-desc', '1');
      eDesc.textContent = uiStr.extThemesDesc || '';
      eLeft.appendChild(eHead);
      eLeft.appendChild(eDesc);

      const eRight = document.createElement('div');
      eRight.className = 'shrink-0 ag-ext-themes-controls';

      const userSel = document.createElement('select');
      userSel.setAttribute('data-ag-user-theme-select', '1');
      userSel.className = 'ag-ext-theme-select';
      userSel.setAttribute('aria-label', uiStr.extThemesLabel || 'Custom Theme');
      userSel.addEventListener('change', (ev) => {
        window.__ag_handle_user_theme_select_change?.(ev, userSel, group);
      });
      populateUserThemeSingleSelect(userSel, uiStr, effInit, isNativeInit, utList);

      const openDirBtn = document.createElement('button');
      openDirBtn.type = 'button';
      openDirBtn.setAttribute('data-ag-ext-themes-open-btn', '1');
      openDirBtn.className = 'ag-patch-update-btn';
      openDirBtn.textContent = uiStr.extThemesOpenDirBtn || '主题目录 ↗';
      openDirBtn.addEventListener('mouseenter', () => {
        const tip = getSelfUiStrings().extThemesOpenDirTip;
        if (tip) scheduleThemeBtnTooltip(openDirBtn, tip, false);
      });
      openDirBtn.addEventListener('mouseleave', hideThemeBtnTooltip);
      openDirBtn.addEventListener('focus', () => {
        const tip = getSelfUiStrings().extThemesOpenDirTip;
        if (tip) scheduleThemeBtnTooltip(openDirBtn, tip, false);
      });
      openDirBtn.addEventListener('blur', hideThemeBtnTooltip);
      openDirBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        hideThemeBtnTooltip(false);
        const nowTs = Date.now();
        if (openDirBtn.__ag_last_click && nowTs - openDirBtn.__ag_last_click < 260) return;
        openDirBtn.__ag_last_click = nowTs;
        if (!boot.safeMode && typeof window.__agOpenUserThemesDir === 'function') {
          try {
            window.__agOpenUserThemesDir('open');
            openDirBtn.__ag_flash_open = true;
            openDirBtn.textContent = getSelfUiStrings().extThemesOpenedDirBtn || '已打开 ✓';
            setTimeout(() => {
              openDirBtn.__ag_flash_open = false;
              openDirBtn.textContent = getSelfUiStrings().extThemesOpenDirBtn || '主题目录 ↗';
            }, 1400);
          } catch (e) {}
        }
      });

      eRight.appendChild(userSel);
      eRight.appendChild(openDirBtn);
      extRow.appendChild(eLeft);
      extRow.appendChild(eRight);

      const extAnchor = pluginBox.firstElementChild;
      if (extAnchor && extAnchor.parentElement === pluginBox) {
        pluginBox.insertBefore(extRow, extAnchor);
      } else {
        pluginBox.appendChild(extRow);
      }
    }

    function syncAppearanceWarmNightToggle() {
      const currentPreset = document.documentElement.getAttribute('data-ag-preset') || PRESETS.MORANDI;
      const currentDarkPreset = document.documentElement.getAttribute('data-ag-dark-preset') || DEFAULT_DARK_PRESET;
      const isNativePreset = currentPreset === PRESETS.NATIVE;
      const isDarkNow = isCurrentThemeModeDark();

      // 单一真值源：顶排 7 格仅在精确命中对应经典槽位时点亮；激活扩展主题或 user/themes 子主题时顶排 7 格自动全灭零误导
      let activeSlot = PRESETS.MORANDI;
      if (isNativePreset) {
        activeSlot = PRESETS.NATIVE;
      } else if (isDarkNow) {
        activeSlot = currentDarkPreset;
      } else {
        activeSlot = currentPreset;
      }

      const uiStr = getSelfUiStrings();
      let anyFollowSystem = false;
      const groups = document.querySelectorAll('[data-slot="toggle-group"][data-ag-theme-toggle-group="1"]');
      for (let i = 0; i < groups.length; i++) {
        const group = groups[i];
        if (group.getAttribute('data-ag-active-slot') !== activeSlot) {
          group.setAttribute('data-ag-active-slot', activeSlot);
        }
        const sysBtn = group.querySelector('button[data-ag-native-theme-slot="system"]');
        if (isThemeBtnPressed(sysBtn)) {
          anyFollowSystem = true;
        }
        const morandiBtn = group.querySelector('button[data-ag-morandi-btn="1"]');
        const meadowBtn = group.querySelector('button[data-ag-meadow-btn="1"]');
        const forestNightBtn = group.querySelector('button[data-ag-forest-night-btn="1"]');
        const bookBtn = group.querySelector('button[data-ag-warm-night-btn="1"]');

        if (morandiBtn) {
          const moOn = activeSlot === PRESETS.MORANDI;
          if (moOn) {
            if (!morandiBtn.hasAttribute('data-pressed')) morandiBtn.setAttribute('data-pressed', '');
            if (morandiBtn.getAttribute('aria-pressed') !== 'true') morandiBtn.setAttribute('aria-pressed', 'true');
          } else {
            if (morandiBtn.hasAttribute('data-pressed')) morandiBtn.removeAttribute('data-pressed');
            if (morandiBtn.getAttribute('aria-pressed') !== 'false') morandiBtn.setAttribute('aria-pressed', 'false');
          }
        }

        if (meadowBtn) {
          const mdOn = activeSlot === PRESETS.MEADOW;
          if (mdOn) {
            if (!meadowBtn.hasAttribute('data-pressed')) meadowBtn.setAttribute('data-pressed', '');
            if (meadowBtn.getAttribute('aria-pressed') !== 'true') meadowBtn.setAttribute('aria-pressed', 'true');
          } else {
            if (meadowBtn.hasAttribute('data-pressed')) meadowBtn.removeAttribute('data-pressed');
            if (meadowBtn.getAttribute('aria-pressed') !== 'false') meadowBtn.setAttribute('aria-pressed', 'false');
          }
        }

        if (forestNightBtn) {
          const fnOn = activeSlot === DARK_PRESETS.FOREST_NIGHT;
          if (fnOn) {
            if (!forestNightBtn.hasAttribute('data-pressed')) forestNightBtn.setAttribute('data-pressed', '');
            if (forestNightBtn.getAttribute('aria-pressed') !== 'true') forestNightBtn.setAttribute('aria-pressed', 'true');
          } else {
            if (forestNightBtn.hasAttribute('data-pressed')) forestNightBtn.removeAttribute('data-pressed');
            if (forestNightBtn.getAttribute('aria-pressed') !== 'false') forestNightBtn.setAttribute('aria-pressed', 'false');
          }
        }

        if (bookBtn) {
          const bookOn = activeSlot === DARK_PRESETS.CLAUDE_WARM;
          if (bookOn) {
            if (!bookBtn.hasAttribute('data-pressed')) bookBtn.setAttribute('data-pressed', '');
            if (bookBtn.getAttribute('aria-pressed') !== 'true') bookBtn.setAttribute('aria-pressed', 'true');
          } else {
            if (bookBtn.hasAttribute('data-pressed')) bookBtn.removeAttribute('data-pressed');
            if (bookBtn.getAttribute('aria-pressed') !== 'false') bookBtn.setAttribute('aria-pressed', 'false');
          }
        }

        if (sysBtn) {
          const wantSysAria = uiStr.themeTooltips.native;
          if (sysBtn.getAttribute('aria-label') !== wantSysAria) {
            sysBtn.setAttribute('aria-label', wantSysAria);
          }
          const agyGlyph = sysBtn.querySelector('path[data-ag-agy-glyph="1"]');
          const gradId = sysBtn.getAttribute('data-ag-grad-id');
          if (agyGlyph) {
            const wantFill = activeSlot === PRESETS.NATIVE && gradId ? `url(#${gradId})` : 'currentColor';
            if (agyGlyph.getAttribute('fill') !== wantFill) {
              agyGlyph.setAttribute('fill', wantFill);
            }
          }
        }
        const lightBtn = group.querySelector('button[data-ag-native-theme-slot="light"]');
        if (lightBtn) {
          const wantLightAria = uiStr.themeTooltips.absolutely;
          if (lightBtn.getAttribute('aria-label') !== wantLightAria) {
            lightBtn.setAttribute('aria-label', wantLightAria);
          }
        }
        if (morandiBtn) {
          const wantMoAria = uiStr.themeTooltips.morandi;
          if (morandiBtn.getAttribute('aria-label') !== wantMoAria) {
            morandiBtn.setAttribute('aria-label', wantMoAria);
          }
        }
        if (meadowBtn) {
          const wantMdAria = uiStr.themeTooltips.meadow;
          if (meadowBtn.getAttribute('aria-label') !== wantMdAria) {
            meadowBtn.setAttribute('aria-label', wantMdAria);
          }
        }
        if (forestNightBtn) {
          const wantFnAria = uiStr.themeTooltips.forestNight;
          if (forestNightBtn.getAttribute('aria-label') !== wantFnAria) {
            forestNightBtn.setAttribute('aria-label', wantFnAria);
          }
        }
        if (bookBtn) {
          const wantBookAria = uiStr.themeTooltips.warmDark;
          if (bookBtn.getAttribute('aria-label') !== wantBookAria) {
            bookBtn.setAttribute('aria-label', wantBookAria);
          }
        }
        const darkBtn = group.querySelector('button[data-ag-native-theme-slot="dark"]');
        if (darkBtn) {
          const wantDarkAria = uiStr.themeTooltips.onyx;
          if (darkBtn.getAttribute('aria-label') !== wantDarkAria) {
            darkBtn.setAttribute('aria-label', wantDarkAria);
          }
        }
      }

      const activeLangSlot = isUiEnglish() ? 'en' : 'target';
      const wantRowLabel = uiStr.rowLabel;
      const officialLangSwitchVisible = Boolean(document.getElementById('appearance-language')) || isOfficialLanguageSwitchActive();
      const langRows = document.querySelectorAll('[data-ag-lang-row="1"]');
      if (officialLangSwitchVisible) {
        for (let i = 0; i < langRows.length; i++) {
          langRows[i].remove();
        }
      } else {
        for (let i = 0; i < langRows.length; i++) {
          const row = langRows[i];
          const lbl = row.querySelector('[data-ag-lang-row-label="1"]');
          if (lbl && lbl.textContent !== wantRowLabel) {
            lbl.textContent = wantRowLabel;
          }
          const bridgeNote = row.querySelector('[data-ag-lang-bridge-note="1"]');
          if (bridgeNote) bridgeNote.remove();
          const lGroup = row.querySelector('[data-ag-lang-toggle-group="1"]');
          if (lGroup) {
            if (lGroup.getAttribute('data-ag-active-lang') !== activeLangSlot) {
              lGroup.setAttribute('data-ag-active-lang', activeLangSlot);
            }
            const enBtn = lGroup.querySelector('button[data-ag-lang-btn="en"]');
            const tgtBtn = lGroup.querySelector('button[data-ag-lang-btn="target"]');
            if (enBtn) {
              const enOn = activeLangSlot === 'en';
              const wantEnAria = uiStr.enTooltip;
              if (enBtn.getAttribute('aria-label') !== wantEnAria) enBtn.setAttribute('aria-label', wantEnAria);
              if (enBtn.getAttribute('aria-pressed') !== String(enOn)) enBtn.setAttribute('aria-pressed', String(enOn));
            }
            if (tgtBtn) {
              const tgtOn = activeLangSlot === 'target';
              if (tgtBtn.getAttribute('aria-pressed') !== String(tgtOn)) tgtBtn.setAttribute('aria-pressed', String(tgtOn));
            }
          }
        }
      }

      const polishOn = isI18nPolishEnabled();
      const zhSimpActive = isEffectiveSimplifiedChinese();
      const slotInfo = window.__ag_i18n_custom_slot || {};
      const customRuleCount = Number(slotInfo.customEntryCount) || 0;
      const parseErrors = Array.isArray(slotInfo.parseErrors) ? slotInfo.parseErrors : [];
      const skippedCount = Number(window.__ag_catalog_overlay_state?.skippedInvalidCount) || 0;
      const wantPolishDesc =
        (uiStr.i18nPolishDesc || '') + (!zhSimpActive && uiStr.i18nPolishInactiveSuffix ? uiStr.i18nPolishInactiveSuffix : '');
      const polishRows = document.querySelectorAll('[data-ag-i18n-polish-row="1"]');
      for (let i = 0; i < polishRows.length; i++) {
        const row = polishRows[i];
        const lbl = row.querySelector('[data-ag-i18n-polish-label="1"]');
        if (lbl && uiStr.i18nPolishLabel && lbl.textContent !== uiStr.i18nPolishLabel) {
          lbl.textContent = uiStr.i18nPolishLabel;
        }
        const badge = row.querySelector('[data-ag-i18n-custom-badge="1"]');
        if (badge) {
          if (parseErrors.length > 0 && uiStr.i18nPolishParseErrBadge) {
            const wantErr = uiStr.i18nPolishParseErrBadge;
            if (badge.textContent !== wantErr) badge.textContent = wantErr;
            badge.className = 'ag-tier-badge ag-tier-badge--warn';
            badge.setAttribute(
              'data-ag-badge-tip',
              parseErrors.map((e) => `${e.file}: ${e.message}`).join(' | ')
            );
            if (badge.hasAttribute('hidden')) badge.removeAttribute('hidden');
          } else if (customRuleCount > 0 && uiStr.i18nPolishCustomBadge) {
            const wantBadge =
              uiStr.i18nPolishCustomBadge.replace('{n}', String(customRuleCount)) +
              (skippedCount > 0 && uiStr.i18nPolishSkippedSuffix
                ? uiStr.i18nPolishSkippedSuffix.replace('{n}', String(skippedCount))
                : '');
            if (badge.textContent !== wantBadge) badge.textContent = wantBadge;
            badge.className = 'ag-tier-badge ag-tier-badge--active';
            badge.removeAttribute('data-ag-badge-tip');
            if (badge.hasAttribute('hidden')) badge.removeAttribute('hidden');
          } else {
            badge.removeAttribute('data-ag-badge-tip');
            if (!badge.hasAttribute('hidden')) badge.setAttribute('hidden', '');
          }
        }
        const desc = row.querySelector('[data-ag-i18n-polish-desc="1"]');
        if (desc && desc.textContent !== wantPolishDesc) {
          desc.textContent = wantPolishDesc;
        }
        const editBtn = row.querySelector('[data-ag-i18n-edit-btn="1"]');
        if (editBtn && !editBtn.__ag_flash_open && uiStr.i18nEditDictBtn && editBtn.textContent !== uiStr.i18nEditDictBtn) {
          editBtn.textContent = uiStr.i18nEditDictBtn;
        }
        const sw = row.querySelector('[data-ag-i18n-polish-switch="1"]');
        if (sw) {
          if (sw.getAttribute('aria-checked') !== String(polishOn)) {
            sw.setAttribute('aria-checked', String(polishOn));
          }
          if (uiStr.i18nPolishLabel && sw.getAttribute('aria-label') !== uiStr.i18nPolishLabel) {
            sw.setAttribute('aria-label', uiStr.i18nPolishLabel);
          }
        }
      }

      if (currentPreset !== PRESETS.NATIVE && !isUserCustomThemeId(currentPreset)) {
        if (window.__ag_last_builtin_light !== currentPreset) {
          window.__ag_last_builtin_light = currentPreset;
          try {
            Storage.prototype.setItem.call(localStorage, 'theme-last-builtin-light', currentPreset);
          } catch (e) {}
        }
      }
      if (!isUserCustomThemeId(currentDarkPreset)) {
        if (window.__ag_last_builtin_dark !== currentDarkPreset) {
          window.__ag_last_builtin_dark = currentDarkPreset;
          try {
            Storage.prototype.setItem.call(localStorage, 'theme-last-builtin-dark', currentDarkPreset);
          } catch (e) {}
        }
      }

      const userThemesInfo = window.__ag_user_themes_slot || {};
      const userThemesList = Array.isArray(userThemesInfo.themes) ? userThemesInfo.themes : [];
      const userThemesParseErrors = Array.isArray(userThemesInfo.parseErrors) ? userThemesInfo.parseErrors : [];
      const hasUserThemes = userThemesList.length > 0 || userThemesParseErrors.length > 0;
      if (!hasUserThemes) {
        document.querySelectorAll('[data-ag-ext-themes-row="1"]').forEach((el) => el.remove());
      } else {
        for (let i = 0; i < groups.length; i++) {
          const g = groups[i];
          const tRow = g.closest ? g.closest('.agy-card > div') : null;
          const crd = tRow ? tRow.parentElement : null;
          const pBox = crd ? crd.querySelector('[data-ag-plugin-settings-box="1"]') : null;
          if (pBox && !pBox.querySelector('[data-ag-ext-themes-row="1"]')) {
            mountUserThemesSlotRowIfNeeded(pBox, tRow, g);
          }
        }
        const activeEffPreset = isDarkNow ? currentDarkPreset : currentPreset;
        const isUserCustomActiveNow =
          !isNativePreset && userThemesList.some((t) => t && t.id === activeEffPreset);
        const extThemeRows = document.querySelectorAll('[data-ag-ext-themes-row="1"]');
        for (let i = 0; i < extThemeRows.length; i++) {
          const row = extThemeRows[i];
          const lbl = row.querySelector('[data-ag-ext-themes-label="1"]');
          if (lbl && uiStr.extThemesLabel && lbl.textContent !== uiStr.extThemesLabel) {
            lbl.textContent = uiStr.extThemesLabel;
          }
          const desc = row.querySelector('[data-ag-ext-themes-desc="1"]');
          if (desc && uiStr.extThemesDesc && desc.textContent !== uiStr.extThemesDesc) {
            desc.textContent = uiStr.extThemesDesc;
          }
          const badge = row.querySelector('[data-ag-ext-themes-badge="1"]');
          if (badge) {
            if (userThemesParseErrors.length > 0 && uiStr.extThemesParseErrBadge) {
              if (badge.textContent !== uiStr.extThemesParseErrBadge) {
                badge.textContent = uiStr.extThemesParseErrBadge;
              }
              badge.className = 'ag-tier-badge ag-tier-badge--warn';
              badge.setAttribute(
                'data-ag-badge-tip',
                userThemesParseErrors.map((e) => `${e.file}: ${e.message}`).join(' | ')
              );
              if (badge.hasAttribute('hidden')) badge.removeAttribute('hidden');
            } else if (isUserCustomActiveNow && uiStr.extThemesActiveBadge) {
              if (badge.textContent !== uiStr.extThemesActiveBadge) {
                badge.textContent = uiStr.extThemesActiveBadge;
              }
              badge.className = 'ag-tier-badge ag-tier-badge--active';
              badge.removeAttribute('data-ag-badge-tip');
              if (badge.hasAttribute('hidden')) badge.removeAttribute('hidden');
            } else if (userThemesList.length > 0 && uiStr.extThemesCountBadge) {
              const wantCnt = uiStr.extThemesCountBadge.replace('{n}', () => String(userThemesList.length));
              if (badge.textContent !== wantCnt) badge.textContent = wantCnt;
              badge.className = 'ag-tier-badge ag-tier-badge--muted';
              badge.removeAttribute('data-ag-badge-tip');
              if (badge.hasAttribute('hidden')) badge.removeAttribute('hidden');
            } else {
              badge.removeAttribute('data-ag-badge-tip');
              if (!badge.hasAttribute('hidden')) badge.setAttribute('hidden', '');
            }
          }
          const userSel = row.querySelector('[data-ag-user-theme-select="1"]');
          if (userSel && uiStr.extThemesLabel && userSel.getAttribute('aria-label') !== uiStr.extThemesLabel) {
            userSel.setAttribute('aria-label', uiStr.extThemesLabel);
          }
          populateUserThemeSingleSelect(userSel, uiStr, activeEffPreset, isNativePreset, userThemesList);
          const openBtn = row.querySelector('[data-ag-ext-themes-open-btn="1"]');
          if (openBtn && !openBtn.__ag_flash_open && uiStr.extThemesOpenDirBtn && openBtn.textContent !== uiStr.extThemesOpenDirBtn) {
            openBtn.textContent = uiStr.extThemesOpenDirBtn;
          }
        }
      }

      const wantFollowDesc = formatFollowSystemDesc(uiStr, currentPreset, currentDarkPreset);
      const sysFollowRows = document.querySelectorAll('[data-ag-sys-follow-row="1"]');
      for (let i = 0; i < sysFollowRows.length; i++) {
        const row = sysFollowRows[i];
        const card = row.parentElement;
        const cardSysBtn = card ? card.querySelector('button[data-ag-native-theme-slot="system"]') : null;
        const isFollowSystem = cardSysBtn ? isThemeBtnPressed(cardSysBtn) : anyFollowSystem;
        const lbl = row.querySelector('[data-ag-sys-follow-label="1"]');
        if (lbl && lbl.textContent !== uiStr.followSystemLabel) {
          lbl.textContent = uiStr.followSystemLabel;
        }
        const desc = row.querySelector('[data-ag-sys-follow-desc="1"]');
        if (desc && desc.textContent !== wantFollowDesc) {
          desc.textContent = wantFollowDesc;
        }
        const sw = row.querySelector('[data-ag-sys-follow-switch="1"]');
        if (sw) {
          if (sw.getAttribute('aria-checked') !== String(isFollowSystem)) {
            sw.setAttribute('aria-checked', String(isFollowSystem));
          }
          if (sw.getAttribute('aria-label') !== uiStr.followSystemLabel) {
            sw.setAttribute('aria-label', uiStr.followSystemLabel);
          }
        }
      }

      const metricsOfficialBtnOn = MODULES.metricsOfficialBtn !== false;
      const metricsOfficialBtnRows = document.querySelectorAll('[data-ag-metrics-official-btn-row="1"]');
      for (let i = 0; i < metricsOfficialBtnRows.length; i++) {
        const row = metricsOfficialBtnRows[i];
        const lbl = row.querySelector('[data-ag-metrics-official-btn-label="1"]');
        if (lbl && lbl.textContent !== uiStr.metricsOfficialBtnLabel) {
          lbl.textContent = uiStr.metricsOfficialBtnLabel;
        }
        const desc = row.querySelector('[data-ag-metrics-official-btn-desc="1"]');
        if (desc && desc.textContent !== uiStr.metricsOfficialBtnDesc) {
          desc.textContent = uiStr.metricsOfficialBtnDesc;
        }
        const sw = row.querySelector('[data-ag-metrics-official-btn-switch="1"]');
        if (sw) {
          if (sw.getAttribute('aria-checked') !== String(metricsOfficialBtnOn)) {
            sw.setAttribute('aria-checked', String(metricsOfficialBtnOn));
          }
          if (sw.getAttribute('aria-label') !== uiStr.metricsOfficialBtnLabel) {
            sw.setAttribute('aria-label', uiStr.metricsOfficialBtnLabel);
          }
        }
      }

      const quotaEnableOn = MODULES.quotaBar === true;
      const quotaEnableRows = document.querySelectorAll('[data-ag-quota-enable-row="1"]');
      for (let i = 0; i < quotaEnableRows.length; i++) {
        const row = quotaEnableRows[i];
        const lbl = row.querySelector('[data-ag-quota-enable-label="1"]');
        if (lbl && lbl.textContent !== uiStr.quotaBarEnableLabel) {
          lbl.textContent = uiStr.quotaBarEnableLabel;
        }
        const desc = row.querySelector('[data-ag-quota-enable-desc="1"]');
        if (desc && desc.textContent !== uiStr.quotaBarEnableDesc) {
          desc.textContent = uiStr.quotaBarEnableDesc;
        }
        const sw = row.querySelector('[data-ag-quota-enable-switch="1"]');
        if (sw) {
          if (sw.getAttribute('aria-checked') !== String(quotaEnableOn)) {
            sw.setAttribute('aria-checked', String(quotaEnableOn));
          }
          if (sw.getAttribute('aria-label') !== uiStr.quotaBarEnableLabel) {
            sw.setAttribute('aria-label', uiStr.quotaBarEnableLabel);
          }
        }
      }

      const curTokenIconStyle = window.__ag_token_icon_style === 'color' ? 'color' : 'monochrome';
      const tokenIconRows = document.querySelectorAll('[data-ag-token-icon-row="1"]');
      for (let i = 0; i < tokenIconRows.length; i++) {
        const row = tokenIconRows[i];
        const lbl = row.querySelector('[data-ag-token-icon-label="1"]');
        if (lbl && lbl.textContent !== uiStr.tokenIconLabel) {
          lbl.textContent = uiStr.tokenIconLabel;
        }
        const grp = row.querySelector('[data-ag-token-icon-group="1"]');
        if (grp) {
          if (grp.getAttribute('data-ag-active-icon') !== curTokenIconStyle) {
            grp.setAttribute('data-ag-active-icon', curTokenIconStyle);
          }
          const colorBtn = grp.querySelector('button[data-ag-token-icon-btn="color"]');
          if (colorBtn) {
            if (colorBtn.textContent !== uiStr.tokenIconColor) colorBtn.textContent = uiStr.tokenIconColor;
            if (colorBtn.getAttribute('aria-label') !== uiStr.tokenIconColorTip) {
              colorBtn.setAttribute('aria-label', uiStr.tokenIconColorTip);
            }
            const pressed = String(curTokenIconStyle === 'color');
            if (colorBtn.getAttribute('aria-pressed') !== pressed) colorBtn.setAttribute('aria-pressed', pressed);
          }
          const monoBtn = grp.querySelector('button[data-ag-token-icon-btn="monochrome"]');
          if (monoBtn) {
            if (monoBtn.textContent !== uiStr.tokenIconMono) monoBtn.textContent = uiStr.tokenIconMono;
            if (monoBtn.getAttribute('aria-label') !== uiStr.tokenIconMonoTip) {
              monoBtn.setAttribute('aria-label', uiStr.tokenIconMonoTip);
            }
            const pressed = String(curTokenIconStyle === 'monochrome');
            if (monoBtn.getAttribute('aria-pressed') !== pressed) monoBtn.setAttribute('aria-pressed', pressed);
          }
        }
      }

      if (typeof syncAllAppearanceUpdateUi === 'function') {
        syncAllAppearanceUpdateUi();
      }
      if (typeof syncAdvancedAndBaseThemeHierarchyUi === 'function') {
        syncAdvancedAndBaseThemeHierarchyUi();
      }
      if (typeof syncUsagePageTokenAnalyticsCard === 'function') {
        syncUsagePageTokenAnalyticsCard();
      }
    }

    window.__ag_auto_yield_to_base_theme = () => {
      if (document.documentElement?.getAttribute('data-ag-preset') === PRESETS.NATIVE) return;
      setRuntimeLightPreset(PRESETS.NATIVE, true);
      requestAnimationFrame(() => {
        if (typeof window.__ag_sync_warm_night_btn_fn === 'function') {
          window.__ag_sync_warm_night_btn_fn();
        }
      });
    };

    window.__ag_handle_native_theme_btn_hover = (btn, slot, entering) => {
      if (!entering) {
        hideThemeBtnTooltip(false);
        return;
      }
      if (slot === 'system') {
        scheduleThemeBtnTooltip(btn, getSelfUiStrings().themeTooltips.native, true);
      } else if (slot === 'light') {
        scheduleThemeBtnTooltip(btn, getSelfUiStrings().themeTooltips.absolutely, true);
      } else if (slot === 'dark') {
        scheduleThemeBtnTooltip(btn, getSelfUiStrings().themeTooltips.onyx, true);
      }
    };

    window.__ag_handle_sys_follow_toggle = (ev, group) => {
      if (ev) {
        ev.preventDefault();
        ev.stopPropagation();
      }
      hideThemeBtnTooltip(false);
      const targetGroup =
        group && group.isConnected
          ? group
          : ev?.currentTarget?.closest?.('.agy-card')?.querySelector('[data-slot="toggle-group"][data-ag-theme-toggle-group="1"]');
      if (!targetGroup) return;
      const sysBtn = targetGroup.querySelector('button[data-ag-native-theme-slot="system"]');
      const lightBtn = targetGroup.querySelector('button[data-ag-native-theme-slot="light"]');
      const darkBtn = targetGroup.querySelector('button[data-ag-native-theme-slot="dark"]');
      if (!sysBtn) return;

      if (!isThemeBtnPressed(sysBtn)) {
        window.__ag_internal_sys_click = true;
        try {
          sysBtn.click();
        } finally {
          window.__ag_internal_sys_click = false;
        }
      } else if (isCurrentThemeModeDark() && darkBtn) {
        if (document.documentElement.getAttribute('data-ag-preset') === PRESETS.NATIVE) {
          setRuntimeLightPreset(window.__ag_last_non_native_light || PRESETS.MORANDI, true);
          setRuntimeDarkPreset(
            document.documentElement.getAttribute('data-ag-dark-preset') || DEFAULT_DARK_PRESET,
            true
          );
        }
        window.__ag_internal_moon_click = true;
        try {
          darkBtn.click();
        } finally {
          window.__ag_internal_moon_click = false;
        }
      } else if (lightBtn) {
        window.__ag_internal_sun_click = true;
        try {
          lightBtn.click();
        } finally {
          window.__ag_internal_sun_click = false;
        }
      }
      requestAnimationFrame(() => {
        if (typeof window.__ag_sync_warm_night_btn_fn === 'function') {
          window.__ag_sync_warm_night_btn_fn();
        }
      });
    };

    window.__ag_handle_native_theme_btn_click = (ev, btn, slot) => {
      if (typeof ev === 'string') {
        slot = ev;
        ev = null;
        btn = null;
      }
      if (slot === 'system' && window.__ag_internal_sys_click) return;
      if (slot === 'light' && window.__ag_internal_sun_click) return;
      if (slot === 'dark' && window.__ag_internal_moon_click) return;
      if (btn) {
        keepSuppressNativeTooltip(btn);
        hideThemeBtnTooltip(true);
      } else {
        hideThemeBtnTooltip(false);
      }

      const group = btn && btn.closest ? btn.closest('[data-slot="toggle-group"]') : null;
      const sysBtn = group ? group.querySelector('button[data-ag-native-theme-slot="system"]') : null;
      const isFollowSystem = isThemeBtnPressed(sysBtn);
      const isDarkNow = isCurrentThemeModeDark();

      // 若目标原生按钮已处于按下态，或在「跟随系统」开启时点击当前同极性预设，拦截多余 click 保持系统跟随不退出
      const alreadyPressed = isThemeBtnPressed(btn);
      const shouldIntercept =
        slot === 'system' ||
        alreadyPressed ||
        (slot === 'light' && isFollowSystem && !isDarkNow) ||
        (slot === 'dark' && isFollowSystem && isDarkNow);
      if (shouldIntercept && ev) {
        ev.preventDefault();
        ev.stopPropagation();
      }

      if (slot === 'system') {
        setRuntimeLightPreset(PRESETS.NATIVE, true);
        const liveLightBtn = group ? group.querySelector('button[data-ag-native-theme-slot="light"]') : null;
        const sunPressed = isThemeBtnPressed(liveLightBtn);
        if (liveLightBtn && !isFollowSystem && !sunPressed) {
          window.__ag_internal_sun_click = true;
          try {
            liveLightBtn.click();
          } finally {
            window.__ag_internal_sun_click = false;
          }
        }
      } else if (slot === 'light') {
        setRuntimeLightPreset(PRESETS.ABSOLUTELY, true);
      } else if (slot === 'dark') {
        if (document.documentElement.getAttribute('data-ag-preset') === PRESETS.NATIVE) {
          setRuntimeLightPreset(window.__ag_last_non_native_light || PRESETS.MORANDI, true);
        }
        setRuntimeDarkPreset(DARK_PRESETS.ONYX, true);
      }
      requestAnimationFrame(() => {
        if (typeof window.__ag_sync_warm_night_btn_fn === 'function') {
          window.__ag_sync_warm_night_btn_fn();
        }
      });
    };

    window.__ag_handle_custom_theme_btn_click = (ev, group, kind, explicitPolarity, keepFollowSystem = false) => {
      if (ev) {
        ev.preventDefault();
        ev.stopPropagation();
      }
      hideThemeBtnTooltip();
      const targetGroup =
        group && group.isConnected
          ? group
          : document.querySelector('[data-slot="toggle-group"][data-ag-theme-toggle-group="1"]');
      const sysBtn = targetGroup ? targetGroup.querySelector('button[data-ag-native-theme-slot="system"]') : null;
      const isFollowSystem = isThemeBtnPressed(sysBtn);
      const isDarkNow = isCurrentThemeModeDark();

      if (kind === PRESETS.NATIVE) {
        window.__ag_auto_yield_to_base_theme?.();
        return;
      }

      const isLightTarget =
        explicitPolarity === 'light' ||
        kind === PRESETS.ABSOLUTELY ||
        kind === PRESETS.MORANDI ||
        kind === PRESETS.MEADOW ||
        kind === PRESETS.CLAUDE_PUREWHITE ||
        kind === PRESETS.VINTAGE_DEEP ||
        Boolean(typeof findRegisteredChuanbanThemeEntry === 'function' && findRegisteredChuanbanThemeEntry(kind, 'light'));
      const isDarkTarget =
        !isLightTarget &&
        (explicitPolarity === 'dark' ||
          kind === DARK_PRESETS.ONYX ||
          kind === DARK_PRESETS.CLAUDE_WARM ||
          kind === DARK_PRESETS.FOREST_NIGHT ||
          Boolean(typeof findRegisteredChuanbanThemeEntry === 'function' && findRegisteredChuanbanThemeEntry(kind, 'dark')));

      if (isLightTarget) {
        setRuntimeLightPreset(kind, true);
        if (!(keepFollowSystem && isFollowSystem)) {
          const liveLightBtn = targetGroup ? targetGroup.querySelector('button[data-ag-native-theme-slot="light"]') : null;
          const sunPressed = isThemeBtnPressed(liveLightBtn);
          if (liveLightBtn && !sunPressed && !(isFollowSystem && !isDarkNow)) {
            window.__ag_internal_sun_click = true;
            try {
              liveLightBtn.click();
            } finally {
              window.__ag_internal_sun_click = false;
            }
          }
        }
      } else if (isDarkTarget) {
        if (document.documentElement.getAttribute('data-ag-preset') === PRESETS.NATIVE) {
          setRuntimeLightPreset(window.__ag_last_non_native_light || PRESETS.MORANDI, true);
        }
        setRuntimeDarkPreset(kind, true);
        if (!(keepFollowSystem && isFollowSystem)) {
          const liveDarkBtn = targetGroup ? targetGroup.querySelector('button[data-ag-native-theme-slot="dark"]') : null;
          const moonPressed = isThemeBtnPressed(liveDarkBtn);
          if (liveDarkBtn && !moonPressed && !(isFollowSystem && isDarkNow)) {
            window.__ag_internal_moon_click = true;
            try {
              liveDarkBtn.click();
            } finally {
              window.__ag_internal_moon_click = false;
            }
          }
        }
      }
      requestAnimationFrame(() => {
        if (typeof window.__ag_sync_warm_night_btn_fn === 'function') {
          window.__ag_sync_warm_night_btn_fn();
        }
      });
    };

    function mountWarmNightBtnOnGroup(group) {
      const slots = identifyNativeThemeButtons(group);
      if (!slots) {
        group.setAttribute('data-ag-theme-toggle-group', '0');
        return false;
      }
      const { sysBtn, lightBtn, darkBtn } = slots;
      group.setAttribute('data-ag-theme-toggle-group', '1');
      sysBtn.setAttribute('data-ag-native-theme-slot', 'system');
      lightBtn.setAttribute('data-ag-native-theme-slot', 'light');
      darkBtn.setAttribute('data-ag-native-theme-slot', 'dark');

      const svgNS = 'http://www.w3.org/2000/svg';

      // 第 1 格：无损保留 React 原生 svg（由 CSS 隐藏），追加 Antigravity 官方流线 A 形标志
      if (!sysBtn.querySelector('svg[data-ag-agy-logo="1"]')) {
        const origSysSvg = sysBtn.querySelector('svg');
        if (origSysSvg && origSysSvg.parentNode) {
          if (sysBtn.__ag_orig_sys_aria === undefined) {
            sysBtn.__ag_orig_sys_aria = sysBtn.getAttribute('aria-label') || '';
          }
          const gradId = 'ag-agy-grad-' + Math.random().toString(36).slice(2, 9);
          sysBtn.setAttribute('data-ag-grad-id', gradId);
          const agySvg = document.createElementNS(svgNS, 'svg');
          agySvg.setAttribute('xmlns', svgNS);
          agySvg.setAttribute('data-ag-agy-logo', '1');
          agySvg.setAttribute('width', '16');
          agySvg.setAttribute('height', '16');
          agySvg.setAttribute('viewBox', '0 0 24 24');
          agySvg.setAttribute('fill', 'none');
          agySvg.setAttribute('aria-hidden', 'true');
          const defs = document.createElementNS(svgNS, 'defs');
          const grad = document.createElementNS(svgNS, 'linearGradient');
          grad.setAttribute('id', gradId);
          grad.setAttribute('x1', '4');
          grad.setAttribute('y1', '20');
          grad.setAttribute('x2', '18');
          grad.setAttribute('y2', '4');
          grad.setAttribute('gradientUnits', 'userSpaceOnUse');
          const stops = [
            ['0%', '#3B82F6'],
            ['46%', '#34A853'],
            ['78%', '#FBBC05'],
            ['100%', '#EA4335']
          ];
          for (let s = 0; s < stops.length; s++) {
            const st = document.createElementNS(svgNS, 'stop');
            st.setAttribute('offset', stops[s][0]);
            st.setAttribute('stop-color', stops[s][1]);
            grad.appendChild(st);
          }
          defs.appendChild(grad);
          const glyphPath = document.createElementNS(svgNS, 'path');
          glyphPath.setAttribute('data-ag-agy-glyph', '1');
          glyphPath.setAttribute('d', AGY_BRAND_GLYPH_PATH);
          glyphPath.setAttribute('fill', 'currentColor');
          agySvg.appendChild(defs);
          agySvg.appendChild(glyphPath);
          origSysSvg.parentNode.appendChild(agySvg);
        }
      }
      sysBtn.setAttribute('aria-label', getSelfUiStrings().themeTooltips.native);
      if (sysBtn.hasAttribute('title')) sysBtn.removeAttribute('title');

      // 第 2 格：无损保留 React 原生 svg（由 CSS 隐藏），追加「Absolutely！」仿 Claude 放射性星芒标志
      if (!lightBtn.querySelector('svg[data-ag-claude-spark="1"]')) {
        const origSvg = lightBtn.querySelector('svg');
        if (origSvg && origSvg.parentNode) {
          if (lightBtn.__ag_orig_light_aria === undefined) {
            lightBtn.__ag_orig_light_aria = lightBtn.getAttribute('aria-label') || '';
          }
          const sparkSvg = document.createElementNS(svgNS, 'svg');
          sparkSvg.setAttribute('xmlns', svgNS);
          sparkSvg.setAttribute('data-ag-claude-spark', '1');
          sparkSvg.setAttribute('width', '16');
          sparkSvg.setAttribute('height', '16');
          sparkSvg.setAttribute('viewBox', '0 0 24 24');
          sparkSvg.setAttribute('fill', 'none');
          sparkSvg.setAttribute('aria-hidden', 'true');
          const coreCircle = document.createElementNS(svgNS, 'circle');
          coreCircle.setAttribute('cx', '12');
          coreCircle.setAttribute('cy', '12');
          coreCircle.setAttribute('r', '2.3');
          coreCircle.setAttribute('fill', 'currentColor');
          const raysPath = document.createElementNS(svgNS, 'path');
          raysPath.setAttribute('d', CLAUDE_SPARK_RAYS_PATH);
          raysPath.setAttribute('stroke', 'currentColor');
          raysPath.setAttribute('stroke-width', '1.95');
          raysPath.setAttribute('stroke-linecap', 'round');
          sparkSvg.appendChild(coreCircle);
          sparkSvg.appendChild(raysPath);
          origSvg.parentNode.appendChild(sparkSvg);
        }
      }
      lightBtn.setAttribute('aria-label', getSelfUiStrings().themeTooltips.absolutely);
      if (lightBtn.hasAttribute('title')) lightBtn.removeAttribute('title');

      // 第 5 格：统一深色槽位多语无障碍标签与自定义提示气泡（兼容 EN / 目标语实时切换与卸载还原）
      if (darkBtn.__ag_orig_dark_aria === undefined) {
        darkBtn.__ag_orig_dark_aria = darkBtn.getAttribute('aria-label') || '';
      }
      darkBtn.setAttribute('aria-label', getSelfUiStrings().themeTooltips.onyx);
      if (darkBtn.hasAttribute('title')) darkBtn.removeAttribute('title');

      // 统一动态委托事件，杜绝热更新后旧闭包残留与重复绑定
      const bindNativeSlotOnce = (btn, slot) => {
        if (!btn.__ag_delegated_hover_v4 && (slot === 'system' || slot === 'light' || slot === 'dark')) {
          btn.__ag_delegated_hover_v4 = true;
          if (!btn.__ag_delegated_slot_v3 || slot === 'dark') {
            btn.addEventListener('mouseenter', () => {
              window.__ag_handle_native_theme_btn_hover?.(btn, slot, true);
            });
            btn.addEventListener('mouseleave', () => {
              window.__ag_handle_native_theme_btn_hover?.(btn, slot, false);
            });
            btn.addEventListener('focus', () => {
              window.__ag_handle_native_theme_btn_hover?.(btn, slot, true);
            });
            btn.addEventListener('blur', () => {
              window.__ag_handle_native_theme_btn_hover?.(btn, slot, false);
            });
          }
        }
        if (btn.__ag_delegated_slot_v3) return;
        btn.__ag_delegated_slot_v3 = true;
        btn.addEventListener(
          'click',
          (ev) => {
            window.__ag_handle_native_theme_btn_click?.(ev, btn, slot);
          },
          true
        );
      };
      bindNativeSlotOnce(sysBtn, 'system');
      bindNativeSlotOnce(lightBtn, 'light');
      bindNativeSlotOnce(darkBtn, 'dark');

      if (window.__ag_appearance_btn_attr_observer) {
        try {
          window.__ag_appearance_btn_attr_observer.observe(sysBtn, {
            attributes: true,
            attributeFilter: ['data-pressed', 'aria-pressed']
          });
          window.__ag_appearance_btn_attr_observer.observe(lightBtn, {
            attributes: true,
            attributeFilter: ['data-pressed', 'aria-pressed']
          });
          window.__ag_appearance_btn_attr_observer.observe(darkBtn, {
            attributes: true,
            attributeFilter: ['data-pressed', 'aria-pressed']
          });
        } catch (e) {}
      }

      // 第 3 格：在原本书卷的位置新添「MO」按钮（默认激活：莫兰迪色）
      let morandiBtn = group.querySelector('button[data-ag-morandi-btn="1"]');
      if (!morandiBtn) {
        morandiBtn = document.createElement('button');
        morandiBtn.type = 'button';
        morandiBtn.setAttribute('data-ag-morandi-btn', '1');
        morandiBtn.setAttribute('aria-label', getSelfUiStrings().themeTooltips.morandi);
        morandiBtn.setAttribute('aria-pressed', 'false');
        morandiBtn.className = lightBtn.className;

        const moSpan = document.createElement('span');
        moSpan.className = 'shrink-0 flex items-center';
        const moSvg = document.createElementNS(svgNS, 'svg');
        moSvg.setAttribute('xmlns', svgNS);
        moSvg.setAttribute('width', '18');
        moSvg.setAttribute('height', '16');
        moSvg.setAttribute('viewBox', '0 0 22 16');
        moSvg.setAttribute('fill', 'currentColor');
        moSvg.setAttribute('aria-hidden', 'true');
        const pathM = document.createElementNS(svgNS, 'path');
        pathM.setAttribute('d', MO_BADGE_PATH_M);
        const pathO = document.createElementNS(svgNS, 'path');
        pathO.setAttribute('d', MO_BADGE_PATH_O);
        pathO.setAttribute('fill-rule', 'evenodd');
        moSvg.appendChild(pathM);
        moSvg.appendChild(pathO);
        moSpan.appendChild(moSvg);
        morandiBtn.appendChild(moSpan);

        morandiBtn.addEventListener('mouseenter', () => {
          scheduleThemeBtnTooltip(morandiBtn, getSelfUiStrings().themeTooltips.morandi, false);
        });
        morandiBtn.addEventListener('mouseleave', hideThemeBtnTooltip);
        morandiBtn.addEventListener('focus', () => {
          scheduleThemeBtnTooltip(morandiBtn, getSelfUiStrings().themeTooltips.morandi, false);
        });
        morandiBtn.addEventListener('blur', hideThemeBtnTooltip);
        morandiBtn.addEventListener('click', (ev) => {
          window.__ag_handle_custom_theme_btn_click?.(ev, group, PRESETS.MORANDI);
        });

        group.appendChild(morandiBtn);
      }

      // 第 4 格：「草墨石砚（meadow）」浅色独立皮肤按钮（单叶新芽线性图标）
      let meadowBtn = group.querySelector('button[data-ag-meadow-btn="1"]');
      if (!meadowBtn) {
        meadowBtn = document.createElement('button');
        meadowBtn.type = 'button';
        meadowBtn.setAttribute('data-ag-meadow-btn', '1');
        meadowBtn.setAttribute('aria-label', getSelfUiStrings().themeTooltips.meadow);
        meadowBtn.setAttribute('aria-pressed', 'false');
        meadowBtn.className = lightBtn.className;

        const mdSpan = document.createElement('span');
        mdSpan.className = 'shrink-0 flex items-center';
        const mdSvg = document.createElementNS(svgNS, 'svg');
        mdSvg.setAttribute('xmlns', svgNS);
        mdSvg.setAttribute('width', '16');
        mdSvg.setAttribute('height', '16');
        mdSvg.setAttribute('viewBox', '0 0 24 24');
        mdSvg.setAttribute('fill', 'none');
        mdSvg.setAttribute('aria-hidden', 'true');
        const leafPath = document.createElementNS(svgNS, 'path');
        leafPath.setAttribute('d', MEADOW_LEAF_OUTLINE_PATH);
        leafPath.setAttribute('stroke', 'currentColor');
        leafPath.setAttribute('stroke-width', '1.9');
        leafPath.setAttribute('stroke-linecap', 'round');
        leafPath.setAttribute('stroke-linejoin', 'round');
        const veinPath = document.createElementNS(svgNS, 'path');
        veinPath.setAttribute('d', MEADOW_LEAF_VEIN_PATH);
        veinPath.setAttribute('stroke', 'currentColor');
        veinPath.setAttribute('stroke-width', '1.9');
        veinPath.setAttribute('stroke-linecap', 'round');
        mdSvg.appendChild(leafPath);
        mdSvg.appendChild(veinPath);
        mdSpan.appendChild(mdSvg);
        meadowBtn.appendChild(mdSpan);

        meadowBtn.addEventListener('mouseenter', () => {
          scheduleThemeBtnTooltip(meadowBtn, getSelfUiStrings().themeTooltips.meadow, false);
        });
        meadowBtn.addEventListener('mouseleave', hideThemeBtnTooltip);
        meadowBtn.addEventListener('focus', () => {
          scheduleThemeBtnTooltip(meadowBtn, getSelfUiStrings().themeTooltips.meadow, false);
        });
        meadowBtn.addEventListener('blur', hideThemeBtnTooltip);
        meadowBtn.addEventListener('click', (ev) => {
          window.__ag_handle_custom_theme_btn_click?.(ev, group, PRESETS.MEADOW);
        });

        group.appendChild(meadowBtn);
      }

      // 第 5 格：「幽林深色（forest-night）」深色独立皮肤按钮（双层松林线性图标）
      let forestNightBtn = group.querySelector('button[data-ag-forest-night-btn="1"]');
      if (!forestNightBtn) {
        forestNightBtn = document.createElement('button');
        forestNightBtn.type = 'button';
        forestNightBtn.setAttribute('data-ag-forest-night-btn', '1');
        forestNightBtn.setAttribute('aria-label', getSelfUiStrings().themeTooltips.forestNight);
        forestNightBtn.setAttribute('aria-pressed', 'false');
        forestNightBtn.className = lightBtn.className;

        const fnSpan = document.createElement('span');
        fnSpan.className = 'shrink-0 flex items-center';
        const fnSvg = document.createElementNS(svgNS, 'svg');
        fnSvg.setAttribute('xmlns', svgNS);
        fnSvg.setAttribute('width', '16');
        fnSvg.setAttribute('height', '16');
        fnSvg.setAttribute('viewBox', '0 0 24 24');
        fnSvg.setAttribute('fill', 'none');
        fnSvg.setAttribute('aria-hidden', 'true');
        const crownPath = document.createElementNS(svgNS, 'path');
        crownPath.setAttribute('d', FOREST_PINE_CROWN_PATH);
        crownPath.setAttribute('stroke', 'currentColor');
        crownPath.setAttribute('stroke-width', '1.85');
        crownPath.setAttribute('stroke-linecap', 'round');
        crownPath.setAttribute('stroke-linejoin', 'round');
        const trunkPath = document.createElementNS(svgNS, 'path');
        trunkPath.setAttribute('d', FOREST_PINE_TRUNK_PATH);
        trunkPath.setAttribute('stroke', 'currentColor');
        trunkPath.setAttribute('stroke-width', '1.85');
        trunkPath.setAttribute('stroke-linecap', 'round');
        fnSvg.appendChild(crownPath);
        fnSvg.appendChild(trunkPath);
        fnSpan.appendChild(fnSvg);
        forestNightBtn.appendChild(fnSpan);

        forestNightBtn.addEventListener('mouseenter', () => {
          scheduleThemeBtnTooltip(forestNightBtn, getSelfUiStrings().themeTooltips.forestNight, false);
        });
        forestNightBtn.addEventListener('mouseleave', hideThemeBtnTooltip);
        forestNightBtn.addEventListener('focus', () => {
          scheduleThemeBtnTooltip(forestNightBtn, getSelfUiStrings().themeTooltips.forestNight, false);
        });
        forestNightBtn.addEventListener('blur', hideThemeBtnTooltip);
        forestNightBtn.addEventListener('click', (ev) => {
          window.__ag_handle_custom_theme_btn_click?.(ev, group, DARK_PRESETS.FOREST_NIGHT);
        });

        group.appendChild(forestNightBtn);
      }

      // 第 6 格：书卷「暖纸深色」按钮
      let bookBtn = group.querySelector('button[data-ag-warm-night-btn="1"]');
      if (!bookBtn) {
        bookBtn = document.createElement('button');
        bookBtn.type = 'button';
        bookBtn.setAttribute('data-ag-warm-night-btn', '1');
        bookBtn.setAttribute('aria-label', getSelfUiStrings().themeTooltips.warmDark);
        bookBtn.setAttribute('aria-pressed', 'false');
        bookBtn.className = lightBtn.className;

        const spanWrap = document.createElement('span');
        spanWrap.className = 'shrink-0 flex items-center';
        const svgEl = document.createElementNS(svgNS, 'svg');
        svgEl.setAttribute('xmlns', svgNS);
        svgEl.setAttribute('width', '16');
        svgEl.setAttribute('height', '16');
        svgEl.setAttribute('viewBox', '0 -960 960 960');
        svgEl.setAttribute('fill', 'currentColor');
        svgEl.setAttribute('aria-hidden', 'true');
        const pathEl = document.createElementNS(svgNS, 'path');
        pathEl.setAttribute('d', MENU_BOOK_SVG_PATH);
        svgEl.appendChild(pathEl);
        spanWrap.appendChild(svgEl);
        bookBtn.appendChild(spanWrap);

        bookBtn.addEventListener('mouseenter', () => {
          scheduleThemeBtnTooltip(bookBtn, getSelfUiStrings().themeTooltips.warmDark, false);
        });
        bookBtn.addEventListener('mouseleave', hideThemeBtnTooltip);
        bookBtn.addEventListener('focus', () => {
          scheduleThemeBtnTooltip(bookBtn, getSelfUiStrings().themeTooltips.warmDark, false);
        });
        bookBtn.addEventListener('blur', hideThemeBtnTooltip);
        bookBtn.addEventListener('click', (ev) => {
          window.__ag_handle_custom_theme_btn_click?.(ev, group, DARK_PRESETS.CLAUDE_WARM);
        });

        // 物理挂载在末尾（不干扰 React 前 3 个按钮的 nextSibling 链），由 CSS order 排位
        group.appendChild(bookBtn);
      }

      // 外观卡片独立分组容器：零移动官方 React 节点，通过 CSS flex order 将原生项挪至插件自定义项后方，并用微偏绿外框线柔和区分
      const themeRow = group.closest ? group.closest('.agy-card > div') : null;
      const card = themeRow ? themeRow.parentElement : null;
      const pluginBox = ensurePluginSettingsBox(card, themeRow);
      if (pluginBox) {
        mountUserThemesSlotRowIfNeeded(pluginBox, themeRow, group);
      }
      if (pluginBox && !pluginBox.querySelector('[data-ag-sys-follow-row="1"]')) {
        const uiStr = getSelfUiStrings();
        const curPresetAttr = document.documentElement.getAttribute('data-ag-preset') || PRESETS.MORANDI;
        const curDarkAttr = document.documentElement.getAttribute('data-ag-dark-preset') || DEFAULT_DARK_PRESET;
        const isFollowInit = isThemeBtnPressed(sysBtn);

        const sysFollowRow = document.createElement('div');
        sysFollowRow.setAttribute('data-ag-sys-follow-row', '1');
        sysFollowRow.className =
          themeRow.className || 'py-2 px-3 w-full bg-transparent flex justify-between gap-4 items-center';

        const leftCol = document.createElement('div');
        leftCol.className = 'flex-1 flex flex-col gap-0.5';
        const labelInner = document.createElement('div');
        labelInner.className = 'flex items-center gap-1.5';
        const labelSpan = document.createElement('span');
        labelSpan.setAttribute('data-ag-sys-follow-label', '1');
        labelSpan.textContent = uiStr.followSystemLabel;
        labelInner.appendChild(labelSpan);
        const descSpan = document.createElement('span');
        descSpan.setAttribute('data-ag-sys-follow-desc', '1');
        descSpan.textContent = formatFollowSystemDesc(uiStr, curPresetAttr, curDarkAttr);
        leftCol.appendChild(labelInner);
        leftCol.appendChild(descSpan);

        const rightCol = document.createElement('div');
        rightCol.className = 'shrink-0 flex items-center';
        const swBtn = document.createElement('button');
        swBtn.type = 'button';
        swBtn.setAttribute('role', 'switch');
        swBtn.setAttribute('data-ag-sys-follow-switch', '1');
        swBtn.setAttribute('aria-checked', String(isFollowInit));
        swBtn.setAttribute('aria-label', uiStr.followSystemLabel);
        const thumb = document.createElement('span');
        thumb.className = 'ag-sys-follow-thumb';
        thumb.setAttribute('aria-hidden', 'true');
        swBtn.appendChild(thumb);
        swBtn.addEventListener('mouseenter', () => {
          scheduleThemeBtnTooltip(swBtn, getSelfUiStrings().followSystemTooltip, false);
        });
        swBtn.addEventListener('mouseleave', hideThemeBtnTooltip);
        swBtn.addEventListener('focus', () => {
          scheduleThemeBtnTooltip(swBtn, getSelfUiStrings().followSystemTooltip, false);
        });
        swBtn.addEventListener('blur', hideThemeBtnTooltip);
        swBtn.addEventListener('click', (ev) => {
          window.__ag_handle_sys_follow_toggle?.(ev, group);
        });
        rightCol.appendChild(swBtn);

        sysFollowRow.appendChild(leftCol);
        sysFollowRow.appendChild(rightCol);
        const sysFollowAnchor = pluginBox.querySelector(
          '[data-ag-lang-row="1"], [data-ag-i18n-polish-row="1"], [data-ag-patch-update-row="1"], [data-ag-patch-update-drawer="1"], [data-ag-plugin-update-row="1"], [data-ag-token-icon-row="1"], [data-ag-metrics-official-btn-row="1"], [data-ag-quota-enable-row="1"], [data-ag-quota-style-row="1"], [data-ag-quota-reset5h-row="1"], [data-ag-quota-fade-row="1"], [data-ag-quota-smart-row="1"]'
        );
        if (sysFollowAnchor && sysFollowAnchor.parentElement === pluginBox) {
          pluginBox.insertBefore(sysFollowRow, sysFollowAnchor);
        } else {
          pluginBox.appendChild(sysFollowRow);
        }
      }

      // 仅当宿主尚未开启顶部官方 `#appearance-language` 多语言菜单时，才兜底渲染单行「界面语言 [ EN | 中文 ]」
      // 一旦检测到官方顶部语言菜单，立即移除此行，确保全页面永远只有一个常设语言总开关（零双开关误解）
      const hostHasTopLangDropdown =
        Boolean(document.getElementById('appearance-language')) || isOfficialLanguageSwitchActive();
      if (HAS_LOCALE_PACK) {
        if (hostHasTopLangDropdown) {
          if (pluginBox) {
            pluginBox.querySelectorAll('[data-ag-lang-row="1"]').forEach((el) => el.remove());
          }
        } else if (pluginBox && !pluginBox.querySelector('[data-ag-lang-row="1"]')) {
          const localeInfo = LOCALE_META[INSTALLED_LOCALE] || LOCALE_META['zh-CN'];
          const langRow = document.createElement('div');
          langRow.setAttribute('data-ag-lang-row', '1');
          langRow.className =
            themeRow.className || 'py-2 px-3 w-full bg-transparent flex justify-between gap-4 items-center';

          const leftCol = document.createElement('div');
          leftCol.className = 'flex-1 flex flex-col gap-0.5';
          const labelInner = document.createElement('div');
          labelInner.className = 'flex items-center gap-1.5';
          const labelSpan = document.createElement('span');
          labelSpan.setAttribute('data-ag-lang-row-label', '1');
          labelSpan.textContent = getSelfUiStrings().rowLabel;
          labelInner.appendChild(labelSpan);
          leftCol.appendChild(labelInner);

          const rightCol = document.createElement('div');
          rightCol.className = 'shrink-0';
          const langGroup = document.createElement('div');
          langGroup.setAttribute('data-orientation', 'horizontal');
          langGroup.setAttribute('aria-orientation', 'horizontal');
          langGroup.setAttribute('role', 'group');
          langGroup.setAttribute('data-slot', 'toggle-group');
          langGroup.setAttribute('data-ag-theme-toggle-group', '0');
          langGroup.setAttribute('data-ag-lang-toggle-group', '1');
          langGroup.setAttribute('data-ag-active-lang', isUiEnglish() ? 'en' : 'target');
          langGroup.className = group.className;

          const mkLangBtn = (slotVal, labelText, getTipFn) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.setAttribute('data-ag-lang-btn', slotVal);
            b.setAttribute('aria-label', getTipFn());
            b.setAttribute('aria-pressed', String((isUiEnglish() ? 'en' : 'target') === slotVal));
            b.className = lightBtn.className;
            b.textContent = labelText;
            b.addEventListener('mouseenter', () => {
              scheduleThemeBtnTooltip(b, getTipFn(), false);
            });
            b.addEventListener('mouseleave', hideThemeBtnTooltip);
            b.addEventListener('focus', () => {
              scheduleThemeBtnTooltip(b, getTipFn(), false);
            });
            b.addEventListener('blur', hideThemeBtnTooltip);
            b.addEventListener('click', (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              window.__ag_set_ui_lang_fn?.(slotVal, true);
            });
            return b;
          };

          langGroup.appendChild(mkLangBtn('en', 'EN', () => getSelfUiStrings().enTooltip));
          langGroup.appendChild(mkLangBtn('target', localeInfo.btnLabel, () => localeInfo.tooltip));
          rightCol.appendChild(langGroup);
          langRow.appendChild(leftCol);
          langRow.appendChild(rightCol);
          const langAnchor = pluginBox.querySelector(
            '[data-ag-i18n-polish-row="1"], [data-ag-patch-update-row="1"], [data-ag-patch-update-drawer="1"], [data-ag-plugin-update-row="1"], [data-ag-token-icon-row="1"], [data-ag-metrics-official-btn-row="1"], [data-ag-quota-enable-row="1"], [data-ag-quota-style-row="1"], [data-ag-quota-reset5h-row="1"], [data-ag-quota-fade-row="1"]'
          );
          if (langAnchor && langAnchor.parentElement === pluginBox) {
            pluginBox.insertBefore(langRow, langAnchor);
          } else {
            pluginBox.appendChild(langRow);
          }
        }

        // 「自定义汉化优化」独立增强行（默认开启）+ 一键打开 Vibe Coding 自定义词库槽按钮
        if (pluginBox && !pluginBox.querySelector('[data-ag-i18n-polish-row="1"]')) {
          if (typeof window.__ag_ensure_official_catalogs_loaded === 'function') {
            window.__ag_ensure_official_catalogs_loaded();
          }
          const uiStr = getSelfUiStrings();
          const polishInit = isI18nPolishEnabled();
          const zhSimpNow = isEffectiveSimplifiedChinese();
          const slotInit = window.__ag_i18n_custom_slot || {};
          const customCount = Number(slotInit.customEntryCount) || 0;
          const initParseErrors = Array.isArray(slotInit.parseErrors) ? slotInit.parseErrors : [];

          const polishRow = document.createElement('div');
          polishRow.setAttribute('data-ag-i18n-polish-row', '1');
          polishRow.className =
            themeRow.className || 'py-2 px-3 w-full bg-transparent flex justify-between gap-4 items-center';

          const pLeft = document.createElement('div');
          pLeft.className = 'flex-1 flex flex-col gap-0.5';
          const pHead = document.createElement('div');
          pHead.className = 'flex items-center flex-wrap gap-1.5';
          const pLabel = document.createElement('span');
          pLabel.setAttribute('data-ag-i18n-polish-label', '1');
          pLabel.textContent = uiStr.i18nPolishLabel || '自定义汉化优化';
          pHead.appendChild(pLabel);

          const pBadge = document.createElement('span');
          pBadge.setAttribute('data-ag-i18n-custom-badge', '1');
          if (initParseErrors.length > 0 && uiStr.i18nPolishParseErrBadge) {
            pBadge.className = 'ag-tier-badge ag-tier-badge--warn';
            pBadge.textContent = uiStr.i18nPolishParseErrBadge;
            pBadge.setAttribute(
              'data-ag-badge-tip',
              initParseErrors.map((e) => `${e.file}: ${e.message}`).join(' | ')
            );
          } else if (customCount > 0 && uiStr.i18nPolishCustomBadge) {
            pBadge.className = 'ag-tier-badge ag-tier-badge--active';
            pBadge.textContent = uiStr.i18nPolishCustomBadge.replace('{n}', String(customCount));
          } else {
            pBadge.className = 'ag-tier-badge ag-tier-badge--active';
            pBadge.setAttribute('hidden', '');
          }
          pBadge.addEventListener('mouseenter', () => {
            const errTip = pBadge.getAttribute('data-ag-badge-tip');
            if (errTip) scheduleThemeBtnTooltip(pBadge, errTip, false);
          });
          pBadge.addEventListener('mouseleave', hideThemeBtnTooltip);
          pHead.appendChild(pBadge);

          const pDesc = document.createElement('span');
          pDesc.setAttribute('data-ag-i18n-polish-desc', '1');
          pDesc.textContent =
            (uiStr.i18nPolishDesc || '') + (!zhSimpNow && uiStr.i18nPolishInactiveSuffix ? uiStr.i18nPolishInactiveSuffix : '');
          pLeft.appendChild(pHead);
          pLeft.appendChild(pDesc);

          const pRight = document.createElement('div');
          pRight.className = 'shrink-0 ag-i18n-polish-actions';

          const editBtn = document.createElement('button');
          editBtn.type = 'button';
          editBtn.setAttribute('data-ag-i18n-edit-btn', '1');
          editBtn.className = 'ag-patch-update-btn';
          editBtn.textContent = uiStr.i18nEditDictBtn || '编辑词库 ↗';
          editBtn.addEventListener('mouseenter', () => {
            const tip = getSelfUiStrings().i18nEditDictTip;
            if (tip) scheduleThemeBtnTooltip(editBtn, tip, false);
          });
          editBtn.addEventListener('mouseleave', hideThemeBtnTooltip);
          editBtn.addEventListener('focus', () => {
            const tip = getSelfUiStrings().i18nEditDictTip;
            if (tip) scheduleThemeBtnTooltip(editBtn, tip, false);
          });
          editBtn.addEventListener('blur', hideThemeBtnTooltip);
          editBtn.addEventListener('click', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            hideThemeBtnTooltip(false);
            const nowTs = Date.now();
            if (editBtn.__ag_last_click && nowTs - editBtn.__ag_last_click < 260) return;
            editBtn.__ag_last_click = nowTs;
            if (!boot.safeMode && typeof window.__agOpenCustomI18n === 'function') {
              try {
                window.__agOpenCustomI18n('override');
                editBtn.__ag_flash_open = true;
                editBtn.textContent = getSelfUiStrings().i18nEditDictOpenedBtn || '已打开 ✓';
                setTimeout(() => {
                  editBtn.__ag_flash_open = false;
                  editBtn.textContent = getSelfUiStrings().i18nEditDictBtn || '编辑词库 ↗';
                }, 1400);
              } catch (e) {}
            }
          });

          const pSwitch = document.createElement('button');
          pSwitch.type = 'button';
          pSwitch.setAttribute('role', 'switch');
          pSwitch.setAttribute('data-ag-i18n-polish-switch', '1');
          pSwitch.setAttribute('aria-checked', String(polishInit));
          pSwitch.setAttribute('aria-label', uiStr.i18nPolishLabel || '自定义汉化优化');
          const pThumb = document.createElement('span');
          pThumb.className = 'ag-i18n-polish-thumb';
          pThumb.setAttribute('aria-hidden', 'true');
          pSwitch.appendChild(pThumb);
          pSwitch.addEventListener('click', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            window.__ag_set_i18n_polish_fn?.(!isI18nPolishEnabled(), true);
          });

          pRight.appendChild(editBtn);
          pRight.appendChild(pSwitch);
          polishRow.appendChild(pLeft);
          polishRow.appendChild(pRight);

          const polishAnchor = pluginBox.querySelector(
            '[data-ag-patch-update-row="1"], [data-ag-patch-update-drawer="1"], [data-ag-plugin-update-row="1"], [data-ag-token-icon-row="1"], [data-ag-metrics-official-btn-row="1"], [data-ag-quota-enable-row="1"], [data-ag-quota-style-row="1"], [data-ag-quota-reset5h-row="1"], [data-ag-quota-fade-row="1"]'
          );
          if (polishAnchor && polishAnchor.parentElement === pluginBox) {
            pluginBox.insertBefore(polishRow, polishAnchor);
          } else {
            pluginBox.appendChild(polishRow);
          }
        }
      }

      syncAppearanceUpdateRowOnCard(card, themeRow);
      syncSettingsAppearanceUpdateDot();

      // 外观卡片独立「侧栏插件图标」二段切换行（Token 统计 / Amark 彩色或原味单色线性图标，0ms 无刷新热切）
      if (
        pluginBox &&
        ((boot.tokenSidecarInstalled !== false && MODULES.tokenAnalytics !== false) ||
          !!document.querySelector('[data-testid="plugin-sidebar-mcp-app-item"][data-entry-key*="amark"]')) &&
        !pluginBox.querySelector('[data-ag-token-icon-row="1"]')
      ) {
        const uiStr = getSelfUiStrings();
        const curStyle = window.__ag_token_icon_style === 'color' ? 'color' : 'monochrome';
        const iconRow = document.createElement('div');
        iconRow.setAttribute('data-ag-token-icon-row', '1');
        iconRow.className =
          themeRow.className || 'py-2 px-3 w-full bg-transparent flex justify-between gap-4 items-center';

        const leftCol = document.createElement('div');
        leftCol.className = 'flex-1 flex flex-col gap-0.5';
        const labelInner = document.createElement('div');
        labelInner.className = 'flex items-center gap-1.5';
        const labelSpan = document.createElement('span');
        labelSpan.setAttribute('data-ag-token-icon-label', '1');
        labelSpan.textContent = uiStr.tokenIconLabel;
        labelInner.appendChild(labelSpan);
        leftCol.appendChild(labelInner);

        const rightCol = document.createElement('div');
        rightCol.className = 'shrink-0';
        const iconGroup = document.createElement('div');
        iconGroup.setAttribute('data-orientation', 'horizontal');
        iconGroup.setAttribute('aria-orientation', 'horizontal');
        iconGroup.setAttribute('role', 'group');
        iconGroup.setAttribute('data-slot', 'toggle-group');
        iconGroup.setAttribute('data-ag-theme-toggle-group', '0');
        iconGroup.setAttribute('data-ag-token-icon-group', '1');
        iconGroup.setAttribute('data-ag-active-icon', curStyle);
        iconGroup.className = group.className;

        const mkTokenIconBtn = (slotVal, getLabelFn, getTipFn) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.setAttribute('data-ag-token-icon-btn', slotVal);
          b.setAttribute('aria-label', getTipFn());
          b.setAttribute('aria-pressed', String(curStyle === slotVal));
          b.className = lightBtn.className;
          b.textContent = getLabelFn();
          b.addEventListener('mouseenter', () => {
            scheduleThemeBtnTooltip(b, getTipFn(), false);
          });
          b.addEventListener('mouseleave', hideThemeBtnTooltip);
          b.addEventListener('focus', () => {
            scheduleThemeBtnTooltip(b, getTipFn(), false);
          });
          b.addEventListener('blur', hideThemeBtnTooltip);
          b.addEventListener('click', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            hideThemeBtnTooltip(false);
            window.__ag_set_host_token_icon_style?.(slotVal, true);
          });
          return b;
        };

        iconGroup.appendChild(
          mkTokenIconBtn(
            'color',
            () => getSelfUiStrings().tokenIconColor,
            () => getSelfUiStrings().tokenIconColorTip
          )
        );
        iconGroup.appendChild(
          mkTokenIconBtn(
            'monochrome',
            () => getSelfUiStrings().tokenIconMono,
            () => getSelfUiStrings().tokenIconMonoTip
          )
        );
        rightCol.appendChild(iconGroup);
        iconRow.appendChild(leftCol);
        iconRow.appendChild(rightCol);
        const iconAnchor = pluginBox.querySelector(
          '[data-ag-metrics-official-btn-row="1"], [data-ag-quota-enable-row="1"], [data-ag-quota-style-row="1"], [data-ag-quota-reset5h-row="1"], [data-ag-quota-fade-row="1"]'
        );
        if (iconAnchor && iconAnchor.parentElement === pluginBox) {
          pluginBox.insertBefore(iconRow, iconAnchor);
        } else {
          pluginBox.appendChild(iconRow);
        }
      }

      // 外观卡片独立「官方原生配额查询圆环」总开关行（控制右下角指标数字的按钮悬停/按压特效及点击弹出官方上下文选项卡，关闭时保留数字、圆环与自制悬浮详卡）
      if (pluginBox && MODULES.metrics !== false && !pluginBox.querySelector('[data-ag-metrics-official-btn-row="1"]')) {
        const uiStr = getSelfUiStrings();
        const isOfficialBtnEnabled = MODULES.metricsOfficialBtn !== false;
        const officialBtnRow = document.createElement('div');
        officialBtnRow.setAttribute('data-ag-metrics-official-btn-row', '1');
        officialBtnRow.className =
          themeRow.className || 'py-2 px-3 w-full bg-transparent flex justify-between gap-4 items-center';

        const leftCol = document.createElement('div');
        leftCol.className = 'flex-1 flex flex-col gap-0.5';
        const labelInner = document.createElement('div');
        labelInner.className = 'flex items-center gap-1.5';
        const labelSpan = document.createElement('span');
        labelSpan.setAttribute('data-ag-metrics-official-btn-label', '1');
        labelSpan.textContent = uiStr.metricsOfficialBtnLabel;
        labelInner.appendChild(labelSpan);
        const descSpan = document.createElement('span');
        descSpan.setAttribute('data-ag-metrics-official-btn-desc', '1');
        descSpan.textContent = uiStr.metricsOfficialBtnDesc;
        leftCol.appendChild(labelInner);
        leftCol.appendChild(descSpan);

        const rightCol = document.createElement('div');
        rightCol.className = 'shrink-0 flex items-center';
        const swBtn = document.createElement('button');
        swBtn.type = 'button';
        swBtn.setAttribute('role', 'switch');
        swBtn.setAttribute('data-ag-metrics-official-btn-switch', '1');
        swBtn.setAttribute('aria-checked', String(isOfficialBtnEnabled));
        swBtn.setAttribute('aria-label', uiStr.metricsOfficialBtnLabel);
        const thumb = document.createElement('span');
        thumb.className = 'ag-metrics-official-btn-thumb';
        thumb.setAttribute('aria-hidden', 'true');
        swBtn.appendChild(thumb);
        swBtn.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const nextOn = MODULES.metricsOfficialBtn === false;
          window.__ag_set_host_metrics_official_btn_enabled?.(nextOn, true);
        });
        rightCol.appendChild(swBtn);

        officialBtnRow.appendChild(leftCol);
        officialBtnRow.appendChild(rightCol);
        const officialBtnAnchor = pluginBox.querySelector(
          '[data-ag-quota-enable-row="1"], [data-ag-quota-style-row="1"], [data-ag-quota-reset5h-row="1"], [data-ag-quota-fade-row="1"]'
        );
        if (officialBtnAnchor && officialBtnAnchor.parentElement === pluginBox) {
          pluginBox.insertBefore(officialBtnRow, officialBtnAnchor);
        } else {
          pluginBox.appendChild(officialBtnRow);
        }
      }

      // 外观卡片独立「左下角配额卡片」总开关行（常驻于 05-settings-switcher，关闭时彻底卸载 08b 卡片与子设置行并可随时重新开启）
      if (pluginBox && !pluginBox.querySelector('[data-ag-quota-enable-row="1"]')) {
        const uiStr = getSelfUiStrings();
        const isQuotaEnabled = MODULES.quotaBar === true;
        const quotaEnableRow = document.createElement('div');
        quotaEnableRow.setAttribute('data-ag-quota-enable-row', '1');
        quotaEnableRow.className =
          themeRow.className || 'py-2 px-3 w-full bg-transparent flex justify-between gap-4 items-center';

        const leftCol = document.createElement('div');
        leftCol.className = 'flex-1 flex flex-col gap-0.5';
        const labelInner = document.createElement('div');
        labelInner.className = 'flex items-center gap-1.5';
        const labelSpan = document.createElement('span');
        labelSpan.setAttribute('data-ag-quota-enable-label', '1');
        labelSpan.textContent = uiStr.quotaBarEnableLabel;
        labelInner.appendChild(labelSpan);
        const descSpan = document.createElement('span');
        descSpan.setAttribute('data-ag-quota-enable-desc', '1');
        descSpan.textContent = uiStr.quotaBarEnableDesc;
        leftCol.appendChild(labelInner);
        leftCol.appendChild(descSpan);

        const rightCol = document.createElement('div');
        rightCol.className = 'shrink-0 flex items-center';
        const swBtn = document.createElement('button');
        swBtn.type = 'button';
        swBtn.setAttribute('role', 'switch');
        swBtn.setAttribute('data-ag-quota-enable-switch', '1');
        swBtn.setAttribute('aria-checked', String(isQuotaEnabled));
        swBtn.setAttribute('aria-label', uiStr.quotaBarEnableLabel);
        const thumb = document.createElement('span');
        thumb.className = 'ag-quota-enable-thumb';
        thumb.setAttribute('aria-hidden', 'true');
        swBtn.appendChild(thumb);
        swBtn.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const nextOn = MODULES.quotaBar !== true;
          window.__ag_set_host_quota_bar_enabled?.(nextOn, true);
        });
        rightCol.appendChild(swBtn);

        quotaEnableRow.appendChild(leftCol);
        quotaEnableRow.appendChild(rightCol);
        const quotaSubAnchor = pluginBox.querySelector('[data-ag-quota-style-row="1"], [data-ag-quota-reset5h-row="1"], [data-ag-quota-fade-row="1"]');
        if (quotaSubAnchor && quotaSubAnchor.parentElement === pluginBox) {
          pluginBox.insertBefore(quotaEnableRow, quotaSubAnchor);
        } else {
          pluginBox.appendChild(quotaEnableRow);
        }
      }
      return true;
    }

    if (!(window.__ag_appearance_box_listeners instanceof Set)) {
      window.__ag_appearance_box_listeners = new Set();
    }
    function notifyAppearanceBoxListeners(box, card) {
      if (!box || !(window.__ag_appearance_box_listeners instanceof Set) || window.__ag_appearance_box_listeners.size === 0) {
        return;
      }
      const snapshot = Array.from(window.__ag_appearance_box_listeners);
      for (let i = 0; i < snapshot.length; i++) {
        const entry = snapshot[i];
        if (!entry || typeof entry.fn !== 'function' || !entry.seen || entry.seen.has(box)) continue;
        entry.seen.add(box);
        const schedule = typeof queueMicrotask === 'function' ? queueMicrotask : (cb) => Promise.resolve().then(cb);
        schedule(() => {
          if (!box || !box.isConnected) return;
          if (!(window.__ag_appearance_box_listeners instanceof Set) || !window.__ag_appearance_box_listeners.has(entry)) return;
          try {
            entry.fn(box, card || box.parentElement || null);
          } catch (err) {
            console.error('[Antigravity Patch] Error in onAppearanceBoxReady:', err);
          }
        });
      }
    }

    function ensurePluginSettingsBox(card, themeRow) {
      if (!card) return null;
      if (card.getAttribute('data-ag-appearance-card') !== '1') {
        card.setAttribute('data-ag-appearance-card', '1');
      }
      if (themeRow && themeRow.getAttribute('data-ag-appearance-theme-row') !== '1') {
        themeRow.setAttribute('data-ag-appearance-theme-row', '1');
      }
      let box = card.querySelector(':scope > [data-ag-plugin-settings-box="1"]');
      if (!box) {
        box = document.createElement('div');
        box.setAttribute('data-ag-plugin-settings-box', '1');
        card.appendChild(box);
      }
      // Absorb any direct plugin rows on card (e.g. if 08b mounted before 05-settings-switcher)
      const straySelectors = [
        ':scope > [data-ag-ext-themes-row="1"]',
        ':scope > [data-ag-sys-follow-row="1"]',
        ':scope > [data-ag-lang-row="1"]',
        ':scope > [data-ag-i18n-polish-row="1"]',
        ':scope > [data-ag-patch-update-row="1"]',
        ':scope > [data-ag-patch-update-drawer="1"]',
        ':scope > [data-ag-plugin-update-row="1"]',
        ':scope > [data-ag-token-icon-row="1"]',
        ':scope > [data-ag-metrics-official-btn-row="1"]',
        ':scope > [data-ag-quota-enable-row="1"]',
        ':scope > [data-ag-quota-style-row="1"]',
        ':scope > [data-ag-quota-reset5h-row="1"]',
        ':scope > [data-ag-quota-fade-row="1"]'
      ];
      for (const sel of straySelectors) {
        const stray = card.querySelector(sel);
        if (stray && stray.parentElement === card) {
          box.appendChild(stray);
        }
      }
      notifyAppearanceBoxListeners(box, card);
      return box;
    }
    window.__ag_ensure_plugin_settings_box = ensurePluginSettingsBox;

    window.__ag_metrics_official_btn_enabled = MODULES.metricsOfficialBtn !== false;
    try {
      document.documentElement?.setAttribute(
        'data-ag-metrics-official-btn',
        window.__ag_metrics_official_btn_enabled ? '1' : '0'
      );
    } catch (e) {}
    window.__ag_set_host_metrics_official_btn_enabled = (rawEnabled, shouldPersist = false) => {
      const nextOn = rawEnabled !== false && rawEnabled !== 'false' && rawEnabled !== '0';
      if (!nextOn) {
        // Must close any open official popover BEFORE flipping MODULES & visibility:hidden so our own capture click guard never eats the close click.
        try {
          if (typeof window.__ag_reset_metrics_official_btn_ui === 'function') {
            window.__ag_reset_metrics_official_btn_ui();
          }
        } catch (e) {}
      }
      MODULES.metricsOfficialBtn = nextOn;
      window.__ag_metrics_official_btn_enabled = nextOn;
      try {
        document.documentElement?.setAttribute('data-ag-metrics-official-btn', nextOn ? '1' : '0');
      } catch (e) {}
      try {
        if (typeof window.__ag_sync_official_ctx_btn_state === 'function') {
          window.__ag_sync_official_ctx_btn_state(nextOn);
        }
      } catch (e) {}
      document.querySelectorAll('[data-ag-metrics-official-btn-switch="1"]').forEach((sw) => {
        sw.setAttribute('aria-checked', String(nextOn));
      });
      if (shouldPersist) {
        try {
          if (typeof window.__agSetMetricsOfficialBtnEnabled === 'function') {
            window.__agSetMetricsOfficialBtnEnabled(nextOn ? 'true' : 'false');
          }
        } catch (e) {}
      }
    };

    window.__ag_quota_bar_enabled = MODULES.quotaBar === true;
    window.__ag_set_host_quota_bar_enabled = (rawEnabled, shouldPersist = false) => {
      const nextOn = rawEnabled !== false && rawEnabled !== 'false' && rawEnabled !== '0';
      MODULES.quotaBar = nextOn;
      window.__ag_quota_bar_enabled = nextOn;
      document.querySelectorAll('[data-ag-quota-enable-switch="1"]').forEach((sw) => {
        sw.setAttribute('aria-checked', String(nextOn));
      });
      if (!nextOn) {
        try {
          window.__ag_teardown_quota_bar_fn?.({ takeoverProtocol: 'chuanban-quota-v2' });
        } catch (e) {}
        document
          .querySelectorAll('[data-ag-quota-style-row="1"], [data-ag-quota-click-row="1"], [data-ag-quota-reset5h-row="1"], [data-ag-quota-fade-row="1"], [data-ag-quota-smart-row="1"]')
          .forEach((el) => el.remove());
      } else {
        try {
          if (typeof window.__ag_boot_quota_bar_fn === 'function') {
            window.__ag_boot_quota_bar_fn();
          } else {
            window.__ag_sync_quota_bar_fn?.();
          }
        } catch (e) {}
      }
      if (shouldPersist) {
        try {
          if (typeof window.__agSetQuotaBarEnabled === 'function') {
            window.__agSetQuotaBarEnabled(nextOn ? 'true' : 'false');
          }
        } catch (e) {}
      }
    };

    const normalizeQuotaSmartRefreshFlag = (v) => {
      if (v === null || typeof v === 'object') return false;
      if (v === true || v === 1) return true;
      const s = String(v ?? '').trim().toLowerCase();
      return s === 'true' || s === '1' || s === 'on' || s === 'yes';
    };
    window.__ag_quota_smart_refresh = normalizeQuotaSmartRefreshFlag(
      boot.quotaBarSmartRefresh ?? boot.config?.quotaBarSmartRefresh
    );
    window.__ag_set_host_quota_smart_refresh = (rawEnabled, shouldPersist = false) => {
      const nextOn = normalizeQuotaSmartRefreshFlag(rawEnabled);
      window.__ag_quota_smart_refresh = nextOn;
      if (boot.config && typeof boot.config === 'object') {
        boot.config.quotaBarSmartRefresh = nextOn;
      }
      document.querySelectorAll('[data-ag-qb-smart-switch="1"]').forEach((sw) => {
        sw.setAttribute('aria-checked', String(nextOn));
      });
      try {
        window.__ag_sync_quota_bar_fn?.();
      } catch (e) {}
      if (shouldPersist) {
        try {
          if (typeof window.__agSetQuotaSmartRefresh === 'function') {
            window.__agSetQuotaSmartRefresh(nextOn ? 'true' : 'false');
          }
        } catch (e) {}
      }
    };

    const normalizeTokenIconStyle = (v) =>
      String(v ?? '')
        .trim()
        .toLowerCase() === 'color'
        ? 'color'
        : 'monochrome';
    window.__ag_token_icon_style = normalizeTokenIconStyle(boot.tokenIconStyle ?? boot.config?.tokenIconStyle);
    try {
      document.documentElement?.setAttribute('data-ag-token-icon', window.__ag_token_icon_style);
    } catch (e) {}

    // Zero-:has() monochrome plugin icon wrapper tagging (`data-ag-mono-icon`, Issue #76 + Issue #84).
    const MONO_ICON_IMG_SEL =
      '[data-tab-id*="chuanban-token-analytics"] img[src^="data:image/svg+xml"], ' +
      '[data-tab-id*="amark"] img[src^="data:image/svg+xml"], ' +
      '[data-testid="plugin-view-title-bar"] img[src^="data:image/svg+xml"][src*="barCyan"]:only-child, ' +
      '[data-testid="plugin-view-title-bar"] img[src^="data:image/svg+xml"][src*="31.5"][src*="47.5"]:only-child';
    const observedMonoIconHosts = typeof WeakSet === 'function' ? new WeakSet() : null;

    const resolveMonoIconKindForHost = (hostEl) => {
      if (!hostEl || hostEl.nodeType !== 1 || !hostEl.isConnected) return '';
      const ch = hostEl.children;
      if (!ch || ch.length === 0 || !hostEl.closest) return '';
      if (hostEl.closest('[data-tab-id*="chuanban-token-analytics"]')) {
        for (let i = 0; i < ch.length; i++) {
          const c = ch[i];
          if (c.tagName === 'IMG' && String(c.getAttribute('src') || '').startsWith('data:image/svg+xml')) {
            return 'token-analytics';
          }
        }
        return '';
      }
      if (hostEl.closest('[data-tab-id*="amark"]')) {
        for (let i = 0; i < ch.length; i++) {
          const c = ch[i];
          if (c.tagName === 'IMG' && String(c.getAttribute('src') || '').startsWith('data:image/svg+xml')) {
            return 'amark';
          }
        }
        return '';
      }
      if (hostEl.closest('[data-testid="plugin-view-title-bar"]')) {
        if (ch.length === 1 && ch[0].tagName === 'IMG') {
          const src = String(ch[0].getAttribute('src') || '');
          if (src.startsWith('data:image/svg+xml')) {
            if (src.includes('barCyan')) return 'token-analytics';
            if (src.includes('31.5') && src.includes('47.5')) return 'amark';
          }
        }
        return '';
      }
      return '';
    };

    const monoIconHostObs =
      typeof MutationObserver === 'function'
        ? new MutationObserver((mutations) => {
            const seen = new Set();
            for (let i = 0; i < mutations.length; i++) {
              const m = mutations[i];
              const host =
                m.type === 'attributes' && m.target && m.target.parentElement
                  ? m.target.parentElement
                  : m.target && m.target.nodeType === 1
                  ? m.target
                  : null;
              if (host && !seen.has(host)) {
                seen.add(host);
                syncMonoIconHost(host);
              }
            }
          })
        : null;

    function syncMonoIconHost(hostEl) {
      if (!hostEl || hostEl.nodeType !== 1) return;
      const kind = resolveMonoIconKindForHost(hostEl);
      if (kind) {
        if (hostEl.getAttribute('data-ag-mono-icon') !== kind) {
          hostEl.setAttribute('data-ag-mono-icon', kind);
        }
        if (monoIconHostObs && observedMonoIconHosts && !observedMonoIconHosts.has(hostEl)) {
          observedMonoIconHosts.add(hostEl);
          try {
            monoIconHostObs.observe(hostEl, {
              childList: true,
              attributes: true,
              subtree: true,
              attributeFilter: ['src']
            });
          } catch (e) {}
        }
      } else if (hostEl.hasAttribute('data-ag-mono-icon')) {
        hostEl.removeAttribute('data-ag-mono-icon');
      }
    }

    function syncAllMonoPluginIcons() {
      try {
        document.querySelectorAll('[data-ag-mono-icon]').forEach((host) => syncMonoIconHost(host));
        const imgs = document.querySelectorAll(MONO_ICON_IMG_SEL);
        for (let i = 0; i < imgs.length; i++) {
          const parent = imgs[i].parentElement;
          if (parent) syncMonoIconHost(parent);
        }
      } catch (e) {}
    }

    const onMonoIconProbeAnim = (ev) => {
      if (ev && ev.animationName === 'ag-mono-icon-probe' && ev.target && ev.target.parentElement) {
        syncMonoIconHost(ev.target.parentElement);
      }
    };
    document.addEventListener('animationstart', onMonoIconProbeAnim, true);
    window.__ag_sync_mono_plugin_icons_fn = syncAllMonoPluginIcons;
    syncAllMonoPluginIcons();
    window.__ag_cleanup_fns.push(() => {
      try {
        document.removeEventListener('animationstart', onMonoIconProbeAnim, true);
      } catch (e) {}
      if (monoIconHostObs) {
        try {
          monoIconHostObs.disconnect();
        } catch (e) {}
      }
      try {
        document.querySelectorAll('[data-ag-mono-icon]').forEach((el) => el.removeAttribute('data-ag-mono-icon'));
      } catch (e) {}
      window.__ag_sync_mono_plugin_icons_fn = null;
    });

    window.__ag_set_host_token_icon_style = (rawStyle, shouldPersist = false) => {
      const nextStyle = normalizeTokenIconStyle(rawStyle);
      window.__ag_token_icon_style = nextStyle;
      try {
        document.documentElement?.setAttribute('data-ag-token-icon', nextStyle);
      } catch (e) {}
      if (nextStyle === 'monochrome') {
        syncAllMonoPluginIcons();
      }
      document.querySelectorAll('[data-ag-token-icon-group="1"]').forEach((grp) => {
        grp.setAttribute('data-ag-active-icon', nextStyle);
        grp.querySelectorAll('button[data-ag-token-icon-btn]').forEach((btn) => {
          btn.setAttribute('aria-pressed', String(btn.getAttribute('data-ag-token-icon-btn') === nextStyle));
        });
      });
      if (shouldPersist) {
        try {
          if (typeof window.__agSetTokenIconStyle === 'function') {
            window.__agSetTokenIconStyle(nextStyle);
          }
        } catch (e) {}
      }
    };

    function sendUpdateAction(action, extra = {}) {
      try {
        if (typeof window.__agUpdateAction === 'function') {
          window.__agUpdateAction(JSON.stringify(Object.assign({ action }, extra)));
        }
      } catch (e) {}
    }

    function copyTextToClipboardSafe(text) {
      if (!text) return;
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText(text).catch(() => {});
          return;
        }
      } catch (e) {}
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', 'true');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        ta.style.pointerEvents = 'none';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      } catch (e) {}
    }

    function formatUpdateCheckedTime(isoStr) {
      if (!isoStr || typeof isoStr !== 'string') return '';
      try {
        const d = new Date(isoStr);
        if (Number.isNaN(d.getTime())) return isoStr;
        const pad = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
      } catch (e) {
        return isoStr;
      }
    }

    function formatUpdateBundleBytes(bytes) {
      const n = Number(bytes);
      if (!Number.isFinite(n) || n <= 0) return '';
      if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
      return `${Math.max(1, Math.round(n / 1024))} KB`;
    }

    function formatUpdateSourceLabel(source) {
      const s = String(source || '').trim();
      if (!s) return '';
      if (s === 'cloudflare-r2') return 'Cloudflare R2';
      if (s === 'github-release' || s === 'github-releases-redirect' || s === 'github-release-full') {
        return 'GitHub Release';
      }
      return s;
    }

    let copiedPluginId = '';

    function syncSettingsAppearanceUpdateDot() {
      if (IS_SWARM_PLUGIN_FRAME) return;
      const modal = document.querySelector(SETTINGS_OPEN_MODAL_SEL);
      if (!modal) return;
      const pUpd = currentUpdateStatus && currentUpdateStatus.pluginUpdates;
      const hasPatchUpdate = Boolean(currentUpdateStatus && currentUpdateStatus.updateAvailable && !currentUpdateStatus.dismissed);
      const hasPluginUpdate = Boolean(
        MODULES.pluginUpdateCheck !== false && pUpd && pUpd.enabled !== false && Number(pUpd.availableCount) > 0
      );
      const showDot = Boolean(
        MODULES.updateCheck !== false &&
          currentUpdateStatus &&
          currentUpdateStatus.enabled !== false &&
          (hasPatchUpdate || hasPluginUpdate)
      );
      const sig = showDot ? '1' : '0';
      if (modal.__ag_last_upd_dot_sig === sig && (!showDot || modal.querySelector('[data-ag-update-nav-dot="1"]'))) {
        return;
      }
      modal.__ag_last_upd_dot_sig = sig;
      let navBtns = modal.querySelectorAll('[data-testid="settings-nav-item-Appearance"]');
      const usingAppearanceNav = navBtns.length > 0;
      if (!usingAppearanceNav) {
        navBtns = modal.querySelectorAll('[data-testid="settings-nav-item-General"]');
      } else {
        modal.querySelectorAll('[data-testid="settings-nav-item-General"] [data-ag-update-nav-dot="1"]').forEach((d) => d.remove());
      }
      for (let i = 0; i < navBtns.length; i++) {
        const btn = navBtns[i];
        let dot = btn.querySelector('[data-ag-update-nav-dot="1"]');
        if (showDot) {
          if (!dot) {
            dot = document.createElement('span');
            dot.setAttribute('data-ag-update-nav-dot', '1');
            dot.setAttribute('aria-hidden', 'true');
            btn.appendChild(dot);
          }
        } else if (dot) {
          dot.remove();
        }
      }
    }

    function syncAppearanceUpdateRowOnCard(card, baseThemeRow) {
      if (!card) return;
      const shouldShow = Boolean(
        !IS_SWARM_PLUGIN_FRAME &&
          MODULES.updateCheck !== false &&
          currentUpdateStatus &&
          currentUpdateStatus.enabled !== false
      );
      let row = card.querySelector('[data-ag-patch-update-row="1"]');
      let drawer = card.querySelector('[data-ag-patch-update-drawer="1"]');
      let pluginRow = card.querySelector('[data-ag-plugin-update-row="1"]');
      if (!shouldShow) {
        if (row) row.remove();
        if (drawer) drawer.remove();
        if (pluginRow) pluginRow.remove();
        return;
      }

      const st = currentUpdateStatus;
      const pSt =
        MODULES.pluginUpdateCheck !== false && st.pluginUpdates && typeof st.pluginUpdates === 'object' && st.pluginUpdates.enabled !== false
          ? st.pluginUpdates
          : null;
      const pCount = pSt && Number.isFinite(Number(pSt.count)) ? Number(pSt.count) : 0;
      const pDismissedCount = pSt && Number.isFinite(Number(pSt.dismissedCount)) ? Number(pSt.dismissedCount) : 0;
      const pItemsMap = pSt && pSt.items && typeof pSt.items === 'object' ? pSt.items : {};
      const pAvailItems = [];
      let pHasAnyChecked = Boolean(pSt && pSt.checkedAt);
      if (pCount > 0) {
        const pKeys = Object.keys(pItemsMap);
        for (let i = 0; i < pKeys.length; i++) {
          const item = pItemsMap[pKeys[i]];
          if (!item || typeof item !== 'object') continue;
          if (item.checkedAt) pHasAnyChecked = true;
          if (item.updateAvailable && !item.dismissed && item.latestVersion) {
            pAvailItems.push(item);
          }
        }
      }
      const anyChecking = Boolean(st.checking || (pSt && pSt.checking));
      const uiStr = getSelfUiStrings();
      const baseRowClass =
        baseThemeRow?.className || 'py-2 px-3 w-full bg-transparent flex justify-between gap-4 items-center';
      const hasActiveUpdate = Boolean(st.updateAvailable && !st.dismissed && st.latestVersion);
      const sig = JSON.stringify({
        lang: isUiEnglish() ? 'en' : 'zh',
        cur: st.currentVersion || '',
        lat: st.latestVersion || '',
        avail: Boolean(st.updateAvailable),
        incompatHost: Boolean(st.incompatibleHost),
        incompatNode: Boolean(st.incompatibleNode),
        minAg: st.minAntigravityVersion || '',
        hostBlocker: st.hostCompatibilityBlocker || null,
        minNode: st.minNodeVersion || '',
        hostVer: st.hostAppVersion || '',
        dis: Boolean(st.dismissed),
        chk: anyChecking,
        upg: Boolean(st.upgrading),
        err: st.upgradeError || '',
        cat: st.checkedAt || '',
        bytes: st.bundleBytes || 0,
        clLen: Array.isArray(st.changelog) ? st.changelog.length : 0,
        open: Boolean(updateChangelogOpen),
        copied: Boolean(updateCopyDone),
        pCnt: pCount,
        pAvLen: pAvailItems.length,
        pDisCnt: pDismissedCount,
        pChkDone: pHasAnyChecked
      });

      const pluginBox = ensurePluginSettingsBox(card, baseThemeRow);
      const container = pluginBox || card;
      if (!row) {
        row = document.createElement('div');
        row.setAttribute('data-ag-patch-update-row', '1');
        const updAnchor = container.querySelector(
          '[data-ag-token-icon-row="1"], [data-ag-metrics-official-btn-row="1"], [data-ag-quota-enable-row="1"], [data-ag-quota-style-row="1"], [data-ag-quota-reset5h-row="1"], [data-ag-quota-fade-row="1"]'
        );
        if (updAnchor && updAnchor.parentElement === container) {
          container.insertBefore(row, updAnchor);
        } else {
          container.appendChild(row);
        }
      } else if (row.parentElement !== container) {
        const updAnchor = container.querySelector(
          '[data-ag-token-icon-row="1"], [data-ag-metrics-official-btn-row="1"], [data-ag-quota-enable-row="1"], [data-ag-quota-style-row="1"], [data-ag-quota-reset5h-row="1"], [data-ag-quota-fade-row="1"]'
        );
        if (updAnchor && updAnchor.parentElement === container) {
          container.insertBefore(row, updAnchor);
        } else {
          container.appendChild(row);
        }
      }
      if (!drawer) {
        drawer = document.createElement('div');
        drawer.setAttribute('data-ag-patch-update-drawer', '1');
        container.insertBefore(drawer, row.nextSibling);
      } else if (drawer.parentElement !== container || row.nextSibling !== drawer) {
        container.insertBefore(drawer, row.nextSibling);
      }

      const syncCommunityPluginUpdateRow = () => {
        if (pAvailItems.length === 0) {
          if (pluginRow) pluginRow.remove();
          return;
        }
        const pluginSig = JSON.stringify({
          lang: isUiEnglish() ? 'en' : 'zh',
          chk: anyChecking,
          copiedId: copiedPluginId,
          items: pAvailItems.map((it) => ({
            id: it.id,
            n: it.name,
            c: it.currentVersion,
            l: it.latestVersion,
            u: it.releaseUrl || '',
            h: it.updateHint || ''
          }))
        });
        if (!pluginRow) {
          pluginRow = document.createElement('div');
          pluginRow.setAttribute('data-ag-plugin-update-row', '1');
          container.insertBefore(pluginRow, drawer.nextSibling);
        } else if (pluginRow.parentElement !== container || drawer.nextSibling !== pluginRow) {
          container.insertBefore(pluginRow, drawer.nextSibling);
        }
        if (pluginRow.getAttribute('data-ag-plugin-upd-sig') === pluginSig) return;
        pluginRow.setAttribute('data-ag-plugin-upd-sig', pluginSig);
        pluginRow.className = `${baseRowClass} ag-patch-update-row--stacked`;
        pluginRow.innerHTML = '';

        const pHead = document.createElement('div');
        pHead.className = 'ag-patch-update-head';
        const pTitleWrap = document.createElement('div');
        pTitleWrap.className = 'ag-patch-update-title-wrap';
        const pLbl = document.createElement('span');
        pLbl.className = 'ag-patch-update-label';
        pLbl.textContent = uiStr.pluginUpdateTitle || 'Community Plugin Updates';
        const pBadge = document.createElement('span');
        pBadge.className = 'ag-patch-ver-badge is-available';
        pBadge.textContent = (uiStr.pluginUpdateCountBadge || '{n} available').replace('{n}', String(pAvailItems.length));
        pTitleWrap.appendChild(pLbl);
        pTitleWrap.appendChild(pBadge);
        pHead.appendChild(pTitleWrap);
        pluginRow.appendChild(pHead);

        const listWrap = document.createElement('div');
        listWrap.className = 'ag-plugin-update-list';
        for (let i = 0; i < pAvailItems.length; i++) {
          const item = pAvailItems[i];
          const itemRow = document.createElement('div');
          itemRow.className = 'ag-plugin-update-item';
          itemRow.setAttribute('data-ag-plugin-update-id', String(item.id || ''));

          const topLine = document.createElement('div');
          topLine.className = 'ag-plugin-update-item-top';

          const metaWrap = document.createElement('div');
          metaWrap.className = 'ag-plugin-update-meta';
          const nameEl = document.createElement('span');
          nameEl.className = 'ag-plugin-update-name';
          nameEl.textContent = String(item.name || item.id || '');
          const verBadge = document.createElement('span');
          verBadge.className = 'ag-patch-ver-badge is-available';
          const curClean = String(item.currentVersion || '').replace(/^v/i, '');
          const latClean = String(item.latestVersion || '').replace(/^v/i, '');
          verBadge.textContent = `v${curClean} → v${latClean}`;
          metaWrap.appendChild(nameEl);
          metaWrap.appendChild(verBadge);
          topLine.appendChild(metaWrap);

          const actWrap = document.createElement('div');
          actWrap.className = 'ag-patch-update-actions';
          if (item.updateHint) {
            const pCopyBtn = document.createElement('button');
            pCopyBtn.type = 'button';
            pCopyBtn.className = 'ag-patch-update-btn';
            pCopyBtn.title = String(item.updateHint);
            pCopyBtn.textContent =
              copiedPluginId === item.id ? uiStr.updateCopiedBtn : uiStr.pluginUpdateCopyCmdBtn || uiStr.updateCopyCmdBtn;
            pCopyBtn.addEventListener('click', (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              copyTextToClipboardSafe(item.updateHint);
              copiedPluginId = String(item.id || '');
              pluginRow.removeAttribute('data-ag-plugin-upd-sig');
              syncAppearanceUpdateRowOnCard(card, baseThemeRow);
              if (window.__ag_plugin_copy_timer) clearTimeout(window.__ag_plugin_copy_timer);
              window.__ag_plugin_copy_timer = setTimeout(() => {
                copiedPluginId = '';
                window.__ag_plugin_copy_timer = null;
                if (pluginRow && pluginRow.isConnected) {
                  pluginRow.removeAttribute('data-ag-plugin-upd-sig');
                  syncAppearanceUpdateRowOnCard(card, baseThemeRow);
                }
              }, 1800);
            });
            actWrap.appendChild(pCopyBtn);
          }

          if (item.releaseUrl) {
            const pRelBtn = document.createElement('button');
            pRelBtn.type = 'button';
            pRelBtn.className = 'ag-patch-update-btn';
            pRelBtn.textContent = uiStr.pluginUpdateReleaseBtn || uiStr.updateReleaseBtn;
            pRelBtn.addEventListener('click', (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              sendUpdateAction('openPluginRelease', { id: item.id, url: item.releaseUrl });
            });
            actWrap.appendChild(pRelBtn);
          }

          const pDismissBtn = document.createElement('button');
          pDismissBtn.type = 'button';
          pDismissBtn.className = 'ag-patch-update-btn ag-patch-update-btn--ghost';
          pDismissBtn.disabled = Boolean(pSt && pSt.checking);
          pDismissBtn.textContent = uiStr.pluginUpdateDismissBtn || uiStr.updateDismissBtn;
          pDismissBtn.addEventListener('click', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            sendUpdateAction('dismissPlugin', { id: item.id, version: latClean });
          });
          actWrap.appendChild(pDismissBtn);

          topLine.appendChild(actWrap);
          itemRow.appendChild(topLine);

          if (item.updateHint) {
            const hintBox = document.createElement('div');
            hintBox.className = 'ag-patch-update-cmd-box ag-plugin-update-cmd-box';
            hintBox.setAttribute('data-ag-plugin-update-cmd', '1');
            hintBox.textContent = String(item.updateHint);
            itemRow.appendChild(hintBox);
          }
          listWrap.appendChild(itemRow);
        }
        pluginRow.appendChild(listWrap);

        const pNote = document.createElement('div');
        pNote.className = 'ag-patch-update-desc';
        pNote.textContent = uiStr.pluginUpdateReadOnlyNote || '';
        pluginRow.appendChild(pNote);
      };

      syncCommunityPluginUpdateRow();
      if (row.getAttribute('data-ag-update-sig') === sig) return;
      row.setAttribute('data-ag-update-sig', sig);

      const clItems = Array.isArray(st.changelog) ? st.changelog : [];
      const hasChangelog = clItems.length > 0;
      row.className = hasActiveUpdate ? `${baseRowClass} ag-patch-update-row--stacked` : baseRowClass;
      row.innerHTML = '';
      drawer.innerHTML = '';
      drawer.hidden = !(hasActiveUpdate && hasChangelog && updateChangelogOpen);

      const curVer = st.currentVersion || '6.1.7';
      const latVer = st.latestVersion || curVer;
      const isCurPrerelease = /-(?:rc|beta|alpha)(?:[0-9A-Za-z.-]*)/i.test(curVer);
      const appendPrereleasePill = (container) => {
        if (!isCurPrerelease) return;
        const prePill = document.createElement('span');
        prePill.className = 'ag-patch-ver-badge is-prerelease';
        prePill.textContent = uiStr.updatePrereleaseBadge || 'RC';
        container.appendChild(prePill);
      };
      const checkedTime = formatUpdateCheckedTime(st.checkedAt);
      const sizeText = formatUpdateBundleBytes(st.bundleBytes);

      if (hasActiveUpdate) {
        row.setAttribute('data-ag-update-state', 'available');
        const head = document.createElement('div');
        head.className = 'ag-patch-update-head';

        const titleWrap = document.createElement('div');
        titleWrap.className = 'ag-patch-update-title-wrap';
        const lbl = document.createElement('span');
        lbl.className = 'ag-patch-update-label';
        lbl.textContent = uiStr.updateRowLabel;
        const badge = document.createElement('span');
        badge.className = 'ag-patch-ver-badge is-available';
        badge.textContent = `v${curVer} → v${latVer}`;
        titleWrap.appendChild(lbl);
        titleWrap.appendChild(badge);
        appendPrereleasePill(titleWrap);
        head.appendChild(titleWrap);

        const dismissBtn = document.createElement('button');
        dismissBtn.type = 'button';
        dismissBtn.className = 'ag-patch-update-btn ag-patch-update-btn--ghost';
        dismissBtn.disabled = Boolean(st.upgrading || st.checking);
        dismissBtn.textContent = uiStr.updateDismissBtn;
        dismissBtn.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          updateChangelogOpen = false;
          sendUpdateAction('dismiss', { version: latVer });
        });
        head.appendChild(dismissBtn);

        const desc = document.createElement('div');
        desc.className = 'ag-patch-update-desc';
        const parts = [];
        if (sizeText) parts.push(`${sizeText}`);
        const srcLabel = formatUpdateSourceLabel(st.source);
        if (srcLabel) parts.push(srcLabel);
        parts.push(uiStr.updateNoRestartNote);
        desc.textContent = parts.join(' · ');

        const actions = document.createElement('div');
        actions.className = 'ag-patch-update-actions';

        const upgradeBtn = document.createElement('button');
        upgradeBtn.type = 'button';
        upgradeBtn.className = 'ag-patch-update-btn ag-patch-update-btn--primary';
        upgradeBtn.disabled = Boolean(st.upgrading || st.checking);
        upgradeBtn.textContent = st.upgrading ? uiStr.updateUpgradingBtn : uiStr.updateUpgradeNowBtn;
        upgradeBtn.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          sendUpdateAction('upgrade');
        });
        actions.appendChild(upgradeBtn);

        if (hasChangelog) {
          const clBtn = document.createElement('button');
          clBtn.type = 'button';
          clBtn.className = 'ag-patch-update-btn';
          clBtn.textContent = updateChangelogOpen ? uiStr.updateHideChangelogBtn : uiStr.updateChangelogBtn;
          clBtn.addEventListener('click', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            updateChangelogOpen = !updateChangelogOpen;
            row.removeAttribute('data-ag-update-sig');
            syncAppearanceUpdateRowOnCard(card, baseThemeRow);
          });
          actions.appendChild(clBtn);
        }

        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'ag-patch-update-btn';
        copyBtn.textContent = updateCopyDone ? uiStr.updateCopiedBtn : uiStr.updateCopyCmdBtn;
        copyBtn.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          copyTextToClipboardSafe(st.upgradeCommand || 'node ~/.gemini/antigravity/theme-patch/install.mjs upgrade');
          updateCopyDone = true;
          row.removeAttribute('data-ag-update-sig');
          syncAppearanceUpdateRowOnCard(card, baseThemeRow);
          if (updateCopyTimer) clearTimeout(updateCopyTimer);
          updateCopyTimer = setTimeout(() => {
            updateCopyDone = false;
            updateCopyTimer = null;
            if (row.isConnected) {
              row.removeAttribute('data-ag-update-sig');
              syncAppearanceUpdateRowOnCard(card, baseThemeRow);
            }
          }, 1800);
        });
        actions.appendChild(copyBtn);

        const relBtn = document.createElement('button');
        relBtn.type = 'button';
        relBtn.className = 'ag-patch-update-btn';
        relBtn.textContent = uiStr.updateReleaseBtn;
        relBtn.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          sendUpdateAction('openRelease', { url: st.releaseUrl });
        });
        actions.appendChild(relBtn);

        const recheckBtn = document.createElement('button');
        recheckBtn.type = 'button';
        recheckBtn.className = 'ag-patch-update-btn ag-patch-update-btn--ghost';
        recheckBtn.disabled = Boolean(anyChecking || st.upgrading);
        recheckBtn.textContent = anyChecking ? uiStr.updateCheckingBtn : uiStr.updateCheckBtn;
        recheckBtn.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          sendUpdateAction('check');
        });
        actions.appendChild(recheckBtn);

        row.appendChild(head);
        row.appendChild(desc);
        row.appendChild(actions);

        if (st.upgradeError) {
          const errLine = document.createElement('div');
          errLine.className = 'ag-patch-update-error';
          errLine.textContent = `${uiStr.updateErrorPrefix}${st.upgradeError}`;
          row.appendChild(errLine);
        }

        if (hasChangelog && updateChangelogOpen) {
          drawer.hidden = false;
          const ul = document.createElement('ul');
          ul.className = 'ag-patch-update-cl-list';
          for (const item of clItems) {
            const li = document.createElement('li');
            li.textContent = item;
            ul.appendChild(li);
          }
          drawer.appendChild(ul);
          const cmdBox = document.createElement('div');
          cmdBox.className = 'ag-patch-update-cmd-box';
          cmdBox.textContent = st.upgradeCommand || 'node ~/.gemini/antigravity/theme-patch/install.mjs upgrade';
          drawer.appendChild(cmdBox);
        }
      } else {
        const isIncompatible = Boolean((st.incompatibleHost || st.incompatibleNode) && st.latestVersion);
        row.setAttribute(
          'data-ag-update-state',
          isIncompatible ? 'incompatible' : st.updateAvailable && st.dismissed ? 'dismissed' : 'latest'
        );
        const leftCol = document.createElement('div');
        leftCol.className = 'ag-patch-update-left flex-1 flex flex-col gap-0.5';

        const titleWrap = document.createElement('div');
        titleWrap.className = 'ag-patch-update-title-wrap';
        const lbl = document.createElement('span');
        lbl.className = 'ag-patch-update-label';
        lbl.textContent = uiStr.updateRowLabel;
        const badge = document.createElement('span');
        badge.className =
          isIncompatible || (st.updateAvailable && st.dismissed)
            ? 'ag-patch-ver-badge is-ignored'
            : 'ag-patch-ver-badge is-ok';
        if (isIncompatible) {
          const suffix = st.incompatibleHost ? uiStr.updateNeedHostSuffix : uiStr.updateNeedNodeSuffix;
          badge.textContent = `v${curVer} → v${latVer}${suffix}`;
        } else if (st.updateAvailable && st.dismissed) {
          badge.textContent = `v${curVer} → v${latVer}${uiStr.updateDismissedSuffix}`;
        } else {
          badge.textContent = `v${curVer} · ${uiStr.updateUpToDate}`;
        }
        titleWrap.appendChild(lbl);
        titleWrap.appendChild(badge);
        appendPrereleasePill(titleWrap);
        leftCol.appendChild(titleWrap);

        const desc = document.createElement('div');
        desc.className = 'ag-patch-update-desc';
        if (isIncompatible) {
          if (st.incompatibleHost) {
            const tpl = st.hostAppVersion ? uiStr.updateIncompatHostDesc : uiStr.updateIncompatHostNoCurDesc;
            const blocker = st.hostCompatibilityBlocker;
            const insiders = blocker?.channel === 'insiders';
            desc.textContent = tpl
              .replace('Antigravity', insiders ? 'Antigravity Insiders' : 'Antigravity')
              .replace('{lat}', latVer)
              .replace('{min}', blocker?.minimum || st.minAntigravityVersion || '2.34.0')
              .replace('{cur}', st.hostAppVersion || '');
          } else {
            desc.textContent = uiStr.updateIncompatNodeDesc
              .replace('{lat}', latVer)
              .replace('{min}', st.minNodeVersion || '22.0.0');
          }
        } else {
          let baseDesc = checkedTime ? `${uiStr.updateCheckedPrefix}${checkedTime}` : uiStr.updateNotChecked;
          if (pCount > 0 && pAvailItems.length === 0) {
            if (pDismissedCount > 0) {
              baseDesc += (uiStr.pluginUpdateIgnoredSuffix || '').replace('{n}', String(pDismissedCount));
            } else if (pHasAnyChecked) {
              baseDesc += (uiStr.pluginUpdateAllLatestSuffix || '').replace('{n}', String(pCount));
            } else {
              baseDesc += (uiStr.pluginUpdateUncheckedSuffix || '').replace('{n}', String(pCount));
            }
          }
          desc.textContent = baseDesc;
        }
        leftCol.appendChild(desc);

        if (st.upgradeError) {
          const errLine = document.createElement('div');
          errLine.className = 'ag-patch-update-error';
          errLine.textContent = `${uiStr.updateErrorPrefix}${st.upgradeError}`;
          leftCol.appendChild(errLine);
        }

        const rightCol = document.createElement('div');
        rightCol.className = 'ag-patch-update-right shrink-0 flex items-center gap-1.5';

        if (isIncompatible) {
          const relBtn = document.createElement('button');
          relBtn.type = 'button';
          relBtn.className = 'ag-patch-update-btn';
          relBtn.textContent = uiStr.updateReleaseBtn;
          relBtn.addEventListener('click', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            sendUpdateAction('openRelease', { url: st.releaseUrl });
          });
          rightCol.appendChild(relBtn);
        } else if (st.updateAvailable && st.dismissed) {
          const showBtn = document.createElement('button');
          showBtn.type = 'button';
          showBtn.className = 'ag-patch-update-btn';
          showBtn.textContent = uiStr.updateShowNewBtn;
          showBtn.addEventListener('click', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            sendUpdateAction('clearDismiss');
          });
          rightCol.appendChild(showBtn);
        }

        if (pCount > 0 && pAvailItems.length === 0 && pDismissedCount > 0) {
          const restorePluginsBtn = document.createElement('button');
          restorePluginsBtn.type = 'button';
          restorePluginsBtn.className = 'ag-patch-update-btn';
          restorePluginsBtn.textContent = uiStr.pluginUpdateRestoreBtn || uiStr.updateShowNewBtn;
          restorePluginsBtn.addEventListener('click', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            sendUpdateAction('clearPluginDismiss');
          });
          rightCol.appendChild(restorePluginsBtn);
        }

        const checkBtn = document.createElement('button');
        checkBtn.type = 'button';
        checkBtn.className = 'ag-patch-update-btn';
        checkBtn.disabled = anyChecking;
        checkBtn.textContent = anyChecking ? uiStr.updateCheckingBtn : uiStr.updateCheckBtn;
        checkBtn.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          sendUpdateAction('check');
        });
        rightCol.appendChild(checkBtn);

        row.appendChild(leftCol);
        row.appendChild(rightCol);
      }
    }

    function syncAllAppearanceUpdateUi() {
      syncSettingsAppearanceUpdateDot();
      const themeGroups = document.querySelectorAll('[data-slot="toggle-group"][data-ag-theme-toggle-group="1"]');
      for (let i = 0; i < themeGroups.length; i++) {
        const g = themeGroups[i];
        const themeRow = g.closest ? g.closest('.agy-card > div') : null;
        const card = themeRow ? themeRow.parentElement : null;
        if (card) {
          const existingRow = card.querySelector('[data-ag-patch-update-row="1"]');
          if (existingRow) existingRow.removeAttribute('data-ag-update-sig');
          const existingPluginRow = card.querySelector('[data-ag-plugin-update-row="1"]');
          if (existingPluginRow) existingPluginRow.removeAttribute('data-ag-plugin-upd-sig');
          syncAppearanceUpdateRowOnCard(card, themeRow);
        }
      }
    }

    function syncAdvancedAndBaseThemeHierarchyUi() {
      if (IS_SWARM_PLUGIN_FRAME || !document.body) return;
      const uiStr = getSelfUiStrings();
      const currentPreset = document.documentElement?.getAttribute('data-ag-preset') || PRESETS.MORANDI;
      const isBaseActive = currentPreset === PRESETS.NATIVE;

      // 1. Top `themeRow`: mount/refresh `高级主题` / `Advanced` badge & tiered architecture sub-description
      // Note on 2.43.0 `c6e` -> `XJc` -> `xW` DOM hierarchy:
      //   themeRow = `<div ref={b} data-ag-appearance-theme-row="1">`
      //     └─ flexRow = `<div class="py-2 px-3 w-full ... flex justify-between gap-4 items-center">` (xW root)
      //          ├─ leftCol = `<div class="min-w-0 flex-1 flex flex-col gap-0.5">`
      //          │    └─ titleLine = `<div class="flex min-w-0 items-center gap-1.5"><span>Theme</span></div>`
      //          └─ rightCol = `[data-slot="toggle-group"]` (or tooltip wrapper around it)
      const themeRows = document.querySelectorAll('[data-ag-appearance-theme-row="1"]');
      for (let i = 0; i < themeRows.length; i++) {
        const themeRow = themeRows[i];
        const toggleGroup = themeRow.querySelector('[data-slot="toggle-group"][data-ag-theme-toggle-group="1"]');
        let flexRow = null;
        if (toggleGroup) {
          let cur = toggleGroup;
          while (cur && cur.parentElement && cur.parentElement !== themeRow) {
            cur = cur.parentElement;
          }
          if (cur && cur.parentElement === themeRow && cur.children.length >= 2 && cur.contains(toggleGroup)) {
            flexRow = cur;
          } else if (toggleGroup.parentElement === themeRow && themeRow.children.length >= 2) {
            flexRow = themeRow;
          }
        }
        if (!flexRow) {
          const fc = themeRow.firstElementChild;
          if (fc && !fc.hasAttribute('data-slot') && fc.children.length >= 2) {
            flexRow = fc;
          }
        }
        if (!flexRow) continue;

        const leftCol = flexRow.firstElementChild;
        if (!leftCol || leftCol === toggleGroup || (toggleGroup && leftCol.contains(toggleGroup))) continue;
        const titleLine =
          leftCol.firstElementChild &&
          leftCol.firstElementChild.tagName === 'DIV' &&
          !leftCol.firstElementChild.hasAttribute('data-ag-adv-theme-desc')
            ? leftCol.firstElementChild
            : leftCol;

        let advBadge = themeRow.querySelector('[data-ag-adv-theme-badge="1"]');
        if (!advBadge) {
          advBadge = document.createElement('span');
          advBadge.setAttribute('data-ag-adv-theme-badge', '1');
          titleLine.appendChild(advBadge);
        } else if (advBadge.parentElement !== titleLine) {
          titleLine.appendChild(advBadge);
        }
        const wantBadgeText = isBaseActive
          ? (uiStr.advThemeBaseActiveBadge || uiStr.baseThemeBadge || 'Antigravity Base Theme')
          : uiStr.advThemeBadge;
        const wantTierMode = isBaseActive ? 'base' : 'advanced';
        if (advBadge) {
          if (advBadge.getAttribute('data-ag-tier-mode') !== wantTierMode) {
            advBadge.setAttribute('data-ag-tier-mode', wantTierMode);
          }
          if (wantBadgeText && advBadge.textContent !== wantBadgeText) {
            advBadge.textContent = wantBadgeText;
          }
        }

        let advDesc = themeRow.querySelector('[data-ag-adv-theme-desc="1"]');
        if (!advDesc) {
          advDesc = document.createElement('span');
          advDesc.setAttribute('data-ag-adv-theme-desc', '1');
          leftCol.appendChild(advDesc);
        } else if (advDesc.parentElement !== leftCol) {
          leftCol.appendChild(advDesc);
        }
        const wantDescText = isBaseActive
          ? (uiStr.advThemeBaseActiveSubDesc || uiStr.advThemeSubDesc)
          : uiStr.advThemeSubDesc;
        if (advDesc && wantDescText && advDesc.textContent !== wantDescText) {
          advDesc.textContent = wantDescText;
        }
      }

      // 2. Lower Official `Light Theme` / `Dark Theme` cards: mount guidance banner & auto-yield listeners on color edits
      const seedAnchors = document.querySelectorAll('#theme-light-background, #theme-dark-background');
      let firstBaseCardContainer = null;
      for (let i = 0; i < seedAnchors.length; i++) {
        const anchor = seedAnchors[i];
        const baseCard = anchor.closest ? anchor.closest('.agy-card') || anchor.parentElement : anchor.parentElement;
        if (!baseCard) continue;
        if (!firstBaseCardContainer) {
          firstBaseCardContainer = baseCard;
        }
        if (!baseCard.__ag_base_seed_yield_bound) {
          baseCard.__ag_base_seed_yield_bound = true;
          const onUserBaseColorEdit = (ev) => {
            if (!ev || !ev.isTrusted) return;
            const tgt = ev.target;
            if (!tgt || (tgt.tagName !== 'INPUT' && tgt.tagName !== 'SELECT')) return;
            if (document.documentElement?.getAttribute('data-ag-preset') !== PRESETS.NATIVE) {
              window.__ag_auto_yield_to_base_theme?.();
            }
          };
          baseCard.addEventListener('change', onUserBaseColorEdit, true);
        }
      }

      if (firstBaseCardContainer && firstBaseCardContainer.parentElement) {
        const hostSection = firstBaseCardContainer.parentElement;
        let banner = hostSection.querySelector(':scope > [data-ag-base-theme-banner="1"]');
        if (!banner) {
          banner = document.createElement('div');
          banner.setAttribute('data-ag-base-theme-banner', '1');
          hostSection.insertBefore(banner, firstBaseCardContainer);
        }
        const sig = `${isUiEnglish() ? 'en' : 'zh'}|${isBaseActive ? '1' : '0'}|${uiStr.baseThemeSwitchBtn || ''}`;
        if (banner.getAttribute('data-ag-banner-sig') !== sig) {
          banner.setAttribute('data-ag-banner-sig', sig);
          banner.setAttribute('data-ag-base-active', isBaseActive ? '1' : '0');
          banner.textContent = '';

          const leftCol = document.createElement('div');
          leftCol.className = 'ag-base-theme-banner-left';

          const head = document.createElement('div');
          head.className = 'ag-base-theme-banner-head';

          const tierBadge = document.createElement('span');
          tierBadge.className = isBaseActive ? 'ag-tier-badge ag-tier-badge--active' : 'ag-tier-badge ag-tier-badge--muted';
          tierBadge.textContent = uiStr.baseThemeBadge || 'Official Base Theme';
          head.appendChild(tierBadge);

          if (isBaseActive && uiStr.baseThemeActiveBadge) {
            const activeTag = document.createElement('span');
            activeTag.className = 'ag-tier-badge ag-tier-badge--active';
            activeTag.textContent = `● ${uiStr.baseThemeActiveBadge}`;
            head.appendChild(activeTag);
          }
          leftCol.appendChild(head);

          const desc = document.createElement('div');
          desc.textContent = isBaseActive ? uiStr.baseThemeActiveDesc : uiStr.baseThemeYieldedDesc;
          leftCol.appendChild(desc);
          banner.appendChild(leftCol);

          if (!isBaseActive) {
            const switchBtn = document.createElement('button');
            switchBtn.type = 'button';
            switchBtn.className = 'ag-patch-update-btn';
            switchBtn.textContent = uiStr.baseThemeSwitchBtn || 'Switch to Antigravity Base Theme';
            switchBtn.addEventListener('click', (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              window.__ag_auto_yield_to_base_theme?.();
            });
            banner.appendChild(switchBtn);
          }
        }
      }
    }

    // Decision 3: Mount `Local Token Analytics Dashboard ↗` shortcut card at the bottom of `Settings > Agent > Usage`
    function syncUsagePageTokenAnalyticsCard() {
      if (IS_SWARM_PLUGIN_FRAME || !document.body) return;
      const canOpenSidecar =
        MODULES.tokenAnalytics !== false &&
        boot.tokenSidecarInstalled !== false &&
        typeof window.__ag_open_token_analytics_sidecar === 'function';
      const modal = document.querySelector(SETTINGS_OPEN_MODAL_SEL);
      if (!modal) return;
      const quotaSection = modal.querySelector('[data-testid="models-quota-section"]');
      if (!quotaSection || !quotaSection.parentElement) return;
      const hostWrap = quotaSection.parentElement;
      let card = hostWrap.querySelector(':scope > [data-ag-usage-token-card="1"]');
      if (!canOpenSidecar) {
        if (card) card.remove();
        return;
      }
      const uiStr = getSelfUiStrings();
      const sig = isUiEnglish() ? 'en' : 'zh';
      if (!card) {
        card = document.createElement('div');
        card.setAttribute('data-ag-usage-token-card', '1');
        hostWrap.appendChild(card);
      }
      if (card.getAttribute('data-ag-lang-sig') === sig) return;
      card.setAttribute('data-ag-lang-sig', sig);
      card.textContent = '';

      const left = document.createElement('div');
      left.className = 'ag-usage-token-card-left';

      const iconWrap = document.createElement('span');
      iconWrap.className = 'ag-usage-token-card-icon';
      iconWrap.setAttribute('aria-hidden', 'true');
      iconWrap.innerHTML =
        '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>';
      left.appendChild(iconWrap);

      const textWrap = document.createElement('div');
      textWrap.style.minWidth = '0';
      const titleEl = document.createElement('div');
      titleEl.className = 'ag-usage-token-card-title';
      titleEl.textContent = uiStr.usageTokenCardTitle || 'Local Token Analytics Dashboard';
      const descEl = document.createElement('div');
      descEl.className = 'ag-usage-token-card-desc';
      descEl.textContent = uiStr.usageTokenCardDesc || '';
      textWrap.appendChild(titleEl);
      textWrap.appendChild(descEl);
      left.appendChild(textWrap);

      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'ag-patch-update-btn';
      openBtn.textContent = uiStr.usageTokenCardBtn || 'Open Token Analytics ↗';
      openBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        try {
          window.__ag_open_token_analytics_sidecar?.();
        } catch (e) {}
      });

      card.appendChild(left);
      card.appendChild(openBtn);
    }

    function ensureAppearanceWarmNightToggle(root, forceRemount = false) {
      if (!document.body) return;
      const scope = root && root.nodeType === 1 ? root : document;
      if (!forceRemount && scope === document && !document.querySelector(SETTINGS_SURFACE_SEL)) {
        return;
      }
      const selector = forceRemount
        ? '[data-slot="toggle-group"]:not([data-ag-theme-toggle-group="0"])'
        : '[data-slot="toggle-group"]:not([data-ag-theme-toggle-group])';
      let mountedAny = false;
      if (scope.matches && scope.matches(selector)) {
        if (mountWarmNightBtnOnGroup(scope)) mountedAny = true;
      }
      if (scope.querySelectorAll) {
        const groups = scope.querySelectorAll(selector);
        for (let i = 0; i < groups.length; i++) {
          if (mountWarmNightBtnOnGroup(groups[i])) mountedAny = true;
        }
      }
      if (mountedAny) {
        syncAppearanceWarmNightToggle();
      } else {
        syncSettingsAppearanceUpdateDot();
        syncAdvancedAndBaseThemeHierarchyUi();
        syncUsagePageTokenAnalyticsCard();
      }
    }

    window.__ag_set_dark_preset_fn = setRuntimeDarkPreset;
    window.__ag_set_light_preset_fn = setRuntimeLightPreset;
    window.__ag_sync_warm_night_btn_fn = syncAppearanceWarmNightToggle;
    window.__ag_ensure_warm_night_btn_fn = ensureAppearanceWarmNightToggle;

    if (window.__ag_appearance_btn_attr_observer) {
      try {
        window.__ag_appearance_btn_attr_observer.disconnect();
      } catch (e) {}
    }
    if (window.__ag_appearance_scan_raf) {
      try {
        cancelAnimationFrame(window.__ag_appearance_scan_raf);
      } catch (e) {}
      window.__ag_appearance_scan_raf = null;
    }
    if (window.__ag_appearance_scan_timer) {
      try {
        clearTimeout(window.__ag_appearance_scan_timer);
      } catch (e) {}
      window.__ag_appearance_scan_timer = null;
    }
    if (typeof MutationObserver !== 'undefined') {
      window.__ag_appearance_btn_attr_observer = new MutationObserver(() => {
        syncAppearanceWarmNightToggle();
      });
      if (window.__ag_appearance_toggle_observer) {
        try {
          window.__ag_appearance_toggle_observer.disconnect();
        } catch (e) {}
      }
      const APPEARANCE_SKIP_SELECTOR =
        '[data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, .prose, .markdown, pre, code, .monaco-editor, .monaco-diff-editor, .view-lines, .code-line, .xterm, .pdf-sdk-root, .pdf-viewer, .pdfViewer, .pdf-viewport, .page-container, .textLayer, .annotationLayer, .canvasWrapper, [data-page-number], canvas, #ag-live-metrics-pill, .ag-live-metrics-pill, [data-ag-metrics-pill], [data-ag-ext-themes-row="1"], [data-ag-lang-row="1"], [data-ag-sys-follow-row="1"], [data-ag-token-icon-row="1"], [data-ag-metrics-official-btn-row="1"], [data-ag-quota-enable-row="1"], [data-ag-patch-update-row="1"], [data-ag-patch-update-drawer="1"], [data-ag-plugin-update-row="1"], [data-ag-update-nav-dot="1"], [data-ag-adv-theme-badge="1"], [data-ag-adv-theme-desc="1"], [data-ag-base-theme-banner="1"], [data-ag-usage-token-card="1"], [data-testid="conversation-list-sidebar"], [data-testid="conversation-row-sidebar"], [data-testid="conversation-row-history"], [data-testid^="sidebar-agent-row-"]';
      const scheduleAppearanceGroupScan = () => {
        if (document.hidden || typeof requestAnimationFrame !== 'function') {
          if (!window.__ag_appearance_scan_timer) {
            window.__ag_appearance_scan_timer = setTimeout(() => {
              window.__ag_appearance_scan_timer = null;
              ensureAppearanceWarmNightToggle(document);
            }, 0);
          }
        } else if (!window.__ag_appearance_scan_raf) {
          window.__ag_appearance_scan_raf = requestAnimationFrame(() => {
            window.__ag_appearance_scan_raf = null;
            ensureAppearanceWarmNightToggle(document);
          });
        }
      };
      window.__ag_appearance_toggle_observer = new MutationObserver((mutations) => {
        let shouldScan = false;
        let sawRemoved = false;
        for (let i = 0; i < mutations.length; i++) {
          const m = mutations[i];
          if (m.type !== 'childList') continue;
          const targetEl = m.target && m.target.nodeType === 1 ? m.target : null;
          if (targetEl && isPdfSubtree(targetEl)) continue;
          if (targetEl && targetEl.closest && targetEl.closest(APPEARANCE_SKIP_SELECTOR)) continue;
          if (!shouldScan && m.addedNodes.length > 0) {
            for (let j = 0; j < m.addedNodes.length; j++) {
              const n = m.addedNodes[j];
              if (!n || n.nodeType !== 1) continue;
              if (isPdfSubtree(n)) continue;
              if (n.matches && n.matches(APPEARANCE_SKIP_SELECTOR)) continue;
              shouldScan = true;
              break;
            }
          }
          if (!sawRemoved && m.removedNodes.length > 0) {
            for (let k = 0; k < m.removedNodes.length; k++) {
              const rn = m.removedNodes[k];
              if (rn && rn.nodeType === 1) {
                if (isPdfSubtree(rn)) continue;
                sawRemoved = true;
                break;
              }
            }
          }
        }
        if (!shouldScan && !sawRemoved) return;
        const hasSettingsSurface = Boolean(document.querySelector(SETTINGS_SURFACE_SEL));
        if (typeof window.__ag_set_settings_style_active === 'function') {
          if (shouldScan && hasSettingsSurface) {
            window.__ag_set_settings_style_active(true);
          } else if (sawRemoved && !hasSettingsSurface) {
            window.__ag_set_settings_style_active(false);
          }
        }
        if (shouldScan && hasSettingsSurface) {
          scheduleAppearanceGroupScan();
        }
      });
      if (document.body) {
        window.__ag_appearance_toggle_observer.observe(document.body, { childList: true, subtree: true });
      }
    }

    ensureAppearanceWarmNightToggle(document, true);
    syncAppearanceWarmNightToggle();
  }


  // ============================================================================
  // 3.5 模型名称同行实时指标胶囊 (Scheme C: TPS · TTFT · Ctx/256k · Out + Hover 详情卡)
  // 支持多窗格/多分屏与 /btw 独立挂载、动态宽度折行及标题外挂告警一键复制桥接。
  // ============================================================================
  const MIDDLE_ENTER_BOTTOM_PX = 108;
  const MIDDLE_EXIT_BOTTOM_PX = 124;
  // Click pill -> bridge to Antigravity's native context/quota popover when enabled; when disabled, pill is hover-only and native trigger is silenced.
  const isMetricsOfficialBtnEnabled = () =>
    typeof window.__ag_metrics_official_btn_enabled === 'boolean'
      ? window.__ag_metrics_official_btn_enabled
      : MODULES.metricsOfficialBtn !== false;
  function syncOfficialCtxButtonsState(isOn = isMetricsOfficialBtnEnabled()) {
    try {
      document.querySelectorAll('[data-testid="context-usage-indicator"]').forEach((btn) => {
        if (!isOn) {
          if (!btn.hasAttribute('data-ag-orig-tabindex')) {
            const orig = btn.getAttribute('tabindex');
            btn.setAttribute('data-ag-orig-tabindex', orig === null ? '' : orig);
          }
          if (btn.getAttribute('tabindex') !== '-1') {
            btn.setAttribute('tabindex', '-1');
          }
        } else if (btn.hasAttribute('data-ag-orig-tabindex')) {
          const orig = btn.getAttribute('data-ag-orig-tabindex');
          if (orig === '') btn.removeAttribute('tabindex');
          else if (orig !== null) btn.setAttribute('tabindex', orig);
          btn.removeAttribute('data-ag-orig-tabindex');
        }
        const ownerBox = findComposerBoxForNode(btn);
        if (ownerBox) syncOfficialCtxExpandedState(ownerBox);
      });
    } catch (e) {}
  }
  window.__ag_sync_official_ctx_btn_state = syncOfficialCtxButtonsState;
  window.__ag_reset_metrics_official_btn_ui = () => {
    window.__ag_ctx_close_bypass = true;
    try {
      document.querySelectorAll('[data-testid="context-usage-indicator"]').forEach((btn) => {
        try {
          if (btn.getAttribute('aria-expanded') === 'true' && typeof btn.click === 'function') {
            btn.click();
          }
          if (btn.style) {
            btn.style.left = '';
            btn.style.top = '';
          }
          const ownerBox = findComposerBoxForNode(btn);
          if (ownerBox) ownerBox.removeAttribute('data-ag-ctx-open');
        } catch (e) {}
      });
    } catch (e) {}
    finally {
      window.__ag_ctx_close_bypass = false;
    }
    try {
      clearMetricsTooltipShowTimer();
      clearMetricsTooltipHideTimer();
      window.__ag_tooltip_pinned_pill = null;
      hideMetricsTooltipIfOwner(null);
    } catch (e) {}
  };
  const CASCADE_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const AUX_CONVO_TAB_RE =
    /^(?:side_question|subagent_convo)__([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
  function extractAuxConvoTabUuid(raw) {
    const m = String(raw || '').trim().match(AUX_CONVO_TAB_RE);
    return m ? m[1].toLowerCase() : '';
  }
  function isWeakMapInstance(v) {
    return (
      v instanceof WeakMap ||
      !!(
        v &&
        typeof v.get === 'function' &&
        typeof v.set === 'function' &&
        typeof v.delete === 'function' &&
        typeof v.has === 'function'
      )
    );
  }
  if (!isWeakMapInstance(window.__ag_pill_tooltip_map)) {
    window.__ag_pill_tooltip_map = new WeakMap();
  }
  const pillTooltipMap = window.__ag_pill_tooltip_map;
  const rowStateMap = new WeakMap();
  const activeMetricsObservers = new Set();
  const activeMetricsRafs = new Set();
  const metricsRouteTimers = new Set();
  const pendingPillLayoutBoxes = new Set();
  const deferredAnimBoxes = new Set();
  let pillLayoutRafId = 0;
  let routeCheckRafId = 0;

  function scheduleTrackedHandle(trackSet, schedulerFn, callback) {
    let settled = false;
    let handle = 0;
    handle = schedulerFn(() => {
      settled = true;
      if (handle) trackSet.delete(handle);
      callback();
    });
    if (!settled && handle) trackSet.add(handle);
    return settled ? 0 : handle;
  }

  function scheduleDeferredPillLayout(box) {
    if (!box || IS_SWARM_PLUGIN_FRAME || !MODULES.metrics) return;
    if (MODULES.perfShield !== false && window.__ag_is_pane_animating === true) {
      deferredAnimBoxes.add(box);
      return;
    }
    pendingPillLayoutBoxes.add(box);
    if (pillLayoutRafId) return;
    pillLayoutRafId = scheduleTrackedHandle(activeMetricsRafs, requestAnimationFrame, () => {
      pillLayoutRafId = 0;
      if (pendingPillLayoutBoxes.size === 0) return;
      const queued = Array.from(pendingPillLayoutBoxes);
      pendingPillLayoutBoxes.clear();
      for (let i = 0; i < queued.length; i++) {
        const b = queued[i];
        if (b && b.isConnected) {
          ensureMetricsPillForBox(b, true, false);
        }
      }
    });
  }

  let deferredRouteMountAfterAnim = false;
  window.__ag_flush_deferred_pill_after_pane_anim = () => {
    const needRouteMount = deferredRouteMountAfterAnim;
    deferredRouteMountAfterAnim = false;
    if (deferredAnimBoxes.size > 0) {
      const queued = Array.from(deferredAnimBoxes);
      deferredAnimBoxes.clear();
      for (let i = 0; i < queued.length; i++) {
        const b = queued[i];
        if (b && b.isConnected) {
          scheduleDeferredPillLayout(b);
        }
      }
    }
    if (needRouteMount && typeof window.__ag_check_route_fn === 'function') {
      window.__ag_check_route_fn();
    }
  };

  if (!window.__ag_metrics_by_id || window.__ag_metrics_cache_ver !== PATCH_VERSION) {
    window.__ag_metrics_by_id = Object.create(null);
    window.__ag_metrics_cache_ver = PATCH_VERSION;
  }
  const metricsById = window.__ag_metrics_by_id;
  const pendingRunUntilByCid = Object.create(null);
  let lastMetricsReqAt = 0;
  let metricsDomCheckRafId = 0;
  let metricsDomObserverStarted = false;
  const PENDING_RING_SVG =
    '<svg class="ag-ctx-ring ag-ctx-ok" width="13" height="13" viewBox="0 0 16 16" aria-hidden="true"><circle class="ag-ctx-ring-track" cx="8" cy="8" r="5.8" fill="none" stroke-width="2.1"/><circle class="ag-ctx-ring-fill" cx="8" cy="8" r="5.8" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-dasharray="36.44" stroke-dashoffset="32.80" transform="rotate(-90 8 8)"/></svg>';

  window.__ag_cleanup_fns.push(() => {
    for (const ro of activeMetricsObservers) {
      try {
        ro.disconnect();
      } catch (e) {}
    }
    activeMetricsObservers.clear();
    for (const rafId of activeMetricsRafs) {
      try {
        cancelAnimationFrame(rafId);
      } catch (e) {}
    }
    activeMetricsRafs.clear();
    pillLayoutRafId = 0;
    routeCheckRafId = 0;
    metricsDomCheckRafId = 0;
    metricsDomObserverStarted = false;
    pendingPillLayoutBoxes.clear();
    deferredAnimBoxes.clear();
    for (const tid of metricsRouteTimers) {
      try {
        clearTimeout(tid);
      } catch (e) {}
    }
    metricsRouteTimers.clear();
    window.__ag_metrics_focusin_fn = null;
    window.__ag_metrics_click_fn = null;
    window.__ag_metrics_keydown_fn = null;
    window.__ag_trigger_route_check_fn = null;
    window.__ag_flush_deferred_pill_after_pane_anim = null;
    window.__ag_sync_page_type_immediate_fn = null;
    window.__ag_sync_visibility_fn = null;
    window.__ag_tooltip_pinned_pill = null;
    if (document.documentElement) {
      document.documentElement.removeAttribute('data-ag-metrics-active');
    }
    clearAllBoxPillVisible();
  });

  function resetOfficialCtxAnchorStyle(rootEl) {
    try {
      const btn = rootEl && rootEl.querySelector ? rootEl.querySelector('[data-testid="context-usage-indicator"]') : null;
      if (btn && btn.style) {
        btn.style.left = '';
        btn.style.top = '';
      }
    } catch (e) {}
  }

  function setBoxPillVisible(box, visible) {
    if (!box || !box.getAttribute) return false;
    const wasVisible = box.getAttribute('data-ag-pill-visible') === '1';
    if (visible) {
      if (!wasVisible) {
        box.setAttribute('data-ag-pill-visible', '1');
        return true;
      }
    } else if (wasVisible) {
      box.removeAttribute('data-ag-pill-visible');
      resetOfficialCtxAnchorStyle(box);
      return true;
    }
    return false;
  }

  function clearAllBoxPillVisible() {
    try {
      if (typeof document.querySelectorAll !== 'function') return;
      document.querySelectorAll('[data-ag-pill-visible]').forEach((el) => {
        el.removeAttribute('data-ag-pill-visible');
        resetOfficialCtxAnchorStyle(el);
      });
      document.querySelectorAll('[data-ag-ctx-open]').forEach((el) => {
        el.removeAttribute('data-ag-ctx-open');
      });
    } catch (e) {}
  }

  // Zero-:has() sync for official context popover open state (`[data-ag-ctx-open="1"]` on composer box, Issue #84).
  const observedOfficialCtxEls = typeof WeakSet === 'function' ? new WeakSet() : null;
  let officialCtxAttrObs = null;

  function findComposerBoxForNode(el) {
    if (!el || !el.closest) return null;
    const rawId = String(SELECTORS.inputBoxId || '').trim();
    const escId = rawId.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    return rawId ? el.closest('[id="' + escId + '"]') : el.closest('#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"]');
  }

  function syncOfficialCtxExpandedState(box) {
    if (!box || !box.querySelector) return;
    const ind = box.querySelector('[data-testid="context-usage-indicator"]');
    const btn = ind && ind.tagName !== 'BUTTON' && ind.querySelector ? ind.querySelector('button') : null;
    if (ind && typeof MutationObserver === 'function') {
      if (!officialCtxAttrObs) {
        officialCtxAttrObs = new MutationObserver((mutations) => {
          const seenBoxes = new Set();
          for (let i = 0; i < mutations.length; i++) {
            const b = findComposerBoxForNode(mutations[i].target);
            if (b && !seenBoxes.has(b)) {
              seenBoxes.add(b);
              syncOfficialCtxExpandedState(b);
            }
          }
        });
        activeMetricsObservers.add(officialCtxAttrObs);
      }
      if (observedOfficialCtxEls && !observedOfficialCtxEls.has(ind)) {
        observedOfficialCtxEls.add(ind);
        try {
          officialCtxAttrObs.observe(ind, { attributes: true, attributeFilter: ['aria-expanded'] });
        } catch (e) {}
      }
      if (btn && observedOfficialCtxEls && !observedOfficialCtxEls.has(btn)) {
        observedOfficialCtxEls.add(btn);
        try {
          officialCtxAttrObs.observe(btn, { attributes: true, attributeFilter: ['aria-expanded'] });
        } catch (e) {}
      }
    }
    const isOpen = Boolean(
      (ind && ind.getAttribute('aria-expanded') === 'true') || (btn && btn.getAttribute('aria-expanded') === 'true')
    );
    if (isOpen) {
      if (box.getAttribute('data-ag-ctx-open') !== '1') box.setAttribute('data-ag-ctx-open', '1');
    } else if (box.hasAttribute('data-ag-ctx-open')) {
      box.removeAttribute('data-ag-ctx-open');
    }
  }

  function syncMetricsTooltipCopyAttr(tt) {
    if (!tt || !tt.setAttribute) return;
    if (tt.querySelector && tt.querySelector('.ag-tt-copy-btn')) {
      if (tt.getAttribute('data-has-copy-btn') !== '1') tt.setAttribute('data-has-copy-btn', '1');
    } else if (tt.hasAttribute('data-has-copy-btn')) {
      tt.removeAttribute('data-has-copy-btn');
    }
  }

  function findOfficialCtxButtonForPill(pill) {
    if (!pill || !pill.closest) return null;
    const rawId = String(SELECTORS.inputBoxId || '').trim();
    const escId = rawId.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const box = rawId ? pill.closest('[id="' + escId + '"]') : null;
    if (!box || !box.querySelector) return null;
    const node = box.querySelector('[data-testid="context-usage-indicator"]');
    if (!node) return null;
    return node.tagName === 'BUTTON' ? node : node.querySelector('button') || node;
  }

  function isOfficialQuotaOpenForPill(pill) {
    const btn = findOfficialCtxButtonForPill(pill);
    return !!(btn && btn.getAttribute('aria-expanded') === 'true');
  }

  function alignOfficialCtxAnchorToPill(btn, pill) {
    if (!btn || !pill || !btn.style || !pill.getBoundingClientRect) return;
    const anchorParent = btn.offsetParent || btn.parentElement;
    if (!anchorParent || !anchorParent.getBoundingClientRect) return;
    const pr = pill.getBoundingClientRect();
    const ar = anchorParent.getBoundingClientRect();
    if (pr.width <= 0 || pr.height <= 0) return;
    btn.style.left = Math.round(pr.left - ar.left + pr.width / 2) + 'px';
    btn.style.top = Math.round(pr.top - ar.top) + 'px';
  }

  function syncMetricsActiveAttr() {
    if (IS_SWARM_PLUGIN_FRAME || !document.documentElement) return;
    if (MODULES.metrics) {
      if (document.documentElement.getAttribute('data-ag-metrics-active') !== '1') {
        document.documentElement.setAttribute('data-ag-metrics-active', '1');
      }
    } else if (document.documentElement.hasAttribute('data-ag-metrics-active')) {
      document.documentElement.removeAttribute('data-ag-metrics-active');
    }
  }
  syncMetricsActiveAttr();

  function isPillNode(el) {
    return !!(
      el &&
      el.nodeType === 1 &&
      (el.id === 'ag-live-metrics-pill' ||
        el.hasAttribute('data-ag-metrics-pill') ||
        (el.classList && el.classList.contains('ag-live-metrics-pill')))
    );
  }

  function getPillTextEl(pill) {
    if (!pill || !pill.querySelector) return null;
    return pill.querySelector('[data-ag-metrics-text="1"], .ag-live-metrics-text, #ag-live-metrics-text');
  }

  function getAllInputBoxes() {
    try {
      const rawId = String(SELECTORS.inputBoxId || '').trim();
      if (!rawId || typeof document.querySelectorAll !== 'function') return [];
      const escId = rawId.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      return Array.from(document.querySelectorAll('[id="' + escId + '"]'));
    } catch (e) {
      return [];
    }
  }

  function extractAllPathnameCascadeIds() {
    const out = [];
    const seen = new Set();
    try {
      let decoded = String(window.location.pathname || '');
      try {
        decoded = decodeURIComponent(decoded);
      } catch (e) {}
      const m = decoded.match(/\/c\/([^/?#]+)/i);
      if (m) {
        const parts = m[1].split(/\+|%2b/i);
        for (let i = 0; i < parts.length; i++) {
          const cid = String(parts[i] || '').trim().toLowerCase();
          if (CASCADE_UUID_RE.test(cid) && !seen.has(cid)) {
            seen.add(cid);
            out.push(cid);
          }
        }
      }
      const sp = new URLSearchParams(window.location.search || '');
      const tabs = sp.getAll('tab');
      for (let i = 0; i < tabs.length; i++) {
        const sideCid = extractAuxConvoTabUuid(tabs[i]);
        if (sideCid && !seen.has(sideCid)) {
          seen.add(sideCid);
          out.push(sideCid);
        }
      }
    } catch (e) {}
    return out;
  }

  function extractFocusedOrPrimaryCascadeId() {
    try {
      const sp = new URLSearchParams(window.location.search || '');
      const focused = String(sp.get('focused') || '').trim().toLowerCase();
      if (CASCADE_UUID_RE.test(focused)) return focused;
      const pathIds = extractAllPathnameCascadeIds();
      if (pathIds.length > 0) return pathIds[0];
      const q = String(sp.get('cascadeId') || '').trim().toLowerCase();
      if (CASCADE_UUID_RE.test(q)) return q;
      const selected = document.querySelector('[data-testid=conversation-row-sidebar][data-selected=true]');
      if (selected) {
        const cid = String(selected.getAttribute('data-cascade-id') || '').trim().toLowerCase();
        if (CASCADE_UUID_RE.test(cid)) return cid;
      }
    } catch (e) {}
    return '';
  }

  function extractCascadeId() {
    return extractFocusedOrPrimaryCascadeId();
  }

  function resolveBoxCascadeId(box, totalBoxes) {
    if (!box) return '';
    try {
      const sideContainer =
        box.closest &&
        box.closest(
          '[data-testid="side-question-tab-content"], [data-testid="side-question-tab-composer"], [data-side-panel-composer], [data-media-drop-scope="subpane"]'
        );
      if (sideContainer) {
        const tabContent =
          (sideContainer.matches &&
          sideContainer.matches('[data-testid="side-question-tab-content"], [data-media-drop-scope="subpane"]')
            ? sideContainer
            : sideContainer.closest &&
              sideContainer.closest('[data-testid="side-question-tab-content"], [data-media-drop-scope="subpane"]')) ||
          sideContainer;
        const sideConv =
          tabContent && tabContent.querySelector
            ? tabContent.querySelector(
                '[data-testid="side-question-tab-conversation"][data-cascade-id], [data-testid="subagent-tab-conversation"][data-cascade-id], [data-cascade-id]'
              )
            : null;
        if (sideConv) {
          const sideCid = String(sideConv.getAttribute('data-cascade-id') || '').trim().toLowerCase();
          if (CASCADE_UUID_RE.test(sideCid)) return sideCid;
        }
        const auxRoot =
          (box.closest && box.closest('[data-testid="aux-pane-split"], [data-pane-id]')) || document;
        const strip =
          auxRoot && auxRoot.querySelector
            ? auxRoot.querySelector('[data-active-tab-id^="side_question__"], [data-active-tab-id^="subagent_convo__"]')
            : null;
        if (strip) {
          const stripCid = extractAuxConvoTabUuid(strip.getAttribute('data-active-tab-id'));
          if (stripCid) return stripCid;
        }
        return '';
      }
      const floatingComp =
        box.closest && box.closest('[data-testid="aux-pane-floating-composer"], [data-testid="aux-pane-floating-composer-host"]');
      if (floatingComp) {
        const sheetScope =
          (floatingComp.closest && floatingComp.closest('[data-pane-id], .agy-sheet')) || floatingComp.parentElement;
        const peerConv =
          sheetScope && sheetScope.querySelector
            ? sheetScope.querySelector('[data-testid="conversation-view"][data-cascade-id], [data-cascade-id]')
            : null;
        if (peerConv) {
          const peerCid = String(peerConv.getAttribute('data-cascade-id') || '').trim().toLowerCase();
          if (CASCADE_UUID_RE.test(peerCid)) return peerCid;
        }
      }
      const convView =
        box.closest && box.closest('[data-testid="conversation-view"][data-cascade-id]');
      if (convView) {
        const cid = String(convView.getAttribute('data-cascade-id') || '').trim().toLowerCase();
        if (CASCADE_UUID_RE.test(cid)) return cid;
      }
      const view = box.closest && box.closest('[data-cascade-id]');
      if (view && view !== convView) {
        const cid = String(view.getAttribute('data-cascade-id') || '').trim().toLowerCase();
        if (CASCADE_UUID_RE.test(cid)) return cid;
      }
      if (totalBoxes === 1) {
        const paneScope =
          (box.closest && box.closest('[data-pane-id], [data-testid="overview-panel-host"], main')) || document;
        const hasHomeGreeting = !!(
          (box.closest && box.closest(SELECTORS.homeGreeting)) ||
          (paneScope && paneScope.querySelector && paneScope.querySelector(SELECTORS.homeGreeting))
        );
        const hasBranchTrigger = !!(box.querySelector && box.querySelector(SELECTORS.branchPillInBox));
        if (window.location.pathname !== '/' && !hasHomeGreeting && !hasBranchTrigger) {
          return extractFocusedOrPrimaryCascadeId();
        }
      }
    } catch (e) {}
    return '';
  }

  const METRICS_HOVER_INTENT_MS = 260;

  function clearMetricsTooltipShowTimer() {
    if (window.__ag_metrics_tt_show_timer) {
      try {
        clearTimeout(window.__ag_metrics_tt_show_timer);
      } catch (e) {}
      window.__ag_metrics_tt_show_timer = null;
    }
    window.__ag_metrics_tt_intent_pill = null;
  }

  function clearMetricsTooltipHideTimer() {
    if (window.__ag_metrics_tt_hide_timer) {
      try {
        clearTimeout(window.__ag_metrics_tt_hide_timer);
      } catch (e) {}
      window.__ag_metrics_tt_hide_timer = null;
    }
  }

  function scheduleMetricsTooltipHide(delayMs = 160) {
    clearMetricsTooltipHideTimer();
    window.__ag_metrics_tt_hide_timer = setTimeout(() => {
      window.__ag_metrics_tt_hide_timer = null;
      const tt = document.getElementById('ag-live-metrics-tooltip');
      if (tt) tt.removeAttribute('data-visible');
      window.__ag_active_tooltip_pill = null;
    }, delayMs);
  }

  function copyTextWithFallback(text) {
    if (!text) return Promise.resolve(false);
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard
        .writeText(text)
        .then(() => true)
        .catch(() => fallbackExecCopy(text));
    }
    return Promise.resolve(fallbackExecCopy(text));
  }

  function fallbackExecCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;pointer-events:none;';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return !!ok;
    } catch (e) {
      return false;
    }
  }

  function ensureMetricsTooltip() {
    let tt = document.getElementById('ag-live-metrics-tooltip');
    if (tt && tt.getAttribute('data-ag-tt-ver') !== PATCH_VERSION) {
      try {
        tt.remove();
      } catch (e) {}
      tt = null;
    }
    if (!tt && document.body) {
      tt = document.createElement('div');
      tt.id = 'ag-live-metrics-tooltip';
      tt.setAttribute('data-ag-tt-ver', PATCH_VERSION);
      document.body.appendChild(tt);
    } else if (tt && tt.parentElement !== document.body && document.body) {
      document.body.appendChild(tt);
    }
    if (tt && !tt.__ag_tt_interactive_bound) {
      tt.__ag_tt_interactive_bound = true;
      tt.addEventListener('mouseenter', () => {
        clearMetricsTooltipHideTimer();
      });
      tt.addEventListener('mouseleave', () => {
        if (window.__ag_tooltip_pinned_pill && window.__ag_active_tooltip_pill === window.__ag_tooltip_pinned_pill) {
          return;
        }
        scheduleMetricsTooltipHide(120);
      });
      tt.addEventListener('click', (ev) => {
        const btn = ev.target && ev.target.closest && ev.target.closest('.ag-tt-copy-btn');
        if (!btn) return;
        ev.preventDefault();
        ev.stopPropagation();
        const cmd = String(btn.getAttribute('data-ag-copy-cmd') || '').trim();
        if (!cmd) return;
        copyTextWithFallback(cmd).then((ok) => {
          const en = isUiEnglish();
          const label = ok ? (en ? '✓ Copied' : '✓ 已复制') : en ? 'Copy failed' : '复制失败';
          tt.__ag_copy_feedback_until = Date.now() + 1800;
          tt.__ag_copy_feedback_text = label;
          tt.__ag_copy_feedback_cmd = cmd;
          if (btn.isConnected) btn.textContent = label;
          if (tt.__ag_copy_reset_timer) clearTimeout(tt.__ag_copy_reset_timer);
          tt.__ag_copy_reset_timer = setTimeout(() => {
            tt.__ag_copy_reset_timer = null;
            tt.__ag_copy_feedback_until = 0;
            tt.__ag_copy_feedback_text = '';
            tt.__ag_copy_feedback_cmd = '';
            const curBtn = tt.querySelector && tt.querySelector('.ag-tt-copy-btn');
            if (curBtn) curBtn.textContent = isUiEnglish() ? 'Copy' : '复制命令';
          }, 1800);
        });
      });
    }
    return tt;
  }

  function hideMetricsTooltipIfOwner(pill) {
    if (!pill || window.__ag_metrics_tt_intent_pill === pill) {
      clearMetricsTooltipShowTimer();
    }
    if (!pill || window.__ag_active_tooltip_pill === pill) {
      clearMetricsTooltipHideTimer();
      const tt = document.getElementById('ag-live-metrics-tooltip');
      if (tt) {
        tt.removeAttribute('data-visible');
        tt.removeAttribute('data-pinned');
        tt.removeAttribute('data-has-copy-btn');
      }
      if (!pill || window.__ag_tooltip_pinned_pill === pill) {
        window.__ag_tooltip_pinned_pill = null;
      }
      if (!pill || window.__ag_active_tooltip_pill === pill) {
        window.__ag_active_tooltip_pill = null;
      }
    }
  }

  function findFooterRow(box) {
    if (!box) return null;
    const directFooter = box.querySelector('.agy-composer-footer');
    if (directFooter && directFooter.children.length >= 2) {
      return directFooter;
    }
    const rows = box.querySelectorAll('div.flex.w-full.items-center.justify-between');
    for (let i = rows.length - 1; i >= 0; i--) {
      const r = rows[i];
      if (r.getAttribute('data-testid') === 'input-box-bottom-toolbar') continue;
      if (r.querySelector('[data-testid="model-selector-trigger"], [data-testid="send-button"]')) {
        return r;
      }
    }
    for (let i = rows.length - 1; i >= 0; i--) {
      const r = rows[i];
      if (r.getAttribute('data-testid') !== 'input-box-bottom-toolbar') return r;
    }
    return directFooter || null;
  }

  function findPillInBox(box) {
    if (!box || !box.querySelector) return null;
    return box.querySelector('[data-ag-metrics-pill="1"], .ag-live-metrics-pill, #ag-live-metrics-pill');
  }

  function measureNaturalLeftWidth(leftGroup, cachedBorderW) {
    let w = 0;
    for (let i = 0; i < leftGroup.children.length; i++) {
      const ch = leftGroup.children[i];
      if (isPillNode(ch)) continue;
      let cw = cachedBorderW ? cachedBorderW.get(ch) : undefined;
      if (typeof cw !== 'number' || cw <= 0) {
        cw = Math.max(ch.offsetWidth || 0, ch.scrollWidth || 0);
        if (cachedBorderW && cw > 0) cachedBorderW.set(ch, cw);
      }
      if (cw > 0) w += cw;
    }
    return w;
  }

  function isHiddenOfficialCtxNode(el) {
    return !!(el && el.getAttribute && el.getAttribute('data-testid') === 'context-usage-indicator');
  }

  function measureNaturalRightWidth(rightGroup, cachedBorderW) {
    if (!rightGroup || !rightGroup.children) return 0;
    let w = 0;
    let visibleCount = 0;
    for (let i = 0; i < rightGroup.children.length; i++) {
      const ch = rightGroup.children[i];
      if (isPillNode(ch) || isHiddenOfficialCtxNode(ch)) continue;
      let cw = cachedBorderW ? cachedBorderW.get(ch) : undefined;
      if (typeof cw !== 'number' || cw <= 0) {
        cw = Math.max(ch.offsetWidth || 0, ch.scrollWidth || 0);
        if (cachedBorderW && cw > 0) cachedBorderW.set(ch, cw);
      }
      if (cw > 0) {
        w += cw;
        visibleCount++;
      }
    }
    if (visibleCount > 1) {
      w += (visibleCount - 1) * 6;
    }
    return w;
  }

  function computeNeededPillWidth(pill) {
    if (!pill || pill.style.display === 'none') return 0;
    if (typeof pill.__ag_cached_needed_w === 'number' && pill.__ag_cached_needed_w > 0) {
      return pill.__ag_cached_needed_w;
    }
    const textEl = getPillTextEl(pill);
    const textScrollW = textEl ? textEl.scrollWidth || 0 : 0;
    const needed = textScrollW > 0 ? Math.ceil(textScrollW + 18) : 0;
    if (needed > 0) {
      pill.__ag_cached_needed_w = needed;
    }
    return needed;
  }

  function syncMetricsResizeObserver(box, bottomRow, leftGroup, rightGroup) {
    if (typeof ResizeObserver === 'undefined' || !bottomRow) return null;
    let state = rowStateMap.get(bottomRow);
    if (!state || state.ver !== PATCH_VERSION) {
      if (state && state.ro) {
        try {
          state.ro.disconnect();
        } catch (e) {}
        activeMetricsObservers.delete(state.ro);
      }
      if (state && state.rafId) {
        try {
          cancelAnimationFrame(state.rafId);
        } catch (e) {}
        activeMetricsRafs.delete(state.rafId);
      }
      state = {
        ver: PATCH_VERSION,
        observed: new WeakSet(),
        cachedBorderW: new WeakMap(),
        cachedContentW: new WeakMap(),
        rafId: 0,
        lastSig: '',
        lastRowW: 0,
        ro: null
      };
      const ro = new ResizeObserver((entries) => {
        if (entries && entries.length) {
          for (let i = 0; i < entries.length; i++) {
            const ent = entries[i];
            if (!ent || !ent.target) continue;
            const cw = ent.contentRect ? Math.round(ent.contentRect.width) : 0;
            if (cw > 0) state.cachedContentW.set(ent.target, cw);
            let bw = 0;
            if (ent.borderBoxSize && ent.borderBoxSize[0] && typeof ent.borderBoxSize[0].inlineSize === 'number') {
              bw = Math.round(ent.borderBoxSize[0].inlineSize);
            } else if (cw > 0) {
              bw = cw;
            }
            if (bw > 0) state.cachedBorderW.set(ent.target, bw);
          }
        }
        if (MODULES.perfShield !== false && window.__ag_is_pane_animating === true) {
          deferredAnimBoxes.add(box);
          return;
        }
        if (state.rafId) return;
        state.rafId = scheduleTrackedHandle(activeMetricsRafs, requestAnimationFrame, () => {
          state.rafId = 0;
          if (!bottomRow.isConnected || !box.isConnected) {
            try {
              ro.disconnect();
            } catch (e) {}
            activeMetricsObservers.delete(ro);
            return;
          }
          if (MODULES.perfShield !== false && window.__ag_is_pane_animating === true) {
            deferredAnimBoxes.add(box);
            return;
          }
          const curLeft = bottomRow.children[0];
          if (!curLeft) return;
          const curRight = bottomRow.children[1] || null;
          const rw = state.cachedBorderW.get(bottomRow) || bottomRow.offsetWidth || 0;
          if (rw <= 0) return;
          const lw = measureNaturalLeftWidth(curLeft, state.cachedBorderW);
          const rgw = curRight ? measureNaturalRightWidth(curRight, state.cachedBorderW) : 0;
          const curPill = findPillInBox(box);
          const nw = computeNeededPillWidth(curPill);
          const sig = rw + ':' + lw + ':' + rgw + ':' + nw;
          if (sig !== state.lastSig) {
            ensureMetricsPillForBox(box, true, false);
          }
        });
      });
      state.ro = ro;
      activeMetricsObservers.add(ro);
      rowStateMap.set(bottomRow, state);
    }
    const ro = state.ro;
    const seen = state.observed;
    const observeOnce = (el) => {
      if (el && el.nodeType === 1 && !seen.has(el)) {
        seen.add(el);
        try {
          ro.observe(el);
        } catch (e) {}
      }
    };
    observeOnce(bottomRow);
    if (rightGroup) {
      for (let i = 0; i < rightGroup.children.length; i++) {
        const ch = rightGroup.children[i];
        if (!isPillNode(ch) && !isHiddenOfficialCtxNode(ch)) observeOnce(ch);
      }
    }
    if (leftGroup) {
      for (let i = 0; i < leftGroup.children.length; i++) {
        const ch = leftGroup.children[i];
        if (!isPillNode(ch)) observeOnce(ch);
      }
    }
    return state;
  }

  function showMetricsTooltipForPill(pill) {
    if (!pill || !pill.isConnected) return;
    if (isMetricsOfficialBtnEnabled() && isOfficialQuotaOpenForPill(pill)) return;
    const map = isWeakMapInstance(window.__ag_pill_tooltip_map) ? window.__ag_pill_tooltip_map : pillTooltipMap;
    const ttHtml = map.get(pill);
    if (!ttHtml) return;
    const tt = ensureMetricsTooltip();
    if (!tt) return;
    if (tt.innerHTML !== ttHtml) {
      tt.innerHTML = ttHtml;
    }
    syncMetricsTooltipCopyAttr(tt);
    window.__ag_active_tooltip_pill = pill;
    const r = pill.getBoundingClientRect();
    const ttWidth = Math.min(480, Math.max(350, tt.offsetWidth || 400));
    const preferRightAlign = r.right > window.innerWidth * 0.45;
    const rawLeft = preferRightAlign ? r.right - ttWidth : r.left;
    const left = Math.max(12, Math.min(rawLeft, window.innerWidth - ttWidth - 16));
    const bottomPx = Math.min(window.innerHeight - r.top + 8, window.innerHeight - (tt.offsetHeight || 240) - 12);
    tt.style.left = left + 'px';
    tt.style.bottom = Math.max(8, bottomPx) + 'px';
    if (window.__ag_tooltip_pinned_pill === pill) {
      tt.setAttribute('data-pinned', '1');
    } else {
      tt.removeAttribute('data-pinned');
    }
    tt.setAttribute('data-visible', '1');
  }

  function createPillElement() {
    const pill = document.createElement('div');
    pill.className = 'ag-live-metrics-pill';
    pill.setAttribute('data-ag-metrics-pill', '1');
    pill.setAttribute('data-ag-pill-ver', PATCH_VERSION);
    const span = document.createElement('span');
    span.className = 'ag-live-metrics-text';
    span.setAttribute('data-ag-metrics-text', '1');
    pill.appendChild(span);
    pill.addEventListener('mouseenter', () => {
      const tt = document.getElementById('ag-live-metrics-tooltip');
      const ttVisible = !!(tt && tt.getAttribute('data-visible') === '1');
      if (ttVisible && window.__ag_active_tooltip_pill === pill) {
        clearMetricsTooltipHideTimer();
        showMetricsTooltipForPill(pill);
        return;
      }
      if (!ttVisible) {
        clearMetricsTooltipHideTimer();
      }
      if (window.__ag_metrics_tt_show_timer && window.__ag_metrics_tt_intent_pill === pill) {
        return;
      }
      clearMetricsTooltipShowTimer();
      window.__ag_metrics_tt_intent_pill = pill;
      window.__ag_metrics_tt_show_timer = setTimeout(() => {
        window.__ag_metrics_tt_show_timer = null;
        window.__ag_metrics_tt_intent_pill = null;
        if (!pill.isConnected) return;
        if (typeof pill.matches === 'function' && !pill.matches(':hover')) return;
        clearMetricsTooltipHideTimer();
        showMetricsTooltipForPill(pill);
      }, METRICS_HOVER_INTENT_MS);
    });
    pill.addEventListener('mouseleave', () => {
      if (window.__ag_metrics_tt_intent_pill === pill) {
        clearMetricsTooltipShowTimer();
      }
      if (window.__ag_active_tooltip_pill !== pill) {
        const tt = document.getElementById('ag-live-metrics-tooltip');
        if (
          tt &&
          tt.getAttribute('data-visible') === '1' &&
          !window.__ag_metrics_tt_hide_timer &&
          !(typeof tt.matches === 'function' && tt.matches(':hover'))
        ) {
          scheduleMetricsTooltipHide(160);
        }
        return;
      }
      if (window.__ag_tooltip_pinned_pill === pill) {
        return;
      }
      const tt = document.getElementById('ag-live-metrics-tooltip');
      if (tt && tt.querySelector && tt.querySelector('.ag-tt-copy-btn')) {
        scheduleMetricsTooltipHide(160);
      } else {
        scheduleMetricsTooltipHide(140);
      }
    });
    pill.addEventListener('pointerdown', () => {
      pill.__ag_official_open_on_down = isMetricsOfficialBtnEnabled() && isOfficialQuotaOpenForPill(pill);
    });
    pill.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!isMetricsOfficialBtnEnabled()) {
        return;
      }
      const officialBtn = findOfficialCtxButtonForPill(pill);
      if (officialBtn && typeof officialBtn.click === 'function') {
        const ownerBox = findComposerBoxForNode(pill);
        if (ownerBox) syncOfficialCtxExpandedState(ownerBox);
        const wasOpenOnDown = Boolean(pill.__ag_official_open_on_down);
        pill.__ag_official_open_on_down = false;
        clearMetricsTooltipShowTimer();
        clearMetricsTooltipHideTimer();
        window.__ag_tooltip_pinned_pill = null;
        hideMetricsTooltipIfOwner(pill);
        if (wasOpenOnDown) {
          if (officialBtn.getAttribute('aria-expanded') === 'true') {
            officialBtn.click();
          }
          return;
        }
        alignOfficialCtxAnchorToPill(officialBtn, pill);
        officialBtn.click();
        return;
      }
      const tt = document.getElementById('ag-live-metrics-tooltip');
      const ttVisible = !!(tt && tt.getAttribute('data-visible') === '1');
      if (ttVisible && window.__ag_active_tooltip_pill === pill && window.__ag_tooltip_pinned_pill === pill) {
        window.__ag_tooltip_pinned_pill = null;
        hideMetricsTooltipIfOwner(pill);
        return;
      }
      window.__ag_tooltip_pinned_pill = pill;
      clearMetricsTooltipShowTimer();
      clearMetricsTooltipHideTimer();
      showMetricsTooltipForPill(pill);
    });
    return pill;
  }

  function ensureMetricsPillForBox(box, forceLayout = false, resetHysteresis = false) {
    if (!MODULES.metrics || !box) return null;
    const bottomRow = findFooterRow(box);
    if (!bottomRow || !bottomRow.children[0]) return null;
    const leftGroup = bottomRow.children[0];
    const rightGroup = bottomRow.children[1] || null;

    let pill = findPillInBox(box);
    syncOfficialCtxButtonsState(isMetricsOfficialBtnEnabled());
    let isNewPill = false;
    if (!pill) {
      isNewPill = true;
      pill = createPillElement();
    } else if (pill.getAttribute('data-ag-pill-ver') !== PATCH_VERSION) {
      // Hot-reload seamlessly replaces stale pill DOM from a previous runtime closure so click/hover handlers never read outdated MODULES.
      const oldPill = pill;
      const freshPill = createPillElement();
      const oldText = getPillTextEl(oldPill);
      const freshText = getPillTextEl(freshPill);
      if (oldText && freshText && oldText.innerHTML) {
        freshText.innerHTML = oldText.innerHTML;
      }
      if (oldPill.style && oldPill.style.display) {
        freshPill.style.display = oldPill.style.display;
      }
      for (const attr of ['data-ag-cascade-id', 'data-ag-rendered-cid', 'data-ag-row-mode', 'data-ag-pending']) {
        const v = oldPill.getAttribute(attr);
        if (v !== null) freshPill.setAttribute(attr, v);
      }
      const ttMap = isWeakMapInstance(window.__ag_pill_tooltip_map) ? window.__ag_pill_tooltip_map : pillTooltipMap;
      if (ttMap && typeof ttMap.get === 'function' && ttMap.has(oldPill)) {
        ttMap.set(freshPill, ttMap.get(oldPill));
      }
      if (window.__ag_active_tooltip_pill === oldPill) window.__ag_active_tooltip_pill = freshPill;
      if (window.__ag_tooltip_pinned_pill === oldPill) window.__ag_tooltip_pinned_pill = freshPill;
      if (oldPill.parentElement) {
        oldPill.replaceWith(freshPill);
      } else {
        isNewPill = true;
      }
      pill = freshPill;
    } else if (!pill.hasAttribute('data-ag-metrics-pill')) {
      pill.setAttribute('data-ag-metrics-pill', '1');
      pill.setAttribute('data-ag-pill-ver', PATCH_VERSION);
      if (pill.classList && !pill.classList.contains('ag-live-metrics-pill')) {
        pill.classList.add('ag-live-metrics-pill');
      }
      const textEl = getPillTextEl(pill);
      if (textEl) {
        if (textEl.classList && !textEl.classList.contains('ag-live-metrics-text')) {
          textEl.classList.add('ag-live-metrics-text');
        }
        textEl.setAttribute('data-ag-metrics-text', '1');
      }
    }

    const rowState = syncMetricsResizeObserver(box, bottomRow, leftGroup, rightGroup);
    const targetInlineGroup = rightGroup || leftGroup;

    const isMountedHere =
      pill.parentElement === targetInlineGroup ||
      (bottomRow.parentElement && pill.parentElement === bottomRow.parentElement);
    if (!forceLayout && !resetHysteresis && !isNewPill && isMountedHere && rowState && rowState.lastSig) {
      return pill;
    }
    if (
      MODULES.perfShield !== false &&
      !isNewPill &&
      isMountedHere &&
      window.__ag_is_pane_animating === true
    ) {
      deferredAnimBoxes.add(box);
      return pill;
    }

    const rowW = (rowState && rowState.cachedBorderW.get(bottomRow)) || bottomRow.offsetWidth || 0;
    if (rowW <= 0) {
      if (!isMountedHere) {
        targetInlineGroup.appendChild(pill);
      }
      return pill;
    }
    const leftW = measureNaturalLeftWidth(leftGroup, rowState ? rowState.cachedBorderW : null);
    const rightW = rightGroup
      ? measureNaturalRightWidth(rightGroup, rowState ? rowState.cachedBorderW : null)
      : 0;
    const neededPillW = computeNeededPillWidth(pill);
    const curLayoutSig = rowW + ':' + leftW + ':' + rightW + ':' + neededPillW;

    if (!forceLayout && !isNewPill && isMountedHere && rowState && rowState.lastSig === curLayoutSig) {
      return pill;
    }

    if (rowState) {
      rowState.lastSig = curLayoutSig;
      rowState.lastRowW = rowW;
    }
    const availMiddleW = rowW - leftW - rightW - 14;
    const enterBottomPx = Math.max(MIDDLE_ENTER_BOTTOM_PX, neededPillW + 6);
    const exitBottomPx = Math.max(MIDDLE_EXIT_BOTTOM_PX, enterBottomPx + 16);

    const prevMode = resetHysteresis ? 'middle' : pill.getAttribute('data-ag-row-mode') || 'middle';
    const useBottomRow = prevMode === 'bottom' ? availMiddleW < exitBottomPx : availMiddleW < enterBottomPx;
    const rowMode = useBottomRow ? 'bottom' : 'middle';

    if (bottomRow.getAttribute('data-ag-row-mode') !== rowMode) {
      bottomRow.setAttribute('data-ag-row-mode', rowMode);
    }
    if (pill.getAttribute('data-ag-row-mode') !== rowMode) {
      pill.setAttribute('data-ag-row-mode', rowMode);
    }

    if (useBottomRow) {
      const cardParent = bottomRow.parentElement;
      if (cardParent && (pill.parentElement !== cardParent || pill.previousElementSibling !== bottomRow)) {
        bottomRow.after(pill);
      }
    } else {
      if (pill.parentElement !== targetInlineGroup) {
        targetInlineGroup.appendChild(pill);
      }
    }

    return pill;
  }

  function pruneOrphanedPills(activeBoxes) {
    const activeSet = new Set(activeBoxes || []);
    const allPills = document.querySelectorAll('[data-ag-metrics-pill="1"], .ag-live-metrics-pill, #ag-live-metrics-pill');
    const kept = [];
    for (let i = 0; i < allPills.length; i++) {
      const p = allPills[i];
      let ownerBox = null;
      for (let j = 0; j < activeBoxes.length; j++) {
        if (activeBoxes[j] && activeBoxes[j].contains && activeBoxes[j].contains(p)) {
          ownerBox = activeBoxes[j];
          break;
        }
      }
      if (!ownerBox || !activeSet.has(ownerBox)) {
        hideMetricsTooltipIfOwner(p);
        p.remove();
      } else {
        kept.push({ pill: p, box: ownerBox });
      }
    }
    if (window.__ag_active_tooltip_pill && !window.__ag_active_tooltip_pill.isConnected) {
      hideMetricsTooltipIfOwner(null);
    }
    return kept;
  }

  function assignPrimaryPillIds(mountedEntries, primaryCid) {
    if (!Array.isArray(mountedEntries) || mountedEntries.length === 0) return null;
    let primary = null;
    for (let i = 0; i < mountedEntries.length; i++) {
      const { pill, box } = mountedEntries[i];
      const focused = !(box.closest && box.closest('[data-pane-unfocused]'));
      if (focused && (!primaryCid || pill.getAttribute('data-ag-cascade-id') === primaryCid)) {
        primary = pill;
        break;
      }
    }
    if (!primary) {
      for (let i = 0; i < mountedEntries.length; i++) {
        const { pill, box } = mountedEntries[i];
        if (!(box.closest && box.closest('[data-pane-unfocused]'))) {
          primary = pill;
          break;
        }
      }
    }
    if (!primary && primaryCid) {
      for (let i = 0; i < mountedEntries.length; i++) {
        if (mountedEntries[i].pill.getAttribute('data-ag-cascade-id') === primaryCid) {
          primary = mountedEntries[i].pill;
          break;
        }
      }
    }
    if (!primary) primary = mountedEntries[0].pill;

    for (let i = 0; i < mountedEntries.length; i++) {
      const p = mountedEntries[i].pill;
      const t = getPillTextEl(p);
      if (p === primary) {
        if (p.id !== 'ag-live-metrics-pill') p.id = 'ag-live-metrics-pill';
        if (t && t.id !== 'ag-live-metrics-text') t.id = 'ag-live-metrics-text';
      } else {
        if (p.id) p.removeAttribute('id');
        if (t && t.id) t.removeAttribute('id');
      }
    }
    return primary;
  }

  function hasLocalMetricsDb(cached) {
    if (!cached || typeof cached !== 'object') return false;
    if (typeof cached.dbFound === 'boolean') return cached.dbFound;
    return Boolean(cached.hasData || cached.sig);
  }

  function isBoxActivelyRunning(box) {
    return !!(box && box.querySelector && box.querySelector('[data-testid="input-cancel-button"]'));
  }

  function shouldShowPendingForBox(box, cid) {
    if (!cid || !CASCADE_UUID_RE.test(cid)) return false;
    const cached = metricsById[cid];
    if (!hasLocalMetricsDb(cached)) {
      delete pendingRunUntilByCid[cid];
      return false;
    }
    if (isBoxActivelyRunning(box)) {
      pendingRunUntilByCid[cid] = Date.now() + 2500;
      return true;
    }
    return (pendingRunUntilByCid[cid] || 0) > Date.now();
  }

  function applyPendingStateToPill(box, pill) {
    if (!pill) return;
    const textEl = getPillTextEl(pill);
    const ttMap = isWeakMapInstance(window.__ag_pill_tooltip_map) ? window.__ag_pill_tooltip_map : pillTooltipMap;
    pill.removeAttribute('data-ag-rendered-cid');
    pill.setAttribute('data-ag-pending', '1');
    ttMap.delete(pill);
    hideMetricsTooltipIfOwner(pill);
    const pendingLabel = isUiEnglish() ? 'Measuring\u2026' : '采样中\u2026';
    const nextHtml = `${PENDING_RING_SVG}<span class="ag-ring-after">${pendingLabel}</span>`;
    const textChanged = !!(textEl && textEl.innerHTML !== nextHtml);
    if (textEl && textChanged) {
      textEl.innerHTML = nextHtml;
      pill.__ag_cached_needed_w = 0;
    }
    const wasHidden = pill.style.display !== 'inline-flex';
    if (wasHidden) {
      pill.style.display = 'inline-flex';
      pill.__ag_cached_needed_w = 0;
    }
    const visChanged = setBoxPillVisible(box, true);
    if (wasHidden || textChanged || visChanged) {
      scheduleDeferredPillLayout(box);
    }
  }

  function applyPayloadToPill(box, pill, payload) {
    if (!pill) return;
    const textEl = getPillTextEl(pill);
    const ttMap = isWeakMapInstance(window.__ag_pill_tooltip_map) ? window.__ag_pill_tooltip_map : pillTooltipMap;
    if (!payload || !payload.hasData) {
      pill.removeAttribute('data-ag-rendered-cid');
      pill.removeAttribute('data-ag-pending');
      pill.__ag_cached_needed_w = 0;
      if (textEl && textEl.innerHTML !== '') {
        textEl.innerHTML = '';
      }
      if (pill.style.display !== 'none') pill.style.display = 'none';
      setBoxPillVisible(box, false);
      ttMap.delete(pill);
      hideMetricsTooltipIfOwner(pill);
      return;
    }
    pill.removeAttribute('data-ag-pending');
    const renderedCid = String(payload.cascadeId || pill.getAttribute('data-ag-cascade-id') || '').trim().toLowerCase();
    if (renderedCid) {
      delete pendingRunUntilByCid[renderedCid];
      if (pill.getAttribute('data-ag-rendered-cid') !== renderedCid) {
        pill.setAttribute('data-ag-rendered-cid', renderedCid);
      }
    } else {
      pill.removeAttribute('data-ag-rendered-cid');
    }
    const nextTooltip = payload.tooltipHtml || '';
    ttMap.set(pill, nextTooltip);
    if (window.__ag_active_tooltip_pill === pill) {
      const tt = document.getElementById('ag-live-metrics-tooltip');
      if (tt && tt.getAttribute('data-visible') === '1' && tt.innerHTML !== nextTooltip) {
        tt.innerHTML = nextTooltip;
        syncMetricsTooltipCopyAttr(tt);
        if (tt.__ag_copy_feedback_until > Date.now() && tt.__ag_copy_feedback_cmd) {
          const newBtn = tt.querySelector && tt.querySelector('.ag-tt-copy-btn');
          if (
            newBtn &&
            String(newBtn.getAttribute('data-ag-copy-cmd') || '').trim() === tt.__ag_copy_feedback_cmd
          ) {
            newBtn.textContent = tt.__ag_copy_feedback_text || (isUiEnglish() ? '✓ Copied' : '✓ 已复制');
          }
        }
      }
    }
    const nextHtml = payload.inlineHtml || '';
    const textChanged = !!(textEl && textEl.innerHTML !== nextHtml);
    if (textEl && textChanged) {
      textEl.innerHTML = nextHtml;
      pill.__ag_cached_needed_w = 0;
    }
    const wasHidden = pill.style.display !== 'inline-flex';
    if (wasHidden) {
      pill.style.display = 'inline-flex';
      pill.__ag_cached_needed_w = 0;
    }
    const visChanged = setBoxPillVisible(box, true);
    if (wasHidden || textChanged || visChanged) {
      scheduleDeferredPillLayout(box);
    }
  }

  function syncPillForResolvedCascade(box, pill, cid) {
    if (!pill) return;
    if (!cid) {
      if (pill.hasAttribute('data-ag-cascade-id')) {
        pill.removeAttribute('data-ag-cascade-id');
      }
      applyPayloadToPill(box, pill, null);
      return;
    }
    if (pill.getAttribute('data-ag-cascade-id') !== cid) {
      pill.setAttribute('data-ag-cascade-id', cid);
    }
    const renderedCid = String(pill.getAttribute('data-ag-rendered-cid') || '').trim().toLowerCase();
    const cached = metricsById[cid];
    if (cached && cached.hasData) {
      if (renderedCid !== cid || pill.hasAttribute('data-ag-pending') || pill.style.display !== 'inline-flex') {
        applyPayloadToPill(box, pill, cached);
      }
    } else if (shouldShowPendingForBox(box, cid)) {
      applyPendingStateToPill(box, pill);
    } else if (renderedCid !== '' || pill.hasAttribute('data-ag-pending') || pill.style.display === 'inline-flex') {
      applyPayloadToPill(box, pill, null);
    }
  }

  function ensureMetricsPill(forceLayout = false, resetHysteresis = false) {
    if (IS_SWARM_PLUGIN_FRAME) return null;
    syncMetricsActiveAttr();
    if (!MODULES.metrics) {
      document.querySelectorAll('#ag-live-metrics-pill, .ag-live-metrics-pill, [data-ag-metrics-pill]').forEach((el) => {
        el.style.display = 'none';
      });
      clearAllBoxPillVisible();
      for (const ro of activeMetricsObservers) {
        try {
          ro.disconnect();
        } catch (e) {}
      }
      activeMetricsObservers.clear();
      metricsDomObserverStarted = false;
      hideMetricsTooltipIfOwner(null);
      return null;
    }
    const boxes = getAllInputBoxes();
    const totalBoxes = boxes.length;
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i];
      const pill = ensureMetricsPillForBox(box, forceLayout, resetHysteresis);
      if (pill) {
        syncPillForResolvedCascade(box, pill, resolveBoxCascadeId(box, totalBoxes));
      }
    }
    const kept = pruneOrphanedPills(boxes);
    return assignPrimaryPillIds(kept, extractFocusedOrPrimaryCascadeId());
  }

  window.__ag_ensure_metrics_pill_fn = ensureMetricsPill;

  const MAX_RENDERER_METRICS_CACHE = 32;
  function putMetricsById(cid, payload) {
    if (cid in metricsById) delete metricsById[cid];
    metricsById[cid] = payload;
    const keys = Object.keys(metricsById);
    if (keys.length > MAX_RENDERER_METRICS_CACHE) {
      const watchedSet = new Set(
        Array.isArray(window.__ag_watched_cascade_ids) ? window.__ag_watched_cascade_ids : []
      );
      let excess = keys.length - MAX_RENDERER_METRICS_CACHE;
      for (let i = 0; i < keys.length && excess > 0; i++) {
        const k = keys[i];
        if (k === cid || watchedSet.has(k)) continue;
        delete metricsById[k];
        excess -= 1;
      }
    }
  }

  window.__ag_render_metrics = function (payload) {
    try {
      if (IS_SWARM_PLUGIN_FRAME || !MODULES.metrics || !payload || typeof payload !== 'object') return;
      const cid = String(payload.cascadeId || '').trim().toLowerCase();
      if (!CASCADE_UUID_RE.test(cid)) return;
      putMetricsById(cid, payload);
      const primaryCid = window.__ag_watched_cascade_id || extractFocusedOrPrimaryCascadeId();
      if (!primaryCid || cid === primaryCid) {
        window.__ag_last_metrics = payload;
      }
      const boxes = getAllInputBoxes();
      const totalBoxes = boxes.length;
      if (totalBoxes === 0) return;
      let mountedNewPill = false;
      for (let i = 0; i < totalBoxes; i++) {
        const box = boxes[i];
        let pill = findPillInBox(box);
        syncOfficialCtxButtonsState(isMetricsOfficialBtnEnabled());
        if (!pill || pill.getAttribute('data-ag-pill-ver') !== PATCH_VERSION) {
          pill = ensureMetricsPillForBox(box, false, false);
          if (!pill) continue;
          mountedNewPill = true;
        }
        const boxCid =
          resolveBoxCascadeId(box, totalBoxes) ||
          String(pill.getAttribute('data-ag-cascade-id') || '').trim().toLowerCase();
        if (boxCid && pill.getAttribute('data-ag-cascade-id') !== boxCid) {
          pill.setAttribute('data-ag-cascade-id', boxCid);
        }
        if (boxCid === cid) {
          if (payload.hasData) {
            applyPayloadToPill(box, pill, payload);
          } else if (shouldShowPendingForBox(box, cid)) {
            applyPendingStateToPill(box, pill);
          } else {
            applyPayloadToPill(box, pill, null);
          }
        }
      }
      if (mountedNewPill) {
        const kept = pruneOrphanedPills(boxes);
        assignPrimaryPillIds(kept, primaryCid);
      }
    } catch (e) {}
  };

  function sendMetricsSubscription(watchedIds, watchedSig, forceRetry = false) {
    if (typeof window.__agRequestMetrics !== 'function') return false;
    if (!forceRetry && watchedSig === window.__ag_watched_cascade_sig) return true;
    try {
      window.__agRequestMetrics(JSON.stringify(watchedIds));
      window.__ag_watched_cascade_sig = watchedSig;
      lastMetricsReqAt = Date.now();
      return true;
    } catch (e) {
      return false;
    }
  }

  if (!IS_SWARM_PLUGIN_FRAME && document.documentElement) {
    document.documentElement.removeAttribute('data-ag-page-type');
  }

  function checkRouteAndMountMetrics() {
    try {
      if (IS_SWARM_PLUGIN_FRAME) {
        if (document.documentElement.getAttribute('data-ag-page-type') !== 'plugin') {
          document.documentElement.setAttribute('data-ag-page-type', 'plugin');
        }
        return true;
      }
      if (document.hidden) return false;
      if (window.__ag_is_pane_animating) {
        deferredRouteMountAfterAnim = true;
        return false;
      }
      const boxes = getAllInputBoxes();
      const totalBoxes = boxes.length;
      const paneCids = [];
      const activeIds = [];
      const seenIds = new Set();
      for (let i = 0; i < boxes.length; i++) {
        const boxCid = resolveBoxCascadeId(boxes[i], totalBoxes);
        paneCids.push(boxCid);
        if (boxCid && !seenIds.has(boxCid)) {
          seenIds.add(boxCid);
          activeIds.push(boxCid);
        }
      }

      const pathname = window.location.pathname;
      const isChatRoute = pathname.startsWith('/c/');
      const primaryCid = extractFocusedOrPrimaryCascadeId() || activeIds[0] || '';
      syncMetricsActiveAttr();

      if (!MODULES.metrics) {
        document.querySelectorAll('#ag-live-metrics-pill, .ag-live-metrics-pill, [data-ag-metrics-pill]').forEach((el) => {
          if (el.style.display !== 'none') el.style.display = 'none';
        });
        clearAllBoxPillVisible();
        hideMetricsTooltipIfOwner(null);
        return true;
      }

      for (let i = 0; i < boxes.length; i++) {
        const box = boxes[i];
        const pill = ensureMetricsPillForBox(box, false, false);
        if (pill) {
          syncPillForResolvedCascade(box, pill, paneCids[i]);
        }
        syncOfficialCtxExpandedState(box);
        if (typeof window.__ag_sync_composer_shelves_fn === 'function') {
          window.__ag_sync_composer_shelves_fn(box);
        }
      }

      const kept = pruneOrphanedPills(boxes);
      assignPrimaryPillIds(kept, primaryCid);

      const watchedIds = boxes.length === 0 && isChatRoute ? extractAllPathnameCascadeIds() : activeIds;
      const watchedSig = watchedIds.join(',');
      const primaryWatched = (primaryCid && seenIds.has(primaryCid) ? primaryCid : watchedIds[0]) || '';
      window.__ag_watched_cascade_ids = watchedIds;
      window.__ag_watched_cascade_id = primaryWatched;
      window.__ag_last_metrics = primaryWatched ? metricsById[primaryWatched] || null : null;

      let hasUnackedCid = false;
      for (let i = 0; i < watchedIds.length; i++) {
        if (!(watchedIds[i] in metricsById)) {
          hasUnackedCid = true;
          break;
        }
      }
      if (watchedSig !== window.__ag_watched_cascade_sig) {
        sendMetricsSubscription(watchedIds, watchedSig, false);
      } else if (hasUnackedCid && Date.now() - lastMetricsReqAt >= 1200) {
        sendMetricsSubscription(watchedIds, watchedSig, true);
      }
    } catch (e) {}
  }

  function syncPageTypeAttrImmediate() {
    if (IS_SWARM_PLUGIN_FRAME && document.documentElement) {
      if (document.documentElement.getAttribute('data-ag-page-type') !== 'plugin') {
        document.documentElement.setAttribute('data-ag-page-type', 'plugin');
      }
    }
  }

  function syncWindowHiddenAttr() {
    if (IS_SWARM_PLUGIN_FRAME || !document.documentElement) return;
    if (MODULES.perfShield !== false && document.hidden) {
      if (!document.documentElement.hasAttribute('data-ag-window-hidden')) {
        document.documentElement.setAttribute('data-ag-window-hidden', '1');
      }
    } else if (document.documentElement.hasAttribute('data-ag-window-hidden')) {
      document.documentElement.removeAttribute('data-ag-window-hidden');
    }
  }

  window.__ag_sync_page_type_immediate_fn = syncPageTypeAttrImmediate;
  window.__ag_sync_visibility_fn = syncWindowHiddenAttr;
  syncWindowHiddenAttr();

  if (!IS_SWARM_PLUGIN_FRAME && typeof document.addEventListener === 'function') {
    const onPerfVisChange = () => {
      syncWindowHiddenAttr();
    };
    document.addEventListener('visibilitychange', onPerfVisChange);
    window.__ag_cleanup_fns.push(() => {
      document.removeEventListener('visibilitychange', onPerfVisChange);
      if (document.documentElement) {
        document.documentElement.removeAttribute('data-ag-window-hidden');
      }
    });
  }

  function scheduleRouteCheck() {
    if (IS_SWARM_PLUGIN_FRAME) return;
    if (metricsDomCheckRafId) {
      try {
        cancelAnimationFrame(metricsDomCheckRafId);
      } catch (e) {}
      activeMetricsRafs.delete(metricsDomCheckRafId);
      metricsDomCheckRafId = 0;
    }
    if (routeCheckRafId) {
      try {
        cancelAnimationFrame(routeCheckRafId);
      } catch (e) {}
      activeMetricsRafs.delete(routeCheckRafId);
      routeCheckRafId = 0;
    }
    if (metricsRouteTimers.size > 0) {
      for (const tid of metricsRouteTimers) {
        try {
          clearTimeout(tid);
        } catch (e) {}
      }
      metricsRouteTimers.clear();
    }
    const runCheck = (isLateFallback = false) => {
      if (
        isLateFallback &&
        Array.isArray(window.__ag_watched_cascade_ids) &&
        window.__ag_watched_cascade_ids.length > 0 &&
        document.getElementById('ag-live-metrics-pill')
      ) {
        return;
      }
      if (typeof window.__ag_check_route_fn === 'function') window.__ag_check_route_fn();
    };
    routeCheckRafId = scheduleTrackedHandle(activeMetricsRafs, requestAnimationFrame, () => {
      routeCheckRafId = 0;
      scheduleTrackedHandle(metricsRouteTimers, (cb) => setTimeout(cb, 0), () => runCheck(false));
    });
    scheduleTrackedHandle(metricsRouteTimers, (cb) => setTimeout(cb, 140), () => runCheck(false));
    scheduleTrackedHandle(metricsRouteTimers, (cb) => setTimeout(cb, 400), () => runCheck(true));
  }

  let lastFocusedPaneRef = null;
  let lastFocusedKey = '';
  window.__ag_trigger_route_check_fn = scheduleRouteCheck;
  window.__ag_metrics_focusin_fn = (e) => {
    const t = e && e.target;
    if (!t || !t.closest) return;
    if (isPdfSubtree(t)) return;
    const rawId = String(SELECTORS.inputBoxId || '').trim().replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const baseSel =
      '[data-pane-id], [data-testid="conversation-view"], [data-testid="side-question-tab-content"], [data-media-drop-scope="subpane"], [data-side-panel-strip]';
    const matchSel = rawId ? `${baseSel}, [id="${rawId}"]` : baseSel;
    const matched = t.closest(matchSel);
    if (matched) {
      const paneScope =
        t.closest('[data-pane-id], [data-testid="side-question-tab-content"], [data-media-drop-scope="subpane"], [data-testid="conversation-view"]') ||
        matched;
      const fallbackCid =
        (paneScope.getAttribute && paneScope.getAttribute('data-quotable-fallback-cascade-id')) ||
        (paneScope.closest &&
          paneScope
            .closest('[data-quotable-fallback-cascade-id]')
            ?.getAttribute('data-quotable-fallback-cascade-id')) ||
        '';
      const activeTabEl = document.querySelector('[data-side-panel-strip] [data-tab-id][data-active="true"], [data-side-panel-strip] [data-tab-id][aria-selected="true"]');
      const activeTabId = activeTabEl ? activeTabEl.getAttribute('data-tab-id') || '' : '';
      const curKey = `${window.location.pathname || ''}|${fallbackCid}|${activeTabId}`;
      const prevPane = lastFocusedPaneRef && typeof lastFocusedPaneRef.deref === 'function' ? lastFocusedPaneRef.deref() : null;
      if (
        prevPane === paneScope &&
        curKey === lastFocusedKey &&
        document.getElementById('ag-live-metrics-pill')
      ) {
        return;
      }
      lastFocusedPaneRef = typeof WeakRef === 'function' ? new WeakRef(paneScope) : null;
      lastFocusedKey = curKey;
      scheduleRouteCheck();
    }
  };
  window.__ag_metrics_click_fn = (e) => {
    const t = e && e.target;
    if (!t || !t.closest) return;
    if (isPdfSubtree(t)) {
      if (window.__ag_tooltip_pinned_pill) {
        const pinned = window.__ag_tooltip_pinned_pill;
        window.__ag_tooltip_pinned_pill = null;
        hideMetricsTooltipIfOwner(pinned);
      }
      return;
    }
    if (
      !isMetricsOfficialBtnEnabled() &&
      !window.__ag_ctx_close_bypass &&
      t.closest('[data-testid="context-usage-indicator"]')
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (window.__ag_tooltip_pinned_pill) {
      const insidePill = t.closest('#ag-live-metrics-pill, .ag-live-metrics-pill, [data-ag-metrics-pill]');
      const insideTt = t.closest('#ag-live-metrics-tooltip');
      if (!insidePill && !insideTt) {
        const pinned = window.__ag_tooltip_pinned_pill;
        window.__ag_tooltip_pinned_pill = null;
        hideMetricsTooltipIfOwner(pinned);
      }
    }
    if (t.closest('[data-tab-id], [data-side-panel-strip]')) {
      scheduleRouteCheck();
      if (window.__ag_token_icon_style === 'monochrome' && typeof window.__ag_sync_mono_plugin_icons_fn === 'function') {
        requestAnimationFrame(() => {
          try {
            window.__ag_sync_mono_plugin_icons_fn();
          } catch (e) {}
        });
      }
    }
  };
  window.__ag_metrics_keydown_fn = (e) => {
    if (!window.__ag_tooltip_pinned_pill) return;
    if (e && e.key === 'Escape') {
      const pinned = window.__ag_tooltip_pinned_pill;
      window.__ag_tooltip_pinned_pill = null;
      hideMetricsTooltipIfOwner(pinned);
    }
  };

  if (!IS_SWARM_PLUGIN_FRAME && !window.__ag_metrics_focusin_installed) {
    window.__ag_metrics_focusin_installed = true;
    document.addEventListener(
      'focusin',
      (e) => {
        if (typeof window.__ag_metrics_focusin_fn === 'function') {
          window.__ag_metrics_focusin_fn(e);
        }
      },
      true
    );
  }
  if (!IS_SWARM_PLUGIN_FRAME && !window.__ag_metrics_click_installed) {
    window.__ag_metrics_click_installed = true;
    document.addEventListener(
      'click',
      (e) => {
        if (typeof window.__ag_metrics_click_fn === 'function') {
          window.__ag_metrics_click_fn(e);
        }
      },
      true
    );
  }
  if (!IS_SWARM_PLUGIN_FRAME && !window.__ag_metrics_keydown_installed) {
    window.__ag_metrics_keydown_installed = true;
    document.addEventListener(
      'keydown',
      (e) => {
        if (typeof window.__ag_metrics_keydown_fn === 'function') {
          window.__ag_metrics_keydown_fn(e);
        }
      },
      true
    );
  }

  if (!IS_SWARM_PLUGIN_FRAME && !window.__ag_history_hook_installed) {
    window.__ag_history_hook_installed = true;
    const triggerRouteCheck = () => {
      if (typeof window.__ag_trigger_route_check_fn === 'function') {
        window.__ag_trigger_route_check_fn();
        return;
      }
      requestAnimationFrame(() => {
        setTimeout(() => {
          if (typeof window.__ag_check_route_fn === 'function') window.__ag_check_route_fn();
        }, 0);
      });
      setTimeout(() => {
        if (typeof window.__ag_check_route_fn === 'function') window.__ag_check_route_fn();
      }, 120);
      setTimeout(() => {
        if (typeof window.__ag_check_route_fn === 'function') window.__ag_check_route_fn();
      }, 400);
    };
    const wrapHistory = (type) => {
      const orig = history[type];
      if (typeof orig !== 'function') return;
      history[type] = function (...args) {
        const ret = orig.apply(this, args);
        triggerRouteCheck();
        return ret;
      };
    };
    wrapHistory('pushState');
    wrapHistory('replaceState');
    window.addEventListener('popstate', triggerRouteCheck);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && typeof window.__ag_check_route_fn === 'function') {
        window.__ag_check_route_fn();
      }
    });
  }

  const METRICS_DOM_SKIP_SEL =
    '[data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, .prose, .markdown, pre, code, .monaco-editor, .monaco-diff-editor, .view-lines, .code-line, .xterm, .pdf-sdk-root, .pdf-viewer, .pdfViewer, .pdf-viewport, .page-container, .textLayer, .annotationLayer, .canvasWrapper, [data-page-number], canvas, #ag-live-metrics-pill, .ag-live-metrics-pill, [data-ag-metrics-pill], #ag-live-metrics-tooltip, [data-testid="conversation-list-sidebar"]';

  function isMetricsRelevantNode(node, rawInputId, watchDescendantSel) {
    if (!node || node.nodeType !== 1) return 0;
    if (rawInputId && node.id === rawInputId) return 1;
    const tid = node.getAttribute && node.getAttribute('data-testid');
    if (tid === 'input-cancel-button') return 2;
    if (
      tid === 'send-button' ||
      tid === 'conversation-view' ||
      tid === 'side-question-tab-conversation' ||
      tid === 'subagent-tab-conversation'
    ) {
      return 1;
    }
    if (node.classList && node.classList.contains('agy-composer-footer')) return 1;
    if (node.firstElementChild && node.querySelector) {
      if (node.querySelector('[data-testid="input-cancel-button"]')) return 2;
      if (watchDescendantSel && node.querySelector(watchDescendantSel)) return 1;
    }
    return 0;
  }

  function scheduleMetricsDomSync(forceBackendRefresh = false) {
    if (IS_SWARM_PLUGIN_FRAME || !MODULES.metrics) return;
    if (!metricsDomCheckRafId) {
      metricsDomCheckRafId = scheduleTrackedHandle(activeMetricsRafs, requestAnimationFrame, () => {
        metricsDomCheckRafId = 0;
        checkRouteAndMountMetrics();
      });
    }
    if (forceBackendRefresh) {
      for (const delay of [100, 450]) {
        scheduleTrackedHandle(
          metricsRouteTimers,
          (cb) => setTimeout(cb, delay),
          () => {
            checkRouteAndMountMetrics();
            const curIds = Array.isArray(window.__ag_watched_cascade_ids) ? window.__ag_watched_cascade_ids : [];
            if (curIds.length > 0) {
              sendMetricsSubscription(curIds, curIds.join(','), true);
            }
          }
        );
      }
    }
  }

  function ensureMetricsDomObserver() {
    if (IS_SWARM_PLUGIN_FRAME || !MODULES.metrics || metricsDomObserverStarted) return;
    if (!document.body || typeof MutationObserver !== 'function') return;
    const rawId = String(SELECTORS.inputBoxId || '').trim();
    const escId = rawId.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const watchDescendantSel = escId
      ? `[id="${escId}"], .agy-composer-footer, [data-testid="conversation-view"], [data-testid="side-question-tab-conversation"], [data-testid="subagent-tab-conversation"]`
      : '.agy-composer-footer, [data-testid="conversation-view"], [data-testid="side-question-tab-conversation"], [data-testid="subagent-tab-conversation"]';
    try {
      const domObs = new MutationObserver((mutations) => {
        let shouldSync = false;
        let cancelRemoved = false;
        for (let i = 0; i < mutations.length; i++) {
          const m = mutations[i];
          const t = m.target;
          if (t && t.nodeType === 1 && isPdfSubtree(t)) continue;
          if (t && t.nodeType === 1 && t.closest && t.closest(METRICS_DOM_SKIP_SEL)) continue;
          const added = m.addedNodes;
          for (let j = 0; j < added.length; j++) {
            const an = added[j];
            if (an && an.nodeType === 1 && isPdfSubtree(an)) continue;
            const hit = isMetricsRelevantNode(an, rawId, watchDescendantSel);
            if (hit > 0) {
              shouldSync = true;
              break;
            }
          }
          const removed = m.removedNodes;
          for (let k = 0; k < removed.length; k++) {
            const rn = removed[k];
            if (rn && rn.nodeType === 1 && isPdfSubtree(rn)) continue;
            const hit = isMetricsRelevantNode(rn, rawId, watchDescendantSel);
            if (hit === 2) {
              shouldSync = true;
              cancelRemoved = true;
              break;
            }
            if (hit === 1) {
              shouldSync = true;
            }
          }
          if (cancelRemoved) break;
        }
        if (shouldSync) {
          scheduleMetricsDomSync(cancelRemoved);
        }
      });
      domObs.observe(document.body, { childList: true, subtree: true });
      activeMetricsObservers.add(domObs);
      metricsDomObserverStarted = true;
    } catch (e) {}
  }

  window.__ag_check_route_fn = checkRouteAndMountMetrics;

  if (window.__ag_metrics_route_watcher) {
    try {
      clearInterval(window.__ag_metrics_route_watcher);
    } catch (e) {}
    window.__ag_metrics_route_watcher = null;
  }
  if (!IS_SWARM_PLUGIN_FRAME) {
    window.__ag_metrics_route_watcher = setInterval(checkRouteAndMountMetrics, 3000);
  }
  if (document.body || IS_SWARM_PLUGIN_FRAME) {
    syncOfficialCtxButtonsState(isMetricsOfficialBtnEnabled());
    ensureMetricsDomObserver();
    checkRouteAndMountMetrics();
  }


  // ============================================================================
  // 4. 高性能界面汉化引擎（无原型词典 + WeakMap O(1) 隔离缓存 + 单遍扫描 + 首字符分流）
  // ============================================================================
  if (window.__ag_i18n_observer) {
    try {
      window.__ag_i18n_observer.disconnect();
    } catch (e) {}
    window.__ag_i18n_observer = null;
  }
  if (typeof window.__ag_i18n_targeted_cleanup === 'function') {
    try {
      window.__ag_i18n_targeted_cleanup();
    } catch (e) {}
    window.__ag_i18n_targeted_cleanup = null;
  }

  const DICT = Object.assign(Object.create(null), boot.i18nDict || {});
  window.__ag_i18n_dict = DICT;

  // 大小写不敏感兜底索引与弯撇号 (\u2018/\u2019 -> ') 归一化（2.31.1+ 并存多种大小写与排版弯引号文案）
  // 仅对首字母大写的界面文案启用大小写兜底，避免误伤小写标识符；精确匹配始终优先。
  const RE_CURLY_APOS = /[\u2018\u2019]/g;
  const DICT_APOS = new Map();
  const DICT_CI = new Map();
  for (const k in DICT) {
    const v = DICT[k];
    if (typeof v !== 'string') continue;
    const kNorm = k.indexOf('\u2019') !== -1 || k.indexOf('\u2018') !== -1 ? k.replace(RE_CURLY_APOS, "'") : k;
    if (kNorm !== k && !(kNorm in DICT) && !DICT_APOS.has(kNorm)) {
      DICT_APOS.set(kNorm, v);
    }
    const lk = kNorm.toLowerCase();
    if (!DICT_CI.has(lk)) DICT_CI.set(lk, v);
  }
  const SWARM_FRAME_ONLY_DICT = IS_SWARM_PLUGIN_FRAME
    ? {
        Coordinator: '协调器',
        Goal: '目标',
        Threads: '工作流',
        Now: '当前',
        Progress: '进度',
        Stuck: '受阻停滞',
        Moving: '推进中',
        Waiting: '等待中',
        Resting: '休眠待命',
        'Standing by': '待命中',
        Blocked: '受阻',
        'Not started': '未开始',
        'In progress': '进行中',
        Reconnecting: '正在重连',
        'Nothing blocked': '无受阻项',
        'Needs you': '需您处理',
        'Planned next': '后续计划',
        Other: '其他',
        Tasks: '任务',
        Task: '任务',
        Active: '活跃中',
        Team: '团队',
        'The team': '团队成员',
        Retired: '已退役',
        Error: '错误',
        Killed: '已终止',
        Frames: '关键帧',
        Previous: '上一帧',
        Next: '下一帧',
        Hive: '蜂巢图谱',
        'Graph view': '图谱视图',
        'Close preview': '关闭预览',
        'Open in new tab': '在新标签页打开',
        updating: '更新中',
        watching: '监听中',
        stopped: '已停止',
        stale: '待刷新',
        running: '运行中',
        '(archived)': '（已归档）',
        '(empty)': '（空）',
        'tasks done': '项任务已完成',
        'Tasks done': '已完成任务',
        'Message just sent': '刚发送消息',
        'Waiting on': '等待响应',
        'Latest action': '最新动作',
        Zoom: '缩放',
        Done: '已完成',
        All: '全部',
        'All channels': '全部频道',
        'All workers': '全部协作者',
        'Filter by worker': '按协作者筛选',
        'Posts in every channel': '查看所有频道的发言',
        'Updates automatically': '自动实时更新',
        'Lost contact with the swarm sidecar; retrying': '与蜂群侧车断开连接，正在重试',
        Overview: '概览',
        "Narrator's page": '纪要员页面',
        "Retry narrator's page": '重试纪要员页面',
        "narrator's page · AI-generated": '纪要员页面 · AI 生成',
        'Narrator view (AI-generated)': '纪要员视图（AI 生成）',
        'Click to hide from the board': '点击在看板中隐藏',
        'Hidden from the board; click to show': '已在看板中隐藏；点击显示',
        'Nothing waiting': '无等待项',
        'Nothing stuck': '无停滞项',
        'Nothing needs you': '无需您处理项',
        'Nothing running': '无运行项',
        'Compare with now': '与当前对比',
        'Open full timeline': '打开完整时间轴'
      }
    : null;

  // ============================================================================
  // 4.1 Native `chrome.i18n` Catalog Memory Overlay & 4-Layer Vibe-Coding Engine (`v6.5`)
  // ============================================================================
  const RAW_PACK_LAYER =
    I18N_CUSTOM_SLOT && I18N_CUSTOM_SLOT.packLayer && typeof I18N_CUSTOM_SLOT.packLayer === 'object'
      ? I18N_CUSTOM_SLOT.packLayer
      : { terms: {}, byZh: {}, byEn: {} };
  const RAW_OVERRIDE_LAYER =
    I18N_CUSTOM_SLOT && I18N_CUSTOM_SLOT.overrideLayer && typeof I18N_CUSTOM_SLOT.overrideLayer === 'object'
      ? I18N_CUSTOM_SLOT.overrideLayer
      : {
          terms: (I18N_CUSTOM_SLOT && I18N_CUSTOM_SLOT.terms) || {},
          byZh: (I18N_CUSTOM_SLOT && I18N_CUSTOM_SLOT.byZh) || {},
          byEn: (I18N_CUSTOM_SLOT && I18N_CUSTOM_SLOT.byEn) || {}
        };

  function escapeRegexLiteral(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function normalizeLooseZhKey(raw) {
    const s = String(raw || '')
      .trim()
      .replace(/\u2026/g, '...')
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/\uFF08/g, '(')
      .replace(/\uFF09/g, ')')
      .replace(/\uFF1A/g, ':')
      .replace(/\uFF0C/g, ',')
      .replace(/\uFF1F/g, '?')
      .replace(/\uFF01/g, '!')
      .replace(/[ \t]+/g, ' ');
    return s;
  }

  function stripTrailingPeriodKey(loose) {
    if (!loose || loose.length < 3) return '';
    if (loose.endsWith('...')) return '';
    return loose.replace(/[。.]+$/, '');
  }

  const RE_PURE_ASCII_WORD = /^[A-Za-z][A-Za-z0-9_-]*$/;
  const RE_STARTS_CJK = /^[\u4e00-\u9fff]/;
  const RE_ENDS_CJK = /[\u4e00-\u9fff]$/;
  const RE_STARTS_ASCII_ALNUM = /^[A-Za-z0-9]/;
  const RE_ENDS_ASCII_ALNUM = /[A-Za-z0-9]$/;
  const RE_ICU_HEADER = /\{\s*[A-Za-z0-9_]+\s*,\s*(?:plural|select|selectordinal)\s*,/;
  const RE_PROTECTED_STD = /\$[A-Za-z0-9_]+\$|\$\d+|\$\$|\{[A-Za-z0-9_]+\}/g;
  const RE_PROTECTED_ICU =
    /\$[A-Za-z0-9_]+\$|\$\d+|\$\$|\{\s*[A-Za-z0-9_]+\s*,\s*(?:plural|select|selectordinal)\s*,|(?:=[0-9]+|[A-Za-z0-9_-]+)\s*\{|[{}#]/g;

  function compileSinglePassTerms(rawTermsObj) {
    const entries = Object.entries(rawTermsObj || {}).filter(
      ([k, v]) => typeof k === 'string' && k.length > 0 && typeof v === 'string' && k !== v
    );
    if (entries.length === 0) return null;
    entries.sort((a, b) => b[0].length - a[0].length);

    const exactMap = new Map();
    const asciiToCjkLeft = [];
    const asciiToCjkRight = [];
    const cjkToAsciiLeft = [];
    const cjkToAsciiRight = [];

    const patterns = entries.map(([fromStr, toStr]) => {
      exactMap.set(fromStr, toStr);
      const esc = escapeRegexLiteral(fromStr);
      if (RE_STARTS_ASCII_ALNUM.test(fromStr) && RE_STARTS_CJK.test(toStr) && toStr.length > 0) {
        asciiToCjkLeft.push(escapeRegexLiteral(toStr));
      }
      if (RE_ENDS_ASCII_ALNUM.test(fromStr) && RE_ENDS_CJK.test(toStr) && toStr.length > 0) {
        asciiToCjkRight.push(escapeRegexLiteral(toStr));
      }
      if (RE_STARTS_CJK.test(fromStr) && RE_STARTS_ASCII_ALNUM.test(toStr) && toStr.length > 0) {
        cjkToAsciiLeft.push(escapeRegexLiteral(toStr));
      }
      if (RE_ENDS_CJK.test(fromStr) && RE_ENDS_ASCII_ALNUM.test(toStr) && toStr.length > 0) {
        cjkToAsciiRight.push(escapeRegexLiteral(toStr));
      }
      if (RE_PURE_ASCII_WORD.test(fromStr)) {
        return `(?<![A-Za-z0-9_])${esc}(?![A-Za-z0-9_])`;
      }
      return esc;
    });

    const singlePassRe = new RegExp(patterns.join('|'), 'g');
    const collapseLeftRe =
      asciiToCjkLeft.length > 0 ? new RegExp(`([\\u4e00-\\u9fff])[ \\t]+(${asciiToCjkLeft.join('|')})`, 'g') : null;
    const collapseRightRe =
      asciiToCjkRight.length > 0 ? new RegExp(`(${asciiToCjkRight.join('|')})[ \\t]+([\\u4e00-\\u9fff])`, 'g') : null;
    const padLeftRe =
      cjkToAsciiLeft.length > 0 ? new RegExp(`([\\u4e00-\\u9fff])(${cjkToAsciiLeft.join('|')})`, 'g') : null;
    const padRightRe =
      cjkToAsciiRight.length > 0 ? new RegExp(`(${cjkToAsciiRight.join('|')})([\\u4e00-\\u9fff])`, 'g') : null;

    return {
      sourceKeys: new Set(entries.map(([k]) => k)),
      applySegment(seg) {
        if (!seg) return seg;
        singlePassRe.lastIndex = 0;
        let hit = false;
        let out = seg.replace(singlePassRe, (m) => {
          if (exactMap.has(m)) {
            hit = true;
            return exactMap.get(m);
          }
          return m;
        });
        if (!hit) return seg;
        if (collapseLeftRe) out = out.replace(collapseLeftRe, '$1$2');
        if (collapseRightRe) out = out.replace(collapseRightRe, '$1$2');
        if (padLeftRe) out = out.replace(padLeftRe, '$1 $2');
        if (padRightRe) out = out.replace(padRightRe, '$1 $2');
        return out;
      }
    };
  }

  function applyCompiledTermsSafe(rawMsg, compiledTerms, extraArtifactEnSource = '') {
    const str = String(rawMsg || '');
    const wantArtifactRule = Boolean(extraArtifactEnSource && /artifact/i.test(extraArtifactEnSource) && str.indexOf('产物') !== -1);
    if (!str || (!compiledTerms && !wantArtifactRule)) return str;
    const tokenRe = RE_ICU_HEADER.test(str) ? RE_PROTECTED_ICU : RE_PROTECTED_STD;
    tokenRe.lastIndex = 0;
    const transformSeg = (seg) => {
      let s = seg;
      if (wantArtifactRule && s.indexOf('产物') !== -1) {
        s = s
          .replace(/产物/g, 'Artifact')
          .replace(/([\u4e00-\u9fff])(Artifact)\b/g, '$1 $2')
          .replace(/\b(Artifact)([\u4e00-\u9fff])/g, '$1 $2');
      }
      if (compiledTerms) {
        s = compiledTerms.applySegment(s);
      }
      return s;
    };
    let lastIdx = 0;
    let result = '';
    let m;
    while ((m = tokenRe.exec(str)) !== null) {
      if (m.index > lastIdx) {
        result += transformSeg(str.slice(lastIdx, m.index));
      }
      result += m[0];
      lastIdx = m.index + m[0].length;
    }
    if (lastIdx < str.length) {
      result += transformSeg(str.slice(lastIdx));
    }
    return result;
  }

  function compileCustomI18nLayer(rawLayer) {
    const byEnExact = Object.create(null);
    const byEnCi = new Map();
    for (const [k, v] of Object.entries((rawLayer && rawLayer.byEn) || {})) {
      if (!k || typeof v !== 'string') continue;
      byEnExact[k] = v;
      const norm = k.replace(RE_CURLY_APOS, "'");
      if (norm !== k && !(norm in byEnExact)) byEnExact[norm] = v;
      if (norm.length >= 2) {
        const lk = norm.toLowerCase();
        if (!byEnCi.has(lk)) byEnCi.set(lk, v);
      }
    }

    const byZhExact = Object.create(null);
    const byZhLoose = new Map();
    const byZhNoPeriod = new Map();
    let hasByZh = false;
    for (const [k, v] of Object.entries((rawLayer && rawLayer.byZh) || {})) {
      if (!k || typeof v !== 'string') continue;
      hasByZh = true;
      byZhExact[k] = v;
      const loose = normalizeLooseZhKey(k);
      if (loose && !byZhLoose.has(loose)) byZhLoose.set(loose, v);
      const noPer = stripTrailingPeriodKey(loose);
      if (noPer && !byZhNoPeriod.has(noPer)) byZhNoPeriod.set(noPer, v);
    }

    const compiledTerms = compileSinglePassTerms((rawLayer && rawLayer.terms) || {});
    const hasByEn = Object.keys(byEnExact).length > 0;

    return {
      hasAny: Boolean(hasByEn || hasByZh || compiledTerms),
      hasByEn,
      hasByZh,
      compiledTerms,
      lookupEn(enMsg) {
        if (!hasByEn || !enMsg) return null;
        if (Object.prototype.hasOwnProperty.call(byEnExact, enMsg)) return byEnExact[enMsg];
        const norm = enMsg.indexOf('\u2019') !== -1 || enMsg.indexOf('\u2018') !== -1 ? enMsg.replace(RE_CURLY_APOS, "'") : enMsg;
        if (Object.prototype.hasOwnProperty.call(byEnExact, norm)) return byEnExact[norm];
        if (norm.length >= 3) {
          const lk = norm.toLowerCase();
          if (byEnCi.has(lk)) return byEnCi.get(lk);
        }
        return null;
      },
      lookupZh(zhCandidate) {
        if (!hasByZh || !zhCandidate) return null;
        if (Object.prototype.hasOwnProperty.call(byZhExact, zhCandidate)) return byZhExact[zhCandidate];
        const loose = normalizeLooseZhKey(zhCandidate);
        if (loose && byZhLoose.has(loose)) return byZhLoose.get(loose);
        const noPer = stripTrailingPeriodKey(loose);
        if (noPer && byZhNoPeriod.has(noPer)) return byZhNoPeriod.get(noPer);
        return null;
      },
      applyTerms(str) {
        if (!compiledTerms) return str;
        return applyCompiledTermsSafe(str, compiledTerms, '');
      }
    };
  }

  const PACK_LAYER = compileCustomI18nLayer(RAW_PACK_LAYER);
  const OVERRIDE_LAYER = compileCustomI18nLayer(RAW_OVERRIDE_LAYER);
  const USER_DEFINED_TERM_SOURCES = new Set([
    ...(PACK_LAYER.compiledTerms ? PACK_LAYER.compiledTerms.sourceKeys : []),
    ...(OVERRIDE_LAYER.compiledTerms ? OVERRIDE_LAYER.compiledTerms.sourceKeys : [])
  ]);

  // If user explicitly defined a custom term rule for an official source word replaced by Chuanban
  // (e.g. `{"智能体": "AI 助手"}`), Chuanban's default term rule & static DICT yield on that word so user `terms` match it directly!
  const CHUANBAN_CORE_TERM_PAIRS = [
    ['子智能体', '子 Agent'],
    ['智能体', 'Agent'],
    ['工作树', 'Worktree'],
    ['旁路提问', '支线提问'],
    ['旁路问题', '支线提问'],
    ['交付工件', 'Artifact'],
    ['沙箱', '沙盒'],
    ['您的', '你的'],
    ['您', '你']
  ];
  const ACTIVE_CHUANBAN_CORE_TERM_OBJ = Object.create(null);
  const YIELDED_CHUANBAN_OFFICIAL_TERMS = [];
  for (const [fromStr, toStr] of CHUANBAN_CORE_TERM_PAIRS) {
    const yieldsToUserTerm = [...USER_DEFINED_TERM_SOURCES].some(
      (uk) => uk && (uk === fromStr || fromStr.indexOf(uk) !== -1 || uk.indexOf(fromStr) !== -1)
    );
    if (!yieldsToUserTerm) {
      ACTIVE_CHUANBAN_CORE_TERM_OBJ[fromStr] = toStr;
    } else {
      YIELDED_CHUANBAN_OFFICIAL_TERMS.push(fromStr);
    }
  }
  const COMPILED_CHUANBAN_CORE_TERMS = compileSinglePassTerms(ACTIVE_CHUANBAN_CORE_TERM_OBJ);
  const ALLOW_CORE_ARTIFACT_RULE = !USER_DEFINED_TERM_SOURCES.has('产物');
  if (!ALLOW_CORE_ARTIFACT_RULE) {
    YIELDED_CHUANBAN_OFFICIAL_TERMS.push('产物');
  }

  function extractRequiredPlaceholders(msg) {
    const req = [];
    const s = String(msg || '');
    const re = /\$[A-Za-z0-9_]+\$|\$\d+/g;
    let m;
    while ((m = re.exec(s)) !== null) {
      req.push(m[0].toLowerCase());
    }
    return req;
  }

  function hasBalancedBraces(s) {
    let depth = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c === 123) depth++;
      else if (c === 125) {
        depth--;
        if (depth < 0) return false;
      }
    }
    return depth === 0;
  }

  function isSafeCatalogOverride(candidate, refOfficialMsg, refEnMsg) {
    if (typeof candidate !== 'string' || !candidate) return false;
    const req = extractRequiredPlaceholders(refOfficialMsg || refEnMsg || '');
    if (req.length > 0) {
      const lowCand = candidate.toLowerCase();
      for (let i = 0; i < req.length; i++) {
        if (lowCand.indexOf(req[i]) === -1) return false;
      }
    }
    if (RE_ICU_HEADER.test(refOfficialMsg || refEnMsg || '') && !hasBalancedBraces(candidate)) {
      return false;
    }
    return true;
  }

  let i18nRenderEpoch = (Number(window.__ag_i18n_render_epoch) || 0) + 1;
  window.__ag_i18n_render_epoch = i18nRenderEpoch;
  function bumpI18nRenderEpoch() {
    i18nRenderEpoch += 1;
    window.__ag_i18n_render_epoch = i18nRenderEpoch;
  }
  function getActiveI18nRenderVer() {
    return `${PATCH_VERSION}:${isI18nPolishEnabled() ? '1' : '0'}:${i18nRenderEpoch}`;
  }

  // Cross-reload persistent canonical DOM & attribute WeakMap anchors + bounded Live GetMessage Emission LRU
  // (`P0-2` + Opus `R2-1/R2-2/R2-3`: zero homonym collision, full `$PLACEHOLDER$` & attribute revert, zero un-emitted body mutation)
  const canonicalDomMap =
    window.__ag_i18n_canonical_dom_map instanceof WeakMap
      ? window.__ag_i18n_canonical_dom_map
      : (window.__ag_i18n_canonical_dom_map = new WeakMap());
  const attrAnchorMap =
    window.__ag_i18n_attr_anchor_map instanceof WeakMap
      ? window.__ag_i18n_attr_anchor_map
      : (window.__ag_i18n_attr_anchor_map = new WeakMap());
  // Separate static (zero-eviction, zero JSON.stringify) vs dynamic `$PLACEHOLDER$` bounded LRU
  const emittedStaticGetMessageMap =
    window.__ag_i18n_emitted_static_map instanceof Map
      ? window.__ag_i18n_emitted_static_map
      : (window.__ag_i18n_emitted_static_map = new Map());
  const emittedGetMessageLru =
    window.__ag_i18n_emitted_lru instanceof Map
      ? window.__ag_i18n_emitted_lru
      : (window.__ag_i18n_emitted_lru = new Map());
  const MAX_EMITTED_STATIC_KEYS = 10000;
  const MAX_EMITTED_LRU_KEYS = 4000;
  const MAX_CALL_CANDIDATES_PER_KEY = 8;

  let officialEnById = null;
  let officialZhById = null;
  let polishedZhById = null;
  let prevPolishedZhById =
    window.__ag_prev_polished_zh_by_id instanceof Map ? window.__ag_prev_polished_zh_by_id : null;
  let skippedInvalidCount = 0;
  const staticOfficialEnToZh = Object.create(null);
  const staticOfficialEnToZhCi = new Map();
  const staticOfficialZhToPolished = Object.create(null);
  const staticEnToPolished = Object.create(null);

  function recordEmittedGetMessage(emittedStr, msgKey, substitutions, options) {
    if (!msgKey || typeof emittedStr !== 'string' || emittedStr.length > 512) return;
    const trimmed = emittedStr.trim();
    if (!trimmed || RE_ICU_HEADER.test(trimmed)) return;

    const hasSubs =
      substitutions !== undefined && (!Array.isArray(substitutions) || substitutions.length > 0);
    const clonedOpts = options && options.escapeLt ? { escapeLt: true } : undefined;

    if (!hasSubs) {
      const callSig = clonedOpts ? `${msgKey}\u00001` : msgKey;
      let bucket = emittedStaticGetMessageMap.get(trimmed);
      if (!bucket) {
        if (emittedStaticGetMessageMap.size >= MAX_EMITTED_STATIC_KEYS) {
          const oldestStaticKey = emittedStaticGetMessageMap.keys().next().value;
          if (oldestStaticKey !== undefined) emittedStaticGetMessageMap.delete(oldestStaticKey);
        }
        bucket = new Map();
        emittedStaticGetMessageMap.set(trimmed, bucket);
      }
      if (!bucket.has(callSig) && bucket.size < MAX_CALL_CANDIDATES_PER_KEY) {
        bucket.set(callSig, { id: msgKey, subs: undefined, opts: clonedOpts });
      }
      return;
    }

    const rawSubsArr = Array.isArray(substitutions) ? substitutions : [substitutions];
    if (rawSubsArr.length > 8) return;
    const clonedSubs = new Array(rawSubsArr.length);
    for (let i = 0; i < rawSubsArr.length; i++) {
      const itemStr = rawSubsArr[i] == null ? '' : String(rawSubsArr[i]);
      if (itemStr.length > 256) return;
      clonedSubs[i] = rawSubsArr[i];
    }
    let subsSig = '';
    try {
      subsSig = JSON.stringify(clonedSubs);
    } catch (e) {
      return;
    }
    const callSig = `${msgKey}\u0000${clonedOpts ? '1' : '0'}\u0000${subsSig}`;

    let bucket = emittedGetMessageLru.get(trimmed);
    if (bucket) {
      emittedGetMessageLru.delete(trimmed);
      emittedGetMessageLru.set(trimmed, bucket);
    } else {
      if (emittedGetMessageLru.size >= MAX_EMITTED_LRU_KEYS) {
        const oldestKey = emittedGetMessageLru.keys().next().value;
        if (oldestKey !== undefined) emittedGetMessageLru.delete(oldestKey);
      }
      bucket = new Map();
      emittedGetMessageLru.set(trimmed, bucket);
    }

    if (bucket.has(callSig)) {
      bucket.delete(callSig);
    } else if (bucket.size >= MAX_CALL_CANDIDATES_PER_KEY) {
      const oldestSig = bucket.keys().next().value;
      if (oldestSig !== undefined) bucket.delete(oldestSig);
    }
    bucket.set(callSig, { id: msgKey, subs: clonedSubs, opts: clonedOpts });
  }

  function formatCatalogCallForMode(callRec, targetMode) {
    if (!callRec || !callRec.id) return null;
    const id = callRec.id;
    let entry = null;
    if (targetMode === 'en') {
      entry = officialEnById ? officialEnById.get(id) : null;
    } else if (targetMode === 'official-zh') {
      entry = officialZhById ? officialZhById.get(id) : null;
    } else {
      entry = polishedZhById ? polishedZhById.get(id) : null;
    }
    if (!entry || typeof entry.message !== 'string') return null;
    return formatChromeI18nEntry(entry, callRec.subs, callRec.opts);
  }

  function couldCandidateHaveEmittedTrimmed(cand, trimmed) {
    if (!cand || !cand.id) return false;
    const checkMap = (m) => {
      if (!m) return false;
      const e = m.get(cand.id);
      if (!e || typeof e.message !== 'string') return false;
      return formatChromeI18nEntry(e, cand.subs, cand.opts).trim() === trimmed;
    };
    return (
      checkMap(polishedZhById) ||
      checkMap(prevPolishedZhById) ||
      checkMap(officialZhById) ||
      checkMap(officialEnById)
    );
  }

  function resolveCallResolutionFromLru(trimmed, targetMode) {
    const staticBucket = emittedStaticGetMessageMap.get(trimmed);
    const dynBucket = emittedGetMessageLru.get(trimmed);
    const staticSize = staticBucket ? staticBucket.size : 0;
    const dynSize = dynBucket ? dynBucket.size : 0;
    const totalSize = staticSize + dynSize;
    if (totalSize === 0) return null;
    if (totalSize === 1) {
      const only = (staticSize === 1 ? staticBucket : dynBucket).values().next().value;
      const desired = formatCatalogCallForMode(only, targetMode);
      if (typeof desired !== 'string') return null;
      return {
        lockAnchor: { kind: 'call', id: only.id, subs: only.subs, opts: only.opts, lastTrimmed: desired.trim() },
        desiredTrimmed: desired.trim()
      };
    }
    const allCands = [
      ...(staticBucket ? staticBucket.values() : []),
      ...(dynBucket ? dynBucket.values() : [])
    ];
    const plausible = allCands.filter((cand) => couldCandidateHaveEmittedTrimmed(cand, trimmed));
    const activePool = plausible.length > 0 ? plausible : allCands;
    if (activePool.length === 1) {
      const only = activePool[0];
      const desired = formatCatalogCallForMode(only, targetMode);
      if (typeof desired !== 'string') return null;
      return {
        lockAnchor: { kind: 'call', id: only.id, subs: only.subs, opts: only.opts, lastTrimmed: desired.trim() },
        desiredTrimmed: desired.trim()
      };
    }
    // Multiple active candidates emitted the exact same homonym string before an anchor could be locked (`T4b`):
    // Only mutate if ALL active candidates agree on the exact same `targetMode` output; otherwise skip safely!
    let agreed = null;
    for (let i = 0; i < activePool.length; i++) {
      const out = formatCatalogCallForMode(activePool[i], targetMode);
      if (typeof out !== 'string') return null;
      const outTrim = out.trim();
      if (agreed === null) agreed = outTrim;
      else if (agreed !== outTrim) return null;
    }
    return agreed !== null ? { lockAnchor: null, desiredTrimmed: agreed } : null;
  }

  function formatChromeI18nEntry(entry, substitutions, options) {
    if (!entry || typeof entry.message !== 'string') return '';
    const msg = entry.message;
    const subs = substitutions === undefined ? [] : Array.isArray(substitutions) ? substitutions : [substitutions];
    const escapeLt = Boolean(options && options.escapeLt);
    const fmtVal = (v) => {
      const str = v == null ? '' : String(v);
      return escapeLt ? str.replace(/</g, '&lt;') : str;
    };
    const phDefs = entry.placeholders;
    const phMap = Object.create(null);
    if (phDefs && typeof phDefs === 'object') {
      for (const [phKey, phObj] of Object.entries(phDefs)) {
        const rawContent = phObj && typeof phObj.content === 'string' ? phObj.content : '';
        phMap[phKey.toLowerCase()] = rawContent.replace(/\$(\$|(\d+))/g, (_, full, num) => {
          if (full === '$') return '$';
          const idx = Number(num) - 1;
          return idx >= 0 && idx < subs.length ? fmtVal(subs[idx]) : '';
        });
      }
    }
    const phNames = Object.keys(phMap)
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
    if (phNames.length === 0) {
      return msg.replace(/\$(\$|(\d+))/g, (_, full, num) => {
        if (full === '$') return '$';
        const idx = Number(num) - 1;
        return idx >= 0 && idx < subs.length ? fmtVal(subs[idx]) : '';
      });
    }
    const re = new RegExp(`\\$(?:\\$|(${phNames.map(escapeRegexLiteral).join('|')})\\$|(\\d+))`, 'gi');
    return msg.replace(re, (full, named, num) => {
      if (full === '$$') return '$';
      if (named) {
        const low = named.toLowerCase();
        return Object.prototype.hasOwnProperty.call(phMap, low) ? phMap[low] : full;
      }
      if (num) {
        const idx = Number(num) - 1;
        return idx >= 0 && idx < subs.length ? fmtVal(subs[idx]) : '';
      }
      return full;
    });
  }

  function resolveChuanbanCoreForCatalog(enMsg) {
    if (!enMsg) return null;
    if (Object.prototype.hasOwnProperty.call(DICT, enMsg) && typeof DICT[enMsg] === 'string') {
      return DICT[enMsg];
    }
    const norm = enMsg.indexOf('\u2019') !== -1 || enMsg.indexOf('\u2018') !== -1 ? enMsg.replace(RE_CURLY_APOS, "'") : enMsg;
    if (norm !== enMsg && Object.prototype.hasOwnProperty.call(DICT, norm) && typeof DICT[norm] === 'string') {
      return DICT[norm];
    }
    if (DICT_APOS.has(norm)) return DICT_APOS.get(norm);
    if (norm.length >= 4 && /[A-Za-z]{2}/.test(norm)) {
      const isAllCaps = norm === norm.toUpperCase() && norm !== norm.toLowerCase();
      if (!isAllCaps) {
        const hitCi = DICT_CI.get(norm.toLowerCase());
        if (typeof hitCi === 'string') {
          return hitCi;
        }
      }
    }
    return null;
  }

  function hasUserOverriddenOfficialTermIn(offZhMsg) {
    if (YIELDED_CHUANBAN_OFFICIAL_TERMS.length === 0 || !offZhMsg) return false;
    for (let i = 0; i < YIELDED_CHUANBAN_OFFICIAL_TERMS.length; i++) {
      if (offZhMsg.indexOf(YIELDED_CHUANBAN_OFFICIAL_TERMS[i]) !== -1) return true;
    }
    return false;
  }

  // Evaluate 4-Layer Onion Pipeline (`Official -> Chuanban Core -> Pack Layer -> Personal Override Layer`)
  function evaluateFourLayerPolishedText(enMsg, offZhMsg, isStatic, trackSkips = false) {
    const baseRef = offZhMsg || enMsg || '';
    // Layer 1: Chuanban Core
    let chuanbanBase = null;
    if (isStatic && enMsg) {
      const coreDictHit = resolveChuanbanCoreForCatalog(enMsg);
      if (
        typeof coreDictHit === 'string' &&
        isSafeCatalogOverride(coreDictHit, offZhMsg, enMsg) &&
        !(offZhMsg && hasUserOverriddenOfficialTermIn(offZhMsg) && !hasUserOverriddenOfficialTermIn(coreDictHit))
      ) {
        chuanbanBase = coreDictHit;
      }
    }
    if (chuanbanBase === null) {
      chuanbanBase = applyCompiledTermsSafe(
        offZhMsg || enMsg,
        COMPILED_CHUANBAN_CORE_TERMS,
        ALLOW_CORE_ARTIFACT_RULE ? enMsg : ''
      );
    }

    // Layer 2: `user/i18n/*.json` Wordpack Layer
    let afterPack = chuanbanBase;
    if (PACK_LAYER.hasAny) {
      const pSentence =
        (enMsg && PACK_LAYER.lookupEn(enMsg)) ??
        (offZhMsg && PACK_LAYER.lookupZh(offZhMsg)) ??
        PACK_LAYER.lookupZh(chuanbanBase);
      if (pSentence !== null && pSentence !== undefined) {
        if (isSafeCatalogOverride(pSentence, baseRef, enMsg)) {
          afterPack = pSentence;
        } else if (trackSkips) {
          skippedInvalidCount++;
        }
      } else if (PACK_LAYER.compiledTerms) {
        const pTermed = PACK_LAYER.applyTerms(chuanbanBase);
        const pPostZh = PACK_LAYER.lookupZh(pTermed);
        if (pPostZh !== null && pPostZh !== undefined && isSafeCatalogOverride(pPostZh, baseRef, enMsg)) {
          afterPack = pPostZh;
        } else if (isSafeCatalogOverride(pTermed, baseRef, enMsg)) {
          afterPack = pTermed;
        }
      }
    }

    // Layer 3: Personal `user/i18n.override.json` (Highest Sovereignty: beats pack byEn/byZh/terms!)
    let finalVal = afterPack;
    if (OVERRIDE_LAYER.hasAny) {
      // Also preserve true Chuanban static DICT text for `byZh` lookup even when `chuanbanBase` yielded to user `terms`!
      const rawCoreDictHit = isStatic && enMsg ? resolveChuanbanCoreForCatalog(enMsg) : null;
      const oSentence =
        (enMsg && OVERRIDE_LAYER.lookupEn(enMsg)) ??
        OVERRIDE_LAYER.lookupZh(afterPack) ??
        OVERRIDE_LAYER.lookupZh(chuanbanBase) ??
        (rawCoreDictHit && OVERRIDE_LAYER.lookupZh(rawCoreDictHit)) ??
        (offZhMsg && OVERRIDE_LAYER.lookupZh(offZhMsg));
      if (oSentence !== null && oSentence !== undefined) {
        if (isSafeCatalogOverride(oSentence, baseRef, enMsg)) {
          finalVal = oSentence;
        } else if (trackSkips) {
          skippedInvalidCount++;
        }
      } else if (OVERRIDE_LAYER.compiledTerms) {
        const oTermed = OVERRIDE_LAYER.applyTerms(afterPack);
        const oPostZh = OVERRIDE_LAYER.lookupZh(oTermed);
        if (oPostZh !== null && oPostZh !== undefined && isSafeCatalogOverride(oPostZh, baseRef, enMsg)) {
          finalVal = oPostZh;
        } else if (isSafeCatalogOverride(oTermed, baseRef, enMsg)) {
          finalVal = oTermed;
        }
      }
    }

    return { chuanbanBase, afterPack, finalVal };
  }

  function applyUserCustomOnlyToString(zhStr) {
    if (typeof zhStr !== 'string' || !zhStr) return zhStr;
    let cur = zhStr;
    if (PACK_LAYER.hasAny) {
      const pHit = PACK_LAYER.lookupZh(cur);
      if (typeof pHit === 'string' && isSafeCatalogOverride(pHit, zhStr, '')) cur = pHit;
      else if (PACK_LAYER.compiledTerms) cur = PACK_LAYER.applyTerms(cur);
    }
    if (OVERRIDE_LAYER.hasAny) {
      const oHit = OVERRIDE_LAYER.lookupZh(cur) ?? OVERRIDE_LAYER.lookupZh(zhStr);
      if (typeof oHit === 'string' && isSafeCatalogOverride(oHit, zhStr, '')) cur = oHit;
      else if (OVERRIDE_LAYER.compiledTerms) cur = OVERRIDE_LAYER.applyTerms(cur);
    }
    return cur;
  }
  window.__ag_polish_self_ui_str = applyUserCustomOnlyToString;

  function synthesizeCatalogMaps(rawEn, rawZh) {
    if (!rawEn || !rawZh || typeof rawEn !== 'object' || typeof rawZh !== 'object') return false;
    const nextEnById = new Map();
    const nextOffById = new Map();
    const nextPolById = new Map();
    skippedInvalidCount = 0;
    for (const k of Object.keys(staticOfficialZhToPolished)) delete staticOfficialZhToPolished[k];
    for (const k of Object.keys(staticEnToPolished)) delete staticEnToPolished[k];

    for (const [id, enEntry] of Object.entries(rawEn)) {
      if (enEntry && typeof enEntry.message === 'string') {
        nextEnById.set(id, enEntry);
      }
    }

    for (const [id, zhEntry] of Object.entries(rawZh)) {
      if (!zhEntry || typeof zhEntry.message !== 'string') continue;
      nextOffById.set(id, zhEntry);
      const offZhMsg = zhEntry.message;
      const enEntry = rawEn[id];
      const enMsg = enEntry && typeof enEntry.message === 'string' ? enEntry.message : '';
      const isStatic = enMsg.indexOf('$') === -1 && offZhMsg.indexOf('$') === -1 && !RE_ICU_HEADER.test(enMsg);

      if (isStatic && enMsg) {
        if (!Object.prototype.hasOwnProperty.call(staticOfficialEnToZh, enMsg)) {
          staticOfficialEnToZh[enMsg] = offZhMsg;
        }
        const lk = enMsg.toLowerCase();
        if (!staticOfficialEnToZhCi.has(lk)) staticOfficialEnToZhCi.set(lk, offZhMsg);
      }

      const { finalVal } = evaluateFourLayerPolishedText(enMsg, offZhMsg, isStatic, true);

      const finalEntry =
        finalVal === offZhMsg
          ? zhEntry
          : zhEntry.placeholders
            ? { message: finalVal, placeholders: zhEntry.placeholders }
            : { message: finalVal };
      nextPolById.set(id, finalEntry);

      if (isStatic && offZhMsg) {
        if (enMsg && !Object.prototype.hasOwnProperty.call(staticEnToPolished, enMsg)) {
          staticEnToPolished[enMsg] = finalVal;
        }
        if (!Object.prototype.hasOwnProperty.call(staticOfficialZhToPolished, offZhMsg)) {
          staticOfficialZhToPolished[offZhMsg] = finalVal;
        }
      }
    }

    if (skippedInvalidCount > 0) {
      const warnSig = `${PATCH_VERSION}:${skippedInvalidCount}`;
      if (window.__ag_last_i18n_skip_warn !== warnSig) {
        window.__ag_last_i18n_skip_warn = warnSig;
        try {
          console.warn(
            `[Chuanban i18n] Safely skipped ${skippedInvalidCount} custom override(s) with missing $PLACEHOLDER$ or unbalanced ICU braces.`
          );
        } catch (e) {}
      }
    }

    if (window.__ag_active_polished_zh_by_id instanceof Map) {
      prevPolishedZhById = window.__ag_active_polished_zh_by_id;
      window.__ag_prev_polished_zh_by_id = prevPolishedZhById;
    }
    officialEnById = nextEnById;
    officialZhById = nextOffById;
    polishedZhById = nextPolById;
    window.__ag_active_polished_zh_by_id = nextPolById;
    window.__ag_catalog_overlay_state = {
      active: true,
      loaded: true,
      entryCount: nextPolById.size,
      synthesizeCount: (Number(window.__ag_catalog_overlay_state?.synthesizeCount) || 0) + 1,
      customEntryCount: Number(I18N_CUSTOM_SLOT?.customEntryCount) || 0,
      skippedInvalidCount,
      parseErrorCount: Array.isArray(I18N_CUSTOM_SLOT?.parseErrors) ? I18N_CUSTOM_SLOT.parseErrors.length : 0,
      polishEnabled: isI18nPolishEnabled()
    };
    return true;
  }

  function findMainJsScriptInfo() {
    let basePrefix = '';
    let verParam = null;
    let foundMainScript = false;
    try {
      if (typeof document !== 'undefined' && document.scripts) {
        for (let i = document.scripts.length - 1; i >= 0; i--) {
          const src = document.scripts[i].getAttribute && document.scripts[i].getAttribute('src');
          if (src && src.indexOf('/main.js') !== -1) {
            foundMainScript = true;
            const u = new URL(src, window.location.href);
            if (u.pathname.endsWith('/main.js')) {
              basePrefix = u.origin === window.location.origin ? u.pathname.slice(0, -8) : `${u.origin}${u.pathname.slice(0, -8)}`;
              verParam = u.searchParams.get('v');
              break;
            }
          }
        }
      }
    } catch (e) {}
    return { foundMainScript, basePrefix, verParam };
  }

  function resolveHostCatalogUrl(localeName) {
    const { basePrefix, verParam } = findMainJsScriptInfo();
    const base = `${basePrefix}/i18n/${encodeURIComponent(localeName)}.json`;
    return verParam ? `${base}?v=${encodeURIComponent(verParam)}` : base;
  }

  let catalogPromiseSubscribed = false;
  function ensureOfficialCatalogsLoaded() {
    if (IS_SWARM_PLUGIN_FRAME || !ENABLED || !HAS_LOCALE_PACK || MODULES.i18n === false) return;
    if (
      window.__ag_official_catalogs_raw &&
      window.__ag_official_catalogs_raw.en &&
      window.__ag_official_catalogs_raw.zhCN
    ) {
      if (!polishedZhById) {
        synthesizeCatalogMaps(window.__ag_official_catalogs_raw.en, window.__ag_official_catalogs_raw.zhCN);
      }
      return;
    }
    if (typeof window.fetch !== 'function') return;
    // Wait until DOMContentLoaded if `<script src=".../main.js?v=...">` isn't in `<head>` yet so `?v=` cache-buster is preserved
    const { foundMainScript } = findMainJsScriptInfo();
    if (!foundMainScript && !document.body && typeof window.addEventListener === 'function') {
      if (!window.__ag_catalog_dcl_queued) {
        window.__ag_catalog_dcl_queued = true;
        window.addEventListener(
          'DOMContentLoaded',
          () => {
            window.__ag_catalog_dcl_queued = false;
            ensureOfficialCatalogsLoaded();
          },
          { once: true }
        );
      }
      return;
    }

    if (!window.__ag_official_catalogs_promise) {
      catalogPromiseSubscribed = false;
      const enUrl = resolveHostCatalogUrl('en');
      const zhUrl = resolveHostCatalogUrl('zh-CN');
      window.__ag_official_catalogs_promise = Promise.all([
        window.fetch(enUrl, { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)),
        window.fetch(zhUrl, { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null))
      ])
        .then(([enJson, zhJson]) => {
          if (enJson && zhJson && typeof enJson === 'object' && typeof zhJson === 'object') {
            window.__ag_official_catalogs_raw = { en: enJson, zhCN: zhJson };
            return window.__ag_official_catalogs_raw;
          }
          // Allow future retry on transient failure (`P1-3`)
          window.__ag_official_catalogs_promise = null;
          return null;
        })
        .catch(() => {
          window.__ag_official_catalogs_promise = null;
          return null;
        });
    }

    // Attach `.then(...)` AT MOST ONCE per runtime closure (`R3-P0`: prevents 500-1000x microtask synthesis storm on cold boot!)
    if (!catalogPromiseSubscribed) {
      catalogPromiseSubscribed = true;
      const subscribedPromise = window.__ag_official_catalogs_promise;
      subscribedPromise.then((rawPair) => {
        if (!rawPair) {
          if (window.__ag_official_catalogs_promise === null) {
            catalogPromiseSubscribed = false;
          }
          return;
        }
        if (window.__ag_ensure_official_catalogs_loaded !== ensureOfficialCatalogsLoaded) {
          return;
        }
        if (!polishedZhById && synthesizeCatalogMaps(rawPair.en, rawPair.zhCN)) {
          bumpI18nRenderEpoch();
          if (typeof window.__ag_apply_i18n_dom_state === 'function') {
            window.__ag_apply_i18n_dom_state(true);
          }
        }
      });
    }
  }
  window.__ag_ensure_official_catalogs_loaded = ensureOfficialCatalogsLoaded;

  function wrapChromeI18nObject(i18nObj) {
    if (!i18nObj || typeof i18nObj !== 'object' || typeof i18nObj.getMessage !== 'function') return i18nObj;
    const origGetMessage =
      typeof i18nObj.__ag_orig_get_message === 'function' ? i18nObj.__ag_orig_get_message : i18nObj.getMessage;
    try {
      Object.defineProperty(i18nObj, '__ag_orig_get_message', {
        value: origGetMessage,
        configurable: true,
        enumerable: false,
        writable: true
      });
    } catch (e) {}

    const wrappedGetMessage = function (msgId, substitutions, options) {
      const key = String(msgId ?? '');
      if (ENABLED && HAS_LOCALE_PACK && MODULES.i18n !== false && isEffectiveSimplifiedChinese()) {
        if (!polishedZhById) {
          ensureOfficialCatalogsLoaded();
        }
        if (isI18nPolishEnabled()) {
          if (polishedZhById && polishedZhById.has(key)) {
            const out = formatChromeI18nEntry(polishedZhById.get(key), substitutions, options);
            recordEmittedGetMessage(out, key, substitutions, options);
            return out;
          }
        } else if (!isHostNativeSimplifiedChineseLocale() && officialZhById && officialZhById.has(key)) {
          const out = formatChromeI18nEntry(officialZhById.get(key), substitutions, options);
          recordEmittedGetMessage(out, key, substitutions, options);
          return out;
        }
      }
      const nativeOut = origGetMessage.call(this, msgId, substitutions, options);
      if (
        key &&
        typeof nativeOut === 'string' &&
        nativeOut &&
        ENABLED &&
        HAS_LOCALE_PACK &&
        MODULES.i18n !== false &&
        (isEffectiveSimplifiedChinese() || !isOfficialLanguageSwitchActive())
      ) {
        recordEmittedGetMessage(nativeOut, key, substitutions, options);
      }
      return nativeOut;
    };

    try {
      i18nObj.getMessage = wrappedGetMessage;
    } catch (e) {}
    return i18nObj;
  }

  function unhookChromeI18nOverlay() {
    try {
      const cur = window.chrome && window.chrome.i18n;
      if (cur && typeof cur.__ag_orig_get_message === 'function') {
        cur.getMessage = cur.__ag_orig_get_message;
      }
      if (window.chrome && typeof window.chrome === 'object') {
        const desc = Object.getOwnPropertyDescriptor(window.chrome, 'i18n');
        if (desc && (desc.get || desc.set) && desc.configurable !== false) {
          Object.defineProperty(window.chrome, 'i18n', {
            value: cur,
            writable: true,
            enumerable: true,
            configurable: true
          });
        }
      }
    } catch (e) {}
  }
  window.__ag_unhook_chrome_i18n = unhookChromeI18nOverlay;

  function installChromeI18nHookAndLoadCatalogs() {
    if (IS_SWARM_PLUGIN_FRAME || !ENABLED || !HAS_LOCALE_PACK || MODULES.i18n === false) return;
    if (typeof window === 'undefined' || !window.location || !/^https?:$/i.test(window.location.protocol)) return;

    try {
      if (!window.chrome || typeof window.chrome !== 'object') {
        window.chrome = {};
      }
      if (window.chrome.i18n && typeof window.chrome.i18n === 'object') {
        wrapChromeI18nObject(window.chrome.i18n);
      }
      const desc = Object.getOwnPropertyDescriptor(window.chrome, 'i18n');
      if (!desc || desc.configurable !== false) {
        let internalI18n = window.chrome.i18n;
        Object.defineProperty(window.chrome, 'i18n', {
          configurable: true,
          enumerable: true,
          get() {
            return internalI18n;
          },
          set(nextVal) {
            internalI18n = wrapChromeI18nObject(nextVal);
          }
        });
      }
    } catch (e) {}

    if (
      window.__ag_official_catalogs_raw &&
      window.__ag_official_catalogs_raw.en &&
      window.__ag_official_catalogs_raw.zhCN
    ) {
      synthesizeCatalogMaps(window.__ag_official_catalogs_raw.en, window.__ag_official_catalogs_raw.zhCN);
      return;
    }

    // Lazy fetch: only pull catalogs at boot when Chinese is active (skip unnecessary fetches for pure English users)
    if (isEffectiveSimplifiedChinese()) {
      ensureOfficialCatalogsLoaded();
    }
  }

  installChromeI18nHookAndLoadCatalogs();

  function applyPolishTransformsToZhString(zhVal, enHint = '') {
    if (typeof zhVal !== 'string' || !zhVal) return zhVal;
    const { finalVal } = evaluateFourLayerPolishedText(enHint, zhVal, true, false);
    return finalVal;
  }

  function dictLookupCore(s) {
    const hasOverlayScope = typeof OVERRIDE_LAYER !== 'undefined' && typeof isI18nPolishEnabled === 'function';
    if (hasOverlayScope && !isI18nPolishEnabled()) {
      if (IS_SWARM_PLUGIN_FRAME) return undefined;
      if (!polishedZhById) {
        ensureOfficialCatalogsLoaded();
        // Return undefined briefly before catalog resolves to avoid flashing Chuanban strings while polish is OFF (`P1-3`)
        return undefined;
      }
      const offExact = staticOfficialEnToZh[s];
      if (typeof offExact === 'string') return offExact;
      const c0Off = s.charCodeAt(0);
      if ((c0Off >= 65 && c0Off <= 90) || (c0Off >= 48 && c0Off <= 57)) {
        const offCi = staticOfficialEnToZhCi.get(s.toLowerCase());
        if (typeof offCi === 'string') return offCi;
      }
      return undefined;
    }

    if (!hasOverlayScope) {
      const exact = DICT[s];
      if (typeof exact === 'string') return exact;
      if (SWARM_FRAME_ONLY_DICT && typeof SWARM_FRAME_ONLY_DICT[s] === 'string') return SWARM_FRAME_ONLY_DICT[s];
      const sNorm = s.indexOf('\u2019') !== -1 || s.indexOf('\u2018') !== -1 ? s.replace(RE_CURLY_APOS, "'") : s;
      if (sNorm !== s && typeof DICT[sNorm] === 'string') return DICT[sNorm];
      if (DICT_APOS.has(sNorm)) return DICT_APOS.get(sNorm);
      const c0 = sNorm.charCodeAt(0);
      if (!((c0 >= 65 && c0 <= 90) || (c0 >= 48 && c0 <= 57))) return undefined;
      return DICT_CI.get(sNorm.toLowerCase());
    }

    // 4-Layer Onion Resolution for DOM / Context Menu / Cohort B lookups (`P0-1` + `P1-1`)
    const sNorm = s.indexOf('\u2019') !== -1 || s.indexOf('\u2018') !== -1 ? s.replace(RE_CURLY_APOS, "'") : s;
    const low = sNorm.toLowerCase();
    const c0 = sNorm.charCodeAt(0);
    const isCapitalized = (c0 >= 65 && c0 <= 90) || (c0 >= 48 && c0 <= 57);

    if (polishedZhById && Object.prototype.hasOwnProperty.call(staticEnToPolished, s)) {
      return staticEnToPolished[s];
    }

    const offZh =
      staticOfficialEnToZh[s] ??
      staticOfficialEnToZh[sNorm] ??
      (isCapitalized ? staticOfficialEnToZhCi.get(low) : undefined) ??
      '';

    let coreBase =
      (typeof DICT[s] === 'string' ? DICT[s] : null) ??
      (SWARM_FRAME_ONLY_DICT && typeof SWARM_FRAME_ONLY_DICT[s] === 'string' ? SWARM_FRAME_ONLY_DICT[s] : null) ??
      (sNorm !== s && typeof DICT[sNorm] === 'string' ? DICT[sNorm] : null) ??
      (DICT_APOS.has(sNorm) ? DICT_APOS.get(sNorm) : null) ??
      (isCapitalized ? DICT_CI.get(low) : null) ??
      null;

    const hasPackHit = Boolean(PACK_LAYER.lookupEn(s) || (offZh && PACK_LAYER.lookupZh(offZh)) || (coreBase && PACK_LAYER.lookupZh(coreBase)));
    const hasOvrHit = Boolean(
      OVERRIDE_LAYER.lookupEn(s) || (offZh && OVERRIDE_LAYER.lookupZh(offZh)) || (coreBase && OVERRIDE_LAYER.lookupZh(coreBase))
    );

    if (coreBase === null && !offZh && !hasPackHit && !hasOvrHit) {
      return undefined;
    }

    let chuanbanVal = coreBase;
    if (
      chuanbanVal === null ||
      (offZh && hasUserOverriddenOfficialTermIn(offZh) && !hasUserOverriddenOfficialTermIn(chuanbanVal))
    ) {
      chuanbanVal = offZh
        ? applyCompiledTermsSafe(offZh, COMPILED_CHUANBAN_CORE_TERMS, ALLOW_CORE_ARTIFACT_RULE ? s : '')
        : coreBase || s;
    }

    let afterPack = chuanbanVal;
    if (PACK_LAYER.hasAny) {
      const pSent = PACK_LAYER.lookupEn(s) ?? (offZh ? PACK_LAYER.lookupZh(offZh) : null) ?? PACK_LAYER.lookupZh(chuanbanVal);
      if (typeof pSent === 'string') afterPack = pSent;
      else if (PACK_LAYER.compiledTerms) afterPack = PACK_LAYER.applyTerms(chuanbanVal);
    }

    let finalVal = afterPack;
    if (OVERRIDE_LAYER.hasAny) {
      const oSent =
        OVERRIDE_LAYER.lookupEn(s) ??
        OVERRIDE_LAYER.lookupZh(afterPack) ??
        OVERRIDE_LAYER.lookupZh(chuanbanVal) ??
        (offZh ? OVERRIDE_LAYER.lookupZh(offZh) : null);
      if (typeof oSent === 'string') finalVal = oSent;
      else if (OVERRIDE_LAYER.compiledTerms) finalVal = OVERRIDE_LAYER.applyTerms(afterPack);
    }

    return finalVal;
  }

  function dictLookup(s) {
    if (!s) return undefined;
    const hit = dictLookupCore(s);
    if (typeof hit === 'string') return hit;
    if (s.endsWith('\u2026')) {
      const swapHit = dictLookupCore(s.slice(0, -1) + '...');
      if (typeof swapHit === 'string') return swapHit;
      const bareHit = dictLookupCore(s.slice(0, -1));
      if (typeof bareHit === 'string') {
        return bareHit.endsWith('\u2026') || bareHit.endsWith('...') ? bareHit : bareHit + '\u2026';
      }
      return undefined;
    }
    if (s.endsWith('...')) {
      const swapHit = dictLookupCore(s.slice(0, -3) + '\u2026');
      if (typeof swapHit === 'string') return swapHit;
      const bareHit = dictLookupCore(s.slice(0, -3));
      if (typeof bareHit === 'string') {
        return bareHit.endsWith('...') || bareHit.endsWith('\u2026') ? bareHit : bareHit + '...';
      }
      return undefined;
    }
    if (s.length > 2 && s.endsWith(':')) {
      const bareColonHit = dictLookupCore(s.slice(0, -1));
      if (typeof bareColonHit === 'string') {
        return bareColonHit.endsWith('：') || bareColonHit.endsWith(':') ? bareColonHit : bareColonHit + '：';
      }
    }
    return undefined;
  }

  let scanBodyFn = null;
  const I18N_OBS_OPTS = {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['title', 'aria-label', 'placeholder']
  };

  if (HAS_LOCALE_PACK) {
    function splitTopLevelSelectors(selStr) {
      const parts = [];
      let cur = '';
      let bracketDepth = 0;
      let parenDepth = 0;
      let quote = '';
      const s = String(selStr || '');
      for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (quote) {
          cur += ch;
          if (ch === quote && s[i - 1] !== '\\') quote = '';
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          cur += ch;
        } else if (ch === '[') {
          bracketDepth++;
          cur += ch;
        } else if (ch === ']') {
          if (bracketDepth > 0) bracketDepth--;
          cur += ch;
        } else if (ch === '(') {
          parenDepth++;
          cur += ch;
        } else if (ch === ')') {
          if (parenDepth > 0) parenDepth--;
          cur += ch;
        } else if (ch === ',' && bracketDepth === 0 && parenDepth === 0) {
          if (cur.trim()) parts.push(cur.trim());
          cur = '';
        } else {
          cur += ch;
        }
      }
      if (cur.trim()) parts.push(cur.trim());
      return parts;
    }

    const CONTAINER_IMMUTABLE_EXCLUDE_SELECTOR =
      'code, pre, kbd, samp, style, script, noscript, [data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, .monaco-editor, .monaco-diff-editor, .view-lines, .xterm, .pdf-sdk-root, .pdf-viewer, .pdfViewer, .pdf-viewport, .page-container, .textLayer, .annotationLayer, .canvasWrapper, [data-page-number], canvas, .code-line .line-content, .code-line .token, [data-uri^="file:"], [data-uri^="vscode-"], a.inline-pill[href^="file:"], a.inline-pill[href^="vscode-"], [data-testid="side-question-followup-user"], [data-testid="comment-card-text"], [data-testid="automation-name"], [data-testid="automation-instructions-text"], [data-testid="automation-command-text"], [data-testid="dynamic-oauth-callback-uri"], [data-testid="live-browser-tab-address"], [data-testid="workspace-trust-folder"], [data-testid="computer-confirmation-agent"], [data-testid="computer-confirmation-message"], [data-testid="computer-app-policy-message"], [data-testid="step-plan-item"], [data-testid="live-transcript"], [data-testid="voice-transcript-summary-lead"], [data-testid="voice-transcript-summary-point"], [data-testid="project-header"] span.truncate, [data-testid^="credential-row-"] [data-testid="credential-scope-display"], [data-testid="credential-host-chips"], [data-testid="chat-credential-card-hosts"], [data-testid="chat-mention-chip"], [data-testid^="chat-mention-option-"], [data-testid="session-speaker-label"], [data-testid="session-ref-title"], [data-testid="sidebar-agent-row-summary"], [data-testid="sidebar-agent-row-provisioning-status"], [data-testid="sidebar-agent-row-trailing"], [data-testid="sidebar-wsl-label"], [data-testid="sidebar-agent-hover-card-title"], [data-testid="credential-scope-display"], [data-testid="computer-app-policy-path"], [data-testid="computer-app-policy-signer"], [data-testid="configure-branches-folder-label"], [data-testid="custom-mcp-server-name"], [data-testid="custom-mcp-server-url"], [data-testid="custom-mcp-server-url-readonly"], [data-testid="custom-mcp-server-client-id"], [data-testid="custom-mcp-server-client-secret"], [data-testid="permission-upload-file-label"], [data-testid="permission-upload-file-path"], [data-testid="permission-upload-file-stem"], [data-testid="permission-upload-file-tail"], [data-testid="rc-pairing-code"], [data-testid^="rc-device-row-"], [data-testid="chat-composer-context-folder"], [data-testid="chat-composer-zipping-folder"], [data-testid="declared-permissions-arg-folder"], [data-testid="external-link-confirm-uri"], [data-testid="coordinator-settings-name"], [data-testid="mobile-plugin-view-title"], [data-testid="new-sidecar-name"], [data-testid="new-sidecar-project"], [data-testid="conversation-hover-card-machine-name"], [data-testid="mobile-deployment-name"], [data-testid="breadcrumb-collapsible-label"], [data-testid="side-question-tab-header-name"], [data-testid="subagent-tab-header-title"], [data-testid="branch-pill-label"], [data-testid="branch-repo-label"], [data-testid="file-title-name"], [data-testid="builtin-browser-download-dir-value"], [data-testid="webview-download-filename"], [data-testid="background-task-command"], [data-testid="ssh-host-label"], [data-testid="ssh-config-file-name"], [data-testid="custom-view-pane-title"], [data-testid="plugin-view-title-bar-title"], [data-testid="voice-picker-name"], [data-testid="voice-settings-name"], [data-testid="bottom-terminal-panel-title"], [data-testid="url-security-host"], [data-testid="csv-scroll-viewport"], #ag-live-metrics-pill, .ag-live-metrics-pill, [data-ag-metrics-pill], #ag-live-metrics-tooltip, #ag-token-nav-section, #ag-token-analytics-panel, #ag-quota-panel-token-btn, #ag-ta-tooltip, [data-ag-token-ui], [data-ag-lang-row="1"], [data-ag-sys-follow-row="1"], [data-ag-token-icon-row="1"], [data-ag-metrics-official-btn-row="1"], [data-ag-quota-enable-row="1"], [data-ag-patch-update-row="1"], [data-ag-patch-update-drawer="1"], [data-ag-plugin-update-row="1"], [data-ag-update-nav-dot="1"], [data-ag-adv-theme-badge="1"], [data-ag-adv-theme-desc="1"], [data-ag-base-theme-banner="1"], [data-ag-usage-token-card="1"], [data-ag-no-i18n], [data-ag-plugin-ui], [data-ag-sb-ui], [data-ag-quota-ui], #ag-sb-recent-list-wrap, #ag-sb-kebab-menu, #ag-sb-kebab-submenu, #ag-sb-delete-backdrop, .msg-body, #raw, [data-testid="swarm-raw"], #swarm-title';
    const TEXT_IMMUTABLE_EXCLUDE_SELECTOR =
      'textarea, input, [contenteditable="true"], [data-testid="conversation-navigator-turn"], ' +
      CONTAINER_IMMUTABLE_EXCLUDE_SELECTOR;

    const immutableTextExclPartsSet = new Set(splitTopLevelSelectors(TEXT_IMMUTABLE_EXCLUDE_SELECTOR));
    const mergedExcludeParts = splitTopLevelSelectors(DEFAULT_EXCLUDE_I18N);
    const userExcludeParts = splitTopLevelSelectors(SELECTORS.excludeI18n);
    for (let i = 0; i < userExcludeParts.length; i++) {
      if (!mergedExcludeParts.includes(userExcludeParts[i])) {
        mergedExcludeParts.push(userExcludeParts[i]);
      }
    }
    const EXCLUDE_SELECTOR = mergedExcludeParts.join(', ');
    const DYNAMIC_TEXT_EXCLUDE_SELECTOR = mergedExcludeParts
      .filter((tok) => !immutableTextExclPartsSet.has(tok))
      .join(', ');
    const FORM_ATTR_EXCLUDE_SELECTOR = mergedExcludeParts
      .filter((tok) => {
        const low = tok.toLowerCase().replace(/\s+/g, '');
        return (
          low !== 'input' &&
          low !== 'textarea' &&
          low !== '[contenteditable="true"]' &&
          low !== "[contenteditable='true']" &&
          low !== '[contenteditable]' &&
          low !== '[data-testid="conversation-navigator-turn"]' &&
          low !== "[data-testid='conversation-navigator-turn']"
        );
      })
      .join(', ');

    function isFormAttrTarget(el) {
      return !!(
        el &&
        (el.tagName === 'INPUT' ||
          el.tagName === 'TEXTAREA' ||
          (el.getAttribute &&
            (el.getAttribute('contenteditable') === 'true' ||
              el.getAttribute('data-testid') === 'conversation-navigator-turn')))
      );
    }

    const immutableTextExclCache = new WeakMap();
    const immutableContainerExclCache = new WeakMap();

    // 预编译模块级正则常量，消除热路径重复编译与二次匹配
    const RE_HAS_CJK = /[\u4e00-\u9fa5]/;
    const RE_PURE_ALPHA = /^\s*[a-zA-Z]+\s*$/;
    const RE_HAS_ALPHA = /[a-zA-Z]/;
    const RE_REL_TIME = /^(\d+)\s*(s|sec|secs|m|min|mins|h|hr|hrs|d|w|mo|y|yr|yrs)\s+ago$/i;
    const REL_UNIT_MAP = {
      s: '秒',
      sec: '秒',
      secs: '秒',
      m: '分钟',
      min: '分钟',
      mins: '分钟',
      h: '小时',
      hr: '小时',
      hrs: '小时',
      d: '天',
      w: '周',
      mo: '个月',
      y: '年',
      yr: '年',
      yrs: '年'
    };
    const UNIT_MAP_SHORT = {
      s: '秒',
      m: '分钟',
      h: '小时',
      hr: '小时',
      hrs: '小时',
      hour: '小时',
      hours: '小时',
      d: '天',
      w: '周',
      mo: '个月',
      y: '年',
      yr: '年'
    };
    const NAMED_PERIOD_MAP = { weekly: '每周', daily: '每日', monthly: '每月' };
    const MONTH_SHORT_MAP = {
      jan: 1,
      feb: 2,
      mar: 3,
      apr: 4,
      may: 5,
      jun: 6,
      jul: 7,
      aug: 8,
      sep: 9,
      oct: 10,
      nov: 11,
      dec: 12
    };
    // 客户端 main.js ($Q 权限编辑器) 在 onBlur 中硬编码判断 relatedTarget.getAttribute("aria-label") === "Cancel"
    const SKIP_ARIA_LABEL_VALUES = new Set([
      'Cancel',
      ...(Array.isArray(SELECTORS.skipAriaLabels) ? SELECTORS.skipAriaLabels.filter((x) => typeof x === 'string' && x) : [])
    ]);

    const RE_PCT_LEFT = /^(<?\d+(?:\.\d+)?)%\s*left$/i;
    const RE_WINDOW_LIMIT_COMBINED = /^(\d+)(?:\s*|-)([smhd]|hrs?|hours?)\s+limits?,\s*resets in\s+(.+)$/i;
    const RE_WINDOW_LIMIT = /^(\d+)(?:\s*|-)([smhd]|hrs?|hours?)\s+limits?$/i;
    const RE_NAMED_LIMIT_RESETS = /^(Weekly|Daily|Monthly)\s+limits?,\s*resets in\s+(.+)$/i;
    const RE_RESETS_IN = /^Resets in\s+(.+)$/i;
    const RE_SEARCH_GOOGLE = /^Search Google for "(.+)"$/;
    const RE_UPDATED_AT =
      /^Updated\s+(?:((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}|\d{1,2}月\d{1,2}日),\s*)?((?:上午|下午)?\s*\d{1,2}:\d{2}(?:\s*[AP]M)?)$/;

    const RE_FILES_CHANGED = /^(\d+)\s+files?\s+changed$/i;
    const RE_TOOLS = /^(\d+)\s+tools?$/i;
    const RE_DEMOTED = /^(\d+)\s+demoted$/i;
    const RE_EXCLUDED = /^(\d+)\s+excluded$/i;
    const RE_TOOLS_EXCLUDED = /^(\d+)\s+tools?\s+excluded$/i;
    const RE_ACTIVE_CONVS = /^(\d+)\s+active\s+conversations?$/i;
    const RE_ARCHIVED_CONVS = /^(\d+)\s+archived\s+conversations?$/i;
    const RE_PINNED_COUNT = /^(\d+)\s+pinned(?:\s+tabs?)?$/i;
    const RE_MODELS_SELECTED = /^(\d+)\s+models?\s+selected$/i;
    const RE_BROWSER_STEPS = /^(\d+)\s+browser\s+steps?$/i;
    const RE_MEDIA_ATTACHMENTS = /^(\d+)\s+(image|audio|video)\s+attachments?$/i;
    const RE_ATTACHMENTS_COUNT = /^(\d+)\s+attachments?$/i;
    const RE_IMAGES_COUNT = /^(\d+)\s+images?$/i;
    const RE_COMMENTS_COUNT = /^(\d+)\s+comments?$/i;
    const RE_SIDE_QUESTIONS_COUNT = /^(\d+)\s+side\s+questions?$/i;
    const RE_RESUME_COMMENT_DRAFTS = /^Resume\s+(\d+)\s+comment\s+drafts?$/i;
    const RE_VIEW_SIDE_QUESTIONS = /^View\s+(\d+)\s+side\s+questions?$/i;
    const RE_SIDE_QUESTION_TITLE = /^Side\s+Question:\s*(.+)$/i;
    const RE_OPENS_EXT_LINK = /^Opens\s+external\s+link:\s*(.+)$/i;
    const RE_OPEN_CONV_ID = /^Open\s+conversation\s+([0-9a-f-]{8,36})$/i;
    const RE_OPEN_PLUGIN_NAME = /^Open\s+the\s+([^\r\n]{1,80}?)\s+plugin$/i;
    const RE_EDIT_SIDE_Q_TITLE = /^Edit\s+side\s+question\s+title:\s*(.+)$/i;
    const RE_CONNECTED_TO_HOST = /^Connected\s+to\s+([^\r\n]{1,120})$/;

    // Swarm 侧车专属动态规则（仅在 IS_SWARM_PLUGIN_FRAME 下生效，主窗口零开销零误伤）
    const RE_SWARM_NUM_OF_NUM = /^(\d+)\s+of\s+(\d+)$/i;
    const RE_SWARM_N_OF_M_DONE = /^(\d+)\s+of\s+(\d+)\s+done$/i;
    const RE_SWARM_OVER_DUR = /^over\s+([<0-9smhd]+(?:\s+\d+[smhd])*)$/i;
    const RE_SWARM_HIVE_COORD_DONE = /^Coordinator\s*·\s*(\d+)\s+of\s+(\d+)\s+done$/i;
    const RE_SWARM_HIVE_GROUP_TIP = /^(Working|Waiting|Resting|Blocked|Stuck|Done)\s*·\s*(\d+)\s*·\s*(.+)$/i;
    const RE_SWARM_HIVE_AGENT_TIP =
      /^(@[A-Za-z0-9._-]+)\s*·\s*(?:(Task)\s*·\s*)?(Resting|Working|Waiting|Blocked|Stuck|Done|Killed)$/i;
    const RE_SWARM_MSG_ARIA =
      /^([A-Za-z0-9._-]+)\s+to\s+([A-Za-z0-9._-]+(?:\s*,\s*[A-Za-z0-9._-]+)*),\s*(\d{1,2}:\d{2}(?:\s*[AP]M)?)$/i;
    const RE_SWARM_CHIP_TIP =
      /^([^\r\n]+?)\n(Click to hide from the board|Hidden from the board; click to show)$/;
    const RE_SWARM_WAITING_ON = /^Waiting\s+on\s+(@?\S+)$/i;
    const RE_SWARM_N_WAITING_ON = /^(\d+)\s+waiting\s+on\s+(@\S+)$/i;
    const RE_SWARM_N_STUCK = /^(\d+)\s+stuck$/i;
    const RE_SWARM_N_NEEDS_YOU = /^(\d+)\s+needs?\s+you$/i;
    const RE_SWARM_N_THREADS_OPEN = /^(\d+)\s+threads?\s+open$/i;
    const RE_SWARM_N_ACTIVE = /^(\d+)\s+active$/i;
    const RE_SWARM_LAST_SEEN = /^last\s+seen\s+(\d+)\s*(m|h|d)\s+ago$/i;
    const RE_SWARM_NOW_FRAC = /^Now\s*·\s*(\d+)\s*\/\s*(\d+)$/i;
    const RE_SWARM_READ_SEQ = /^read\s+#(\d+)(?:\s*·\s*updated\s+(.+))?$/i;
    const RE_SWARM_PAUSED_REASON = /^paused:\s*(quota|error)$/i;
    const RE_SWARM_OV_NOTES = /^overview\s*·\s*from\s+the\s+narrator['\u2019]s\s+notes(?:\s*·\s*(.+))?$/i;
    const RE_SWARM_YOU_SUFFIX = /^([A-Za-z0-9._-]+)\s+\(you\)$/;
    const RE_SWARM_FROM_OPT = /^From\s+([A-Za-z0-9._-]+)$/;
    const RE_SWARM_TO_OPT = /^To\s+(@?[A-Za-z0-9._-]+)$/;
    const RE_SWARM_LIVE_TIP = /^(Thinking|Latest action):\s*([\s\S]+)$/;
    const RE_SWARM_RUNS_ON = /^Runs\s+on\s+(.+)$/i;
    const RE_SWARM_NARRATOR_READ = /^Narrator\s+read\s+up\s+to\s+#(\d+)\s+of\s+(\d+)$/i;
    const RE_SWARM_POSTS_SINCE_UPD = /^(\d+)\s+posts?\s+since\s+the\s+view\s+was\s+updated$/i;
    const RE_SWARM_NARRATOR_FAILED_TIP = /^The\s+narrator['\u2019]s\s+last\s+step\s+failed:\s*(.+)$/i;
    const RE_SWARM_POSTED_IN_CH = /^Posted\s+in\s+#([^\s;]+);\s*click\s+to\s+show\s+only\s+#\1$/i;
    const RE_SWARM_GOTO_SEQ = /^Go\s+to\s+#(\d+)(?:\s*\((.+)\))?$/i;
    const RE_SWARM_TPROG_DONE = /^(.+?)\s+done$/i;
    const RE_INSTALLED_COUNT = /^(\d+)\s+installed$/i;
    const RE_ACCOUNTS_COUNT = /^(\d+)\s+accounts?$/i;
    const RE_UPDATES_COUNT = /^(\d+)\s+updates?$/i;
    const RE_PROJECTS_COUNT = /^(\d+)\s+projects?$/i;
    const RE_CALLS_MB = /^(\d+)\s+calls?\s*·\s*([\d.]+\s*MB)$/i;
    const RE_TASKS_DONE = /^(\d+)\s+of\s+(\d+)\s+tasks?\s+done$/i;
    const RE_POSTS_COUNT = /^(\d+)\s+posts?$/i;
    const RE_MEMBERS_COUNT = /^(\d+)\s+members?$/i;
    const RE_MCP_FAILED_START = /^(\d+)\s+MCP servers?\s+failed to start$/i;
    const RE_UP_NEXT_COUNT = /^Up next\s*·\s*(\d+)$/i;
    const RE_USES_LOCAL_CLONE = /^Uses your local clone,\s+([^\r\n]{1,100})$/;
    const RE_PLUS_ATTACHMENTS = /^\+(\d+)\s+attachments?$/i;
    const RE_PLUS_MORE = /^\+(\d+)\s+more(\s*\(Show all\))?$/i;
    const RE_SEE_ALL = /^See all\s*\((\d+)\)$/i;
    const RE_SHOW_BREAKDOWNS = /^Show\s+(\d+)\s+breakdowns?$/i;
    const RE_SHOW_MORE_SUBAGENTS = /^Show\s+(\d+)\s+more\s+subagents?$/i;
    const RE_SWARM_WORKER_ROLE = /^Swarm\s+Worker\s*\(([^()\r\n]{1,100})\)(?:\s*\(([^()\r\n]{1,40})\))?$/i;
    const RE_OPEN_SUBAGENT = /^Open\s+Subagent:\s*(.+)$/i;
    const RE_INVOKED_SUBAGENT = /^Invoked\s+subagent:\s*(.+)$/i;
    const RE_BROWSER_TASK = /^Browser\s+task:\s*(.+)$/i;
    const RE_SUBAGENTS_COUNT = /^(\d+)\s+subagents?$/i;
    const RE_ITEMS_RUNNING_BLOCKED = /^(\d+)\s+(?:(subagents\/tasks|subagents?|tasks?)\s+)?(running|blocked)$/i;
    const RE_STEP_PLAN_CHIP =
      /^(\d+\/\d+)\s+steps?(?:\s*·\s*(\d+)\s+failed)?(?:\s*·\s*(\d+)\s+skipped)?(?:\.\s*(Show|Hide)\s+plan)?$/i;
    const RE_ARIA_BREADCRUMB_ENTITY = /^(Project|Conversation):\s*(.+)$/i;
    const RE_TODAY_YESTERDAY_TIME = /^(Today|Yesterday)\s+(\d{1,2}:\d{2}(?:\s*[AP]M)?)$/i;
    const RE_PAREN_SUBAGENTS = /^\((\d+)\s+subagents?\)$/i;
    const RE_ARIA_PANE_HEADER = /^(.+?)\s+header$/i;
    const RE_SHOW_EARLIER_STEPS = /^Show\s+(\d+)\s+earlier\s+steps?$/i;
    const RE_SORT_FILTER_ACTIVE = /^Sort and filter conversations\s*\((\d+)\s+active\)$/i;
    const RE_STILL_THINKING_SEC = /^Still thinking,\s*(\d+)\s*seconds?$/i;
    const RE_MARKED_READ = /^Marked\s+(\d+)\s+conversations?\s+as\s+read$/i;
    const RE_ZIPPING_FOLDER = /^Zipping\s+(.+?)(?:…|\.\.\.)$/i;
    const RE_PERM_DELETE = /^Permanently delete\s+(.*)\s+including\s+(\d+)\s+active\s+conversations\.?$/i;
    const RE_WORKED_FOR_UPDATES = /^Worked for\s+([<0-9smhd\s]+?)\s*·\s*(\d+)\s+updates?$/i;
    const RE_WORKED_FOR = /^Worked for\s+([<0-9smhd]+(?:\s+\d+[smhd])*)$/i;
    const RE_WAITING_CMD_SEC = /^Waiting for command completion\s*\(up to\s+(\d+)\s+seconds?\)$/i;
    const RE_HOME_HEY_NAME = /^Hey\s+([^\r\n]{1,40}?),\s+what should we build today\?$/i;
    const RE_HOME_WELCOME_NAME = /^Welcome back,\s*([^\r\n]{1,40}?)\.\s+Where should we pick up\?$/i;
    const RE_HOME_GOOD_SEE_NAME = /^Good to see you,\s*([^\r\n]{1,40}?)\.\s+What['\u2019]s next\?$/i;
    const RE_WORK_LOCALLY_ON = /^Work locally on\s+([^\r\n]{1,80})$/;
    const RE_WORK_IN_TARGET = /^Work in\s+(?!a New Worktree$)([^\r\n]{1,80})$/;
    const RE_WORKTREE_FROM = /^Worktree from\s+([^\r\n,]{1,80}?)(?:,\s*and reuse\s+([^\r\n]{1,80}))?$/;
    const RE_AUTO_FIG_WORKSPACE =
      /^Automatically create a new\s+(Fig|Piper|JJ)\s+workspace when the conversation starts(?:,\s*Worktree from\s+([^\r\n,]{1,80}?))?(?:,\s*and reuse\s+([^\r\n]{1,80}))?$/;
    const RE_THOUGHT_FOR = /^Thought for\s+([<0-9smhd]+(?:\s+\d+[smhd])*)$/i;
    const RE_THINKING_FOR = /^Thinking for\s+([<0-9smhd]+(?:\s+\d+[smhd])*)$/i;
    const RE_USING_BROWSER_SEC = /^Using browser\s*\((\d+)s\)$/i;
    const RE_RUNNING_FOR = /^Running\s+for\s+([<0-9smhd]+(?:\s+\d+[smhd])*)$/i;
    const RE_KEY_QUEUES_AFTER = /^(\S+)\s+Queues after the turn$/i;
    const RE_KEY_SENDS_IMMEDIATELY = /^(\S+)\s+Sends immediately$/i;
    const RE_KEY_EMPTY_NEXT_QUEUE = /^(\S+)\s+On empty prompt,\s*sends next in queue$/i;
    const RE_EPHEMERAL_SUMMARY =
      /^(Explored(?:\s+(?:\d+\s+)?(?:files?|artifacts?)(?:\s+and\s+(?:\d+\s+)?(?:files?|artifacts?))?)?|Ran\s+(?:\d+\s+)?commands?|Edited(?:\s+(?:\d+\s+)?(?:files?|artifacts?)(?:\s+and\s+(?:\d+\s+)?(?:files?|artifacts?))?)?)(?:,\s*(explored(?:\s+(?:\d+\s+)?(?:files?|artifacts?)(?:\s+and\s+(?:\d+\s+)?(?:files?|artifacts?))?)?|ran\s+(?:\d+\s+)?commands?|edited(?:\s+(?:\d+\s+)?(?:files?|artifacts?)(?:\s+and\s+(?:\d+\s+)?(?:files?|artifacts?))?)?))*$/i;
    const EPHEMERAL_CLAUSE_MAP = {
      explored: '已探索',
      'explored file': '已探索文件',
      'explored files': '已探索文件',
      'explored artifact': '已探索 Artifact',
      'explored artifacts': '已探索 Artifact',
      'explored file and artifact': '已探索文件与 Artifact',
      'explored files and artifact': '已探索文件与 Artifact',
      'explored file and artifacts': '已探索文件与 Artifact',
      'explored files and artifacts': '已探索文件与 Artifact',
      'ran command': '已运行命令',
      'ran commands': '已运行命令',
      edited: '已编辑',
      'edited file': '已编辑文件',
      'edited files': '已编辑文件',
      'edited artifact': '已编辑 Artifact',
      'edited artifacts': '已编辑 Artifact',
      'edited file and artifact': '已编辑文件与 Artifact',
      'edited files and artifact': '已编辑文件与 Artifact',
      'edited file and artifacts': '已编辑文件与 Artifact',
      'edited files and artifacts': '已编辑文件与 Artifact'
    };
    const RE_EPHEMERAL_COUNT_CLAUSE = /^(explored|edited|ran)\s+(\d+)\s+(files?|artifacts?|commands?)$/i;
    function translateEphemeralClause(clause) {
      const low = clause.trim().toLowerCase();
      if (EPHEMERAL_CLAUSE_MAP[low]) return EPHEMERAL_CLAUSE_MAP[low];
      const mCount = low.match(RE_EPHEMERAL_COUNT_CLAUSE);
      if (mCount) {
        const vMap = { explored: '已探索', edited: '已编辑', ran: '已运行' };
        const nMap = {
          file: '个文件',
          files: '个文件',
          artifact: '个 Artifact',
          artifacts: '个 Artifact',
          command: '条命令',
          commands: '条命令'
        };
        return vMap[mCount[1]] + ' ' + mCount[2] + ' ' + nMap[mCount[3]];
      }
      return clause.trim();
    }
    const RE_EPHEMERAL_ACTIVE = /^(Editing|Reading|Listing|Searching)\s+(.+)$/;
    const EPHEMERAL_VERB_MAP = {
      Editing: '正在编辑',
      Reading: '正在读取',
      Listing: '正在列出',
      Searching: '正在搜索'
    };
    const EPHEMERAL_NOUN_MAP = {
      file: '文件',
      files: '文件',
      artifact: 'Artifact',
      artifacts: 'Artifact',
      'file and artifact': '文件与 Artifact',
      'files and artifact': '文件与 Artifact',
      'file and artifacts': '文件与 Artifact',
      'files and artifacts': '文件与 Artifact'
    };
    function joinZhVerbNoun(verbZh, nounZh) {
      return /^[A-Za-z0-9]/.test(nounZh) ? verbZh + ' ' + nounZh : verbZh + nounZh;
    }
    const RE_RUNNING_CMD = /^Running\s+(?!commands?\b|processes\b|for\b|\(Dev\b)(.+)$/;
    const RE_DELETED_RECORDINGS = /^Deleted\s+(\d+)\s+recordings?\s*\(([\d.]+\s*MB)\)$/i;
    const RE_DELETE_RECORDINGS_CONFIRM =
      /^This deletes\s+(\d+)\s+call recordings?\s*\(([\d.]+\s*MB)\)\s+from your machine\.\s*You can't undo this\.$/i;
    const RE_USED_LIMIT = /^You have used (some|all|most) of your (weekly|5-hour|five-hour|daily) limit,?\s*it will fully refresh in (.*)\.?$/i;
    const RE_NOT_USED_LIMIT = /^You have not used any of your (weekly|5-hour|five-hour|daily) limit\.?$/i;
    const RE_ORCHESTRATOR_MODEL = /^Orchestrator\s*\(([^)]+)\)$/i;
    const RE_MODEL_OFFLOAD_DESC =
      /^([A-Za-z0-9 .+-]+?)\s+that may offload routine steps to\s+([A-Za-z0-9 .+-]+?)\.\s*Same\s+([A-Za-z0-9 .+-]+?)-level quality,\s*fewer tokens used\.?$/i;
    const RE_MODEL_REMOVED_ON = /^(.+?)\s+will be removed from Antigravity on\s+(.+?)\.?$/i;
    const RE_PRECURSOR_MODEL_SPEED = /^The precursor to\s+([A-Za-z0-9 .+-]+?)\s+for speed and efficiency\.?$/i;
    const RE_USE_MODEL_FOR_BETTER = /^Use\s+([A-Za-z0-9 .+-]+?)\s+for better quality with lower quota usage\.?$/i;
    const RE_MODEL_PERIOD_LIMIT =
      /^(Gemini\b[\w .+-]*?|Claude\b[\w .+-]*?|GPT\b[\w .+-]*?|Orchestrator\b[\w .+()-]*?)\s+(Weekly|Daily|Monthly)\s+Limit$/i;
    const RE_MODEL_EFFORT_LABEL =
      /^(Gemini\b[\w .+-]*?|Claude\b[\w .+-]*?|GPT\b[\w .+-]*?)\s+(?:\((Extra\s+High|Minimal|Low|Medium|High|Extra|XHigh|Max)\)|(Extra\s+High|Minimal|Low|Medium|High|Extra|XHigh|Max))$/i;
    const RE_YOUR_PLAN = /^Your plan:\s*([^\r\n]{1,80})$/i;
    const RE_BG_TASKS_COUNT = /^(\d+)\s+background\s+tasks?$/i;
    const RE_WAITING_ON_YOU_COUNT = /^(\d+)\s+waiting\s+on\s+you$/i;
    const RE_ALLOW_PLUGIN_TO = /^Allow (this plugin|the [^\r\n?]{1,80} plugin) to ([^\r\n?]{1,140})\?$/;
    const RE_DISMISS_COLON = /^Dismiss(ed)?:\s*(.+)$/;
    const RE_REVOKE_COLON = /^Revoke(\s+all)?:\s*(.+)$/;
    const RE_RESOLVED_QUOTED = /^Resolved\s+["\u201c](.+)["\u201d]$/;
    const RE_ARIA_PLUGIN_THEME_APPLY = /^(Applied|Apply)\s+([^\r\n]{1,80})$/;
    const RE_AVAILABLE_AI_CREDITS = /^Available AI Credits:\s*([^\r\n]{1,40})$/i;
    const RE_EXITED_CODE_ONLY = /^Exited with code\s+(-?\d+)(\.)?$/i;
    const RE_SUMMARY_EXITED_CODE = /^([^\r\n]{1,220}?)\s*·\s*Exited with code\s+(-?\d+)$/;
    const RE_QUOTA_RESET_SWITCH =
      /^Your quota for\s+(.+?)\s+will reset on\s+(.+?)\.\s*Switch to another available model to continue\.?$/i;
    const RE_QUOTA_REACHED_SWITCH =
      /^Your quota for\s+(.+?)\s+has been reached\.\s*Switch to another available model to continue\.?$/i;
    const RE_NEED_CREDITS_MODEL =
      /^You need\s+(?:at least\s+(\d+)|more)\s+AI Credits to send messages\.\s*To continue using\s+(.+?)\s+now,\s*purchase more AI Credits\.(?:\s*Your plan's baseline quota will refresh on\s+(.+?)\.)?(?:\s*To continue using this model now,\s*enable AI Credit overages\.)?$/i;
    const RE_BASELINE_QUOTA_REFRESH = /^Your plan's baseline quota will refresh on\s+(.+?)\.?$/i;
    const RE_ARIA_BRANCH = /^Branch, current:\s*(.*)$/i;
    const RE_ARIA_PROJECT = /^Select project(?:, current)?:\s*(.*)$/i;
    const RE_ARIA_LOCATION = /^(?:Where the agent runs, current|Select location(?:, current)?):\s*(.*)$/i;
    const RE_ARIA_VERSION = /^Version\s+(\d+(?:\.\d+)+(?:-[0-9A-Za-z.-]+)?(?:\s*·\s*[^\r\n]{1,32})?)$/i;
    const RE_ARIA_MODEL = /^(?:Select model|Model(?:\s+selector)?)(?:,\s*current)?:\s*(.*)$/i;
    const RE_ARIA_PERM_SEL =
      /^(?:(?:Permission mode|Agent permissions preset)\s+selector(?:,\s*current)?|(?:Permission mode|Agent permissions preset),\s*current):\s*(.*)$/i;
    const RE_ARIA_PERM_FIXED =
      /^(?:Permission mode|Agent permissions preset):\s*(.+?)(?:\s*,\s*(.+?)|\s+\((cannot be changed[^)]*)\))?$/i;
    const RE_ARIA_TURN = /^(?:Conversation turn\s+(\d+)\s+by\s+(User|Agent|Assistant)|Turn\s+(\d+)\s+of\s+(\d+))$/i;
    const RE_ARIA_GOTO_TURN = /^Go to turn\s+(\d+)\s+of\s+(\d+)$/i;
    const RE_ARIA_LOAD_OLDER = /^(?:Load\s+(\d+)\s+older\s+turns?.*|(Load|No more) older messages,\s*showing\s+(\d+)\s+of\s+(\d+))$/i;
    const RE_EFFORT_SUFFIX =
      /^(.*?)\s*(?:\((Extra\s+High|Minimal|Low|Medium|High|Extra|XHigh|Max)(?:\s+thinking)?\)|\b(Extra\s+High|Minimal|Low|Medium|High|Extra|XHigh|Max))(?:\s*·\s*(.+))?\s*$/i;
    const EFFORT_MAP = { minimal: '最低', low: '低', medium: '中', high: '高', extra: '超高', 'extra high': '超高', xhigh: '超高', max: '最高' };
    const MONTH_FULL_MAP = {
      january: 1,
      february: 2,
      march: 3,
      april: 4,
      may: 5,
      june: 6,
      july: 7,
      august: 8,
      september: 9,
      october: 10,
      november: 11,
      december: 12
    };

    function formatEnglishDateZh(dateStr) {
      const s = String(dateStr || '').trim().replace(/\.$/, '');
      const m = s.match(/^([A-Za-z]+)\s+(\d{1,2})(?:,\s*(\d{4}))?$/);
      if (m) {
        const mon = MONTH_FULL_MAP[m[1].toLowerCase()] || MONTH_SHORT_MAP[m[1].slice(0, 3).toLowerCase()];
        if (mon) return (m[3] ? m[3] + ' 年 ' : '') + mon + ' 月 ' + m[2] + ' 日';
      }
      return s + ' ';
    }

    function formatCompactDurationZh(str) {
      const s = String(str || '').trim();
      if (s === '<1m' || s === '< 1m') return '不到 1 分钟';
      return s
        .replace(/(\d+)\s*d\b/gi, '$1 天')
        .replace(/(\d+)\s*h\b/gi, '$1 小时')
        .replace(/(\d+)\s*m\b/gi, '$1 分钟')
        .replace(/(\d+)\s*s\b/gi, '$1 秒')
        .replace(/\s+/g, ' ')
        .trim();
    }

    function formatUpdatedAtZh(datePart, timePart) {
      if (!datePart) return '更新于 ' + timePart.trim();
      const mEnDate = datePart.trim().match(/^([A-Za-z]{3})\s+(\d{1,2})$/);
      if (mEnDate) {
        const mNum = MONTH_SHORT_MAP[mEnDate[1].toLowerCase()];
        if (mNum) {
          return '更新于 ' + mNum + '月' + mEnDate[2] + '日 ' + timePart.trim();
        }
      }
      return '更新于 ' + datePart.trim() + ' ' + timePart.trim();
    }

    const FAST_EXCL_TAGS = new Set([
      'CODE',
      'PRE',
      'KBD',
      'SAMP',
      'TEXTAREA',
      'INPUT',
      'STYLE',
      'SCRIPT',
      'NOSCRIPT',
      'SVG',
      'CANVAS'
    ]);

    const BUILTIN_SETTINGS_NAV_TESTIDS = new Set([
      'settings-nav-item-Account',
      'settings-nav-item-Permissions',
      'settings-nav-item-DoNotUseOneMoment',
      'settings-nav-item-General',
      'settings-nav-item-Appearance',
      'settings-nav-item-Browser',
      'settings-nav-item-Notifications',
      'settings-nav-item-Provide Feedback',
      'settings-nav-item-Customizations',
      'settings-nav-item-Models',
      'settings-nav-item-models',
      'settings-nav-item-Usage',
      'settings-nav-item-usage',
      'settings-nav-item-Voice',
      'settings-nav-item-Shortcuts',
      'settings-nav-item-Import',
      'settings-nav-item-Credentials',
      'settings-nav-item-App',
      'settings-nav-item-Project General',
      'settings-nav-item-Project Folders',
      'settings-nav-item-Project Agent',
      'settings-nav-item-Workspace General',
      'settings-nav-item-Workspace Folders',
      'settings-nav-item-Workspace Agent',
      'settings-nav-item-Shortcuts',
      'settings-nav-item-Jetski Chat',
      'settings-nav-item-Developer',
      'settings-nav-item-Projects',
      'settings-nav-item-Agents',
      'settings-nav-item-Environments',
      'settings-nav-item-Running',
      'settings-nav-item-Credentials',
      'settings-nav-item-AgentAccess',
      'settings-nav-item-Voice',
      'settings-nav-item-Import',
      'settings-nav-item-Conversations',
      'settings-nav-item-CLI Project'
    ]);

    const USER_WORKSPACE_SECTION_HEADINGS = new Set([
      'Workspaces',
      '工作区',
      'Projects',
      '项目管理'
    ]);

    const BUILTIN_SETTINGS_SECTION_HEADINGS = new Set([
      'Preferences',
      '偏好设置',
      'Agent',
      '智能体',
      'System',
      '系统',
      'Not in Project',
      '未关联项目',
      'Settings',
      '系统设置'
    ]);

    function isUserSettingsWorkspaceNav(el) {
      if (!el || typeof el.closest !== 'function') return false;
      const navBtn = el.closest('[data-testid^="settings-nav-item-"]');
      if (!navBtn) return false;
      // 1. 优先按 2.42.0 真实 DOM 分组标题判定（宽侧栏 uBd: div.group -> div.flex-col -> prevElementSibling h2；窄抽屉 Dzd: 同级前方 Bzd 分组头）
      // 既能在用户项目真名为 "Browser"/"Voice"/"Models" 时 100% 防误翻，又不会把未来 2.43+ 新增的官方内置设置页误判为工作区而拦截汉化。
      const itemWrap = navBtn.parentElement;
      const groupList =
        itemWrap && itemWrap !== navBtn && !itemWrap.hasAttribute('data-testid') ? itemWrap.parentElement : itemWrap;
      if (groupList && groupList.previousElementSibling) {
        const h2 =
          groupList.previousElementSibling.tagName === 'H2'
            ? groupList.previousElementSibling
            : typeof groupList.previousElementSibling.querySelector === 'function'
              ? groupList.previousElementSibling.querySelector('h2')
              : null;
        if (h2) {
          const secText = String(h2.textContent || '').trim();
          if (USER_WORKSPACE_SECTION_HEADINGS.has(secText)) return true;
          if (BUILTIN_SETTINGS_SECTION_HEADINGS.has(secText)) return false;
        }
      }
      // 窄窗抽屉 Dzd 同级扁平列表：向前查找最近一个非 nav-item 分组头
      let prev = navBtn.previousElementSibling;
      let hop = 0;
      while (prev && hop < 24) {
        hop++;
        const prevTid = prev.getAttribute && prev.getAttribute('data-testid');
        if (!prevTid || !prevTid.startsWith('settings-nav-item-')) {
          const hdrText = String(prev.textContent || '').trim();
          if (USER_WORKSPACE_SECTION_HEADINGS.has(hdrText)) return true;
          if (BUILTIN_SETTINGS_SECTION_HEADINGS.has(hdrText)) return false;
          break;
        }
        prev = prev.previousElementSibling;
      }
      // 2. 无分组头（如底部独立项或单元测试合成孤立节点）时回退内置 testid 集合
      const tid = navBtn.getAttribute('data-testid');
      return Boolean(tid && !BUILTIN_SETTINGS_NAV_TESTIDS.has(tid));
    }

    function isExcludedElement(el, batchSafeSet) {
      if (!el || el.nodeType !== 1) return true;
      if (FAST_EXCL_TAGS.has(el.tagName)) return true;
      if (isPdfSubtree(el)) return true;
      if (isUserSettingsWorkspaceNav(el)) return true;
      if (immutableTextExclCache.get(el) === true) return true;
      if (batchSafeSet && batchSafeSet.has(el)) return false;
      if (el.closest(TEXT_IMMUTABLE_EXCLUDE_SELECTOR)) {
        if (el.isConnected) immutableTextExclCache.set(el, true);
        return true;
      }
      if (DYNAMIC_TEXT_EXCLUDE_SELECTOR && el.closest(DYNAMIC_TEXT_EXCLUDE_SELECTOR)) {
        return true;
      }
      if (batchSafeSet) batchSafeSet.add(el);
      return false;
    }

    const MARKDOWN_UI_ATTR_SELECTOR =
      'button[aria-label], button[title], [role="region"][aria-label], span[aria-label^="Opens external link:"]';

    function isMarkdownChromeAttrTarget(el) {
      return !!(
        el &&
        el.nodeType === 1 &&
        el.matches &&
        el.matches(MARKDOWN_UI_ATTR_SELECTOR) &&
        el.closest('[data-markdown-root]') &&
        !el.closest('pre, code, .monaco-editor, .monaco-diff-editor, .view-lines, .xterm, .code-line .line-content, .code-line .token')
      );
    }

    function canTranslateElementAttrs(el, batchSafeSet) {
      if (!el || el.nodeType !== 1) return false;
      if (isPdfSubtree(el)) return false;
      if (isUserSettingsWorkspaceNav(el)) return false;
      if (isMarkdownChromeAttrTarget(el)) return true;
      if (isFormAttrTarget(el)) {
        if (immutableContainerExclCache.get(el) === true) return false;
        if (el.closest(CONTAINER_IMMUTABLE_EXCLUDE_SELECTOR)) {
          if (el.isConnected) immutableContainerExclCache.set(el, true);
          return false;
        }
        return FORM_ATTR_EXCLUDE_SELECTOR ? !el.closest(FORM_ATTR_EXCLUDE_SELECTOR) : true;
      }
      return !isExcludedElement(el, batchSafeSet);
    }

    function isInHeaderOrBreadcrumb(el) {
      return !!(el && el.closest && el.closest('header, [data-testid="breadcrumb-segment"]'));
    }

    const SUBAGENT_BUILTIN_LABEL_MAP = {
      subagent: '子 Agent',
      'browser subagent': '浏览器子 Agent',
      'browser task': '浏览器任务',
      'research subagent': '调研子 Agent',
      'swarm worker': '蜂群协作者'
    };

    function translateSubagentLabel(rawLabel) {
      const s = String(rawLabel || '').trim();
      if (!s) return s;
      const mapped = SUBAGENT_BUILTIN_LABEL_MAP[s.toLowerCase()];
      if (mapped) return mapped;
      if (RE_SWARM_WORKER_ROLE.test(s)) {
        return s.replace(RE_SWARM_WORKER_ROLE, (_, name, suffix) =>
          suffix ? '蜂群协作者 (' + name + ') (' + suffix + ')' : '蜂群协作者 (' + name + ')'
        );
      }
      return s;
    }

    function formatStepPlanChipZh(m) {
      let out = m[1] + ' 步';
      if (m[2]) out += ' · ' + m[2] + ' 失败';
      if (m[3]) out += ' · ' + m[3] + ' 跳过';
      if (m[4]) out += '。' + (/^hide$/i.test(m[4]) ? '隐藏计划' : '显示计划');
      return out;
    }

    function isUserEntityBreadcrumbText(el) {
      if (!el || !el.closest) return false;
      const seg = el.closest('[data-testid="breadcrumb-segment"]');
      if (!seg) return false;
      const rawAria = seg.getAttribute('data-ag-orig-aria-label') || seg.getAttribute('aria-label') || '';
      if (/^(?:Project|Conversation|项目|对话)[:：]/i.test(rawAria)) return true;
      const href = seg.getAttribute('href') || '';
      return href.startsWith('/c/') || href.startsWith('/p/');
    }

    const MENU_SCOPED_SHORT_WORDS = new Set(['file', 'zoom']);
    const CONTROL_SCOPED_SHORT_WORDS = new Set([
      'accurate',
      'always',
      'computer',
      'conflict',
      'enterprise',
      'europe',
      'find',
      'generations',
      'issues',
      'layout',
      'manage',
      'merge',
      'never',
      'notebook',
      'recent',
      'replace',
      'repo',
      'resources',
      'reviews',
      'shortcut',
      'steps',
      'trust',
      'untrust',
      'verify'
    ]);
    function isMenuScopedShortWordAllowed(word, el) {
      const core = String(word || '')
        .replace(/(?:\.{1,3}|\u2026|[:\uFF1A])+$/, '')
        .trim()
        .toLowerCase();
      const isMenuOnly = MENU_SCOPED_SHORT_WORDS.has(core);
      const isControlScoped = !isMenuOnly && CONTROL_SCOPED_SHORT_WORDS.has(core);
      if (!isMenuOnly && !isControlScoped) return true;
      if (Array.isArray(boot.i18nOverrideKeys)) {
        for (let i = 0; i < boot.i18nOverrideKeys.length; i++) {
          if (String(boot.i18nOverrideKeys[i] || '').trim().toLowerCase() === core) return true;
        }
      }
      if (IS_SWARM_PLUGIN_FRAME) return true;
      if (!el || !el.closest) return false;
      if (isMenuOnly) {
        return Boolean(
          el.closest(
            'button, [role="button"], [role="menu"], [role="menuitem"], [role="menubar"], [role="toolbar"], [data-testid^="app-logo-menu"], [data-testid^="title-menu-bar"], .segmented, header, nav'
          )
        );
      }
      return Boolean(
        el.closest(
          'button, a, [role="button"], [role="menu"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="menubar"], [role="toolbar"], [role="tab"], [role="tablist"], [role="listbox"], [role="option"], [role="dialog"], [role="alertdialog"], [role="tooltip"], [data-slot="toggle-group"], [data-testid*="settings"], [data-testid*="permission"], [data-testid*="trust"], [data-testid*="confirm"], [data-testid*="computer-"], .segmented, header, nav, aside'
        )
      );
    }

    function computeTextTranslation(raw, contextEl, textNode = null) {
      if (!raw) return null;
      const trimmed = raw.trim();
      if (!trimmed) return null;
      if (isUserEntityBreadcrumbText(contextEl)) return null;

      // 2.38.0+ 上下文与储备重置券容器作用域精准翻译（避免全局 "Conversation"->"对话操作" 语义误译，兼容 React 拆分文本节点）
      if (contextEl && typeof contextEl.closest === 'function') {
        if (contextEl.closest('[data-testid="context-usage-panel"]')) {
          if (trimmed === 'Conversation') return raw.replace(trimmed, () => '对话上下文');
          if (trimmed === 'Free') return raw.replace(trimmed, () => '剩余可用');
          if (trimmed === '% used') return raw.replace(trimmed, () => '% 已用');
          if (trimmed === 'of') return raw.replace(trimmed, () => '/');
          const mPctUsed = trimmed.match(/^(\d+(?:\.\d+)?)%\s+used$/i);
          if (mPctUsed) return raw.replace(trimmed, () => mPctUsed[1] + '% 已用');
          const mOfTok = trimmed.match(/^([0-9.]+[KM]?)\s+of\s+([0-9.]+[KM]?)\s+tokens$/i);
          if (mOfTok) return raw.replace(trimmed, () => mOfTok[1] + ' / ' + mOfTok[2] + ' tokens');
        }
        if (contextEl.closest('[data-testid="banked-resets-count"]')) {
          if (trimmed === 'available') return raw.replace(trimmed, () => '次可用');
          const mAvail = trimmed.match(/^(\d+)\s+available$/i);
          if (mAvail) return raw.replace(trimmed, () => mAvail[1] + ' 次可用');
        }
        if (contextEl.closest('[data-testid="banked-resets-section"]')) {
          const mBankLeft = trimmed.match(/^(\d+)\s+left$/i);
          if (mBankLeft) return raw.replace(trimmed, () => '剩余 ' + mBankLeft[1] + ' 次');
          const mBankExp = trimmed.match(/^(.*?)\s*\u00b7\s*Expires\s+(.+?)\s*\((\d+)d\s+left\)$/i);
          if (mBankExp) {
            return raw.replace(trimmed, () => mBankExp[1] + ' · ' + mBankExp[2] + ' 到期（剩 ' + mBankExp[3] + ' 天）');
          }
          const mBankExpOnly = trimmed.match(/^\u00b7\s*Expires\s+(.+?)\s*\((\d+)d\s+left\)$/i);
          if (mBankExpOnly) {
            return raw.replace(trimmed, () => '· ' + mBankExpOnly[1] + ' 到期（剩 ' + mBankExpOnly[2] + ' 天）');
          }
        }
        // Issue #89: 请求授权卡片与弹窗（兼容 React i3("__PERMISSION_TARGET_SLOT__") 文本 + <strong>目标</strong> + 文本 三段式节点，零 DOM 结构改动）
        const permScopeBtn = contextEl.closest('[data-testid^="inline-permission-scope-"]');
        if (permScopeBtn) {
          if (trimmed === 'Yes, allow downloads from') return '是，允许从 ';
          if (trimmed === 'Yes, always allow downloads from') return '是，始终允许从以下来源下载：';
          if (trimmed === "Yes, save rule for '") return "是，保存 '";
          if (trimmed === "Yes, and always allow '") return "是，并始终允许 '";
          if (trimmed === 'Yes, always allow' && raw.endsWith(' ')) return '是，始终允许 ';
          if (trimmed === 'Yes, allow' && raw.endsWith(' ')) return '是，在当前对话中允许 ';
          if (trimmed === 'for this run') return ' 下载（仅本次运行）';
          if (trimmed === "' globally") return "' 的全局允许规则";
          if (trimmed === 'in this conversation' || trimmed === "' in this conversation") {
            let leadText = '';
            for (let c = permScopeBtn.firstChild; c; c = c.nextSibling) {
              if (c.nodeType === 3 && c !== textNode) {
                const origLead = origTextMap.get(c)?.origRaw || c.nodeValue || '';
                if (origLead.trim()) {
                  leadText = origLead;
                  break;
                }
              }
            }
            if (!leadText) leadText = permScopeBtn.textContent || '';
            if (trimmed === 'in this conversation') {
              return /downloads from|允许从/i.test(leadText) ? ' 下载（当前对话）' : '';
            }
            return /save rule for|保存 '/i.test(leadText) ? "' 的当前对话允许规则" : "'（当前对话）";
          }
        }
        const permSurface =
          permScopeBtn ||
          contextEl.closest(
            '[data-testid="inline-permission-card"], [data-testid="declared-permissions-modal"], [data-testid="workspace-trust-modal"], [data-testid="external-link-confirm-modal"], [data-testid="plugin-grant-card"], [data-testid="computer-permissions-card"], [data-testid="computer-confirmation-card"], [role="dialog"], [role="alertdialog"]'
          );
        if (permSurface && trimmed.length <= 240) {
          const mTrustProj = trimmed.match(/^Trust folders in\s+(.+)\?$/i);
          if (mTrustProj) return raw.replace(trimmed, () => '信任 ' + mTrustProj[1].trim() + ' 中的文件夹吗？');
          const mRevPerm = trimmed.match(/^Review permissions for\s+(.+)$/i);
          if (mRevPerm) return raw.replace(trimmed, () => '审核 ' + mRevPerm[1].trim() + ' 的权限');
          const mSetUp = trimmed.match(/^Set up\s+(.+)$/i);
          if (mSetUp) return raw.replace(trimmed, () => '配置 ' + mSetUp[1].trim());
          const mAgentsBy = trimmed.match(/^Agents created by\s+(.+)$/i);
          if (mAgentsBy) return raw.replace(trimmed, () => '由 ' + mAgentsBy[1].trim() + ' 创建的 Agent');
          const mAlwaysOpen = trimmed.match(/^Always open\s+(\S+)\s+links without asking$/i);
          if (mAlwaysOpen) return raw.replace(trimmed, () => '始终直接打开 ' + mAlwaysOpen[1] + ' 链接（不再询问）');
          const mConflictAsk = trimmed.match(/^Conflicts with your configured Ask permission:\s*(.+)$/i);
          if (mConflictAsk) return raw.replace(trimmed, () => '与您配置的“每次询问”权限规则冲突：' + mConflictAsk[1].trim());
          const mReqManual = trimmed.match(/^Requires manual confirmation:\s*(.+)$/i);
          if (mReqManual) return raw.replace(trimmed, () => '需要手动确认：' + mReqManual[1].trim());
          const mWantsRun = trimmed.match(/^Wants to run:\s*(.+)$/i);
          if (mWantsRun) return raw.replace(trimmed, () => '请求运行：' + mWantsRun[1].trim());
          const mFromWf = trimmed.match(/^From workflow:\s*(.+)$/i);
          if (mFromWf) return raw.replace(trimmed, () => '来自工作流：' + mFromWf[1].trim());
          const mAlreadySaved = trimmed.match(/^Already saved in\s+(.+)$/i);
          if (mAlreadySaved) {
            const scRaw = mAlreadySaved[1].trim();
            const scZh = dictLookup(scRaw) || scRaw;
            return raw.replace(trimmed, () => '已保存在 ' + scZh);
          }
          const mSaveRuleDyn = trimmed.match(/^Save rule to always allow\s+(.+)\?$/i);
          if (mSaveRuleDyn && !dictLookup(trimmed)) {
            const actRaw = mSaveRuleDyn[1].trim();
            const actCap = actRaw ? actRaw.charAt(0).toUpperCase() + actRaw.slice(1) : '';
            const actZh = (
              dictLookup(actRaw) ||
              dictLookup(actRaw + '.') ||
              (actCap && (dictLookup(actCap) || dictLookup(actCap + '.'))) ||
              actRaw
            ).replace(/[。.]+$/, '');
            return raw.replace(trimmed, () => '保存规则以始终允许“' + actZh + '”吗？');
          }
          const mAllowDyn = trimmed.match(/^Allow\s+(?!the\s+.+\s+to\s+|this\s+plugin\s+to\s+)(.+)\?$/i);
          if (mAllowDyn && !dictLookup(trimmed)) {
            const actRaw = mAllowDyn[1].trim();
            const actCap = actRaw ? actRaw.charAt(0).toUpperCase() + actRaw.slice(1) : '';
            const actZh = (
              dictLookup(actRaw) ||
              dictLookup(actRaw + '.') ||
              (actCap && (dictLookup(actCap) || dictLookup(actCap + '.'))) ||
              actRaw
            ).replace(/[。.]+$/, '');
            return raw.replace(trimmed, () => '允许“' + actZh + '”吗？');
          }
        }
      }

      if (contextEl && typeof contextEl.closest === 'function') {
        if (contextEl.tagName === 'H2' && contextEl.closest('[data-testid="settings-sidebar"]')) {
          if (trimmed === 'System') return raw.replace(trimmed, '系统');
          if (trimmed === 'Preferences') return raw.replace(trimmed, '偏好设置');
          if (trimmed === 'Agent') return raw;
        }
        if (
          trimmed === 'Voice' &&
          (contextEl.closest('[data-testid="settings-nav-item-Voice"], [data-testid="settings-search-results"]') ||
            (contextEl.tagName === 'H1' && contextEl.closest('[role="dialog"], .settings-modal-container')))
        ) {
          return raw.replace(trimmed, '语音设置');
        }
      }

      // 1. 无原型静态词典 O(1) 精确匹配（附句尾句号自动回退；函数式 replace 防止 $&/$1 二次展开）
      const scopedShortOk = isMenuScopedShortWordAllowed(trimmed, contextEl);
      let replacement = scopedShortOk ? dictLookup(trimmed) : undefined;
      if (scopedShortOk && typeof replacement !== 'string' && trimmed.endsWith('.')) {
        const withoutDot = dictLookup(trimmed.slice(0, -1));
        if (typeof withoutDot === 'string') {
          replacement = withoutDot.endsWith('。') ? withoutDot : withoutDot + '。';
        }
      }
      if (typeof replacement === 'string') {
        if (RE_HAS_CJK.test(replacement) && RE_PURE_ALPHA.test(raw)) {
          if (
            raw.charCodeAt(0) === 32 &&
            raw.charCodeAt(raw.length - 1) !== 32 &&
            contextEl &&
            typeof contextEl.closest === 'function' &&
            contextEl.closest('[data-testid="model-selector-trigger"]')
          ) {
            return ' ' + replacement;
          }
          return replacement;
        }
        return raw.replace(trimmed, () => replacement);
      }

      if (
        trimmed.indexOf('·') !== -1 &&
        contextEl &&
        typeof contextEl.closest === 'function' &&
        contextEl.closest('[data-testid="model-selector-trigger"]')
      ) {
        const mEffCtx = trimmed.match(/^(Extra\s+High|Minimal|Low|Medium|High|Extra|XHigh|Max)(\s*·\s*.+)$/i);
        if (mEffCtx) {
          const effZh = EFFORT_MAP[mEffCtx[1].replace(/\s+/g, ' ').toLowerCase()];
          if (effZh) return raw.replace(trimmed, () => effZh + mEffCtx[2]);
        }
      }

      // 2. 快速短路：不含任何英文字母直接跳过动态正则
      if (!RE_HAS_ALPHA.test(trimmed)) return null;

      // 3. 首字符 O(1) 分流动态正则匹配
      const c0 = trimmed.charCodeAt(0);
      if (c0 === 60) {
        // 以 '<' 开头（如 '<1% left'）
        if (RE_PCT_LEFT.test(trimmed)) return raw.replace(RE_PCT_LEFT, '$1% 剩余');
      } else if (c0 >= 48 && c0 <= 57) {
        // 以数字 '0'-'9' 开头
        if (RE_PCT_LEFT.test(trimmed)) return raw.replace(RE_PCT_LEFT, '$1% 剩余');
        const mWinComb = trimmed.match(RE_WINDOW_LIMIT_COMBINED);
        if (mWinComb) {
          const u = UNIT_MAP_SHORT[mWinComb[2].toLowerCase()] || mWinComb[2];
          return raw.replace(trimmed, () => mWinComb[1] + ' ' + u + '限额，' + formatCompactDurationZh(mWinComb[3]) + '后重置');
        }
        const mWin = trimmed.match(RE_WINDOW_LIMIT);
        if (mWin) {
          const u = UNIT_MAP_SHORT[mWin[2].toLowerCase()] || mWin[2];
          return raw.replace(trimmed, () => mWin[1] + ' ' + u + '限额');
        }
        const mRel = trimmed.match(RE_REL_TIME);
        if (mRel) {
          const unit = REL_UNIT_MAP[mRel[2].toLowerCase()] || mRel[2];
          return raw.replace(trimmed, () => mRel[1] + ' ' + unit + '前');
        }
        if (RE_UPDATES_COUNT.test(trimmed)) return raw.replace(RE_UPDATES_COUNT, '$1 条进展');
        if (RE_FILES_CHANGED.test(trimmed)) return raw.replace(RE_FILES_CHANGED, '$1 个文件变更');
        if (RE_TOOLS.test(trimmed)) return raw.replace(RE_TOOLS, '$1 个工具');
        if (RE_DEMOTED.test(trimmed)) return raw.replace(RE_DEMOTED, '$1 项已降级');
        if (RE_EXCLUDED.test(trimmed)) return raw.replace(RE_EXCLUDED, '$1 项已排除');
        if (RE_TOOLS_EXCLUDED.test(trimmed)) return raw.replace(RE_TOOLS_EXCLUDED, '$1 个工具已排除');
        if (RE_ACTIVE_CONVS.test(trimmed)) return raw.replace(RE_ACTIVE_CONVS, '$1 个进行中的对话');
        if (RE_ARCHIVED_CONVS.test(trimmed)) return raw.replace(RE_ARCHIVED_CONVS, '$1 个已归档对话');
        if (RE_PINNED_COUNT.test(trimmed)) return raw.replace(RE_PINNED_COUNT, '$1 个已固定标签页');
        if (RE_MODELS_SELECTED.test(trimmed)) return raw.replace(RE_MODELS_SELECTED, '已选择 $1 个模型');
        if (RE_BROWSER_STEPS.test(trimmed)) return raw.replace(RE_BROWSER_STEPS, '$1 个浏览器步骤');
        const mStepPlan = trimmed.match(RE_STEP_PLAN_CHIP);
        if (mStepPlan) {
          return raw.replace(trimmed, () => formatStepPlanChipZh(mStepPlan));
        }
        const mRunBlk = trimmed.match(RE_ITEMS_RUNNING_BLOCKED);
        if (mRunBlk) {
          const kindRaw = (mRunBlk[2] || '').toLowerCase();
          const stateZh = mRunBlk[3].toLowerCase() === 'blocked' ? '受阻' : '运行中';
          const unitZh =
            kindRaw === 'subagents/tasks'
              ? ' 个子 Agent/任务'
              : kindRaw.startsWith('subagent')
                ? ' 个子 Agent '
                : kindRaw.startsWith('task')
                  ? ' 个任务'
                  : ' 项';
          return raw.replace(trimmed, () => mRunBlk[1] + unitZh + stateZh);
        }
        if (RE_SUBAGENTS_COUNT.test(trimmed)) return raw.replace(RE_SUBAGENTS_COUNT, '$1 个子 Agent');
        if (RE_BG_TASKS_COUNT.test(trimmed)) return raw.replace(RE_BG_TASKS_COUNT, '$1 个后台任务');
        if (RE_WAITING_ON_YOU_COUNT.test(trimmed)) return raw.replace(RE_WAITING_ON_YOU_COUNT, '$1 项等待您处理');
        const mMediaAtt = trimmed.match(RE_MEDIA_ATTACHMENTS);
        if (mMediaAtt) {
          const mediaMap = { image: '图片', audio: '音频', video: '视频' };
          const mediaZh = mediaMap[mMediaAtt[2].toLowerCase()] || mMediaAtt[2];
          return raw.replace(trimmed, () => mMediaAtt[1] + ' 个' + mediaZh + '附件');
        }
        if (RE_ATTACHMENTS_COUNT.test(trimmed)) return raw.replace(RE_ATTACHMENTS_COUNT, '$1 个附件');
        if (RE_IMAGES_COUNT.test(trimmed)) return raw.replace(RE_IMAGES_COUNT, '$1 张图片');
        if (RE_COMMENTS_COUNT.test(trimmed)) return raw.replace(RE_COMMENTS_COUNT, '$1 条评论');
        if (RE_SIDE_QUESTIONS_COUNT.test(trimmed)) return raw.replace(RE_SIDE_QUESTIONS_COUNT, '$1 个支线提问');
        if (RE_INSTALLED_COUNT.test(trimmed)) return raw.replace(RE_INSTALLED_COUNT, '已安装 $1 项');
        if (RE_ACCOUNTS_COUNT.test(trimmed)) return raw.replace(RE_ACCOUNTS_COUNT, '$1 个账号');
        if (RE_PROJECTS_COUNT.test(trimmed)) return raw.replace(RE_PROJECTS_COUNT, '$1 个项目');
        if (RE_CALLS_MB.test(trimmed)) return raw.replace(RE_CALLS_MB, '$1 次通话 · $2');
        if (RE_TASKS_DONE.test(trimmed)) return raw.replace(RE_TASKS_DONE, '已完成 $1 / $2 项任务');
        if (RE_POSTS_COUNT.test(trimmed)) return raw.replace(RE_POSTS_COUNT, '$1 条发言');
        if (RE_MEMBERS_COUNT.test(trimmed)) return raw.replace(RE_MEMBERS_COUNT, '$1 名成员');
        if (RE_MCP_FAILED_START.test(trimmed)) return raw.replace(RE_MCP_FAILED_START, '$1 个 MCP 服务器启动失败');
        if (IS_SWARM_PLUGIN_FRAME) {
          if (RE_SWARM_N_OF_M_DONE.test(trimmed)) return raw.replace(RE_SWARM_N_OF_M_DONE, '已完成 $1 / $2');
          if (RE_SWARM_N_WAITING_ON.test(trimmed)) return raw.replace(RE_SWARM_N_WAITING_ON, '$1 项等待 $2');
          if (RE_SWARM_N_STUCK.test(trimmed)) return raw.replace(RE_SWARM_N_STUCK, '$1 项受阻停滞');
          if (RE_SWARM_N_NEEDS_YOU.test(trimmed)) return raw.replace(RE_SWARM_N_NEEDS_YOU, '$1 项需要您处理');
          if (RE_SWARM_N_THREADS_OPEN.test(trimmed)) return raw.replace(RE_SWARM_N_THREADS_OPEN, '$1 个工作流进行中');
          if (RE_SWARM_N_ACTIVE.test(trimmed)) return raw.replace(RE_SWARM_N_ACTIVE, '$1 项活跃');
          if (contextEl && contextEl.closest && contextEl.closest('.o2-progt') && RE_SWARM_NUM_OF_NUM.test(trimmed)) {
            return raw.replace(RE_SWARM_NUM_OF_NUM, '$1 / $2');
          }
        }
        return null;
      }
      if (c0 === 43) {
        // 以 '+' 开头
        if (RE_PLUS_ATTACHMENTS.test(trimmed)) return raw.replace(RE_PLUS_ATTACHMENTS, '+$1 个附件');
        const mPlusMore = trimmed.match(RE_PLUS_MORE);
        if (mPlusMore) {
          return raw.replace(trimmed, () => (mPlusMore[2] ? '+' + mPlusMore[1] + ' 更多（显示全部）' : '+' + mPlusMore[1] + ' 更多'));
        }
        return null;
      }

      const firstUpper = trimmed[0].toUpperCase();
      if (IS_SWARM_PLUGIN_FRAME) {
        if (firstUpper === 'W' && RE_SWARM_WAITING_ON.test(trimmed)) {
          return raw.replace(RE_SWARM_WAITING_ON, '等待 $1');
        }
        if (firstUpper === 'L') {
          const mSeen = trimmed.match(RE_SWARM_LAST_SEEN);
          if (mSeen) {
            const u = UNIT_MAP_SHORT[mSeen[2].toLowerCase()] || mSeen[2];
            return raw.replace(trimmed, () => '上次活跃 ' + mSeen[1] + ' ' + u + '前');
          }
        }
        if (firstUpper === 'N' && RE_SWARM_NOW_FRAC.test(trimmed)) {
          return raw.replace(RE_SWARM_NOW_FRAC, '当前 · $1 / $2');
        }
        if (firstUpper === 'R') {
          const mRead = trimmed.match(RE_SWARM_READ_SEQ);
          if (mRead) {
            const updPart = mRead[2] ? ' · 更新于 ' + (computeTextTranslation(mRead[2].trim(), contextEl) || mRead[2].trim()) : '';
            return raw.replace(trimmed, () => '已读 #' + mRead[1] + updPart);
          }
        }
        if (firstUpper === 'P') {
          const mPaused = trimmed.match(RE_SWARM_PAUSED_REASON);
          if (mPaused) {
            return raw.replace(trimmed, () => '已暂停：' + (mPaused[1].toLowerCase() === 'quota' ? '配额耗尽' : '错误'));
          }
        }
        if (firstUpper === 'O') {
          const mOverDur = trimmed.match(RE_SWARM_OVER_DUR);
          if (mOverDur) {
            return raw.replace(trimmed, () => '历时 ' + formatCompactDurationZh(mOverDur[1]));
          }
          const mOvNotes = trimmed.match(RE_SWARM_OV_NOTES);
          if (mOvNotes) {
            const rRaw = mOvNotes[1] ? mOvNotes[1].trim() : '';
            const rZh = rRaw ? dictLookup(rRaw) || rRaw : '';
            return raw.replace(trimmed, () => '概览 · 来自纪要员笔记' + (rZh ? ' · ' + rZh : ''));
          }
        }
        if (firstUpper === 'C' && RE_SWARM_HIVE_COORD_DONE.test(trimmed)) {
          return raw.replace(RE_SWARM_HIVE_COORD_DONE, '协调器 · 已完成 $1 / $2');
        }
        const mHiveGrp = trimmed.match(RE_SWARM_HIVE_GROUP_TIP);
        if (mHiveGrp) {
          const stZh = dictLookup(mHiveGrp[1]) || mHiveGrp[1];
          return raw.replace(trimmed, () => stZh + ' · ' + mHiveGrp[2] + ' · ' + mHiveGrp[3]);
        }
        if (firstUpper === 'F' && contextEl && contextEl.tagName === 'OPTION' && RE_SWARM_FROM_OPT.test(trimmed)) {
          return raw.replace(RE_SWARM_FROM_OPT, '来自 $1');
        }
        if (firstUpper === 'T' && contextEl && contextEl.tagName === 'OPTION' && RE_SWARM_TO_OPT.test(trimmed)) {
          return raw.replace(RE_SWARM_TO_OPT, '发给 $1');
        }
        if (trimmed.endsWith('(you)') && RE_SWARM_YOU_SUFFIX.test(trimmed)) {
          return raw.replace(RE_SWARM_YOU_SUFFIX, '$1（您）');
        }
      }
      if (c0 === 40) {
        if (RE_PAREN_SUBAGENTS.test(trimmed)) {
          return raw.replace(RE_PAREN_SUBAGENTS, '（$1 个子 Agent）');
        }
      }
      if (
        (raw === ' subagent' || raw === 's') &&
        contextEl &&
        contextEl.closest &&
        contextEl.closest('[data-testid="subagent-node"]')
      ) {
        if (raw === ' subagent') return ' 个子 Agent';
        if (raw === 's') {
          if (textNode && textNode.previousSibling && textNode.previousSibling.nodeType === 3) {
            const prevNode = textNode.previousSibling;
            const prevOrig = (origTextMap.get(prevNode)?.origRaw || prevNode.nodeValue || '').trim();
            const prevCur = (prevNode.nodeValue || '').trim();
            if (/^subagent$/i.test(prevOrig) || /个子 Agent$/.test(prevCur)) return '';
          } else if (/\(\d+\s*(?:subagent|个子 Agent)s?\)/i.test(contextEl.textContent || '')) {
            return '';
          }
        }
      }
      if (firstUpper === 'S') {
        if (RE_SWARM_WORKER_ROLE.test(trimmed)) {
          return raw.replace(RE_SWARM_WORKER_ROLE, (_, name, suffix) =>
            suffix ? '蜂群协作者 (' + name + ') (' + suffix + ')' : '蜂群协作者 (' + name + ')'
          );
        }
        if (RE_SEE_ALL.test(trimmed)) return raw.replace(RE_SEE_ALL, '查看全部 ($1)');
        if (RE_SHOW_BREAKDOWNS.test(trimmed)) return raw.replace(RE_SHOW_BREAKDOWNS, '展开明细 ($1 项)');
        if (RE_SHOW_MORE_SUBAGENTS.test(trimmed)) return raw.replace(RE_SHOW_MORE_SUBAGENTS, '显示另外 $1 个子 Agent');
        if (RE_SHOW_EARLIER_STEPS.test(trimmed)) return raw.replace(RE_SHOW_EARLIER_STEPS, '展开前 $1 个步骤');
        if (RE_SORT_FILTER_ACTIVE.test(trimmed)) return raw.replace(RE_SORT_FILTER_ACTIVE, '排序与筛选对话（已启用 $1 项）');
        if (RE_STILL_THINKING_SEC.test(trimmed)) return raw.replace(RE_STILL_THINKING_SEC, '仍在思考（$1 秒）');
        if (RE_SIDE_QUESTION_TITLE.test(trimmed)) return raw.replace(RE_SIDE_QUESTION_TITLE, (_, q) => '支线提问：' + q);
        if (RE_SEARCH_GOOGLE.test(trimmed)) return raw.replace(RE_SEARCH_GOOGLE, (_, q) => '使用 Google 搜索“' + q + '”');
        if (!isInHeaderOrBreadcrumb(contextEl)) {
          const mSearch = trimmed.match(RE_EPHEMERAL_ACTIVE);
          if (mSearch) {
            const noun = EPHEMERAL_NOUN_MAP[mSearch[2].toLowerCase()];
            const out = noun ? joinZhVerbNoun(EPHEMERAL_VERB_MAP[mSearch[1]], noun) : EPHEMERAL_VERB_MAP[mSearch[1]] + ' ' + mSearch[2];
            return raw.replace(trimmed, () => out);
          }
        }
      } else if (firstUpper === 'P') {
        if (RE_PERM_DELETE.test(trimmed)) {
          return raw.replace(RE_PERM_DELETE, (_, target, cnt) => '永久删除 ' + target + ' 及 ' + cnt + ' 个进行中的对话。');
        }
        const mPermAction = trimmed.match(/^Permission:\s*([a-z0-9_.-]+)$/i);
        if (mPermAction) {
          const actMap = {
            read_file: '读取文件',
            write_file: '写入文件',
            command: '运行命令',
            unsandboxed: '沙盒外运行命令',
            mcp: '调用 MCP 工具',
            read_url: '读取网页',
            execute_url: '操作网页',
            download_url: '下载文件',
            escalate_admin: '管理员提权',
            custom: '自定义操作'
          };
          const actKey = mPermAction[1].toLowerCase();
          return raw.replace(trimmed, () => '权限请求：' + (actMap[actKey] || mPermAction[1]));
        }
      } else if (firstUpper === 'W' || firstUpper === 'M') {
        if (firstUpper === 'M') {
          const mManagedBy = trimmed.match(/^Managed by the\s+(.+?)\s+(plugin|automation)\.?$/i);
          if (mManagedBy) {
            const kindZh = mManagedBy[2].toLowerCase() === 'plugin' ? '插件' : '自动化任务';
            const dot = trimmed.endsWith('.') ? '。' : '';
            return raw.replace(trimmed, () => '由 ' + mManagedBy[1].trim() + ' ' + kindZh + '托管' + dot);
          }
          if (
            trimmed.startsWith('Message ') &&
            contextEl &&
            contextEl.closest &&
            contextEl.closest('[data-testid="subagent-tab-conversation"], [data-side-panel-composer]')
          ) {
            const mMsgSub = trimmed.match(/^Message\s+(.+)$/);
            if (mMsgSub) {
              return raw.replace(trimmed, () => '向 ' + translateSubagentLabel(mMsgSub[1].trim()) + ' 发送消息');
            }
          }
        }
        if (firstUpper === 'W') {
          const mWaitApprove = trimmed.match(
            /^Waiting for approval to\s+(read|write|run \(unsandboxed\)|run|use|download from|grant administrator access for|access)(?::\s*(.+))?$/i
          );
          if (mWaitApprove) {
            const verbMap = {
              read: '读取',
              write: '写入',
              run: '运行',
              'run (unsandboxed)': '在沙盒外运行',
              use: '使用',
              'download from': '从以下来源下载',
              'grant administrator access for': '授予管理员权限',
              access: '访问'
            };
            const vZh = verbMap[mWaitApprove[1].toLowerCase()] || mWaitApprove[1];
            const tail = mWaitApprove[2] ? '：' + mWaitApprove[2].trim() : '';
            return raw.replace(trimmed, () => '等待批准' + vZh + tail);
          }
        }
        const mNamed = trimmed.match(RE_NAMED_LIMIT_RESETS);
        if (mNamed) {
          const pZh = NAMED_PERIOD_MAP[mNamed[1].toLowerCase()] || mNamed[1];
          return raw.replace(trimmed, () => pZh + '限额，' + formatCompactDurationZh(mNamed[2]) + '后重置');
        }
        if (firstUpper === 'W') {
          if (RE_WORKED_FOR_UPDATES.test(trimmed)) {
            return raw.replace(RE_WORKED_FOR_UPDATES, (_, dur, cnt) => '已工作 ' + dur.trim() + ' · ' + cnt + ' 条进展');
          }
          if (RE_WORKED_FOR.test(trimmed)) return raw.replace(RE_WORKED_FOR, '已工作 $1');
          if (RE_WAITING_CMD_SEC.test(trimmed)) {
            return raw.replace(RE_WAITING_CMD_SEC, '正在等待命令完成（最多 $1 秒）');
          }
          const mWel = trimmed.match(RE_HOME_WELCOME_NAME);
          if (mWel) {
            return raw.replace(trimmed, () => '欢迎回来，' + mWel[1].trim() + '。我们从哪里继续？');
          }
          const mWorkLocal = trimmed.match(RE_WORK_LOCALLY_ON);
          if (mWorkLocal) {
            return raw.replace(trimmed, () => '在本地 ' + mWorkLocal[1].trim() + ' 中工作');
          }
          const mWorkFrom = trimmed.match(RE_WORKTREE_FROM);
          if (mWorkFrom) {
            return raw.replace(
              trimmed,
              () =>
                mWorkFrom[2]
                  ? '从 ' + mWorkFrom[1].trim() + ' 创建 Worktree，并复用 ' + mWorkFrom[2].trim()
                  : '从 ' + mWorkFrom[1].trim() + ' 创建 Worktree'
            );
          }
          const mWorkIn = trimmed.match(RE_WORK_IN_TARGET);
          if (mWorkIn) {
            return raw.replace(trimmed, () => '在 ' + mWorkIn[1].trim() + ' 中工作');
          }
        } else if (RE_MARKED_READ.test(trimmed)) {
          return raw.replace(RE_MARKED_READ, '已将 $1 个对话标为已读');
        }
      } else if (firstUpper === 'T') {
        if (
          trimmed.startsWith('Topic:') &&
          contextEl &&
          contextEl.closest &&
          contextEl.closest('[data-testid="side-question-tab-composer"]')
        ) {
          const mTopic = trimmed.match(/^Topic:\s+(.+)$/);
          if (mTopic) {
            return raw.replace(trimmed, () => '主题：' + mTopic[1]);
          }
        }
        const mTodayTime = trimmed.match(RE_TODAY_YESTERDAY_TIME);
        if (mTodayTime) {
          return raw.replace(trimmed, () => '今天 ' + mTodayTime[2]);
        }
        if (RE_THOUGHT_FOR.test(trimmed)) return raw.replace(RE_THOUGHT_FOR, '已思考 $1');
        if (RE_THINKING_FOR.test(trimmed)) return raw.replace(RE_THINKING_FOR, '已思考 $1');
        if (RE_DELETE_RECORDINGS_CONFIRM.test(trimmed)) {
          return raw.replace(
            RE_DELETE_RECORDINGS_CONFIRM,
            '这将从您的设备中删除 $1 条通话录音（$2），此操作无法撤销。'
          );
        }
      } else if (firstUpper === 'E' || firstUpper === 'R' || firstUpper === 'L') {
        if (firstUpper === 'E') {
          const mExitOnly = trimmed.match(RE_EXITED_CODE_ONLY);
          if (mExitOnly) {
            return raw.replace(trimmed, () => '已退出，退出码 ' + mExitOnly[1] + (mExitOnly[2] ? '。' : ''));
          }
        }
        if (firstUpper === 'R') {
          const mReqPerm = trimmed.match(
            /^Requesting permission to\s+(read|write|run \(unsandboxed\)|run|use|download from|grant administrator access for|access)(?:\s+(.+))?$/i
          );
          if (mReqPerm) {
            const reqVerbMap = {
              read: '读取',
              write: '写入',
              run: '运行',
              'run (unsandboxed)': '在沙盒外运行',
              use: '使用',
              'download from': '从以下位置下载：',
              'grant administrator access for': '授予管理员权限：',
              access: '访问'
            };
            const vZh = reqVerbMap[mReqPerm[1].toLowerCase()] || mReqPerm[1];
            const tgt = mReqPerm[2] ? mReqPerm[2].trim() : '';
            const joiner = vZh.endsWith('：') || !tgt ? '' : ' ';
            return raw.replace(trimmed, () => '正在请求权限以' + vZh + joiner + tgt);
          }
          if (RE_RESUME_COMMENT_DRAFTS.test(trimmed)) {
            return raw.replace(RE_RESUME_COMMENT_DRAFTS, '恢复 $1 条评论草稿');
          }
          const mResets = trimmed.match(RE_RESETS_IN);
          if (mResets) {
            return raw.replace(trimmed, () => formatCompactDurationZh(mResets[1]) + '后重置');
          }
          const mRevoke = trimmed.match(RE_REVOKE_COLON);
          if (mRevoke) {
            return raw.replace(trimmed, () => (mRevoke[1] ? '全部撤销：' : '撤销：') + mRevoke[2].trim());
          }
          const mResQuoted = trimmed.match(RE_RESOLVED_QUOTED);
          if (mResQuoted) {
            return raw.replace(trimmed, () => '已标为已处理“' + mResQuoted[1].trim() + '”');
          }
        }
        if (RE_EPHEMERAL_SUMMARY.test(trimmed)) {
          const translatedSummary = trimmed
            .split(/,\s*/)
            .map((part) => translateEphemeralClause(part))
            .join('、');
          return raw.replace(trimmed, () => translatedSummary);
        }
        const inHdr = isInHeaderOrBreadcrumb(contextEl);
        if (!inHdr) {
          const mActive = trimmed.match(RE_EPHEMERAL_ACTIVE);
          if (mActive) {
            const noun = EPHEMERAL_NOUN_MAP[mActive[2].toLowerCase()];
            const out = noun ? joinZhVerbNoun(EPHEMERAL_VERB_MAP[mActive[1]], noun) : EPHEMERAL_VERB_MAP[mActive[1]] + ' ' + mActive[2];
            return raw.replace(trimmed, () => out);
          }
        }
        if (firstUpper === 'R') {
          if (RE_RUNNING_FOR.test(trimmed)) {
            return raw.replace(RE_RUNNING_FOR, '已运行 $1');
          }
          if (!inHdr && RE_RUNNING_CMD.test(trimmed)) {
            return raw.replace(RE_RUNNING_CMD, (_, cmd) => '正在运行 ' + cmd);
          }
        }
      } else if (firstUpper === 'D') {
        const mNamedD = trimmed.match(RE_NAMED_LIMIT_RESETS);
        if (mNamedD) {
          const pZh = NAMED_PERIOD_MAP[mNamedD[1].toLowerCase()] || mNamedD[1];
          return raw.replace(trimmed, () => pZh + '限额，' + formatCompactDurationZh(mNamedD[2]) + '后重置');
        }
        if (RE_DELETED_RECORDINGS.test(trimmed)) {
          return raw.replace(RE_DELETED_RECORDINGS, '已删除 $1 条录音 ($2)');
        }
        const mDismiss = trimmed.match(RE_DISMISS_COLON);
        if (mDismiss) {
          return raw.replace(trimmed, () => (mDismiss[1] ? '已忽略：' : '忽略：') + mDismiss[2].trim());
        }
      } else if (firstUpper === 'U') {
        if (RE_USING_BROWSER_SEC.test(trimmed)) {
          return raw.replace(RE_USING_BROWSER_SEC, '正在操作浏览器 ($1s)');
        }
        if (RE_UP_NEXT_COUNT.test(trimmed)) {
          return raw.replace(RE_UP_NEXT_COUNT, '接下来 · $1');
        }
        const mLocalClone = trimmed.match(RE_USES_LOCAL_CLONE);
        if (mLocalClone) {
          return raw.replace(trimmed, () => '使用本地克隆：' + mLocalClone[1].trim());
        }
        const mUpd = trimmed.match(RE_UPDATED_AT);
        if (mUpd) {
          return raw.replace(trimmed, () => formatUpdatedAtZh(mUpd[1], mUpd[2]));
        }
      } else if (firstUpper === 'V') {
        if (RE_VIEW_SIDE_QUESTIONS.test(trimmed)) {
          return raw.replace(RE_VIEW_SIDE_QUESTIONS, '查看 $1 个支线提问');
        }
        const mVer = trimmed.match(RE_ARIA_VERSION);
        if (mVer) {
          return raw.replace(trimmed, () => '版本 ' + mVer[1].trim());
        }
      } else if (firstUpper === 'Z') {
        if (RE_ZIPPING_FOLDER.test(trimmed)) {
          return raw.replace(RE_ZIPPING_FOLDER, (_, folder) => '正在打包 ' + folder + '…');
        }
      } else if (firstUpper === 'N') {
        if (trimmed === 'New' || trimmed === 'NEW') {
          const btn = contextEl && contextEl.closest && contextEl.closest('button');
          const isActionBtn = !!(
            btn &&
            !btn.hasAttribute('data-model-label') &&
            !(contextEl && contextEl.closest && contextEl.closest('[data-testid*="model-selector"]')) &&
            (btn.textContent || '').replace(/\badd\b|\+/gi, '').trim() === trimmed
          );
          return raw.replace(trimmed, () => (isActionBtn ? '新建' : '新'));
        }
      } else if (firstUpper === 'O') {
        if (RE_ORCHESTRATOR_MODEL.test(trimmed)) {
          return raw.replace(RE_ORCHESTRATOR_MODEL, '编排器 ($1)');
        }
        const mOpenSub = trimmed.match(RE_OPEN_SUBAGENT);
        if (mOpenSub) {
          const innerZh = translateSubagentLabel(mOpenSub[1]);
          return raw.replace(trimmed, () => '打开子 Agent：' + innerZh);
        }
        if (
          contextEl &&
          contextEl.closest &&
          contextEl.closest('[data-testid="subagent-permission-source"]') &&
          /^Open\s+(.+)$/i.test(trimmed)
        ) {
          const inner = trimmed.replace(/^Open\s+/i, '').trim();
          const innerZh = translateSubagentLabel(inner);
          return raw.replace(trimmed, () => '打开 ' + innerZh);
        }
      } else if (firstUpper === 'I') {
        const mInvSub = trimmed.match(RE_INVOKED_SUBAGENT);
        if (mInvSub) {
          const innerZh = translateSubagentLabel(mInvSub[1]);
          return raw.replace(trimmed, () => '已调用子 Agent：' + innerZh);
        }
      } else if (firstUpper === 'B') {
        const mBrTask = trimmed.match(RE_BROWSER_TASK);
        if (mBrTask) {
          return raw.replace(trimmed, () => '浏览器任务：' + mBrTask[1].trim());
        }
      } else if (firstUpper === 'C') {
        if (
          trimmed === 'Comment' &&
          contextEl &&
          contextEl.closest &&
          contextEl.closest(
            'button, [role="button"], [role="menuitem"], .agy-selection-pill, .selection-popup, .inline-pill:not([data-uri^="file:"]):not([data-uri^="vscode-"])'
          )
        ) {
          return raw.replace(trimmed, () => '评论');
        }
        if (
          contextEl &&
          contextEl.closest &&
          contextEl.closest('[data-testid="ssh-machine-switcher-status"]') &&
          RE_CONNECTED_TO_HOST.test(trimmed)
        ) {
          return raw.replace(RE_CONNECTED_TO_HOST, '已连接到 $1');
        }
      } else if (firstUpper === 'Q') {
        if (
          trimmed === 'Quote' &&
          contextEl &&
          contextEl.closest &&
          contextEl.closest(
            'button, [role="button"], [role="menuitem"], .agy-selection-pill, .selection-popup, .inline-pill:not([data-uri^="file:"]):not([data-uri^="vscode-"])'
          )
        ) {
          return raw.replace(trimmed, () => '引用');
        }
      } else if (firstUpper === 'Y') {
        const mYestTime = trimmed.match(RE_TODAY_YESTERDAY_TIME);
        if (mYestTime) {
          return raw.replace(trimmed, () => '昨天 ' + mYestTime[2]);
        }
        const mYourPlan = trimmed.match(RE_YOUR_PLAN);
        if (mYourPlan) {
          return raw.replace(trimmed, () => '当前套餐：' + mYourPlan[1].trim());
        }
        const mUsed = trimmed.match(RE_USED_LIMIT);
        if (mUsed) {
          const degreeMap = { some: '部分', all: '全部', most: '大部分' };
          const typeMap = { weekly: '每周', '5-hour': '5 小时', 'five-hour': '5 小时', daily: '每日' };
          const degree = degreeMap[mUsed[1].toLowerCase()] || mUsed[1];
          const type = typeMap[mUsed[2].toLowerCase()] || mUsed[2];
          const timeStr = mUsed[3]
            .replace(/\.$/, '')
            .replace(/less than a minute/gi, '不到 1 分钟')
            .replace(/(\d+)\s*(?:days?|d)\b/gi, '$1 天')
            .replace(/(\d+)\s*(?:hours?|hrs?|h)\b/gi, '$1 小时')
            .replace(/(\d+)\s*(?:minutes?|mins?|m)\b/gi, '$1 分钟')
            .replace(/(\d+)\s*(?:seconds?|secs?|s)\b/gi, '$1 秒')
            .replace(/,\s*/g, ' ')
            .trim();
          return '您已消耗' + degree + type + '额度，将在 ' + timeStr + ' 后完全重置。';
        }
        const mNotUsed = trimmed.match(RE_NOT_USED_LIMIT);
        if (mNotUsed) {
          const typeMap = { weekly: '每周', '5-hour': '5 小时', 'five-hour': '5 小时', daily: '每日' };
          const type = typeMap[mNotUsed[1].toLowerCase()] || mNotUsed[1];
          return '您尚未消耗任何' + type + '额度。';
        }
        if (RE_QUOTA_RESET_SWITCH.test(trimmed)) {
          return raw.replace(
            RE_QUOTA_RESET_SWITCH,
            (_, m, dt) =>
              '您的 ' +
              (dictLookup(m.trim()) || computeTextTranslation(m.trim(), contextEl) || m.trim()) +
              ' 配额将于 ' +
              dt +
              ' 重置，请切换至其他可用模型以继续。'
          );
        }
        if (RE_QUOTA_REACHED_SWITCH.test(trimmed)) {
          return raw.replace(
            RE_QUOTA_REACHED_SWITCH,
            (_, m) =>
              '您的 ' +
              (dictLookup(m.trim()) || computeTextTranslation(m.trim(), contextEl) || m.trim()) +
              ' 配额已用尽，请切换至其他可用模型以继续。'
          );
        }
        const mNeedCred = trimmed.match(RE_NEED_CREDITS_MODEL);
        if (mNeedCred) {
          const amtPart = mNeedCred[1] ? '至少 ' + mNeedCred[1] + ' 点' : '更多';
          const modName =
            mNeedCred[2].trim() === 'this model'
              ? '该模型'
              : dictLookup(mNeedCred[2].trim()) || computeTextTranslation(mNeedCred[2].trim(), contextEl) || mNeedCred[2].trim();
          let out = '发送消息需要' + amtPart + ' AI 点数。若需立即继续使用 ' + modName + '，请购买更多 AI 点数。';
          if (mNeedCred[3]) out += ' 您套餐的基础配额将于 ' + mNeedCred[3] + ' 刷新。';
          if (/enable AI Credit overages/i.test(trimmed)) out += ' 若需立即继续使用该模型，请开启 AI 点数超额使用。';
          return out;
        }
        if (RE_BASELINE_QUOTA_REFRESH.test(trimmed)) {
          return raw.replace(RE_BASELINE_QUOTA_REFRESH, '您套餐的基础配额将于 $1 刷新。');
        }
      } else if (firstUpper === 'H') {
        const mHey = trimmed.match(RE_HOME_HEY_NAME);
        if (mHey) {
          return raw.replace(trimmed, () => '嗨，' + mHey[1].trim() + '，今天想做点什么？');
        }
      } else if (firstUpper === 'G') {
        const mGood = trimmed.match(RE_HOME_GOOD_SEE_NAME);
        if (mGood) {
          return raw.replace(trimmed, () => '很高兴见到你，' + mGood[1].trim() + '。接下来做什么？');
        }
      } else if (firstUpper === 'A') {
        const mAvailCred = trimmed.match(RE_AVAILABLE_AI_CREDITS);
        if (mAvailCred) {
          return raw.replace(trimmed, () => '可用 AI 点数：' + mAvailCred[1].trim());
        }
        if (trimmed.length <= 230) {
          const mAllowPlug = trimmed.match(RE_ALLOW_PLUGIN_TO);
          if (mAllowPlug) {
            const subjRaw = mAllowPlug[1].trim();
            const permRaw = mAllowPlug[2].trim();
            const permCap = permRaw ? permRaw.charAt(0).toUpperCase() + permRaw.slice(1) : '';
            const permZh =
              dictLookup(permRaw) ||
              dictLookup(permRaw + '.') ||
              (permCap && (dictLookup(permCap) || dictLookup(permCap + '.')));
            const subjZh =
              subjRaw === 'this plugin'
                ? '此插件'
                : subjRaw.replace(/^the\s+/i, '').replace(/\s+plugin$/i, '').trim() + ' 插件';
            if (permZh) {
              const cleanPermZh = permZh.replace(/[。.]+$/, '');
              return raw.replace(trimmed, () => '允许' + (subjZh === '此插件' ? '' : ' ') + subjZh + ' 获取“' + cleanPermZh + '”权限吗？');
            }
            if (permRaw) {
              return raw.replace(trimmed, () => '允许' + (subjZh === '此插件' ? '' : ' ') + subjZh + ' 执行“' + permRaw.replace(/[。.]+$/, '') + '”吗？');
            }
          }
        }
        const mAutoFig = trimmed.match(RE_AUTO_FIG_WORKSPACE);
        if (mAutoFig) {
          return raw.replace(
            trimmed,
            () =>
              '对话开始时自动新建 ' +
              mAutoFig[1] +
              ' 工作区' +
              (mAutoFig[2] ? '，从 ' + mAutoFig[2].trim() + ' 创建 Worktree' : '') +
              (mAutoFig[3] ? '，并复用 ' + mAutoFig[3].trim() : '')
          );
        }
      }

      // 跨首字母动态模型提示与限额规则（长度与特征子串前置门控，防止长文本回溯与普通英语短语误伤）
      if (trimmed.length < 220 && trimmed.includes('offload routine steps')) {
        const mOffload = trimmed.match(RE_MODEL_OFFLOAD_DESC);
        if (mOffload) {
          return raw.replace(
            trimmed,
            () =>
              '可将常规步骤分流至 ' +
              mOffload[2] +
              ' 执行的 ' +
              mOffload[1] +
              ' 编排模型。保持 ' +
              mOffload[3] +
              ' 同等质量，消耗更少 Token。'
          );
        }
      }
      if (trimmed.length < 160 && trimmed.includes('removed from Antigravity')) {
        const mRemoved = trimmed.match(RE_MODEL_REMOVED_ON);
        if (mRemoved) {
          return raw.replace(
            trimmed,
            () => mRemoved[1].trim() + ' 将于 ' + formatEnglishDateZh(mRemoved[2]) + '从 Antigravity 下线。'
          );
        }
      }
      if (trimmed.length < 160 && firstUpper === 'T' && trimmed.includes('precursor to ')) {
        const mPrecursor = trimmed.match(RE_PRECURSOR_MODEL_SPEED);
        if (mPrecursor) {
          return raw.replace(trimmed, () => mPrecursor[1].trim() + ' 的前代高速高效模型');
        }
      }
      if (trimmed.length < 160 && firstUpper === 'U' && trimmed.includes('for better quality with lower quota usage')) {
        const mUseBetter = trimmed.match(RE_USE_MODEL_FOR_BETTER);
        if (mUseBetter) {
          return raw.replace(
            trimmed,
            () => '建议改用 ' + mUseBetter[1].trim() + '，效果更好且配额消耗更低。'
          );
        }
      }
      if (trimmed.length < 200 && trimmed.includes('Leaving on ')) {
        const mLeaving = trimmed.match(/^(.+?)\.\s+Leaving on\s+([A-Za-z]+\s+\d{1,2}(?:,\s*\d{4})?)\.?$/);
        if (mLeaving && !mLeaving[1].includes('Leaving on ')) {
          const headRaw = mLeaving[1].trim();
          const headZh =
            dictLookup(headRaw) ||
            dictLookup(headRaw + '.') ||
            computeTextTranslation(headRaw + '.', contextEl);
          if (headZh) {
            return raw.replace(
              trimmed,
              () => headZh.replace(/[。.]$/, '') + '，将于 ' + formatEnglishDateZh(mLeaving[2]).trim() + '下线。'
            );
          }
        }
      }
      if (trimmed.length < 80 && (firstUpper === 'G' || firstUpper === 'C' || firstUpper === 'O')) {
        const mPeriodLim = trimmed.match(RE_MODEL_PERIOD_LIMIT);
        if (mPeriodLim) {
          const pZh = NAMED_PERIOD_MAP[mPeriodLim[2].toLowerCase()] || mPeriodLim[2];
          return raw.replace(trimmed, () => mPeriodLim[1].trim() + ' ' + pZh + '限额');
        }
        const mModEff = trimmed.match(RE_MODEL_EFFORT_LABEL);
        if (mModEff) {
          if (mModEff[2]) {
            const effZh = EFFORT_MAP[mModEff[2].replace(/\s+/g, ' ').toLowerCase()] || mModEff[2];
            return raw.replace(trimmed, () => mModEff[1].trim() + ' (' + effZh + ')');
          }
          if (
            mModEff[3] &&
            (!contextEl ||
              (contextEl.closest &&
                contextEl.closest(
                  '[data-testid*="model-selector"], [data-testid*="orchestrator"], [role="menu"], [role="listbox"], [role="option"], [role="menuitem"], [role="menuitemradio"], [role="dialog"], button'
                )))
          ) {
            const effZh = EFFORT_MAP[mModEff[3].replace(/\s+/g, ' ').toLowerCase()] || mModEff[3];
            return raw.replace(trimmed, () => mModEff[1].trim() + ' · ' + effZh);
          }
        }
      }
      if (trimmed.length < 240 && trimmed.includes('Exited with code')) {
        const mSumExit = trimmed.match(RE_SUMMARY_EXITED_CODE);
        if (mSumExit) {
          return raw.replace(trimmed, () => mSumExit[1].trim() + ' · 退出码 ' + mSumExit[2]);
        }
      }
      if (trimmed.length <= 160 && trimmed.endsWith('\u2014 restore split view')) {
        const prefixRaw = trimmed.slice(0, -'\u2014 restore split view'.length).trim();
        if (prefixRaw) {
          const prefixZh = dictLookup(prefixRaw) || computeTextTranslation(prefixRaw, contextEl) || prefixRaw;
          return raw.replace(trimmed, () => prefixZh + ' — 恢复分屏视图');
        }
      }
      if (trimmed.length <= 140 && trimmed.startsWith('No settings match ')) {
        const mNoSet = trimmed.match(/^No settings match\s+[\u201c"]([^\r\n\u201d"]{1,100})[\u201d"]$/i);
        if (mNoSet) {
          return raw.replace(trimmed, () => '未找到匹配“' + mNoSet[1] + '”的设置项');
        }
      }
      if (trimmed.length < 48 && firstUpper === 'H') {
        const mHideNonAdmin = trimmed.match(/^Hide non-admin\s*\((\d+)\)$/i);
        if (mHideNonAdmin) {
          return raw.replace(trimmed, () => '隐藏非管理员项 (' + mHideNonAdmin[1] + ')');
        }
      }
      if (
        raw.startsWith(' ') &&
        trimmed.length <= 12 &&
        contextEl &&
        contextEl.closest &&
        contextEl.closest('[data-testid="aux-pane-floating-composer-comment-badge"], [data-testid="aux-pane-floating-composer-attachment-badge"]')
      ) {
        if (trimmed === 'Comment' || trimmed === 'Comments') {
          return raw.replace(trimmed, '条评论');
        }
        if (trimmed === 'Attached') {
          return raw.replace(trimmed, '个附件');
        }
      }

      if (trimmed.length < 64) {
        if (RE_KEY_QUEUES_AFTER.test(trimmed)) {
          return raw.replace(RE_KEY_QUEUES_AFTER, '$1 当前轮次结束后排队发送');
        }
        if (RE_KEY_SENDS_IMMEDIATELY.test(trimmed)) {
          return raw.replace(RE_KEY_SENDS_IMMEDIATELY, '$1 立即发送');
        }
        if (RE_KEY_EMPTY_NEXT_QUEUE.test(trimmed)) {
          return raw.replace(RE_KEY_EMPTY_NEXT_QUEUE, '$1 输入为空时发送队列下一条');
        }
      }

      return null;
    }

    function translateTextNode(node) {
      const currentVal = node.nodeValue;
      if (!currentVal) return;

      const activeVer = typeof getActiveI18nRenderVer === 'function' ? getActiveI18nRenderVer() : PATCH_VERSION;
      const rec = origTextMap.get(node);
      if (rec && rec.lastVal === currentVal && rec.ver === activeVer) {
        return;
      }
      const origRaw = rec && rec.lastVal === currentVal ? rec.origRaw : currentVal;

      const nextVal = computeTextTranslation(origRaw, node.parentElement, node);
      const parentEl = node.parentElement;
      const isOrchTranslated = Boolean(
        nextVal !== null && /^Orchestrator(?:\s*\([^)]+\))?$/i.test(origRaw.trim())
      );
      if (nextVal !== null) {
        origTextMap.set(node, { origRaw, lastVal: nextVal, ver: activeVer });
        if (node.nodeValue !== nextVal) {
          node.nodeValue = nextVal;
        }
      } else if (rec && rec.lastVal === currentVal) {
        node.nodeValue = origRaw;
        origTextMap.delete(node);
      }
      if (parentEl && parentEl.setAttribute && parentEl.removeAttribute) {
        if (isOrchTranslated) {
          const trimmedNext = nextVal.trim();
          const changedMark =
            parentEl.getAttribute('data-ag-model-key') !== 'orchestrator' ||
            parentEl.getAttribute('data-ag-model-key-val') !== trimmedNext;
          parentEl.setAttribute('data-ag-model-key', 'orchestrator');
          parentEl.setAttribute('data-ag-model-key-val', trimmedNext);
          if (changedMark && typeof window.__ag_sync_orchestrator_icons === 'function') {
            try {
              window.__ag_sync_orchestrator_icons();
            } catch (e) {}
          }
        } else if (parentEl.hasAttribute && parentEl.hasAttribute('data-ag-model-key')) {
          parentEl.removeAttribute('data-ag-model-key');
          parentEl.removeAttribute('data-ag-model-key-val');
        }
      }
    }

    function translateSingleAttr(el, attrName, origDataAttr, customResolver) {
      const verProp = '__ag_attr_ver_' + attrName;
      const lastDataAttr = origDataAttr + '-last';
      const cur = el.getAttribute(attrName);
      if (!cur) {
        if (el.hasAttribute(origDataAttr)) el.removeAttribute(origDataAttr);
        if (el.hasAttribute(lastDataAttr)) el.removeAttribute(lastDataAttr);
        delete el[verProp];
        return;
      }
      const activeAttrVer = typeof getActiveI18nRenderVer === 'function' ? getActiveI18nRenderVer() : PATCH_VERSION;
      const savedOrig = el.getAttribute(origDataAttr);
      const savedLast = el.getAttribute(lastDataAttr);
      if (savedOrig !== null && savedLast === cur && el[verProp] === activeAttrVer) {
        return;
      }
      const origVal = savedOrig !== null && savedLast === cur ? savedOrig : cur;
      const trimmed = origVal.trim();
      const shouldSkipAttr = attrName === 'aria-label' && SKIP_ARIA_LABEL_VALUES.has(trimmed);
      const nextVal = shouldSkipAttr
        ? null
        : customResolver
        ? customResolver(trimmed, el)
        : isMenuScopedShortWordAllowed(trimmed, el) && typeof dictLookup(trimmed) === 'string'
        ? dictLookup(trimmed)
        : null;
      if (typeof nextVal === 'string') {
        if (savedOrig !== origVal) el.setAttribute(origDataAttr, origVal);
        if (savedLast !== nextVal) el.setAttribute(lastDataAttr, nextVal);
        el[verProp] = activeAttrVer;
        if (cur !== nextVal) {
          el.setAttribute(attrName, nextVal);
        }
      } else {
        if (savedOrig !== null && savedLast === cur) {
          el.setAttribute(attrName, savedOrig);
        }
        if (savedOrig !== null) el.removeAttribute(origDataAttr);
        if (savedLast !== null) el.removeAttribute(lastDataAttr);
        el[verProp] = PATCH_VERSION;
      }
    }

    function resolveAttrTranslation(atrim, el) {
      const directHit = isMenuScopedShortWordAllowed(atrim, el) ? dictLookup(atrim) : undefined;
      if (typeof directHit === 'string') return directHit;
      if (atrim.length < 160 && /^More options for\s+/i.test(atrim)) {
        const mMoreFor = atrim.match(/^More options for\s+(.+)$/i);
        if (mMoreFor) {
          const itemRaw = mMoreFor[1].trim();
          const itemZh = dictLookup(itemRaw) || itemRaw;
          return itemZh + ' 的更多选项';
        }
      }
      if (atrim.length < 160 && /^Open Subagent:\s*/i.test(atrim)) {
        const mOpenSubAttr = atrim.match(/^Open Subagent:\s*(.+)$/i);
        if (mOpenSubAttr) {
          return '打开子 Agent：' + translateSubagentLabel(mOpenSubAttr[1].trim());
        }
      }
      if (
        atrim.length < 160 &&
        atrim.startsWith('Message ') &&
        el &&
        el.closest &&
        el.closest('[data-testid="subagent-tab-conversation"], [data-side-panel-composer]')
      ) {
        const mMsgAttr = atrim.match(/^Message\s+(.+)$/);
        if (mMsgAttr) {
          return '向 ' + translateSubagentLabel(mMsgAttr[1].trim()) + ' 发送消息';
        }
      }
      if (atrim.length < 160 && /\u2014\s*restore split view$/i.test(atrim)) {
        const mRestoreSplit = atrim.match(/^(.+?)\s*\u2014\s*restore split view$/i);
        if (mRestoreSplit) {
          const lblRaw = mRestoreSplit[1].trim();
          const lblZh = dictLookup(lblRaw) || computeTextTranslation(lblRaw, el) || lblRaw;
          return lblZh + ' — 恢复分屏视图';
        }
      }
      if (atrim.startsWith('Context window ')) {
        const mCtxCompact = atrim.match(/^Context window about (\d+)% full, compacted since the last response$/i);
        if (mCtxCompact) return '上下文窗口已用约 ' + mCtxCompact[1] + '%（自上次回复后已压缩）';
        const mCtxFull = atrim.match(/^Context window (\d+)% full$/i);
        if (mCtxFull) return '上下文窗口已用 ' + mCtxFull[1] + '%';
      }
      if (atrim.endsWith('of the context window used')) {
        const mCtxBar = atrim.match(/^(\d+)% of the context window used$/i);
        if (mCtxBar) return '上下文窗口已使用 ' + mCtxBar[1] + '%';
      }
      const mModel = atrim.match(RE_ARIA_MODEL);
      if (mModel) {
        let mName = mModel[1].trim();
        if (mName === 'Select model' || mName === 'Select Model') return '模型，当前：选择模型';
        let noteZh = '';
        const mNoteSplit = mName.match(
          /^(.+?)(?:\.\s+(Applies to\b.*)$|,\s+(Model cannot be changed\b.*)$)/i
        );
        if (mNoteSplit) {
          mName = mNoteSplit[1].trim();
          const rawTailNote = (mNoteSplit[2] || mNoteSplit[3] || '').trim().replace(/\.$/, '');
          if (rawTailNote) {
            noteZh = dictLookup(rawTailNote) || computeTextTranslation(rawTailNote, el) || rawTailNote;
          }
        }
        const directModelZh = dictLookup(mName) || computeTextTranslation(mName, el);
        if (directModelZh) {
          mName = directModelZh;
        } else {
          const mEff = mName.match(RE_EFFORT_SUFFIX);
          if (mEff) {
            const effRaw = mEff[2] || mEff[3];
            const effZh = EFFORT_MAP[effRaw.replace(/\s+/g, ' ').toLowerCase()] || effRaw;
            const baseRaw = mEff[1].trim();
            const baseZh = dictLookup(baseRaw) || computeTextTranslation(baseRaw, el) || baseRaw;
            const ctxTail = mEff[4] ? ' · ' + mEff[4].trim() : '';
            mName = baseZh + (mEff[2] ? ' (' + effZh + ')' : ' · ' + effZh) + ctxTail;
          }
        }
        return '模型，当前：' + mName + (noteZh ? '（' + noteZh + '）' : '');
      }
      const lookupPerm = (s) =>
        dictLookup(s) || dictLookup(s.charAt(0).toUpperCase() + s.slice(1)) || s;
      const mPermSel = atrim.match(RE_ARIA_PERM_SEL);
      if (mPermSel) {
        const pMode = mPermSel[1].trim();
        return '权限模式，当前：' + lookupPerm(pMode);
      }
      const mPermFixed = atrim.match(RE_ARIA_PERM_FIXED);
      if (mPermFixed) {
        const pMode = mPermFixed[1].trim();
        const rawNote = (mPermFixed[2] || mPermFixed[3] || '').trim();
        if (!rawNote) {
          return '权限模式：' + lookupPerm(pMode);
        }
        const mappedNote =
          rawNote.toLowerCase() === 'cannot be changed mid-conversation'
            ? '对话中途无法更改'
            : dictLookup(rawNote) || computeTextTranslation(rawNote, el) || rawNote;
        return '权限模式：' + lookupPerm(pMode) + '（' + mappedNote + '）';
      }
      const mGoTurn = atrim.match(RE_ARIA_GOTO_TURN);
      if (mGoTurn) {
        return '跳转至第 ' + mGoTurn[1] + ' / ' + mGoTurn[2] + ' 轮对话';
      }
      const mTurn = atrim.match(RE_ARIA_TURN);
      if (mTurn) {
        if (mTurn[3] && mTurn[4]) {
          return '第 ' + mTurn[3] + ' / ' + mTurn[4] + ' 轮对话';
        }
        const roleZh = mTurn[2].toLowerCase() === 'user' ? '用户' : 'Agent';
        return '第 ' + mTurn[1] + ' 轮对话（' + roleZh + '）';
      }
      const mOlder = atrim.match(RE_ARIA_LOAD_OLDER);
      if (mOlder) {
        if (mOlder[3] && mOlder[4]) {
          return (/^no/i.test(mOlder[2]) ? '没有更早的消息' : '加载更早的消息') + '（当前显示 ' + mOlder[3] + ' / ' + mOlder[4] + '）';
        }
        return '加载更早的 ' + mOlder[1] + ' 轮对话';
      }
      const mBranch = atrim.match(RE_ARIA_BRANCH);
      if (mBranch) {
        const bName = mBranch[1].trim();
        return '分支，当前：' + (bName === 'Select branch' ? '选择分支' : bName);
      }
      const mProj = atrim.match(RE_ARIA_PROJECT);
      if (mProj) {
        const pName = mProj[1].trim();
        return '选择项目，当前：' + (pName === 'No project' || pName === 'No Project' ? '未关联项目' : pName);
      }
      const mBcEnt = atrim.match(RE_ARIA_BREADCRUMB_ENTITY);
      if (mBcEnt) {
        const prefixZh = /^project$/i.test(mBcEnt[1]) ? '项目：' : '对话：';
        return prefixZh + mBcEnt[2].trim();
      }
      const mStepPlanAttr = atrim.match(RE_STEP_PLAN_CHIP);
      if (mStepPlanAttr) {
        return formatStepPlanChipZh(mStepPlanAttr);
      }
      if (atrim === 'Send' && el && el.tagName === 'BUTTON') {
        return '发送';
      }
      const mLoc = atrim.match(RE_ARIA_LOCATION);
      if (mLoc) {
        const locName = mLoc[1].trim();
        const mappedLoc =
          locName === 'This Computer' ? '本机' : locName === 'Remote' ? '远程' : dictLookup(locName) || locName;
        return 'Agent 运行位置，当前：' + mappedLoc;
      }
      const mVer = atrim.match(RE_ARIA_VERSION);
      if (mVer) {
        return '版本 ' + mVer[1].trim();
      }
      const mExtLink = atrim.match(RE_OPENS_EXT_LINK);
      if (mExtLink) {
        return '打开外部链接：' + mExtLink[1].trim();
      }
      const mOpenConv = atrim.match(RE_OPEN_CONV_ID);
      if (mOpenConv) {
        return '打开对话 ' + mOpenConv[1];
      }
      const mOpenPlugin = atrim.match(RE_OPEN_PLUGIN_NAME);
      if (mOpenPlugin) {
        return '打开 ' + mOpenPlugin[1].trim() + ' 插件';
      }
      if (el && el.getAttribute && el.getAttribute('data-testid') === 'plugin-theme-apply') {
        const mPlugTheme = atrim.match(RE_ARIA_PLUGIN_THEME_APPLY);
        if (mPlugTheme) {
          return (/^Applied/i.test(mPlugTheme[1]) ? '已应用主题：' : '应用主题：') + mPlugTheme[2].trim();
        }
      }
      const mOpenSubAttr = atrim.match(RE_OPEN_SUBAGENT);
      if (mOpenSubAttr) {
        const innerZh = translateSubagentLabel(mOpenSubAttr[1]);
        return '打开子 Agent：' + innerZh;
      }
      const mPaneHdr = atrim.match(RE_ARIA_PANE_HEADER);
      if (
        mPaneHdr &&
        el &&
        el.closest &&
        el.closest('[data-testid*="pane"], [role="region"], header')
      ) {
        const baseZh = dictLookup(mPaneHdr[1].trim());
        if (typeof baseZh === 'string') {
          return baseZh + (/[A-Za-z0-9]$/.test(baseZh) ? ' 标题栏' : '标题栏');
        }
      }
      const mEditSq = atrim.match(RE_EDIT_SIDE_Q_TITLE);
      if (mEditSq) {
        return '编辑支线提问标题：' + mEditSq[1].trim();
      }
      if (IS_SWARM_PLUGIN_FRAME) {
        const mLiveTip = atrim.match(RE_SWARM_LIVE_TIP);
        if (mLiveTip) {
          return (mLiveTip[1] === 'Thinking' ? '思考中：' : '最新动作：') + mLiveTip[2];
        }
        const mRunsOn = atrim.match(RE_SWARM_RUNS_ON);
        if (mRunsOn) {
          return '运行于 ' + mRunsOn[1].trim();
        }
        const mNarRead = atrim.match(RE_SWARM_NARRATOR_READ);
        if (mNarRead) {
          return '纪要员已读至 #' + mNarRead[1] + ' / 共 ' + mNarRead[2] + ' 条';
        }
        const mPostsSince = atrim.match(RE_SWARM_POSTS_SINCE_UPD);
        if (mPostsSince) {
          return '视图更新后新增 ' + mPostsSince[1] + ' 条发言';
        }
        const mNarFail = atrim.match(RE_SWARM_NARRATOR_FAILED_TIP);
        if (mNarFail) {
          return '纪要员上一步失败：' + mNarFail[1].trim();
        }
        const mPostedCh = atrim.match(RE_SWARM_POSTED_IN_CH);
        if (mPostedCh) {
          return '发布于 #' + mPostedCh[1] + '；点击仅看 #' + mPostedCh[1];
        }
        const mGotoSeq = atrim.match(RE_SWARM_GOTO_SEQ);
        if (mGotoSeq) {
          return '跳至 #' + mGotoSeq[1] + (mGotoSeq[2] ? '（' + mGotoSeq[2].trim() + '）' : '');
        }
        const mHiveAgent = atrim.match(RE_SWARM_HIVE_AGENT_TIP);
        if (mHiveAgent) {
          const stZh = dictLookup(mHiveAgent[3]) || mHiveAgent[3];
          return mHiveAgent[1] + (mHiveAgent[2] ? ' · 任务 · ' : ' · ') + stZh;
        }
        const mMsgAria = atrim.match(RE_SWARM_MSG_ARIA);
        if (mMsgAria) {
          return mMsgAria[1] + ' 发给 ' + mMsgAria[2] + '，' + mMsgAria[3];
        }
        const mChipTip = atrim.match(RE_SWARM_CHIP_TIP);
        if (mChipTip) {
          const line1 = mChipTip[1]
            .split(' · ')
            .map((seg) => {
              const t = seg.trim();
              if (RE_SWARM_YOU_SUFFIX.test(t)) return t.replace(RE_SWARM_YOU_SUFFIX, '$1（您）');
              if (RE_POSTS_COUNT.test(t)) return t.replace(RE_POSTS_COUNT, '$1 条发言');
              return SWARM_FRAME_ONLY_DICT[t] || t;
            })
            .join(' · ');
          const line2 = SWARM_FRAME_ONLY_DICT[mChipTip[2]] || mChipTip[2];
          return line1 + '\n' + line2;
        }
        if (el && el.classList && el.classList.contains('o2-tprog')) {
          const mTpDone = atrim.match(RE_SWARM_TPROG_DONE);
          if (mTpDone) {
            return '已完成 ' + mTpDone[1].trim();
          }
        }
      }
      if (
        atrim === 'File' &&
        (IS_SWARM_PLUGIN_FRAME || (el && el.classList && el.classList.contains('segmented')))
      ) {
        return '文件';
      }
      if (
        el &&
        el.getAttribute &&
        el.getAttribute('data-testid') === 'running-row-stop' &&
        /^Stop\s+(.+)$/i.test(atrim)
      ) {
        return '停止 ' + atrim.replace(/^Stop\s+/i, '');
      }
      return computeTextTranslation(atrim, el);
    }

    function translateElementAttrs(el) {
      if (!el || el.nodeType !== 1) return;
      translateSingleAttr(el, 'title', 'data-ag-orig-title', resolveAttrTranslation);
      translateSingleAttr(el, 'placeholder', 'data-ag-orig-placeholder', resolveAttrTranslation);
      translateSingleAttr(el, 'aria-label', 'data-ag-orig-aria-label', resolveAttrTranslation);
    }

    function translateMarkdownChromeSubtree(container) {
      if (!container || container.nodeType !== 1) return;
      if (isMarkdownChromeAttrTarget(container)) {
        translateElementAttrs(container);
      }
      if (!container.querySelectorAll) return;
      const els = container.querySelectorAll(MARKDOWN_UI_ATTR_SELECTOR);
      for (let i = 0; i < els.length; i++) {
        const el = els[i];
        if (!el.closest('pre, code, .monaco-editor, .monaco-diff-editor, .view-lines, .xterm, .code-line .line-content, .code-line .token')) {
          translateElementAttrs(el);
        }
      }
    }

    const walkerFilter = {
      acceptNode(node) {
        if (node.nodeType === 1) {
          if (isPdfSubtree(node)) return NodeFilter.FILTER_REJECT;
          if (
            node.tagName === 'BUTTON' &&
            node.hasAttribute &&
            node.hasAttribute('data-testid') &&
            isUserSettingsWorkspaceNav(node)
          ) {
            return NodeFilter.FILTER_REJECT;
          }
          if (node.matches && node.matches(EXCLUDE_SELECTOR)) {
            if (node.isConnected && node.matches(TEXT_IMMUTABLE_EXCLUDE_SELECTOR)) {
              immutableTextExclCache.set(node, true);
            }
            if (node.matches('[data-markdown-root]')) {
              translateMarkdownChromeSubtree(node);
              return NodeFilter.FILTER_REJECT;
            }
            if (
              isFormAttrTarget(node) &&
              canTranslateElementAttrs(node) &&
              (node.hasAttribute('title') || node.hasAttribute('aria-label') || node.hasAttribute('placeholder'))
            ) {
              translateElementAttrs(node);
            }
            return NodeFilter.FILTER_REJECT;
          }
          if (
            node.hasAttribute &&
            (node.hasAttribute('title') || node.hasAttribute('aria-label') || node.hasAttribute('placeholder'))
          ) {
            translateElementAttrs(node);
          }
          return NodeFilter.FILTER_SKIP;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    };

    function scanAndTranslate(root = document.body) {
      if (!root) return;
      if (root.nodeType === 3) {
        if (root.parentElement && !isExcludedElement(root.parentElement)) {
          translateTextNode(root);
        }
        return;
      }
      if (root.nodeType !== 1) return;
      if (isExcludedElement(root)) {
        if (root.closest && root.closest('[data-markdown-root]')) {
          translateMarkdownChromeSubtree(root);
          return;
        }
        if (
          isFormAttrTarget(root) &&
          canTranslateElementAttrs(root) &&
          (root.hasAttribute('title') || root.hasAttribute('aria-label') || root.hasAttribute('placeholder'))
        ) {
          translateElementAttrs(root);
        }
        return;
      }

      if (
        root.hasAttribute &&
        (root.hasAttribute('title') || root.hasAttribute('aria-label') || root.hasAttribute('placeholder'))
      ) {
        translateElementAttrs(root);
      }

      const walker = document.createTreeWalker(
        root,
        NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
        walkerFilter
      );
      while (walker.nextNode()) {
        translateTextNode(walker.currentNode);
      }
    }

    scanBodyFn = scanAndTranslate;

    const dirtyRoots = new Set();
    let pending = false;
    let fallbackTimer = null;
    let flushRafId = null;

    function flushTranslations() {
      pending = false;
      flushRafId = null;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (isUiEnglish()) {
        dirtyRoots.clear();
        return;
      }
      if (dirtyRoots.size === 0) return;

      // Filter disconnected & PDF preview nodes BEFORE > 1500 full-body scan fallback (Issue #84)
      const roots = [];
      for (const r of dirtyRoots) {
        if (!r || !r.isConnected) continue;
        const probeEl = r.nodeType === 3 ? r.parentElement : r;
        if (probeEl && isPdfSubtree(probeEl)) continue;
        roots.push(r);
      }
      dirtyRoots.clear();
      if (roots.length === 0) return;

      if (roots.length > 1500) {
        try {
          scanAndTranslate(document.body);
        } catch (e) {}
        return;
      }

      const rootSet = new Set(roots);

      const topRoots = [];
      for (let i = 0; i < roots.length; i++) {
        const r = roots[i];
        let covered = false;
        for (let p = r.parentNode; p; p = p.parentNode) {
          if (rootSet.has(p)) {
            covered = true;
            break;
          }
        }
        if (!covered) {
          topRoots.push(r);
        }
      }

      if (topRoots.length > 120) {
        try {
          scanAndTranslate(document.body);
        } catch (e) {}
        return;
      }

      for (let i = 0; i < topRoots.length; i++) {
        try {
          scanAndTranslate(topRoots[i]);
        } catch (e) {}
      }
    }

    let swarmMicrotaskBurst = 0;
    let swarmMicrotaskResetQueued = false;
    function scheduleFlush() {
      if (pending || isUiEnglish()) return;
      pending = true;
      if (IS_SWARM_PLUGIN_FRAME && typeof queueMicrotask === 'function' && swarmMicrotaskBurst < 4) {
        swarmMicrotaskBurst += 1;
        if (!swarmMicrotaskResetQueued) {
          swarmMicrotaskResetQueued = true;
          setTimeout(() => {
            swarmMicrotaskBurst = 0;
            swarmMicrotaskResetQueued = false;
          }, 50);
        }
        queueMicrotask(flushTranslations);
        return;
      }
      flushRafId = requestAnimationFrame(flushTranslations);
      fallbackTimer = setTimeout(flushTranslations, 80);
    }

    // Swarm 侧车 1.5s 轮询防乒乓闪烁护盾（P1-1）：对宿主反复 !== 比对或无条件重写的固定节点挂载可卸载实例级代理
    const swarmShieldCleanups = [];
    const swarmShieldRefreshers = [];
    function cleanupSwarmDomShields(restoreRaw = false) {
      while (swarmShieldCleanups.length > 0) {
        const fn = swarmShieldCleanups.pop();
        try {
          fn(restoreRaw);
        } catch (e) {}
      }
      swarmShieldRefreshers.length = 0;
    }
    function installSwarmDomShields() {
      if (!IS_SWARM_PLUGIN_FRAME || !document.body) return;
      if (typeof window.__ag_cleanup_swarm_dom_shields === 'function') {
        try {
          window.__ag_cleanup_swarm_dom_shields(false);
        } catch (e) {}
      }
      window.__ag_cleanup_swarm_dom_shields = cleanupSwarmDomShields;

      const htmlDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
      const textDesc = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent');
      const titleDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'title');

      if (htmlDesc && typeof htmlDesc.get === 'function' && typeof htmlDesc.set === 'function') {
        const htmlIds = ['ov-notice', 'ov-status', 'ov-system', 'ov-ack', 'channel-tabs', 'f-channel'];
        for (let i = 0; i < htmlIds.length; i++) {
          const el = document.getElementById(htmlIds[i]);
          if (!el) continue;
          const isSelectEl = el.tagName === 'SELECT';
          const st = { hasRaw: false, lastRaw: '', lastTranslated: '' };
          const initialOrig = el.getAttribute('data-ag-swarm-raw-html');
          const curHtml = htmlDesc.get.call(el);
          if (initialOrig !== null) {
            st.hasRaw = true;
            st.lastRaw = initialOrig;
          } else if (curHtml) {
            st.hasRaw = true;
            st.lastRaw = curHtml;
            el.setAttribute('data-ag-swarm-raw-html', curHtml);
          }
          Object.defineProperty(el, 'innerHTML', {
            configurable: true,
            get() {
              const nowHtml = htmlDesc.get.call(el);
              if (!isUiEnglish() && st.hasRaw && nowHtml === st.lastTranslated) {
                return st.lastRaw;
              }
              return nowHtml;
            },
            set(v) {
              const raw = String(v ?? '');
              if (!isUiEnglish() && st.hasRaw && raw === st.lastRaw && htmlDesc.get.call(el) === st.lastTranslated) {
                return;
              }
              const prevSelectVal = isSelectEl ? el.value : null;
              htmlDesc.set.call(el, raw);
              el.setAttribute('data-ag-swarm-raw-html', raw);
              if (!isUiEnglish() && raw) {
                try {
                  scanAndTranslate(el);
                } catch (e) {}
              }
              if (prevSelectVal !== null && el.value !== prevSelectVal) {
                try {
                  el.value = prevSelectVal;
                } catch (e) {}
              }
              st.lastRaw = raw;
              st.lastTranslated = htmlDesc.get.call(el);
              st.hasRaw = true;
            }
          });
          swarmShieldRefreshers.push(() => {
            if (!st.hasRaw) return;
            const prevSelectVal = isSelectEl ? el.value : null;
            htmlDesc.set.call(el, st.lastRaw);
            if (!isUiEnglish() && st.lastRaw) {
              try {
                scanAndTranslate(el);
              } catch (e) {}
            }
            if (prevSelectVal !== null && el.value !== prevSelectVal) {
              try {
                el.value = prevSelectVal;
              } catch (e) {}
            }
            st.lastTranslated = htmlDesc.get.call(el);
          });
          swarmShieldCleanups.push((restoreRaw) => {
            const prevSelectVal = isSelectEl ? el.value : null;
            try {
              delete el.innerHTML;
            } catch (e) {}
            if (restoreRaw && st.hasRaw) {
              htmlDesc.set.call(el, st.lastRaw);
              el.removeAttribute('data-ag-swarm-raw-html');
              if (prevSelectVal !== null && el.value !== prevSelectVal) {
                try {
                  el.value = prevSelectVal;
                } catch (e) {}
              }
            }
          });
        }
      }

      if (textDesc && typeof textDesc.get === 'function' && typeof textDesc.set === 'function') {
        const textTargets = [
          document.getElementById('live-label'),
          document.getElementById('ov-mode'),
          document.querySelector('#tab-overview .ov-label-text')
        ];
        for (let i = 0; i < textTargets.length; i++) {
          const el = textTargets[i];
          if (!el) continue;
          const st = { hasRaw: false, lastRaw: '', lastTranslated: '' };
          const savedRaw = el.getAttribute('data-ag-swarm-raw-text');
          const curTxt = textDesc.get.call(el) || '';
          if (savedRaw !== null) {
            st.hasRaw = true;
            st.lastRaw = savedRaw;
          } else if (curTxt) {
            const firstChild = el.firstChild;
            const origRec = firstChild && firstChild.nodeType === 3 ? origTextMap.get(firstChild) : null;
            st.hasRaw = true;
            st.lastRaw = origRec ? origRec.origRaw : curTxt;
            el.setAttribute('data-ag-swarm-raw-text', st.lastRaw);
          }
          Object.defineProperty(el, 'textContent', {
            configurable: true,
            get() {
              const nowTxt = textDesc.get.call(el);
              if (!isUiEnglish() && st.hasRaw && nowTxt === st.lastTranslated) {
                return st.lastRaw;
              }
              return nowTxt;
            },
            set(v) {
              const raw = String(v ?? '');
              if (!isUiEnglish() && st.hasRaw && raw === st.lastRaw && textDesc.get.call(el) === st.lastTranslated) {
                return;
              }
              const zh = !isUiEnglish() && raw ? computeTextTranslation(raw, el) || raw : raw;
              st.lastRaw = raw;
              st.lastTranslated = zh;
              st.hasRaw = true;
              el.setAttribute('data-ag-swarm-raw-text', raw);
              if (textDesc.get.call(el) !== zh) {
                textDesc.set.call(el, zh);
              }
            }
          });
          swarmShieldRefreshers.push(() => {
            if (!st.hasRaw) return;
            const zh = !isUiEnglish() && st.lastRaw ? computeTextTranslation(st.lastRaw, el) || st.lastRaw : st.lastRaw;
            st.lastTranslated = zh;
            if (textDesc.get.call(el) !== zh) textDesc.set.call(el, zh);
          });
          swarmShieldCleanups.push((restoreRaw) => {
            try {
              delete el.textContent;
            } catch (e) {}
            if (restoreRaw && st.hasRaw) {
              textDesc.set.call(el, st.lastRaw);
              el.removeAttribute('data-ag-swarm-raw-text');
            }
          });
        }

        const titleEl = document.getElementById('swarm-title');
        if (titleEl) {
          const st = { hasRaw: false, lastRaw: '', lastTranslated: '' };
          const savedRaw = titleEl.getAttribute('data-ag-swarm-raw-text');
          const curTxt = textDesc.get.call(titleEl) || '';
          st.hasRaw = true;
          st.lastRaw = savedRaw !== null ? savedRaw : curTxt === '未命名蜂群' ? 'Untitled swarm' : curTxt;
          titleEl.setAttribute('data-ag-swarm-raw-text', st.lastRaw);
          Object.defineProperty(titleEl, 'textContent', {
            configurable: true,
            get() {
              const nowTxt = textDesc.get.call(titleEl);
              if (!isUiEnglish() && st.hasRaw && nowTxt === st.lastTranslated) {
                return st.lastRaw;
              }
              return nowTxt;
            },
            set(v) {
              const raw = String(v ?? '');
              const zh = !isUiEnglish() && raw === 'Untitled swarm' ? '未命名蜂群' : raw;
              st.lastRaw = raw;
              st.lastTranslated = zh;
              st.hasRaw = true;
              titleEl.setAttribute('data-ag-swarm-raw-text', raw);
              if (textDesc.get.call(titleEl) !== zh) {
                textDesc.set.call(titleEl, zh);
              }
            }
          });
          swarmShieldRefreshers.push(() => {
            if (!st.hasRaw) return;
            const zh = !isUiEnglish() && st.lastRaw === 'Untitled swarm' ? '未命名蜂群' : st.lastRaw;
            st.lastTranslated = zh;
            if (textDesc.get.call(titleEl) !== zh) textDesc.set.call(titleEl, zh);
          });
          swarmShieldCleanups.push((restoreRaw) => {
            try {
              delete titleEl.textContent;
            } catch (e) {}
            if (restoreRaw && st.hasRaw) {
              textDesc.set.call(titleEl, st.lastRaw);
              titleEl.removeAttribute('data-ag-swarm-raw-text');
            }
          });
        }

        const countIds = ['tab-count-feed', 'tab-count-members', 'tab-badge-overview'];
        for (let i = 0; i < countIds.length; i++) {
          const cEl = document.getElementById(countIds[i]);
          if (!cEl) continue;
          Object.defineProperty(cEl, 'textContent', {
            configurable: true,
            get() {
              return textDesc.get.call(cEl);
            },
            set(v) {
              const next = String(v ?? '');
              if (textDesc.get.call(cEl) !== next) {
                textDesc.set.call(cEl, next);
              }
            }
          });
          swarmShieldCleanups.push(() => {
            try {
              delete cEl.textContent;
            } catch (e) {}
          });
        }
      }

      if (titleDesc && typeof titleDesc.get === 'function' && typeof titleDesc.set === 'function') {
        const liveEl = document.getElementById('live');
        if (liveEl) {
          const st = { hasRaw: false, lastRaw: '', lastTranslated: '' };
          const savedOrig = liveEl.getAttribute('data-ag-orig-title');
          const curTitle = titleDesc.get.call(liveEl) || '';
          if (savedOrig !== null || curTitle) {
            st.hasRaw = true;
            st.lastRaw = savedOrig !== null ? savedOrig : curTitle;
          }
          Object.defineProperty(liveEl, 'title', {
            configurable: true,
            get() {
              const nowT = titleDesc.get.call(liveEl);
              if (!isUiEnglish() && st.hasRaw && nowT === st.lastTranslated) return st.lastRaw;
              return nowT;
            },
            set(v) {
              const raw = String(v ?? '');
              if (!isUiEnglish() && st.hasRaw && raw === st.lastRaw && titleDesc.get.call(liveEl) === st.lastTranslated) {
                return;
              }
              const zh = !isUiEnglish() && raw ? resolveAttrTranslation(raw.trim(), liveEl) || raw : raw;
              st.lastRaw = raw;
              st.lastTranslated = zh;
              st.hasRaw = true;
              if (titleDesc.get.call(liveEl) !== zh) titleDesc.set.call(liveEl, zh);
            }
          });
          swarmShieldRefreshers.push(() => {
            if (!st.hasRaw) return;
            const zh = !isUiEnglish() && st.lastRaw ? resolveAttrTranslation(st.lastRaw.trim(), liveEl) || st.lastRaw : st.lastRaw;
            st.lastTranslated = zh;
            if (titleDesc.get.call(liveEl) !== zh) titleDesc.set.call(liveEl, zh);
          });
          swarmShieldCleanups.push((restoreRaw) => {
            try {
              delete liveEl.title;
            } catch (e) {}
            if (restoreRaw && st.hasRaw) titleDesc.set.call(liveEl, st.lastRaw);
          });
        }

        const swarmTitleEl = document.getElementById('swarm-title');
        if (swarmTitleEl) {
          const st = { hasRaw: false, lastRaw: '', lastTranslated: '' };
          const curTitle = titleDesc.get.call(swarmTitleEl) || '';
          if (curTitle) {
            st.hasRaw = true;
            st.lastRaw = curTitle.replace(/^未命名蜂群(?=\n|$)/, 'Untitled swarm');
          }
          Object.defineProperty(swarmTitleEl, 'title', {
            configurable: true,
            get() {
              const nowT = titleDesc.get.call(swarmTitleEl);
              if (!isUiEnglish() && st.hasRaw && nowT === st.lastTranslated) return st.lastRaw;
              return nowT;
            },
            set(v) {
              const raw = String(v ?? '');
              if (!isUiEnglish() && st.hasRaw && raw === st.lastRaw && titleDesc.get.call(swarmTitleEl) === st.lastTranslated) {
                return;
              }
              const zh = !isUiEnglish() ? raw.replace(/^Untitled swarm(?=\n|$)/, '未命名蜂群') : raw;
              st.lastRaw = raw;
              st.lastTranslated = zh;
              st.hasRaw = true;
              if (titleDesc.get.call(swarmTitleEl) !== zh) titleDesc.set.call(swarmTitleEl, zh);
            }
          });
          swarmShieldRefreshers.push(() => {
            if (!st.hasRaw) return;
            const zh = !isUiEnglish() ? st.lastRaw.replace(/^Untitled swarm(?=\n|$)/, '未命名蜂群') : st.lastRaw;
            st.lastTranslated = zh;
            if (titleDesc.get.call(swarmTitleEl) !== zh) titleDesc.set.call(swarmTitleEl, zh);
          });
          swarmShieldCleanups.push((restoreRaw) => {
            try {
              delete swarmTitleEl.title;
            } catch (e) {}
            if (restoreRaw && st.hasRaw) titleDesc.set.call(swarmTitleEl, st.lastRaw);
          });
        }
      }

      for (let i = 0; i < swarmShieldRefreshers.length; i++) {
        try {
          swarmShieldRefreshers[i]();
        } catch (e) {}
      }
    }

    window.__ag_i18n_observer = new MutationObserver((mutations) => {
      if (isUiEnglish()) return;
      const batchSafeSet = new Set();
      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        if (m.type === 'characterData') {
          const t = m.target;
          if (!t) continue;
          const rec = origTextMap.get(t);
          if (rec && rec.lastVal === t.nodeValue && rec.ver === PATCH_VERSION) {
            continue;
          }
          if (t.parentElement && !isPdfSubtree(t.parentElement) && !isExcludedElement(t.parentElement, batchSafeSet)) {
            dirtyRoots.add(t);
          }
        } else if (m.type === 'attributes') {
          const el = m.target;
          const attr = m.attributeName;
          if (!el || el.nodeType !== 1 || !attr) continue;
          if (attr !== 'title' && attr !== 'placeholder' && attr !== 'aria-label') continue;
          if (isPdfSubtree(el)) continue;
          const origDataAttr = 'data-ag-orig-' + attr;
          if (
            el['__ag_attr_ver_' + attr] === PATCH_VERSION &&
            el.getAttribute(origDataAttr + '-last') === el.getAttribute(attr)
          ) {
            continue;
          }
          if (canTranslateElementAttrs(el, batchSafeSet)) {
            try {
              translateSingleAttr(el, attr, origDataAttr, resolveAttrTranslation);
            } catch (e) {}
          }
        } else if (m.type === 'childList' && m.addedNodes.length > 0) {
          if (m.target && m.target.nodeType === 1 && isPdfSubtree(m.target)) {
            continue;
          }
          if (m.target && m.target.nodeType === 1 && isExcludedElement(m.target, batchSafeSet)) {
            if (
              m.target.closest &&
              !m.target.closest('pre, code, .monaco-editor, .monaco-diff-editor, .view-lines, .xterm, .code-line .line-content, .code-line .token') &&
              m.target.closest('[data-markdown-root]')
            ) {
              for (let j = 0; j < m.addedNodes.length; j++) {
                const n = m.addedNodes[j];
                if (
                  n.nodeType === 1 &&
                  !isPdfSubtree(n) &&
                  ((n.matches && n.matches(MARKDOWN_UI_ATTR_SELECTOR)) ||
                    (n.firstElementChild && n.querySelector && n.querySelector(MARKDOWN_UI_ATTR_SELECTOR)))
                ) {
                  dirtyRoots.add(n);
                }
              }
            }
            continue;
          }
          for (let j = 0; j < m.addedNodes.length; j++) {
            const n = m.addedNodes[j];
            if (n.nodeType === 1) {
              if (isPdfSubtree(n)) continue;
              dirtyRoots.add(n);
            } else if (n.nodeType === 3) {
              if (n.parentElement && isPdfSubtree(n.parentElement)) continue;
              dirtyRoots.add(n);
            }
          }
        }
      }
      if (dirtyRoots.size > 0) {
        scheduleFlush();
      }
    });

    function installNativeContextMenuTranslator() {
      if (IS_SWARM_PLUGIN_FRAME || typeof document === 'undefined') return;
      if (window.__ag_cm_translate_listener) {
        try {
          document.removeEventListener('__ag_cm_req', window.__ag_cm_translate_listener);
        } catch (e) {}
        window.__ag_cm_translate_listener = null;
      }

      const cmDummyBtn = document.createElement('button');
      cmDummyBtn.type = 'button';
      cmDummyBtn.setAttribute('role', 'menuitem');

      // 用户自定义词条键集（user/i18n.override.json 优先级高于 CM_SCOPED_DICT 与自绘右键卡片）
      const userOverrideExact = new Set();
      const userOverrideCi = new Set();
      if (Array.isArray(boot.i18nOverrideKeys)) {
        for (let i = 0; i < boot.i18nOverrideKeys.length; i++) {
          const ok = String(boot.i18nOverrideKeys[i] || '');
          if (!ok) continue;
          userOverrideExact.add(ok);
          userOverrideCi.add(ok.replace(RE_CURLY_APOS, "'").toLowerCase());
        }
      }
      function hasUserOverrideKey(s) {
        if (userOverrideExact.size === 0 || !s) return false;
        if (userOverrideExact.has(s)) return true;
        const norm = s.replace(RE_CURLY_APOS, "'");
        if (userOverrideExact.has(norm)) return true;
        const c0 = norm.charCodeAt(0);
        return c0 >= 65 && c0 <= 90 && userOverrideCi.has(norm.toLowerCase());
      }
      function lookupUserOverride(s) {
        if (!hasUserOverrideKey(s)) return null;
        const hit = dictLookup(s);
        return typeof hit === 'string' ? hit : null;
      }
      window.__ag_lookup_user_override = lookupUserOverride;

      // 仅作用于原生上下文菜单的限定词表（避免 Forward/Hide/Open In/Quote/Comment 污染主界面非菜单区域，并将菜单 Back 校准为“后退”）
      const CM_SCOPED_DICT = Object.assign(Object.create(null), {
        Back: '后退',
        Forward: '前进',
        Quote: '引用',
        Comment: '评论',
        Hide: '隐藏',
        Standalone: '独立对话',
        'Open In': '打开方式',
        'Open in': '打开方式'
      });

      const FIXED_SUBMENU_ACTION_IDS = new Set([
        'group-new',
        'group-remove',
        'group-outside',
        'group-outside-of-group',
        'project-new',
        'project-remove',
        'project-outside',
        'project-outside-of-project'
      ]);

      const RE_CM_DEFAULT_SUFFIX = /^(.+?)\s*\(Default\)$/i;
      const RE_CM_PIN_ENTIRE = /^(Pin Entire|Unpin)\s+(Project|Workspace|Repository|Repo)$/i;
      const RE_CM_ENTITY_OP = /^(New|Move to|Remove from)\s+(Project|Workspace|Group|Repository|Repo)(\.\.\.|\u2026)?$/i;
      const CM_ENTITY_NOUN_ZH = {
        project: '项目',
        workspace: '工作区',
        group: '分组',
        repository: '仓库',
        repo: '仓库'
      };

      function isUserNamedContextMenuItem(item, parentId) {
        const id = typeof item.id === 'string' ? item.id : '';
        if (
          (parentId === 'move-to-group' || parentId === 'move-to-project') &&
          !FIXED_SUBMENU_ACTION_IDS.has(id)
        ) {
          return true;
        }
        if (
          item.type === 'checkbox' &&
          id &&
          /^(?:group|project)-(?!new$|remove$|outside)/i.test(id)
        ) {
          return true;
        }
        return false;
      }

      function translateSingleContextMenuLabel(rawLabel) {
        if (typeof rawLabel !== 'string' || !rawLabel) return rawLabel;
        const trimmed = rawLabel.trim();
        if (!trimmed) return rawLabel;

        if (hasUserOverrideKey(trimmed)) {
          const userHit = dictLookup(trimmed);
          if (typeof userHit === 'string') {
            return rawLabel.replace(trimmed, () => userHit);
          }
        }

        const scopedHit = CM_SCOPED_DICT[trimmed];
        if (typeof scopedHit === 'string') {
          const polishedScoped = isI18nPolishEnabled() ? applyUserCustomOnlyToString(scopedHit) : scopedHit;
          return rawLabel.replace(trimmed, () => polishedScoped);
        }

        const direct = computeTextTranslation(rawLabel, cmDummyBtn);
        if (typeof direct === 'string' && direct !== rawLabel) return direct;

        const mDef = trimmed.match(RE_CM_DEFAULT_SUFFIX);
        if (mDef) {
          const baseRaw = mDef[1].trim();
          const baseZh =
            (hasUserOverrideKey(baseRaw) && dictLookup(baseRaw)) ||
            CM_SCOPED_DICT[baseRaw] ||
            dictLookup(baseRaw) ||
            computeTextTranslation(baseRaw, cmDummyBtn) ||
            baseRaw;
          return rawLabel.replace(trimmed, () => baseZh + '（默认）');
        }

        const mPin = trimmed.match(RE_CM_PIN_ENTIRE);
        if (mPin) {
          const nounZh = CM_ENTITY_NOUN_ZH[mPin[2].toLowerCase()] || mPin[2];
          const verbZh = /^pin/i.test(mPin[1]) ? '置顶整个' : '取消置顶';
          return rawLabel.replace(trimmed, () => verbZh + nounZh);
        }

        const mOp = trimmed.match(RE_CM_ENTITY_OP);
        if (mOp) {
          const nounZh = CM_ENTITY_NOUN_ZH[mOp[2].toLowerCase()] || mOp[2];
          const actLower = mOp[1].toLowerCase();
          const dots = mOp[3] || '';
          const outZh =
            actLower === 'new'
              ? '新建' + nounZh + dots
              : actLower === 'move to'
                ? '移至' + nounZh + dots
                : '从' + nounZh + '移除' + dots;
          return rawLabel.replace(trimmed, () => outZh);
        }

        return rawLabel;
      }

      function translateContextMenuItems(items, parentId = '') {
        if (!Array.isArray(items) || items.length === 0) return items;
        let anyChanged = false;
        const out = new Array(items.length);
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          if (!it || typeof it !== 'object' || it.type === 'separator') {
            out[i] = it;
            continue;
          }
          const curId = typeof it.id === 'string' ? it.id : '';
          let nextLabel = it.label;
          if (typeof it.label === 'string' && it.label && !isUserNamedContextMenuItem(it, parentId)) {
            nextLabel = translateSingleContextMenuLabel(it.label);
          }
          let nextSub = it.submenu;
          if (Array.isArray(it.submenu) && it.submenu.length > 0) {
            nextSub = translateContextMenuItems(it.submenu, curId);
          }
          if (nextLabel !== it.label || nextSub !== it.submenu) {
            anyChanged = true;
            const copy = Object.assign({}, it, { label: nextLabel });
            if (Array.isArray(it.submenu)) copy.submenu = nextSub;
            out[i] = copy;
          } else {
            out[i] = it;
          }
        }
        return anyChanged ? out : items;
      }

      const onTranslateContextMenuReq = (ev) => {
        if (!ENABLED || !isEffectiveSimplifiedChinese()) return;
        if (isHostNativeSimplifiedChineseLocale() && !isI18nPolishEnabled()) return;
        const rawReq = ev && typeof ev.detail === 'string' ? ev.detail : '';
        if (!rawReq) return;
        try {
          const parsed = JSON.parse(rawReq);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const translated = translateContextMenuItems(parsed, '');
            if (translated !== parsed) {
              document.dispatchEvent(new CustomEvent('__ag_cm_res', { detail: JSON.stringify(translated) }));
            }
            return;
          }
          if (
            parsed &&
            typeof parsed === 'object' &&
            typeof parsed.reqId === 'string' &&
            parsed.reqId &&
            Array.isArray(parsed.items) &&
            parsed.items.length > 0
          ) {
            const translated = translateContextMenuItems(parsed.items, '');
            if (translated !== parsed.items) {
              document.dispatchEvent(
                new CustomEvent('__ag_cm_res', {
                  detail: JSON.stringify({ reqId: parsed.reqId, items: translated })
                })
              );
            }
          }
        } catch (e) {}
      };

      document.addEventListener('__ag_cm_req', onTranslateContextMenuReq);
      window.__ag_cm_translate_listener = onTranslateContextMenuReq;
      window.__ag_translate_context_menu_items = translateContextMenuItems;
      window.__ag_cleanup_fns.push(() => {
        if (window.__ag_cm_translate_listener === onTranslateContextMenuReq) {
          try {
            document.removeEventListener('__ag_cm_req', onTranslateContextMenuReq);
          } catch (e) {}
          window.__ag_cm_translate_listener = null;
        }
        if (window.__ag_translate_context_menu_items === translateContextMenuItems) {
          window.__ag_translate_context_menu_items = null;
        }
        if (window.__ag_lookup_user_override === lookupUserOverride) {
          window.__ag_lookup_user_override = null;
        }
      });
    }

    installNativeContextMenuTranslator();

    // Reconcile mounted UI text nodes & attributes strictly from locked WeakMap anchors + Live GetMessage Emission LRU
    // (`P0-2` + Opus `R2-1/R2-2/R2-3`: zero homonym collision, full `$PLACEHOLDER$` & attribute live revert, zero un-emitted body mutation)
    function reconcileSingleElementAttr(el, attrName, origDataAttr, targetMode) {
      if (!el || !el.hasAttribute || !el.hasAttribute(attrName)) return;
      const cur = el.getAttribute(attrName);
      if (!cur) return;
      const trimmed = cur.trim();
      if (!trimmed) return;
      if (attrName === 'aria-label' && SKIP_ARIA_LABEL_VALUES.has(trimmed)) return;

      let elAnchors = attrAnchorMap.get(el);
      let anchor = elAnchors ? elAnchors[attrName] : null;
      let desiredTrimmed = null;

      if (anchor && anchor.lastTrimmed === trimmed) {
        if (anchor.kind === 'call') {
          const out = formatCatalogCallForMode(anchor, targetMode);
          desiredTrimmed = typeof out === 'string' ? out.trim() : null;
        } else if (anchor.kind === 'dom-attr') {
          if (targetMode === 'en') {
            desiredTrimmed = anchor.origTrim;
          } else if (targetMode === 'official-zh') {
            desiredTrimmed =
              staticOfficialEnToZh[anchor.origTrim] ??
              staticOfficialEnToZhCi.get(anchor.origTrim.toLowerCase()) ??
              anchor.origTrim;
          } else {
            desiredTrimmed = resolveAttrTranslation(anchor.origTrim, el) ?? anchor.origTrim;
          }
        }
      } else {
        anchor = null;
        const lastDataAttr = origDataAttr + '-last';
        const savedOrig = el.getAttribute(origDataAttr);
        const savedLast = el.getAttribute(lastDataAttr);
        if (savedOrig !== null && savedLast === cur) {
          const origTrim = savedOrig.trim();
          const fromLru = resolveCallResolutionFromLru(origTrim, targetMode);
          if (fromLru) {
            anchor = fromLru.lockAnchor;
            desiredTrimmed = fromLru.desiredTrimmed;
          } else if (origTrim) {
            if (targetMode === 'en') {
              desiredTrimmed = origTrim;
            } else if (targetMode === 'official-zh') {
              desiredTrimmed =
                staticOfficialEnToZh[origTrim] ?? staticOfficialEnToZhCi.get(origTrim.toLowerCase()) ?? origTrim;
            } else {
              desiredTrimmed = resolveAttrTranslation(origTrim, el) ?? origTrim;
            }
            anchor = { kind: 'dom-attr', origTrim, lastTrimmed: desiredTrimmed };
          }
        } else {
          const fromLru = resolveCallResolutionFromLru(trimmed, targetMode);
          if (!fromLru) return;
          anchor = fromLru.lockAnchor;
          desiredTrimmed = fromLru.desiredTrimmed;
        }
      }

      if (!desiredTrimmed) return;
      const leadIdx = cur.indexOf(trimmed);
      const lead = leadIdx > 0 ? cur.slice(0, leadIdx) : '';
      const tail = cur.slice((leadIdx >= 0 ? leadIdx : 0) + trimmed.length);
      const nextVal = lead + desiredTrimmed + tail;

      if (anchor) {
        anchor.lastTrimmed = desiredTrimmed;
        if (!elAnchors) {
          elAnchors = Object.create(null);
          attrAnchorMap.set(el, elAnchors);
        }
        elAnchors[attrName] = anchor;
      }

      if (cur !== nextVal) {
        el.setAttribute(attrName, nextVal);
      }

      const lastDataAttr = origDataAttr + '-last';
      const verProp = '__ag_attr_ver_' + attrName;
      if (anchor && anchor.kind === 'call') {
        const hostBase = formatCatalogCallForMode(
          anchor,
          isHostNativeSimplifiedChineseLocale() ? 'official-zh' : 'en'
        );
        const hostBaseTrim = typeof hostBase === 'string' ? hostBase.trim() : '';
        if (hostBaseTrim && desiredTrimmed !== hostBaseTrim) {
          el.setAttribute(origDataAttr, lead + hostBaseTrim + tail);
          el.setAttribute(lastDataAttr, nextVal);
          el[verProp] = getActiveI18nRenderVer();
        } else {
          if (el.hasAttribute(origDataAttr)) el.removeAttribute(origDataAttr);
          if (el.hasAttribute(lastDataAttr)) el.removeAttribute(lastDataAttr);
        }
      } else if (anchor && anchor.kind === 'dom-attr') {
        if (desiredTrimmed !== anchor.origTrim) {
          el.setAttribute(origDataAttr, lead + anchor.origTrim + tail);
          el.setAttribute(lastDataAttr, nextVal);
          el[verProp] = getActiveI18nRenderVer();
        } else {
          if (el.hasAttribute(origDataAttr)) el.removeAttribute(origDataAttr);
          if (el.hasAttribute(lastDataAttr)) el.removeAttribute(lastDataAttr);
        }
      }
    }

    function reconcileElementAttrs(el, targetMode) {
      if (!el || el.nodeType !== 1 || !el.hasAttribute) return;
      if (el.hasAttribute('title')) reconcileSingleElementAttr(el, 'title', 'data-ag-orig-title', targetMode);
      if (el.hasAttribute('placeholder')) {
        reconcileSingleElementAttr(el, 'placeholder', 'data-ag-orig-placeholder', targetMode);
      }
      if (el.hasAttribute('aria-label')) {
        reconcileSingleElementAttr(el, 'aria-label', 'data-ag-orig-aria-label', targetMode);
      }
    }

    function reconcileMarkdownChromeAttrs(container, targetMode) {
      if (!container || container.nodeType !== 1) return;
      if (isMarkdownChromeAttrTarget(container)) {
        reconcileElementAttrs(container, targetMode);
      }
      if (!container.querySelectorAll) return;
      const els = container.querySelectorAll(MARKDOWN_UI_ATTR_SELECTOR);
      for (let i = 0; i < els.length; i++) {
        const el = els[i];
        if (
          !el.closest ||
          !el.closest('pre, code, .monaco-editor, .monaco-diff-editor, .view-lines, .xterm, .code-line .line-content, .code-line .token')
        ) {
          reconcileElementAttrs(el, targetMode);
        }
      }
    }

    function reconcileMountedCatalogDomOnce(targetMode) {
      if (IS_SWARM_PLUGIN_FRAME || !document.body || !polishedZhById) return;
      reconcileElementAttrs(document.body, targetMode);

      const walker = document.createTreeWalker(
        document.body,
        NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
        {
          acceptNode(node) {
            if (node.nodeType === 1) {
              if (isPdfSubtree(node)) return NodeFilter.FILTER_REJECT;
              if (node.matches && node.matches(EXCLUDE_SELECTOR)) {
                if (node.matches('[data-markdown-root]')) {
                  reconcileMarkdownChromeAttrs(node, targetMode);
                  return NodeFilter.FILTER_REJECT;
                }
                if (isFormAttrTarget(node) && canTranslateElementAttrs(node)) {
                  reconcileElementAttrs(node, targetMode);
                }
                return NodeFilter.FILTER_REJECT;
              }
              reconcileElementAttrs(node, targetMode);
              return NodeFilter.FILTER_SKIP;
            }
            return NodeFilter.FILTER_ACCEPT;
          }
        }
      );

      while (walker.nextNode()) {
        const tNode = walker.currentNode;
        const cur = tNode.nodeValue;
        if (!cur) continue;
        const trimmed = cur.trim();
        if (!trimmed) continue;

        let anchor = canonicalDomMap.get(tNode);
        let desiredTrimmed = null;

        if (anchor && anchor.lastTrimmed === trimmed) {
          if (anchor.kind === 'call') {
            const out = formatCatalogCallForMode(anchor, targetMode);
            desiredTrimmed = typeof out === 'string' ? out.trim() : null;
          } else if (anchor.kind === 'dom') {
            if (targetMode === 'en') {
              desiredTrimmed = anchor.origTrim;
            } else if (targetMode === 'official-zh') {
              desiredTrimmed =
                staticOfficialEnToZh[anchor.origTrim] ??
                staticOfficialEnToZhCi.get(anchor.origTrim.toLowerCase()) ??
                anchor.origTrim;
            } else {
              const comp = computeTextTranslation(anchor.origTrim, tNode.parentElement, tNode);
              desiredTrimmed = typeof comp === 'string' ? comp.trim() : anchor.origTrim;
            }
          }
        } else {
          anchor = null;
          const origRec = origTextMap.get(tNode);
          if (origRec && origRec.lastVal === cur && origRec.origRaw) {
            const origTrim = origRec.origRaw.trim();
            const fromLru = resolveCallResolutionFromLru(origTrim, targetMode);
            if (fromLru) {
              anchor = fromLru.lockAnchor;
              desiredTrimmed = fromLru.desiredTrimmed;
            } else if (origTrim) {
              if (targetMode === 'en') {
                desiredTrimmed = origTrim;
              } else if (targetMode === 'official-zh') {
                desiredTrimmed =
                  staticOfficialEnToZh[origTrim] ??
                  staticOfficialEnToZhCi.get(origTrim.toLowerCase()) ??
                  origTrim;
              } else {
                const comp = computeTextTranslation(origTrim, tNode.parentElement, tNode);
                desiredTrimmed = typeof comp === 'string' ? comp.trim() : origTrim;
              }
              anchor = { kind: 'dom', origTrim, lastTrimmed: desiredTrimmed };
            }
          } else {
            const fromLru = resolveCallResolutionFromLru(trimmed, targetMode);
            if (!fromLru) continue;
            anchor = fromLru.lockAnchor;
            desiredTrimmed = fromLru.desiredTrimmed;
          }
        }

        if (!desiredTrimmed) continue;
        const leadIdx = cur.indexOf(trimmed);
        const lead = leadIdx > 0 ? cur.slice(0, leadIdx) : '';
        const tail = cur.slice((leadIdx >= 0 ? leadIdx : 0) + trimmed.length);
        const nextNodeVal = lead + desiredTrimmed + tail;

        if (anchor) {
          anchor.lastTrimmed = desiredTrimmed;
          canonicalDomMap.set(tNode, anchor);
        }
        if (tNode.nodeValue !== nextNodeVal) {
          tNode.nodeValue = nextNodeVal;
        }

        // Keep `origTextMap` synchronized with the host's native baseline (`official-zh` on Cohort A, `en` on Cohort B)
        let hostBaseTrim = '';
        if (anchor && anchor.kind === 'call') {
          const hb = formatCatalogCallForMode(anchor, isHostNativeSimplifiedChineseLocale() ? 'official-zh' : 'en');
          hostBaseTrim = typeof hb === 'string' ? hb.trim() : '';
        } else if (anchor && anchor.kind === 'dom') {
          hostBaseTrim = anchor.origTrim;
        }
        if (hostBaseTrim && desiredTrimmed !== hostBaseTrim) {
          origTextMap.set(tNode, {
            origRaw: lead + hostBaseTrim + tail,
            lastVal: nextNodeVal,
            ver: getActiveI18nRenderVer()
          });
          if (
            tNode.parentElement &&
            tNode.parentElement.setAttribute &&
            /^Orchestrator(?:\s*\([^)]+\))?$/i.test(hostBaseTrim)
          ) {
            tNode.parentElement.setAttribute('data-ag-model-key', 'orchestrator');
            tNode.parentElement.setAttribute('data-ag-model-key-val', desiredTrimmed);
          }
        } else {
          origTextMap.delete(tNode);
          if (
            tNode.parentElement &&
            tNode.parentElement.hasAttribute &&
            tNode.parentElement.hasAttribute('data-ag-model-key')
          ) {
            tNode.parentElement.removeAttribute('data-ag-model-key');
            tNode.parentElement.removeAttribute('data-ag-model-key-val');
          }
        }
      }
    }

    // =========================================================================
    // 原生简体中文下的定点微创汉化兜底（Issue #111 模型菜单 Orchestrator & 用量限额漏翻补齐）
    // 严格遵守：
    //  1. 仅在 suspendDomI18n + 简体中文 + 开启「自定义汉化优化」(polishOn) 时启用；关闭时完全退回官方原貌。
    //  2. 主聊天区 ([data-testid="conversation-view"])、编辑器、终端、PDF 区 0 监听、0 回调，不破坏 v6.5 零扫描性能。
    //  3. 仅接管模型选择器（底部胶囊 + 弹出菜单/子菜单）与用量配额视图（弹出浮层 + 设置页用量区），支持 user/i18n.override.json。
    // =========================================================================
    const TARGETED_POLISH_TRIGGER_SEL =
      '[data-testid="model-selector-trigger"], [data-testid="models-quota-section"], .settings-modal-container [data-testid*="quota"], .settings-modal-container [data-testid*="usage"]';
    const TARGETED_POLISH_PORTAL_SEL =
      '[data-radix-popper-content-wrapper], [data-radix-menu-content], [data-select-popup], [role="menu"], [role="listbox"], [role="tooltip"], [data-slot="tooltip-content"], [data-slot="tooltip-popup"], [data-slot="tooltip-positioner"]';
    const TARGETED_POLISH_HEAVY_DESC_SEL =
      '#root, #app, .monaco-workbench, .agy-home, [data-testid="conversation-view"], [id="antigravity.agentSidePanelInputBox"], [data-markdown-root], .monaco-editor, .monaco-diff-editor, .xterm, .pdf-sdk-root';
    const TARGETED_POLISH_CONTENT_ANC_SEL =
      '[data-markdown-root], .monaco-editor, .monaco-diff-editor, .xterm, .pdf-sdk-root, [data-mention-menu]';
    const TARGETED_POLISH_HEAVY_ANC_SEL = `[data-testid="conversation-view"], ${TARGETED_POLISH_CONTENT_ANC_SEL}`;
    const TARGETED_POLISH_TOOLTIP_EXCL_SEL =
      '[role="menu"], [role="listbox"], [role="dialog"], [role="alertdialog"], [role="status"], [role="alert"], [role="log"], [aria-live], [data-mention-menu], input, textarea';
    const TARGETED_POLISH_HOVER_SCOPE_SEL =
      '[role="menu"], [role="listbox"], [data-radix-menu-content], [data-radix-popper-content-wrapper], [data-floating-ui-portal], [data-base-ui-portal]';
    const TARGETED_POLISH_FLOATING_SIGNAL_SEL =
      '[role="tooltip"], [data-slot*="tooltip"], [data-side], [data-align], [data-floating-ui-focusable], [data-radix-popper-content-wrapper]';
    const TARGETED_POLISH_LIVE_BANNER_SEL =
      '[role="status"], [role="alert"], [role="log"], [role="region"], [role="banner"], [aria-live]';
    const TARGETED_POLISH_PLUGIN_TOOLTIP_IDS = new Set([
      'ag-live-metrics-tooltip',
      'ag-quota-tooltip',
      'ag-theme-btn-tooltip',
      'ag-composer-quota-tooltip'
    ]);
    const TARGETED_APP_ROOT_TAG_OR_ID_RE = /^(?:root|app|workbench)$/i;

    function isDisallowedTargetedAncestor(el, allowInsideConversationView = false) {
      if (!el) return false;
      if (isPdfSubtree(el)) return true;
      const ancSel = allowInsideConversationView ? TARGETED_POLISH_CONTENT_ANC_SEL : TARGETED_POLISH_HEAVY_ANC_SEL;
      return Boolean(el.closest && el.closest(ancSel));
    }

    let targetedBodyPortalObs = null;
    let targetedSubtreeObs = null;
    let targetedObservedSet = new WeakSet();
    let targetedShallowPortalSet = new WeakSet();
    let targetedInteractionBound = false;
    let targetedSyncRafId = null;
    const targetedDirtySet = new Set();
    let targetedMicrotaskQueued = false;

    function flushTargetedDirtyNodes() {
      targetedMicrotaskQueued = false;
      if (!window.__ag_i18n_targeted_polish_active) {
        targetedDirtySet.clear();
        return;
      }
      if (targetedDirtySet.size === 0) return;
      const nodes = Array.from(targetedDirtySet);
      targetedDirtySet.clear();
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (!n || !n.isConnected) continue;
        const probeEl = n.nodeType === 3 ? n.parentElement : n;
        const inModelTrigger = Boolean(
          probeEl && probeEl.closest && probeEl.closest('[data-testid="model-selector-trigger"]')
        );
        if (probeEl && isDisallowedTargetedAncestor(probeEl, inModelTrigger)) {
          continue;
        }
        try {
          scanAndTranslate(n);
        } catch (e) {}
      }
    }

    function enqueueTargetedDirtyNode(node) {
      if (!node) return;
      targetedDirtySet.add(node);
      if (!targetedMicrotaskQueued) {
        targetedMicrotaskQueued = true;
        if (typeof queueMicrotask === 'function') {
          queueMicrotask(flushTargetedDirtyNodes);
        } else {
          Promise.resolve().then(flushTargetedDirtyNodes);
        }
      }
    }

    function isAppWorkbenchRootEl(el) {
      if (!el || el.nodeType !== 1) return false;
      const id = (el.getAttribute && el.getAttribute('id')) || '';
      if (id && TARGETED_APP_ROOT_TAG_OR_ID_RE.test(id)) return true;
      if (el.classList && el.classList.contains('monaco-workbench')) return true;
      if (el.tagName === 'MAIN') return true;
      return false;
    }

    function isPluginOrExcludedTooltipEl(el) {
      if (!el || el.nodeType !== 1) return false;
      if (el.id && TARGETED_POLISH_PLUGIN_TOOLTIP_IDS.has(el.id)) return true;
      if (el.hasAttribute && (el.hasAttribute('data-ag-plugin-ui') || el.hasAttribute('data-ag-no-i18n'))) {
        return true;
      }
      if (el.closest && el.closest('[data-ag-plugin-ui], [data-ag-no-i18n]')) return true;
      return false;
    }

    function isFloatingPortalWrapperEl(el) {
      return Boolean(
        el &&
          el.hasAttribute &&
          (el.hasAttribute('data-floating-ui-portal') || el.hasAttribute('data-base-ui-portal'))
      );
    }

    function hasDirectBodyFloatingTooltipSignal(el) {
      if (!el || el.nodeType !== 1) return false;
      if (el.matches && el.matches(TARGETED_POLISH_LIVE_BANNER_SEL)) return false;
      if (el.matches && el.matches(TARGETED_POLISH_FLOATING_SIGNAL_SEL)) return true;
      if (el.querySelector && el.querySelector(TARGETED_POLISH_FLOATING_SIGNAL_SEL)) return true;
      const st = el.style;
      if (st && (st.position === 'fixed' || st.position === 'absolute' || Boolean(st.transform))) {
        return true;
      }
      return false;
    }

    function isIsolatedFloatingTooltipPortal(el) {
      if (!el || el.nodeType !== 1 || el === document.body || el === document.documentElement) return false;
      if (isAppWorkbenchRootEl(el) || isPdfSubtree(el) || isPluginOrExcludedTooltipEl(el)) return false;
      const tag = el.tagName ? el.tagName.toUpperCase() : '';
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'LINK' || tag === 'NOSCRIPT' || tag === 'TEMPLATE') {
        return false;
      }
      const p = el.parentElement;
      const isFloatingUiChild = isFloatingPortalWrapperEl(p);
      const isDirectBodyFloating = p === document.body && hasDirectBodyFloatingTooltipSignal(el);
      if (!isFloatingUiChild && !isDirectBodyFloating) return false;
      if (el.matches && el.matches(TARGETED_POLISH_LIVE_BANNER_SEL)) return false;
      if (el.closest && el.closest(TARGETED_POLISH_HEAVY_ANC_SEL)) return false;
      if (el.querySelector && (el.querySelector(TARGETED_POLISH_HEAVY_DESC_SEL) || el.querySelector(TARGETED_POLISH_TOOLTIP_EXCL_SEL))) {
        return false;
      }
      const txt = String(el.textContent || '').trim();
      return txt.length > 0 && txt.length <= 400;
    }

    function isIsolatedTargetedSurface(el) {
      if (!el || el.nodeType !== 1 || el === document.body || el === document.documentElement) return false;
      if (isAppWorkbenchRootEl(el) || isPdfSubtree(el) || isPluginOrExcludedTooltipEl(el)) return false;
      if (el.matches && el.matches(TARGETED_POLISH_TRIGGER_SEL)) {
        const allowInsideConversationView = Boolean(el.matches('[data-testid="model-selector-trigger"]'));
        if (isDisallowedTargetedAncestor(el, allowInsideConversationView)) return false;
        return true;
      }
      if (el.matches && el.matches(TARGETED_POLISH_PORTAL_SEL)) {
        if (isDisallowedTargetedAncestor(el, false)) return false;
        if (el.querySelector && el.querySelector(TARGETED_POLISH_HEAVY_DESC_SEL)) return false;
        return true;
      }
      if (isIsolatedFloatingTooltipPortal(el)) {
        return true;
      }
      return false;
    }

    function observeAndScanTargetedSurface(el) {
      if (!el || el.nodeType !== 1 || !el.isConnected) return;
      if (!isIsolatedTargetedSurface(el)) return;
      if (targetedObservedSet.has(el)) return;
      if (targetedSubtreeObs) {
        targetedObservedSet.add(el);
        try {
          targetedSubtreeObs.observe(el, I18N_OBS_OPTS);
        } catch (e) {}
      }
      try {
        scanAndTranslate(el);
      } catch (e) {}
    }

    function inspectCandidateForTargetedPolish(rootEl) {
      if (!rootEl || rootEl.nodeType !== 1 || !rootEl.isConnected || isPdfSubtree(rootEl)) return;
      if (isIsolatedTargetedSurface(rootEl)) {
        observeAndScanTargetedSurface(rootEl);
        return;
      }
      // 若是直接挂在 body 下的非主应用顶层 Portal 包装层（如 <div data-floating-ui-portal>），
      // 仅用 { childList: true, subtree: false } 浅观察 1 层直接子元素挂载，严禁对未知空壳挂 subtree: true！
      if (
        rootEl.parentElement === document.body &&
        !isAppWorkbenchRootEl(rootEl) &&
        !isPluginOrExcludedTooltipEl(rootEl) &&
        rootEl.tagName !== 'SCRIPT' &&
        rootEl.tagName !== 'STYLE' &&
        rootEl.tagName !== 'LINK' &&
        !(rootEl.querySelector && rootEl.querySelector(TARGETED_POLISH_HEAVY_DESC_SEL)) &&
        targetedBodyPortalObs &&
        !targetedShallowPortalSet.has(rootEl)
      ) {
        targetedShallowPortalSet.add(rootEl);
        try {
          targetedBodyPortalObs.observe(rootEl, { childList: true, subtree: false });
        } catch (e) {}
      }
      if (!rootEl.querySelectorAll) return;
      const triggers = rootEl.querySelectorAll(TARGETED_POLISH_TRIGGER_SEL) || [];
      for (let i = 0; i < triggers.length; i++) {
        observeAndScanTargetedSurface(triggers[i]);
      }
      const portals = rootEl.querySelectorAll(TARGETED_POLISH_PORTAL_SEL) || [];
      for (let i = 0; i < portals.length; i++) {
        observeAndScanTargetedSurface(portals[i]);
      }
      if (isFloatingPortalWrapperEl(rootEl) && rootEl.children) {
        for (let i = 0; i < rootEl.children.length; i++) {
          const ch = rootEl.children[i];
          if (isIsolatedFloatingTooltipPortal(ch)) {
            observeAndScanTargetedSurface(ch);
          }
        }
      }
    }

    function syncMountedTargetedSurfacesNow() {
      if (!document.body || !window.__ag_i18n_targeted_polish_active) return;
      if (typeof document.body.querySelectorAll !== 'function') return;
      const triggers = document.body.querySelectorAll(TARGETED_POLISH_TRIGGER_SEL) || [];
      for (let i = 0; i < triggers.length; i++) {
        observeAndScanTargetedSurface(triggers[i]);
      }
      const portals = document.body.querySelectorAll(TARGETED_POLISH_PORTAL_SEL) || [];
      for (let i = 0; i < portals.length; i++) {
        observeAndScanTargetedSurface(portals[i]);
      }
      const bodyChildren = document.body.children || [];
      for (let i = 0; i < bodyChildren.length; i++) {
        const ch = bodyChildren[i];
        if (!ch || ch.nodeType !== 1) continue;
        if (isIsolatedFloatingTooltipPortal(ch)) {
          observeAndScanTargetedSurface(ch);
        } else if (isFloatingPortalWrapperEl(ch) && ch.children) {
          for (let j = 0; j < ch.children.length; j++) {
            const sub = ch.children[j];
            if (isIsolatedFloatingTooltipPortal(sub)) {
              observeAndScanTargetedSurface(sub);
            }
          }
        }
      }
    }

    function onTargetedHoverInteraction(e) {
      if (!window.__ag_i18n_targeted_polish_active) return;
      const t = e && e.target;
      if (t && t.closest && t.closest(TARGETED_POLISH_HOVER_SCOPE_SEL)) {
        onTargetedUserInteraction();
      }
    }

    function onTargetedUserInteraction() {
      if (!window.__ag_i18n_targeted_polish_active || targetedSyncRafId !== null) return;
      const sched = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn) => setTimeout(fn, 16);
      targetedSyncRafId = sched(() => {
        targetedSyncRafId = null;
        syncMountedTargetedSurfacesNow();
      });
    }

    function stopTargetedPolishOverlay() {
      window.__ag_i18n_targeted_polish_active = false;
      targetedDirtySet.clear();
      if (targetedSyncRafId !== null) {
        try {
          if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(targetedSyncRafId);
          else clearTimeout(targetedSyncRafId);
        } catch (e) {}
        targetedSyncRafId = null;
      }
      if (targetedBodyPortalObs) {
        try {
          targetedBodyPortalObs.disconnect();
        } catch (e) {}
        targetedBodyPortalObs = null;
      }
      if (targetedSubtreeObs) {
        try {
          targetedSubtreeObs.disconnect();
        } catch (e) {}
        targetedSubtreeObs = null;
      }
      targetedObservedSet = new WeakSet();
      targetedShallowPortalSet = new WeakSet();
      if (targetedInteractionBound && typeof document !== 'undefined') {
        try {
          document.removeEventListener('pointerdown', onTargetedUserInteraction, true);
          document.removeEventListener('click', onTargetedUserInteraction, true);
          document.removeEventListener('pointerover', onTargetedHoverInteraction, true);
          if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
            window.removeEventListener('popstate', onTargetedUserInteraction);
          }
        } catch (e) {}
        targetedInteractionBound = false;
      }
    }

    function startTargetedPolishOverlay() {
      if (!document.body || typeof MutationObserver === 'undefined') return;
      window.__ag_i18n_targeted_polish_active = true;
      if (!targetedSubtreeObs) {
        targetedSubtreeObs = new MutationObserver((mutations) => {
          if (!window.__ag_i18n_targeted_polish_active) return;
          const activeVer = typeof getActiveI18nRenderVer === 'function' ? getActiveI18nRenderVer() : PATCH_VERSION;
          const batchSafeSet = new Set();
          for (let i = 0; i < mutations.length; i++) {
            const m = mutations[i];
            if (m.type === 'characterData') {
              const t = m.target;
              if (!t) continue;
              const rec = origTextMap.get(t);
              if (rec && rec.lastVal === t.nodeValue && rec.ver === activeVer) continue;
              if (t.parentElement && !isPdfSubtree(t.parentElement) && !isExcludedElement(t.parentElement, batchSafeSet)) {
                enqueueTargetedDirtyNode(t);
              }
            } else if (m.type === 'attributes') {
              const el = m.target;
              const attr = m.attributeName;
              if (!el || el.nodeType !== 1 || !attr) continue;
              if (attr !== 'title' && attr !== 'placeholder' && attr !== 'aria-label') continue;
              if (isPdfSubtree(el)) continue;
              const origDataAttr = 'data-ag-orig-' + attr;
              if (
                el['__ag_attr_ver_' + attr] === activeVer &&
                el.getAttribute(origDataAttr + '-last') === el.getAttribute(attr)
              ) {
                continue;
              }
              if (canTranslateElementAttrs(el, batchSafeSet)) {
                try {
                  translateSingleAttr(el, attr, origDataAttr, resolveAttrTranslation);
                } catch (e) {}
              }
            } else if (m.type === 'childList' && m.addedNodes.length > 0) {
              if (m.target && m.target.nodeType === 1 && isPdfSubtree(m.target)) continue;
              for (let j = 0; j < m.addedNodes.length; j++) {
                const n = m.addedNodes[j];
                if (!n) continue;
                if (n.nodeType === 1) {
                  if (isPdfSubtree(n)) continue;
                  enqueueTargetedDirtyNode(n);
                } else if (n.nodeType === 3) {
                  if (n.parentElement && isPdfSubtree(n.parentElement)) continue;
                  enqueueTargetedDirtyNode(n);
                }
              }
            }
          }
        });
      }
      if (!targetedBodyPortalObs) {
        targetedBodyPortalObs = new MutationObserver((mutations) => {
          if (!window.__ag_i18n_targeted_polish_active) return;
          for (let i = 0; i < mutations.length; i++) {
            const m = mutations[i];
            if (m.type !== 'childList' || !m.addedNodes) continue;
            for (let j = 0; j < m.addedNodes.length; j++) {
              const n = m.addedNodes[j];
              if (n && n.nodeType === 1) {
                inspectCandidateForTargetedPolish(n);
              }
            }
          }
        });
        try {
          targetedBodyPortalObs.observe(document.body, { childList: true, subtree: false });
        } catch (e) {}
      }
      if (!targetedInteractionBound && typeof document !== 'undefined') {
        try {
          document.addEventListener('pointerdown', onTargetedUserInteraction, true);
          document.addEventListener('click', onTargetedUserInteraction, true);
          document.addEventListener('pointerover', onTargetedHoverInteraction, true);
          if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('popstate', onTargetedUserInteraction);
          }
          targetedInteractionBound = true;
        } catch (e) {}
      }
      syncMountedTargetedSurfacesNow();
    }

    window.__ag_i18n_targeted_cleanup = stopTargetedPolishOverlay;
    if (Array.isArray(window.__ag_cleanup_fns)) {
      window.__ag_cleanup_fns.push(() => {
        stopTargetedPolishOverlay();
        if (document.body && document.body.querySelectorAll) {
          document.body.querySelectorAll('[data-ag-model-key="orchestrator"], [data-ag-model-key-val]').forEach((el) => {
            el.removeAttribute('data-ag-model-key');
            el.removeAttribute('data-ag-model-key-val');
          });
        }
      });
    }

    let lastAppliedDomI18nSig = '';
    function applyI18nDomState(forceReconcile = false) {
      if (!document.body) return;
      if (isEffectiveSimplifiedChinese() && !polishedZhById && !IS_SWARM_PLUGIN_FRAME) {
        ensureOfficialCatalogsLoaded();
      }
      if (window.__ag_catalog_overlay_state) {
        window.__ag_catalog_overlay_state.polishEnabled = isI18nPolishEnabled();
      }
      const officialSwitchOn = isOfficialLanguageSwitchActive();
      const zhSimp = isEffectiveSimplifiedChinese();
      const polishOn = isI18nPolishEnabled();
      const curStateSig = `${PATCH_VERSION}|off:${officialSwitchOn ? 1 : 0}|host:${getHostNativeLocale()}|zh:${zhSimp ? 1 : 0}|pol:${polishOn ? 1 : 0}|cat:${polishedZhById ? 1 : 0}`;
      const stateChanged = forceReconcile || curStateSig !== lastAppliedDomI18nSig;
      if (stateChanged) {
        lastAppliedDomI18nSig = curStateSig;
        bumpI18nRenderEpoch();
      }

      const suspendDomI18n = !zhSimp || officialSwitchOn || isHostNativeNonEnLocale();
      window.__ag_i18n_dom_scanning_active = !suspendDomI18n;
      if (suspendDomI18n) {
        dirtyRoots.clear();
        pending = false;
        if (flushRafId) {
          try {
            cancelAnimationFrame(flushRafId);
          } catch (e) {}
          flushRafId = null;
        }
        if (fallbackTimer) {
          clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
        if (window.__ag_i18n_observer) {
          try {
            window.__ag_i18n_observer.disconnect();
          } catch (e) {}
        }
        if (IS_SWARM_PLUGIN_FRAME) {
          if (zhSimp && polishOn) {
            if (swarmShieldCleanups.length === 0) {
              installSwarmDomShields();
            } else {
              for (let i = 0; i < swarmShieldRefreshers.length; i++) {
                try {
                  swarmShieldRefreshers[i]();
                } catch (e) {}
              }
            }
          } else {
            if (swarmShieldCleanups.length === 0 && typeof window.__ag_cleanup_swarm_dom_shields === 'function') {
              try {
                window.__ag_cleanup_swarm_dom_shields(true);
              } catch (e) {}
            }
            for (let i = 0; i < swarmShieldRefreshers.length; i++) {
              try {
                swarmShieldRefreshers[i]();
              } catch (e) {}
            }
            restoreAllTranslations(document.body);
          }
        } else if (stateChanged) {
          if (isHostNativeSimplifiedChineseLocale()) {
            if (polishedZhById) {
              reconcileMountedCatalogDomOnce(polishOn ? 'polished-zh' : 'official-zh');
            } else if (!polishOn) {
              restoreAllTranslations(document.body);
            }
          } else {
            restoreAllTranslations(document.body);
            if (!isHostNativeNonEnLocale() && polishedZhById) {
              reconcileMountedCatalogDomOnce('en');
            }
          }
        }
        const shouldRunTargetedNativePolish = Boolean(
          !IS_SWARM_PLUGIN_FRAME && zhSimp && polishOn && isHostNativeSimplifiedChineseLocale()
        );
        if (shouldRunTargetedNativePolish) {
          startTargetedPolishOverlay();
        } else {
          stopTargetedPolishOverlay();
        }
      } else {
        stopTargetedPolishOverlay();
        if (IS_SWARM_PLUGIN_FRAME) {
          if (polishOn) {
            if (swarmShieldCleanups.length === 0) {
              installSwarmDomShields();
            } else {
              for (let i = 0; i < swarmShieldRefreshers.length; i++) {
                try {
                  swarmShieldRefreshers[i]();
                } catch (e) {}
              }
            }
          } else {
            if (swarmShieldCleanups.length === 0 && typeof window.__ag_cleanup_swarm_dom_shields === 'function') {
              try {
                window.__ag_cleanup_swarm_dom_shields(true);
              } catch (e) {}
            }
            for (let i = 0; i < swarmShieldRefreshers.length; i++) {
              try {
                swarmShieldRefreshers[i]();
              } catch (e) {}
            }
            restoreAllTranslations(document.body);
          }
        }
        if (stateChanged) {
          if (!IS_SWARM_PLUGIN_FRAME && polishedZhById) {
            reconcileMountedCatalogDomOnce(polishOn ? 'polished-zh' : 'official-zh');
          }
          if (!IS_SWARM_PLUGIN_FRAME || polishOn) {
            try {
              scanAndTranslate(document.body);
            } catch (e) {}
          }
        }
        if (window.__ag_i18n_observer && (!IS_SWARM_PLUGIN_FRAME || polishOn)) {
          try {
            window.__ag_i18n_observer.disconnect();
            window.__ag_i18n_observer.observe(document.body, I18N_OBS_OPTS);
          } catch (e) {}
        }
      }
      if (typeof window.__ag_sync_warm_night_btn_fn === 'function') {
        window.__ag_sync_warm_night_btn_fn();
      }
    }
    window.__ag_apply_i18n_dom_state = applyI18nDomState;

    if (document.body) {
      if (!isUiEnglish() && !isHostNativeNonEnLocale()) {
        try {
          const restoredRootSelector = '.code-line .line-content, .code-line .token, .view-lines';
          const excludedCodeNodes = document.body.querySelectorAll(restoredRootSelector);
          for (let i = 0; i < excludedCodeNodes.length; i++) {
            const codeNode = excludedCodeNodes[i];
            if (codeNode.parentElement && codeNode.parentElement.closest(restoredRootSelector)) {
              continue;
            }
            restoreAllTranslations(codeNode);
          }
        } catch (e) {}
      }
      applyI18nDomState();
    }
  } else {
    if (window.__ag_cm_translate_listener) {
      try {
        document.removeEventListener('__ag_cm_req', window.__ag_cm_translate_listener);
      } catch (e) {}
      window.__ag_cm_translate_listener = null;
    }
    window.__ag_translate_context_menu_items = null;
    window.__ag_lookup_user_override = null;
    if (IS_SWARM_PLUGIN_FRAME && typeof window.__ag_cleanup_swarm_dom_shields === 'function') {
      try {
        window.__ag_cleanup_swarm_dom_shields(true);
      } catch (e) {}
    }
    window.__ag_apply_i18n_dom_state = () => {
      if (document.body) restoreAllTranslations(document.body);
    };
    if (document.body) {
      restoreAllTranslations(document.body);
    }
  }

  // 若由 Page.addScriptToEvaluateOnNewDocument 在 <head> 早期触发（此时 document.body === null），
  // 挂载单次 DOMContentLoaded 钩子，确保样式排在原生 <link> 之后，并在 body 就绪后完成监听挂载
  if (document.body) {
    window.__ag_body_ready = true;
  } else {
    window.__ag_body_ready = false;
    window.__ag_dcl_handler = () => {
      window.__ag_dcl_handler = null;
      ensureStylesAtEndOfHead();
      if (document.body) {
        if (window.__ag_theme_mode_observer) {
          try {
            window.__ag_theme_mode_observer.observe(document.body, {
              attributes: true,
              attributeFilter: ['class']
            });
          } catch (e) {}
        } else if (typeof MutationObserver !== 'undefined') {
          try {
            const modeObs = new MutationObserver(() => {
              if (typeof window.__ag_sync_preset_fn === 'function') {
                window.__ag_sync_preset_fn();
              }
            });
            modeObs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
            if (document.documentElement) {
              modeObs.observe(document.documentElement, {
                attributes: true,
                attributeFilter: ['class', 'style', 'data-theme']
              });
            }
            window.__ag_theme_mode_observer = modeObs;
          } catch (e) {}
        }
      }
      syncChuanbanPreset();
      if (typeof window.__ag_ensure_warm_night_btn_fn === 'function' && document.body) {
        if (window.__ag_appearance_toggle_observer) {
          try {
            window.__ag_appearance_toggle_observer.disconnect();
            window.__ag_appearance_toggle_observer.observe(document.body, { childList: true, subtree: true });
          } catch (e) {}
        }
        window.__ag_ensure_warm_night_btn_fn(document);
      }
      ensureMetricsDomObserver();
      checkRouteAndMountMetrics();
      if (typeof window.__ag_sync_token_analytics_fn === 'function' && document.body) {
        try {
          window.__ag_sync_token_analytics_fn();
        } catch (e) {}
      }
      if (typeof window.__ag_apply_i18n_dom_state === 'function' && document.body) {
        window.__ag_apply_i18n_dom_state();
      } else if (document.body) {
        restoreAllTranslations(document.body);
      }
      window.__ag_body_ready = true;
    };
    window.addEventListener('DOMContentLoaded', window.__ag_dcl_handler, { once: true });
  }


  /* __AG_TOKEN_ANALYTICS_JS_START__ */
  // v6.2.0 Lightweight Launcher: Settings Sidebar "Token 统计 ↗" -> Native Zero-CDP Aux-Pane Sidecar
  cleanupTokenAnalyticsDom();
  if (!IS_SWARM_PLUGIN_FRAME && ENABLED && MODULES.tokenAnalytics !== false && boot.tokenSidecarInstalled !== false) {
    let taAuxTimer = 0;
    const isVisEl = (el) => {
      if (!el || !el.isConnected) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const isOnScreenEl = (el) => {
      if (!el || !el.isConnected) return false;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      const vw = window.innerWidth || document.documentElement?.clientWidth || 0;
      const vh = window.innerHeight || document.documentElement?.clientHeight || 0;
      if (vw > 0 && (r.right <= 1 || r.left >= vw - 1)) return false;
      if (vh > 0 && (r.bottom <= 1 || r.top >= vh - 1)) return false;
      return true;
    };

    const openTokenAnalyticsInAuxPane = () => {
      if (taAuxTimer) {
        clearTimeout(taAuxTimer);
        taAuxTimer = 0;
      }

      const isTokenAnalyticsMatch = (idLike, textLike) => {
        const id = String(idLike || '').toLowerCase();
        const txt = String(textLike || '').trim().toLowerCase();
        return (
          id.includes('token_analytics') ||
          id.includes('chuanban-token-analytics') ||
          txt === 'token analytics' ||
          txt === 'token 统计' ||
          txt.includes('token analytics') ||
          txt.includes('token 统计')
        );
      };

      const findOpenDialog = () => {
        const dialogs = document.querySelectorAll('[role="dialog"]:not([data-closed]):not([hidden])');
        for (let i = 0; i < dialogs.length; i++) {
          if (isOnScreenEl(dialogs[i])) return dialogs[i];
        }
        return null;
      };

      const dismissDialog = (dlg) => {
        if (!dlg) return;
        try {
          dlg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
        } catch (e) {}
      };

      const initialDialog = findOpenDialog();
      if (initialDialog) {
        dismissDialog(initialDialog);
      }

      let ticks = 0;
      let toggledAt = 0;
      let clickedNewTabAt = 0;
      let clickedExtMenuAt = 0;
      let typedSearchAt = 0;
      let retriedCloseAt = 0;
      let navigatedGlobalAt = 0;
      let closedStaleTabAt = 0;

      const isStaleLegacyRootTabId = (idLike) =>
        /(?:chuanban-token-analytics|token_analytics).*__\/$/i.test(String(idLike || '').trim());

      const stepOpen = () => {
        taAuxTimer = 0;
        ticks += 1;
        const now = Date.now();

        // Wait for Base UI Settings modal to exit & release inert/focus-lock before clicking controls
        const activeDialog = findOpenDialog();
        if (activeDialog && ticks <= 10) {
          if (ticks >= 3 && now - retriedCloseAt > 180) {
            retriedCloseAt = now;
            const closeBtn = activeDialog.querySelector(
              'button[aria-label="Close"], button[aria-label="关闭"], button[data-testid*="close"]'
            );
            if (closeBtn && isOnScreenEl(closeBtn)) {
              closeBtn.click();
            } else {
              dismissDialog(activeDialog);
            }
          }
          taAuxTimer = setTimeout(stepOpen, 75);
          return;
        }

        const pathname = String((window.location && window.location.pathname) || '');
        if (/^\/view\//i.test(pathname) && decodeURIComponent(pathname).includes('chuanban-token-analytics')) {
          return;
        }

        const toggleBtn =
          document.querySelector('button[data-testid="toggle-aux-sidebar"]') ||
          document.querySelector('button[data-testid="mobile-toggle-aux-sidebar"]');
        const strip = document.querySelector('[data-side-panel-strip]');
        const searchInput = document.querySelector('input[data-testid="new-tab-search-input"]');

        // In Antigravity 2.37.0, Home screen (`/` with `div.agy-home`, no active conversation) does NOT mount
        // a right-side `aux_pane` (`toggle-aux-sidebar` only exists inside `/c/<cid>` conversation routes).
        // When no `aux_pane` exists on the current route, open the native full-pane `/view/sidecar/...` view immediately!
        const hasAuxPaneOnRoute = Boolean(
          (toggleBtn && isVisEl(toggleBtn)) || (strip && isOnScreenEl(strip)) || /^\/c\//.test(pathname)
        );
        if (!hasAuxPaneOnRoute) {
          const sidebarItem = document.querySelector(
            '[data-testid="plugin-sidebar-item"][data-sidecar-id*="chuanban-token-analytics"]'
          );
          if (sidebarItem && isOnScreenEl(sidebarItem)) {
            sidebarItem.click();
            return;
          }
          if (now - navigatedGlobalAt > 600) {
            navigatedGlobalAt = now;
            try {
              const curUrl = new URL(window.location.href);
              const proj = curUrl.searchParams.get('project');
              const targetHref = `/view/${encodeURIComponent(
                'sidecar/chuanban-token-analytics/token_analytics:/global'
              )}${proj ? `?project=${encodeURIComponent(proj)}` : ''}`;
              window.history.pushState(window.history.state, '', targetHref);
              window.dispatchEvent(new PopStateEvent('popstate'));
            } catch (e) {}
          }
          if (ticks < 12) taAuxTimer = setTimeout(stepOpen, 95);
          return;
        }

        const toggleExpandedAttr = toggleBtn ? toggleBtn.getAttribute('aria-expanded') : null;
        const panelOpen =
          toggleExpandedAttr === 'false'
            ? false
            : Boolean(toggleExpandedAttr === 'true' || isOnScreenEl(strip) || isOnScreenEl(searchInput));

        if (panelOpen && strip && isOnScreenEl(strip)) {
          const activeId = String(strip.getAttribute('data-active-tab-id') || '').toLowerCase();
          if (
            (activeId.includes('token_analytics') || activeId.includes('chuanban-token-analytics')) &&
            !isStaleLegacyRootTabId(activeId)
          ) {
            return;
          }
          const tabs = strip.querySelectorAll('[data-tab-id]');
          for (let i = 0; i < tabs.length; i++) {
            const tabEl = tabs[i];
            if (!isOnScreenEl(tabEl)) continue;
            const rawTabId = tabEl.getAttribute('data-tab-id');
            if (isStaleLegacyRootTabId(rawTabId)) {
              if (now - closedStaleTabAt > 600) {
                closedStaleTabAt = now;
                const tabRoot = tabEl.closest('[data-tab-id]') || tabEl;
                const staleCloseBtn = tabRoot.querySelector(
                  'button[aria-label*="Close"], button[aria-label*="关闭"], button[data-testid*="close"]'
                );
                if (staleCloseBtn && isOnScreenEl(staleCloseBtn)) {
                  staleCloseBtn.click();
                }
              }
              continue;
            }
            if (isTokenAnalyticsMatch(rawTabId, tabEl.textContent)) {
              (tabEl.closest('button, [role="tab"]') || tabEl).click();
              return;
            }
          }
        }

        if (!panelOpen) {
          if (toggleBtn && isOnScreenEl(toggleBtn) && now - toggledAt > 650) {
            toggledAt = now;
            toggleBtn.click();
          }
          if (ticks < 45) taAuxTimer = setTimeout(stepOpen, 95);
          return;
        }

        // Tier 1: 2.36.0/2.37.0 New Tab search launcher (`newTab__empty`)
        if (searchInput && isOnScreenEl(searchInput)) {
          const opts = document.querySelectorAll(
            'button[data-testid^="new-tab-result-"], [role="listbox"] button[role="option"]'
          );
          for (let i = 0; i < opts.length; i++) {
            const opt = opts[i];
            if (!isOnScreenEl(opt)) continue;
            if (isTokenAnalyticsMatch(opt.getAttribute('data-testid'), opt.textContent)) {
              opt.click();
              return;
            }
          }
          if (now - typedSearchAt > 550) {
            typedSearchAt = now;
            try {
              const prevVal = searchInput.value;
              const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
              // 'Token' matches both Chinese "Token 统计" and English "Token Analytics"
              const queryText = 'Token';
              if (setter) setter.call(searchInput, queryText);
              else searchInput.value = queryText;
              if (searchInput._valueTracker && typeof searchInput._valueTracker.setValue === 'function') {
                searchInput._valueTracker.setValue(prevVal);
              }
              searchInput.dispatchEvent(new Event('input', { bubbles: true }));
            } catch (e) {}
          }
          if (ticks < 45) taAuxTimer = setTimeout(stepOpen, 75);
          return;
        }

        // Tier 2: Already-open submenu / dropdown plugin item
        const pluginMenuItems = document.querySelectorAll(
          '[data-testid="plugins-submenu-mcp-app-item"], [role="menuitem"], [role="option"]'
        );
        for (let i = 0; i < pluginMenuItems.length; i++) {
          const item = pluginMenuItems[i];
          if (!isOnScreenEl(item)) continue;
          if (isTokenAnalyticsMatch(item.getAttribute('data-testid'), item.textContent)) {
            item.click();
            return;
          }
        }

        // Open New Tab inside an already-open side panel (exact 2.36-2.39/Insiders testid `side-panel-new-tab-button`;
        // Insiders capitalized aria-label from "New tab" -> "New Tab", so match case-insensitively)
        const newTabBtn =
          document.querySelector('button[data-testid="side-panel-new-tab-button"]') ||
          (strip &&
            strip.querySelector(
              'button[data-testid="side-panel-new-tab-button"], button[data-testid="side-panel-new-tab"], button[aria-label*="New tab" i], button[aria-label*="新标签"]'
            )) ||
          document.querySelector('button[data-testid="side-panel-new-tab"]');
        if (newTabBtn && isOnScreenEl(newTabBtn) && now - clickedNewTabAt > 650) {
          clickedNewTabAt = now;
          newTabBtn.click();
          if (ticks < 45) taAuxTimer = setTimeout(stepOpen, 85);
          return;
        }

        // Tier 3: Extensions submenu / classic aux-panel plus dropdown fallback
        const extSubTrigger =
          document.querySelector('[data-testid="plugins-submenu-trigger"]') ||
          document.querySelector('button[data-testid="new-tab-card-extensions"]');
        if (extSubTrigger && isOnScreenEl(extSubTrigger) && now - clickedExtMenuAt > 550) {
          clickedExtMenuAt = now;
          try {
            extSubTrigger.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
          } catch (e) {}
          extSubTrigger.click();
          if (ticks < 45) taAuxTimer = setTimeout(stepOpen, 85);
          return;
        }

        // Legacy 2.35/2.36 fallback (removed in 2.39+/Insiders where `side-panel-new-tab-button` handles all tabs)
        const plusDropdown = document.querySelector('[data-testid="aux-panel-plus-dropdown-trigger"]');
        if (plusDropdown && isOnScreenEl(plusDropdown) && now - clickedNewTabAt > 650) {
          clickedNewTabAt = now;
          plusDropdown.click();
        }

        if (ticks < 45) taAuxTimer = setTimeout(stepOpen, 95);
      };

      // Give Settings modal a clean ~95ms exit beat when open (matching Amark launcher), or start promptly if no dialog
      taAuxTimer = setTimeout(stepOpen, initialDialog ? 95 : 16);
    };
    window.__ag_open_token_analytics_sidecar = openTokenAnalyticsInAuxPane;

    // Remove legacy Settings modal sidebar "Token 统计 ↗" shortcut if left over from an earlier hot-reload
    const legacySettingsNavBtn = document.getElementById('ag-token-analytics-nav-btn');
    if (legacySettingsNavBtn) legacySettingsNavBtn.remove();

    window.__ag_cleanup_fns.push(() => {
      if (taAuxTimer) clearTimeout(taAuxTimer);
      window.__ag_open_token_analytics_sidecar = null;
      const navBtn = document.getElementById('ag-token-analytics-nav-btn');
      if (navBtn) navBtn.remove();
      const quotaBtn = document.getElementById('ag-quota-panel-token-btn');
      if (quotaBtn) quotaBtn.remove();
    });
  }
  /* __AG_TOKEN_ANALYTICS_JS_END__ */
  /* __AG_CONTEXT_MENU_JS_START__ */
  if (!IS_SWARM_PLUGIN_FRAME && window.top === window && ENABLED && MODULES.contextMenu !== false) {
    (() => {
      cleanupContextMenuDom();
      window.__ag_core_context_menu_active = true;

      const MENU_ID = 'ag-custom-context-menu';
      const SUBMENU_ID = 'ag-custom-context-submenu';
      const IS_MAC = DETECTED_OS === 'darwin';
      const IS_WIN = DETECTED_OS === 'win32';
      const MOD = IS_MAC ? '⌘' : 'Ctrl+';

      let ideInstalled = false;
      try {
        window.ide?.isInstalled?.().then((v) => {
          ideInstalled = Boolean(v);
        }).catch(() => {});
      } catch (e) {}

      const PASS_THROUGH_SEL = [
        '.monaco-editor',
        '.monaco-diff-editor',
        '.xterm',
        '.file-viewer-root',
        '[data-testid="csv-file-viewer"]',
        '[data-testid="conversation-list-sidebar"]',
        '[data-testid="conversation-row-sidebar"]',
        '[data-testid="conversation-row-history"]',
        '[data-testid^="sidebar-agent-row-"]',
        '[data-testid="plugin-nav-items"]',
        '.agy-titlebar',
        'header',
        'nav',
        '[role="menubar"]',
        '[role="tablist"]',
        '[role="tab"]'
      ].join(', ');

      const EDITABLE_SEL = [
        '[data-lexical-editor="true"]',
        '[contenteditable="true"]',
        'textarea',
        'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="file"])'
      ].join(', ');

      const COMPOSER_SEL = [
        '[id="antigravity.agentSidePanelInputBox"]',
        '[data-testid="side-question-tab-composer"]',
        '[data-side-panel-composer]',
        '.surface-composer'
      ].join(', ');

      const CHAT_ZONE_SEL = [
        '[data-markdown-root]',
        '[data-testid="conversation-view"]',
        '[data-testid="user-message-content"]',
        '[data-testid="side-question-tab-content"]',
        '[data-testid="side-question-tab-conversation"]',
        '[data-testid="subagent-tab-conversation"]',
        '[data-main-content-body]',
        '.agy-user-bubble',
        '.prose',
        '.markdown',
        'article'
      ].join(', ');

      const FILE_HINT_SEL = [
        '.inline-pill',
        '[class*="file-title"]',
        '[class*="file-path"]',
        '[data-testid="doc-row-title"]',
        '[data-testid="overview-panel-host"]',
        '[data-side-panel-body]'
      ].join(', ');

      const FILE_CLICKABLE_SEL =
        'a, button, [role="button"], [role="listitem"], [role="treeitem"], .inline-pill, [class*="file-title"], [class*="cursor-pointer"]';

      const WIN_ABS_RE = /^[A-Za-z]:[\\/]/;
      const UNC_ABS_RE = /^\\\\[^\\]+\\[^\\]+/;
      const POSIX_ABS_RE =
        /^\/(?:(?:Users|Volumes|Applications|Library|System|Network|Developer|private|home|root|var|tmp|opt|etc|mnt|media|srv|usr|run|nix|proc|sys|boot|bin|sbin|lib|lib64|snap|workspaces?|app|apps|data|code|projects?|repos?|work|src|scratch|storage|kaggle|content|nfs|afs|gpfs|lustre|host)\/[^\0\r\n]+|(?!(?:\/|[A-Za-z]:[\\/]|c\/[0-9a-fA-F-]{8,}(?:\/|$)|api\/))[A-Za-z0-9._-]+\/(?:[^\0\r\n/]+\/)*[^\0\r\n/]+\.[A-Za-z0-9]{1,16}(?::\d+(?::\d+)?|#[Ll]\d+(?:-[Ll]?\d+)?)?)/;

      function isAbsolutePath(str) {
        if (typeof str !== 'string') return false;
        const s = str.trim();
        return WIN_ABS_RE.test(s) || UNC_ABS_RE.test(s) || POSIX_ABS_RE.test(s);
      }

      function isFileOrUri(str) {
        if (typeof str !== 'string') return false;
        const s = str.trim();
        return /^(?:file|vscode-file):\/\//i.test(s) || isAbsolutePath(s);
      }

      function parseLineAnchor(hashStr) {
        if (!hashStr) return { lineStart: null, lineEnd: null };
        const m = String(hashStr).match(/^#?L(\d+)(?:-L?(\d+))?/i);
        if (!m) return { lineStart: null, lineEnd: null };
        const lineStart = Number(m[1]);
        const lineEnd = m[2] ? Number(m[2]) : null;
        return {
          lineStart: Number.isFinite(lineStart) ? lineStart : null,
          lineEnd: Number.isFinite(lineEnd) ? lineEnd : null
        };
      }

      function formatLineLabel(lineStart, lineEnd) {
        if (!lineStart) return '';
        return lineEnd && lineEnd !== lineStart ? `L${lineStart}-${lineEnd}` : `L${lineStart}`;
      }

      function normalizeFileInput(rawInput) {
        if (typeof rawInput !== 'string') return null;
        let raw = rawInput.trim();
        if (!raw) return null;

        let lineStart = null;
        let lineEnd = null;
        let cleanFileUrl = '';
        let fsPath = '';

        if (/^(?:file|vscode-file):\/\//i.test(raw)) {
          let u;
          try {
            u = new URL(raw);
          } catch (e) {
            return null;
          }
          if (u.hash) {
            const parsedLine = parseLineAnchor(u.hash);
            lineStart = parsedLine.lineStart;
            lineEnd = parsedLine.lineEnd;
          }
          let pathname = u.pathname || '';
          if (u.protocol.toLowerCase() === 'vscode-file:') {
            pathname = pathname.replace(/^\/vscode-app(?=\/)/i, '');
          }
          pathname = pathname.replace(/^\/([A-Za-z])%3A(\/|$)/i, '/$1:$2');
          if (!pathname || pathname === '/') return null;

          let decodedPath;
          try {
            decodedPath = decodeURIComponent(pathname);
          } catch (e) {
            decodedPath = pathname;
          }

          if (u.protocol.toLowerCase() === 'file:' && u.hostname && u.hostname.toLowerCase() !== 'localhost') {
            cleanFileUrl = `file://${u.hostname}${pathname}`;
            fsPath = `\\\\${u.hostname}${decodedPath.replace(/\//g, '\\')}`;
          } else {
            cleanFileUrl = `file://${pathname}`;
            if (/^\/[A-Za-z]:(?:\/|$)/.test(decodedPath)) {
              fsPath = decodedPath.slice(1).replace(/\//g, '\\');
            } else {
              fsPath = decodedPath;
            }
          }
        } else if (isAbsolutePath(raw)) {
          const hashMatch = raw.match(/^(.*?\S)(#L\d+(?:-L?\d+)?)$/i);
          if (hashMatch && isAbsolutePath(hashMatch[1])) {
            const parsedHash = parseLineAnchor(hashMatch[2]);
            if (parsedHash.lineStart) {
              raw = hashMatch[1];
              lineStart = parsedHash.lineStart;
              lineEnd = parsedHash.lineEnd;
            }
          } else {
            const lineMatch = raw.match(/^(.*?\S):(\d+)(?::\d+)?$/);
            if (lineMatch && isAbsolutePath(lineMatch[1])) {
              raw = lineMatch[1];
              const parsedLine = Number(lineMatch[2]);
              if (Number.isFinite(parsedLine)) lineStart = parsedLine;
            }
          }

          if (WIN_ABS_RE.test(raw)) {
            const drive = `${raw[0].toUpperCase()}:`;
            const rest = raw.slice(2).replace(/\\/g, '/').replace(/^\/+/, '');
            const encodedRest = rest
              .split('/')
              .filter((s) => s.length > 0)
              .map((seg) => encodeURIComponent(seg))
              .join('/');
            cleanFileUrl = `file:///${drive}/${encodedRest}`;
            fsPath = `${drive}\\${rest.replace(/\//g, '\\')}`;
          } else if (UNC_ABS_RE.test(raw)) {
            const uncParts = raw.replace(/^\\\\+/, '').split(/[\\/]+/);
            const host = uncParts.shift() || '';
            const encodedRest = uncParts.map((seg) => encodeURIComponent(seg)).join('/');
            cleanFileUrl = `file://${host}/${encodedRest}`;
            fsPath = `\\\\${host}\\${uncParts.join('\\')}`;
          } else {
            const cleanPosix = raw.replace(/\/+/g, '/');
            const encoded = cleanPosix
              .split('/')
              .map((seg) => encodeURIComponent(seg))
              .join('/');
            cleanFileUrl = `file://${encoded}`;
            fsPath = cleanPosix;
          }
        } else {
          return null;
        }

        const baseParts = fsPath.split(/[\\/]+/).filter(Boolean);
        const fileName = baseParts.length > 0 ? baseParts[baseParts.length - 1] : fsPath;
        if (!fileName) return null;

        return {
          fsPath,
          cleanFileUrl,
          fileName,
          lineStart,
          lineEnd,
          lineLabel: formatLineLabel(lineStart, lineEnd)
        };
      }

      function buildEditorUri(scheme, fsPath, line) {
        const slash = String(fsPath || '').replace(/\\/g, '/');
        const parts = slash.split('/');
        const encoded = parts
          .map((seg, i) => (i === 0 && /^[A-Za-z]:$/.test(seg) ? seg : encodeURIComponent(seg)))
          .join('/');
        const normalized = encoded.startsWith('/') ? encoded : `/${encoded}`;
        return `${scheme}://file${normalized}${line ? `:${line}:1` : ''}`;
      }

      function extractCandidateFromValue(val, depth = 0) {
        if (!val || depth > 2) return null;
        if (typeof val === 'string') {
          return isFileOrUri(val) ? val : null;
        }
        if (typeof val === 'object') {
          if (val.scheme === 'file' || val.scheme === 'vscode-file') {
            if (typeof val.fsPath === 'string' && isAbsolutePath(val.fsPath)) return val.fsPath;
            if (typeof val.path === 'string' && isAbsolutePath(val.path)) return val.path;
          }
          const keys = ['uri', 'fileUri', 'href', 'filePath', 'fullPath', 'absPath', 'absolutePath', 'fsPath', 'path'];
          for (const k of keys) {
            if (k === 'href' && typeof val[k] === 'string' && !/^(?:file|vscode-file):\/\//i.test(val[k].trim())) {
              continue;
            }
            const hit = extractCandidateFromValue(val[k], depth + 1);
            if (hit) return hit;
          }
          for (const nestedKey of ['file', 'item', 'node', 'entry']) {
            if (val[nestedKey] && typeof val[nestedKey] === 'object') {
              const hit = extractCandidateFromValue(val[nestedKey], depth + 1);
              if (hit) return hit;
            }
          }
        }
        return null;
      }

      function findFiberKey(el) {
        if (!el || typeof el !== 'object') return null;
        const keys = Object.keys(el);
        for (let i = 0; i < keys.length; i++) {
          if (keys[i].startsWith('__reactFiber$') || keys[i].startsWith('__reactInternalInstance$')) {
            return keys[i];
          }
        }
        return null;
      }

      function resolveFileFromDom(target) {
        let el = target;
        for (let i = 0; i < 6 && el && el instanceof Element; i++) {
          if (
            el === document.body ||
            el.matches('[data-testid="conversation-view"], [data-main-content-body], [data-side-panel-body]')
          ) {
            break;
          }
          const rawHref = el.tagName === 'A' ? el.getAttribute('href') : null;
          const safeHref = rawHref && /^(?:file|vscode-file):\/\//i.test(rawHref.trim()) ? rawHref : null;
          const candidates = [
            el.getAttribute('data-uri'),
            safeHref,
            el.getAttribute('data-file-path'),
            el.getAttribute('data-path')
          ];
          if (el.matches('.inline-pill, [class*="file-title"], [class*="file-path"], [data-testid="doc-row-title"]')) {
            const title = el.getAttribute('title');
            if (isAbsolutePath(title)) candidates.push(title);
          }
          for (const c of candidates) {
            const parsed = normalizeFileInput(c);
            if (parsed) {
              return {
                ...parsed,
                clickableEl: el.closest(FILE_CLICKABLE_SEL) || el
              };
            }
          }
          el = el.parentElement;
        }
        return null;
      }

      function resolveFileFromFiber(target) {
        if (!target.closest(FILE_HINT_SEL)) return null;
        if (!target.closest('.inline-pill, [class*="file-title"], [class*="file-path"], [data-testid="doc-row-title"], button, a, [role="button"], [role="listitem"], [role="treeitem"], li, [class*="cursor-pointer"]')) {
          return null;
        }
        let el = target;
        for (let d = 0; d < 5 && el && el instanceof Element; d++) {
          if (
            el === document.body ||
            el.matches('[data-testid="overview-panel-host"], [data-side-panel-body], [data-testid="conversation-view"], [data-main-content-body]')
          ) {
            break;
          }
          const fKey = findFiberKey(el);
          if (fKey) {
            let fiber = el[fKey];
            for (let f = 0; f < 6 && fiber; f++) {
              const props = fiber.memoizedProps;
              if (props && typeof props === 'object') {
                const cand = extractCandidateFromValue(props, 0);
                const parsed = normalizeFileInput(cand);
                if (parsed) {
                  return {
                    ...parsed,
                    clickableEl: el.closest(FILE_CLICKABLE_SEL) || el
                  };
                }
              }
              fiber = fiber.return;
            }
          }
          el = el.parentElement;
        }
        return null;
      }

      function resolveFileTarget(target) {
        return resolveFileFromDom(target) || resolveFileFromFiber(target);
      }

      const ICONS = {
        fileOpen:
          '<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/>',
        openIn:
          '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
        folder:
          '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
        path:
          '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M9.5 16.5 14.5 11.5"/>',
        copy:
          '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
        globe:
          '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
        link:
          '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
        code:
          '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
        cut:
          '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/>',
        paste:
          '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>',
        selectAll:
          '<path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/><line x1="8" y1="12" x2="16" y2="12"/>',
        image:
          '<rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
        download:
          '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
        amark:
          '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>'
      };

      function createIconSvg(name) {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('class', 'ag-ctx-icon');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '1.65');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');
        svg.innerHTML = ICONS[name] || ICONS.copy;
        return svg;
      }

      function getDetectedExternalEditors(isSsh) {
        const list = [];
        const seen = new Set();
        const addEditor = (item, viaUri) => {
          if (!item || typeof item !== 'object') return;
          const label = typeof item.label === 'string' ? item.label.trim() : '';
          const rawId = typeof item.id === 'string' ? item.id.trim().toLowerCase() : '';
          const rawScheme = typeof item.scheme === 'string' ? item.scheme.trim() : '';
          const validScheme = /^[a-z][a-z0-9+.-]*$/i.test(rawScheme) ? rawScheme : '';
          const key = rawId || validScheme.toLowerCase();
          if (!label || !key || seen.has(key)) return;
          if (viaUri && !validScheme) return;
          seen.add(key);
          list.push({ id: key, label, scheme: validScheme, viaUri: Boolean(viaUri) });
        };

        if (ideInstalled) {
          addEditor({ id: 'antigravity', label: 'Antigravity IDE', scheme: 'antigravity' }, true);
        }

        if (!isSsh) {
          const daemonEditors = Array.isArray(boot.installedEditors) ? boot.installedEditors : [];
          for (let i = 0; i < daemonEditors.length; i++) {
            addEditor(daemonEditors[i], false);
          }
          const customEditors = Array.isArray(boot.config?.installedEditors) ? boot.config.installedEditors : [];
          for (let i = 0; i < customEditors.length; i++) {
            addEditor(customEditors[i], true);
          }
        }
        return list;
      }

      function openInExternalEditor(ed, file, isSsh) {
        if (!ed || !file) return;
        if (!ed.viaUri && !isSsh && typeof window.__agOpenInEditor === 'function') {
          return window.__agOpenInEditor(
            JSON.stringify({
              id: ed.id,
              fileUrl: file.cleanFileUrl,
              line: file.lineStart || 0
            })
          );
        }
        if (ed.scheme) {
          return openExternalUri(buildEditorUri(ed.scheme, file.fsPath, file.lineStart));
        }
      }

      function contextStrings() {
        const en = isUiEnglish();
        const tr = (enStr, zhStr) => {
          if (en) return enStr;
          const ov =
            typeof window.__ag_lookup_user_override === 'function' ? window.__ag_lookup_user_override(enStr) : null;
          return typeof ov === 'string' && ov ? ov : zhStr;
        };
        const revealInOs = IS_MAC
          ? tr('Reveal in Finder', '在访达中显示')
          : IS_WIN
          ? tr('Show in File Explorer', '在文件资源管理器中显示')
          : tr('Show in File Manager', '在文件管理器中显示');

        return {
          openInAmark: tr('Open in Amark', '用 Amark 打开'),
          openInEditor: tr('Open in Editor', '在编辑器中打开'),
          openPreview: tr('Open Preview', '在预览面板中打开'),
          openIn: tr('Open In', '打开方式'),
          openInSingle: (label) => (en ? `Open in ${label}` : `在 ${label} 中打开`),
          revealInOs,
          copyPath: tr('Copy Path', '复制路径'),
          copyFileName: tr('Copy File Name', '复制文件名'),
          copyBrowserUrl: tr('Copy Browser URL', '复制浏览器地址'),
          openInBrowser: tr('Open in Browser', '在浏览器中打开'),
          copyLink: tr('Copy Link', '复制链接'),
          copySelection: tr('Copy Selection', '复制选中文本'),
          copyLinkText: tr('Copy Link Text', '复制链接文字'),
          copy: tr('Copy', '复制'),
          copyCodeBlock: tr('Copy Code Block', '复制代码块'),
          copyImage: tr('Copy Image', '复制图片'),
          saveImage: tr('Save Image', '另存图片'),
          openImageInBrowser: tr('Open Image in Browser', '在浏览器中打开图片'),
          copyImageUrl: tr('Copy Image Address', '复制图片地址'),
          cut: tr('Cut', '剪切'),
          paste: tr('Paste', '粘贴'),
          selectAll: tr('Select All', '全选')
        };
      }

      function createChevronSvg() {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('class', 'ag-ctx-chevron');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '2');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');
        svg.innerHTML = '<polyline points="9 18 15 12 9 6"/>';
        return svg;
      }

      function openExternalUri(uri) {
        if (!uri) return;
        if (window.electronNative && typeof window.electronNative.openExternal === 'function') {
          return window.electronNative.openExternal(uri);
        }
        window.open(uri, '_blank', 'noopener,noreferrer');
      }

      async function copyText(text) {
        if (!text) return false;
        try {
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(text);
            return true;
          }
        } catch (e) {}
        try {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.left = '-9999px';
          ta.style.top = '-9999px';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.focus({ preventScroll: true });
          ta.select();
          const ok = document.execCommand('copy');
          ta.remove();
          return ok;
        } catch (e) {
          return false;
        }
      }

      function resolveChatImageTarget(target) {
        const img = target && target.closest ? target.closest('img') : null;
        if (!img) return null;
        if (img.closest('[aria-hidden="true"], .inline-pill, [data-ag-metrics-pill], #ag-live-metrics-pill')) {
          return null;
        }
        const rawSrc = String(img.currentSrc || img.getAttribute('src') || '').trim();
        if (!rawSrc) return null;
        if (img.closest('button, [role="button"], summary, select')) {
          const rect = typeof img.getBoundingClientRect === 'function' ? img.getBoundingClientRect() : { width: 0, height: 0 };
          const w = Math.max(rect.width || 0, img.naturalWidth || 0);
          const h = Math.max(rect.height || 0, img.naturalHeight || 0);
          if (w < 32 || h < 32) return null;
        }
        return {
          img,
          src: rawSrc,
          localFile: normalizeFileInput(rawSrc)
        };
      }

      function deriveImageDownloadName(rawSrc, mimeType = '') {
        const mimeLow = String(mimeType || '').toLowerCase();
        const extFromMime = mimeLow.includes('jpeg') || mimeLow.includes('jpg')
          ? 'jpg'
          : mimeLow.includes('webp')
          ? 'webp'
          : mimeLow.includes('gif')
          ? 'gif'
          : mimeLow.includes('svg')
          ? 'svg'
          : 'png';
        const local = normalizeFileInput(rawSrc);
        if (local && local.fileName) {
          return local.fileName.replace(/[\\/:*?"<>|\0]+/g, '_');
        }
        const dataMatch = String(rawSrc || '').match(/^data:image\/([a-z0-9+.-]+)/i);
        if (dataMatch) {
          let sub = dataMatch[1].toLowerCase().split('+')[0];
          if (sub === 'jpeg') sub = 'jpg';
          return `image.${sub || extFromMime}`;
        }
        try {
          const u = new URL(rawSrc, (window.location && window.location.href) || 'https://localhost');
          const segs = String(u.pathname || '').split('/').filter(Boolean);
          const last = segs.length > 0 ? decodeURIComponent(segs[segs.length - 1]) : '';
          const clean = last.replace(/[\\/:*?"<>|\0]+/g, '_');
          if (clean) {
            return /\.[a-z0-9]{2,5}$/i.test(clean) ? clean : `${clean}.${extFromMime}`;
          }
        } catch (e) {}
        return `image.${extFromMime}`;
      }

      function renderImgElementToPngBlob(imgEl) {
        if (!imgEl || !imgEl.complete || !(imgEl.naturalWidth > 0) || !(imgEl.naturalHeight > 0)) {
          return Promise.resolve(null);
        }
        try {
          const canvas = document.createElement('canvas');
          canvas.width = imgEl.naturalWidth;
          canvas.height = imgEl.naturalHeight;
          const ctx = canvas.getContext('2d');
          if (!ctx) return Promise.resolve(null);
          ctx.drawImage(imgEl, 0, 0);
          return new Promise((resolve) => {
            try {
              canvas.toBlob((blob) => resolve(blob || null), 'image/png');
            } catch (e) {
              resolve(null);
            }
          });
        } catch (e) {
          return Promise.resolve(null);
        }
      }

      async function copyImageToClipboard(imgEl, rawSrc) {
        if (navigator.clipboard && typeof navigator.clipboard.write === 'function' && typeof ClipboardItem === 'function') {
          try {
            let pngBlob = await renderImgElementToPngBlob(imgEl);
            if (!pngBlob && rawSrc && typeof fetch === 'function') {
              try {
                const resp = await fetch(rawSrc);
                if (resp.ok) {
                  const blob = await resp.blob();
                  if (blob.type === 'image/png') {
                    pngBlob = blob;
                  } else if (typeof createImageBitmap === 'function') {
                    const bmp = await createImageBitmap(blob);
                    const c = document.createElement('canvas');
                    c.width = bmp.width;
                    c.height = bmp.height;
                    const ctx = c.getContext('2d');
                    if (ctx) {
                      ctx.drawImage(bmp, 0, 0);
                      pngBlob = await new Promise((res) => c.toBlob((b) => res(b || null), 'image/png'));
                    }
                    if (typeof bmp.close === 'function') bmp.close();
                  }
                }
              } catch (e) {}
            }
            if (pngBlob) {
              await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
              return true;
            }
          } catch (e) {}
        }

        if (imgEl && window.getSelection && document.createRange) {
          const sel = window.getSelection();
          const savedRanges = [];
          if (sel) {
            for (let i = 0; i < sel.rangeCount; i++) {
              savedRanges.push(sel.getRangeAt(i).cloneRange());
            }
            try {
              const range = document.createRange();
              range.selectNode(imgEl);
              sel.removeAllRanges();
              sel.addRange(range);
              if (document.execCommand('copy')) {
                return true;
              }
            } catch (e) {
            } finally {
              try {
                sel.removeAllRanges();
                for (const r of savedRanges) sel.addRange(r);
              } catch (e) {}
            }
          }
        }
        return false;
      }

      async function saveImageTarget(imgEl, rawSrc) {
        let blob = null;
        if (rawSrc && typeof fetch === 'function') {
          try {
            const resp = await fetch(rawSrc);
            if (resp.ok) blob = await resp.blob();
          } catch (e) {}
        }
        if (!blob) {
          blob = await renderImgElementToPngBlob(imgEl);
        }
        if (blob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' && document.body) {
          const objUrl = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = objUrl;
          a.download = deriveImageDownloadName(rawSrc, blob.type);
          a.style.display = 'none';
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => {
            try {
              URL.revokeObjectURL(objUrl);
            } catch (e) {}
          }, 15000);
          return true;
        }
        if (/^https?:/i.test(rawSrc)) {
          openExternalUri(rawSrc);
          return true;
        }
        return false;
      }

      function buildImageActionItems(imgTarget, t, opts = {}) {
        const { img, src, localFile } = imgTarget;
        const isSsh = Boolean(window.sshRemote && window.sshRemote.kind === 'ssh');
        const items = [
          {
            label: t.copyImage,
            icon: 'image',
            onSelect: () => copyImageToClipboard(img, src)
          },
          {
            label: t.saveImage,
            icon: 'download',
            onSelect: () => saveImageTarget(img, src)
          }
        ];

        if (localFile) {
          if (!isSsh && /\.svg$/i.test(localFile.fileName) && typeof window.__agOpenInBrowser === 'function') {
            items.push({
              label: t.openInBrowser,
              icon: 'globe',
              onSelect: () => window.__agOpenInBrowser(localFile.cleanFileUrl)
            });
          }
          if (!isSsh && window.electronNative && typeof window.electronNative.revealInFilePicker === 'function') {
            items.push({
              label: t.revealInOs,
              icon: 'folder',
              onSelect: () => window.electronNative.revealInFilePicker(localFile.cleanFileUrl)
            });
          }
          items.push(
            { type: 'separator' },
            {
              label: t.copyPath,
              icon: 'path',
              onSelect: () => copyText(localFile.fsPath)
            }
          );
        } else {
          if (/^https?:/i.test(src)) {
            items.push({
              label: t.openImageInBrowser,
              icon: 'globe',
              onSelect: () => openExternalUri(src)
            });
          }
          if (/^(?:https?:|data:)/i.test(src) && src !== opts.skipDuplicateHref) {
            items.push(
              { type: 'separator' },
              {
                label: t.copyImageUrl,
                icon: 'link',
                onSelect: () => copyText(src)
              }
            );
          }
        }
        return items;
      }

      function extractPreCodeText(pre) {
        if (!pre) return '';
        const codeEl = pre.querySelector('code');
        if (codeEl) return (codeEl.innerText || codeEl.textContent || '').replace(/\n$/, '');
        const clone = pre.cloneNode(true);
        clone.querySelectorAll('button, [role="button"]').forEach((b) => b.remove());
        return (clone.innerText || clone.textContent || '').replace(/\n$/, '');
      }

      function getSelectionInside(root) {
        const sel = window.getSelection ? window.getSelection() : null;
        if (!sel || sel.rangeCount === 0) return { text: '', range: null };
        const range = sel.getRangeAt(0);
        if (root) {
          const common = range.commonAncestorContainer;
          if (!root.contains(common)) {
            return { text: '', range: null };
          }
        }
        return { text: sel.toString(), range: range.cloneRange() };
      }

      function captureEditableSnapshot(editable) {
        const isInput = editable.tagName === 'TEXTAREA' || editable.tagName === 'INPUT';
        if (isInput) {
          const start = typeof editable.selectionStart === 'number' ? editable.selectionStart : editable.value.length;
          const end = typeof editable.selectionEnd === 'number' ? editable.selectionEnd : start;
          const selectedText = editable.value.slice(start, end);
          const readOnly = Boolean(editable.readOnly || editable.disabled);
          const hasContent = editable.value.length > 0;
          return { editable, isInput: true, start, end, selectedText, readOnly, hasContent, range: null };
        }

        if (document.activeElement !== editable) {
          try {
            editable.focus({ preventScroll: true });
          } catch (e) {}
        }
        const { text, range } = getSelectionInside(editable);
        const readOnly = editable.getAttribute('contenteditable') === 'false';
        const hasContent =
          Boolean((editable.innerText || editable.textContent || '').trim()) ||
          Boolean(editable.querySelector('[data-lexical-decorator="true"], img, span[data-lexical-text="true"]'));
        return {
          editable,
          isInput: false,
          start: 0,
          end: 0,
          selectedText: text,
          readOnly,
          hasContent,
          range
        };
      }

      function restoreEditableSelection(snap) {
        const { editable, isInput, start, end, range } = snap;
        try {
          editable.focus({ preventScroll: true });
        } catch (e) {}
        if (isInput) {
          try {
            editable.setSelectionRange(start, end);
          } catch (e) {}
          return;
        }
        if (range && window.getSelection) {
          const sel = window.getSelection();
          if (sel) {
            try {
              sel.removeAllRanges();
              sel.addRange(range);
            } catch (e) {}
          }
        }
      }

      function setNativeInputText(el, start, end, text) {
        const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement?.prototype : window.HTMLInputElement?.prototype;
        const setter = proto ? Object.getOwnPropertyDescriptor(proto, 'value')?.set : null;
        const nextVal = el.value.slice(0, start) + text + el.value.slice(end);
        if (setter) setter.call(el, nextVal);
        else el.value = nextVal;
        const caret = start + text.length;
        try {
          el.setSelectionRange(caret, caret);
        } catch (e) {}
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }

      async function performCut(snap) {
        if (snap.readOnly || !snap.selectedText) return;
        restoreEditableSelection(snap);
        let ok = false;
        try {
          ok = document.execCommand('cut');
        } catch (e) {}
        if (!ok) {
          await copyText(snap.selectedText);
          if (snap.isInput) {
            let deleted = false;
            try {
              deleted = document.execCommand('insertText', false, '');
            } catch (e) {}
            if (!deleted) setNativeInputText(snap.editable, snap.start, snap.end, '');
          } else {
            try {
              document.execCommand('delete');
            } catch (e) {}
          }
        }
      }

      async function performCopy(snap) {
        if (!snap.selectedText) return;
        restoreEditableSelection(snap);
        let ok = false;
        try {
          ok = document.execCommand('copy');
        } catch (e) {}
        if (!ok) {
          await copyText(snap.selectedText);
        }
      }

      async function copySelectionWithNativeFallback(selectedText, selectedRange) {
        if (!selectedText) return false;
        try {
          const ae = document.activeElement;
          if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA')) {
            ae.blur();
          }
          const sel = window.getSelection ? window.getSelection() : null;
          if (sel && selectedRange) {
            const curText = sel.rangeCount > 0 ? sel.toString() : '';
            if (!curText) {
              sel.removeAllRanges();
              sel.addRange(selectedRange.cloneRange());
            }
          }
          if (document.execCommand('copy')) {
            return true;
          }
        } catch (e) {}
        const fallbackText =
          selectedRange && typeof window.__ag_serialize_selection_range === 'function'
            ? window.__ag_serialize_selection_range(selectedRange, selectedText)
            : selectedText;
        return copyText(fallbackText);
      }

      async function performPaste(snap) {
        if (snap.readOnly) return;
        restoreEditableSelection(snap);

        if (navigator.clipboard && typeof navigator.clipboard.read === 'function') {
          try {
            const items = await navigator.clipboard.read();
            for (const item of items) {
              const imgType = item.types.find((t) => t.startsWith('image/'));
              if (imgType) {
                const blob = await item.getType(imgType);
                const ext = imgType.split('/')[1]?.split('+')[0] || 'png';
                const file = new File([blob], `clipboard.${ext}`, { type: imgType });
                const dt = new DataTransfer();
                dt.items.add(file);
                const ev = new ClipboardEvent('paste', {
                  clipboardData: dt,
                  bubbles: true,
                  cancelable: true
                });
                snap.editable.dispatchEvent(ev);
                return;
              }
            }
          } catch (e) {}
        }

        let text = '';
        if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
          try {
            text = await navigator.clipboard.readText();
          } catch (e) {}
        }
        if (!text) return;

        restoreEditableSelection(snap);
        if (snap.isInput) {
          let inserted = false;
          try {
            inserted = document.execCommand('insertText', false, text);
          } catch (e) {}
          if (!inserted) setNativeInputText(snap.editable, snap.start, snap.end, text);
          return;
        }

        let handled = false;
        try {
          const dt = new DataTransfer();
          dt.setData('text/plain', text);
          const ev = new ClipboardEvent('paste', {
            clipboardData: dt,
            bubbles: true,
            cancelable: true
          });
          handled = !snap.editable.dispatchEvent(ev) || ev.defaultPrevented;
        } catch (e) {}
        if (!handled) {
          try {
            document.execCommand('insertText', false, text);
          } catch (e) {}
        }
      }

      function performSelectAll(snap) {
        try {
          snap.editable.focus({ preventScroll: true });
        } catch (e) {}
        if (snap.isInput) {
          try {
            snap.editable.select();
          } catch (e) {}
          return;
        }
        let ok = false;
        try {
          ok = document.execCommand('selectAll');
        } catch (e) {}
        if (!ok && window.getSelection) {
          try {
            const range = document.createRange();
            range.selectNodeContents(snap.editable);
            const sel = window.getSelection();
            if (sel) {
              sel.removeAllRanges();
              sel.addRange(range);
            }
          } catch (e) {}
        }
      }

      let menuEl = null;
      let subMenuEl = null;
      let subOwnerBtn = null;
      let activeIndex = -1;
      let subActiveIndex = -1;
      let inSubmenu = false;
      let itemButtons = [];
      let subItemButtons = [];
      let dismissListenersBound = false;
      const SCROLL_DISMISS_OPTS = { capture: true, passive: true };

      function bindMenuDismissListeners() {
        if (dismissListenersBound) return;
        dismissListenersBound = true;
        window.addEventListener('pointerdown', onPointerDown, true);
        window.addEventListener('keydown', onKeyDown, true);
        window.addEventListener('blur', onDismiss);
        window.addEventListener('resize', onDismiss);
        window.addEventListener('scroll', onDismiss, SCROLL_DISMISS_OPTS);
      }

      function unbindMenuDismissListeners() {
        if (!dismissListenersBound) return;
        dismissListenersBound = false;
        window.removeEventListener('pointerdown', onPointerDown, true);
        window.removeEventListener('keydown', onKeyDown, true);
        window.removeEventListener('blur', onDismiss);
        window.removeEventListener('resize', onDismiss);
        window.removeEventListener('scroll', onDismiss, SCROLL_DISMISS_OPTS);
      }

      function closeSubmenu() {
        if (subMenuEl) {
          subMenuEl.remove();
          subMenuEl = null;
        }
        if (subOwnerBtn) {
          subOwnerBtn.removeAttribute('data-sub-open');
          subOwnerBtn = null;
        }
        subItemButtons = [];
        subActiveIndex = -1;
        inSubmenu = false;
      }

      function closeMenu() {
        closeSubmenu();
        if (menuEl) {
          menuEl.remove();
          menuEl = null;
        }
        activeIndex = -1;
        itemButtons = [];
        unbindMenuDismissListeners();
        if (typeof window.__ag_set_ctxmenu_style_active === 'function') {
          window.__ag_set_ctxmenu_style_active(false);
        }
      }

      function setMainActive(nextIdx) {
        if (!itemButtons.length) return;
        itemButtons.forEach((btn, idx) => {
          if (idx === nextIdx) btn.setAttribute('data-active', '1');
          else btn.removeAttribute('data-active');
        });
        activeIndex = nextIdx;
      }

      function setSubActive(nextIdx) {
        if (!subItemButtons.length) return;
        subItemButtons.forEach((btn, idx) => {
          if (idx === nextIdx) btn.setAttribute('data-active', '1');
          else btn.removeAttribute('data-active');
        });
        subActiveIndex = nextIdx;
      }

      function moveInList(buttons, curIdx, delta, setter) {
        if (!buttons.length) return -1;
        const len = buttons.length;
        let idx = curIdx;
        for (let step = 0; step < len; step++) {
          idx = idx === -1 ? (delta > 0 ? 0 : len - 1) : (idx + delta + len) % len;
          if (buttons[idx].getAttribute('aria-disabled') !== 'true') {
            setter(idx);
            return idx;
          }
        }
        return -1;
      }

      function buildCardDom(id, items, isSubmenu) {
        const card = document.createElement('div');
        card.id = id;
        card.className = 'ag-ctx-card';
        card.setAttribute('role', 'menu');
        card.setAttribute('data-ag-token-ui', '1');
        card.style.visibility = 'hidden';
        card.style.left = '0px';
        card.style.top = '0px';

        card.addEventListener('mousedown', (ev) => {
          ev.preventDefault();
        });

        const buttons = [];
        for (const item of items) {
          if (item.type === 'header') {
            const hdr = document.createElement('div');
            hdr.className = 'ag-ctx-header';
            hdr.textContent = item.label;
            hdr.title = item.title || item.label;
            card.appendChild(hdr);
            continue;
          }
          if (item.type === 'separator') {
            const sep = document.createElement('div');
            sep.className = 'ag-ctx-sep';
            sep.setAttribute('role', 'separator');
            card.appendChild(sep);
            continue;
          }

          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ag-ctx-item';
          btn.setAttribute('role', 'menuitem');
          if (item.disabled) btn.setAttribute('aria-disabled', 'true');
          if (Array.isArray(item.submenu) && item.submenu.length > 0) {
            btn.setAttribute('aria-haspopup', 'menu');
          }

          const lead = document.createElement('span');
          lead.className = 'ag-ctx-lead';
          if (item.icon) {
            lead.appendChild(createIconSvg(item.icon));
          }

          const label = document.createElement('span');
          label.className = 'ag-ctx-label';
          label.textContent = item.label;
          lead.appendChild(label);
          btn.appendChild(lead);

          if (Array.isArray(item.submenu) && item.submenu.length > 0) {
            btn.appendChild(createChevronSvg());
          } else if (item.kbd) {
            const kbd = document.createElement('span');
            kbd.className = 'ag-ctx-kbd';
            kbd.textContent = item.kbd;
            btn.appendChild(kbd);
          }

          btn.__agOnSelect = item.onSelect;
          btn.__agSubmenu = Array.isArray(item.submenu) && item.submenu.length > 0 ? item.submenu : null;

          btn.addEventListener('mousedown', (ev) => {
            ev.preventDefault();
          });

          btn.addEventListener('mouseenter', () => {
            if (isSubmenu) {
              inSubmenu = true;
              if (!item.disabled) {
                const idx = buttons.indexOf(btn);
                if (idx !== -1) setSubActive(idx);
              }
              return;
            }
            inSubmenu = false;
            const idx = buttons.indexOf(btn);
            if (!item.disabled && idx !== -1) setMainActive(idx);
            if (btn.__agSubmenu && !item.disabled) {
              openSubmenu(btn, btn.__agSubmenu, false);
            } else {
              closeSubmenu();
            }
          });

          btn.addEventListener('click', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            if (item.disabled) return;
            if (btn.__agSubmenu) {
              openSubmenu(btn, btn.__agSubmenu, true);
              return;
            }
            closeMenu();
            try {
              const res = item.onSelect?.();
              if (res && typeof res.catch === 'function') res.catch(() => {});
            } catch (err) {}
          });

          buttons.push(btn);
          card.appendChild(btn);
        }

        return { card, buttons };
      }

      function openSubmenu(ownerBtn, subItems, focusFirst) {
        if (subOwnerBtn === ownerBtn && subMenuEl) {
          if (focusFirst) {
            inSubmenu = true;
            moveInList(subItemButtons, -1, 1, setSubActive);
          }
          return;
        }
        closeSubmenu();
        if (!subItems || subItems.length === 0 || !document.body) return;

        const { card, buttons } = buildCardDom(SUBMENU_ID, subItems, true);
        document.body.appendChild(card);
        subMenuEl = card;
        subOwnerBtn = ownerBtn;
        subItemButtons = buttons;
        ownerBtn.setAttribute('data-sub-open', '1');

        const parentRect = ownerBtn.getBoundingClientRect();
        const subRect = card.getBoundingClientRect();
        const vw = window.innerWidth || document.documentElement.clientWidth || 1200;
        const vh = window.innerHeight || document.documentElement.clientHeight || 800;

        let left = parentRect.right + 4;
        if (left + subRect.width > vw - 8) {
          left = Math.max(8, parentRect.left - subRect.width - 4);
        }
        let top = parentRect.top - 4;
        if (top + subRect.height > vh - 8) {
          top = Math.max(8, vh - subRect.height - 8);
        }
        card.style.left = `${Math.round(left)}px`;
        card.style.top = `${Math.round(Math.max(8, top))}px`;
        card.style.visibility = '';

        if (focusFirst) {
          inSubmenu = true;
          moveInList(subItemButtons, -1, 1, setSubActive);
        }

        requestAnimationFrame(() => {
          if (subMenuEl === card) card.setAttribute('data-open', '1');
        });
      }

      function openMenu(items, clientX, clientY) {
        closeMenu();
        if (!items || items.length === 0 || !document.body) return;

        if (typeof window.__ag_set_ctxmenu_style_active === 'function') {
          window.__ag_set_ctxmenu_style_active(true);
        }
        const { card, buttons } = buildCardDom(MENU_ID, items, false);
        document.body.appendChild(card);
        menuEl = card;
        itemButtons = buttons;
        bindMenuDismissListeners();

        const rect = card.getBoundingClientRect();
        const vw = window.innerWidth || document.documentElement.clientWidth || 1200;
        const vh = window.innerHeight || document.documentElement.clientHeight || 800;
        const left = clientX + rect.width > vw - 8 ? Math.max(8, clientX - rect.width) : Math.max(8, clientX);
        const top = clientY + rect.height > vh - 8 ? Math.max(8, clientY - rect.height) : Math.max(8, clientY);
        card.style.left = `${Math.round(left)}px`;
        card.style.top = `${Math.round(top)}px`;
        card.style.visibility = '';

        requestAnimationFrame(() => {
          if (menuEl === card) card.setAttribute('data-open', '1');
        });
      }

      function buildFileMenuItems(file, t) {
        const isHtml = /\.html?$/i.test(file.fileName);
        const isBrowserPreviewable = /\.(html?|pdf|svg)$/i.test(file.fileName);
        const isSsh = Boolean(window.sshRemote && window.sshRemote.kind === 'ssh');
        const canDaemonOpenInBrowser = !isSsh && isBrowserPreviewable && typeof window.__agOpenInBrowser === 'function';
        const items = [
          {
            type: 'header',
            label: file.lineLabel ? `${file.fileName} · ${file.lineLabel}` : file.fileName,
            title: file.fsPath
          },
          { type: 'separator' }
        ];

        const isAmarkDoc = Boolean(
          boot.amarkInstalled &&
            !isSsh &&
            /\.(?:md|markdown|mdown|mkd|mdx|txt)$/i.test(file.fileName)
        );
        const isNativeMdClaimed = /\.(?:md|markdown|mdown|mkd|mdx)$/i.test(file.fileName);

        if (isAmarkDoc) {
          items.push({
            label: t.openInAmark,
            icon: 'amark',
            onSelect: () => {
              const urlCidMatch = String((window.location && window.location.pathname) || '').match(
                /^\/c\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i
              );
              const curCid =
                (urlCidMatch ? urlCidMatch[1] : '') ||
                window.__ag_watched_cascade_id ||
                (typeof extractFocusedOrPrimaryCascadeId === 'function'
                  ? extractFocusedOrPrimaryCascadeId()
                  : '') ||
                '';
              if (typeof window.__agOpenInAmark === 'function') {
                window.__agOpenInAmark(
                  JSON.stringify({
                    fileUrl: file.cleanFileUrl,
                    conversationId: curCid
                  })
                );
              }
              if (typeof window.__ag_ensure_amark_aux_pane === 'function') {
                setTimeout(() => {
                  window.__ag_ensure_amark_aux_pane?.({ waitForConversationRoute: false });
                }, 25);
              } else if (isNativeMdClaimed && file.clickableEl && typeof file.clickableEl.click === 'function') {
                file.clickableEl.click();
              }
            }
          });
        }

        if (file.clickableEl && typeof file.clickableEl.click === 'function') {
          items.push({
            label: isHtml ? t.openPreview : t.openInEditor,
            icon: 'fileOpen',
            onSelect: () => {
              file.clickableEl.click();
            }
          });
        }

        if (canDaemonOpenInBrowser) {
          items.push({
            label: t.openInBrowser,
            icon: 'globe',
            onSelect: () => window.__agOpenInBrowser(file.cleanFileUrl)
          });
        }

        const extEditors = getDetectedExternalEditors(isSsh);
        if (extEditors.length === 1) {
          const ed = extEditors[0];
          items.push({
            label: t.openInSingle(ed.label),
            icon: 'openIn',
            onSelect: () => openInExternalEditor(ed, file, isSsh)
          });
        } else if (extEditors.length > 1) {
          items.push({
            label: t.openIn,
            icon: 'openIn',
            submenu: extEditors.map((ed) => ({
              label: ed.label,
              icon: 'openIn',
              onSelect: () => openInExternalEditor(ed, file, isSsh)
            }))
          });
        }

        if (!isSsh && window.electronNative && typeof window.electronNative.revealInFilePicker === 'function') {
          items.push({
            label: t.revealInOs,
            icon: 'folder',
            onSelect: () => window.electronNative.revealInFilePicker(file.cleanFileUrl)
          });
        }

        items.push(
          { type: 'separator' },
          {
            label: t.copyPath,
            icon: 'path',
            onSelect: () => copyText(file.fsPath)
          },
          {
            label: t.copyFileName,
            icon: 'copy',
            onSelect: () => copyText(file.fileName)
          }
        );

        if (isHtml && (isSsh || typeof window.__agOpenInBrowser !== 'function')) {
          items.push({
            label: t.copyBrowserUrl,
            icon: 'link',
            onSelect: () => copyText(file.cleanFileUrl)
          });
        }

        return items;
      }

      function onContextMenu(e) {
        const target =
          e.target instanceof Element
            ? e.target
            : e.target && e.target.parentElement instanceof Element
            ? e.target.parentElement
            : null;
        if (!target) return;

        if (target.closest(`#${MENU_ID}, #${SUBMENU_ID}`)) {
          e.preventDefault();
          return;
        }

        // Antigravity 2.40.0+ Electron desktop main window has no Chromium default `webContents`
        // context-menu handler; both official Base UI menus and native OS IPC menus
        // (`window.electronNative.showContextMenu`) are dispatched from React `#root`.
        // Yield Shift+Right-Click cleanly WITHOUT `stopImmediatePropagation()` so Shift+Right-Click
        // opens the official host / Monaco / xterm context menu instead of becoming a dead click.
        if (e.shiftKey) {
          if (menuEl) closeMenu();
          return;
        }

        if (target.closest(PASS_THROUGH_SEL)) {
          if (menuEl) closeMenu();
          return;
        }

        const t = contextStrings();
        const insidePureEditor = Boolean(target.closest('[data-lexical-editor="true"], textarea, input'));
        const isFilePillInsideEditor = Boolean(target.closest('.inline-pill, [data-uri], a[href^="file:"], a[href^="vscode-"]'));

        if (!insidePureEditor || isFilePillInsideEditor) {
          const fileTarget = resolveFileTarget(target);
          if (fileTarget) {
            e.preventDefault();
            e.stopImmediatePropagation();
            openMenu(buildFileMenuItems(fileTarget, t), e.clientX, e.clientY);
            return;
          }
        }

        let editable = target.closest(EDITABLE_SEL);
        if (!editable) {
          const composer = target.closest(COMPOSER_SEL);
          if (composer && !target.closest('button, [role="button"], a, [data-ag-metrics-pill], #ag-live-metrics-pill')) {
            editable = composer.querySelector('[data-lexical-editor="true"], [contenteditable="true"], textarea');
          }
        }

        if (editable) {
          if (window.sshRemote && window.sshRemote.kind === 'ssh') return;
          e.preventDefault();
          e.stopImmediatePropagation();

          const snap = captureEditableSnapshot(editable);
          const hasSel = Boolean(snap.selectedText);
          const items = [
            {
              label: t.cut,
              icon: 'cut',
              kbd: `${MOD}X`,
              disabled: snap.readOnly || !hasSel,
              onSelect: () => performCut(snap)
            },
            {
              label: t.copy,
              icon: 'copy',
              kbd: `${MOD}C`,
              disabled: !hasSel,
              onSelect: () => performCopy(snap)
            },
            {
              label: t.paste,
              icon: 'paste',
              kbd: `${MOD}V`,
              disabled: snap.readOnly,
              onSelect: () => performPaste(snap)
            },
            { type: 'separator' },
            {
              label: t.selectAll,
              icon: 'selectAll',
              kbd: `${MOD}A`,
              disabled: !snap.hasContent,
              onSelect: () => performSelectAll(snap)
            }
          ];
          openMenu(items, e.clientX, e.clientY);
          return;
        }

        const chatZone = target.closest(CHAT_ZONE_SEL);
        if (!chatZone) return;

        const inDialog = target.closest('[role="dialog"]');
        if (inDialog && !target.closest('[data-markdown-root], .prose, .markdown')) return;

        const linkRaw = target.closest('a[href]');
        const linkEl = linkRaw && /^(https?:|mailto:)/i.test(linkRaw.href || '') ? linkRaw : null;
        const imgTarget = resolveChatImageTarget(target);
        const { text: selectedText, range: selectedRange } = getSelectionInside(null);

        // Non-local URL/bookmark artifact cards mount Antigravity's native Base UI context menu
        // (local-file artifact cards are already handled by resolveFileTarget above).
        if (!selectedText && target.closest('[data-testid="artifact-card"], .artifact-card')) {
          if (menuEl) closeMenu();
          return;
        }

        if (!linkEl && !imgTarget && !selectedText && target.closest('video, audio, canvas, button, [role="button"], summary, select')) {
          return;
        }

        e.preventDefault();
        e.stopImmediatePropagation();

        const items = [];
        if (linkEl) {
          const href = linkEl.href;
          const linkText = (linkEl.innerText || linkEl.textContent || '').trim();
          items.push(
            {
              label: t.openInBrowser,
              icon: 'globe',
              onSelect: () => openExternalUri(href)
            },
            {
              label: t.copyLink,
              icon: 'link',
              onSelect: () => copyText(href)
            }
          );

          if (selectedText) {
            items.push(
              { type: 'separator' },
              {
                label: t.copySelection,
                icon: 'copy',
                kbd: `${MOD}C`,
                onSelect: () => copySelectionWithNativeFallback(selectedText, selectedRange)
              }
            );
          } else if (linkText && linkText !== href) {
            items.push({
              label: t.copyLinkText,
              icon: 'copy',
              onSelect: () => copyText(linkText)
            });
          }
          if (imgTarget) {
            items.push({ type: 'separator' }, ...buildImageActionItems(imgTarget, t, { skipDuplicateHref: href }));
          }
        } else if (imgTarget) {
          items.push(...buildImageActionItems(imgTarget, t));
          if (selectedText) {
            items.push(
              { type: 'separator' },
              {
                label: t.copySelection,
                icon: 'copy',
                kbd: `${MOD}C`,
                onSelect: () => copySelectionWithNativeFallback(selectedText, selectedRange)
              }
            );
          }
        } else {
          items.push({
            label: t.copy,
            icon: 'copy',
            kbd: `${MOD}C`,
            disabled: !selectedText,
            onSelect: () => copySelectionWithNativeFallback(selectedText, selectedRange)
          });

          const preEl = target.closest('pre');
          if (preEl) {
            const codeText = extractPreCodeText(preEl);
            if (codeText) {
              items.push({
                label: t.copyCodeBlock,
                icon: 'code',
                onSelect: () => copyText(codeText)
              });
            }
          }
        }

        openMenu(items, e.clientX, e.clientY);
      }

      function onPointerDown(e) {
        if (!menuEl) return;
        if (e.target instanceof Node && (menuEl.contains(e.target) || (subMenuEl && subMenuEl.contains(e.target)))) {
          return;
        }
        closeMenu();
      }

      function onKeyDown(e) {
        if (!menuEl) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeMenu();
          return;
        }

        if (inSubmenu && subMenuEl && subItemButtons.length > 0) {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            e.stopPropagation();
            moveInList(subItemButtons, subActiveIndex, 1, setSubActive);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            e.stopPropagation();
            moveInList(subItemButtons, subActiveIndex, -1, setSubActive);
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            e.stopPropagation();
            closeSubmenu();
          } else if (e.key === 'Enter' && subActiveIndex >= 0 && subItemButtons[subActiveIndex]) {
            const btn = subItemButtons[subActiveIndex];
            if (btn.getAttribute('aria-disabled') !== 'true') {
              e.preventDefault();
              e.stopPropagation();
              closeMenu();
              try {
                const res = btn.__agOnSelect?.();
                if (res && typeof res.catch === 'function') res.catch(() => {});
              } catch (err) {}
            }
          }
          return;
        }

        if (e.key === 'ArrowDown') {
          e.preventDefault();
          e.stopPropagation();
          closeSubmenu();
          moveInList(itemButtons, activeIndex, 1, setMainActive);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          e.stopPropagation();
          closeSubmenu();
          moveInList(itemButtons, activeIndex, -1, setMainActive);
        } else if (e.key === 'ArrowRight' && activeIndex >= 0 && itemButtons[activeIndex]) {
          const btn = itemButtons[activeIndex];
          if (btn.__agSubmenu && btn.getAttribute('aria-disabled') !== 'true') {
            e.preventDefault();
            e.stopPropagation();
            openSubmenu(btn, btn.__agSubmenu, true);
          }
        } else if (e.key === 'Enter' && activeIndex >= 0 && itemButtons[activeIndex]) {
          const btn = itemButtons[activeIndex];
          if (btn.getAttribute('aria-disabled') !== 'true') {
            e.preventDefault();
            e.stopPropagation();
            if (btn.__agSubmenu) {
              openSubmenu(btn, btn.__agSubmenu, true);
              return;
            }
            closeMenu();
            try {
              const res = btn.__agOnSelect?.();
              if (res && typeof res.catch === 'function') res.catch(() => {});
            } catch (err) {}
          }
        }
      }

      function onDismiss() {
        if (menuEl) closeMenu();
      }

      // 平时全局仅保留 contextmenu 单一捕获监听；关闭类监听在 openMenu 时按需挂载、closeMenu 时立即解绑
      window.addEventListener('contextmenu', onContextMenu, true);

      window.__ag_cleanup_fns.push(() => {
        closeMenu();
        unbindMenuDismissListeners();
        window.removeEventListener('contextmenu', onContextMenu, true);
        cleanupContextMenuDom();
      });
    })();
  } else {
    cleanupContextMenuDom();
  }
  /* __AG_CONTEXT_MENU_JS_END__ */

  // ============================================================================
  // 4.9 Amark 反向激活对话零点击路由跳转桥（未装 Amark 时零全局属性、零 message 监听）
  // ============================================================================
  if (!IS_SWARM_PLUGIN_FRAME && boot.amarkInstalled) {
    let amarkAuxOpenTimer = 0;
    let amarkCarryoverTimer = 0;
    const clearAmarkAuxTimers = () => {
      if (amarkAuxOpenTimer) {
        clearTimeout(amarkAuxOpenTimer);
        amarkAuxOpenTimer = 0;
      }
      if (amarkCarryoverTimer) {
        clearInterval(amarkCarryoverTimer);
        amarkCarryoverTimer = 0;
      }
    };

    const isVisibleAmarkUiEl = (el) => {
      if (!el || !el.isConnected) return false;
      const rect = el.getBoundingClientRect?.();
      if (!rect || rect.width < 4 || rect.height < 4) return false;
      const style = window.getComputedStyle?.(el);
      return !style || (style.display !== 'none' && style.visibility !== 'hidden');
    };

    const findMainComposerEditorEl = () => {
      const candidates = [
        '.agy-home [data-lexical-editor="true"]',
        '.agy-home [contenteditable="true"]',
        '.agy-home textarea',
        '#antigravity\\.agentSidePanelInputBox [data-lexical-editor="true"]',
        '[id="antigravity.agentSidePanelInputBox"] [data-lexical-editor="true"]',
        '.surface-composer [data-lexical-editor="true"]',
        '.surface-composer [contenteditable="true"]',
        '[data-lexical-editor="true"]',
      ];
      for (const sel of candidates) {
        const list = document.querySelectorAll(sel);
        for (let i = 0; i < list.length; i++) {
          const el = list[i];
          if (!isVisibleAmarkUiEl(el)) continue;
          if (
            el.closest(
              '[data-testid="side-question-tab-composer"], [data-side-panel-composer], [data-testid="subagent-tab-conversation"], [data-testid="aux-pane-floating-composer"]'
            )
          ) {
            continue;
          }
          return el;
        }
      }
      return null;
    };

    const ensureAmarkOpenInAuxPane = (auxOpts) => {
      const waitConvoRoute = Boolean(auxOpts && auxOpts.waitForConversationRoute);
      const excludeOldConvoPath = String((auxOpts && auxOpts.excludeConvoPath) || '');
      const restoreComposerFocus = Boolean(auxOpts && auxOpts.restoreComposerFocus);
      const armHomeToConvoCarryover = Boolean(auxOpts && auxOpts.armHomeToConvoCarryover);
      if (amarkAuxOpenTimer) {
        clearTimeout(amarkAuxOpenTimer);
        amarkAuxOpenTimer = 0;
      }

      const startedAt = Date.now();
      let ticks = 0;
      let toggledSidebarAt = 0;
      let clickedNewTabAt = 0;
      let typedSearchAt = 0;
      let clickedExtMenuAt = 0;

      const finishAuxOpen = () => {
        if (restoreComposerFocus) {
          setTimeout(() => {
            try {
              findMainComposerEditorEl()?.focus();
            } catch (e) {}
          }, 70);
        }
        if (armHomeToConvoCarryover) {
          if (amarkCarryoverTimer) clearInterval(amarkCarryoverTimer);
          const carryStart = Date.now();
          amarkCarryoverTimer = setInterval(() => {
            const p = String((window.location && window.location.pathname) || '');
            if (/^\/c\//.test(p) && p !== excludeOldConvoPath) {
              clearInterval(amarkCarryoverTimer);
              amarkCarryoverTimer = 0;
              ensureAmarkOpenInAuxPane({
                waitForConversationRoute: false,
                restoreComposerFocus: false,
                armHomeToConvoCarryover: false,
              });
              return;
            }
            if (Date.now() - carryStart > 90000) {
              clearInterval(amarkCarryoverTimer);
              amarkCarryoverTimer = 0;
            }
          }, 220);
        }
      };

      const stepAuxOpen = () => {
        amarkAuxOpenTimer = 0;
        ticks += 1;
        const now = Date.now();
        const pathname = String((window.location && window.location.pathname) || '');

        // Never try to toggle aux_pane while still inside the full-page `/views/` route
        if (/^\/views(?:\/|$)/.test(pathname)) {
          if (ticks < 45) {
            amarkAuxOpenTimer = setTimeout(stepAuxOpen, 95);
          }
          return;
        }

        // When prompt auto-submit is in flight, wait until `/c/<newCid>` mounts so Amark opens
        // directly in the new conversation's cascade panelScope (fallback after 2.1s if still on home)
        if (waitConvoRoute && now - startedAt < 2100) {
          const onNewConvo = /^\/c\//.test(pathname) && pathname !== excludeOldConvoPath;
          if (!onNewConvo) {
            amarkAuxOpenTimer = setTimeout(stepAuxOpen, 90);
            return;
          }
        }

        const toggleBtn =
          document.querySelector('button[data-testid="toggle-aux-sidebar"]') ||
          document.querySelector('button[data-testid="mobile-toggle-aux-sidebar"]');
        const strip = document.querySelector('[data-side-panel-strip]');
        const searchInput = document.querySelector('input[data-testid="new-tab-search-input"]');
        const panelOpen = Boolean(
          (toggleBtn && toggleBtn.getAttribute('aria-expanded') === 'true') ||
            isVisibleAmarkUiEl(strip) ||
            isVisibleAmarkUiEl(searchInput)
        );

        if (panelOpen && strip && isVisibleAmarkUiEl(strip)) {
          const activeTabId = String(strip.getAttribute('data-active-tab-id') || '').toLowerCase();
          if (activeTabId.includes('amark')) {
            finishAuxOpen();
            return;
          }
          const tabNodes = strip.querySelectorAll('[data-tab-id]');
          for (let i = 0; i < tabNodes.length; i++) {
            const tabEl = tabNodes[i];
            if (!isVisibleAmarkUiEl(tabEl)) continue;
            const tid = String(tabEl.getAttribute('data-tab-id') || '').toLowerCase();
            const label = String(tabEl.textContent || '').trim().toLowerCase();
            if (tid.includes('amark') || label === 'amark') {
              const clickTarget = tabEl.closest('button, [role="tab"]') || tabEl;
              clickTarget.click();
              finishAuxOpen();
              return;
            }
          }
        }

        if (!panelOpen) {
          if (toggleBtn && isVisibleAmarkUiEl(toggleBtn) && now - toggledSidebarAt > 650) {
            toggledSidebarAt = now;
            toggleBtn.click();
          }
          if (ticks < 45) {
            amarkAuxOpenTimer = setTimeout(stepAuxOpen, 95);
          }
          return;
        }

        // 2.36.0+ New Tab search launcher (`newTab__empty`)
        if (searchInput && isVisibleAmarkUiEl(searchInput)) {
          const resultBtns = document.querySelectorAll(
            'button[data-testid^="new-tab-result-"], [role="listbox"] button[role="option"]'
          );
          for (let i = 0; i < resultBtns.length; i++) {
            const opt = resultBtns[i];
            if (!isVisibleAmarkUiEl(opt)) continue;
            const dtid = String(opt.getAttribute('data-testid') || '').toLowerCase();
            const txt = String(opt.textContent || '').trim().toLowerCase();
            if (dtid.includes('amark') || txt === 'amark' || txt.startsWith('amark')) {
              opt.click();
              finishAuxOpen();
              return;
            }
          }

          if (now - typedSearchAt > 550) {
            typedSearchAt = now;
            try {
              const prevVal = searchInput.value;
              const setter = Object.getOwnPropertyDescriptor(
                window.HTMLInputElement.prototype,
                'value'
              )?.set;
              if (setter) setter.call(searchInput, 'amark');
              else searchInput.value = 'amark';
              if (searchInput._valueTracker && typeof searchInput._valueTracker.setValue === 'function') {
                searchInput._valueTracker.setValue(prevVal);
              }
              searchInput.dispatchEvent(new Event('input', { bubbles: true }));
            } catch (e) {}
          }
          if (ticks < 45) {
            amarkAuxOpenTimer = setTimeout(stepAuxOpen, 75);
          }
          return;
        }

        // Classic submenu item if already open
        const mcpMenuItems = document.querySelectorAll('[data-testid="plugins-submenu-mcp-app-item"]');
        for (let i = 0; i < mcpMenuItems.length; i++) {
          const item = mcpMenuItems[i];
          if (!isVisibleAmarkUiEl(item)) continue;
          if (String(item.textContent || '').trim().toLowerCase().includes('amark')) {
            item.click();
            finishAuxOpen();
            return;
          }
        }

        // Open New Tab view inside an already-open side panel
        const newTabBtn = document.querySelector('button[data-testid="side-panel-new-tab-button"]');
        if (newTabBtn && isVisibleAmarkUiEl(newTabBtn) && now - clickedNewTabAt > 650) {
          clickedNewTabAt = now;
          newTabBtn.click();
          if (ticks < 45) {
            amarkAuxOpenTimer = setTimeout(stepAuxOpen, 85);
          }
          return;
        }

        // Classic plus dropdown fallback
        const extSubTrigger =
          document.querySelector('[data-testid="plugins-submenu-trigger"]') ||
          document.querySelector('button[data-testid="new-tab-card-extensions"]');
        if (extSubTrigger && isVisibleAmarkUiEl(extSubTrigger) && now - clickedExtMenuAt > 550) {
          clickedExtMenuAt = now;
          extSubTrigger.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
          extSubTrigger.click();
          if (ticks < 45) {
            amarkAuxOpenTimer = setTimeout(stepAuxOpen, 85);
          }
          return;
        }

        // Legacy 2.35/2.36 fallback (removed in 2.39+/Insiders where `side-panel-new-tab-button` handles all tabs)
        const plusDropdown = document.querySelector('[data-testid="aux-panel-plus-dropdown-trigger"]');
        if (plusDropdown && isVisibleAmarkUiEl(plusDropdown) && now - clickedNewTabAt > 650) {
          clickedNewTabAt = now;
          plusDropdown.click();
        }

        if (ticks < 45) {
          amarkAuxOpenTimer = setTimeout(stepAuxOpen, 95);
        }
      };

      amarkAuxOpenTimer = setTimeout(stepAuxOpen, 95);
    };

    let lastAmarkNavCid = '';
    let lastAmarkNavAt = 0;
    const navigateToConversation = (rawCid, opts) => {
      const cid = String(rawCid || '').trim();
      if (!/^[A-Za-z0-9._-]{6,128}$/.test(cid)) return false;
      if (opts && opts.multiWindow && !opts.fromFrame) {
        const hasFocus = typeof document.hasFocus === 'function' && document.hasFocus();
        const wsName = opts.workspaceName ? String(opts.workspaceName).toLowerCase() : '';
        const titleMatches =
          wsName.length > 0 &&
          typeof document.title === 'string' &&
          document.title.toLowerCase().includes(wsName);
        if (!hasFocus && !titleMatches) return false;
      }
      const now = Date.now();
      if (cid === lastAmarkNavCid && now - lastAmarkNavAt < 2500) return true;
      lastAmarkNavCid = cid;
      lastAmarkNavAt = now;
      const shouldOpenAux = Boolean(opts && opts.openAuxPane);
      const targetPath = `/c/${cid}`;
      if (window.location && window.location.pathname === targetPath) {
        if (shouldOpenAux) {
          ensureAmarkOpenInAuxPane({ waitForConversationRoute: false });
        }
        return true;
      }

      const clickSidebarRowIfPresent = () => {
        try {
          const escPath =
            typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
              ? CSS.escape(targetPath)
              : targetPath.replace(/"/g, '\\"');
          const link = document.querySelector(
            `a[href="${escPath}"], [data-testid="conversation-row-sidebar"] a[href^="${escPath}"]`
          );
          if (link && typeof link.click === 'function') {
            link.click();
            return true;
          }
        } catch (e) {}
        return false;
      };

      if (clickSidebarRowIfPresent()) {
        if (shouldOpenAux) {
          ensureAmarkOpenInAuxPane({ waitForConversationRoute: true });
        }
        return true;
      }

      try {
        window.history.pushState({}, '', targetPath);
        window.dispatchEvent(new PopStateEvent('popstate'));
      } catch (e) {}

      for (const delay of [140, 380, 750]) {
        setTimeout(() => {
          if (window.location && window.location.pathname !== targetPath) {
            clickSidebarRowIfPresent();
          } else if (!document.querySelector('[data-testid="conversation-view"]')) {
            clickSidebarRowIfPresent();
          }
        }, delay);
      }
      if (shouldOpenAux) {
        ensureAmarkOpenInAuxPane({ waitForConversationRoute: true });
      }
      return true;
    };

    window.__ag_navigate_to_conversation = navigateToConversation;

    let lastAmarkCreateReqKey = '';
    let lastAmarkCreateReqAt = 0;
    const createConversationFromAmark = (payload, opts) => {
      if (!payload || typeof payload !== 'object') return false;
      const wsName = String(
        (opts && opts.workspaceName) || payload.workspaceName || ''
      ).trim();
      if (opts && opts.multiWindow && !opts.fromFrame) {
        const hasFocus = typeof document.hasFocus === 'function' && document.hasFocus();
        const wsLower = wsName.toLowerCase();
        const titleMatches =
          wsLower.length > 0 &&
          typeof document.title === 'string' &&
          document.title.toLowerCase().includes(wsLower);
        if (!hasFocus && !titleMatches) return false;
      }
      const prompt = typeof payload.prompt === 'string' ? payload.prompt.trim() : '';
      const autoSubmit = payload.autoSubmit !== false;
      const shouldOpenAux = payload.openAuxPane !== false;
      const reqKey =
        String(payload.requestId || '').trim() || `${wsName}|${prompt.slice(0, 120)}`;
      const now = Date.now();
      if (reqKey === lastAmarkCreateReqKey && now - lastAmarkCreateReqAt < 3000) return true;
      lastAmarkCreateReqKey = reqKey;
      lastAmarkCreateReqAt = now;

      const initialPathname = String((window.location && window.location.pathname) || '');
      const initialConvoPath = /^\/c\//.test(initialPathname) ? initialPathname : '';
      const isVisibleEl = isVisibleAmarkUiEl;

      const isNewChatLabel = (str) => {
        const s = String(str || '').trim().toLowerCase();
        if (!s) return false;
        return (
          s === 'new conversation' ||
          s === 'new chat' ||
          s === '新建对话' ||
          s === '新对话' ||
          s.includes('new conversation') ||
          s.includes('新建对话') ||
          s.includes('opens the new conversation') ||
          s.includes('打开此项目的新建对话')
        );
      };

      const isClickableForHoverAction = (el) => {
        if (!el || !el.isConnected) return false;
        const style = window.getComputedStyle?.(el);
        if (style && (style.display === 'none' || style.visibility === 'hidden')) return false;
        const rect = el.getBoundingClientRect?.();
        return Boolean(rect && rect.width >= 4 && rect.height >= 4);
      };

      const isExactNewChatText = (str) => {
        const s = String(str || '').trim().toLowerCase();
        return s === 'new conversation' || s === 'new chat' || s === '新建对话' || s === '新对话';
      };

      const isNonNewChatActionLabel = (str) => {
        const s = String(str || '').trim().toLowerCase();
        if (!s) return false;
        return (
          s.includes('more') ||
          s.includes('menu') ||
          s.includes('option') ||
          s.includes('setting') ||
          s.includes('delete') ||
          s.includes('remove') ||
          s.includes('collapse') ||
          s.includes('expand') ||
          s.includes('pin') ||
          s.includes('unpin') ||
          s.includes('rename') ||
          s.includes('archive') ||
          s.includes('更多') ||
          s.includes('菜单') ||
          s.includes('设置') ||
          s.includes('删除') ||
          s.includes('折叠') ||
          s.includes('展开') ||
          s.includes('置顶') ||
          s.includes('重命名') ||
          s.includes('归档')
        );
      };

      const matchProjectLabel = (text, targetLower, exactOnly) => {
        const clean = String(text || '').trim().toLowerCase();
        if (!clean) return false;
        return exactOnly ? clean === targetLower : clean.includes(targetLower);
      };

      const findProjectRowScope = (hdr) => {
        const p1 = hdr.parentElement;
        if (!p1) return hdr;
        const p2 = p1.parentElement;
        if (p2 && p2.querySelectorAll('[data-testid="project-header"]').length === 1) {
          return p2;
        }
        return p1;
      };

      const tryTriggerProjectNewChat = () => {
        if (!wsName) return false;
        const wsLower = wsName.toLowerCase();
        const headers = Array.from(document.querySelectorAll('[data-testid="project-header"]'));
        for (const exactOnly of [true, false]) {
          for (let i = 0; i < headers.length; i++) {
            const hdr = headers[i];
            if (!matchProjectLabel(hdr.textContent, wsLower, exactOnly)) continue;
            const row = findProjectRowScope(hdr);
            const btns = Array.from(row.querySelectorAll('button, a')).filter((btn) => {
              if (btn === hdr) return false;
              if (btn.matches && btn.matches('a[href^="/c/"]')) return false;
              if (btn.closest && btn.closest('[data-testid^="conversation-row"], a[href^="/c/"]')) return false;
              return true;
            });
            // Pass 1: explicit new-chat label/testid (even if hover-revealed with opacity:0)
            for (const btn of btns) {
              if (!isClickableForHoverAction(btn)) continue;
              const attrMeta = [
                btn.getAttribute('aria-label'),
                btn.getAttribute('title'),
                btn.getAttribute('data-testid'),
              ].join(' ');
              if (isNewChatLabel(attrMeta) || isExactNewChatText(btn.textContent)) {
                btn.click();
                return true;
              }
            }
            // Pass 2: fallback icon button, strictly <button> and excluding menu/more/expand/pin controls
            for (const btn of btns) {
              if (btn.tagName !== 'BUTTON') continue;
              if (!isClickableForHoverAction(btn)) continue;
              if (btn.getAttribute('aria-haspopup')) continue;
              const meta = [
                btn.getAttribute('aria-label'),
                btn.getAttribute('title'),
                btn.getAttribute('data-testid'),
                btn.textContent,
              ].join(' ');
              if (isNonNewChatActionLabel(meta)) continue;
              if (btn.querySelector('svg')) {
                btn.click();
                return true;
              }
            }
          }
        }
        return false;
      };

      const triggerNewConversationView = () => {
        if (tryTriggerProjectNewChat()) {
          return 'targeted';
        }

        const directSelectors = [
          'button[data-testid="app-icon-new-conversation-button"]',
          'a[href="/"]',
          'a[href="/new"]',
          'button[data-testid*="new-conversation"]',
          'button[data-testid*="new-chat"]',
          'a[data-testid*="new-conversation"]',
        ];
        for (const sel of directSelectors) {
          const el = document.querySelector(sel);
          if (el && isVisibleEl(el) && typeof el.click === 'function') {
            el.click();
            return 'fallback';
          }
        }

        const allClickable = document.querySelectorAll('button, a');
        for (let i = 0; i < allClickable.length; i++) {
          const el = allClickable[i];
          if (!isVisibleEl(el)) continue;
          const label =
            el.getAttribute('aria-label') ||
            el.getAttribute('title') ||
            (el.textContent || '').trim();
          if (isNewChatLabel(label)) {
            el.click();
            return 'fallback';
          }
        }

        try {
          if (window.location && window.location.pathname !== '/') {
            window.history.pushState({}, '', '/');
            window.dispatchEvent(new PopStateEvent('popstate'));
            return 'fallback';
          }
        } catch (e) {}
        return 'none';
      };

      const findMainNewChatEditor = findMainComposerEditorEl;

      const injectTextIntoEditable = (editable, text) => {
        try {
          editable.focus();
        } catch (e) {}

        if (editable.tagName === 'TEXTAREA' || editable.tagName === 'INPUT') {
          try {
            const prev = editable.value;
            const proto =
              editable.tagName === 'TEXTAREA'
                ? window.HTMLTextAreaElement.prototype
                : window.HTMLInputElement.prototype;
            const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
            if (setter) setter.call(editable, text);
            else editable.value = text;
            if (editable._valueTracker && typeof editable._valueTracker.setValue === 'function') {
              editable._valueTracker.setValue(prev);
            }
            editable.dispatchEvent(new Event('input', { bubbles: true }));
            return true;
          } catch (e) {
            return false;
          }
        }

        // Select any existing draft content first so insertion replaces cleanly rather than appending
        try {
          if (!document.execCommand || !document.execCommand('selectAll')) {
            const sel = window.getSelection?.();
            const range = document.createRange();
            range.selectNodeContents(editable);
            sel?.removeAllRanges();
            sel?.addRange(range);
          }
        } catch (e) {}

        // 1) Primary path for Lexical (`[data-lexical-editor="true"]`): synchronous `ClipboardEvent('paste')`
        //    Lexical calls `ev.preventDefault()` synchronously while queuing its async editor commit, so
        //    checking `ev.defaultPrevented` avoids ANY race against async `editable.textContent` updates
        //    and eliminates duplicate `execCommand` + `beforeinput` injection!
        let handled = false;
        try {
          const dt = new DataTransfer();
          dt.setData('text/plain', text);
          const pasteEv = new ClipboardEvent('paste', {
            clipboardData: dt,
            bubbles: true,
            cancelable: true,
          });
          handled = !editable.dispatchEvent(pasteEv) || pasteEv.defaultPrevented;
        } catch (e) {}

        // 2) Fallback for rich editors that intercept `beforeinput` without `paste`
        if (!handled) {
          try {
            const biEv = new InputEvent('beforeinput', {
              inputType: 'insertText',
              data: text,
              bubbles: true,
              cancelable: true,
            });
            handled = !editable.dispatchEvent(biEv) || biEv.defaultPrevented;
          } catch (e) {}
        }

        // 3) Final fallback for plain non-intercepted contenteditable
        if (!handled) {
          try {
            document.execCommand?.('insertText', false, text);
          } catch (e) {}
        }
        return true;
      };

      const clickSendOrPressEnter = (editable, onSent) => {
        let attempts = 0;
        const trySend = () => {
          attempts += 1;
          const scope =
            editable.closest(
              '.agy-home, .surface-composer, [id="antigravity.agentSidePanelInputBox"]'
            ) || document;
          const sendBtn =
            scope.querySelector('button[data-testid="send-button"]') ||
            document.querySelector('button[data-testid="send-button"]');
          if (
            sendBtn &&
            isVisibleEl(sendBtn) &&
            !sendBtn.disabled &&
            sendBtn.getAttribute('aria-disabled') !== 'true'
          ) {
            sendBtn.click();
            if (typeof onSent === 'function') onSent();
            return;
          }
          if (attempts < 12) {
            setTimeout(trySend, 85);
            return;
          }
          try {
            editable.focus();
            editable.dispatchEvent(
              new KeyboardEvent('keydown', {
                key: 'Enter',
                code: 'Enter',
                keyCode: 13,
                which: 13,
                bubbles: true,
                cancelable: true,
              })
            );
          } catch (e) {}
          if (typeof onSent === 'function') onSent();
        };
        setTimeout(trySend, 110);
      };

      const triggerResult = triggerNewConversationView();
      let retriedWorkspaceSelect = triggerResult === 'targeted' || !wsName;

      let pollCount = 0;
      const pollForFreshComposer = () => {
        pollCount += 1;
        const pathname = String((window.location && window.location.pathname) || '');
        const onOldConversation =
          Boolean(initialConvoPath && pathname === initialConvoPath) &&
          !document.querySelector('.agy-home');
        const editable = onOldConversation ? null : findMainNewChatEditor();
        if (editable) {
          if (!retriedWorkspaceSelect) {
            retriedWorkspaceSelect = true;
            if (tryTriggerProjectNewChat()) {
              setTimeout(pollForFreshComposer, 160);
              return;
            }
          }
          try {
            editable.focus();
          } catch (e) {}
          if (prompt) {
            injectTextIntoEditable(editable, prompt);
            if (autoSubmit) {
              clickSendOrPressEnter(editable, () => {
                if (shouldOpenAux) {
                  ensureAmarkOpenInAuxPane({
                    waitForConversationRoute: true,
                    excludeConvoPath: initialConvoPath,
                    restoreComposerFocus: false,
                    armHomeToConvoCarryover: false,
                  });
                }
              });
            } else if (shouldOpenAux) {
              ensureAmarkOpenInAuxPane({
                waitForConversationRoute: false,
                excludeConvoPath: initialConvoPath,
                restoreComposerFocus: true,
                armHomeToConvoCarryover: true,
              });
            }
          } else if (shouldOpenAux) {
            ensureAmarkOpenInAuxPane({
              waitForConversationRoute: false,
              excludeConvoPath: initialConvoPath,
              restoreComposerFocus: true,
              armHomeToConvoCarryover: true,
            });
          }
          return;
        }
        if (pollCount < 32) {
          setTimeout(pollForFreshComposer, 80);
        }
      };

      setTimeout(pollForFreshComposer, 90);
      return true;
    };

    window.__ag_amark_create_conversation = createConversationFromAmark;
    window.__ag_ensure_amark_aux_pane = ensureAmarkOpenInAuxPane;

    const isChildIframeSource = (src) => {
      if (!src) return false;
      if (src === window) return true;
      try {
        const frames = document.querySelectorAll('iframe');
        for (let i = 0; i < frames.length; i++) {
          if (frames[i].contentWindow === src) return true;
          try {
            const inner = frames[i].contentDocument?.querySelectorAll('iframe');
            if (inner) {
              for (let j = 0; j < inner.length; j++) {
                if (inner[j].contentWindow === src) return true;
              }
            }
          } catch (e) {}
        }
      } catch (e) {}
      return false;
    };

    const onAmarkPostMessage = (e) => {
      const d = e && e.data;
      if (!d || typeof d !== 'object') return;
      if (d.type === 'amark:activated-conversation') {
        if (!isChildIframeSource(e.source)) return;
        navigateToConversation(d.conversationId, {
          fromFrame: true,
          openAuxPane: d.openAuxPane !== false,
        });
      } else if (d.type === 'amark:create-conversation') {
        if (!isChildIframeSource(e.source)) return;
        createConversationFromAmark(d, { fromFrame: true });
      }
    };
    window.addEventListener('message', onAmarkPostMessage);
    window.__ag_cleanup_fns.push(() => {
      clearAmarkAuxTimers();
      window.removeEventListener('message', onAmarkPostMessage);
      try {
        delete window.__ag_navigate_to_conversation;
        delete window.__ag_amark_create_conversation;
        delete window.__ag_ensure_amark_aux_pane;
      } catch (e) {
        window.__ag_navigate_to_conversation = undefined;
        window.__ag_amark_create_conversation = undefined;
        window.__ag_ensure_amark_aux_pane = undefined;
      }
    });
  }


  // ============================================================================
  // 4.8 侧栏全局配额卡片（基于官方公开第一方 CLI `agy usage --json` 纯手动查询）
  // 零后台轮询、零 React Fiber 反射、零私有配额接口；单击主动查询 + 15s 冷却；
  // 支持外观设置总开关与 modules.quotaBar: false 零开销卸载，及外部插件接管钩子。
  // ============================================================================
/**
 * ghang-antigravity-local-ui — Standalone user/custom.js plugin (Quota Bar module)
 *
 * Features:
 * - Bottom-left global quota card above Settings (dual rounded bars / side-by-side dual rings,
 *   auto-collapsing to compact dual rings when sidebar width < 110px via ResizeObserver).
 * - Clickable / hoverable detail popover (#ag-quota-tooltip) with active pool highlight.
 * - Configurable in Settings -> Appearance (Style: Bar/Ring, Click: Details/Refresh/Settings,
 *   5h countdown co-display), persisted via cookie + localStorage dual-write & synced across windows.
 * - Zero core/daemon.mjs edits, zero MutationObserver, full cleanup via ctx.onCleanup.
 * - Optional extension hooks via window.__agQuotaBarHooks.
 */
((ctx) => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.top !== window) return;
  if (window.location && String(window.location.protocol || '').startsWith('plugin:')) return;
  if (ctx?.config?.enabled === false) return;

  const QUOTA_TAKEOVER_PROTOCOL = 'chuanban-quota-v2';
  let activeTeardownQuotaBar = null;

  function bootQuotaBar() {
    if (ctx?.config?.enabled === false || ctx?.modules?.quotaBar !== true) return;
    if (typeof activeTeardownQuotaBar === 'function') {
      try {
        activeTeardownQuotaBar();
      } catch (e) {}
    } else if (typeof window.__ag_teardown_quota_bar_fn === 'function') {
      try {
        window.__ag_teardown_quota_bar_fn({ takeoverProtocol: QUOTA_TAKEOVER_PROTOCOL });
      } catch (e) {}
    }

  const STORAGE_KEY = 'ag-quota-cache-v1';
  const PREFS_STORAGE_KEY = 'ag-quota-bar-prefs-v1';
  const PREFS_COOKIE_KEY = 'ag_qb_prefs';
  const PREFS_COOKIE_MAX_AGE_SEC = 31536000;
  const SIDEBAR_WRAP_ID = 'ag-sidebar-quota-wrap';
  const SIDEBAR_BTN_ID = 'ag-sidebar-quota-btn';
  const LEGACY_PILL_ID = 'ag-titlebar-quota-pill';
  const TOOLTIP_ID = 'ag-quota-tooltip';
  const CD_TOAST_ID = 'ag-quota-cd-toast';
  const COMPACT_WIDTH_PX = 110;
  const POLL_INTERVAL_MS = 60000;
  const MANUAL_COOLDOWN_MS = 15000;
  const HOVER_REFRESH_COOLDOWN_MS = 30000;
  let manualCooldownNoticeUntil = 0;
  const ACCOUNT_META_TTL_MS = 5 * 60 * 1000;
  const STATE_WATCH_INTERVAL_MS = 1500;
  const COLD_BOOT_RETRY_MS = 1500;
  const MAX_COLD_BOOT_RETRIES = 8;

  /* QUOTA_BAR_LOGIC_START */
  function normalizeQuotaBarStyleValue(rawVal) {
    const s = String(rawVal || '').trim().toLowerCase();
    if (s === 'compact' || s === '极简' || s === '極簡' || s === 'コンパクト' || s === 'codex') return 'compact';
    if (s === 'ring' || s === '圆环') return 'ring';
    return 'bar';
  }

  function normalizeQuotaBarClickValue() {
    return 'refresh';
  }

  function normalizeQuotaBarReset5hValue(rawVal) {
    if (typeof rawVal === 'boolean') return rawVal;
    const s = String(rawVal ?? '').trim().toLowerCase();
    return s === 'true' || s === '1' || s === 'yes' || s === 'on';
  }

  function normalizeQuotaBarCardFadeValue(rawVal) {
    if (rawVal === undefined || rawVal === null || rawVal === '') return true;
    if (typeof rawVal === 'boolean') return rawVal;
    const s = String(rawVal).trim().toLowerCase();
    if (s === 'false' || s === '0' || s === 'no' || s === 'off') return false;
    return true;
  }

  function readBucketRemainingFraction(bucket) {
    if (!bucket || typeof bucket !== 'object') return null;
    const rem = bucket.remaining;
    if (rem && typeof rem === 'object') {
      if (rem.case === 'remainingFraction' && typeof rem.value === 'number' && Number.isFinite(rem.value)) {
        return Math.max(0, Math.min(1, rem.value));
      }
      if (rem.case === 'remainingPercent' && typeof rem.value === 'number' && Number.isFinite(rem.value)) {
        return Math.max(0, Math.min(1, rem.value / 100));
      }
      if (rem.case === 'isExhausted' && rem.value) {
        return 0;
      }
      if (typeof rem.value === 'number' && Number.isFinite(rem.value)) {
        return Math.max(0, Math.min(1, rem.value));
      }
    }
    if (typeof bucket.remainingFraction === 'number' && Number.isFinite(bucket.remainingFraction)) {
      return Math.max(0, Math.min(1, bucket.remainingFraction));
    }
    return null;
  }

  function readResetSec(resetTime) {
    if (!resetTime) return null;
    if (typeof resetTime === 'number' && Number.isFinite(resetTime)) {
      return resetTime > 1e12 ? Math.floor(resetTime / 1000) : Math.floor(resetTime);
    }
    if (typeof resetTime === 'string') {
      const s = resetTime.trim();
      if (!s) return null;
      if (/^\d+$/.test(s)) {
        const n = Number(s);
        return Number.isFinite(n) ? (n > 1e12 ? Math.floor(n / 1000) : Math.floor(n)) : null;
      }
      const ms = Date.parse(s);
      return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
    }
    if (typeof resetTime === 'object') {
      const secs = resetTime.seconds ?? resetTime.resetSec;
      if (secs !== undefined && secs !== null) {
        const n = Number(secs);
        if (Number.isFinite(n) && n > 0) return Math.floor(n);
      }
    }
    return null;
  }

  function calcRemainingPct(remainingFraction, withDecimal = false) {
    if (typeof remainingFraction !== 'number' || !Number.isFinite(remainingFraction)) {
      return withDecimal ? '--' : null;
    }
    const pct = Math.max(0, Math.min(1, remainingFraction)) * 100;
    if (withDecimal) {
      return `${(Math.round(pct * 10) / 10).toFixed(1)}%`;
    }
    return Math.round(pct);
  }

  function levelOfRemaining(pct) {
    if (typeof pct !== 'number' || !Number.isFinite(pct)) return 'muted';
    if (pct <= 10) return 'crit';
    if (pct <= 25) return 'warn';
    return 'ok';
  }

  function formatCompactCountdown(resetSec, nowMs = Date.now()) {
    if (typeof resetSec !== 'number' || !Number.isFinite(resetSec) || resetSec <= 0) return '';
    const diffSec = Math.max(0, Math.floor(resetSec - nowMs / 1000));
    if (diffSec < 60) return '<1m';
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return `${mins}m`;
    const hours = Math.floor(mins / 60);
    const remMins = mins % 60;
    if (hours < 24) return remMins > 0 ? `${hours}h${remMins}m` : `${hours}h`;
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return remHours > 0 ? `${days}d${remHours}h` : `${days}d`;
  }

  function formatSpacedCountdown(resetSec, nowMs = Date.now(), isZh = true) {
    if (typeof resetSec !== 'number' || !Number.isFinite(resetSec) || resetSec <= 0) return '';
    const diffSec = Math.max(0, Math.floor(resetSec - nowMs / 1000));
    if (diffSec < 60) return isZh ? '<1min' : '<1m';
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return isZh ? `${mins}min` : `${mins}m`;
    const hours = Math.floor(mins / 60);
    const remMins = mins % 60;
    if (hours < 24) {
      if (isZh) return remMins > 0 ? `${hours}h ${remMins}min` : `${hours}h`;
      return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
    }
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    if (isZh) return remHours > 0 ? `${days}天 ${remHours}h` : `${days}天`;
    return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
  }

  function formatResetCountdown(resetSec, nowMs = Date.now(), isZh = true) {
    if (typeof resetSec !== 'number' || !Number.isFinite(resetSec) || resetSec <= 0) return '';
    const diffSec = Math.max(0, Math.floor(resetSec - nowMs / 1000));
    if (diffSec < 60) return isZh ? '<1分钟' : '<1m';
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return isZh ? `${mins}分钟` : `${mins}m`;
    const hours = Math.floor(mins / 60);
    const remMins = mins % 60;
    if (hours < 24) {
      if (isZh) return remMins > 0 ? `${hours}小时${remMins}分` : `${hours}小时`;
      return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
    }
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    if (isZh) return remHours > 0 ? `${days}天${remHours}小时` : `${days}天`;
    return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
  }

  function formatShortGroupName(displayName) {
    const s = String(displayName || '').trim();
    if (!s) return 'Quota';
    const low = s.toLowerCase();
    if (low.includes('argon')) return 'Argon';
    if (low.includes('claude') && low.includes('gpt')) return 'Claude / GPT';
    if (low.includes('claude')) return 'Claude';
    if (low.includes('gpt')) return 'GPT';
    if (low.includes('gemini')) return 'Gemini';
    return s.length > 18 ? s.slice(0, 18) : s;
  }

  function getBucketByWindow(group, targetWindow) {
    if (!group || !Array.isArray(group.buckets)) return null;
    const win = String(targetWindow || '').toLowerCase();
    const exact = group.buckets.find((b) => String(b?.window || '').toLowerCase() === win);
    if (exact) return exact;
    if (win === 'weekly') {
      return (
        group.buckets.find((b) => /weekly|7d|week/i.test(`${b?.bucketId || ''} ${b?.displayName || ''}`)) || null
      );
    }
    if (win === '5h') {
      return (
        group.buckets.find((b) => /5h|five.?hour|5.?hour/i.test(`${b?.bucketId || ''} ${b?.displayName || ''}`)) ||
        null
      );
    }
    return null;
  }

  function findGlobalGroup(groups) {
    if (!Array.isArray(groups) || groups.length === 0) return null;
    const geminiGroup = groups.find((g) => {
      const name = String(g?.displayName || '').toLowerCase();
      if (name.includes('argon')) return false;
      if (name.includes('gemini')) return true;
      return Array.isArray(g?.buckets) && g.buckets.some((b) => /^gemini-(weekly|5h)$/i.test(String(b?.bucketId || '')));
    });
    return geminiGroup || groups[0];
  }

  function matchGroupForModel(groups, modelName, globalGroup) {
    const fallback = globalGroup || findGlobalGroup(groups);
    if (!Array.isArray(groups) || groups.length === 0) return null;
    const raw = String(modelName || '').trim();
    if (!raw) return fallback;
    const low = raw.toLowerCase();

    if (low.includes('argon')) {
      const argonGroup = groups.find((g) => String(g?.displayName || '').toLowerCase().includes('argon'));
      return argonGroup || fallback;
    }
    if (
      low.includes('claude') ||
      low.includes('opus') ||
      low.includes('sonnet') ||
      low.includes('haiku') ||
      low.includes('gpt') ||
      low.includes('oss')
    ) {
      const thirdParty = groups.find((g) => {
        if (g === fallback) return false;
        const hay = `${g?.displayName || ''} ${g?.description || ''}`.toLowerCase();
        return hay.includes('claude') || hay.includes('gpt') || hay.includes('oss');
      });
      if (thirdParty) return thirdParty;
    }

    const directMatch = groups.find((g) => {
      if (g === fallback) return false;
      const desc = String(g?.description || '').toLowerCase();
      const name = String(g?.displayName || '').toLowerCase();
      return (desc && desc.includes(low)) || (name && low.includes(name));
    });
    if (directMatch) return directMatch;

    return fallback;
  }

  function formatSidebarResetStatus(opts = {}) {
    const {
      remWeekly = null,
      resetWeeklySec = null,
      rem5h = null,
      reset5hSec = null,
      prefer5h = false,
      nowMs = Date.now(),
      isLoading = false,
      hasError = false,
      hasData = false,
      isZh = true
    } = opts;
    if (!hasData) {
      if (isLoading) {
        return { text: isZh ? '正在同步配额…' : 'Syncing quota...', level: 'muted' };
      }
      if (hasError) {
        if (opts.errorCode === 'cli_not_found') {
          return { text: isZh ? '未检测到官方 agy CLI' : 'Official agy CLI not found', level: 'muted' };
        }
        if (opts.errorCode === 'cli_outdated') {
          return { text: isZh ? 'agy 版本过旧 · 请运行 agy update' : 'agy CLI outdated · run agy update', level: 'muted' };
        }
        if (opts.errorCode === 'cli_not_logged_in') {
          return { text: isZh ? 'agy CLI 未登录 · 请先终端登录' : 'agy CLI not signed in', level: 'muted' };
        }
        return { text: isZh ? '点击重试获取配额' : 'Click to retry quota', level: 'muted' };
      }
      return { text: isZh ? '点击主动查询配额' : 'Click to query quota', level: 'muted' };
    }

    const has5h = typeof rem5h === 'number' && Number.isFinite(rem5h);
    const hasWeekly = typeof remWeekly === 'number' && Number.isFinite(remWeekly);
    const fiveHLvl = levelOfRemaining(rem5h);
    const weeklyLvl = levelOfRemaining(remWeekly);

    if (prefer5h && (hasWeekly || resetWeeklySec) && (has5h || reset5hSec)) {
      const cdW = formatSpacedCountdown(resetWeeklySec, nowMs, isZh);
      const cd5h = formatSpacedCountdown(reset5hSec, nowMs, isZh);
      return {
        text: cdW
          ? isZh
            ? `周限额 ${cdW}后重置`
            : `Weekly ${cdW}`
          : isZh
            ? '周限额已重置'
            : 'Weekly reset',
        level: weeklyLvl === 'ok' ? 'muted' : weeklyLvl,
        secondaryText: cd5h
          ? isZh
            ? `5h限额 ${cd5h}后重置`
            : `5h ${cd5h}`
          : isZh
            ? '5h限额已重置'
            : '5h reset',
        secondaryLevel: fiveHLvl === 'ok' ? 'muted' : fiveHLvl
      };
    }

    if (prefer5h && (has5h || reset5hSec)) {
      const cd5h = formatResetCountdown(reset5hSec, nowMs, isZh);
      return {
        text: cd5h
          ? isZh
            ? `5h限额 ${cd5h}后重置`
            : `5h resets in ${cd5h}`
          : isZh
            ? '5h限额已重置'
            : '5h reset',
        level: fiveHLvl === 'ok' ? 'muted' : fiveHLvl
      };
    }

    if (has5h && rem5h <= 25 && (!hasWeekly || (remWeekly > 0 && rem5h <= remWeekly))) {
      const cd5h = formatResetCountdown(reset5hSec, nowMs, isZh);
      return {
        text: cd5h
          ? isZh
            ? `5h限额 ${cd5h}后重置`
            : `5h resets in ${cd5h}`
          : isZh
            ? '5h限额即将重置'
            : '5h resets soon',
        level: fiveHLvl
      };
    }

    if (hasWeekly || resetWeeklySec) {
      const cdW = formatResetCountdown(resetWeeklySec, nowMs, isZh);
      return {
        text: cdW
          ? isZh
            ? `周限额 ${cdW}后重置`
            : `Weekly resets in ${cdW}`
          : isZh
            ? '周限额已重置'
            : 'Weekly reset',
        level: weeklyLvl === 'ok' ? 'muted' : weeklyLvl
      };
    }

    if (has5h || reset5hSec) {
      const cd5h = formatResetCountdown(reset5hSec, nowMs, isZh);
      return {
        text: cd5h
          ? isZh
            ? `5h限额 ${cd5h}后重置`
            : `5h resets in ${cd5h}`
          : isZh
            ? '5h限额已重置'
            : '5h reset',
        level: fiveHLvl === 'ok' ? 'muted' : fiveHLvl
      };
    }

    return { text: isZh ? '周限额待同步' : 'Weekly pending sync', level: 'muted' };
  }

  function maskEmail(email) {
    const s = String(email || '').trim();
    const at = s.indexOf('@');
    if (at <= 0) return '';
    const local = s.slice(0, at);
    const domain = s.slice(at + 1);
    if (!domain) return '';
    return `${local.slice(0, Math.min(2, local.length))}***@${domain}`;
  }

  function normalizeAccountInfo(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const src = raw.userStatus && typeof raw.userStatus === 'object' ? raw.userStatus : raw;
    const userObj = src.user && typeof src.user === 'object' ? src.user : src;
    const email = userObj.email || src.email || src.userEmail || src.accountEmail || '';
    const maskedEmail = maskEmail(email);
    const tierObj = src.userTier && typeof src.userTier === 'object' ? src.userTier : null;
    let tierLabel = String(
      (tierObj && (tierObj.name || tierObj.id)) || src.tierLabel || src.planName || src.subscriptionTier || ''
    ).trim();
    if (/ultra/i.test(tierLabel)) tierLabel = 'Ultra';
    else if (/pro/i.test(tierLabel)) tierLabel = 'Pro';
    else if (/free|standard|individual/i.test(tierLabel)) tierLabel = 'Free';
    else if (tierLabel.length > 18) tierLabel = tierLabel.slice(0, 18);
    if (!maskedEmail && !tierLabel) return null;
    return { maskedEmail, tierLabel };
  }

  function accountsDiffer(prevAcct, nextAcct) {
    if (!prevAcct && !nextAcct) return false;
    return (
      String(prevAcct?.tierLabel || '') !== String(nextAcct?.tierLabel || '') ||
      String(prevAcct?.maskedEmail || '') !== String(nextAcct?.maskedEmail || '')
    );
  }

  function detectQuotaWindowResetOrJump(prevGroups, nextGroups) {
    if (!Array.isArray(prevGroups) || prevGroups.length === 0 || !Array.isArray(nextGroups) || nextGroups.length === 0) {
      return false;
    }
    const prevMap = new Map();
    for (let gi = 0; gi < prevGroups.length; gi++) {
      const g = prevGroups[gi];
      const buckets = Array.isArray(g?.buckets) ? g.buckets : [];
      for (let bi = 0; bi < buckets.length; bi++) {
        const b = buckets[bi];
        const key = b?.bucketId ? `id:${b.bucketId}` : `pos:${gi}:${String(b?.window || bi).toLowerCase()}`;
        prevMap.set(key, b);
      }
    }
    for (let gi = 0; gi < nextGroups.length; gi++) {
      const g = nextGroups[gi];
      const buckets = Array.isArray(g?.buckets) ? g.buckets : [];
      for (let bi = 0; bi < buckets.length; bi++) {
        const b = buckets[bi];
        const key = b?.bucketId ? `id:${b.bucketId}` : `pos:${gi}:${String(b?.window || bi).toLowerCase()}`;
        const prev = prevMap.get(key);
        if (!prev) continue;
        if (
          typeof prev.resetSec === 'number' &&
          prev.resetSec > 0 &&
          typeof b.resetSec === 'number' &&
          b.resetSec > 0 &&
          b.resetSec !== prev.resetSec
        ) {
          return true;
        }
        if (
          typeof prev.remainingFraction === 'number' &&
          typeof b.remainingFraction === 'number' &&
          b.remainingFraction > prev.remainingFraction + 0.05
        ) {
          return true;
        }
      }
    }
    return false;
  }

  function normalizeGroupsForCache(groups) {
    if (!Array.isArray(groups)) return [];
    return groups
      .filter((g) => g && typeof g === 'object')
      .map((g) => ({
        displayName: String(g.displayName || '').trim(),
        description: String(g.description || '').trim(),
        buckets: Array.isArray(g.buckets)
          ? g.buckets
              .filter((b) => b && typeof b === 'object')
              .map((b) => ({
                bucketId: String(b.bucketId || '').trim(),
                displayName: String(b.displayName || '').trim(),
                window: String(b.window || '').trim(),
                remainingFraction: readBucketRemainingFraction(b),
                resetSec: readResetSec(b.resetTime ?? b.resetSec)
              }))
          : []
      }));
  }

  function resolveCompactRingModel(globalGroup, isZh = true) {
    const weekBucket = getBucketByWindow(globalGroup, 'weekly');
    const fiveBucket = getBucketByWindow(globalGroup, '5h');
    const remWeekly = weekBucket ? calcRemainingPct(weekBucket.remainingFraction, false) : null;
    const rem5h = fiveBucket ? calcRemainingPct(fiveBucket.remainingFraction, false) : null;

    if (rem5h !== null && remWeekly !== null) {
      return {
        mode: 'dual',
        outerPct: rem5h,
        innerPct: remWeekly,
        segments: [
          { key: '5h', pct: rem5h },
          { key: '7d', pct: remWeekly }
        ]
      };
    }
    if (remWeekly !== null) {
      return {
        mode: 'single',
        outerPct: remWeekly,
        innerPct: null,
        segments: [{ key: '7d', pct: remWeekly }]
      };
    }
    if (rem5h !== null) {
      return {
        mode: 'single',
        outerPct: rem5h,
        innerPct: null,
        segments: [{ key: '5h', pct: rem5h }]
      };
    }
    const buckets = Array.isArray(globalGroup?.buckets) ? globalGroup.buckets : [];
    for (let i = 0; i < buckets.length; i++) {
      const b = buckets[i];
      const pct = calcRemainingPct(b?.remainingFraction, false);
      if (pct !== null) {
        return {
          mode: 'single',
          outerPct: pct,
          innerPct: null,
          segments: [{ key: b.displayName || (isZh ? '配额' : 'Quota'), pct }]
        };
      }
    }
    return { mode: 'empty', outerPct: null, innerPct: null, segments: [] };
  }

  function encodePrefsCookieValue(prefsObj, updatedAtSec = 0) {
    const style = normalizeQuotaBarStyleValue(prefsObj?.style);
    const click = normalizeQuotaBarClickValue(prefsObj?.click);
    const reset5h = normalizeQuotaBarReset5hValue(prefsObj?.reset5h) ? '1' : '0';
    const cardFade = normalizeQuotaBarCardFadeValue(prefsObj?.cardFade) ? '1' : '0';
    const rawTs = Number(updatedAtSec);
    const ts = Number.isFinite(rawTs) && rawTs > 0 ? Math.floor(rawTs) : 0;
    return `${style}|${click}|${reset5h}|${ts}|${cardFade}`;
  }

  function parsePrefsCookieString(cookieStr, key = 'ag_qb_prefs') {
    const src = String(cookieStr || '');
    if (!src) return null;
    const partsList = src.split(';');
    let rawVal = null;
    for (let i = 0; i < partsList.length; i++) {
      const item = partsList[i].trim();
      if (!item) continue;
      const eq = item.indexOf('=');
      if (eq <= 0) continue;
      if (item.slice(0, eq).trim() === key) {
        rawVal = item.slice(eq + 1).trim();
        break;
      }
    }
    if (rawVal === null || rawVal === '') return null;
    let decoded = rawVal;
    try {
      decoded = decodeURIComponent(rawVal);
    } catch (e) {}
    const fields = decoded.split('|');
    if (fields.length !== 3 && fields.length !== 4 && fields.length !== 5) return null;
    if (!fields[0] || !fields[1] || (fields[2] !== '0' && fields[2] !== '1')) return null;
    let updatedAt = 0;
    if (fields.length >= 4) {
      if (!/^\d+$/.test(fields[3])) return null;
      const n = Number(fields[3]);
      updatedAt = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
    }
    let cardFade;
    if (fields.length === 5) {
      if (fields[4] !== '0' && fields[4] !== '1') return null;
      cardFade = fields[4] === '1';
    }
    const parsed = {
      style: normalizeQuotaBarStyleValue(fields[0]),
      click: normalizeQuotaBarClickValue(fields[1]),
      reset5h: fields[2] === '1',
      updatedAt
    };
    if (cardFade !== undefined) parsed.cardFade = cardFade;
    return parsed;
  }

  function mergeStoredPrefs(localParsed, cookieParsed, defaults = {}) {
    const def = {
      style: normalizeQuotaBarStyleValue(defaults?.style),
      click: normalizeQuotaBarClickValue(defaults?.click),
      reset5h: normalizeQuotaBarReset5hValue(defaults?.reset5h),
      cardFade: normalizeQuotaBarCardFadeValue(defaults?.cardFade)
    };
    const normalizeEntry = (entry) => {
      if (!entry || typeof entry !== 'object') return null;
      const rawTs = Number(entry.updatedAt);
      return {
        style: entry.style !== undefined ? normalizeQuotaBarStyleValue(entry.style) : def.style,
        click: entry.click !== undefined ? normalizeQuotaBarClickValue(entry.click) : def.click,
        reset5h: entry.reset5h !== undefined ? normalizeQuotaBarReset5hValue(entry.reset5h) : def.reset5h,
        cardFade: entry.cardFade !== undefined ? normalizeQuotaBarCardFadeValue(entry.cardFade) : def.cardFade,
        updatedAt: Number.isFinite(rawTs) && rawTs > 0 ? Math.floor(rawTs) : 0
      };
    };

    const localEntry = normalizeEntry(localParsed);
    const cookieEntry = normalizeEntry(cookieParsed);

    if (localEntry && cookieEntry) {
      if (cookieEntry.updatedAt > localEntry.updatedAt) {
        return {
          prefs: {
            style: cookieEntry.style,
            click: cookieEntry.click,
            reset5h: cookieEntry.reset5h,
            cardFade: cookieEntry.cardFade
          },
          source: 'cookie',
          updatedAt: cookieEntry.updatedAt,
          needsLocalBackfill: true,
          needsCookieBackfill: false
        };
      }
      const sameVals =
        localEntry.style === cookieEntry.style &&
        localEntry.click === cookieEntry.click &&
        localEntry.reset5h === cookieEntry.reset5h &&
        localEntry.cardFade === cookieEntry.cardFade;
      return {
        prefs: {
          style: localEntry.style,
          click: localEntry.click,
          reset5h: localEntry.reset5h,
          cardFade: localEntry.cardFade
        },
        source: 'local',
        updatedAt: Math.max(localEntry.updatedAt, cookieEntry.updatedAt),
        needsLocalBackfill: false,
        needsCookieBackfill: !sameVals || localEntry.updatedAt > cookieEntry.updatedAt
      };
    }

    if (localEntry) {
      return {
        prefs: {
          style: localEntry.style,
          click: localEntry.click,
          reset5h: localEntry.reset5h,
          cardFade: localEntry.cardFade
        },
        source: 'local',
        updatedAt: localEntry.updatedAt,
        needsLocalBackfill: false,
        needsCookieBackfill: true
      };
    }

    if (cookieEntry) {
      return {
        prefs: {
          style: cookieEntry.style,
          click: cookieEntry.click,
          reset5h: cookieEntry.reset5h,
          cardFade: cookieEntry.cardFade
        },
        source: 'cookie',
        updatedAt: cookieEntry.updatedAt,
        needsLocalBackfill: true,
        needsCookieBackfill: false
      };
    }

    return {
      prefs: def,
      source: 'default',
      updatedAt: 0,
      needsLocalBackfill: false,
      needsCookieBackfill: false
    };
  }
  /* QUOTA_BAR_LOGIC_END */

  const SETTINGS_UI_STRINGS = {
    'zh-CN': {
      styleLabel: '配额样式',
      reset5hLabel: '同时展示 5h 倒计时',
      reset5hDesc: '不勾选时仅显示周限额倒计时，5h 剩余 ≤25% 时自动切换',
      cardFadeLabel: '卡片褪色',
      cardFadeDesc: '开启褪色时卡片不干扰用户注意力，关闭时恢复色泽，更清晰可见',
      smartRefreshLabel: '按消耗自动刷新',
      smartRefreshDesc: '关闭时，除客户端启动首次同步外仅在点击或悬停卡片时查询；开启后，在长任务或大量 Token 消耗结束后额外自动查询一次官方配额',
      styleBar: '进度条',
      styleRing: '圆环',
      styleCompact: '极简',
      styleBarTip: '双圆角进度条（点击激活查询，悬停查看各池详情；窄边栏自动缩为双圆环）',
      styleRingTip: '左右并列双圆环配额指示器（点击激活查询，悬停查看各池详情）',
      styleCompactTip: '极简单行同心双环（与系统设置齐平，点击激活查询，悬停查看各池详情）'
    },
    ja: {
      styleLabel: 'クォータ表示',
      reset5hLabel: '5時間リセットも同時表示',
      reset5hDesc: 'オフ時は週間リセットのみ表示（5時間残量 ≤25% で自動切替）',
      cardFadeLabel: 'カードフェード',
      cardFadeDesc: 'オン時は待機中に控えめな色調で集中を妨げず、オフ時は本来の色と視認性を保ちます',
      smartRefreshLabel: '消費量に応じた自動更新',
      smartRefreshDesc: 'オフ時は起動時の初回同期を除きカードのクリックまたはホバー時のみクォータを取得；オン時は長時間タスクや大量トークン消費の完了後にも公式CLIで1回自動取得します',
      styleBar: 'バー',
      styleRing: 'リング',
      styleCompact: 'コンパクト',
      styleBarTip: 'デュアル角丸バー（クリックで手動更新・ホバーで詳細表示）',
      styleRingTip: '左右並びリングインジケーター（クリックで手動更新・ホバーで詳細表示）',
      styleCompactTip: '1行のコンパクトなデュアルリング（クリックで手動更新・ホバーで詳細表示）'
    },
    en: {
      styleLabel: 'Quota Display',
      reset5hLabel: 'Also Show 5h Countdown',
      reset5hDesc: 'When off, shows weekly reset only; auto-switches to 5h when ≤25% left',
      cardFadeLabel: 'Card Fade',
      cardFadeDesc: 'Dims the resting card to stay out of your way; turn off to restore full color and clarity',
      smartRefreshLabel: 'Smart Auto-Refresh on Usage',
      smartRefreshDesc: 'When off, queries quota once on client startup and otherwise only on card click or hover; when on, also triggers a single official CLI query after a long task or heavy token usage finishes',
      styleBar: 'Bar',
      styleRing: 'Ring',
      styleCompact: 'Compact',
      styleBarTip: 'Dual rounded bars (click to query, hover for all pools; auto dual-ring when narrow)',
      styleRingTip: 'Side-by-side dual-ring indicator (click to query, hover for all pools)',
      styleCompactTip: 'Minimal single-row dual ring (click to query, hover for all pools)'
    }
  };

  function getCurrentLang() {
    try {
      const attr = String(document.documentElement?.getAttribute('data-ag-lang') || '').trim();
      if (attr) {
        const low = attr.toLowerCase();
        if (low === 'en') return 'en';
        if (low.startsWith('ja')) return 'ja';
        if (low.startsWith('zh')) return 'zh-CN';
      }
    } catch (e) {}
    if (ctx?.modules?.i18n === false) return 'en';
    const inst = String(ctx?.config?.installedLocale || 'zh-CN').trim().toLowerCase();
    if (inst === 'none') return 'en';
    if (inst.startsWith('ja')) return 'ja';
    return 'zh-CN';
  }

  function isZhLang() {
    return getCurrentLang() === 'zh-CN';
  }

  function getQbStrings() {
    const lang = getCurrentLang();
    return SETTINGS_UI_STRINGS[lang] || SETTINGS_UI_STRINGS.en;
  }

  function readPrefsFromLocalStorage() {
    try {
      const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function readPrefsFromCookie() {
    try {
      if (typeof document === 'undefined' || typeof document.cookie !== 'string') return null;
      return parsePrefsCookieString(document.cookie, PREFS_COOKIE_KEY);
    } catch (e) {
      return null;
    }
  }

  function writePrefsToLocalStorage(nextPrefs, updatedAt = 0) {
    try {
      window.localStorage.setItem(
        PREFS_STORAGE_KEY,
        JSON.stringify({
          style: normalizeQuotaBarStyleValue(nextPrefs.style),
          click: normalizeQuotaBarClickValue(nextPrefs.click),
          reset5h: normalizeQuotaBarReset5hValue(nextPrefs.reset5h),
          cardFade: normalizeQuotaBarCardFadeValue(nextPrefs.cardFade),
          updatedAt: updatedAt > 0 ? updatedAt : Math.floor(Date.now() / 1000)
        })
      );
    } catch (e) {}
  }

  function writePrefsToCookie(nextPrefs, updatedAt = 0) {
    try {
      if (typeof document === 'undefined' || typeof document.cookie !== 'string') return;
      const val = encodePrefsCookieValue(nextPrefs, updatedAt);
      const isHttps = typeof window !== 'undefined' && window.location?.protocol === 'https:';
      const secureAttr = isHttps ? '; Secure' : '';
      document.cookie = `${PREFS_COOKIE_KEY}=${val}; Path=/; Max-Age=${PREFS_COOKIE_MAX_AGE_SEC}; SameSite=Lax${secureAttr}`;
    } catch (e) {}
  }

  function readPrefsFromStorage() {
    const cfg = ctx?.config || {};
    const defaults = {
      style: normalizeQuotaBarStyleValue(cfg.quotaBarStyle ?? window.__ag_quota_bar_style),
      click: 'refresh',
      reset5h: normalizeQuotaBarReset5hValue(cfg.quotaBarReset5h ?? window.__ag_quota_bar_reset_5h),
      cardFade: normalizeQuotaBarCardFadeValue(cfg.quotaBarCardFade ?? window.__ag_quota_bar_card_fade)
    };
    const rawLocal = readPrefsFromLocalStorage();
    const rawCookie = readPrefsFromCookie();
    const rawCookieStr = typeof document !== 'undefined' && typeof document.cookie === 'string' ? document.cookie : '';
    const legacyClickMigrated =
      (rawLocal && rawLocal.click && rawLocal.click !== 'refresh') ||
      /(?:^|;\s*)ag_qb_prefs=[^;]*\|(?:settings|popover)\|/i.test(rawCookieStr);
    const merged = mergeStoredPrefs(rawLocal, rawCookie, defaults);
    const backfillTs = merged.updatedAt > 0 ? merged.updatedAt : Math.floor(Date.now() / 1000);
    if (merged.needsCookieBackfill || legacyClickMigrated) {
      writePrefsToCookie(merged.prefs, backfillTs);
    }
    if (merged.needsLocalBackfill || legacyClickMigrated) {
      writePrefsToLocalStorage(merged.prefs, backfillTs);
    }
    return merged.prefs;
  }

  function writePrefsToStorage(nextPrefs, updatedAt = Math.floor(Date.now() / 1000)) {
    const normalized = {
      style: normalizeQuotaBarStyleValue(nextPrefs.style),
      click: normalizeQuotaBarClickValue(nextPrefs.click),
      reset5h: normalizeQuotaBarReset5hValue(nextPrefs.reset5h),
      cardFade: normalizeQuotaBarCardFadeValue(nextPrefs.cardFade)
    };
    writePrefsToLocalStorage(normalized, updatedAt);
    writePrefsToCookie(normalized, updatedAt);
  }

  let prefs = readPrefsFromStorage();
  window.__ag_quota_bar_style = prefs.style;
  window.__ag_quota_bar_click = prefs.click;
  window.__ag_quota_bar_reset_5h = prefs.reset5h;
  window.__ag_quota_bar_card_fade = prefs.cardFade;

  function getStylePref() {
    return normalizeQuotaBarStyleValue(prefs.style);
  }

  function getReset5hPref() {
    return normalizeQuotaBarReset5hValue(prefs.reset5h);
  }

  function getCardFadePref() {
    return normalizeQuotaBarCardFadeValue(prefs.cardFade);
  }

  function getClickPref() {
    return normalizeQuotaBarClickValue(prefs.click);
  }

  function normalizeQuotaBarSmartRefreshValue(v) {
    if (v === null || typeof v === 'object') return false;
    if (v === true || v === 1) return true;
    const s = String(v ?? '').trim().toLowerCase();
    return s === 'true' || s === '1' || s === 'on' || s === 'yes';
  }

  function getSmartRefreshPref() {
    if (typeof window.__ag_quota_smart_refresh === 'boolean') {
      return window.__ag_quota_smart_refresh;
    }
    return normalizeQuotaBarSmartRefreshValue(ctx?.config?.quotaBarSmartRefresh);
  }

  function collectQuotaResetSecsSnapshot() {
    const out = [];
    const groups = Array.isArray(quotaState?.groups) ? quotaState.groups : [];
    for (let i = 0; i < groups.length; i++) {
      const buckets = Array.isArray(groups[i]?.buckets) ? groups[i].buckets : [];
      for (let j = 0; j < buckets.length; j++) {
        const b = buckets[j];
        const rSec = readResetSec(b?.resetSec ?? b?.resetTime ?? b);
        if (typeof rSec === 'number' && rSec > 86400 && !out.includes(rSec)) {
          out.push(rSec);
        }
      }
    }
    return out;
  }

  function reportQuotaVisibilityToDaemon(forceVisibleOverride = null) {
    if (typeof window.__agReportQuotaVisibility !== 'function') return false;
    const visible =
      typeof forceVisibleOverride === 'boolean'
        ? forceVisibleOverride
        : Boolean(!disposed && !document.hidden && document.visibilityState === 'visible');
    try {
      window.__agReportQuotaVisibility(
        JSON.stringify({
          visible,
          cachedUpdatedAtSec: Number(quotaState?.updatedAtSec) || 0,
          resetSecs: collectQuotaResetSecsSnapshot()
        })
      );
      if (forceVisibleOverride !== false) {
        initialVisibilityReportedToDaemon = true;
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function setSmartRefreshPref(nextVal, persist = true) {
    const wantOn = normalizeQuotaBarSmartRefreshValue(nextVal);
    if (typeof window.__ag_set_host_quota_smart_refresh === 'function') {
      window.__ag_set_host_quota_smart_refresh(wantOn, persist);
    } else {
      window.__ag_quota_smart_refresh = wantOn;
      if (ctx?.config && typeof ctx.config === 'object') {
        ctx.config.quotaBarSmartRefresh = wantOn;
      }
      if (persist && typeof window.__agSetQuotaSmartRefresh === 'function') {
        try {
          window.__agSetQuotaSmartRefresh(wantOn ? 'true' : 'false');
        } catch (e) {}
      }
      syncAppearanceQuotaSettingsRows();
    }
    if (wantOn) {
      reportQuotaVisibilityToDaemon();
    }
  }

  function getHooks() {
    const h = window.__agQuotaBarHooks;
    return h && typeof h === 'object' ? h : {};
  }

  let disposed = false;
  let initialHookSynced = false;
  let initialVisibilityReportedToDaemon = false;
  let pendingDomReadyHandler = null;
  let lastFetchMs = 0;
  let isFetching = false;
  let manualIntentDuringFetch = false;
  let hasError = false;
  let lastErrorCode = null;
  let pendingOfficialQuotaReqId = null;
  let pendingOfficialQuotaTimer = null;
  let pendingOfficialQuotaResolve = null;
  let quotaState = { updatedAtSec: 0, account: null, groups: [] };
  let tooltipOpen = false;
  let tooltipPinned = false;
  let sidebarCompact = false;
  let coldBootRetries = 0;

  let coldBootTimer = null;
  let initialHookTimer = null;
  let pollTimer = null;
  let stateWatcherTimer = null;
  let hoverOpenTimer = null;
  let hoverCloseTimer = null;
  let cdToastTimer = null;
  let settingsPollTimer = null;
  let settingsRowTimer = null;
  let optTooltipTimer = null;
  let sidebarResizeObserver = null;
  let observedSidebarEl = null;

  function formatClockTime(resetSec) {
    if (typeof resetSec !== 'number' || !Number.isFinite(resetSec) || resetSec <= 0) return '';
    try {
      const d = new Date(resetSec * 1000);
      const now = new Date();
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      const sameDay =
        d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth() &&
        d.getDate() === now.getDate();
      if (sameDay) return `${hh}:${mm}`;
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${m}/${day} ${hh}:${mm}`;
    } catch (e) {
      return '';
    }
  }

  function formatUpdatedClock(updatedAtSec, nowMs, isZh) {
    if (!updatedAtSec || !Number.isFinite(updatedAtSec)) return '';
    const diffSec = Math.max(0, Math.floor(nowMs / 1000 - updatedAtSec));
    if (diffSec < 15) return isZh ? '刚刚手动查询' : 'Manual · just now';
    if (diffSec < 60) return isZh ? `${diffSec}秒前手动查询` : `Manual · ${diffSec}s ago`;
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return isZh ? `${mins}分钟前手动查询` : `Manual · ${mins}m ago`;
    const hours = Math.floor(mins / 60);
    return isZh ? `${hours}小时前手动查询` : `Manual · ${hours}h ago`;
  }

  function buildRingSvg(outerPct, innerPct, sizePx = 16, opts = null) {
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const compactPalette = Boolean(opts?.compactPalette);
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', compactPalette ? 'ag-qb-ring-svg ag-qb-compact-ring-svg' : 'ag-qb-ring-svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', String(sizePx));
    svg.setAttribute('height', String(sizePx));
    svg.setAttribute('aria-hidden', 'true');

    const addRing = (radius, strokeWidth, pct, slot) => {
      const track = document.createElementNS(SVG_NS, 'circle');
      track.setAttribute('class', 'ag-qb-ring-track');
      track.setAttribute('cx', '8');
      track.setAttribute('cy', '8');
      track.setAttribute('r', String(radius));
      track.setAttribute('stroke-width', String(strokeWidth));
      svg.appendChild(track);

      if (typeof pct === 'number' && Number.isFinite(pct) && pct > 0) {
        const C = 2 * Math.PI * radius;
        const offset = C * (1 - Math.max(0, Math.min(100, pct)) / 100);
        const arc = document.createElementNS(SVG_NS, 'circle');
        arc.setAttribute('class', 'ag-qb-ring-arc');
        arc.setAttribute('data-level', levelOfRemaining(pct));
        if (slot) arc.setAttribute('data-ring-slot', slot);
        arc.setAttribute('cx', '8');
        arc.setAttribute('cy', '8');
        arc.setAttribute('r', String(radius));
        arc.setAttribute('stroke-width', String(strokeWidth));
        arc.setAttribute('stroke-dasharray', C.toFixed(3));
        arc.setAttribute('stroke-dashoffset', offset.toFixed(3));
        arc.setAttribute('transform', 'rotate(-90 8 8)');
        svg.appendChild(arc);
      }
    };

    let effOuter = outerPct;
    let effInner = innerPct;
    if ((effOuter === null || effOuter === undefined) && effInner !== null && effInner !== undefined) {
      effOuter = effInner;
      effInner = null;
    }

    if (effInner === null || effInner === undefined) {
      addRing(compactPalette ? 5.9 : 5.8, compactPalette ? 1.95 : 2.2, effOuter, 'outer');
    } else if (compactPalette) {
      addRing(6.3, 1.85, effOuter, 'outer');
      addRing(3.5, 1.7, effInner, 'inner');
    } else {
      addRing(6.2, 2.0, effOuter, 'outer');
      addRing(3.5, 1.9, effInner, 'inner');
    }
    return svg;
  }

  function buildRefreshIconSvg() {
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '13');
    svg.setAttribute('height', '13');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const p1 = document.createElementNS(SVG_NS, 'path');
    p1.setAttribute('d', 'M21 12a9 9 0 1 1-2.64-6.36');
    const p2 = document.createElementNS(SVG_NS, 'polyline');
    p2.setAttribute('points', '21 3 21 9 15 9');
    svg.appendChild(p1);
    svg.appendChild(p2);
    return svg;
  }

  function readCacheFromStorage() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.groups)) return null;
      return {
        updatedAtSec: Number(parsed.updatedAtSec) || 0,
        account: parsed.account && typeof parsed.account === 'object' ? parsed.account : null,
        groups: normalizeGroupsForCache(parsed.groups)
      };
    } catch (e) {
      return null;
    }
  }

  function writeCacheToStorage(state) {
    try {
      const safePayload = {
        v: 1,
        updatedAtSec: Number(state.updatedAtSec) || Math.floor(Date.now() / 1000),
        account: state.account || null,
        groups: normalizeGroupsForCache(state.groups)
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(safePayload));
    } catch (e) {}
  }

  function readActiveModelName() {
    try {
      const trigger = document.querySelector('[data-testid="model-selector-trigger"]');
      if (!trigger) return '';
      return String(trigger.textContent || '').replace(/\s+/g, ' ').trim();
    } catch (e) {
      return '';
    }
  }

  function notifyQuotaUpdatedHook(rawGroups = null) {
    const hooks = getHooks();
    if (typeof hooks.onQuotaUpdated !== 'function') return;
    try {
      hooks.onQuotaUpdated({
        account: null,
        rawAccountStatus: null,
        groups: quotaState.groups,
        rawGroups,
        nowSec: Math.floor(Date.now() / 1000)
      });
    } catch (e) {}
  }

  function adoptFreshStorageCacheIfNewer() {
    const fresh = readCacheFromStorage();
    if (!fresh) return false;
    const freshMs = fresh.updatedAtSec ? fresh.updatedAtSec * 1000 : 0;
    if (fresh.updatedAtSec > quotaState.updatedAtSec) {
      quotaState = { updatedAtSec: fresh.updatedAtSec, account: null, groups: fresh.groups };
      hasError = false;
      lastErrorCode = null;
      if (freshMs > lastFetchMs) {
        lastFetchMs = freshMs;
      }
      renderAll();
      return true;
    }
    if (freshMs > lastFetchMs) {
      lastFetchMs = freshMs;
    }
    return false;
  }

  function applyOfficialQuotaSnapshot(payload) {
    if (disposed || !payload || typeof payload !== 'object') return false;
    const rawGroups = Array.isArray(payload.groups) ? payload.groups : [];
    const normalizedGroups = normalizeGroupsForCache(rawGroups);
    if (normalizedGroups.length === 0) return false;
    const updatedAtSec = Number(payload.updatedAtSec) || Math.floor(Date.now() / 1000);
    quotaState = {
      updatedAtSec,
      account: null,
      groups: normalizedGroups
    };
    hasError = false;
    lastErrorCode = null;
    lastFetchMs = Math.max(lastFetchMs, updatedAtSec * 1000, Date.now());
    writeCacheToStorage(quotaState);
    initialHookSynced = true;
    reportQuotaVisibilityToDaemon();
    notifyQuotaUpdatedHook(rawGroups);
    return true;
  }

  function requestOfficialQuotaViaDaemon() {
    if (typeof window.__agQueryOfficialQuota !== 'function') {
      return Promise.resolve({ ok: false, errorCode: 'binding_unavailable' });
    }
    return new Promise((resolve) => {
      if (pendingOfficialQuotaTimer) {
        clearTimeout(pendingOfficialQuotaTimer);
        pendingOfficialQuotaTimer = null;
      }
      if (pendingOfficialQuotaResolve) {
        const prevResolve = pendingOfficialQuotaResolve;
        pendingOfficialQuotaResolve = null;
        prevResolve({ ok: false, errorCode: 'superseded' });
      }
      const reqId = `qb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      pendingOfficialQuotaReqId = reqId;
      pendingOfficialQuotaResolve = resolve;
      pendingOfficialQuotaTimer = setTimeout(() => {
        pendingOfficialQuotaTimer = null;
        if (pendingOfficialQuotaReqId === reqId && pendingOfficialQuotaResolve) {
          const r = pendingOfficialQuotaResolve;
          pendingOfficialQuotaReqId = null;
          pendingOfficialQuotaResolve = null;
          r({ ok: false, errorCode: 'cli_timeout' });
        }
      }, 18000);
      try {
        window.__agQueryOfficialQuota(reqId);
      } catch (e) {
        if (pendingOfficialQuotaTimer) {
          clearTimeout(pendingOfficialQuotaTimer);
          pendingOfficialQuotaTimer = null;
        }
        pendingOfficialQuotaReqId = null;
        pendingOfficialQuotaResolve = null;
        resolve({ ok: false, errorCode: 'cli_error', error: String(e?.message || e) });
      }
    });
  }

  window.__ag_on_official_quota_result = (payload) => {
    if (disposed || !payload || typeof payload !== 'object') return;
    if (payload.reqId && payload.reqId === pendingOfficialQuotaReqId && pendingOfficialQuotaResolve) {
      if (pendingOfficialQuotaTimer) {
        clearTimeout(pendingOfficialQuotaTimer);
        pendingOfficialQuotaTimer = null;
      }
      const r = pendingOfficialQuotaResolve;
      pendingOfficialQuotaReqId = null;
      pendingOfficialQuotaResolve = null;
      r(payload);
      return;
    }
    // Cross-window broadcast from another Antigravity window's manual agy usage query
    if (payload.ok && Array.isArray(payload.groups) && payload.groups.length > 0) {
      if (applyOfficialQuotaSnapshot(payload)) {
        renderAll();
      }
    }
  };

  function hideQuotaCooldownToast() {
    if (cdToastTimer) {
      clearTimeout(cdToastTimer);
      cdToastTimer = null;
    }
    const toast = document.getElementById(CD_TOAST_ID);
    if (toast) {
      toast.removeAttribute('data-visible');
    }
  }

  function showQuotaCooldownToast(message, durationMs = 1800) {
    if (disposed || !message || !document.body) return;
    let toast = document.getElementById(CD_TOAST_ID);
    if (!toast) {
      toast = document.createElement('div');
      toast.id = CD_TOAST_ID;
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      toast.setAttribute('data-ag-quota-ui', '1');
      document.body.appendChild(toast);
    }
    toast.textContent = message;

    const btn = document.getElementById(SIDEBAR_BTN_ID);
    const tt = tooltipOpen ? document.getElementById(TOOLTIP_ID) : null;
    const anchor =
      tt && tt.getAttribute('data-open') === '1' && tt.getBoundingClientRect().height > 0 ? tt : btn;
    if (anchor) {
      toast.style.visibility = 'hidden';
      toast.setAttribute('data-visible', '1');
      const ar = anchor.getBoundingClientRect();
      const tr = toast.getBoundingClientRect();
      const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
      const vh = window.innerHeight || document.documentElement.clientHeight || 800;
      let left = sidebarCompact && anchor === btn ? ar.right + 10 : ar.left;
      let top = sidebarCompact && anchor === btn ? ar.top + (ar.height - tr.height) / 2 : ar.top - tr.height - 8;
      if (top < 10) top = ar.bottom + 8;
      left = Math.max(10, Math.min(left, vw - tr.width - 10));
      top = Math.max(10, Math.min(top, vh - tr.height - 10));
      toast.style.left = `${Math.round(left)}px`;
      toast.style.top = `${Math.round(top)}px`;
      toast.style.visibility = '';
    } else {
      toast.setAttribute('data-visible', '1');
    }

    if (cdToastTimer) clearTimeout(cdToastTimer);
    cdToastTimer = setTimeout(() => {
      cdToastTimer = null;
      hideQuotaCooldownToast();
    }, Math.max(1200, Number(durationMs) || 1800));
  }

  async function fetchQuota(force = false, opts = {}) {
    // Hard guard: only explicit user-initiated clicks or intentional hover may query the official `agy usage --json` CLI
    if (!opts || opts.manual !== true) return;
    if (disposed) return;
    const isHoverTrigger = opts.trigger === 'hover';
    const isZh = isZhLang();
    if (isFetching) {
      if (!isHoverTrigger) {
        manualIntentDuringFetch = true;
        showQuotaCooldownToast(isZh ? '正在通过官方接口查询配额，请稍候…' : 'Querying quotas via official CLI…');
      }
      return;
    }
    const now = Date.now();
    const cooldownMs = isHoverTrigger ? HOVER_REFRESH_COOLDOWN_MS : MANUAL_COOLDOWN_MS;
    if (quotaState.groups.length > 0 && lastFetchMs > 0 && now - lastFetchMs < cooldownMs) {
      if (!isHoverTrigger) {
        const remCd = Math.max(1, Math.ceil((MANUAL_COOLDOWN_MS - (now - lastFetchMs)) / 1000));
        manualCooldownNoticeUntil = now + 2200;
        showQuotaCooldownToast(isZh ? `冷却中 · ${remCd}s 后可再次查询` : `Cooldown · retry in ${remCd}s`);
        renderAll();
        setTimeout(() => { if (!disposed) renderAll(); }, 2300);
      }
      return;
    }

    isFetching = true;
    manualIntentDuringFetch = false;
    lastErrorCode = null;
    renderAll();
    const notifyQuotaErrorToast = (code) => {
      const zhNow = isZhLang();
      if (code === 'cli_outdated') {
        showQuotaCooldownToast(
          zhNow
            ? '官方 agy 版本过旧（需 >= 1.5.22），请在终端运行 agy update'
            : 'Official agy CLI outdated (>= 1.5.22) · run: agy update',
          3600
        );
      } else if (code === 'cli_not_found') {
        showQuotaCooldownToast(
          zhNow ? '未检测到官方 agy CLI · 请先安装 agy CLI' : 'Official agy CLI not found · install agy CLI first',
          3200
        );
      } else if (code === 'cli_not_logged_in') {
        showQuotaCooldownToast(
          zhNow ? '官方 agy CLI 未登录 · 请先在终端登录账号' : 'Official agy CLI not signed in · sign in via terminal',
          3200
        );
      } else if (code === 'cli_timeout') {
        showQuotaCooldownToast(
          zhNow ? '官方 agy 查询超时，请稍后重试' : 'Official agy CLI query timed out, retry later',
          2600
        );
      } else if (code !== 'superseded' && code !== 'disposed') {
        showQuotaCooldownToast(
          zhNow ? '官方 agy 查询失败，请检查 CLI 状态后重试' : 'Official agy CLI query failed, check CLI and retry',
          2600
        );
      }
    };
    try {
      const res = await requestOfficialQuotaViaDaemon();
      if (res && res.ok && applyOfficialQuotaSnapshot(res)) {
        // applied & persisted
      } else {
        lastErrorCode = res?.errorCode || 'cli_error';
        hasError = quotaState.groups.length === 0;
        if (!isHoverTrigger || manualIntentDuringFetch) {
          notifyQuotaErrorToast(lastErrorCode);
        }
      }
    } catch (e) {
      lastErrorCode = 'cli_error';
      hasError = quotaState.groups.length === 0;
      if (!isHoverTrigger || manualIntentDuringFetch) {
        notifyQuotaErrorToast(lastErrorCode);
      }
    } finally {
      isFetching = false;
      manualIntentDuringFetch = false;
      renderAll();
    }
  }

  function scheduleColdBootRetry() {
    // Disabled in manual click-to-query mode (zero automatic requests)
  }

  function openModelsSettingsTab() {
    if (settingsPollTimer) {
      clearTimeout(settingsPollTimer);
      settingsPollTimer = null;
    }
    const findVisibleModal = () => {
      const containers = document.querySelectorAll('.settings-modal-container');
      for (let i = 0; i < containers.length; i++) {
        const c = containers[i];
        const backdrop = c.closest('.settings-modal-backdrop');
        if (backdrop && backdrop.getAttribute('aria-hidden') === 'true') continue;
        if (backdrop && backdrop.classList.contains('animate-modalFadeOut')) continue;
        if (c.classList.contains('animate-modalScaleOut')) continue;
        const r = c.getBoundingClientRect();
        if (r.width > 200 && r.height > 200) return c;
      }
      return null;
    };
    const findModelsNavItem = (modal) => {
      if (!modal) return null;
      // Antigravity 2.43.0+ split `Models & Usage` into `Models` and `Usage`, moving plan, credits & quota into `Usage`
      const usageExact =
        modal.querySelector('[data-testid="settings-nav-item-Usage"]') ||
        modal.querySelector('[data-testid="settings-nav-item-usage"]');
      if (usageExact) return usageExact;
      const modelsExact =
        modal.querySelector('[data-testid="settings-nav-item-Models"]') ||
        modal.querySelector('[data-testid="settings-nav-item-models"]');
      if (modelsExact) return modelsExact;
      const items = modal.querySelectorAll('[data-testid^="settings-nav-item-"]');
      for (let i = 0; i < items.length; i++) {
        const el = items[i];
        const text = `${el.getAttribute('data-testid') || ''} ${el.textContent || ''}`;
        if (/\busage\b|用量/i.test(text)) return el;
      }
      for (let i = 0; i < items.length; i++) {
        const el = items[i];
        const text = `${el.getAttribute('data-testid') || ''} ${el.textContent || ''}`;
        if (/models|模型/i.test(text)) return el;
      }
      return null;
    };
    const activateItem = (item) => {
      if (!item) return;
      const clickTarget = item.querySelector('button') || item;
      clickTarget.click();
    };
    const existingModal = findVisibleModal();
    const existingNav = findModelsNavItem(existingModal);
    if (existingNav) {
      activateItem(existingNav);
      return;
    }
    const settingsBtn = document.querySelector('[data-testid="settings-button"]');
    if (!settingsBtn) return;
    settingsBtn.click();
    let tries = 0;
    const step = () => {
      if (disposed) return;
      const modal = findVisibleModal();
      const target = findModelsNavItem(modal);
      if (target) {
        settingsPollTimer = setTimeout(() => {
          settingsPollTimer = null;
          if (!disposed) {
            const liveModal = findVisibleModal() || modal;
            activateItem(findModelsNavItem(liveModal) || target);
          }
        }, 60);
        return;
      }
      if (++tries < 30) {
        settingsPollTimer = setTimeout(step, 80);
      } else {
        settingsPollTimer = null;
      }
    };
    settingsPollTimer = setTimeout(step, 80);
  }

  function hideOptTooltip() {
    if (optTooltipTimer) {
      clearTimeout(optTooltipTimer);
      optTooltipTimer = null;
    }
    const tt = document.getElementById('ag-theme-btn-tooltip');
    if (tt) tt.removeAttribute('data-visible');
  }

  function scheduleOptTooltip(anchorBtn, getText) {
    hideOptTooltip();
    optTooltipTimer = setTimeout(() => {
      optTooltipTimer = null;
      if (disposed || !anchorBtn || !anchorBtn.isConnected || !document.body) return;
      let tt = document.getElementById('ag-theme-btn-tooltip');
      if (!tt) {
        tt = document.createElement('div');
        tt.id = 'ag-theme-btn-tooltip';
        tt.setAttribute('role', 'tooltip');
        document.body.appendChild(tt);
      }
      tt.textContent = typeof getText === 'function' ? getText() : String(getText || '');
      const r = anchorBtn.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      tt.style.left = `${Math.round(r.left + r.width / 2)}px`;
      tt.style.top = `${Math.round(r.top - 7)}px`;
      tt.setAttribute('data-visible', '1');
    }, 260);
  }

  function findAppearanceThemeGroup() {
    const marked = document.querySelector('[data-slot="toggle-group"][data-ag-theme-toggle-group="1"]');
    if (marked) return marked;
    const groups = document.querySelectorAll('.agy-card [data-slot="toggle-group"]');
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      if (g.querySelector('button[data-ag-native-theme-slot="light"]')) return g;
      if (g.getAttribute('data-ag-theme-toggle-group') === '0') continue;
      const btns = g.querySelectorAll('button');
      if (btns.length >= 3) {
        const joined = Array.from(btns)
          .map((b) => String(b.getAttribute('aria-label') || ''))
          .join('|');
        if (/light|dark|system|浅色|深色|跟随系统|ライト|ダーク/i.test(joined)) return g;
      }
    }
    return null;
  }

  function syncAppearanceQuotaSettingsRows() {
    const qbStrings = getQbStrings();
    const curStyle = getStylePref();
    const curReset5h = getReset5hPref();
    const curCardFade = getCardFadePref();

    const styleRows = document.querySelectorAll('[data-ag-quota-style-row="1"]');
    for (let i = 0; i < styleRows.length; i++) {
      const row = styleRows[i];
      const lbl = row.querySelector('[data-ag-quota-style-row-label="1"]');
      if (lbl && lbl.textContent !== qbStrings.styleLabel) lbl.textContent = qbStrings.styleLabel;
      const grp = row.querySelector('[data-ag-quota-style-group="1"]');
      if (grp) {
        if (grp.getAttribute('data-ag-active-val') !== curStyle) grp.setAttribute('data-ag-active-val', curStyle);
        const btns = grp.querySelectorAll('button[data-ag-qb-opt-btn]');
        for (let j = 0; j < btns.length; j++) {
          const b = btns[j];
          const v = b.getAttribute('data-ag-qb-opt-btn');
          const on = v === curStyle;
          if (b.getAttribute('aria-pressed') !== String(on)) b.setAttribute('aria-pressed', String(on));
          const wantText =
            v === 'compact' ? qbStrings.styleCompact : v === 'ring' ? qbStrings.styleRing : qbStrings.styleBar;
          const wantTip =
            v === 'compact' ? qbStrings.styleCompactTip : v === 'ring' ? qbStrings.styleRingTip : qbStrings.styleBarTip;
          if (b.textContent !== wantText) b.textContent = wantText;
          if (b.getAttribute('aria-label') !== wantTip) b.setAttribute('aria-label', wantTip);
        }
      }
    }

    document.querySelectorAll('[data-ag-quota-click-row="1"]').forEach((el) => el.remove());

    const reset5hRows = document.querySelectorAll('[data-ag-quota-reset5h-row="1"]');
    for (let i = 0; i < reset5hRows.length; i++) {
      const row = reset5hRows[i];
      const lbl = row.querySelector('[data-ag-quota-reset5h-row-label="1"]');
      if (lbl && lbl.textContent !== qbStrings.reset5hLabel) lbl.textContent = qbStrings.reset5hLabel;
      const desc = row.querySelector('[data-ag-quota-reset5h-row-desc="1"]');
      if (desc && desc.textContent !== qbStrings.reset5hDesc) desc.textContent = qbStrings.reset5hDesc;
      const sw = row.querySelector('[data-ag-qb-reset5h-switch="1"]');
      if (sw) {
        if (sw.getAttribute('aria-checked') !== String(curReset5h)) sw.setAttribute('aria-checked', String(curReset5h));
        if (sw.getAttribute('aria-label') !== qbStrings.reset5hLabel) sw.setAttribute('aria-label', qbStrings.reset5hLabel);
      }
    }

    const fadeRows = document.querySelectorAll('[data-ag-quota-fade-row="1"]');
    for (let i = 0; i < fadeRows.length; i++) {
      const row = fadeRows[i];
      const lbl = row.querySelector('[data-ag-quota-fade-row-label="1"]');
      if (lbl && lbl.textContent !== qbStrings.cardFadeLabel) lbl.textContent = qbStrings.cardFadeLabel;
      const desc = row.querySelector('[data-ag-quota-fade-row-desc="1"]');
      if (desc && desc.textContent !== qbStrings.cardFadeDesc) desc.textContent = qbStrings.cardFadeDesc;
      const sw = row.querySelector('[data-ag-qb-fade-switch="1"]');
      if (sw) {
        if (sw.getAttribute('aria-checked') !== String(curCardFade)) sw.setAttribute('aria-checked', String(curCardFade));
        if (sw.getAttribute('aria-label') !== qbStrings.cardFadeLabel) sw.setAttribute('aria-label', qbStrings.cardFadeLabel);
      }
    }

    const curSmartRefresh = getSmartRefreshPref();
    const smartRows = document.querySelectorAll('[data-ag-quota-smart-row="1"]');
    for (let i = 0; i < smartRows.length; i++) {
      const row = smartRows[i];
      const lbl = row.querySelector('[data-ag-quota-smart-row-label="1"]');
      if (lbl && lbl.textContent !== qbStrings.smartRefreshLabel) lbl.textContent = qbStrings.smartRefreshLabel;
      const desc = row.querySelector('[data-ag-quota-smart-row-desc="1"]');
      if (desc && desc.textContent !== qbStrings.smartRefreshDesc) desc.textContent = qbStrings.smartRefreshDesc;
      const sw = row.querySelector('[data-ag-qb-smart-switch="1"]');
      if (sw) {
        if (sw.getAttribute('aria-checked') !== String(curSmartRefresh)) {
          sw.setAttribute('aria-checked', String(curSmartRefresh));
        }
        if (sw.getAttribute('aria-label') !== qbStrings.smartRefreshLabel) {
          sw.setAttribute('aria-label', qbStrings.smartRefreshLabel);
        }
      }
    }
  }

  function ensureAppearanceQuotaSettingsRows() {
    const group = findAppearanceThemeGroup();
    if (!group) return false;
    const qbThemeRow = group.closest ? group.closest('.agy-card > div') : null;
    const qbCard = qbThemeRow ? qbThemeRow.parentElement : null;
    if (!qbCard) return false;

    const sampleBtn = group.querySelector('button[data-ag-native-theme-slot="light"]') || group.querySelector('button');
    const btnClassName = sampleBtn ? sampleBtn.className : '';
    const rowClassName =
      qbThemeRow?.className || 'py-2 px-3 w-full bg-transparent flex justify-between gap-4 items-center';
    const qbStrings = getQbStrings();

    const mkSegRow = (rowAttr, labelAttr, groupAttr, initVal, initLabel, options, onSelect) => {
      const row = document.createElement('div');
      row.setAttribute(rowAttr, '1');
      row.setAttribute('data-ag-quota-ui', '1');
      row.className = rowClassName;

      const leftCol = document.createElement('div');
      leftCol.className = 'flex-1 flex flex-col gap-0.5';
      const labelInner = document.createElement('div');
      labelInner.className = 'flex items-center gap-1.5';
      const labelSpan = document.createElement('span');
      labelSpan.setAttribute(labelAttr, '1');
      labelSpan.textContent = initLabel;
      labelInner.appendChild(labelSpan);
      leftCol.appendChild(labelInner);

      const rightCol = document.createElement('div');
      rightCol.className = 'shrink-0';
      const segGroup = document.createElement('div');
      segGroup.setAttribute('data-orientation', 'horizontal');
      segGroup.setAttribute('aria-orientation', 'horizontal');
      segGroup.setAttribute('role', 'group');
      segGroup.setAttribute('data-slot', 'toggle-group');
      segGroup.setAttribute('data-ag-theme-toggle-group', '0');
      segGroup.setAttribute(groupAttr, '1');
      segGroup.setAttribute('data-ag-active-val', initVal);
      segGroup.className = group.className;

      for (let k = 0; k < options.length; k++) {
        const opt = options[k];
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('data-ag-qb-opt-btn', opt.val);
        b.setAttribute('aria-label', opt.getTip());
        b.setAttribute('aria-pressed', String(initVal === opt.val));
        b.className = btnClassName;
        b.textContent = opt.getLabel();
        b.addEventListener('mouseenter', () => {
          scheduleOptTooltip(b, opt.getTip);
        });
        b.addEventListener('mouseleave', hideOptTooltip);
        b.addEventListener('focus', () => {
          scheduleOptTooltip(b, opt.getTip);
        });
        b.addEventListener('blur', hideOptTooltip);
        b.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          onSelect(opt.val);
        });
        segGroup.appendChild(b);
      }

      rightCol.appendChild(segGroup);
      row.appendChild(leftCol);
      row.appendChild(rightCol);
      return row;
    };

    const insertQuotaSubRow = (rowEl, afterEl = null) => {
      const box =
        qbCard.querySelector(':scope > [data-ag-plugin-settings-box="1"]') ||
        (typeof window.__ag_ensure_plugin_settings_box === 'function'
          ? window.__ag_ensure_plugin_settings_box(qbCard, qbThemeRow)
          : null);
      const container = box || qbCard;
      if (afterEl && afterEl.parentElement === container) {
        if (afterEl.nextSibling) container.insertBefore(rowEl, afterEl.nextSibling);
        else container.appendChild(rowEl);
        return;
      }
      const masterRow = container.querySelector('[data-ag-quota-enable-row="1"]');
      if (masterRow && masterRow.parentElement === container) {
        if (masterRow.nextSibling) container.insertBefore(rowEl, masterRow.nextSibling);
        else container.appendChild(rowEl);
        return;
      }
      container.appendChild(rowEl);
    };

    if (!qbCard.querySelector('[data-ag-quota-style-row="1"]')) {
      const curStyle = getStylePref();
      const styleRow = mkSegRow(
        'data-ag-quota-style-row',
        'data-ag-quota-style-row-label',
        'data-ag-quota-style-group',
        curStyle,
        qbStrings.styleLabel,
        [
          {
            val: 'bar',
            getLabel: () => getQbStrings().styleBar,
            getTip: () => getQbStrings().styleBarTip
          },
          {
            val: 'ring',
            getLabel: () => getQbStrings().styleRing,
            getTip: () => getQbStrings().styleRingTip
          },
          {
            val: 'compact',
            getLabel: () => getQbStrings().styleCompact,
            getTip: () => getQbStrings().styleCompactTip
          }
        ],
        (val) => {
          setQuotaBarPrefs({ style: val }, true);
        }
      );
      insertQuotaSubRow(styleRow);
    }

    qbCard.querySelectorAll('[data-ag-quota-click-row="1"]').forEach((el) => el.remove());

    if (!qbCard.querySelector('[data-ag-quota-reset5h-row="1"]')) {
      const curReset5h = getReset5hPref();
      const reset5hRow = document.createElement('div');
      reset5hRow.setAttribute('data-ag-quota-reset5h-row', '1');
      reset5hRow.setAttribute('data-ag-quota-ui', '1');
      reset5hRow.className = rowClassName;

      const leftCol = document.createElement('div');
      leftCol.className = 'flex-1 flex flex-col gap-0.5';
      const labelInner = document.createElement('div');
      labelInner.className = 'flex items-center gap-1.5';
      const labelSpan = document.createElement('span');
      labelSpan.setAttribute('data-ag-quota-reset5h-row-label', '1');
      labelSpan.textContent = qbStrings.reset5hLabel;
      labelInner.appendChild(labelSpan);
      const descSpan = document.createElement('span');
      descSpan.className = 'ag-qb-row-desc';
      descSpan.setAttribute('data-ag-quota-reset5h-row-desc', '1');
      descSpan.textContent = qbStrings.reset5hDesc;
      leftCol.appendChild(labelInner);
      leftCol.appendChild(descSpan);

      const rightCol = document.createElement('div');
      rightCol.className = 'shrink-0 flex items-center';
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.setAttribute('role', 'switch');
      sw.setAttribute('data-ag-qb-reset5h-switch', '1');
      sw.setAttribute('aria-checked', String(curReset5h));
      sw.setAttribute('aria-label', qbStrings.reset5hLabel);
      const thumb = document.createElement('span');
      thumb.className = 'ag-qb-switch-thumb';
      sw.appendChild(thumb);
      sw.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const nextVal = !getReset5hPref();
        setQuotaBarPrefs({ reset5h: nextVal }, true);
      });
      rightCol.appendChild(sw);

      reset5hRow.appendChild(leftCol);
      reset5hRow.appendChild(rightCol);
      insertQuotaSubRow(reset5hRow, qbCard.querySelector('[data-ag-quota-style-row="1"]'));
    }

    if (!qbCard.querySelector('[data-ag-quota-fade-row="1"]')) {
      const curCardFade = getCardFadePref();
      const fadeRow = document.createElement('div');
      fadeRow.setAttribute('data-ag-quota-fade-row', '1');
      fadeRow.setAttribute('data-ag-quota-ui', '1');
      fadeRow.className = rowClassName;

      const leftCol = document.createElement('div');
      leftCol.className = 'flex-1 flex flex-col gap-0.5';
      const labelInner = document.createElement('div');
      labelInner.className = 'flex items-center gap-1.5';
      const labelSpan = document.createElement('span');
      labelSpan.setAttribute('data-ag-quota-fade-row-label', '1');
      labelSpan.textContent = qbStrings.cardFadeLabel;
      labelInner.appendChild(labelSpan);
      const descSpan = document.createElement('span');
      descSpan.className = 'ag-qb-row-desc';
      descSpan.setAttribute('data-ag-quota-fade-row-desc', '1');
      descSpan.textContent = qbStrings.cardFadeDesc;
      leftCol.appendChild(labelInner);
      leftCol.appendChild(descSpan);

      const rightCol = document.createElement('div');
      rightCol.className = 'shrink-0 flex items-center';
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.setAttribute('role', 'switch');
      sw.setAttribute('data-ag-qb-fade-switch', '1');
      sw.setAttribute('aria-checked', String(curCardFade));
      sw.setAttribute('aria-label', qbStrings.cardFadeLabel);
      const thumb = document.createElement('span');
      thumb.className = 'ag-qb-switch-thumb';
      sw.appendChild(thumb);
      sw.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const nextVal = !getCardFadePref();
        setQuotaBarPrefs({ cardFade: nextVal }, true);
      });
      rightCol.appendChild(sw);

      fadeRow.appendChild(leftCol);
      fadeRow.appendChild(rightCol);
      insertQuotaSubRow(
        fadeRow,
        qbCard.querySelector('[data-ag-quota-reset5h-row="1"]') || qbCard.querySelector('[data-ag-quota-style-row="1"]')
      );
    }

    if (!qbCard.querySelector('[data-ag-quota-smart-row="1"]')) {
      const curSmart = getSmartRefreshPref();
      const smartRow = document.createElement('div');
      smartRow.setAttribute('data-ag-quota-smart-row', '1');
      smartRow.setAttribute('data-ag-quota-ui', '1');
      smartRow.className = rowClassName;

      const leftCol = document.createElement('div');
      leftCol.className = 'flex-1 flex flex-col gap-0.5';
      const labelInner = document.createElement('div');
      labelInner.className = 'flex items-center gap-1.5';
      const labelSpan = document.createElement('span');
      labelSpan.setAttribute('data-ag-quota-smart-row-label', '1');
      labelSpan.textContent = qbStrings.smartRefreshLabel;
      labelInner.appendChild(labelSpan);
      const descSpan = document.createElement('span');
      descSpan.className = 'ag-qb-row-desc';
      descSpan.setAttribute('data-ag-quota-smart-row-desc', '1');
      descSpan.textContent = qbStrings.smartRefreshDesc;
      leftCol.appendChild(labelInner);
      leftCol.appendChild(descSpan);

      const rightCol = document.createElement('div');
      rightCol.className = 'shrink-0 flex items-center';
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.setAttribute('role', 'switch');
      sw.setAttribute('data-ag-qb-smart-switch', '1');
      sw.setAttribute('aria-checked', String(curSmart));
      sw.setAttribute('aria-label', qbStrings.smartRefreshLabel);
      const thumb = document.createElement('span');
      thumb.className = 'ag-qb-switch-thumb';
      sw.appendChild(thumb);
      sw.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        setSmartRefreshPref(!getSmartRefreshPref(), true);
      });
      rightCol.appendChild(sw);

      smartRow.appendChild(leftCol);
      smartRow.appendChild(rightCol);
      insertQuotaSubRow(
        smartRow,
        qbCard.querySelector('[data-ag-quota-fade-row="1"]') ||
          qbCard.querySelector('[data-ag-quota-reset5h-row="1"]') ||
          qbCard.querySelector('[data-ag-quota-style-row="1"]')
      );
    }

    syncAppearanceQuotaSettingsRows();
    return true;
  }

  function setQuotaBarPrefs(nextPrefs, persist = true) {
    if (!nextPrefs || typeof nextPrefs !== 'object') return;
    const next = {
      style: nextPrefs.style !== undefined ? normalizeQuotaBarStyleValue(nextPrefs.style) : prefs.style,
      click: nextPrefs.click !== undefined ? normalizeQuotaBarClickValue(nextPrefs.click) : prefs.click,
      reset5h: nextPrefs.reset5h !== undefined ? normalizeQuotaBarReset5hValue(nextPrefs.reset5h) : prefs.reset5h,
      cardFade: nextPrefs.cardFade !== undefined ? normalizeQuotaBarCardFadeValue(nextPrefs.cardFade) : prefs.cardFade
    };
    prefs = next;
    window.__ag_quota_bar_style = next.style;
    window.__ag_quota_bar_click = next.click;
    window.__ag_quota_bar_reset_5h = next.reset5h;
    window.__ag_quota_bar_card_fade = next.cardFade;
    if (persist) {
      writePrefsToStorage(next);
    }
    if (nextPrefs.smartRefresh !== undefined) {
      setSmartRefreshPref(nextPrefs.smartRefresh, persist);
    }
    syncAppearanceQuotaSettingsRows();
    renderAll();
  }

  function cancelHoverOpen() {
    if (hoverOpenTimer) {
      clearTimeout(hoverOpenTimer);
      hoverOpenTimer = null;
    }
  }

  function scheduleHoverOpen(anchorEl) {
    cancelHoverOpen();
    hoverOpenTimer = setTimeout(() => {
      hoverOpenTimer = null;
      if (disposed || !anchorEl || !anchorEl.isConnected) return;
      if (!anchorEl.matches(':hover')) return;
      openTooltip(anchorEl, false);
      // Intentional hover (in sync with prism hover sheen) triggers an on-demand official CLI refresh with 30s cooldown
      void fetchQuota(true, { manual: true, trigger: 'hover' });
    }, 260);
  }

  function cancelHoverClose() {
    if (hoverCloseTimer) {
      clearTimeout(hoverCloseTimer);
      hoverCloseTimer = null;
    }
  }

  function scheduleHoverClose() {
    cancelHoverOpen();
    cancelHoverClose();
    hoverCloseTimer = setTimeout(() => {
      hoverCloseTimer = null;
      if (!tooltipPinned) {
        closeTooltip();
      }
    }, 180);
  }

  function closeTooltip() {
    cancelHoverOpen();
    cancelHoverClose();
    if (!tooltipOpen) return;
    tooltipOpen = false;
    tooltipPinned = false;
    try {
      getHooks().onTooltipClose?.();
    } catch (e) {}
    const tt = document.getElementById(TOOLTIP_ID);
    if (tt) {
      tt.removeAttribute('data-open');
      tt.removeAttribute('data-visible');
    }
    const sb = document.getElementById(SIDEBAR_BTN_ID);
    if (sb) sb.setAttribute('aria-expanded', 'false');
  }

  function positionTooltip(anchorEl) {
    const tt = document.getElementById(TOOLTIP_ID);
    if (!tt || !anchorEl) return;
    const ar = anchorEl.getBoundingClientRect();
    if (ar.width <= 0 || ar.height <= 0) return;

    tt.style.visibility = 'hidden';
    tt.setAttribute('data-open', '1');
    tt.setAttribute('data-visible', '1');
    const tr = tt.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
    const vh = window.innerHeight || document.documentElement.clientHeight || 800;

    let left = ar.left;
    let top = ar.bottom + 8;

    if (sidebarCompact) {
      left = ar.right + 10;
      top = ar.bottom - tr.height;
    } else {
      left = ar.left;
      top = ar.top - tr.height - 8;
      if (top < 10) {
        top = ar.bottom + 8;
      }
    }

    left = Math.max(10, Math.min(left, vw - tr.width - 10));
    top = Math.max(10, Math.min(top, vh - tr.height - 10));
    tt.style.left = `${Math.round(left)}px`;
    tt.style.top = `${Math.round(top)}px`;
    tt.style.visibility = '';
  }

  function openTooltip(anchorEl, pinned = true) {
    if (!anchorEl) return;
    cancelHoverClose();
    tooltipOpen = true;
    tooltipPinned = Boolean(pinned);
    renderTooltip();
    positionTooltip(anchorEl);
    const sb = document.getElementById(SIDEBAR_BTN_ID);
    if (sb) sb.setAttribute('aria-expanded', String(tooltipPinned));
    // Manual mode: opening/hovering tooltip never triggers a network query
  }

  function handleTriggerClick(anchorEl, ev) {
    if (ev) {
      ev.preventDefault();
      ev.stopPropagation();
    }
    cancelHoverOpen();
    void fetchQuota(true, { manual: true });
  }

  function bindTriggerInteraction(el) {
    if (el.__ag_qb_bound) return;
    el.__ag_qb_bound = true;
    const triggerPressPulse = () => {
      try {
        el.setAttribute('data-pressed', '1');
        if (el.__ag_qb_press_timer) clearTimeout(el.__ag_qb_press_timer);
        el.__ag_qb_press_timer = setTimeout(() => {
          el.removeAttribute('data-pressed');
          el.__ag_qb_press_timer = null;
        }, 150);
      } catch (e) {}
    };
    el.addEventListener('pointerdown', () => {
      triggerPressPulse();
    });
    el.addEventListener('click', (ev) => {
      triggerPressPulse();
      handleTriggerClick(el, ev);
    });
    el.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        handleTriggerClick(el, ev);
      }
    });
    el.addEventListener('mouseenter', () => {
      cancelHoverClose();
      if (tooltipOpen) return;
      scheduleHoverOpen(el);
    });
    el.addEventListener('mouseleave', () => {
      cancelHoverOpen();
      if (!tooltipPinned) {
        scheduleHoverClose();
      }
    });
  }

  function isHorizontalFlexRow(el) {
    if (!el || el.nodeType !== 1) return false;
    try {
      if (typeof window.getComputedStyle === 'function') {
        const cs = window.getComputedStyle(el);
        if (cs) {
          const display = (cs.display || '').toLowerCase();
          const dir = (cs.flexDirection || '').toLowerCase();
          if (display === 'flex' || display === 'inline-flex') {
            return dir === 'row' || dir === 'row-reverse' || !dir;
          }
          if (display && display !== 'block' && display !== 'contents') {
            return false;
          }
        }
      }
    } catch (e) {}
    const cls = el.classList;
    if (cls && (cls.contains('flex') || cls.contains('inline-flex'))) {
      if (cls.contains('flex-col') || cls.contains('flex-col-reverse')) return false;
      return true;
    }
    return false;
  }

  function resolveSidebarMountTarget(settingsBtn) {
    if (!settingsBtn || !settingsBtn.parentElement) return null;
    const directParent = settingsBtn.parentElement;
    let anchor = settingsBtn;
    let parent = directParent;
    let hops = 0;
    while (
      parent &&
      parent !== document.body &&
      parent !== document.documentElement &&
      hops < 4 &&
      isHorizontalFlexRow(parent)
    ) {
      const nextParent = parent.parentElement;
      if (!nextParent || nextParent === document.body || nextParent === document.documentElement) {
        return { parent: directParent, anchor: settingsBtn };
      }
      anchor = parent;
      parent = nextParent;
      hops += 1;
    }
    return { parent, anchor };
  }

  function ensureSidebarWrap() {
    const settingsBtn = document.querySelector('[data-testid="settings-button"]');
    const mountTarget = resolveSidebarMountTarget(settingsBtn);
    if (!mountTarget) {
      document.getElementById(SIDEBAR_WRAP_ID)?.remove();
      return null;
    }
    const { parent, anchor } = mountTarget;
    if (parent !== observedSidebarEl) {
      if (sidebarResizeObserver) {
        try {
          sidebarResizeObserver.disconnect();
        } catch (e) {}
      }
      observedSidebarEl = parent;
      const w = parent.getBoundingClientRect().width;
      sidebarCompact = w > 0 && w < COMPACT_WIDTH_PX;
      if (typeof ResizeObserver !== 'undefined') {
        sidebarResizeObserver = new ResizeObserver((entries) => {
          const width = entries?.[0]?.contentRect?.width;
          if (typeof width === 'number' && width > 0) {
            const nextCompact = width < COMPACT_WIDTH_PX;
            if (nextCompact !== sidebarCompact) {
              sidebarCompact = nextCompact;
              renderSidebarWidget();
            }
          }
        });
        sidebarResizeObserver.observe(parent);
      }
    }

    let wrap = document.getElementById(SIDEBAR_WRAP_ID);
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = SIDEBAR_WRAP_ID;
      wrap.setAttribute('data-ag-quota-ui', '1');
    }
    if (wrap.parentElement !== parent || wrap.nextElementSibling !== anchor) {
      parent.insertBefore(wrap, anchor);
    }
    if (sidebarCompact) {
      wrap.setAttribute('data-compact', '1');
    } else {
      wrap.removeAttribute('data-compact');
    }

    let btn = wrap.firstElementChild;
    if (!btn || btn.id !== SIDEBAR_BTN_ID) {
      wrap.replaceChildren();
      btn = document.createElement('div');
      btn.id = SIDEBAR_BTN_ID;
      btn.setAttribute('role', 'button');
      btn.setAttribute('tabindex', '0');
      btn.setAttribute('data-ag-quota-ui', '1');
      btn.setAttribute('aria-expanded', 'false');
      wrap.appendChild(btn);
    }
    bindTriggerInteraction(btn);
    return { wrap, btn };
  }

  function resetSidebarBtnInlineStyle(btn) {
    if (!btn?.style) return;
    btn.style.height = '';
    btn.style.paddingLeft = '';
    btn.style.paddingRight = '';
    btn.style.gap = '';
    btn.style.borderRadius = '';
    btn.style.fontSize = '';
    btn.style.fontWeight = '';
    btn.style.color = '';
  }

  function syncCompactRowGeometry(btn) {
    let iconSize = 16;
    const settingsBtn = document.querySelector('[data-testid="settings-button"]');
    if (!settingsBtn || typeof window.getComputedStyle !== 'function') return iconSize;
    try {
      const cs = window.getComputedStyle(settingsBtn);
      const sRect = settingsBtn.getBoundingClientRect();
      const iconEl = settingsBtn.querySelector('svg');
      const iconRect = iconEl ? iconEl.getBoundingClientRect() : null;
      const textEl =
        Array.from(settingsBtn.querySelectorAll('span')).find((el) => (el.textContent || '').trim().length > 0) ||
        settingsBtn;
      const tcs = window.getComputedStyle(textEl);

      if (sRect && sRect.height >= 22 && sRect.height <= 44) {
        btn.style.height = `${Math.round(sRect.height)}px`;
      }
      if (cs.paddingLeft) btn.style.paddingLeft = cs.paddingLeft;
      if (cs.paddingRight) btn.style.paddingRight = cs.paddingRight;
      if (cs.borderRadius) btn.style.borderRadius = cs.borderRadius;
      if (tcs.fontSize) {
        const basePx = parseFloat(tcs.fontSize);
        btn.style.fontSize = Number.isFinite(basePx)
          ? `${Math.max(12, Math.min(14, Math.round(basePx - 1)))}px`
          : tcs.fontSize;
      }
      if (tcs.fontWeight) btn.style.fontWeight = tcs.fontWeight;
      btn.style.color = '';

      if (iconRect && iconRect.width >= 12 && iconRect.width <= 22) {
        iconSize = Math.max(15, Math.min(18, Math.round(iconRect.width)));
      }
      const textRect = textEl && textEl !== settingsBtn ? textEl.getBoundingClientRect() : null;
      if (iconRect && textRect && textRect.left > iconRect.right) {
        btn.style.gap = `${Math.max(4, Math.min(16, Math.round(textRect.left - iconRect.right)))}px`;
      } else if (cs.columnGap || cs.gap) {
        btn.style.gap = cs.columnGap || cs.gap;
      }
    } catch (e) {}
    return iconSize;
  }

  function renderSidebarWidget() {
    const refs = ensureSidebarWrap();
    if (!refs) return;
    const { wrap, btn } = refs;
    const isZh = isZhLang();
    const stylePref = getStylePref();
    const cardFadePref = getCardFadePref();
    wrap.setAttribute('data-style-mode', stylePref);
    btn.setAttribute('data-style', stylePref);
    wrap.setAttribute('data-card-fade', cardFadePref ? '1' : '0');
    btn.setAttribute('data-card-fade', cardFadePref ? '1' : '0');
    if (isFetching) btn.setAttribute('data-loading', '1');
    else btn.removeAttribute('data-loading');

    const nowMs = Date.now();
    const globalGroup = findGlobalGroup(quotaState.groups);
    const weekBucket = getBucketByWindow(globalGroup, 'weekly');
    const fiveBucket = getBucketByWindow(globalGroup, '5h');
    const remWeekly = weekBucket ? calcRemainingPct(weekBucket.remainingFraction, false) : null;
    const rem5h = fiveBucket ? calcRemainingPct(fiveBucket.remainingFraction, false) : null;
    const reset5hSec = fiveBucket?.resetSec ?? null;

    const actionHint = isZh ? '点击激活查询，悬停查看详情' : 'Click to query, hover for details';
    const ariaSummary = `${isZh ? '全局配额' : 'Global Quota'} · 5h ${rem5h ?? '--'}% · ${isZh ? '周' : 'Weekly'} ${remWeekly ?? '--'}% (${actionHint})`;
    btn.setAttribute('aria-label', ariaSummary);
    if (sidebarCompact) {
      btn.setAttribute('title', ariaSummary);
    } else {
      btn.removeAttribute('title');
    }

    const compactModel = resolveCompactRingModel(globalGroup, isZh);

    btn.replaceChildren();
    if (sidebarCompact) {
      resetSidebarBtnInlineStyle(btn);
      wrap.setAttribute('data-compact', '1');
      btn.appendChild(
        buildRingSvg(compactModel.outerPct, compactModel.innerPct, 16, { compactPalette: stylePref === 'compact' })
      );
      return;
    }
    wrap.removeAttribute('data-compact');

    if (stylePref === 'compact') {
      const iconSize = syncCompactRowGeometry(btn);
      const ringBtn = document.createElement('span');
      ringBtn.className = isFetching ? 'ag-qb-compact-ring-btn ag-qb-spinning' : 'ag-qb-compact-ring-btn';
      ringBtn.setAttribute('aria-hidden', 'true');
      ringBtn.style.width = `${iconSize}px`;
      ringBtn.style.height = `${iconSize}px`;
      ringBtn.appendChild(
        buildRingSvg(compactModel.outerPct, compactModel.innerPct, iconSize, { compactPalette: true })
      );

      const textSpan = document.createElement('span');
      textSpan.className = 'ag-qb-compact-text';
      if (compactModel.segments.length === 0) {
        const statusEl = document.createElement('span');
        statusEl.className = 'ag-qb-compact-val';
        statusEl.setAttribute('data-level', 'muted');
        statusEl.textContent = isFetching
          ? isZh
            ? '配额同步中…'
            : 'Syncing quota…'
          : isZh
            ? '点击查配额'
            : 'Click to query';
        textSpan.appendChild(statusEl);
      } else {
        for (let i = 0; i < compactModel.segments.length; i++) {
          const item = compactModel.segments[i];
          if (i > 0) {
            const sep = document.createElement('span');
            sep.className = 'ag-qb-compact-sep';
            sep.setAttribute('aria-hidden', 'true');
            sep.textContent = '·';
            textSpan.appendChild(sep);
          }
          const seg = document.createElement('span');
          seg.className = 'ag-qb-compact-seg';
          const kEl = document.createElement('span');
          kEl.className = 'ag-qb-compact-k';
          kEl.textContent = item.key;
          const vEl = document.createElement('span');
          vEl.className = 'ag-qb-compact-val';
          vEl.setAttribute('data-level', levelOfRemaining(item.pct));
          vEl.textContent = item.pct === null ? '--' : `${item.pct}%`;
          seg.appendChild(kEl);
          seg.appendChild(vEl);
          textSpan.appendChild(seg);
        }
      }

      btn.appendChild(ringBtn);
      btn.appendChild(textSpan);
      return;
    }

    resetSidebarBtnInlineStyle(btn);

    const appendResetLine = () => {
      const statusInfo = formatSidebarResetStatus({
        remWeekly,
        resetWeeklySec: weekBucket?.resetSec ?? null,
        rem5h,
        reset5hSec,
        prefer5h: getReset5hPref(),
        nowMs,
        isLoading: isFetching,
        hasError,
        errorCode: lastErrorCode,
        hasData: quotaState.groups.length > 0,
        isZh
      });
      if (!statusInfo) return;
      const sub = document.createElement('div');
      sub.className = 'ag-qb-sub-reset';
      if (manualCooldownNoticeUntil > Date.now() && lastFetchMs > 0) {
        const remCd = Math.max(1, Math.ceil((MANUAL_COOLDOWN_MS - (Date.now() - lastFetchMs)) / 1000));
        sub.setAttribute('data-level', 'muted');
        sub.textContent = isZh ? `刚刚已手动查询（${remCd}s 后可再刷）` : `Recently refreshed (${remCd}s cooldown)`;
        btn.appendChild(sub);
        return;
      }
      if (statusInfo.secondaryText) {
        sub.setAttribute('data-dual', '1');
        const s1 = document.createElement('span');
        s1.setAttribute('data-level', statusInfo.level || 'muted');
        s1.textContent = statusInfo.text;
        const sep = document.createElement('span');
        sep.className = 'ag-qb-sub-sep';
        sep.setAttribute('aria-hidden', 'true');
        sep.textContent = '|';
        const s2 = document.createElement('span');
        s2.setAttribute('data-level', statusInfo.secondaryLevel || 'muted');
        s2.textContent = statusInfo.secondaryText;
        sub.appendChild(s1);
        sub.appendChild(sep);
        sub.appendChild(s2);
      } else {
        sub.setAttribute('data-level', statusInfo.level || 'muted');
        sub.textContent = statusInfo.text;
      }
      btn.appendChild(sub);
    };

    if (stylePref === 'ring') {
      const pair = document.createElement('div');
      pair.className = 'ag-qb-ring-pair';

      const mkCell = (label, pct) => {
        const cell = document.createElement('div');
        cell.className = 'ag-qb-ring-cell';
        cell.appendChild(buildRingSvg(pct, null, 22));
        const meta = document.createElement('div');
        meta.className = 'ag-qb-ring-cell-meta';
        const k = document.createElement('span');
        k.className = 'ag-qb-ring-k';
        k.textContent = label;
        const v = document.createElement('span');
        v.className = 'ag-qb-pct-text';
        v.setAttribute('data-level', levelOfRemaining(pct));
        v.textContent = pct === null ? '--' : `${pct}%`;
        meta.appendChild(k);
        meta.appendChild(v);
        cell.appendChild(meta);
        return cell;
      };

      pair.appendChild(mkCell(isZh ? '周限额' : 'Weekly', remWeekly));
      pair.appendChild(mkCell(isZh ? '5h限额' : '5h', rem5h));
      btn.appendChild(pair);
      appendResetLine();
      return;
    }

    const mkBarRow = (labelText, pct) => {
      const row = document.createElement('div');
      row.className = 'ag-qb-row';
      const lbl = document.createElement('span');
      lbl.className = 'ag-qb-label';
      lbl.textContent = labelText;
      const track = document.createElement('div');
      track.className = 'ag-qb-track';
      const fill = document.createElement('div');
      fill.className = 'ag-qb-fill';
      fill.setAttribute('data-level', levelOfRemaining(pct));
      fill.style.width = `${pct === null ? 0 : Math.max(0, Math.min(100, pct))}%`;
      track.appendChild(fill);
      const pctSpan = document.createElement('span');
      pctSpan.className = 'ag-qb-pct';
      pctSpan.setAttribute('data-level', levelOfRemaining(pct));
      pctSpan.textContent = pct === null ? '--' : `${pct}%`;
      row.appendChild(lbl);
      row.appendChild(track);
      row.appendChild(pctSpan);
      return row;
    };

    btn.appendChild(mkBarRow(isZh ? '周限额' : 'Weekly', remWeekly));
    btn.appendChild(mkBarRow(isZh ? '5h限额' : '5h', rem5h));
    appendResetLine();
  }

  function renderTooltip() {
    if (!tooltipOpen) return;
    const hooks = getHooks();
    try {
      hooks.onTooltipClose?.();
    } catch (e) {}

    let tt = document.getElementById(TOOLTIP_ID);
    if (!tt) {
      tt = document.createElement('div');
      tt.id = TOOLTIP_ID;
      tt.setAttribute('role', 'dialog');
      tt.setAttribute('data-ag-quota-ui', '1');
      tt.addEventListener('mouseenter', cancelHoverClose);
      tt.addEventListener('mouseleave', () => {
        if (!tooltipPinned) scheduleHoverClose();
      });
      document.body?.appendChild(tt);
    }
    tt.setAttribute('data-open', '1');
    tt.setAttribute('data-visible', '1');
    tt.replaceChildren();

    const isZh = isZhLang();
    const nowMs = Date.now();

    const titleWrap = document.createElement('div');
    titleWrap.className = 'ag-qb-tt-title-wrap';

    if (quotaState.account?.tierLabel) {
      const badge = document.createElement('span');
      badge.className = 'ag-qb-tier-badge';
      badge.textContent = quotaState.account.tierLabel;
      titleWrap.appendChild(badge);
    }
    if (quotaState.account?.maskedEmail) {
      const maskEl = document.createElement('span');
      maskEl.className = 'ag-qb-acct-mask';
      maskEl.textContent = quotaState.account.maskedEmail;
      titleWrap.appendChild(maskEl);
    }

    const refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.className = isFetching ? 'ag-qb-icon-btn ag-qb-spinning' : 'ag-qb-icon-btn';
    refreshBtn.setAttribute('aria-label', isZh ? '刷新配额' : 'Refresh Quotas');
    refreshBtn.title = isZh ? '刷新配额' : 'Refresh Quotas';
    refreshBtn.appendChild(buildRefreshIconSvg());
    refreshBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      void fetchQuota(true, { manual: true });
    });

    if (titleWrap.childNodes.length > 0) {
      const head = document.createElement('div');
      head.className = 'ag-qb-tt-head';
      head.appendChild(titleWrap);
      tt.appendChild(head);
    }

    if (quotaState.groups.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'ag-qb-tt-empty';
      empty.textContent = isFetching
        ? isZh
          ? '正在通过官方 agy CLI 查询配额...'
          : 'Querying official agy CLI...'
        : lastErrorCode === 'cli_not_found'
          ? isZh
            ? '未检测到官方 agy CLI · 请先在 Antigravity 命令面板安装 agy CLI'
            : 'Official agy CLI not found · Install agy CLI from Antigravity command palette'
          : lastErrorCode === 'cli_outdated'
            ? isZh
              ? '官方 agy CLI 版本过旧（需 >= 1.5.22）· 请在终端运行 agy update 升级'
              : 'Official agy CLI outdated (>= 1.5.22) · Run `agy update` in terminal'
          : lastErrorCode === 'cli_not_logged_in'
            ? isZh
              ? '官方 agy CLI 未登录 · 请先在终端执行登录后再点击查询'
              : 'Official agy CLI not signed in · Sign in via terminal and retry'
          : isZh
            ? '默认不自动查询 · 单击配额卡片通过官方 agy CLI 主动查询一次'
            : 'Auto-polling disabled · Click the card to query once via official agy CLI';
      tt.appendChild(empty);
    } else {
      const list = document.createElement('div');
      list.className = 'ag-qb-pool-list';
      const globalGroup = findGlobalGroup(quotaState.groups);
      const activeGroup = matchGroupForModel(quotaState.groups, readActiveModelName(), globalGroup);

      for (let i = 0; i < quotaState.groups.length; i++) {
        const g = quotaState.groups[i];
        const card = document.createElement('div');
        card.className = 'ag-qb-pool-card';
        if (g === activeGroup) card.setAttribute('data-active', '1');

        const gHead = document.createElement('div');
        gHead.className = 'ag-qb-pool-head';
        const gName = document.createElement('span');
        gName.textContent = formatShortGroupName(g.displayName);
        gHead.appendChild(gName);
        if (g === activeGroup) {
          const tag = document.createElement('span');
          tag.className = 'ag-qb-active-tag';
          tag.textContent = isZh ? '当前' : 'Active';
          gHead.appendChild(tag);
        }
        card.appendChild(gHead);

        const stylePref = getStylePref();
        const buckets = [];
        const bWk = getBucketByWindow(g, 'weekly');
        const b5h = getBucketByWindow(g, '5h');
        if (bWk) buckets.push({ bucket: bWk, label: isZh ? '每周限额' : 'Weekly', shortLabel: isZh ? '周限额' : 'Weekly' });
        if (b5h) buckets.push({ bucket: b5h, label: isZh ? '5小时窗口' : '5h Window', shortLabel: isZh ? '5h限额' : '5h' });
        for (let k = 0; k < (g.buckets || []).length; k++) {
          const b = g.buckets[k];
          if (b !== b5h && b !== bWk) {
            const lbl = b.displayName || b.bucketId || 'Limit';
            buckets.push({ bucket: b, label: lbl, shortLabel: lbl });
          }
        }

        if (stylePref === 'ring') {
          const ringGrid = document.createElement('div');
          ringGrid.className = 'ag-qb-tt-ring-grid';
          if (buckets.length === 1) ringGrid.setAttribute('data-cols', '1');

          for (let j = 0; j < buckets.length; j++) {
            const item = buckets[j];
            const pct = calcRemainingPct(item.bucket.remainingFraction, false);
            const pctText = calcRemainingPct(item.bucket.remainingFraction, true);
            const cdText = formatResetCountdown(item.bucket.resetSec, nowMs, isZh);
            const clockText = formatClockTime(item.bucket.resetSec);
            const lvl = levelOfRemaining(pct);

            const cell = document.createElement('div');
            cell.className = 'ag-qb-tt-ring-cell';
            const fullResetDesc = cdText
              ? clockText
                ? isZh
                  ? `${cdText}后 (${clockText})`
                  : `in ${cdText} (${clockText})`
                : isZh
                  ? `${cdText}后重置`
                  : `in ${cdText}`
              : isZh
                ? '已重置'
                : 'Reset';
            cell.title = `${item.label} · ${isZh ? '剩余 ' : ''}${pctText} · ${fullResetDesc}`;
            cell.appendChild(buildRingSvg(pct, null, 28));

            const meta = document.createElement('div');
            meta.className = 'ag-qb-tt-ring-meta';

            const lblEl = document.createElement('div');
            lblEl.className = 'ag-qb-tt-ring-label';
            lblEl.textContent = item.shortLabel;

            const pctEl = document.createElement('div');
            pctEl.className = 'ag-qb-tt-ring-pct';
            pctEl.setAttribute('data-level', lvl);
            pctEl.textContent = pctText;

            const resetEl = document.createElement('div');
            resetEl.className = 'ag-qb-tt-ring-reset';
            resetEl.textContent = cdText
              ? isZh
                ? `${cdText}后`
                : `${cdText}`
              : clockText || (isZh ? '已重置' : 'Reset');

            meta.appendChild(lblEl);
            meta.appendChild(pctEl);
            meta.appendChild(resetEl);
            cell.appendChild(meta);
            if (typeof hooks.decorateBucketRow === 'function') {
              try {
                hooks.decorateBucketRow(cell, {
                  style: 'ring',
                  group: g,
                  bucket: item.bucket,
                  metaEl: meta,
                  resetEl,
                  account: quotaState.account,
                  rawAccountStatus: quotaState.rawAccountStatus,
                  isZh
                });
              } catch (e) {}
            }
            ringGrid.appendChild(cell);
          }
          card.appendChild(ringGrid);
        } else {
          for (let j = 0; j < buckets.length; j++) {
            const item = buckets[j];
            const pct = calcRemainingPct(item.bucket.remainingFraction, false);
            const pctText = calcRemainingPct(item.bucket.remainingFraction, true);
            const cdText = formatResetCountdown(item.bucket.resetSec, nowMs, isZh);
            const clockText = formatClockTime(item.bucket.resetSec);
            const lvl = levelOfRemaining(pct);

            const dRow = document.createElement('div');
            dRow.className = 'ag-qb-detail-row';

            const dTop = document.createElement('div');
            dTop.className = 'ag-qb-detail-top';
            const dk = document.createElement('span');
            dk.className = 'ag-qb-detail-k';
            dk.textContent = item.label;

            const dv = document.createElement('span');
            dv.className = 'ag-qb-detail-v';
            dv.setAttribute('data-level', lvl);
            dv.textContent = `${isZh ? '剩余 ' : ''}${pctText}`;
            dTop.appendChild(dk);
            dTop.appendChild(dv);

            const dTrack = document.createElement('div');
            dTrack.className = 'ag-qb-detail-track';
            const dFill = document.createElement('div');
            dFill.className = 'ag-qb-fill';
            dFill.setAttribute('data-level', lvl);
            dFill.style.width = `${pct === null ? 0 : Math.max(0, Math.min(100, pct))}%`;
            dTrack.appendChild(dFill);

            dRow.appendChild(dTop);
            dRow.appendChild(dTrack);

            let dReset = null;
            if (cdText || clockText) {
              dReset = document.createElement('div');
              dReset.className = 'ag-qb-detail-reset';
              if (cdText && clockText) {
                dReset.textContent = isZh ? `${cdText}后重置 (${clockText})` : `Resets in ${cdText} (${clockText})`;
              } else if (cdText) {
                dReset.textContent = isZh ? `${cdText}后重置` : `Resets in ${cdText}`;
              } else {
                dReset.textContent = clockText;
              }
              dRow.appendChild(dReset);
            }

            if (typeof hooks.decorateBucketRow === 'function') {
              try {
                hooks.decorateBucketRow(dRow, {
                  style: 'bar',
                  group: g,
                  bucket: item.bucket,
                  resetEl: dReset,
                  account: quotaState.account,
                  rawAccountStatus: quotaState.rawAccountStatus,
                  isZh
                });
              } catch (e) {}
            }

            card.appendChild(dRow);
          }
        }
        list.appendChild(card);
      }
      tt.appendChild(list);
    }

    const foot = document.createElement('div');
    foot.className = 'ag-qb-tt-foot';
    const footLeft = document.createElement('div');
    footLeft.className = 'ag-qb-tt-foot-left';
    const updEl = document.createElement('span');
    updEl.className = 'ag-qb-tt-updated';
    updEl.textContent = formatUpdatedClock(quotaState.updatedAtSec, nowMs, isZh) || (isZh ? '待手动查询' : 'Manual');
    footLeft.appendChild(refreshBtn);
    footLeft.appendChild(updEl);
    foot.appendChild(footLeft);

    const actions = document.createElement('div');
    actions.className = 'ag-qb-tt-actions';

    const isSplitUsageHost = (() => {
      try {
        const ver = String(window.__APP_CONFIG__?.appVersion || '').trim();
        const m = ver.match(/^(\d+)\.(\d+)/);
        if (m && (Number(m[1]) > 2 || (Number(m[1]) === 2 && Number(m[2]) >= 43))) return true;
      } catch (e) {}
      return Boolean(
        document.querySelector('[data-testid="settings-nav-item-Usage"], [data-testid="model-selector-view-usage"]')
      );
    })();
    const modelsBtn = document.createElement('button');
    modelsBtn.type = 'button';
    modelsBtn.className = 'ag-qb-link-btn';
    modelsBtn.textContent = isSplitUsageHost
      ? isZh
        ? '用量与配额'
        : 'Usage'
      : isZh
        ? '模型与用量'
        : 'Models & Usage';
    modelsBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      closeTooltip();
      openModelsSettingsTab();
    });
    actions.appendChild(modelsBtn);

    let hasTokenTabBtn = false;
    const openTokenStatsFn =
      window.__ag_open_token_analytics_sidecar || window.__ag_open_token_analytics_tab || null;
    if (ctx?.modules?.tokenAnalytics !== false && typeof openTokenStatsFn === 'function') {
      const taBtn = document.createElement('button');
      taBtn.type = 'button';
      taBtn.className = 'ag-qb-link-btn';
      taBtn.setAttribute('data-ag-qb-token-btn', '1');
      taBtn.textContent = isZh ? 'Token 统计' : 'Token Stats';
      taBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        closeTooltip();
        try {
          const fn = window.__ag_open_token_analytics_sidecar || window.__ag_open_token_analytics_tab;
          fn?.();
        } catch (e) {}
      });
      actions.appendChild(taBtn);
      hasTokenTabBtn = true;
    }

    foot.appendChild(actions);
    tt.appendChild(foot);

    if (typeof hooks.renderTooltipFooter === 'function') {
      try {
        hooks.renderTooltipFooter(foot, {
          actionsEl: actions,
          closeTooltip,
          isZh,
          hasTokenTabBtn
        });
      } catch (e) {}
    }
  }

  function renderAll() {
    if (disposed || ctx?.config?.enabled === false || ctx?.modules?.quotaBar !== true) return;
    renderSidebarWidget();
    if (tooltipOpen) {
      renderTooltip();
      handleWindowResize();
    }
  }

  function pollRuntimeSignals() {
    if (disposed || document.hidden || document.visibilityState !== 'visible') return;

    if (document.querySelector('.settings-modal-container')) {
      ensureAppearanceQuotaSettingsRows();
    }

    const existingWrap = document.getElementById(SIDEBAR_WRAP_ID);
    if (!existingWrap) {
      renderAll();
    } else {
      const settingsBtn = document.querySelector('[data-testid="settings-button"]');
      const mountTarget = resolveSidebarMountTarget(settingsBtn);
      if (
        !mountTarget ||
        existingWrap.parentElement !== mountTarget.parent ||
        existingWrap.nextElementSibling !== mountTarget.anchor
      ) {
        renderAll();
      }
    }

    if (!initialVisibilityReportedToDaemon && typeof window.__agReportQuotaVisibility === 'function') {
      reportQuotaVisibilityToDaemon();
    }

    if (!initialHookSynced && quotaState.groups.length > 0 && typeof getHooks().onQuotaUpdated === 'function') {
      initialHookSynced = true;
      notifyQuotaUpdatedHook(null);
    }
  }

  function scheduleSettingsRowsSync() {
    if (settingsRowTimer) {
      clearTimeout(settingsRowTimer);
      settingsRowTimer = null;
    }
    let checks = 0;
    const tick = () => {
      if (disposed) return;
      const mounted = ensureAppearanceQuotaSettingsRows();
      if (mounted) {
        syncAppearanceQuotaSettingsRows();
        renderAll();
      }
      if (!mounted && ++checks < 8) {
        settingsRowTimer = setTimeout(tick, 120);
      } else {
        settingsRowTimer = null;
      }
    };
    settingsRowTimer = setTimeout(tick, 50);
  }

  function handleDocumentPointerDown(ev) {
    if (!tooltipOpen) return;
    const target = ev.target;
    if (!(target instanceof Element)) {
      closeTooltip();
      return;
    }
    if (target.closest(`#${TOOLTIP_ID}, #${SIDEBAR_BTN_ID}, #ag-quota-est-popover`)) return;
    closeTooltip();
  }

  function handleDocumentKeydown(ev) {
    if (ev.key === 'Escape' && tooltipOpen) {
      closeTooltip();
      return;
    }
    if ((ev.metaKey || ev.ctrlKey) && ev.key === ',') {
      scheduleSettingsRowsSync();
    }
  }

  function handleDocumentClick(ev) {
    if (disposed) return;
    const target = ev.target;
    if (!(target instanceof Element)) return;
    if (typeof window.__ag_is_pdf_subtree === 'function' && window.__ag_is_pdf_subtree(target)) return;
    if (target.closest('[data-testid="settings-button"], [data-testid^="settings-nav-item-"], [data-ag-lang-btn]')) {
      scheduleSettingsRowsSync();
    }
  }

  function handleStorageSync(ev) {
    if (disposed || !ev) return;
    if (ev.key === PREFS_STORAGE_KEY && ev.newValue) {
      try {
        const parsedPrefs = JSON.parse(ev.newValue);
        if (parsedPrefs && typeof parsedPrefs === 'object') {
          setQuotaBarPrefs(parsedPrefs, false);
        }
      } catch (e) {}
      return;
    }
    if (ev.key !== STORAGE_KEY || !ev.newValue) return;
    const nextCached = readCacheFromStorage();
    if (nextCached && nextCached.updatedAtSec >= quotaState.updatedAtSec) {
      quotaState = { updatedAtSec: nextCached.updatedAtSec, account: null, groups: nextCached.groups };
      const syncedAtMs = nextCached.updatedAtSec ? nextCached.updatedAtSec * 1000 : Date.now();
      lastFetchMs = Math.max(lastFetchMs, syncedAtMs);
      hasError = false;
      lastErrorCode = null;
      renderAll();
      notifyQuotaUpdatedHook(null);
    }
  }

  function handleVisibilityChange() {
    if (disposed) return;
    const isVis = !document.hidden && document.visibilityState === 'visible';
    reportQuotaVisibilityToDaemon(isVis);
    if (!isVis) return;
    adoptFreshStorageCacheIfNewer();
    renderAll();
  }

  function handleWindowResize() {
    if (!tooltipOpen) return;
    const anchorEl = document.getElementById(SIDEBAR_BTN_ID);
    if (anchorEl) positionTooltip(anchorEl);
  }

  let lastReportedExpiredResetSec = 0;
  function checkExpiredWindowsAndFetch() {
    adoptFreshStorageCacheIfNewer();
    renderAll();
    if (!getSmartRefreshPref() || disposed || document.hidden || document.visibilityState !== 'visible') return;
    const nowSec = Math.floor(Date.now() / 1000);
    const updatedSec = Number(quotaState?.updatedAtSec) || 0;
    const resetSecs = collectQuotaResetSecsSnapshot();
    for (let i = 0; i < resetSecs.length; i++) {
      const rSec = resetSecs[i];
      if (nowSec >= rSec + 5 && updatedSec < rSec && lastReportedExpiredResetSec < rSec) {
        lastReportedExpiredResetSec = rSec;
        reportQuotaVisibilityToDaemon(true);
        break;
      }
    }
  }

  function cleanupQuotaBarDom() {
    try {
      document.getElementById(SIDEBAR_WRAP_ID)?.remove();
      document.getElementById(LEGACY_PILL_ID)?.remove();
      document.getElementById(TOOLTIP_ID)?.remove();
      document.getElementById(CD_TOAST_ID)?.remove();
      document.getElementById('ag-quota-bar-standalone-style')?.remove();
      document
        .querySelectorAll('[data-ag-quota-style-row="1"], [data-ag-quota-click-row="1"], [data-ag-quota-reset5h-row="1"], [data-ag-quota-fade-row="1"], [data-ag-quota-smart-row="1"]')
        .forEach((el) => el.remove());
    } catch (e) {}
  }

  function teardownQuotaBar() {
    if (pendingDomReadyHandler) {
      document.removeEventListener('DOMContentLoaded', pendingDomReadyHandler);
      pendingDomReadyHandler = null;
    }
    reportQuotaVisibilityToDaemon(false);
    disposed = true;
    manualIntentDuringFetch = false;
    hideOptTooltip();
    if (coldBootTimer) clearTimeout(coldBootTimer);
    if (initialHookTimer) clearTimeout(initialHookTimer);
    if (pollTimer) clearInterval(pollTimer);
    if (stateWatcherTimer) clearInterval(stateWatcherTimer);
    if (hoverOpenTimer) clearTimeout(hoverOpenTimer);
    if (hoverCloseTimer) clearTimeout(hoverCloseTimer);
    if (cdToastTimer) clearTimeout(cdToastTimer);
    if (settingsPollTimer) clearTimeout(settingsPollTimer);
    if (settingsRowTimer) clearTimeout(settingsRowTimer);
    if (pendingOfficialQuotaTimer) clearTimeout(pendingOfficialQuotaTimer);
    pendingOfficialQuotaTimer = null;
    pendingOfficialQuotaReqId = null;
    if (pendingOfficialQuotaResolve) {
      const r = pendingOfficialQuotaResolve;
      pendingOfficialQuotaResolve = null;
      r({ ok: false, errorCode: 'disposed' });
    }
    coldBootTimer =
      initialHookTimer =
      pollTimer =
      stateWatcherTimer =
      hoverOpenTimer =
      hoverCloseTimer =
      cdToastTimer =
      settingsPollTimer =
      settingsRowTimer =
        null;
    if (sidebarResizeObserver) {
      try {
        sidebarResizeObserver.disconnect();
      } catch (e) {}
      sidebarResizeObserver = null;
    }
    observedSidebarEl = null;
    document.removeEventListener('pointerdown', handleDocumentPointerDown, true);
    document.removeEventListener('mousedown', handleDocumentPointerDown, true);
    document.removeEventListener('keydown', handleDocumentKeydown, true);
    document.removeEventListener('click', handleDocumentClick, true);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('storage', handleStorageSync);
    window.removeEventListener('popstate', renderAll);
    window.removeEventListener('resize', handleWindowResize);
    window.removeEventListener('blur', closeTooltip);
    cleanupQuotaBarDom();
    activeTeardownQuotaBar = null;
    try {
      delete window.__ag_rerender_quota_bar_fn;
      delete window.__ag_sync_quota_bar_fn;
      delete window.__ag_teardown_quota_bar_fn;
      delete window.__ag_set_quota_prefs_fn;
      delete window.__ag_report_quota_visibility_fn;
      delete window.__ag_on_official_quota_result;
    } catch (e) {
      window.__ag_rerender_quota_bar_fn = null;
      window.__ag_sync_quota_bar_fn = null;
      window.__ag_teardown_quota_bar_fn = null;
      window.__ag_set_quota_prefs_fn = null;
      window.__ag_report_quota_visibility_fn = null;
      window.__ag_on_official_quota_result = null;
    }
  }

  activeTeardownQuotaBar = teardownQuotaBar;
  window.__ag_teardown_quota_bar_fn = (opts) => {
    if (!opts || opts.takeoverProtocol !== QUOTA_TAKEOVER_PROTOCOL) {
      try {
        console.warn(
          '[chuanban-theme] Ignored legacy window.__ag_teardown_quota_bar_fn() call from stale user/custom.js. Run "node install.mjs install" to clean legacy __AG_PLUGIN_QUOTA_BAR_* blocks, or pass { takeoverProtocol: "chuanban-quota-v2" } for explicit takeover.'
        );
      } catch (e) {}
      return false;
    }
    teardownQuotaBar();
    return true;
  };
  window.__ag_rerender_quota_bar_fn = () => {
    if (!disposed) renderAll();
  };
  window.__ag_sync_quota_bar_fn = () => {
    if (disposed) return;
    ensureAppearanceQuotaSettingsRows();
    renderAll();
  };
  window.__ag_set_quota_prefs_fn = setQuotaBarPrefs;
  window.__ag_report_quota_visibility_fn = () => {
    if (!disposed) return reportQuotaVisibilityToDaemon();
    return false;
  };

  const initialCache = readCacheFromStorage();
  if (initialCache) {
    quotaState = initialCache;
    lastFetchMs = initialCache.updatedAtSec ? initialCache.updatedAtSec * 1000 : 0;
  }

  document.addEventListener('pointerdown', handleDocumentPointerDown, true);
  document.addEventListener('mousedown', handleDocumentPointerDown, true);
  document.addEventListener('keydown', handleDocumentKeydown, true);
  document.addEventListener('click', handleDocumentClick, true);
  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('storage', handleStorageSync);
  window.addEventListener('popstate', renderAll);
  window.addEventListener('resize', handleWindowResize);
  window.addEventListener('blur', closeTooltip);

  stateWatcherTimer = setInterval(pollRuntimeSignals, STATE_WATCH_INTERVAL_MS);

  // Pure local countdown / cross-tab cache UI ticker — ZERO direct automatic CLI requests from renderer
  pollTimer = setInterval(() => {
    if (disposed || document.hidden || document.visibilityState !== 'visible') return;
    checkExpiredWindowsAndFetch();
  }, POLL_INTERVAL_MS);

  function finalizeQuotaBarDomBoot() {
    if (disposed || !document.body) return;
    document.getElementById(LEGACY_PILL_ID)?.remove();
    ensureAppearanceQuotaSettingsRows();
    renderAll();
    reportQuotaVisibilityToDaemon();
    checkExpiredWindowsAndFetch();
    if (quotaState.groups.length > 0) {
      initialHookTimer = setTimeout(() => {
        initialHookTimer = null;
        if (!disposed && !initialHookSynced && typeof getHooks().onQuotaUpdated === 'function') {
          initialHookSynced = true;
          notifyQuotaUpdatedHook(null);
        }
      }, 50);
    }
  }

  if (document.body) {
    finalizeQuotaBarDomBoot();
  } else {
    pendingDomReadyHandler = () => {
      pendingDomReadyHandler = null;
      finalizeQuotaBarDomBoot();
    };
    document.addEventListener('DOMContentLoaded', pendingDomReadyHandler, { once: true });
  }
  }

  window.__ag_boot_quota_bar_fn = bootQuotaBar;
  const fullTeardownQuotaBar = () => {
    try {
      if (typeof activeTeardownQuotaBar === 'function') {
        activeTeardownQuotaBar();
      } else {
        window.__ag_teardown_quota_bar_fn?.({ takeoverProtocol: QUOTA_TAKEOVER_PROTOCOL });
      }
    } catch (e) {}
    try {
      delete window.__ag_boot_quota_bar_fn;
    } catch (e) {
      window.__ag_boot_quota_bar_fn = null;
    }
  };
  if (typeof ctx?.onCleanup === 'function') {
    ctx.onCleanup(fullTeardownQuotaBar);
  } else if (Array.isArray(window.__ag_cleanup_fns)) {
    window.__ag_cleanup_fns.push(fullTeardownQuotaBar);
  }

  if (ctx?.modules?.quotaBar === true) {
    bootQuotaBar();
  } else {
    try {
      if (typeof activeTeardownQuotaBar === 'function') {
        activeTeardownQuotaBar();
      } else {
        window.__ag_teardown_quota_bar_fn?.({ takeoverProtocol: QUOTA_TAKEOVER_PROTOCOL });
      }
      document.getElementById('ag-sidebar-quota-wrap')?.remove();
      document.getElementById('ag-titlebar-quota-pill')?.remove();
      document.getElementById('ag-quota-tooltip')?.remove();
      document
        .querySelectorAll('[data-ag-quota-style-row="1"], [data-ag-quota-click-row="1"], [data-ag-quota-reset5h-row="1"], [data-ag-quota-fade-row="1"], [data-ag-quota-smart-row="1"]')
        .forEach((el) => el.remove());
    } catch (e) {}
  }
})({
    version: PATCH_VERSION,
    preset: DEFAULT_PRESET,
    darkPreset: DEFAULT_DARK_PRESET,
    config: boot.config || {},
    modules: MODULES,
    features: MODULES,
    onCleanup(fn) {
      if (typeof fn === "function") {
        window.__ag_cleanup_fns.push(fn);
      }
    }
  });

  // ============================================================================
  // 5. 开放用户自定义前端脚本钩子 (user/custom.js，沙箱异常隔离，同时提供 ctx 与 boot)
  // ============================================================================
  const injectedPluginStyleCleanupIds = new Set();

  window.__AG_PATCH_CTX__ = {
    version: PATCH_VERSION,
    preset: DEFAULT_PRESET,
    darkPreset: DEFAULT_DARK_PRESET,
    config: boot.config || {},
    modules: MODULES,
    features: MODULES,
    installedEditors: Array.isArray(boot.installedEditors) ? boot.installedEditors : [],
    themeVars: THEME_VARS,
    darkThemeVars: DARK_THEME_VARS,
    dict: DICT,
    get metrics() {
      return window.__ag_last_metrics || null;
    },
    get bridgeState() {
      return window.__ag_v620_bridge_state || null;
    },
    get activeTheme() {
      const curPreset = document.documentElement?.getAttribute('data-ag-preset') || DEFAULT_PRESET;
      const curDarkPreset = document.documentElement?.getAttribute('data-ag-dark-preset') || DEFAULT_DARK_PRESET;
      const curMode = document.documentElement?.getAttribute('data-ag-theme-mode') === 'dark' ? 'dark' : 'light';
      return Object.freeze({
        mode: curMode,
        isNative: curPreset === 'native',
        lightPreset: curPreset,
        darkPreset: curDarkPreset,
        activePreset: curPreset === 'native' ? 'native' : curMode === 'dark' ? curDarkPreset : curPreset,
        themeId: window.__ag_v620_bridge_state?.themeId || null,
        isUserTheme: Boolean(window.__ag_v620_bridge_state?.isUserTheme)
      });
    },
    get userThemes() {
      const slot =
        typeof USER_THEMES_SLOT !== 'undefined' && USER_THEMES_SLOT
          ? USER_THEMES_SLOT
          : window.__ag_user_themes_slot || null;
      const list = Array.isArray(slot?.themes) ? slot.themes : [];
      return Object.freeze(
        list.map((t) =>
          Object.freeze({
            id: t.id,
            label: t.label,
            mode: t.mode,
            zhLabel: t.x_chuanban?.zhLabel || t.label,
            enLabel: t.x_chuanban?.enLabel || t.label,
            hasScopedCss: Boolean(t.scopedCss)
          })
        )
      );
    },
    setLightPreset(nextPreset, persist = true) {
      if (typeof window.__ag_set_light_preset_fn === 'function') {
        window.__ag_set_light_preset_fn(nextPreset, persist !== false);
      }
    },
    setDarkPreset(nextPreset, persist = true) {
      if (typeof window.__ag_set_dark_preset_fn === 'function') {
        window.__ag_set_dark_preset_fn(nextPreset, persist !== false);
      }
    },
    get pluginUpdates() {
      if (typeof window.__ag_clone_plugin_updates_snapshot === 'function') {
        return window.__ag_clone_plugin_updates_snapshot(
          currentUpdateStatus && currentUpdateStatus.pluginUpdates ? currentUpdateStatus.pluginUpdates : null
        );
      }
      return Object.freeze({
        enabled: false,
        checking: false,
        checkedAt: null,
        count: 0,
        availableCount: 0,
        dismissedCount: 0,
        items: Object.freeze({})
      });
    },
    onPluginUpdatesChange(fn) {
      if (typeof fn !== 'function') {
        return () => {};
      }
      if (!(window.__ag_plugin_update_listeners instanceof Set)) {
        window.__ag_plugin_update_listeners = new Set();
      }
      window.__ag_plugin_update_listeners.add(fn);
      const unsubscribe = () => {
        try {
          window.__ag_plugin_update_listeners?.delete(fn);
        } catch (e) {}
      };
      window.__ag_cleanup_fns.push(unsubscribe);
      return unsubscribe;
    },
    syncPreset: syncChuanbanPreset,
    ensureMetricsPill,
    injectStyle(id, cssText, options = {}) {
      const rawKey = String(id || 'default').trim() || 'default';
      const safeId = 'ag-plugin-style-' + rawKey.replace(/[^a-zA-Z0-9_-]/g, '-');
      const persistInNative = options == null || options.persistInNative !== false;
      const autoCleanup = options == null || options.autoCleanup !== false;
      const nextText = String(cssText ?? '');
      let el = document.getElementById(safeId);
      if (!el || el.tagName !== 'STYLE') {
        if (el) {
          try {
            el.remove();
          } catch (e) {}
        }
        el = document.createElement('style');
        el.id = safeId;
      }
      el.setAttribute('data-ag-plugin-style', rawKey);
      el.setAttribute('data-ag-persist-native', persistInNative ? '1' : '0');
      if (el.textContent !== nextText) {
        el.textContent = nextText;
      }
      const head = document.head || document.getElementsByTagName('head')[0] || document.documentElement;
      if (head && el.parentNode !== head) {
        head.appendChild(el);
      }
      const isNativeNow = document.documentElement?.getAttribute('data-ag-preset') === 'native';
      setStyleSheetDisabledState(el, persistInNative ? false : isNativeNow);
      if (autoCleanup && !injectedPluginStyleCleanupIds.has(safeId)) {
        injectedPluginStyleCleanupIds.add(safeId);
        window.__ag_cleanup_fns.push(() => {
          try {
            document.getElementById(safeId)?.remove();
          } catch (e) {}
        });
      }
      return el;
    },
    onAppearanceBoxReady(fn) {
      if (typeof fn !== 'function') {
        return () => {};
      }
      if (!(window.__ag_appearance_box_listeners instanceof Set)) {
        window.__ag_appearance_box_listeners = new Set();
      }
      const entry = { fn, seen: new WeakSet() };
      window.__ag_appearance_box_listeners.add(entry);
      const unsubscribe = () => {
        try {
          window.__ag_appearance_box_listeners?.delete(entry);
        } catch (e) {}
      };
      window.__ag_cleanup_fns.push(unsubscribe);
      try {
        const existingBoxes = document.querySelectorAll('[data-ag-plugin-settings-box="1"]');
        for (let i = 0; i < existingBoxes.length; i++) {
          const box = existingBoxes[i];
          if (!box || entry.seen.has(box)) continue;
          entry.seen.add(box);
          try {
            fn(box, box.parentElement || null);
          } catch (err) {
            console.error('[Antigravity Patch] Error in onAppearanceBoxReady:', err);
          }
        }
      } catch (e) {}
      return unsubscribe;
    },
    onCleanup(fn) {
      if (typeof fn === 'function') {
        window.__ag_cleanup_fns.push(fn);
      }
    }
  };

  if (MODULES.customJs && boot.customJs && typeof boot.customJs === 'string' && boot.customJs.trim()) {
    try {
      const fn = new Function('ctx', 'boot', boot.customJs);
      fn(window.__AG_PATCH_CTX__, window.__AG_PATCH_CTX__);
    } catch (err) {
      console.error('[Antigravity Patch] Error in user/custom.js:', err);
    }
  }
  if (!IS_SWARM_PLUGIN_FRAME) {
    return window.__ag_resolved_theme_mode || null;
  }
})(__AG_BOOT_PAYLOAD__);
