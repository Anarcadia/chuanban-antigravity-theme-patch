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
