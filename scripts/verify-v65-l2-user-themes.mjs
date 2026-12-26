#!/usr/bin/env node
/**
 * v6.5 L2 Extended & Third-Party Sub-Themes (`user/themes/*.json[c]` + `<id>.css`) Torture Suite
 *
 * Verifies:
 *  1. Daemon `user/themes/` JSONC parser (line/block comments, URLs inside strings, trailing commas),
 *     3-seed -> 18-seed mathematical auto-derivation, `_template.jsonc` seeding & underscore skip,
 *     companion `<id>.css` loading, SVG/raster wallpaper confinement (rejecting `<script>` SVG & `../` escape),
 *     CSS-token injection rejection, reserved built-in ID protection, LKG syntax error cache,
 *     0-byte 2-tick empty file confirmation, and dynamic `normalizeLightPresetValue` / `normalizeDarkPresetValue`.
 *  2. Browser runtime L2 bridge:
 *     - Full 18-seed + composer (`--ag-composer-*`, `--ag-seal-*`) + quota card (`--ag-qb-*`) auto-derivation;
 *     - `data-ag-prose="native-sans"` vs `"editorial-serif"` typography hint;
 *     - Companion `#ag-user-theme-scoped-css` zero-residual lifecycle (mounts ONLY for active theme,
 *       unmounts immediately on switching to another preset or `[A]` `native` or `enabled: false`);
 *     - Sidecar `ag-sidecar-theme-request` handshake broadcasting custom theme identity & tokens;
 *     - Appearance Settings `[data-ag-ext-themes-row="1"]` unlocking built-in `素绢浅雾` / `敦煌古壁` + custom
 *       light/dark sub-themes while cleanly extinguishing all 7 top-bar pills when an extended theme is active.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CN_ROOT = path.resolve(__dirname, '..');

const cnDaemon = fs.readFileSync(path.join(CN_ROOT, 'core', 'daemon.mjs'), 'utf8');
const cnRuntime = fs.readFileSync(path.join(CN_ROOT, 'core', 'runtime.js'), 'utf8');

// ---------------------------------------------------------------------------
// 1. Daemon L2 `user/themes/` Loader, JSONC, Auto-Derivation & Sandbox Checks
// ---------------------------------------------------------------------------
let loadedUserThemesSlotForRuntime = null;
{
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-v65-user-themes-'));
  try {
    const userDir = path.join(tmpDir, 'user');
    const themesDir = path.join(userDir, 'themes');
    fs.mkdirSync(userDir, { recursive: true });

    const s1 = cnDaemon.indexOf('const MAX_USER_THEMES =');
    const e1 = cnDaemon.indexOf('\nfunction broadcastPresetToTargets(', s1);
    assert.ok(s1 > 0 && e1 > s1, 'Could not locate user/themes loader block in core/daemon.mjs');
    const loaderCode = cnDaemon.slice(s1, e1);

    const s2 = cnDaemon.indexOf('function ensureAndOpenUserThemesDir(');
    const e2 = cnDaemon.indexOf('\nfunction ensureAndOpenUserCustomI18nFile(', s2);
    assert.ok(s2 > 0 && e2 > s2, 'Could not locate ensureAndOpenUserThemesDir in core/daemon.mjs');
    const openerCode = cnDaemon.slice(s2, e2);

    let spawnedOpen = null;
    const sandbox = {
      fs,
      path,
      crypto,
      process: { platform: 'darwin', pid: 88888, env: {} },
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
      spawn: (cmd, args) => {
        spawnedOpen = { cmd, args };
        return { once: () => {}, unref: () => {} };
      }
    };
    vm.createContext(sandbox);
    vm.runInContext(`${loaderCode}\n${openerCode}`, sandbox);

    // 1a. Seed `_template.jsonc` & verify underscore files are ignored by active loader
    const openRes = sandbox.ensureAndOpenUserThemesDir();
    assert.equal(openRes.ok, true);
    assert.ok(spawnedOpen);
    const tplPath = path.join(themesDir, '_template.jsonc');
    assert.ok(fs.existsSync(tplPath), '_template.jsonc must be seeded automatically');
    const emptySlot = sandbox.loadUserThemesSlot();
    assert.equal(emptySlot.count, 0, '_template.jsonc must NOT pollute active theme list');
    assert.equal(emptySlot.parseErrors.length, 0);

    // 1b. Minimal 3-seed JSONC (with comments, URL in string, trailing commas) + companion `.css` + valid SVG wallpaper
    const validSvgPath = path.join(themesDir, 'assets', 'grid.svg');
    fs.writeFileSync(
      validSvgPath,
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#f5f5f5"/></svg>'
    );

    const quietJsoncPath = path.join(themesDir, 'quiet-light.jsonc');
    const quietCssPath = path.join(themesDir, 'quiet-light.css');
    fs.writeFileSync(
      quietJsoncPath,
      `// Quiet Light community theme — https://github.com/GuyunLuke/antigravity-quiet-light-theme
      {
        /* Core metadata */
        "id": "quiet-light",
        "label": "Quiet Light (https://example.com // keep url)",
        "mode": "light",
        "seeds": {
          "background": "#F5F5F5",
          "foreground": "#333333",
          "primary": "#4B69C6",
        },
        "wallpapers": {
          "chat": { "src": "assets/grid.svg", "opacity": 0.5, },
        },
        "x_chuanban": {
          "zhLabel": "静谧浅色",
          "enLabel": "Quiet Light",
          "typography": { "proseMode": "sans" },
        },
      }`
    );
    fs.writeFileSync(
      quietCssPath,
      '/* url(https://comment-kept.example/ok) */\n@import url("https://evil.example/leak.css");\n.quiet-light-marker { --quiet-test: 1; background: url(https://evil.example/pixel.png); --ok-icon: url("data:image/svg+xml;utf8,<svg/>"); }'
    );

    // Dark custom theme + companion `.css`
    const nordPath = path.join(themesDir, 'nord-night.json');
    const nordCssPath = path.join(themesDir, 'nord-night.css');
    fs.writeFileSync(
      nordPath,
      JSON.stringify({
        id: 'nord-night',
        label: 'Nord Night',
        mode: 'dark',
        seeds: {
          background: '#2E3440',
          foreground: '#ECEFF4',
          primary: '#88C0D0',
          // Malicious CSS injection attempt in optional seed MUST be rejected & auto-derived safely!
          border: '#ECEFF422; } body { display: none'
        },
        x_chuanban: {
          zhLabel: '北欧夜色',
          enLabel: 'Nord Night'
        }
      })
    );
    fs.writeFileSync(nordCssPath, '.nord-night-marker { --nord-test: 1; }');

    const slot1 = sandbox.loadUserThemesSlot();
    assert.equal(slot1.parseErrors.length, 0);
    assert.equal(slot1.count, 2);

    const ql = slot1.themes.find((t) => t.id === 'quiet-light');
    const nn = slot1.themes.find((t) => t.id === 'nord-night');
    assert.ok(ql && nn);
    assert.ok(ql.label.includes('https://example.com // keep url'), 'JSONC stripper must never corrupt // inside strings!');
    assert.equal(ql.seeds.primaryForeground, '#FFFFFF', 'Dark blue primary must auto-pick white primaryForeground');
    assert.match(ql.seeds.sidebar, /^#[0-9A-F]{6}$/, 'Missing sidebar seed must be mathematically auto-derived');
    assert.match(ql.seeds.card, /^#[0-9A-F]{6}$/, 'Missing card seed must be mathematically auto-derived');
    assert.equal(ql.x_chuanban.typography.proseMode, 'native-sans', '"sans" proseMode must normalize to "native-sans"');
    assert.ok(ql.scopedCss.includes('--quiet-test: 1'), 'Companion quiet-light.css must attach to theme.scopedCss');
    assert.ok(ql.wallpapers?.chat?.src && slot1.wallpaperDataUris[ql.wallpapers.chat.src]?.startsWith('data:image/svg+xml;base64,'));
    assert.ok(!nn.seeds.border.includes('display: none'), 'CSS injection in color seed must be rejected and replaced by safe derived border!');

    // Dynamic preset normalizers recognize both custom themes!
    assert.equal(sandbox.normalizeLightPresetValue('Quiet-Light'), 'quiet-light');
    assert.equal(sandbox.normalizeDarkPresetValue('NORD-NIGHT'), 'nord-night');
    assert.equal(sandbox.isValidDarkPresetName('nord-night'), true);
    assert.equal(sandbox.normalizeLightPresetValue('素绢浅雾'), 'claude-desktop-purewhite');
    assert.equal(sandbox.normalizeLightPresetValue('敦煌古壁'), 'vintage-deep');

    loadedUserThemesSlotForRuntime = JSON.parse(JSON.stringify(slot1));

    // 1c. Security & validation guards: reserved alias (`deep-slate` / `constructor`), `<script>` SVG, `../` path escape, `/*` shadow injection & remote CSS exfiltration strip (`Opus D1/D3/D6`)
    assert.ok(!ql.scopedCss.includes('@import'), 'Opus D3: @import must be stripped from companion CSS');
    assert.ok(!ql.scopedCss.includes('https://evil.example/pixel.png'), 'Opus D3: remote url() must be stripped from companion CSS');
    assert.ok(ql.scopedCss.includes('data:image/svg+xml'), 'Opus D3: inline data:image/ url() must be preserved in companion CSS');

    const badReserved = path.join(themesDir, 'bad-reserved.json');
    fs.writeFileSync(
      badReserved,
      JSON.stringify({
        id: 'deep-slate',
        mode: 'dark',
        seeds: { background: '#111111', foreground: '#EEEEEE', primary: '#336699' }
      })
    );
    const badProto = path.join(themesDir, 'bad-proto.json');
    fs.writeFileSync(
      badProto,
      JSON.stringify({
        id: 'constructor',
        mode: 'light',
        seeds: { background: '#FFFFFF', foreground: '#111111', primary: '#336699' }
      })
    );
    const evilSvg = path.join(themesDir, 'assets', 'evil.svg');
    fs.writeFileSync(evilSvg, '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const outsidePng = path.join(userDir, 'outside.png');
    fs.writeFileSync(outsidePng, 'fake');
    const secTest = path.join(themesDir, 'sec-test.json');
    fs.writeFileSync(
      secTest,
      JSON.stringify({
        id: 'sec-test',
        mode: 'light',
        seeds: { background: '#FFFFFF', foreground: '#111111', primary: '#225588' },
        x_chuanban: {
          composer: { sealFocusShadow: '0 0 2px red /* unclosed comment injection' }
        },
        wallpapers: {
          chat: { src: 'assets/evil.svg' },
          home: { src: '../outside.png' }
        }
      })
    );
    const secSlot = sandbox.loadUserThemesSlot();
    assert.ok(secSlot.parseErrors.some((e) => e.file === 'themes/bad-reserved.json' && e.message.includes('reserved')), 'Opus D1: alias deep-slate must be reserved');
    assert.ok(secSlot.parseErrors.some((e) => e.file === 'themes/bad-proto.json' && e.message.includes('reserved')), 'Opus D1: prototype key constructor must be reserved');
    assert.ok(secSlot.parseErrors.some((e) => e.message.includes('unsafe or malformed SVG')));
    assert.ok(secSlot.parseErrors.some((e) => e.message.includes('escapes user/themes/')));
    const secTheme = secSlot.themes.find((t) => t.id === 'sec-test');
    assert.equal(secTheme?.x_chuanban?.composer?.sealFocusShadow, undefined, 'Opus D6: /* inside shadow token must be rejected');
    fs.unlinkSync(badReserved);
    fs.unlinkSync(badProto);
    fs.unlinkSync(secTest);

    // 1d. LKG JSONC syntax error + Opus B2 (LKG duplicate ID dedup) + Opus B3 (LKG wallpaper retention) + 0-byte 2-tick empty file guard
    const dupCopyPath = path.join(themesDir, 'zz-quiet-copy.json');
    fs.writeFileSync(
      dupCopyPath,
      JSON.stringify({
        id: 'quiet-light',
        mode: 'light',
        seeds: { background: '#EFEFEF', foreground: '#222222', primary: '#4B69C6' }
      })
    );
    fs.writeFileSync(quietJsoncPath, '{ "id": "quiet-light", broken json ');
    const brokenSlot = sandbox.loadUserThemesSlot();
    const quietMatches = brokenSlot.themes.filter((t) => t.id === 'quiet-light');
    assert.equal(quietMatches.length, 1, 'Opus B2: LKG fallback MUST register seenIds and prevent duplicate id entries!');
    const wpSrcKey = quietMatches[0].wallpapers?.chat?.src;
    assert.ok(
      wpSrcKey && brokenSlot.wallpaperDataUris[wpSrcKey]?.startsWith('data:image/svg+xml;base64,'),
      'Opus B3: LKG fallback MUST preserve wallpaperDataUris without wallpaper blink/loss!'
    );
    fs.unlinkSync(dupCopyPath);

    fs.writeFileSync(quietJsoncPath, '');
    const zeroTick1 = sandbox.loadUserThemesSlot();
    assert.ok(zeroTick1.themes.some((t) => t.id === 'quiet-light'), '1st 0-byte poll must hold LKG');
    const zeroTick2 = sandbox.loadUserThemesSlot();
    assert.ok(!zeroTick2.themes.some((t) => t.id === 'quiet-light'), '2nd consecutive 0-byte poll must clear LKG');
    assert.equal(sandbox.normalizeLightPresetValue('quiet-light'), 'morandi', 'Removed custom light preset must gracefully fall back to morandi');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  console.log('✓ 1. Daemon L2 user/themes JSONC loader, 3->18 seed derivation, SVG/path sandbox, CSS-token guard & LKG verified.');
}

// ---------------------------------------------------------------------------
// 2. Frontend L2 Bridge, Zero-Residual Scoped `<id>.css`, Sidecar & Settings UI
// ---------------------------------------------------------------------------
{
  const docElAttrs = new Map();
  const headStyles = new Map();
  const msgListeners = [];

  function makeEl(tag) {
    const attrs = new Map();
    const el = {
      tagName: String(tag).toUpperCase(),
      nodeType: 1,
      id: '',
      value: '',
      disabled: false,
      textContent: '',
      innerHTML: '',
      className: '',
      style: {
        _props: new Map(),
        setProperty(k, v) {
          this._props.set(k, String(v));
        },
        getPropertyValue(k) {
          return this._props.get(k) || '';
        },
        removeProperty(k) {
          this._props.delete(k);
        },
        get length() {
          return this._props.size;
        }
      },
      children: [],
      get firstElementChild() {
        return this.children.find((c) => c && c.nodeType === 1) || null;
      },
      get nextElementSibling() {
        if (!this.parentElement) return null;
        const sibs = this.parentElement.children;
        const idx = sibs.indexOf(this);
        if (idx < 0) return null;
        for (let i = idx + 1; i < sibs.length; i++) {
          if (sibs[i] && sibs[i].nodeType === 1) return sibs[i];
        }
        return null;
      },
      contains(other) {
        let cur = other;
        while (cur) {
          if (cur === el) return true;
          cur = cur.parentNode;
        }
        return false;
      },
      parentNode: null,
      parentElement: null,
      isConnected: true,
      listeners: new Map(),
      classList: {
        _set: new Set(),
        contains(c) {
          return this._set.has(c);
        },
        add(c) {
          this._set.add(c);
        },
        remove(c) {
          this._set.delete(c);
        }
      },
      setAttribute(k, v) {
        if (k === 'id') el.id = String(v);
        attrs.set(k, String(v));
      },
      getAttribute(k) {
        if (k === 'id') return el.id || null;
        return attrs.has(k) ? attrs.get(k) : null;
      },
      removeAttribute(k) {
        attrs.delete(k);
      },
      hasAttribute(k) {
        return attrs.has(k);
      },
      appendChild(c) {
        if (c.parentElement) {
          const prevIdx = c.parentElement.children.indexOf(c);
          if (prevIdx >= 0) c.parentElement.children.splice(prevIdx, 1);
        }
        c.parentNode = el;
        c.parentElement = el;
        el.children.push(c);
        if (el === mockHead && c.id) headStyles.set(c.id, c);
        if (el.tagName === 'SELECT' && !el.value && c.tagName === 'OPTION') el.value = c.value;
        return c;
      },
      prepend(c) {
        c.parentNode = el;
        c.parentElement = el;
        el.children.unshift(c);
        return c;
      },
      insertBefore(c, ref) {
        c.parentNode = el;
        c.parentElement = el;
        const idx = el.children.indexOf(ref);
        if (idx >= 0) el.children.splice(idx, 0, c);
        else el.children.push(c);
        if (el === mockHead && c.id) headStyles.set(c.id, c);
        return c;
      },
      remove() {
        if (el.id && headStyles.get(el.id) === el) headStyles.delete(el.id);
        if (el.parentElement) {
          const idx = el.parentElement.children.indexOf(el);
          if (idx >= 0) el.parentElement.children.splice(idx, 1);
        }
      },
      addEventListener(type, fn) {
        if (!el.listeners.has(type)) el.listeners.set(type, []);
        el.listeners.get(type).push(fn);
      },
      removeEventListener() {},
      matches(sel) {
        if (!sel) return false;
        if (sel.includes('[data-ag-plugin-settings-box="1"]') && attrs.get('data-ag-plugin-settings-box') === '1') return true;
        if (sel.includes('[data-ag-ext-themes-row="1"]') && attrs.get('data-ag-ext-themes-row') === '1') return true;
        if (sel.includes('[data-ag-theme-toggle-group="1"]') && attrs.get('data-ag-theme-toggle-group') === '1') return true;
        if (sel.includes('[data-chuanban-bridge-wallpaper]') && attrs.has('data-chuanban-bridge-wallpaper')) return true;
        return false;
      },
      closest(sel) {
        let cur = el;
        while (cur) {
          if (sel === '.agy-card > div' && cur.parentElement && cur.parentElement.className.includes('agy-card')) return cur;
          if (sel === '.agy-card' && cur.className.includes('agy-card')) return cur;
          if (cur.matches && cur.matches(sel)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      querySelector(sel) {
        return this.querySelectorAll(sel)[0] || null;
      },
      querySelectorAll(sel) {
        const out = [];
        const matchSimple = (node) => {
          if (node.nodeType !== 1) return false;
          if (sel.startsWith(':scope > ')) {
            const sub = sel.slice(9).trim();
            return node.parentElement === el && matchAttr(node, sub);
          }
          return sel.split(',').some((part) => matchAttr(node, part.trim()));
        };
        const matchAttr = (node, s) => {
          if (/^[a-z][a-z0-9-]*$/i.test(s)) {
            return node.tagName.toLowerCase() === s.toLowerCase();
          }
          if (s === 'svg path') {
            return node.tagName === 'PATH' && node.parentElement && node.parentElement.tagName === 'SVG';
          }
          if (s.startsWith('[data-slot="toggle-group"]:not(')) {
            if (node.getAttribute('data-slot') !== 'toggle-group') return false;
            if (s.includes('="0"')) return node.getAttribute('data-ag-theme-toggle-group') !== '0';
            return !node.hasAttribute('data-ag-theme-toggle-group');
          }
          const mMulti = s.match(/^([a-z]+)?(\[[a-z0-9_-]+(?:="[^"]*")?\])+$/i);
          if (mMulti) {
            if (mMulti[1] && node.tagName.toLowerCase() !== mMulti[1].toLowerCase()) return false;
            const attrRe = /\[([a-z0-9_-]+)(?:="([^"]*)")?\]/gi;
            let am;
            while ((am = attrRe.exec(s)) !== null) {
              if (!node.hasAttribute(am[1])) return false;
              if (am[2] !== undefined && node.getAttribute(am[1]) !== am[2]) return false;
            }
            return true;
          }
          return false;
        };
        const walk = (p) => {
          for (const ch of p.children || []) {
            if (matchSimple(ch)) out.push(ch);
            walk(ch);
          }
        };
        walk(el);
        return out;
      }
    };
    return el;
  }

  const mockHead = makeEl('HEAD');
  const mockBody = makeEl('BODY');
  mockBody.setAttribute('data-agy-theme', '1');
  const mockDocEl = makeEl('HTML');
  mockDocEl.setAttribute('lang', 'zh-CN');
  Object.defineProperty(mockDocEl, 'lang', {
    get: () => mockDocEl.getAttribute('lang') || 'zh-CN',
    set: (v) => mockDocEl.setAttribute('lang', v)
  });

  // Build simulated Settings > Appearance card with 3 native theme buttons (System, Light, Dark)
  const card = makeEl('DIV');
  card.className = 'agy-card';
  const themeRow = makeEl('DIV');
  themeRow.className = 'py-2 px-3 flex justify-between items-center';
  const leftTitle = makeEl('DIV');
  leftTitle.appendChild(makeEl('DIV'));
  const toggleGroup = makeEl('DIV');
  toggleGroup.setAttribute('data-slot', 'toggle-group');

  const mkNativeBtn = (aria, pressed) => {
    const b = makeEl('BUTTON');
    b.setAttribute('aria-label', aria);
    b.setAttribute('aria-pressed', String(pressed));
    if (pressed) b.setAttribute('data-pressed', '');
    const svg = makeEl('SVG');
    b.appendChild(svg);
    b.click = () => {
      if (aria === 'Dark') {
        mockBody.classList.add('dark');
        mockDocEl.setAttribute('data-theme', 'dark');
        btnLight.setAttribute('aria-pressed', 'false');
        btnLight.removeAttribute('data-pressed');
        btnDark.setAttribute('aria-pressed', 'true');
        btnDark.setAttribute('data-pressed', '');
      } else if (aria === 'Light') {
        mockBody.classList.remove('dark');
        mockDocEl.setAttribute('data-theme', 'light');
        btnDark.setAttribute('aria-pressed', 'false');
        btnDark.removeAttribute('data-pressed');
        btnLight.setAttribute('aria-pressed', 'true');
        btnLight.setAttribute('data-pressed', '');
      }
      mockWin.__ag_sync_preset_fn?.();
    };
    return b;
  };
  const btnSys = mkNativeBtn('System', false);
  const btnLight = mkNativeBtn('Light', true);
  const btnDark = mkNativeBtn('Dark', false);
  toggleGroup.appendChild(btnSys);
  toggleGroup.appendChild(btnLight);
  toggleGroup.appendChild(btnDark);
  themeRow.appendChild(leftTitle);
  themeRow.appendChild(toggleGroup);
  card.appendChild(themeRow);
  mockBody.appendChild(card);

  const mockDoc = {
    documentElement: mockDocEl,
    head: mockHead,
    body: mockBody,
    hidden: false,
    scripts: [],
    getElementById: (id) => headStyles.get(id) || (id === 'appearance-language' ? { id } : null),
    getElementsByTagName: (t) => (t === 'head' ? [mockHead] : []),
    createElement: (t) => makeEl(t),
    createElementNS: (_ns, t) => makeEl(t),
    createTextNode: (txt) => ({ nodeType: 3, nodeValue: String(txt) }),
    createTreeWalker: () => ({ nextNode: () => null }),
    querySelector: (s) => mockBody.querySelector(s) || mockHead.querySelector(s),
    querySelectorAll: (s) => [...mockHead.querySelectorAll(s), ...mockBody.querySelectorAll(s)],
    addEventListener: () => {},
    removeEventListener: () => {}
  };

  let openedThemesDirCount = 0;
  const persistedPresets = {};
  const lsMap = new Map();

  const mockWin = {
    __APP_CONFIG__: { productName: 'antigravity', appVersion: '2.43.1' },
    location: { protocol: 'http:', origin: 'http://127.0.0.1:57095', pathname: '/c/1', href: 'http://127.0.0.1:57095/c/1', search: '' },
    history: { pushState() {}, replaceState() {}, state: null },
    navigator: { userAgent: 'Macintosh', platform: 'MacIntel', language: 'zh-CN' },
    fetch: async () => ({ ok: false, status: 404, json: async () => null }),
    __agSetLightPreset: (v) => {
      persistedPresets.light = v;
    },
    __agSetDarkPreset: (v) => {
      persistedPresets.dark = v;
    },
    __agOpenUserThemesDir: () => {
      openedThemesDirCount += 1;
    },
    addEventListener: (type, fn) => {
      if (type === 'message') msgListeners.push(fn);
    },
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
    getComputedStyle: () => ({
      getPropertyValue: (k) => (k === '--background' ? '#F5F5F5' : k === '--primary' ? '#4B69C6' : '')
    }),
    matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
    MutationObserver: class {
      observe() {}
      disconnect() {}
    }
  };
  mockWin.window = mockWin;
  mockWin.top = mockWin;
  mockWin.document = mockDoc;

  const ctx = vm.createContext({
    window: mockWin,
    document: mockDoc,
    location: mockWin.location,
    history: mockWin.history,
    navigator: mockWin.navigator,
    fetch: mockWin.fetch,
    MutationObserver: mockWin.MutationObserver,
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
    requestAnimationFrame: mockWin.requestAnimationFrame,
    cancelAnimationFrame: () => {},
    getComputedStyle: mockWin.getComputedStyle
  });

  const bootScript = cnRuntime.replace(
    '})(__AG_BOOT_PAYLOAD__);',
    () =>
      `})(${JSON.stringify({
        version: 'v6.5-l2-themes-test',
        enabled: true,
        preset: 'quiet-light',
        darkPreset: 'nord-night',
        cssText: 'body { --test-theme-css: 1; }',
        installedLocale: 'zh-CN',
        i18nPolish: true,
        i18nDict: {},
        userThemesSlot: loadedUserThemesSlotForRuntime,
        modules: { i18n: false, quotaBar: false, tokenAnalytics: true }
      })});`
  );
  vm.runInContext(bootScript, ctx);

  // 2a. Verify cold-boot into `quiet-light` user theme + derived tokens + scoped CSS + wallpaper + ctx inspection!
  assert.equal(mockDocEl.getAttribute('data-ag-preset'), 'quiet-light');
  assert.equal(mockDocEl.getAttribute('data-ag-dark-preset'), 'nord-night');
  assert.equal(mockDocEl.getAttribute('data-ag-user-theme'), '1');
  assert.equal(mockDocEl.getAttribute('data-ag-prose'), 'native-sans');

  const bridgeStyle = headStyles.get('ag-theme-bridge-vars');
  assert.ok(bridgeStyle && bridgeStyle.textContent.includes('--background: #F5F5F5 !important;'));
  assert.ok(bridgeStyle.textContent.includes('--ag-composer-tray-bg:'), 'Composer tokens must be auto-derived');
  assert.ok(bridgeStyle.textContent.includes('--ag-qb-compact-outer-ok: #4B69C6 !important;'), 'Quota card tokens must be auto-harmonized');

  const scopedStyle = headStyles.get('ag-user-theme-scoped-css');
  assert.ok(scopedStyle, 'Companion quiet-light.css MUST mount into #ag-user-theme-scoped-css');
  assert.equal(scopedStyle.getAttribute('data-ag-scoped-theme'), 'quiet-light');
  assert.ok(scopedStyle.textContent.includes('--quiet-test: 1'));

  // Opus B1 Cascade Order Check: even after a late host <style> triggers `ensureStylesAtEndOfHead` on hot-reload,
  // `#ag-user-theme-scoped-css` MUST remain AFTER `#ag-theme-bridge-vars` AND AFTER `#ag-custom-fonts` (`theme.css`)!
  const lateHostStyle = makeEl('STYLE');
  lateHostStyle.id = 'late-host-injected-style';
  mockHead.appendChild(lateHostStyle);
  vm.runInContext(bootScript, ctx);
  const headIdsOrder = mockHead.children.map((c) => c.id);
  const idxBridge = headIdsOrder.indexOf('ag-theme-bridge-vars');
  const idxThemeCss = headIdsOrder.indexOf('ag-custom-fonts');
  const idxScoped = headIdsOrder.indexOf('ag-user-theme-scoped-css');
  assert.ok(idxBridge >= 0 && idxThemeCss > idxBridge, `Expected bridge-vars before ag-custom-fonts, got: ${headIdsOrder.join(',')}`);
  assert.ok(
    idxScoped > idxThemeCss && idxScoped > idxBridge,
    `Opus B1: #ag-user-theme-scoped-css MUST follow #ag-custom-fonts (theme.css) in <head> DOM order! Got: ${headIdsOrder.join(',')}`
  );

  const wpHost = mockBody.querySelector('[data-chuanban-bridge-wallpaper]');
  assert.ok(wpHost && wpHost.innerHTML.includes('data:image/svg+xml;base64,'), 'User SVG wallpaper must mount cleanly');

  assert.equal(mockWin.__AG_PATCH_CTX__.userThemes.length, 2);
  assert.equal(mockWin.__AG_PATCH_CTX__.activeTheme.activePreset, 'quiet-light');
  assert.equal(mockWin.__AG_PATCH_CTX__.activeTheme.isUserTheme, true);

  // 2b. Verify Sidecar `ag-sidecar-theme-request` handshake broadcasts `quiet-light`!
  let sidecarReply = null;
  for (const fn of msgListeners) {
    fn({
      data: { type: 'ag-sidecar-theme-request' },
      source: { postMessage: (msg) => { sidecarReply = msg; } }
    });
  }
  assert.ok(sidecarReply && sidecarReply.type === 'ag-sidecar-theme');
  assert.equal(sidecarReply.payload.theme, 'quiet-light');
  assert.equal(sidecarReply.payload.cssVariables['--primary'], '#4B69C6');

  // 2c. Option 2 On-Demand Custom Theme Row (`[data-ag-ext-themes-row="1"]`):
  //     Surfaces ONLY when `user/themes/` has custom files, with ONE single clean `<select>` (`__builtin__` + user themes only),
  //     extinguishes all 7 top-bar pills when a custom theme is active, and shows custom theme names in Follow System subtitle!
  mockWin.__ag_ensure_warm_night_btn_fn?.(mockBody);
  mockWin.__ag_sync_warm_night_btn_fn?.();

  const extRow = mockBody.querySelector('[data-ag-ext-themes-row="1"]');
  assert.ok(extRow, 'Option 2: Custom Theme row MUST surface when user/themes/ has valid custom files!');
  const userSel = extRow.querySelector('[data-ag-user-theme-select="1"]');
  assert.ok(userSel, 'Option 2: Single clean <select data-ag-user-theme-select="1"> must be mounted');
  assert.equal(extRow.querySelector('[data-ag-ext-dark-select="1"]'), null, 'Legacy dual dark select must NOT exist');
  const selValues = userSel.children.map((o) => o.value);
  assert.deepEqual(
    selValues,
    ['__builtin__', 'quiet-light', 'nord-night'],
    'Single select must contain ONLY __builtin__ + user custom files (no duplicated built-in presets!)'
  );
  assert.equal(userSel.value, 'quiet-light');
  assert.equal(extRow.querySelector('[data-ag-ext-themes-badge="1"]')?.textContent, '生效中');

  const openDirBtn = extRow.querySelector('[data-ag-ext-themes-open-btn="1"]');
  assert.ok(openDirBtn);
  for (const fn of openDirBtn.listeners.get('click') || []) {
    fn({ preventDefault() {}, stopPropagation() {} });
  }
  assert.equal(openedThemesDirCount, 1, 'Clicking [主题目录 ↗] must invoke __agOpenUserThemesDir');

  assert.equal(toggleGroup.getAttribute('data-ag-active-slot'), 'quiet-light');
  for (const attr of ['data-ag-morandi-btn', 'data-ag-meadow-btn', 'data-ag-forest-night-btn', 'data-ag-warm-night-btn']) {
    const b = toggleGroup.querySelector(`button[${attr}="1"]`);
    assert.equal(b?.getAttribute('aria-pressed'), 'false', `${attr} must NOT falsely light up when quiet-light is active!`);
  }
  const followDesc = mockBody.querySelector('[data-ag-sys-follow-desc="1"]');
  assert.equal(followDesc?.textContent, '浅色：静谧浅色 · 深色：北欧夜色');

  // 2d. Switch to `__builtin__` ("未启用（使用上方主主题）") via the single `<select>` -> reverts to built-in Chuanban main theme,
  //     re-lights top-bar `MO`, updates badge to `已载入 2 套`, and unmounts `quiet-light.css` with ZERO residual!
  userSel.value = '__builtin__';
  for (const fn of userSel.listeners.get('change') || []) {
    fn({ preventDefault() {}, stopPropagation() {} });
  }
  assert.equal(mockDocEl.getAttribute('data-ag-preset'), 'morandi');
  assert.equal(mockDocEl.getAttribute('data-ag-dark-preset'), 'onyx');
  assert.equal(toggleGroup.getAttribute('data-ag-active-slot'), 'morandi');
  assert.equal(userSel.value, '__builtin__');
  assert.equal(extRow.querySelector('[data-ag-ext-themes-badge="1"]')?.textContent, '已载入 2 套');
  assert.equal(headStyles.get('ag-user-theme-scoped-css'), undefined, 'Switching away from quiet-light MUST remove #ag-user-theme-scoped-css immediately!');

  // 2e. Select dark custom theme `nord-night` via the single `<select>` -> flips host to dark mode, extinguishes 7 top pills & mounts `nord-night.css`!
  userSel.value = 'nord-night';
  for (const fn of userSel.listeners.get('change') || []) {
    fn({ preventDefault() {}, stopPropagation() {} });
  }
  assert.equal(mockDocEl.getAttribute('data-ag-theme-mode'), 'dark');
  assert.equal(toggleGroup.getAttribute('data-ag-active-slot'), 'nord-night');
  assert.equal(userSel.value, 'nord-night');
  assert.equal(extRow.querySelector('[data-ag-ext-themes-badge="1"]')?.textContent, '生效中');
  assert.equal(headStyles.get('ag-user-theme-scoped-css')?.getAttribute('data-ag-scoped-theme'), 'nord-night');
  assert.ok(headStyles.get('ag-user-theme-scoped-css')?.textContent.includes('--nord-test: 1'));

  // 2f. Switch to `[A]` (`native` Base Theme) -> unloads BOTH `#ag-theme-bridge-vars` AND `#ag-user-theme-scoped-css`, and select shows `__builtin__`!
  mockWin.__ag_auto_yield_to_base_theme();
  assert.equal(mockDocEl.getAttribute('data-ag-preset'), 'native');
  assert.equal(userSel.value, '__builtin__');
  assert.equal(headStyles.get('ag-theme-bridge-vars'), undefined);
  assert.equal(headStyles.get('ag-user-theme-scoped-css'), undefined);

  // 2g. Zero-presence default check: when `user/themes/` has 0 custom files (only `_template.jsonc`), the row dynamically vanishes!
  mockWin.__ag_user_themes_slot = { themes: [], parseErrors: [], count: 0 };
  mockWin.__ag_sync_warm_night_btn_fn?.();
  assert.equal(
    mockBody.querySelector('[data-ag-ext-themes-row="1"]'),
    null,
    'Option 2: Custom Theme row MUST vanish completely when user/themes/ has zero user theme files!'
  );
  assert.equal(
    mockWin.__ag_find_theme_entry_fn('quiet-light', 'light'),
    null,
    'Removed user theme MUST no longer resolve in findRegisteredChuanbanThemeEntry!'
  );

  // 2h. Open-Settings Hot-Reload Closure Race Check: adding a brand-new unseen theme ID while Settings is ALREADY open
  //     (before any new runtime IIFE runs) MUST immediately render exact localized option labels (never fallback "莫兰迪色"/"深色")!
  mockWin.__ag_user_themes_slot = {
    themes: [
      {
        id: 'celadon-live-hot',
        label: 'Celadon Live Hot',
        mode: 'light',
        isUserTheme: true,
        seeds: { background: '#EEF4F1', foreground: '#1C2B27', primary: '#2F7D6D' },
        x_chuanban: { zhLabel: '秘色青瓷（热注入）', enLabel: 'Celadon Live Hot' }
      },
      {
        id: 'amethyst-live-hot',
        label: 'Amethyst Live Hot',
        mode: 'dark',
        isUserTheme: true,
        seeds: { background: '#171324', foreground: '#EDE9FE', primary: '#A855F7' },
        x_chuanban: { zhLabel: '霓虹紫晶（热注入）', enLabel: 'Amethyst Live Hot' }
      }
    ],
    parseErrors: [],
    count: 2
  };
  mockWin.__ag_sync_warm_night_btn_fn?.();
  const hotRow = mockBody.querySelector('[data-ag-ext-themes-row="1"]');
  assert.ok(hotRow, 'Hot-injected themes must re-mount Custom Theme row immediately while Settings is open');
  const hotSel = hotRow.querySelector('[data-ag-user-theme-select="1"]');
  assert.deepEqual(
    hotSel.children.map((o) => o.textContent),
    ['未启用（使用上方主主题）', '☀ 秘色青瓷（热注入）', '🌙 霓虹紫晶（热注入）'],
    'Open-panel hot-reload MUST render exact custom theme zhLabels and never fallback to 莫兰迪色/深色!'
  );
  assert.equal(mockWin.__ag_find_theme_entry_fn('celadon-live-hot', 'light')?.id, 'celadon-live-hot');

  console.log('✓ 2. Option 2 on-demand single Custom Theme selector, open-panel hot-reload label accuracy, zero-presence default, zero-residual <id>.css lifecycle & Sidecar broadcast verified.');
}

console.log('\n🎉 ALL v6.5 L2 EXTENDED & THIRD-PARTY SUB-THEME CHECKS PASSED!');
