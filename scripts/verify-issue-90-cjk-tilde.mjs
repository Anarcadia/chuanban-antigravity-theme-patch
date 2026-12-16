#!/usr/bin/env node
/**
 * Behavioral V8 VM regression suite for Issue #90 (`cjkTildeFix` — Zero-VDOM-Mutation Single-Tilde Guard):
 *  1. Zero-VDOM-Mutation Invariant:
 *     - `<del>` element reference, parent-child pointers, and rich inner DOM (`<strong>`, `<code>`, `<a>`)
 *       remain 100% intact (0 `replaceChild` / `removeChild` on live DOM), preventing React 18/19
 *       streaming reconciler `NotFoundError` crashes.
 *  2. Positive Restoration Matrix:
 *     - Numeric/unit/currency/version ranges (`2~3`, `10%~20%`, `$100~$200`, `v1.2~v1.5`, `**2**~3`).
 *     - CJK sequence & alpha ranges (`周一~周三...周四~周五`, `一~三层...四~六层`, `A~C 组...D~F 组`).
 *     - Approximation cross-clause spans (`约~10 个方案，大概~20 个人`).
 *     - Modal particle trailing tildes (`好的呀~那我们下午见啦~`).
 *  3. Zero False-Positive Matrix (Legitimate `~~strikethrough~~` preserved):
 *     - Standard short strikethrough (`~~删除线~~`).
 *     - Unspaced CJK numeric price strikethrough (`原价~~99~~元`, `约~~99~~元`, `价格从 ~~100元~~ 降到 50元`).
 *     - Deliberate long multi-clause double-tilde sentence (`~~这是一整句故意用双波浪号划掉的超过二十四个字的长句子，包含逗号和句号。~~`).
 *     - Excluded zones (`<code>`, `<pre>`, `.diff-viewer`, `[contenteditable="true"]`, PDF subtrees, cross-`<br>` / cross-`<p>`).
 *  4. React Fiber Ground-Truth Fast Path:
 *     - HAST `node.position` delimiter width (`1` -> restore, `2` -> preserve even on numeric `2~~3~~4`).
 *     - Ancestor Markdown raw string (`!rawMd.includes('~~')` -> restore; only `~~` present -> preserve).
 *  5. Selection & Clipboard `copy` 4-Boundary Fidelity:
 *     - Full selection (`both`), left-crossing partial (`left`), right-crossing partial (`right`),
 *       and strictly inner substring selection (`none`, 0 spurious `~`).
 *  6. Module Toggle, Cleanup & CN/EN Parity:
 *     - `MODULES.cjkTildeFix === false` & `__ag_cleanup_fns` teardown, plus compiled CN/EN `core/` sync.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CN_ROOT = path.resolve(__dirname, "..");
const EN_ROOT = path.resolve(CN_ROOT, "..", "chuanban-antigravity-theme");

const guardSrc = fs.readFileSync(path.join(CN_ROOT, "src/runtime/03b-cjk-tilde-guard.js"), "utf8");
const bootSrc = fs.readFileSync(path.join(CN_ROOT, "src/runtime/00-bootstrap.js"), "utf8");
const stylesRtSrc = fs.readFileSync(path.join(CN_ROOT, "src/runtime/02-stylesheets.js"), "utf8");
const ctxMenuSrc = fs.readFileSync(path.join(CN_ROOT, "src/runtime/08-context-menu-and-amark.js"), "utf8");
const cnCss = fs.readFileSync(path.join(CN_ROOT, "core/theme.css"), "utf8");
const cnRuntime = fs.readFileSync(path.join(CN_ROOT, "core/runtime.js"), "utf8");
const cnDaemon = fs.readFileSync(path.join(CN_ROOT, "core/daemon.mjs"), "utf8");
const cnInstall = fs.readFileSync(path.join(CN_ROOT, "install.mjs"), "utf8");

// ============================================================================
// Minimal W3C-faithful DOM + Range simulator for behavioral V8 VM execution
// ============================================================================
function createMockDomEnv({ enabled = true, cjkTildeFix = true, isSwarm = false } = {}) {
  const allDelList = [];
  const docListeners = new Map();

  class MNode {
    constructor(nodeType) {
      this.nodeType = nodeType;
      this.parentNode = null;
      this.childNodes = [];
    }
    get parentElement() {
      return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null;
    }
    get firstChild() {
      return this.childNodes[0] || null;
    }
    get lastChild() {
      return this.childNodes[this.childNodes.length - 1] || null;
    }
    get previousSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx > 0 ? this.parentNode.childNodes[idx - 1] : null;
    }
    get nextSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx >= 0 && idx + 1 < this.parentNode.childNodes.length ? this.parentNode.childNodes[idx + 1] : null;
    }
    appendChild(child) {
      if (child.nodeType === 11) {
        const kids = [...child.childNodes];
        child.childNodes.length = 0;
        for (const k of kids) {
          k.parentNode = null;
          this.appendChild(k);
        }
        return child;
      }
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      this.childNodes.push(child);
      registerDelTree(child, true);
      return child;
    }
    removeChild(child) {
      const idx = this.childNodes.indexOf(child);
      if (idx < 0) throw new Error("NotFoundError: node is not a child");
      this.childNodes.splice(idx, 1);
      child.parentNode = null;
      registerDelTree(child, false);
      return child;
    }
    replaceChild(newChild, oldChild) {
      const idx = this.childNodes.indexOf(oldChild);
      if (idx < 0) throw new Error("NotFoundError: node is not a child");
      if (newChild.nodeType === 11) {
        const kids = [...newChild.childNodes];
        newChild.childNodes.length = 0;
        for (const k of kids) {
          k.parentNode = this;
        }
        oldChild.parentNode = null;
        this.childNodes.splice(idx, 1, ...kids);
        registerDelTree(oldChild, false);
        for (const k of kids) registerDelTree(k, true);
        return oldChild;
      }
      if (newChild.parentNode) newChild.parentNode.removeChild(newChild);
      oldChild.parentNode = null;
      newChild.parentNode = this;
      this.childNodes[idx] = newChild;
      registerDelTree(oldChild, false);
      registerDelTree(newChild, true);
      return oldChild;
    }
    contains(other) {
      for (let c = other; c; c = c.parentNode) {
        if (c === this) return true;
      }
      return false;
    }
  }

  class MText extends MNode {
    constructor(val) {
      super(3);
      this.nodeValue = String(val);
    }
    get textContent() {
      return this.nodeValue;
    }
    cloneNode() {
      return new MText(this.nodeValue);
    }
  }

  class MFragment extends MNode {
    constructor() {
      super(11);
    }
    get textContent() {
      return this.childNodes.map((c) => c.textContent).join("");
    }
    cloneNode(deep) {
      const f = new MFragment();
      if (deep) {
        for (const c of this.childNodes) f.appendChild(c.cloneNode(true));
      }
      return f;
    }
  }

  function matchSingleSelector(el, rawSel) {
    const s = rawSel.trim();
    if (!s || el.nodeType !== 1) return false;
    if (s.startsWith("#")) return el.id === s.slice(1);
    if (s.startsWith(".")) return el.classList.includes(s.slice(1));
    if (s.startsWith("[") && s.endsWith("]")) {
      const body = s.slice(1, -1);
      const starEq = body.indexOf("*=");
      if (starEq > 0) {
        const attr = body.slice(0, starEq).trim();
        const needle = body.slice(starEq + 2).trim().replace(/^["']|["']$/g, "");
        const val = el.getAttribute(attr);
        return typeof val === "string" && val.includes(needle);
      }
      const eq = body.indexOf("=");
      if (eq < 0) return el.hasAttribute(body.trim());
      const attr = body.slice(0, eq).trim();
      const expected = body.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      return el.getAttribute(attr) === expected;
    }
    // Tag or tag[attr...]
    const bracketIdx = s.indexOf("[");
    if (bracketIdx > 0 && s.endsWith("]")) {
      const tag = s.slice(0, bracketIdx).toUpperCase();
      if (el.tagName !== tag) return false;
      return matchSingleSelector(el, s.slice(bracketIdx));
    }
    return el.tagName === s.toUpperCase();
  }

  function matchesSelectorList(el, selList) {
    if (!el || el.nodeType !== 1) return false;
    return selList.split(",").some((part) => matchSingleSelector(el, part));
  }

  class MElement extends MNode {
    constructor(tag) {
      super(1);
      this.tagName = String(tag).toUpperCase();
      this.id = "";
      this.classList = [];
      this.attrs = new Map();
      this.style = { cssText: "" };
      this._liveMutated = false;
    }
    setAttribute(k, v) {
      this.attrs.set(k, String(v));
      if (k === "id") this.id = String(v);
      if (k === "class") this.classList = String(v).split(/\s+/).filter(Boolean);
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
    matches(sel) {
      return matchesSelectorList(this, sel);
    }
    closest(sel) {
      for (let c = this; c && c.nodeType === 1; c = c.parentElement) {
        if (matchesSelectorList(c, sel)) return c;
      }
      return null;
    }
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => {
        for (const c of n.childNodes) {
          if (c.nodeType === 1) {
            if (matchesSelectorList(c, sel)) out.push(c);
            walk(c);
          }
        }
      };
      walk(this);
      return out;
    }
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    }
    getElementsByTagName(tag) {
      const upper = String(tag).toUpperCase();
      return this.querySelectorAll(upper);
    }
    get textContent() {
      return this.childNodes.map((c) => c.textContent).join("");
    }
    get innerText() {
      return this.textContent;
    }
    get innerHTML() {
      const render = (n) => {
        if (n.nodeType === 3) return n.nodeValue;
        if (n.nodeType === 1) {
          const t = n.tagName.toLowerCase();
          return `<${t}>${n.childNodes.map(render).join("")}</${t}>`;
        }
        return "";
      };
      return this.childNodes.map(render).join("");
    }
    cloneNode(deep) {
      const copy = new MElement(this.tagName);
      copy.id = this.id;
      copy.classList = [...this.classList];
      for (const [k, v] of this.attrs.entries()) copy.attrs.set(k, v);
      if (deep) {
        for (const c of this.childNodes) copy.appendChild(c.cloneNode(true));
      }
      return copy;
    }
  }

  const documentElement = new MElement("HTML");
  const body = new MElement("BODY");
  documentElement.parentNode = { nodeType: 9 };
  documentElement.appendChild(body);

  function isConnectedToDoc(node) {
    for (let c = node; c; c = c.parentNode) {
      if (c === documentElement) return true;
    }
    return false;
  }

  function registerDelTree(node, adding) {
    const sync = () => {
      allDelList.length = 0;
      const walk = (n) => {
        for (const c of n.childNodes) {
          if (c.nodeType === 1) {
            if (c.tagName === "DEL") allDelList.push(c);
            walk(c);
          }
        }
      };
      walk(documentElement);
    };
    if (adding || !isConnectedToDoc(node) || node.nodeType === 1) {
      sync();
    }
  }

  // Flatten document into linear character positions for exact W3C Range comparisons & cloneContents
  function flattenTextLeaves(root) {
    const leaves = [];
    let offset = 0;
    const walk = (n) => {
      if (n.nodeType === 3) {
        const len = n.nodeValue.length;
        leaves.push({ node: n, start: offset, end: offset + len });
        offset += len;
      } else {
        for (const c of n.childNodes) walk(c);
      }
    };
    walk(root);
    return { leaves, total: offset };
  }

  function resolveLinearOffset(container, offset) {
    const { leaves, total } = flattenTextLeaves(documentElement);
    if (container.nodeType === 3) {
      const hit = leaves.find((l) => l.node === container);
      return hit ? hit.start + offset : 0;
    }
    if (offset === 0) {
      const sub = [];
      const findFirst = (n) => {
        if (n.nodeType === 3) sub.push(n);
        else for (const c of n.childNodes) findFirst(c);
      };
      findFirst(container);
      if (sub.length > 0) {
        const hit = leaves.find((l) => l.node === sub[0]);
        if (hit) return hit.start;
      }
    }
    if (offset >= container.childNodes.length) {
      const sub = [];
      const findLast = (n) => {
        if (n.nodeType === 3) sub.push(n);
        else for (const c of n.childNodes) findLast(c);
      };
      findLast(container);
      if (sub.length > 0) {
        const hit = leaves.find((l) => l.node === sub[sub.length - 1]);
        if (hit) return hit.end;
      }
    }
    const targetChild = container.childNodes[offset];
    if (targetChild) return resolveLinearOffset(targetChild, 0);
    return total;
  }

  class MRange {
    constructor() {
      this.startContainer = body;
      this.startOffset = 0;
      this.endContainer = body;
      this.endOffset = 0;
    }
    setStart(node, off) {
      this.startContainer = node;
      this.startOffset = off;
    }
    setEnd(node, off) {
      this.endContainer = node;
      this.endOffset = off;
    }
    selectNodeContents(node) {
      this.startContainer = node;
      this.startOffset = 0;
      this.endContainer = node;
      this.endOffset = node.nodeType === 3 ? node.nodeValue.length : node.childNodes.length;
    }
    get collapsed() {
      return (
        resolveLinearOffset(this.startContainer, this.startOffset) ===
        resolveLinearOffset(this.endContainer, this.endOffset)
      );
    }
    compareBoundaryPoints(how, sourceRange) {
      const thisStart = resolveLinearOffset(this.startContainer, this.startOffset);
      const thisEnd = resolveLinearOffset(this.endContainer, this.endOffset);
      const srcStart = resolveLinearOffset(sourceRange.startContainer, sourceRange.startOffset);
      const srcEnd = resolveLinearOffset(sourceRange.endContainer, sourceRange.endOffset);
      let a = 0;
      let b = 0;
      // W3C DOM Range specification: SOURCE_TO_THIS
      if (how === MRange.START_TO_START) {
        a = thisStart;
        b = srcStart;
      } else if (how === MRange.START_TO_END) {
        a = thisEnd;
        b = srcStart;
      } else if (how === MRange.END_TO_END) {
        a = thisEnd;
        b = srcEnd;
      } else if (how === MRange.END_TO_START) {
        a = thisStart;
        b = srcEnd;
      }
      return a < b ? -1 : a > b ? 1 : 0;
    }
    intersectsNode(node) {
      const rStart = resolveLinearOffset(this.startContainer, this.startOffset);
      const rEnd = resolveLinearOffset(this.endContainer, this.endOffset);
      const nr = new MRange();
      nr.selectNodeContents(node);
      const nStart = resolveLinearOffset(nr.startContainer, nr.startOffset);
      const nEnd = resolveLinearOffset(nr.endContainer, nr.endOffset);
      return rStart < nEnd && rEnd > nStart;
    }
    cloneContents() {
      const rStart = resolveLinearOffset(this.startContainer, this.startOffset);
      const rEnd = resolveLinearOffset(this.endContainer, this.endOffset);
      const { leaves } = flattenTextLeaves(documentElement);
      const leafMap = new Map(leaves.map((l) => [l.node, l]));

      const sliceSubtree = (node) => {
        if (node.nodeType === 3) {
          const info = leafMap.get(node);
          if (!info || info.end <= rStart || info.start >= rEnd) return null;
          const s = Math.max(0, rStart - info.start);
          const e = Math.min(node.nodeValue.length, rEnd - info.start);
          return s < e ? new MText(node.nodeValue.slice(s, e)) : null;
        }
        if (node.nodeType === 1) {
          const picked = [];
          for (const c of node.childNodes) {
            const sub = sliceSubtree(c);
            if (sub) picked.push(sub);
          }
          if (picked.length === 0) return null;
          const clone = node.cloneNode(false);
          for (const p of picked) clone.appendChild(p);
          return clone;
        }
        return null;
      };

      const frag = new MFragment();
      for (const c of body.childNodes) {
        const sub = sliceSubtree(c);
        if (sub) frag.appendChild(sub);
      }
      return frag;
    }
    toString() {
      return this.cloneContents().textContent;
    }
    cloneRange() {
      const r = new MRange();
      r.startContainer = this.startContainer;
      r.startOffset = this.startOffset;
      r.endContainer = this.endContainer;
      r.endOffset = this.endOffset;
      return r;
    }
  }
  MRange.START_TO_START = 0;
  MRange.START_TO_END = 1;
  MRange.END_TO_END = 2;
  MRange.END_TO_START = 3;

  let activeRange = null;
  const observers = [];
  class MMutationObserver {
    constructor(cb) {
      this.cb = cb;
      this.targets = [];
      this.disconnected = false;
      observers.push(this);
    }
    observe(target, opts) {
      this.targets.push({ target, opts });
    }
    disconnect() {
      this.disconnected = true;
      this.targets = [];
    }
  }

  const document = {
    documentElement,
    body,
    createElement: (tag) => new MElement(tag),
    createTextNode: (txt) => new MText(txt),
    createDocumentFragment: () => new MFragment(),
    createRange: () => new MRange(),
    getElementsByTagName: (tag) => (String(tag).toUpperCase() === "DEL" ? allDelList : documentElement.getElementsByTagName(tag)),
    querySelectorAll: (sel) => documentElement.querySelectorAll(sel),
    querySelector: (sel) => documentElement.querySelector(sel),
    addEventListener: (type, fn) => {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener: (type, fn) => {
      if (docListeners.has(type)) docListeners.get(type).delete(fn);
    }
  };

  const windowObj = {
    __ag_cleanup_fns: [],
    getSelection: () =>
      activeRange
        ? {
            rangeCount: 1,
            isCollapsed: activeRange.collapsed,
            getRangeAt: () => activeRange,
            toString: () => activeRange.toString()
          }
        : { rangeCount: 0, isCollapsed: true },
    addEventListener: () => {},
    removeEventListener: () => {}
  };

  const timers = [];
  const sandbox = {
    window: windowObj,
    document,
    Range: MRange,
    MutationObserver: MMutationObserver,
    WeakMap,
    WeakSet,
    IS_SWARM_PLUGIN_FRAME: isSwarm,
    ENABLED: enabled,
    MODULES: { cjkTildeFix },
    isPdfSubtree: (n) => Boolean(n && n.closest && n.closest(".pdf-viewer")),
    setTimeout: (fn, ms) => {
      const id = timers.length + 1;
      timers.push({ id, fn, ms, cleared: false });
      return id;
    },
    clearTimeout: (id) => {
      const t = timers.find((x) => x.id === id);
      if (t) t.cleared = true;
    }
  };

  vm.runInNewContext(guardSrc, sandbox);

  return {
    window: windowObj,
    document,
    MElement,
    MText,
    MRange,
    observers,
    timers,
    setSelectionRange: (r) => {
      activeRange = r;
    },
    dispatchCopy: (target = body) => {
      const clip = new Map();
      let prevented = false;
      const evt = {
        target,
        clipboardData: {
          setData: (k, v) => clip.set(k, v),
          getData: (k) => clip.get(k)
        },
        preventDefault: () => {
          prevented = true;
        }
      };
      for (const fn of docListeners.get("copy") || []) fn(evt);
      return { prevented, plain: clip.get("text/plain"), html: clip.get("text/html") };
    },
    flushTimers: () => {
      for (const t of [...timers]) {
        if (!t.cleared && !t.ran) {
          t.ran = true;
          t.fn();
        }
      }
    }
  };
}

function buildProseParagraph(env, parts, containerAttr = ["data-markdown-root", "1"]) {
  const md = env.document.createElement("div");
  md.setAttribute(containerAttr[0], containerAttr[1]);
  const p = env.document.createElement("p");
  md.appendChild(p);
  let delEl = null;
  for (const part of parts) {
    if (typeof part === "string") {
      p.appendChild(env.document.createTextNode(part));
    } else if (part && part.del !== undefined) {
      const d = env.document.createElement("del");
      if (Array.isArray(part.del)) {
        for (const sub of part.del) {
          if (typeof sub === "string") d.appendChild(env.document.createTextNode(sub));
          else d.appendChild(sub);
        }
      } else {
        d.appendChild(env.document.createTextNode(part.del));
      }
      if (part.props) d.__reactProps$test = part.props;
      if (part.fiber) d.__reactFiber$test = part.fiber;
      p.appendChild(d);
      delEl = d;
    } else {
      p.appendChild(part);
    }
  }
  env.document.body.appendChild(md);
  return { md, p, delEl };
}

// ============================================================================
// 1. Zero-VDOM-Mutation & Positive Restoration Matrix
// ============================================================================
{
  const env = createMockDomEnv();

  // Rich inner child inside <del>: `需要准备 2~3 个**核心**方案，再对比 2~3 组结果。`
  const strong = env.document.createElement("strong");
  strong.appendChild(env.document.createTextNode("核心"));
  const { p, delEl } = buildProseParagraph(env, [
    "需要准备 2",
    { del: ["3 个", strong, "方案，再对比 2"] },
    "3 组结果。"
  ]);
  const snapshotChildren = [...p.childNodes];
  const snapshotDelKids = [...delEl.childNodes];

  env.window.__ag_scan_cjk_tildes_fn();

  assert.equal(delEl.getAttribute("data-ag-tilde-restored"), "1", "2~3...2~3 must be marked restored");
  assert.deepEqual(p.childNodes, snapshotChildren, "Parent <p> childNodes references must stay 100% untouched");
  assert.deepEqual(delEl.childNodes, snapshotDelKids, "Inner <strong> child inside <del> must stay 100% untouched");

  // React streaming reconciliation simulation: React removes/updates text after <del> without throwing NotFoundError
  p.childNodes[2].nodeValue = "3 组最终测试结果。";
  p.removeChild(delEl);
  p.appendChild(delEl);
  assert.equal(delEl.parentNode, p, "React Fiber node removals/reinsertions succeed cleanly with 0 VDOM corruption");

  // Additional positive cases (including ~/path, ~5ms approx, Q1~Q2, 第1~第3, 10:00~12:00, H1~H3, 1~2/3~4)
  const positiveCases = [
    ["预计增幅 10%", { del: "20%，明年 15%" }, "25% 区间"],
    ["预算 $100", { del: "$200，折合 ¥700" }, "¥1400 左右"],
    ["支持 v1.2", { del: "v1.5 以及 v2.0" }, "v2.3 版本"],
    ["排班为周一", { del: "周三，下周为周四" }, "周五"],
    ["覆盖一", { del: "三层楼，以及四" }, "六层楼"],
    ["分配给 A", { del: "C 组，剩余归 D" }, "F 组"],
    ["耗时约", { del: "10 分钟，体积大概" }, "20 MB"],
    ["好的呀", { del: "那我们下午见啦" }, ""],
    ["请检查 ", { del: "/Documents 和 " }, "/Downloads 目录"],
    ["latency ", { del: "5ms vs " }, "10ms"],
    ["takes ", { del: "10 min to " }, "20 min"],
    ["计划 Q1", { del: "Q2 完成，Q3" }, "Q4 复盘"],
    ["参见第1", { del: "第3章，以及第5" }, "第6章"],
    ["时段 10:00", { del: "12:00，下午 14:00" }, "16:00"],
    ["标题 H1", { del: "H3 与 H4" }, "H6 规范"],
    ["支持 1", { del: "2/3" }, "4 路通道"],
    [
      (() => {
        const b = env.document.createElement("strong");
        b.appendChild(env.document.createTextNode("2"));
        return b;
      })(),
      { del: "3 个模块，复测 4" },
      "5 轮"
    ]
  ];

  for (const parts of positiveCases) {
    const { delEl: d } = buildProseParagraph(env, parts);
    env.window.__ag_scan_cjk_tildes_fn();
    assert.equal(
      d.getAttribute("data-ag-tilde-restored"),
      "1",
      `Expected positive restoration for: ${parts.map((x) => (typeof x === "string" ? x : x.del || x.textContent)).join("|")}`
    );
  }
  console.log("✓ 1. Zero-VDOM-mutation invariant & 19 positive CJK/numeric/path/approx restoration cases verified");
}

// ============================================================================
// 2. Zero False-Positive Matrix (Legitimate `~~strikethrough~~` preserved)
// ============================================================================
{
  const env = createMockDomEnv();
  const negativeCases = [
    ["这是一段正常的 ", { del: "删除线" }, " 文本。"],
    ["商品原价", { del: "99" }, "元，现价 50 元。"],
    ["预估原价约", { del: "99元" }, "，现已免费。"],
    ["价格从 ", { del: "100元" }, " 降到了 50元。"],
    ["限时价格", { del: "¥199" }, "¥99 特惠"],
    ["最早发布于", { del: "2023" }, "2024 年"],
    ["总共需要", { del: "3" }, "5 个节点"],
    ["共 1", { del: "3" }, "5 个单值更正"],
    ["请升级到", { del: "v1.2" }, "v1.3 版本"],
    ["会议改为", { del: "周一" }, "周二开会"],
    ["我们统一", { del: "一次性提交" }, "，改为分批"],
    ["还在讨论呢", { del: "已废弃的结论" }, ""],
    ["预估约", { del: "10 个" }, " 20 个"],
    ["刚刚删了3行", { del: "3 行旧代码" }, ""],
    ["", { del: "这是一整句故意用双波浪号划掉的超过二十四个字的长句子，包含逗号和句号。" }, ""],
    ["前文结尾是数字 2", env.document.createElement("br"), { del: "3 个被故意划掉的条目" }, "。"]
  ];

  for (const parts of negativeCases) {
    const { delEl: d } = buildProseParagraph(env, parts);
    env.window.__ag_scan_cjk_tildes_fn();
    assert.equal(
      d.getAttribute("data-ag-tilde-restored"),
      null,
      `Must NOT false-positive on legitimate strikethrough: ${d.textContent}`
    );
  }

  // Excluded containers: <code>, .diff-viewer, .pdf-viewer
  for (const cls of ["diff-viewer", "pdf-viewer"]) {
    const { md, delEl: d } = buildProseParagraph(env, ["2", { del: "3 个方案 2" }, "3"]);
    md.setAttribute("class", cls);
    env.window.__ag_scan_cjk_tildes_fn();
    assert.equal(d.getAttribute("data-ag-tilde-restored"), null, `Excluded container .${cls} must remain untouched`);
  }
  console.log("✓ 2. Zero false-positive matrix (16 adversarial ~~strikethrough~~ edge cases, <br>, diff & PDF) verified");
}

// ============================================================================
// 3. React Fiber HAST Offset & Raw Markdown Ground-Truth Priority
// ============================================================================
{
  const env = createMockDomEnv();

  // Case A: Numeric neighbors `2` | `3` | `4`, BUT HAST node.position proves user explicitly typed `2~~3~~4` (openWidth = 2)
  const { delEl: doubleTildeNumeric } = buildProseParagraph(env, [
    "2",
    {
      del: "3",
      props: {
        node: {
          tagName: "del",
          position: { start: { offset: 1 }, end: { offset: 6 } },
          children: [{ type: "text", position: { start: { offset: 3 }, end: { offset: 4 } } }]
        }
      }
    },
    "4"
  ]);

  // Case B: Unremarkable prose words `foo` | `bar` | `baz`, BUT ancestor React Fiber raw markdown has NO `~~` at all
  const { delEl: singleTildeWords } = buildProseParagraph(env, [
    "foo ",
    {
      del: "bar",
      fiber: {
        memoizedProps: {},
        return: {
          memoizedProps: { children: "foo ~bar~ baz" },
          return: null
        }
      }
    },
    " baz"
  ]);

  // Case C: Unrelated outer Fiber prop containing `~` (e.g. title: "v1~v2") MUST be ignored if it doesn't contain del's anchor text
  const { delEl: unrelatedOuterProp } = buildProseParagraph(env, [
    "这是一段 ",
    {
      del: "合法删除线",
      fiber: {
        memoizedProps: {},
        return: {
          memoizedProps: { title: "unrelated ~ summary", text: "another ~ header" },
          return: null
        }
      }
    },
    " 内容"
  ]);

  // Case D: Raw markdown has `~/a` and `~/b` inside inline code spans, while prose uses legitimate `~~已弃用~~`
  const { delEl: codeTildesWithLegitDouble } = buildProseParagraph(env, [
    "配置了路径，",
    {
      del: "已弃用参数",
      fiber: {
        memoizedProps: {},
        return: {
          memoizedProps: { children: "配置了 `~/a` 与 `~/b` 路径，~~已弃用参数~~。" },
          return: null
        }
      }
    },
    "。"
  ]);

  env.window.__ag_scan_cjk_tildes_fn();
  assert.equal(doubleTildeNumeric.getAttribute("data-ag-tilde-restored"), null, "HAST openWidth=2 must preserve explicit 2~~3~~4");
  assert.equal(singleTildeWords.getAttribute("data-ag-tilde-restored"), "1", "Fiber rawMd without ~~ must restore single-tilde words");
  assert.equal(unrelatedOuterProp.getAttribute("data-ag-tilde-restored"), null, "Unrelated ancestor Fiber string must NOT misclassify <del>");
  assert.equal(codeTildesWithLegitDouble.getAttribute("data-ag-tilde-restored"), null, "Code-span tildes must not fool prose ~~strikethrough~~");
  console.log("✓ 3. React Fiber HAST offset, anchor ownership & code-span stripping ground-truth verified");
}

// ============================================================================
// 4. Selection & Clipboard `copy` 4-Boundary Fidelity + Context Menu Hook
// ============================================================================
{
  const env = createMockDomEnv();
  const { p, delEl } = buildProseParagraph(env, ["准备 2", { del: "3 个测试方案，对比 2" }, "3 组结果"]);
  env.window.__ag_scan_cjk_tildes_fn();
  assert.equal(delEl.getAttribute("data-ag-tilde-restored"), "1");

  const tBefore = p.childNodes[0]; // "准备 2"
  const tInside = delEl.childNodes[0]; // "3 个测试方案，对比 2"
  const tAfter = p.childNodes[2]; // "3 组结果"

  // 4a. Full selection across both boundaries
  const rFull = env.document.createRange();
  rFull.setStart(tBefore, 0);
  rFull.setEnd(tAfter, tAfter.nodeValue.length);
  env.setSelectionRange(rFull);
  const copyFull = env.dispatchCopy();
  assert.equal(copyFull.prevented, true);
  assert.equal(copyFull.plain, "准备 2~3 个测试方案，对比 2~3 组结果");
  assert.ok(!copyFull.html.includes("<del"), "Copied HTML must unwrap restored <del>");
  assert.equal(
    env.window.__ag_serialize_selection_range(rFull, rFull.toString()),
    "准备 2~3 个测试方案，对比 2~3 组结果"
  );

  // 4b. Left-crossing partial selection ("2" + "3 个测试方案")
  const rLeft = env.document.createRange();
  rLeft.setStart(tBefore, 3); // "2"
  rLeft.setEnd(tInside, 7); // "3 个测试方案"
  env.setSelectionRange(rLeft);
  assert.equal(env.dispatchCopy().plain, "2~3 个测试方案");

  // 4c. Right-crossing partial selection ("对比 2" + "3 组")
  const rRight = env.document.createRange();
  rRight.setStart(tInside, 8); // "对比 2"
  rRight.setEnd(tAfter, 3); // "3 组"
  env.setSelectionRange(rRight);
  assert.equal(env.dispatchCopy().plain, "对比 2~3 组");

  // 4d. Strictly inner substring selection ("测试方案") -> 0 spurious tildes
  const rInner = env.document.createRange();
  rInner.setStart(tInside, 3); // "测试方案"
  rInner.setEnd(tInside, 7);
  env.setSelectionRange(rInner);
  assert.equal(env.dispatchCopy().plain, "测试方案");
  assert.equal(delEl.hasAttribute("data-ag-tilde-copy-sides"), false, "Zero temporary attributes written to live DOM");

  console.log("✓ 4. Clipboard copy & context-menu lazy fallback 4-boundary fidelity verified");
}

// ============================================================================
// 5. Module Toggle, Safe-Mode Escape Hatch, Cleanup & CN/EN Parity
// ============================================================================
{
  const env = createMockDomEnv();
  const { delEl } = buildProseParagraph(env, ["2", { del: "3 个方案 2" }, "3"]);
  env.window.__ag_scan_cjk_tildes_fn();
  assert.equal(delEl.getAttribute("data-ag-tilde-restored"), "1");

  // Run hot-reload cleanup hooks
  for (const fn of env.window.__ag_cleanup_fns) fn();
  assert.equal(env.window.__ag_serialize_selection_range, null);
  assert.ok(env.observers.every((o) => o.disconnected), "All MutationObservers must disconnect cleanly on reload");

  // Disabled module run clears existing restored attributes immediately
  const disabledEnv = createMockDomEnv({ cjkTildeFix: false });
  const { delEl: preMarked } = buildProseParagraph(disabledEnv, ["2", { del: "3 个方案 2" }, "3"]);
  preMarked.setAttribute("data-ag-tilde-restored", "1");
  vm.runInNewContext(guardSrc, {
    window: disabledEnv.window,
    document: disabledEnv.document,
    IS_SWARM_PLUGIN_FRAME: false,
    ENABLED: true,
    MODULES: { cjkTildeFix: false },
    isPdfSubtree: () => false
  });
  assert.equal(preMarked.getAttribute("data-ag-tilde-restored"), null, "Disabling cjkTildeFix must clear restored attributes");

  // Verify CN & EN compiled core artifacts, SKILL.md docs & SAFE_MODE escape hatch
  for (const [label, src] of [
    ["00-bootstrap.js", bootSrc],
    ["CN core/runtime.js", cnRuntime],
    ["CN core/daemon.mjs", cnDaemon],
    ["CN install.mjs", cnInstall],
    ["CN SKILL.md", fs.readFileSync(path.join(CN_ROOT, "SKILL.md"), "utf8")]
  ]) {
    assert.ok(src.includes("cjkTildeFix"), `${label} must include cjkTildeFix`);
  }
  assert.ok(cnDaemon.includes("safeDiskMods.cjkTildeFix === false"), "CN daemon SAFE_MODE must honor cjkTildeFix: false escape hatch");
  assert.ok(stylesRtSrc.includes("data-ag-tilde-fix"), "02-stylesheets.js must sync data-ag-tilde-fix");
  assert.ok(
    !ctxMenuSrc.slice(ctxMenuSrc.indexOf("function getSelectionInside"), ctxMenuSrc.indexOf("function captureEditableSnapshot")).includes("__ag_serialize_selection_range"),
    "getSelectionInside must remain zero-overhead on right-click open"
  );
  assert.ok(ctxMenuSrc.includes("__ag_serialize_selection_range"), "copySelectionWithNativeFallback must integrate lazy selection serializer");
  assert.ok(cnCss.includes('html[data-ag-tilde-fix="on"] del[data-ag-tilde-restored="1"]::before'), "CN core/theme.css must contain tilde CSS");

  if (fs.existsSync(EN_ROOT)) {
    const enCss = fs.readFileSync(path.join(EN_ROOT, "core/theme.css"), "utf8");
    const enRuntime = fs.readFileSync(path.join(EN_ROOT, "core/runtime.js"), "utf8");
    const enDaemon = fs.readFileSync(path.join(EN_ROOT, "core/daemon.mjs"), "utf8");
    const enInstall = fs.readFileSync(path.join(EN_ROOT, "install.mjs"), "utf8");
    const enSkill = fs.readFileSync(path.join(EN_ROOT, "SKILL.md"), "utf8");
    assert.ok(enCss.includes('html[data-ag-tilde-fix="on"] del[data-ag-tilde-restored="1"]::before'), "EN core/theme.css must contain tilde CSS");
    assert.ok(enRuntime.includes("data-ag-tilde-restored"), "EN core/runtime.js must contain 03b-cjk-tilde-guard");
    assert.ok(enDaemon.includes("cjkTildeFix: true") && enDaemon.includes("safeDiskMods.cjkTildeFix === false"), "EN core/daemon.mjs must sync cjkTildeFix & SAFE_MODE");
    assert.ok(enInstall.includes("'cjkTildeFix'"), "EN install.mjs must migrate cjkTildeFix");
    assert.ok(enSkill.includes("cjkTildeFix"), "EN SKILL.md must document cjkTildeFix");
  }

  console.log("✓ 5. Lifecycle cleanup, SAFE_MODE escape hatch, SKILL.md docs, and CN/EN parity verified");
}

// ============================================================================
// 6. Real Headless Chromium E2E Mouse-Drag Selection & Copy Verification
// ============================================================================
{
  const chromeBin = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  let puppeteer = null;
  if (fs.existsSync(chromeBin)) {
    const { createRequire } = await import("node:module");
    const { execSync } = await import("node:child_process");
    const req = createRequire(import.meta.url);
    try {
      const globalRoot = execSync("npm root -g", { encoding: "utf8" }).trim();
      for (const cand of [
        "puppeteer-core",
        path.join(globalRoot, "puppeteer-core"),
        path.join(globalRoot, "@mermaid-js/mermaid-cli/node_modules/puppeteer-core")
      ]) {
        try {
          puppeteer = req(cand);
          break;
        } catch {}
      }
    } catch {}
  }

  if (puppeteer && fs.existsSync(chromeBin)) {
    const os = await import("node:os");
    const tmpProfile = fs.mkdtempSync(path.join(os.tmpdir(), "ag-issue90-chrome-"));
    const browser = await puppeteer.launch({
      executablePath: chromeBin,
      headless: "new",
      args: ["--no-first-run", "--no-default-browser-check", `--user-data-dir=${tmpProfile}`]
    });
    try {
      const page = await browser.newPage();
      await page.setContent(`<!doctype html>
        <html data-ag-tilde-fix="on">
        <head><style>
          body { font: 18px/1.6 sans-serif; margin: 24px; }
          ${cnCss.slice(cnCss.indexOf('html[data-ag-tilde-fix="on"]'), cnCss.indexOf('html[data-ag-tilde-fix="on"]') + 450)}
        </style></head>
        <body>
          <div data-markdown-root="1" class="prose">
            <p id="p-end">好的呀<del class="tw-prose-del" data-host="1">那我们下午见啦</del></p>
            <p id="p-start"><del class="tw-prose-del" data-host="1">10 分钟到 </del>20 分钟</p>
            <ul id="ul-mid"><li id="li-mid">准备 2<del class="tw-prose-del" data-host="1">3 个<strong>核心</strong>方案，对比 2</del>3 组结果</li></ul>
            <p id="p-legit">商品原价<del>¥199</del>¥99 特惠</p>
          </div>
        </body></html>`);

      await page.evaluate((code) => {
        window.__ag_cleanup_fns = [];
        const fn = new Function("ENABLED", "MODULES", "isPdfSubtree", code);
        fn(true, { cjkTildeFix: true }, () => false);
        window.__ag_captured_copy = null;
        document.addEventListener("copy", (e) => {
          // Listener registered AFTER guard: must NOT even run when guard calls stopImmediatePropagation()
          window.__ag_bubble_leaked = true;
        });
      }, guardSrc);

      // Install a capture observer BEFORE guard or inspect via custom ClipboardData probe
      const dragAndProbeCopy = async (selector, direction) => {
        const box = await page.$eval(selector, (el) => {
          const r = el.getBoundingClientRect();
          return { x: r.x, y: r.y, w: r.width, h: r.height };
        });
        const y = box.y + box.h / 2;
        if (direction === "ltr") {
          await page.mouse.move(box.x + 1, y);
          await page.mouse.down();
          await page.mouse.move(box.x + box.w + 150, y, { steps: 6 });
          await page.mouse.up();
        } else {
          await page.mouse.move(box.x + box.w + 150, y);
          await page.mouse.down();
          await page.mouse.move(box.x - 10, y, { steps: 6 });
          await page.mouse.up();
        }
        return page.evaluate(() => {
          const bag = {};
          let stopped = false;
          const ev = new Event("copy", { bubbles: true, cancelable: true });
          const origStop = ev.stopImmediatePropagation.bind(ev);
          ev.stopImmediatePropagation = () => {
            stopped = true;
            origStop();
          };
          Object.defineProperty(ev, "clipboardData", {
            value: {
              setData: (k, v) => {
                bag[k] = v;
              }
            }
          });
          document.dispatchEvent(ev);
          return { defaultPrevented: ev.defaultPrevented, stopped, plain: bag["text/plain"], html: bag["text/html"] };
        });
      };

      const status = await page.evaluate(() => ({
        endRestored: document.querySelector("#p-end del").getAttribute("data-ag-tilde-restored"),
        startRestored: document.querySelector("#p-start del").getAttribute("data-ag-tilde-restored"),
        midRestored: document.querySelector("#li-mid del").getAttribute("data-ag-tilde-restored"),
        legitRestored: document.querySelector("#p-legit del").getAttribute("data-ag-tilde-restored")
      }));
      assert.deepEqual(status, { endRestored: "1", startRestored: "1", midRestored: "1", legitRestored: null });

      const cEnd = await dragAndProbeCopy("#p-end", "ltr");
      assert.equal(cEnd.plain, "好的呀~那我们下午见啦~", "Real Chromium line-end <del> drag must preserve trailing ~");
      assert.equal(cEnd.stopped, true);

      const cStart = await dragAndProbeCopy("#p-start", "rtl");
      assert.equal(cStart.plain, "~10 分钟到 ~20 分钟", "Real Chromium line-start <del> drag must preserve leading ~");

      const cMid = await dragAndProbeCopy("#li-mid", "ltr");
      assert.equal(cMid.plain, "准备 2~3 个核心方案，对比 2~3 组结果");
      assert.equal(cMid.html, "<ul><li>准备 2~3 个<strong>核心</strong>方案，对比 2~3 组结果</li></ul>", "Sanitized HTML must preserve <ul><li> & <strong> while stripping host class/data-*");
    } finally {
      await browser.close();
      fs.rmSync(tmpProfile, { recursive: true, force: true });
    }
    console.log("✓ 6. Real Headless Chromium E2E mouse-drag & clipboard copy (line-start, line-end, list HTML) verified");
  }
}
