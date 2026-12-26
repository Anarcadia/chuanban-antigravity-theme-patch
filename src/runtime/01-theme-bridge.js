  // ============================================================================
  // 0.8 v6.2.0 Single-Source-of-Truth Theme Bridge (`bridge` ↔ `yield` Dual-Mode)
  // ============================================================================
  const BRIDGE_USER_THEMES_SLOT =
    typeof USER_THEMES_SLOT !== 'undefined' && USER_THEMES_SLOT
      ? USER_THEMES_SLOT
      : (typeof window !== 'undefined' && window.__ag_user_themes_slot) || null;
  const CHUANBAN_THEMES_BUNDLE = __AG_THEMES_BUNDLE__;
  const CHUANBAN_WALLPAPER_DATA_URIS = Object.assign(
    {},
    __AG_WALLPAPER_DATA_URIS__ || {},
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
