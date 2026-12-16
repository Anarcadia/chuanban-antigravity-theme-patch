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

