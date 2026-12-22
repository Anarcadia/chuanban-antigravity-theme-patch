#!/usr/bin/env node
/**
 * Regression suite for Issue #108 — Antigravity 2.42.0 slash menu mouse single-click reliability:
 *  - Compiled `core/theme.css` (CN + EN) must NOT apply multi-line wrapping (`data-ag-slash-wrap`,
 *    `flex-wrap: wrap`, `-webkit-line-clamp`) to `[role="option"]` or `[data-testid="menu-option-description"]`.
 *  - `core/runtime.js` (CN + EN) must NOT keep a MutationObserver or React Fiber traversal for slash wrap.
 *  - Delegated `mouseover` tooltip handler must:
 *      1) lazily set `title` + `data-ag-slash-title="1"` when overflowing,
 *      2) refresh `title` when the same DOM node's `textContent` changes (e.g. search highlight truncation),
 *      3) remove `title` when text shrinks to non-overflowing,
 *      4) skip rows with native hover card (`[data-hover-option-key]`),
 *      5) stay completely silent in `native` preset,
 *      6) clean up all managed titles on teardown.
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

// 1. Static CN + EN guards
for (const [label, root] of [
  ['CN', cnRoot],
  ['EN', enRoot]
]) {
  const cssPath = path.join(root, 'core', 'theme.css');
  const rtPath = path.join(root, 'core', 'runtime.js');
  if (!fs.existsSync(cssPath) || !fs.existsSync(rtPath)) continue;

  const cleanCss = stripCssComments(fs.readFileSync(cssPath, 'utf8'));
  assert.equal(cleanCss.includes('data-ag-slash-wrap'), false, `[${label}] core/theme.css must not contain data-ag-slash-wrap`);
  assert.equal(cleanCss.includes('menu-option-description'), false, `[${label}] core/theme.css must not override menu-option-description`);
  assert.equal(cleanCss.includes('-webkit-line-clamp'), false, `[${label}] core/theme.css must not clamp slash menu descriptions`);

  const rtSrc = fs.readFileSync(rtPath, 'utf8');
  assert.equal(rtSrc.includes('syncSlashMenus'), false, `[${label}] core/runtime.js must remove syncSlashMenus MutationObserver + Fiber traversal`);
  assert.ok(rtSrc.includes('onSlashDescMouseOver'), `[${label}] core/runtime.js must include delegated mouseover tooltip handler`);
  assert.ok(rtSrc.includes("querySelectorAll('[data-ag-slash-wrap]')"), `[${label}] core/runtime.js must clean up stale data-ag-slash-wrap`);
}

// 2. VM behavioral test for delegated mouseover tooltip lifecycle (H6 / H7 / H8)
const stylesRuntimeSrc = fs.readFileSync(path.join(cnRoot, 'src', 'runtime', '02-stylesheets.js'), 'utf8');
const startIdx = stylesRuntimeSrc.indexOf('// Issue #108: keep native single-line slash menu geometry');
const endIdx = stylesRuntimeSrc.indexOf('// Issue #104: zero-MutationObserver xterm.js', startIdx);
assert.ok(startIdx > 0 && endIdx > startIdx, 'Missing Issue #108 block in src/runtime/02-stylesheets.js');
const slashBlockSrc = stylesRuntimeSrc.slice(startIdx, endIdx);

class MockEl {
  constructor(tag, attrs = {}) {
    this.nodeType = 1;
    this.tagName = tag.toUpperCase();
    this.attrs = new Map(Object.entries(attrs));
    this.children = [];
    this.parentNode = null;
    this.textContent = '';
    this.scrollWidth = 100;
    this.clientWidth = 100;
  }
  appendChild(c) {
    c.parentNode = this;
    this.children.push(c);
    return c;
  }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  hasAttribute(k) { return this.attrs.has(k); }
  removeAttribute(k) { this.attrs.delete(k); }
  matches(sel) {
    if (sel === '[data-testid="menu-option-description"]') return this.getAttribute('data-testid') === 'menu-option-description';
    if (sel === '[data-mention-menu][role="listbox"]') return this.hasAttribute('data-mention-menu') && this.getAttribute('role') === 'listbox';
    if (sel === '[data-hover-option-key]') return this.hasAttribute('data-hover-option-key');
    if (sel === '[data-ag-slash-title]') return this.hasAttribute('data-ag-slash-title');
    if (sel === '[data-ag-slash-wrap]') return this.hasAttribute('data-ag-slash-wrap');
    if (sel === '[data-ag-slash-wrap-row]') return this.hasAttribute('data-ag-slash-wrap-row');
    return false;
  }
  closest(sel) {
    let cur = this;
    while (cur) {
      if (cur.matches && cur.matches(sel)) return cur;
      cur = cur.parentNode;
    }
    return null;
  }
  querySelectorAll(sel) {
    const out = [];
    const walk = (n) => {
      for (const ch of n.children) {
        if (ch.matches && ch.matches(sel)) out.push(ch);
        walk(ch);
      }
    };
    walk(this);
    return out;
  }
}

const listeners = new Map();
const rootEl = new MockEl('html', { 'data-ag-preset': 'morandi' });
const doc = {
  documentElement: rootEl,
  querySelectorAll(sel) { return rootEl.querySelectorAll(sel); },
  addEventListener(t, fn) {
    if (!listeners.has(t)) listeners.set(t, new Set());
    listeners.get(t).add(fn);
  },
  removeEventListener(t, fn) { listeners.get(t)?.delete(fn); },
  dispatchEvent(t, ev) { for (const fn of [...(listeners.get(t) || [])]) fn(ev); }
};
const win = { __ag_cleanup_fns: [] };

const menu = rootEl.appendChild(new MockEl('div', { 'data-mention-menu': 'true', role: 'listbox', 'data-ag-slash-wrap': '' }));
const optNormal = menu.appendChild(new MockEl('div', { role: 'option' }));
const rowNormal = optNormal.appendChild(new MockEl('div', { 'data-ag-slash-wrap-row': '' }));
const descNormal = rowNormal.appendChild(new MockEl('span', { 'data-testid': 'menu-option-description' }));
descNormal.textContent = 'First long description text';
descNormal.scrollWidth = 360;
descNormal.clientWidth = 140;

const optHoverCard = menu.appendChild(new MockEl('div', { role: 'option', 'data-hover-option-key': 'skill-1' }));
const descHoverCard = optHoverCard.appendChild(new MockEl('span', { 'data-testid': 'menu-option-description' }));
descHoverCard.textContent = 'Skill with native hover card';
descHoverCard.scrollWidth = 360;
descHoverCard.clientWidth = 140;

vm.runInNewContext(slashBlockSrc, { window: win, document: doc }, { filename: 'slash-tooltip.js' });

// Stale wrap attributes cleaned on boot
assert.equal(menu.hasAttribute('data-ag-slash-wrap'), false);
assert.equal(rowNormal.hasAttribute('data-ag-slash-wrap-row'), false);

// 1) Initial hover sets title + tracking attr
doc.dispatchEvent('mouseover', { target: descNormal });
assert.equal(descNormal.getAttribute('title'), 'First long description text');
assert.equal(descNormal.getAttribute('data-ag-slash-title'), '1');

// 2) Same DOM node textContent changes (query match slice update) -> title updates!
descNormal.textContent = '…updated matched slice text';
doc.dispatchEvent('mouseover', { target: descNormal });
assert.equal(descNormal.getAttribute('title'), '…updated matched slice text', 'Title must refresh when textContent changes on reused node');

// 3) Same DOM node becomes non-overflowing -> title removed!
descNormal.scrollWidth = 120;
descNormal.clientWidth = 140;
doc.dispatchEvent('mouseover', { target: descNormal });
assert.equal(descNormal.getAttribute('title'), null, 'Title must be removed once text no longer overflows');
assert.equal(descNormal.hasAttribute('data-ag-slash-title'), false);

// 4) Option with native hover card (`data-hover-option-key`) must be skipped
doc.dispatchEvent('mouseover', { target: descHoverCard });
assert.equal(descHoverCard.getAttribute('title'), null, 'Must skip native hoverCard options to avoid overlapping popups');

// 5) Native preset must NOT touch DOM
descNormal.scrollWidth = 360;
descNormal.textContent = 'Should stay untouched in native';
rootEl.setAttribute('data-ag-preset', 'native');
doc.dispatchEvent('mouseover', { target: descNormal });
assert.equal(descNormal.getAttribute('title'), null, 'Native mode must not write slash title');

// 6) Cleanup clears managed titles
rootEl.setAttribute('data-ag-preset', 'morandi');
doc.dispatchEvent('mouseover', { target: descNormal });
assert.equal(descNormal.getAttribute('title'), 'Should stay untouched in native');
for (const fn of win.__ag_cleanup_fns) fn();
assert.equal(descNormal.getAttribute('title'), null, 'Teardown must clear managed slash title');
assert.equal(descNormal.hasAttribute('data-ag-slash-title'), false);
assert.equal(win.__ag_clear_slash_titles_fn, null);

console.log('OK: Issue #108 slash menu static + VM lifecycle checks passed (CN + EN, H6/H7/H8 verified)');
