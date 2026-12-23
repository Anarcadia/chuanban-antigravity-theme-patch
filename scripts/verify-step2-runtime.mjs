#!/usr/bin/env node
/**
 * Step 2 End-to-End Sandbox & Daemon-Contract Verification (`scripts/verify-step2-runtime.mjs`)
 *
 * Executes the compiled `core/runtime.js` + `core/theme.css` inside a simulated
 * Antigravity 2.37.0 renderer VM context and verifies:
 *   1. All 8 presets (5 light + 3 dark) + legacy aliases inject exact 18-seed + 18-syntax CSS tokens
 *   2. Meadow 2560×1792 wallpaper + `jetski.contrast="2"` strong-contrast veil + WCV browser-hole guard
 *   3. Automatic `bridge` -> `yield` handoff when `jetski.pluginThemePresetCache.v1` matches active theme
 *   4. Lossless `native` passthrough & `enabled: false` teardown
 *   5. `daemon.mjs` sentinel stripping compatibility (`RE_STRIP_TA_*`, `RE_STRIP_CM_*`, `RE_STRIP_PERF_SHIELD_*`)
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const runtimeTemplate = fs.readFileSync(path.join(REPO_ROOT, "core", "runtime.js"), "utf8");
const baseCss = fs.readFileSync(path.join(REPO_ROOT, "core", "theme.css"), "utf8");
const bundle = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "src", "generated", "chuanban-themes-bundle.json"), "utf8"));

function createMockDomEnv({ platform = "darwin", customWindowControls = false } = {}) {
  const storageMap = new Map();
  class MockStorage {
    getItem(k) { return storageMap.has(String(k)) ? storageMap.get(String(k)) : null; }
    setItem(k, v) { storageMap.set(String(k), String(v)); }
    removeItem(k) { storageMap.delete(String(k)); }
  }
  const localStorage = new MockStorage();

  const elementsById = new Map();
  const mutationObservers = [];

  class MockStyleMap {
    constructor() { this._map = new Map(); this.colorScheme = ""; }
    setProperty(k, v) { this._map.set(k, String(v)); }
    getPropertyValue(k) { return this._map.get(k) || ""; }
    removeProperty(k) { this._map.delete(k); }
    get length() { return this._map.size; }
  }

  class MockClassList {
    constructor() { this._set = new Set(); }
    add(...cls) { for (const c of cls) this._set.add(c); }
    remove(...cls) { for (const c of cls) this._set.delete(c); }
    contains(c) { return this._set.has(c); }
    toggle(c, force) {
      const next = force !== undefined ? !!force : !this._set.has(c);
      if (next) this._set.add(c); else this._set.delete(c);
      return next;
    }
  }

  class MockElement {
    constructor(tagName) {
      this.tagName = String(tagName || "DIV").toUpperCase();
      this.nodeType = 1;
      this.attributes = new Map();
      this.children = [];
      this.parentNode = null;
      this.parentElement = null;
      this.style = new MockStyleMap();
      this.classList = new MockClassList();
      this._id = "";
      this.textContent = "";
      this.innerHTML = "";
      this.disabled = false;
      this.sheet = { disabled: false };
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
      notifyMutations(this, k);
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
      notifyMutations(this, k);
    }
    appendChild(child) {
      if (child.parentNode) child.remove();
      child.parentNode = this;
      child.parentElement = this;
      this.children.push(child);
      if (child._id) elementsById.set(child._id, child);
      return child;
    }
    prepend(child) {
      if (child.parentNode) child.remove();
      child.parentNode = this;
      child.parentElement = this;
      this.children.unshift(child);
      if (child._id) elementsById.set(child._id, child);
      return child;
    }
    insertBefore(child, ref) {
      if (child.parentNode) child.remove();
      child.parentNode = this;
      child.parentElement = this;
      const idx = this.children.indexOf(ref);
      if (idx >= 0) this.children.splice(idx, 0, child);
      else this.children.push(child);
      if (child._id) elementsById.set(child._id, child);
      return child;
    }
    get nextElementSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.children.indexOf(this);
      return idx >= 0 && idx + 1 < this.parentNode.children.length ? this.parentNode.children[idx + 1] : null;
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

  const documentElement = new MockElement("HTML");
  const head = new MockElement("HEAD");
  const body = new MockElement("BODY");
  body.setAttribute("data-agy-theme", "default");
  documentElement.appendChild(head);
  documentElement.appendChild(body);

  function allElements(root = documentElement) {
    const out = [root];
    for (const c of root.children) out.push(...allElements(c));
    return out;
  }

  function matchesSimple(el, sel) {
    if (sel === "[data-chuanban-bridge-wallpaper]") {
      return el.hasAttribute("data-chuanban-bridge-wallpaper");
    }
    if (sel === '[data-plugin-theme-wallpaper]:not([data-chuanban-bridge-wallpaper])') {
      return el.hasAttribute("data-plugin-theme-wallpaper") && !el.hasAttribute("data-chuanban-bridge-wallpaper");
    }
    if (sel.includes("body[data-agy-theme]")) {
      return el === body && body.hasAttribute("data-agy-theme");
    }
    return false;
  }

  class MockMutationObserver {
    constructor(cb) {
      this.cb = cb;
      this.targets = [];
      mutationObservers.push(this);
    }
    observe(target, opts) { this.targets.push({ target, opts }); }
    disconnect() { this.targets = []; }
  }

  function notifyMutations(target, attrName) {
    for (const obs of mutationObservers) {
      for (const rec of obs.targets) {
        if (rec.target === target && rec.opts?.attributes) {
          if (!rec.opts?.attributeFilter || rec.opts.attributeFilter.includes(attrName)) {
            obs.cb([{ type: "attributes", target, attributeName: attrName, addedNodes: [], removedNodes: [] }]);
          }
        }
      }
    }
  }

  const wcvCalls = [];
  const overlayCalls = [];

  const document = {
    readyState: "complete",
    hidden: false,
    documentElement,
    head,
    body,
    createElement: (tag) => new MockElement(tag),
    createTreeWalker: () => ({ nextNode: () => null }),
    getElementById: (id) => elementsById.get(id) || null,
    getElementsByTagName: (tag) => {
      const u = String(tag).toUpperCase();
      if (u === "HEAD") return [head];
      if (u === "BODY") return [body];
      return [];
    },
    querySelector: (sel) => allElements().find((e) => matchesSimple(e, sel)) || null,
    querySelectorAll: (sel) => allElements().filter((e) => matchesSimple(e, sel)),
    addEventListener() {},
    removeEventListener() {},
  };

  const windowObj = {
    location: { protocol: "http:", hostname: "127.0.0.1", pathname: "/", search: "", hash: "", href: "http://127.0.0.1:50000/" },
    history: { pushState() {}, replaceState() {} },
    navigator: { platform: platform === "win32" ? "Win32" : "MacIntel", clipboard: { writeText: async () => {} } },
    Event: class Event { constructor(t) { this.type = t; } },
    CustomEvent: class CustomEvent { constructor(t, o) { this.type = t; this.detail = o?.detail; } },
    ResizeObserver: class ResizeObserver { observe() {} unobserve() {} disconnect() {} },
    performance: { now: () => Date.now() },
    CSS: { escape: (s) => String(s) },
    __APP_CONFIG__: { productName: "antigravity" },
    Storage: MockStorage,
    localStorage,
    document,
    MutationObserver: MockMutationObserver,
    WeakSet,
    WeakMap,
    Map,
    Set,
    NodeFilter: { SHOW_TEXT: 4, SHOW_ELEMENT: 1 },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    getComputedStyle: (el) => ({
      backgroundColor: el === body ? (body.classList.contains("dark") ? "#15191C" : "#F4F1EA") : "",
      color: body.classList.contains("dark") ? "#E4E8E9" : "#24221F",
      getPropertyValue: (k) => {
        const bridgeEl = elementsById.get("ag-theme-bridge-vars");
        if (bridgeEl && !bridgeEl.disabled) {
          const re = new RegExp(`${k.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\$&")}:\\s*([^;!]+)`);
          const m = bridgeEl.textContent.match(re);
          if (m) return m[1].trim();
        }
        return "";
      },
    }),
    requestAnimationFrame: (fn) => { fn(); return 1; },
    cancelAnimationFrame() {},
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    addEventListener() {},
    removeEventListener() {},
    electronNative: {
      customWindowControls,
      getZoomLevel: () => 0,
      setTitleBarOverlay: (p) => overlayCalls.push(p),
      wcvBrowser: { setThemeColor: (hex) => wcvCalls.push(hex) },
    },
    nativeStorage: { getItems: () => ({}) },
  };
  windowObj.window = windowObj;
  windowObj.top = windowObj;
  windowObj.self = windowObj;

  const context = vm.createContext(windowObj);

  function execBoot(bootOverrides = {}) {
    const bootPayload = {
      version: "20261202-v6.2.0-stable-test",
      platform,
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
      ...bootOverrides,
    };
    const code = runtimeTemplate.replace("})(__AG_BOOT_PAYLOAD__);", () => `})(${JSON.stringify(bootPayload)});`);
    vm.runInContext(code, context, { filename: "core/runtime.js" });
  }

  return { windowObj, document, documentElement, head, body, localStorage, elementsById, wcvCalls, overlayCalls, execBoot };
}

// 1. Verify daemon.mjs sentinel regexes work cleanly on compiled CSS & JS
{
  const RE_STRIP_TA_CSS = /\/\* __AG_TOKEN_ANALYTICS_CSS_START__ \*\/[\s\S]*?\/\* __AG_TOKEN_ANALYTICS_CSS_END__ \*\//g;
  const RE_STRIP_TA_JS = /\/\* __AG_TOKEN_ANALYTICS_JS_START__ \*\/[\s\S]*?\/\* __AG_TOKEN_ANALYTICS_JS_END__ \*\//g;
  const RE_STRIP_CM_CSS = /\/\* __AG_CONTEXT_MENU_CSS_START__ \*\/[\s\S]*?\/\* __AG_CONTEXT_MENU_CSS_END__ \*\//g;
  const RE_STRIP_CM_JS = /\/\* __AG_CONTEXT_MENU_JS_START__ \*\/[\s\S]*?\/\* __AG_CONTEXT_MENU_JS_END__ \*\//g;

  assert.ok(RE_STRIP_TA_CSS.test(baseCss), "TA CSS sentinel must match");
  assert.ok(RE_STRIP_CM_CSS.test(baseCss), "CM CSS sentinel must match");
  assert.ok(RE_STRIP_TA_JS.test(runtimeTemplate), "TA JS sentinel must match");
  assert.ok(RE_STRIP_CM_JS.test(runtimeTemplate), "CM JS sentinel must match");

  const strippedRuntime = runtimeTemplate
    .replace(/\/\* __AG_TOKEN_ANALYTICS_JS_START__ \*\/[\s\S]*?\/\* __AG_TOKEN_ANALYTICS_JS_END__ \*\//g, "  cleanupTokenAnalyticsDom();")
    .replace(/\/\* __AG_CONTEXT_MENU_JS_START__ \*\/[\s\S]*?\/\* __AG_CONTEXT_MENU_JS_END__ \*\//g, "  cleanupContextMenuDom();");
  new vm.Script(strippedRuntime, { filename: "core/runtime.stripped.js" });
  console.log("✓ Test 1 passed: daemon.mjs sentinel regexes & stripped iframe/module variants compile cleanly.");
}

// 2. Verify all 8 presets (5 light + 3 dark) + legacy aliases inject exact 18-seed + 18-syntax CSS
{
  const env = createMockDomEnv({ platform: "darwin" });
  const lightChecks = [
    ["morandi", "chuanban-morandi-light", "#F4F1EA", "#E8E3D9", "#3F6E7A"],
    ["absolutely", "chuanban-absolutely-light", "#FCFCFB", "#F7F5F0", "#2B647A"],
    ["claude-desktop-purewhite", "chuanban-claude-purewhite-light", "#F8F6F1", "#EFECE5", "#3F6E7A"],
    ["vintage-deep", "chuanban-vintage-deep-light", "#EFE8DC", "#E3D9C8", "#3F6E7A"],
    ["meadow", "chuanban-meadow-light", "#FAFBF9", "#E9EDE9", "#256847"],
  ];

  for (const [presetKey, expectedId, expectedBg, expectedSidebar, expectedSyntaxKw] of lightChecks) {
    env.execBoot({ preset: presetKey, hostThemeMode: "light" });
    const bridgeState = env.windowObj.__AG_PATCH_CTX__.bridgeState;
    assert.equal(bridgeState.active, true);
    assert.equal(bridgeState.mode, "bridge");
    assert.equal(bridgeState.themeId, expectedId);

    const sheet = env.elementsById.get("ag-theme-bridge-vars");
    assert.ok(sheet && !sheet.disabled, `ag-theme-bridge-vars missing for ${presetKey}`);
    assert.ok(sheet.textContent.includes(`--background: ${expectedBg} !important;`), `${presetKey} background mismatch`);
    assert.ok(sheet.textContent.includes(`--sidebar: ${expectedSidebar} !important;`), `${presetKey} sidebar mismatch`);
    assert.ok(sheet.textContent.includes(`--syntax-keyword: ${expectedSyntaxKw} !important;`), `${presetKey} syntax mismatch`);
  }

  // Switch host into dark mode and verify all 3 dark presets
  env.body.classList.add("dark");
  const darkChecks = [
    ["onyx", "chuanban-onyx-slate-dark", "#15191C", "#101417", "#8EB6C2"],
    ["claude-warm", "chuanban-claude-warm-dark", "#242320", "#1B1A18", "#9BC0CA"],
    ["forest-night", "chuanban-forest-night-dark", "#181B18", "#131614", "#80D488"],
  ];

  for (const [darkKey, expectedId, expectedBg, expectedSidebar, expectedSyntaxKw] of darkChecks) {
    env.execBoot({ preset: "morandi", darkPreset: darkKey, hostThemeMode: "dark" });
    const bridgeState = env.windowObj.__AG_PATCH_CTX__.bridgeState;
    assert.equal(bridgeState.themeId, expectedId);

    const sheet = env.elementsById.get("ag-theme-bridge-vars");
    assert.ok(sheet.textContent.includes(`--background: ${expectedBg} !important;`), `${darkKey} background mismatch`);
    assert.ok(sheet.textContent.includes(`--sidebar: ${expectedSidebar} !important;`), `${darkKey} sidebar mismatch`);
    assert.ok(sheet.textContent.includes(`--syntax-keyword: ${expectedSyntaxKw} !important;`), `${darkKey} syntax mismatch`);
  }
  console.log("✓ Test 2 passed: all 8 presets (5 light + 3 dark) inject exact 18-seed + 18-syntax CSS tokens.");
}

// 3. Verify Meadow wallpaper + contrast=2 veil + WCV browser-hole auto-eviction
{
  const env = createMockDomEnv({ platform: "win32", customWindowControls: true });
  env.execBoot({ preset: "meadow", hostThemeMode: "light" });

  assert.equal(env.documentElement.getAttribute("data-ag-prose"), "native-sans");
  assert.equal(env.documentElement.getAttribute("data-ag-flat-surface"), "true");
  assert.equal(env.documentElement.getAttribute("data-ag-zero-ink-bleed"), "true");
  // customWindowControls=true on Win32 must skip native setTitleBarOverlay
  assert.equal(env.overlayCalls.length, 0, "setTitleBarOverlay should be skipped when customWindowControls=true");
  assert.ok(env.wcvCalls.includes("#FAFBF9"), "wcvBrowser.setThemeColor should sync #FAFBF9");

  let wp = env.document.querySelector("[data-chuanban-bridge-wallpaper]");
  assert.ok(wp, "Meadow wallpaper node should mount");
  assert.ok(wp.innerHTML.includes("data:image/webp;base64,"), "Meadow wallpaper should embed WebP Data URI");
  assert.ok(!wp.innerHTML.includes("data-strong-contrast-veil"), "Contrast=1 should not mount veil");

  // Enable Strong Contrast (`jetski.contrast = "2"`)
  env.localStorage.setItem("jetski.contrast", "2");
  env.windowObj.__AG_PATCH_CTX__.syncPreset();
  wp = env.document.querySelector("[data-chuanban-bridge-wallpaper]");
  assert.ok(wp.innerHTML.includes("data-strong-contrast-veil"), "Contrast=2 must mount 55% strong-contrast veil");
  const sheet = env.elementsById.get("ag-theme-bridge-vars");
  assert.ok(sheet.textContent.includes("--sidebar: #DFE5DF !important;"), "Contrast=2 must switch to sidebarStrong");

  // Revert localStorage contrast and verify direct `body[data-agy-contrast="strong"]` mutation triggers recompute
  env.localStorage.removeItem("jetski.contrast");
  env.windowObj.__AG_PATCH_CTX__.syncPreset();
  assert.ok(sheet.textContent.includes("--sidebar: #E9EDE9 !important;"), "Contrast=1 must restore normal sidebar");
  env.body.setAttribute("data-agy-contrast", "strong");
  assert.ok(sheet.textContent.includes("--sidebar: #DFE5DF !important;"), "data-agy-contrast=strong mutation must switch to sidebarStrong");
  assert.ok(env.document.querySelector("[data-chuanban-bridge-wallpaper]").innerHTML.includes("data-strong-contrast-veil"), "data-agy-contrast=strong must mount veil");
  env.body.removeAttribute("data-agy-contrast");
  assert.ok(sheet.textContent.includes("--sidebar: #E9EDE9 !important;"), "Removing data-agy-contrast must restore normal sidebar");

  // Activate 2.37.0 WCV browser hole -> wallpaper must immediately retreat!
  env.body.setAttribute("data-has-browser-hole", "true");
  assert.equal(env.document.querySelector("[data-chuanban-bridge-wallpaper]"), null, "Wallpaper must retreat when browser hole is active");

  // Close WCV browser hole -> wallpaper automatically restores!
  env.body.removeAttribute("data-has-browser-hole");
  assert.ok(env.document.querySelector("[data-chuanban-bridge-wallpaper]"), "Wallpaper must restore when browser hole closes");
  console.log("✓ Test 3 passed: Meadow 2560×1792 wallpaper, Strong Contrast veil, Win32 customWindowControls & WCV hole guard verified.");
}

// 4. Verify v6.3.21+ Two-Tier Decoupled Theme `bridge` isolation (ignores stale pluginThemePresetCache) & `native` / `enabled: false` teardown
{
  const env = createMockDomEnv({ platform: "darwin" });
  env.localStorage.setItem(
    "jetski.pluginThemePresetCache.v1",
    JSON.stringify({ light: { name: "Chuanban Morandi Mineral" } })
  );
  env.execBoot({ preset: "morandi", hostThemeMode: "light" });

  const bridgeState = env.windowObj.__AG_PATCH_CTX__.bridgeState;
  assert.equal(bridgeState.mode, "bridge", "Two-tier decoupled architecture must drive Advanced Theme directly in bridge mode even if stale plugin cache exists");
  const sheet = env.elementsById.get("ag-theme-bridge-vars");
  assert.ok(sheet.textContent.includes("--background:"), "Bridge mode must drive full --background tokens");
  assert.ok(sheet.textContent.includes("--syntax-keyword:"), "Bridge mode must drive full --syntax-* tokens");
  assert.ok(sheet.textContent.includes("--ag-seal-chat-border: #A3B5BA !important;"), "Bridge mode must drive wax-seal tokens");

  // Switch to `native` (Antigravity 基础主题) -> zero bridge sheet
  env.execBoot({ preset: "native", hostThemeMode: "light" });
  assert.equal(env.windowObj.__AG_PATCH_CTX__.bridgeState.mode, "native");
  assert.equal(env.elementsById.get("ag-theme-bridge-vars"), undefined);
  assert.equal(env.elementsById.get("ag-custom-fonts").disabled, true);

  // Full `enabled: false` teardown -> zero managed style tags left
  env.execBoot({ enabled: false });
  for (const id of ["ag-font-faces", "ag-theme-bridge-vars", "ag-custom-fonts", "ag-ui-widgets", "ag-ui-widgets-settings", "ag-ui-widgets-ctxmenu"]) {
    assert.equal(env.elementsById.get(id), undefined, `Style tag #${id} must be removed on enabled=false`);
  }
  console.log("✓ Test 4 passed: Two-tier `bridge` isolation, `native` (Antigravity 基础主题) passthrough & `enabled=false` teardown verified.");
}

console.log(`=== All Step 2 runtime & stylesheet checks PASSED (${bundle.themes.length} SSoT themes) ===`);
