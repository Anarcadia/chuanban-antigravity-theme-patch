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

