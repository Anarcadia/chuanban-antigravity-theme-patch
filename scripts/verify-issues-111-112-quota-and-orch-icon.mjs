#!/usr/bin/env node
/**
 * Offline Regression Suite for v6.5.1 Bug Fixes & Enhancements:
 *  1. Issue #112 (CN & EN dual-repo `core/daemon.mjs`):
 *     - Win32 non-ASCII (CJK, spaces, PowerShell wildcards & metacharacters) local file browser launch via
 *       `powershell.exe` + `$env:__AG_OPEN_TARGET` + `Start-Process -WindowStyle Normal -LiteralPath` (`windowsHide: true`).
 *     - Fallback decoding from percent-encoded `safeFileUrl` when `realPath` is omitted, extension whitelist guard,
 *       and macOS (`open`) / Linux (`xdg-open`) parity.
 *  2. Issue #111 + Official Usage Quota Untranslated Labels (`src/runtime/07-i18n-engine.js`):
 *     - Under native Simplified Chinese (`<html lang="zh-CN">`), full-body DOM scanning stays suspended
 *       (`__ag_i18n_dom_scanning_active === false`) and chat content (`[data-testid="conversation-view"]`) is untouched.
 *     - While Custom i18n Polish is ON (`polishOn === true`):
 *         • Model selector trigger & menu translate `Orchestrator` -> `编排器`, `Orchestrator (Neon)` -> `编排器 (Neon)`,
 *           and honor `user/i18n.override.json` personal overrides.
 *         • Usage popover & `Settings > Agent > Usage` (`[data-testid="models-quota-section"]`) translate
 *           `Gemini Models` -> `Gemini 模型`, `Claude and GPT models` -> `Claude 与 GPT 模型`,
 *           `Weekly limit` -> `每周限额`, `5h limit` -> `5 小时限额`.
 *     - While Custom i18n Polish is OFF (`polishOn === false`):
 *         • Yields 100% to official native behavior and cleanly restores `Orchestrator`, `Weekly limit`, `5h limit`,
 *           `Gemini Models`, and `Claude and GPT models` back to untouched English strings.
 *  3. Orchestrator 3-Color Pure-Vector Icon Backfill (`src/runtime/03-host-guards.js`, CN & EN dual-repo):
 *     - Clones peer model row (`Gemini` / `Claude`) icon geometry/slot onto `Orchestrator` (or `编排器`) rows when
 *       missing, empty-slotted, or broken (`naturalWidth === 0`).
 *     - Automatically yields without duplicate icons if the host natively renders a healthy `Orchestrator` icon.
 *     - Clean zero-residual teardown on runtime cleanup.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CN_ROOT = path.resolve(__dirname, '..');
const EN_ROOT = path.resolve(CN_ROOT, '..', 'chuanban-antigravity-theme');

function extractFunctionSource(src, signaturePrefix) {
  const start = src.indexOf(signaturePrefix);
  assert.notEqual(start, -1, `Could not find "${signaturePrefix}"`);
  let braceStart = src.indexOf('{', start);
  assert.notEqual(braceStart, -1);
  let depth = 0;
  let inStr = null;
  for (let i = braceStart; i < src.length; i++) {
    const ch = src[i];
    if (inStr) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      inStr = ch;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return src.slice(start, i + 1);
      }
    }
  }
  throw new Error(`Unbalanced braces while extracting "${signaturePrefix}"`);
}

// ============================================================================
// 1. Issue #112 — Dual-Repo Win32 Unicode Browser Preview Launch Verification
// ============================================================================
{
  const repos = [
    { label: 'CN', daemonPath: path.join(CN_ROOT, 'core', 'daemon.mjs') },
    { label: 'EN', daemonPath: path.join(EN_ROOT, 'core', 'daemon.mjs') }
  ];

  for (const repo of repos) {
    assert.ok(fs.existsSync(repo.daemonPath), `Missing ${repo.label} daemon.mjs at ${repo.daemonPath}`);
    const daemonSrc = fs.readFileSync(repo.daemonPath, 'utf8');
    const fnSrc = extractFunctionSource(daemonSrc, 'function launchSafeFileUrlInDefaultBrowser(');

    const calls = [];
    const runLaunch = (platform, safeFileUrl, realPath, envExtra = {}) => {
      const ctx = vm.createContext({
        process: {
          platform,
          env: {
            SystemRoot: 'C:\\Windows',
            PATH: 'C:\\Windows\\System32',
            ELECTRON_RUN_AS_NODE: '1',
            ...envExtra
          }
        },
        path,
        fileURLToPath,
        BROWSER_PREVIEW_EXT_WHITELIST_RE: /^\.(html?|pdf|svg)$/i,
        execFile: (cmd, args, opts, cb) => {
          const actualOpts = typeof opts === 'function' ? {} : opts || {};
          calls.push({ repo: repo.label, platform, cmd, args, opts: actualOpts });
          if (typeof cb === 'function') cb(null);
          else if (typeof opts === 'function') opts(null);
        }
      });
      vm.runInContext(`${fnSrc}\nlaunchSafeFileUrlInDefaultBrowser(u, rp);`, Object.assign(ctx, { u: safeFileUrl, rp: realPath }));
    };

    // 1a. Win32 CJK + spaces + PowerShell metacharacters (`&`, `[1]`, `$foo`, `'`) + `\\?\` extended-path prefix normalization
    const trickyWinPath = "\\\\?\\D:\\demo\\漫游 & [目录](1)\\$test's 页.html";
    const expectedNormalizedPath = "D:\\demo\\漫游 & [目录](1)\\$test's 页.html";
    const trickyUrl = 'file:///D:/demo/%E6%BC%AB%E6%B8%B8%20%26%20%5B%E7%9B%AE%E5%BD%95%5D(1)/%24test%27s%20%E9%A1%B5.html';
    runLaunch('win32', trickyUrl, trickyWinPath);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].cmd, 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
    assert.deepEqual(Array.from(calls[0].args), [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      'Invoke-Item -LiteralPath $env:__AG_OPEN_TARGET'
    ]);
    assert.equal(calls[0].opts.windowsHide, true);
    assert.equal(calls[0].opts.timeout, 15000);
    assert.equal(calls[0].opts.env.__AG_OPEN_TARGET, expectedNormalizedPath);
    assert.equal(Object.prototype.hasOwnProperty.call(calls[0].opts.env, 'ELECTRON_RUN_AS_NODE'), false);

    // 1a-fast. Win32 pure-ASCII path uses zero-overhead native `rundll32.exe url.dll,FileProtocolHandler` fast path
    calls.length = 0;
    runLaunch('win32', 'file:///D:/demo/ascii-report.html', 'D:\\demo\\ascii-report.html');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].cmd, 'rundll32.exe');
    assert.deepEqual(Array.from(calls[0].args), ['url.dll,FileProtocolHandler', 'file:///D:/demo/ascii-report.html']);
    assert.equal(calls[0].opts.windowsHide, true);
    assert.equal(calls[0].opts.timeout, 15000);

    // 1b. Backward-compatible single-arg fallback (`realPath` omitted -> decoded from `file:///...`)
    calls.length = 0;
    const encodedOnly = pathToFileURL('/tmp/测试目录/预览.html').href;
    runLaunch('win32', encodedOnly, undefined);
    assert.equal(calls.length, 1);
    assert.ok(calls[0].opts.env.__AG_OPEN_TARGET.includes('测试目录'));
    assert.ok(calls[0].opts.env.__AG_OPEN_TARGET.endsWith('预览.html'));

    // 1c. Defense-in-depth whitelist blocks `.exe` / `.cmd` / `.ps1` even if called directly
    calls.length = 0;
    runLaunch('win32', 'file:///D:/evil/calc.exe', 'D:\\evil\\calc.exe');
    runLaunch('win32', 'file:///D:/evil/run.ps1', 'D:\\evil\\run.ps1');
    assert.equal(calls.length, 0, 'Non-whitelisted extensions MUST be rejected by launchSafeFileUrlInDefaultBrowser');

    // 1d. macOS & Linux branches remain untouched
    calls.length = 0;
    runLaunch('darwin', 'file:///Users/test/%E7%9B%AE%E5%BD%95.html', '/Users/test/目录.html');
    runLaunch('linux', 'file:///home/test/%E7%9B%AE%E5%BD%95.html', '/home/test/目录.html');
    assert.equal(calls.length, 2);
    assert.equal(calls[0].cmd, 'open');
    assert.equal(calls[1].cmd, 'xdg-open');
  }
  console.log('✓ 1. Issue #112 verified across CN & EN daemon.mjs (Win32 Unicode PowerShell LiteralPath, whitelist guard & macOS/Linux parity).');
}

// ============================================================================
// Minimal Full-Tree DOM Harness (supports selectors, TreeWalker, compareDocumentPosition & MutationObserver)
// ============================================================================
function createMiniDom(initialLang = 'zh-CN') {
  const mutationRecordsQueue = [];
  const activeObservers = new Set();

  function matchesSingleSelector(el, rawSel) {
    const s = rawSel.trim();
    if (!s || el.nodeType !== 1) return false;
    // Reject complex pseudo selectors cleanly if unneeded
    if (s.includes(':has(')) return false;

    // Split simple descendant combinators if any
    if (/\s+/.test(s) && !/^\[[^\]]+\]$/.test(s)) {
      // Only split spaces outside `[...]`
      const parts = [];
      let cur = '';
      let inBr = 0;
      for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (ch === '[') inBr++;
        else if (ch === ']') inBr = Math.max(0, inBr - 1);
        if (ch === ' ' && inBr === 0) {
          if (cur.trim()) parts.push(cur.trim());
          cur = '';
        } else {
          cur += ch;
        }
      }
      if (cur.trim()) parts.push(cur.trim());
      if (parts.length > 1) {
        if (!matchesSingleSelector(el, parts[parts.length - 1])) return false;
        let p = el.parentElement;
        for (let idx = parts.length - 2; idx >= 0; idx--) {
          if (parts[idx] === '>') continue;
          while (p && !matchesSingleSelector(p, parts[idx])) {
            p = p.parentElement;
          }
          if (!p) return false;
          p = p.parentElement;
        }
        return true;
      }
    }

    // Parse tag, #id, .class, [attr...]
    let rest = s;
    const tagMatch = rest.match(/^[a-zA-Z0-9-]+/);
    if (tagMatch) {
      if (el.tagName.toLowerCase() !== tagMatch[0].toLowerCase()) return false;
      rest = rest.slice(tagMatch[0].length);
    }
    const idMatches = rest.match(/#[a-zA-Z0-9_-]+/g) || [];
    for (const idm of idMatches) {
      if (el.getAttribute('id') !== idm.slice(1)) return false;
    }
    const attrRe = /\[([a-zA-Z0-9_:-]+)(?:([*^$]?=)["']?([^"'\]]*)["']?)?\]/g;
    let am;
    while ((am = attrRe.exec(rest)) !== null) {
      const [, attrName, op, expected] = am;
      if (!op) {
        if (!el.hasAttribute(attrName)) return false;
      } else {
        const val = el.getAttribute(attrName);
        if (val === null) return false;
        if (op === '=' && val !== expected) return false;
        if (op === '*=' && !val.includes(expected)) return false;
        if (op === '^=' && !val.startsWith(expected)) return false;
        if (op === '$=' && !val.endsWith(expected)) return false;
      }
    }
    const strippedAttrs = rest.replace(attrRe, '').replace(/#[a-zA-Z0-9_-]+/g, '');
    const classMatches = strippedAttrs.match(/\.[a-zA-Z0-9_-]+/g) || [];
    if (classMatches.length > 0) {
      const clsSet = new Set((el.getAttribute('class') || '').split(/\s+/).filter(Boolean));
      for (const cm of classMatches) {
        if (!clsSet.has(cm.slice(1))) return false;
      }
    }
    return true;
  }

  function splitSelectorGroup(selGroup) {
    const out = [];
    let cur = '';
    let br = 0;
    let pr = 0;
    for (let i = 0; i < selGroup.length; i++) {
      const ch = selGroup[i];
      if (ch === '[') br++;
      else if (ch === ']') br = Math.max(0, br - 1);
      else if (ch === '(') pr++;
      else if (ch === ')') pr = Math.max(0, pr - 1);
      if (ch === ',' && br === 0 && pr === 0) {
        if (cur.trim()) out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }

  function matchesSelector(el, selGroup) {
    if (!selGroup || el.nodeType !== 1) return false;
    const parts = splitSelectorGroup(selGroup);
    return parts.some((p) => matchesSingleSelector(el, p));
  }

  function notifyMutation(record) {
    for (const obs of activeObservers) {
      for (const reg of obs.registrations) {
        const { target, opts } = reg;
        if (record.type === 'childList' && opts.childList) {
          if (record.target === target || (opts.subtree && isAncestor(target, record.target))) {
            obs.pending.push(record);
            break;
          }
        } else if (record.type === 'characterData' && opts.characterData) {
          if (record.target === target || (opts.subtree && isAncestor(target, record.target))) {
            obs.pending.push(record);
            break;
          }
        } else if (record.type === 'attributes' && opts.attributes) {
          if (record.target === target || (opts.subtree && isAncestor(target, record.target))) {
            if (!opts.attributeFilter || opts.attributeFilter.includes(record.attributeName)) {
              obs.pending.push(record);
              break;
            }
          }
        }
      }
    }
  }

  function flushObservers(filterFn = null) {
    let fired = 0;
    for (const obs of activeObservers) {
      if (obs.pending.length > 0) {
        const batch = obs.pending.splice(0, obs.pending.length);
        if (!filterFn || filterFn(obs, batch)) {
          fired++;
        }
        obs.cb(batch, obs);
      }
    }
    return fired;
  }

  function isAncestor(anc, node) {
    let cur = node ? node.parentNode : null;
    while (cur) {
      if (cur === anc) return true;
      cur = cur.parentNode;
    }
    return false;
  }

  function flattenTree(root, out = []) {
    out.push(root);
    const kids = root.childNodes || [];
    for (let i = 0; i < kids.length; i++) {
      flattenTree(kids[i], out);
    }
    return out;
  }

  let docRoot = null;

  function createTextNode(text) {
    let val = String(text ?? '');
    const tn = {
      nodeType: 3,
      parentNode: null,
      parentElement: null,
      get isConnected() {
        return isAncestor(docRoot, tn);
      },
      get nodeValue() {
        return val;
      },
      set nodeValue(next) {
        const s = String(next ?? '');
        if (s !== val) {
          val = s;
          notifyMutation({ type: 'characterData', target: tn });
        }
      },
      get textContent() {
        return val;
      },
      set textContent(next) {
        tn.nodeValue = next;
      }
    };
    return tn;
  }

  function createElement(tag) {
    const attrs = new Map();
    const styleObj = {
      removeProperty(k) {
        delete styleObj[k];
      }
    };
    const el = {
      nodeType: 1,
      tagName: String(tag).toUpperCase(),
      style: styleObj,
      childNodes: [],
      parentNode: null,
      parentElement: null,
      complete: true,
      naturalWidth: 16,
      get isConnected() {
        return el === docRoot || isAncestor(docRoot, el);
      },
      get children() {
        return el.childNodes.filter((n) => n.nodeType === 1);
      },
      get firstChild() {
        return el.childNodes[0] || null;
      },
      get firstElementChild() {
        return el.children[0] || null;
      },
      get nextSibling() {
        if (!el.parentNode) return null;
        const idx = el.parentNode.childNodes.indexOf(el);
        return idx >= 0 && idx + 1 < el.parentNode.childNodes.length ? el.parentNode.childNodes[idx + 1] : null;
      },
      get previousElementSibling() {
        if (!el.parentElement) return null;
        const sibs = el.parentElement.children;
        const idx = sibs.indexOf(el);
        return idx > 0 ? sibs[idx - 1] : null;
      },
      get className() {
        return attrs.get('class') || '';
      },
      set className(v) {
        el.setAttribute('class', String(v ?? ''));
      },
      get src() {
        return attrs.get('src') || '';
      },
      set src(v) {
        el.setAttribute('src', String(v ?? ''));
      },
      get lang() {
        return attrs.get('lang') || '';
      },
      set lang(v) {
        el.setAttribute('lang', String(v ?? ''));
      },
      classList: {
        contains: (c) => (el.className || '').split(/\s+/).includes(c),
        add: (c) => {
          const set = new Set((el.className || '').split(/\s+/).filter(Boolean));
          set.add(c);
          el.className = Array.from(set).join(' ');
        },
        remove: (c) => {
          const set = new Set((el.className || '').split(/\s+/).filter(Boolean));
          set.delete(c);
          el.className = Array.from(set).join(' ');
        }
      },
      setAttribute(k, v) {
        const sv = String(v);
        const prev = attrs.get(k);
        attrs.set(k, sv);
        if (prev !== sv) {
          notifyMutation({ type: 'attributes', target: el, attributeName: k });
        }
      },
      getAttribute(k) {
        return attrs.has(k) ? attrs.get(k) : null;
      },
      hasAttribute(k) {
        return attrs.has(k);
      },
      removeAttribute(k) {
        if (attrs.has(k)) {
          attrs.delete(k);
          notifyMutation({ type: 'attributes', target: el, attributeName: k });
        }
      },
      get textContent() {
        let out = '';
        for (const c of el.childNodes) out += c.textContent;
        return out;
      },
      set textContent(v) {
        el.childNodes = [];
        if (v !== '' && v !== null && v !== undefined) {
          el.appendChild(createTextNode(String(v)));
        }
      },
      appendChild(child) {
        if (child.parentNode) child.remove?.();
        child.parentNode = el;
        child.parentElement = el;
        el.childNodes.push(child);
        notifyMutation({ type: 'childList', target: el, addedNodes: [child], removedNodes: [] });
        return child;
      },
      insertBefore(child, refNode) {
        if (!refNode) return el.appendChild(child);
        if (child.parentNode) child.remove?.();
        const idx = el.childNodes.indexOf(refNode);
        child.parentNode = el;
        child.parentElement = el;
        if (idx >= 0) el.childNodes.splice(idx, 0, child);
        else el.childNodes.push(child);
        notifyMutation({ type: 'childList', target: el, addedNodes: [child], removedNodes: [] });
        return child;
      },
      remove() {
        if (!el.parentNode) return;
        const p = el.parentNode;
        const idx = p.childNodes.indexOf(el);
        if (idx >= 0) p.childNodes.splice(idx, 1);
        el.parentNode = null;
        el.parentElement = null;
        notifyMutation({ type: 'childList', target: p, addedNodes: [], removedNodes: [el] });
      },
      contains(other) {
        return other === el || isAncestor(el, other);
      },
      compareDocumentPosition(other) {
        if (other === el) return 0;
        const order = flattenTree(docRoot);
        const ia = order.indexOf(el);
        const ib = order.indexOf(other);
        if (ia === -1 || ib === -1) return 1;
        let mask = ia < ib ? 4 /* FOLLOWING */ : 2 /* PRECEDING */;
        if (isAncestor(el, other)) mask |= 16;
        if (isAncestor(other, el)) mask |= 8;
        return mask;
      },
      matches: (sel) => matchesSelector(el, sel),
      closest(sel) {
        let cur = el;
        while (cur && cur.nodeType === 1) {
          if (matchesSelector(cur, sel)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      querySelectorAll(sel) {
        const res = [];
        function walk(n) {
          for (const c of n.childNodes) {
            if (c.nodeType === 1) {
              if (matchesSelector(c, sel)) res.push(c);
              walk(c);
            }
          }
        }
        walk(el);
        return res;
      },
      querySelector(sel) {
        return el.querySelectorAll(sel)[0] || null;
      },
      getBoundingClientRect: () => ({ width: 16, height: 16, top: 0, left: 0 }),
      addEventListener() {},
      removeEventListener() {}
    };
    return el;
  }

  const documentElement = createElement('html');
  docRoot = documentElement;
  documentElement.setAttribute('lang', initialLang);
  const head = createElement('head');
  const mainScript = createElement('script');
  mainScript.setAttribute('src', 'http://127.0.0.1:41234/main.js?v=2.43.1');
  head.appendChild(mainScript);
  const body = createElement('body');
  documentElement.appendChild(head);
  documentElement.appendChild(body);

  class MockMutationObserver {
    constructor(cb) {
      this.cb = cb;
      this.registrations = [];
      this.pending = [];
    }
    observe(target, opts = {}) {
      this.registrations.push({ target, opts });
      activeObservers.add(this);
    }
    disconnect() {
      this.registrations = [];
      this.pending = [];
      activeObservers.delete(this);
    }
  }

  const NodeFilter = {
    SHOW_ELEMENT: 1,
    SHOW_TEXT: 4,
    FILTER_ACCEPT: 1,
    FILTER_REJECT: 2,
    FILTER_SKIP: 3
  };

  function createTreeWalker(root, whatToShow = 5, filter = null) {
    const acceptFn = typeof filter === 'function' ? filter : filter && typeof filter.acceptNode === 'function' ? (n) => filter.acceptNode(n) : () => 1;
    const accepted = [];
    function visit(node, isRoot) {
      if (!isRoot) {
        const showMatch =
          (node.nodeType === 1 && (whatToShow & 1)) || (node.nodeType === 3 && (whatToShow & 4));
        if (showMatch) {
          const res = acceptFn(node);
          if (res === NodeFilter.FILTER_REJECT) return;
          if (res === NodeFilter.FILTER_ACCEPT) accepted.push(node);
        }
      }
      if (node.nodeType === 1 && node.childNodes) {
        for (let i = 0; i < node.childNodes.length; i++) {
          visit(node.childNodes[i], false);
        }
      }
    }
    visit(root, true);
    let idx = -1;
    const walker = {
      currentNode: root,
      nextNode() {
        idx++;
        if (idx < accepted.length) {
          walker.currentNode = accepted[idx];
          return walker.currentNode;
        }
        return null;
      }
    };
    return walker;
  }

  const docListeners = new Map();
  const document = {
    documentElement,
    head,
    body,
    hidden: false,
    visibilityState: 'visible',
    cookie: '',
    scripts: [mainScript],
    createElement,
    createTextNode,
    createTreeWalker,
    querySelector: (s) => documentElement.querySelector(s),
    querySelectorAll: (s) => documentElement.querySelectorAll(s),
    getElementById: (id) => documentElement.querySelector(`#${id}`),
    addEventListener(ev, fn) {
      if (!docListeners.has(ev)) docListeners.set(ev, new Set());
      docListeners.get(ev).add(fn);
    },
    removeEventListener(ev, fn) {
      docListeners.get(ev)?.delete(fn);
    }
  };

  return {
    document,
    MockMutationObserver,
    NodeFilter,
    flushObservers,
    mutationRecordsQueue
  };
}

// ============================================================================
// 2 & 3. Issue #111 + Usage Quota Limits Translation + Orchestrator 3-Color Icon
// ============================================================================
{
  const cnRuntimeTemplate = fs.readFileSync(path.join(CN_ROOT, 'core', 'runtime.js'), 'utf8');
  const enRuntimeTemplate = fs.readFileSync(path.join(EN_ROOT, 'core', 'runtime.js'), 'utf8');
  const cnI18nDict = JSON.parse(fs.readFileSync(path.join(CN_ROOT, 'core', 'i18n.json'), 'utf8'));

  const dom = createMiniDom('zh-CN');
  const { document, MockMutationObserver, NodeFilter, flushObservers } = dom;

  // Mount realistic Workspace Shell (`conversation-view` + `model-selector-trigger`)
  const appShell = document.createElement('div');
  appShell.setAttribute('id', 'app-root');
  const convView = document.createElement('div');
  convView.setAttribute('data-testid', 'conversation-view');
  const chatMsg = document.createElement('p');
  chatMsg.textContent = 'Orchestrator';
  convView.appendChild(chatMsg);

  const composer = document.createElement('div');
  composer.setAttribute('id', 'antigravity.agentSidePanelInputBox');
  const modelTrigger = document.createElement('button');
  modelTrigger.setAttribute('data-testid', 'model-selector-trigger');
  const trigLabel = document.createElement('span');
  trigLabel.textContent = 'Orchestrator';
  modelTrigger.appendChild(trigLabel);
  composer.appendChild(modelTrigger);

  appShell.appendChild(convView);
  appShell.appendChild(composer);
  document.body.appendChild(appShell);

  // Official host catalogs (`/i18n/en.json` & `/i18n/zh-CN.json`): simulate reality where `Usage` & `$1% left`
  // exist in official catalogs, while `Orchestrator`, `Weekly limit`, `5h limit`, `Gemini Models`, and
  // `Claude and GPT models` are absent from official `chrome.i18n` catalogs!
  const mockOfficialEn = {
    msg_usage: { message: 'Usage' },
    msg_pct_left: { message: '$1% left' },
    msg_orch_settings: { message: 'Orchestrator Settings' }
  };
  const mockOfficialZh = {
    msg_usage: { message: '用量' },
    msg_pct_left: { message: '剩余 $1%' },
    msg_orch_settings: { message: '编排器设置' }
  };

  const storageMap = new Map([['agy.locale', 'zh-CN']]);
  const localStore = new Map();

  const mockWin = {
    __APP_CONFIG__: { productName: 'antigravity', appVersion: '2.43.1' },
    performance: { now: () => 50 },
    history: { pushState() {}, replaceState() {}, state: null },
    location: { href: 'http://127.0.0.1:41234/c/test', origin: 'http://127.0.0.1:41234', protocol: 'http:', pathname: '/c/test', search: '' },
    navigator: { platform: 'Win32', userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', language: 'zh-CN' },
    document,
    MutationObserver: MockMutationObserver,
    NodeFilter,
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3, DOCUMENT_POSITION_FOLLOWING: 4 },
    HTMLElement: Object,
    Element: Object,
    CSSStyleSheet: undefined,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    getComputedStyle: () => ({ getPropertyValue: () => '', marginInlineEnd: '0px', marginRight: '0px' }),
    requestAnimationFrame: (fn) => {
      fn();
      return 1;
    },
    cancelAnimationFrame() {},
    queueMicrotask,
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval() {},
    addEventListener() {},
    removeEventListener() {},
    localStorage: {
      getItem: (k) => (localStore.has(k) ? localStore.get(k) : null),
      setItem: (k, v) => localStore.set(k, String(v)),
      removeItem: (k) => localStore.delete(k)
    },
    nativeStorage: {
      getItems: () => Promise.resolve({ 'agy.locale': 'zh-CN' }),
      updateItems: () => Promise.resolve(),
      onChanged: () => () => {}
    },
    chrome: {
      i18n: {
        getUILanguage: () => document.documentElement.getAttribute('lang') || 'zh-CN',
        getMessage(id) {
          return mockOfficialZh[id]?.message || '';
        }
      }
    },
    fetch: async (url) => ({
      ok: true,
      json: async () => (String(url).includes('/en.json') ? mockOfficialEn : mockOfficialZh)
    })
  };
  mockWin.window = mockWin;
  mockWin.self = mockWin;
  mockWin.top = mockWin;
  mockWin.globalThis = mockWin;

  const bootPayload = {
    version: '6.5.1-test',
    enabled: true,
    preset: 'morandi',
    darkPreset: 'onyx',
    followSystem: false,
    installedLocale: 'zh-CN',
    uiLang: 'target',
    modules: { i18n: true, perfShield: true, contextMenu: true, quotaBar: false, tokenAnalytics: false, cjkTildeFix: false },
    i18nDict: cnI18nDict,
    i18nCustomSlot: {
      customEntryCount: 0,
      parseErrors: [],
      packLayer: { terms: {}, byZh: {}, byEn: {} },
      overrideLayer: { terms: {}, byZh: {}, byEn: {} }
    }
  };

  const hydratedCn = cnRuntimeTemplate.replace(
    '})(__AG_BOOT_PAYLOAD__);',
    () => `})(${JSON.stringify(bootPayload)});`
  );
  const ctx = vm.createContext(mockWin);
  vm.runInContext(hydratedCn, ctx, { filename: 'runtime.cn.v651.js' });
  await new Promise((r) => setTimeout(r, 20));

  // Verify full-page DOM observer stays strictly SUSPENDED under native zh-CN, and chat message is UNTOUCHED!
  assert.equal(mockWin.__ag_i18n_dom_scanning_active, false, 'Full-body DOM i18n observer must remain suspended');
  assert.equal(mockWin.__ag_i18n_targeted_polish_active, true, 'Targeted native polish micro-overlay must be active');
  assert.equal(chatMsg.textContent, 'Orchestrator', 'Conversation prose MUST NOT be translated by targeted polish');
  // Meanwhile, bottom composer trigger `[data-testid="model-selector-trigger"]` MUST translate `Orchestrator` -> `编排器`!
  assert.equal(trigLabel.textContent, '编排器', 'Composer model-selector-trigger must translate Orchestrator -> 编排器');

  // Helper to build a realistic Model Selector Menu Portal (with Gemini & Claude peer icons + iconless Orchestrator row + Usage card)
  function buildModelMenuAndUsagePortal() {
    const portalWrap = document.createElement('div');
    portalWrap.setAttribute('data-radix-popper-content-wrapper', '');
    const menu = document.createElement('div');
    menu.setAttribute('role', 'menu');

    const makePeerModelRow = (name, checked = false) => {
      const row = document.createElement('div');
      row.setAttribute('role', 'menuitemradio');
      row.setAttribute('aria-checked', checked ? 'true' : 'false');
      const iconSlot = document.createElement('span');
      iconSlot.className = 'w-4 h-4 shrink-0 inline-flex';
      const img = document.createElement('img');
      img.className = 'w-4 h-4';
      img.src = 'assets/gemini.png';
      iconSlot.appendChild(img);
      const label = document.createElement('span');
      label.textContent = name;
      row.appendChild(iconSlot);
      row.appendChild(label);
      return row;
    };

    const geminiRow = makePeerModelRow('Gemini Neon', false);
    const claudeRow = makePeerModelRow('Claude Sonnet 5.5', true);

    // Orchestrator row WITHOUT native icon (simulating Desktop 2.43.1 missing icon + Issue #111 untranslated label)
    const orchRow = document.createElement('div');
    orchRow.setAttribute('role', 'menuitemradio');
    orchRow.setAttribute('aria-checked', 'false');
    const orchTitle = document.createElement('span');
    orchTitle.textContent = 'Orchestrator';
    const orchSub = document.createElement('span');
    orchSub.textContent = 'Gemini Neon';
    orchRow.appendChild(orchTitle);
    orchRow.appendChild(orchSub);

    // Screenshot Usage Quota Section (`Gemini Models` / `Weekly limit` / `5h limit` / `Claude and GPT models`)
    const usageCard = document.createElement('div');
    usageCard.setAttribute('data-testid', 'models-quota-section');
    const gHdr = document.createElement('div');
    gHdr.textContent = 'Gemini Models';
    const gWeekly = document.createElement('span');
    gWeekly.textContent = 'Weekly limit';
    const g5h = document.createElement('span');
    g5h.textContent = '5h limit';
    const cHdr = document.createElement('div');
    cHdr.textContent = 'Claude and GPT models';
    const cWeekly = document.createElement('span');
    cWeekly.textContent = 'Weekly limit';
    const c5h = document.createElement('span');
    c5h.textContent = '5h limit';
    const pctLeft = document.createElement('span');
    pctLeft.textContent = '剩余 100%';
    usageCard.appendChild(gHdr);
    usageCard.appendChild(gWeekly);
    usageCard.appendChild(g5h);
    usageCard.appendChild(cHdr);
    usageCard.appendChild(cWeekly);
    usageCard.appendChild(c5h);
    usageCard.appendChild(pctLeft);

    menu.appendChild(geminiRow);
    menu.appendChild(claudeRow);
    menu.appendChild(orchRow);
    portalWrap.appendChild(menu);
    portalWrap.appendChild(usageCard);
    return { portalWrap, menu, orchRow, orchTitle, gHdr, gWeekly, g5h, cHdr, cWeekly, c5h, pctLeft };
  }

  // Mount portal dynamically onto `document.body` (simulating user clicking model selector / opening Usage popover)
  const ui = buildModelMenuAndUsagePortal();
  document.body.appendChild(ui.portalWrap);
  flushObservers();
  await new Promise((r) => setTimeout(r, 10));

  // Verify Issue #111 + Screenshot Usage Quota Limit Translations!
  assert.equal(ui.orchTitle.textContent, '编排器', 'Issue #111: Model menu Orchestrator row must translate to 编排器');
  assert.equal(ui.gHdr.textContent, 'Gemini 模型', 'Usage section "Gemini Models" must translate to "Gemini 模型"');
  assert.equal(ui.cHdr.textContent, 'Claude 与 GPT 模型', 'Usage section "Claude and GPT models" must translate to "Claude 与 GPT 模型"');
  assert.equal(ui.gWeekly.textContent, '每周限额', 'Usage section "Weekly limit" must translate to "每周限额"');
  assert.equal(ui.g5h.textContent, '5 小时限额', 'Usage section "5h limit" must translate to "5 小时限额"');
  assert.equal(ui.cWeekly.textContent, '每周限额');
  assert.equal(ui.c5h.textContent, '5 小时限额');
  assert.equal(ui.pctLeft.textContent, '剩余 100%');

  // Verify Orchestrator 3-color pure-vector icon was automatically backfilled and cloned peer slot geometry!
  const injectedIcons = ui.orchRow.querySelectorAll('[data-ag-orch-icon="1"]');
  assert.equal(injectedIcons.length, 1, 'Must backfill exactly 1 Orchestrator 3-color vector icon');
  assert.ok(injectedIcons[0].src.startsWith('data:image/svg+xml,'), 'Injected Orchestrator icon must use pure-vector SVG Data URI');
  assert.ok(injectedIcons[0].src.includes('%23D97757') && injectedIcons[0].src.includes('%2310A37F'), 'SVG must contain official #D97757 & #10A37F crescent colors');
  const injectedSlot = ui.orchRow.querySelector('[data-ag-orch-icon-slot="1"]');
  assert.ok(injectedSlot, 'Must replicate peer dedicated icon wrapper slot');
  assert.equal(injectedSlot.className, 'w-4 h-4 shrink-0 inline-flex', 'Must inherit exact peer slot classes for alignment');

  // Verify Chuanban's Switch Boundary Rule:
  // When user turns OFF "Custom i18n Polish" (`polishOn === false`), patch MUST yield 100% to official native strings!
  mockWin.__ag_set_i18n_polish_fn(false, true);
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(mockWin.__ag_i18n_targeted_polish_active, false, 'Targeted polish overlay must stop when polish switch is OFF');
  assert.equal(trigLabel.textContent, 'Orchestrator', 'Polish OFF must restore trigger back to official "Orchestrator"');
  assert.equal(ui.orchTitle.textContent, 'Orchestrator', 'Polish OFF must restore menu row back to official "Orchestrator"');
  assert.equal(ui.gHdr.textContent, 'Gemini Models', 'Polish OFF must restore "Gemini Models" to official untouched string');
  assert.equal(ui.cHdr.textContent, 'Claude and GPT models', 'Polish OFF must restore "Claude and GPT models"');
  assert.equal(ui.gWeekly.textContent, 'Weekly limit', 'Polish OFF must restore "Weekly limit"');
  assert.equal(ui.g5h.textContent, '5h limit', 'Polish OFF must restore "5h limit"');
  assert.equal(trigLabel.hasAttribute('data-ag-model-key'), false, 'B3: Polish OFF must clear data-ag-model-key on trigger');
  assert.equal(ui.orchTitle.hasAttribute('data-ag-model-key'), false, 'B3: Polish OFF must clear data-ag-model-key on menu row');

  // Turning "Custom i18n Polish" back ON immediately re-translates mounted surfaces!
  mockWin.__ag_set_i18n_polish_fn(true, true);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(ui.orchTitle.textContent, '编排器');
  assert.equal(ui.gWeekly.textContent, '每周限额');
  assert.equal(ui.g5h.textContent, '5 小时限额');
  assert.equal(trigLabel.getAttribute('data-ag-model-key'), 'orchestrator');

  // B3 Adversarial Test: React mutates existing trigger text node in-place from "编排器" -> "Gemini Carbon"
  trigLabel.firstChild.nodeValue = 'Gemini Carbon';
  flushObservers();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(trigLabel.textContent, 'Gemini Carbon');
  assert.equal(
    trigLabel.hasAttribute('data-ag-model-key'),
    false,
    'B3: Switching model in-place from Orchestrator -> Gemini Carbon MUST purge stale data-ag-model-key'
  );
  assert.equal(
    modelTrigger.querySelectorAll('[data-ag-orch-icon="1"]').length,
    0,
    'B3: Switching model to Gemini Carbon MUST NOT leave or inject Orchestrator icon on trigger'
  );

  // B2 Adversarial Test: Cold-boot empty `#root` mounted AFTER runtime startup, then populated with
  // `conversation-view` + Monaco autocomplete `[role="listbox"]` -> streaming 20 chat tokens MUST trigger 0 observer callbacks!
  const coldRoot = document.createElement('div');
  coldRoot.setAttribute('id', 'root');
  document.body.appendChild(coldRoot);
  flushObservers();
  const lateConv = document.createElement('div');
  lateConv.setAttribute('data-testid', 'conversation-view');
  const monacoEd = document.createElement('div');
  monacoEd.className = 'monaco-editor';
  const suggestListbox = document.createElement('div');
  suggestListbox.setAttribute('role', 'listbox');
  monacoEd.appendChild(suggestListbox);
  coldRoot.appendChild(lateConv);
  coldRoot.appendChild(monacoEd);
  flushObservers(); // drain initial body childList notification

  for (let tok = 0; tok < 20; tok++) {
    const span = document.createElement('span');
    span.textContent = `Orchestrator Weekly limit token ${tok}`;
    lateConv.appendChild(span);
    span.firstChild.nodeValue = `Orchestrator Weekly limit token ${tok} streamed`;
    const item = document.createElement('div');
    item.setAttribute('role', 'option');
    item.textContent = 'Orchestrator';
    suggestListbox.appendChild(item);
  }
  // Filter for any non-body/non-documentElement subtree observer (targetedSubtreeObs & orchSubtreeObs):
  // verifies neither cold-boot `#root` nor Monaco's internal `[role="listbox"]` was ever subscribed!
  const i18nAndOrchCallbacks = flushObservers((obs) =>
    obs.registrations.some(
      (r) => Boolean(r.opts?.subtree) && r.target !== document.body && r.target !== document.documentElement
    )
  );
  assert.equal(
    i18nAndOrchCallbacks,
    0,
    'B2: Streaming tokens in conversation-view & Monaco suggest [role="listbox"] MUST fire ZERO i18n/icon observer callbacks!'
  );

  // Verify `user/i18n.override.json` Personal Override works on `Orchestrator` & `Weekly limit` under native zh-CN,
  // AND Orchestrator 3-color icon STILL recognizes the row even under a custom user label!
  ui.portalWrap.remove();
  const bootWithOverride = {
    ...bootPayload,
    i18nCustomSlot: {
      customEntryCount: 2,
      parseErrors: [],
      packLayer: { terms: {}, byZh: {}, byEn: {} },
      overrideLayer: {
        terms: {},
        byZh: {},
        byEn: {
          Orchestrator: '首席总编排',
          'Weekly limit': '周度配额上限'
        }
      }
    }
  };
  vm.runInContext(
    cnRuntimeTemplate.replace('})(__AG_BOOT_PAYLOAD__);', () => `})(${JSON.stringify(bootWithOverride)});`),
    ctx,
    { filename: 'runtime.cn.v651.override.js' }
  );
  await new Promise((r) => setTimeout(r, 15));

  const uiCustom = buildModelMenuAndUsagePortal();
  document.body.appendChild(uiCustom.portalWrap);
  flushObservers();
  await new Promise((r) => setTimeout(r, 15));

  assert.equal(uiCustom.orchTitle.textContent, '首席总编排', 'user/i18n.override.json must override Orchestrator in model menu');
  assert.equal(uiCustom.gWeekly.textContent, '周度配额上限', 'user/i18n.override.json must override Weekly limit in Usage card');
  assert.equal(
    uiCustom.orchRow.querySelectorAll('[data-ag-orch-icon="1"]').length,
    1,
    'Orchestrator 3-color icon must still mount accurately when user/i18n.override.json renames Orchestrator'
  );

  // Verify Auto-Yield Guard: if a future Antigravity release natively renders an icon on the Orchestrator row,
  // our icon guard MUST automatically yield (0 duplicate icons)!
  const nativeOrchMenu = document.createElement('div');
  nativeOrchMenu.setAttribute('role', 'menu');
  const peerR = document.createElement('div');
  peerR.setAttribute('role', 'menuitemradio');
  const peerImg = document.createElement('img');
  peerImg.src = 'assets/gemini.png';
  const peerSpan = document.createElement('span');
  peerSpan.textContent = 'Gemini Carbon';
  peerR.appendChild(peerImg);
  peerR.appendChild(peerSpan);

  const futureOrchRow = document.createElement('div');
  futureOrchRow.setAttribute('role', 'menuitemradio');
  const futureNativeSvg = document.createElement('svg');
  futureNativeSvg.appendChild(document.createElement('circle'));
  const futureOrchSpan = document.createElement('span');
  futureOrchSpan.textContent = 'Orchestrator';
  futureOrchRow.appendChild(futureNativeSvg);
  futureOrchRow.appendChild(futureOrchSpan);

  nativeOrchMenu.appendChild(peerR);
  nativeOrchMenu.appendChild(futureOrchRow);
  document.body.appendChild(nativeOrchMenu);
  flushObservers();
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(
    futureOrchRow.querySelectorAll('[data-ag-orch-icon="1"]').length,
    0,
    'Must auto-yield and inject 0 duplicate icons when host natively provides an Orchestrator icon'
  );

  // Real Antigravity 2.43.1 DOM Regression:
  // Peers render bare `<img data-testid="model-selector-icon">` (hasDedicatedSlot === false),
  // while Orchestrator rows (submenu & direct leaf "Orchestrator (Neon)/(Carbon)") reserve an empty
  // `<span class="inline-block shrink-0" style="width:14px;height:14px"></span>` spacer before the title.
  // Must reuse that native spacer in-place (keeping child count === 2) instead of inserting a duplicate sibling!
  const real2431Menu = document.createElement('div');
  real2431Menu.setAttribute('role', 'menu');

  const realPeerRow = document.createElement('div');
  realPeerRow.setAttribute('role', 'menuitem');
  realPeerRow.setAttribute('data-testid', 'model-selector-effort-group-row');
  const realPeerFlex = document.createElement('span');
  realPeerFlex.className = 'flex items-center gap-1.5 min-w-0 flex-1 truncate';
  const realPeerImg = document.createElement('img');
  realPeerImg.setAttribute('data-testid', 'model-selector-icon');
  realPeerImg.className = 'shrink-0 object-contain select-none';
  realPeerImg.style.width = '14px';
  realPeerImg.style.height = '14px';
  realPeerImg.src = 'assets/gemini.svg';
  const realPeerLbl = document.createElement('span');
  realPeerLbl.textContent = 'Gemini Carbon';
  realPeerFlex.appendChild(realPeerImg);
  realPeerFlex.appendChild(realPeerLbl);
  realPeerRow.appendChild(realPeerFlex);

  const realOrchRow = document.createElement('div');
  realOrchRow.setAttribute('role', 'menuitem');
  realOrchRow.setAttribute('data-testid', 'model-selector-orchestrator');
  const realOrchFlex = document.createElement('span');
  realOrchFlex.className = 'flex items-center gap-1.5 min-w-0 flex-1 truncate';
  const realOrchSpacer = document.createElement('span');
  realOrchSpacer.className = 'inline-block shrink-0';
  realOrchSpacer.style.width = '14px';
  realOrchSpacer.style.height = '14px';
  const realOrchLbl = document.createElement('span');
  realOrchLbl.textContent = 'Orchestrator (Neon)';
  realOrchFlex.appendChild(realOrchSpacer);
  realOrchFlex.appendChild(realOrchLbl);
  realOrchRow.appendChild(realOrchFlex);

  real2431Menu.appendChild(realPeerRow);
  real2431Menu.appendChild(realOrchRow);
  document.body.appendChild(real2431Menu);
  flushObservers();
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(
    realOrchFlex.children.length,
    2,
    '2.43.1 regression: must reuse native 14x14 spacer span in-place rather than inserting a 3rd sibling that shifts icon right'
  );
  assert.equal(realOrchSpacer.children.length, 1, '2.43.1 regression: native 14x14 spacer span must contain the injected icon');
  assert.equal(
    realOrchSpacer.children[0].getAttribute('data-ag-orch-icon'),
    '1',
    '2.43.1 regression: injected <img> must sit directly inside native spacer span'
  );
  assert.equal(realOrchSpacer.getAttribute('data-ag-orch-filled-slot'), '1');
  assert.equal(realOrchSpacer.style.display, 'inline-flex');

  // Adversarial Negative Guard (Opus audit):
  // 1) Left radio-check slot at index 0 MUST NOT be hijacked even when no unchecked peer exists;
  // 2) Thin non-icon spacer (4x14) MUST NOT be hijacked.
  const advMenu = document.createElement('div');
  advMenu.setAttribute('role', 'menu');
  const checkedPeer = document.createElement('div');
  checkedPeer.setAttribute('role', 'menuitemradio');
  checkedPeer.setAttribute('aria-checked', 'true');
  const peerCheckSlot = document.createElement('span');
  peerCheckSlot.className = 'slot-a';
  peerCheckSlot.style.width = '14px';
  peerCheckSlot.style.height = '14px';
  const peerCheckSvg = document.createElement('svg');
  peerCheckSvg.appendChild(document.createElement('path'));
  peerCheckSlot.appendChild(peerCheckSvg);
  const checkedPeerImg = document.createElement('img');
  checkedPeerImg.style.width = '14px';
  checkedPeerImg.style.height = '14px';
  checkedPeerImg.src = 'assets/claude.svg';
  const checkedPeerLbl = document.createElement('span');
  checkedPeerLbl.textContent = 'Claude Opus 5.5';
  checkedPeer.appendChild(peerCheckSlot);
  checkedPeer.appendChild(checkedPeerImg);
  checkedPeer.appendChild(checkedPeerLbl);

  const orchRadioRow = document.createElement('div');
  orchRadioRow.setAttribute('role', 'menuitemradio');
  orchRadioRow.setAttribute('aria-checked', 'false');
  const orchCheckSlot = document.createElement('span');
  orchCheckSlot.className = 'slot-a';
  orchCheckSlot.style.width = '14px';
  orchCheckSlot.style.height = '14px';
  const orchRadioLbl = document.createElement('span');
  orchRadioLbl.textContent = 'Orchestrator (Carbon)';
  orchRadioRow.appendChild(orchCheckSlot);
  orchRadioRow.appendChild(orchRadioLbl);

  advMenu.appendChild(checkedPeer);
  advMenu.appendChild(orchRadioRow);
  document.body.appendChild(advMenu);
  flushObservers();
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(
    orchCheckSlot.children.length,
    0,
    'Opus guard: empty left radio-check slot (index 0 vs peer icon index 1) MUST NOT be hijacked for Orchestrator icon'
  );
  assert.equal(
    orchRadioRow.children.length,
    3,
    'Opus guard: Orchestrator icon must be inserted between radio-check slot and title'
  );
  assert.equal(orchRadioRow.children[1].getAttribute('data-ag-orch-icon'), '1');

  const thinMenu = document.createElement('div');
  thinMenu.setAttribute('role', 'menu');
  const thinPeer = document.createElement('div');
  thinPeer.setAttribute('role', 'menuitem');
  const thinPeerImg = document.createElement('img');
  thinPeerImg.style.width = '14px';
  thinPeerImg.style.height = '14px';
  thinPeerImg.src = 'assets/gemini.svg';
  const thinPeerLbl = document.createElement('span');
  thinPeerLbl.textContent = 'Gemini Hydrogen';
  thinPeer.appendChild(thinPeerImg);
  thinPeer.appendChild(thinPeerLbl);

  const thinOrch = document.createElement('div');
  thinOrch.setAttribute('role', 'menuitem');
  const thinSpacer = document.createElement('span');
  thinSpacer.style.width = '4px';
  thinSpacer.style.height = '14px';
  const thinOrchLbl = document.createElement('span');
  thinOrchLbl.textContent = 'Orchestrator';
  thinOrch.appendChild(thinSpacer);
  thinOrch.appendChild(thinOrchLbl);
  thinMenu.appendChild(thinPeer);
  thinMenu.appendChild(thinOrch);
  document.body.appendChild(thinMenu);
  flushObservers();
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(thinSpacer.children.length, 0, 'Opus guard: thin 4x14 non-icon spacer MUST NOT be hijacked');
  assert.equal(thinOrch.querySelectorAll('[data-ag-orch-icon="1"]').length, 1);

  // Verify cleanup cleanly restores reused 2.43.1 native spacer without losing native inline width/height!
  mockWin.__ag_orch_icon_cleanup();
  assert.equal(realOrchSpacer.children.length, 0, 'Cleanup must remove injected icon from reused 2.43.1 spacer');
  assert.equal(realOrchSpacer.hasAttribute('data-ag-orch-filled-slot'), false);
  assert.equal(realOrchSpacer.style.width, '14px', 'Cleanup must preserve native spacer width');
  assert.equal(realOrchSpacer.style.height, '14px', 'Cleanup must preserve native spacer height');

  // Real Antigravity 2.43.1 Conversation Page (`/c/...`) Cold-Boot Regression:
  // On conversation pages, the composer (`agent-input-box` -> `#antigravity.agentSidePanelInputBox` ->
  // `model-selector-trigger`) is nested INSIDE `[data-testid="conversation-view"]`.
  // Verify targeted native zh-CN polish + cold-boot Orchestrator 3-color icon work WITHOUT prior peer sampling,
  // while sibling chat messages stay untouched and streaming tokens trigger 0 non-body subtree callbacks.
  {
    const convDom = createMiniDom('zh-CN');
    const cDoc = convDom.document;
    const cConvView = cDoc.createElement('div');
    cConvView.setAttribute('data-testid', 'conversation-view');
    const cChatMsg = cDoc.createElement('p');
    cChatMsg.textContent = 'Orchestrator';
    cConvView.appendChild(cChatMsg);

    const cInputBox = cDoc.createElement('div');
    cInputBox.setAttribute('data-testid', 'agent-input-box');
    const cComposer = cDoc.createElement('div');
    cComposer.setAttribute('id', 'antigravity.agentSidePanelInputBox');
    const cTrigger = cDoc.createElement('button');
    cTrigger.setAttribute('data-testid', 'model-selector-trigger');
    cTrigger.className = 'flex items-center h-7 gap-1 rounded-full pl-2 [&:has(>[data-icon]:first-child)]:pl-1.5 pr-1';
    const cTrigLabel = cDoc.createElement('span');
    cTrigLabel.setAttribute('data-testid', 'model-selector-trigger-label');
    const cTrigNameNode = cDoc.createTextNode('Orchestrator');
    const cTrigSuffix = cDoc.createElement('span');
    cTrigSuffix.className = 'opacity-70';
    cTrigSuffix.textContent = ' Gemini Neon 高';
    cTrigLabel.appendChild(cTrigNameNode);
    cTrigLabel.appendChild(cTrigSuffix);
    cTrigger.appendChild(cTrigLabel);
    cComposer.appendChild(cTrigger);
    cInputBox.appendChild(cComposer);
    cConvView.appendChild(cInputBox);
    cDoc.body.appendChild(cConvView);

    const cWin = {
      ...mockWin,
      document: cDoc,
      MutationObserver: convDom.MockMutationObserver,
      NodeFilter: convDom.NodeFilter,
      // Use async rAF so scheduleOrchIconScan() doesn't overwrite orchRafId with 1 after synchronous callback completion
      requestAnimationFrame: (fn) => {
        queueMicrotask(fn);
        return 1;
      }
    };
    cWin.window = cWin;
    cWin.self = cWin;
    cWin.top = cWin;
    cWin.globalThis = cWin;

    vm.runInContext(
      cnRuntimeTemplate.replace('})(__AG_BOOT_PAYLOAD__);', () => `})(${JSON.stringify(bootPayload)});`),
      vm.createContext(cWin),
      { filename: 'runtime.cn.v652.conv-nested.js' }
    );
    await new Promise((r) => setTimeout(r, 20));

    // 1. Trigger translates while sibling chat message stays untouched
    assert.equal(cWin.__ag_i18n_dom_scanning_active, false, 'Full-body DOM observer must stay suspended on /c/...');
    assert.equal(cWin.__ag_i18n_targeted_polish_active, true, 'Targeted polish must stay active on /c/...');
    assert.equal(
      cTrigLabel.textContent,
      '编排器 Gemini Neon 高',
      '2.43.1 conv-nested model-selector-trigger must translate Orchestrator -> 编排器'
    );
    assert.equal(cChatMsg.textContent, 'Orchestrator', 'Sibling chat prose inside conversation-view MUST NOT be translated');

    // 2. Cold-boot 3-color Orchestrator SVG icon mounts immediately without prior peer-model sampling
    const cColdIcons = cTrigger.querySelectorAll('[data-ag-orch-icon="1"]');
    assert.equal(cColdIcons.length, 1, '2.43.1 conv-nested trigger must mount cold-boot Orchestrator icon');
    assert.equal(cColdIcons[0].style.width, '14px');
    assert.equal(cColdIcons[0].style.height, '14px');
    assert.equal(cColdIcons[0].className, 'shrink-0 object-contain select-none');
    assert.equal(
      cColdIcons[0].hasAttribute('data-icon'),
      true,
      'Trigger leading icon must carry data-icon to activate native [&:has(>[data-icon]:first-child)]:pl-1.5 balance'
    );
    assert.equal(cColdIcons[0].style.marginInlineEnd || '', '', 'Must not add extra marginInlineEnd on gap-1 trigger');

    // 3. Streaming 20 tokens inside conversation-view triggers 0 non-body subtree observer callbacks
    convDom.flushObservers();
    for (let tok = 0; tok < 20; tok++) {
      const span = cDoc.createElement('span');
      span.textContent = `Orchestrator token ${tok}`;
      cConvView.appendChild(span);
      span.firstChild.nodeValue = `Orchestrator token ${tok} streamed`;
    }
    const cStreamCallbacks = convDom.flushObservers((obs) =>
      obs.registrations.some(
        (r) => Boolean(r.opts?.subtree) && r.target !== cDoc.body && r.target !== cDoc.documentElement
      )
    );
    assert.equal(
      cStreamCallbacks,
      0,
      '2.43.1 conv-nested trigger observation MUST NOT fire on sibling conversation-view streaming tokens'
    );

    // 4. In-place switch from Orchestrator -> Gemini Carbon clears data-ag-model-key & removes icon
    cTrigNameNode.nodeValue = 'Gemini Carbon';
    convDom.flushObservers();
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(cTrigLabel.hasAttribute('data-ag-model-key'), false, 'Switching to Gemini Carbon must clear data-ag-model-key');
    assert.equal(cTrigger.querySelectorAll('[data-ag-orch-icon="1"]').length, 0, 'Switching to Gemini Carbon must remove orch icon');

    // 5. In-place switch back to Orchestrator re-translates and restores icon
    cTrigNameNode.nodeValue = 'Orchestrator';
    convDom.flushObservers();
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(cTrigLabel.textContent, '编排器 Gemini Neon 高', 'Switching back to Orchestrator must re-translate');
    assert.equal(cTrigger.querySelectorAll('[data-ag-orch-icon="1"]').length, 1, 'Switching back to Orchestrator must restore orch icon');

    // 6. Polish OFF restores English cleanly; teardown leaves 0 residual icon DOM
    cWin.__ag_set_i18n_polish_fn(false, true);
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(
      cTrigLabel.textContent,
      'Orchestrator Gemini Neon 高',
      'Polish OFF must restore conversation-nested trigger to official English string'
    );
    cWin.__ag_orch_icon_cleanup();
    assert.equal(cTrigger.querySelectorAll('[data-ag-orch-icon="1"]').length, 0, 'Cleanup must leave 0 residual icon DOM on trigger');
  }

  // Regression: Native zh-CN model-selector hover tooltips (`[role="tooltip"]` + bare Floating UI portal),
  // Hydrogen / dynamic model description templates, server-side Chinese pass-through, `byEn` override,
  // plugin tooltip & mention-menu isolation, zero conversation-view observer overhead, Polish OFF restore & cleanup.
  {
    const ttDom = createMiniDom('zh-CN');
    const tDoc = ttDom.document;
    const origAdd = tDoc.addEventListener.bind(tDoc);
    const origRemove = tDoc.removeEventListener.bind(tDoc);
    const pointeroverListeners = new Set();
    tDoc.addEventListener = (ev, fn, opts) => {
      if (ev === 'pointerover') pointeroverListeners.add(fn);
      return origAdd(ev, fn, opts);
    };
    tDoc.removeEventListener = (ev, fn, opts) => {
      if (ev === 'pointerover') pointeroverListeners.delete(fn);
      return origRemove(ev, fn, opts);
    };

    const tConvView = tDoc.createElement('div');
    tConvView.setAttribute('data-testid', 'conversation-view');
    const tChatMsg = tDoc.createElement('p');
    tChatMsg.textContent = 'For most deep reasoning and complex problems';
    tConvView.appendChild(tChatMsg);
    tDoc.body.appendChild(tConvView);

    const tWin = {
      ...mockWin,
      document: tDoc,
      MutationObserver: ttDom.MockMutationObserver,
      NodeFilter: ttDom.NodeFilter
    };
    tWin.window = tWin;
    tWin.self = tWin;
    tWin.top = tWin;
    tWin.globalThis = tWin;

    const ttBoot = {
      ...bootPayload,
      i18nCustomSlot: {
        customEntryCount: 2,
        parseErrors: [],
        packLayer: { terms: {}, byZh: {}, byEn: {} },
        overrideLayer: {
          terms: {},
          byZh: {},
          byEn: {
            'For your hardest, long-horizon tasks': '自定义：超难长周期任务',
            'The original Gemini 4 model for advanced workflows': 'The original Gemini 4 model for advanced workflows'
          }
        }
      }
    };

    vm.runInContext(
      cnRuntimeTemplate.replace('})(__AG_BOOT_PAYLOAD__);', () => `})(${JSON.stringify(ttBoot)});`),
      vm.createContext(tWin),
      { filename: 'runtime.cn.tooltip-portal.js' }
    );
    await new Promise((r) => setTimeout(r, 20));

    assert.equal(tWin.__ag_i18n_dom_scanning_active, false, 'Full-body DOM observer must stay suspended');
    assert.equal(tWin.__ag_i18n_targeted_polish_active, true, 'Targeted polish overlay must be active');
    assert.ok(pointeroverListeners.size >= 1, 'Targeted polish must bind pointerover for hover tooltip portals');

    // 1. `[role="tooltip"]` portal with existing dictionary entry (Neon)
    const roleTt = tDoc.createElement('div');
    roleTt.setAttribute('role', 'tooltip');
    roleTt.textContent = 'For most deep reasoning and complex problems';
    tDoc.body.appendChild(roleTt);

    // 2. Bare Floating UI portal child (without `role="tooltip"`) for Hydrogen
    const floatPortal = tDoc.createElement('div');
    floatPortal.setAttribute('data-floating-ui-portal', '');
    tDoc.body.appendChild(floatPortal);
    ttDom.flushObservers();
    const bareFloatTt = tDoc.createElement('div');
    bareFloatTt.textContent = 'The precursor to Helium for speed and efficiency';
    floatPortal.appendChild(bareFloatTt);

    // 3. Dynamic model description templates
    const dynPrecursorTt = tDoc.createElement('div');
    dynPrecursorTt.setAttribute('role', 'tooltip');
    dynPrecursorTt.textContent = 'The precursor to Argon for speed and efficiency';
    tDoc.body.appendChild(dynPrecursorTt);

    const dynBetterTt = tDoc.createElement('div');
    dynBetterTt.setAttribute('role', 'tooltip');
    dynBetterTt.textContent = 'Use Helium for better quality with lower quota usage.';
    tDoc.body.appendChild(dynBetterTt);

    // 4. Server-side Chinese pass-through
    const zhNativeTt = tDoc.createElement('div');
    zhNativeTt.setAttribute('role', 'tooltip');
    zhNativeTt.textContent = '适用于大多数深度推理与复杂问题';
    tDoc.body.appendChild(zhNativeTt);

    // 5. `user/i18n.override.json` `byEn` custom Chinese & explicit English lock
    const ovrZhTt = tDoc.createElement('div');
    ovrZhTt.setAttribute('role', 'tooltip');
    ovrZhTt.textContent = 'For your hardest, long-horizon tasks';
    tDoc.body.appendChild(ovrZhTt);

    const ovrEnLockTt = tDoc.createElement('div');
    ovrEnLockTt.setAttribute('role', 'tooltip');
    ovrEnLockTt.textContent = 'The original Gemini 4 model for advanced workflows';
    tDoc.body.appendChild(ovrEnLockTt);

    // 6. Strictly excluded surfaces: plugin tooltip, `[data-ag-plugin-ui]`, and `[data-mention-menu]`
    const pluginTt = tDoc.createElement('div');
    pluginTt.setAttribute('id', 'ag-live-metrics-tooltip');
    pluginTt.textContent = 'For most deep reasoning and complex problems';
    tDoc.body.appendChild(pluginTt);

    const customPluginAttrTt = tDoc.createElement('div');
    customPluginAttrTt.setAttribute('role', 'tooltip');
    customPluginAttrTt.setAttribute('data-ag-plugin-ui', '1');
    customPluginAttrTt.textContent = 'For most deep reasoning and complex problems';
    tDoc.body.appendChild(customPluginAttrTt);

    const mentionMenuPortal = tDoc.createElement('div');
    const mentionInner = tDoc.createElement('div');
    mentionInner.setAttribute('data-mention-menu', '1');
    mentionInner.textContent = 'For most deep reasoning and complex problems';
    mentionMenuPortal.appendChild(mentionInner);
    tDoc.body.appendChild(mentionMenuPortal);

    // 6b. Tightened direct-body boundary: positioned floating `body > div` translates,
    // while arbitrary unpositioned `body > div` and `[role="status"]` live banner stay untouched
    const positionedBodyTt = tDoc.createElement('div');
    positionedBodyTt.style.position = 'fixed';
    positionedBodyTt.textContent = 'The precursor to Helium for speed and efficiency';
    tDoc.body.appendChild(positionedBodyTt);

    const staticBodyDiv = tDoc.createElement('div');
    staticBodyDiv.textContent = 'For most deep reasoning and complex problems';
    tDoc.body.appendChild(staticBodyDiv);

    const liveStatusBanner = tDoc.createElement('div');
    liveStatusBanner.setAttribute('role', 'status');
    liveStatusBanner.style.position = 'fixed';
    liveStatusBanner.textContent = 'For most deep reasoning and complex problems';
    tDoc.body.appendChild(liveStatusBanner);

    ttDom.flushObservers();
    await new Promise((r) => setTimeout(r, 20));

    assert.equal(roleTt.textContent, '适用于大多数深度推理与复杂问题', 'Neon role=tooltip must translate');
    assert.equal(bareFloatTt.textContent, 'Helium 的前代高速高效模型', 'Floating UI Hydrogen tooltip must translate');
    assert.equal(positionedBodyTt.textContent, 'Helium 的前代高速高效模型', 'Positioned fixed body tooltip must translate');
    assert.equal(
      staticBodyDiv.textContent,
      'For most deep reasoning and complex problems',
      'Arbitrary unpositioned body > div must NOT be matched as a tooltip'
    );
    assert.equal(
      liveStatusBanner.textContent,
      'For most deep reasoning and complex problems',
      '[role="status"] live banner must NOT be matched as a tooltip'
    );
    assert.equal(dynPrecursorTt.textContent, 'Argon 的前代高速高效模型', 'Dynamic precursor template must translate');
    assert.equal(
      dynBetterTt.textContent,
      '建议改用 Helium，效果更好且配额消耗更低。',
      'Dynamic use-better template must translate'
    );
    assert.equal(zhNativeTt.textContent, '适用于大多数深度推理与复杂问题', 'Server-side Chinese tooltip must stay intact');
    assert.equal(ovrZhTt.textContent, '自定义：超难长周期任务', 'byEn custom Chinese override must apply on tooltips');
    assert.equal(
      ovrEnLockTt.textContent,
      'The original Gemini 4 model for advanced workflows',
      'byEn explicit English lock must keep English on tooltips'
    );
    assert.equal(pluginTt.textContent, 'For most deep reasoning and complex problems', 'Plugin tooltip ID must be skipped');
    assert.equal(
      customPluginAttrTt.textContent,
      'For most deep reasoning and complex problems',
      '[data-ag-plugin-ui] tooltip must be skipped'
    );
    assert.equal(
      mentionInner.textContent,
      'For most deep reasoning and complex problems',
      '[data-mention-menu] portal must be skipped'
    );
    assert.equal(
      tChatMsg.textContent,
      'For most deep reasoning and complex problems',
      'Conversation prose must remain untouched'
    );

    // 7. Polish OFF restores original English strings; cleanup detaches pointerover listener
    tWin.__ag_set_i18n_polish_fn(false, true);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(roleTt.textContent, 'For most deep reasoning and complex problems', 'Polish OFF must restore role=tooltip');
    assert.equal(
      bareFloatTt.textContent,
      'The precursor to Helium for speed and efficiency',
      'Polish OFF must restore bare Floating UI tooltip'
    );
    assert.equal(pointeroverListeners.size, 0, 'stopTargetedPolishOverlay must remove pointerover listener');
  }

  // Verify EN Global Lightweight Edition (`chuanban-antigravity-theme/core/runtime.js`) ALSO backfills Orchestrator 3-color icon!
  const enDom = createMiniDom('en');
  const enWin = {
    ...mockWin,
    document: enDom.document,
    MutationObserver: enDom.MockMutationObserver,
    NodeFilter: enDom.NodeFilter
  };
  enWin.window = enWin;
  enWin.self = enWin;
  enWin.top = enWin;
  enWin.globalThis = enWin;
  const enBoot = {
    version: '6.5.1-en-test',
    enabled: true,
    preset: 'morandi',
    darkPreset: 'onyx',
    modules: { perfShield: true, contextMenu: true, quotaBar: false, tokenAnalytics: false }
  };
  vm.runInContext(
    enRuntimeTemplate.replace('})(__AG_BOOT_PAYLOAD__);', () => `})(${JSON.stringify(enBoot)});`),
    vm.createContext(enWin),
    { filename: 'runtime.en.v651.js' }
  );
  const enMenu = enDom.document.createElement('div');
  enMenu.setAttribute('role', 'menu');
  const enPeer = enDom.document.createElement('div');
  enPeer.setAttribute('role', 'menuitemradio');
  const enPeerImg = enDom.document.createElement('img');
  enPeerImg.src = 'assets/claude.svg';
  const enPeerLbl = enDom.document.createElement('span');
  enPeerLbl.textContent = 'Claude Sonnet 5.5';
  enPeer.appendChild(enPeerImg);
  enPeer.appendChild(enPeerLbl);

  const enOrch = enDom.document.createElement('div');
  enOrch.setAttribute('role', 'menuitemradio');
  const enOrchLbl = enDom.document.createElement('span');
  enOrchLbl.textContent = 'Orchestrator';
  enOrch.appendChild(enOrchLbl);

  enMenu.appendChild(enPeer);
  enMenu.appendChild(enOrch);
  enDom.document.body.appendChild(enMenu);
  enDom.flushObservers();
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(enOrchLbl.textContent, 'Orchestrator', 'EN edition must keep English label');
  assert.equal(
    enOrch.querySelectorAll('[data-ag-orch-icon="1"]').length,
    1,
    'EN edition must also backfill the official 3-color Orchestrator vector icon'
  );
  enWin.__ag_orch_icon_cleanup();
  assert.equal(enOrch.querySelectorAll('[data-ag-orch-icon="1"]').length, 0, 'Cleanup must leave zero residual icon DOM');

  console.log('✓ 2 & 3. Issue #111, Usage quota limits ("Weekly limit" / "5h limit"), Polish OFF native restore, override.json & CN/EN Orchestrator 3-color vector icon backfill verified.');
}

console.log('\n🎉 ALL v6.5.1 REGRESSION CHECKS (#112, #111, QUOTA LIMITS & ORCHESTRATOR 3-COLOR ICON) PASSED!');
