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

  const ALL_CUSTOM_PRESET_NAMES = new Set(Object.values(PRESETS));
  const CUSTOM_DARK_PRESET_NAMES = new Set([DARK_PRESETS.CLAUDE_WARM, DARK_PRESETS.FOREST_NIGHT]);
  const PRESET_USER_THEMES_SLOT =
    typeof USER_THEMES_SLOT !== 'undefined' && USER_THEMES_SLOT
      ? USER_THEMES_SLOT
      : (typeof window !== 'undefined' && window.__ag_user_themes_slot) || null;
  if (PRESET_USER_THEMES_SLOT && Array.isArray(PRESET_USER_THEMES_SLOT.themes)) {
    for (let i = 0; i < PRESET_USER_THEMES_SLOT.themes.length; i++) {
      const ut = PRESET_USER_THEMES_SLOT.themes[i];
      if (!ut || !ut.id) continue;
      if (ut.mode === 'dark') {
        CUSTOM_DARK_PRESET_NAMES.add(ut.id);
      } else {
        ALL_CUSTOM_PRESET_NAMES.add(ut.id);
      }
    }
  }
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
