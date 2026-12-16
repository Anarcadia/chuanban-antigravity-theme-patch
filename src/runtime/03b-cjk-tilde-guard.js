  // ============================================================================
  // 2.2 CJK / 数字区间 / 路径约数单波浪号 ~ 误渲染为 <del> 删除线的零 VDOM 破坏保护（Issue #90）
  //   - 严禁调用 replaceChild / removeChild 摘除 React 托管的 <del> 节点，避免流式输出期间
  //     React Fiber Reconciler 抛出 NotFoundError: removeChild 导致会话气泡白屏崩溃。
  //   - 仅通过 data-ag-tilde-restored="1" 属性配合 CSS ::before/::after 原位还原视觉 '~'，
  //     并在原生 copy 事件与右键降级复制时在离屏克隆片段中按真实文本叶子边界精准补回 '~'（零真实 DOM 写入）。
  //   - 启发式采用「左右双接缝独立成立（leftSeam && rightSeam）+ 单值更正豁免」，杜绝单侧邻接误杀合法 ~~删除线~~。
  //   - 全局 tildeTreeObs 仅在 addedNodes 实际包含 <del> 时调度；局部 tildeParentObs 严格限制在叶子排版块并做局部重扫。
  // ============================================================================
  {
    const TILDE_RESTORED_ATTR = 'data-ag-tilde-restored';
    const tildeFixOn = ENABLED && MODULES.cjkTildeFix !== false && MODULES.tildeStrikeGuard !== false;

    const clearAllRestoredTildeAttrs = () => {
      try {
        const list = document.querySelectorAll('del[' + TILDE_RESTORED_ATTR + ']');
        for (let i = 0; i < list.length; i++) {
          list[i].removeAttribute(TILDE_RESTORED_ATTR);
        }
      } catch (e) {}
    };

    window.__ag_serialize_selection_range = null;

    if (!tildeFixOn) {
      clearAllRestoredTildeAttrs();
    } else if (typeof document.getElementsByTagName === 'function') {
      const MD_CONTAINER_SEL =
        '[data-markdown-root], .prose, .markdown, [data-testid="user-message-content"], .agy-user-bubble, .msg-body';
      const EXCLUDE_DEL_ANCESTOR_SEL =
        'code, pre, kbd, samp, textarea, input, [contenteditable="true"], .monaco-editor, .monaco-diff-editor, .xterm, .diff-viewer, [data-testid*="diff"]';
      // 仅匹配真正的行内排版叶子块（不含宽泛的 div/section/article/main，防止局部观察器扩大到整个会话列表）
      const LEAF_BLOCK_SEL = 'p, li, td, th, dt, dd, h1, h2, h3, h4, h5, h6, blockquote, pre';
      const IGNORE_MUTATION_ANCESTOR_SEL =
        '.surface-composer-card, #ag-live-metrics-pill, .ag-live-metrics-pill, [data-ag-metrics-pill], #ag-live-metrics-tooltip, .monaco-editor, .monaco-diff-editor, .xterm';
      const BLOCK_TAG_IN_COPY_SEL =
        'p, div, li, ul, ol, pre, blockquote, table, tr, br, h1, h2, h3, h4, h5, h6, hr, section, article';
      const SEMANTIC_COPY_CONTEXT_SEL = 'li, pre, blockquote, h1, h2, h3, h4, h5, h6';

      // 双侧接缝（Seam）正则定义：被 singleTilde 误吞的 <del> 必然吃掉了左右各一个原本用作区间/约数/路径/语气的单 '~'
      const RE_NUM_END =
        /(?:\d(?:[%％‰℃℉°]|[kKmMgGtTbBpP][bB]?|ms|px|em|rem|vh|vw|pt|[smhdwySMHDWY]|[万亿千百十]|[秒分时天日周月年岁代期步层轮次条项个位名组套篇章节页行字元角块折倍成度级版号点])?|[A-Za-z]\d+|:\d{2})$/;
      const RE_NUM_START = /^(?:[¥￥$€£+\-±vVqQhHpP第]?\d)/;

      // 中文数词/星期序列：排除 "统一/唯一/万一/逐一/之一" 等以 "一" 结尾的非数词固定词
      const RE_CJK_END =
        /(?:(?:周|星期)[一二三四五六日天末]|[一二三四五六七八九十零〇两百千万]+|第[一二三四五六七八九十零〇两百千万]+[章节层级周期步条项]?)$/;
      const RE_CJK_FIXED_NON_NUM_END = /(?:统一|唯一|万一|逐一|之一|不一|专一|如一|单一|划一)$/;
      const RE_CJK_START =
        /^(?:(?:周|星期)[一二三四五六日天末]|[一二三四五六七八九十零〇两百千万]+(?:$|[^\u4e00-\u9fff]|[层级章节周期步条项个组号点成倍折楼栋室])|第[一二三四五六七八九十零〇两百千万])/;

      const RE_ALPHA_END = /(?:^|[^A-Za-z0-9_])[A-Za-z]$/;
      const RE_ALPHA_START = /^[A-Za-z](?:[^A-Za-z0-9_]|$)/;

      const RE_APPROX_END = /(?:[约近超逾]|大概|大约|将近|至少|至多)$/;
      const RE_TOKEN_GAP_LEFT = /(?:^|[\s(（\[【:：,，;；])$/;
      const RE_TOKEN_GAP_RIGHT = /[\s(（\[【:：,，;；]$/;
      const RE_TOKEN_HEAD = /^(?:\d|\/|\.\/)/;
      const RE_MODAL_END = /[呀啦呢哦喔嘛哇噢哈嘿嗯呗哒滴捏吖]$/;

      // 单一短值更正豁免（如 "从 1~~2~~3"、"原价1~~¥199~~¥99" 中 <del> 仅含单个数字/价格/版本号/星期，不含区间分隔词；保留 "1~2/3~4" 等双区间）
      const RE_SINGLE_SHORT_VALUE_TOKEN =
        /^(?:[¥￥$€£+\-±vVqQhHpP]?\d+(?:\.\d+)*(?:[%％‰℃℉°]|[A-Za-z]{1,4}|[元角块万亿千百十个件条项次倍折层版号])?|(?:周|星期)[一二三四五六日天末])$/;

      const liveDelTags = document.getElementsByTagName('del');
      const evalCache = typeof WeakMap === 'function' ? new WeakMap() : null;
      const observedParents = typeof WeakSet === 'function' ? new WeakSet() : null;
      const dirtyScopes = new Set();
      let pendingFullScan = false;
      let isSerializingCopy = false;
      let scanTimer = 0;
      let tailTimer = 0;
      let tildeTreeObs = null;
      let tildeParentObs = null;

      const resolveInlineBoundaryRoot = (del) => {
        const leafBlock = del.closest && del.closest(LEAF_BLOCK_SEL);
        if (leafBlock) {
          const mdRoot = del.closest(MD_CONTAINER_SEL);
          if (!mdRoot || mdRoot.contains(leafBlock)) {
            return leafBlock;
          }
        }
        return del.parentElement;
      };

      const collectInlineEdgeText = (node, fromStart, limit) => {
        if (!node || limit <= 0) return '';
        if (node.nodeType === 3) {
          const val = node.nodeValue || '';
          if (!val) return '';
          return fromStart ? val.slice(0, limit) : val.slice(-limit);
        }
        if (node.nodeType !== 1) return '';
        const tag = node.tagName;
        if (tag === 'BR' || tag === 'HR' || tag === 'IMG' || tag === 'SCRIPT' || tag === 'STYLE') {
          return '\n';
        }
        if (tag === 'DIV' || (node.matches && node.matches(LEAF_BLOCK_SEL))) {
          return '\n';
        }
        let acc = '';
        if (fromStart) {
          for (let c = node.firstChild; c && acc.length < limit; c = c.nextSibling) {
            const part = collectInlineEdgeText(c, true, limit - acc.length);
            const nlIdx = part.indexOf('\n');
            if (nlIdx >= 0) {
              acc += part.slice(0, nlIdx);
              break;
            }
            acc += part;
          }
        } else {
          for (let c = node.lastChild; c && acc.length < limit; c = c.previousSibling) {
            const part = collectInlineEdgeText(c, false, limit - acc.length);
            const nlIdx = part.lastIndexOf('\n');
            if (nlIdx >= 0) {
              acc = part.slice(nlIdx + 1) + acc;
              break;
            }
            acc = part + acc;
          }
        }
        return acc;
      };

      const getAdjacentInlineSlice = (del, dir, maxChars) => {
        const blockRoot = resolveInlineBoundaryRoot(del);
        if (!blockRoot) return '';
        const isPrev = dir === 'prev';
        let acc = '';
        let cur = del;
        while (cur && cur !== blockRoot && acc.length < maxChars) {
          let sib = isPrev ? cur.previousSibling : cur.nextSibling;
          while (sib && acc.length < maxChars) {
            if (sib.nodeType === 1) {
              const tag = sib.tagName;
              if (tag === 'BR' || tag === 'HR' || tag === 'DIV' || (sib.matches && sib.matches(LEAF_BLOCK_SEL))) {
                return acc;
              }
            }
            const needed = maxChars - acc.length;
            const part = collectInlineEdgeText(sib, !isPrev, needed);
            if (isPrev) {
              const nlIdx = part.lastIndexOf('\n');
              if (nlIdx >= 0) {
                return part.slice(nlIdx + 1) + acc;
              }
              acc = part + acc;
            } else {
              const nlIdx = part.indexOf('\n');
              if (nlIdx >= 0) {
                return acc + part.slice(0, nlIdx);
              }
              acc += part;
            }
            sib = isPrev ? sib.previousSibling : sib.nextSibling;
          }
          cur = cur.parentElement;
        }
        return acc;
      };

      const extractLongestTextLeafSample = (root) => {
        let best = '';
        const walk = (n) => {
          if (!n) return;
          if (n.nodeType === 3) {
            const t = (n.nodeValue || '').trim();
            if (t.length > best.length) best = t;
            return;
          }
          if (n.nodeType === 1) {
            for (let c = n.firstChild; c; c = c.nextSibling) walk(c);
          }
        };
        walk(root);
        return best.slice(0, 24);
      };

      const stripMarkdownCodeSpans = (md) =>
        md.replace(/```[\s\S]*?```/g, '').replace(/~~~[\s\S]*?~~~/g, '').replace(/`[^`\n]+`/g, '');

      const inspectHastNodeDelimiter = (hastNode) => {
        if (!hastNode || typeof hastNode !== 'object') return null;
        if (hastNode.tagName !== 'del' && hastNode.type !== 'delete') return null;
        const sOff = hastNode.position && hastNode.position.start && hastNode.position.start.offset;
        const eOff = hastNode.position && hastNode.position.end && hastNode.position.end.offset;
        if (typeof sOff !== 'number' || typeof eOff !== 'number' || eOff <= sOff) return null;
        const kids = hastNode.children;
        if (Array.isArray(kids) && kids.length > 0) {
          const c0Start = kids[0] && kids[0].position && kids[0].position.start && kids[0].position.start.offset;
          if (typeof c0Start === 'number' && c0Start > sOff) {
            const openWidth = c0Start - sOff;
            if (openWidth === 1) return true;
            if (openWidth >= 2) return false;
          }
        }
        return null;
      };

      const checkReactFiberSingleTilde = (del, text) => {
        try {
          const ownKeys = Object.keys(del);
          let fiber = null;
          for (let i = 0; i < ownKeys.length; i++) {
            const k = ownKeys[i];
            if (k.startsWith('__reactProps$')) {
              const p = del[k];
              if (p && p.node) {
                const verdict = inspectHastNodeDelimiter(p.node);
                if (verdict !== null) return verdict;
              }
            } else if (k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')) {
              fiber = del[k];
            }
          }
          if (!fiber) return null;

          const anchorSample = extractLongestTextLeafSample(del) || text.trim().slice(0, 16);
          if (!anchorSample) return null;

          let cur = fiber;
          for (let depth = 0; cur && depth < 14; depth++, cur = cur.return) {
            const mp = cur.memoizedProps;
            if (!mp || typeof mp !== 'object') continue;
            if (depth <= 4 && mp.node) {
              const verdict = inspectHastNodeDelimiter(mp.node);
              if (verdict !== null) return verdict;
            }
            const rawCandidates = [mp.children, mp.content, mp.markdown, mp.source, mp.text, mp.value];
            for (let j = 0; j < rawCandidates.length; j++) {
              const cand = rawCandidates[j];
              if (typeof cand !== 'string' || cand.length < text.length + 2 || cand.length > 250000) continue;
              // 强制验证该候选源码确实归属当前包含此 <del> 的消息，防止误读外层无关标题/摘要属性
              if (!cand.includes(anchorSample)) continue;

              const proseOnly = stripMarkdownCodeSpans(cand);
              if (!proseOnly.includes('~')) continue;
              if (/<\s*del\b/i.test(proseOnly)) return null;

              if (!proseOnly.includes('~~')) {
                return true;
              }
              const strippedDouble = proseOnly.replace(/~{2,}/g, '');
              const firstTilde = strippedDouble.indexOf('~');
              if (firstTilde < 0 || strippedDouble.indexOf('~', firstTilde + 1) < 0) {
                return false;
              }
              const hasDoubleExact = proseOnly.includes('~~' + text + '~~');
              const withoutDoubleSpans = proseOnly.replace(/~~[\s\S]*?~~/g, '');
              const hasSingleExact = withoutDoubleSpans.includes('~' + text + '~');
              if (hasSingleExact && !hasDoubleExact) return true;
              if (hasDoubleExact && !hasSingleExact) return false;
              return null;
            }
          }
        } catch (e) {}
        return null;
      };

      const classifyLeftSeam = (prev, text) => {
        if (RE_NUM_END.test(prev) && RE_NUM_START.test(text)) return 'num';
        if (RE_CJK_END.test(prev) && !RE_CJK_FIXED_NON_NUM_END.test(prev) && RE_CJK_START.test(text)) return 'cjk';
        if (RE_ALPHA_END.test(prev) && RE_ALPHA_START.test(text)) return 'alpha';
        if (RE_APPROX_END.test(prev) && /^\d/.test(text)) return 'approx';
        if (RE_TOKEN_GAP_LEFT.test(prev) && RE_TOKEN_HEAD.test(text)) return 'tokenhead';
        if (RE_MODAL_END.test(prev)) return 'modal';
        return null;
      };

      const classifyRightSeam = (text, next) => {
        if (RE_NUM_END.test(text) && RE_NUM_START.test(next)) return 'num';
        if (RE_CJK_END.test(text) && !RE_CJK_FIXED_NON_NUM_END.test(text) && RE_CJK_START.test(next)) return 'cjk';
        if (RE_ALPHA_END.test(text) && RE_ALPHA_START.test(next)) return 'alpha';
        if (RE_APPROX_END.test(text) && /^\d/.test(next)) return 'approx';
        if (RE_TOKEN_GAP_RIGHT.test(text) && RE_TOKEN_HEAD.test(next)) return 'tokenhead';
        if (RE_MODAL_END.test(text) && (next === '' || /^[\s，、；。！？：,;.!?）)\]】”’"']/.test(next))) {
          return 'modal';
        }
        return null;
      };

      const shouldRestoreSingleTilde = (del, prevSlice, text, nextSlice) => {
        const fiberVerdict = checkReactFiberSingleTilde(del, text);
        if (fiberVerdict !== null) return fiberVerdict;

        const leftKind = classifyLeftSeam(prevSlice, text);
        if (!leftKind) return false;
        const rightKind = classifyRightSeam(text, nextSlice);
        if (!rightKind) return false;

        // 豁免单一短值更正（如 "共1~~3~~5个"、"改为周一~~周二~~周三"），此类 <del> 内无跨区间分隔文本
        if (RE_SINGLE_SHORT_VALUE_TOKEN.test(text.trim())) {
          return false;
        }

        return true;
      };

      const observeParentBlockForStreaming = (del) => {
        if (!tildeParentObs || !observedParents) return;
        const hostBlock = resolveInlineBoundaryRoot(del);
        if (!hostBlock || observedParents.has(hostBlock)) return;
        observedParents.add(hostBlock);
        try {
          tildeParentObs.observe(hostBlock, {
            childList: true,
            characterData: true,
            subtree: true
          });
        } catch (e) {}
      };

      const evaluateSingleDelElement = (del) => {
        if (!del || del.nodeType !== 1) return;
        if (
          isPdfSubtree(del) ||
          !del.closest ||
          !del.closest(MD_CONTAINER_SEL) ||
          del.closest(EXCLUDE_DEL_ANCESTOR_SEL)
        ) {
          if (del.hasAttribute(TILDE_RESTORED_ATTR)) {
            del.removeAttribute(TILDE_RESTORED_ATTR);
          }
          return;
        }

        observeParentBlockForStreaming(del);

        const text = del.textContent || '';
        if (!text) {
          if (del.hasAttribute(TILDE_RESTORED_ATTR)) {
            del.removeAttribute(TILDE_RESTORED_ATTR);
          }
          return;
        }

        const prevSlice = getAdjacentInlineSlice(del, 'prev', 10);
        const nextSlice = getAdjacentInlineSlice(del, 'next', 10);
        const sig =
          prevSlice +
          '\u0000' +
          text.length +
          ':' +
          text.slice(0, 12) +
          ':' +
          text.slice(-12) +
          '\u0000' +
          nextSlice;

        let restore = false;
        const cached = evalCache ? evalCache.get(del) : null;
        if (cached && cached.sig === sig) {
          restore = cached.restore;
        } else {
          restore = shouldRestoreSingleTilde(del, prevSlice, text, nextSlice);
          if (evalCache) {
            evalCache.set(del, { sig, restore });
          }
        }

        if (restore) {
          if (del.getAttribute(TILDE_RESTORED_ATTR) !== '1') {
            del.setAttribute(TILDE_RESTORED_ATTR, '1');
          }
        } else if (del.hasAttribute(TILDE_RESTORED_ATTR)) {
          del.removeAttribute(TILDE_RESTORED_ATTR);
        }
      };

      const scanAllCandidateDels = () => {
        if (isSerializingCopy || !tildeFixOn) return;
        const count = liveDelTags.length;
        for (let i = 0; i < count; i++) {
          evaluateSingleDelElement(liveDelTags[i]);
        }
      };

      const flushScheduledScans = () => {
        if (isSerializingCopy || !tildeFixOn) {
          dirtyScopes.clear();
          pendingFullScan = false;
          return;
        }
        if (pendingFullScan || dirtyScopes.size > 16) {
          dirtyScopes.clear();
          pendingFullScan = false;
          scanAllCandidateDels();
          return;
        }
        const scopes = Array.from(dirtyScopes);
        dirtyScopes.clear();
        for (let i = 0; i < scopes.length; i++) {
          const sc = scopes[i];
          if (!sc || sc.nodeType !== 1) continue;
          if (sc.tagName === 'DEL') {
            evaluateSingleDelElement(sc);
            continue;
          }
          const localDels = sc.getElementsByTagName ? sc.getElementsByTagName('del') : [];
          for (let j = 0; j < localDels.length; j++) {
            evaluateSingleDelElement(localDels[j]);
          }
        }
      };

      const scheduleTildeScan = (scopeEl, withTailSettle) => {
        if (isSerializingCopy || !tildeFixOn) return;
        if (scopeEl && scopeEl.nodeType === 1) {
          dirtyScopes.add(scopeEl);
        } else {
          pendingFullScan = true;
        }
        if (!scanTimer) {
          scanTimer = setTimeout(() => {
            scanTimer = 0;
            flushScheduledScans();
          }, 60);
        }
        if (withTailSettle) {
          if (tailTimer) clearTimeout(tailTimer);
          tailTimer = setTimeout(() => {
            tailTimer = 0;
            scanAllCandidateDels();
          }, 320);
        }
      };

      // 查找 <del> 内部首个与末个文本叶子边界，兼容 Chromium 鼠标拖选整行时 Range 端点落在 (#text, 0) / (#text, len) 的行为
      const findFirstTextLeaf = (root) => {
        for (let c = root.firstChild; c; c = c.nextSibling) {
          if (c.nodeType === 3 && (c.nodeValue || '').length > 0) return c;
          if (c.nodeType === 1) {
            const hit = findFirstTextLeaf(c);
            if (hit) return hit;
          }
        }
        return null;
      };

      const findLastTextLeaf = (root) => {
        for (let c = root.lastChild; c; c = c.previousSibling) {
          if (c.nodeType === 3 && (c.nodeValue || '').length > 0) return c;
          if (c.nodeType === 1) {
            const hit = findLastTextLeaf(c);
            if (hit) return hit;
          }
        }
        return null;
      };

      const sanitizeCopiedFragmentHtml = (container, commonAncestor) => {
        const cleanClone = container.cloneNode(true);
        const els = cleanClone.querySelectorAll ? cleanClone.querySelectorAll('*') : [];
        for (let i = 0; i < els.length; i++) {
          const el = els[i];
          el.removeAttribute('class');
          el.removeAttribute('style');
          if (el.attributes) {
            const toRemove = [];
            for (let j = 0; j < el.attributes.length; j++) {
              const an = el.attributes[j].name;
              if (an.startsWith('data-')) toRemove.push(an);
            }
            for (let j = 0; j < toRemove.length; j++) el.removeAttribute(toRemove[j]);
          }
        }
        let html = cleanClone.innerHTML;
        const ancEl =
          commonAncestor && commonAncestor.nodeType === 1
            ? commonAncestor
            : commonAncestor
              ? commonAncestor.parentElement
              : null;
        const ctxBlock = ancEl && ancEl.closest ? ancEl.closest(SEMANTIC_COPY_CONTEXT_SEL) : null;
        if (ctxBlock) {
          const tag = ctxBlock.tagName.toLowerCase();
          if (tag === 'li') {
            const listParent = ctxBlock.parentElement;
            const listTag = listParent && listParent.tagName === 'OL' ? 'ol' : 'ul';
            html = `<${listTag}><li>${html}</li></${listTag}>`;
          } else if (tag === 'pre') {
            html = `<pre><code>${html}</code></pre>`;
          } else {
            html = `<${tag}>${html}</${tag}>`;
          }
        }
        return html;
      };

      // 选区与剪贴板无损补回 '~'（按文档序一一映射，0 真实 DOM 属性写入）
      const buildRestoredSelectionPayload = (range) => {
        if (!range || range.collapsed || !tildeFixOn) return null;
        const restoredDels = document.querySelectorAll('del[' + TILDE_RESTORED_ATTR + '="1"]');
        if (!restoredDels || restoredDels.length === 0) return null;

        const touchedModes = [];
        for (let i = 0; i < restoredDels.length; i++) {
          const d = restoredDels[i];
          try {
            if (typeof range.intersectsNode === 'function' && !range.intersectsNode(d)) continue;
            const firstLeaf = findFirstTextLeaf(d);
            const lastLeaf = findLastTextLeaf(d);
            const innerRange = document.createRange();
            if (firstLeaf && lastLeaf) {
              innerRange.setStart(firstLeaf, 0);
              innerRange.setEnd(lastLeaf, (lastLeaf.nodeValue || '').length);
            } else {
              innerRange.selectNodeContents(d);
            }
            // W3C Range: END_TO_START 比较 this.start vs src.end；START_TO_END 比较 this.end vs src.start
            // 严格排除仅在边界点零宽度相贴但未选入任何内部字符的相邻选区
            if (
              range.compareBoundaryPoints(Range.END_TO_START, innerRange) >= 0 ||
              range.compareBoundaryPoints(Range.START_TO_END, innerRange) <= 0
            ) {
              continue;
            }
            const hasLeft = range.compareBoundaryPoints(Range.START_TO_START, innerRange) <= 0;
            const hasRight = range.compareBoundaryPoints(Range.END_TO_END, innerRange) >= 0;
            touchedModes.push(hasLeft && hasRight ? 'both' : hasLeft ? 'left' : hasRight ? 'right' : 'none');
          } catch (e) {}
        }
        if (touchedModes.length === 0) return null;

        isSerializingCopy = true;
        let offscreenHost = null;
        try {
          const frag = range.cloneContents();
          const wrap = document.createElement('div');
          wrap.appendChild(frag);
          const clonedDels = wrap.querySelectorAll('del[' + TILDE_RESTORED_ATTR + '="1"]');
          if (!clonedDels || clonedDels.length === 0) {
            return null;
          }

          for (let i = 0; i < clonedDels.length; i++) {
            const cd = clonedDels[i];
            const parent = cd.parentNode;
            if (!parent) continue;
            const sides = i < touchedModes.length ? touchedModes[i] : 'both';
            const rep = document.createDocumentFragment();
            if (sides === 'both' || sides === 'left') {
              rep.appendChild(document.createTextNode('~'));
            }
            while (cd.firstChild) {
              rep.appendChild(cd.firstChild);
            }
            if (sides === 'both' || sides === 'right') {
              rep.appendChild(document.createTextNode('~'));
            }
            parent.replaceChild(rep, cd);
          }

          const html = sanitizeCopiedFragmentHtml(wrap, range.commonAncestorContainer);
          let plain = '';
          if (!wrap.querySelector(BLOCK_TAG_IN_COPY_SEL)) {
            plain = wrap.textContent || '';
          } else if (document.body) {
            offscreenHost = document.createElement('div');
            offscreenHost.setAttribute('aria-hidden', 'true');
            offscreenHost.setAttribute('data-ag-no-i18n', '1');
            offscreenHost.style.cssText =
              'position:fixed !important;left:-99999px !important;top:0 !important;opacity:0 !important;pointer-events:none !important;white-space:normal !important;';
            offscreenHost.appendChild(wrap);
            document.body.appendChild(offscreenHost);
            plain = typeof offscreenHost.innerText === 'string' ? offscreenHost.innerText : offscreenHost.textContent || '';
          } else {
            plain = wrap.textContent || '';
          }
          return { plain, html };
        } catch (e) {
          return null;
        } finally {
          if (offscreenHost && offscreenHost.parentNode) {
            try {
              offscreenHost.parentNode.removeChild(offscreenHost);
            } catch (err) {}
          }
          isSerializingCopy = false;
        }
      };

      window.__ag_serialize_selection_range = (range, fallbackText) => {
        const res = buildRestoredSelectionPayload(range);
        return res && typeof res.plain === 'string' ? res.plain : fallbackText;
      };

      const onDocumentCopy = (e) => {
        try {
          if (isSerializingCopy || !tildeFixOn || !e || !e.clipboardData) return;
          const t = e.target;
          if (
            t &&
            t.nodeType === 1 &&
            (t.tagName === 'INPUT' ||
              t.tagName === 'TEXTAREA' ||
              (t.closest && t.closest('[contenteditable="true"], .monaco-editor, .xterm')))
          ) {
            return;
          }
          const sel = window.getSelection ? window.getSelection() : null;
          if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
          const payload = buildRestoredSelectionPayload(sel.getRangeAt(0));
          if (!payload) return;
          e.clipboardData.setData('text/plain', payload.plain);
          if (payload.html) {
            e.clipboardData.setData('text/html', payload.html);
          }
          e.preventDefault();
          if (typeof e.stopImmediatePropagation === 'function') {
            e.stopImmediatePropagation();
          }
        } catch (err) {}
      };

      document.addEventListener('copy', onDocumentCopy, true);

      if (typeof MutationObserver === 'function') {
        tildeParentObs = new MutationObserver((mutations) => {
          if (isSerializingCopy) return;
          for (let i = 0; i < mutations.length; i++) {
            const mt = mutations[i].target;
            const el = mt && mt.nodeType === 1 ? mt : mt ? mt.parentElement : null;
            const scope = (el && el.closest && el.closest(LEAF_BLOCK_SEL)) || el;
            if (scope) {
              scheduleTildeScan(scope, false);
            }
          }
        });

        tildeTreeObs = new MutationObserver((mutations) => {
          if (isSerializingCopy) return;
          for (let i = 0; i < mutations.length; i++) {
            const m = mutations[i];
            const added = m.addedNodes;
            if (!added || added.length === 0) continue;
            const mt = m.target;
            if (mt && mt.nodeType === 1) {
              if (
                mt.id === 'ag-live-metrics-pill' ||
                isPdfSubtree(mt) ||
                (mt.closest && mt.closest(IGNORE_MUTATION_ANCESTOR_SEL))
              ) {
                continue;
              }
            }
            for (let j = 0; j < added.length; j++) {
              const n = added[j];
              if (!n || n.nodeType !== 1) continue;
              if (n.tagName === 'DEL') {
                scheduleTildeScan(resolveInlineBoundaryRoot(n) || n, true);
              } else if (typeof n.getElementsByTagName === 'function' && n.getElementsByTagName('del').length > 0) {
                scheduleTildeScan(n, true);
              }
            }
          }
        });

        const startObserving = () => {
          const root = document.body || document.documentElement;
          if (!root || !tildeTreeObs) return;
          try {
            tildeTreeObs.observe(root, { childList: true, subtree: true });
          } catch (e) {}
          if (liveDelTags.length > 0) {
            scanAllCandidateDels();
          }
        };

        if (document.body) {
          startObserving();
        } else {
          window.addEventListener('DOMContentLoaded', startObserving, { once: true });
        }
      } else if (liveDelTags.length > 0) {
        scanAllCandidateDels();
      }

      window.__ag_scan_cjk_tildes_fn = scanAllCandidateDels;

      window.__ag_cleanup_fns.push(() => {
        if (scanTimer) {
          clearTimeout(scanTimer);
          scanTimer = 0;
        }
        if (tailTimer) {
          clearTimeout(tailTimer);
          tailTimer = 0;
        }
        dirtyScopes.clear();
        pendingFullScan = false;
        if (tildeTreeObs) {
          try {
            tildeTreeObs.disconnect();
          } catch (e) {}
          tildeTreeObs = null;
        }
        if (tildeParentObs) {
          try {
            tildeParentObs.disconnect();
          } catch (e) {}
          tildeParentObs = null;
        }
        document.removeEventListener('copy', onDocumentCopy, true);
        window.__ag_serialize_selection_range = null;
        window.__ag_scan_cjk_tildes_fn = null;
      });
    }
  }
