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

