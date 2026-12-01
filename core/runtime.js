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
      tokenAnalytics: true,
      googleFonts: true,
      composerWaxSeal: true,
      perfShield: true,
      perfShieldContain: false,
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
        native: '原版配色',
        absolutely: 'Absolutely！',
        morandi: '莫兰迪色',
        meadow: '草墨石砚',
        forestNight: '幽林深色',
        pureWhite: '素绢浅雾',
        vintageDeep: '敦煌古壁',
        warmDark: '暖纸深色',
        onyx: '深色'
      },
      extHeading: '本地扩展',
      tokenTab: 'Token 统计',
      claudePoolTitle: 'Claude 与 GPT-OSS 共享配额池',
      followSystemLabel: '跟随系统',
      followSystemLightPrefix: '浅色：',
      followSystemDarkPrefix: '深色：',
      followSystemPairSep: ' · ',
      followSystemNativeDesc: '原版浅色 · 原版深色',
      followSystemTooltip: '随操作系统自动切换浅色与深色预设（点击反极性预设将立即切换预览并退出跟随）',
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
      updateDismissBtn: '忽略此版本'
    },
    ja: {
      btnLabel: '日本語',
      tooltip: '日本語',
      rowLabel: '表示言語',
      enTooltip: 'Original English',
      themeTooltips: {
        native: '純正テーマ',
        absolutely: 'Absolutely!',
        morandi: 'モランディ',
        meadow: '草墨石硯',
        forestNight: 'フォレストダーク',
        pureWhite: 'ピュアホワイト',
        vintageDeep: 'ヴィンテージ',
        warmDark: '暖色ダーク',
        onyx: 'ダーク'
      },
      extHeading: 'ローカル拡張',
      tokenTab: 'Token 統計',
      claudePoolTitle: 'Claude と GPT-OSS の共有クォータプール',
      followSystemLabel: 'システムに合わせる',
      followSystemLightPrefix: 'ライト：',
      followSystemDarkPrefix: 'ダーク：',
      followSystemPairSep: ' · ',
      followSystemNativeDesc: '純正ライト · 純正ダーク',
      followSystemTooltip: 'OSの設定に合わせてライト／ダークを自動切替（反対極性のプリセットを選ぶと追従を解除して即時切替）',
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
      updateDismissBtn: 'この版をスキップ'
    }
  };
  const EN_UI_STRINGS = {
    rowLabel: 'Language',
    enTooltip: 'Original English',
    themeTooltips: {
      native: 'Original Theme',
      absolutely: 'Absolutely!',
      morandi: 'Morandi',
      meadow: 'Meadow Inkstone',
      forestNight: 'Forest Night',
      pureWhite: 'Pure White',
      vintageDeep: 'Vintage Deep',
      warmDark: 'Warm Dark',
      onyx: 'Dark'
    },
    extHeading: 'Local Extensions',
    tokenTab: 'Token Analytics',
    claudePoolTitle: 'Shared quota pool for Claude & GPT-OSS',
    followSystemLabel: 'Follow System',
    followSystemLightPrefix: 'Light: ',
    followSystemDarkPrefix: 'Dark: ',
    followSystemPairSep: ' · ',
    followSystemNativeDesc: 'Original Light · Original Dark',
    followSystemTooltip: 'Auto-switch light/dark presets with OS (clicking an opposite-polarity preset previews immediately and exits follow mode)',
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
    updateDismissBtn: 'Ignore Version'
  };

  if (
    !window.__ag_persist_preset_timer &&
    !(window.__ag_pending_persist_map && window.__ag_pending_persist_map.uiLang !== undefined)
  ) {
    if (!HAS_LOCALE_PACK) {
      window.__ag_runtime_ui_lang = 'en';
    } else if (window.__ag_host_ui_lang === 'en' || window.__ag_host_ui_lang === 'target') {
      window.__ag_runtime_ui_lang = window.__ag_host_ui_lang;
    } else {
      window.__ag_runtime_ui_lang = MODULES.i18n === false ? 'en' : 'target';
    }
  } else if (!HAS_LOCALE_PACK) {
    window.__ag_runtime_ui_lang = 'en';
  }

  function isUiEnglish() {
    return !HAS_LOCALE_PACK || window.__ag_runtime_ui_lang === 'en';
  }

  function getSelfUiStrings() {
    return isUiEnglish() ? EN_UI_STRINGS : LOCALE_META[INSTALLED_LOCALE] || LOCALE_META['zh-CN'];
  }

  if (ENABLED && document.documentElement) {
    document.documentElement.setAttribute('data-ag-lang', isUiEnglish() ? 'en' : INSTALLED_LOCALE);
  }

  const DEFAULT_EXCLUDE_I18N =
    'code, pre, kbd, samp, textarea, input, style, script, noscript, [contenteditable="true"], [data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, .monaco-editor, .monaco-diff-editor, .view-lines, .xterm, .code-line .line-content, .code-line .token, [class*="onyx-key"], .prose, .markdown, .group\\/file-title, [data-uri^="file:"], [data-uri^="vscode-"], a.inline-pill[href^="file:"], a.inline-pill[href^="vscode-"], [data-testid="conversation-row-sidebar"] a[href^="/c/"], [data-testid="conversation-row-sidebar"] span.truncate, [data-testid="conversation-row-history"] a[href^="/c/"], [data-testid="conversation-row-history"] span.truncate, [data-testid^="conversation-group-"], [data-testid^="conversation-project-"], [data-testid^="sidebar-agent-row-"] span.truncate, [data-testid="sidebar-agent-hover-card-title"], [data-testid="coordinator-hover-card-title"], [data-testid="coordinator-card-title"], [data-testid="coordinator-card-latest-line"], [data-testid="context-provider-hover-card-title"], [data-testid="ask-question-header-text"], [data-testid="ask-question-option-text"], [data-testid="doc-row-title"], [data-testid="conversation-navigator-turn"], [data-testid="side-question-followup-user"], [data-testid="comment-card-text"], [data-testid="automation-name"], [data-testid="automation-instructions-text"], [data-testid="step-plan-item"], [data-testid="live-transcript"], [data-testid="voice-transcript-summary-lead"], [data-testid="voice-transcript-summary-point"], [data-testid="project-header"] span.truncate, [data-testid^="credential-row-"] [data-testid="credential-scope-display"], [data-testid="credential-host-chips"], [data-testid="chat-credential-card-hosts"], [data-testid="chat-mention-chip"], [data-testid^="chat-mention-option-"], [data-testid="session-speaker-label"], [data-testid="session-ref-title"], .msg-body, #raw, [data-testid="swarm-raw"], #swarm-title, #ag-live-metrics-pill, .ag-live-metrics-pill, [data-ag-metrics-pill], #ag-live-metrics-tooltip, #ag-token-nav-section, #ag-token-analytics-panel, #ag-ta-tooltip, [data-ag-token-ui], [data-ag-lang-row="1"], [data-ag-sys-follow-row="1"], [data-ag-patch-update-row="1"], [data-ag-patch-update-drawer="1"], [data-ag-update-nav-dot="1"], [data-ag-no-i18n], [data-ag-plugin-ui], [data-ag-sb-ui], [data-ag-quota-ui], #ag-sb-recent-list-wrap, #ag-sb-kebab-menu, #ag-sb-kebab-submenu, #ag-sb-delete-backdrop';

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
          `html[data-ag-os="win32"][data-ag-os="win32"]:not([data-ag-disabled])[data-ag-preset="meadow"]:not([data-ag-theme-mode="dark"]), html[data-ag-os="win32"][data-ag-os="win32"]:not([data-ag-disabled])[data-ag-preset="meadow"]:not([data-ag-theme-mode="dark"]) body:not(.dark):not(.theme-dark), html[data-ag-os="win32"][data-ag-os="win32"]:not([data-ag-disabled])[data-ag-dark-preset="forest-night"]:not([data-ag-preset="native"])[data-ag-theme-mode="dark"], html[data-ag-os="win32"][data-ag-os="win32"]:not([data-ag-disabled])[data-ag-dark-preset="forest-night"]:not([data-ag-preset="native"])[data-ag-theme-mode="dark"] body, html[data-ag-os="win32"][data-ag-os="win32"]:not([data-ag-disabled])[data-ag-dark-preset="forest-night"]:not([data-ag-preset="native"]) body.dark, html[data-ag-os="win32"][data-ag-os="win32"]:not([data-ag-disabled])[data-ag-dark-preset="forest-night"]:not([data-ag-preset="native"]) body.theme-dark { ${winZeroInk} }`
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
      const defaultLightBg =
        curPreset === 'native'
          ? '#FAFAFA'
          : curPreset === 'meadow'
            ? '#E9EDE9'
            : curPreset === 'absolutely'
              ? '#F7F5F0'
              : curPreset === 'vintage-deep'
                ? '#E3D9C8'
                : curPreset === 'claude-desktop-purewhite'
                  ? '#EFECE5'
                  : '#E8E3D9';
      const defaultDarkBg =
        curPreset === 'native'
          ? '#18181A'
          : curDarkPreset === 'claude-warm'
            ? '#1B1A18'
            : curDarkPreset === 'forest-night'
              ? '#131614'
              : '#101417';
      const defaultLightFg =
        curPreset === 'native'
          ? '#0A0A0C'
          : curPreset === 'meadow'
            ? '#141614'
            : curPreset === 'absolutely' || curPreset === 'claude-desktop-purewhite'
              ? '#1F1E1D'
              : curPreset === 'vintage-deep'
                ? '#26221C'
                : '#24221F';
      const defaultDarkFg =
        curPreset === 'native'
          ? '#FAFAFA'
          : curDarkPreset === 'claude-warm'
            ? '#F3F0E4'
            : curDarkPreset === 'forest-night'
              ? '#EAEFEA'
              : '#E4E8E9';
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
      const cs = getComputedStyle(targetEl);
      let hex = parseColorToHex6(cs.backgroundColor);
      if (!hex) {
        hex = resolveCssColorToHex6('--background', targetEl, null);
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
      document.querySelectorAll('[data-ag-sys-follow-row="1"]').forEach((el) => el.remove());
      document.querySelectorAll('[data-ag-lang-row="1"]').forEach((el) => el.remove());
      document.querySelectorAll('[data-ag-patch-update-row="1"], [data-ag-patch-update-drawer="1"], [data-ag-update-nav-dot="1"]').forEach((el) => el.remove());
      window.__ag_on_update_status = null;
      window.__ag_cached_update_status = null;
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
    document.documentElement.removeAttribute('data-ag-preset');
    document.documentElement.removeAttribute('data-ag-dark-preset');
    document.documentElement.removeAttribute('data-ag-theme-mode');
    document.documentElement.removeAttribute('data-ag-page-type');
    document.documentElement.removeAttribute('data-ag-wax-seal');
    document.documentElement.removeAttribute('data-ag-perf-shield');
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
  // 1. 注入 Google Sans Flex 防脱靶保底样式表（兼容 settings.json font.family / hasEditor / Swarm 子帧）、更纱黑体与主题样式
  // ============================================================================
  const headTarget = document.head || document.getElementsByTagName('head')[0] || document.documentElement;

  const legacySwarmFont = document.getElementById('ag-swarm-google-fonts');
  if (legacySwarmFont) legacySwarmFont.remove();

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

  // 多层按需生命周期物理隔离（消除未激活深色/设置弹窗/统计面板/右键菜单对日常会话 Style Recalc 的全树扫描税）：
  // 1) #ag-font-faces（纯 @font-face 注册表，常驻永不 disabled，保护 Skia 字形纹理缓存）
  // 2) #ag-custom-fonts（全局共享排版 + 浅色预设 + 性能加速护盾，点「原版配色」时一键 disabled=true）
  // 3) #ag-custom-fonts-dark（PART III 独立黑夜模式 600 行规则，浅色模式下 disabled=true 零匹配开销）
  // 4) #ag-ui-widgets（常驻轻量核心挂件：自绘窗口控制按钮 + 底部实时指标胶囊）
  // 5) #ag-ui-widgets-settings（设置弹窗专属：七段式胶囊 + 更新抽屉 + Token 统计面板，仅在 [role="dialog"] 打开期间激活，微任务级零闪烁）
  // 6) #ag-ui-widgets-ctxmenu（自绘右键菜单卡片，仅在右键菜单打开期间激活）
  const THEME_RULES_SPLIT_MARKER = '/* __AG_THEME_RULES_START__ */';
  const DARK_RULES_SPLIT_MARKER = '/* __AG_DARK_RULES_START__ */';
  const WIDGETS_CSS_SPLIT_MARKER = '/* __AG_WIDGETS_CSS_START__ */';
  const CORE_WIDGETS_SPLIT_MARKER = '/* __AG_CORE_WIDGETS_CSS_START__ */';
  const TA_CSS_START_MARKER = '/* __AG_TOKEN_ANALYTICS_CSS_START__ */';
  const TA_CSS_END_MARKER = '/* __AG_TOKEN_ANALYTICS_CSS_END__ */';
  const CM_CSS_START_MARKER = '/* __AG_CONTEXT_MENU_CSS_START__ */';
  const CM_CSS_END_MARKER = '/* __AG_CONTEXT_MENU_CSS_END__ */';

  const rulesSplitIdx = CSS_TEXT.indexOf(THEME_RULES_SPLIT_MARKER);
  const widgetsSplitIdx = CSS_TEXT.indexOf(WIDGETS_CSS_SPLIT_MARKER);
  const FONT_FACES_ONLY_CSS = rulesSplitIdx >= 0 ? CSS_TEXT.slice(0, rulesSplitIdx) : '';
  const FULL_THEME_CSS =
    rulesSplitIdx >= 0
      ? widgetsSplitIdx >= 0
        ? CSS_TEXT.slice(rulesSplitIdx, widgetsSplitIdx)
        : CSS_TEXT.slice(rulesSplitIdx)
      : widgetsSplitIdx >= 0
        ? CSS_TEXT.slice(0, widgetsSplitIdx)
        : CSS_TEXT;
  const darkSplitIdx = FULL_THEME_CSS.indexOf(DARK_RULES_SPLIT_MARKER);
  const THEME_ONLY_CSS = darkSplitIdx >= 0 ? FULL_THEME_CSS.slice(0, darkSplitIdx) : FULL_THEME_CSS;
  const THEME_DARK_ONLY_CSS = darkSplitIdx >= 0 ? FULL_THEME_CSS.slice(darkSplitIdx) : '';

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
    SETTINGS_OPEN_MODAL_SEL +
    ', #ag-token-analytics-panel:not([hidden])';
  const initialIsNative =
    document.documentElement.getAttribute('data-ag-preset') === 'native' ||
    String(boot.preset || '').trim().toLowerCase() === 'native';
  const style = mountOrUpdateStyleTag('ag-custom-fonts', THEME_ONLY_CSS, initialIsNative);
  const initialIsDark =
    !initialIsNative &&
    (document.documentElement.getAttribute('data-ag-theme-mode') === 'dark' ||
      document.documentElement.classList.contains('dark') ||
      Boolean(document.body && (document.body.classList.contains('dark') || document.body.classList.contains('theme-dark'))));
  mountOrUpdateStyleTag('ag-custom-fonts-dark', THEME_DARK_ONLY_CSS, !initialIsDark);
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
  if (document.hidden) {
    document.documentElement.setAttribute('data-ag-window-hidden', '1');
  } else {
    document.documentElement.removeAttribute('data-ag-window-hidden');
  }
  const detectedOs = DETECTED_OS;
  document.documentElement.setAttribute('data-ag-os', detectedOs);
  applyThemeVars(THEME_VARS, DARK_THEME_VARS);

  // 分支对话抽屉（aux-pane-split）滑出过渡帧标记守护：用纯 JS 布尔标志（零 DOM 属性变更失效）冻结底栏胶囊搬移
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
      if (!ev || !isSplitAnimProp(ev.propertyName)) {
        return;
      }
      if (!isAuxSplitEl(ev.target)) return;
      window.__ag_is_pane_animating = true;
      if (paneAnimClearTimer) clearTimeout(paneAnimClearTimer);
      paneAnimClearTimer = setTimeout(clearPaneAnimating, 280);
    };
    const onSplitTransitionEnd = (ev) => {
      if (!ev || !isSplitAnimProp(ev.propertyName)) {
        return;
      }
      if (!isAuxSplitEl(ev.target)) return;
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

  function syncThemeStyleSheetEnabled(isNative, isDarkModeOverride = undefined) {
    const off = !!isNative;
    const isDarkNow =
      typeof isDarkModeOverride === 'boolean'
        ? isDarkModeOverride
        : document.documentElement.getAttribute('data-ag-theme-mode') === 'dark' ||
          document.documentElement.classList.contains('dark') ||
          Boolean(document.body && (document.body.classList.contains('dark') || document.body.classList.contains('theme-dark')));
    for (const id of ['ag-custom-fonts', 'ag-user-theme-vars', 'antigravity-user-custom-style']) {
      setStyleSheetDisabledState(document.getElementById(id), off);
    }
    setStyleSheetDisabledState(document.getElementById('ag-custom-fonts-dark'), off || !isDarkNow);
    // 始终保持 Google Sans Flex 字体定义常驻，切勿翻转 @font-face 样式表的 disabled 状态以防清空 Skia 字形纹理缓存
    const gsfFallback = document.getElementById('ag-google-sans-flex-fonts');
    if (gsfFallback && gsfFallback.disabled) {
      gsfFallback.disabled = false;
    }
    if (off) {
      document.documentElement.setAttribute('data-ag-wax-seal', 'off');
      document.documentElement.removeAttribute('data-ag-custom-font-size');
    } else {
      document.documentElement.setAttribute('data-ag-wax-seal', MODULES.composerWaxSeal === false ? 'off' : 'on');
      if (THEME_VARS && THEME_VARS['--ag-chat-font-size']) {
        document.documentElement.setAttribute('data-ag-custom-font-size', 'true');
      }
    }
  }

  const MANAGED_TAIL_STYLE_IDS = [
    'ag-custom-fonts',
    'ag-custom-fonts-dark',
    'ag-ui-widgets',
    'ag-ui-widgets-settings',
    'ag-ui-widgets-ctxmenu',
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
        if (!MANAGED_STYLE_ID_SET.has(sib.id) && (sib.tagName === 'LINK' || sib.tagName === 'STYLE')) {
          needsMove = true;
          break;
        }
      }
    }
    if (needsMove) {
      const settingsWasDisabled = document.getElementById('ag-ui-widgets-settings')?.disabled ?? true;
      const ctxWasDisabled = document.getElementById('ag-ui-widgets-ctxmenu')?.disabled ?? true;
      // 注意：切勿移动常驻的 #ag-font-faces，防止重建 CSSFontFace 实例
      for (const id of MANAGED_TAIL_STYLE_IDS) {
        const el = document.getElementById(id);
        if (el) h.appendChild(el);
      }
      // 节点移动会触发 Chromium 重建 CSSStyleSheet 实例并重置 disabled=false，立即回锁各分表状态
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
    const isMac = detectedOs === 'darwin';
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

    // Windows / Linux 无 NSMenu 加速器竞态，且 macOS 原生菜单未绑定小键盘与 '_'：零延迟即时执行，确保长按连发 (e.repeat) 丝滑不吞键
    if (!isMac || String(e.code || '').startsWith('Numpad') || k === '_') {
      runZoomAction();
      return;
    }

    // macOS 保留 60ms NSMenu 防双倍缩放观察窗口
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
  // 3. 专属色彩预设状态联动（支持 user/config.json 热重载切换）与防白屏崩溃保护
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

  const ALL_CUSTOM_PRESET_NAMES = new Set(Object.values(PRESETS));
  const CUSTOM_DARK_PRESET_NAMES = new Set([DARK_PRESETS.CLAUDE_WARM, DARK_PRESETS.FOREST_NIGHT]);
  window.__ag_custom_light_preset_set = ALL_CUSTOM_PRESET_NAMES;
  window.__ag_custom_dark_preset_set = CUSTOM_DARK_PRESET_NAMES;

  function isKnownDarkPreset(val) {
    return (
      val === DARK_PRESETS.CLAUDE_WARM ||
      val === DARK_PRESETS.ONYX ||
      val === DARK_PRESETS.FOREST_NIGHT
    );
  }

  function resolveNormalizedLightPreset(rawVal) {
    const s = String(rawVal || '').trim().toLowerCase();
    if (s === PRESETS.NATIVE || s === 'stock' || s === 'original' || s === '原版配色') {
      return PRESETS.NATIVE;
    }
    if (s === PRESETS.ABSOLUTELY || s === 'claude-orange' || s === 'absolutely!' || s === 'absolutely！') {
      return PRESETS.ABSOLUTELY;
    }
    if (
      s === PRESETS.MEADOW ||
      s === 'qoder' ||
      s === 'qoder-light' ||
      s === 'grass-green' ||
      s === '草墨石砚' ||
      s === '清野草绿'
    ) {
      return PRESETS.MEADOW;
    }
    if (s === PRESETS.CLAUDE_PUREWHITE || s === PRESETS.LEGACY_OFFICIAL || s === 'claudedesktop 净白') {
      return PRESETS.CLAUDE_PUREWHITE;
    }
    if (s === PRESETS.VINTAGE_DEEP || s === PRESETS.LEGACY_CHUANBAN || s === '复古深色') {
      return PRESETS.VINTAGE_DEEP;
    }
    return PRESETS.MORANDI;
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

  // 当用户在 user/config.json 中修改了 preset / darkPreset 时，同步刷新 localStorage 中的预设标记（跳过处于防抖待提交窗口内的页面防回滚）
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
  const effectiveBootDarkPreset =
    IS_SWARM_PLUGIN_FRAME && isKnownDarkPreset(window.__ag_host_dark_preset)
      ? window.__ag_host_dark_preset
      : resolveNormalizedDarkPreset(DEFAULT_DARK_PRESET);
  if (!hasPendingDarkPersist && effectiveBootDarkPreset && window.__ag_last_boot_dark_preset !== effectiveBootDarkPreset) {
    window.__ag_last_boot_dark_preset = effectiveBootDarkPreset;
    window.__ag_runtime_dark_preset = effectiveBootDarkPreset;
    try {
      Storage.prototype.setItem.call(localStorage, 'theme-dark-flavor', effectiveBootDarkPreset);
    } catch (e) {}
  }

  function resolveNormalizedDarkPreset(rawVal) {
    const s = String(rawVal || '').trim().toLowerCase();
    if (
      s === DARK_PRESETS.CLAUDE_WARM ||
      s === 'warm-paper-night' ||
      s === 'claude-night' ||
      s === '暖炭'
    ) {
      return DARK_PRESETS.CLAUDE_WARM;
    }
    if (
      s === DARK_PRESETS.FOREST_NIGHT ||
      s === 'qoder-dark' ||
      s === 'forest-dark' ||
      s === '幽林深色'
    ) {
      return DARK_PRESETS.FOREST_NIGHT;
    }
    return DARK_PRESETS.ONYX;
  }

  let lastSyncedHostMode = null;
  const darkColorSchemeMql =
    typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;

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
      syncThemeStyleSheetEnabled(targetPreset === PRESETS.NATIVE);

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
        // 优先级：1) daemon 从宿主 page 实时同步的 __ag_host_theme_mode（解决系统跟随/隐藏预加载/陈旧内联样式不同步）；
        // 2) ~/.gemini/config/config.json 的显式 dark/light；3) 宿主内联 --background 亮度；4) Swarm data-theme="dark"；5) systemPrefersDark（不采信 Swarm 初始默认 data-theme="light"）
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
        // 当 Swarm 看板在莫兰迪/自定义主题下首次挂载时，宿主会将父窗口补丁配色快照写入 iframe 的 html.style inline 变量；
        // 切回「原版配色 (native)」后若不清理这些被补丁污染的 inline 变量，Swarm 会卡死在莫兰迪底色无法回归原版。
        // 同样，在「原版配色 (native)」下开启「跟随系统」发生浅↔深切换时，若宿主未重推 theme-change 变量，
        // 需按目标极性写入或清理 nativeDarkVars，避免浅→深卡死纯白 (#fafafa) 或深→浅卡死纯黑 (#131313)（F-W603-1）。
        if (htmlEl && targetPreset === PRESETS.NATIVE) {
          const curInlineBg = (htmlEl.style.getPropertyValue('--background') || '').trim().toUpperCase();
          const curInlineFont = (htmlEl.style.getPropertyValue('--editor-font-family') || '').trim();
          const PATCH_SWARM_BGS = new Set([
            '#F4F1EA',
            '#FCFCFB',
            '#FAFBF9',
            '#E9EDE9',
            '#EFE8DC',
            '#F8F6F1',
            '#F3EAD8',
            '#F8F7F4',
            '#15191C',
            '#181B18',
            '#131614',
            '#242320',
            '#21201D',
            '#1B1A18'
          ]);
          const hasPatchInlineVars = PATCH_SWARM_BGS.has(curInlineBg) || /Anthropic Mono/i.test(curInlineFont);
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
      syncThemeStyleSheetEnabled(targetPreset === 'native', isDark);
      window.__ag_resolved_theme_mode = targetMode;
      dedupFallbackGoogleFontsLink();
      if (IS_SWARM_PLUGIN_FRAME && document.documentElement) {
        // 唤醒 swarm_app.js 监听 html[style] 的原生 MutationObserver，使沙盒纪要员 srcdoc iframe 同步接收最新预设变量（P1-6）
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
        // 二次收敛同步（Issue #42）：等待 CSS 颜色过渡与宿主异步 setTitleBarOverlay 调用落定后二次校准覆写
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
          key === 'theme-color-flavor'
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
        if (
          document.documentElement &&
          document.documentElement.getAttribute('data-ag-preset') !== 'native' &&
          (document.documentElement.getAttribute('data-ag-theme-mode') === 'dark' ||
            document.documentElement.classList.contains('dark') ||
            Boolean(document.body && (document.body.classList.contains('dark') || document.body.classList.contains('theme-dark'))))
        ) {
          setStyleSheetDisabledState(document.getElementById('ag-custom-fonts-dark'), false);
        }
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

    function setRuntimeUiLang(nextUiLang, persist = true) {
      const normalized = !HAS_LOCALE_PACK || String(nextUiLang || '').trim().toLowerCase() === 'en' ? 'en' : 'target';
      const prev = isUiEnglish() ? 'en' : 'target';
      window.__ag_runtime_ui_lang = normalized;
      window.__ag_host_ui_lang = normalized;
      if (document.documentElement) {
        document.documentElement.setAttribute('data-ag-lang', isUiEnglish() ? 'en' : INSTALLED_LOCALE);
      }
      hideThemeBtnTooltip(false);
      if (prev !== normalized && typeof window.__ag_apply_i18n_dom_state === 'function') {
        window.__ag_apply_i18n_dom_state();
      }
      refreshSelfOwnedUiLang();
      if (persist) {
        schedulePresetPersist('uiLang', normalized);
      }
    }
    window.__ag_set_ui_lang_fn = setRuntimeUiLang;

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
          aria === '純正テーマ'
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

    function formatFollowSystemDesc(uiStr, currentPreset, currentDarkPreset) {
      if (currentPreset === PRESETS.NATIVE) {
        return uiStr.followSystemNativeDesc;
      }
      let lightName = uiStr.themeTooltips.morandi;
      if (currentPreset === PRESETS.ABSOLUTELY) {
        lightName = uiStr.themeTooltips.absolutely;
      } else if (currentPreset === PRESETS.MEADOW) {
        lightName = uiStr.themeTooltips.meadow;
      } else if (currentPreset === PRESETS.CLAUDE_PUREWHITE) {
        lightName = uiStr.themeTooltips.pureWhite;
      } else if (currentPreset === PRESETS.VINTAGE_DEEP) {
        lightName = uiStr.themeTooltips.vintageDeep;
      }
      const darkName =
        currentDarkPreset === DARK_PRESETS.CLAUDE_WARM
          ? uiStr.themeTooltips.warmDark
          : currentDarkPreset === DARK_PRESETS.FOREST_NIGHT
            ? uiStr.themeTooltips.forestNight
            : uiStr.themeTooltips.onyx;
      return `${uiStr.followSystemLightPrefix}${lightName}${uiStr.followSystemPairSep}${uiStr.followSystemDarkPrefix}${darkName}`;
    }

    function syncAppearanceWarmNightToggle() {
      const currentPreset = document.documentElement.getAttribute('data-ag-preset') || PRESETS.MORANDI;
      const currentDarkPreset = document.documentElement.getAttribute('data-ag-dark-preset') || DEFAULT_DARK_PRESET;
      const isNativePreset = currentPreset === PRESETS.NATIVE;
      const isWarmNight = currentDarkPreset === DARK_PRESETS.CLAUDE_WARM;
      const isForestNight = currentDarkPreset === DARK_PRESETS.FOREST_NIGHT;
      const isDarkNow = isCurrentThemeModeDark();

      // 单一真值源：7 选 1 互斥穷举，从根源上消除双高亮或全灭
      let activeSlot = PRESETS.MORANDI;
      if (isNativePreset) {
        activeSlot = PRESETS.NATIVE;
      } else if (isDarkNow) {
        activeSlot = isWarmNight
          ? DARK_PRESETS.CLAUDE_WARM
          : isForestNight
            ? DARK_PRESETS.FOREST_NIGHT
            : DARK_PRESETS.ONYX;
      } else {
        activeSlot =
          currentPreset === PRESETS.ABSOLUTELY
            ? PRESETS.ABSOLUTELY
            : currentPreset === PRESETS.MEADOW
              ? PRESETS.MEADOW
              : PRESETS.MORANDI;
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
      const langRows = document.querySelectorAll('[data-ag-lang-row="1"]');
      for (let i = 0; i < langRows.length; i++) {
        const row = langRows[i];
        const lbl = row.querySelector('[data-ag-lang-row-label="1"]');
        if (lbl && lbl.textContent !== wantRowLabel) {
          lbl.textContent = wantRowLabel;
        }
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

      if (typeof syncAllAppearanceUpdateUi === 'function') {
        syncAllAppearanceUpdateUi();
      }
    }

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

    window.__ag_handle_custom_theme_btn_click = (ev, group, kind) => {
      if (ev) {
        ev.preventDefault();
        ev.stopPropagation();
      }
      hideThemeBtnTooltip();
      if (!group) return;
      const sysBtn = group.querySelector('button[data-ag-native-theme-slot="system"]');
      const isFollowSystem = isThemeBtnPressed(sysBtn);
      const isDarkNow = isCurrentThemeModeDark();

      if (kind === PRESETS.MORANDI || kind === PRESETS.MEADOW) {
        setRuntimeLightPreset(kind, true);
        const liveLightBtn = group.querySelector('button[data-ag-native-theme-slot="light"]');
        const sunPressed = isThemeBtnPressed(liveLightBtn);
        if (liveLightBtn && !sunPressed && !(isFollowSystem && !isDarkNow)) {
          window.__ag_internal_sun_click = true;
          try {
            liveLightBtn.click();
          } finally {
            window.__ag_internal_sun_click = false;
          }
        }
      } else if (kind === DARK_PRESETS.CLAUDE_WARM || kind === DARK_PRESETS.FOREST_NIGHT) {
        if (document.documentElement.getAttribute('data-ag-preset') === PRESETS.NATIVE) {
          setRuntimeLightPreset(window.__ag_last_non_native_light || PRESETS.MORANDI, true);
        }
        setRuntimeDarkPreset(kind, true);
        const liveDarkBtn = group.querySelector('button[data-ag-native-theme-slot="dark"]');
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

      // 外观卡片独立「跟随系统 / Follow System」开关行（挂载在 .agy-card 末尾，复用预设记忆，不新增 config 字段）
      const themeRow = group.closest ? group.closest('.agy-card > div') : null;
      const card = themeRow ? themeRow.parentElement : null;
      if (card && !card.querySelector('[data-ag-sys-follow-row="1"]')) {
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
        const sysFollowAnchor = card.querySelector(
          '[data-ag-lang-row="1"], [data-ag-patch-update-row="1"], [data-ag-patch-update-drawer="1"]'
        );
        if (sysFollowAnchor && sysFollowAnchor.parentElement === card) {
          card.insertBefore(sysFollowRow, sysFollowAnchor);
        } else {
          card.appendChild(sysFollowRow);
        }
      }

      // 外观卡片独立「界面语言 / Language」二元切换行（严格限定挂载在 .agy-card 内，零侵入 React 子节点顺序；预留 installedLocale 映射）
      if (HAS_LOCALE_PACK) {
        if (card && !card.querySelector('[data-ag-lang-row="1"]')) {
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
          const langAnchor = card.querySelector('[data-ag-patch-update-row="1"], [data-ag-patch-update-drawer="1"]');
          if (langAnchor && langAnchor.parentElement === card) {
            card.insertBefore(langRow, langAnchor);
          } else {
            card.appendChild(langRow);
          }
        }
      }

      syncAppearanceUpdateRowOnCard(card, themeRow);
      syncSettingsAppearanceUpdateDot();
      return true;
    }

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

    function syncSettingsAppearanceUpdateDot() {
      if (IS_SWARM_PLUGIN_FRAME) return;
      const modal = document.querySelector(SETTINGS_OPEN_MODAL_SEL);
      if (!modal) return;
      const showDot = Boolean(
        MODULES.updateCheck !== false &&
          currentUpdateStatus &&
          currentUpdateStatus.enabled !== false &&
          currentUpdateStatus.updateAvailable &&
          !currentUpdateStatus.dismissed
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
      if (!shouldShow) {
        if (row) row.remove();
        if (drawer) drawer.remove();
        return;
      }

      const st = currentUpdateStatus;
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
        minNode: st.minNodeVersion || '',
        hostVer: st.hostAppVersion || '',
        dis: Boolean(st.dismissed),
        chk: Boolean(st.checking),
        upg: Boolean(st.upgrading),
        err: st.upgradeError || '',
        cat: st.checkedAt || '',
        bytes: st.bundleBytes || 0,
        clLen: Array.isArray(st.changelog) ? st.changelog.length : 0,
        open: Boolean(updateChangelogOpen),
        copied: Boolean(updateCopyDone)
      });

      if (!row) {
        row = document.createElement('div');
        row.setAttribute('data-ag-patch-update-row', '1');
        card.appendChild(row);
      }
      if (!drawer) {
        drawer = document.createElement('div');
        drawer.setAttribute('data-ag-patch-update-drawer', '1');
        card.insertBefore(drawer, row.nextSibling);
      } else if (drawer.parentElement !== card || row.nextSibling !== drawer) {
        card.insertBefore(drawer, row.nextSibling);
      }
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
        recheckBtn.disabled = Boolean(st.checking || st.upgrading);
        recheckBtn.textContent = st.checking ? uiStr.updateCheckingBtn : uiStr.updateCheckBtn;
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
            desc.textContent = tpl
              .replace('{lat}', latVer)
              .replace('{min}', st.minAntigravityVersion || '2.34.0')
              .replace('{cur}', st.hostAppVersion || '');
          } else {
            desc.textContent = uiStr.updateIncompatNodeDesc
              .replace('{lat}', latVer)
              .replace('{min}', st.minNodeVersion || '22.0.0');
          }
        } else {
          desc.textContent = checkedTime ? `${uiStr.updateCheckedPrefix}${checkedTime}` : uiStr.updateNotChecked;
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

        const checkBtn = document.createElement('button');
        checkBtn.type = 'button';
        checkBtn.className = 'ag-patch-update-btn';
        checkBtn.disabled = Boolean(st.checking);
        checkBtn.textContent = st.checking ? uiStr.updateCheckingBtn : uiStr.updateCheckBtn;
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
          syncAppearanceUpdateRowOnCard(card, themeRow);
        }
      }
    }

    function ensureAppearanceWarmNightToggle(root, forceRemount = false) {
      if (!document.body) return;
      const scope = root && root.nodeType === 1 ? root : document;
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
        '[data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, .prose, .markdown, pre, code, .monaco-editor, .monaco-diff-editor, .view-lines, .code-line, .xterm, #ag-live-metrics-pill, .ag-live-metrics-pill, [data-ag-metrics-pill], [data-ag-lang-row="1"], [data-ag-sys-follow-row="1"], [data-ag-patch-update-row="1"], [data-ag-patch-update-drawer="1"], [data-ag-update-nav-dot="1"], [data-testid="conversation-list-sidebar"], [data-testid="conversation-row-sidebar"], [data-testid="conversation-row-history"], [data-testid^="sidebar-agent-row-"]';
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
          if (targetEl && targetEl.closest && targetEl.closest(APPEARANCE_SKIP_SELECTOR)) continue;
          if (!shouldScan && m.addedNodes.length > 0) {
            for (let j = 0; j < m.addedNodes.length; j++) {
              const n = m.addedNodes[j];
              if (!n || n.nodeType !== 1) continue;
              if (n.matches && n.matches(APPEARANCE_SKIP_SELECTOR)) continue;
              shouldScan = true;
              break;
            }
          }
          if (!sawRemoved && m.removedNodes.length > 0) {
            for (let k = 0; k < m.removedNodes.length; k++) {
              const rn = m.removedNodes[k];
              if (rn && rn.nodeType === 1) {
                sawRemoved = true;
                break;
              }
            }
          }
        }
        if (typeof window.__ag_set_settings_style_active === 'function') {
          if (shouldScan && document.querySelector(SETTINGS_SURFACE_SEL)) {
            window.__ag_set_settings_style_active(true);
          } else if (sawRemoved && !document.querySelector(SETTINGS_SURFACE_SEL)) {
            window.__ag_set_settings_style_active(false);
          }
        }
        if (shouldScan) {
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
  const MIDDLE_ENTER_BOTTOM_PX = 165;
  const MIDDLE_EXIT_BOTTOM_PX = 180;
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
    window.__ag_trigger_route_check_fn = null;
    window.__ag_flush_deferred_pill_after_pane_anim = null;
    window.__ag_sync_page_type_immediate_fn = null;
    window.__ag_sync_visibility_fn = null;
  });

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
      if (tt) tt.removeAttribute('data-visible');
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

  function computeNeededPillWidth(pill) {
    if (!pill || pill.style.display === 'none') return 0;
    if (typeof pill.__ag_cached_needed_w === 'number' && pill.__ag_cached_needed_w > 0) {
      return pill.__ag_cached_needed_w;
    }
    const textEl = getPillTextEl(pill);
    const textScrollW = textEl ? textEl.scrollWidth || 0 : 0;
    const needed = textScrollW > 0 ? Math.ceil(textScrollW + 12) : 0;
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
          let rgw = 0;
          if (curRight) {
            rgw = state.cachedBorderW.get(curRight) || curRight.offsetWidth || 0;
          }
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
    if (rightGroup) observeOnce(rightGroup);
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
    const map = isWeakMapInstance(window.__ag_pill_tooltip_map) ? window.__ag_pill_tooltip_map : pillTooltipMap;
    const ttHtml = map.get(pill);
    if (!ttHtml) return;
    const tt = ensureMetricsTooltip();
    if (!tt) return;
    if (tt.innerHTML !== ttHtml) {
      tt.innerHTML = ttHtml;
    }
    window.__ag_active_tooltip_pill = pill;
    const r = pill.getBoundingClientRect();
    const ttWidth = Math.min(450, Math.max(370, tt.offsetWidth || 400));
    const left = Math.max(12, Math.min(r.left, window.innerWidth - ttWidth - 16));
    const bottomPx = Math.min(window.innerHeight - r.top + 8, window.innerHeight - (tt.offsetHeight || 220) - 12);
    tt.style.left = left + 'px';
    tt.style.bottom = Math.max(8, bottomPx) + 'px';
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
      const tt = document.getElementById('ag-live-metrics-tooltip');
      if (tt && tt.querySelector && tt.querySelector('.ag-tt-copy-btn')) {
        scheduleMetricsTooltipHide(160);
      } else {
        hideMetricsTooltipIfOwner(pill);
      }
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
    let isNewPill = false;
    if (!pill) {
      isNewPill = true;
      pill = createPillElement();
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

    const isMountedHere =
      pill.parentElement === leftGroup || (bottomRow.parentElement && pill.parentElement === bottomRow.parentElement);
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
        leftGroup.appendChild(pill);
      }
      return pill;
    }
    const leftW = measureNaturalLeftWidth(leftGroup, rowState ? rowState.cachedBorderW : null);
    const rightW = rightGroup
      ? (rowState && rowState.cachedBorderW.get(rightGroup)) || rightGroup.offsetWidth || 0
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
    const availMiddleW = rowW - leftW - rightW - 8;
    const enterBottomPx = Math.max(MIDDLE_ENTER_BOTTOM_PX, neededPillW);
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
      if (pill.parentElement !== leftGroup) {
        leftGroup.appendChild(pill);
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
    if (wasHidden || textChanged) {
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
    if (wasHidden || textChanged) {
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
    if (!MODULES.metrics) {
      document.querySelectorAll('#ag-live-metrics-pill, .ag-live-metrics-pill, [data-ag-metrics-pill]').forEach((el) => {
        el.style.display = 'none';
      });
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

  window.__ag_render_metrics = function (payload) {
    try {
      if (IS_SWARM_PLUGIN_FRAME || !MODULES.metrics || !payload || typeof payload !== 'object') return;
      const cid = String(payload.cascadeId || '').trim().toLowerCase();
      if (!CASCADE_UUID_RE.test(cid)) return;
      metricsById[cid] = payload;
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
        if (!pill) {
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

      if (!MODULES.metrics) {
        document.querySelectorAll('#ag-live-metrics-pill, .ag-live-metrics-pill, [data-ag-metrics-pill]').forEach((el) => {
          if (el.style.display !== 'none') el.style.display = 'none';
        });
        hideMetricsTooltipIfOwner(null);
        return true;
      }

      for (let i = 0; i < boxes.length; i++) {
        const box = boxes[i];
        const pill = ensureMetricsPillForBox(box, false, false);
        if (pill) {
          syncPillForResolvedCascade(box, pill, paneCids[i]);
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
    if (t.closest('[data-tab-id], [data-side-panel-strip]')) {
      scheduleRouteCheck();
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
    '[data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, .prose, .markdown, pre, code, .monaco-editor, .monaco-diff-editor, .view-lines, .code-line, .xterm, #ag-live-metrics-pill, .ag-live-metrics-pill, [data-ag-metrics-pill], #ag-live-metrics-tooltip, [data-testid="conversation-list-sidebar"]';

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
          if (t && t.nodeType === 1 && t.closest && t.closest(METRICS_DOM_SKIP_SEL)) continue;
          const added = m.addedNodes;
          for (let j = 0; j < added.length; j++) {
            const hit = isMetricsRelevantNode(added[j], rawId, watchDescendantSel);
            if (hit > 0) {
              shouldSync = true;
              break;
            }
          }
          const removed = m.removedNodes;
          for (let k = 0; k < removed.length; k++) {
            const hit = isMetricsRelevantNode(removed[k], rawId, watchDescendantSel);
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

  function dictLookupCore(s) {
    const exact = DICT[s];
    if (typeof exact === 'string') return exact;
    if (SWARM_FRAME_ONLY_DICT) {
      const swarmHit = SWARM_FRAME_ONLY_DICT[s];
      if (typeof swarmHit === 'string') return swarmHit;
    }
    const sNorm = s.indexOf('\u2019') !== -1 || s.indexOf('\u2018') !== -1 ? s.replace(RE_CURLY_APOS, "'") : s;
    if (sNorm !== s) {
      const exactNorm = DICT[sNorm];
      if (typeof exactNorm === 'string') return exactNorm;
      if (SWARM_FRAME_ONLY_DICT) {
        const swarmNorm = SWARM_FRAME_ONLY_DICT[sNorm];
        if (typeof swarmNorm === 'string') return swarmNorm;
      }
    }
    const aposAlias = DICT_APOS.get(sNorm);
    if (typeof aposAlias === 'string') return aposAlias;
    const c0 = sNorm.charCodeAt(0);
    if (c0 < 65 || c0 > 90) return undefined;
    return DICT_CI.get(sNorm.toLowerCase());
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
      'code, pre, kbd, samp, style, script, noscript, [data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, .monaco-editor, .monaco-diff-editor, .view-lines, .xterm, .code-line .line-content, .code-line .token, [data-uri^="file:"], [data-uri^="vscode-"], a.inline-pill[href^="file:"], a.inline-pill[href^="vscode-"], [data-testid="side-question-followup-user"], [data-testid="comment-card-text"], [data-testid="automation-name"], [data-testid="automation-instructions-text"], [data-testid="step-plan-item"], [data-testid="live-transcript"], [data-testid="voice-transcript-summary-lead"], [data-testid="voice-transcript-summary-point"], [data-testid="project-header"] span.truncate, [data-testid^="credential-row-"] [data-testid="credential-scope-display"], [data-testid="credential-host-chips"], [data-testid="chat-credential-card-hosts"], [data-testid="chat-mention-chip"], [data-testid^="chat-mention-option-"], [data-testid="session-speaker-label"], [data-testid="session-ref-title"], #ag-live-metrics-pill, .ag-live-metrics-pill, [data-ag-metrics-pill], #ag-live-metrics-tooltip, #ag-token-nav-section, #ag-token-analytics-panel, #ag-ta-tooltip, [data-ag-token-ui], [data-ag-lang-row="1"], [data-ag-sys-follow-row="1"], [data-ag-patch-update-row="1"], [data-ag-patch-update-drawer="1"], [data-ag-update-nav-dot="1"], [data-ag-no-i18n], [data-ag-plugin-ui], [data-ag-sb-ui], [data-ag-quota-ui], #ag-sb-recent-list-wrap, #ag-sb-kebab-menu, #ag-sb-kebab-submenu, #ag-sb-delete-backdrop, .msg-body, #raw, [data-testid="swarm-raw"], #swarm-title';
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
    const UNIT_MAP_SHORT = { s: '秒', m: '分钟', h: '小时', d: '天', w: '周', mo: '个月', y: '年', yr: '年' };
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
    const RE_WINDOW_LIMIT_COMBINED = /^(\d+)\s*([smhd])\s+limit,\s*resets in\s+(.+)$/i;
    const RE_WINDOW_LIMIT = /^(\d+)\s*([smhd])\s+limit$/i;
    const RE_NAMED_LIMIT_RESETS = /^(Weekly|Daily|Monthly)\s+limit,\s*resets in\s+(.+)$/i;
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
      'SVG'
    ]);

    function isExcludedElement(el, batchSafeSet) {
      if (!el || el.nodeType !== 1) return true;
      if (FAST_EXCL_TAGS.has(el.tagName)) return true;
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
    function isMenuScopedShortWordAllowed(word, el) {
      const core = String(word || '')
        .replace(/(?:\.{1,3}|\u2026|[:\uFF1A])+$/, '')
        .trim()
        .toLowerCase();
      if (!MENU_SCOPED_SHORT_WORDS.has(core)) return true;
      if (Array.isArray(boot.i18nOverrideKeys)) {
        for (let i = 0; i < boot.i18nOverrideKeys.length; i++) {
          if (String(boot.i18nOverrideKeys[i] || '').trim().toLowerCase() === core) return true;
        }
      }
      if (IS_SWARM_PLUGIN_FRAME) return true;
      if (!el || !el.closest) return false;
      return Boolean(
        el.closest(
          'button, [role="button"], [role="menu"], [role="menuitem"], [role="menubar"], [role="toolbar"], [data-testid^="app-logo-menu"], [data-testid^="title-menu-bar"], .segmented, header, nav'
        )
      );
    }

    function computeTextTranslation(raw, contextEl, textNode = null) {
      if (!raw) return null;
      const trimmed = raw.trim();
      if (!trimmed) return null;
      if (isUserEntityBreadcrumbText(contextEl)) return null;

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
          return replacement;
        }
        return raw.replace(trimmed, () => replacement);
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
      } else if (firstUpper === 'W' || firstUpper === 'M') {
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
            if (permZh) {
              const subjZh =
                subjRaw === 'this plugin'
                  ? '此插件'
                  : subjRaw.replace(/^the\s+/i, '').replace(/\s+plugin$/i, '').trim() + ' 插件';
              const cleanPermZh = permZh.replace(/[。.]+$/, '');
              return raw.replace(trimmed, () => '允许' + (subjZh === '此插件' ? '' : ' ') + subjZh + ' 获取“' + cleanPermZh + '”权限吗？');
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

      const rec = origTextMap.get(node);
      if (rec && rec.lastVal === currentVal && rec.ver === PATCH_VERSION) {
        return;
      }
      const origRaw = rec && rec.lastVal === currentVal ? rec.origRaw : currentVal;

      const nextVal = computeTextTranslation(origRaw, node.parentElement, node);
      if (nextVal !== null) {
        origTextMap.set(node, { origRaw, lastVal: nextVal, ver: PATCH_VERSION });
        if (node.nodeValue !== nextVal) {
          node.nodeValue = nextVal;
        }
      } else if (rec && rec.lastVal === currentVal) {
        node.nodeValue = origRaw;
        origTextMap.delete(node);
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
      const savedOrig = el.getAttribute(origDataAttr);
      const savedLast = el.getAttribute(lastDataAttr);
      if (savedOrig !== null && savedLast === cur && el[verProp] === PATCH_VERSION) {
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
        el[verProp] = PATCH_VERSION;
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
      if (atrim.length < 160 && /\u2014\s*restore split view$/i.test(atrim)) {
        const mRestoreSplit = atrim.match(/^(.+?)\s*\u2014\s*restore split view$/i);
        if (mRestoreSplit) {
          const lblRaw = mRestoreSplit[1].trim();
          const lblZh = dictLookup(lblRaw) || computeTextTranslation(lblRaw, el) || lblRaw;
          return lblZh + ' — 恢复分屏视图';
        }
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

      if (dirtyRoots.size > 1500) {
        dirtyRoots.clear();
        try {
          scanAndTranslate(document.body);
        } catch (e) {}
        return;
      }

      const roots = Array.from(dirtyRoots);
      const rootSet = new Set(roots);
      dirtyRoots.clear();

      const topRoots = [];
      for (let i = 0; i < roots.length; i++) {
        const r = roots[i];
        if (!r || !r.isConnected) continue;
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
          if (t.parentElement && !isExcludedElement(t.parentElement, batchSafeSet)) {
            dirtyRoots.add(t);
          }
        } else if (m.type === 'attributes') {
          const el = m.target;
          const attr = m.attributeName;
          if (!el || el.nodeType !== 1 || !attr) continue;
          if (attr !== 'title' && attr !== 'placeholder' && attr !== 'aria-label') continue;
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
            if (n.nodeType === 1 || n.nodeType === 3) {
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
          return rawLabel.replace(trimmed, () => scopedHit);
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
        if (!ENABLED || isUiEnglish()) return;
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

    function applyI18nDomState() {
      if (!document.body) return;
      if (isUiEnglish()) {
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
        }
        restoreAllTranslations(document.body);
      } else {
        if (IS_SWARM_PLUGIN_FRAME && swarmShieldCleanups.length === 0) {
          installSwarmDomShields();
        } else if (IS_SWARM_PLUGIN_FRAME) {
          for (let i = 0; i < swarmShieldRefreshers.length; i++) {
            try {
              swarmShieldRefreshers[i]();
            } catch (e) {}
          }
        }
        try {
          scanAndTranslate(document.body);
        } catch (e) {}
        if (window.__ag_i18n_observer) {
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
      if (!isUiEnglish()) {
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
  // ============================================================================
  // 4.5 系统设置弹窗「Token 统计」Tab（增量 SQLite 多维归因分析）
  // ============================================================================
  if (!IS_SWARM_PLUGIN_FRAME && ENABLED && MODULES.tokenAnalytics) {
    (() => {
      if (window.location && String(window.location.protocol || '').startsWith('plugin:')) return;

      const NAV_SECTION_ID = 'ag-token-nav-section';
      const NAV_BTN_ID = 'ag-token-nav-btn';
      const PANEL_ID = 'ag-token-analytics-panel';
      const HM_TOOLTIP_ID = 'ag-ta-tooltip';
      const CACHE_TTL_MS = 60000;
      const REQUEST_TIMEOUT_MS = 25000;

      /* TOKEN_ANALYTICS_LOGIC_START */
      const TA_SCENARIO_ORDER = ['tools', 'subagent', 'chat', 'planning', 'memory', 'internal'];
      const TA_SCENARIO_META = {
        tools: {
          label: '工具执行轮次',
          labelEn: 'Tool Execution',
          desc: '触发读/写/终端/检索工具的推理轮次',
          descEn: 'Turns invoking read/write/terminal/search tools',
          color: 'var(--ag-ta-c1)'
        },
        subagent: {
          label: '子 Agent',
          labelEn: 'Subagents',
          desc: 'research / self / browser 等独立子轨迹',
          descEn: 'Isolated trajectories (research / self / browser, etc.)',
          color: 'var(--ag-ta-c2)'
        },
        chat: {
          label: '纯对话与回复',
          labelEn: 'Direct Chat',
          desc: '无工具调用的直接问答与总结输出',
          descEn: 'Direct Q&A and synthesis without tool calls',
          color: 'var(--ag-ta-c3)'
        },
        planning: {
          label: '规划与编排',
          labelEn: 'Planning & Orchestration',
          desc: 'Orchestrator / Plan 架构规划轮次',
          descEn: 'Orchestrator & step-by-step architecture planning',
          color: 'var(--ag-ta-c4)'
        },
        memory: {
          label: '记忆与上下文压缩',
          labelEn: 'Memory & Compaction',
          desc: 'MEMORY.md 读写与上下文压缩检查点',
          descEn: 'MEMORY.md operations and context compaction checkpoints',
          color: 'var(--ag-ta-c5)'
        },
        internal: {
          label: 'CLI / 重试与内部',
          labelEn: 'CLI / Retries & Internal',
          desc: 'CLI 会话与无步关联重试/中止调用',
          descEn: 'Headless CLI sessions and unlinked retries/aborts',
          color: 'var(--ag-ta-c6)'
        }
      };
      function taGetScenarioLabel(key) {
        const m = TA_SCENARIO_META[key];
        if (!m) return key;
        return isUiEnglish() ? m.labelEn : m.label;
      }
      function taGetScenarioDesc(key) {
        const m = TA_SCENARIO_META[key];
        if (!m) return '';
        return isUiEnglish() ? m.descEn : m.desc;
      }

      function taCreateDefaultState() {
        return {
          metric: 'weighted',
          rangeDays: 30,
          dailyMode: 'heatmap',
          modelGroup: 'model',
          explorerMode: 'sessions',
          selectedDate: null,
          selectedProject: 'ALL',
          selectedModel: null,
          selectedScenario: null,
          search: '',
          sort: 'metric',
          onlyLowCache: false,
          expandedIds: new Set()
        };
      }

      function taFormatCompact(tokens) {
        if (typeof tokens !== 'number' || !Number.isFinite(tokens) || tokens <= 0) return '0';
        if (tokens >= 1e9) return `${(tokens / 1e9).toFixed(2)}B`;
        if (tokens >= 1e8) return `${Math.round(tokens / 1e6)}M`;
        if (tokens >= 1e6) return `${Number((tokens / 1e6).toFixed(1))}M`;
        if (tokens >= 1e3) return `${Math.round(tokens / 1e3)}k`;
        return `${Math.round(tokens)}`;
      }

      function taGetMetricVal(obj, metric = 'weighted') {
        if (!obj) return 0;
        if (metric === 'calls') return obj.calls || 0;
        if (metric === 'total') return obj.total ?? ((obj.inTok || 0) + (obj.cacheRead || 0) + (obj.outTok || 0));
        if (metric === 'billable') return obj.billable ?? ((obj.inTok || 0) + (obj.outTok || 0));
        return obj.weighted ?? Math.round((obj.inTok || 0) + 0.1 * (obj.cacheRead || 0) + 6 * (obj.outTok || 0));
      }

      function taFormatMetricVal(obj, metric = 'weighted') {
        const val = taGetMetricVal(obj, metric);
        if (metric === 'calls') return isUiEnglish() ? val.toLocaleString('en-US') : `${val.toLocaleString('en-US')} 次`;
        return taFormatCompact(val);
      }

      function taCalcCacheRate(obj) {
        const inp = (obj?.inTok || 0) + (obj?.cacheRead || 0);
        return inp > 0 ? obj.cacheRead / inp : null;
      }

      function taLocalDateStr(tsSec) {
        const d = new Date(tsSec * 1000);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
      }

      function taCalcDateRangeBounds(rangeDays, nowSec) {
        if (!rangeDays || rangeDays >= 365) return null;
        const effectiveSec = Math.max(Number(nowSec) || 0, Math.floor(Date.now() / 1000));
        const end = new Date(effectiveSec * 1000);
        end.setHours(0, 0, 0, 0);
        const start = new Date(end.getTime() - (rangeDays - 1) * 86400000);
        return {
          minDate: taLocalDateStr(Math.floor(start.getTime() / 1000)),
          maxDate: taLocalDateStr(Math.floor(end.getTime() / 1000))
        };
      }

      function taIsDateInRange(dateStr, rangeDays, nowSec, precomputedBounds = undefined) {
        if (!rangeDays || rangeDays >= 365) return true;
        if (!dateStr) return false;
        const bounds = precomputedBounds !== undefined ? precomputedBounds : taCalcDateRangeBounds(rangeDays, nowSec);
        if (!bounds) return true;
        return dateStr >= bounds.minDate && dateStr <= bounds.maxDate;
      }

      function taFilterAndSortSessions(baseSessions, state) {
        if (!Array.isArray(baseSessions) || baseSessions.length === 0) return [];
        const metric = state?.metric || 'weighted';
        const searchKw = String(state?.search || '').trim().toLowerCase();
        const onlyLow = Boolean(state?.onlyLowCache);
        const sortBy = state?.sort || 'metric';
        const filtered =
          !onlyLow && !searchKw
            ? baseSessions.slice()
            : baseSessions.filter((s) => {
                if (onlyLow && !s.lowCacheWarning) return false;
                if (searchKw && !s._searchHay.includes(searchKw)) return false;
                return true;
              });
        return filtered.sort((a, b) => {
          if (sortBy === 'total') return b.total - a.total;
          if (sortBy === 'weighted') return b.weighted - a.weighted;
          if (sortBy === 'inTok') return b.inTok - a.inTok;
          if (sortBy === 'outTok') return b.outTok - a.outTok;
          if (sortBy === 'calls') return b.calls - a.calls;
          if (sortBy === 'lowCache') return (a.cacheRate ?? 1) - (b.cacheRate ?? 1);
          if (sortBy === 'recent') return (b.lastTs || 0) - (a.lastTs || 0);
          return taGetMetricVal(b, metric) - taGetMetricVal(a, metric);
        });
      }

      const taPricingMemo = new Map();
      const taUserPricingEntries = (() => {
        const raw = boot.tokenPricing;
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
        const out = [];
        for (const [k, v] of Object.entries(raw)) {
          const keyNorm = String(k || '').trim().toLowerCase();
          if (!keyNorm || !v) continue;
          const inR = Number(Array.isArray(v) ? v[0] : v.in ?? v.input);
          const cacheR = Number(Array.isArray(v) ? v[1] : v.cache ?? v.cacheRead);
          const outR = Number(Array.isArray(v) ? v[2] : v.out ?? v.output);
          if (Number.isFinite(inR) && Number.isFinite(outR)) {
            out.push({
              keyNorm,
              rate: {
                in: Math.max(0, inR),
                cache: Number.isFinite(cacheR) ? Math.max(0, cacheR) : Math.max(0, inR * 0.1),
                out: Math.max(0, outR),
                approx: Boolean(v.approx),
                custom: true
              }
            });
          }
        }
        return out;
      })();

      function taResolveModelPricing(modelName, poolName) {
        const mRaw = String(modelName || '').trim();
        const pRaw = String(poolName || '').trim();
        const memoKey = `${mRaw}\t${pRaw}`;
        const hit = taPricingMemo.get(memoKey);
        if (hit) return hit;

        const s = mRaw.toLowerCase();
        for (const entry of taUserPricingEntries) {
          if (s === entry.keyNorm || s.includes(entry.keyNorm)) {
            taPricingMemo.set(memoKey, entry.rate);
            return entry.rate;
          }
        }

        let rate;
        if (s.includes('opus 5') || s.includes('opus-5')) {
          rate = { in: 4.0, cache: 0.2, out: 20.0, approx: false };
        } else if (s.includes('opus')) {
          rate = { in: 5.0, cache: 0.5, out: 25.0, approx: false };
        } else if (s.includes('sonnet 5') || s.includes('sonnet-5')) {
          rate = { in: 2.0, cache: 0.1, out: 10.0, approx: false };
        } else if (s.includes('sonnet')) {
          rate = { in: 3.0, cache: 0.3, out: 15.0, approx: false };
        } else if (s.includes('haiku 5') || s.includes('haiku-5')) {
          rate = { in: 0.1, cache: 0.01, out: 0.5, approx: false };
        } else if (s.includes('haiku')) {
          rate = { in: 1.0, cache: 0.1, out: 5.0, approx: false };
        } else if (s.includes('gpt-oss 120b') || s.includes('gpt-oss-120b')) {
          rate = { in: 0.15, cache: 0.04, out: 0.6, approx: false };
        } else if (s.includes('gpt-oss 20b') || s.includes('gpt-oss-20b') || s.includes('gpt-oss')) {
          rate = { in: 0.075, cache: 0.02, out: 0.3, approx: false };
        } else if (s.includes('hydrogen')) {
          rate = { in: 0.75, cache: 0.075, out: 3.75, approx: true };
        } else if (s.includes('3.8 flash') || s.includes('3.8-flash')) {
          rate = { in: 0.75, cache: 0.075, out: 3.75, approx: false };
        } else if (s.includes('3.7 flash') || s.includes('3.7-flash') || s.includes('3.6 flash')) {
          rate = { in: 0.75, cache: 0.075, out: 3.75, approx: true };
        } else if (s.includes('flash lite') || s.includes('flash-lite')) {
          rate = { in: 0.3, cache: 0.03, out: 2.5, approx: false };
        } else if (s.includes('flash')) {
          rate = { in: 0.3, cache: 0.03, out: 2.5, approx: false };
        } else if (s.includes('2.5 pro') || s.includes('2.5-pro')) {
          rate = { in: 1.25, cache: 0.125, out: 10.0, approx: false };
        } else if (s.includes('3 pro') || s.includes('3.1 pro') || s.includes('3-pro') || s.includes('3.1-pro')) {
          rate = { in: 2.0, cache: 0.2, out: 12.0, approx: false };
        } else if (
          s.includes('carbon') ||
          s.includes('neon') ||
          s.includes('argon') ||
          s.includes('orchestrator') ||
          s.includes('gemini 4')
        ) {
          rate = { in: 2.0, cache: 0.2, out: 12.0, approx: true };
        } else if (pRaw === 'Claude') {
          rate = { in: 2.0, cache: 0.1, out: 10.0, approx: true };
        } else {
          rate = { in: 2.0, cache: 0.2, out: 12.0, approx: true };
        }
        taPricingMemo.set(memoKey, rate);
        return rate;
      }

      function taEstimateFactCost(f) {
        if (f && f._cost) return f._cost;
        const rate = taResolveModelPricing(f?.model, f?.pool);
        const inCostUsd = ((f?.inTok || 0) / 1e6) * rate.in;
        const cacheCostUsd = ((f?.cacheRead || 0) / 1e6) * rate.cache;
        const outCostUsd = ((f?.outTok || 0) / 1e6) * rate.out;
        const costObj = {
          inCostUsd,
          cacheCostUsd,
          outCostUsd,
          costUsd: inCostUsd + cacheCostUsd + outCostUsd,
          approx: Boolean(rate.approx)
        };
        if (f && typeof f === 'object') f._cost = costObj;
        return costObj;
      }

      function taFormatUsd(usd, { mode = 'cell' } = {}) {
        if (typeof usd !== 'number' || !Number.isFinite(usd) || usd <= 0) {
          return mode === 'cell' ? '$0' : '$0.00';
        }
        if (usd < 0.01) return '<$0.01';
        if (mode === 'exact') {
          return `$${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        }
        if (mode === 'pill') {
          if (usd >= 10000) return `$${(usd / 1000).toFixed(1)}k`;
          if (usd >= 1000) return `$${Math.round(usd).toLocaleString('en-US')}`;
          if (usd >= 100) return `$${Math.round(usd)}`;
          if (usd >= 10) return `$${usd.toFixed(1)}`;
          return `$${usd.toFixed(2)}`;
        }
        if (usd >= 1000) return `$${(usd / 1000).toFixed(usd >= 10000 ? 1 : 2).replace(/\.0+$/, '')}k`;
        if (usd >= 100) return `$${Math.round(usd)}`;
        if (usd >= 10) return `$${usd.toFixed(1)}`;
        return `$${usd.toFixed(2)}`;
      }

      function taMakeEmptyTotals() {
        return {
          calls: 0,
          inTok: 0,
          cacheRead: 0,
          outTok: 0,
          thinkTok: 0,
          respTok: 0,
          total: 0,
          weighted: 0,
          billable: 0,
          inCostUsd: 0,
          cacheCostUsd: 0,
          outCostUsd: 0,
          costUsd: 0,
          hasApproxCost: false
        };
      }

      function taAddTotals(acc, f) {
        acc.calls += f.calls || 0;
        acc.inTok += f.inTok || 0;
        acc.cacheRead += f.cacheRead || 0;
        acc.outTok += f.outTok || 0;
        acc.thinkTok += f.thinkTok || 0;
        acc.respTok += f.respTok || 0;
        acc.total += f.total || 0;
        acc.weighted += f.weighted || 0;
        acc.billable += f.billable || 0;
        const c = f.costUsd !== undefined ? f : taEstimateFactCost(f);
        acc.inCostUsd += c.inCostUsd || 0;
        acc.cacheCostUsd += c.cacheCostUsd || 0;
        acc.outCostUsd += c.outCostUsd || 0;
        acc.costUsd += c.costUsd || 0;
        if (c.approx || c.hasApproxCost) acc.hasApproxCost = true;
      }

      function taBuildHeatmapGrid(dailyMap, { weeks = 26, nowSec, metric = 'weighted', rangeDays = 30, selectedDate = null, rangeBounds = undefined } = {}) {
        const effectiveSec = Math.max(Number(nowSec) || 0, Math.floor(Date.now() / 1000));
        const bounds = rangeBounds !== undefined ? rangeBounds : taCalcDateRangeBounds(rangeDays, effectiveSec);
        const end = new Date(effectiveSec * 1000);
        end.setHours(0, 0, 0, 0);
        const endDow = (end.getDay() + 6) % 7;
        const endWeekMonday = new Date(end.getTime() - endDow * 86400000);
        const startMonday = new Date(endWeekMonday.getTime() - (weeks - 1) * 7 * 86400000);

        const gridDays = [];
        const weekCols = [];
        let curCol = [];

        for (let cursor = new Date(startMonday); cursor.getTime() <= end.getTime(); cursor = new Date(cursor.getTime() + 86400000)) {
          const date = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
          const dow = (cursor.getDay() + 6) % 7;
          if (dow === 0 && curCol.length > 0) {
            weekCols.push(curCol);
            curCol = [];
          }
          const rec = dailyMap instanceof Map ? dailyMap.get(date) : dailyMap?.[date];
          const dayObj = {
            date,
            month: cursor.getMonth() + 1,
            dayOfMonth: cursor.getDate(),
            dow,
            calls: rec?.calls || 0,
            inTok: rec?.inTok || 0,
            cacheRead: rec?.cacheRead || 0,
            outTok: rec?.outTok || 0,
            total: rec?.total || 0,
            weighted: rec?.weighted || 0,
            billable: rec?.billable || 0,
            costUsd: rec?.costUsd || 0,
            topProject: rec?.topProject || '',
            inRange: taIsDateInRange(date, rangeDays, effectiveSec, bounds),
            selected: selectedDate === date,
            level: 0
          };
          gridDays.push(dayObj);
          curCol.push(dayObj);
        }
        if (curCol.length > 0) {
          while (curCol.length < 7) curCol.push(null);
          weekCols.push(curCol);
        }

        const posVals = gridDays
          .map((d) => taGetMetricVal(d, metric))
          .filter((v) => v > 0)
          .sort((a, b) => a - b);
        const quantile = (p) => (posVals.length ? posVals[Math.min(posVals.length - 1, Math.floor(posVals.length * p))] : 0);
        const t1 = quantile(0.25);
        const t2 = quantile(0.55);
        const t3 = quantile(0.82);

        for (const d of gridDays) {
          const val = taGetMetricVal(d, metric);
          if (val <= 0) d.level = 0;
          else if (val <= t1) d.level = 1;
          else if (val <= t2) d.level = 2;
          else if (val <= t3) d.level = 3;
          else d.level = 4;
        }

        let streak = 0;
        for (let i = gridDays.length - 1; i >= 0; i -= 1) {
          if (gridDays[i].total > 0) streak += 1;
          else break;
        }

        const last14 = gridDays.slice(-14);
        return { weeks: weekCols, days: gridDays, last14, streak };
      }

      function taComputeViewModel(payload, state, { heatmapWeeks = 26 } = {}) {
        const nowSec = Math.max(Number(payload?.nowSec) || 0, Math.floor(Date.now() / 1000));
        const facts = Array.isArray(payload?.facts) ? payload.facts : [];
        const conversations = payload?.conversations || {};
        const metric = state?.metric || 'weighted';
        const rangeDays = Number(state?.rangeDays || 30);
        const rangeBounds = taCalcDateRangeBounds(rangeDays, nowSec);

        function matchesFact(f, { ignoreDate = false, ignoreRange = false, ignoreProject = false, ignoreModel = false, ignoreScenario = false } = {}) {
          if (!ignoreDate && state?.selectedDate) {
            if (f.date !== state.selectedDate) return false;
          } else if (!ignoreRange && rangeBounds) {
            if (f.date < rangeBounds.minDate || f.date > rangeBounds.maxDate) return false;
          }
          const c = conversations[f.cid];
          if (!ignoreProject && state?.selectedProject && state.selectedProject !== 'ALL') {
            if (c?.projectKey !== state.selectedProject) return false;
          }
          if (!ignoreModel && state?.selectedModel) {
            const key = state?.modelGroup === 'pool' ? f.pool : f.model;
            if (key !== state.selectedModel) return false;
          }
          if (!ignoreScenario && state?.selectedScenario) {
            if (f.scenario !== state.selectedScenario) return false;
          }
          return true;
        }

        const kpiTotals = taMakeEmptyTotals();
        const activeDates = new Map();
        const kpiRootIds = new Set();
        const kpiSubIds = new Set();
        const kpiProjKeys = new Set();

        for (const f of facts) {
          if (!matchesFact(f)) continue;
          taAddTotals(kpiTotals, f);
          let dAcc = activeDates.get(f.date);
          if (!dAcc) {
            dAcc = { date: f.date, ...taMakeEmptyTotals() };
            activeDates.set(f.date, dAcc);
          }
          taAddTotals(dAcc, f);
          const c = conversations[f.cid];
          if (c) {
            const rId = c.rootId && conversations[c.rootId] ? c.rootId : c.id;
            kpiRootIds.add(rId);
            if (c.isSubagent) kpiSubIds.add(c.id);
            if (c.projectKey) kpiProjKeys.add(c.projectKey);
          }
        }

        const activeDayList = [...activeDates.values()];
        const peakDay = activeDayList.reduce(
          (best, d) => (!best || taGetMetricVal(d, metric) > taGetMetricVal(best, metric) ? d : best),
          null
        );
        const kpi = {
          ...kpiTotals,
          cacheRate: taCalcCacheRate(kpiTotals),
          activeDays: activeDayList.length,
          windowDays: state?.selectedDate ? 1 : rangeDays >= 365 ? Math.max(1, activeDayList.length) : rangeDays,
          peakDay,
          mainSessions: kpiRootIds.size,
          subagentCount: kpiSubIds.size,
          projectCount: kpiProjKeys.size
        };

        const dailyMap = new Map();
        const dailyProjScores = new Map();
        for (const f of facts) {
          if (!matchesFact(f, { ignoreDate: true, ignoreRange: true })) continue;
          let dAcc = dailyMap.get(f.date);
          if (!dAcc) {
            dAcc = { date: f.date, ...taMakeEmptyTotals(), topProject: '' };
            dailyMap.set(f.date, dAcc);
            dailyProjScores.set(f.date, new Map());
          }
          taAddTotals(dAcc, f);
          const pName = conversations[f.cid]?.projectName || '';
          if (pName) {
            const pMap = dailyProjScores.get(f.date);
            pMap.set(pName, (pMap.get(pName) || 0) + taGetMetricVal(f, metric));
          }
        }
        for (const [dt, dAcc] of dailyMap.entries()) {
          const top = [...(dailyProjScores.get(dt)?.entries() || [])].sort((a, b) => b[1] - a[1])[0];
          if (top) dAcc.topProject = top[0];
        }

        const heatmap = taBuildHeatmapGrid(dailyMap, {
          weeks: heatmapWeeks,
          nowSec,
          metric,
          rangeDays,
          selectedDate: state?.selectedDate || null,
          rangeBounds
        });
        const inRangeActive = heatmap.days.filter((d) => d.inRange && d.total > 0);
        const avgDaily =
          inRangeActive.length > 0
            ? inRangeActive.reduce((sum, d) => sum + taGetMetricVal(d, metric), 0) / inRangeActive.length
            : 0;

        const modelMap = new Map();
        for (const f of facts) {
          if (!matchesFact(f, { ignoreModel: true })) continue;
          const key = state?.modelGroup === 'pool' ? f.pool : f.model;
          let mAcc = modelMap.get(key);
          if (!mAcc) {
            mAcc = { key, pool: f.pool, ...taMakeEmptyTotals() };
            modelMap.set(key, mAcc);
          }
          taAddTotals(mAcc, f);
        }
        const models = [...modelMap.values()]
          .map((m) => ({ ...m, cacheRate: taCalcCacheRate(m) }))
          .sort((a, b) => taGetMetricVal(b, metric) - taGetMetricVal(a, metric));

        const scenMap = new Map();
        for (const f of facts) {
          if (!matchesFact(f, { ignoreScenario: true })) continue;
          let sAcc = scenMap.get(f.scenario);
          if (!sAcc) {
            sAcc = { key: f.scenario, ...taMakeEmptyTotals(), subAgents: new Set() };
            scenMap.set(f.scenario, sAcc);
          }
          taAddTotals(sAcc, f);
          if (f.subagentType) {
            const cSub = conversations[f.cid];
            const subLabel =
              f.subagentType === 'worker' && cSub && cSub.agentName ? cSub.agentName : f.subagentType;
            sAcc.subAgents.add(subLabel);
          }
        }
        const scenarios = [...scenMap.values()]
          .map((s) => ({ ...s, subAgents: [...s.subAgents].sort() }))
          .sort((a, b) => taGetMetricVal(b, metric) - taGetMetricVal(a, metric));

        const rootGroups = new Map();
        for (const f of facts) {
          if (!matchesFact(f)) continue;
          const c = conversations[f.cid];
          if (!c) continue;
          const rootId = c.rootId && conversations[c.rootId] ? c.rootId : c.id;
          const rootInfo = conversations[rootId] || c;
          let g = rootGroups.get(rootId);
          if (!g) {
            g = {
              id: rootId,
              title: rootInfo.title,
              projectKey: rootInfo.projectKey,
              projectName: rootInfo.projectName,
              source: rootInfo.source,
              lastTs: rootInfo.lastTs || 0,
              isSubagentRoot: rootInfo.isSubagent,
              isSideQuestionRoot: Boolean(rootInfo.isSideQuestion),
              agentName: rootInfo.agentName || '',
              modelScores: new Map(),
              scenarioScores: new Map(),
              rolled: taMakeEmptyTotals(),
              childrenMap: new Map()
            };
            rootGroups.set(rootId, g);
          }
          taAddTotals(g.rolled, f);
          if (f.cid === rootId) {
            g.modelScores.set(f.model, (g.modelScores.get(f.model) || 0) + taGetMetricVal(f, metric));
            g.scenarioScores.set(f.scenario, (g.scenarioScores.get(f.scenario) || 0) + taGetMetricVal(f, metric));
          } else {
            let ch = g.childrenMap.get(f.cid);
            if (!ch) {
              const isSideQ = Boolean(c.isSideQuestion);
              ch = {
                id: f.cid,
                title: c.title,
                isSideQuestion: isSideQ,
                agentName: isSideQ ? '/btw' : c.agentName || f.subagentType || 'subagent',
                lastTs: c.lastTs || 0,
                modelScores: new Map(),
                ...taMakeEmptyTotals()
              };
              g.childrenMap.set(f.cid, ch);
            }
            taAddTotals(ch, f);
            ch.modelScores.set(f.model, (ch.modelScores.get(f.model) || 0) + taGetMetricVal(f, metric));
            if (!g.modelScores.size) {
              g.modelScores.set(f.model, (g.modelScores.get(f.model) || 0) + taGetMetricVal(f, metric));
            }
            if (!g.scenarioScores.size) {
              g.scenarioScores.set(f.scenario, (g.scenarioScores.get(f.scenario) || 0) + taGetMetricVal(f, metric));
            }
          }
        }

        const baseSessions = [...rootGroups.values()].map((g) => {
          const cacheRate = taCalcCacheRate(g.rolled);
          const lowCacheWarning = cacheRate !== null && cacheRate < 0.8 && g.rolled.inTok >= 200000;
          const primaryModel = [...g.modelScores.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
          const primaryScenario = [...g.scenarioScores.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 'internal';
          const children = [...g.childrenMap.values()]
            .map((ch) => ({
              ...ch,
              primaryModel: [...ch.modelScores.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '',
              cacheRate: taCalcCacheRate(ch)
            }))
            .sort((a, b) => taGetMetricVal(b, metric) - taGetMetricVal(a, metric));
          let subagentChildCount = 0;
          let btwChildCount = 0;
          for (const ch of children) {
            if (ch.isSideQuestion) btwChildCount += 1;
            else subagentChildCount += 1;
          }
          const displayTitle =
            g.isSideQuestionRoot && !String(g.title || '').startsWith('[/btw]')
              ? `[/btw] ${g.title}`
              : g.title;
          const childHay = children.map((c) => `${c.title} ${c.agentName} ${c.id} ${c.primaryModel}`).join(' ');
          const _searchHay = `${displayTitle} ${g.projectName} ${g.id} ${primaryModel} ${childHay}`.toLowerCase();
          return {
            id: g.id,
            title: displayTitle,
            projectKey: g.projectKey,
            projectName: g.projectName,
            source: g.source,
            lastTs: g.lastTs,
            primaryModel,
            primaryScenario,
            ...g.rolled,
            cacheRate,
            lowCacheWarning,
            subagentChildCount,
            btwChildCount,
            children,
            _searchHay
          };
        });
        const sessions = taFilterAndSortSessions(baseSessions, state);

        const projMap = new Map();
        for (const f of facts) {
          if (!matchesFact(f, { ignoreProject: true })) continue;
          const c = conversations[f.cid];
          if (!c) continue;
          let pAcc = projMap.get(c.projectKey);
          if (!pAcc) {
            pAcc = {
              key: c.projectKey,
              name: c.projectName,
              rootIds: new Set(),
              subIds: new Set(),
              modelScores: new Map(),
              ...taMakeEmptyTotals()
            };
            projMap.set(c.projectKey, pAcc);
          }
          taAddTotals(pAcc, f);
          const rId = c.rootId && conversations[c.rootId] ? c.rootId : c.id;
          pAcc.rootIds.add(rId);
          if (c.isSubagent) pAcc.subIds.add(c.id);
          pAcc.modelScores.set(f.model, (pAcc.modelScores.get(f.model) || 0) + taGetMetricVal(f, metric));
        }

        const projectsSummary = [...projMap.values()]
          .map((p) => ({
            key: p.key,
            name: p.name,
            sessionsCount: p.rootIds.size,
            subagentCount: p.subIds.size,
            topModel: [...p.modelScores.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '',
            cacheRate: taCalcCacheRate(p),
            ...taMakeEmptyTotals(),
            calls: p.calls,
            inTok: p.inTok,
            cacheRead: p.cacheRead,
            outTok: p.outTok,
            thinkTok: p.thinkTok,
            respTok: p.respTok,
            total: p.total,
            weighted: p.weighted,
            billable: p.billable
          }))
          .sort((a, b) => taGetMetricVal(b, metric) - taGetMetricVal(a, metric));

        return {
          kpi,
          heatmap,
          avgDaily,
          models,
          scenarios,
          baseSessions,
          sessions,
          projectsSummary
        };
      }
      /* TOKEN_ANALYTICS_LOGIC_END */

      const esc = (s) =>
        String(s ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');

      const uiState = taCreateDefaultState();
      const dataState = {
        loading: false,
        error: null,
        fetchedAt: 0,
        lastMetricsSig: '',
        modalClosedSinceFetch: false,
        payload: null
      };
      let reqSeq = 0;
      const pendingRequests = new Map();
      let pendingOpenTokenTab = false;
      let pendingOpenTimer = null;
      let searchDebounceTimer = null;
      let cachedBaseVm = { key: '', payloadRef: null, vm: null };
      let tabActive = false;
      let syncRaf = null;
      let warmupPollTimer = null;
      let disposed = false;

      function clearWarmupPollTimer() {
        if (warmupPollTimer) {
          clearTimeout(warmupPollTimer);
          warmupPollTimer = null;
        }
      }
      let hmTooltipVisible = false;
      let hmGlobalListenersBound = false;
      let activeHmCell = null;
      const hmDayByDate = new Map();

      function getOrComputeViewModel() {
        if (!dataState.payload) return null;
        const minuteBucket = Math.floor(Date.now() / 60000);
        const key = `${minuteBucket}|${uiState.metric}|${uiState.rangeDays}|${uiState.selectedDate || ''}|${uiState.selectedProject || 'ALL'}|${uiState.modelGroup || 'model'}|${uiState.selectedModel || ''}|${uiState.selectedScenario || ''}`;
        if (cachedBaseVm.payloadRef === dataState.payload && cachedBaseVm.key === key && cachedBaseVm.vm) {
          return {
            ...cachedBaseVm.vm,
            sessions: taFilterAndSortSessions(cachedBaseVm.vm.baseSessions, uiState)
          };
        }
        const vm = taComputeViewModel(dataState.payload, uiState, { heatmapWeeks: 26 });
        cachedBaseVm = { key, payloadRef: dataState.payload, vm };
        return vm;
      }

      function fmtLastActive(tsSec) {
        if (!tsSec) return '--';
        const en = isUiEnglish();
        const d = new Date(tsSec * 1000);
        const now = new Date();
        const pad2 = (n) => String(n).padStart(2, '0');
        const hm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
        const sameDay =
          d.getFullYear() === now.getFullYear() &&
          d.getMonth() === now.getMonth() &&
          d.getDate() === now.getDate();
        if (sameDay) return en ? `Today ${hm}` : `今天 ${hm}`;
        const yest = new Date(now.getTime() - 86400000);
        const isYest =
          d.getFullYear() === yest.getFullYear() &&
          d.getMonth() === yest.getMonth() &&
          d.getDate() === yest.getDate();
        if (isYest) return en ? `Yesterday ${hm}` : `昨天 ${hm}`;
        return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${hm}`;
      }

      window.__ag_on_token_analytics = (reqId, res) => {
        const entry = pendingRequests.get(String(reqId || ''));
        if (!entry) return;
        pendingRequests.delete(String(reqId || ''));
        clearTimeout(entry.timer);
        if (res && res.ok && res.data) {
          entry.resolve(res.data);
        } else {
          entry.reject(
            new Error(
              res?.error || (isUiEnglish() ? 'Failed to fetch local Token Analytics' : '本地 Token 统计数据获取失败')
            )
          );
        }
      };

      async function fetchTokenAnalytics(force = false, silent = false) {
        if (disposed) return;
        const now = Date.now();
        const curMetricsSig = String(window.__ag_last_metrics?.sig || '');
        const sigChanged = Boolean(curMetricsSig && curMetricsSig !== dataState.lastMetricsSig);
        const reopenedStale = Boolean(dataState.modalClosedSinceFetch && now - dataState.fetchedAt > 3000);
        if (!force && !silent && !sigChanged && !reopenedStale && dataState.payload && now - dataState.fetchedAt < CACHE_TTL_MS) {
          return;
        }
        if (typeof window.__agRequestTokenAnalytics !== 'function') {
          dataState.error = isUiEnglish()
            ? 'Local SQLite Token Analytics is disabled (requires Node.js >= 22.13 and modules.tokenAnalytics)'
            : '当前运行环境未启用本地 SQLite Token 统计（需要 Node.js >= 22.13 且启用 modules.tokenAnalytics）';
          dataState.loading = false;
          renderPanel();
          return;
        }
        if (dataState.loading && !force) return;
        clearWarmupPollTimer();

        dataState.loading = true;
        dataState.error = null;
        if (dataState.payload) {
          if (!silent) {
            const panel = document.getElementById(PANEL_ID);
            const refreshBtn = panel?.querySelector('#ag-ta-refresh-btn');
            if (refreshBtn) {
              refreshBtn.textContent = isUiEnglish() ? 'Refreshing…' : '刷新中…';
              refreshBtn.disabled = true;
            }
          }
        } else {
          renderPanel();
        }

        const reqId = `ta-${Date.now()}-${++reqSeq}`;
        try {
          const data = await new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
              pendingRequests.delete(reqId);
              reject(new Error(isUiEnglish() ? 'Timed out reading local SQLite stats (25s)' : '读取本地 SQLite 统计超时 (25s)'));
            }, REQUEST_TIMEOUT_MS);
            pendingRequests.set(reqId, { resolve, reject, timer });
            try {
              window.__agRequestTokenAnalytics(JSON.stringify({ reqId, maxDays: 365, force, silent: Boolean(silent) }));
            } catch (err) {
              clearTimeout(timer);
              pendingRequests.delete(reqId);
              reject(err);
            }
          });
          if (disposed) return;
          dataState.payload = data;
          cachedBaseVm = { key: '', payloadRef: null, vm: null };
          dataState.fetchedAt = Date.now();
          dataState.lastMetricsSig = String(window.__ag_last_metrics?.sig || '');
          dataState.modalClosedSinceFetch = false;
          dataState.error = null;
          if (data?.stats?.warmupPending && tabActive) {
            warmupPollTimer = setTimeout(() => {
              warmupPollTimer = null;
              if (!disposed && tabActive) {
                void fetchTokenAnalytics(false, true);
              }
            }, 4000);
          }
        } catch (err) {
          if (disposed) return;
          dataState.error = String(
            err?.message || err || (isUiEnglish() ? 'Failed to fetch Token Analytics' : '获取 Token 统计失败')
          );
        } finally {
          if (!disposed) {
            dataState.loading = false;
            renderPanel();
          }
        }
      }

      function isModalContainerClosed(container) {
        if (!container || !container.isConnected) return true;
        if (
          container.hasAttribute('data-closed') ||
          container.hasAttribute('data-ending-style') ||
          container.hasAttribute('inert') ||
          container.hasAttribute('hidden') ||
          container.getAttribute('aria-hidden') === 'true' ||
          container.classList.contains('animate-modalScaleOut')
        ) {
          return true;
        }
        const backdrop = container.closest('.settings-modal-backdrop');
        if (
          backdrop &&
          (backdrop.hasAttribute('data-closed') ||
            backdrop.hasAttribute('data-ending-style') ||
            backdrop.hasAttribute('inert') ||
            backdrop.hasAttribute('hidden') ||
            backdrop.getAttribute('aria-hidden') === 'true' ||
            backdrop.classList.contains('animate-modalFadeOut'))
        ) {
          return true;
        }
        return false;
      }

      function findMobileSettingsDrawer(el) {
        const drawer = el?.closest?.('.surface-opaque.absolute.bg-sidebar');
        return drawer && drawer.querySelector('[data-testid="settings-sidebar"]') ? drawer : null;
      }

      function closeMobileSettingsDrawerDeferred(drawer) {
        if (!drawer) return;
        queueMicrotask(() => {
          if (drawer.isConnected) {
            drawer.firstElementChild?.querySelector('button')?.click();
          }
        });
      }

      function findActiveSettingsModal() {
        const containers = document.querySelectorAll('.settings-modal-container');
        for (const container of containers) {
          if (isModalContainerClosed(container)) continue;
          const r = container.getBoundingClientRect();
          if (r.width > 200 && r.height > 200) return container;
        }
        return null;
      }

      function findNavMountTarget(modal) {
        const sidebar = modal.querySelector('[data-testid="settings-sidebar"]');
        if (!sidebar) return null;
        const anchorBtn = sidebar.querySelector(
          '[data-testid="settings-nav-item-Models"], [data-testid="settings-nav-item-General"], [data-testid="settings-nav-item-Appearance"]'
        );
        const wrap = anchorBtn?.closest('.group\\/nav-item') || anchorBtn;
        if (wrap && wrap.parentElement) return { sidebar, container: wrap.parentElement };
        const scrollBody = sidebar.querySelector('.overflow-y-auto');
        if (scrollBody) return { sidebar, container: scrollBody };
        return null;
      }

      function findRightContentMountTarget(modal, sidebar) {
        const scrollEls = [...modal.querySelectorAll('div.overflow-auto')];
        const nativeScroll = scrollEls.find(
          (el) => !sidebar?.contains(el) && !el.closest('[data-ag-token-ui]')
        );
        if (!nativeScroll || !nativeScroll.parentElement) return null;
        return { nativeScroll, hostParent: nativeScroll.parentElement };
      }

      function ensureHmTooltip() {
        let tip = document.getElementById(HM_TOOLTIP_ID);
        if (!tip && document.body) {
          tip = document.createElement('div');
          tip.id = HM_TOOLTIP_ID;
          tip.setAttribute('data-ag-token-ui', '1');
          document.body.appendChild(tip);
        }
        return tip;
      }

      const CURSOR_TIP_ID = 'ag-ta-cursor-tip';
      let cursorTipVisible = false;
      let activeCursorAnchor = null;
      let cursorTipW = 240;
      let cursorTipH = 90;
      let lastCursorX = 0;
      let lastCursorY = 0;

      function ensureCursorTip() {
        let tip = document.getElementById(CURSOR_TIP_ID);
        if (!tip && document.body) {
          tip = document.createElement('div');
          tip.id = CURSOR_TIP_ID;
          tip.setAttribute('data-ag-token-ui', '1');
          document.body.appendChild(tip);
        }
        return tip;
      }

      function placeCursorTip(cx, cy) {
        if (Number.isFinite(cx) && Number.isFinite(cy)) {
          lastCursorX = cx;
          lastCursorY = cy;
        }
        const tip = document.getElementById(CURSOR_TIP_ID);
        if (!tip || !cursorTipVisible) return;
        const pad = 8;
        let x = lastCursorX + 14;
        let y = lastCursorY + 16;
        if (x + cursorTipW + pad > window.innerWidth) {
          x = Math.max(pad, lastCursorX - cursorTipW - 10);
        }
        if (y + cursorTipH + pad > window.innerHeight) {
          y = Math.max(pad, lastCursorY - cursorTipH - 10);
        }
        tip.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
      }

      function hideCursorTip() {
        if (!cursorTipVisible && !activeCursorAnchor) return;
        cursorTipVisible = false;
        activeCursorAnchor = null;
        const tip = document.getElementById(CURSOR_TIP_ID);
        if (tip && tip.style.display !== 'none') {
          tip.style.display = 'none';
        }
        if (!hmTooltipVisible) unbindHmGlobalListeners();
      }

      function onGlobalDismiss() {
        if (hmTooltipVisible) hideHmTooltip();
        if (cursorTipVisible) hideCursorTip();
      }
      function onGlobalPointerMove(ev) {
        if (Number.isFinite(ev.clientX) && Number.isFinite(ev.clientY)) {
          lastCursorX = ev.clientX;
          lastCursorY = ev.clientY;
        }
        const t = ev.target instanceof Element ? ev.target : null;
        if (cursorTipVisible) {
          if (!tabActive || !activeCursorAnchor || !activeCursorAnchor.isConnected || !t) {
            hideCursorTip();
          } else {
            const richAnchor = t.closest('[data-ag-tip-kind]');
            if (!richAnchor) {
              hideCursorTip();
            } else if (richAnchor !== activeCursorAnchor) {
              showPanelRichTooltip(richAnchor, ev.clientX, ev.clientY);
            } else {
              placeCursorTip(ev.clientX, ev.clientY);
            }
          }
        }
        if (hmTooltipVisible) {
          if (!tabActive || !activeHmCell || !activeHmCell.isConnected || !t || !t.closest('.ag-ta-hm-cell')) {
            hideHmTooltip();
          }
        }
      }
      function onGlobalKeyDown(ev) {
        if (ev.key === 'Escape') {
          if (hmTooltipVisible) hideHmTooltip();
          if (cursorTipVisible) hideCursorTip();
        }
      }
      function bindHmGlobalListeners() {
        if (hmGlobalListenersBound || disposed) return;
        hmGlobalListenersBound = true;
        window.addEventListener('scroll', onGlobalDismiss, { capture: true, passive: true });
        window.addEventListener('wheel', onGlobalDismiss, { capture: true, passive: true });
        window.addEventListener('resize', onGlobalDismiss, { passive: true });
        window.addEventListener('blur', onGlobalDismiss);
        document.addEventListener('pointermove', onGlobalPointerMove, { passive: true });
        document.addEventListener('mousemove', onGlobalPointerMove, { passive: true });
        document.addEventListener('keydown', onGlobalKeyDown, true);
      }
      function unbindHmGlobalListeners() {
        if (!hmGlobalListenersBound) return;
        hmGlobalListenersBound = false;
        window.removeEventListener('scroll', onGlobalDismiss, true);
        window.removeEventListener('wheel', onGlobalDismiss, true);
        window.removeEventListener('resize', onGlobalDismiss);
        window.removeEventListener('blur', onGlobalDismiss);
        document.removeEventListener('pointermove', onGlobalPointerMove);
        document.removeEventListener('mousemove', onGlobalPointerMove);
        document.removeEventListener('keydown', onGlobalKeyDown, true);
      }

      function hideHmTooltip() {
        hmTooltipVisible = false;
        activeHmCell = null;
        if (cursorTipVisible) {
          cursorTipVisible = false;
          activeCursorAnchor = null;
          const cTip = document.getElementById(CURSOR_TIP_ID);
          if (cTip && cTip.style.display !== 'none') cTip.style.display = 'none';
        }
        unbindHmGlobalListeners();
        const tip = document.getElementById(HM_TOOLTIP_ID);
        if (tip && tip.getAttribute('data-visible') !== '0') {
          tip.setAttribute('data-visible', '0');
        }
      }

      function positionHmTooltip(tip, cell) {
        if (!tip || !cell || !cell.isConnected) {
          hideHmTooltip();
          return;
        }
        const rect = cell.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) {
          hideHmTooltip();
          return;
        }
        tip.style.left = '0px';
        tip.style.top = '0px';
        const tipRect = tip.getBoundingClientRect();
        const tw = tipRect.width || 235;
        const th = tipRect.height || 120;
        const x = Math.max(8, Math.min(window.innerWidth - tw - 8, rect.left + rect.width / 2 - tw / 2));
        let y = rect.top - th - 8;
        if (y < 8) {
          y = Math.min(window.innerHeight - th - 8, rect.bottom + 8);
        }
        tip.style.left = `${Math.round(x)}px`;
        tip.style.top = `${Math.round(y)}px`;
      }

      function formatCursorCostText(obj, { en = false, headerTitle = '', modelName = '', poolName = '', isModelRow = false } = {}) {
        const exactTotal = taFormatUsd(obj?.costUsd || 0, { mode: 'exact' });
        const exactIn = taFormatUsd(obj?.inCostUsd || 0, { mode: 'exact' });
        const exactCache = taFormatUsd(obj?.cacheCostUsd || 0, { mode: 'exact' });
        const exactOut = taFormatUsd(obj?.outCostUsd || 0, { mode: 'exact' });
        const rate = isModelRow ? taResolveModelPricing(modelName, poolName) : null;
        const hdr = headerTitle || (en ? 'Est. Public API Cost' : '参考官方 API 估价');
        let note = '';
        if (rate?.custom) {
          note = en
            ? 'Custom tokenPricing override active (reference only).'
            : '已应用 user/config.json 自定义单价（仅供参考）';
        } else if (obj?.hasApproxCost) {
          note = en
            ? 'Internal codenames use equivalent Pro/Flash public rates. Reference only.'
            : '内部代号模型按同档旗舰/Flash公开费率近似折算；订阅制无需按量付费，仅供参考';
        } else {
          note = en
            ? 'Offline estimate from standard public API rates. Reference only.'
            : '按官方公开 API 标准单价离线被动折算；订阅制无需按量付费，仅供参考';
        }
        const lines = [
          `${hdr}：≈ ${exactTotal}`,
          `${en ? 'Uncached In' : '新输入'} (${taFormatCompact(obj?.inTok || 0)})：${exactIn}`,
          `${en ? 'Cache Read' : '缓存读取'} (${taFormatCompact(obj?.cacheRead || 0)})：${exactCache}`,
          `${en ? 'Output (+Think)' : '输出含思考'} (${taFormatCompact(obj?.outTok || 0)})：${exactOut}`
        ];
        if (rate) {
          lines.push(`${en ? 'Rate ($/1M)' : '单价 ($/百万)'}：$${rate.in} / $${rate.cache} / $${rate.out}`);
        }
        lines.push(note);
        return lines.join('\n');
      }

      function showPanelRichTooltip(anchor, clientX, clientY) {
        if (!anchor || !anchor.isConnected || !tabActive) return;
        const kind = anchor.getAttribute('data-ag-tip-kind') || '';
        if (!kind) return;
        const tip = ensureCursorTip();
        if (!tip) return;
        if (hmTooltipVisible) {
          hmTooltipVisible = false;
          activeHmCell = null;
          const hmTip = document.getElementById(HM_TOOLTIP_ID);
          if (hmTip && hmTip.getAttribute('data-visible') !== '0') hmTip.setAttribute('data-visible', '0');
        }
        const en = isUiEnglish();
        let text = '';
        if (kind === 'kpi-cost') {
          const vm = getOrComputeViewModel();
          if (!vm?.kpi) return;
          text = formatCursorCostText(vm.kpi, { en });
        } else if (kind === 'model-cost') {
          const key = anchor.getAttribute('data-ag-tip-key') || '';
          const vm = getOrComputeViewModel();
          const m = vm?.models?.find((x) => x.key === key);
          if (!m) return;
          const isModelGroup = uiState.modelGroup === 'model';
          const dispName = !isModelGroup && m.key === 'Claude' ? 'Claude & GPT' : m.key;
          text = formatCursorCostText(m, {
            en,
            headerTitle: dispName,
            modelName: m.key,
            poolName: m.pool,
            isModelRow: isModelGroup
          });
        } else if (kind === 'metric') {
          const mKey = anchor.getAttribute('data-metric') || 'weighted';
          const metaMap = en
            ? {
                weighted: ['Equiv. Cost (Default)', 'Uncached In × 1 + Cache Read × 0.1 + Output (+Think) × 6', 'Weights cache savings (0.1×) and expensive generation (6×) to reflect true compute pressure.'],
                total: ['Total Tokens', 'Uncached In + Cache Read + Output (+Think)', 'Gross token throughput processed across all turns including cached context.'],
                billable: ['Net New Usage', 'Uncached In + Output (+Think)', 'Excludes reused prompt cache hits, showing strictly newly sent & generated tokens.'],
                calls: ['API Calls', 'Total LLM inference requests', 'Includes multi-step tool loops and background subagent turns.']
              }
            : {
                weighted: ['等效成本（默认主指标）', '新输入 × 1 + 缓存读取 × 0.1 + 输出(含思考) × 6', '综合折算缓存省钱（0.1倍）与生成昂贵（6倍），最贴近真实额度压力。'],
                total: ['总 Token 数', '新输入 + 缓存读取 + 输出(含思考)', '模型单轮吞吐的全部上下文与回复账面总字数（含历史缓存重读）。'],
                billable: ['净增消耗', '新输入 + 输出(含思考)', '剔除缓存命中复用后，真正新喂给模型与新生成的内容净增量。'],
                calls: ['调用次数', '大模型实际推理请求轮数', '每次工具调用往返或子 Agent 思考均计为独立推理调用。']
              };
          const [tHdr, tFormula, tDesc] = metaMap[mKey] || metaMap.weighted;
          text = `${tHdr}\n${tFormula}\n${tDesc}`;
        } else {
          return;
        }
        if (tip.textContent !== text) {
          tip.textContent = text;
        }
        activeCursorAnchor = anchor;
        cursorTipVisible = true;
        if (tip.style.display !== 'block') {
          tip.style.display = 'block';
        }
        cursorTipW = tip.offsetWidth || 240;
        cursorTipH = tip.offsetHeight || 90;
        bindHmGlobalListeners();
        if (!Number.isFinite(clientX) && lastCursorX === 0 && lastCursorY === 0) {
          const r = anchor.getBoundingClientRect();
          placeCursorTip(r.left + r.width / 2, r.bottom);
        } else {
          placeCursorTip(clientX, clientY);
        }
      }

      function showHmTooltipForCell(cell) {
        if (!cell || !cell.isConnected || !tabActive) return;
        const dt = cell.getAttribute('data-hm-date') || '';
        const d = hmDayByDate.get(dt);
        if (!d) return;
        const tip = ensureHmTooltip();
        if (!tip) return;
        const en = isUiEnglish();
        const cRate = taCalcCacheRate(d);
        const cRateStr = cRate !== null ? `${(cRate * 100).toFixed(1)}%` : '--';
        tip.innerHTML =
          `<div class="ag-ta-tt-hdr ag-ta-mono">` +
          `  <span>${esc(d.date)}</span>` +
          `  <span style="color:var(--ag-ta-primary);">${esc(taFormatMetricVal(d, uiState.metric))}</span>` +
          `</div>` +
          (d.calls > 0
            ? `<div class="ag-ta-tt-row"><span>${en ? 'Equiv. Cost' : '等效成本'}</span><strong class="ag-ta-mono">${taFormatCompact(d.weighted)}</strong></div>` +
              `<div class="ag-ta-tt-row"><span>${en ? 'Total Tokens' : '总 Token 数'}</span><strong class="ag-ta-mono">${taFormatCompact(d.total)}</strong></div>` +
              `<div class="ag-ta-tt-row"><span>${en ? 'Est. API Cost' : '参考 API 估价'}</span><strong class="ag-ta-mono" style="color:var(--ag-ta-primary);">≈ ${taFormatUsd(d.costUsd || 0, { mode: 'pill' })}</strong></div>` +
              `<div class="ag-ta-tt-row"><span>${en ? 'Uncached / Cache / Out' : '新入 / 缓读 / 出'}</span><strong class="ag-ta-mono">${taFormatCompact(d.inTok)} / ${taFormatCompact(d.cacheRead)} / ${taFormatCompact(d.outTok)}</strong></div>` +
              `<div class="ag-ta-tt-row"><span>${en ? 'Calls / Cache Hit' : '调用 / 缓存命中'}</span><strong class="ag-ta-mono">${en ? d.calls : `${d.calls} 次`} · ${cRateStr}</strong></div>` +
              (d.topProject
                ? `<div class="ag-ta-tt-row" style="margin-top:4px;padding-top:4px;border-top:1px solid var(--ag-ta-border);"><span>${en ? 'Top Project' : '主力项目'}</span><strong>${esc(d.topProject)}</strong></div>`
                : '')
            : `<div style="color:var(--ag-ta-muted);">${en ? 'No local usage recorded on this day' : '当日无本地调用记录'}</div>`);
        activeHmCell = cell;
        hmTooltipVisible = true;
        bindHmGlobalListeners();
        tip.setAttribute('data-visible', '1');
        positionHmTooltip(tip, cell);
      }

      function ensurePanelSkeleton(panel) {
        const en = isUiEnglish();
        const wantLang = en ? 'en' : 'zh';
        if (panel.dataset.agSkeletonReady === '1' && panel.dataset.agSkeletonLang === wantLang) return;
        panel.dataset.agSkeletonReady = '1';
        panel.dataset.agSkeletonLang = wantLang;
        panel.innerHTML = `
      <div class="ag-ta-wrap">
        <div class="ag-ta-hdr">
          <div>
            <div class="ag-ta-title-row">
              <h1 class="ag-ta-h1">${en ? 'Token Usage Analytics' : 'Token 消耗分析'}</h1>
              <span id="ag-ta-header-badge" class="ag-ta-pill-meta ag-ta-mono">${en ? 'Pending' : '待同步'}</span>
            </div>
            <p class="ag-ta-sub" title="${
              en
                ? 'Read-only scan of local ~/.gemini/antigravity/conversations/*.db &amp; conversation_summaries.db with zero external network requests'
                : '数据源：只读扫描本机 ~/.gemini/antigravity/conversations/*.db 与 conversation_summaries.db，零外部网络请求'
            }">${
              en
                ? 'No active official API queries — passively computed offline from local databases to minimize account risk'
                : '不主动查询官方接口，仅识别本地数据库进行离线被动计算，降低违规风险'
            }</p>
          </div>
          <div class="ag-ta-controls">
            <div class="ag-ta-seg" id="ag-ta-metric-sw">
              <button type="button" class="ag-ta-seg-btn active" data-metric="weighted" data-ag-tip-kind="metric">${en ? 'Equiv. Cost' : '等效成本'}</button>
              <button type="button" class="ag-ta-seg-btn" data-metric="total" data-ag-tip-kind="metric">${en ? 'Total Tokens' : '总 Token 数'}</button>
              <button type="button" class="ag-ta-seg-btn" data-metric="billable" data-ag-tip-kind="metric">${en ? 'Net New' : '净增消耗'}</button>
              <button type="button" class="ag-ta-seg-btn" data-metric="calls" data-ag-tip-kind="metric">${en ? 'Calls' : '调用次数'}</button>
            </div>
            <div class="ag-ta-seg" id="ag-ta-range-sw">
              <button type="button" class="ag-ta-seg-btn" data-range="1">${en ? 'Today' : '今日'}</button>
              <button type="button" class="ag-ta-seg-btn" data-range="7">${en ? '7D' : '7天'}</button>
              <button type="button" class="ag-ta-seg-btn active" data-range="30">${en ? '30D' : '30天'}</button>
              <button type="button" class="ag-ta-seg-btn" data-range="90">${en ? '90D' : '90天'}</button>
              <button type="button" class="ag-ta-seg-btn" data-range="365">${en ? 'All' : '全部'}</button>
            </div>
            <button type="button" id="ag-ta-refresh-btn" class="ag-ta-refresh" title="${
              en
                ? 'Click for incremental refresh; Shift+Click to rebuild full cache'
                : '点击增量刷新；按住 Shift 点击强制忽略磁盘缓存全量重算'
            }">${en ? 'Refresh' : '刷新'}</button>
          </div>
        </div>

        <div id="ag-ta-filters-bar" class="ag-ta-filters-bar" data-active="0">
          <span class="ag-ta-filters-lbl">${en ? 'Active Filters:' : '当前联动筛选：'}</span>
          <div id="ag-ta-filter-pills" class="ag-ta-filter-pills">
            <span class="ag-ta-filter-placeholder">${
              en
                ? 'No active filters (click any date, model, scenario, or project below to cross-filter)'
                : '暂无筛选条件（点击下方日期、模型、场景或项目即可联动过滤）'
            }</span>
          </div>
          <button type="button" id="ag-ta-clear-filters" class="ag-ta-clear-btn" disabled tabindex="-1">${en ? 'Clear All' : '清除全部'}</button>
        </div>

        <div id="ag-ta-status-banner" class="ag-ta-banner" hidden></div>

        <div id="ag-ta-kpi-grid" class="ag-ta-kpis"></div>

        <section class="ag-ta-card">
          <div class="ag-ta-card-head">
            <div>
              <h2 class="ag-ta-card-h2">${en ? 'Daily Activity' : '按日消耗记录'}</h2>
              <p class="ag-ta-card-desc">${
                en
                  ? 'Hover to inspect daily breakdown; click any day to cross-filter models, scenarios, and sessions'
                  : '悬停查看单日详情，点击任意日期格子可联动过滤下方模型、场景与会话'
              }</p>
            </div>
            <div class="ag-ta-controls">
              <div class="ag-ta-seg" id="ag-ta-daily-sw">
                <button type="button" class="ag-ta-seg-btn active" data-dmode="heatmap">${en ? 'Heatmap' : '贡献网格'}</button>
                <button type="button" class="ag-ta-seg-btn" data-dmode="bars">${en ? '14D Trend' : '近14日趋势'}</button>
              </div>
              <div id="ag-ta-hm-legend" class="ag-ta-hm-legend" data-hidden="0">
                <span>${en ? 'Less' : '少'}</span>
                <span class="ag-ta-hm-sw" data-lvl="0"></span>
                <span class="ag-ta-hm-sw" data-lvl="1"></span>
                <span class="ag-ta-hm-sw" data-lvl="2"></span>
                <span class="ag-ta-hm-sw" data-lvl="3"></span>
                <span class="ag-ta-hm-sw" data-lvl="4"></span>
                <span>${en ? 'More' : '多'}</span>
              </div>
            </div>
          </div>
          <div class="ag-ta-daily-stage">
            <div id="ag-ta-hm-wrap" class="ag-ta-hm-scroll">
              <div class="ag-ta-hm-inner">
                <div id="ag-ta-hm-months" class="ag-ta-hm-months"></div>
                <div class="ag-ta-hm-body">
                  <div class="ag-ta-hm-days">${
                    en
                      ? '<span>Mon</span><span>Wed</span><span>Fri</span><span>Sun</span>'
                      : '<span>一</span><span>三</span><span>五</span><span>日</span>'
                  }</div>
                  <div id="ag-ta-hm-grid" class="ag-ta-hm-grid"></div>
                </div>
              </div>
            </div>
            <div id="ag-ta-bars-wrap" hidden>
              <div id="ag-ta-bars-chart" class="ag-ta-bars-chart"></div>
              <div class="ag-ta-legend" style="justify-content:flex-end;border-top:none;margin-top:4px;padding-top:4px;">
                <span class="ag-ta-legend-item"><span class="ag-ta-swatch ag-ta-seg-in"></span>${en ? 'Uncached In' : '新输入'}</span>
                <span class="ag-ta-legend-item"><span class="ag-ta-swatch ag-ta-seg-cache"></span>${en ? 'Cache Read' : '缓存读取'}</span>
                <span class="ag-ta-legend-item"><span class="ag-ta-swatch ag-ta-seg-out"></span>${en ? 'Output (+Think)' : '输出（含思考）'}</span>
              </div>
            </div>
          </div>
          <div id="ag-ta-daily-footer" class="ag-ta-foot"></div>
        </section>

        <section class="ag-ta-split">
          <div class="ag-ta-card ag-ta-card-col">
            <div class="ag-ta-card-head">
              <div>
                <h2 class="ag-ta-card-h2">${en ? 'By Model' : '按模型统计'}</h2>
                <p id="ag-ta-model-desc" class="ag-ta-card-desc">${
                  en ? 'Calls / Cache Hit / Usage / Est. API $ / Share / Pool' : '调用次数/缓存命中/消耗量/参考API价/占比/配额池'
                }</p>
              </div>
              <div class="ag-ta-seg" id="ag-ta-model-sw">
                <button type="button" class="ag-ta-seg-btn active" data-mg="model">${en ? 'Model' : '具体模型'}</button>
                <button type="button" class="ag-ta-seg-btn" data-mg="pool">${en ? 'Quota Pool' : '配额池'}</button>
              </div>
            </div>
            <div id="ag-ta-model-list" class="ag-ta-list ag-ta-list--model"></div>
            <div class="ag-ta-legend">
              <span class="ag-ta-legend-item"><span class="ag-ta-swatch ag-ta-seg-in"></span>${en ? 'Uncached In' : '新输入'}</span>
              <span class="ag-ta-legend-item"><span class="ag-ta-swatch ag-ta-seg-cache"></span>${en ? 'Cache Hit' : '缓存命中'}</span>
              <span class="ag-ta-legend-item"><span class="ag-ta-swatch ag-ta-seg-think"></span>${en ? 'Thinking' : '思考'}</span>
              <span class="ag-ta-legend-item"><span class="ag-ta-swatch ag-ta-seg-out"></span>${en ? 'Response' : '正文回复'}</span>
            </div>
          </div>

          <div class="ag-ta-card ag-ta-card-col">
            <div class="ag-ta-card-head">
              <div>
                <h2 class="ag-ta-card-h2">${en ? 'By Scenario' : '按场景统计'}</h2>
                <p class="ag-ta-card-desc">${
                  en ? 'Tools / Subagents / Chat / Planning / Compaction' : '工具执行/子 Agent/对话/规划/压缩'
                }</p>
              </div>
              <span class="ag-ta-seg ag-ta-seg--static" title="${
                en
                  ? 'Computed purely from local conversations/*.db files; excludes unpersisted cloud background tasks'
                  : '所有数字来自本机已落盘的 conversations/*.db，不含未落盘的云端静默后台任务'
              }">
                <span class="ag-ta-seg-chip">${en ? 'Local DB Scope' : '本地轨迹口径'}</span>
              </span>
            </div>
            <div id="ag-ta-scenario-list" class="ag-ta-list ag-ta-list--scen"></div>
            <div class="ag-ta-foot">
              <span>${
                en ? 'Counts persisted local trajectories only; click any row to filter' : '仅统计本地已落盘对话轨迹；点击场景行可联动筛选'
              }</span>
            </div>
          </div>
        </section>

        <section class="ag-ta-card">
          <div class="ag-ta-card-head">
            <div>
              <h2 class="ag-ta-card-h2">${en ? 'Sessions &amp; Projects' : '按会话与项目统计'}</h2>
              <p class="ag-ta-card-desc">${
                en
                  ? 'Case-normalized project grouping with <span class="ag-ta-mono">/tmp</span> folding and expandable subagent trees'
                  : '同名项目已合并大小写并折叠 <span class="ag-ta-mono">/tmp</span>，支持父会话展开子 Agent 轨迹'
              }</p>
            </div>
            <div class="ag-ta-seg" id="ag-ta-explorer-sw">
              <button type="button" class="ag-ta-seg-btn active" data-emode="sessions">${en ? 'Sessions' : '会话明细'}</button>
              <button type="button" class="ag-ta-seg-btn" data-emode="projects">${en ? 'Projects' : '项目汇总'}</button>
            </div>
          </div>

          <div id="ag-ta-project-chips" class="ag-ta-chips"></div>

          <div class="ag-ta-toolbar">
            <div class="ag-ta-search-wrap">
              <svg class="ag-ta-search-icon" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
              <input id="ag-ta-search-input" class="ag-ta-input" type="text" placeholder="${
                en ? 'Search session title, project, or ID…' : '搜索会话标题、项目名或 ID…'
              }" />
            </div>
            <select id="ag-ta-sort-select" class="ag-ta-select">
              <option value="metric">${en ? 'Sort: Active Metric' : '排序：按当前指标'}</option>
              <option value="weighted">${en ? 'Sort: Equiv. Cost' : '排序：等效成本'}</option>
              <option value="total">${en ? 'Sort: Total Tokens' : '排序：总 Token 数'}</option>
              <option value="inTok">${en ? 'Sort: Uncached Input' : '排序：未缓存输入'}</option>
              <option value="outTok">${en ? 'Sort: Output Tokens' : '排序：输出 Tokens'}</option>
              <option value="calls">${en ? 'Sort: API Calls' : '排序：调用次数'}</option>
              <option value="lowCache">${en ? 'Sort: Low Cache Hit' : '排序：低缓存命中优先'}</option>
              <option value="recent">${en ? 'Sort: Most Recent' : '排序：最近活跃'}</option>
            </select>
            <label class="ag-ta-check-lbl">
              <input id="ag-ta-lowcache-cb" type="checkbox" />
              <span>${en ? 'Low Cache (&lt;80%)' : '仅低缓存预警 (&lt;80%)'}</span>
            </label>
          </div>

          <div id="ag-ta-sessions-wrap" class="ag-ta-table-wrap">
            <table class="ag-ta-table">
              <thead>
                <tr>
                  <th>${en ? 'Session / Project' : '会话 / 项目'}</th>
                  <th>${en ? 'Top Model &amp; Scenario' : '主力模型 &amp; 场景'}</th>
                  <th class="ag-ta-num">${en ? 'Calls' : '调用'}</th>
                  <th class="ag-ta-num">${en ? 'Usage &amp; Mix' : '消耗与构成'}</th>
                  <th class="ag-ta-num">${en ? 'Cache Hit' : '缓存命中'}</th>
                  <th class="ag-ta-num">${en ? 'Last Active' : '最近活跃'}</th>
                </tr>
              </thead>
              <tbody id="ag-ta-sessions-tbody"></tbody>
            </table>
          </div>

          <div id="ag-ta-projects-wrap" class="ag-ta-proj-grid" hidden></div>
        </section>
      </div>
    `;

        panel.querySelectorAll('#ag-ta-metric-sw .ag-ta-seg-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            uiState.metric = btn.getAttribute('data-metric') || 'weighted';
            renderPanel();
          });
        });
        panel.querySelectorAll('#ag-ta-range-sw .ag-ta-seg-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            const nextRange = Number(btn.getAttribute('data-range') || 30);
            uiState.rangeDays = nextRange;
            if (uiState.selectedDate && !taIsDateInRange(uiState.selectedDate, nextRange, dataState.payload?.nowSec)) {
              uiState.selectedDate = null;
            }
            renderPanel();
          });
        });
        panel.querySelectorAll('#ag-ta-daily-sw .ag-ta-seg-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            uiState.dailyMode = btn.getAttribute('data-dmode') || 'heatmap';
            renderPanel();
          });
        });
        panel.querySelectorAll('#ag-ta-model-sw .ag-ta-seg-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            uiState.modelGroup = btn.getAttribute('data-mg') || 'model';
            uiState.selectedModel = null;
            renderPanel();
          });
        });
        panel.querySelectorAll('#ag-ta-explorer-sw .ag-ta-seg-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            uiState.explorerMode = btn.getAttribute('data-emode') || 'sessions';
            renderPanel();
          });
        });
        panel.querySelector('#ag-ta-refresh-btn')?.addEventListener('click', (ev) => {
          void fetchTokenAnalytics(ev?.shiftKey ? 'hard' : true);
        });
        panel.querySelector('#ag-ta-clear-filters')?.addEventListener('click', () => {
          uiState.selectedDate = null;
          uiState.selectedProject = 'ALL';
          uiState.selectedModel = null;
          uiState.selectedScenario = null;
          renderPanel();
        });
        panel.querySelector('#ag-ta-search-input')?.addEventListener('input', (e) => {
          uiState.search = e.target.value || '';
          if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
          searchDebounceTimer = setTimeout(() => {
            searchDebounceTimer = null;
            renderExplorerOnly();
          }, 80);
        });
        panel.querySelector('#ag-ta-sort-select')?.addEventListener('change', (e) => {
          uiState.sort = e.target.value || 'metric';
          renderExplorerOnly();
        });
        panel.querySelector('#ag-ta-lowcache-cb')?.addEventListener('change', (e) => {
          uiState.onlyLowCache = Boolean(e.target.checked);
          renderExplorerOnly();
        });
        panel.addEventListener('scroll', hideHmTooltip, { passive: true });
        panel.addEventListener('wheel', hideHmTooltip, { passive: true });
        panel.querySelector('#ag-ta-hm-wrap')?.addEventListener('scroll', hideHmTooltip, { passive: true });
        const handlePanelTipHover = (ev) => {
          const t = ev.target instanceof Element ? ev.target : null;
          if (!t) return;
          const richEl = t.closest('[data-ag-tip-kind]');
          if (richEl && panel.contains(richEl)) {
            showPanelRichTooltip(richEl, ev.clientX, ev.clientY);
            return;
          }
          const cell = t.closest('.ag-ta-hm-cell');
          if (cell && panel.contains(cell)) {
            showHmTooltipForCell(cell);
          }
        };
        const handlePanelTipOut = (ev) => {
          if (!cursorTipVisible || !activeCursorAnchor) return;
          const rel = ev.relatedTarget instanceof Element ? ev.relatedTarget : null;
          if (!rel || !activeCursorAnchor.contains(rel)) {
            const nextRich = rel ? rel.closest('[data-ag-tip-kind]') : null;
            if (nextRich && panel.contains(nextRich)) {
              showPanelRichTooltip(nextRich, ev.clientX, ev.clientY);
            } else {
              hideCursorTip();
            }
          }
        };
        panel.addEventListener('pointerover', handlePanelTipHover);
        panel.addEventListener('mouseover', handlePanelTipHover);
        panel.addEventListener('pointerout', handlePanelTipOut);
        panel.addEventListener('mouseout', handlePanelTipOut);
        panel.addEventListener('mouseleave', hideHmTooltip);
        const hmGrid = panel.querySelector('#ag-ta-hm-grid');
        if (hmGrid) {
          hmGrid.addEventListener('pointerleave', hideHmTooltip);
          hmGrid.addEventListener('mouseleave', hideHmTooltip);
          hmGrid.addEventListener('click', (ev) => {
            const cell = ev.target instanceof Element ? ev.target.closest('.ag-ta-hm-cell') : null;
            if (!cell) return;
            const dt = cell.getAttribute('data-hm-date');
            if (!dt) return;
            hideHmTooltip();
            uiState.selectedDate = uiState.selectedDate === dt ? null : dt;
            renderPanel();
          });
        }
        if (typeof ResizeObserver === 'function' && !panel._agTaResizeObs) {
          const ro = new ResizeObserver(() => scheduleTaFadeSync(panel));
          ro.observe(panel);
          panel._agTaResizeObs = ro;
        }
      }

      let fadeSyncRaf = null;
      function syncTaFadeOverflow(panel) {
        if (!panel || panel.hidden) return;
        const els = panel.querySelectorAll(
          '.ag-ta-row-name > span:first-child:not(.ag-ta-swatch), .ag-ta-row-label, .ag-ta-sess-title, .ag-ta-model-cell'
        );
        for (let i = 0; i < els.length; i += 1) {
          const el = els[i];
          const overflows = el.clientWidth > 0 && el.scrollWidth - el.clientWidth > 1;
          el.classList.toggle('is-overflowing', overflows);
        }
      }
      function scheduleTaFadeSync(panel) {
        if (disposed) return;
        if (fadeSyncRaf) cancelAnimationFrame(fadeSyncRaf);
        fadeSyncRaf = requestAnimationFrame(() => {
          fadeSyncRaf = null;
          if (!disposed) syncTaFadeOverflow(panel);
        });
      }

      function syncPanelSwitchers(panel) {
        panel.querySelectorAll('#ag-ta-metric-sw .ag-ta-seg-btn').forEach((b) => {
          b.classList.toggle('active', b.getAttribute('data-metric') === uiState.metric);
        });
        panel.querySelectorAll('#ag-ta-range-sw .ag-ta-seg-btn').forEach((b) => {
          b.classList.toggle('active', Number(b.getAttribute('data-range')) === uiState.rangeDays);
        });
        panel.querySelectorAll('#ag-ta-daily-sw .ag-ta-seg-btn').forEach((b) => {
          b.classList.toggle('active', b.getAttribute('data-dmode') === uiState.dailyMode);
        });
        panel.querySelectorAll('#ag-ta-model-sw .ag-ta-seg-btn').forEach((b) => {
          b.classList.toggle('active', b.getAttribute('data-mg') === uiState.modelGroup);
        });
        const modelDescEl = panel.querySelector('#ag-ta-model-desc');
        if (modelDescEl) {
          const en = isUiEnglish();
          modelDescEl.textContent =
            uiState.modelGroup === 'pool'
              ? en
                ? 'Calls / Cache Hit / Usage / Est. API $ / Share'
                : '调用次数/缓存命中/消耗量/参考API价/占比'
              : en
                ? 'Calls / Cache Hit / Usage / Est. API $ / Share / Pool'
                : '调用次数/缓存命中/消耗量/参考API价/占比/配额池';
        }
        panel.querySelectorAll('#ag-ta-explorer-sw .ag-ta-seg-btn').forEach((b) => {
          b.classList.toggle('active', b.getAttribute('data-emode') === uiState.explorerMode);
        });
        const hmWrap = panel.querySelector('#ag-ta-hm-wrap');
        const hmLeg = panel.querySelector('#ag-ta-hm-legend');
        const barsWrap = panel.querySelector('#ag-ta-bars-wrap');
        if (hmWrap) hmWrap.hidden = uiState.dailyMode !== 'heatmap';
        if (hmLeg) hmLeg.setAttribute('data-hidden', uiState.dailyMode !== 'heatmap' ? '1' : '0');
        if (barsWrap) barsWrap.hidden = uiState.dailyMode !== 'bars';

        const sessWrap = panel.querySelector('#ag-ta-sessions-wrap');
        const projWrap = panel.querySelector('#ag-ta-projects-wrap');
        if (sessWrap) sessWrap.hidden = uiState.explorerMode !== 'sessions';
        if (projWrap) projWrap.hidden = uiState.explorerMode !== 'projects';

        const searchInput = panel.querySelector('#ag-ta-search-input');
        if (searchInput && searchInput.value !== uiState.search) searchInput.value = uiState.search;
        const sortSelect = panel.querySelector('#ag-ta-sort-select');
        if (sortSelect && sortSelect.value !== uiState.sort) sortSelect.value = uiState.sort;
        const lowCacheCb = panel.querySelector('#ag-ta-lowcache-cb');
        if (lowCacheCb && lowCacheCb.checked !== uiState.onlyLowCache) lowCacheCb.checked = uiState.onlyLowCache;
      }

      function renderExplorerSections(panel, vm) {
        const en = isUiEnglish();
        const projects = dataState.payload?.projects || [];
        const chipsEl = panel.querySelector('#ag-ta-project-chips');
        if (chipsEl) {
          const chipList = [{ key: 'ALL', name: en ? 'All Projects' : '全部项目' }, ...projects];
          chipsEl.innerHTML = chipList
            .map(
              (p) =>
                `<button type="button" class="ag-ta-chip ${uiState.selectedProject === p.key ? 'active' : ''}" data-proj-key="${esc(p.key)}">${esc(p.name)}</button>`
            )
            .join('');
          chipsEl.querySelectorAll('[data-proj-key]').forEach((btn) => {
            btn.addEventListener('click', () => {
              uiState.selectedProject = btn.getAttribute('data-proj-key') || 'ALL';
              renderPanel();
            });
          });
        }

        const tbody = panel.querySelector('#ag-ta-sessions-tbody');
        if (tbody) {
          if (!vm || vm.sessions.length === 0) {
            tbody.innerHTML = `<tr><td colspan="6" class="ag-ta-empty">${
              dataState.loading
                ? en
                  ? 'Scanning local conversation databases…'
                  : '正在扫描本地会话数据库…'
                : en
                  ? 'No matching sessions for current filters'
                  : '当前筛选条件下没有匹配的会话记录'
            }</td></tr>`;
          } else {
            const rowsHtml = [];
            for (const s of vm.sessions.slice(0, 80)) {
              const hasKids = s.children.length > 0;
              const isExp = uiState.expandedIds.has(s.id);
              const tot = Math.max(1, s.total);
              const inP = (s.inTok / tot) * 100;
              const cP = (s.cacheRead / tot) * 100;
              const oP = Math.max(0, 100 - inP - cP);
              const rateText = s.cacheRate !== null ? `${(s.cacheRate * 100).toFixed(1)}%` : '--';
              const scenLabel = taGetScenarioLabel(s.primaryScenario);
              const subCnt = s.subagentChildCount ?? s.children.filter((x) => !x.isSideQuestion).length;
              const btwCnt = s.btwChildCount ?? s.children.filter((x) => x.isSideQuestion).length;
              let kidsBadgeText = '';
              if (subCnt > 0 && btwCnt > 0) {
                kidsBadgeText = en
                  ? `+${subCnt} subagent${subCnt > 1 ? 's' : ''} · ${btwCnt} /btw`
                  : `含 ${subCnt} 个子 Agent · ${btwCnt} 条支线`;
              } else if (subCnt > 0) {
                kidsBadgeText = en
                  ? `+${subCnt} subagent${subCnt > 1 ? 's' : ''}`
                  : `含 ${subCnt} 个子 Agent`;
              } else if (btwCnt > 0) {
                kidsBadgeText = en ? `+${btwCnt} /btw` : `含 ${btwCnt} 条支线 (/btw)`;
              }

              rowsHtml.push(
                `<tr>` +
                  `<td class="ag-ta-sess-td"><div class="ag-ta-sess-cell">` +
                  (hasKids
                    ? `<button type="button" class="ag-ta-exp-btn" data-toggle-sub="${esc(s.id)}">${isExp ? '▾' : '▸'}</button>`
                    : `<span class="ag-ta-exp-pad"></span>`) +
                  `<div style="min-width:0;flex:1 1 auto;">` +
                  `<div class="ag-ta-sess-title" title="${esc(s.title)}">${esc(s.title)}</div>` +
                  `<div class="ag-ta-sess-tags">` +
                  `<span class="ag-ta-badge ag-ta-mono" title="${esc(s.projectName)}">${esc(s.projectName)}</span>` +
                  (s.source === 'cli' ? `<span class="ag-ta-badge ag-ta-mono">CLI</span>` : '') +
                  (kidsBadgeText ? `<span class="ag-ta-sub-badge">${kidsBadgeText}</span>` : '') +
                  `<span class="ag-ta-mono" style="color:var(--ag-ta-muted);font-size:11px;">${esc(s.id.slice(0, 8))}</span>` +
                  `</div></div></div></td>` +
                  `<td class="ag-ta-model-td">` +
                  `<div class="ag-ta-model-cell" title="${esc(s.primaryModel || '--')}">${esc(s.primaryModel || '--')}</div>` +
                  `<div style="color:var(--ag-ta-muted);font-size:11px;margin-top:2px;">${esc(scenLabel)}</div>` +
                  `</td>` +
                  `<td class="ag-ta-num ag-ta-mono">${s.calls}</td>` +
                  `<td class="ag-ta-num">` +
                  `<div class="ag-ta-mono" style="font-weight:600;">${esc(taFormatMetricVal(s, uiState.metric))}</div>` +
                  `<div class="ag-ta-mini-bar" title="${
                    en
                      ? `In ${taFormatCompact(s.inTok)} · Cache ${taFormatCompact(s.cacheRead)} · Out ${taFormatCompact(s.outTok)}`
                      : `新入 ${taFormatCompact(s.inTok)} · 缓读 ${taFormatCompact(s.cacheRead)} · 出 ${taFormatCompact(s.outTok)}`
                  }">` +
                  `<div class="ag-ta-seg-in" style="width:${inP}%"></div>` +
                  `<div class="ag-ta-seg-cache" style="width:${cP}%"></div>` +
                  `<div class="ag-ta-seg-out" style="width:${oP}%"></div>` +
                  `</div>` +
                  `</td>` +
                  `<td class="ag-ta-num ag-ta-mono"><span class="${s.lowCacheWarning ? 'ag-ta-lowcache' : ''}">${rateText}</span></td>` +
                  `<td class="ag-ta-num ag-ta-mono" style="color:var(--ag-ta-muted);">${esc(fmtLastActive(s.lastTs))}</td>` +
                  `</tr>`
              );

              if (hasKids && isExp) {
                for (const c of s.children) {
                  const cRate = c.cacheRate !== null ? `${(c.cacheRate * 100).toFixed(1)}%` : '--';
                  const rowKindLabel = c.isSideQuestion
                    ? en
                      ? 'Side Question'
                      : '支线提问'
                    : en
                      ? 'Subagent'
                      : '子轨迹';
                  rowsHtml.push(
                    `<tr class="ag-ta-subrow">` +
                      `<td class="ag-ta-sess-td" style="padding-left:24px;">` +
                      `<div style="display:flex;align-items:center;gap:6px;max-width:100%;min-width:0;">` +
                      `<span style="color:var(--ag-ta-muted);">↳</span>` +
                      `<span class="ag-ta-badge ag-ta-mono">${esc(c.isSideQuestion ? '/btw' : c.agentName)}</span>` +
                      `<span style="color:var(--ag-ta-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc(c.title)}">${esc(c.title)}</span>` +
                      `</div></td>` +
                      `<td class="ag-ta-model-td" style="color:var(--ag-ta-muted);"><div class="ag-ta-model-cell" title="${esc(c.primaryModel || '--')}">${esc(c.primaryModel || '--')}</div></td>` +
                      `<td class="ag-ta-num ag-ta-mono" style="color:var(--ag-ta-muted);">${c.calls}</td>` +
                      `<td class="ag-ta-num ag-ta-mono" style="color:var(--ag-ta-muted);">${esc(taFormatMetricVal(c, uiState.metric))}</td>` +
                      `<td class="ag-ta-num ag-ta-mono" style="color:var(--ag-ta-muted);">${cRate}</td>` +
                      `<td class="ag-ta-num ag-ta-mono" style="color:var(--ag-ta-muted);">${rowKindLabel}</td>` +
                      `</tr>`
                  );
                }
              }
            }
            tbody.innerHTML = rowsHtml.join('');
            tbody.querySelectorAll('[data-toggle-sub]').forEach((btn) => {
              btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-toggle-sub');
                if (!id) return;
                if (uiState.expandedIds.has(id)) uiState.expandedIds.delete(id);
                else uiState.expandedIds.add(id);
                renderExplorerOnly();
              });
            });
          }
        }

        const projWrap = panel.querySelector('#ag-ta-projects-wrap');
        if (projWrap) {
          if (!vm || vm.projectsSummary.length === 0) {
            projWrap.innerHTML = `<div class="ag-ta-empty" style="grid-column:1/-1;">${
              en ? 'No project data for current filters' : '当前筛选条件下无项目数据'
            }</div>`;
          } else {
            const projSum = Math.max(1, vm.projectsSummary.reduce((acc, p) => acc + taGetMetricVal(p, uiState.metric), 0));
            projWrap.innerHTML = vm.projectsSummary
              .map((p) => {
                const share = (taGetMetricVal(p, uiState.metric) / projSum) * 100;
                const rate = p.cacheRate !== null ? `${(p.cacheRate * 100).toFixed(1)}%` : '--';
                return (
                  `<div class="ag-ta-proj-card" data-proj-card="${esc(p.key)}">` +
                  `  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">` +
                  `    <span class="ag-ta-mono" style="font-weight:600;font-size:13px;">${esc(p.name)}</span>` +
                  `    <span class="ag-ta-mono" style="font-weight:600;color:var(--ag-ta-primary);">${esc(taFormatMetricVal(p, uiState.metric))}</span>` +
                  `  </div>` +
                  `  <div class="ag-ta-track" style="margin:7px 0;"><div class="ag-ta-track-inner" style="width:${Math.max(4, share)}%;background-color:var(--ag-ta-primary);"></div></div>` +
                  `  <div class="ag-ta-mono" style="display:flex;justify-content:space-between;gap:8px;font-size:11.5px;color:var(--ag-ta-muted);">` +
                  `    <span>${
                    en
                      ? `${p.sessionsCount} sess · ${p.subagentCount} sub · ${p.calls} calls`
                      : `${p.sessionsCount} 会话 · ${p.subagentCount} 个子 Agent · ${p.calls} 次`
                  }</span>` +
                  `    <span>${en ? `Cache ${rate} · ${share.toFixed(1)}%` : `缓存 ${rate} · 占 ${share.toFixed(1)}%`}</span>` +
                  `  </div>` +
                  `  <div style="margin-top:5px;font-size:11.5px;color:var(--ag-ta-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${
                    en ? `Top Model: ${esc(p.topModel || '--')}` : `主力模型：${esc(p.topModel || '--')}`
                  }</div>` +
                  `</div>`
                );
              })
              .join('');
            projWrap.querySelectorAll('[data-proj-card]').forEach((card) => {
              card.addEventListener('click', () => {
                uiState.selectedProject = card.getAttribute('data-proj-card') || 'ALL';
                uiState.explorerMode = 'sessions';
                renderPanel();
              });
            });
          }
        }
      }

      function renderExplorerOnly() {
        const panel = document.getElementById(PANEL_ID);
        if (!panel || !dataState.payload) return;
        const vm = getOrComputeViewModel();
        if (!vm) return;
        renderExplorerSections(panel, vm);
        scheduleTaFadeSync(panel);
      }

      function renderPanel() {
        const panel = document.getElementById(PANEL_ID);
        if (!panel || panel.hidden) return;
        const en = isUiEnglish();
        ensurePanelSkeleton(panel);
        syncPanelSwitchers(panel);

        const refreshBtn = panel.querySelector('#ag-ta-refresh-btn');
        if (refreshBtn) {
          refreshBtn.textContent = dataState.loading ? (en ? 'Refreshing…' : '刷新中…') : en ? 'Refresh' : '刷新';
          refreshBtn.disabled = Boolean(dataState.loading);
        }

        const banner = panel.querySelector('#ag-ta-status-banner');
        if (banner) {
          if (dataState.error) {
            banner.hidden = false;
            banner.setAttribute('data-kind', 'error');
            banner.textContent = dataState.error;
          } else if (dataState.loading && !dataState.payload) {
            banner.hidden = false;
            banner.removeAttribute('data-kind');
            banner.textContent = en
              ? 'Scanning all local SQLite conversation trajectories…'
              : '正在从本地 SQLite 增量统计全部会话消耗…';
          } else {
            banner.hidden = true;
          }
        }

        const badge = panel.querySelector('#ag-ta-header-badge');
        const st = dataState.payload?.stats;
        if (badge && st) {
          const warmupSuffix = st.warmupPending ? (en ? ' · warming…' : ' · 预热中…') : '';
          badge.textContent = en
            ? `${st.scannedDbs}/${st.dbCount} DBs · ${st.totalCalls} calls · ${dataState.payload.elapsedMs}ms${warmupSuffix}`
            : `${st.scannedDbs}/${st.dbCount} 会话库 · ${st.totalCalls} 次调用 · ${dataState.payload.elapsedMs}ms${warmupSuffix}`;
        }

        const filterPills = [];
        if (uiState.selectedDate) {
          filterPills.push({
            label: `${en ? 'Date' : '日期'}: ${uiState.selectedDate}`,
            clear: () => {
              uiState.selectedDate = null;
              renderPanel();
            }
          });
        }
        if (uiState.selectedProject !== 'ALL') {
          const pName = dataState.payload?.projects?.find((p) => p.key === uiState.selectedProject)?.name || uiState.selectedProject;
          filterPills.push({
            label: `${en ? 'Project' : '项目'}: ${pName}`,
            clear: () => {
              uiState.selectedProject = 'ALL';
              renderPanel();
            }
          });
        }
        if (uiState.selectedModel) {
          const isPoolSel = uiState.modelGroup === 'pool';
          const dispModelSel =
            isPoolSel && uiState.selectedModel === 'Claude' ? 'Claude & GPT' : uiState.selectedModel;
          filterPills.push({
            label: `${
              isPoolSel ? (en ? 'Quota Pool' : '配额池') : en ? 'Model' : '模型'
            }: ${dispModelSel}`,
            clear: () => {
              uiState.selectedModel = null;
              renderPanel();
            }
          });
        }
        if (uiState.selectedScenario) {
          filterPills.push({
            label: `${en ? 'Scenario' : '场景'}: ${taGetScenarioLabel(uiState.selectedScenario)}`,
            clear: () => {
              uiState.selectedScenario = null;
              renderPanel();
            }
          });
        }

        const fBar = panel.querySelector('#ag-ta-filters-bar');
        const fWrap = panel.querySelector('#ag-ta-filter-pills');
        const fClear = panel.querySelector('#ag-ta-clear-filters');
        if (fBar && fWrap) {
          const hasFilters = filterPills.length > 0;
          fBar.hidden = false;
          fBar.setAttribute('data-active', hasFilters ? '1' : '0');
          if (fClear) {
            fClear.disabled = !hasFilters;
            fClear.tabIndex = hasFilters ? 0 : -1;
          }
          fWrap.innerHTML = '';
          if (!hasFilters) {
            const ph = document.createElement('span');
            ph.className = 'ag-ta-filter-placeholder';
            ph.textContent = en
              ? 'No active filters (click any date, model, scenario, or project below to cross-filter)'
              : '暂无筛选条件（点击下方日期、模型、场景或项目即可联动过滤）';
            fWrap.appendChild(ph);
          } else {
            for (const fp of filterPills) {
              const b = document.createElement('button');
              b.type = 'button';
              b.className = 'ag-ta-filter-pill';
              b.innerHTML = `<span>${esc(fp.label)}</span><span style="opacity:0.65;">×</span>`;
              b.addEventListener('click', fp.clear);
              fWrap.appendChild(b);
            }
          }
        }

        if (!dataState.payload) return;

        const vm = getOrComputeViewModel();
        if (!vm) return;
        const kpi = vm.kpi;
        const metricLabels = en
          ? {
              weighted: 'Equiv. Cost',
              total: 'Total Tokens',
              billable: 'Net New Usage',
              calls: 'API Calls'
            }
          : {
              weighted: '等效成本',
              total: '总 Token 数',
              billable: '净增消耗',
              calls: '调用次数'
            };
        const ratePct = kpi.cacheRate !== null ? (kpi.cacheRate * 100).toFixed(1) : '--';
        const rateTone = kpi.cacheRate !== null ? (kpi.cacheRate >= 0.8 ? 'ok' : 'warn') : '';
        const peakText = kpi.peakDay
          ? `${kpi.peakDay.date.slice(5)} (${taFormatMetricVal(kpi.peakDay, uiState.metric)})`
          : '--';
        const prevTipSpec =
          cursorTipVisible && activeCursorAnchor
            ? {
                kind: activeCursorAnchor.getAttribute('data-ag-tip-kind') || '',
                key: activeCursorAnchor.getAttribute('data-ag-tip-key') || '',
                metric: activeCursorAnchor.getAttribute('data-metric') || ''
              }
            : null;
        const kpiCostValStr = taFormatUsd(kpi.costUsd || 0, { mode: 'pill' });

        const kpiEl = panel.querySelector('#ag-ta-kpi-grid');
        if (kpiEl) {
          kpiEl.innerHTML =
            `<div class="ag-ta-card">` +
            `  <div class="ag-ta-kpi-top">` +
            `    <div class="ag-ta-kpi-main">` +
            `      <div class="ag-ta-kpi-lbl">${esc(metricLabels[uiState.metric])}</div>` +
            `      <div class="ag-ta-kpi-val ag-ta-mono">${esc(taFormatMetricVal(kpi, uiState.metric))}</div>` +
            `    </div>` +
            `    <div class="ag-ta-cost-pill" data-ag-tip-kind="kpi-cost">` +
            `      <span class="ag-ta-cost-pill-lbl">${en ? '≈ API' : '折算约'}</span>` +
            `      <span class="ag-ta-cost-pill-val ag-ta-mono">${esc(kpiCostValStr)}</span>` +
            `    </div>` +
            `  </div>` +
            `  <div class="ag-ta-kpi-sub ag-ta-mono">${
              en
                ? `In ${taFormatCompact(kpi.inTok)} · Cache ${taFormatCompact(kpi.cacheRead)} · Out ${taFormatCompact(kpi.outTok)}`
                : `新入 ${taFormatCompact(kpi.inTok)} · 缓读 ${taFormatCompact(kpi.cacheRead)} · 出 ${taFormatCompact(kpi.outTok)}`
            }</div>` +
            `</div>` +
            `<div class="ag-ta-card">` +
            `  <div class="ag-ta-kpi-lbl">${en ? 'Avg Cache Hit Rate' : '平均缓存命中率'}</div>` +
            `  <div class="ag-ta-kpi-val ag-ta-mono" data-tone="${rateTone}">${ratePct === '--' ? '--' : `${ratePct}%`}</div>` +
            `  <div class="ag-ta-kpi-sub">${
              en
                ? `Total In <span class="ag-ta-mono">${taFormatCompact(kpi.inTok + kpi.cacheRead)}</span> · Think <span class="ag-ta-mono">${taFormatCompact(kpi.thinkTok)}</span>`
                : `总输入 <span class="ag-ta-mono">${taFormatCompact(kpi.inTok + kpi.cacheRead)}</span> · 思考 <span class="ag-ta-mono">${taFormatCompact(kpi.thinkTok)}</span>`
            }</div>` +
            `</div>` +
            `<div class="ag-ta-card">` +
            `  <div class="ag-ta-kpi-lbl">${en ? 'Active Days &amp; Peak' : '活跃天数 &amp; 单日峰值'}</div>` +
            `  <div class="ag-ta-kpi-val ag-ta-mono">${kpi.activeDays} <span style="font-size:12px;font-weight:400;color:var(--ag-ta-muted);">/ ${
              en ? `${kpi.windowDays}d` : `${kpi.windowDays} 天`
            }</span></div>` +
            `  <div class="ag-ta-kpi-sub ag-ta-mono">${en ? `Peak ${esc(peakText)}` : `峰值 ${esc(peakText)}`}</div>` +
            `</div>` +
            `<div class="ag-ta-card">` +
            `  <div class="ag-ta-kpi-lbl">${en ? 'Attribution Scope' : '归因覆盖范围'}</div>` +
            `  <div class="ag-ta-kpi-val ag-ta-mono">${kpi.mainSessions} <span style="font-size:12px;font-weight:400;color:var(--ag-ta-muted);">${
              en ? 'sessions' : '主会话'
            }</span></div>` +
            `  <div class="ag-ta-kpi-sub">${
              en
                ? `<span class="ag-ta-mono">${kpi.projectCount}</span> projects · <span class="ag-ta-mono">${kpi.subagentCount}</span> subagents`
                : `覆盖 <span class="ag-ta-mono">${kpi.projectCount}</span> 个项目 · 含 <span class="ag-ta-mono">${kpi.subagentCount}</span> 个子 Agent`
            }</div>` +
            `</div>`;
        }

        const monthsBar = panel.querySelector('#ag-ta-hm-months');
        const gridEl = panel.querySelector('#ag-ta-hm-grid');
        if (monthsBar && gridEl) {
          hideHmTooltip();
          hmDayByDate.clear();
          monthsBar.innerHTML = '';
          gridEl.innerHTML = '';
          let lastMonth = -1;
          for (const wk of vm.heatmap.weeks) {
            const firstDay = wk.find(Boolean);
            const mLbl = document.createElement('div');
            mLbl.className = 'ag-ta-hm-mlbl';
            if (firstDay && firstDay.month !== lastMonth) {
              mLbl.textContent = en
                ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][(firstDay.month - 1) % 12] ||
                  `M${firstDay.month}`
                : `${firstDay.month}月`;
              lastMonth = firstDay.month;
            }
            monthsBar.appendChild(mLbl);

            const col = document.createElement('div');
            col.className = 'ag-ta-hm-col';
            for (const d of wk) {
              if (!d) {
                const pad = document.createElement('div');
                pad.className = 'ag-ta-hm-pad';
                col.appendChild(pad);
                continue;
              }
              const cell = document.createElement('div');
              cell.className =
                'ag-ta-hm-cell' +
                (d.selected ? ' selected' : '') +
                (!d.inRange && !uiState.selectedDate ? ' out-range' : '');
              cell.setAttribute('data-lvl', String(d.level));
              cell.setAttribute('data-hm-date', d.date);
              hmDayByDate.set(d.date, d);
              col.appendChild(cell);
            }
            gridEl.appendChild(col);
          }
        }

        const barsEl = panel.querySelector('#ag-ta-bars-chart');
        if (barsEl) {
          const last14 = vm.heatmap.last14;
          const max14 = Math.max(1, ...last14.map((d) => taGetMetricVal(d, uiState.metric)));
          barsEl.innerHTML = last14
            .map((d) => {
              const val = taGetMetricVal(d, uiState.metric);
              const hPct = Math.max(val > 0 ? 6 : 2, Math.round((val / max14) * 100));
              const sum = Math.max(1, d.total);
              const inP = (d.inTok / sum) * 100;
              const cP = (d.cacheRead / sum) * 100;
              const oP = Math.max(0, 100 - inP - cP);
              return (
                `<div class="ag-ta-bar-col ${d.selected ? 'selected' : ''}" data-bar-date="${esc(d.date)}" title="${esc(d.date)}: ${esc(taFormatMetricVal(d, uiState.metric))}">` +
                `  <div class="ag-ta-bar-val ag-ta-mono">${esc(taFormatMetricVal(d, uiState.metric))}</div>` +
                `  <div class="ag-ta-bar-stack" style="height:${hPct}%;">` +
                `    <div class="ag-ta-seg-out" style="height:${oP}%;"></div>` +
                `    <div class="ag-ta-seg-cache" style="height:${cP}%;"></div>` +
                `    <div class="ag-ta-seg-in" style="height:${inP}%;"></div>` +
                `  </div>` +
                `  <div class="ag-ta-bar-dt ag-ta-mono">${esc(d.date.slice(8))}</div>` +
                `</div>`
              );
            })
            .join('');
          barsEl.querySelectorAll('[data-bar-date]').forEach((col) => {
            col.addEventListener('click', () => {
              const dt = col.getAttribute('data-bar-date');
              uiState.selectedDate = uiState.selectedDate === dt ? null : dt;
              renderPanel();
            });
          });
        }

        const dailyFoot = panel.querySelector('#ag-ta-daily-footer');
        if (dailyFoot) {
          const avgStr =
            uiState.metric === 'calls'
              ? en
                ? `${Math.round(vm.avgDaily)} calls/d`
                : `${Math.round(vm.avgDaily)} 次/日`
              : en
                ? `${taFormatCompact(vm.avgDaily)}/d`
                : `${taFormatCompact(vm.avgDaily)}/日`;
          dailyFoot.innerHTML =
            `<div style="display:flex;flex-wrap:wrap;gap:14px;">` +
            `  <span>${en ? 'Current streak: ' : '当前连续活跃：'}<strong class="ag-ta-mono" style="color:var(--ag-ta-fg);">${
              en ? `${vm.heatmap.streak}d` : `${vm.heatmap.streak} 天`
            }</strong></span>` +
            `  <span>${en ? 'Active daily avg: ' : '窗口内活跃日均：'}<strong class="ag-ta-mono" style="color:var(--ag-ta-fg);">${avgStr}</strong></span>` +
            `</div>` +
            `<span>${
              uiState.selectedDate
                ? en
                  ? `Pinned date: ${esc(uiState.selectedDate)} (click again to clear)`
                  : `已锁定单日：${esc(uiState.selectedDate)}（再次点击取消）`
                : en
                  ? 'Last 26 weeks (active window highlighted)'
                  : '展示近 26 周（高亮当前时间窗）'
            }</span>`;
        }

        const modelListEl = panel.querySelector('#ag-ta-model-list');
        if (modelListEl) {
          modelListEl.classList.toggle('ag-ta-list--model', uiState.modelGroup === 'model');
          modelListEl.classList.toggle('ag-ta-list--pool', uiState.modelGroup !== 'model');
          if (vm.models.length === 0) {
            modelListEl.innerHTML = `<div class="ag-ta-empty">${
              en ? 'No model records for current filters' : '当前筛选下无模型记录'
            }</div>`;
          } else {
            const modelSum = Math.max(1, vm.models.reduce((acc, m) => acc + taGetMetricVal(m, uiState.metric), 0));
            const modelMax = Math.max(1, ...vm.models.map((m) => taGetMetricVal(m, uiState.metric)));
            modelListEl.innerHTML = vm.models
              .map((m) => {
                const val = taGetMetricVal(m, uiState.metric);
                const share = (val / modelSum) * 100;
                const barW = Math.max(4, (val / modelMax) * 100);
                const tot = Math.max(1, m.total);
                const inW = (m.inTok / tot) * 100;
                const cacheW = (m.cacheRead / tot) * 100;
                const thinkW = (m.thinkTok / tot) * 100;
                const respW = Math.max(0, 100 - inW - cacheW - thinkW);
                const rateStr = m.cacheRate !== null ? `${Math.round(m.cacheRate * 100)}%` : '--';
                const isSel = uiState.selectedModel === m.key;
                const isModelGroup = uiState.modelGroup === 'model';
                const claudePoolTip = getSelfUiStrings().claudePoolTitle || 'Claude & GPT';
                const rowTitleText = !isModelGroup && m.key === 'Claude' ? 'Claude & GPT' : m.key;
                const rowHoverTip = !isModelGroup && m.key === 'Claude' ? claudePoolTip : m.key;
                const poolBadgeLabel = m.pool === 'Claude' ? 'Claude/GPT' : m.pool;
                const poolBadgeTip = m.pool === 'Claude' ? claudePoolTip : m.pool;
                const callsCompact = m.calls >= 1000 ? `${Number((m.calls / 1000).toFixed(1))}k` : `${m.calls}`;
                const mCostStr = `≈${taFormatUsd(m.costUsd || 0, { mode: 'cell' })}`;
                return (
                  `<div class="ag-ta-row-btn ${isSel ? 'active' : ''}" data-model-key="${esc(m.key)}">` +
                  `  <div class="ag-ta-row-top">` +
                  `    <div class="ag-ta-row-lead">` +
                  `      <div class="ag-ta-row-name">` +
                  `        <span title="${esc(rowHoverTip)}">${esc(rowTitleText)}</span>` +
                  `      </div>` +
                  `      <span class="ag-ta-num-cell ag-ta-mono ag-ta-num-muted ag-ta-row-calls">${en ? callsCompact : `${callsCompact}次`}</span>` +
                  `    </div>` +
                  `    <div class="ag-ta-row-nums ${isModelGroup ? 'ag-ta-row-nums--model' : 'ag-ta-row-nums--pool'}">` +
                  `      <span class="ag-ta-num-cell ag-ta-mono ag-ta-num-muted">${rateStr}</span>` +
                  `      <span class="ag-ta-num-cell ag-ta-mono ag-ta-num-strong">${esc(taFormatMetricVal(m, uiState.metric))}</span>` +
                  `      <span class="ag-ta-num-cell ag-ta-mono ag-ta-cost-cell" data-ag-tip-kind="model-cost" data-ag-tip-key="${esc(m.key)}">${esc(mCostStr)}</span>` +
                  `      <span class="ag-ta-num-cell ag-ta-mono ag-ta-num-muted">${share.toFixed(1)}%</span>` +
                  (isModelGroup
                    ? `<span class="ag-ta-badge ag-ta-pool-badge" title="${esc(poolBadgeTip)}">${esc(poolBadgeLabel)}</span>`
                    : '') +
                  `    </div>` +
                  `  </div>` +
                  `  <div class="ag-ta-track">` +
                  `    <div class="ag-ta-track-inner" style="width:${barW}%;">` +
                  `      <div class="ag-ta-seg-in" style="width:${inW}%;"></div>` +
                  `      <div class="ag-ta-seg-cache" style="width:${cacheW}%;"></div>` +
                  `      <div class="ag-ta-seg-think" style="width:${thinkW}%;"></div>` +
                  `      <div class="ag-ta-seg-out" style="width:${respW}%;"></div>` +
                  `    </div>` +
                  `  </div>` +
                  `</div>`
                );
              })
              .join('');
            modelListEl.querySelectorAll('[data-model-key]').forEach((row) => {
              row.addEventListener('click', () => {
                const k = row.getAttribute('data-model-key');
                uiState.selectedModel = uiState.selectedModel === k ? null : k;
                renderPanel();
              });
            });
          }
        }

        const scenListEl = panel.querySelector('#ag-ta-scenario-list');
        if (scenListEl) {
          if (vm.scenarios.length === 0) {
            scenListEl.innerHTML = `<div class="ag-ta-empty">${
              en ? 'No scenario records for current filters' : '当前筛选下无场景记录'
            }</div>`;
          } else {
            const scenSum = Math.max(1, vm.scenarios.reduce((acc, s) => acc + taGetMetricVal(s, uiState.metric), 0));
            const scenMax = Math.max(1, ...vm.scenarios.map((s) => taGetMetricVal(s, uiState.metric)));
            scenListEl.innerHTML = vm.scenarios
              .map((s) => {
                const meta = TA_SCENARIO_META[s.key] || { color: 'var(--ag-ta-c6)' };
                const scenLabel = taGetScenarioLabel(s.key);
                const scenDesc = taGetScenarioDesc(s.key);
                const val = taGetMetricVal(s, uiState.metric);
                const share = (val / scenSum) * 100;
                const barW = Math.max(4, (val / scenMax) * 100);
                const isSel = uiState.selectedScenario === s.key;
                const extra = s.subAgents.length > 0 ? ` (${s.subAgents.join(', ')})` : '';
                const sCallsCompact = s.calls >= 1000 ? `${Number((s.calls / 1000).toFixed(1))}k` : `${s.calls}`;
                return (
                  `<div class="ag-ta-row-btn ${isSel ? 'active' : ''}" data-scen-key="${esc(s.key)}">` +
                  `  <div class="ag-ta-row-top">` +
                  `    <div class="ag-ta-row-lead">` +
                  `      <div class="ag-ta-row-name">` +
                  `        <span class="ag-ta-swatch" style="background-color:${meta.color};"></span>` +
                  `        <span class="ag-ta-row-label" title="${esc(scenLabel + extra)}">${esc(scenLabel + extra)}</span>` +
                  `      </div>` +
                  `      <span class="ag-ta-num-cell ag-ta-mono ag-ta-num-muted ag-ta-row-calls">${en ? sCallsCompact : `${sCallsCompact}次`}</span>` +
                  `    </div>` +
                  `    <div class="ag-ta-row-nums ag-ta-row-nums--scen">` +
                  `      <span class="ag-ta-num-cell ag-ta-mono ag-ta-num-strong">${esc(taFormatMetricVal(s, uiState.metric))}</span>` +
                  `      <span class="ag-ta-num-cell ag-ta-mono ag-ta-num-muted">${share.toFixed(1)}%</span>` +
                  `    </div>` +
                  `  </div>` +
                  `  <div class="ag-ta-track"><div class="ag-ta-track-inner" style="width:${barW}%;background-color:${meta.color};"></div></div>` +
                  `  <div class="ag-ta-row-desc">${esc(scenDesc)}</div>` +
                  `</div>`
                );
              })
              .join('');
            scenListEl.querySelectorAll('[data-scen-key]').forEach((row) => {
              row.addEventListener('click', () => {
                const k = row.getAttribute('data-scen-key');
                uiState.selectedScenario = uiState.selectedScenario === k ? null : k;
                renderPanel();
              });
            });
          }
        }

        renderExplorerSections(panel, vm);
        if (prevTipSpec?.kind) {
          let nextAnchor = null;
          if (prevTipSpec.kind === 'kpi-cost') {
            nextAnchor = panel.querySelector('[data-ag-tip-kind="kpi-cost"]');
          } else if (prevTipSpec.kind === 'model-cost' && prevTipSpec.key) {
            nextAnchor = [...panel.querySelectorAll('[data-ag-tip-kind="model-cost"]')].find(
              (el) => el.getAttribute('data-ag-tip-key') === prevTipSpec.key
            );
          } else if (prevTipSpec.kind === 'metric' && prevTipSpec.metric) {
            nextAnchor = panel.querySelector(`[data-ag-tip-kind="metric"][data-metric="${prevTipSpec.metric}"]`);
          }
          if (nextAnchor) showPanelRichTooltip(nextAnchor);
        }
        scheduleTaFadeSync(panel);
      }

      function clearPendingOpenTokenTab() {
        pendingOpenTokenTab = false;
        if (pendingOpenTimer) {
          clearTimeout(pendingOpenTimer);
          pendingOpenTimer = null;
        }
      }

      function setTokenTabActive(modal, active) {
        clearPendingOpenTokenTab();
        if (!modal) {
          if (!active) {
            tabActive = false;
            clearWarmupPollTimer();
            hideHmTooltip();
          }
          return;
        }
        tabActive = Boolean(active);
        if (tabActive) {
          modal.setAttribute('data-ag-token-tab-active', '1');
          const hasSidebarNow = Boolean(modal.querySelector('[data-testid="settings-sidebar"]'));
          modal.__ag_ta_prev_active_nav = hasSidebarNow
            ? modal.querySelector('[data-testid^="settings-nav-item-"].bg-sidebar-secondary')?.getAttribute('data-testid') || ''
            : null;
        } else {
          modal.removeAttribute('data-ag-token-tab-active');
          delete modal.__ag_ta_prev_active_nav;
          clearWarmupPollTimer();
          hideHmTooltip();
        }
        const navBtn = document.getElementById(NAV_BTN_ID);
        if (navBtn) navBtn.setAttribute('data-active', tabActive ? '1' : '0');
        const panel = document.getElementById(PANEL_ID);
        if (panel) {
          panel.hidden = !tabActive;
          if (tabActive) {
            renderPanel();
            void fetchTokenAnalytics(false);
          }
        }
      }

      function syncSettingsModal() {
        if (disposed || !document.body) return;
        document.querySelectorAll('.settings-modal-container').forEach(observeModalStateAttrs);
        const modal = findActiveSettingsModal();
        if (!modal) {
          clearWarmupPollTimer();
          if (hmTooltipVisible) hideHmTooltip();
          if (dataState.fetchedAt > 0) dataState.modalClosedSinceFetch = true;
          if (tabActive) {
            tabActive = false;
          }
          document.querySelectorAll('.settings-modal-container[data-ag-token-tab-active]').forEach((el) => {
            el.removeAttribute('data-ag-token-tab-active');
            delete el.__ag_ta_prev_active_nav;
          });
          const stalePanel = document.getElementById(PANEL_ID);
          if (stalePanel && !stalePanel.hidden) stalePanel.hidden = true;
          const staleBtn = document.getElementById(NAV_BTN_ID);
          if (staleBtn && staleBtn.getAttribute('data-active') !== '0') staleBtn.setAttribute('data-active', '0');
          if (typeof window.__ag_set_settings_style_active === 'function') {
            window.__ag_set_settings_style_active(false);
          }
          if (fadeSyncRaf) {
            cancelAnimationFrame(fadeSyncRaf);
            fadeSyncRaf = null;
          }
          if (window.__ag_ta_last_panel_el && !window.__ag_ta_last_panel_el.isConnected) {
            if (window.__ag_ta_last_panel_el._agTaResizeObs) {
              try {
                window.__ag_ta_last_panel_el._agTaResizeObs.disconnect();
              } catch (e) {}
              window.__ag_ta_last_panel_el._agTaResizeObs = null;
            }
            window.__ag_ta_last_panel_el = null;
          }
          return;
        }

        if (typeof window.__ag_set_settings_style_active === 'function') {
          window.__ag_set_settings_style_active(true);
        }
        observeModalStateAttrs(modal);
        const navTarget = findNavMountTarget(modal);
        const contentTarget = findRightContentMountTarget(modal, navTarget?.sidebar);
        if (!contentTarget) {
          if (tabActive || modal.hasAttribute('data-ag-token-tab-active')) {
            tabActive = false;
            modal.removeAttribute('data-ag-token-tab-active');
            delete modal.__ag_ta_prev_active_nav;
            clearWarmupPollTimer();
            hideHmTooltip();
          }
          if (pendingOpenTokenTab && !navTarget && modal.querySelector('.overflow-y-auto')) {
            clearPendingOpenTokenTab();
          }
          return;
        }

        const { nativeScroll, hostParent } = contentTarget;

        if (nativeScroll.getAttribute('data-ag-native-settings-scroll') !== '1') {
          nativeScroll.setAttribute('data-ag-native-settings-scroll', '1');
        }

        if (navTarget) {
          const { container: navContainer } = navTarget;
          let navSection = document.getElementById(NAV_SECTION_ID);
          if (!navSection) {
            const uiStr = getSelfUiStrings();
            navSection = document.createElement('div');
            navSection.id = NAV_SECTION_ID;
            navSection.setAttribute('data-ag-token-ui', '1');
            navSection.innerHTML =
              `<div class="ag-ta-nav-divider"></div>` +
              `<div class="ag-ta-nav-heading" data-ag-ta-nav-heading="1">${uiStr.extHeading}</div>` +
              `<div class="relative mx-2">` +
              `  <button type="button" id="${NAV_BTN_ID}" data-ag-token-tab="1" data-active="0">` +
              `    <svg class="ag-ta-nav-icon" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">` +
              `      <path d="M3 3v18h18"/><rect x="7" y="10" width="3" height="7" rx="1"/>` +
              `      <rect x="12" y="6" width="3" height="11" rx="1"/><rect x="17" y="13" width="3" height="4" rx="1"/>` +
              `    </svg>` +
              `    <span data-ag-ta-nav-btn-label="1">${uiStr.tokenTab}</span>` +
              `  </button>` +
              `</div>`;
            navSection.querySelector(`#${NAV_BTN_ID}`)?.addEventListener('click', (e) => {
              e.preventDefault();
              e.stopPropagation();
              const curModal = navSection.closest('.settings-modal-container') || findActiveSettingsModal();
              if (!curModal) return;
              if (!tabActive || curModal.getAttribute('data-ag-token-tab-active') !== '1') {
                setTokenTabActive(curModal, true);
              }
              const mobileDrawer = findMobileSettingsDrawer(navSection);
              if (mobileDrawer) {
                mobileDrawer.firstElementChild?.querySelector('button')?.click();
              }
            });
          } else {
            const uiStr = getSelfUiStrings();
            const hEl = navSection.querySelector('[data-ag-ta-nav-heading="1"], .ag-ta-nav-heading');
            const bEl = navSection.querySelector('[data-ag-ta-nav-btn-label="1"], #ag-token-nav-btn span');
            if (hEl && hEl.textContent !== uiStr.extHeading) hEl.textContent = uiStr.extHeading;
            if (bEl && bEl.textContent !== uiStr.tokenTab) bEl.textContent = uiStr.tokenTab;
          }
          if (navSection.parentElement !== navContainer) {
            navContainer.appendChild(navSection);
          }
        }
        window.__ag_rerender_token_analytics_lang = () => {
          const sec = document.getElementById(NAV_SECTION_ID);
          if (sec) {
            const uiStr = getSelfUiStrings();
            const hEl = sec.querySelector('[data-ag-ta-nav-heading="1"], .ag-ta-nav-heading');
            const bEl = sec.querySelector('[data-ag-ta-nav-btn-label="1"], #ag-token-nav-btn span');
            if (hEl && hEl.textContent !== uiStr.extHeading) hEl.textContent = uiStr.extHeading;
            if (bEl && bEl.textContent !== uiStr.tokenTab) bEl.textContent = uiStr.tokenTab;
          }
          const curPanel = document.getElementById(PANEL_ID);
          if (curPanel && curPanel.dataset.agSkeletonReady === '1') {
            const wantLang = isUiEnglish() ? 'en' : 'zh';
            if (curPanel.dataset.agSkeletonLang !== wantLang) {
              if (!curPanel.hidden) {
                renderPanel();
              } else {
                delete curPanel.dataset.agSkeletonReady;
              }
            }
          }
        };

        let panel = document.getElementById(PANEL_ID);
        if (!panel) {
          if (window.__ag_ta_last_panel_el && window.__ag_ta_last_panel_el._agTaResizeObs) {
            try {
              window.__ag_ta_last_panel_el._agTaResizeObs.disconnect();
            } catch (e) {}
            window.__ag_ta_last_panel_el._agTaResizeObs = null;
          }
          panel = document.createElement('div');
          panel.id = PANEL_ID;
          panel.setAttribute('data-ag-token-ui', '1');
          panel.hidden = true;
          window.__ag_ta_last_panel_el = panel;
        } else {
          window.__ag_ta_last_panel_el = panel;
        }
        if (panel.parentElement !== hostParent) {
          hostParent.appendChild(panel);
        }

        if (!modal.__ag_token_click_bound) {
          modal.__ag_token_click_bound = true;
          modal.addEventListener(
            'click',
            (e) => {
              const t = e.target;
              if (!(t instanceof Element) || t.closest('[data-ag-token-ui]')) return;
              if (
                t.closest(
                  '[data-testid="settings-search-input"], button[aria-label="Clear search"], button[aria-label="清除搜索"], button[aria-label="清空搜索"], button[data-ag-orig-aria-label="Clear search"], [data-testid="settings-app-version-copy"], [data-testid="settings-app-version-caption"], [data-testid="settings-upload-debug-bundle-button"], [data-testid="settings-sidebar"] button.hover\\:underline'
                )
              ) {
                return;
              }
              const liveSidebar = modal.querySelector('[data-testid="settings-sidebar"]');
              const clickedSearchOption = t.closest('[data-testid="settings-search-results"] [role="option"]');
              const clickedNav =
                clickedSearchOption ||
                t.closest('[data-testid^="settings-nav-item-"]') ||
                (liveSidebar && liveSidebar.contains(t) && t.closest('.group\\/nav-item, button'));
              if (clickedNav) {
                const wasTokenActive = tabActive || modal.getAttribute('data-ag-token-tab-active') === '1';
                const mobileDrawer = wasTokenActive ? findMobileSettingsDrawer(t) : null;
                clearPendingOpenTokenTab();
                if (wasTokenActive) {
                  setTokenTabActive(modal, false);
                  closeMobileSettingsDrawerDeferred(mobileDrawer);
                }
              }
            },
            true
          );
          modal.addEventListener(
            'keydown',
            (e) => {
              if (e.key !== 'Enter' || e.isComposing) return;
              const t = e.target;
              if (!(t instanceof Element) || !t.matches('[data-testid="settings-search-input"]')) return;
              const hasOption = modal.querySelector('[data-testid="settings-search-results"]:not([hidden]) [role="option"]');
              if (hasOption) {
                const wasTokenActive = tabActive || modal.getAttribute('data-ag-token-tab-active') === '1';
                const mobileDrawer = wasTokenActive ? findMobileSettingsDrawer(t) : null;
                clearPendingOpenTokenTab();
                if (wasTokenActive) {
                  setTokenTabActive(modal, false);
                  closeMobileSettingsDrawerDeferred(mobileDrawer);
                }
              }
            },
            true
          );
        }

        if (pendingOpenTokenTab) {
          clearPendingOpenTokenTab();
          setTokenTabActive(modal, true);
        } else {
          const domTabActive = modal.getAttribute('data-ag-token-tab-active') === '1';
          if (!domTabActive) {
            if (tabActive) {
              tabActive = false;
              clearWarmupPollTimer();
              hideHmTooltip();
            }
          } else {
            if (modal.__ag_ta_prev_active_nav === undefined) {
              setTokenTabActive(modal, false);
              return;
            }
            tabActive = true;
            if (modal.__ag_ta_prev_active_nav === null && modal.querySelector('[data-testid="settings-sidebar"]')) {
              modal.__ag_ta_prev_active_nav =
                modal.querySelector('[data-testid^="settings-nav-item-"].bg-sidebar-secondary')?.getAttribute('data-testid') || '';
            } else if (typeof modal.__ag_ta_prev_active_nav === 'string') {
              const curNativeActive =
                modal.querySelector('[data-testid^="settings-nav-item-"].bg-sidebar-secondary')?.getAttribute('data-testid') || '';
              if (curNativeActive && curNativeActive !== modal.__ag_ta_prev_active_nav) {
                setTokenTabActive(modal, false);
                return;
              }
            }
          }
          const btn = document.getElementById(NAV_BTN_ID);
          if (btn) btn.setAttribute('data-active', tabActive ? '1' : '0');
          panel.hidden = !tabActive;
        }
      }

      window.__ag_open_token_analytics_tab = () => {
        const modal = findActiveSettingsModal();
        if (modal) {
          syncSettingsModal();
          if (findRightContentMountTarget(modal, findNavMountTarget(modal)?.sidebar)) {
            setTokenTabActive(modal, true);
          } else {
            clearPendingOpenTokenTab();
          }
          return;
        }
        const settingsBtn = document.querySelector('[data-testid="settings-button"]');
        if (!settingsBtn) {
          clearPendingOpenTokenTab();
          return;
        }
        pendingOpenTokenTab = true;
        if (pendingOpenTimer) clearTimeout(pendingOpenTimer);
        pendingOpenTimer = setTimeout(() => {
          pendingOpenTokenTab = false;
          pendingOpenTimer = null;
        }, 1200);
        settingsBtn.click();
      };

      const OWN_TOKEN_SEL = '[data-ag-token-ui], [data-ag-metrics-pill], #ag-live-metrics-pill, #ag-live-metrics-tooltip, [data-ag-plugin-ui], [data-ag-sb-ui], [data-ag-quota-ui]';
      function isOwnTokenNode(n) {
        return (
          n instanceof Element &&
          (n.id?.startsWith('ag-') || Boolean(n.closest?.(OWN_TOKEN_SEL)))
        );
      }
      function isOwnTokenMutation(m) {
        if (m.target instanceof Element && m.target.closest?.(OWN_TOKEN_SEL)) {
          return true;
        }
        if (m.type === 'childList') {
          const addedLen = m.addedNodes.length;
          const removedLen = m.removedNodes.length;
          if (addedLen + removedLen > 0) {
            for (let i = 0; i < addedLen; i++) {
              if (!isOwnTokenNode(m.addedNodes[i])) return false;
            }
            for (let i = 0; i < removedLen; i++) {
              if (!isOwnTokenNode(m.removedNodes[i])) return false;
            }
            return true;
          }
        }
        return false;
      }

      let syncIsTimeout = false;
      function scheduleModalSync() {
        if (disposed || syncRaf) return;
        if (document.hidden) {
          syncIsTimeout = true;
          syncRaf = setTimeout(() => {
            syncRaf = null;
            syncIsTimeout = false;
            syncSettingsModal();
          }, 16);
          return;
        }
        syncIsTimeout = false;
        syncRaf = requestAnimationFrame(() => {
          syncRaf = null;
          syncSettingsModal();
        });
      }

      const MODAL_FAST_SKIP_SEL =
        '[data-ag-native-settings-scroll="1"], [data-markdown-root], [data-testid="conversation-view"], [id="antigravity.agentSidePanelInputBox"], .monaco-editor, .monaco-diff-editor, .view-lines, .code-line, .xterm, [data-ag-token-ui], [data-ag-metrics-pill], #ag-live-metrics-pill, #ag-live-metrics-tooltip, [data-ag-plugin-ui], [data-ag-sb-ui], [data-ag-quota-ui]';
      const MODAL_RELEVANT_SEL =
        '.settings-modal-container, .settings-modal-backdrop, [data-testid="settings-sidebar"], [role="dialog"]';
      const MODAL_STATE_ATTRS = ['aria-hidden', 'class', 'data-open', 'data-closed', 'data-ending-style', 'inert', 'hidden'];
      const observedModalEls = typeof WeakSet !== 'undefined' ? new WeakSet() : null;
      const backdropObs =
        typeof MutationObserver !== 'undefined'
          ? new MutationObserver(() => {
              scheduleModalSync();
            })
          : null;

      function observeModalStateAttrs(modal) {
        if (!backdropObs || !observedModalEls || !modal) return;
        if (!observedModalEls.has(modal)) {
          observedModalEls.add(modal);
          backdropObs.observe(modal, { attributes: true, attributeFilter: MODAL_STATE_ATTRS });
        }
        const backdrop = modal.closest?.('.settings-modal-backdrop');
        if (backdrop && !observedModalEls.has(backdrop)) {
          observedModalEls.add(backdrop);
          backdropObs.observe(backdrop, { attributes: true, attributeFilter: MODAL_STATE_ATTRS });
        }
      }

      function nodeTouchesSettingsModal(n) {
        if (!(n instanceof Element)) return false;
        if (n.matches?.(MODAL_RELEVANT_SEL)) return true;
        return Boolean(n.firstElementChild && n.querySelector?.(MODAL_RELEVANT_SEL));
      }

      function isSettingsModalRelevantMutation(m) {
        const t = m.target;
        const needsUrgentSync = pendingOpenTokenTab || (tabActive && !document.getElementById(PANEL_ID)?.isConnected);
        if (!needsUrgentSync && t instanceof Element && t.closest?.(MODAL_FAST_SKIP_SEL)) return false;
        if (isOwnTokenMutation(m)) return false;
        if (needsUrgentSync) return true;
        if (t instanceof Element && t.closest?.(MODAL_RELEVANT_SEL)) return true;
        if (m.type === 'childList') {
          for (let i = 0; i < m.addedNodes.length; i++) {
            if (nodeTouchesSettingsModal(m.addedNodes[i])) return true;
          }
          for (let i = 0; i < m.removedNodes.length; i++) {
            if (nodeTouchesSettingsModal(m.removedNodes[i])) return true;
          }
        }
        return false;
      }

      let modalObserverStarted = false;
      const modalObs =
        typeof MutationObserver !== 'undefined'
          ? new MutationObserver((mutations) => {
              for (let i = 0; i < mutations.length; i++) {
                if (isSettingsModalRelevantMutation(mutations[i])) {
                  scheduleModalSync();
                  break;
                }
              }
            })
          : null;

      function ensureObserverStarted() {
        if (disposed || modalObserverStarted || !modalObs || !document.body) return;
        modalObserverStarted = true;
        modalObs.observe(document.body, {
          childList: true,
          subtree: true
        });
      }

      window.__ag_sync_token_analytics_fn = () => {
        if (disposed) return;
        ensureObserverStarted();
        syncSettingsModal();
      };

      ensureObserverStarted();
      syncSettingsModal();

      window.__ag_cleanup_fns.push(() => {
        disposed = true;
        clearWarmupPollTimer();
        unbindHmGlobalListeners();
        hmDayByDate.clear();
        activeHmCell = null;
        hmTooltipVisible = false;
        cachedBaseVm = { key: '', payloadRef: null, vm: null };
        if (modalObs) modalObs.disconnect();
        if (backdropObs) backdropObs.disconnect();
        const curPanel = document.getElementById(PANEL_ID) || window.__ag_ta_last_panel_el;
        if (curPanel && curPanel._agTaResizeObs) {
          try {
            curPanel._agTaResizeObs.disconnect();
          } catch (e) {}
          curPanel._agTaResizeObs = null;
        }
        window.__ag_ta_last_panel_el = null;
        if (fadeSyncRaf) {
          cancelAnimationFrame(fadeSyncRaf);
          fadeSyncRaf = null;
        }
        if (syncRaf) {
          if (syncIsTimeout) clearTimeout(syncRaf);
          else cancelAnimationFrame(syncRaf);
          syncRaf = null;
        }
        if (pendingOpenTimer) clearTimeout(pendingOpenTimer);
        if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
        for (const entry of pendingRequests.values()) {
          clearTimeout(entry.timer);
        }
        pendingRequests.clear();
        cleanupTokenAnalyticsDom();
      });
    })();
  } else {
    cleanupTokenAnalyticsDom();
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
        '[data-testid="conversation-list-sidebar"]',
        '[data-testid="conversation-row-sidebar"]',
        '[data-testid="conversation-row-history"]',
        '[data-testid^="sidebar-agent-row-"]',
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
        if (e.shiftKey) return;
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

        if (target.closest(PASS_THROUGH_SEL)) return;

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
        const { text: selectedText } = getSelectionInside(null);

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
                onSelect: () => copyText(selectedText)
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
                onSelect: () => copyText(selectedText)
              }
            );
          }
        } else {
          items.push({
            label: t.copy,
            icon: 'copy',
            kbd: `${MOD}C`,
            disabled: !selectedText,
            onSelect: () => copyText(selectedText)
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

      const triggerNewConversationView = () => {
        if (wsName) {
          const wsLower = wsName.toLowerCase();
          const headers = document.querySelectorAll('[data-testid="project-header"]');
          for (let i = 0; i < headers.length; i++) {
            const hdr = headers[i];
            const hdrText = String(hdr.textContent || '').trim().toLowerCase();
            if (!hdrText.includes(wsLower)) continue;
            const row = hdr.parentElement || hdr;
            const btns = row.querySelectorAll('button, a');
            for (let j = 0; j < btns.length; j++) {
              const btn = btns[j];
              if (btn === hdr || !isVisibleEl(btn)) continue;
              const meta = [
                btn.getAttribute('aria-label'),
                btn.getAttribute('title'),
                btn.getAttribute('data-testid'),
                btn.textContent,
              ].join(' ');
              if (isNewChatLabel(meta) || btn.querySelector('svg')) {
                btn.click();
                return true;
              }
            }
          }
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
            return true;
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
            return true;
          }
        }

        try {
          if (window.location && window.location.pathname !== '/') {
            window.history.pushState({}, '', '/');
            window.dispatchEvent(new PopStateEvent('popstate'));
            return true;
          }
        } catch (e) {}
        return false;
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

      triggerNewConversationView();

      let pollCount = 0;
      const pollForFreshComposer = () => {
        pollCount += 1;
        const pathname = String((window.location && window.location.pathname) || '');
        const onOldConversation =
          Boolean(initialConvoPath && pathname === initialConvoPath) &&
          !document.querySelector('.agy-home');
        const editable = onOldConversation ? null : findMainNewChatEditor();
        if (editable) {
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
  // 5. 开放用户自定义前端脚本钩子 (user/custom.js，沙箱异常隔离，同时提供 ctx 与 boot)
  // ============================================================================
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
    syncPreset: syncChuanbanPreset,
    ensureMetricsPill,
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
