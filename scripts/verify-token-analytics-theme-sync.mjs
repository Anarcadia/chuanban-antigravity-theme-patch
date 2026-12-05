#!/usr/bin/env node
/**
 * Token Analytics Multi-Switch Theme Sync Regression Suite
 * (`scripts/verify-token-analytics-theme-sync.mjs`)
 *
 * Verifies:
 *   1. `styles.css`: complete `[data-theme="dark"]` surface fallbacks & `html, body` `!important` guard
 *      against `/preload.js` inline light-mode body styles.
 *   2. `app.js` standalone Sidecar multi-switch resilience (9 consecutive switches without remounting):
 *      - `#hex`, `rgb()`, `color(srgb ...)`, `oklch()`, `oklab()`, `lab()` luminance parsing
 *      - SDK hint-only `theme-change` (`{ type: "theme-change", themeType }` without `cssVariables`)
 *      - Stale inline `--background` / `--card` / `--secondary` eviction on opposite-polarity or native reset
 *      - Zero `MutationObserver` feedback loops
 *   3. End-to-end `core/runtime.js` host -> mounted `<iframe data-testid="sidecar-iframe">` live relay:
 *      - Synchronous `#ag-theme-bridge-vars` update BEFORE `requestAnimationFrame` on `body.classList` toggle
 *      - Consecutive polarity toggles & same-polarity Chuanban preset switches (`Morandi` <-> `Meadow` <->
 *        `Forest Night` <-> `Warm Night` <-> `Native`) updating Token Analytics live in-place.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const SIDECAR_DIR = path.join(REPO_ROOT, "plugins", "chuanban-token-analytics", "sidecars", "token_analytics");

const stylesCss = fs.readFileSync(path.join(SIDECAR_DIR, "styles.css"), "utf8");
const appJsCode = fs.readFileSync(path.join(SIDECAR_DIR, "app.js"), "utf8");
const runtimeTemplate = fs.readFileSync(path.join(REPO_ROOT, "core", "runtime.js"), "utf8");
const baseCss = fs.readFileSync(path.join(REPO_ROOT, "core", "theme.css"), "utf8");

// 1. Static CSS checks for dark fallback tokens & inline body override protection
{
  const darkBlockMatch = /\[data-theme="dark"\]\s*\{([\s\S]*?)\}/.exec(stylesCss);
  assert.ok(darkBlockMatch, '[data-theme="dark"] block must exist in styles.css');
  const darkBlock = darkBlockMatch[1];
  for (const requiredToken of [
    "--ta-bg:",
    "--ta-fg:",
    "--ta-card:",
    "--ta-border:",
    "--ta-muted:",
    "--ta-muted-fg:",
    "--ta-secondary:",
    "--ta-primary:",
  ]) {
    assert.ok(darkBlock.includes(requiredToken), `[data-theme="dark"] must define fallback ${requiredToken}`);
  }
  assert.match(stylesCss, /background:\s*var\(--ta-bg\)\s*!important\s*;/);
  assert.match(stylesCss, /color:\s*var\(--ta-fg\)\s*!important\s*;/);
  console.log("✓ Theme Sync Test 1 passed: styles.css dark surface fallbacks & !important body guards verified.");
}

// Helper: create realistic Sidecar iframe sandbox running `token_analytics/app.js`
function createTokenAnalyticsIframeSandbox({ initialBg = "#fafafa", initialBodyBg = "#fafafa" } = {}) {
  let mutationNotifyCount = 0;
  const observers = [];

  function notifyAttrMutation(target, attrName) {
    mutationNotifyCount++;
    assert.ok(mutationNotifyCount < 200, "Detected infinite MutationObserver loop in token_analytics/app.js");
    for (const obs of observers) {
      for (const rec of obs.records) {
        if (rec.target === target && rec.opts?.attributes) {
          if (!rec.opts.attributeFilter || rec.opts.attributeFilter.includes(attrName)) {
            obs.cb([{ type: "attributes", target, attributeName: attrName }]);
          }
        }
      }
    }
  }

  class MockStyle {
    constructor(owner) {
      this.owner = owner;
      this.props = new Map();
      this._colorScheme = "";
      this._cssText = "";
    }
    set cssText(v) {
      this._cssText = String(v || "");
      this.props.clear();
      for (const part of this._cssText.split(";")) {
        const idx = part.indexOf(":");
        if (idx > 0) {
          const k = part.slice(0, idx).trim();
          const val = part.slice(idx + 1).trim();
          if (k) this.props.set(k, val);
        }
      }
      notifyAttrMutation(this.owner, "style");
    }
    get cssText() {
      return this._cssText;
    }
    get colorScheme() {
      return this._colorScheme;
    }
    set colorScheme(v) {
      const next = String(v || "");
      if (this._colorScheme !== next) {
        this._colorScheme = next;
        this.props.set("color-scheme", next);
        notifyAttrMutation(this.owner, "style");
      }
    }
    setProperty(k, v) {
      const next = String(v ?? "");
      if (this.props.get(k) !== next) {
        this.props.set(k, next);
        notifyAttrMutation(this.owner, "style");
      }
    }
    getPropertyValue(k) {
      return this.props.get(k) || "";
    }
    removeProperty(k) {
      if (this.props.has(k)) {
        this.props.delete(k);
        notifyAttrMutation(this.owner, "style");
      }
    }
  }

  class MockClassList {
    constructor(owner, initial = "") {
      this.owner = owner;
      this.set = new Set(initial.split(/\s+/).filter(Boolean));
    }
    add(...names) {
      let changed = false;
      for (const n of names) {
        if (n && !this.set.has(n)) {
          this.set.add(n);
          changed = true;
        }
      }
      if (changed) notifyAttrMutation(this.owner, "class");
    }
    remove(...names) {
      let changed = false;
      for (const n of names) {
        if (this.set.delete(n)) changed = true;
      }
      if (changed) notifyAttrMutation(this.owner, "class");
    }
    toggle(name, force) {
      const shouldAdd = force === undefined ? !this.set.has(name) : Boolean(force);
      if (shouldAdd) this.add(name);
      else this.remove(name);
      return shouldAdd;
    }
    contains(name) {
      return this.set.has(name);
    }
    toString() {
      return [...this.set].join(" ");
    }
  }

  class MockEl {
    constructor(tag = "div", id = "", cls = "", dataset = {}) {
      this.tagName = tag.toUpperCase();
      this.id = id;
      this.classList = new MockClassList(this, cls);
      this.dataset = { ...dataset };
      this.attrs = {};
      this.style = new MockStyle(this);
      this.listeners = new Map();
      this.children = [];
      this.innerHTML = "";
      this.textContent = "";
      this.value = "";
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    setAttribute(k, v) {
      this.attrs[k] = String(v);
      if (k === "class") this.classList = new MockClassList(this, v);
      notifyAttrMutation(this, k);
    }
    getAttribute(k) {
      return this.attrs[k] ?? null;
    }
    appendChild(child) {
      if (child) child.parentElement = this;
      this.children.push(child);
      return child;
    }
    remove() {}
    closest() {
      return null;
    }
  }

  const ids = [
    "brand-title", "pricing-badge", "brand-sub", "single-scope-tag", "refresh-btn",
    "range-group", "metric-group", "scope-group", "active-filters-bar", "status-banner",
    "current-conv-section", "kpi-grid", "trend-title", "heatmap-sub", "daily-mode-group",
    "heatmap-wrap", "heatmap-months", "heatmap-weekdays", "heatmap-grid", "heatmap-streak",
    "legend-less", "legend-more", "bars-wrap", "bars-chart", "tab-toolbar", "tab-panel",
    "leg-in", "leg-cache", "leg-out", "footer-disclaimer", "perf-meta", "ag-ta-cursor-tip",
  ];
  const byId = new Map(ids.map((id) => [id, new MockEl("div", id, id === "active-filters-bar" || id === "bars-wrap" ? "hidden" : "")]));
  byId.get("scope-group").querySelectorAll = () => [];
  const tabsContainer = new MockEl("div", "", "tabs");

  const docElem = new MockEl("html");
  const bodyElem = new MockEl("body");
  if (initialBg) docElem.style.setProperty("--background", initialBg);
  if (initialBodyBg) {
    bodyElem.style.setProperty("background-color", initialBodyBg);
    bodyElem.style.setProperty("color", "#141614");
  }

  const winListeners = new Map();

  function resolveProbeColor(el) {
    const rawColor = el.style.getPropertyValue("color") || "";
    const mVar = /^var\(\s*(--[a-zA-Z0-9_-]+)(?:\s*,\s*([^)]+))?\s*\)$/.exec(rawColor);
    if (mVar) {
      const val = docElem.style.getPropertyValue(mVar[1]) || (mVar[2] ? mVar[2].trim() : "");
      return val || "rgb(0, 0, 0)";
    }
    return rawColor || "rgb(250, 250, 250)";
  }

  const mockDocument = {
    title: "",
    hidden: false,
    documentElement: docElem,
    body: bodyElem,
    getElementById: (id) => byId.get(id) || null,
    createElement: (tag) => new MockEl(tag),
    addEventListener: () => {},
    querySelector: (sel) => (sel === ".tabs" ? tabsContainer : null),
    querySelectorAll: () => [],
  };

  const preloadUncaughtErrors = [];
  const fakeParent = { isMockHostParent: true };
  const mockWindow = {
    innerWidth: 480,
    innerHeight: 820,
    location: { search: "" },
    parent: fakeParent,
    matchMedia: () => ({ matches: false }),
    addEventListener: (type, fn) => {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    postMessage: (data, _origin, source = fakeParent) => {
      const ev = { data, source };
      for (const fn of winListeners.get("message") || []) {
        fn(ev);
      }
    },
    getComputedStyle: (el) => {
      if (el === docElem) {
        return {
          getPropertyValue: (k) => docElem.style.getPropertyValue(k),
        };
      }
      return {
        color: resolveProbeColor(el),
        getPropertyValue: (k) => el?.style?.getPropertyValue?.(k) || "",
      };
    },
    MutationObserver: class {
      constructor(cb) {
        this.cb = cb;
        this.records = [];
        observers.push(this);
      }
      observe(target, opts) {
        this.records.push({ target, opts });
      }
      disconnect() {
        this.records = [];
      }
    },
    URLSearchParams,
    sidecar: {
      fetch: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          uiLang: "zh-CN",
          elapsedMs: 2,
          cacheHits: 1,
          scannedDbs: 1,
          containers: [{ id: "stable", label: "Stable", dbCount: 1 }],
          filters: { dates: [] },
          kpi: {
            weightedTokens: 42000,
            totalTokens: 90000,
            billableTokens: 15000,
            inputTokens: 10000,
            cacheReadTokens: 75000,
            outputTokens: 5000,
            thinkingTokens: 1000,
            calls: 5,
            costUsd: 0.25,
            cacheHitRate: 0.88,
            activeDays: 2,
            windowDays: 30,
            streakDays: 2,
            conversations: 1,
            subagentConversations: 0,
            projectCount: 1,
            peakDay: { date: "2026-12-03", weighted: 30000 },
          },
          heatmap: [{ date: "2026-12-03", weighted: 30000, total: 60000, billable: 10000, calls: 3, inRange: true }],
          models: [{ model: "Claude Opus 5.5 (High)", pool: "Claude", weighted: 42000, input: 10000, cacheRead: 75000, output: 5000, thinking: 1000, calls: 5, costUsd: 0.25 }],
          pools: [{ pool: "Claude", weighted: 42000, input: 10000, cacheRead: 75000, output: 5000, calls: 5, costUsd: 0.25 }],
          scenarios: [{ scenario: "tools", weighted: 42000, input: 10000, cacheRead: 75000, output: 5000, calls: 5, costUsd: 0.25 }],
          projects: [{ key: "p1", name: "chuanban", path: "/workspace/chuanban", weighted: 42000, conversations: 1, calls: 5, costUsd: 0.25 }],
          topConversations: [],
        }),
      }),
    },
  };

  // Verbatim Antigravity 2.38.0 official Sidecar SDK `/preload.js` theme-change listener
  // (intentionally NO optional chaining on `event.data.payload.cssVariables` to catch B1 regressions!)
  mockWindow.addEventListener("message", (event) => {
    try {
      if (event.data?.type === "theme-change") {
        const vars = event.data.payload.cssVariables;
        for (const [key, value] of Object.entries(vars)) {
          docElem.style.setProperty(key, value);
        }
      }
    } catch (err) {
      preloadUncaughtErrors.push(err);
    }
  });

  vm.runInNewContext(
    appJsCode,
    {
      window: mockWindow,
      document: mockDocument,
      location: mockWindow.location,
      getComputedStyle: mockWindow.getComputedStyle,
      MutationObserver: mockWindow.MutationObserver,
      URLSearchParams,
      setTimeout,
      clearTimeout,
      console,
    },
    { filename: "token_analytics/app.js" }
  );

  return {
    window: mockWindow,
    document: mockDocument,
    docElem,
    bodyElem,
    byId,
    fakeParent,
    getMutationCount: () => mutationNotifyCount,
    getPreloadErrors: () => preloadUncaughtErrors.slice(),
  };
}

// 2. Standalone Token Analytics Sidecar 9-step consecutive theme-switch test
{
  const ta = createTokenAnalyticsIframeSandbox({ initialBg: "#fafafa", initialBodyBg: "#fafafa" });
  await new Promise((r) => setTimeout(r, 15));

  // Initial state: light, preload inline body fallback cleared
  assert.equal(ta.docElem.dataset.theme, "light");
  assert.equal(ta.docElem.style.colorScheme, "light");
  assert.equal(ta.bodyElem.style.getPropertyValue("background-color"), "", "Preload body inline bg must be cleared");
  assert.ok(ta.byId.get("heatmap-grid").innerHTML.includes("hm-cell"), "Heatmap rendered");

  // Switch 1: Light -> Dark via <html style> mutation (simulating /preload.js initial dark injection)
  ta.docElem.style.setProperty("--background", "#15191c");
  ta.docElem.style.setProperty("--card", "#1c2125");
  ta.docElem.style.setProperty("--secondary", "rgba(255, 255, 255, 0.08)");
  assert.equal(ta.docElem.dataset.theme, "dark", "Switch 1 (Light -> Dark) failed");
  assert.equal(ta.docElem.style.colorScheme, "dark");

  // Switch 2: Dark -> Native Light using CSS Color 4 `oklch(0.97 0.01 90)` (regression test for scale=255 bug!)
  ta.docElem.style.setProperty("--background", "oklch(0.97 0.01 90)");
  assert.equal(ta.docElem.dataset.theme, "light", "Switch 2 (Dark -> oklch Light) failed");
  assert.equal(ta.docElem.style.colorScheme, "light");

  // Switch 3: Native Light -> Native Dark using `oklch(0.18 0.01 260)`
  ta.docElem.style.setProperty("--background", "oklch(0.18 0.01 260)");
  assert.equal(ta.docElem.dataset.theme, "dark", "Switch 3 (oklch Light -> oklch Dark) failed");

  // Switch 4: Stale dark inline variables on <html> + private `ag-sidecar-theme` back to Default Light (empty vars)
  ta.docElem.style.setProperty("--background", "#070708");
  ta.docElem.style.setProperty("--card", "#1c1c1e");
  ta.docElem.style.setProperty("--secondary", "rgba(255, 255, 255, 0.075)");
  ta.docElem.style.setProperty("--font-family", "Sarasa Gothic");
  ta.window.postMessage({
    type: "ag-sidecar-theme",
    payload: { theme: "Default Light", themeType: "light", cssVariables: {} },
    chuanbanSync: true,
  });
  assert.equal(ta.docElem.dataset.theme, "light", "Switch 4 (Stale dark inline -> private Light) failed");
  assert.equal(ta.docElem.style.colorScheme, "light");
  assert.equal(ta.docElem.style.getPropertyValue("--background"), "", "Stale dark --background must be stripped");
  assert.equal(ta.docElem.style.getPropertyValue("--card"), "", "Stale dark --card must be stripped");
  assert.equal(ta.docElem.style.getPropertyValue("--secondary"), "", "Stale dark --secondary must be stripped");
  assert.equal(ta.docElem.style.getPropertyValue("--font-family"), "", "Stale --font-family must be stripped");

  // Switch 5: Official SDK `theme-change` with nested `payload.cssVariables` (no themeType) to Dark
  ta.window.postMessage({
    type: "theme-change",
    payload: {
      cssVariables: {
        "--background": "oklch(0.18 0.01 260)",
        "--foreground": "#EAEAEA",
      },
    },
  });
  assert.equal(ta.docElem.dataset.theme, "dark", "Switch 5 (Official payload theme-change -> Dark) failed");
  assert.equal(ta.docElem.style.colorScheme, "dark");

  // Switch 5b: Unrelated event.source must be ignored
  ta.window.postMessage(
    {
      type: "ag-sidecar-theme",
      payload: { theme: "Default Light", themeType: "light", cssVariables: { "--background": "#FFFFFF" } },
    },
    "*",
    { isRogueIframe: true }
  );
  assert.equal(ta.docElem.dataset.theme, "dark", "Message from non-parent event.source must be ignored");

  // Switch 6: Dark -> Chuanban Morandi Light via private `ag-sidecar-theme` with payload envelope
  ta.window.postMessage({
    type: "ag-sidecar-theme",
    payload: {
      theme: "chuanban-morandi-light",
      themeType: "light",
      cssVariables: {
        "--background": "#F4F1EA",
        "--foreground": "#24221F",
        "--card": "#FAF8F3",
        "--primary": "#8C6D53",
      },
    },
    chuanbanSync: true,
  });
  assert.equal(ta.docElem.dataset.theme, "light", "Switch 6 (Dark -> Morandi Light) failed");
  assert.equal(ta.docElem.style.getPropertyValue("--background"), "#F4F1EA");
  assert.equal(ta.docElem.style.getPropertyValue("--primary"), "#8C6D53");

  // Switch 7: Same-polarity Chuanban preset switch (Morandi Light -> Meadow Light)
  ta.window.postMessage({
    type: "ag-sidecar-theme",
    payload: {
      theme: "chuanban-meadow-light",
      themeType: "light",
      cssVariables: {
        "--background": "#FAFBF9",
        "--foreground": "#141614",
        "--card": "#FFFFFF",
        "--primary": "#256847",
      },
    },
    chuanbanSync: true,
  });
  assert.equal(ta.docElem.dataset.theme, "light", "Switch 7 (Morandi -> Meadow) failed");
  assert.equal(ta.docElem.style.getPropertyValue("--background"), "#FAFBF9");
  assert.equal(ta.docElem.style.getPropertyValue("--primary"), "#256847");

  // Switch 8: Same-polarity reset back to Native Light (empty cssVariables object clears custom tokens)
  ta.window.postMessage({
    type: "ag-sidecar-theme",
    payload: {
      theme: "Default Light",
      themeType: "light",
      cssVariables: {},
    },
    chuanbanSync: true,
  });
  assert.equal(ta.docElem.dataset.theme, "light", "Switch 8 (Meadow -> Native Light) failed");
  assert.equal(ta.docElem.style.getPropertyValue("--background"), "");
  assert.equal(ta.docElem.style.getPropertyValue("--primary"), "");

  // Switch 9: Native Light -> Forest Night Dark
  ta.window.postMessage({
    type: "ag-sidecar-theme",
    payload: {
      theme: "chuanban-forest-night-dark",
      themeType: "dark",
      cssVariables: {
        "--background": "#181B18",
        "--foreground": "#EAEFEA",
        "--card": "#202420",
        "--primary": "#55A97A",
      },
    },
    chuanbanSync: true,
  });
  assert.equal(ta.docElem.dataset.theme, "dark", "Switch 9 (Native Light -> Forest Night Dark) failed");
  assert.equal(ta.docElem.style.getPropertyValue("--background"), "#181B18");
  assert.equal(ta.getPreloadErrors().length, 0, `Official /preload.js stub threw errors: ${ta.getPreloadErrors().map(String).join("; ")}`);
  assert.ok(ta.getMutationCount() < 80, `Expected bounded mutations, got ${ta.getMutationCount()}`);

  console.log("✓ Theme Sync Test 2 passed: 9 consecutive switches + official preload.js 0 uncaught error + event.source guard verified.");
}

// 3. End-to-End Host `core/runtime.js` -> Mounted Sidecar `<iframe data-testid="sidecar-iframe">` live relay & anti-race check
{
  const taIframeApp = createTokenAnalyticsIframeSandbox({ initialBg: "#fafafa", initialBodyBg: "#fafafa" });
  await new Promise((r) => setTimeout(r, 15));

  const storageMap = new Map();
  class MockStorage {
    getItem(k) { return storageMap.has(String(k)) ? storageMap.get(String(k)) : null; }
    setItem(k, v) { storageMap.set(String(k), String(v)); }
    removeItem(k) { storageMap.delete(String(k)); }
  }
  const localStorage = new MockStorage();
  const elementsById = new Map();
  const hostObservers = [];
  const pendingRafs = [];
  const swarmMessages = [];

  function notifyHostMutations(target, attrName) {
    for (const obs of hostObservers) {
      for (const rec of obs.targets) {
        if (rec.target === target && rec.opts?.attributes) {
          if (!rec.opts.attributeFilter || rec.opts.attributeFilter.includes(attrName)) {
            obs.cb([{ type: "attributes", target, attributeName: attrName, addedNodes: [], removedNodes: [] }]);
          }
        }
      }
    }
  }

  class HostStyleMap {
    constructor(owner) { this.owner = owner; this._map = new Map(); this.colorScheme = ""; }
    setProperty(k, v) { this._map.set(k, String(v)); notifyHostMutations(this.owner, "style"); }
    getPropertyValue(k) { return this._map.get(k) || ""; }
    removeProperty(k) { this._map.delete(k); notifyHostMutations(this.owner, "style"); }
    get length() { return this._map.size; }
  }

  class HostClassList {
    constructor(owner) { this.owner = owner; this._set = new Set(); }
    add(...cls) {
      let changed = false;
      for (const c of cls) { if (!this._set.has(c)) { this._set.add(c); changed = true; } }
      if (changed) notifyHostMutations(this.owner, "class");
    }
    remove(...cls) {
      let changed = false;
      for (const c of cls) { if (this._set.delete(c)) changed = true; }
      if (changed) notifyHostMutations(this.owner, "class");
    }
    contains(c) { return this._set.has(c); }
    toggle(c, force) {
      const next = force !== undefined ? !!force : !this._set.has(c);
      if (next) this.add(c); else this.remove(c);
      return next;
    }
  }

  class HostElement {
    constructor(tagName) {
      this.tagName = String(tagName || "DIV").toUpperCase();
      this.nodeType = 1;
      this.attributes = new Map();
      this.children = [];
      this.parentNode = null;
      this.parentElement = null;
      this.style = new HostStyleMap(this);
      this.classList = new HostClassList(this);
      this._id = "";
      this.textContent = "";
      this.innerHTML = "";
      this.disabled = false;
      this.sheet = { disabled: false };
      this.contentWindow = null;
    }
    get id() { return this._id; }
    set id(val) {
      if (this._id && elementsById.get(this._id) === this) elementsById.delete(this._id);
      this._id = String(val || "");
      if (this._id) elementsById.set(this._id, this);
    }
    setAttribute(k, v) {
      if (k === "id") { this.id = v; return; }
      this.attributes.set(k, String(v));
      notifyHostMutations(this, k);
    }
    getAttribute(k) {
      if (k === "id") return this._id || null;
      return this.attributes.has(k) ? this.attributes.get(k) : null;
    }
    hasAttribute(k) {
      if (k === "id") return Boolean(this._id);
      return this.attributes.has(k);
    }
    removeAttribute(k) {
      if (k === "id") { this.id = ""; return; }
      this.attributes.delete(k);
      notifyHostMutations(this, k);
    }
    appendChild(child) {
      child.parentNode = this;
      child.parentElement = this;
      this.children.push(child);
      if (child._id) elementsById.set(child._id, child);
      return child;
    }
    prepend(child) {
      child.parentNode = this;
      child.parentElement = this;
      this.children.unshift(child);
      if (child._id) elementsById.set(child._id, child);
      return child;
    }
    insertBefore(child, ref) {
      child.parentNode = this;
      child.parentElement = this;
      const idx = this.children.indexOf(ref);
      if (idx >= 0) this.children.splice(idx, 0, child);
      else this.children.push(child);
      if (child._id) elementsById.set(child._id, child);
      return child;
    }
    remove() {
      if (this._id && elementsById.get(this._id) === this) elementsById.delete(this._id);
      if (this.parentNode) {
        const i = this.parentNode.children.indexOf(this);
        if (i >= 0) this.parentNode.children.splice(i, 1);
        this.parentNode = null;
        this.parentElement = null;
      }
    }
    addEventListener() {}
    removeEventListener() {}
  }

  const documentElement = new HostElement("HTML");
  const head = new HostElement("HEAD");
  const body = new HostElement("BODY");
  body.setAttribute("data-agy-theme", "default");
  documentElement.appendChild(head);
  documentElement.appendChild(body);

  // Mount Token Analytics Sidecar iframe, a third-party Sidecar (official preload-only, e.g. Amark), AND Swarm iframe
  const sidecarIframe = new HostElement("IFRAME");
  sidecarIframe.setAttribute("data-testid", "sidecar-iframe");
  sidecarIframe.setAttribute("src", "plugin://chuanban-token-analytics--pane/pane");
  sidecarIframe.contentWindow = {
    postMessage: (payload) => taIframeApp.window.postMessage(payload),
  };
  body.appendChild(sidecarIframe);

  const thirdPartyVars = new Map([["--sidebar", "#112233"]]);
  const thirdPartyPreloadErrors = [];
  const thirdPartyIframe = new HostElement("IFRAME");
  thirdPartyIframe.setAttribute("data-testid", "sidecar-iframe");
  thirdPartyIframe.setAttribute("src", "plugin://amark-editor--pane/pane");
  thirdPartyIframe.contentWindow = {
    postMessage: (data) => {
      try {
        if (data?.type === "theme-change") {
          const vars = data.payload.cssVariables;
          for (const [k, v] of Object.entries(vars)) thirdPartyVars.set(k, v);
        }
      } catch (err) {
        thirdPartyPreloadErrors.push(err);
      }
    },
  };
  body.appendChild(thirdPartyIframe);

  const swarmIframe = new HostElement("IFRAME");
  swarmIframe.setAttribute("src", "plugin://swarm--panel/index.html");
  swarmIframe.contentWindow = {
    postMessage: (payload) => swarmMessages.push(payload),
  };
  body.appendChild(swarmIframe);

  function allHostElements(root = documentElement) {
    const out = [root];
    for (const c of root.children) out.push(...allHostElements(c));
    return out;
  }

  function matchesHostSelector(el, sel) {
    if (sel === "[data-chuanban-bridge-wallpaper]") return el.hasAttribute("data-chuanban-bridge-wallpaper");
    if (sel === '[data-plugin-theme-wallpaper]:not([data-chuanban-bridge-wallpaper])') {
      return el.hasAttribute("data-plugin-theme-wallpaper") && !el.hasAttribute("data-chuanban-bridge-wallpaper");
    }
    if (sel === 'iframe[data-testid="sidecar-iframe"], iframe[src^="plugin://"]') {
      if (el.tagName !== "IFRAME") return false;
      const src = String(el.getAttribute("src") || "");
      return el.getAttribute("data-testid") === "sidecar-iframe" || src.startsWith("plugin://");
    }
    if (sel.includes("body[data-agy-theme]")) return el === body && body.hasAttribute("data-agy-theme");
    return false;
  }

  const hostDocument = {
    readyState: "complete",
    hidden: false,
    documentElement,
    head,
    body,
    createElement: (tag) => new HostElement(tag),
    createTreeWalker: () => ({ nextNode: () => null }),
    getElementById: (id) => elementsById.get(id) || null,
    getElementsByTagName: (tag) => {
      const u = String(tag).toUpperCase();
      if (u === "HEAD") return [head];
      if (u === "BODY") return [body];
      return [];
    },
    querySelector: (sel) => allHostElements().find((e) => matchesHostSelector(e, sel)) || null,
    querySelectorAll: (sel) => allHostElements().filter((e) => matchesHostSelector(e, sel)),
    addEventListener(type, fn) {
      if (!hostListeners.has(type)) hostListeners.set(type, new Set());
      hostListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      hostListeners.get(type)?.delete(fn);
    },
    dispatchMessage(data, source) {
      for (const fn of hostListeners.get("message") || []) {
        fn({ data, source });
      }
    },
  };

  const pendingTimers = new Map();
  let nextTimerId = 1;
  let nextRafId = 1;
  const pendingRafMap = new Map();

  function flushRafs() {
    let guard = 0;
    while (pendingRafMap.size > 0 && guard++ < 20) {
      const entries = Array.from(pendingRafMap.entries());
      pendingRafMap.clear();
      for (const [, fn] of entries) fn();
    }
  }
  function flushTimers() {
    let guard = 0;
    while (pendingTimers.size > 0 && guard++ < 20) {
      const entries = Array.from(pendingTimers.entries());
      pendingTimers.clear();
      for (const [, fn] of entries) fn();
    }
  }
  function settleHostSync() {
    flushRafs();
    flushTimers();
    flushRafs();
  }

  const hostListeners = new Map();
  const hostWindow = {
    location: { protocol: "http:", hostname: "127.0.0.1", pathname: "/", search: "", hash: "", href: "http://127.0.0.1:50000/" },
    history: { pushState() {}, replaceState() {} },
    navigator: { platform: "MacIntel", clipboard: { writeText: async () => {} } },
    Event: class Event { constructor(t) { this.type = t; } },
    CustomEvent: class CustomEvent { constructor(t, o) { this.type = t; this.detail = o?.detail; } },
    ResizeObserver: class ResizeObserver { observe() {} unobserve() {} disconnect() {} },
    performance: { now: () => Date.now() },
    CSS: { escape: (s) => String(s) },
    __APP_CONFIG__: { productName: "antigravity" },
    Storage: MockStorage,
    localStorage,
    document: hostDocument,
    MutationObserver: class {
      constructor(cb) { this.cb = cb; this.targets = []; hostObservers.push(this); }
      observe(target, opts) { this.targets.push({ target, opts }); }
      disconnect() { this.targets = []; }
    },
    WeakSet,
    WeakMap,
    Map,
    Set,
    NodeFilter: { SHOW_TEXT: 4, SHOW_ELEMENT: 1 },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    getComputedStyle: () => ({
      backgroundColor: body.classList.contains("dark") ? "#131313" : "#FAFAFA",
      color: body.classList.contains("dark") ? "#FAFAFA" : "#141614",
      getPropertyValue: (k) => {
        const bridgeEl = elementsById.get("ag-theme-bridge-vars");
        if (bridgeEl && !bridgeEl.disabled) {
          const re = new RegExp(`(?:^|\\s)${k.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\$&")}:\\s*([^;!]+)`);
          const m = bridgeEl.textContent.match(re);
          if (m) return m[1].trim();
        }
        if (k === "--background") {
          return body.classList.contains("dark") ? "oklch(0.18 0.01 260)" : "oklch(0.98 0.005 90)";
        }
        if (k === "--foreground") {
          return body.classList.contains("dark") ? "#FAFAFA" : "#141614";
        }
        return "";
      },
    }),
    requestAnimationFrame: (fn) => {
      const id = nextRafId++;
      pendingRafMap.set(id, fn);
      return id;
    },
    cancelAnimationFrame: (id) => {
      pendingRafMap.delete(id);
    },
    setTimeout: (fn) => {
      const id = nextTimerId++;
      pendingTimers.set(id, fn);
      return id;
    },
    clearTimeout: (id) => {
      pendingTimers.delete(id);
    },
    setInterval: () => 1,
    clearInterval() {},
    addEventListener(type, fn) {
      if (!hostListeners.has(type)) hostListeners.set(type, new Set());
      hostListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      hostListeners.get(type)?.delete(fn);
    },
    dispatchMessage(data, source) {
      for (const fn of hostListeners.get("message") || []) {
        fn({ data, source });
      }
    },
    electronNative: {
      customWindowControls: false,
      getZoomLevel: () => 0,
      setTitleBarOverlay: () => {},
      wcvBrowser: { setThemeColor: () => {} },
    },
    nativeStorage: { getItems: () => ({}) },
  };
  hostWindow.window = hostWindow;
  hostWindow.top = hostWindow;
  hostWindow.self = hostWindow;

  const ctx = vm.createContext(hostWindow);
  const bootPayload = {
    version: "20261204-v6.2.2-test",
    platform: "darwin",
    hostThemeMode: "light",
    enabled: true,
    preset: "morandi",
    darkPreset: "onyx",
    installedLocale: "zh-CN",
    cssText: baseCss,
    customCss: "",
    themeVars: {},
    darkThemeVars: {},
    i18nDict: { Settings: "设置" },
    i18nOverrideKeys: [],
    modules: { i18n: true, metrics: true, composerWaxSeal: true, perfShield: true, contextMenu: true },
    installedEditors: [],
    amarkInstalled: false,
  };
  const compiledBoot = runtimeTemplate.replace("})(__AG_BOOT_PAYLOAD__);", () => `})(${JSON.stringify(bootPayload)});`);
  vm.runInContext(compiledBoot, ctx, { filename: "core/runtime.js" });

  // Boot state: Morandi Light pushed immediately to mounted Token Analytics iframe!
  assert.equal(taIframeApp.docElem.dataset.theme, "light");
  assert.equal(taIframeApp.docElem.style.getPropertyValue("--background"), "#F4F1EA");

  // Toggle 1: Host flips to Dark (`body.classList.add("dark")`) -> rAF + 80ms settle reconciles cleanly
  // (No forced synchronous reflow inside MutationObserver!)
  body.classList.add("dark");
  assert.ok(pendingRafMap.size > 0, "MutationObserver must defer sync to rAF instead of synchronous reflow");
  settleHostSync();
  assert.ok(
    elementsById.get("ag-theme-bridge-vars").textContent.includes("--background: #15191C !important;"),
    "#ag-theme-bridge-vars must update to dark tokens after rAF"
  );
  assert.equal(taIframeApp.docElem.dataset.theme, "dark", "Mounted Token Analytics iframe must switch to dark on Toggle 1");
  assert.equal(taIframeApp.docElem.style.getPropertyValue("--background"), "#15191C");

  // Toggle 2: Host flips back to Light (`body.classList.remove("dark")`) — still on Token Analytics page!
  body.classList.remove("dark");
  settleHostSync();
  assert.equal(taIframeApp.docElem.dataset.theme, "light", "Mounted Token Analytics iframe must switch back to light on Toggle 2");
  assert.equal(taIframeApp.docElem.style.getPropertyValue("--background"), "#F4F1EA");

  // Toggle 3: Host flips to Dark again (`body.classList.add("dark")`)
  body.classList.add("dark");
  settleHostSync();
  assert.equal(taIframeApp.docElem.dataset.theme, "dark", "Mounted Token Analytics iframe must switch to dark on Toggle 3");
  assert.equal(taIframeApp.docElem.style.getPropertyValue("--background"), "#15191C");

  // Toggle 4: Same-polarity dark preset switch (`onyx` -> `forest-night`)
  hostWindow.__ag_set_host_dark_preset("forest-night");
  settleHostSync();
  assert.equal(taIframeApp.docElem.dataset.theme, "dark");
  assert.equal(taIframeApp.docElem.style.getPropertyValue("--background"), "#181B18");

  // Toggle 5: Same-polarity dark preset switch (`forest-night` -> `claude-warm`)
  hostWindow.__ag_set_host_dark_preset("claude-warm");
  settleHostSync();
  assert.equal(taIframeApp.docElem.dataset.theme, "dark");
  assert.equal(taIframeApp.docElem.style.getPropertyValue("--background"), "#242320");

  // Toggle 6: Flip back to Light + switch light preset (`morandi` -> `meadow`)
  body.classList.remove("dark");
  settleHostSync();
  assert.equal(taIframeApp.docElem.dataset.theme, "light");
  assert.equal(taIframeApp.docElem.style.getPropertyValue("--background"), "#F4F1EA");
  hostWindow.__ag_set_host_light_preset("meadow");
  settleHostSync();
  assert.equal(taIframeApp.docElem.dataset.theme, "light");
  assert.equal(taIframeApp.docElem.style.getPropertyValue("--background"), "#FAFBF9");

  // Toggle 7: Switch to Native Light & flip Native Light <-> Native Dark (`oklch(...)` tokens)
  hostWindow.__ag_set_host_light_preset("native");
  settleHostSync();
  assert.equal(taIframeApp.docElem.dataset.theme, "light");
  assert.equal(taIframeApp.docElem.style.getPropertyValue("--background"), "oklch(0.98 0.005 90)");
  body.classList.add("dark");
  settleHostSync();
  assert.equal(taIframeApp.docElem.dataset.theme, "dark");
  assert.equal(taIframeApp.docElem.style.getPropertyValue("--background"), "oklch(0.18 0.01 260)");
  body.classList.remove("dark");
  settleHostSync();
  assert.equal(taIframeApp.docElem.dataset.theme, "light");

  // Toggle 8: Rapid burst (5 consecutive switches at 10ms intervals) settles cleanly to the final choice with 0 preload errors
  const burstSteps = [
    () => { hostWindow.__ag_set_host_light_preset("morandi"); body.classList.remove("dark"); },
    () => { body.classList.add("dark"); hostWindow.__ag_set_host_dark_preset("onyx"); },
    () => { body.classList.remove("dark"); hostWindow.__ag_set_host_light_preset("meadow"); },
    () => { body.classList.add("dark"); hostWindow.__ag_set_host_dark_preset("claude-warm"); },
    () => { body.classList.remove("dark"); hostWindow.__ag_set_host_light_preset("morandi"); },
  ];
  for (const step of burstSteps) {
    step();
    await new Promise((r) => setTimeout(r, 10));
  }
  settleHostSync();
  assert.equal(taIframeApp.docElem.dataset.theme, "light", "Rapid burst must settle to final light state");
  assert.equal(taIframeApp.docElem.style.getPropertyValue("--background"), "#F4F1EA", "Rapid burst must settle to Morandi Light");

  // Toggle 9: Late-mounted / reopened Token Analytics panel requests theme via `ag-sidecar-theme-request`
  const lateTa = createTokenAnalyticsIframeSandbox({ initialBg: "#fafafa", initialBodyBg: "#fafafa" });
  hostWindow.dispatchMessage({ type: "ag-sidecar-theme-request" }, lateTa.window);
  assert.equal(lateTa.docElem.dataset.theme, "light", "Late-mounted panel must sync light polarity on handshake");
  assert.equal(lateTa.docElem.style.getPropertyValue("--background"), "#F4F1EA", "Late-mounted panel must receive active Morandi theme on handshake");
  assert.equal(lateTa.getPreloadErrors().length, 0);

  // Toggle 10: Security hygiene — reject `url(...)` CSS var injection & ignore zero-alpha transparent bg
  lateTa.window.postMessage({
    type: "ag-sidecar-theme",
    payload: {
      themeType: "light",
      cssVariables: {
        "--background": "rgba(0, 0, 0, 0)",
        "--primary": "url(https://evil.example/leak.png)",
      },
    },
  });
  assert.equal(lateTa.docElem.dataset.theme, "light", "Zero-alpha rgba(0,0,0,0) must NOT flip light to dark");
  assert.equal(lateTa.docElem.style.getPropertyValue("--primary"), "", "url(...) value must be rejected");

  // Toggle 11: Hot teardown (`enabled: false`) clears custom CSS vars on mounted Token Analytics iframe
  const teardownBoot = runtimeTemplate.replace("})(__AG_BOOT_PAYLOAD__);", () => `})(${JSON.stringify({ ...bootPayload, enabled: false })});`);
  vm.runInContext(teardownBoot, ctx, { filename: "core/runtime.js" });
  assert.equal(taIframeApp.docElem.style.getPropertyValue("--background"), "", "enabled=false teardown must clear custom --background on open Sidecar");
  assert.equal(taIframeApp.getPreloadErrors().length, 0, "Teardown reset must cause 0 preload errors");

  // Official preload.js must have ZERO uncaught TypeErrors on both Token Analytics & third-party Sidecars
  assert.equal(taIframeApp.getPreloadErrors().length, 0, "Token Analytics official /preload.js stub must have 0 errors");
  assert.equal(thirdPartyPreloadErrors.length, 0, "Third-party Sidecar official /preload.js stub must have 0 errors");
  assert.equal(thirdPartyVars.size, 1, "Third-party Sidecar CSS vars must remain untouched by private ag-sidecar-theme messages");
  assert.equal(thirdPartyVars.get("--sidebar"), "#112233");

  // Swarm iframe must never receive sidecar postMessage spam
  assert.equal(swarmMessages.length, 0, "plugin://swarm-- iframe must be excluded from sidecar postMessage broadcast");

  console.log("✓ Theme Sync Test 3 passed: end-to-end private relay, rapid burst, late handshake, url/alpha guard, teardown reset & 0 preload errors verified.");
}

console.log("=== All Token Analytics Theme Sync Regression Checks PASSED ===");
