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
