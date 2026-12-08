#!/usr/bin/env node
/**
 * Sidebar Quota Mount Regression Verification (`scripts/verify-sidebar-quota-mount.mjs`)
 *
 * Executes compiled `core/runtime.js` inside a simulated Antigravity renderer DOM
 * and verifies `#ag-sidebar-quota-wrap` mounting across:
 *   1. Legacy / macOS layout (`showWslLabel = false`): direct child of vertical `flex-col` container
 *   2. Windows 2.39.0 / Insiders layout (`showWslLabel = true`): skips horizontal `div.flex.items-center.min-w-0`
 *      wrapper and mounts into outer vertical `flex-col` container immediately before the row wrapper
 *   3. Hot-upgrade self-heal: migrates a pre-existing mis-mounted `#ag-sidebar-quota-wrap` out of the
 *      horizontal row wrapper into the outer vertical container
 *   4. Unstyled first-paint fallback (`display: block` / missing `getComputedStyle`): Tailwind class fallback
 *   5. Dynamic React re-wrap during runtime: `pollRuntimeSignals()` heals mount position automatically
 *   6. Boundary safety + compact ResizeObserver: never escapes into `document.body`; observes vertical container
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const runtimeTemplate = fs.readFileSync(path.join(REPO_ROOT, "core", "runtime.js"), "utf8");

function createSimEnv({ useComputedStyle = true } = {}) {
  const storageMap = new Map();
  const elementsById = new Map();
  const intervals = [];
  const timeouts = [];
  const observedTargets = [];
  let resizeCallback = null;

  class MockClassList {
    constructor(el) {
      this._el = el;
      this._set = new Set();
    }
    add(...names) {
      for (const n of names) if (n) this._set.add(n);
    }
    remove(...names) {
      for (const n of names) this._set.delete(n);
    }
    contains(n) {
      return this._set.has(n);
    }
    toggle(n, force) {
      const next = force !== undefined ? !!force : !this._set.has(n);
      if (next) this._set.add(n);
      else this._set.delete(n);
      return next;
    }
    setFromString(str) {
      this._set = new Set(String(str || "").trim().split(/\s+/).filter(Boolean));
    }
    toString() {
      return [...this._set].join(" ");
    }
  }

  class MockStyle {
    constructor() {
      this._props = new Map();
      this.colorScheme = "";
    }
    setProperty(k, v) { this._props.set(k, String(v)); }
    getPropertyValue(k) { return this._props.get(k) || ""; }
    removeProperty(k) { this._props.delete(k); }
  }

  class MockElement {
    constructor(tagName) {
      this.tagName = String(tagName || "DIV").toUpperCase();
      this.nodeType = 1;
      this.attributes = new Map();
      this.children = [];
      this.parentNode = null;
      this.parentElement = null;
      this.classList = new MockClassList(this);
      this.style = new MockStyle();
      this._id = "";
      this.textContent = "";
      this.innerHTML = "";
      this._computedStyle = null;
      this._rect = { left: 0, top: 0, right: 240, bottom: 32, width: 240, height: 32 };
      this.sheet = { disabled: false };
      this.disabled = false;
    }
    get id() { return this._id; }
    set id(val) {
      if (this._id && elementsById.get(this._id) === this) elementsById.delete(this._id);
      this._id = String(val || "");
      if (this._id) elementsById.set(this._id, this);
    }
    get className() { return this.classList.toString(); }
    set className(val) { this.classList.setFromString(val); }
    get firstElementChild() { return this.children[0] || null; }
    get lastElementChild() { return this.children[this.children.length - 1] || null; }
    get nextElementSibling() {
      if (!this.parentElement) return null;
      const idx = this.parentElement.children.indexOf(this);
      return idx >= 0 && idx + 1 < this.parentElement.children.length ? this.parentElement.children[idx + 1] : null;
    }
    get previousElementSibling() {
      if (!this.parentElement) return null;
      const idx = this.parentElement.children.indexOf(this);
      return idx > 0 ? this.parentElement.children[idx - 1] : null;
    }
    get isConnected() {
      let cur = this;
      while (cur) {
        if (cur === documentElement) return true;
        cur = cur.parentElement;
      }
      return false;
    }
    setAttribute(k, v) {
      const key = String(k);
      const val = String(v);
      this.attributes.set(key, val);
      if (key === "id") this.id = val;
      if (key === "class") this.className = val;
    }
    getAttribute(k) {
      const key = String(k);
      if (key === "id") return this._id || null;
      if (key === "class") return this.className || null;
      return this.attributes.has(key) ? this.attributes.get(key) : null;
    }
    hasAttribute(k) { return this.getAttribute(k) !== null; }
    removeAttribute(k) {
      const key = String(k);
      this.attributes.delete(key);
      if (key === "id") this.id = "";
    }
    _detach() {
      if (this.parentElement) {
        const idx = this.parentElement.children.indexOf(this);
        if (idx >= 0) this.parentElement.children.splice(idx, 1);
      }
      this.parentNode = null;
      this.parentElement = null;
    }
    appendChild(child) {
      if (!child || typeof child !== "object") return child;
      child._detach();
      child.parentNode = this;
      child.parentElement = this;
      this.children.push(child);
      return child;
    }
    insertBefore(child, ref) {
      if (!ref) return this.appendChild(child);
      if (child === ref) return child;
      child._detach();
      const idx = this.children.indexOf(ref);
      if (idx < 0) throw new Error("NotFoundError: reference node is not a child of this node");
      child.parentNode = this;
      child.parentElement = this;
      this.children.splice(idx, 0, child);
      return child;
    }
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx >= 0) {
        this.children.splice(idx, 1);
        child.parentNode = null;
        child.parentElement = null;
      }
      return child;
    }
    remove() {
      this._detach();
    }
    replaceChildren(...nodes) {
      for (const c of [...this.children]) c._detach();
      for (const n of nodes) this.appendChild(n);
    }
    getBoundingClientRect() { return { ...this._rect }; }
    addEventListener() {}
    removeEventListener() {}
    matches(sel) {
      if (!sel) return false;
      const parts = sel.split(",").map((s) => s.trim()).filter(Boolean);
      return parts.some((p) => {
        if (p.startsWith("#")) return this._id === p.slice(1);
        if (p.startsWith(".")) return this.classList.contains(p.slice(1));
        const attrMatch = p.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
        if (attrMatch) {
          const [, k, v] = attrMatch;
          return v === undefined ? this.hasAttribute(k) : this.getAttribute(k) === v;
        }
        return this.tagName === p.toUpperCase();
      });
    }
    closest(sel) {
      let cur = this;
      while (cur) {
        if (cur.matches(sel)) return cur;
        cur = cur.parentElement;
      }
      return null;
    }
    querySelectorAll(sel) {
      const out = [];
      const visit = (node) => {
        for (const c of node.children) {
          if (c.matches(sel)) out.push(c);
          visit(c);
        }
      };
      visit(this);
      return out;
    }
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    }
  }

  const documentElement = new MockElement("HTML");
  const head = new MockElement("HEAD");
  const body = new MockElement("BODY");
  documentElement.appendChild(head);
  documentElement.appendChild(body);

  const document = {
    documentElement,
    head,
    body,
    hidden: false,
    visibilityState: "visible",
    readyState: "complete",
    cookie: "",
    createElement: (tag) => new MockElement(tag),
    createElementNS: (_ns, tag) => new MockElement(tag),
    createTextNode: (t) => ({ nodeType: 3, textContent: String(t || ""), _detach() {} }),
    getElementById: (id) => {
      const el = elementsById.get(String(id));
      return el && el.isConnected ? el : null;
    },
    querySelector: (sel) => documentElement.querySelector(sel),
    querySelectorAll: (sel) => documentElement.querySelectorAll(sel),
    addEventListener() {},
    removeEventListener() {},
    createTreeWalker: () => ({ nextNode: () => null }),
  };

  class MockResizeObserver {
    constructor(cb) {
      resizeCallback = cb;
    }
    observe(el) { observedTargets.push(el); }
    disconnect() {}
  }

  class MockMutationObserver {
    constructor() {}
    observe() {}
    disconnect() {}
  }

  const windowObj = {
    document,
    Element: MockElement,
    HTMLElement: MockElement,
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    ResizeObserver: MockResizeObserver,
    MutationObserver: MockMutationObserver,
    innerWidth: 1280,
    innerHeight: 800,
    navigator: { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Electron/35.0.0", platform: "Win32" },
    location: { href: "https://127.0.0.1:42100/", origin: "https://127.0.0.1:42100", protocol: "https:" },
    history: { pushState() {}, replaceState() {} },
    localStorage: {
      getItem: (k) => (storageMap.has(String(k)) ? storageMap.get(String(k)) : null),
      setItem: (k, v) => storageMap.set(String(k), String(v)),
      removeItem: (k) => storageMap.delete(String(k)),
    },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    requestAnimationFrame: (cb) => { timeouts.push(cb); return timeouts.length; },
    cancelAnimationFrame() {},
    setTimeout: (cb) => { timeouts.push(cb); return timeouts.length; },
    clearTimeout() {},
    setInterval: (cb, ms) => { intervals.push({ cb, ms }); return intervals.length; },
    clearInterval() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {},
    CSS: { escape: (s) => String(s) },
  };

  if (useComputedStyle) {
    windowObj.getComputedStyle = (el) => {
      if (el && el._computedStyle) return el._computedStyle;
      const cls = el?.classList;
      const isFlex = cls && (cls.contains("flex") || cls.contains("inline-flex"));
      const isCol = cls && (cls.contains("flex-col") || cls.contains("flex-col-reverse"));
      return {
        display: isFlex ? (cls.contains("inline-flex") ? "inline-flex" : "flex") : "block",
        flexDirection: isFlex ? (isCol ? "column" : "row") : "row",
        paddingLeft: "8px",
        paddingRight: "8px",
        borderRadius: "6px",
        fontSize: "13px",
        fontWeight: "500",
        gap: "8px",
        columnGap: "8px",
      };
    };
  }

  windowObj.window = windowObj;
  windowObj.top = windowObj;
  windowObj.parent = windowObj;
  windowObj.self = windowObj;
  windowObj.globalThis = windowObj;
  windowObj.__APP_CONFIG__ = { productName: "antigravity" };

  function bootRuntime() {
    const payload = {
      version: "20261208-v6.3.10-test",
      enabled: true,
      preset: "morandi",
      darkPreset: "onyx",
      followSystem: false,
      fontMode: "system",
      lang: "zh-CN",
      detectedOs: "win32",
      baseCss: "",
      userCss: "",
      i18n: {},
      modules: {
        i18n: false,
        liveMetrics: false,
        contextMenu: false,
        tokenAnalytics: false,
        amark: false,
        quotaBar: true,
      },
    };
    const hydrated = runtimeTemplate.replace("})(__AG_BOOT_PAYLOAD__);", () => `})(${JSON.stringify(payload)});`);
    const ctx = vm.createContext({
      ...windowObj,
      console: { log() {}, warn() {}, error: (...a) => console.error("[VM]", ...a), debug() {} },
      performance: { now: () => 25000 },
      Date,
      Math,
      JSON,
      Map,
      Set,
      WeakMap,
      WeakSet,
      Promise,
      URL,
      URLSearchParams,
      AbortController,
      CustomEvent: class CustomEvent { constructor(t, o) { this.type = t; this.detail = o?.detail; } },
      Event: class Event { constructor(t) { this.type = t; } },
    });
    new vm.Script(hydrated, { filename: "core/runtime.js" }).runInContext(ctx);
    return ctx;
  }

  return {
    document,
    body,
    window: windowObj,
    intervals,
    timeouts,
    observedTargets,
    triggerResize: (width) => {
      if (resizeCallback) resizeCallback([{ contentRect: { width } }]);
    },
    bootRuntime,
  };
}

function makeSidebarShell(doc, { wrappedInRow = false, includeWslLabel = false } = {}) {
  const sidebarCol = doc.createElement("div");
  sidebarCol.className = "flex flex-col gap-px pt-2 px-2";
  sidebarCol._rect = { left: 0, top: 600, right: 256, bottom: 760, width: 256, height: 160 };

  const settingsBtn = doc.createElement("button");
  settingsBtn.setAttribute("data-testid", "settings-button");
  settingsBtn.textContent = "Settings";
  settingsBtn._rect = { left: 8, top: 660, right: 248, bottom: 692, width: 240, height: 32 };

  const shortcutsBtn = doc.createElement("button");
  shortcutsBtn.setAttribute("data-testid", "shortcuts-button");
  shortcutsBtn.textContent = "Shortcuts";

  let rowWrap = null;
  if (wrappedInRow) {
    rowWrap = doc.createElement("div");
    rowWrap.className = "flex items-center min-w-0";
    rowWrap._rect = { left: 8, top: 660, right: 248, bottom: 692, width: 240, height: 32 };
    rowWrap.appendChild(settingsBtn);
    if (includeWslLabel) {
      const wsl = doc.createElement("span");
      wsl.setAttribute("data-testid", "sidebar-wsl-label");
      wsl.textContent = "WSL: Ubuntu";
      rowWrap.appendChild(wsl);
    }
    sidebarCol.appendChild(rowWrap);
  } else {
    sidebarCol.appendChild(settingsBtn);
  }
  sidebarCol.appendChild(shortcutsBtn);
  doc.body.appendChild(sidebarCol);
  return { sidebarCol, rowWrap, settingsBtn, shortcutsBtn };
}

// 1. Legacy / macOS layout (`showWslLabel = false`)
{
  const env = createSimEnv();
  const { sidebarCol, settingsBtn } = makeSidebarShell(env.document, { wrappedInRow: false });
  env.bootRuntime();
  const wrap = env.document.getElementById("ag-sidebar-quota-wrap");
  assert.ok(wrap, "Case 1: #ag-sidebar-quota-wrap should be mounted");
  assert.equal(wrap.parentElement, sidebarCol, "Case 1: wrap must mount in vertical sidebarCol");
  assert.equal(wrap.nextElementSibling, settingsBtn, "Case 1: wrap must sit directly before settingsBtn");
  assert.equal(env.observedTargets.at(-1), sidebarCol, "Case 1: ResizeObserver must watch sidebarCol");
  console.log("✓ Case 1 passed: macOS/legacy direct flex-col mount unchanged");
}

// 2. Windows 2.39.0 / Insiders layout (`showWslLabel = true`, both with & without WSL label)
for (const includeWslLabel of [false, true]) {
  const env = createSimEnv();
  const { sidebarCol, rowWrap, settingsBtn } = makeSidebarShell(env.document, {
    wrappedInRow: true,
    includeWslLabel,
  });
  env.bootRuntime();
  const wrap = env.document.getElementById("ag-sidebar-quota-wrap");
  assert.ok(wrap, `Case 2 (wsl=${includeWslLabel}): wrap should be mounted`);
  assert.equal(wrap.parentElement, sidebarCol, `Case 2 (wsl=${includeWslLabel}): wrap must mount in outer vertical sidebarCol, NOT rowWrap`);
  assert.equal(wrap.nextElementSibling, rowWrap, `Case 2 (wsl=${includeWslLabel}): wrap must sit directly before rowWrap`);
  assert.equal(rowWrap.children.includes(wrap), false, `Case 2 (wsl=${includeWslLabel}): rowWrap must NOT contain quota wrap`);
  assert.equal(rowWrap.firstElementChild, settingsBtn, `Case 2 (wsl=${includeWslLabel}): settingsBtn remains first child of rowWrap`);
  assert.equal(env.observedTargets.at(-1), sidebarCol, `Case 2 (wsl=${includeWslLabel}): ResizeObserver watches outer sidebarCol`);
  console.log(`✓ Case 2 passed (includeWslLabel=${includeWslLabel}): Windows 2.39/Insiders row wrapper skipped cleanly`);
}

// 3. Hot-upgrade self-heal from mis-mounted v6.3.8/v6.3.9 wrap inside rowWrap
{
  const env = createSimEnv();
  const { sidebarCol, rowWrap, settingsBtn } = makeSidebarShell(env.document, {
    wrappedInRow: true,
    includeWslLabel: false,
  });
  const legacyWrap = env.document.createElement("div");
  legacyWrap.id = "ag-sidebar-quota-wrap";
  rowWrap.insertBefore(legacyWrap, settingsBtn);
  assert.equal(legacyWrap.parentElement, rowWrap, "Precondition: legacy wrap starts inside rowWrap");

  env.bootRuntime();
  const healedWrap = env.document.getElementById("ag-sidebar-quota-wrap");
  assert.equal(healedWrap, legacyWrap, "Case 3: should reuse existing wrap node");
  assert.equal(healedWrap.parentElement, sidebarCol, "Case 3: mis-mounted wrap migrated out to vertical sidebarCol");
  assert.equal(healedWrap.nextElementSibling, rowWrap, "Case 3: migrated wrap positioned right before rowWrap");
  assert.equal(rowWrap.children.length, 1, "Case 3: rowWrap contains only settingsBtn after migration");
  console.log("✓ Case 3 passed: hot-upgrade self-heals pre-existing mis-mounted wrap");
}

// 4. Unstyled first-paint / missing getComputedStyle fallback
for (const mode of ["no-getComputedStyle", "block-before-css"]) {
  const env = createSimEnv({ useComputedStyle: mode !== "no-getComputedStyle" });
  const { sidebarCol, rowWrap } = makeSidebarShell(env.document, { wrappedInRow: true });
  if (mode === "block-before-css") {
    rowWrap._computedStyle = { display: "block", flexDirection: "row" };
    sidebarCol._computedStyle = { display: "block", flexDirection: "row" };
  }
  env.bootRuntime();
  const wrap = env.document.getElementById("ag-sidebar-quota-wrap");
  assert.equal(wrap.parentElement, sidebarCol, `Case 4 (${mode}): fallback must still mount in sidebarCol`);
  assert.equal(wrap.nextElementSibling, rowWrap, `Case 4 (${mode}): fallback must place wrap before rowWrap`);
  console.log(`✓ Case 4 passed (${mode}): Tailwind class fallback handles unstyled first paint`);
}

// 5. Dynamic React re-wrap during runtime (Mendel flag flips showWslLabel false -> true)
{
  const env = createSimEnv();
  const { sidebarCol, settingsBtn, shortcutsBtn } = makeSidebarShell(env.document, { wrappedInRow: false });
  env.bootRuntime();
  const wrap = env.document.getElementById("ag-sidebar-quota-wrap");
  assert.equal(wrap.parentElement, sidebarCol);
  assert.equal(wrap.nextElementSibling, settingsBtn);

  // Simulate React dynamically wrapping settingsBtn in horizontal flex row AND moving wrap inside it
  const lateRowWrap = env.document.createElement("div");
  lateRowWrap.className = "flex items-center min-w-0";
  sidebarCol.insertBefore(lateRowWrap, shortcutsBtn);
  lateRowWrap.appendChild(wrap);
  lateRowWrap.appendChild(settingsBtn);
  assert.equal(wrap.parentElement, lateRowWrap, "Precondition: wrap temporarily trapped in lateRowWrap");

  for (const item of env.intervals) item.cb();
  assert.equal(wrap.parentElement, sidebarCol, "Case 5: pollRuntimeSignals heals wrap back to sidebarCol");
  assert.equal(wrap.nextElementSibling, lateRowWrap, "Case 5: wrap sits immediately before lateRowWrap");
  console.log("✓ Case 5 passed: pollRuntimeSignals dynamically self-heals late showWslLabel re-wrap");
}

// 6. Boundary safety (never escapes to document.body) + compact width toggle
{
  const env = createSimEnv();
  const orphanRow = env.document.createElement("div");
  orphanRow.className = "flex items-center min-w-0";
  const settingsBtn = env.document.createElement("button");
  settingsBtn.setAttribute("data-testid", "settings-button");
  orphanRow.appendChild(settingsBtn);
  env.document.body.appendChild(orphanRow);
  env.bootRuntime();
  const wrap = env.document.getElementById("ag-sidebar-quota-wrap");
  assert.equal(wrap.parentElement, orphanRow, "Case 6a: must NOT escape into document.body");
  assert.notEqual(wrap.parentElement, env.document.body, "Case 6a: document.body remains clean");

  // Compact width ResizeObserver check
  const env2 = createSimEnv();
  const { sidebarCol, rowWrap } = makeSidebarShell(env2.document, { wrappedInRow: true });
  env2.bootRuntime();
  const wrap2 = env2.document.getElementById("ag-sidebar-quota-wrap");
  assert.equal(wrap2.getAttribute("data-compact"), null, "Case 6b: wide sidebar starts non-compact");
  env2.triggerResize(56);
  assert.equal(wrap2.getAttribute("data-compact"), "1", "Case 6b: narrow sidebar enables data-compact=1");
  assert.equal(wrap2.parentElement, sidebarCol, "Case 6b: compact wrap stays in vertical sidebarCol");
  assert.equal(wrap2.nextElementSibling, rowWrap, "Case 6b: compact wrap stays before rowWrap");
  console.log("✓ Case 6 passed: boundary safety & compact ResizeObserver verified");
}

console.log("=== All Sidebar Quota Mount Regression Checks Passed ===");
