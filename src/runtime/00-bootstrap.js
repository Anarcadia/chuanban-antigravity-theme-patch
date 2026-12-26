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
      extThemesLabel: '扩展主题槽',
      extThemesDesc: '选用更多内置配色或 user/themes/ 第三方高级子主题（兼容官方 /theme JSONC + 同名 .css 切换零残留）',
      extThemesActiveBadge: '生效中：{name}',
      extThemesCountBadge: '已载入 {n} 套自定义',
      extThemesParseErrBadge: '主题 JSON 语法有误（暂保上一版）',
      extThemesLightTopOpt: '☀ 浅色：顶排经典（{name}）',
      extThemesDarkTopOpt: '🌙 深色：顶排经典（{name}）',
      extThemesBuiltinLightGroup: '船板内置扩展浅色',
      extThemesClassicLightGroup: '顶排经典浅色',
      extThemesClassicDarkGroup: '顶排经典深色',
      extThemesCustomLightGroup: '自定义浅色 (user/themes)',
      extThemesCustomDarkGroup: '自定义深色 (user/themes)',
      extThemesNoCustomDarkOpt: '（将 mode:"dark" 主题放入 user/themes 即可选用）',
      extThemesOpenDirBtn: '主题目录 ↗',
      extThemesOpenedDirBtn: '已打开 ✓',
      extThemesOpenDirTip:
        '打开 user/themes/ 目录（自动生成 _template.jsonc Vibe Coding 模板；放入 .json/.jsonc 及可选同名 .css 保存即热生效）'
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
      extThemesLabel: '拡張テーマスロット',
      extThemesDesc: '追加内蔵配色や user/themes/ サードパーティ高度サブテーマを選択（公式 /theme JSONC + 同名 .css ゼロ残留切替）',
      extThemesActiveBadge: '有効中：{name}',
      extThemesCountBadge: 'カスタム {n} 件',
      extThemesParseErrBadge: 'テーマ JSON 構文エラー（前版維持中）',
      extThemesLightTopOpt: '☀ ライト：上部定番（{name}）',
      extThemesDarkTopOpt: '🌙 ダーク：上部定番（{name}）',
      extThemesBuiltinLightGroup: '内蔵拡張ライト',
      extThemesClassicLightGroup: '上部定番ライト',
      extThemesClassicDarkGroup: '上部定番ダーク',
      extThemesCustomLightGroup: 'カスタムライト (user/themes)',
      extThemesCustomDarkGroup: 'カスタムダーク (user/themes)',
      extThemesNoCustomDarkOpt: '（user/themes に mode:"dark" を追加すると選択可）',
      extThemesOpenDirBtn: 'テーマフォルダ ↗',
      extThemesOpenedDirBtn: '開きました ✓',
      extThemesOpenDirTip: 'user/themes/ フォルダを開きます（_template.jsonc テンプレート自動生成・ホットリロード対応）'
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
    extThemesLabel: 'Extended Themes',
    extThemesDesc:
      'Select extra built-in palettes or user/themes/ community sub-themes (official /theme JSONC compatible + zero-residual <id>.css)',
    extThemesActiveBadge: 'Active: {name}',
    extThemesCountBadge: '{n} custom loaded',
    extThemesParseErrBadge: 'Theme JSON Error (keeping last valid)',
    extThemesLightTopOpt: '☀ Light: Top Bar ({name})',
    extThemesDarkTopOpt: '🌙 Dark: Top Bar ({name})',
    extThemesBuiltinLightGroup: 'Built-in Extended Light',
    extThemesClassicLightGroup: 'Top-Bar Classic Light',
    extThemesClassicDarkGroup: 'Top-Bar Classic Dark',
    extThemesCustomLightGroup: 'Custom Light (user/themes)',
    extThemesCustomDarkGroup: 'Custom Dark (user/themes)',
    extThemesNoCustomDarkOpt: '(Drop a mode:"dark" JSONC in user/themes to select)',
    extThemesOpenDirBtn: 'Themes Dir ↗',
    extThemesOpenedDirBtn: 'Opened ✓',
    extThemesOpenDirTip:
      'Open user/themes/ folder (seeds _template.jsonc for Vibe Coding; drop .json/.jsonc + optional <id>.css for <1s hot-reload)'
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

