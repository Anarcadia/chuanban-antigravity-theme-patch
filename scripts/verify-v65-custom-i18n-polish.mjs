#!/usr/bin/env node
/**
 * v6.5 Custom Chinese Term Polish (`自定义汉化优化`) & 3-Mode Vibe-Coding Custom Slot Torture Suite
 *
 * Covers all 3 user customization modes + all Opus 5.5 High R1 adversarial edge cases (P0-1, P0-2, P1-1..P1-5, P2):
 *  1. Mode A (词库添加): Adding new `byEn`/flat keys, `user/i18n/*.json` drop-in wordpacks, and safe template seeding.
 *  2. Mode B (词库替换): Replacing BOTH Official `zh-CN` AND Chuanban's polished Chinese (`byZh` screen-text matching
 *     with loose punctuation/ellipsis/missing-period tolerance), strict cross-bucket file priority (`override.json > packs`),
 *     context-menu `CM_SCOPED_DICT` polish, and self-owned widget string polish.
 *  3. Mode C (傻瓜式 Vibe Coding 微调):
 *     - Single-pass regex `terms` (`{A:B, B:A}` swap, zero `A->B->C` chaining, non-idempotent `{"任务":"后台任务"}` zero double-apply).
 *     - Bidirectional CJK/ASCII space collapse (`"Agent" -> "智能体"` leaves zero stray spaces: `"智能体正在..."`, `"（# 个子智能体）"`).
 *     - Official source term yielding (`{"智能体": "AI 助手"}` yields Chuanban's `智能体->Agent` rule on both static & dynamic strings).
 *     - Full live DOM TreeWalker hot-reload lifecycle: Add -> Re-inject -> Modify -> Delete 100% live revert on `getMessage`-rendered
 *       DOM nodes, Polish OFF live revert to Official `zh-CN`, and Cohort B `[ EN ]` live revert to English!
 *     - Mid-save JSON syntax error Last-Known-Good (LKG) retention + `parseErrors` diagnostic reporting, `fetch` retry, and ICU `select` guard.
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
// 1. Daemon 4-Layer Slot Loader, LKG JSON Syntax Error Guard & Safe Opener
// ---------------------------------------------------------------------------
{
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-v65-i18n-slot-'));
  try {
    const userDir = path.join(tmpDir, 'user');
    const packsDir = path.join(userDir, 'i18n');
    fs.mkdirSync(packsDir, { recursive: true });

    const overridePath = path.join(userDir, 'i18n.override.json');
    fs.writeFileSync(overridePath, JSON.stringify({ _comment: 'legacy empty template' }, null, 2));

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

    // 1a. Seed Vibe-Coding 3-in-1 template cleanly
    const openRes = daemonSandbox.ensureAndOpenUserCustomI18nFile();
    assert.equal(openRes.ok, true);
    assert.ok(spawnedCmd);
    const seeded = JSON.parse(fs.readFileSync(overridePath, 'utf8'));
    assert.ok(seeded._vibe_prompt.includes('Vibe Coding'));

    // 1b. Cross-bucket layering (`packLayer` vs `overrideLayer` strictly separated!)
    const packFile = path.join(packsDir, '01-pack.json');
    fs.writeFileSync(
      packFile,
      JSON.stringify({
        byEn: { 'Queue message': '词包英文覆盖队列', 'Untitled swarm': '词包未命名蜂群' },
        terms: { 蜂群: '协作群' }
      })
    );
    fs.writeFileSync(
      overridePath,
      '\uFEFF' + // UTF-8 BOM tolerance
        JSON.stringify({
          terms: { 蜂群: '战队' },
          byZh: { 加入消息队列: '个人按船板词替换队列' },
          'New conversation': '开启新篇章'
        })
    );

    const loaded = daemonSandbox.loadStructuredUserI18nSlot();
    assert.equal(loaded.parseErrors.length, 0);
    assert.equal(loaded.packLayer.byEn['Queue message'], '词包英文覆盖队列');
    assert.equal(loaded.overrideLayer.byZh['加入消息队列'], '个人按船板词替换队列');
    assert.equal(loaded.overrideLayer.terms['蜂群'], '战队');

    // 1c. Whitespace in `terms` keys must NEVER be trimmed (`{" Agent ": " AI "}` preserved verbatim!)
    fs.writeFileSync(
      overridePath,
      JSON.stringify({
        terms: { ' Agent ': ' AI ' },
        byZh: { 加入消息队列: '个人按船板词替换队列' }
      })
    );
    const wsLoad = daemonSandbox.loadStructuredUserI18nSlot();
    assert.equal(wsLoad.overrideLayer.terms[' Agent '], ' AI ', 'Leading/trailing spaces in terms keys must be preserved');

    // 1d. Transient 0-byte non-atomic editor truncation (`O_TRUNC` before `write`) -> 1st poll holds LKG, 2nd poll clears!
    fs.writeFileSync(overridePath, '');
    const transientEmpty1 = daemonSandbox.loadStructuredUserI18nSlot();
    assert.equal(
      transientEmpty1.overrideLayer.byZh['加入消息队列'],
      '个人按船板词替换队列',
      'First 0-byte poll during non-atomic editor save must hold Last-Known-Good rules without flicker!'
    );
    const intentionalEmpty2 = daemonSandbox.loadStructuredUserI18nSlot();
    assert.equal(
      intentionalEmpty2.overrideLayer.byZh['加入消息队列'],
      undefined,
      'Second consecutive 0-byte poll must clear LKG when user intentionally emptied the file!'
    );

    // 1e. Mid-edit JSON syntax error -> MUST preserve Last-Known-Good rules & report `parseErrors` (`P1-5`)!
    fs.writeFileSync(overridePath, JSON.stringify({ byZh: { 加入消息队列: '个人按船板词替换队列' } }));
    daemonSandbox.loadStructuredUserI18nSlot();
    fs.writeFileSync(overridePath, '{ "terms": { "蜂群": "改到一半少引号 }');
    const brokenLoad = daemonSandbox.loadStructuredUserI18nSlot();
    assert.equal(brokenLoad.parseErrors.length, 1, 'Must report malformed JSON in parseErrors');
    assert.equal(brokenLoad.parseErrors[0].file, 'i18n.override.json');
    assert.equal(
      brokenLoad.overrideLayer.byZh['加入消息队列'],
      '个人按船板词替换队列',
      'LKG cache MUST keep last valid user rules active while user fixes JSON syntax!'
    );

    // 1f. Oversized >512KB file must surface in `parseErrors` instead of silently disappearing
    const hugePack = path.join(packsDir, '99-huge.json');
    fs.writeFileSync(hugePack, '{"terms":{"a":"' + 'x'.repeat(530 * 1024) + '"}}');
    const hugeLoad = daemonSandbox.loadStructuredUserI18nSlot();
    assert.ok(
      hugeLoad.parseErrors.some((e) => e.file === 'i18n/99-huge.json' && e.message.includes('512KB')),
      'Oversized >512KB dictionary file must be reported in parseErrors'
    );
    fs.unlinkSync(hugePack);

    // 1g. Deleting a wordpack file MUST prune LKG cache and revert immediately
    fs.unlinkSync(packFile);
    fs.writeFileSync(overridePath, JSON.stringify({ terms: {}, byZh: {}, byEn: {} }));
    const clearedLoad = daemonSandbox.loadStructuredUserI18nSlot();
    assert.equal(clearedLoad.parseErrors.length, 0);
    assert.equal(clearedLoad.customEntryCount, 0);
    assert.equal(clearedLoad.packLayer.byEn['Queue message'], undefined);

    // 1h. Verify `R3-P1`: `rebuildBundleIfNeeded` MUST NOT permanently latch `cachedBundleSig = sig` while
    // `transientEmptyCustomI18nFiles.size > 0` (so an intentional 0-byte file clears LKG on the 2nd daemon tick!)
    assert.ok(
      cnDaemon.includes("cachedBundleSig = '__pending_empty_i18n_confirm__';"),
      'R3-P1: rebuildBundleIfNeeded must defer cachedBundleSig latching while transientEmptyCustomI18nFiles.size > 0!'
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  console.log('✓ 1. Daemon 4-layer slot separation, BOM tolerance, LKG JSON syntax error guard & wordpack pruning verified.');
}

// ---------------------------------------------------------------------------
// 2. Real TreeWalker DOM Harness + All 3 User Scenarios & Hot-Reload Lifecycle
// ---------------------------------------------------------------------------
function createRealMockDom(initialLang = 'zh-CN', withOfficialLanguageDropdown = true) {
  const docElAttrs = new Map([['lang', initialLang]]);
  const docLangObsCbs = [];

  function makeNode(tag, textVal = null) {
    if (tag === '#text') {
      return {
        nodeType: 3,
        nodeValue: String(textVal ?? ''),
        parentNode: null,
        parentElement: null,
        isConnected: true
      };
    }
    const attrs = new Map();
    const el = {
      tagName: String(tag).toUpperCase(),
      nodeType: 1,
      style: {},
      children: [],
      parentNode: null,
      parentElement: null,
      isConnected: true,
      classList: { contains: () => false, add: () => {}, remove: () => {} },
      setAttribute(k, v) {
        attrs.set(k, String(v));
      },
      getAttribute(k) {
        return attrs.has(k) ? attrs.get(k) : null;
      },
      removeAttribute(k) {
        attrs.delete(k);
      },
      hasAttribute(k) {
        return attrs.has(k);
      },
      matches(sel) {
        if (!sel) return false;
        const tagLow = el.tagName.toLowerCase();
        if (sel.includes('code') && tagLow === 'code') return true;
        if (sel.includes('[data-markdown-root]') && attrs.has('data-markdown-root')) return true;
        if (sel.includes('[data-ag-no-i18n]') && attrs.has('data-ag-no-i18n')) return true;
        return false;
      },
      closest(sel) {
        let cur = el;
        while (cur) {
          if (cur.matches && cur.matches(sel)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      appendChild(child) {
        child.parentNode = el;
        child.parentElement = el;
        el.children.push(child);
        return child;
      },
      prepend(child) {
        child.parentNode = el;
        child.parentElement = el;
        el.children.unshift(child);
        return child;
      },
      insertBefore(child) {
        return el.prepend(child);
      },
      remove() {
        if (el.parentElement) {
          const idx = el.parentElement.children.indexOf(el);
          if (idx >= 0) el.parentElement.children.splice(idx, 1);
        }
      },
      addEventListener() {},
      querySelector: () => null,
      querySelectorAll: () => []
    };
    return el;
  }

  const mockBody = makeNode('BODY');
  const mockDocEl = makeNode('HTML');
  Object.defineProperty(mockDocEl, 'lang', {
    get: () => docElAttrs.get('lang') || 'en',
    set: (v) => docElAttrs.set('lang', String(v))
  });
  mockDocEl.getAttribute = (k) => (docElAttrs.has(k) ? docElAttrs.get(k) : null);
  mockDocEl.setAttribute = (k, v) => docElAttrs.set(k, String(v));
  mockDocEl.removeAttribute = (k) => docElAttrs.delete(k);
  mockDocEl.hasAttribute = (k) => docElAttrs.has(k);

  function createRealTreeWalker(root, whatToShow, filter) {
    const acceptFn = typeof filter === 'function' ? filter : filter && filter.acceptNode ? filter.acceptNode.bind(filter) : () => 1;
    const flat = [];
    function traverse(node) {
      for (const child of node.children || []) {
        if (child.nodeType === 1) {
          const res = (whatToShow & 1) ? acceptFn(child) : 3;
          if (res === 2) continue; // FILTER_REJECT skips entire subtree!
          if (res === 1) flat.push(child);
          traverse(child);
        } else if (child.nodeType === 3 && (whatToShow & 4)) {
          const res = acceptFn(child);
          if (res === 1) flat.push(child);
        }
      }
    }
    traverse(root);
    let idx = -1;
    return {
      currentNode: root,
      nextNode() {
        idx += 1;
        if (idx < flat.length) {
          this.currentNode = flat[idx];
          return this.currentNode;
        }
        return null;
      }
    };
  }

  const styleMap = new Map();
  const appearanceLangEl = withOfficialLanguageDropdown ? { id: 'appearance-language', nodeType: 1 } : null;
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
    createElement: (tag) => makeNode(tag),
    createTextNode: (txt) => makeNode('#text', txt),
    createTreeWalker: createRealTreeWalker,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    removeEventListener: () => {}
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

  return { mockDoc, mockDocEl, mockBody, makeNode, docLangObsCbs, MockMutationObserver };
}

{
  const mockEnCatalog = {
    '100': { message: 'Send' },
    '101': { message: 'Artifact' },
    '102': { message: 'The agent is waiting for your input.' },
    '103': { message: 'Queue message' }, // Chuanban core has "Queue Message": "加入消息队列"
    '104': { message: 'Nothing is running right now' }, // Official: "当前没有正在运行的内容", Chuanban: "当前没有正在运行的任务"
    '105': {
      message: 'Error: Artifacts from $SURFACE_NAME$ conversations are not available here.',
      placeholders: { SURFACE_NAME: { content: '$1' } }
    },
    '106': { message: '{COUNT, plural, =1 {(# subagent)} other {(# subagents)}}' },
    '107': {
      message: 'Connect to $HOST_NAME$ now',
      placeholders: { HOST_NAME: { content: '$1' } }
    },
    '108': { message: 'Untitled swarm' },
    '109': { message: 'Side Question' }, // Official: "旁路提问", Chuanban: "支线提问"
    '110': { message: '{ROLE, select, agent {Agent reply} other {User reply}}' }
  };

  const mockZhCatalog = {
    '100': { message: '发送' },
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
    '108': { message: '未命名蜂群' },
    '109': { message: '旁路提问' },
    '110': { message: '{ROLE, select, agent {智能体回复} other {用户回复}}' }
  };

  let activeHostCatalog = mockZhCatalog;
  let simulateFetchFailureOnce = true;

  const { mockDoc, mockDocEl, mockBody, makeNode, docLangObsCbs, MockMutationObserver } = createRealMockDom('zh-CN', true);

  const mockWin = {
    __APP_CONFIG__: { productName: 'antigravity', appVersion: '2.43.1' },
    location: { protocol: 'http:', origin: 'http://127.0.0.1:57095', pathname: '/c/test', href: 'http://127.0.0.1:57095/c/test', search: '' },
    history: { pushState() {}, replaceState() {}, state: null },
    navigator: { userAgent: 'Macintosh', platform: 'MacIntel', language: 'zh-CN' },
    fetch: async (url) => {
      if (simulateFetchFailureOnce) {
        simulateFetchFailureOnce = false;
        return { ok: false, status: 503, json: async () => null };
      }
      if (String(url).includes('/i18n/en.json')) return { ok: true, json: async () => mockEnCatalog };
      if (String(url).includes('/i18n/zh-CN.json')) return { ok: true, json: async () => mockZhCatalog };
      return { ok: false, status: 404, json: async () => null };
    },
    chrome: {
      i18n: {
        getUILanguage: () => mockDocEl.lang,
        getMessage: (id, subs) => {
          const entry = activeHostCatalog[id];
          if (!entry) return '';
          let msg = entry.message;
          if (Array.isArray(subs) && subs[0]) msg = msg.replace(/\$[A-Z_]+\$/g, subs[0]);
          return msg;
        }
      }
    },
    __agSetI18nPolish: () => {},
    __agOpenCustomI18n: () => {},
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
  mockWin.document = mockDoc;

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
        getItem: (k) => (lsStore.has(k) ? lsStore.get(k) : null),
        setItem: (k, v) => lsStore.set(k, String(v)),
        removeItem: (k) => lsStore.delete(k)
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

  function injectRuntimeWithSlot(ver, customSlot, polish = true) {
    const script = cnRuntime.replace(
      '})(__AG_BOOT_PAYLOAD__);',
      () =>
        `})(${JSON.stringify({
          version: ver,
          enabled: true,
          preset: 'meadow',
          darkPreset: 'onyx',
          installedLocale: 'zh-CN',
          i18nPolish: polish,
          i18nDict: cnI18n,
          i18nCustomSlot: customSlot,
          modules: { i18n: true, quotaBar: false, tokenAnalytics: true }
        })});`
    );
    vm.runInContext(script, ctx);
  }

  // 2a. First boot hits simulated 503 fetch failure (`P1-3`); must clear promise & recover cleanly on next call!
  injectRuntimeWithSlot('v6.5-boot-1', {
    packLayer: { terms: {}, byZh: {}, byEn: {} },
    overrideLayer: { terms: {}, byZh: {}, byEn: {} },
    customEntryCount: 0
  });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(mockWin.__ag_official_catalogs_promise, null, 'Failed catalog fetch must clear promise for retry');

  // Retry succeeds automatically when getMessage is called — fire 500 concurrent cold-boot getMessage calls
  // while fetch is in flight (`R3-P0` regression guard: synthesizeCatalogMaps MUST run ONCE, NEVER 500+ times!)
  for (let i = 0; i < 500; i++) {
    mockWin.chrome.i18n.getMessage('103');
  }
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(mockWin.__ag_catalog_overlay_state?.loaded, true, 'Retry fetch must load catalogs cleanly');
  assert.equal(
    mockWin.__ag_catalog_overlay_state?.synthesizeCount,
    1,
    'R3-P0: 500 cold-boot getMessage calls during in-flight fetch MUST synthesize catalogs EXACTLY ONCE!'
  );

  // Mount real DOM UI elements rendered directly by React via `chrome.i18n.getMessage` (NOT in `origTextMap`!)
  // plus a `<code>` block that MUST NEVER be touched!
  const btnSend = makeNode('BUTTON');
  const txtSend = makeNode('#text', mockWin.chrome.i18n.getMessage('100')); // "发送"
  btnSend.appendChild(txtSend);
  mockBody.appendChild(btnSend);

  const btnQueue = makeNode('BUTTON');
  const txtQueue = makeNode('#text', mockWin.chrome.i18n.getMessage('103')); // "加入消息队列"
  btnQueue.setAttribute('title', mockWin.chrome.i18n.getMessage('103'));
  btnQueue.setAttribute('aria-label', mockWin.chrome.i18n.getMessage('105', ['Slack']));
  btnQueue.appendChild(txtQueue);
  mockBody.appendChild(btnQueue);

  const divDynErr = makeNode('DIV');
  const txtDynErr = makeNode('#text', mockWin.chrome.i18n.getMessage('105', ['Slack']));
  divDynErr.appendChild(txtDynErr);
  mockBody.appendChild(divDynErr);

  // Ordinary un-emitted body DOM nodes (`T5` & `T6`) on Cohort A: MUST NEVER be mutated!
  const divBodySend = makeNode('DIV');
  const txtBodySend = makeNode('#text', 'Send');
  divBodySend.appendChild(txtBodySend);
  mockBody.appendChild(divBodySend);

  const divBodyArtifact = makeNode('DIV');
  const txtBodyArtifact = makeNode('#text', 'Artifact');
  divBodyArtifact.appendChild(txtBodyArtifact);
  mockBody.appendChild(divBodyArtifact);

  const divIdle = makeNode('DIV');
  const txtIdle = makeNode('#text', mockWin.chrome.i18n.getMessage('104')); // "当前没有正在运行的任务"
  divIdle.appendChild(txtIdle);
  mockBody.appendChild(divIdle);

  const codeBlock = makeNode('CODE');
  const txtCode = makeNode('#text', '加入消息队列');
  codeBlock.appendChild(txtCode);
  mockBody.appendChild(codeBlock);

  assert.equal(txtQueue.nodeValue, '加入消息队列');
  assert.equal(txtIdle.nodeValue, '当前没有正在运行的任务');

  // 2b. Hot-Reload 1: Test P0-1 (byZh matching Chuanban screen text + missing period), P1-1 (override.json > pack byEn),
  // P1-2 ("Agent"->"智能体" zero stray spaces, {A:B,B:A} swap, ICU select branch guard), and non-idempotent `{"任务":"后台任务"}`!
  const slotR1 = {
    packLayer: {
      terms: {},
      byZh: {},
      byEn: {
        'Queue message': '词包英文覆盖（应被个人byZh击败）',
        'Untitled swarm': '词包未命名蜂群'
      }
    },
    overrideLayer: {
      terms: {
        Agent: '智能体',
        任务: '后台任务',
        蜂群: '战队',
        agent: '试图污染ICU分支头但应被拦截'
      },
      byZh: {
        // Matching Chuanban's screen text directly (`P0-1`)!
        加入消息队列: '个人排队发送',
        // Matching Chuanban's term-rule output `"支线提问"` directly!
        支线提问: '小窗追问'
      },
      byEn: {}
    },
    customEntryCount: 7
  };
  injectRuntimeWithSlot('v6.5-reload-1', slotR1, true);
  await new Promise((r) => setTimeout(r, 15));

  // Verify P0-1 + P1-1: override.json `byZh["加入消息队列"]` beats pack `byEn["Queue message"]` in BOTH getMessage AND mounted DOM!
  assert.equal(mockWin.chrome.i18n.getMessage('103'), '个人排队发送');
  assert.equal(txtQueue.nodeValue, '个人排队发送', 'Mounted DOM node must live-update to personal byZh override');
  assert.equal(txtCode.nodeValue, '加入消息队列', '<code> excluded node must remain 100% untouched!');
  assert.equal(mockWin.chrome.i18n.getMessage('109'), '小窗追问', 'byZh must match Chuanban term-derived "支线提问"');
  assert.equal(mockWin.chrome.i18n.getMessage('108'), '词包未命名战队', 'Personal override.json terms must transform pack byEn!');

  // Verify P1-2: "Agent" -> "智能体" collapses CJK-ASCII spaces cleanly!
  assert.equal(
    mockWin.chrome.i18n.getMessage('102'),
    '智能体正在等待你的输入。',
    '"Agent" -> "智能体" must leave ZERO stray space before "正在"'
  );
  assert.equal(
    mockWin.chrome.i18n.getMessage('106'),
    '{COUNT, plural, =1 {（# 个子智能体）} other {（# 个子智能体）}}',
    '"Agent" -> "智能体" must leave ZERO stray space after "个子"'
  );
  assert.equal(
    mockWin.chrome.i18n.getMessage('110'),
    '{ROLE, select, agent {智能体回复} other {用户回复}}',
    'ICU select branch selector "agent {" must NEVER be corrupted by user term "agent"!'
  );

  // Verify non-idempotent `{"任务":"后台任务"}` on mounted DOM node:
  assert.equal(txtIdle.nodeValue, '当前没有正在运行的后台任务');

  // Verify right-click context menu `CM_SCOPED_DICT` ("Quote" -> "引用") respects user custom slot (`P0-1`):
  const cmTranslated = mockWin.__ag_translate_context_menu_items([{ id: 'q', type: 'normal', label: 'Standalone' }]);
  assert.equal(cmTranslated[0].label, '独立对话');

  // 2c. Hot-Reload 2: Re-inject same non-idempotent `{"任务":"后台任务"}` (`P0-2` anti-double-apply test!)
  injectRuntimeWithSlot('v6.5-reload-2', slotR1, true);
  assert.equal(
    txtIdle.nodeValue,
    '当前没有正在运行的后台任务',
    'Non-idempotent terms MUST NEVER double-apply into "后台后台任务" across hot-reloads!'
  );

  // 2d. Hot-Reload 3: Test `{A:B, B:A}` single-pass swap, `T1` homonym collision (`加入消息队列 -> 发送` vs `Send -> 发送`),
  // `T2` dynamic `$SURFACE_NAME$` DOM update, `T3` attribute live update, `P2` `{min}` brace protection & non-official term preservation!
  const slotR3 = {
    packLayer: { terms: {}, byZh: {}, byEn: {} },
    overrideLayer: {
      terms: { 智能体: 'AI 助手', 错误: '警告', 警告: '错误', min: '分钟', 内容: '东西' },
      byZh: {
        // Collides intentionally with `btnSend` ("发送") (`T1`!)
        加入消息队列: '发送',
        // Missing trailing `。` (`P2` loose punctuation tolerance!)
        'AI 助手正在等待你的输入': '无句号容错命中！'
      },
      byEn: {}
    },
    customEntryCount: 7
  };
  injectRuntimeWithSlot('v6.5-reload-3', slotR3, true);
  assert.equal(txtQueue.nodeValue, '发送', 'T1: btnQueue must update to homonym "发送"');
  assert.equal(txtSend.nodeValue, '发送', 'T1: btnSend remains "发送"');
  assert.equal(btnQueue.getAttribute('title'), '发送', 'T3: button title attribute must live-update to "发送"');
  assert.equal(
    txtDynErr.nodeValue,
    '警告：来自 Slack 对话的 Artifact 在此处不可用。',
    'T2: Mounted dynamic $SURFACE_NAME$ DOM node must live-update on terms edit!'
  );
  assert.equal(
    btnQueue.getAttribute('aria-label'),
    '警告：来自 Slack 对话的 Artifact 在此处不可用。',
    'T3: Mounted dynamic aria-label attribute must live-update on terms edit!'
  );
  assert.equal(
    mockWin.__ag_polish_self_ui_str('最低支持 {min}，当前宿主 {cur}'),
    '最低支持 {min}，当前宿主 {cur}',
    'P2: {min} and {cur} template tokens in self-UI strings must be protected from user terms {"min":"分钟"}!'
  );
  assert.equal(
    txtIdle.nodeValue,
    '当前没有正在运行的任务',
    'P2: User term {"内容":"东西"} must NOT degrade Chuanban DICT "当前没有正在运行的任务" back to official MT "当前没有正在运行的东西"!'
  );
  assert.equal(txtBodySend.nodeValue, 'Send', 'T5: Un-emitted <div>Send</div> on Cohort A must remain 100% untouched!');
  assert.equal(txtBodyArtifact.nodeValue, 'Artifact', 'T6: Un-emitted <div>Artifact</div> on Cohort A must remain 100% untouched!');
  assert.equal(
    mockWin.chrome.i18n.getMessage('105', ['Slack']),
    '警告：来自 Slack 对话的 Artifact 在此处不可用。',
    '{错误:警告, 警告:错误} single-pass swap must turn 错误 into 警告 without chaining back to 错误!'
  );
  assert.equal(
    mockWin.chrome.i18n.getMessage('106'),
    '{COUNT, plural, =1 {（# 个子 AI 助手）} other {（# 个子 AI 助手）}}',
    'User defining {"智能体": "AI 助手"} must yield Chuanban 智能体->Agent rule and match directly!'
  );
  assert.equal(
    mockWin.chrome.i18n.getMessage('102'),
    '无句号容错命中！',
    'Loose byZh without trailing period must match sentence ending with "。"'
  );

  // 2e. Hot-Reload 4 (`P0-2` + Opus `T1/T2/T3` CRITICAL DELETE REVERT TEST):
  // User deletes ALL custom rules -> `btnQueue`, `txtDynErr`, and attributes MUST revert 100% live while `btnSend` stays "发送"!
  injectRuntimeWithSlot(
    'v6.5-reload-4-empty',
    {
      packLayer: { terms: {}, byZh: {}, byEn: {} },
      overrideLayer: { terms: {}, byZh: {}, byEn: {} },
      customEntryCount: 0
    },
    true
  );
  assert.equal(
    txtQueue.nodeValue,
    '加入消息队列',
    'T1: Deleting homonym byZh {"加入消息队列":"发送"} MUST revert btnQueue back to "加入消息队列"!'
  );
  assert.equal(
    txtSend.nodeValue,
    '发送',
    'T1: Deleting homonym byZh {"加入消息队列":"发送"} MUST leave real Send button as "发送"!'
  );
  assert.equal(
    txtDynErr.nodeValue,
    '错误：来自 Slack 对话的 Artifact 在此处不可用。',
    'T2: Deleting terms {"错误":"警告"} MUST live-revert dynamic $SURFACE_NAME$ DOM node!'
  );
  assert.equal(
    btnQueue.getAttribute('title'),
    '加入消息队列',
    'T3: Deleting custom rule MUST live-revert button title attribute!'
  );
  assert.equal(
    btnQueue.getAttribute('aria-label'),
    '错误：来自 Slack 对话的 Artifact 在此处不可用。',
    'T3: Deleting custom rule MUST live-revert dynamic aria-label attribute!'
  );
  assert.equal(
    txtIdle.nodeValue,
    '当前没有正在运行的任务',
    'Deleting custom terms rule MUST live-revert mounted DOM node back to Chuanban "当前没有正在运行的任务"!'
  );

  // 2f. Toggle `自定义汉化优化` OFF (`false`) (`P0-2` CRITICAL POLISH-OFF DOM REVERT TEST):
  // Mounted DOM nodes (even those originally rendered by `getMessage`!) MUST immediately revert to Official Google `zh-CN`!
  mockWin.__ag_set_i18n_polish_fn(false, false);
  assert.equal(
    txtQueue.nodeValue,
    '将消息加入队列',
    'Turning polish OFF must live-revert mounted DOM node to stock Official zh-CN "将消息加入队列"!'
  );
  assert.equal(
    txtIdle.nodeValue,
    '当前没有正在运行的内容',
    'Turning polish OFF must live-revert mounted DOM node to stock Official zh-CN "当前没有正在运行的内容"!'
  );
  assert.equal(
    txtDynErr.nodeValue,
    '错误：来自 Slack 对话的产物在此处不可用。',
    'T2: Turning polish OFF must live-revert dynamic $SURFACE_NAME$ DOM node to Official zh-CN!'
  );
  assert.equal(
    btnQueue.getAttribute('title'),
    '将消息加入队列',
    'T3: Turning polish OFF must live-revert button title attribute to Official zh-CN!'
  );
  assert.equal(
    btnQueue.getAttribute('aria-label'),
    '错误：来自 Slack 对话的产物在此处不可用。',
    'T3: Turning polish OFF must live-revert dynamic aria-label attribute to Official zh-CN!'
  );
  assert.equal(txtBodySend.nodeValue, 'Send', 'T5: Un-emitted <div>Send</div> remains untouched on polish OFF!');
  assert.equal(txtBodyArtifact.nodeValue, 'Artifact', 'T6: Un-emitted <div>Artifact</div> remains untouched on polish OFF!');
  assert.equal(mockWin.chrome.i18n.getMessage('101'), '产物');

  // Toggle `自定义汉化优化` back ON (`true`) -> mounted DOM flips back to Chuanban Polished Chinese!
  mockWin.__ag_set_i18n_polish_fn(true, false);
  assert.equal(txtQueue.nodeValue, '加入消息队列');
  assert.equal(txtIdle.nodeValue, '当前没有正在运行的任务');

  // 2g. Official Language switched to `English` (`<html lang="en">`) -> 100% pure English!
  activeHostCatalog = mockEnCatalog;
  mockDocEl.lang = 'en';
  for (const cb of docLangObsCbs) cb();
  assert.equal(mockDocEl.getAttribute('data-ag-lang'), 'en');
  assert.equal(mockWin.chrome.i18n.getMessage('102'), 'The agent is waiting for your input.');

  console.log('✓ 2. Real TreeWalker DOM full hot-reload lifecycle (Add -> Re-inject -> Modify -> Delete -> Polish OFF -> EN) verified.');
}

// ---------------------------------------------------------------------------
// 3. Cohort B (`#appearance-language` absent, `<html lang="en">`) Live `[ EN | 中文 ]` Revert Test
// ---------------------------------------------------------------------------
{
  const mockEnCatalog = {
    '201': { message: 'Queue message' },
    '202': { message: 'Artifact' }
  };
  const mockZhCatalog = {
    '201': { message: '将消息加入队列' },
    '202': { message: '产物' }
  };

  const { mockDoc, mockDocEl, mockBody, makeNode, MockMutationObserver } = createRealMockDom('en', false);
  const mockWin = {
    __APP_CONFIG__: { productName: 'antigravity', appVersion: '2.43.1' },
    location: { protocol: 'http:', origin: 'http://127.0.0.1:57095', pathname: '/c/test', href: 'http://127.0.0.1:57095/c/test', search: '' },
    history: { pushState() {}, replaceState() {}, state: null },
    navigator: { userAgent: 'Macintosh', platform: 'MacIntel', language: 'zh-CN' },
    fetch: async (url) => {
      if (String(url).includes('/i18n/en.json')) return { ok: true, json: async () => mockEnCatalog };
      if (String(url).includes('/i18n/zh-CN.json')) return { ok: true, json: async () => mockZhCatalog };
      return { ok: false, status: 404, json: async () => null };
    },
    chrome: {
      i18n: {
        getUILanguage: () => 'en',
        getMessage: (id) => mockEnCatalog[id]?.message || ''
      }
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
  mockWin.document = mockDoc;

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
        getItem: (k) => (lsStore.has(k) ? lsStore.get(k) : null),
        setItem: (k, v) => lsStore.set(k, String(v)),
        removeItem: (k) => lsStore.delete(k)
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

  const script = cnRuntime.replace(
    '})(__AG_BOOT_PAYLOAD__);',
    () =>
      `})(${JSON.stringify({
        version: 'v6.5-cohort-b',
        enabled: true,
        preset: 'meadow',
        darkPreset: 'onyx',
        installedLocale: 'zh-CN',
        i18nPolish: true,
        i18nDict: cnI18n,
        i18nCustomSlot: {
          packLayer: { terms: {}, byZh: {}, byEn: {} },
          overrideLayer: { terms: {}, byZh: {}, byEn: {} },
          customEntryCount: 0
        },
        modules: { i18n: true, quotaBar: false, tokenAnalytics: true }
      })});`
  );
  vm.runInContext(script, ctx);
  await new Promise((r) => setTimeout(r, 25));

  // React renders a button on Cohort B via wrapped `chrome.i18n.getMessage('201')` -> gets "加入消息队列" directly!
  const btn = makeNode('BUTTON');
  const txt = makeNode('#text', mockWin.chrome.i18n.getMessage('201'));
  btn.appendChild(txt);
  mockBody.appendChild(btn);
  assert.equal(txt.nodeValue, '加入消息队列');

  // Cohort B toggles polish OFF -> becomes Official `zh-CN` "将消息加入队列"!
  mockWin.__ag_set_i18n_polish_fn(false, false);
  assert.equal(txt.nodeValue, '将消息加入队列');

  // Cohort B switches fallback `[ EN | 中文 ]` to `EN` (`P0-2` Cohort B revert test!) -> MUST revert to English "Queue message"!
  mockWin.__ag_set_ui_lang_fn('en', false);
  assert.equal(txt.nodeValue, 'Queue message', 'Cohort B switching to [EN] must revert getMessage-rendered Chinese nodes back to English!');
  assert.equal(mockWin.chrome.i18n.getMessage('201'), 'Queue message');

  // Clean unhook check (`P2`):
  mockWin.__ag_unhook_chrome_i18n();
  const propDesc = Object.getOwnPropertyDescriptor(mockWin.chrome, 'i18n');
  assert.equal(typeof propDesc?.get, 'undefined', 'unhookChromeI18nOverlay must cleanly remove getter/setter closure on window.chrome');

  console.log('✓ 3. Cohort B fallback [ EN | 中文 ] live revert & clean chrome.i18n descriptor teardown verified.');
}

// ---------------------------------------------------------------------------
// 4. Opus R2-1 (`T4b` Un-anchored Homonym Guard) & R2-4 (Cohort A Host Upgrade Latch)
// ---------------------------------------------------------------------------
{
  // 4a. T4b: Boot with `i18nPolish = false`, both `Setup` ("设置") and `Settings` ("设置") emitted before anchor lock.
  // Turning polish ON (`Setup` -> "设置", `Settings` -> "系统设置") must NOT mis-corrupt un-anchored `Setup` into "系统设置"!
  const mockEnHomonym = {
    '501': { message: 'Setup' },
    '502': { message: 'Settings' }
  };
  const mockZhHomonym = {
    '501': { message: '设置' },
    '502': { message: '设置' }
  };
  const { mockDoc, mockDocEl, mockBody, makeNode, MockMutationObserver } = createRealMockDom('zh-CN', true);
  // Simulate Cohort A English user after host upgrade from 2.43.1 -> 2.44.0 BEFORE opening Settings modal (`R2-4`)!
  const {
    mockDoc: upgDoc,
    mockDocEl: upgDocEl,
    MockMutationObserver: UpgObs
  } = createRealMockDom('en', false);

  function buildSandbox(winAppVer, doc, docEl, Obs, enCat, zhCat, lsMap) {
    const win = {
      __APP_CONFIG__: { productName: 'antigravity', appVersion: winAppVer },
      location: { protocol: 'http:', origin: 'http://127.0.0.1:57095', pathname: '/c/test', href: 'http://127.0.0.1:57095/c/test', search: '' },
      history: { pushState() {}, replaceState() {}, state: null },
      navigator: { userAgent: 'Macintosh', platform: 'MacIntel', language: 'zh-CN' },
      fetch: async (url) => {
        if (String(url).includes('/i18n/en.json')) return { ok: true, json: async () => enCat };
        if (String(url).includes('/i18n/zh-CN.json')) return { ok: true, json: async () => zhCat };
        return { ok: false, status: 404, json: async () => null };
      },
      chrome: {
        i18n: {
          getUILanguage: () => docEl.lang,
          getMessage: (id) => (docEl.lang === 'zh-CN' ? zhCat[id]?.message : enCat[id]?.message) || ''
        }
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
      MutationObserver: Obs
    };
    win.window = win;
    win.top = win;
    win.document = doc;
    const c = vm.createContext({
      window: win,
      document: doc,
      location: win.location,
      history: win.history,
      navigator: win.navigator,
      fetch: win.fetch,
      MutationObserver: Obs,
      NodeFilter: { SHOW_ELEMENT: 1, SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2, FILTER_SKIP: 3 },
      Element: function () {},
      HTMLElement: function () {},
      Storage: {
        prototype: {
          getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
          setItem: (k, v) => lsMap.set(k, String(v)),
          removeItem: (k) => lsMap.delete(k)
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
      requestAnimationFrame: win.requestAnimationFrame,
      cancelAnimationFrame: () => {},
      getComputedStyle: win.getComputedStyle
    });
    return { win, c };
  }

  // Run T4b:
  const lsHom = new Map();
  const { win: homWin, c: homCtx } = buildSandbox('2.43.1', mockDoc, mockDocEl, MockMutationObserver, mockEnHomonym, mockZhHomonym, lsHom);
  const bootOffScript = cnRuntime.replace(
    '})(__AG_BOOT_PAYLOAD__);',
    () =>
      `})(${JSON.stringify({
        version: 'v6.5-t4b',
        enabled: true,
        preset: 'meadow',
        darkPreset: 'onyx',
        installedLocale: 'zh-CN',
        i18nPolish: false,
        i18nDict: { Setup: '设置', Settings: '系统设置' },
        i18nCustomSlot: { packLayer: { terms: {}, byZh: {}, byEn: {} }, overrideLayer: { terms: {}, byZh: {}, byEn: {} }, customEntryCount: 0 },
        modules: { i18n: true, quotaBar: false, tokenAnalytics: true }
      })});`
  );
  vm.runInContext(bootOffScript, homCtx);
  await new Promise((r) => setTimeout(r, 25));

  const btnSetup = makeNode('BUTTON');
  const txtSetup = makeNode('#text', homWin.chrome.i18n.getMessage('501')); // "设置" (Setup)
  btnSetup.appendChild(txtSetup);
  mockBody.appendChild(btnSetup);

  const btnSettings = makeNode('BUTTON');
  const txtSettings = makeNode('#text', homWin.chrome.i18n.getMessage('502')); // "设置" (Settings)
  btnSettings.appendChild(txtSettings);
  mockBody.appendChild(btnSettings);

  // Toggle polish ON -> un-anchored homonym "设置" has diverging targets ("设置" vs "系统设置"), so Setup MUST NOT become "系统设置"!
  homWin.__ag_set_i18n_polish_fn(true, false);
  assert.equal(txtSetup.nodeValue, '设置', 'T4b: Un-anchored ambiguous homonym Setup ("设置") must NOT be corrupted into "系统设置"!');
  assert.equal(homWin.chrome.i18n.getMessage('501'), '设置');
  assert.equal(homWin.chrome.i18n.getMessage('502'), '系统设置');

  // Run R2-4: Cohort A English user had `ag-official-lang-ui = "1"` from 2.43.1, then app upgrades to `2.44.0` (`<html lang="en">`, Settings closed):
  const lsUpg = new Map([['ag-official-lang-ui', '1']]);
  const { c: upgCtx } = buildSandbox('2.44.0', upgDoc, upgDocEl, UpgObs, mockEnHomonym, mockZhHomonym, lsUpg);
  const upgScript = cnRuntime.replace(
    '})(__AG_BOOT_PAYLOAD__);',
    () =>
      `})(${JSON.stringify({
        version: 'v6.5-r2-4',
        enabled: true,
        preset: 'meadow',
        darkPreset: 'onyx',
        installedLocale: 'zh-CN',
        i18nPolish: true,
        i18nDict: { Setup: '设置', Settings: '系统设置' },
        i18nCustomSlot: { packLayer: { terms: {}, byZh: {}, byEn: {} }, overrideLayer: { terms: {}, byZh: {}, byEn: {} }, customEntryCount: 0 },
        modules: { i18n: true, quotaBar: false, tokenAnalytics: true }
      })});`
  );
  vm.runInContext(upgScript, upgCtx);
  assert.equal(
    upgDocEl.getAttribute('data-ag-lang'),
    'en',
    'R2-4: Cohort A English user MUST stay in English across host app version upgrades (2.43.1 -> 2.44.0) before opening Settings!'
  );

  console.log('✓ 4. Opus T4b un-anchored homonym guard & R2-4 version-independent Cohort A English latch verified.');
}

console.log('\n🎉 ALL v6.5 3-MODE CUSTOM I18N & OPUS ADVERSARIAL EDGE-CASE CHECKS PASSED!');
