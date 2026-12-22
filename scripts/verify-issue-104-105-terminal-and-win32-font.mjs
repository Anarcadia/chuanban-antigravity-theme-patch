#!/usr/bin/env node
/**
 * Regression suite for Issue #104 (Windows xterm.js DOM-renderer options.fontFamily sync + RO nudge + zero-leak)
 * and Issue #105 (Option 2: Windows composer font fallback ordering keeps CJK out of SimSun).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cnRoot = path.resolve(__dirname, '..');
const enRoot = path.resolve(cnRoot, '..', 'chuanban-antigravity-theme');

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

// 1. Static CSS checks (CN + EN)
for (const [label, root] of [
  ['CN', cnRoot],
  ['EN', enRoot]
]) {
  const cssPath = path.join(root, 'core', 'theme.css');
  if (!fs.existsSync(cssPath)) continue;
  const cleanCss = stripCssComments(fs.readFileSync(cssPath, 'utf8'));

  // Issue #104 CSS tokens, gated .xterm-rows rule (H1), and probe sentinel
  assert.ok(cleanCss.includes('--terminal-font-family: var(--font-mono) !important;'), `[${label}] Missing --terminal-font-family`);
  assert.ok(cleanCss.includes('--vscode-editor-font-family: var(--font-mono) !important;'), `[${label}] Missing --vscode-editor-font-family`);
  assert.ok(cleanCss.includes('@keyframes ag-xterm-probe'), `[${label}] Missing @keyframes ag-xterm-probe sentinel`);
  assert.ok(
    cleanCss.includes('.xterm[data-ag-xterm-font="1"] .xterm-rows'),
    `[${label}] .xterm-rows override must be gated by [data-ag-xterm-font="1"]`
  );
  assert.equal(
    cleanCss.includes('.xterm, .xterm-rows'),
    false,
    `[${label}] Must NOT unconditionally override .xterm-rows (breaks DOM renderer cursor alignment if Fiber misses)`
  );

  // Issue #105 (Option 2): Win32 composer font stack must place Cascadia Mono, Consolas, Microsoft YaHei UI BEFORE ui-monospace
  const winComposerMatch = cleanCss.match(
    /html\[data-ag-os="win32"\]\s+div\[contenteditable="true"\][\s\S]*?font-family:\s*([^;]+);/
  );
  assert.ok(winComposerMatch, `[${label}] Missing win32 composer font-family block`);
  const stack = winComposerMatch[1];
  const idxSarasa = stack.indexOf('Sarasa Mono Slab SC');
  const idxCascadia = stack.indexOf('Cascadia Mono');
  const idxYahei = stack.indexOf('Microsoft YaHei UI');
  const idxUiMono = stack.indexOf('ui-monospace');
  assert.ok(
    idxSarasa >= 0 && idxCascadia > idxSarasa && idxYahei > idxCascadia && idxUiMono > idxYahei,
    `[${label}] Win32 composer font stack must order Sarasa -> Cascadia Mono -> Microsoft YaHei UI -> ui-monospace, got: ${stack}`
  );
}

// 2. Runtime behavioral test for Issue #104 (B1 RO nudge, B2 zero-Set leak, H1 gated attr, H2 single getComputedStyle)
const stylesRuntimeSrc = fs.readFileSync(path.join(cnRoot, 'src', 'runtime', '02-stylesheets.js'), 'utf8');
assert.equal(
  stylesRuntimeSrc.includes('trackedXtermEls'),
  false,
  '02-stylesheets.js must NOT keep a strong Set of .xterm elements (B2 memory leak guard)'
);

const markerStart = stylesRuntimeSrc.indexOf('// Issue #104: zero-MutationObserver xterm.js');
const markerEnd = stylesRuntimeSrc.indexOf('window.__ag_sync_xterm_fonts_fn = null;', markerStart);
assert.ok(markerStart > 0 && markerEnd > markerStart, 'Missing Issue #104 xterm font sync block in 02-stylesheets.js');
const blockEnd = stylesRuntimeSrc.indexOf('});', markerEnd) + 3;
const xtermBlockSrc = stylesRuntimeSrc.slice(markerStart, blockEnd);

class MockStyle {
  constructor(initial = {}) {
    this._props = new Map();
    for (const [k, v] of Object.entries(initial)) this._props.set(k, { value: v, priority: '' });
    this.history = [];
  }
  get height() { return this._props.get('height')?.value || ''; }
  setProperty(k, v, p = '') {
    this._props.set(k, { value: String(v), priority: String(p || '') });
    this.history.push(['set', k, String(v), String(p || '')]);
  }
  removeProperty(k) {
    this._props.delete(k);
    this.history.push(['remove', k]);
  }
  getPropertyValue(k) { return this._props.get(k)?.value || ''; }
  getPropertyPriority(k) { return this._props.get(k)?.priority || ''; }
}

class MockEl {
  constructor(tag, { className = '', attrs = {}, styleInit = {} } = {}) {
    this.nodeType = 1;
    this.tagName = tag.toUpperCase();
    this.className = className;
    this.attrs = new Map(Object.entries(attrs));
    this.children = [];
    this.parentElement = null;
    this.parentNode = null;
    this.style = new MockStyle(styleInit);
  }
  get isConnected() {
    let p = this;
    while (p) {
      if (p === doc.documentElement) return true;
      p = p.parentNode;
    }
    return false;
  }
  appendChild(c) {
    c.parentNode = this;
    c.parentElement = this;
    this.children.push(c);
    return c;
  }
  remove() {
    if (!this.parentNode) return;
    this.parentNode.children = this.parentNode.children.filter((x) => x !== this);
    this.parentNode = null;
    this.parentElement = null;
  }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  hasAttribute(k) { return this.attrs.has(k); }
  removeAttribute(k) { this.attrs.delete(k); }
  matches(sel) {
    if (sel === '.xterm') return this.className.split(/\s+/).includes('xterm');
    if (sel === '[data-ag-xterm-font]') return this.hasAttribute('data-ag-xterm-font');
    return false;
  }
  closest(sel) {
    let cur = this;
    while (cur) {
      if (cur.matches && cur.matches(sel)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }
  querySelectorAll(sel) {
    const out = [];
    const walk = (node) => {
      for (const ch of node.children) {
        if (ch.matches && ch.matches(sel)) out.push(ch);
        walk(ch);
      }
    };
    walk(this);
    return out;
  }
}

const listeners = new Map();
const doc = {
  documentElement: new MockEl('html', { attrs: { 'data-ag-os': 'win32', 'data-ag-preset': 'morandi' } }),
  body: null,
  querySelectorAll(sel) { return doc.documentElement.querySelectorAll(sel); },
  addEventListener(type, fn) {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(fn);
  },
  removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
  dispatchEvent(type, ev) { for (const fn of [...(listeners.get(type) || [])]) fn(ev); }
};
doc.body = doc.documentElement.appendChild(new MockEl('body'));

let rafSeq = 1;
const pendingRafs = new Map();
const flushRafs = () => {
  const batch = [...pendingRafs.entries()];
  pendingRafs.clear();
  for (const [, fn] of batch) fn();
};

// Realistic host shape: NO fitAddon reachable on Fiber (closure-scoped minified FitAddon without proposeDimensions)
const refreshCalls = [];
const fakeTerm1 = {
  rows: 30,
  options: { fontFamily: 'courier-new, courier, monospace' },
  refresh(s, e) { refreshCalls.push([s, e]); },
  resize() {}
};
const host1 = doc.body.appendChild(new MockEl('div', { styleInit: { height: '100%' } }));
const xtermEl1 = host1.appendChild(new MockEl('div', { className: 'xterm' }));
host1['__reactFiber$real'] = {
  stateNode: null,
  memoizedProps: {},
  memoizedState: { memoizedState: fakeTerm1, next: null },
  return: null
};

// Second .xterm WITHOUT a reachable Terminal on Fiber -> must NOT receive data-ag-xterm-font="1" (H1 safety)
const hostUnmatched = doc.body.appendChild(new MockEl('div'));
const xtermUnmatched = hostUnmatched.appendChild(new MockEl('div', { className: 'xterm' }));

// Third .xterm with reachable Terminal
const fakeTerm2 = {
  rows: 24,
  options: { fontFamily: 'courier-new, courier, monospace' },
  refresh() {},
  resize() {}
};
const host2 = doc.body.appendChild(new MockEl('div'));
const xtermEl2 = host2.appendChild(new MockEl('div', { className: 'xterm' }));
xtermEl2['__reactFiber$t2'] = {
  stateNode: null,
  memoizedProps: { terminal: fakeTerm2 },
  memoizedState: null,
  return: null
};

let computedStyleCalls = 0;
const win = { __ag_cleanup_fns: [] };

const sandbox = {
  window: win,
  document: doc,
  getComputedStyle: () => {
    computedStyleCalls++;
    return {
      getPropertyValue: (prop) =>
        prop === '--terminal-font-family'
          ? "'Anthropic Mono', 'Sarasa Mono Slab SC', 'Cascadia Mono', Consolas, 'Microsoft YaHei UI', monospace"
          : ''
    };
  },
  requestAnimationFrame: (fn) => {
    const id = rafSeq++;
    pendingRafs.set(id, fn);
    return id;
  },
  cancelAnimationFrame: (id) => { pendingRafs.delete(id); },
  setTimeout,
  clearTimeout,
  WeakMap,
  Map
};

vm.runInNewContext(xtermBlockSrc, sandbox, { filename: 'xterm-font-sync.js' });

// H2: syncAll across 3 .xterm elements calls getComputedStyle ONLY ONCE
assert.equal(computedStyleCalls, 1, 'syncAllXtermTerminalFonts must resolve computed font once outside loop');

// B1 + H1 + F-W6320-1: matched terminals updated, gated attr set, parentElement height nudged by 1px across 2 rAF frames
assert.ok(fakeTerm1.options.fontFamily.includes('Sarasa Mono Slab SC'));
assert.ok(fakeTerm2.options.fontFamily.includes('Cascadia Mono'));
assert.equal(xtermEl1.getAttribute('data-ag-xterm-font'), '1');
assert.equal(xtermEl2.getAttribute('data-ag-xterm-font'), '1');
assert.equal(xtermUnmatched.hasAttribute('data-ag-xterm-font'), false, 'Unmatched .xterm must NOT receive gated CSS attr');
assert.equal(host1.style.height, 'calc(100% - 1px)', 'Host container height must be nudged by 1px to trigger host ResizeObserver');
assert.equal(host2.style.height, 'calc(100% - 1px)');

// Frame N rAF (step 13) MUST keep calc(100% - 1px) alive so Blink step 14 ResizeObserver observes the size change!
flushRafs();
assert.equal(host1.style.height, 'calc(100% - 1px)', '1st rAF must keep 1px nudge alive through Frame N ResizeObserver step');
assert.equal(host2.style.height, 'calc(100% - 1px)');

// Frame N+1 rAF restores exact original inline height (preserving pre-existing '100%' vs removing empty)
flushRafs();
assert.equal(host1.style.height, '100%', 'Pre-existing inline height must be restored exactly on 2nd rAF');
assert.equal(host2.style.height, '', 'Empty inline height must be removed cleanly on 2nd rAF');

// Switch to native preset -> restores original fontFamily, removes gated attr, nudges RO across 2 rAFs again
win.__ag_sync_xterm_fonts_fn(true);
assert.equal(fakeTerm1.options.fontFamily, 'courier-new, courier, monospace');
assert.equal(xtermEl1.hasAttribute('data-ag-xterm-font'), false);
assert.equal(host1.style.height, 'calc(100% - 1px)');
flushRafs();
assert.equal(host1.style.height, 'calc(100% - 1px)');
flushRafs();
assert.equal(host1.style.height, '100%');

// Dynamic mount via ag-xterm-probe while non-native + teardown mid-flight (between 1st rAF and 2nd rAF!)
doc.documentElement.setAttribute('data-ag-preset', 'morandi');
const fakeTerm3 = {
  rows: 20,
  options: { fontFamily: 'courier-new, courier, monospace' },
  refresh() {},
  resize() {}
};
const host3 = doc.body.appendChild(new MockEl('div'));
const xtermEl3 = host3.appendChild(new MockEl('div', { className: 'xterm' }));
xtermEl3['__reactFiber$t3'] = {
  stateNode: null,
  memoizedProps: {},
  memoizedState: { memoizedState: { current: fakeTerm3 }, next: null },
  return: null
};
doc.dispatchEvent('animationstart', { animationName: 'ag-xterm-probe', target: xtermEl3 });
assert.ok(fakeTerm3.options.fontFamily.includes('Sarasa Mono Slab SC'));
assert.equal(xtermEl3.getAttribute('data-ag-xterm-font'), '1');
assert.equal(host3.style.height, 'calc(100% - 1px)');

// Advance 1st rAF so rec.timerId now points to the 2nd rAF, then run teardown immediately
flushRafs();
assert.equal(host3.style.height, 'calc(100% - 1px)');

// Cleanup cancels mid-flight 2nd rAF, restores all live terminals, and schedules fresh 2-rAF RO restore without polluting origVal
for (const fn of win.__ag_cleanup_fns) fn();
assert.equal(fakeTerm3.options.fontFamily, 'courier-new, courier, monospace');
assert.equal(xtermEl3.hasAttribute('data-ag-xterm-font'), false);
assert.equal(win.__ag_sync_xterm_fonts_fn, null);
flushRafs();
assert.equal(host3.style.height, 'calc(100% - 1px)', '1st post-teardown rAF keeps nudge for RO restore');
flushRafs();
assert.equal(host3.style.height, '', '2nd post-teardown rAF must restore RO height nudge back to empty');

console.log('OK: Issue #104 (RO nudge, zero-Set leak, gated CSS, single getComputedStyle) + Issue #105 checks passed');
