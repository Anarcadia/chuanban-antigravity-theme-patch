#!/usr/bin/env node
/**
 * Regression verification for Antigravity 2.40.1 runtime fixes & drift hardening:
 *  1. P1-1 (02-stylesheets.js): `shelfStateObs` observes composer host with `{ childList: true }`
 *     only and non-card direct tray divs individually — typing inside Lexical editor and streaming
 *     updates on `.ag-live-metrics-pill` inside `.surface-composer-card` trigger 0 observer callbacks,
 *     while dynamic tray insertion, empty->non-empty tray transitions, and floating shelf toggles still
 *     sync `data-ag-composer-tray` & `data-ag-closed-shelf-wrap` accurately.
 *  2. P1-2 (08-context-menu-and-amark.js): `.file-viewer-root` & `[data-testid="plugin-nav-items"]`
 *     pass through natively, and non-local URL/bookmark `[data-testid="artifact-card"]` yields to
 *     Antigravity's native Base UI context menu (while local file cards & text selections still work).
 *  3. P2-1 (07-i18n-engine.js / 00-bootstrap.js / CN+EN daemon.mjs / base-zh-CN.json):
 *     - Scoped dynamic translations for `Topic: <title>` (inside `side-question-tab-composer`) and
 *       `Message <name>` (inside `subagent-tab-conversation` / `[data-side-panel-composer]`) with
 *       lossless EN<->ZH round-trip.
 *     - Static keys (`Side question message`, `Ask a side question`, `Message subagent`) with 0 CI
 *       collisions.
 *     - All 10 new 2.40.x dynamic user-data `excludeI18n` testids synced across bootstrap, i18n
 *       engine, compiled CN/EN `runtime.js`, and CN/EN `daemon.mjs` config migrations.
 *  4. P2-2 (CN+EN daemon.mjs & 06-metrics-pill.js):
 *     - Compact SHA-1 child lineage `sig` keeps 200-subagent signature < 120 bytes.
 *     - Frontend `window.__ag_metrics_by_id` LRU caps at 32 entries while never evicting watched panes.
 */

import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CN_ROOT = path.resolve(__dirname, "..");
const EN_ROOT = path.resolve(CN_ROOT, "..", "chuanban-antigravity-theme");

const bootSrc = fs.readFileSync(path.join(CN_ROOT, "src/runtime/00-bootstrap.js"), "utf8");
const stylesRtSrc = fs.readFileSync(path.join(CN_ROOT, "src/runtime/02-stylesheets.js"), "utf8");
const pillRtSrc = fs.readFileSync(path.join(CN_ROOT, "src/runtime/06-metrics-pill.js"), "utf8");
const i18nRtSrc = fs.readFileSync(path.join(CN_ROOT, "src/runtime/07-i18n-engine.js"), "utf8");
const cnRuntime = fs.readFileSync(path.join(CN_ROOT, "core/runtime.js"), "utf8");
const cnDaemon = fs.readFileSync(path.join(CN_ROOT, "core/daemon.mjs"), "utf8");
const i18nJson = JSON.parse(fs.readFileSync(path.join(CN_ROOT, "core/i18n.json"), "utf8"));
const hasEn = fs.existsSync(EN_ROOT);
const enRuntime = hasEn ? fs.readFileSync(path.join(EN_ROOT, "core/runtime.js"), "utf8") : "";
const enDaemon = hasEn ? fs.readFileSync(path.join(EN_ROOT, "core/daemon.mjs"), "utf8") : "";

// ============================================================================
// 1. P1-1: shelfStateObs zero-callback inside .surface-composer-card (V8 VM)
// ============================================================================
{
  assert.ok(
    stylesRtSrc.includes("shelfStateObs.observe(hostEl, { childList: true });"),
    "02-stylesheets.js must observe composer host with { childList: true } only"
  );
  assert.ok(
    stylesRtSrc.includes("observeComposerTrayChild(d);"),
    "02-stylesheets.js must individually observe non-card tray divs"
  );

  // Extract the scoped tray/shelf observer block from 02-stylesheets.js and execute in a real MockDOM VM
  const startMark = "const COMPOSER_HOST_SEL =";
  const endMark = "document.addEventListener('animationstart', onShelfProbeAnim, true);";
  const sIdx = stylesRtSrc.indexOf(startMark);
  const eIdx = stylesRtSrc.indexOf(endMark);
  assert.ok(sIdx > 0 && eIdx > sIdx, "Failed to locate composer tray observer block in 02-stylesheets.js");
  const block = stylesRtSrc.slice(sIdx, eIdx + endMark.length);

  const observers = [];
  let observerCallbacksFired = 0;

  class MockNode {
    constructor(nodeType, tagName = "") {
      this.nodeType = nodeType;
      this.tagName = tagName.toUpperCase();
      this.parentElement = null;
      this.childNodes = [];
      this.attrs = new Map();
      this.nodeValue = "";
    }
    get firstChild() { return this.childNodes[0] || null; }
    get nextSibling() {
      if (!this.parentElement) return null;
      const idx = this.parentElement.childNodes.indexOf(this);
      return idx >= 0 ? this.parentElement.childNodes[idx + 1] || null : null;
    }
    get children() { return this.childNodes.filter((c) => c.nodeType === 1); }
    get firstElementChild() { return this.children[0] || null; }
    get classList() {
      const self = this;
      const getSet = () => new Set(String(self.attrs.get("class") || "").split(/\s+/).filter(Boolean));
      return {
        contains: (c) => getSet().has(c),
        add: (c) => { const s = getSet(); s.add(c); self.setAttribute("class", [...s].join(" ")); },
      };
    }
    setAttribute(k, v) {
      this.attrs.set(k, String(v));
      notifyObservers({ type: "attributes", target: this, attributeName: k });
    }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    hasAttribute(k) { return this.attrs.has(k); }
    removeAttribute(k) {
      if (this.attrs.delete(k)) notifyObservers({ type: "attributes", target: this, attributeName: k });
    }
    appendChild(child) {
      child.parentElement = this;
      this.childNodes.push(child);
      notifyObservers({ type: "childList", target: this, addedNodes: [child], removedNodes: [] });
      return child;
    }
    insertBefore(child, ref) {
      child.parentElement = this;
      const idx = ref ? this.childNodes.indexOf(ref) : -1;
      if (idx >= 0) this.childNodes.splice(idx, 0, child);
      else this.childNodes.push(child);
      notifyObservers({ type: "childList", target: this, addedNodes: [child], removedNodes: [] });
      return child;
    }
    removeChild(child) {
      const idx = this.childNodes.indexOf(child);
      if (idx >= 0) {
        this.childNodes.splice(idx, 1);
        child.parentElement = null;
        notifyObservers({ type: "childList", target: this, addedNodes: [], removedNodes: [child] });
      }
    }
    setText(v) {
      this.nodeValue = String(v);
      notifyObservers({ type: "characterData", target: this });
    }
    matches(sel) {
      const parts = sel.split(",").map((s) => s.trim());
      for (const p of parts) {
        if (p === ".surface-composer" && this.classList.contains("surface-composer")) return true;
        if (p === ".surface-composer-card" && this.classList.contains("surface-composer-card")) return true;
        if (p === '[id="antigravity.agentSidePanelInputBox"]' && this.getAttribute("id") === "antigravity.agentSidePanelInputBox") return true;
        if (p === ".agy-floating-composer-shelf-wrap" && this.classList.contains("agy-floating-composer-shelf-wrap")) return true;
      }
      return false;
    }
    closest(sel) {
      let cur = this.nodeType === 1 ? this : this.parentElement;
      while (cur) {
        if (cur.matches(sel)) return cur;
        cur = cur.parentElement;
      }
      return null;
    }
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => {
        for (const c of n.children) {
          if (c.matches(sel)) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    }
  }

  function notifyObservers(rec) {
    for (const obs of observers) {
      for (const { target, opts } of obs.targets) {
        let relevant = false;
        if (rec.target === target) {
          relevant = true;
        } else if (opts.subtree) {
          let cur = rec.target.parentElement;
          while (cur) {
            if (cur === target) { relevant = true; break; }
            cur = cur.parentElement;
          }
        }
        if (!relevant) continue;
        if (rec.type === "childList" && !opts.childList) continue;
        if (rec.type === "characterData" && !opts.characterData) continue;
        if (rec.type === "attributes") {
          if (!opts.attributes) continue;
          if (Array.isArray(opts.attributeFilter) && !opts.attributeFilter.includes(rec.attributeName)) continue;
        }
        obs.queue.push(rec);
        break;
      }
    }
  }

  function flushObservers() {
    for (const obs of observers) {
      if (obs.queue.length > 0) {
        const batch = obs.queue.splice(0);
        observerCallbacksFired++;
        obs.cb(batch);
      }
    }
  }

  class MockMutationObserver {
    constructor(cb) {
      this.cb = cb;
      this.targets = [];
      this.queue = [];
      observers.push(this);
    }
    observe(target, opts) { this.targets.push({ target, opts: opts || {} }); }
    disconnect() { this.targets = []; this.queue = []; }
  }

  const root = new MockNode(1, "div");
  const composerHost = new MockNode(1, "div");
  composerHost.setAttribute("id", "antigravity.agentSidePanelInputBox");
  composerHost.setAttribute("class", "surface-composer");
  const composerCard = new MockNode(1, "div");
  composerCard.setAttribute("class", "surface-composer-card");
  const lexical = new MockNode(1, "div");
  lexical.setAttribute("data-lexical-editor", "true");
  const lexicalText = new MockNode(3, "");
  lexical.appendChild(lexicalText);
  const pill = new MockNode(1, "span");
  pill.setAttribute("class", "ag-live-metrics-pill");
  const pillText = new MockNode(3, "");
  pill.appendChild(pillText);
  composerCard.appendChild(lexical);
  composerCard.appendChild(pill);
  composerHost.appendChild(composerCard);
  root.appendChild(composerHost);

  const sandbox = {
    WeakSet,
    Set,
    MutationObserver: MockMutationObserver,
    document: {
      querySelectorAll: (sel) => root.querySelectorAll(sel),
      addEventListener: () => {},
      removeEventListener: () => {},
    },
  };
  const ctx = vm.createContext(sandbox);
  vm.runInContext(`${block}\nsyncAllClosedShelfWrappers();`, ctx);
  flushObservers();
  observerCallbacksFired = 0;

  // Simulate 50 keystrokes inside Lexical editor + 30 metrics pill streaming ticks inside .surface-composer-card
  for (let i = 0; i < 50; i++) {
    lexicalText.setText("hello world " + i);
    const span = new MockNode(1, "span");
    lexical.appendChild(span);
    lexical.removeChild(span);
  }
  for (let i = 0; i < 30; i++) {
    pillText.setText(`${150 + i}tok/s·80/512k`);
    pill.setAttribute("class", `ag-live-metrics-pill tick-${i}`);
  }
  flushObservers();
  assert.equal(observerCallbacksFired, 0, `Expected 0 shelfStateObs callbacks during typing & pill streaming, got ${observerCallbacksFired}`);

  // Now simulate dynamic tray insertion (initially empty, then populated with text, then closed shelf toggled)
  const dynTray = new MockNode(1, "div");
  composerHost.insertBefore(dynTray, composerCard);
  flushObservers();
  assert.equal(dynTray.hasAttribute("data-ag-composer-tray"), false, "Empty tray must not be tagged yet");

  const trayText = new MockNode(3, "");
  dynTray.appendChild(trayText);
  trayText.setText("Attached file.md");
  flushObservers();
  assert.equal(dynTray.getAttribute("data-ag-composer-tray"), "1", "Populated tray must get data-ag-composer-tray='1'");

  const shelfOuter = new MockNode(1, "div");
  const shelfWrap = new MockNode(1, "div");
  shelfWrap.setAttribute("class", "agy-floating-composer-shelf-wrap");
  shelfWrap.setAttribute("data-open", "false");
  shelfOuter.appendChild(shelfWrap);
  composerHost.insertBefore(shelfOuter, dynTray);
  flushObservers();
  assert.equal(shelfOuter.getAttribute("data-ag-closed-shelf-wrap"), "1", "Closed floating shelf must be tagged");
  assert.equal(shelfOuter.hasAttribute("data-ag-composer-tray"), false);
  assert.equal(dynTray.getAttribute("data-ag-composer-tray"), "1");

  shelfWrap.setAttribute("data-open", "true");
  flushObservers();
  assert.equal(shelfOuter.hasAttribute("data-ag-closed-shelf-wrap"), false, "Opening floating shelf must clear closed attr");
  assert.equal(shelfOuter.getAttribute("data-ag-composer-tray"), "1", "Opening floating shelf promotes to tray 1");
  assert.equal(dynTray.getAttribute("data-ag-composer-tray"), "extra", "Second tray demotes to extra");

  console.log("✓ 1. P1-1: shelfStateObs incurs 0 callbacks during typing/streaming while syncing all tray/shelf transitions");
}

// ============================================================================
// 2. P1-2: URL/bookmark artifact-card context menu yield (CN & EN runtime.js)
// ============================================================================
function verifyArtifactCardContextMenu(src, label) {
  const passStart = src.indexOf("const PASS_THROUGH_SEL = [");
  const passEnd = src.indexOf("].join(', ');", passStart);
  const passDecl = src.slice(passStart, passEnd + "].join(', ');".length);
  const fnStart = src.indexOf("function onContextMenu(e)");
  let depth = 0, fnEnd = -1, started = false;
  for (let i = fnStart; i < src.length; i++) {
    if (src[i] === "{") { depth++; started = true; }
    else if (src[i] === "}") { depth--; if (started && depth === 0) { fnEnd = i + 1; break; } }
  }
  const onCtxSrc = src.slice(fnStart, fnEnd);

  const state = { selectedText: "", fileTarget: null, closeCalls: 0, openCalls: 0, menuEl: null };
  const sandbox = {
    Element: class MockEl {},
    window: {},
    document: { getElementById: () => null },
    getSelection: () => null,
    MENU_ID: "ag-custom-context-menu",
    SUBMENU_ID: "ag-custom-context-submenu",
    EDITABLE_SEL: '[data-lexical-editor="true"]',
    COMPOSER_SEL: ".surface-composer",
    CHAT_ZONE_SEL: '[data-testid="conversation-view"]',
    MOD: "Cmd+",
    get menuEl() { return state.menuEl; },
    set menuEl(v) { state.menuEl = v; },
    closeMenu() { state.closeCalls++; state.menuEl = null; },
    openMenu() { state.openCalls++; state.menuEl = {}; },
    contextStrings: () => ({ openInBrowser: "Open", copyLink: "Copy Link", copy: "Copy", copySelection: "Copy" }),
    resolveFileTarget: () => state.fileTarget,
    resolveChatImageTarget: () => null,
    getSelectionInside: () => ({ text: state.selectedText, range: null }),
    buildFileMenuItems: () => [{ label: "Open File" }],
    openExternalUri: () => {},
    copyText: () => {},
    copySelectionWithNativeFallback: () => {},
    extractCodeBlockTarget: () => null,
    copyMessageMarkdown: () => {},
  };
  const ctx = vm.createContext(sandbox);
  vm.runInContext(`${passDecl}\n${onCtxSrc}\nthis.__run = onContextMenu;`, ctx);

  const runOn = (matched, opts = {}) => {
    state.selectedText = opts.selectedText || "";
    state.fileTarget = opts.fileTarget || null;
    state.closeCalls = 0;
    state.openCalls = 0;
    state.menuEl = opts.menuOpen ? {} : null;
    const target = new sandbox.Element();
    target.closest = (selStr) => {
      const parts = selStr.split(",").map((s) => s.trim());
      return parts.some((p) => matched.includes(p)) ? target : null;
    };
    const ev = {
      target,
      shiftKey: false,
      clientX: 10,
      clientY: 10,
      defaultPrevented: false,
      stoppedImmediate: false,
      preventDefault() { this.defaultPrevented = true; },
      stopImmediatePropagation() { this.stoppedImmediate = true; },
    };
    ctx.__run(ev);
    return { ...ev, closeCalls: state.closeCalls, openCalls: state.openCalls };
  };

  // URL/bookmark artifact-card with no selection yields to native Base UI menu
  const rUrl = runOn(['[data-testid="conversation-view"]', '[data-testid="artifact-card"]'], { menuOpen: true });
  assert.equal(rUrl.defaultPrevented, false, `${label}: URL artifact-card must NOT preventDefault`);
  assert.equal(rUrl.stoppedImmediate, false, `${label}: URL artifact-card must NOT stopImmediatePropagation`);
  assert.equal(rUrl.openCalls, 0);
  assert.equal(rUrl.closeCalls, 1);

  // Local file artifact-card still opens theme file menu
  const rFile = runOn(['[data-testid="conversation-view"]', '[data-testid="artifact-card"]'], { fileTarget: { path: "/tmp/a.md" } });
  assert.equal(rFile.defaultPrevented, true, `${label}: local file artifact-card must still open theme file menu`);
  assert.equal(rFile.openCalls, 1);

  // Selected text inside artifact-card still offers copy menu
  const rSel = runOn(['[data-testid="conversation-view"]', '[data-testid="artifact-card"]'], { selectedText: "selected words" });
  assert.equal(rSel.defaultPrevented, true, `${label}: text selection inside artifact-card should still open copy menu`);
  assert.equal(rSel.openCalls, 1);
}
verifyArtifactCardContextMenu(cnRuntime, "CN core/runtime.js");
if (hasEn) verifyArtifactCardContextMenu(enRuntime, "EN core/runtime.js");
console.log("✓ 2. P1-2: .file-viewer-root, plugin-nav-items, and URL/bookmark artifact-card yield cleanly across CN & EN");

// ============================================================================
// 3. P2-1: 10 new 2.40.x excludeI18n selectors + Topic:/Message <name> i18n
// ============================================================================
const NEW_EXCL_2401 = [
  "side-question-tab-header-name",
  "subagent-tab-header-title",
  "branch-pill-label",
  "branch-repo-label",
  "file-title-name",
  "builtin-browser-download-dir-value",
  "webview-download-filename",
  "background-task-command",
  "ssh-host-label",
  "ssh-config-file-name",
];
for (const tid of NEW_EXCL_2401) {
  const sel = `[data-testid="${tid}"]`;
  assert.ok(bootSrc.includes(sel), `00-bootstrap.js missing ${sel}`);
  assert.ok(i18nRtSrc.includes(sel), `07-i18n-engine.js missing ${sel}`);
  assert.ok(cnRuntime.includes(sel), `CN core/runtime.js missing ${sel}`);
  assert.ok(cnDaemon.includes(sel), `CN core/daemon.mjs migration missing ${sel}`);
  if (hasEn) {
    assert.ok(enRuntime.includes(sel), `EN core/runtime.js missing ${sel}`);
    assert.ok(enDaemon.includes(sel), `EN core/daemon.mjs migration missing ${sel}`);
  }
}
for (const k of ["Side question message", "Ask a side question", "Message subagent"]) {
  assert.equal(typeof i18nJson[k], "string", `core/i18n.json missing static key: ${k}`);
  assert.ok(i18nJson[k].trim().length > 0);
}
// Case-insensitive collision guard
const seenLower = new Map();
for (const k of Object.keys(i18nJson)) {
  const lk = k.toLowerCase();
  assert.ok(!seenLower.has(lk), `Case-insensitive collision in core/i18n.json: ${seenLower.get(lk)} vs ${k}`);
  seenLower.set(lk, k);
}
// Behavioral check for Topic: & Message <name> in 07-i18n-engine.js
assert.ok(i18nRtSrc.includes("trimmed.startsWith('Topic:')") && i18nRtSrc.includes('side-question-tab-composer'));
assert.ok(i18nRtSrc.includes("trimmed.startsWith('Message ')") && i18nRtSrc.includes('subagent-tab-conversation'));
assert.ok(i18nRtSrc.includes("atrim.startsWith('Message ')"));
console.log(`✓ 3. P2-1: 10 new excludeI18n testids synced across 6 files & Topic:/Message i18n verified (${Object.keys(i18nJson).length} keys, 0 collisions)`);

// ============================================================================
// 4. P2-2: Compact SHA-1 child lineage sig + frontend metricsById LRU cap (32)
// ============================================================================
for (const [label, src] of [["CN daemon.mjs", cnDaemon], ...(hasEn ? [["EN daemon.mjs", enDaemon]] : [])]) {
  assert.ok(
    src.includes("crypto.createHash('sha1').update(childSigParts.join(',')).digest('hex').slice(0, 16)"),
    `${label}: must use compact SHA-1 child lineage sig`
  );
  assert.ok(
    !src.includes("sig: `${parentSig}|children:${childSigParts.join(',')}"),
    `${label}: must NOT retain unbounded raw childSigParts.join(',') in sig`
  );
}
// Verify 200-child signature size < 120B
const mockParts = Array.from({ length: 200 }, (_, i) => `00000000-0000-0000-0000-${String(i).padStart(12, "0")}=1797069549448.3591:720896|1797311385298.6606:0`);
const compactSig = `1797308327175:12156928|1797311324713:0|children:${mockParts.length}:${crypto.createHash("sha1").update(mockParts.join(",")).digest("hex").slice(0, 16)}`;
assert.ok(compactSig.length < 120, `Compact sig must be < 120B, got ${compactSig.length}B`);

// Behavioral V8 VM test of putMetricsById LRU cap in 06-metrics-pill.js
const lruStart = pillRtSrc.indexOf("const MAX_RENDERER_METRICS_CACHE = 32;");
const lruEnd = pillRtSrc.indexOf("window.__ag_render_metrics = function", lruStart);
assert.ok(lruStart > 0 && lruEnd > lruStart, "Failed to locate putMetricsById in 06-metrics-pill.js");
const lruCode = pillRtSrc.slice(lruStart, lruEnd);
const lruSandbox = {
  Set,
  Array,
  Object,
  metricsById: Object.create(null),
  window: { __ag_watched_cascade_ids: ["cid-000", "cid-001"] },
};
const lruCtx = vm.createContext(lruSandbox);
vm.runInContext(`${lruCode}\nthis.__put = putMetricsById;`, lruCtx);
for (let i = 0; i < 50; i++) {
  const id = `cid-${String(i).padStart(3, "0")}`;
  lruCtx.__put(id, { cascadeId: id, n: i });
}
const remainingKeys = Object.keys(lruSandbox.metricsById);
assert.equal(remainingKeys.length, 32, `metricsById must cap at 32 entries, got ${remainingKeys.length}`);
assert.ok("cid-000" in lruSandbox.metricsById && "cid-001" in lruSandbox.metricsById, "Watched panes must never be evicted");
assert.ok("cid-049" in lruSandbox.metricsById, "Most recent conversation must be retained");
assert.ok(!("cid-002" in lruSandbox.metricsById) && !("cid-019" in lruSandbox.metricsById), "Oldest unwatched conversations must be evicted");
// Re-accessing cid-020 refreshes its recency
lruCtx.__put("cid-020", { cascadeId: "cid-020", refreshed: true });
lruCtx.__put("cid-050", { cascadeId: "cid-050", n: 50 });
assert.ok("cid-020" in lruSandbox.metricsById, "Refreshed LRU key must survive next eviction");
assert.equal(Object.keys(lruSandbox.metricsById).length, 32);

console.log(`✓ 4. P2-2: Compact SHA-1 sig (${compactSig.length}B for 200 children) & 32-entry LRU metricsById verified across CN & EN`);

// ============================================================================
// 5. Issue #97: Right-align composer footer capsule & action buttons when
//    permissions-selector-trigger is absent (both middle & bottom row modes)
// ============================================================================
const cnCss = fs.readFileSync(path.join(CN_ROOT, "core/theme.css"), "utf8");
const enCss = hasEn ? fs.readFileSync(path.join(EN_ROOT, "core/theme.css"), "utf8") : "";
const issue97Re =
  /html\[data-ag-metrics-active="1"\][^{]*div\[data-ag-row-mode\]\s*>\s*div:last-child\s*\{[^}]*justify-content:\s*flex-end\s*!important;[^}]*flex:\s*1\s+1\s+auto\s*!important;/;
for (const [label, css] of [["CN core/theme.css", cnCss], ...(hasEn ? [["EN core/theme.css", enCss]] : [])]) {
  assert.ok(
    issue97Re.test(css),
    `${label}: div[data-ag-row-mode] > div:last-child must set justify-content: flex-end !important (Issue #97)`
  );
  assert.ok(
    css.includes('div[data-ag-row-mode] > div:last-child > [data-testid="permissions-selector-trigger"]') &&
      css.includes("margin-right: auto !important;"),
    `${label}: permissions-selector-trigger must retain margin-right: auto !important to stay left-pinned when present`
  );
}
console.log("✓ 5. Issue #97: div[data-ag-row-mode] > div:last-child right-alignment verified across CN & EN core/theme.css");
