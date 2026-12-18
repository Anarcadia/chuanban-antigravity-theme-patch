#!/usr/bin/env node
/**
 * Regression verification for v6.3.18 Wave 1 + Antigravity 2.41.3 drift closure:
 *  1. Issue #100 (`ctx.injectStyle`):
 *     - Default `persistInNative: true` stays enabled (`disabled === false`) across morandi -> native -> morandi switches
 *       while `#antigravity-user-custom-style` is disabled in `native`.
 *     - Explicit `{ persistInNative: false }` disables in `native` and re-enables on exit.
 *     - `ensureStylesAtEndOfHead()` treats `style[data-ag-plugin-style]` as managed tail styles (0 redundant moves).
 *     - Hot-reload cleanup (`window.__ag_cleanup_fns`) removes injected plugin styles automatically.
 *  2. Issue #102 (Point 2 perf guard: `ctx.onAppearanceBoxReady`):
 *     - Fires immediately once if `[data-ag-plugin-settings-box="1"]` is already mounted.
 *     - Deduplicates repeated `ensurePluginSettingsBox` calls on the same `box` via WeakSet.
 *     - Fires again when a fresh `box` is created after closing/reopening Appearance settings.
 *     - Supports manual `unsubscribe()` and automatic hot-reload cleanup via `__ag_cleanup_fns`.
 *  3. Antigravity 2.41.3 drift closure:
 *     - All 6 new dynamic-name `excludeI18n` testids synced across `00-bootstrap.js`, `07-i18n-engine.js`,
 *       CN/EN compiled `core/runtime.js`, and CN/EN `core/daemon.mjs` config migrations.
 *     - `core/i18n.json` has >= 4,480 entries, includes key 2.41.3 multi-word strings, and has 0 CI collisions.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CN_ROOT = path.resolve(__dirname, "..");
const EN_ROOT = path.resolve(CN_ROOT, "..", "chuanban-antigravity-theme");

const bootSrc = fs.readFileSync(path.join(CN_ROOT, "src/runtime/00-bootstrap.js"), "utf8");
const stylesSrc = fs.readFileSync(path.join(CN_ROOT, "src/runtime/02-stylesheets.js"), "utf8");
const switcherSrc = fs.readFileSync(path.join(CN_ROOT, "src/runtime/05-settings-switcher.js"), "utf8");
const i18nSrc = fs.readFileSync(path.join(CN_ROOT, "src/runtime/07-i18n-engine.js"), "utf8");
const hooksSrc = fs.readFileSync(path.join(CN_ROOT, "src/runtime/09-user-hooks.js"), "utf8");
const cnRuntime = fs.readFileSync(path.join(CN_ROOT, "core/runtime.js"), "utf8");
const cnDaemon = fs.readFileSync(path.join(CN_ROOT, "core/daemon.mjs"), "utf8");
const i18nJson = JSON.parse(fs.readFileSync(path.join(CN_ROOT, "core/i18n.json"), "utf8"));

// ============================================================================
// 1. Issue #100: ctx.injectStyle + syncThemeStyleSheetEnabled + ensureStylesAtEndOfHead
// ============================================================================
{
  const syncStart = stylesSrc.indexOf("function syncThemeStyleSheetEnabled(isNative)");
  const syncEnd = stylesSrc.indexOf("ensureStylesAtEndOfHead();", syncStart);
  assert.ok(syncStart > 0 && syncEnd > syncStart, "Failed to slice syncThemeStyleSheetEnabled/ensureStylesAtEndOfHead");
  const stylesBlock = stylesSrc.slice(syncStart, syncEnd);

  const hooksStart = hooksSrc.indexOf("const injectedPluginStyleCleanupIds = new Set();");
  const hooksEnd = hooksSrc.indexOf("if (MODULES.customJs", hooksStart);
  assert.ok(hooksStart > 0 && hooksEnd > hooksStart, "Failed to slice window.__AG_PATCH_CTX__ from 09-user-hooks.js");
  const hooksBlock = hooksSrc.slice(hooksStart, hooksEnd);

  let headAppendCount = 0;
  class MockEl {
    constructor(tagName) {
      this.tagName = tagName.toUpperCase();
      this.id = "";
      this.textContent = "";
      this.disabled = false;
      this.attrs = new Map();
      this.children = [];
      this.parentNode = null;
      this.parentElement = null;
    }
    get isConnected() {
      return !!this.parentNode;
    }
    get nextElementSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.children.indexOf(this);
      return idx >= 0 ? this.parentNode.children[idx + 1] || null : null;
    }
    setAttribute(k, v) {
      this.attrs.set(k, String(v));
    }
    getAttribute(k) {
      return this.attrs.has(k) ? this.attrs.get(k) : null;
    }
    hasAttribute(k) {
      return this.attrs.has(k);
    }
    removeAttribute(k) {
      this.attrs.delete(k);
    }
    appendChild(child) {
      if (child.parentNode) {
        const idx = child.parentNode.children.indexOf(child);
        if (idx >= 0) child.parentNode.children.splice(idx, 1);
      }
      child.parentNode = this;
      child.parentElement = this;
      this.children.push(child);
      if (this.tagName === "HEAD") headAppendCount++;
      return child;
    }
    remove() {
      if (!this.parentNode) return;
      const idx = this.parentNode.children.indexOf(this);
      if (idx >= 0) this.parentNode.children.splice(idx, 1);
      this.parentNode = null;
      this.parentElement = null;
    }
    querySelectorAll(sel) {
      const out = [];
      const walk = (node) => {
        for (const c of node.children) {
          if (sel === "style[data-ag-plugin-style]" && c.tagName === "STYLE" && c.hasAttribute("data-ag-plugin-style")) {
            out.push(c);
          } else if (sel === '[data-ag-plugin-settings-box="1"]' && c.getAttribute("data-ag-plugin-settings-box") === "1") {
            out.push(c);
          }
          walk(c);
        }
      };
      walk(this);
      return out;
    }
  }

  const htmlEl = new MockEl("HTML");
  htmlEl.setAttribute("data-ag-preset", "morandi");
  const headEl = new MockEl("HEAD");
  htmlEl.appendChild(headEl);

  for (const id of [
    "ag-theme-bridge-vars",
    "ag-custom-fonts",
    "ag-ui-widgets",
    "ag-ui-widgets-settings",
    "ag-ui-widgets-ctxmenu",
    "ag-user-theme-vars",
    "antigravity-user-custom-style",
  ]) {
    const st = new MockEl("STYLE");
    st.id = id;
    headEl.appendChild(st);
  }

  const sandbox = {
    BRIDGE_VARS_STYLE_ID: "ag-theme-bridge-vars",
    PATCH_VERSION: "20261218-v6.3.18-test",
    DEFAULT_PRESET: "morandi",
    DEFAULT_DARK_PRESET: "onyx",
    MODULES: { composerWaxSeal: true },
    THEME_VARS: {},
    DARK_THEME_VARS: {},
    DICT: {},
    boot: { config: {}, installedEditors: [] },
    syncChuanbanPreset: () => {},
    ensureMetricsPill: () => {},
    dedupFallbackGoogleFontsLink: () => {},
    setStyleSheetDisabledState(el, off) {
      if (el) el.disabled = !!off;
    },
    console,
    Set,
    WeakSet,
    Array,
    window: { __ag_cleanup_fns: [], __ag_appearance_box_listeners: new Set() },
    document: {
      documentElement: htmlEl,
      head: headEl,
      getElementsByTagName: (t) => (t === "head" ? [headEl] : []),
      createElement: (t) => new MockEl(t),
      getElementById(id) {
        const find = (n) => {
          if (n.id === id) return n;
          for (const c of n.children) {
            const hit = find(c);
            if (hit) return hit;
          }
          return null;
        };
        return find(htmlEl);
      },
      querySelectorAll: (sel) => htmlEl.querySelectorAll(sel),
    },
  };

  const vmCtx = vm.createContext(sandbox);
  vm.runInContext(
    `${stylesBlock}\n${hooksBlock}\nthis.__syncNative = syncThemeStyleSheetEnabled;\nthis.__ensureEnd = ensureStylesAtEndOfHead;`,
    vmCtx
  );

  const ctx = sandbox.window.__AG_PATCH_CTX__;
  assert.equal(typeof ctx.injectStyle, "function", "ctx.injectStyle must be exposed");

  const uiStyle = ctx.injectStyle("quiet-light-ui", ".ql-switch { width: 32px; }");
  const skinStyle = ctx.injectStyle("quiet-light-skin", "body { color: #111; }", { persistInNative: false });
  assert.equal(uiStyle.id, "ag-plugin-style-quiet-light-ui");
  assert.equal(uiStyle.disabled, false);
  assert.equal(skinStyle.disabled, false);

  // ensureStylesAtEndOfHead must NOT treat data-ag-plugin-style as foreign (0 redundant appends)
  const appendsBefore = headAppendCount;
  vmCtx.__ensureEnd();
  assert.equal(headAppendCount, appendsBefore, "ensureStylesAtEndOfHead must not thrash when only managed plugin styles follow");

  // Switch to native preset: custom.css & persistInNative:false disable, persistInNative:true stays enabled
  htmlEl.setAttribute("data-ag-preset", "native");
  vmCtx.__syncNative(true);
  assert.equal(sandbox.document.getElementById("antigravity-user-custom-style").disabled, true);
  assert.equal(uiStyle.disabled, false, "persistInNative:true plugin UI style must remain enabled in native preset");
  assert.equal(skinStyle.disabled, true, "persistInNative:false plugin style must disable in native preset");

  // Foreign style inserted after plugin styles triggers one move keeping plugin styles at the tail
  const foreign = new MockEl("STYLE");
  foreign.id = "host-late-style";
  headEl.appendChild(foreign);
  vmCtx.__ensureEnd();
  assert.equal(headEl.children[headEl.children.length - 1], skinStyle, "plugin styles must stay after host late styles");
  assert.equal(uiStyle.disabled, false, "ensureStylesAtEndOfHead must preserve persistInNative:true enabled state");
  assert.equal(skinStyle.disabled, true, "ensureStylesAtEndOfHead must preserve persistInNative:false disabled state");

  // Hot-reload cleanup removes injected plugin styles
  for (const fn of sandbox.window.__ag_cleanup_fns.splice(0)) fn();
  assert.equal(sandbox.document.getElementById("ag-plugin-style-quiet-light-ui"), null);
  assert.equal(sandbox.document.getElementById("ag-plugin-style-quiet-light-skin"), null);
  console.log("✓ 1. Issue #100: ctx.injectStyle native persistence, head-tail stability & cleanup verified in V8 VM");
}

// ============================================================================
// 2. Issue #102 (Point 2): ctx.onAppearanceBoxReady deduplication & re-mount
// ============================================================================
{
  const notifyStart = switcherSrc.indexOf("if (!(window.__ag_appearance_box_listeners instanceof Set))");
  const notifyEnd = switcherSrc.indexOf("window.__ag_ensure_plugin_settings_box = ensurePluginSettingsBox;", notifyStart);
  assert.ok(notifyStart > 0 && notifyEnd > notifyStart, "Failed to slice ensurePluginSettingsBox block");
  const switcherBlock = switcherSrc.slice(notifyStart, notifyEnd);

  const hooksStart = hooksSrc.indexOf("const injectedPluginStyleCleanupIds = new Set();");
  const hooksEnd = hooksSrc.indexOf("if (MODULES.customJs", hooksStart);
  const hooksBlock = hooksSrc.slice(hooksStart, hooksEnd);

  class MockNode {
    constructor(tag = "DIV") {
      this.tagName = tag;
      this.attrs = new Map();
      this.children = [];
      this.parentElement = null;
      this.connected = true;
    }
    get isConnected() {
      return this.connected;
    }
    setAttribute(k, v) {
      this.attrs.set(k, String(v));
    }
    getAttribute(k) {
      return this.attrs.has(k) ? this.attrs.get(k) : null;
    }
    appendChild(child) {
      child.parentElement = this;
      this.children.push(child);
      return child;
    }
    querySelector(sel) {
      if (sel === ':scope > [data-ag-plugin-settings-box="1"]') {
        return this.children.find((c) => c.getAttribute("data-ag-plugin-settings-box") === "1") || null;
      }
      return null;
    }
  }

  const mountedBoxes = [];
  const sandbox = {
    PATCH_VERSION: "20261218-v6.3.18-test",
    DEFAULT_PRESET: "morandi",
    DEFAULT_DARK_PRESET: "onyx",
    MODULES: {},
    THEME_VARS: {},
    DARK_THEME_VARS: {},
    DICT: {},
    boot: { config: {}, installedEditors: [] },
    syncChuanbanPreset: () => {},
    ensureMetricsPill: () => {},
    setStyleSheetDisabledState: () => {},
    queueMicrotask,
    Promise,
    Set,
    WeakSet,
    Array,
    console,
    window: { __ag_cleanup_fns: [], __ag_appearance_box_listeners: new Set() },
    document: {
      createElement: (t) => new MockNode(t),
      querySelectorAll: (sel) => (sel === '[data-ag-plugin-settings-box="1"]' ? mountedBoxes.filter((b) => b.isConnected) : []),
    },
  };

  const vmCtx = vm.createContext(sandbox);
  vm.runInContext(
    `${switcherBlock}\n${hooksBlock}\nthis.__ensureBox = ensurePluginSettingsBox;`,
    vmCtx
  );

  // Pre-existing box before listener registers
  const card1 = new MockNode();
  const box1 = vmCtx.__ensureBox(card1, null);
  mountedBoxes.push(box1);

  const calls = [];
  const unsub = sandbox.window.__AG_PATCH_CTX__.onAppearanceBoxReady((box, card) => {
    calls.push({ box, card });
  });
  assert.equal(calls.length, 1, "Must fire immediately for already-mounted box");
  assert.equal(calls[0].box, box1);

  // Repeated ensurePluginSettingsBox on same box1 must NOT re-fire
  vmCtx.__ensureBox(card1, null);
  await Promise.resolve();
  assert.equal(calls.length, 1, "Must deduplicate repeated ensurePluginSettingsBox on same box");

  // Reopening Appearance creates card2/box2 -> fires once in microtask
  box1.connected = false;
  const card2 = new MockNode();
  const box2 = vmCtx.__ensureBox(card2, null);
  mountedBoxes.push(box2);
  await Promise.resolve();
  assert.equal(calls.length, 2, "Must fire once for newly mounted box2");
  assert.equal(calls[1].box, box2);

  // Unsubscribe prevents further notifications
  unsub();
  const card3 = new MockNode();
  vmCtx.__ensureBox(card3, null);
  await Promise.resolve();
  assert.equal(calls.length, 2, "Must not fire after unsubscribe()");
  console.log("✓ 2. Issue #102: ctx.onAppearanceBoxReady immediate hit, WeakSet dedup, remount & unsubscribe verified");
}

// ============================================================================
// 3. Antigravity 2.41.3 excludeI18n sync & i18n dictionary integrity
// ============================================================================
{
  const NEW_2413_TESTIDS = [
    "custom-view-pane-title",
    "plugin-view-title-bar-title",
    "voice-picker-name",
    "voice-settings-name",
    "bottom-terminal-panel-title",
    "url-security-host",
  ];
  const hasEn = fs.existsSync(EN_ROOT);
  const enRuntime = hasEn ? fs.readFileSync(path.join(EN_ROOT, "core/runtime.js"), "utf8") : "";
  const enDaemon = hasEn ? fs.readFileSync(path.join(EN_ROOT, "core/daemon.mjs"), "utf8") : "";

  for (const tid of NEW_2413_TESTIDS) {
    const sel = `[data-testid="${tid}"]`;
    assert.ok(bootSrc.includes(sel), `00-bootstrap.js missing ${sel}`);
    assert.ok(i18nSrc.includes(sel), `07-i18n-engine.js missing ${sel}`);
    assert.ok(cnRuntime.includes(sel), `CN core/runtime.js missing ${sel}`);
    assert.ok(cnDaemon.includes(sel), `CN core/daemon.mjs migration missing ${sel}`);
    if (hasEn) {
      assert.ok(enRuntime.includes(sel), `EN core/runtime.js missing ${sel}`);
      assert.ok(enDaemon.includes(sel), `EN core/daemon.mjs migration missing ${sel}`);
    }
  }

  const keys = Object.keys(i18nJson);
  assert.ok(keys.length >= 4480, `Expected >= 4480 i18n entries after 2.41.3 backfill, got ${keys.length}`);
  const seenLower = new Map();
  for (const k of keys) {
    const lk = k.toLowerCase();
    assert.ok(!seenLower.has(lk), `CI collision in core/i18n.json: ${seenLower.get(lk)} vs ${k}`);
    seenLower.set(lk, k);
  }
  for (const sample of [
    "Select Theme",
    "Proceed with implementation plan",
    "Approve & proceed",
    "Skills & MCP",
    "Banked resets vault",
    "Browser is working",
    "Computer is working",
  ]) {
    assert.equal(typeof i18nJson[sample], "string", `Missing 2.41.3 i18n key: ${sample}`);
  }
  console.log(`✓ 3. Antigravity 2.41.3 drift closure verified (6 excludeI18n testids synced + ${keys.length} i18n keys, 0 CI collisions)`);
}

console.log("=== ALL v6.3.18 WAVE 1 & 2.41.3 DRIFT CHECKS PASSED ===");
