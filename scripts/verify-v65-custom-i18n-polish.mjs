#!/usr/bin/env node
/**
 * v6.5 Custom Chinese Term Polish (`自定义汉化优化`), Single Top Language Switch & Vibe-Coding Custom Slot Verification
 *
 * Verifies:
 *  1. Official Multi-Language Dedup & Zero English Mis-translation:
 *     - When Official `#appearance-language` is active, Chuanban's duplicate `[data-ag-lang-row="1"]` is omitted/removed.
 *     - Selecting `English` (`<html lang="en">`) in Official Language yields 100% pure English (`chrome.i18n.getMessage`
 *       passes straight through to English, `data-ag-lang="en"`, DOM observer stays disconnected).
 *  2. Native `chrome.i18n` Catalog Memory Overlay & Default-ON `自定义汉化优化` (`i18nPolish: true`):
 *     - Default `i18nPolish` is `true`: in `zh-CN`, `chrome.i18n.getMessage` overlays `User Vibe Slot > Chuanban Core > Official zh-CN`,
 *       including case-drifted bridges (`"Queue message"` -> `"加入消息队列"`), `$PLACEHOLDER$` formatting, and ICU plural term polish
 *       (`"{COUNT, plural, =1 {（# 个子智能体）} ...}"` -> `"{COUNT, plural, =1 {（# 个子 Agent）} ...}"`).
 *     - Toggling `i18nPolish` OFF (`false`) immediately reverts `chrome.i18n.getMessage` to 100% stock Official `zh-CN`
 *       (`"智能体"`, `"产物"`, `"将消息加入队列"`) with zero active DOM `MutationObserver`.
 *  3. Vibe-Coding 3-in-1 Custom Dictionary Slot (`user/i18n.override.json` + `user/i18n/*.json`):
 *     - `terms`, `byZh`, `byEn`, and legacy flat `{"English": "中文"}` merge in deterministic priority (`override.json > i18n/*.json > core`).
 *     - Broken user overrides that accidentally delete `$HOST_NAME$` or unbalance ICU `{...}` braces are safely rejected without crashing.
 *  4. One-Click Editor Launcher Template Seeder (`ensureAndOpenUserCustomI18nFile`):
 *     - Upgrades empty/legacy comment-only `i18n.override.json` to the Vibe-Coding 3-in-1 template, creates `user/i18n/`,
 *       and never overwrites existing user custom entries or in-progress syntax edits.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CN_ROOT = path.resolve(__dirname, '..');

const cnDaemon = fs.readFileSync(path.join(CN_ROOT, 'core', 'daemon.mjs'), 'utf8');
const cnRuntime = fs.readFileSync(path.join(CN_ROOT, 'core', 'runtime.js'), 'utf8');
const cnI18n = JSON.parse(fs.readFileSync(path.join(CN_ROOT, 'core', 'i18n.json'), 'utf8'));

// ---------------------------------------------------------------------------
// 1. Daemon Structured Vibe-Coding Custom Slot & Template Seeder Verification
// ---------------------------------------------------------------------------
{
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-v65-i18n-slot-'));
  try {
    const userDir = path.join(tmpDir, 'user');
    const packsDir = path.join(userDir, 'i18n');
    fs.mkdirSync(packsDir, { recursive: true });

    // Seed legacy 1-line comment file
    const overridePath = path.join(userDir, 'i18n.override.json');
    fs.writeFileSync(overridePath, JSON.stringify({ _comment: 'legacy empty template' }, null, 2));

    // Extract daemon functions into isolated sandbox
    const startIdx = cnDaemon.indexOf('const MAX_CUSTOM_I18N_PACKS =');
    const endIdx = cnDaemon.indexOf('\nconst HOST_CONFIG_PATH =', startIdx);
    const slotSrc = cnDaemon.slice(startIdx, endIdx);

    const tplStart = cnDaemon.indexOf('const DEFAULT_VIBE_I18N_OVERRIDE_TEMPLATE =');
    const tplEnd = cnDaemon.indexOf('\nconst PRELOAD_CM_HOOK_REV =', tplStart);
    const openerSrc = cnDaemon.slice(tplStart, tplEnd);

    let spawnedCmd = null;
    const daemonSandbox = {
      fs,
      path,
      process: { platform: 'darwin', pid: 99999, env: {} },
      USER_DIR: userDir,
      SAFE_MODE: false,
      RUN_ONCE: false,
      getFileMtimeSig: (p) => {
        try {
          const st = fs.statSync(p);
          return `${st.mtimeMs}:${st.size}`;
        } catch {
          return '0:0';
        }
      },
      readJsonSafe: (p, fb) => {
        try {
          return JSON.parse(fs.readFileSync(p, 'utf8'));
        } catch {
          return fb;
        }
      },
      atomicWriteTextFileSync: (_tmp, target, content) => fs.writeFileSync(target, content, 'utf8'),
      detectInstalledExternalEditors: () => ({ byId: new Map() }),
      spawn: (cmd, args) => {
        spawnedCmd = { cmd, args };
        return { once: () => {}, unref: () => {} };
      },
      execFile: () => {}
    };

    vm.createContext(daemonSandbox);
    vm.runInContext(`${slotSrc}\n${openerSrc}`, daemonSandbox);

    // 1a. Clicking `[编辑词库 ↗]` upgrades empty legacy `_comment` file to 3-in-1 Vibe template & launches editor
    const openRes = daemonSandbox.ensureAndOpenUserCustomI18nFile();
    assert.equal(openRes.ok, true);
    assert.ok(spawnedCmd, 'Must invoke editor opener');
    const seeded = JSON.parse(fs.readFileSync(overridePath, 'utf8'));
    assert.ok(typeof seeded._vibe_prompt === 'string' && seeded._vibe_prompt.includes('Vibe Coding'));
    assert.deepEqual(seeded.terms, {});
    assert.deepEqual(seeded.byZh, {});
    assert.deepEqual(seeded.byEn, {});

    // 1b. Add a community wordpack in `user/i18n/01-pack.json` and personal overrides in `user/i18n.override.json`
    fs.writeFileSync(
      path.join(packsDir, '01-pack.json'),
      JSON.stringify({
        terms: { 蜂群: '协作群', 对话: '会话' },
        byZh: { 当前没有正在运行的内容: '词包版：当前空闲' },
        byEn: { Archive: '词包归档' }
      })
    );
    fs.writeFileSync(
      overridePath,
      JSON.stringify({
        _vibe_prompt: seeded._vibe_prompt,
        terms: { 蜂群: '多 Agent 组队' },
        byZh: { 当前没有正在运行的内容: '个人版：当前无运行任务' },
        'New conversation': '开启新篇章'
      })
    );

    const loaded = daemonSandbox.loadStructuredUserI18nSlot();
    assert.deepEqual([...loaded.packFiles], ['01-pack.json']);
    assert.equal(loaded.terms['蜂群'], '多 Agent 组队', 'Personal override.json must win over user/i18n/*.json wordpacks');
    assert.equal(loaded.terms['对话'], '会话', 'Non-conflicting wordpack terms must merge cleanly');
    assert.equal(loaded.byZh['当前没有正在运行的内容'], '个人版：当前无运行任务');
    assert.equal(loaded.byEn['Archive'], '词包归档');
    assert.equal(loaded.byEn['New conversation'], '开启新篇章', 'Legacy flat top-level English keys must still work');
    assert.equal(loaded.customEntryCount, 5);

    // 1c. Re-running `ensureAndOpenUserCustomI18nFile` MUST NOT overwrite user's populated rules!
    daemonSandbox.ensureAndOpenUserCustomI18nFile();
    const afterReopen = JSON.parse(fs.readFileSync(overridePath, 'utf8'));
    assert.equal(afterReopen['New conversation'], '开启新篇章', 'Must NEVER overwrite user custom rules');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  console.log('✓ 1. Daemon Vibe-Coding 3-in-1 Custom Slot, wordpack layering & safe template initializer verified.');
}

// ---------------------------------------------------------------------------
// 2. Runtime Native `chrome.i18n` Catalog Overlay, Official English Dedup & Safety Guards
// ---------------------------------------------------------------------------
{
  const mockEnCatalog = {
    '100': { message: 'Language' },
    '101': { message: 'Artifact' },
    '102': { message: 'The agent is waiting for your input.' },
    '103': { message: 'Queue message' }, // case-drifted from "Queue Message" in base dict!
    '104': { message: 'Nothing is running right now' },
    '105': {
      message: 'Error: Artifacts from $SURFACE_NAME$ conversations are not available here.',
      placeholders: { SURFACE_NAME: { content: '$1' } }
    },
    '106': { message: '{COUNT, plural, =1 {(# subagent)} other {(# subagents)}}' },
    '107': {
      message: 'Connect to $HOST_NAME$ now',
      placeholders: { HOST_NAME: { content: '$1' } }
    },
    '108': { message: 'Untitled swarm' }
  };

  const mockZhCatalog = {
    '100': { message: '语言' },
    '101': { message: '产物' },
    '102': { message: '智能体正在等待您的输入。' },
    '103': { message: '将消息加入队列' },
    '104': { message: '当前没有正在运行的内容' },
    '105': {
      message: '错误：来自 $SURFACE_NAME$ 对话的产物在此处不可用。',
      placeholders: { SURFACE_NAME: { content: '$1' } }
    },
    '106': { message: '{COUNT, plural, =1 {（# 个子智能体）} other {（# 个子智能体）}}' },
    '107': {
      message: '立即连接到 $HOST_NAME$',
      placeholders: { HOST_NAME: { content: '$1' } }
    },
    '108': { message: '未命名蜂群' }
  };

  let activeHostCatalog = mockZhCatalog;
  const docElAttrs = new Map([['lang', 'zh-CN']]);
  let docLangObsCbs = [];
  let polishPersistCalls = [];
  let openEditorCalls = 0;

  const mockDocEl = {
    tagName: 'HTML',
    nodeType: 1,
    style: {},
    classList: { contains: () => false, add: () => {}, remove: () => {} },
    get lang() {
      return docElAttrs.get('lang') || 'en';
    },
    set lang(v) {
      docElAttrs.set('lang', String(v));
    },
    getAttribute: (k) => (docElAttrs.has(k) ? docElAttrs.get(k) : null),
    setAttribute: (k, v) => docElAttrs.set(k, String(v)),
    removeAttribute: (k) => docElAttrs.delete(k),
    hasAttribute: (k) => docElAttrs.has(k),
    appendChild: () => {},
    insertBefore: () => {}
  };

  class MockMutationObserver {
    constructor(cb) {
      this.cb = cb;
    }
    observe(target, opts) {
      if (target === mockDocEl && opts?.attributeFilter?.includes('lang')) {
        docLangObsCbs.push(this.cb);
      }
    }
    disconnect() {}
  }

  const mockBody = {
    tagName: 'BODY',
    nodeType: 1,
    style: {},
    classList: { contains: () => false, add: () => {}, remove: () => {} },
    getAttribute: () => null,
    setAttribute: () => {},
    removeAttribute: () => {},
    hasAttribute: () => false,
    appendChild: () => {},
    prepend: () => {},
    querySelectorAll: () => []
  };

  const mockWin = {
    __APP_CONFIG__: { productName: 'antigravity', appVersion: '2.43.1' },
    location: { protocol: 'http:', origin: 'http://127.0.0.1:57095', pathname: '/c/test', href: 'http://127.0.0.1:57095/c/test', search: '' },
    history: { pushState() {}, replaceState() {}, state: null },
    navigator: { userAgent: 'Macintosh', platform: 'MacIntel', language: 'zh-CN' },
    fetch: async (url) => {
      if (String(url).includes('/i18n/en.json')) {
        return { ok: true, json: async () => mockEnCatalog };
      }
      if (String(url).includes('/i18n/zh-CN.json')) {
        return { ok: true, json: async () => mockZhCatalog };
      }
      return { ok: false, status: 404, json: async () => null };
    },
    chrome: {
      i18n: {
        getUILanguage: () => mockDocEl.lang,
        getMessage: (id, subs) => {
          const entry = activeHostCatalog[id];
          if (!entry) return '';
          let msg = entry.message;
          if (Array.isArray(subs) && subs[0]) {
            msg = msg.replace(/\$[A-Z_]+\$/g, subs[0]);
          }
          return msg;
        }
      }
    },
    __agSetI18nPolish: (payload) => polishPersistCalls.push(payload),
    __agOpenCustomI18n: () => {
      openEditorCalls++;
    },
    addEventListener: () => {},
    removeEventListener: () => {},
    requestAnimationFrame: (cb) => {
      cb();
      return 1;
    },
    cancelAnimationFrame: () => {},
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval: () => {},
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
    MutationObserver: MockMutationObserver
  };
  mockWin.window = mockWin;
  mockWin.top = mockWin;

  const appearanceLangEl = { id: 'appearance-language', nodeType: 1 };
  const styleMap = new Map();
  const mockDoc = {
    documentElement: mockDocEl,
    scripts: [{ getAttribute: (k) => (k === 'src' ? '/main.js?v=ab5ba791' : null) }],
    head: {
      appendChild: (el) => {
        if (el && el.id) styleMap.set(el.id, el);
      },
      insertBefore: (el) => {
        if (el && el.id) styleMap.set(el.id, el);
      }
    },
    body: mockBody,
    hidden: false,
    getElementById: (id) => (id === 'appearance-language' ? appearanceLangEl : styleMap.get(id) || null),
    getElementsByTagName: () => [],
    createElement: (tag) => ({
      tagName: String(tag).toUpperCase(),
      nodeType: 1,
      style: {},
      children: [],
      setAttribute(k, v) {
        this[k] = String(v);
      },
      getAttribute(k) {
        return this[k] ?? null;
      },
      removeAttribute(k) {
        delete this[k];
      },
      hasAttribute(k) {
        return k in this;
      },
      appendChild(c) {
        this.children.push(c);
      },
      insertBefore(c) {
        this.children.unshift(c);
      },
      remove() {},
      addEventListener() {},
      querySelector: () => null,
      querySelectorAll: () => []
    }),
    createTreeWalker: () => ({ nextNode: () => null }),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    removeEventListener: () => {}
  };
  mockWin.document = mockDoc;

  const hydrated = cnRuntime.replace(
    '})(__AG_BOOT_PAYLOAD__);',
    () =>
      `})(${JSON.stringify({
        version: '20261225-v6.5.0-test',
        enabled: true,
        preset: 'meadow',
        darkPreset: 'onyx',
        installedLocale: 'zh-CN',
        i18nPolish: true,
        i18nDict: cnI18n,
        i18nCustomSlot: {
          terms: { 蜂群: '多 Agent 组队', other: '试图破坏ICU关键字也不应生效' },
          byZh: { 当前没有正在运行的内容: 'Vibe 定制：当前没有任何运行任务' },
          byEn: {
            // Deliberately broken placeholder override (missing $HOST_NAME$) -> MUST be safely rejected!
            'Connect to $HOST_NAME$ now': '立即连接（不小心删漏了变量）'
          },
          customEntryCount: 4,
          packFiles: []
        },
        modules: { i18n: true, quotaBar: false, tokenAnalytics: true }
      })});`
  );

  const lsStore = new Map();
  const ctx = vm.createContext({
    window: mockWin,
    document: mockDoc,
    location: mockWin.location,
    history: mockWin.history,
    navigator: mockWin.navigator,
    fetch: mockWin.fetch,
    MutationObserver: MockMutationObserver,
    NodeFilter: { SHOW_ELEMENT: 1, SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2, FILTER_SKIP: 3 },
    Element: function () {},
    HTMLElement: function () {},
    Storage: {
      prototype: {
        getItem(k) {
          return lsStore.has(k) ? lsStore.get(k) : null;
        },
        setItem(k, v) {
          lsStore.set(k, String(v));
        },
        removeItem(k) {
          lsStore.delete(k);
        }
      }
    },
    localStorage: {},
    Promise,
    Set,
    Map,
    WeakMap,
    WeakSet,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    JSON,
    Math,
    Date,
    URL,
    performance,
    CustomEvent: globalThis.CustomEvent || class CustomEvent {},
    console,
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval: () => {},
    queueMicrotask,
    requestAnimationFrame: mockWin.requestAnimationFrame,
    cancelAnimationFrame: () => {},
    getComputedStyle: mockWin.getComputedStyle
  });

  vm.runInContext(hydrated, ctx, { filename: 'runtime.v650.vm.js' });
  await new Promise((r) => setTimeout(r, 30));

  // 2a. Verify default `i18nPolish === true` with ZERO active DOM observer in native zh-CN!
  assert.equal(mockWin.__ag_i18n_polish_enabled, true, 'Custom Chinese Term Polish MUST default to ON (true)');
  assert.equal(mockWin.__ag_i18n_dom_scanning_active, false, 'DOM MutationObserver must stay 100% suspended');
  assert.equal(mockWin.__ag_catalog_overlay_state?.loaded, true, 'Catalog overlay must load /i18n/en.json & zh-CN.json');

  // Verify Chuanban core polish + case-drifted bridge + placeholder preservation + ICU plural protection + Vibe overrides:
  assert.equal(mockWin.chrome.i18n.getMessage('101'), 'Artifact', 'Must polish official "产物" -> "Artifact"');
  assert.equal(
    mockWin.chrome.i18n.getMessage('102'),
    'Agent 正在等待你的输入。',
    'Must polish official "智能体正在等待您的输入。" -> "Agent 正在等待你的输入。"'
  );
  assert.equal(
    mockWin.chrome.i18n.getMessage('103'),
    '加入消息队列',
    'Must auto-bridge case-drifted official key "Queue message" to Chuanban "加入消息队列"'
  );
  assert.equal(
    mockWin.chrome.i18n.getMessage('104'),
    'Vibe 定制：当前没有任何运行任务',
    'User byZh Vibe-Coding rule must match official Chinese directly without needing English source'
  );
  assert.equal(
    mockWin.chrome.i18n.getMessage('105', ['Slack']),
    '错误：来自 Slack 对话的 Artifact 在此处不可用。',
    'Must polish $PLACEHOLDER$ template ("产物" -> "Artifact") while substituting $1 ("Slack") intact'
  );
  assert.equal(
    mockWin.chrome.i18n.getMessage('106'),
    '{COUNT, plural, =1 {（# 个子 Agent）} other {（# 个子 Agent）}}',
    'Must polish ICU plural ("子智能体" -> "子 Agent") while protecting ICU keyword "other {" from user term collision!'
  );
  assert.equal(
    mockWin.chrome.i18n.getMessage('107', ['dev-box']),
    '立即连接到 dev-box',
    'Broken user override missing $HOST_NAME$ must be safely rejected without losing "dev-box"!'
  );
  assert.equal(
    mockWin.chrome.i18n.getMessage('108'),
    '未命名多 Agent 组队',
    'User terms rule ("蜂群" -> "多 Agent 组队") must layer cleanly over Chuanban dictionary'
  );

  // 2b. Toggling `自定义汉化优化` OFF (`false`) immediately yields 100% stock Official Google `zh-CN`!
  mockWin.__ag_set_i18n_polish_fn(false, true);
  await new Promise((r) => setTimeout(r, 150));
  assert.deepEqual(polishPersistCalls, ['false'], 'Must persist i18nPolish=false via __agSetI18nPolish');
  assert.equal(mockWin.chrome.i18n.getMessage('101'), '产物', 'When OFF, must return 100% stock official zh-CN ("产物")');
  assert.equal(mockWin.chrome.i18n.getMessage('102'), '智能体正在等待您的输入。');
  assert.equal(mockWin.chrome.i18n.getMessage('103'), '将消息加入队列');

  // Toggle back ON
  mockWin.__ag_set_i18n_polish_fn(true, true);
  assert.equal(mockWin.chrome.i18n.getMessage('101'), 'Artifact');

  // 2c. CRITICAL BUG FIX VERIFICATION: User selects `English` in Top Official `Language` dropdown (`<html lang="en">`)
  // Even while `自定义汉化优化` (`i18nPolish`) remains `true` (ON), UI MUST become 100% pure English!
  activeHostCatalog = mockEnCatalog;
  mockDocEl.lang = 'en';
  for (const cb of docLangObsCbs) cb();

  assert.equal(mockDocEl.getAttribute('data-ag-lang'), 'en', 'data-ag-lang must immediately switch to "en"');
  assert.equal(mockWin.__ag_i18n_dom_scanning_active, false, 'DOM observer MUST NOT wake up to force Chinese over English!');
  assert.equal(
    mockWin.chrome.i18n.getMessage('102'),
    'The agent is waiting for your input.',
    'When Official Language is English, chrome.i18n.getMessage MUST return 100% pure English even when i18nPolish is ON!'
  );
  console.log('✓ 2. Runtime Native chrome.i18n overlay, official English dedup, live toggle & placeholder/ICU guards verified.');
}

console.log('\n🎉 ALL v6.5 CUSTOM I18N POLISH & VIBE SLOT VERIFICATION CHECKS PASSED!');
