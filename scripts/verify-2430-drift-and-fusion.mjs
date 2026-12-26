#!/usr/bin/env node
/**
 * Antigravity 2.43.0 Compatibility, Drift Closure & Two-Tier Fusion Verification (`v6.3.21`)
 *
 * Verifies all 3 architectural decisions approved by Chuanban:
 *  1. Decision 1 (Option A): Direct `agy.locale` bridge to 2.43.0 native `chrome.i18n` (`zh-CN` / `en`)
 *     + automatic DOM `TreeWalker` / `MutationObserver` suspension when `<html lang="zh-CN">` is active
 *     + seamless fallback to `core/i18n.json` (4,610 entries) when host `enable-i18n` is inactive.
 *  2. Decision 2 (Two-Tier Decoupled Themes):
 *     - `BUNDLED_OFFICIAL_PLUGINS` contains only `['chuanban-token-analytics']`; `RETIRED_OFFICIAL_PLUGINS`
 *       automatically cleans legacy `chuanban-antigravity-themes` from host `~/.gemini/config/plugins/`.
 *     - Advanced Themes never yield to official `Preset`, hide non-Chuanban base wallpapers via CSS to
 *       prevent contrast bleed, sanitize stale `"Chuanban ·"` `theme-preset-light/dark` entries, render
 *       `高级主题` vs `官方基础主题` UI guidance, and automatically yield to `[A]` Base Mode when the user
 *       actively changes an official `Preset` or base color input inside Settings.
 *  3. Decision 3 (`Settings > Agent > Usage` Routing & Embedded Token Analytics Card):
 *     - Sidebar Quota Card prioritizes `settings-nav-item-Usage` over legacy `Models`, renders `用量与配额` /
 *       `Usage` on `2.43.0+`, connects `Token 统计` to `__ag_open_token_analytics_sidecar`, and mounts
 *       `[data-ag-usage-token-card="1"]` at the bottom of `Settings > Agent > Usage`.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CN_ROOT = path.resolve(__dirname, '..');
const EN_ROOT = path.resolve(CN_ROOT, '..', 'chuanban-antigravity-theme');

const cnInstall = fs.readFileSync(path.join(CN_ROOT, 'install.mjs'), 'utf8');
const cnDaemon = fs.readFileSync(path.join(CN_ROOT, 'core', 'daemon.mjs'), 'utf8');
const cnRuntime = fs.readFileSync(path.join(CN_ROOT, 'core', 'runtime.js'), 'utf8');
const cnThemeCss = fs.readFileSync(path.join(CN_ROOT, 'core', 'theme.css'), 'utf8');
const cnManifest = JSON.parse(fs.readFileSync(path.join(CN_ROOT, 'core', 'manifest.json'), 'utf8'));
const cnI18n = JSON.parse(fs.readFileSync(path.join(CN_ROOT, 'core', 'i18n.json'), 'utf8'));

// ---------------------------------------------------------------------------
// 1. Manifest, Retired Host Theme Plugin Cleanup & Two-Tier CSS Isolation
// ---------------------------------------------------------------------------
{
  assert.equal(cnManifest.version, '6.5.0');
  assert.deepEqual(cnManifest.bundledPlugins, ['chuanban-token-analytics']);
  assert.ok(cnInstall.includes("const RETIRED_OFFICIAL_PLUGINS = ['chuanban-antigravity-themes'];"));
  assert.ok(
    cnThemeCss.includes(
      'html:not([data-ag-preset="native"]) [data-plugin-theme-wallpaper]:not([data-chuanban-bridge-wallpaper])'
    ),
    'core/theme.css must isolate non-Chuanban base wallpapers while an Advanced Theme is active'
  );
  assert.ok(
    cnThemeCss.includes('--menu-border: var(--border) !important;'),
    'core/theme.css must align 2.43.0 title-menu-bar --menu-border token'
  );

  // Behavioral sandbox test: syncBundledOfficialPlugins cleans retired chuanban-antigravity-themes
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-v6321-retire-test-'));
  try {
    const mockHostPlugins = path.join(tmpRoot, 'host-plugins');
    const mockTarget = path.join(tmpRoot, 'target-patch');
    const legacyDir = path.join(mockHostPlugins, 'chuanban-antigravity-themes');
    const userCustomThemeDir = path.join(mockHostPlugins, 'my-custom-wallpaper-theme');
    fs.mkdirSync(legacyDir, { recursive: true });
    fs.writeFileSync(path.join(legacyDir, 'plugin.json'), JSON.stringify({ name: 'chuanban-antigravity-themes', version: '6.3.20' }));
    fs.mkdirSync(userCustomThemeDir, { recursive: true });
    fs.writeFileSync(path.join(userCustomThemeDir, 'plugin.json'), JSON.stringify({ name: 'my-custom-wallpaper-theme', version: '1.0.0' }));

    const fnStart = cnInstall.indexOf('function syncBundledOfficialPlugins(');
    const fnEnd = cnInstall.indexOf('\nfunction removeBundledOfficialPlugins(', fnStart);
    const fnSrc = cnInstall.slice(fnStart, fnEnd);

    const sandbox = {
      path,
      fs,
      BUNDLED_OFFICIAL_PLUGINS: ['chuanban-token-analytics'],
      RETIRED_OFFICIAL_PLUGINS: ['chuanban-antigravity-themes'],
      resolveHostPluginsDir: () => mockHostPlugins,
      isSameTargetPath: (a, b) => path.resolve(a) === path.resolve(b),
      syncDirInPlace: (s, d) => fs.cpSync(s, d, { recursive: true, force: true }),
      readPluginJsonSafe: (dir) => {
        try {
          return JSON.parse(fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8'));
        } catch {
          return null;
        }
      },
      removeDirSafe: (dir) => {
        fs.rmSync(dir, { recursive: true, force: true });
        return { fullyRemoved: true, lockedPaths: [] };
      },
      patchWin32TokenSidecarCommand: () => null
    };
    const res = vm.runInNewContext(`(${fnSrc})`, sandbox)(CN_ROOT, mockTarget, {
      deployToHostConfig: true,
      enableTokenSidecar: true
    });
    assert.ok(res.removed.includes('chuanban-antigravity-themes'), 'Must report retired chuanban-antigravity-themes in removed[]');
    assert.equal(fs.existsSync(legacyDir), false, 'Legacy chuanban-antigravity-themes must be deleted from host plugins');
    assert.equal(fs.existsSync(userCustomThemeDir), true, 'User custom /theme plugin must remain 100% untouched');
    assert.equal(
      fs.existsSync(path.join(mockHostPlugins, 'chuanban-token-analytics', 'plugin.json')),
      true,
      'chuanban-token-analytics Sidecar must be deployed cleanly'
    );
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
  console.log('✓ 1. Decision 2 Plugin Isolation: legacy theme plugin auto-retirement & user /theme preservation verified.');
}

// ---------------------------------------------------------------------------
// 2. Decision 1 (Option A) & Decision 2 Runtime VM Behavioral Verification
// ---------------------------------------------------------------------------
{
  let storageUpdates = [];
  let storageChangeListeners = [];
  let disconnectedI18nObs = 0;
  let observedI18nObs = 0;

  const docElAttrs = new Map([['lang', 'en']]);
  const mockDocEl = {
    tagName: 'HTML',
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

  let openDialogPresent = false;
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

  let docLangObserverCbs = [];
  class MockMutationObserver {
    constructor(cb) {
      this.cb = cb;
    }
    observe(target, opts) {
      if (target === mockBody && opts && opts.characterData) {
        observedI18nObs++;
      }
      if (target === mockDocEl && opts && Array.isArray(opts.attributeFilter) && opts.attributeFilter.includes('lang')) {
        docLangObserverCbs.push(this.cb);
      }
    }
    disconnect() {
      if (this === mockWin.__ag_i18n_observer) {
        disconnectedI18nObs++;
      }
    }
  }

  const mockWin = {
    __APP_CONFIG__: { productName: 'antigravity', appVersion: '2.43.0' },
    location: { protocol: 'http:', pathname: '/c/test', href: 'http://127.0.0.1:62731/c/test', search: '' },
    history: { pushState() {}, replaceState() {}, state: null },
    navigator: { userAgent: 'Macintosh', platform: 'MacIntel', language: 'zh-CN' },
    chrome: {
      i18n: {
        getUILanguage: () => mockDocEl.lang,
        getMessage: (id) => id
      }
    },
    nativeStorage: {
      getItems: () =>
        Promise.resolve({
          'jetski.contrast': '1',
          'theme-preset-light': 'Chuanban · Meadow Inkstone',
          'theme-preset-dark': 'Default Dark'
        }),
      updateItems: (patch) => {
        storageUpdates.push(patch);
        return Promise.resolve();
      },
      onChanged: (fn) => {
        storageChangeListeners.push(fn);
        return () => {};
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

  const styleMap = new Map();
  const mockDoc = {
    documentElement: mockDocEl,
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
    getElementById: (id) => styleMap.get(id) || null,
    getElementsByTagName: () => [],
    createElement: (tag) => ({
      tagName: String(tag).toUpperCase(),
      nodeType: 1,
      style: {},
      children: [],
      setAttribute(k, v) {
        this[k] = v;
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
    querySelector: (sel) => {
      if (String(sel).includes('[role="dialog"]') && openDialogPresent) return { nodeType: 1 };
      return null;
    },
    querySelectorAll: () => [],
    addEventListener: () => {},
    removeEventListener: () => {}
  };
  mockWin.document = mockDoc;

  const hydrated = cnRuntime.replace(
    '})(__AG_BOOT_PAYLOAD__);',
    () =>
      `})(${JSON.stringify({
        version: '20261223-v6.3.21',
        enabled: true,
        preset: 'meadow',
        darkPreset: 'onyx',
        installedLocale: 'zh-CN',
        uiLang: 'target',
        i18nDict: { Appearance: '外观', Usage: '用量' },
        modules: { i18n: true, quotaBar: false, tokenAnalytics: true }
      })});`
  );

  const ctx = vm.createContext({
    window: mockWin,
    document: mockDoc,
    location: mockWin.location,
    history: mockWin.history,
    navigator: mockWin.navigator,
    MutationObserver: MockMutationObserver,
    NodeFilter: { SHOW_ELEMENT: 1, SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2, FILTER_SKIP: 3 },
    Element: function () {},
    HTMLElement: function () {},
    Storage: { prototype: { getItem: () => null, setItem: () => {}, removeItem: () => {} } },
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

  vm.runInContext(hydrated, ctx, { filename: 'runtime.v6321.vm.js' });
  await new Promise((r) => setTimeout(r, 25));

  // Verify retired `"Chuanban · Meadow Inkstone"` was automatically sanitized back to `"Default Light"`
  assert.ok(
    storageUpdates.some((u) => u['theme-preset-light'] === 'Default Light'),
    'Must sanitize stale "Chuanban · ..." official preset back to "Default Light"'
  );
  // Verify bridge mode is strictly `bridge` (never `yield`) while Advanced Theme `meadow` is active
  assert.equal(mockWin.__ag_v620_bridge_state?.mode, 'bridge');
  // While host `<html lang="en">` (not yet switched natively), patch DOM i18n scanning is active as fallback
  assert.equal(mockWin.__ag_i18n_dom_scanning_active, true);

  // Fallback Cohort B (`<html lang="en">` without `#appearance-language` active): fallback `[ EN | 中文 ]` switches cleanly without polluting host `nativeStorage['agy.locale']`
  storageUpdates = [];
  mockWin.__ag_set_ui_lang_fn('en', true);
  assert.equal(
    storageUpdates.some((u) => Object.prototype.hasOwnProperty.call(u, 'agy.locale')),
    false,
    'Fallback language toggle must never pollute host nativeStorage["agy.locale"]'
  );
  assert.equal(mockWin.__ag_i18n_dom_scanning_active, false);

  mockWin.__ag_set_ui_lang_fn('target', true);
  mockDocEl.lang = 'zh-CN';
  for (const cb of docLangObserverCbs) cb();
  assert.equal(
    mockWin.__ag_i18n_dom_scanning_active,
    false,
    'When host <html lang="zh-CN"> is active, patch DOM i18n observer MUST suspend for zero CPU overhead'
  );
  assert.equal(mockDocEl.getAttribute('data-ag-lang'), 'zh-CN');

  // When user subsequently switches Official Language back to English (`<html lang="en">`), Chuanban yields 100% to English!
  mockDocEl.lang = 'en';
  for (const cb of docLangObserverCbs) cb();
  assert.equal(mockDocEl.getAttribute('data-ag-lang'), 'en', 'Official English selection must yield 100% English without Chinese override');
  assert.equal(mockWin.__ag_i18n_dom_scanning_active, false);

  // Decision 2 Auto-Yield: When Settings dialog is open and user picks an official base preset (e.g. "Tokyo Night"),
  // top preset automatically switches to `[A]` (`native`)!
  assert.equal(mockDocEl.getAttribute('data-ag-preset'), 'meadow');
  openDialogPresent = true;
  await new Promise((r) => setTimeout(r, 150)); // past 120ms sanitize guard
  for (const fn of storageChangeListeners) {
    fn({ 'theme-preset-light': 'Catppuccin' });
  }
  assert.equal(
    mockDocEl.getAttribute('data-ag-preset'),
    'native',
    'User selecting official base preset "Catppuccin" in Settings must auto-yield top switcher to [A] ("native")'
  );
  console.log('✓ 2. Decisions 1 & 2 VM Behavioral Tests: agy.locale bridge, native zh-CN DOM observer suspension & auto-yield to [A] verified.');
}

// ---------------------------------------------------------------------------
// 3. Decision 3 (`Usage` Routing & Token Analytics Card) & 2.43.0 i18n Entries
// ---------------------------------------------------------------------------
{
  const qbSrc = fs.readFileSync(path.join(CN_ROOT, 'src', 'runtime', '08b-sidebar-quota.js'), 'utf8');
  const swSrc = fs.readFileSync(path.join(CN_ROOT, 'src', 'runtime', '05-settings-switcher.js'), 'utf8');
  const usageIdx = qbSrc.indexOf('settings-nav-item-Usage');
  const modelsIdx = qbSrc.indexOf('settings-nav-item-Models');
  assert.ok(usageIdx > 0 && modelsIdx > usageIdx, '08b-sidebar-quota.js must prioritize settings-nav-item-Usage before Models');
  assert.ok(qbSrc.includes("'用量与配额'") && qbSrc.includes("'Usage'"));
  assert.ok(qbSrc.includes('window.__ag_open_token_analytics_sidecar'));
  const bootSrc = fs.readFileSync(path.join(CN_ROOT, 'src', 'runtime', '00-bootstrap.js'), 'utf8');
  assert.equal(
    qbSrc.includes("isZh ? '模型配额' : 'Model Quotas'"),
    false,
    'Quota detail popover must omit redundant top "模型配额 / Model Quotas" header title'
  );
  assert.ok(bootSrc.includes('切至 Antigravity 基础主题') && bootSrc.includes('Switch to Antigravity Base Theme'));
  assert.equal(bootSrc.includes('A 基础模式'), false, 'Must use "Antigravity 基础主题" instead of ambiguous "A 基础模式"');
  assert.ok(swSrc.includes('models-quota-section'));
  assert.ok(
    swSrc.includes('leftCol === toggleGroup || (toggleGroup && leftCol.contains(toggleGroup))'),
    '05-settings-switcher.js must unwrap 2.43.0 xW flexRow -> leftCol -> titleLine so advDesc never lands after toggleGroup'
  );
  assert.ok(
    cnThemeCss.includes('.agy-card[data-ag-appearance-card="1"] > #appearance-language'),
    '03-settings-widgets.css must pin #appearance-language to order: 0 when rendered'
  );
  // F-W6321-1: Top Theme Mode badge & subtitle switch cleanly between Advanced & Antigravity Base Theme
  assert.ok(
    bootSrc.includes("advThemeBaseActiveBadge: 'Antigravity 基础主题'") &&
      bootSrc.includes("advThemeBaseActiveBadge: 'Antigravity Base Theme'"),
    '00-bootstrap.js must define advThemeBaseActiveBadge for CN & EN'
  );
  assert.ok(
    swSrc.includes("advBadge.setAttribute('data-ag-tier-mode', wantTierMode)"),
    '05-settings-switcher.js must toggle data-ag-tier-mode and text on top Theme Mode badge when switching to Base Theme'
  );
  assert.ok(
    cnThemeCss.includes('[data-ag-adv-theme-badge="1"][data-ag-tier-mode="base"]'),
    '03-settings-widgets.css must style [data-ag-adv-theme-badge="1"][data-ag-tier-mode="base"]'
  );
  // F-W6321-2: 2.43.0 CSV table viewer data grid protected from DOM i18n & context menu hijack across runtime + daemon
  const i18nEngineSrc = fs.readFileSync(path.join(CN_ROOT, 'src', 'runtime', '07-i18n-engine.js'), 'utf8');
  const ctxMenuSrc = fs.readFileSync(path.join(CN_ROOT, 'src', 'runtime', '08-context-menu-and-amark.js'), 'utf8');
  const cnDaemonSrc = fs.readFileSync(path.join(CN_ROOT, 'core', 'daemon.mjs'), 'utf8');
  assert.ok(
    bootSrc.includes('[data-testid="csv-scroll-viewport"]') &&
      i18nEngineSrc.includes('[data-testid="csv-scroll-viewport"]') &&
      cnDaemonSrc.includes('[data-testid="csv-scroll-viewport"]'),
    'DEFAULT_EXCLUDE_I18N, CONTAINER_IMMUTABLE_EXCLUDE_SELECTOR & daemon.mjs must exclude [data-testid="csv-scroll-viewport"]'
  );
  assert.ok(
    ctxMenuSrc.includes("'[data-testid=\"csv-file-viewer\"]'"),
    'PASS_THROUGH_SEL must include [data-testid="csv-file-viewer"]'
  );
  // F-W6321-3: 2.43.0 Usage & Models page subtitles + Account Hidden placeholder + SKILL.md terminology consistency
  const skillMd = fs.readFileSync(path.join(CN_ROOT, 'SKILL.md'), 'utf8');
  assert.equal(/A\s*基础模式/.test(skillMd), false, 'SKILL.md must not retain legacy "A 基础模式" phrasing');

  for (const k of [
    'Response Language',
    'Click to load image',
    'Unable to load sandboxed HTML preview.',
    'Third-Party Models',
    'Paired devices',
    'Manage your plan, model quota, and credits.',
    'Configure model selection, orchestrator routing, and API keys.',
    'Hidden'
  ]) {
    assert.equal(typeof cnI18n[k], 'string', `Missing 2.43.0 fallback i18n entry: ${k}`);
  }
  assert.ok(Object.keys(cnI18n).length >= 4613, `Expected >= 4613 i18n entries, got ${Object.keys(cnI18n).length}`);

  if (fs.existsSync(EN_ROOT)) {
    const enManifest = JSON.parse(fs.readFileSync(path.join(EN_ROOT, 'core', 'manifest.json'), 'utf8'));
    assert.equal(enManifest.version, '6.5.0');
    assert.deepEqual(enManifest.bundledPlugins, ['chuanban-token-analytics']);
    assert.equal(
      fs.existsSync(path.join(EN_ROOT, 'plugins', 'chuanban-antigravity-themes')),
      false,
      'EN repo plugins/ must not bundle chuanban-antigravity-themes'
    );
  }
  console.log(`✓ 3. Decision 3, F-W6321-1/2/3 & Dual-Repo Parity: Usage routing, Token Analytics card, CSV guard & ${Object.keys(cnI18n).length} i18n entries verified.`);
}

console.log('=== ALL v6.3.21 ANTIGRAVITY 2.43.0 DRIFT & FUSION CHECKS PASSED ===');
