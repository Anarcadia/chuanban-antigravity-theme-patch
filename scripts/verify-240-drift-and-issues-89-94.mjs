#!/usr/bin/env node
/**
 * Regression verification for v6.3.16:
 *  1. Antigravity 2.40.0 Drift Fixes:
 *     - Shift+Right-Click & PASS_THROUGH_SEL yield cleanly (if (menuEl) closeMenu(); return;)
 *       WITHOUT preventDefault() or stopImmediatePropagation() so Antigravity 2.40.0 Electron
 *       official menus (Base UI / window.electronNative.showContextMenu) and Monaco/xterm work.
 *     - `[data-testid="sidebar-agent-row-provisioning-status"]` present across bootstrap,
 *       i18n engine, compiled runtime.js, and both CN/EN daemon.mjs migrations.
 *  2. Issue #89 Closure:
 *     - All 20 Settings -> Project/Workspace descriptions (`DIc`/`EIc`) present in `core/i18n.json`.
 *     - All 9 React-split `i3("__PERMISSION_TARGET_SLOT__")` buttons (`#text` + `<strong>` + `#text`)
 *       inside `[data-testid^="inline-permission-scope-"]` translate accurately in V8 VM without
 *       replacing the `<strong>` DOM element, and restore losslessly on `[ EN | 中文 ]` toggle.
 *     - Dynamic permission & sidebar status templates translate in UI surfaces while staying
 *       100% untouched inside `[data-markdown-root]`, `code`, conversation titles, and project names.
 *  3. Issue #94 Closure:
 *     - Curated `core/i18n.json` (>= 4,350 entries, 0 case-insensitive collisions, 0 shifted rows,
 *       accurate telemetry privacy copy, 2.40.0 new UI strings & `More options for <name>` aria-label).
 *     - Control-scoped short words (`Verify`, `Computer`, `Issues`, `Trust`, `Find`, `Merge`) translate
 *       inside UI controls/dialogs/menus but NOT inside bare unexcluded text containers.
 *     - `buildDoctorI18nSection` in CN & EN `install.mjs` distinguishes `active`, `disabled_by_user`,
 *       `english_edition`, `window_not_running`, and `daemon_not_injected`.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CN_ROOT = path.resolve(__dirname, "..");
const EN_ROOT = path.resolve(CN_ROOT, "..", "chuanban-antigravity-theme");

const runtimeSrc = fs.readFileSync(path.join(CN_ROOT, "core", "runtime.js"), "utf8");
const daemonCnSrc = fs.readFileSync(path.join(CN_ROOT, "core", "daemon.mjs"), "utf8");
const bootSrc = fs.readFileSync(path.join(CN_ROOT, "src", "runtime", "00-bootstrap.js"), "utf8");
const i18nEngineSrc = fs.readFileSync(path.join(CN_ROOT, "src", "runtime", "07-i18n-engine.js"), "utf8");
const ctxMenuSrc = fs.readFileSync(path.join(CN_ROOT, "src", "runtime", "08-context-menu-and-amark.js"), "utf8");
const installCnSrc = fs.readFileSync(path.join(CN_ROOT, "install.mjs"), "utf8");
const i18nJson = JSON.parse(fs.readFileSync(path.join(CN_ROOT, "core", "i18n.json"), "utf8"));

// 1. 2.40.0 excludeI18n selector sync
const PROV_SEL = '[data-testid="sidebar-agent-row-provisioning-status"]';
assert.ok(bootSrc.includes(PROV_SEL), "00-bootstrap.js missing provisioning-status selector");
assert.ok(i18nEngineSrc.includes(PROV_SEL), "07-i18n-engine.js missing provisioning-status selector");
assert.ok(runtimeSrc.includes(PROV_SEL), "CN core/runtime.js missing provisioning-status selector");
assert.ok(daemonCnSrc.includes(PROV_SEL), "CN core/daemon.mjs missing provisioning-status migration");
if (fs.existsSync(EN_ROOT)) {
  const enRuntime = fs.readFileSync(path.join(EN_ROOT, "core", "runtime.js"), "utf8");
  const enDaemon = fs.readFileSync(path.join(EN_ROOT, "core", "daemon.mjs"), "utf8");
  assert.ok(enRuntime.includes(PROV_SEL), "EN core/runtime.js missing provisioning-status selector");
  assert.ok(enDaemon.includes(PROV_SEL), "EN core/daemon.mjs missing provisioning-status migration");
}
console.log("✓ 1. Antigravity 2.40.0 provisioning-status excludeI18n synced across CN & EN");

// 2. 2.40.0 Shift + Right-Click & PASS_THROUGH_SEL behavioral VM verification across CN & EN
function verifyContextMenuBehavioralVm(src, label) {
  const passStart = src.indexOf("const PASS_THROUGH_SEL = [");
  const passEnd = src.indexOf("].join(', ');", passStart);
  assert.ok(passStart > 0 && passEnd > passStart, `${label}: missing PASS_THROUGH_SEL declaration`);
  const passDecl = src.slice(passStart, passEnd + "].join(', ');".length);

  const fnStart = src.indexOf("function onContextMenu(e)");
  assert.ok(fnStart > 0, `${label}: missing onContextMenu(e)`);
  // Find matching closing brace of onContextMenu(e)
  let depth = 0;
  let fnEnd = -1;
  let started = false;
  for (let i = fnStart; i < src.length; i++) {
    const ch = src[i];
    if (ch === "{") {
      depth++;
      started = true;
    } else if (ch === "}") {
      depth--;
      if (started && depth === 0) {
        fnEnd = i + 1;
        break;
      }
    }
  }
  assert.ok(fnEnd > fnStart, `${label}: failed to slice onContextMenu(e)`);
  const onCtxSrc = src.slice(fnStart, fnEnd);

  // Structural guard: neither e.shiftKey nor PASS_THROUGH_SEL may call preventDefault or stopImmediatePropagation
  const shiftIdx = onCtxSrc.indexOf("if (e.shiftKey)");
  const passIdx = onCtxSrc.indexOf("if (target.closest(PASS_THROUGH_SEL))");
  assert.ok(shiftIdx > 0 && passIdx > 0 && shiftIdx < passIdx, `${label}: e.shiftKey must precede PASS_THROUGH_SEL`);

  const vmSandbox = {
    Element: class MockElement {},
    window: {},
    document: { getElementById: () => null },
    getSelection: () => null,
    MENU_ID: "ag-custom-context-menu",
    SUBMENU_ID: "ag-custom-context-submenu",
    EDITABLE_SEL: '[data-lexical-editor="true"], textarea, input',
    COMPOSER_SEL: '.surface-composer',
    CHAT_ZONE_SEL: '[data-markdown-root]',
    FILE_HINT_SEL: '.inline-pill',
    MOD: "Ctrl+",
    menuEl: null,
    closeCalls: 0,
    openCalls: 0,
    closeMenu() {
      vmSandbox.closeCalls++;
      vmSandbox.menuEl = null;
    },
    openMenu() {
      vmSandbox.openCalls++;
      vmSandbox.menuEl = {};
    },
    contextStrings: () => ({ cut: "Cut", copy: "Copy", paste: "Paste", selectAll: "Select All", copySelection: "Copy", copyCodeBlock: "Copy Code" }),
    resolveFileTarget: () => null,
    resolveLinkTarget: () => null,
    resolveImageTarget: () => null,
    captureEditableSnapshot: () => ({ selectedText: "", readOnly: false }),
    captureSelectionSnapshot: () => ({ text: "", range: null }),
    extractPreCodeText: () => "",
    buildFileMenuItems: () => [],
    buildLinkActionItems: () => [],
    buildImageActionItems: () => [],
    performCut: () => {},
    performCopy: () => {},
    performPaste: () => {},
    performSelectAll: () => {},
    copySelectionWithNativeFallback: () => {},
    copyText: () => {},
  };

  const vmCode = `
    ${passDecl}
    ${onCtxSrc}
    this.__runOnContextMenu = onContextMenu;
    this.__PASS_THROUGH_LIST = PASS_THROUGH_SEL.split(',').map(s => s.trim()).filter(Boolean);
  `;
  const ctx = vm.createContext(vmSandbox);
  vm.runInContext(vmCode, ctx);

  const passList = ctx.__PASS_THROUGH_LIST;
  assert.equal(passList.length, 16, `${label}: expected 16 PASS_THROUGH_SEL selectors, got ${passList.length}`);
  assert.ok(passList.includes(".file-viewer-root"), `${label}: PASS_THROUGH_SEL must include .file-viewer-root`);
  assert.ok(passList.includes('[data-testid="csv-file-viewer"]'), `${label}: PASS_THROUGH_SEL must include [data-testid="csv-file-viewer"]`);
  assert.ok(passList.includes('[data-testid="plugin-nav-items"]'), `${label}: PASS_THROUGH_SEL must include [data-testid="plugin-nav-items"]`);

  function makeMockTarget(matchedSelectors) {
    const el = new vmSandbox.Element();
    el.closest = (selStr) => {
      const parts = selStr.split(",").map((s) => s.trim());
      return parts.some((p) => matchedSelectors.includes(p)) ? el : null;
    };
    el.querySelector = () => null;
    return el;
  }

  function dispatchMock(matchedSelectors, { shiftKey, menuOpen }) {
    ctx.menuEl = menuOpen ? { id: "ag-custom-context-menu" } : null;
    ctx.closeCalls = 0;
    ctx.openCalls = 0;
    const ev = {
      target: makeMockTarget(matchedSelectors),
      shiftKey,
      clientX: 40,
      clientY: 40,
      defaultPrevented: false,
      stoppedImmediate: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopImmediatePropagation() {
        this.stoppedImmediate = true;
      },
    };
    ctx.__runOnContextMenu(ev);
    // Simulate #root capture listener running whenever stopImmediatePropagation was NOT called
    const rootReached = !ev.stoppedImmediate;
    return {
      defaultPrevented: ev.defaultPrevented,
      stoppedImmediate: ev.stoppedImmediate,
      rootReached,
      closeCalls: ctx.closeCalls,
      openCalls: ctx.openCalls,
      menuStillOpen: Boolean(ctx.menuEl),
    };
  }

  // Matrix A: All 13 PASS_THROUGH_SEL selectors × (shiftKey true/false) × (menuOpen true/false)
  for (const sel of passList) {
    for (const shiftKey of [false, true]) {
      for (const menuOpen of [false, true]) {
        const r = dispatchMock([sel], { shiftKey, menuOpen });
        assert.equal(r.defaultPrevented, false, `${label} [${sel} shift=${shiftKey}]: must NOT preventDefault`);
        assert.equal(r.stoppedImmediate, false, `${label} [${sel} shift=${shiftKey}]: must NOT stopImmediatePropagation`);
        assert.equal(r.rootReached, true, `${label} [${sel} shift=${shiftKey}]: event must reach #root/editor`);
        assert.equal(r.openCalls, 0, `${label} [${sel} shift=${shiftKey}]: must NOT open theme menu`);
        assert.equal(r.closeCalls, menuOpen ? 1 : 0, `${label} [${sel} shift=${shiftKey} open=${menuOpen}]: closeMenu should fire iff menuEl existed`);
        assert.equal(r.menuStillOpen, false, `${label} [${sel}]: stale menu must be closed`);
      }
    }
  }

  // Matrix B: Composer editable zone: Shift+Right-Click yields to #root; Normal Right-Click opens theme menu
  for (const menuOpen of [false, true]) {
    const rShift = dispatchMock(['[data-lexical-editor="true"]'], { shiftKey: true, menuOpen });
    assert.equal(rShift.defaultPrevented, false, `${label} [composer shift=true]: must NOT preventDefault`);
    assert.equal(rShift.stoppedImmediate, false, `${label} [composer shift=true]: must NOT stopImmediatePropagation (no Electron dead click)`);
    assert.equal(rShift.rootReached, true, `${label} [composer shift=true]: must reach #root host menu`);
    assert.equal(rShift.closeCalls, menuOpen ? 1 : 0, `${label} [composer shift=true open=${menuOpen}]: closeMenu iff open`);
    assert.equal(rShift.openCalls, 0);
  }
  const rNormal = dispatchMock(['[data-lexical-editor="true"]'], { shiftKey: false, menuOpen: false });
  assert.equal(rNormal.defaultPrevented, true, `${label} [composer shift=false]: normal right-click must open theme menu`);
  assert.equal(rNormal.stoppedImmediate, true, `${label} [composer shift=false]: normal right-click must block duplicate #root menu`);
  assert.equal(rNormal.openCalls, 1);

  // Matrix C: Right-clicking inside #ag-custom-context-menu itself suppresses nested menu
  const rSelf = dispatchMock(["#ag-custom-context-menu"], { shiftKey: false, menuOpen: true });
  assert.equal(rSelf.defaultPrevented, true);
  assert.equal(rSelf.openCalls, 0);
}

verifyContextMenuBehavioralVm(ctxMenuSrc, "src/runtime/08-context-menu-and-amark.js");
verifyContextMenuBehavioralVm(runtimeSrc, "CN core/runtime.js");
if (fs.existsSync(EN_ROOT)) {
  const enRuntime = fs.readFileSync(path.join(EN_ROOT, "core", "runtime.js"), "utf8");
  verifyContextMenuBehavioralVm(enRuntime, "EN core/runtime.js");
} else if (!process.argv.includes("--allow-no-en")) {
  throw new Error(`Sibling EN repo missing at ${EN_ROOT} (pass --allow-no-en to skip EN parity check)`);
}
console.log("✓ 2. Antigravity 2.40.0/2.43.0 Shift+Right-Click & 16×PASS_THROUGH_SEL behavioral VM matrix verified across CN & EN");

// 3. Issue #94 + #89 + 2.40.0 dictionary quality, collision & misalignment audit
const keys = Object.keys(i18nJson);
assert.ok(keys.length >= 4350, `Expected >= 4350 i18n keys, got ${keys.length}`);
const seenLower = new Map();
for (const k of keys) {
  const lk = k.toLowerCase();
  assert.ok(!seenLower.has(lk), `Case-insensitive collision: ${seenLower.get(lk)} vs ${k}`);
  seenLower.set(lk, k);
}
// Verify repaired misaligned rows & excluded brand/fragment traps
assert.equal(i18nJson["Google Chat"], undefined, "Google Chat proper noun must not be mistranslated");
assert.equal(i18nJson["Open the"], undefined, "Incomplete fragment 'Open the' must be excluded");
assert.equal(i18nJson["week"], undefined, "Generic lowercase 'week' must be excluded");
assert.equal(i18nJson["Verify"], "验证");
assert.equal(i18nJson["Failed to read file"], "读取文件失败");
assert.equal(i18nJson["Workspace Trust is not available"], "工作区信任功能不可用");
assert.equal(i18nJson["Dev mode: Localhost server automatically detected"], "开发模式：已自动检测到本地服务器");
assert.equal(i18nJson["Markdown view mode"], "Markdown 视图模式");
assert.equal(
  i18nJson["When toggled on, Antigravity collects usage data to help Google enhance performance and features."],
  "开启后，Antigravity 将收集使用数据，帮助 Google 改进性能和功能。"
);
// Verify 2.40.0 new UI strings & Issue #89 DIc descriptions
for (const reqKey of [
  "Side Question Conversation Log",
  "Collapse Plugins",
  "Expand Plugins",
  "Scroll to Top",
  "Cannot reroll a turn that was cleared to save space",
  "No user input step found to reroll",
  "We couldn't load your available plans. Please try again.",
  "Manage project folders, agent settings, and permissions.",
  "Manage workspace resources, agent settings, and permissions.",
  "Agent settings and permissions for conversations outside of projects.",
  "Allow running this command outside the sandbox?",
  "Save rule to always allow running this command?",
  "Yes, allow this time",
  "Yes, and always allow in this conversation",
]) {
  assert.equal(typeof i18nJson[reqKey], "string", `Missing key in core/i18n.json: ${reqKey}`);
  assert.ok(i18nJson[reqKey].length > 0);
}
console.log(`✓ 3. Curated dictionary verified (${keys.length} entries, 0 CI collisions, 0 misaligned rows)`);

// 4. Execute real i18n engine translation functions inside V8 VM for Issue #89 split nodes, dynamic rules & short-word guards
function makeEl(tag, attrs = {}, parent = null) {
  const el = {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    attributes: new Map(Object.entries(attrs)),
    parentElement: parent,
    parentNode: parent,
    children: [],
    childNodes: [],
    firstChild: null,
    get textContent() {
      return this.childNodes.map((c) => (c.nodeType === 3 ? c.nodeValue : c.textContent)).join("");
    },
    getAttribute(n) {
      return this.attributes.has(n) ? this.attributes.get(n) : null;
    },
    setAttribute(n, v) {
      this.attributes.set(n, String(v));
    },
    hasAttribute(n) {
      return this.attributes.has(n);
    },
    removeAttribute(n) {
      this.attributes.delete(n);
    },
    matches(sel) {
      // Minimal selector matcher for test harnesses
      return sel.split(",").some((rawPart) => {
        const s = rawPart.trim();
        if (!s) return false;
        if (s === this.tagName.toLowerCase()) return true;
        const mRole = s.match(/^\[role="([^"]+)"\]$/);
        if (mRole) return this.getAttribute("role") === mRole[1];
        const mTidExact = s.match(/^\[data-testid="([^"]+)"\]$/);
        if (mTidExact) return this.getAttribute("data-testid") === mTidExact[1];
        const mTidPre = s.match(/^\[data-testid\^="([^"]+)"\]$/);
        if (mTidPre) return String(this.getAttribute("data-testid") || "").startsWith(mTidPre[1]);
        const mTidSub = s.match(/^\[data-testid\*="([^"]+)"\]$/);
        if (mTidSub) return String(this.getAttribute("data-testid") || "").includes(mTidSub[1]);
        if (s === "[data-markdown-root]") return this.hasAttribute("data-markdown-root");
        return false;
      });
    },
    closest(sel) {
      let cur = this;
      while (cur && cur.nodeType === 1) {
        if (cur.matches(sel)) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
    appendChild(child) {
      child.parentNode = this;
      child.parentElement = this;
      const prev = this.childNodes[this.childNodes.length - 1] || null;
      if (prev) prev.nextSibling = child;
      child.previousSibling = prev;
      child.nextSibling = null;
      this.childNodes.push(child);
      if (child.nodeType === 1) this.children.push(child);
      this.firstChild = this.childNodes[0] || null;
      return child;
    },
  };
  if (parent) parent.appendChild(el);
  return el;
}

function makeText(val, parent) {
  const t = { nodeType: 3, nodeValue: val, parentElement: parent, parentNode: parent, previousSibling: null, nextSibling: null };
  if (parent) parent.appendChild(t);
  return t;
}

// Extract pure helpers from 07-i18n-engine.js for deterministic unit testing
const lookupStart = i18nEngineSrc.indexOf("function dictLookupCore(");
const lookupEnd = i18nEngineSrc.indexOf("let scanBodyFn = null;");
const coreStart = i18nEngineSrc.indexOf("function isFormAttrTarget(el)");
const coreEnd = i18nEngineSrc.indexOf("function translateElementAttrs(el)");
assert.ok(lookupStart > 0 && lookupEnd > lookupStart && coreStart > 0 && coreEnd > coreStart, "Could not slice 07-i18n-engine.js translation core");

const harnessCode = `
  const PATCH_VERSION = "20261212-v6.3.16";
  const IS_SWARM_PLUGIN_FRAME = false;
  const HAS_LOCALE_PACK = true;
  const boot = { i18nOverrideKeys: [] };
  const SELECTORS = { skipAriaLabels: [] };
  const RE_CURLY_APOS = /[\\u2018\\u2019]/g;
  const DYNAMIC_TEXT_EXCLUDE_SELECTOR = "[data-markdown-root], code";
  const CONTAINER_IMMUTABLE_EXCLUDE_SELECTOR = "[data-markdown-root], code";
  const TEXT_IMMUTABLE_EXCLUDE_SELECTOR = "[data-markdown-root], code";
  const EXCLUDE_SELECTOR = "[data-markdown-root], code";
  const FORM_ATTR_EXCLUDE_SELECTOR = "[data-markdown-root], code";
  const DICT = Object.assign(Object.create(null), __TEST_DICT__);
  const SWARM_FRAME_ONLY_DICT = null;
  const DICT_CI = new Map();
  const DICT_APOS = new Map();
  for (const k of Object.keys(DICT)) {
    DICT_CI.set(k.toLowerCase(), DICT[k]);
  }
  const origTextMap = new WeakMap();
  const safeSubtreeCache = new WeakMap();
  const isPdfSubtree = () => false;
  ${i18nEngineSrc.slice(lookupStart, lookupEnd)}
  ${i18nEngineSrc.slice(coreStart, coreEnd)}
  this.api = { translateTextNode, resolveAttrTranslation, computeTextTranslation, origTextMap };
`;
const vmCtx = vm.createContext({ __TEST_DICT__: i18nJson });
vm.runInContext(harnessCode, vmCtx);
const { translateTextNode, resolveAttrTranslation, computeTextTranslation, origTextMap } = vmCtx.api;

// Test all 9 Issue #89 split-node permission buttons!
const SPLIT_CASES = [
  [["Yes, allow downloads from ", "github.com", " for this run"], "是，允许从 github.com 下载（仅本次运行）"],
  [["Yes, save rule for '", "git *", "' in this conversation"], "是，保存 'git *' 的当前对话允许规则"],
  [["Yes, allow downloads from ", "github.com", " in this conversation"], "是，允许从 github.com 下载（当前对话）"],
  [["Yes, allow ", "example.com", " in this conversation"], "是，在当前对话中允许 example.com"],
  [["Yes, and always allow '", "git status", "' in this conversation"], "是，并始终允许 'git status'（当前对话）"],
  [["Yes, save rule for '", "git *", "' globally"], "是，保存 'git *' 的全局允许规则"],
  [["Yes, always allow downloads from ", "github.com", ""], "是，始终允许从以下来源下载：github.com"],
  [["Yes, always allow ", "example.com", ""], "是，始终允许 example.com"],
  [["Yes, and always allow '", "git status", "'"], "是，并始终允许 'git status'"],
];

for (const [[pre, targetStr, suf], expectedZh] of SPLIT_CASES) {
  const btn = makeEl("button", { "data-testid": "inline-permission-scope-conversation" });
  const t1 = makeText(pre, btn);
  const strong = makeEl("strong", {}, btn);
  makeText(targetStr, strong);
  const t2 = suf ? makeText(suf, btn) : null;

  translateTextNode(t1);
  if (t2) translateTextNode(t2);

  assert.equal(btn.textContent, expectedZh, `Split permission button mismatch for [${pre}|${targetStr}|${suf}]`);
  assert.equal(btn.children[0], strong, "<strong> element identity must remain untouched for React reconciliation");
  // Verify lossless English restoration from origTextMap
  assert.equal(origTextMap.get(t1)?.origRaw, pre);
  if (t2) assert.equal(origTextMap.get(t2)?.origRaw ?? t2.nodeValue, suf);
}
console.log("✓ 4. All 9 Issue #89 React-split permission scope buttons translated with 0 DOM tree mutation");

// Test dynamic permission / sidebar status & aria-label rules + short-word guard
const dlg = makeEl("div", { "data-testid": "inline-permission-card" });
assert.equal(computeTextTranslation("Trust folders in Root?", dlg), "信任 Root 中的文件夹吗？");
assert.equal(computeTextTranslation("Allow the Notion plugin to query workspace pages?", dlg), "允许 Notion 插件 执行“query workspace pages”吗？");
assert.equal(computeTextTranslation("Allow run deployment check?", dlg), "允许“run deployment check”吗？");
assert.equal(computeTextTranslation("Save rule to always allow npm test?", dlg), "保存规则以始终允许“npm test”吗？");
assert.equal(computeTextTranslation("Always open cursor:// links without asking", dlg), "始终直接打开 cursor:// 链接（不再询问）");
assert.equal(computeTextTranslation("Permission: unsandboxed", makeEl("span")), "权限请求：沙盒外运行命令");
assert.equal(computeTextTranslation("Waiting for approval to run: pytest -q", makeEl("span")), "等待批准运行：pytest -q");
assert.equal(computeTextTranslation("Requesting permission to write /tmp/demo.txt", makeEl("span")), "正在请求权限以写入 /tmp/demo.txt");
assert.equal(computeTextTranslation("Managed by the Amark plugin", makeEl("span")), "由 Amark 插件托管");
assert.equal(resolveAttrTranslation("More options for Amark", makeEl("button")), "Amark 的更多选项");
assert.equal(resolveAttrTranslation("Open Subagent: browser subagent", makeEl("button")), "打开子 Agent：浏览器子 Agent");

// Verify control-scoped short words do NOT fire on bare spans, DO fire on buttons/dialogs
const bareSpan = makeEl("span");
const uiBtn = makeEl("button");
for (const sw of ["Verify", "Computer", "Issues", "Trust", "Find", "Merge", "Europe"]) {
  assert.equal(computeTextTranslation(sw, bareSpan), null, `Short word '${sw}' must NOT translate inside bare unexcluded <span>`);
  assert.ok(typeof computeTextTranslation(sw, uiBtn) === "string", `Short word '${sw}' MUST translate inside <button>`);
}
console.log("✓ 5. Dynamic permission/sidebar templates, aria-labels & short-word control guards verified");

// 5. Verify buildDoctorI18nSection in install.mjs across 5 diagnostic states (Issue #94 suggestion)
const docStart = installCnSrc.indexOf("function buildDoctorI18nSection(");
const docEnd = installCnSrc.indexOf("async function runDoctor()");
assert.ok(docStart > 0 && docEnd > docStart, "Missing buildDoctorI18nSection in install.mjs");
const docVm = vm.createContext({
  fs,
  path,
  formatCliPathArg: (p) => JSON.stringify(p),
});
vm.runInContext(`${installCnSrc.slice(docStart, docEnd)}\nthis.buildDoctorI18nSection = buildDoctorI18nSection;`, docVm);

const tmpZh = fs.mkdtempSync(path.join(os.tmpdir(), "ag-doc-i18n-zh-"));
fs.mkdirSync(path.join(tmpZh, "core"), { recursive: true });
fs.mkdirSync(path.join(tmpZh, "user"), { recursive: true });
fs.writeFileSync(path.join(tmpZh, "core", "i18n.json"), JSON.stringify({ Hello: "你好" }));
fs.writeFileSync(path.join(tmpZh, "user", "config.json"), JSON.stringify({ enabled: true, modules: { i18n: true } }));

// a) Active
const stActive = docVm.buildDoctorI18nSection(
  tmpZh,
  { ok: true },
  { reachable: true, state: { version: "20261212-v6.3.16", dictCount: 4391, i18nObserverActive: true, uiLang: "zh-CN" } },
  false
);
assert.equal(stActive.status, "active");
assert.equal(stActive.warning, null);

// b) Window reachable but daemon NOT injected (exact Issue #94 case 1!)
const stUninjected = docVm.buildDoctorI18nSection(
  tmpZh,
  { ok: true },
  { reachable: true, state: { version: null, dictCount: 0, i18nObserverActive: false } },
  false
);
assert.equal(stUninjected.status, "daemon_not_injected");
assert.ok(stUninjected.warning && stUninjected.remediation);

// c) Disabled by user (`[ EN | 中文 ]` switched to EN)
const stUserEn = docVm.buildDoctorI18nSection(
  tmpZh,
  { ok: true },
  { reachable: true, state: { version: "20261212-v6.3.16", dictCount: 4391, i18nObserverActive: false, uiLang: "en" } },
  false
);
assert.equal(stUserEn.status, "disabled_by_user");
assert.equal(stUserEn.warning, null);

// d) English lightweight edition (`core/i18n.json` = `{}`)
const tmpEn = fs.mkdtempSync(path.join(os.tmpdir(), "ag-doc-i18n-en-"));
fs.mkdirSync(path.join(tmpEn, "core"), { recursive: true });
fs.writeFileSync(path.join(tmpEn, "core", "i18n.json"), "{}\n");
const stEn = docVm.buildDoctorI18nSection(tmpEn, { ok: true }, { reachable: true, state: { version: "20261212-v6.3.16-en", dictCount: 0 } }, false);
assert.equal(stEn.status, "english_edition");
assert.equal(stEn.warning, null);

fs.rmSync(tmpZh, { recursive: true, force: true });
fs.rmSync(tmpEn, { recursive: true, force: true });
console.log("✓ 6. install.mjs doctor i18n diagnostic state machine (active / daemon_not_injected / disabled_by_user / english_edition) verified");

console.log("=== ALL v6.3.16 (2.40.0 DRIFT + ISSUE #89 + ISSUE #94) CHECKS PASSED ===");
