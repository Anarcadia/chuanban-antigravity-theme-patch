  // ============================================================================
  // 4. 高性能界面汉化引擎（无原型词典 + WeakMap O(1) 隔离缓存 + 单遍扫描 + 首字符分流）
  // ============================================================================
  if (window.__ag_i18n_observer) {
    try {
      window.__ag_i18n_observer.disconnect();
    } catch (e) {}
    window.__ag_i18n_observer = null;
  }
  if (typeof window.__ag_i18n_targeted_cleanup === 'function') {
    try {
      window.__ag_i18n_targeted_cleanup();
    } catch (e) {}
    window.__ag_i18n_targeted_cleanup = null;
  }

  const DICT = Object.assign(Object.create(null), boot.i18nDict || {});
  window.__ag_i18n_dict = DICT;

  // 大小写不敏感兜底索引与弯撇号 (\u2018/\u2019 -> ') 归一化（2.31.1+ 并存多种大小写与排版弯引号文案）
  // 仅对首字母大写的界面文案启用大小写兜底，避免误伤小写标识符；精确匹配始终优先。
  const RE_CURLY_APOS = /[\u2018\u2019]/g;
  const DICT_APOS = new Map();
  const DICT_CI = new Map();
  for (const k in DICT) {
    const v = DICT[k];
    if (typeof v !== 'string') continue;
    const kNorm = k.indexOf('\u2019') !== -1 || k.indexOf('\u2018') !== -1 ? k.replace(RE_CURLY_APOS, "'") : k;
    if (kNorm !== k && !(kNorm in DICT) && !DICT_APOS.has(kNorm)) {
      DICT_APOS.set(kNorm, v);
    }
    const lk = kNorm.toLowerCase();
    if (!DICT_CI.has(lk)) DICT_CI.set(lk, v);
  }
  const SWARM_FRAME_ONLY_DICT = IS_SWARM_PLUGIN_FRAME
    ? {
        Coordinator: '协调器',
        Goal: '目标',
        Threads: '工作流',
        Now: '当前',
        Progress: '进度',
        Stuck: '受阻停滞',
        Moving: '推进中',
        Waiting: '等待中',
        Resting: '休眠待命',
        'Standing by': '待命中',
        Blocked: '受阻',
        'Not started': '未开始',
        'In progress': '进行中',
        Reconnecting: '正在重连',
        'Nothing blocked': '无受阻项',
        'Needs you': '需您处理',
        'Planned next': '后续计划',
        Other: '其他',
        Tasks: '任务',
        Task: '任务',
        Active: '活跃中',
        Team: '团队',
        'The team': '团队成员',
        Retired: '已退役',
        Error: '错误',
        Killed: '已终止',
        Frames: '关键帧',
        Previous: '上一帧',
        Next: '下一帧',
        Hive: '蜂巢图谱',
        'Graph view': '图谱视图',
        'Close preview': '关闭预览',
        'Open in new tab': '在新标签页打开',
        updating: '更新中',
        watching: '监听中',
        stopped: '已停止',
        stale: '待刷新',
        running: '运行中',
        '(archived)': '（已归档）',
        '(empty)': '（空）',
        'tasks done': '项任务已完成',
        'Tasks done': '已完成任务',
        'Message just sent': '刚发送消息',
        'Waiting on': '等待响应',
        'Latest action': '最新动作',
        Zoom: '缩放',
        Done: '已完成',
        All: '全部',
        'All channels': '全部频道',
        'All workers': '全部协作者',
        'Filter by worker': '按协作者筛选',
        'Posts in every channel': '查看所有频道的发言',
        'Updates automatically': '自动实时更新',
        'Lost contact with the swarm sidecar; retrying': '与蜂群侧车断开连接，正在重试',
        Overview: '概览',
        "Narrator's page": '纪要员页面',
        "Retry narrator's page": '重试纪要员页面',
        "narrator's page · AI-generated": '纪要员页面 · AI 生成',
        'Narrator view (AI-generated)': '纪要员视图（AI 生成）',
        'Click to hide from the board': '点击在看板中隐藏',
        'Hidden from the board; click to show': '已在看板中隐藏；点击显示',
        'Nothing waiting': '无等待项',
        'Nothing stuck': '无停滞项',
        'Nothing needs you': '无需您处理项',
        'Nothing running': '无运行项',
        'Compare with now': '与当前对比',
        'Open full timeline': '打开完整时间轴'
      }
    : null;

  // ============================================================================
  // 4.1 Native `chrome.i18n` Catalog Memory Overlay & 4-Layer Vibe-Coding Engine (`v6.5`)
  // ============================================================================
  const RAW_PACK_LAYER =
    I18N_CUSTOM_SLOT && I18N_CUSTOM_SLOT.packLayer && typeof I18N_CUSTOM_SLOT.packLayer === 'object'
      ? I18N_CUSTOM_SLOT.packLayer
      : { terms: {}, byZh: {}, byEn: {} };
  const RAW_OVERRIDE_LAYER =
    I18N_CUSTOM_SLOT && I18N_CUSTOM_SLOT.overrideLayer && typeof I18N_CUSTOM_SLOT.overrideLayer === 'object'
      ? I18N_CUSTOM_SLOT.overrideLayer
      : {
          terms: (I18N_CUSTOM_SLOT && I18N_CUSTOM_SLOT.terms) || {},
          byZh: (I18N_CUSTOM_SLOT && I18N_CUSTOM_SLOT.byZh) || {},
          byEn: (I18N_CUSTOM_SLOT && I18N_CUSTOM_SLOT.byEn) || {}
        };

  function escapeRegexLiteral(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function normalizeLooseZhKey(raw) {
    const s = String(raw || '')
      .trim()
      .replace(/\u2026/g, '...')
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/\uFF08/g, '(')
      .replace(/\uFF09/g, ')')
      .replace(/\uFF1A/g, ':')
      .replace(/\uFF0C/g, ',')
      .replace(/\uFF1F/g, '?')
      .replace(/\uFF01/g, '!')
      .replace(/[ \t]+/g, ' ');
    return s;
  }

  function stripTrailingPeriodKey(loose) {
    if (!loose || loose.length < 3) return '';
    if (loose.endsWith('...')) return '';
    return loose.replace(/[。.]+$/, '');
  }

  const RE_PURE_ASCII_WORD = /^[A-Za-z][A-Za-z0-9_-]*$/;
  const RE_STARTS_CJK = /^[\u4e00-\u9fff]/;
  const RE_ENDS_CJK = /[\u4e00-\u9fff]$/;
  const RE_STARTS_ASCII_ALNUM = /^[A-Za-z0-9]/;
  const RE_ENDS_ASCII_ALNUM = /[A-Za-z0-9]$/;
  const RE_ICU_HEADER = /\{\s*[A-Za-z0-9_]+\s*,\s*(?:plural|select|selectordinal)\s*,/;
  const RE_PROTECTED_STD = /\$[A-Za-z0-9_]+\$|\$\d+|\$\$|\{[A-Za-z0-9_]+\}/g;
  const RE_PROTECTED_ICU =
    /\$[A-Za-z0-9_]+\$|\$\d+|\$\$|\{\s*[A-Za-z0-9_]+\s*,\s*(?:plural|select|selectordinal)\s*,|(?:=[0-9]+|[A-Za-z0-9_-]+)\s*\{|[{}#]/g;

  function compileSinglePassTerms(rawTermsObj) {
    const entries = Object.entries(rawTermsObj || {}).filter(
      ([k, v]) => typeof k === 'string' && k.length > 0 && typeof v === 'string' && k !== v
    );
    if (entries.length === 0) return null;
    entries.sort((a, b) => b[0].length - a[0].length);

    const exactMap = new Map();
    const asciiToCjkLeft = [];
    const asciiToCjkRight = [];
    const cjkToAsciiLeft = [];
    const cjkToAsciiRight = [];

    const patterns = entries.map(([fromStr, toStr]) => {
      exactMap.set(fromStr, toStr);
      const esc = escapeRegexLiteral(fromStr);
      if (RE_STARTS_ASCII_ALNUM.test(fromStr) && RE_STARTS_CJK.test(toStr) && toStr.length > 0) {
        asciiToCjkLeft.push(escapeRegexLiteral(toStr));
      }
      if (RE_ENDS_ASCII_ALNUM.test(fromStr) && RE_ENDS_CJK.test(toStr) && toStr.length > 0) {
        asciiToCjkRight.push(escapeRegexLiteral(toStr));
      }
      if (RE_STARTS_CJK.test(fromStr) && RE_STARTS_ASCII_ALNUM.test(toStr) && toStr.length > 0) {
        cjkToAsciiLeft.push(escapeRegexLiteral(toStr));
      }
      if (RE_ENDS_CJK.test(fromStr) && RE_ENDS_ASCII_ALNUM.test(toStr) && toStr.length > 0) {
        cjkToAsciiRight.push(escapeRegexLiteral(toStr));
      }
      if (RE_PURE_ASCII_WORD.test(fromStr)) {
        return `(?<![A-Za-z0-9_])${esc}(?![A-Za-z0-9_])`;
      }
      return esc;
    });

    const singlePassRe = new RegExp(patterns.join('|'), 'g');
    const collapseLeftRe =
      asciiToCjkLeft.length > 0 ? new RegExp(`([\\u4e00-\\u9fff])[ \\t]+(${asciiToCjkLeft.join('|')})`, 'g') : null;
    const collapseRightRe =
      asciiToCjkRight.length > 0 ? new RegExp(`(${asciiToCjkRight.join('|')})[ \\t]+([\\u4e00-\\u9fff])`, 'g') : null;
    const padLeftRe =
      cjkToAsciiLeft.length > 0 ? new RegExp(`([\\u4e00-\\u9fff])(${cjkToAsciiLeft.join('|')})`, 'g') : null;
    const padRightRe =
      cjkToAsciiRight.length > 0 ? new RegExp(`(${cjkToAsciiRight.join('|')})([\\u4e00-\\u9fff])`, 'g') : null;

    return {
      sourceKeys: new Set(entries.map(([k]) => k)),
      applySegment(seg) {
        if (!seg) return seg;
        singlePassRe.lastIndex = 0;
        let hit = false;
        let out = seg.replace(singlePassRe, (m) => {
          if (exactMap.has(m)) {
            hit = true;
            return exactMap.get(m);
          }
          return m;
        });
        if (!hit) return seg;
        if (collapseLeftRe) out = out.replace(collapseLeftRe, '$1$2');
        if (collapseRightRe) out = out.replace(collapseRightRe, '$1$2');
        if (padLeftRe) out = out.replace(padLeftRe, '$1 $2');
        if (padRightRe) out = out.replace(padRightRe, '$1 $2');
        return out;
      }
    };
  }

  function applyCompiledTermsSafe(rawMsg, compiledTerms, extraArtifactEnSource = '') {
    const str = String(rawMsg || '');
    const wantArtifactRule = Boolean(extraArtifactEnSource && /artifact/i.test(extraArtifactEnSource) && str.indexOf('产物') !== -1);
    if (!str || (!compiledTerms && !wantArtifactRule)) return str;
    const tokenRe = RE_ICU_HEADER.test(str) ? RE_PROTECTED_ICU : RE_PROTECTED_STD;
    tokenRe.lastIndex = 0;
    const transformSeg = (seg) => {
      let s = seg;
      if (wantArtifactRule && s.indexOf('产物') !== -1) {
        s = s
          .replace(/产物/g, 'Artifact')
          .replace(/([\u4e00-\u9fff])(Artifact)\b/g, '$1 $2')
          .replace(/\b(Artifact)([\u4e00-\u9fff])/g, '$1 $2');
      }
      if (compiledTerms) {
        s = compiledTerms.applySegment(s);
      }
      return s;
    };
    let lastIdx = 0;
    let result = '';
    let m;
    while ((m = tokenRe.exec(str)) !== null) {
      if (m.index > lastIdx) {
        result += transformSeg(str.slice(lastIdx, m.index));
      }
      result += m[0];
      lastIdx = m.index + m[0].length;
    }
    if (lastIdx < str.length) {
      result += transformSeg(str.slice(lastIdx));
    }
    return result;
  }

  function compileCustomI18nLayer(rawLayer) {
    const byEnExact = Object.create(null);
    const byEnCi = new Map();
    for (const [k, v] of Object.entries((rawLayer && rawLayer.byEn) || {})) {
      if (!k || typeof v !== 'string') continue;
      byEnExact[k] = v;
      const norm = k.replace(RE_CURLY_APOS, "'");
      if (norm !== k && !(norm in byEnExact)) byEnExact[norm] = v;
      if (norm.length >= 2) {
        const lk = norm.toLowerCase();
        if (!byEnCi.has(lk)) byEnCi.set(lk, v);
      }
    }

    const byZhExact = Object.create(null);
    const byZhLoose = new Map();
    const byZhNoPeriod = new Map();
    let hasByZh = false;
    for (const [k, v] of Object.entries((rawLayer && rawLayer.byZh) || {})) {
      if (!k || typeof v !== 'string') continue;
      hasByZh = true;
      byZhExact[k] = v;
      const loose = normalizeLooseZhKey(k);
      if (loose && !byZhLoose.has(loose)) byZhLoose.set(loose, v);
      const noPer = stripTrailingPeriodKey(loose);
      if (noPer && !byZhNoPeriod.has(noPer)) byZhNoPeriod.set(noPer, v);
    }

    const compiledTerms = compileSinglePassTerms((rawLayer && rawLayer.terms) || {});
    const hasByEn = Object.keys(byEnExact).length > 0;

    return {
      hasAny: Boolean(hasByEn || hasByZh || compiledTerms),
      hasByEn,
      hasByZh,
      compiledTerms,
      lookupEn(enMsg) {
        if (!hasByEn || !enMsg) return null;
        if (Object.prototype.hasOwnProperty.call(byEnExact, enMsg)) return byEnExact[enMsg];
        const norm = enMsg.indexOf('\u2019') !== -1 || enMsg.indexOf('\u2018') !== -1 ? enMsg.replace(RE_CURLY_APOS, "'") : enMsg;
        if (Object.prototype.hasOwnProperty.call(byEnExact, norm)) return byEnExact[norm];
        if (norm.length >= 3) {
          const lk = norm.toLowerCase();
          if (byEnCi.has(lk)) return byEnCi.get(lk);
        }
        return null;
      },
      lookupZh(zhCandidate) {
        if (!hasByZh || !zhCandidate) return null;
        if (Object.prototype.hasOwnProperty.call(byZhExact, zhCandidate)) return byZhExact[zhCandidate];
        const loose = normalizeLooseZhKey(zhCandidate);
        if (loose && byZhLoose.has(loose)) return byZhLoose.get(loose);
        const noPer = stripTrailingPeriodKey(loose);
        if (noPer && byZhNoPeriod.has(noPer)) return byZhNoPeriod.get(noPer);
        return null;
      },
      applyTerms(str) {
        if (!compiledTerms) return str;
        return applyCompiledTermsSafe(str, compiledTerms, '');
      }
    };
  }

  const PACK_LAYER = compileCustomI18nLayer(RAW_PACK_LAYER);
  const OVERRIDE_LAYER = compileCustomI18nLayer(RAW_OVERRIDE_LAYER);
  const USER_DEFINED_TERM_SOURCES = new Set([
    ...(PACK_LAYER.compiledTerms ? PACK_LAYER.compiledTerms.sourceKeys : []),
    ...(OVERRIDE_LAYER.compiledTerms ? OVERRIDE_LAYER.compiledTerms.sourceKeys : [])
  ]);

  // If user explicitly defined a custom term rule for an official source word replaced by Chuanban
  // (e.g. `{"智能体": "AI 助手"}`), Chuanban's default term rule & static DICT yield on that word so user `terms` match it directly!
  const CHUANBAN_CORE_TERM_PAIRS = [
    ['子智能体', '子 Agent'],
    ['智能体', 'Agent'],
    ['工作树', 'Worktree'],
    ['旁路提问', '支线提问'],
    ['旁路问题', '支线提问'],
    ['交付工件', 'Artifact'],
    ['沙箱', '沙盒'],
    ['您的', '你的'],
    ['您', '你']
  ];
  const ACTIVE_CHUANBAN_CORE_TERM_OBJ = Object.create(null);
  const YIELDED_CHUANBAN_OFFICIAL_TERMS = [];
  for (const [fromStr, toStr] of CHUANBAN_CORE_TERM_PAIRS) {
    const yieldsToUserTerm = [...USER_DEFINED_TERM_SOURCES].some(
      (uk) => uk && (uk === fromStr || fromStr.indexOf(uk) !== -1 || uk.indexOf(fromStr) !== -1)
    );
    if (!yieldsToUserTerm) {
      ACTIVE_CHUANBAN_CORE_TERM_OBJ[fromStr] = toStr;
    } else {
      YIELDED_CHUANBAN_OFFICIAL_TERMS.push(fromStr);
    }
  }
  const COMPILED_CHUANBAN_CORE_TERMS = compileSinglePassTerms(ACTIVE_CHUANBAN_CORE_TERM_OBJ);
  const ALLOW_CORE_ARTIFACT_RULE = !USER_DEFINED_TERM_SOURCES.has('产物');
  if (!ALLOW_CORE_ARTIFACT_RULE) {
    YIELDED_CHUANBAN_OFFICIAL_TERMS.push('产物');
  }

  function extractRequiredPlaceholders(msg) {
    const req = [];
    const s = String(msg || '');
    const re = /\$[A-Za-z0-9_]+\$|\$\d+/g;
    let m;
    while ((m = re.exec(s)) !== null) {
      req.push(m[0].toLowerCase());
    }
    return req;
  }

  function hasBalancedBraces(s) {
    let depth = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c === 123) depth++;
      else if (c === 125) {
        depth--;
        if (depth < 0) return false;
      }
    }
    return depth === 0;
  }

  function isSafeCatalogOverride(candidate, refOfficialMsg, refEnMsg) {
    if (typeof candidate !== 'string' || !candidate) return false;
    const req = extractRequiredPlaceholders(refOfficialMsg || refEnMsg || '');
    if (req.length > 0) {
      const lowCand = candidate.toLowerCase();
      for (let i = 0; i < req.length; i++) {
        if (lowCand.indexOf(req[i]) === -1) return false;
      }
    }
    if (RE_ICU_HEADER.test(refOfficialMsg || refEnMsg || '') && !hasBalancedBraces(candidate)) {
      return false;
    }
    return true;
  }

  let i18nRenderEpoch = (Number(window.__ag_i18n_render_epoch) || 0) + 1;
  window.__ag_i18n_render_epoch = i18nRenderEpoch;
  function bumpI18nRenderEpoch() {
    i18nRenderEpoch += 1;
    window.__ag_i18n_render_epoch = i18nRenderEpoch;
  }
  function getActiveI18nRenderVer() {
    return `${PATCH_VERSION}:${isI18nPolishEnabled() ? '1' : '0'}:${i18nRenderEpoch}`;
  }

  // Cross-reload persistent canonical DOM & attribute WeakMap anchors + bounded Live GetMessage Emission LRU
  // (`P0-2` + Opus `R2-1/R2-2/R2-3`: zero homonym collision, full `$PLACEHOLDER$` & attribute revert, zero un-emitted body mutation)
  const canonicalDomMap =
    window.__ag_i18n_canonical_dom_map instanceof WeakMap
      ? window.__ag_i18n_canonical_dom_map
      : (window.__ag_i18n_canonical_dom_map = new WeakMap());
  const attrAnchorMap =
    window.__ag_i18n_attr_anchor_map instanceof WeakMap
      ? window.__ag_i18n_attr_anchor_map
      : (window.__ag_i18n_attr_anchor_map = new WeakMap());
  // Separate static (zero-eviction, zero JSON.stringify) vs dynamic `$PLACEHOLDER$` bounded LRU
  const emittedStaticGetMessageMap =
    window.__ag_i18n_emitted_static_map instanceof Map
      ? window.__ag_i18n_emitted_static_map
      : (window.__ag_i18n_emitted_static_map = new Map());
  const emittedGetMessageLru =
    window.__ag_i18n_emitted_lru instanceof Map
      ? window.__ag_i18n_emitted_lru
      : (window.__ag_i18n_emitted_lru = new Map());
  const MAX_EMITTED_STATIC_KEYS = 10000;
  const MAX_EMITTED_LRU_KEYS = 4000;
  const MAX_CALL_CANDIDATES_PER_KEY = 8;

  let officialEnById = null;
  let officialZhById = null;
  let polishedZhById = null;
  let prevPolishedZhById =
    window.__ag_prev_polished_zh_by_id instanceof Map ? window.__ag_prev_polished_zh_by_id : null;
  let skippedInvalidCount = 0;
  const staticOfficialEnToZh = Object.create(null);
  const staticOfficialEnToZhCi = new Map();
  const staticOfficialZhToPolished = Object.create(null);
  const staticEnToPolished = Object.create(null);

  function recordEmittedGetMessage(emittedStr, msgKey, substitutions, options) {
    if (!msgKey || typeof emittedStr !== 'string' || emittedStr.length > 512) return;
    const trimmed = emittedStr.trim();
    if (!trimmed || RE_ICU_HEADER.test(trimmed)) return;

    const hasSubs =
      substitutions !== undefined && (!Array.isArray(substitutions) || substitutions.length > 0);
    const clonedOpts = options && options.escapeLt ? { escapeLt: true } : undefined;

    if (!hasSubs) {
      const callSig = clonedOpts ? `${msgKey}\u00001` : msgKey;
      let bucket = emittedStaticGetMessageMap.get(trimmed);
      if (!bucket) {
        if (emittedStaticGetMessageMap.size >= MAX_EMITTED_STATIC_KEYS) {
          const oldestStaticKey = emittedStaticGetMessageMap.keys().next().value;
          if (oldestStaticKey !== undefined) emittedStaticGetMessageMap.delete(oldestStaticKey);
        }
        bucket = new Map();
        emittedStaticGetMessageMap.set(trimmed, bucket);
      }
      if (!bucket.has(callSig) && bucket.size < MAX_CALL_CANDIDATES_PER_KEY) {
        bucket.set(callSig, { id: msgKey, subs: undefined, opts: clonedOpts });
      }
      return;
    }

    const rawSubsArr = Array.isArray(substitutions) ? substitutions : [substitutions];
    if (rawSubsArr.length > 8) return;
    const clonedSubs = new Array(rawSubsArr.length);
    for (let i = 0; i < rawSubsArr.length; i++) {
      const itemStr = rawSubsArr[i] == null ? '' : String(rawSubsArr[i]);
      if (itemStr.length > 256) return;
      clonedSubs[i] = rawSubsArr[i];
    }
    let subsSig = '';
    try {
      subsSig = JSON.stringify(clonedSubs);
    } catch (e) {
      return;
    }
    const callSig = `${msgKey}\u0000${clonedOpts ? '1' : '0'}\u0000${subsSig}`;

    let bucket = emittedGetMessageLru.get(trimmed);
    if (bucket) {
      emittedGetMessageLru.delete(trimmed);
      emittedGetMessageLru.set(trimmed, bucket);
    } else {
      if (emittedGetMessageLru.size >= MAX_EMITTED_LRU_KEYS) {
        const oldestKey = emittedGetMessageLru.keys().next().value;
        if (oldestKey !== undefined) emittedGetMessageLru.delete(oldestKey);
      }
      bucket = new Map();
      emittedGetMessageLru.set(trimmed, bucket);
    }

    if (bucket.has(callSig)) {
      bucket.delete(callSig);
    } else if (bucket.size >= MAX_CALL_CANDIDATES_PER_KEY) {
      const oldestSig = bucket.keys().next().value;
      if (oldestSig !== undefined) bucket.delete(oldestSig);
    }
    bucket.set(callSig, { id: msgKey, subs: clonedSubs, opts: clonedOpts });
  }

  function formatCatalogCallForMode(callRec, targetMode) {
    if (!callRec || !callRec.id) return null;
    const id = callRec.id;
    let entry = null;
    if (targetMode === 'en') {
      entry = officialEnById ? officialEnById.get(id) : null;
    } else if (targetMode === 'official-zh') {
      entry = officialZhById ? officialZhById.get(id) : null;
    } else {
      entry = polishedZhById ? polishedZhById.get(id) : null;
    }
    if (!entry || typeof entry.message !== 'string') return null;
    return formatChromeI18nEntry(entry, callRec.subs, callRec.opts);
  }

  function couldCandidateHaveEmittedTrimmed(cand, trimmed) {
    if (!cand || !cand.id) return false;
    const checkMap = (m) => {
      if (!m) return false;
      const e = m.get(cand.id);
      if (!e || typeof e.message !== 'string') return false;
      return formatChromeI18nEntry(e, cand.subs, cand.opts).trim() === trimmed;
    };
    return (
      checkMap(polishedZhById) ||
      checkMap(prevPolishedZhById) ||
      checkMap(officialZhById) ||
      checkMap(officialEnById)
    );
  }

  function resolveCallResolutionFromLru(trimmed, targetMode) {
    const staticBucket = emittedStaticGetMessageMap.get(trimmed);
    const dynBucket = emittedGetMessageLru.get(trimmed);
    const staticSize = staticBucket ? staticBucket.size : 0;
    const dynSize = dynBucket ? dynBucket.size : 0;
    const totalSize = staticSize + dynSize;
    if (totalSize === 0) return null;
    if (totalSize === 1) {
      const only = (staticSize === 1 ? staticBucket : dynBucket).values().next().value;
      const desired = formatCatalogCallForMode(only, targetMode);
      if (typeof desired !== 'string') return null;
      return {
        lockAnchor: { kind: 'call', id: only.id, subs: only.subs, opts: only.opts, lastTrimmed: desired.trim() },
        desiredTrimmed: desired.trim()
      };
    }
    const allCands = [
      ...(staticBucket ? staticBucket.values() : []),
      ...(dynBucket ? dynBucket.values() : [])
    ];
    const plausible = allCands.filter((cand) => couldCandidateHaveEmittedTrimmed(cand, trimmed));
    const activePool = plausible.length > 0 ? plausible : allCands;
    if (activePool.length === 1) {
      const only = activePool[0];
      const desired = formatCatalogCallForMode(only, targetMode);
      if (typeof desired !== 'string') return null;
      return {
        lockAnchor: { kind: 'call', id: only.id, subs: only.subs, opts: only.opts, lastTrimmed: desired.trim() },
        desiredTrimmed: desired.trim()
      };
    }
    // Multiple active candidates emitted the exact same homonym string before an anchor could be locked (`T4b`):
    // Only mutate if ALL active candidates agree on the exact same `targetMode` output; otherwise skip safely!
    let agreed = null;
    for (let i = 0; i < activePool.length; i++) {
      const out = formatCatalogCallForMode(activePool[i], targetMode);
      if (typeof out !== 'string') return null;
      const outTrim = out.trim();
      if (agreed === null) agreed = outTrim;
      else if (agreed !== outTrim) return null;
    }
    return agreed !== null ? { lockAnchor: null, desiredTrimmed: agreed } : null;
  }

  function formatChromeI18nEntry(entry, substitutions, options) {
    if (!entry || typeof entry.message !== 'string') return '';
    const msg = entry.message;
    const subs = substitutions === undefined ? [] : Array.isArray(substitutions) ? substitutions : [substitutions];
    const escapeLt = Boolean(options && options.escapeLt);
    const fmtVal = (v) => {
      const str = v == null ? '' : String(v);
      return escapeLt ? str.replace(/</g, '&lt;') : str;
    };
    const phDefs = entry.placeholders;
    const phMap = Object.create(null);
    if (phDefs && typeof phDefs === 'object') {
      for (const [phKey, phObj] of Object.entries(phDefs)) {
        const rawContent = phObj && typeof phObj.content === 'string' ? phObj.content : '';
        phMap[phKey.toLowerCase()] = rawContent.replace(/\$(\$|(\d+))/g, (_, full, num) => {
          if (full === '$') return '$';
          const idx = Number(num) - 1;
          return idx >= 0 && idx < subs.length ? fmtVal(subs[idx]) : '';
        });
      }
    }
    const phNames = Object.keys(phMap)
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
    if (phNames.length === 0) {
      return msg.replace(/\$(\$|(\d+))/g, (_, full, num) => {
        if (full === '$') return '$';
        const idx = Number(num) - 1;
        return idx >= 0 && idx < subs.length ? fmtVal(subs[idx]) : '';
      });
    }
    const re = new RegExp(`\\$(?:\\$|(${phNames.map(escapeRegexLiteral).join('|')})\\$|(\\d+))`, 'gi');
    return msg.replace(re, (full, named, num) => {
      if (full === '$$') return '$';
      if (named) {
        const low = named.toLowerCase();
        return Object.prototype.hasOwnProperty.call(phMap, low) ? phMap[low] : full;
      }
      if (num) {
        const idx = Number(num) - 1;
        return idx >= 0 && idx < subs.length ? fmtVal(subs[idx]) : '';
      }
      return full;
    });
  }

  function resolveChuanbanCoreForCatalog(enMsg) {
    if (!enMsg) return null;
    if (Object.prototype.hasOwnProperty.call(DICT, enMsg) && typeof DICT[enMsg] === 'string') {
      return DICT[enMsg];
    }
    const norm = enMsg.indexOf('\u2019') !== -1 || enMsg.indexOf('\u2018') !== -1 ? enMsg.replace(RE_CURLY_APOS, "'") : enMsg;
    if (norm !== enMsg && Object.prototype.hasOwnProperty.call(DICT, norm) && typeof DICT[norm] === 'string') {
      return DICT[norm];
    }
    if (DICT_APOS.has(norm)) return DICT_APOS.get(norm);
    if (norm.length >= 4 && /[A-Za-z]{2}/.test(norm)) {
      const isAllCaps = norm === norm.toUpperCase() && norm !== norm.toLowerCase();
      if (!isAllCaps) {
        const hitCi = DICT_CI.get(norm.toLowerCase());
        if (typeof hitCi === 'string') {
          return hitCi;
        }
      }
    }
    return null;
  }

  function hasUserOverriddenOfficialTermIn(offZhMsg) {
    if (YIELDED_CHUANBAN_OFFICIAL_TERMS.length === 0 || !offZhMsg) return false;
    for (let i = 0; i < YIELDED_CHUANBAN_OFFICIAL_TERMS.length; i++) {
      if (offZhMsg.indexOf(YIELDED_CHUANBAN_OFFICIAL_TERMS[i]) !== -1) return true;
    }
    return false;
  }

  // Evaluate 4-Layer Onion Pipeline (`Official -> Chuanban Core -> Pack Layer -> Personal Override Layer`)
  function evaluateFourLayerPolishedText(enMsg, offZhMsg, isStatic, trackSkips = false) {
    const baseRef = offZhMsg || enMsg || '';
    // Layer 1: Chuanban Core
    let chuanbanBase = null;
    if (isStatic && enMsg) {
      const coreDictHit = resolveChuanbanCoreForCatalog(enMsg);
      if (
        typeof coreDictHit === 'string' &&
        isSafeCatalogOverride(coreDictHit, offZhMsg, enMsg) &&
        !(offZhMsg && hasUserOverriddenOfficialTermIn(offZhMsg) && !hasUserOverriddenOfficialTermIn(coreDictHit))
      ) {
        chuanbanBase = coreDictHit;
      }
    }
    if (chuanbanBase === null) {
      chuanbanBase = applyCompiledTermsSafe(
        offZhMsg || enMsg,
        COMPILED_CHUANBAN_CORE_TERMS,
        ALLOW_CORE_ARTIFACT_RULE ? enMsg : ''
      );
    }

    // Layer 2: `user/i18n/*.json` Wordpack Layer
    let afterPack = chuanbanBase;
    if (PACK_LAYER.hasAny) {
      const pSentence =
        (enMsg && PACK_LAYER.lookupEn(enMsg)) ??
        (offZhMsg && PACK_LAYER.lookupZh(offZhMsg)) ??
        PACK_LAYER.lookupZh(chuanbanBase);
      if (pSentence !== null && pSentence !== undefined) {
        if (isSafeCatalogOverride(pSentence, baseRef, enMsg)) {
          afterPack = pSentence;
        } else if (trackSkips) {
          skippedInvalidCount++;
        }
      } else if (PACK_LAYER.compiledTerms) {
        const pTermed = PACK_LAYER.applyTerms(chuanbanBase);
        const pPostZh = PACK_LAYER.lookupZh(pTermed);
        if (pPostZh !== null && pPostZh !== undefined && isSafeCatalogOverride(pPostZh, baseRef, enMsg)) {
          afterPack = pPostZh;
        } else if (isSafeCatalogOverride(pTermed, baseRef, enMsg)) {
          afterPack = pTermed;
        }
      }
    }

    // Layer 3: Personal `user/i18n.override.json` (Highest Sovereignty: beats pack byEn/byZh/terms!)
    let finalVal = afterPack;
    if (OVERRIDE_LAYER.hasAny) {
      // Also preserve true Chuanban static DICT text for `byZh` lookup even when `chuanbanBase` yielded to user `terms`!
      const rawCoreDictHit = isStatic && enMsg ? resolveChuanbanCoreForCatalog(enMsg) : null;
      const oSentence =
        (enMsg && OVERRIDE_LAYER.lookupEn(enMsg)) ??
        OVERRIDE_LAYER.lookupZh(afterPack) ??
        OVERRIDE_LAYER.lookupZh(chuanbanBase) ??
        (rawCoreDictHit && OVERRIDE_LAYER.lookupZh(rawCoreDictHit)) ??
        (offZhMsg && OVERRIDE_LAYER.lookupZh(offZhMsg));
      if (oSentence !== null && oSentence !== undefined) {
        if (isSafeCatalogOverride(oSentence, baseRef, enMsg)) {
          finalVal = oSentence;
        } else if (trackSkips) {
          skippedInvalidCount++;
        }
      } else if (OVERRIDE_LAYER.compiledTerms) {
        const oTermed = OVERRIDE_LAYER.applyTerms(afterPack);
        const oPostZh = OVERRIDE_LAYER.lookupZh(oTermed);
        if (oPostZh !== null && oPostZh !== undefined && isSafeCatalogOverride(oPostZh, baseRef, enMsg)) {
          finalVal = oPostZh;
        } else if (isSafeCatalogOverride(oTermed, baseRef, enMsg)) {
          finalVal = oTermed;
        }
      }
    }

    return { chuanbanBase, afterPack, finalVal };
  }

  function applyUserCustomOnlyToString(zhStr) {
    if (typeof zhStr !== 'string' || !zhStr) return zhStr;
    let cur = zhStr;
    if (PACK_LAYER.hasAny) {
      const pHit = PACK_LAYER.lookupZh(cur);
      if (typeof pHit === 'string' && isSafeCatalogOverride(pHit, zhStr, '')) cur = pHit;
      else if (PACK_LAYER.compiledTerms) cur = PACK_LAYER.applyTerms(cur);
    }
    if (OVERRIDE_LAYER.hasAny) {
      const oHit = OVERRIDE_LAYER.lookupZh(cur) ?? OVERRIDE_LAYER.lookupZh(zhStr);
      if (typeof oHit === 'string' && isSafeCatalogOverride(oHit, zhStr, '')) cur = oHit;
      else if (OVERRIDE_LAYER.compiledTerms) cur = OVERRIDE_LAYER.applyTerms(cur);
    }
    return cur;
  }
  window.__ag_polish_self_ui_str = applyUserCustomOnlyToString;

  function synthesizeCatalogMaps(rawEn, rawZh) {
    if (!rawEn || !rawZh || typeof rawEn !== 'object' || typeof rawZh !== 'object') return false;
    const nextEnById = new Map();
    const nextOffById = new Map();
    const nextPolById = new Map();
    skippedInvalidCount = 0;
    for (const k of Object.keys(staticOfficialZhToPolished)) delete staticOfficialZhToPolished[k];
    for (const k of Object.keys(staticEnToPolished)) delete staticEnToPolished[k];

    for (const [id, enEntry] of Object.entries(rawEn)) {
      if (enEntry && typeof enEntry.message === 'string') {
        nextEnById.set(id, enEntry);
      }
    }

    for (const [id, zhEntry] of Object.entries(rawZh)) {
      if (!zhEntry || typeof zhEntry.message !== 'string') continue;
      nextOffById.set(id, zhEntry);
      const offZhMsg = zhEntry.message;
      const enEntry = rawEn[id];
      const enMsg = enEntry && typeof enEntry.message === 'string' ? enEntry.message : '';
      const isStatic = enMsg.indexOf('$') === -1 && offZhMsg.indexOf('$') === -1 && !RE_ICU_HEADER.test(enMsg);

      if (isStatic && enMsg) {
        if (!Object.prototype.hasOwnProperty.call(staticOfficialEnToZh, enMsg)) {
          staticOfficialEnToZh[enMsg] = offZhMsg;
        }
        const lk = enMsg.toLowerCase();
        if (!staticOfficialEnToZhCi.has(lk)) staticOfficialEnToZhCi.set(lk, offZhMsg);
      }

      const { finalVal } = evaluateFourLayerPolishedText(enMsg, offZhMsg, isStatic, true);

      const finalEntry =
        finalVal === offZhMsg
          ? zhEntry
          : zhEntry.placeholders
            ? { message: finalVal, placeholders: zhEntry.placeholders }
            : { message: finalVal };
      nextPolById.set(id, finalEntry);

      if (isStatic && offZhMsg) {
        if (enMsg && !Object.prototype.hasOwnProperty.call(staticEnToPolished, enMsg)) {
          staticEnToPolished[enMsg] = finalVal;
        }
        if (!Object.prototype.hasOwnProperty.call(staticOfficialZhToPolished, offZhMsg)) {
          staticOfficialZhToPolished[offZhMsg] = finalVal;
        }
      }
    }

    if (skippedInvalidCount > 0) {
      const warnSig = `${PATCH_VERSION}:${skippedInvalidCount}`;
      if (window.__ag_last_i18n_skip_warn !== warnSig) {
        window.__ag_last_i18n_skip_warn = warnSig;
        try {
          console.warn(
            `[Chuanban i18n] Safely skipped ${skippedInvalidCount} custom override(s) with missing $PLACEHOLDER$ or unbalanced ICU braces.`
          );
        } catch (e) {}
      }
    }

    if (window.__ag_active_polished_zh_by_id instanceof Map) {
      prevPolishedZhById = window.__ag_active_polished_zh_by_id;
      window.__ag_prev_polished_zh_by_id = prevPolishedZhById;
    }
    officialEnById = nextEnById;
    officialZhById = nextOffById;
    polishedZhById = nextPolById;
    window.__ag_active_polished_zh_by_id = nextPolById;
    window.__ag_catalog_overlay_state = {
      active: true,
      loaded: true,
      entryCount: nextPolById.size,
      synthesizeCount: (Number(window.__ag_catalog_overlay_state?.synthesizeCount) || 0) + 1,
      customEntryCount: Number(I18N_CUSTOM_SLOT?.customEntryCount) || 0,
      skippedInvalidCount,
      parseErrorCount: Array.isArray(I18N_CUSTOM_SLOT?.parseErrors) ? I18N_CUSTOM_SLOT.parseErrors.length : 0,
      polishEnabled: isI18nPolishEnabled()
    };
    return true;
  }

  function findMainJsScriptInfo() {
    let basePrefix = '';
    let verParam = null;
    let foundMainScript = false;
    try {
      if (typeof document !== 'undefined' && document.scripts) {
        for (let i = document.scripts.length - 1; i >= 0; i--) {
          const src = document.scripts[i].getAttribute && document.scripts[i].getAttribute('src');
          if (src && src.indexOf('/main.js') !== -1) {
            foundMainScript = true;
            const u = new URL(src, window.location.href);
            if (u.pathname.endsWith('/main.js')) {
              basePrefix = u.origin === window.location.origin ? u.pathname.slice(0, -8) : `${u.origin}${u.pathname.slice(0, -8)}`;
              verParam = u.searchParams.get('v');
              break;
            }
          }
        }
      }
    } catch (e) {}
    return { foundMainScript, basePrefix, verParam };
  }

  function resolveHostCatalogUrl(localeName) {
    const { basePrefix, verParam } = findMainJsScriptInfo();
    const base = `${basePrefix}/i18n/${encodeURIComponent(localeName)}.json`;
    return verParam ? `${base}?v=${encodeURIComponent(verParam)}` : base;
  }

  let catalogPromiseSubscribed = false;
  function ensureOfficialCatalogsLoaded() {
    if (IS_SWARM_PLUGIN_FRAME || !ENABLED || !HAS_LOCALE_PACK || MODULES.i18n === false) return;
    if (
      window.__ag_official_catalogs_raw &&
      window.__ag_official_catalogs_raw.en &&
      window.__ag_official_catalogs_raw.zhCN
    ) {
      if (!polishedZhById) {
        synthesizeCatalogMaps(window.__ag_official_catalogs_raw.en, window.__ag_official_catalogs_raw.zhCN);
      }
      return;
    }
    if (typeof window.fetch !== 'function') return;
    // Wait until DOMContentLoaded if `<script src=".../main.js?v=...">` isn't in `<head>` yet so `?v=` cache-buster is preserved
    const { foundMainScript } = findMainJsScriptInfo();
    if (!foundMainScript && !document.body && typeof window.addEventListener === 'function') {
      if (!window.__ag_catalog_dcl_queued) {
        window.__ag_catalog_dcl_queued = true;
        window.addEventListener(
          'DOMContentLoaded',
          () => {
            window.__ag_catalog_dcl_queued = false;
            ensureOfficialCatalogsLoaded();
          },
          { once: true }
        );
      }
      return;
    }

    if (!window.__ag_official_catalogs_promise) {
      catalogPromiseSubscribed = false;
      const enUrl = resolveHostCatalogUrl('en');
      const zhUrl = resolveHostCatalogUrl('zh-CN');
      window.__ag_official_catalogs_promise = Promise.all([
        window.fetch(enUrl, { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)),
        window.fetch(zhUrl, { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null))
      ])
        .then(([enJson, zhJson]) => {
          if (enJson && zhJson && typeof enJson === 'object' && typeof zhJson === 'object') {
            window.__ag_official_catalogs_raw = { en: enJson, zhCN: zhJson };
            return window.__ag_official_catalogs_raw;
          }
          // Allow future retry on transient failure (`P1-3`)
          window.__ag_official_catalogs_promise = null;
          return null;
        })
        .catch(() => {
          window.__ag_official_catalogs_promise = null;
          return null;
        });
    }

    // Attach `.then(...)` AT MOST ONCE per runtime closure (`R3-P0`: prevents 500-1000x microtask synthesis storm on cold boot!)
    if (!catalogPromiseSubscribed) {
      catalogPromiseSubscribed = true;
      const subscribedPromise = window.__ag_official_catalogs_promise;
      subscribedPromise.then((rawPair) => {
        if (!rawPair) {
          if (window.__ag_official_catalogs_promise === null) {
            catalogPromiseSubscribed = false;
          }
          return;
        }
        if (window.__ag_ensure_official_catalogs_loaded !== ensureOfficialCatalogsLoaded) {
          return;
        }
        if (!polishedZhById && synthesizeCatalogMaps(rawPair.en, rawPair.zhCN)) {
          bumpI18nRenderEpoch();
          if (typeof window.__ag_apply_i18n_dom_state === 'function') {
            window.__ag_apply_i18n_dom_state(true);
          }
        }
      });
    }
  }
  window.__ag_ensure_official_catalogs_loaded = ensureOfficialCatalogsLoaded;

  function wrapChromeI18nObject(i18nObj) {
    if (!i18nObj || typeof i18nObj !== 'object' || typeof i18nObj.getMessage !== 'function') return i18nObj;
    const origGetMessage =
      typeof i18nObj.__ag_orig_get_message === 'function' ? i18nObj.__ag_orig_get_message : i18nObj.getMessage;
    try {
      Object.defineProperty(i18nObj, '__ag_orig_get_message', {
        value: origGetMessage,
        configurable: true,
        enumerable: false,
        writable: true
      });
    } catch (e) {}

    const wrappedGetMessage = function (msgId, substitutions, options) {
      const key = String(msgId ?? '');
      if (ENABLED && HAS_LOCALE_PACK && MODULES.i18n !== false && isEffectiveSimplifiedChinese()) {
        if (!polishedZhById) {
          ensureOfficialCatalogsLoaded();
        }
        if (isI18nPolishEnabled()) {
          if (polishedZhById && polishedZhById.has(key)) {
            const out = formatChromeI18nEntry(polishedZhById.get(key), substitutions, options);
            recordEmittedGetMessage(out, key, substitutions, options);
            return out;
          }
        } else if (!isHostNativeSimplifiedChineseLocale() && officialZhById && officialZhById.has(key)) {
          const out = formatChromeI18nEntry(officialZhById.get(key), substitutions, options);
          recordEmittedGetMessage(out, key, substitutions, options);
          return out;
        }
      }
      const nativeOut = origGetMessage.call(this, msgId, substitutions, options);
      if (
        key &&
        typeof nativeOut === 'string' &&
        nativeOut &&
        ENABLED &&
        HAS_LOCALE_PACK &&
        MODULES.i18n !== false &&
        (isEffectiveSimplifiedChinese() || !isOfficialLanguageSwitchActive())
      ) {
        recordEmittedGetMessage(nativeOut, key, substitutions, options);
      }
      return nativeOut;
    };

    try {
      i18nObj.getMessage = wrappedGetMessage;
    } catch (e) {}
    return i18nObj;
  }

  function unhookChromeI18nOverlay() {
    try {
      const cur = window.chrome && window.chrome.i18n;
      if (cur && typeof cur.__ag_orig_get_message === 'function') {
        cur.getMessage = cur.__ag_orig_get_message;
      }
      if (window.chrome && typeof window.chrome === 'object') {
        const desc = Object.getOwnPropertyDescriptor(window.chrome, 'i18n');
        if (desc && (desc.get || desc.set) && desc.configurable !== false) {
          Object.defineProperty(window.chrome, 'i18n', {
            value: cur,
            writable: true,
            enumerable: true,
            configurable: true
          });
        }
      }
    } catch (e) {}
  }
  window.__ag_unhook_chrome_i18n = unhookChromeI18nOverlay;

  function installChromeI18nHookAndLoadCatalogs() {
    if (IS_SWARM_PLUGIN_FRAME || !ENABLED || !HAS_LOCALE_PACK || MODULES.i18n === false) return;
    if (typeof window === 'undefined' || !window.location || !/^https?:$/i.test(window.location.protocol)) return;

    try {
      if (!window.chrome || typeof window.chrome !== 'object') {
        window.chrome = {};
      }
      if (window.chrome.i18n && typeof window.chrome.i18n === 'object') {
        wrapChromeI18nObject(window.chrome.i18n);
      }
      const desc = Object.getOwnPropertyDescriptor(window.chrome, 'i18n');
      if (!desc || desc.configurable !== false) {
        let internalI18n = window.chrome.i18n;
        Object.defineProperty(window.chrome, 'i18n', {
          configurable: true,
          enumerable: true,
          get() {
            return internalI18n;
          },
          set(nextVal) {
            internalI18n = wrapChromeI18nObject(nextVal);
          }
        });
      }
    } catch (e) {}

    if (
      window.__ag_official_catalogs_raw &&
      window.__ag_official_catalogs_raw.en &&
      window.__ag_official_catalogs_raw.zhCN
    ) {
      synthesizeCatalogMaps(window.__ag_official_catalogs_raw.en, window.__ag_official_catalogs_raw.zhCN);
      return;
    }

    // Lazy fetch: only pull catalogs at boot when Chinese is active (skip unnecessary fetches for pure English users)
    if (isEffectiveSimplifiedChinese()) {
      ensureOfficialCatalogsLoaded();
    }
  }

  installChromeI18nHookAndLoadCatalogs();

  function applyPolishTransformsToZhString(zhVal, enHint = '') {
    if (typeof zhVal !== 'string' || !zhVal) return zhVal;
    const { finalVal } = evaluateFourLayerPolishedText(enHint, zhVal, true, false);
    return finalVal;
  }

  function dictLookupCore(s) {
    const hasOverlayScope = typeof OVERRIDE_LAYER !== 'undefined' && typeof isI18nPolishEnabled === 'function';
    if (hasOverlayScope && !isI18nPolishEnabled()) {
      if (IS_SWARM_PLUGIN_FRAME) return undefined;
      if (!polishedZhById) {
        ensureOfficialCatalogsLoaded();
        // Return undefined briefly before catalog resolves to avoid flashing Chuanban strings while polish is OFF (`P1-3`)
        return undefined;
      }
      const offExact = staticOfficialEnToZh[s];
      if (typeof offExact === 'string') return offExact;
      const c0Off = s.charCodeAt(0);
      if ((c0Off >= 65 && c0Off <= 90) || (c0Off >= 48 && c0Off <= 57)) {
        const offCi = staticOfficialEnToZhCi.get(s.toLowerCase());
        if (typeof offCi === 'string') return offCi;
      }
      return undefined;
    }

    if (!hasOverlayScope) {
      const exact = DICT[s];
      if (typeof exact === 'string') return exact;
      if (SWARM_FRAME_ONLY_DICT && typeof SWARM_FRAME_ONLY_DICT[s] === 'string') return SWARM_FRAME_ONLY_DICT[s];
      const sNorm = s.indexOf('\u2019') !== -1 || s.indexOf('\u2018') !== -1 ? s.replace(RE_CURLY_APOS, "'") : s;
      if (sNorm !== s && typeof DICT[sNorm] === 'string') return DICT[sNorm];
      if (DICT_APOS.has(sNorm)) return DICT_APOS.get(sNorm);
      const c0 = sNorm.charCodeAt(0);
      if (!((c0 >= 65 && c0 <= 90) || (c0 >= 48 && c0 <= 57))) return undefined;
      return DICT_CI.get(sNorm.toLowerCase());
    }

    // 4-Layer Onion Resolution for DOM / Context Menu / Cohort B lookups (`P0-1` + `P1-1`)
    const sNorm = s.indexOf('\u2019') !== -1 || s.indexOf('\u2018') !== -1 ? s.replace(RE_CURLY_APOS, "'") : s;
    const low = sNorm.toLowerCase();
    const c0 = sNorm.charCodeAt(0);
    const isCapitalized = (c0 >= 65 && c0 <= 90) || (c0 >= 48 && c0 <= 57);

    if (polishedZhById && Object.prototype.hasOwnProperty.call(staticEnToPolished, s)) {
      return staticEnToPolished[s];
    }

    const offZh =
      staticOfficialEnToZh[s] ??
      staticOfficialEnToZh[sNorm] ??
      (isCapitalized ? staticOfficialEnToZhCi.get(low) : undefined) ??
      '';

    let coreBase =
      (typeof DICT[s] === 'string' ? DICT[s] : null) ??
      (SWARM_FRAME_ONLY_DICT && typeof SWARM_FRAME_ONLY_DICT[s] === 'string' ? SWARM_FRAME_ONLY_DICT[s] : null) ??
      (sNorm !== s && typeof DICT[sNorm] === 'string' ? DICT[sNorm] : null) ??
      (DICT_APOS.has(sNorm) ? DICT_APOS.get(sNorm) : null) ??
      (isCapitalized ? DICT_CI.get(low) : null) ??
      null;

    const hasPackHit = Boolean(PACK_LAYER.lookupEn(s) || (offZh && PACK_LAYER.lookupZh(offZh)) || (coreBase && PACK_LAYER.lookupZh(coreBase)));
    const hasOvrHit = Boolean(
      OVERRIDE_LAYER.lookupEn(s) || (offZh && OVERRIDE_LAYER.lookupZh(offZh)) || (coreBase && OVERRIDE_LAYER.lookupZh(coreBase))
    );

    if (coreBase === null && !offZh && !hasPackHit && !hasOvrHit) {
      return undefined;
    }

    let chuanbanVal = coreBase;
    if (
      chuanbanVal === null ||
      (offZh && hasUserOverriddenOfficialTermIn(offZh) && !hasUserOverriddenOfficialTermIn(chuanbanVal))
    ) {
      chuanbanVal = offZh
        ? applyCompiledTermsSafe(offZh, COMPILED_CHUANBAN_CORE_TERMS, ALLOW_CORE_ARTIFACT_RULE ? s : '')
        : coreBase || s;
    }

    let afterPack = chuanbanVal;
    if (PACK_LAYER.hasAny) {
      const pSent = PACK_LAYER.lookupEn(s) ?? (offZh ? PACK_LAYER.lookupZh(offZh) : null) ?? PACK_LAYER.lookupZh(chuanbanVal);
      if (typeof pSent === 'string') afterPack = pSent;
      else if (PACK_LAYER.compiledTerms) afterPack = PACK_LAYER.applyTerms(chuanbanVal);
    }

    let finalVal = afterPack;
    if (OVERRIDE_LAYER.hasAny) {
      const oSent =
        OVERRIDE_LAYER.lookupEn(s) ??
        OVERRIDE_LAYER.lookupZh(afterPack) ??
        OVERRIDE_LAYER.lookupZh(chuanbanVal) ??
        (offZh ? OVERRIDE_LAYER.lookupZh(offZh) : null);
      if (typeof oSent === 'string') finalVal = oSent;
      else if (OVERRIDE_LAYER.compiledTerms) finalVal = OVERRIDE_LAYER.applyTerms(afterPack);
    }

    return finalVal;
  }

  function dictLookup(s) {
    if (!s) return undefined;
    const hit = dictLookupCore(s);
    if (typeof hit === 'string') return hit;
    if (s.endsWith('\u2026')) {
      const swapHit = dictLookupCore(s.slice(0, -1) + '...');
      if (typeof swapHit === 'string') return swapHit;
      const bareHit = dictLookupCore(s.slice(0, -1));
      if (typeof bareHit === 'string') {
        return bareHit.endsWith('\u2026') || bareHit.endsWith('...') ? bareHit : bareHit + '\u2026';
      }
      return undefined;
    }
    if (s.endsWith('...')) {
      const swapHit = dictLookupCore(s.slice(0, -3) + '\u2026');
      if (typeof swapHit === 'string') return swapHit;
      const bareHit = dictLookupCore(s.slice(0, -3));
      if (typeof bareHit === 'string') {
        return bareHit.endsWith('...') || bareHit.endsWith('\u2026') ? bareHit : bareHit + '...';
      }
      return undefined;
    }
    if (s.length > 2 && s.endsWith(':')) {
      const bareColonHit = dictLookupCore(s.slice(0, -1));
      if (typeof bareColonHit === 'string') {
        return bareColonHit.endsWith('：') || bareColonHit.endsWith(':') ? bareColonHit : bareColonHit + '：';
      }
    }
    return undefined;
  }

  let scanBodyFn = null;
  const I18N_OBS_OPTS = {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['title', 'aria-label', 'placeholder']
  };

  if (HAS_LOCALE_PACK) {
    function splitTopLevelSelectors(selStr) {
      const parts = [];
      let cur = '';
      let bracketDepth = 0;
      let parenDepth = 0;
      let quote = '';
      const s = String(selStr || '');
      for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (quote) {
          cur += ch;
          if (ch === quote && s[i - 1] !== '\\') quote = '';
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          cur += ch;
        } else if (ch === '[') {
          bracketDepth++;
          cur += ch;
        } else if (ch === ']') {
          if (bracketDepth > 0) bracketDepth--;
          cur += ch;
        } else if (ch === '(') {
          parenDepth++;
          cur += ch;
        } else if (ch === ')') {
          if (parenDepth > 0) parenDepth--;
          cur += ch;
        } else if (ch === ',' && bracketDepth === 0 && parenDepth === 0) {
          if (cur.trim()) parts.push(cur.trim());
          cur = '';
        } else {
          cur += ch;
        }
      }
      if (cur.trim()) parts.push(cur.trim());
      return parts;
    }

    const CONTAINER_IMMUTABLE_EXCLUDE_SELECTOR =
      'code, pre, kbd, samp, style, script, noscript, [data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, .monaco-editor, .monaco-diff-editor, .view-lines, .xterm, .pdf-sdk-root, .pdf-viewer, .pdfViewer, .pdf-viewport, .page-container, .textLayer, .annotationLayer, .canvasWrapper, [data-page-number], canvas, .code-line .line-content, .code-line .token, [data-uri^="file:"], [data-uri^="vscode-"], a.inline-pill[href^="file:"], a.inline-pill[href^="vscode-"], [data-testid="side-question-followup-user"], [data-testid="comment-card-text"], [data-testid="automation-name"], [data-testid="automation-instructions-text"], [data-testid="automation-command-text"], [data-testid="dynamic-oauth-callback-uri"], [data-testid="live-browser-tab-address"], [data-testid="workspace-trust-folder"], [data-testid="computer-confirmation-agent"], [data-testid="computer-confirmation-message"], [data-testid="computer-app-policy-message"], [data-testid="step-plan-item"], [data-testid="live-transcript"], [data-testid="voice-transcript-summary-lead"], [data-testid="voice-transcript-summary-point"], [data-testid="project-header"] span.truncate, [data-testid^="credential-row-"] [data-testid="credential-scope-display"], [data-testid="credential-host-chips"], [data-testid="chat-credential-card-hosts"], [data-testid="chat-mention-chip"], [data-testid^="chat-mention-option-"], [data-testid="session-speaker-label"], [data-testid="session-ref-title"], [data-testid="sidebar-agent-row-summary"], [data-testid="sidebar-agent-row-provisioning-status"], [data-testid="sidebar-agent-row-trailing"], [data-testid="sidebar-wsl-label"], [data-testid="sidebar-agent-hover-card-title"], [data-testid="credential-scope-display"], [data-testid="computer-app-policy-path"], [data-testid="computer-app-policy-signer"], [data-testid="configure-branches-folder-label"], [data-testid="custom-mcp-server-name"], [data-testid="custom-mcp-server-url"], [data-testid="custom-mcp-server-url-readonly"], [data-testid="custom-mcp-server-client-id"], [data-testid="custom-mcp-server-client-secret"], [data-testid="permission-upload-file-label"], [data-testid="permission-upload-file-path"], [data-testid="permission-upload-file-stem"], [data-testid="permission-upload-file-tail"], [data-testid="rc-pairing-code"], [data-testid^="rc-device-row-"], [data-testid="chat-composer-context-folder"], [data-testid="chat-composer-zipping-folder"], [data-testid="declared-permissions-arg-folder"], [data-testid="external-link-confirm-uri"], [data-testid="coordinator-settings-name"], [data-testid="mobile-plugin-view-title"], [data-testid="new-sidecar-name"], [data-testid="new-sidecar-project"], [data-testid="conversation-hover-card-machine-name"], [data-testid="mobile-deployment-name"], [data-testid="breadcrumb-collapsible-label"], [data-testid="side-question-tab-header-name"], [data-testid="subagent-tab-header-title"], [data-testid="branch-pill-label"], [data-testid="branch-repo-label"], [data-testid="file-title-name"], [data-testid="builtin-browser-download-dir-value"], [data-testid="webview-download-filename"], [data-testid="background-task-command"], [data-testid="ssh-host-label"], [data-testid="ssh-config-file-name"], [data-testid="custom-view-pane-title"], [data-testid="plugin-view-title-bar-title"], [data-testid="voice-picker-name"], [data-testid="voice-settings-name"], [data-testid="bottom-terminal-panel-title"], [data-testid="url-security-host"], [data-testid="csv-scroll-viewport"], #ag-live-metrics-pill, .ag-live-metrics-pill, [data-ag-metrics-pill], #ag-live-metrics-tooltip, #ag-token-nav-section, #ag-token-analytics-panel, #ag-quota-panel-token-btn, #ag-ta-tooltip, [data-ag-token-ui], [data-ag-lang-row="1"], [data-ag-sys-follow-row="1"], [data-ag-token-icon-row="1"], [data-ag-metrics-official-btn-row="1"], [data-ag-quota-enable-row="1"], [data-ag-patch-update-row="1"], [data-ag-patch-update-drawer="1"], [data-ag-plugin-update-row="1"], [data-ag-update-nav-dot="1"], [data-ag-adv-theme-badge="1"], [data-ag-adv-theme-desc="1"], [data-ag-base-theme-banner="1"], [data-ag-usage-token-card="1"], [data-ag-no-i18n], [data-ag-plugin-ui], [data-ag-sb-ui], [data-ag-quota-ui], #ag-sb-recent-list-wrap, #ag-sb-kebab-menu, #ag-sb-kebab-submenu, #ag-sb-delete-backdrop, .msg-body, #raw, [data-testid="swarm-raw"], #swarm-title';
    const TEXT_IMMUTABLE_EXCLUDE_SELECTOR =
      'textarea, input, [contenteditable="true"], [data-testid="conversation-navigator-turn"], ' +
      CONTAINER_IMMUTABLE_EXCLUDE_SELECTOR;

    const immutableTextExclPartsSet = new Set(splitTopLevelSelectors(TEXT_IMMUTABLE_EXCLUDE_SELECTOR));
    const mergedExcludeParts = splitTopLevelSelectors(DEFAULT_EXCLUDE_I18N);
    const userExcludeParts = splitTopLevelSelectors(SELECTORS.excludeI18n);
    for (let i = 0; i < userExcludeParts.length; i++) {
      if (!mergedExcludeParts.includes(userExcludeParts[i])) {
        mergedExcludeParts.push(userExcludeParts[i]);
      }
    }
    const EXCLUDE_SELECTOR = mergedExcludeParts.join(', ');
    const DYNAMIC_TEXT_EXCLUDE_SELECTOR = mergedExcludeParts
      .filter((tok) => !immutableTextExclPartsSet.has(tok))
      .join(', ');
    const FORM_ATTR_EXCLUDE_SELECTOR = mergedExcludeParts
      .filter((tok) => {
        const low = tok.toLowerCase().replace(/\s+/g, '');
        return (
          low !== 'input' &&
          low !== 'textarea' &&
          low !== '[contenteditable="true"]' &&
          low !== "[contenteditable='true']" &&
          low !== '[contenteditable]' &&
          low !== '[data-testid="conversation-navigator-turn"]' &&
          low !== "[data-testid='conversation-navigator-turn']"
        );
      })
      .join(', ');

    function isFormAttrTarget(el) {
      return !!(
        el &&
        (el.tagName === 'INPUT' ||
          el.tagName === 'TEXTAREA' ||
          (el.getAttribute &&
            (el.getAttribute('contenteditable') === 'true' ||
              el.getAttribute('data-testid') === 'conversation-navigator-turn')))
      );
    }

    const immutableTextExclCache = new WeakMap();
    const immutableContainerExclCache = new WeakMap();

    // 预编译模块级正则常量，消除热路径重复编译与二次匹配
    const RE_HAS_CJK = /[\u4e00-\u9fa5]/;
    const RE_PURE_ALPHA = /^\s*[a-zA-Z]+\s*$/;
    const RE_HAS_ALPHA = /[a-zA-Z]/;
    const RE_REL_TIME = /^(\d+)\s*(s|sec|secs|m|min|mins|h|hr|hrs|d|w|mo|y|yr|yrs)\s+ago$/i;
    const REL_UNIT_MAP = {
      s: '秒',
      sec: '秒',
      secs: '秒',
      m: '分钟',
      min: '分钟',
      mins: '分钟',
      h: '小时',
      hr: '小时',
      hrs: '小时',
      d: '天',
      w: '周',
      mo: '个月',
      y: '年',
      yr: '年',
      yrs: '年'
    };
    const UNIT_MAP_SHORT = {
      s: '秒',
      m: '分钟',
      h: '小时',
      hr: '小时',
      hrs: '小时',
      hour: '小时',
      hours: '小时',
      d: '天',
      w: '周',
      mo: '个月',
      y: '年',
      yr: '年'
    };
    const NAMED_PERIOD_MAP = { weekly: '每周', daily: '每日', monthly: '每月' };
    const MONTH_SHORT_MAP = {
      jan: 1,
      feb: 2,
      mar: 3,
      apr: 4,
      may: 5,
      jun: 6,
      jul: 7,
      aug: 8,
      sep: 9,
      oct: 10,
      nov: 11,
      dec: 12
    };
    // 客户端 main.js ($Q 权限编辑器) 在 onBlur 中硬编码判断 relatedTarget.getAttribute("aria-label") === "Cancel"
    const SKIP_ARIA_LABEL_VALUES = new Set([
      'Cancel',
      ...(Array.isArray(SELECTORS.skipAriaLabels) ? SELECTORS.skipAriaLabels.filter((x) => typeof x === 'string' && x) : [])
    ]);

    const RE_PCT_LEFT = /^(<?\d+(?:\.\d+)?)%\s*left$/i;
    const RE_WINDOW_LIMIT_COMBINED = /^(\d+)(?:\s*|-)([smhd]|hrs?|hours?)\s+limits?,\s*resets in\s+(.+)$/i;
    const RE_WINDOW_LIMIT = /^(\d+)(?:\s*|-)([smhd]|hrs?|hours?)\s+limits?$/i;
    const RE_NAMED_LIMIT_RESETS = /^(Weekly|Daily|Monthly)\s+limits?,\s*resets in\s+(.+)$/i;
    const RE_RESETS_IN = /^Resets in\s+(.+)$/i;
    const RE_SEARCH_GOOGLE = /^Search Google for "(.+)"$/;
    const RE_UPDATED_AT =
      /^Updated\s+(?:((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}|\d{1,2}月\d{1,2}日),\s*)?((?:上午|下午)?\s*\d{1,2}:\d{2}(?:\s*[AP]M)?)$/;

    const RE_FILES_CHANGED = /^(\d+)\s+files?\s+changed$/i;
    const RE_TOOLS = /^(\d+)\s+tools?$/i;
    const RE_DEMOTED = /^(\d+)\s+demoted$/i;
    const RE_EXCLUDED = /^(\d+)\s+excluded$/i;
    const RE_TOOLS_EXCLUDED = /^(\d+)\s+tools?\s+excluded$/i;
    const RE_ACTIVE_CONVS = /^(\d+)\s+active\s+conversations?$/i;
    const RE_ARCHIVED_CONVS = /^(\d+)\s+archived\s+conversations?$/i;
    const RE_PINNED_COUNT = /^(\d+)\s+pinned(?:\s+tabs?)?$/i;
    const RE_MODELS_SELECTED = /^(\d+)\s+models?\s+selected$/i;
    const RE_BROWSER_STEPS = /^(\d+)\s+browser\s+steps?$/i;
    const RE_MEDIA_ATTACHMENTS = /^(\d+)\s+(image|audio|video)\s+attachments?$/i;
    const RE_ATTACHMENTS_COUNT = /^(\d+)\s+attachments?$/i;
    const RE_IMAGES_COUNT = /^(\d+)\s+images?$/i;
    const RE_COMMENTS_COUNT = /^(\d+)\s+comments?$/i;
    const RE_SIDE_QUESTIONS_COUNT = /^(\d+)\s+side\s+questions?$/i;
    const RE_RESUME_COMMENT_DRAFTS = /^Resume\s+(\d+)\s+comment\s+drafts?$/i;
    const RE_VIEW_SIDE_QUESTIONS = /^View\s+(\d+)\s+side\s+questions?$/i;
    const RE_SIDE_QUESTION_TITLE = /^Side\s+Question:\s*(.+)$/i;
    const RE_OPENS_EXT_LINK = /^Opens\s+external\s+link:\s*(.+)$/i;
    const RE_OPEN_CONV_ID = /^Open\s+conversation\s+([0-9a-f-]{8,36})$/i;
    const RE_OPEN_PLUGIN_NAME = /^Open\s+the\s+([^\r\n]{1,80}?)\s+plugin$/i;
    const RE_EDIT_SIDE_Q_TITLE = /^Edit\s+side\s+question\s+title:\s*(.+)$/i;
    const RE_CONNECTED_TO_HOST = /^Connected\s+to\s+([^\r\n]{1,120})$/;

    // Swarm 侧车专属动态规则（仅在 IS_SWARM_PLUGIN_FRAME 下生效，主窗口零开销零误伤）
    const RE_SWARM_NUM_OF_NUM = /^(\d+)\s+of\s+(\d+)$/i;
    const RE_SWARM_N_OF_M_DONE = /^(\d+)\s+of\s+(\d+)\s+done$/i;
    const RE_SWARM_OVER_DUR = /^over\s+([<0-9smhd]+(?:\s+\d+[smhd])*)$/i;
    const RE_SWARM_HIVE_COORD_DONE = /^Coordinator\s*·\s*(\d+)\s+of\s+(\d+)\s+done$/i;
    const RE_SWARM_HIVE_GROUP_TIP = /^(Working|Waiting|Resting|Blocked|Stuck|Done)\s*·\s*(\d+)\s*·\s*(.+)$/i;
    const RE_SWARM_HIVE_AGENT_TIP =
      /^(@[A-Za-z0-9._-]+)\s*·\s*(?:(Task)\s*·\s*)?(Resting|Working|Waiting|Blocked|Stuck|Done|Killed)$/i;
    const RE_SWARM_MSG_ARIA =
      /^([A-Za-z0-9._-]+)\s+to\s+([A-Za-z0-9._-]+(?:\s*,\s*[A-Za-z0-9._-]+)*),\s*(\d{1,2}:\d{2}(?:\s*[AP]M)?)$/i;
    const RE_SWARM_CHIP_TIP =
      /^([^\r\n]+?)\n(Click to hide from the board|Hidden from the board; click to show)$/;
    const RE_SWARM_WAITING_ON = /^Waiting\s+on\s+(@?\S+)$/i;
    const RE_SWARM_N_WAITING_ON = /^(\d+)\s+waiting\s+on\s+(@\S+)$/i;
    const RE_SWARM_N_STUCK = /^(\d+)\s+stuck$/i;
    const RE_SWARM_N_NEEDS_YOU = /^(\d+)\s+needs?\s+you$/i;
    const RE_SWARM_N_THREADS_OPEN = /^(\d+)\s+threads?\s+open$/i;
    const RE_SWARM_N_ACTIVE = /^(\d+)\s+active$/i;
    const RE_SWARM_LAST_SEEN = /^last\s+seen\s+(\d+)\s*(m|h|d)\s+ago$/i;
    const RE_SWARM_NOW_FRAC = /^Now\s*·\s*(\d+)\s*\/\s*(\d+)$/i;
    const RE_SWARM_READ_SEQ = /^read\s+#(\d+)(?:\s*·\s*updated\s+(.+))?$/i;
    const RE_SWARM_PAUSED_REASON = /^paused:\s*(quota|error)$/i;
    const RE_SWARM_OV_NOTES = /^overview\s*·\s*from\s+the\s+narrator['\u2019]s\s+notes(?:\s*·\s*(.+))?$/i;
    const RE_SWARM_YOU_SUFFIX = /^([A-Za-z0-9._-]+)\s+\(you\)$/;
    const RE_SWARM_FROM_OPT = /^From\s+([A-Za-z0-9._-]+)$/;
    const RE_SWARM_TO_OPT = /^To\s+(@?[A-Za-z0-9._-]+)$/;
    const RE_SWARM_LIVE_TIP = /^(Thinking|Latest action):\s*([\s\S]+)$/;
    const RE_SWARM_RUNS_ON = /^Runs\s+on\s+(.+)$/i;
    const RE_SWARM_NARRATOR_READ = /^Narrator\s+read\s+up\s+to\s+#(\d+)\s+of\s+(\d+)$/i;
    const RE_SWARM_POSTS_SINCE_UPD = /^(\d+)\s+posts?\s+since\s+the\s+view\s+was\s+updated$/i;
    const RE_SWARM_NARRATOR_FAILED_TIP = /^The\s+narrator['\u2019]s\s+last\s+step\s+failed:\s*(.+)$/i;
    const RE_SWARM_POSTED_IN_CH = /^Posted\s+in\s+#([^\s;]+);\s*click\s+to\s+show\s+only\s+#\1$/i;
    const RE_SWARM_GOTO_SEQ = /^Go\s+to\s+#(\d+)(?:\s*\((.+)\))?$/i;
    const RE_SWARM_TPROG_DONE = /^(.+?)\s+done$/i;
    const RE_INSTALLED_COUNT = /^(\d+)\s+installed$/i;
    const RE_ACCOUNTS_COUNT = /^(\d+)\s+accounts?$/i;
    const RE_UPDATES_COUNT = /^(\d+)\s+updates?$/i;
    const RE_PROJECTS_COUNT = /^(\d+)\s+projects?$/i;
    const RE_CALLS_MB = /^(\d+)\s+calls?\s*·\s*([\d.]+\s*MB)$/i;
    const RE_TASKS_DONE = /^(\d+)\s+of\s+(\d+)\s+tasks?\s+done$/i;
    const RE_POSTS_COUNT = /^(\d+)\s+posts?$/i;
    const RE_MEMBERS_COUNT = /^(\d+)\s+members?$/i;
    const RE_MCP_FAILED_START = /^(\d+)\s+MCP servers?\s+failed to start$/i;
    const RE_UP_NEXT_COUNT = /^Up next\s*·\s*(\d+)$/i;
    const RE_USES_LOCAL_CLONE = /^Uses your local clone,\s+([^\r\n]{1,100})$/;
    const RE_PLUS_ATTACHMENTS = /^\+(\d+)\s+attachments?$/i;
    const RE_PLUS_MORE = /^\+(\d+)\s+more(\s*\(Show all\))?$/i;
    const RE_SEE_ALL = /^See all\s*\((\d+)\)$/i;
    const RE_SHOW_BREAKDOWNS = /^Show\s+(\d+)\s+breakdowns?$/i;
    const RE_SHOW_MORE_SUBAGENTS = /^Show\s+(\d+)\s+more\s+subagents?$/i;
    const RE_SWARM_WORKER_ROLE = /^Swarm\s+Worker\s*\(([^()\r\n]{1,100})\)(?:\s*\(([^()\r\n]{1,40})\))?$/i;
    const RE_OPEN_SUBAGENT = /^Open\s+Subagent:\s*(.+)$/i;
    const RE_INVOKED_SUBAGENT = /^Invoked\s+subagent:\s*(.+)$/i;
    const RE_BROWSER_TASK = /^Browser\s+task:\s*(.+)$/i;
    const RE_SUBAGENTS_COUNT = /^(\d+)\s+subagents?$/i;
    const RE_ITEMS_RUNNING_BLOCKED = /^(\d+)\s+(?:(subagents\/tasks|subagents?|tasks?)\s+)?(running|blocked)$/i;
    const RE_STEP_PLAN_CHIP =
      /^(\d+\/\d+)\s+steps?(?:\s*·\s*(\d+)\s+failed)?(?:\s*·\s*(\d+)\s+skipped)?(?:\.\s*(Show|Hide)\s+plan)?$/i;
    const RE_ARIA_BREADCRUMB_ENTITY = /^(Project|Conversation):\s*(.+)$/i;
    const RE_TODAY_YESTERDAY_TIME = /^(Today|Yesterday)\s+(\d{1,2}:\d{2}(?:\s*[AP]M)?)$/i;
    const RE_PAREN_SUBAGENTS = /^\((\d+)\s+subagents?\)$/i;
    const RE_ARIA_PANE_HEADER = /^(.+?)\s+header$/i;
    const RE_SHOW_EARLIER_STEPS = /^Show\s+(\d+)\s+earlier\s+steps?$/i;
    const RE_SORT_FILTER_ACTIVE = /^Sort and filter conversations\s*\((\d+)\s+active\)$/i;
    const RE_STILL_THINKING_SEC = /^Still thinking,\s*(\d+)\s*seconds?$/i;
    const RE_MARKED_READ = /^Marked\s+(\d+)\s+conversations?\s+as\s+read$/i;
    const RE_ZIPPING_FOLDER = /^Zipping\s+(.+?)(?:…|\.\.\.)$/i;
    const RE_PERM_DELETE = /^Permanently delete\s+(.*)\s+including\s+(\d+)\s+active\s+conversations\.?$/i;
    const RE_WORKED_FOR_UPDATES = /^Worked for\s+([<0-9smhd\s]+?)\s*·\s*(\d+)\s+updates?$/i;
    const RE_WORKED_FOR = /^Worked for\s+([<0-9smhd]+(?:\s+\d+[smhd])*)$/i;
    const RE_WAITING_CMD_SEC = /^Waiting for command completion\s*\(up to\s+(\d+)\s+seconds?\)$/i;
    const RE_HOME_HEY_NAME = /^Hey\s+([^\r\n]{1,40}?),\s+what should we build today\?$/i;
    const RE_HOME_WELCOME_NAME = /^Welcome back,\s*([^\r\n]{1,40}?)\.\s+Where should we pick up\?$/i;
    const RE_HOME_GOOD_SEE_NAME = /^Good to see you,\s*([^\r\n]{1,40}?)\.\s+What['\u2019]s next\?$/i;
    const RE_WORK_LOCALLY_ON = /^Work locally on\s+([^\r\n]{1,80})$/;
    const RE_WORK_IN_TARGET = /^Work in\s+(?!a New Worktree$)([^\r\n]{1,80})$/;
    const RE_WORKTREE_FROM = /^Worktree from\s+([^\r\n,]{1,80}?)(?:,\s*and reuse\s+([^\r\n]{1,80}))?$/;
    const RE_AUTO_FIG_WORKSPACE =
      /^Automatically create a new\s+(Fig|Piper|JJ)\s+workspace when the conversation starts(?:,\s*Worktree from\s+([^\r\n,]{1,80}?))?(?:,\s*and reuse\s+([^\r\n]{1,80}))?$/;
    const RE_THOUGHT_FOR = /^Thought for\s+([<0-9smhd]+(?:\s+\d+[smhd])*)$/i;
    const RE_THINKING_FOR = /^Thinking for\s+([<0-9smhd]+(?:\s+\d+[smhd])*)$/i;
    const RE_USING_BROWSER_SEC = /^Using browser\s*\((\d+)s\)$/i;
    const RE_RUNNING_FOR = /^Running\s+for\s+([<0-9smhd]+(?:\s+\d+[smhd])*)$/i;
    const RE_KEY_QUEUES_AFTER = /^(\S+)\s+Queues after the turn$/i;
    const RE_KEY_SENDS_IMMEDIATELY = /^(\S+)\s+Sends immediately$/i;
    const RE_KEY_EMPTY_NEXT_QUEUE = /^(\S+)\s+On empty prompt,\s*sends next in queue$/i;
    const RE_EPHEMERAL_SUMMARY =
      /^(Explored(?:\s+(?:\d+\s+)?(?:files?|artifacts?)(?:\s+and\s+(?:\d+\s+)?(?:files?|artifacts?))?)?|Ran\s+(?:\d+\s+)?commands?|Edited(?:\s+(?:\d+\s+)?(?:files?|artifacts?)(?:\s+and\s+(?:\d+\s+)?(?:files?|artifacts?))?)?)(?:,\s*(explored(?:\s+(?:\d+\s+)?(?:files?|artifacts?)(?:\s+and\s+(?:\d+\s+)?(?:files?|artifacts?))?)?|ran\s+(?:\d+\s+)?commands?|edited(?:\s+(?:\d+\s+)?(?:files?|artifacts?)(?:\s+and\s+(?:\d+\s+)?(?:files?|artifacts?))?)?))*$/i;
    const EPHEMERAL_CLAUSE_MAP = {
      explored: '已探索',
      'explored file': '已探索文件',
      'explored files': '已探索文件',
      'explored artifact': '已探索 Artifact',
      'explored artifacts': '已探索 Artifact',
      'explored file and artifact': '已探索文件与 Artifact',
      'explored files and artifact': '已探索文件与 Artifact',
      'explored file and artifacts': '已探索文件与 Artifact',
      'explored files and artifacts': '已探索文件与 Artifact',
      'ran command': '已运行命令',
      'ran commands': '已运行命令',
      edited: '已编辑',
      'edited file': '已编辑文件',
      'edited files': '已编辑文件',
      'edited artifact': '已编辑 Artifact',
      'edited artifacts': '已编辑 Artifact',
      'edited file and artifact': '已编辑文件与 Artifact',
      'edited files and artifact': '已编辑文件与 Artifact',
      'edited file and artifacts': '已编辑文件与 Artifact',
      'edited files and artifacts': '已编辑文件与 Artifact'
    };
    const RE_EPHEMERAL_COUNT_CLAUSE = /^(explored|edited|ran)\s+(\d+)\s+(files?|artifacts?|commands?)$/i;
    function translateEphemeralClause(clause) {
      const low = clause.trim().toLowerCase();
      if (EPHEMERAL_CLAUSE_MAP[low]) return EPHEMERAL_CLAUSE_MAP[low];
      const mCount = low.match(RE_EPHEMERAL_COUNT_CLAUSE);
      if (mCount) {
        const vMap = { explored: '已探索', edited: '已编辑', ran: '已运行' };
        const nMap = {
          file: '个文件',
          files: '个文件',
          artifact: '个 Artifact',
          artifacts: '个 Artifact',
          command: '条命令',
          commands: '条命令'
        };
        return vMap[mCount[1]] + ' ' + mCount[2] + ' ' + nMap[mCount[3]];
      }
      return clause.trim();
    }
    const RE_EPHEMERAL_ACTIVE = /^(Editing|Reading|Listing|Searching)\s+(.+)$/;
    const EPHEMERAL_VERB_MAP = {
      Editing: '正在编辑',
      Reading: '正在读取',
      Listing: '正在列出',
      Searching: '正在搜索'
    };
    const EPHEMERAL_NOUN_MAP = {
      file: '文件',
      files: '文件',
      artifact: 'Artifact',
      artifacts: 'Artifact',
      'file and artifact': '文件与 Artifact',
      'files and artifact': '文件与 Artifact',
      'file and artifacts': '文件与 Artifact',
      'files and artifacts': '文件与 Artifact'
    };
    function joinZhVerbNoun(verbZh, nounZh) {
      return /^[A-Za-z0-9]/.test(nounZh) ? verbZh + ' ' + nounZh : verbZh + nounZh;
    }
    const RE_RUNNING_CMD = /^Running\s+(?!commands?\b|processes\b|for\b|\(Dev\b)(.+)$/;
    const RE_DELETED_RECORDINGS = /^Deleted\s+(\d+)\s+recordings?\s*\(([\d.]+\s*MB)\)$/i;
    const RE_DELETE_RECORDINGS_CONFIRM =
      /^This deletes\s+(\d+)\s+call recordings?\s*\(([\d.]+\s*MB)\)\s+from your machine\.\s*You can't undo this\.$/i;
    const RE_USED_LIMIT = /^You have used (some|all|most) of your (weekly|5-hour|five-hour|daily) limit,?\s*it will fully refresh in (.*)\.?$/i;
    const RE_NOT_USED_LIMIT = /^You have not used any of your (weekly|5-hour|five-hour|daily) limit\.?$/i;
    const RE_ORCHESTRATOR_MODEL = /^Orchestrator\s*\(([^)]+)\)$/i;
    const RE_MODEL_OFFLOAD_DESC =
      /^([A-Za-z0-9 .+-]+?)\s+that may offload routine steps to\s+([A-Za-z0-9 .+-]+?)\.\s*Same\s+([A-Za-z0-9 .+-]+?)-level quality,\s*fewer tokens used\.?$/i;
    const RE_MODEL_REMOVED_ON = /^(.+?)\s+will be removed from Antigravity on\s+(.+?)\.?$/i;
    const RE_PRECURSOR_MODEL_SPEED = /^The precursor to\s+([A-Za-z0-9 .+-]+?)\s+for speed and efficiency\.?$/i;
    const RE_USE_MODEL_FOR_BETTER = /^Use\s+([A-Za-z0-9 .+-]+?)\s+for better quality with lower quota usage\.?$/i;
    const RE_MODEL_PERIOD_LIMIT =
      /^(Gemini\b[\w .+-]*?|Claude\b[\w .+-]*?|GPT\b[\w .+-]*?|Orchestrator\b[\w .+()-]*?)\s+(Weekly|Daily|Monthly)\s+Limit$/i;
    const RE_MODEL_EFFORT_LABEL =
      /^(Gemini\b[\w .+-]*?|Claude\b[\w .+-]*?|GPT\b[\w .+-]*?)\s+(?:\((Extra\s+High|Minimal|Low|Medium|High|Extra|XHigh|Max)\)|(Extra\s+High|Minimal|Low|Medium|High|Extra|XHigh|Max))$/i;
    const RE_YOUR_PLAN = /^Your plan:\s*([^\r\n]{1,80})$/i;
    const RE_BG_TASKS_COUNT = /^(\d+)\s+background\s+tasks?$/i;
    const RE_WAITING_ON_YOU_COUNT = /^(\d+)\s+waiting\s+on\s+you$/i;
    const RE_ALLOW_PLUGIN_TO = /^Allow (this plugin|the [^\r\n?]{1,80} plugin) to ([^\r\n?]{1,140})\?$/;
    const RE_DISMISS_COLON = /^Dismiss(ed)?:\s*(.+)$/;
    const RE_REVOKE_COLON = /^Revoke(\s+all)?:\s*(.+)$/;
    const RE_RESOLVED_QUOTED = /^Resolved\s+["\u201c](.+)["\u201d]$/;
    const RE_ARIA_PLUGIN_THEME_APPLY = /^(Applied|Apply)\s+([^\r\n]{1,80})$/;
    const RE_AVAILABLE_AI_CREDITS = /^Available AI Credits:\s*([^\r\n]{1,40})$/i;
    const RE_EXITED_CODE_ONLY = /^Exited with code\s+(-?\d+)(\.)?$/i;
    const RE_SUMMARY_EXITED_CODE = /^([^\r\n]{1,220}?)\s*·\s*Exited with code\s+(-?\d+)$/;
    const RE_QUOTA_RESET_SWITCH =
      /^Your quota for\s+(.+?)\s+will reset on\s+(.+?)\.\s*Switch to another available model to continue\.?$/i;
    const RE_QUOTA_REACHED_SWITCH =
      /^Your quota for\s+(.+?)\s+has been reached\.\s*Switch to another available model to continue\.?$/i;
    const RE_NEED_CREDITS_MODEL =
      /^You need\s+(?:at least\s+(\d+)|more)\s+AI Credits to send messages\.\s*To continue using\s+(.+?)\s+now,\s*purchase more AI Credits\.(?:\s*Your plan's baseline quota will refresh on\s+(.+?)\.)?(?:\s*To continue using this model now,\s*enable AI Credit overages\.)?$/i;
    const RE_BASELINE_QUOTA_REFRESH = /^Your plan's baseline quota will refresh on\s+(.+?)\.?$/i;
    const RE_ARIA_BRANCH = /^Branch, current:\s*(.*)$/i;
    const RE_ARIA_PROJECT = /^Select project(?:, current)?:\s*(.*)$/i;
    const RE_ARIA_LOCATION = /^(?:Where the agent runs, current|Select location(?:, current)?):\s*(.*)$/i;
    const RE_ARIA_VERSION = /^Version\s+(\d+(?:\.\d+)+(?:-[0-9A-Za-z.-]+)?(?:\s*·\s*[^\r\n]{1,32})?)$/i;
    const RE_ARIA_MODEL = /^(?:Select model|Model(?:\s+selector)?)(?:,\s*current)?:\s*(.*)$/i;
    const RE_ARIA_PERM_SEL =
      /^(?:(?:Permission mode|Agent permissions preset)\s+selector(?:,\s*current)?|(?:Permission mode|Agent permissions preset),\s*current):\s*(.*)$/i;
    const RE_ARIA_PERM_FIXED =
      /^(?:Permission mode|Agent permissions preset):\s*(.+?)(?:\s*,\s*(.+?)|\s+\((cannot be changed[^)]*)\))?$/i;
    const RE_ARIA_TURN = /^(?:Conversation turn\s+(\d+)\s+by\s+(User|Agent|Assistant)|Turn\s+(\d+)\s+of\s+(\d+))$/i;
    const RE_ARIA_GOTO_TURN = /^Go to turn\s+(\d+)\s+of\s+(\d+)$/i;
    const RE_ARIA_LOAD_OLDER = /^(?:Load\s+(\d+)\s+older\s+turns?.*|(Load|No more) older messages,\s*showing\s+(\d+)\s+of\s+(\d+))$/i;
    const RE_EFFORT_SUFFIX =
      /^(.*?)\s*(?:\((Extra\s+High|Minimal|Low|Medium|High|Extra|XHigh|Max)(?:\s+thinking)?\)|\b(Extra\s+High|Minimal|Low|Medium|High|Extra|XHigh|Max))(?:\s*·\s*(.+))?\s*$/i;
    const EFFORT_MAP = { minimal: '最低', low: '低', medium: '中', high: '高', extra: '超高', 'extra high': '超高', xhigh: '超高', max: '最高' };
    const MONTH_FULL_MAP = {
      january: 1,
      february: 2,
      march: 3,
      april: 4,
      may: 5,
      june: 6,
      july: 7,
      august: 8,
      september: 9,
      october: 10,
      november: 11,
      december: 12
    };

    function formatEnglishDateZh(dateStr) {
      const s = String(dateStr || '').trim().replace(/\.$/, '');
      const m = s.match(/^([A-Za-z]+)\s+(\d{1,2})(?:,\s*(\d{4}))?$/);
      if (m) {
        const mon = MONTH_FULL_MAP[m[1].toLowerCase()] || MONTH_SHORT_MAP[m[1].slice(0, 3).toLowerCase()];
        if (mon) return (m[3] ? m[3] + ' 年 ' : '') + mon + ' 月 ' + m[2] + ' 日';
      }
      return s + ' ';
    }

    function formatCompactDurationZh(str) {
      const s = String(str || '').trim();
      if (s === '<1m' || s === '< 1m') return '不到 1 分钟';
      return s
        .replace(/(\d+)\s*d\b/gi, '$1 天')
        .replace(/(\d+)\s*h\b/gi, '$1 小时')
        .replace(/(\d+)\s*m\b/gi, '$1 分钟')
        .replace(/(\d+)\s*s\b/gi, '$1 秒')
        .replace(/\s+/g, ' ')
        .trim();
    }

    function formatUpdatedAtZh(datePart, timePart) {
      if (!datePart) return '更新于 ' + timePart.trim();
      const mEnDate = datePart.trim().match(/^([A-Za-z]{3})\s+(\d{1,2})$/);
      if (mEnDate) {
        const mNum = MONTH_SHORT_MAP[mEnDate[1].toLowerCase()];
        if (mNum) {
          return '更新于 ' + mNum + '月' + mEnDate[2] + '日 ' + timePart.trim();
        }
      }
      return '更新于 ' + datePart.trim() + ' ' + timePart.trim();
    }

    const FAST_EXCL_TAGS = new Set([
      'CODE',
      'PRE',
      'KBD',
      'SAMP',
      'TEXTAREA',
      'INPUT',
      'STYLE',
      'SCRIPT',
      'NOSCRIPT',
      'SVG',
      'CANVAS'
    ]);

    const BUILTIN_SETTINGS_NAV_TESTIDS = new Set([
      'settings-nav-item-Account',
      'settings-nav-item-Permissions',
      'settings-nav-item-DoNotUseOneMoment',
      'settings-nav-item-General',
      'settings-nav-item-Appearance',
      'settings-nav-item-Browser',
      'settings-nav-item-Notifications',
      'settings-nav-item-Provide Feedback',
      'settings-nav-item-Customizations',
      'settings-nav-item-Models',
      'settings-nav-item-models',
      'settings-nav-item-Usage',
      'settings-nav-item-usage',
      'settings-nav-item-Voice',
      'settings-nav-item-Shortcuts',
      'settings-nav-item-Import',
      'settings-nav-item-Credentials',
      'settings-nav-item-App',
      'settings-nav-item-Project General',
      'settings-nav-item-Project Folders',
      'settings-nav-item-Project Agent',
      'settings-nav-item-Workspace General',
      'settings-nav-item-Workspace Folders',
      'settings-nav-item-Workspace Agent',
      'settings-nav-item-Shortcuts',
      'settings-nav-item-Jetski Chat',
      'settings-nav-item-Developer',
      'settings-nav-item-Projects',
      'settings-nav-item-Agents',
      'settings-nav-item-Environments',
      'settings-nav-item-Running',
      'settings-nav-item-Credentials',
      'settings-nav-item-AgentAccess',
      'settings-nav-item-Voice',
      'settings-nav-item-Import',
      'settings-nav-item-Conversations',
      'settings-nav-item-CLI Project'
    ]);

    const USER_WORKSPACE_SECTION_HEADINGS = new Set([
      'Workspaces',
      '工作区',
      'Projects',
      '项目管理'
    ]);

    const BUILTIN_SETTINGS_SECTION_HEADINGS = new Set([
      'Preferences',
      '偏好设置',
      'Agent',
      '智能体',
      'System',
      '系统',
      'Not in Project',
      '未关联项目',
      'Settings',
      '系统设置'
    ]);

    function isUserSettingsWorkspaceNav(el) {
      if (!el || typeof el.closest !== 'function') return false;
      const navBtn = el.closest('[data-testid^="settings-nav-item-"]');
      if (!navBtn) return false;
      // 1. 优先按 2.42.0 真实 DOM 分组标题判定（宽侧栏 uBd: div.group -> div.flex-col -> prevElementSibling h2；窄抽屉 Dzd: 同级前方 Bzd 分组头）
      // 既能在用户项目真名为 "Browser"/"Voice"/"Models" 时 100% 防误翻，又不会把未来 2.43+ 新增的官方内置设置页误判为工作区而拦截汉化。
      const itemWrap = navBtn.parentElement;
      const groupList =
        itemWrap && itemWrap !== navBtn && !itemWrap.hasAttribute('data-testid') ? itemWrap.parentElement : itemWrap;
      if (groupList && groupList.previousElementSibling) {
        const h2 =
          groupList.previousElementSibling.tagName === 'H2'
            ? groupList.previousElementSibling
            : typeof groupList.previousElementSibling.querySelector === 'function'
              ? groupList.previousElementSibling.querySelector('h2')
              : null;
        if (h2) {
          const secText = String(h2.textContent || '').trim();
          if (USER_WORKSPACE_SECTION_HEADINGS.has(secText)) return true;
          if (BUILTIN_SETTINGS_SECTION_HEADINGS.has(secText)) return false;
        }
      }
      // 窄窗抽屉 Dzd 同级扁平列表：向前查找最近一个非 nav-item 分组头
      let prev = navBtn.previousElementSibling;
      let hop = 0;
      while (prev && hop < 24) {
        hop++;
        const prevTid = prev.getAttribute && prev.getAttribute('data-testid');
        if (!prevTid || !prevTid.startsWith('settings-nav-item-')) {
          const hdrText = String(prev.textContent || '').trim();
          if (USER_WORKSPACE_SECTION_HEADINGS.has(hdrText)) return true;
          if (BUILTIN_SETTINGS_SECTION_HEADINGS.has(hdrText)) return false;
          break;
        }
        prev = prev.previousElementSibling;
      }
      // 2. 无分组头（如底部独立项或单元测试合成孤立节点）时回退内置 testid 集合
      const tid = navBtn.getAttribute('data-testid');
      return Boolean(tid && !BUILTIN_SETTINGS_NAV_TESTIDS.has(tid));
    }

    function isExcludedElement(el, batchSafeSet) {
      if (!el || el.nodeType !== 1) return true;
      if (FAST_EXCL_TAGS.has(el.tagName)) return true;
      if (isPdfSubtree(el)) return true;
      if (isUserSettingsWorkspaceNav(el)) return true;
      if (immutableTextExclCache.get(el) === true) return true;
      if (batchSafeSet && batchSafeSet.has(el)) return false;
      if (el.closest(TEXT_IMMUTABLE_EXCLUDE_SELECTOR)) {
        if (el.isConnected) immutableTextExclCache.set(el, true);
        return true;
      }
      if (DYNAMIC_TEXT_EXCLUDE_SELECTOR && el.closest(DYNAMIC_TEXT_EXCLUDE_SELECTOR)) {
        return true;
      }
      if (batchSafeSet) batchSafeSet.add(el);
      return false;
    }

    const MARKDOWN_UI_ATTR_SELECTOR =
      'button[aria-label], button[title], [role="region"][aria-label], span[aria-label^="Opens external link:"]';

    function isMarkdownChromeAttrTarget(el) {
      return !!(
        el &&
        el.nodeType === 1 &&
        el.matches &&
        el.matches(MARKDOWN_UI_ATTR_SELECTOR) &&
        el.closest('[data-markdown-root]') &&
        !el.closest('pre, code, .monaco-editor, .monaco-diff-editor, .view-lines, .xterm, .code-line .line-content, .code-line .token')
      );
    }

    function canTranslateElementAttrs(el, batchSafeSet) {
      if (!el || el.nodeType !== 1) return false;
      if (isPdfSubtree(el)) return false;
      if (isUserSettingsWorkspaceNav(el)) return false;
      if (isMarkdownChromeAttrTarget(el)) return true;
      if (isFormAttrTarget(el)) {
        if (immutableContainerExclCache.get(el) === true) return false;
        if (el.closest(CONTAINER_IMMUTABLE_EXCLUDE_SELECTOR)) {
          if (el.isConnected) immutableContainerExclCache.set(el, true);
          return false;
        }
        return FORM_ATTR_EXCLUDE_SELECTOR ? !el.closest(FORM_ATTR_EXCLUDE_SELECTOR) : true;
      }
      return !isExcludedElement(el, batchSafeSet);
    }

    function isInHeaderOrBreadcrumb(el) {
      return !!(el && el.closest && el.closest('header, [data-testid="breadcrumb-segment"]'));
    }

    const SUBAGENT_BUILTIN_LABEL_MAP = {
      subagent: '子 Agent',
      'browser subagent': '浏览器子 Agent',
      'browser task': '浏览器任务',
      'research subagent': '调研子 Agent',
      'swarm worker': '蜂群协作者'
    };

    function translateSubagentLabel(rawLabel) {
      const s = String(rawLabel || '').trim();
      if (!s) return s;
      const mapped = SUBAGENT_BUILTIN_LABEL_MAP[s.toLowerCase()];
      if (mapped) return mapped;
      if (RE_SWARM_WORKER_ROLE.test(s)) {
        return s.replace(RE_SWARM_WORKER_ROLE, (_, name, suffix) =>
          suffix ? '蜂群协作者 (' + name + ') (' + suffix + ')' : '蜂群协作者 (' + name + ')'
        );
      }
      return s;
    }

    function formatStepPlanChipZh(m) {
      let out = m[1] + ' 步';
      if (m[2]) out += ' · ' + m[2] + ' 失败';
      if (m[3]) out += ' · ' + m[3] + ' 跳过';
      if (m[4]) out += '。' + (/^hide$/i.test(m[4]) ? '隐藏计划' : '显示计划');
      return out;
    }

    function isUserEntityBreadcrumbText(el) {
      if (!el || !el.closest) return false;
      const seg = el.closest('[data-testid="breadcrumb-segment"]');
      if (!seg) return false;
      const rawAria = seg.getAttribute('data-ag-orig-aria-label') || seg.getAttribute('aria-label') || '';
      if (/^(?:Project|Conversation|项目|对话)[:：]/i.test(rawAria)) return true;
      const href = seg.getAttribute('href') || '';
      return href.startsWith('/c/') || href.startsWith('/p/');
    }

    const MENU_SCOPED_SHORT_WORDS = new Set(['file', 'zoom']);
    const CONTROL_SCOPED_SHORT_WORDS = new Set([
      'accurate',
      'always',
      'computer',
      'conflict',
      'enterprise',
      'europe',
      'find',
      'generations',
      'issues',
      'layout',
      'manage',
      'merge',
      'never',
      'notebook',
      'recent',
      'replace',
      'repo',
      'resources',
      'reviews',
      'shortcut',
      'steps',
      'trust',
      'untrust',
      'verify'
    ]);
    function isMenuScopedShortWordAllowed(word, el) {
      const core = String(word || '')
        .replace(/(?:\.{1,3}|\u2026|[:\uFF1A])+$/, '')
        .trim()
        .toLowerCase();
      const isMenuOnly = MENU_SCOPED_SHORT_WORDS.has(core);
      const isControlScoped = !isMenuOnly && CONTROL_SCOPED_SHORT_WORDS.has(core);
      if (!isMenuOnly && !isControlScoped) return true;
      if (Array.isArray(boot.i18nOverrideKeys)) {
        for (let i = 0; i < boot.i18nOverrideKeys.length; i++) {
          if (String(boot.i18nOverrideKeys[i] || '').trim().toLowerCase() === core) return true;
        }
      }
      if (IS_SWARM_PLUGIN_FRAME) return true;
      if (!el || !el.closest) return false;
      if (isMenuOnly) {
        return Boolean(
          el.closest(
            'button, [role="button"], [role="menu"], [role="menuitem"], [role="menubar"], [role="toolbar"], [data-testid^="app-logo-menu"], [data-testid^="title-menu-bar"], .segmented, header, nav'
          )
        );
      }
      return Boolean(
        el.closest(
          'button, a, [role="button"], [role="menu"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="menubar"], [role="toolbar"], [role="tab"], [role="tablist"], [role="listbox"], [role="option"], [role="dialog"], [role="alertdialog"], [role="tooltip"], [data-slot="toggle-group"], [data-testid*="settings"], [data-testid*="permission"], [data-testid*="trust"], [data-testid*="confirm"], [data-testid*="computer-"], .segmented, header, nav, aside'
        )
      );
    }

    function computeTextTranslation(raw, contextEl, textNode = null) {
      if (!raw) return null;
      const trimmed = raw.trim();
      if (!trimmed) return null;
      if (isUserEntityBreadcrumbText(contextEl)) return null;

      // 2.38.0+ 上下文与储备重置券容器作用域精准翻译（避免全局 "Conversation"->"对话操作" 语义误译，兼容 React 拆分文本节点）
      if (contextEl && typeof contextEl.closest === 'function') {
        if (contextEl.closest('[data-testid="context-usage-panel"]')) {
          if (trimmed === 'Conversation') return raw.replace(trimmed, () => '对话上下文');
          if (trimmed === 'Free') return raw.replace(trimmed, () => '剩余可用');
          if (trimmed === '% used') return raw.replace(trimmed, () => '% 已用');
          if (trimmed === 'of') return raw.replace(trimmed, () => '/');
          const mPctUsed = trimmed.match(/^(\d+(?:\.\d+)?)%\s+used$/i);
          if (mPctUsed) return raw.replace(trimmed, () => mPctUsed[1] + '% 已用');
          const mOfTok = trimmed.match(/^([0-9.]+[KM]?)\s+of\s+([0-9.]+[KM]?)\s+tokens$/i);
          if (mOfTok) return raw.replace(trimmed, () => mOfTok[1] + ' / ' + mOfTok[2] + ' tokens');
        }
        if (contextEl.closest('[data-testid="banked-resets-count"]')) {
          if (trimmed === 'available') return raw.replace(trimmed, () => '次可用');
          const mAvail = trimmed.match(/^(\d+)\s+available$/i);
          if (mAvail) return raw.replace(trimmed, () => mAvail[1] + ' 次可用');
        }
        if (contextEl.closest('[data-testid="banked-resets-section"]')) {
          const mBankLeft = trimmed.match(/^(\d+)\s+left$/i);
          if (mBankLeft) return raw.replace(trimmed, () => '剩余 ' + mBankLeft[1] + ' 次');
          const mBankExp = trimmed.match(/^(.*?)\s*\u00b7\s*Expires\s+(.+?)\s*\((\d+)d\s+left\)$/i);
          if (mBankExp) {
            return raw.replace(trimmed, () => mBankExp[1] + ' · ' + mBankExp[2] + ' 到期（剩 ' + mBankExp[3] + ' 天）');
          }
          const mBankExpOnly = trimmed.match(/^\u00b7\s*Expires\s+(.+?)\s*\((\d+)d\s+left\)$/i);
          if (mBankExpOnly) {
            return raw.replace(trimmed, () => '· ' + mBankExpOnly[1] + ' 到期（剩 ' + mBankExpOnly[2] + ' 天）');
          }
        }
        // Issue #89: 请求授权卡片与弹窗（兼容 React i3("__PERMISSION_TARGET_SLOT__") 文本 + <strong>目标</strong> + 文本 三段式节点，零 DOM 结构改动）
        const permScopeBtn = contextEl.closest('[data-testid^="inline-permission-scope-"]');
        if (permScopeBtn) {
          if (trimmed === 'Yes, allow downloads from') return '是，允许从 ';
          if (trimmed === 'Yes, always allow downloads from') return '是，始终允许从以下来源下载：';
          if (trimmed === "Yes, save rule for '") return "是，保存 '";
          if (trimmed === "Yes, and always allow '") return "是，并始终允许 '";
          if (trimmed === 'Yes, always allow' && raw.endsWith(' ')) return '是，始终允许 ';
          if (trimmed === 'Yes, allow' && raw.endsWith(' ')) return '是，在当前对话中允许 ';
          if (trimmed === 'for this run') return ' 下载（仅本次运行）';
          if (trimmed === "' globally") return "' 的全局允许规则";
          if (trimmed === 'in this conversation' || trimmed === "' in this conversation") {
            let leadText = '';
            for (let c = permScopeBtn.firstChild; c; c = c.nextSibling) {
              if (c.nodeType === 3 && c !== textNode) {
                const origLead = origTextMap.get(c)?.origRaw || c.nodeValue || '';
                if (origLead.trim()) {
                  leadText = origLead;
                  break;
                }
              }
            }
            if (!leadText) leadText = permScopeBtn.textContent || '';
            if (trimmed === 'in this conversation') {
              return /downloads from|允许从/i.test(leadText) ? ' 下载（当前对话）' : '';
            }
            return /save rule for|保存 '/i.test(leadText) ? "' 的当前对话允许规则" : "'（当前对话）";
          }
        }
        const permSurface =
          permScopeBtn ||
          contextEl.closest(
            '[data-testid="inline-permission-card"], [data-testid="declared-permissions-modal"], [data-testid="workspace-trust-modal"], [data-testid="external-link-confirm-modal"], [data-testid="plugin-grant-card"], [data-testid="computer-permissions-card"], [data-testid="computer-confirmation-card"], [role="dialog"], [role="alertdialog"]'
          );
        if (permSurface && trimmed.length <= 240) {
          const mTrustProj = trimmed.match(/^Trust folders in\s+(.+)\?$/i);
          if (mTrustProj) return raw.replace(trimmed, () => '信任 ' + mTrustProj[1].trim() + ' 中的文件夹吗？');
          const mRevPerm = trimmed.match(/^Review permissions for\s+(.+)$/i);
          if (mRevPerm) return raw.replace(trimmed, () => '审核 ' + mRevPerm[1].trim() + ' 的权限');
          const mSetUp = trimmed.match(/^Set up\s+(.+)$/i);
          if (mSetUp) return raw.replace(trimmed, () => '配置 ' + mSetUp[1].trim());
          const mAgentsBy = trimmed.match(/^Agents created by\s+(.+)$/i);
          if (mAgentsBy) return raw.replace(trimmed, () => '由 ' + mAgentsBy[1].trim() + ' 创建的 Agent');
          const mAlwaysOpen = trimmed.match(/^Always open\s+(\S+)\s+links without asking$/i);
          if (mAlwaysOpen) return raw.replace(trimmed, () => '始终直接打开 ' + mAlwaysOpen[1] + ' 链接（不再询问）');
          const mConflictAsk = trimmed.match(/^Conflicts with your configured Ask permission:\s*(.+)$/i);
          if (mConflictAsk) return raw.replace(trimmed, () => '与您配置的“每次询问”权限规则冲突：' + mConflictAsk[1].trim());
          const mReqManual = trimmed.match(/^Requires manual confirmation:\s*(.+)$/i);
          if (mReqManual) return raw.replace(trimmed, () => '需要手动确认：' + mReqManual[1].trim());
          const mWantsRun = trimmed.match(/^Wants to run:\s*(.+)$/i);
          if (mWantsRun) return raw.replace(trimmed, () => '请求运行：' + mWantsRun[1].trim());
          const mFromWf = trimmed.match(/^From workflow:\s*(.+)$/i);
          if (mFromWf) return raw.replace(trimmed, () => '来自工作流：' + mFromWf[1].trim());
          const mAlreadySaved = trimmed.match(/^Already saved in\s+(.+)$/i);
          if (mAlreadySaved) {
            const scRaw = mAlreadySaved[1].trim();
            const scZh = dictLookup(scRaw) || scRaw;
            return raw.replace(trimmed, () => '已保存在 ' + scZh);
          }
          const mSaveRuleDyn = trimmed.match(/^Save rule to always allow\s+(.+)\?$/i);
          if (mSaveRuleDyn && !dictLookup(trimmed)) {
            const actRaw = mSaveRuleDyn[1].trim();
            const actCap = actRaw ? actRaw.charAt(0).toUpperCase() + actRaw.slice(1) : '';
            const actZh = (
              dictLookup(actRaw) ||
              dictLookup(actRaw + '.') ||
              (actCap && (dictLookup(actCap) || dictLookup(actCap + '.'))) ||
              actRaw
            ).replace(/[。.]+$/, '');
            return raw.replace(trimmed, () => '保存规则以始终允许“' + actZh + '”吗？');
          }
          const mAllowDyn = trimmed.match(/^Allow\s+(?!the\s+.+\s+to\s+|this\s+plugin\s+to\s+)(.+)\?$/i);
          if (mAllowDyn && !dictLookup(trimmed)) {
            const actRaw = mAllowDyn[1].trim();
            const actCap = actRaw ? actRaw.charAt(0).toUpperCase() + actRaw.slice(1) : '';
            const actZh = (
              dictLookup(actRaw) ||
              dictLookup(actRaw + '.') ||
              (actCap && (dictLookup(actCap) || dictLookup(actCap + '.'))) ||
              actRaw
            ).replace(/[。.]+$/, '');
            return raw.replace(trimmed, () => '允许“' + actZh + '”吗？');
          }
        }
      }

      if (contextEl && typeof contextEl.closest === 'function') {
        if (contextEl.tagName === 'H2' && contextEl.closest('[data-testid="settings-sidebar"]')) {
          if (trimmed === 'System') return raw.replace(trimmed, '系统');
          if (trimmed === 'Preferences') return raw.replace(trimmed, '偏好设置');
          if (trimmed === 'Agent') return raw;
        }
        if (
          trimmed === 'Voice' &&
          (contextEl.closest('[data-testid="settings-nav-item-Voice"], [data-testid="settings-search-results"]') ||
            (contextEl.tagName === 'H1' && contextEl.closest('[role="dialog"], .settings-modal-container')))
        ) {
          return raw.replace(trimmed, '语音设置');
        }
      }

      // 1. 无原型静态词典 O(1) 精确匹配（附句尾句号自动回退；函数式 replace 防止 $&/$1 二次展开）
      const scopedShortOk = isMenuScopedShortWordAllowed(trimmed, contextEl);
      let replacement = scopedShortOk ? dictLookup(trimmed) : undefined;
      if (scopedShortOk && typeof replacement !== 'string' && trimmed.endsWith('.')) {
        const withoutDot = dictLookup(trimmed.slice(0, -1));
        if (typeof withoutDot === 'string') {
          replacement = withoutDot.endsWith('。') ? withoutDot : withoutDot + '。';
        }
      }
      if (typeof replacement === 'string') {
        if (RE_HAS_CJK.test(replacement) && RE_PURE_ALPHA.test(raw)) {
          if (
            raw.charCodeAt(0) === 32 &&
            raw.charCodeAt(raw.length - 1) !== 32 &&
            contextEl &&
            typeof contextEl.closest === 'function' &&
            contextEl.closest('[data-testid="model-selector-trigger"]')
          ) {
            return ' ' + replacement;
          }
          return replacement;
        }
        return raw.replace(trimmed, () => replacement);
      }

      if (
        trimmed.indexOf('·') !== -1 &&
        contextEl &&
        typeof contextEl.closest === 'function' &&
        contextEl.closest('[data-testid="model-selector-trigger"]')
      ) {
        const mEffCtx = trimmed.match(/^(Extra\s+High|Minimal|Low|Medium|High|Extra|XHigh|Max)(\s*·\s*.+)$/i);
        if (mEffCtx) {
          const effZh = EFFORT_MAP[mEffCtx[1].replace(/\s+/g, ' ').toLowerCase()];
          if (effZh) return raw.replace(trimmed, () => effZh + mEffCtx[2]);
        }
      }

      // 2. 快速短路：不含任何英文字母直接跳过动态正则
      if (!RE_HAS_ALPHA.test(trimmed)) return null;

      // 3. 首字符 O(1) 分流动态正则匹配
      const c0 = trimmed.charCodeAt(0);
      if (c0 === 60) {
        // 以 '<' 开头（如 '<1% left'）
        if (RE_PCT_LEFT.test(trimmed)) return raw.replace(RE_PCT_LEFT, '$1% 剩余');
      } else if (c0 >= 48 && c0 <= 57) {
        // 以数字 '0'-'9' 开头
        if (RE_PCT_LEFT.test(trimmed)) return raw.replace(RE_PCT_LEFT, '$1% 剩余');
        const mWinComb = trimmed.match(RE_WINDOW_LIMIT_COMBINED);
        if (mWinComb) {
          const u = UNIT_MAP_SHORT[mWinComb[2].toLowerCase()] || mWinComb[2];
          return raw.replace(trimmed, () => mWinComb[1] + ' ' + u + '限额，' + formatCompactDurationZh(mWinComb[3]) + '后重置');
        }
        const mWin = trimmed.match(RE_WINDOW_LIMIT);
        if (mWin) {
          const u = UNIT_MAP_SHORT[mWin[2].toLowerCase()] || mWin[2];
          return raw.replace(trimmed, () => mWin[1] + ' ' + u + '限额');
        }
        const mRel = trimmed.match(RE_REL_TIME);
        if (mRel) {
          const unit = REL_UNIT_MAP[mRel[2].toLowerCase()] || mRel[2];
          return raw.replace(trimmed, () => mRel[1] + ' ' + unit + '前');
        }
        if (RE_UPDATES_COUNT.test(trimmed)) return raw.replace(RE_UPDATES_COUNT, '$1 条进展');
        if (RE_FILES_CHANGED.test(trimmed)) return raw.replace(RE_FILES_CHANGED, '$1 个文件变更');
        if (RE_TOOLS.test(trimmed)) return raw.replace(RE_TOOLS, '$1 个工具');
        if (RE_DEMOTED.test(trimmed)) return raw.replace(RE_DEMOTED, '$1 项已降级');
        if (RE_EXCLUDED.test(trimmed)) return raw.replace(RE_EXCLUDED, '$1 项已排除');
        if (RE_TOOLS_EXCLUDED.test(trimmed)) return raw.replace(RE_TOOLS_EXCLUDED, '$1 个工具已排除');
        if (RE_ACTIVE_CONVS.test(trimmed)) return raw.replace(RE_ACTIVE_CONVS, '$1 个进行中的对话');
        if (RE_ARCHIVED_CONVS.test(trimmed)) return raw.replace(RE_ARCHIVED_CONVS, '$1 个已归档对话');
        if (RE_PINNED_COUNT.test(trimmed)) return raw.replace(RE_PINNED_COUNT, '$1 个已固定标签页');
        if (RE_MODELS_SELECTED.test(trimmed)) return raw.replace(RE_MODELS_SELECTED, '已选择 $1 个模型');
        if (RE_BROWSER_STEPS.test(trimmed)) return raw.replace(RE_BROWSER_STEPS, '$1 个浏览器步骤');
        const mStepPlan = trimmed.match(RE_STEP_PLAN_CHIP);
        if (mStepPlan) {
          return raw.replace(trimmed, () => formatStepPlanChipZh(mStepPlan));
        }
        const mRunBlk = trimmed.match(RE_ITEMS_RUNNING_BLOCKED);
        if (mRunBlk) {
          const kindRaw = (mRunBlk[2] || '').toLowerCase();
          const stateZh = mRunBlk[3].toLowerCase() === 'blocked' ? '受阻' : '运行中';
          const unitZh =
            kindRaw === 'subagents/tasks'
              ? ' 个子 Agent/任务'
              : kindRaw.startsWith('subagent')
                ? ' 个子 Agent '
                : kindRaw.startsWith('task')
                  ? ' 个任务'
                  : ' 项';
          return raw.replace(trimmed, () => mRunBlk[1] + unitZh + stateZh);
        }
        if (RE_SUBAGENTS_COUNT.test(trimmed)) return raw.replace(RE_SUBAGENTS_COUNT, '$1 个子 Agent');
        if (RE_BG_TASKS_COUNT.test(trimmed)) return raw.replace(RE_BG_TASKS_COUNT, '$1 个后台任务');
        if (RE_WAITING_ON_YOU_COUNT.test(trimmed)) return raw.replace(RE_WAITING_ON_YOU_COUNT, '$1 项等待您处理');
        const mMediaAtt = trimmed.match(RE_MEDIA_ATTACHMENTS);
        if (mMediaAtt) {
          const mediaMap = { image: '图片', audio: '音频', video: '视频' };
          const mediaZh = mediaMap[mMediaAtt[2].toLowerCase()] || mMediaAtt[2];
          return raw.replace(trimmed, () => mMediaAtt[1] + ' 个' + mediaZh + '附件');
        }
        if (RE_ATTACHMENTS_COUNT.test(trimmed)) return raw.replace(RE_ATTACHMENTS_COUNT, '$1 个附件');
        if (RE_IMAGES_COUNT.test(trimmed)) return raw.replace(RE_IMAGES_COUNT, '$1 张图片');
        if (RE_COMMENTS_COUNT.test(trimmed)) return raw.replace(RE_COMMENTS_COUNT, '$1 条评论');
        if (RE_SIDE_QUESTIONS_COUNT.test(trimmed)) return raw.replace(RE_SIDE_QUESTIONS_COUNT, '$1 个支线提问');
        if (RE_INSTALLED_COUNT.test(trimmed)) return raw.replace(RE_INSTALLED_COUNT, '已安装 $1 项');
        if (RE_ACCOUNTS_COUNT.test(trimmed)) return raw.replace(RE_ACCOUNTS_COUNT, '$1 个账号');
        if (RE_PROJECTS_COUNT.test(trimmed)) return raw.replace(RE_PROJECTS_COUNT, '$1 个项目');
        if (RE_CALLS_MB.test(trimmed)) return raw.replace(RE_CALLS_MB, '$1 次通话 · $2');
        if (RE_TASKS_DONE.test(trimmed)) return raw.replace(RE_TASKS_DONE, '已完成 $1 / $2 项任务');
        if (RE_POSTS_COUNT.test(trimmed)) return raw.replace(RE_POSTS_COUNT, '$1 条发言');
        if (RE_MEMBERS_COUNT.test(trimmed)) return raw.replace(RE_MEMBERS_COUNT, '$1 名成员');
        if (RE_MCP_FAILED_START.test(trimmed)) return raw.replace(RE_MCP_FAILED_START, '$1 个 MCP 服务器启动失败');
        if (IS_SWARM_PLUGIN_FRAME) {
          if (RE_SWARM_N_OF_M_DONE.test(trimmed)) return raw.replace(RE_SWARM_N_OF_M_DONE, '已完成 $1 / $2');
          if (RE_SWARM_N_WAITING_ON.test(trimmed)) return raw.replace(RE_SWARM_N_WAITING_ON, '$1 项等待 $2');
          if (RE_SWARM_N_STUCK.test(trimmed)) return raw.replace(RE_SWARM_N_STUCK, '$1 项受阻停滞');
          if (RE_SWARM_N_NEEDS_YOU.test(trimmed)) return raw.replace(RE_SWARM_N_NEEDS_YOU, '$1 项需要您处理');
          if (RE_SWARM_N_THREADS_OPEN.test(trimmed)) return raw.replace(RE_SWARM_N_THREADS_OPEN, '$1 个工作流进行中');
          if (RE_SWARM_N_ACTIVE.test(trimmed)) return raw.replace(RE_SWARM_N_ACTIVE, '$1 项活跃');
          if (contextEl && contextEl.closest && contextEl.closest('.o2-progt') && RE_SWARM_NUM_OF_NUM.test(trimmed)) {
            return raw.replace(RE_SWARM_NUM_OF_NUM, '$1 / $2');
          }
        }
        return null;
      }
      if (c0 === 43) {
        // 以 '+' 开头
        if (RE_PLUS_ATTACHMENTS.test(trimmed)) return raw.replace(RE_PLUS_ATTACHMENTS, '+$1 个附件');
        const mPlusMore = trimmed.match(RE_PLUS_MORE);
        if (mPlusMore) {
          return raw.replace(trimmed, () => (mPlusMore[2] ? '+' + mPlusMore[1] + ' 更多（显示全部）' : '+' + mPlusMore[1] + ' 更多'));
        }
        return null;
      }

      const firstUpper = trimmed[0].toUpperCase();
      if (IS_SWARM_PLUGIN_FRAME) {
        if (firstUpper === 'W' && RE_SWARM_WAITING_ON.test(trimmed)) {
          return raw.replace(RE_SWARM_WAITING_ON, '等待 $1');
        }
        if (firstUpper === 'L') {
          const mSeen = trimmed.match(RE_SWARM_LAST_SEEN);
          if (mSeen) {
            const u = UNIT_MAP_SHORT[mSeen[2].toLowerCase()] || mSeen[2];
            return raw.replace(trimmed, () => '上次活跃 ' + mSeen[1] + ' ' + u + '前');
          }
        }
        if (firstUpper === 'N' && RE_SWARM_NOW_FRAC.test(trimmed)) {
          return raw.replace(RE_SWARM_NOW_FRAC, '当前 · $1 / $2');
        }
        if (firstUpper === 'R') {
          const mRead = trimmed.match(RE_SWARM_READ_SEQ);
          if (mRead) {
            const updPart = mRead[2] ? ' · 更新于 ' + (computeTextTranslation(mRead[2].trim(), contextEl) || mRead[2].trim()) : '';
            return raw.replace(trimmed, () => '已读 #' + mRead[1] + updPart);
          }
        }
        if (firstUpper === 'P') {
          const mPaused = trimmed.match(RE_SWARM_PAUSED_REASON);
          if (mPaused) {
            return raw.replace(trimmed, () => '已暂停：' + (mPaused[1].toLowerCase() === 'quota' ? '配额耗尽' : '错误'));
          }
        }
        if (firstUpper === 'O') {
          const mOverDur = trimmed.match(RE_SWARM_OVER_DUR);
          if (mOverDur) {
            return raw.replace(trimmed, () => '历时 ' + formatCompactDurationZh(mOverDur[1]));
          }
          const mOvNotes = trimmed.match(RE_SWARM_OV_NOTES);
          if (mOvNotes) {
            const rRaw = mOvNotes[1] ? mOvNotes[1].trim() : '';
            const rZh = rRaw ? dictLookup(rRaw) || rRaw : '';
            return raw.replace(trimmed, () => '概览 · 来自纪要员笔记' + (rZh ? ' · ' + rZh : ''));
          }
        }
        if (firstUpper === 'C' && RE_SWARM_HIVE_COORD_DONE.test(trimmed)) {
          return raw.replace(RE_SWARM_HIVE_COORD_DONE, '协调器 · 已完成 $1 / $2');
        }
        const mHiveGrp = trimmed.match(RE_SWARM_HIVE_GROUP_TIP);
        if (mHiveGrp) {
          const stZh = dictLookup(mHiveGrp[1]) || mHiveGrp[1];
          return raw.replace(trimmed, () => stZh + ' · ' + mHiveGrp[2] + ' · ' + mHiveGrp[3]);
        }
        if (firstUpper === 'F' && contextEl && contextEl.tagName === 'OPTION' && RE_SWARM_FROM_OPT.test(trimmed)) {
          return raw.replace(RE_SWARM_FROM_OPT, '来自 $1');
        }
        if (firstUpper === 'T' && contextEl && contextEl.tagName === 'OPTION' && RE_SWARM_TO_OPT.test(trimmed)) {
          return raw.replace(RE_SWARM_TO_OPT, '发给 $1');
        }
        if (trimmed.endsWith('(you)') && RE_SWARM_YOU_SUFFIX.test(trimmed)) {
          return raw.replace(RE_SWARM_YOU_SUFFIX, '$1（您）');
        }
      }
      if (c0 === 40) {
        if (RE_PAREN_SUBAGENTS.test(trimmed)) {
          return raw.replace(RE_PAREN_SUBAGENTS, '（$1 个子 Agent）');
        }
      }
      if (
        (raw === ' subagent' || raw === 's') &&
        contextEl &&
        contextEl.closest &&
        contextEl.closest('[data-testid="subagent-node"]')
      ) {
        if (raw === ' subagent') return ' 个子 Agent';
        if (raw === 's') {
          if (textNode && textNode.previousSibling && textNode.previousSibling.nodeType === 3) {
            const prevNode = textNode.previousSibling;
            const prevOrig = (origTextMap.get(prevNode)?.origRaw || prevNode.nodeValue || '').trim();
            const prevCur = (prevNode.nodeValue || '').trim();
            if (/^subagent$/i.test(prevOrig) || /个子 Agent$/.test(prevCur)) return '';
          } else if (/\(\d+\s*(?:subagent|个子 Agent)s?\)/i.test(contextEl.textContent || '')) {
            return '';
          }
        }
      }
      if (firstUpper === 'S') {
        if (RE_SWARM_WORKER_ROLE.test(trimmed)) {
          return raw.replace(RE_SWARM_WORKER_ROLE, (_, name, suffix) =>
            suffix ? '蜂群协作者 (' + name + ') (' + suffix + ')' : '蜂群协作者 (' + name + ')'
          );
        }
        if (RE_SEE_ALL.test(trimmed)) return raw.replace(RE_SEE_ALL, '查看全部 ($1)');
        if (RE_SHOW_BREAKDOWNS.test(trimmed)) return raw.replace(RE_SHOW_BREAKDOWNS, '展开明细 ($1 项)');
        if (RE_SHOW_MORE_SUBAGENTS.test(trimmed)) return raw.replace(RE_SHOW_MORE_SUBAGENTS, '显示另外 $1 个子 Agent');
        if (RE_SHOW_EARLIER_STEPS.test(trimmed)) return raw.replace(RE_SHOW_EARLIER_STEPS, '展开前 $1 个步骤');
        if (RE_SORT_FILTER_ACTIVE.test(trimmed)) return raw.replace(RE_SORT_FILTER_ACTIVE, '排序与筛选对话（已启用 $1 项）');
        if (RE_STILL_THINKING_SEC.test(trimmed)) return raw.replace(RE_STILL_THINKING_SEC, '仍在思考（$1 秒）');
        if (RE_SIDE_QUESTION_TITLE.test(trimmed)) return raw.replace(RE_SIDE_QUESTION_TITLE, (_, q) => '支线提问：' + q);
        if (RE_SEARCH_GOOGLE.test(trimmed)) return raw.replace(RE_SEARCH_GOOGLE, (_, q) => '使用 Google 搜索“' + q + '”');
        if (!isInHeaderOrBreadcrumb(contextEl)) {
          const mSearch = trimmed.match(RE_EPHEMERAL_ACTIVE);
          if (mSearch) {
            const noun = EPHEMERAL_NOUN_MAP[mSearch[2].toLowerCase()];
            const out = noun ? joinZhVerbNoun(EPHEMERAL_VERB_MAP[mSearch[1]], noun) : EPHEMERAL_VERB_MAP[mSearch[1]] + ' ' + mSearch[2];
            return raw.replace(trimmed, () => out);
          }
        }
      } else if (firstUpper === 'P') {
        if (RE_PERM_DELETE.test(trimmed)) {
          return raw.replace(RE_PERM_DELETE, (_, target, cnt) => '永久删除 ' + target + ' 及 ' + cnt + ' 个进行中的对话。');
        }
        const mPermAction = trimmed.match(/^Permission:\s*([a-z0-9_.-]+)$/i);
        if (mPermAction) {
          const actMap = {
            read_file: '读取文件',
            write_file: '写入文件',
            command: '运行命令',
            unsandboxed: '沙盒外运行命令',
            mcp: '调用 MCP 工具',
            read_url: '读取网页',
            execute_url: '操作网页',
            download_url: '下载文件',
            escalate_admin: '管理员提权',
            custom: '自定义操作'
          };
          const actKey = mPermAction[1].toLowerCase();
          return raw.replace(trimmed, () => '权限请求：' + (actMap[actKey] || mPermAction[1]));
        }
      } else if (firstUpper === 'W' || firstUpper === 'M') {
        if (firstUpper === 'M') {
          const mManagedBy = trimmed.match(/^Managed by the\s+(.+?)\s+(plugin|automation)\.?$/i);
          if (mManagedBy) {
            const kindZh = mManagedBy[2].toLowerCase() === 'plugin' ? '插件' : '自动化任务';
            const dot = trimmed.endsWith('.') ? '。' : '';
            return raw.replace(trimmed, () => '由 ' + mManagedBy[1].trim() + ' ' + kindZh + '托管' + dot);
          }
          if (
            trimmed.startsWith('Message ') &&
            contextEl &&
            contextEl.closest &&
            contextEl.closest('[data-testid="subagent-tab-conversation"], [data-side-panel-composer]')
          ) {
            const mMsgSub = trimmed.match(/^Message\s+(.+)$/);
            if (mMsgSub) {
              return raw.replace(trimmed, () => '向 ' + translateSubagentLabel(mMsgSub[1].trim()) + ' 发送消息');
            }
          }
        }
        if (firstUpper === 'W') {
          const mWaitApprove = trimmed.match(
            /^Waiting for approval to\s+(read|write|run \(unsandboxed\)|run|use|download from|grant administrator access for|access)(?::\s*(.+))?$/i
          );
          if (mWaitApprove) {
            const verbMap = {
              read: '读取',
              write: '写入',
              run: '运行',
              'run (unsandboxed)': '在沙盒外运行',
              use: '使用',
              'download from': '从以下来源下载',
              'grant administrator access for': '授予管理员权限',
              access: '访问'
            };
            const vZh = verbMap[mWaitApprove[1].toLowerCase()] || mWaitApprove[1];
            const tail = mWaitApprove[2] ? '：' + mWaitApprove[2].trim() : '';
            return raw.replace(trimmed, () => '等待批准' + vZh + tail);
          }
        }
        const mNamed = trimmed.match(RE_NAMED_LIMIT_RESETS);
        if (mNamed) {
          const pZh = NAMED_PERIOD_MAP[mNamed[1].toLowerCase()] || mNamed[1];
          return raw.replace(trimmed, () => pZh + '限额，' + formatCompactDurationZh(mNamed[2]) + '后重置');
        }
        if (firstUpper === 'W') {
          if (RE_WORKED_FOR_UPDATES.test(trimmed)) {
            return raw.replace(RE_WORKED_FOR_UPDATES, (_, dur, cnt) => '已工作 ' + dur.trim() + ' · ' + cnt + ' 条进展');
          }
          if (RE_WORKED_FOR.test(trimmed)) return raw.replace(RE_WORKED_FOR, '已工作 $1');
          if (RE_WAITING_CMD_SEC.test(trimmed)) {
            return raw.replace(RE_WAITING_CMD_SEC, '正在等待命令完成（最多 $1 秒）');
          }
          const mWel = trimmed.match(RE_HOME_WELCOME_NAME);
          if (mWel) {
            return raw.replace(trimmed, () => '欢迎回来，' + mWel[1].trim() + '。我们从哪里继续？');
          }
          const mWorkLocal = trimmed.match(RE_WORK_LOCALLY_ON);
          if (mWorkLocal) {
            return raw.replace(trimmed, () => '在本地 ' + mWorkLocal[1].trim() + ' 中工作');
          }
          const mWorkFrom = trimmed.match(RE_WORKTREE_FROM);
          if (mWorkFrom) {
            return raw.replace(
              trimmed,
              () =>
                mWorkFrom[2]
                  ? '从 ' + mWorkFrom[1].trim() + ' 创建 Worktree，并复用 ' + mWorkFrom[2].trim()
                  : '从 ' + mWorkFrom[1].trim() + ' 创建 Worktree'
            );
          }
          const mWorkIn = trimmed.match(RE_WORK_IN_TARGET);
          if (mWorkIn) {
            return raw.replace(trimmed, () => '在 ' + mWorkIn[1].trim() + ' 中工作');
          }
        } else if (RE_MARKED_READ.test(trimmed)) {
          return raw.replace(RE_MARKED_READ, '已将 $1 个对话标为已读');
        }
      } else if (firstUpper === 'T') {
        if (
          trimmed.startsWith('Topic:') &&
          contextEl &&
          contextEl.closest &&
          contextEl.closest('[data-testid="side-question-tab-composer"]')
        ) {
          const mTopic = trimmed.match(/^Topic:\s+(.+)$/);
          if (mTopic) {
            return raw.replace(trimmed, () => '主题：' + mTopic[1]);
          }
        }
        const mTodayTime = trimmed.match(RE_TODAY_YESTERDAY_TIME);
        if (mTodayTime) {
          return raw.replace(trimmed, () => '今天 ' + mTodayTime[2]);
        }
        if (RE_THOUGHT_FOR.test(trimmed)) return raw.replace(RE_THOUGHT_FOR, '已思考 $1');
        if (RE_THINKING_FOR.test(trimmed)) return raw.replace(RE_THINKING_FOR, '已思考 $1');
        if (RE_DELETE_RECORDINGS_CONFIRM.test(trimmed)) {
          return raw.replace(
            RE_DELETE_RECORDINGS_CONFIRM,
            '这将从您的设备中删除 $1 条通话录音（$2），此操作无法撤销。'
          );
        }
      } else if (firstUpper === 'E' || firstUpper === 'R' || firstUpper === 'L') {
        if (firstUpper === 'E') {
          const mExitOnly = trimmed.match(RE_EXITED_CODE_ONLY);
          if (mExitOnly) {
            return raw.replace(trimmed, () => '已退出，退出码 ' + mExitOnly[1] + (mExitOnly[2] ? '。' : ''));
          }
        }
        if (firstUpper === 'R') {
          const mReqPerm = trimmed.match(
            /^Requesting permission to\s+(read|write|run \(unsandboxed\)|run|use|download from|grant administrator access for|access)(?:\s+(.+))?$/i
          );
          if (mReqPerm) {
            const reqVerbMap = {
              read: '读取',
              write: '写入',
              run: '运行',
              'run (unsandboxed)': '在沙盒外运行',
              use: '使用',
              'download from': '从以下位置下载：',
              'grant administrator access for': '授予管理员权限：',
              access: '访问'
            };
            const vZh = reqVerbMap[mReqPerm[1].toLowerCase()] || mReqPerm[1];
            const tgt = mReqPerm[2] ? mReqPerm[2].trim() : '';
            const joiner = vZh.endsWith('：') || !tgt ? '' : ' ';
            return raw.replace(trimmed, () => '正在请求权限以' + vZh + joiner + tgt);
          }
          if (RE_RESUME_COMMENT_DRAFTS.test(trimmed)) {
            return raw.replace(RE_RESUME_COMMENT_DRAFTS, '恢复 $1 条评论草稿');
          }
          const mResets = trimmed.match(RE_RESETS_IN);
          if (mResets) {
            return raw.replace(trimmed, () => formatCompactDurationZh(mResets[1]) + '后重置');
          }
          const mRevoke = trimmed.match(RE_REVOKE_COLON);
          if (mRevoke) {
            return raw.replace(trimmed, () => (mRevoke[1] ? '全部撤销：' : '撤销：') + mRevoke[2].trim());
          }
          const mResQuoted = trimmed.match(RE_RESOLVED_QUOTED);
          if (mResQuoted) {
            return raw.replace(trimmed, () => '已标为已处理“' + mResQuoted[1].trim() + '”');
          }
        }
        if (RE_EPHEMERAL_SUMMARY.test(trimmed)) {
          const translatedSummary = trimmed
            .split(/,\s*/)
            .map((part) => translateEphemeralClause(part))
            .join('、');
          return raw.replace(trimmed, () => translatedSummary);
        }
        const inHdr = isInHeaderOrBreadcrumb(contextEl);
        if (!inHdr) {
          const mActive = trimmed.match(RE_EPHEMERAL_ACTIVE);
          if (mActive) {
            const noun = EPHEMERAL_NOUN_MAP[mActive[2].toLowerCase()];
            const out = noun ? joinZhVerbNoun(EPHEMERAL_VERB_MAP[mActive[1]], noun) : EPHEMERAL_VERB_MAP[mActive[1]] + ' ' + mActive[2];
            return raw.replace(trimmed, () => out);
          }
        }
        if (firstUpper === 'R') {
          if (RE_RUNNING_FOR.test(trimmed)) {
            return raw.replace(RE_RUNNING_FOR, '已运行 $1');
          }
          if (!inHdr && RE_RUNNING_CMD.test(trimmed)) {
            return raw.replace(RE_RUNNING_CMD, (_, cmd) => '正在运行 ' + cmd);
          }
        }
      } else if (firstUpper === 'D') {
        const mNamedD = trimmed.match(RE_NAMED_LIMIT_RESETS);
        if (mNamedD) {
          const pZh = NAMED_PERIOD_MAP[mNamedD[1].toLowerCase()] || mNamedD[1];
          return raw.replace(trimmed, () => pZh + '限额，' + formatCompactDurationZh(mNamedD[2]) + '后重置');
        }
        if (RE_DELETED_RECORDINGS.test(trimmed)) {
          return raw.replace(RE_DELETED_RECORDINGS, '已删除 $1 条录音 ($2)');
        }
        const mDismiss = trimmed.match(RE_DISMISS_COLON);
        if (mDismiss) {
          return raw.replace(trimmed, () => (mDismiss[1] ? '已忽略：' : '忽略：') + mDismiss[2].trim());
        }
      } else if (firstUpper === 'U') {
        if (RE_USING_BROWSER_SEC.test(trimmed)) {
          return raw.replace(RE_USING_BROWSER_SEC, '正在操作浏览器 ($1s)');
        }
        if (RE_UP_NEXT_COUNT.test(trimmed)) {
          return raw.replace(RE_UP_NEXT_COUNT, '接下来 · $1');
        }
        const mLocalClone = trimmed.match(RE_USES_LOCAL_CLONE);
        if (mLocalClone) {
          return raw.replace(trimmed, () => '使用本地克隆：' + mLocalClone[1].trim());
        }
        const mUpd = trimmed.match(RE_UPDATED_AT);
        if (mUpd) {
          return raw.replace(trimmed, () => formatUpdatedAtZh(mUpd[1], mUpd[2]));
        }
      } else if (firstUpper === 'V') {
        if (RE_VIEW_SIDE_QUESTIONS.test(trimmed)) {
          return raw.replace(RE_VIEW_SIDE_QUESTIONS, '查看 $1 个支线提问');
        }
        const mVer = trimmed.match(RE_ARIA_VERSION);
        if (mVer) {
          return raw.replace(trimmed, () => '版本 ' + mVer[1].trim());
        }
      } else if (firstUpper === 'Z') {
        if (RE_ZIPPING_FOLDER.test(trimmed)) {
          return raw.replace(RE_ZIPPING_FOLDER, (_, folder) => '正在打包 ' + folder + '…');
        }
      } else if (firstUpper === 'N') {
        if (trimmed === 'New' || trimmed === 'NEW') {
          const btn = contextEl && contextEl.closest && contextEl.closest('button');
          const isActionBtn = !!(
            btn &&
            !btn.hasAttribute('data-model-label') &&
            !(contextEl && contextEl.closest && contextEl.closest('[data-testid*="model-selector"]')) &&
            (btn.textContent || '').replace(/\badd\b|\+/gi, '').trim() === trimmed
          );
          return raw.replace(trimmed, () => (isActionBtn ? '新建' : '新'));
        }
      } else if (firstUpper === 'O') {
        if (RE_ORCHESTRATOR_MODEL.test(trimmed)) {
          return raw.replace(RE_ORCHESTRATOR_MODEL, '编排器 ($1)');
        }
        const mOpenSub = trimmed.match(RE_OPEN_SUBAGENT);
        if (mOpenSub) {
          const innerZh = translateSubagentLabel(mOpenSub[1]);
          return raw.replace(trimmed, () => '打开子 Agent：' + innerZh);
        }
        if (
          contextEl &&
          contextEl.closest &&
          contextEl.closest('[data-testid="subagent-permission-source"]') &&
          /^Open\s+(.+)$/i.test(trimmed)
        ) {
          const inner = trimmed.replace(/^Open\s+/i, '').trim();
          const innerZh = translateSubagentLabel(inner);
          return raw.replace(trimmed, () => '打开 ' + innerZh);
        }
      } else if (firstUpper === 'I') {
        const mInvSub = trimmed.match(RE_INVOKED_SUBAGENT);
        if (mInvSub) {
          const innerZh = translateSubagentLabel(mInvSub[1]);
          return raw.replace(trimmed, () => '已调用子 Agent：' + innerZh);
        }
      } else if (firstUpper === 'B') {
        const mBrTask = trimmed.match(RE_BROWSER_TASK);
        if (mBrTask) {
          return raw.replace(trimmed, () => '浏览器任务：' + mBrTask[1].trim());
        }
      } else if (firstUpper === 'C') {
        if (
          trimmed === 'Comment' &&
          contextEl &&
          contextEl.closest &&
          contextEl.closest(
            'button, [role="button"], [role="menuitem"], .agy-selection-pill, .selection-popup, .inline-pill:not([data-uri^="file:"]):not([data-uri^="vscode-"])'
          )
        ) {
          return raw.replace(trimmed, () => '评论');
        }
        if (
          contextEl &&
          contextEl.closest &&
          contextEl.closest('[data-testid="ssh-machine-switcher-status"]') &&
          RE_CONNECTED_TO_HOST.test(trimmed)
        ) {
          return raw.replace(RE_CONNECTED_TO_HOST, '已连接到 $1');
        }
      } else if (firstUpper === 'Q') {
        if (
          trimmed === 'Quote' &&
          contextEl &&
          contextEl.closest &&
          contextEl.closest(
            'button, [role="button"], [role="menuitem"], .agy-selection-pill, .selection-popup, .inline-pill:not([data-uri^="file:"]):not([data-uri^="vscode-"])'
          )
        ) {
          return raw.replace(trimmed, () => '引用');
        }
      } else if (firstUpper === 'Y') {
        const mYestTime = trimmed.match(RE_TODAY_YESTERDAY_TIME);
        if (mYestTime) {
          return raw.replace(trimmed, () => '昨天 ' + mYestTime[2]);
        }
        const mYourPlan = trimmed.match(RE_YOUR_PLAN);
        if (mYourPlan) {
          return raw.replace(trimmed, () => '当前套餐：' + mYourPlan[1].trim());
        }
        const mUsed = trimmed.match(RE_USED_LIMIT);
        if (mUsed) {
          const degreeMap = { some: '部分', all: '全部', most: '大部分' };
          const typeMap = { weekly: '每周', '5-hour': '5 小时', 'five-hour': '5 小时', daily: '每日' };
          const degree = degreeMap[mUsed[1].toLowerCase()] || mUsed[1];
          const type = typeMap[mUsed[2].toLowerCase()] || mUsed[2];
          const timeStr = mUsed[3]
            .replace(/\.$/, '')
            .replace(/less than a minute/gi, '不到 1 分钟')
            .replace(/(\d+)\s*(?:days?|d)\b/gi, '$1 天')
            .replace(/(\d+)\s*(?:hours?|hrs?|h)\b/gi, '$1 小时')
            .replace(/(\d+)\s*(?:minutes?|mins?|m)\b/gi, '$1 分钟')
            .replace(/(\d+)\s*(?:seconds?|secs?|s)\b/gi, '$1 秒')
            .replace(/,\s*/g, ' ')
            .trim();
          return '您已消耗' + degree + type + '额度，将在 ' + timeStr + ' 后完全重置。';
        }
        const mNotUsed = trimmed.match(RE_NOT_USED_LIMIT);
        if (mNotUsed) {
          const typeMap = { weekly: '每周', '5-hour': '5 小时', 'five-hour': '5 小时', daily: '每日' };
          const type = typeMap[mNotUsed[1].toLowerCase()] || mNotUsed[1];
          return '您尚未消耗任何' + type + '额度。';
        }
        if (RE_QUOTA_RESET_SWITCH.test(trimmed)) {
          return raw.replace(
            RE_QUOTA_RESET_SWITCH,
            (_, m, dt) =>
              '您的 ' +
              (dictLookup(m.trim()) || computeTextTranslation(m.trim(), contextEl) || m.trim()) +
              ' 配额将于 ' +
              dt +
              ' 重置，请切换至其他可用模型以继续。'
          );
        }
        if (RE_QUOTA_REACHED_SWITCH.test(trimmed)) {
          return raw.replace(
            RE_QUOTA_REACHED_SWITCH,
            (_, m) =>
              '您的 ' +
              (dictLookup(m.trim()) || computeTextTranslation(m.trim(), contextEl) || m.trim()) +
              ' 配额已用尽，请切换至其他可用模型以继续。'
          );
        }
        const mNeedCred = trimmed.match(RE_NEED_CREDITS_MODEL);
        if (mNeedCred) {
          const amtPart = mNeedCred[1] ? '至少 ' + mNeedCred[1] + ' 点' : '更多';
          const modName =
            mNeedCred[2].trim() === 'this model'
              ? '该模型'
              : dictLookup(mNeedCred[2].trim()) || computeTextTranslation(mNeedCred[2].trim(), contextEl) || mNeedCred[2].trim();
          let out = '发送消息需要' + amtPart + ' AI 点数。若需立即继续使用 ' + modName + '，请购买更多 AI 点数。';
          if (mNeedCred[3]) out += ' 您套餐的基础配额将于 ' + mNeedCred[3] + ' 刷新。';
          if (/enable AI Credit overages/i.test(trimmed)) out += ' 若需立即继续使用该模型，请开启 AI 点数超额使用。';
          return out;
        }
        if (RE_BASELINE_QUOTA_REFRESH.test(trimmed)) {
          return raw.replace(RE_BASELINE_QUOTA_REFRESH, '您套餐的基础配额将于 $1 刷新。');
        }
      } else if (firstUpper === 'H') {
        const mHey = trimmed.match(RE_HOME_HEY_NAME);
        if (mHey) {
          return raw.replace(trimmed, () => '嗨，' + mHey[1].trim() + '，今天想做点什么？');
        }
      } else if (firstUpper === 'G') {
        const mGood = trimmed.match(RE_HOME_GOOD_SEE_NAME);
        if (mGood) {
          return raw.replace(trimmed, () => '很高兴见到你，' + mGood[1].trim() + '。接下来做什么？');
        }
      } else if (firstUpper === 'A') {
        const mAvailCred = trimmed.match(RE_AVAILABLE_AI_CREDITS);
        if (mAvailCred) {
          return raw.replace(trimmed, () => '可用 AI 点数：' + mAvailCred[1].trim());
        }
        if (trimmed.length <= 230) {
          const mAllowPlug = trimmed.match(RE_ALLOW_PLUGIN_TO);
          if (mAllowPlug) {
            const subjRaw = mAllowPlug[1].trim();
            const permRaw = mAllowPlug[2].trim();
            const permCap = permRaw ? permRaw.charAt(0).toUpperCase() + permRaw.slice(1) : '';
            const permZh =
              dictLookup(permRaw) ||
              dictLookup(permRaw + '.') ||
              (permCap && (dictLookup(permCap) || dictLookup(permCap + '.')));
            const subjZh =
              subjRaw === 'this plugin'
                ? '此插件'
                : subjRaw.replace(/^the\s+/i, '').replace(/\s+plugin$/i, '').trim() + ' 插件';
            if (permZh) {
              const cleanPermZh = permZh.replace(/[。.]+$/, '');
              return raw.replace(trimmed, () => '允许' + (subjZh === '此插件' ? '' : ' ') + subjZh + ' 获取“' + cleanPermZh + '”权限吗？');
            }
            if (permRaw) {
              return raw.replace(trimmed, () => '允许' + (subjZh === '此插件' ? '' : ' ') + subjZh + ' 执行“' + permRaw.replace(/[。.]+$/, '') + '”吗？');
            }
          }
        }
        const mAutoFig = trimmed.match(RE_AUTO_FIG_WORKSPACE);
        if (mAutoFig) {
          return raw.replace(
            trimmed,
            () =>
              '对话开始时自动新建 ' +
              mAutoFig[1] +
              ' 工作区' +
              (mAutoFig[2] ? '，从 ' + mAutoFig[2].trim() + ' 创建 Worktree' : '') +
              (mAutoFig[3] ? '，并复用 ' + mAutoFig[3].trim() : '')
          );
        }
      }

      // 跨首字母动态模型提示与限额规则（长度与特征子串前置门控，防止长文本回溯与普通英语短语误伤）
      if (trimmed.length < 220 && trimmed.includes('offload routine steps')) {
        const mOffload = trimmed.match(RE_MODEL_OFFLOAD_DESC);
        if (mOffload) {
          return raw.replace(
            trimmed,
            () =>
              '可将常规步骤分流至 ' +
              mOffload[2] +
              ' 执行的 ' +
              mOffload[1] +
              ' 编排模型。保持 ' +
              mOffload[3] +
              ' 同等质量，消耗更少 Token。'
          );
        }
      }
      if (trimmed.length < 160 && trimmed.includes('removed from Antigravity')) {
        const mRemoved = trimmed.match(RE_MODEL_REMOVED_ON);
        if (mRemoved) {
          return raw.replace(
            trimmed,
            () => mRemoved[1].trim() + ' 将于 ' + formatEnglishDateZh(mRemoved[2]) + '从 Antigravity 下线。'
          );
        }
      }
      if (trimmed.length < 160 && firstUpper === 'T' && trimmed.includes('precursor to ')) {
        const mPrecursor = trimmed.match(RE_PRECURSOR_MODEL_SPEED);
        if (mPrecursor) {
          return raw.replace(trimmed, () => mPrecursor[1].trim() + ' 的前代高速高效模型');
        }
      }
      if (trimmed.length < 160 && firstUpper === 'U' && trimmed.includes('for better quality with lower quota usage')) {
        const mUseBetter = trimmed.match(RE_USE_MODEL_FOR_BETTER);
        if (mUseBetter) {
          return raw.replace(
            trimmed,
            () => '建议改用 ' + mUseBetter[1].trim() + '，效果更好且配额消耗更低。'
          );
        }
      }
      if (trimmed.length < 200 && trimmed.includes('Leaving on ')) {
        const mLeaving = trimmed.match(/^(.+?)\.\s+Leaving on\s+([A-Za-z]+\s+\d{1,2}(?:,\s*\d{4})?)\.?$/);
        if (mLeaving && !mLeaving[1].includes('Leaving on ')) {
          const headRaw = mLeaving[1].trim();
          const headZh =
            dictLookup(headRaw) ||
            dictLookup(headRaw + '.') ||
            computeTextTranslation(headRaw + '.', contextEl);
          if (headZh) {
            return raw.replace(
              trimmed,
              () => headZh.replace(/[。.]$/, '') + '，将于 ' + formatEnglishDateZh(mLeaving[2]).trim() + '下线。'
            );
          }
        }
      }
      if (trimmed.length < 80 && (firstUpper === 'G' || firstUpper === 'C' || firstUpper === 'O')) {
        const mPeriodLim = trimmed.match(RE_MODEL_PERIOD_LIMIT);
        if (mPeriodLim) {
          const pZh = NAMED_PERIOD_MAP[mPeriodLim[2].toLowerCase()] || mPeriodLim[2];
          return raw.replace(trimmed, () => mPeriodLim[1].trim() + ' ' + pZh + '限额');
        }
        const mModEff = trimmed.match(RE_MODEL_EFFORT_LABEL);
        if (mModEff) {
          if (mModEff[2]) {
            const effZh = EFFORT_MAP[mModEff[2].replace(/\s+/g, ' ').toLowerCase()] || mModEff[2];
            return raw.replace(trimmed, () => mModEff[1].trim() + ' (' + effZh + ')');
          }
          if (
            mModEff[3] &&
            (!contextEl ||
              (contextEl.closest &&
                contextEl.closest(
                  '[data-testid*="model-selector"], [data-testid*="orchestrator"], [role="menu"], [role="listbox"], [role="option"], [role="menuitem"], [role="menuitemradio"], [role="dialog"], button'
                )))
          ) {
            const effZh = EFFORT_MAP[mModEff[3].replace(/\s+/g, ' ').toLowerCase()] || mModEff[3];
            return raw.replace(trimmed, () => mModEff[1].trim() + ' · ' + effZh);
          }
        }
      }
      if (trimmed.length < 240 && trimmed.includes('Exited with code')) {
        const mSumExit = trimmed.match(RE_SUMMARY_EXITED_CODE);
        if (mSumExit) {
          return raw.replace(trimmed, () => mSumExit[1].trim() + ' · 退出码 ' + mSumExit[2]);
        }
      }
      if (trimmed.length <= 160 && trimmed.endsWith('\u2014 restore split view')) {
        const prefixRaw = trimmed.slice(0, -'\u2014 restore split view'.length).trim();
        if (prefixRaw) {
          const prefixZh = dictLookup(prefixRaw) || computeTextTranslation(prefixRaw, contextEl) || prefixRaw;
          return raw.replace(trimmed, () => prefixZh + ' — 恢复分屏视图');
        }
      }
      if (trimmed.length <= 140 && trimmed.startsWith('No settings match ')) {
        const mNoSet = trimmed.match(/^No settings match\s+[\u201c"]([^\r\n\u201d"]{1,100})[\u201d"]$/i);
        if (mNoSet) {
          return raw.replace(trimmed, () => '未找到匹配“' + mNoSet[1] + '”的设置项');
        }
      }
      if (trimmed.length < 48 && firstUpper === 'H') {
        const mHideNonAdmin = trimmed.match(/^Hide non-admin\s*\((\d+)\)$/i);
        if (mHideNonAdmin) {
          return raw.replace(trimmed, () => '隐藏非管理员项 (' + mHideNonAdmin[1] + ')');
        }
      }
      if (
        raw.startsWith(' ') &&
        trimmed.length <= 12 &&
        contextEl &&
        contextEl.closest &&
        contextEl.closest('[data-testid="aux-pane-floating-composer-comment-badge"], [data-testid="aux-pane-floating-composer-attachment-badge"]')
      ) {
        if (trimmed === 'Comment' || trimmed === 'Comments') {
          return raw.replace(trimmed, '条评论');
        }
        if (trimmed === 'Attached') {
          return raw.replace(trimmed, '个附件');
        }
      }

      if (trimmed.length < 64) {
        if (RE_KEY_QUEUES_AFTER.test(trimmed)) {
          return raw.replace(RE_KEY_QUEUES_AFTER, '$1 当前轮次结束后排队发送');
        }
        if (RE_KEY_SENDS_IMMEDIATELY.test(trimmed)) {
          return raw.replace(RE_KEY_SENDS_IMMEDIATELY, '$1 立即发送');
        }
        if (RE_KEY_EMPTY_NEXT_QUEUE.test(trimmed)) {
          return raw.replace(RE_KEY_EMPTY_NEXT_QUEUE, '$1 输入为空时发送队列下一条');
        }
      }

      return null;
    }

    function translateTextNode(node) {
      const currentVal = node.nodeValue;
      if (!currentVal) return;

      const activeVer = typeof getActiveI18nRenderVer === 'function' ? getActiveI18nRenderVer() : PATCH_VERSION;
      const rec = origTextMap.get(node);
      if (rec && rec.lastVal === currentVal && rec.ver === activeVer) {
        return;
      }
      const origRaw = rec && rec.lastVal === currentVal ? rec.origRaw : currentVal;

      const nextVal = computeTextTranslation(origRaw, node.parentElement, node);
      const parentEl = node.parentElement;
      const isOrchTranslated = Boolean(
        nextVal !== null && /^Orchestrator(?:\s*\([^)]+\))?$/i.test(origRaw.trim())
      );
      if (nextVal !== null) {
        origTextMap.set(node, { origRaw, lastVal: nextVal, ver: activeVer });
        if (node.nodeValue !== nextVal) {
          node.nodeValue = nextVal;
        }
      } else if (rec && rec.lastVal === currentVal) {
        node.nodeValue = origRaw;
        origTextMap.delete(node);
      }
      if (parentEl && parentEl.setAttribute && parentEl.removeAttribute) {
        if (isOrchTranslated) {
          const trimmedNext = nextVal.trim();
          const changedMark =
            parentEl.getAttribute('data-ag-model-key') !== 'orchestrator' ||
            parentEl.getAttribute('data-ag-model-key-val') !== trimmedNext;
          parentEl.setAttribute('data-ag-model-key', 'orchestrator');
          parentEl.setAttribute('data-ag-model-key-val', trimmedNext);
          if (changedMark && typeof window.__ag_sync_orchestrator_icons === 'function') {
            try {
              window.__ag_sync_orchestrator_icons();
            } catch (e) {}
          }
        } else if (parentEl.hasAttribute && parentEl.hasAttribute('data-ag-model-key')) {
          parentEl.removeAttribute('data-ag-model-key');
          parentEl.removeAttribute('data-ag-model-key-val');
        }
      }
    }

    function translateSingleAttr(el, attrName, origDataAttr, customResolver) {
      const verProp = '__ag_attr_ver_' + attrName;
      const lastDataAttr = origDataAttr + '-last';
      const cur = el.getAttribute(attrName);
      if (!cur) {
        if (el.hasAttribute(origDataAttr)) el.removeAttribute(origDataAttr);
        if (el.hasAttribute(lastDataAttr)) el.removeAttribute(lastDataAttr);
        delete el[verProp];
        return;
      }
      const activeAttrVer = typeof getActiveI18nRenderVer === 'function' ? getActiveI18nRenderVer() : PATCH_VERSION;
      const savedOrig = el.getAttribute(origDataAttr);
      const savedLast = el.getAttribute(lastDataAttr);
      if (savedOrig !== null && savedLast === cur && el[verProp] === activeAttrVer) {
        return;
      }
      const origVal = savedOrig !== null && savedLast === cur ? savedOrig : cur;
      const trimmed = origVal.trim();
      const shouldSkipAttr = attrName === 'aria-label' && SKIP_ARIA_LABEL_VALUES.has(trimmed);
      const nextVal = shouldSkipAttr
        ? null
        : customResolver
        ? customResolver(trimmed, el)
        : isMenuScopedShortWordAllowed(trimmed, el) && typeof dictLookup(trimmed) === 'string'
        ? dictLookup(trimmed)
        : null;
      if (typeof nextVal === 'string') {
        if (savedOrig !== origVal) el.setAttribute(origDataAttr, origVal);
        if (savedLast !== nextVal) el.setAttribute(lastDataAttr, nextVal);
        el[verProp] = activeAttrVer;
        if (cur !== nextVal) {
          el.setAttribute(attrName, nextVal);
        }
      } else {
        if (savedOrig !== null && savedLast === cur) {
          el.setAttribute(attrName, savedOrig);
        }
        if (savedOrig !== null) el.removeAttribute(origDataAttr);
        if (savedLast !== null) el.removeAttribute(lastDataAttr);
        el[verProp] = PATCH_VERSION;
      }
    }

    function resolveAttrTranslation(atrim, el) {
      const directHit = isMenuScopedShortWordAllowed(atrim, el) ? dictLookup(atrim) : undefined;
      if (typeof directHit === 'string') return directHit;
      if (atrim.length < 160 && /^More options for\s+/i.test(atrim)) {
        const mMoreFor = atrim.match(/^More options for\s+(.+)$/i);
        if (mMoreFor) {
          const itemRaw = mMoreFor[1].trim();
          const itemZh = dictLookup(itemRaw) || itemRaw;
          return itemZh + ' 的更多选项';
        }
      }
      if (atrim.length < 160 && /^Open Subagent:\s*/i.test(atrim)) {
        const mOpenSubAttr = atrim.match(/^Open Subagent:\s*(.+)$/i);
        if (mOpenSubAttr) {
          return '打开子 Agent：' + translateSubagentLabel(mOpenSubAttr[1].trim());
        }
      }
      if (
        atrim.length < 160 &&
        atrim.startsWith('Message ') &&
        el &&
        el.closest &&
        el.closest('[data-testid="subagent-tab-conversation"], [data-side-panel-composer]')
      ) {
        const mMsgAttr = atrim.match(/^Message\s+(.+)$/);
        if (mMsgAttr) {
          return '向 ' + translateSubagentLabel(mMsgAttr[1].trim()) + ' 发送消息';
        }
      }
      if (atrim.length < 160 && /\u2014\s*restore split view$/i.test(atrim)) {
        const mRestoreSplit = atrim.match(/^(.+?)\s*\u2014\s*restore split view$/i);
        if (mRestoreSplit) {
          const lblRaw = mRestoreSplit[1].trim();
          const lblZh = dictLookup(lblRaw) || computeTextTranslation(lblRaw, el) || lblRaw;
          return lblZh + ' — 恢复分屏视图';
        }
      }
      if (atrim.startsWith('Context window ')) {
        const mCtxCompact = atrim.match(/^Context window about (\d+)% full, compacted since the last response$/i);
        if (mCtxCompact) return '上下文窗口已用约 ' + mCtxCompact[1] + '%（自上次回复后已压缩）';
        const mCtxFull = atrim.match(/^Context window (\d+)% full$/i);
        if (mCtxFull) return '上下文窗口已用 ' + mCtxFull[1] + '%';
      }
      if (atrim.endsWith('of the context window used')) {
        const mCtxBar = atrim.match(/^(\d+)% of the context window used$/i);
        if (mCtxBar) return '上下文窗口已使用 ' + mCtxBar[1] + '%';
      }
      const mModel = atrim.match(RE_ARIA_MODEL);
      if (mModel) {
        let mName = mModel[1].trim();
        if (mName === 'Select model' || mName === 'Select Model') return '模型，当前：选择模型';
        let noteZh = '';
        const mNoteSplit = mName.match(
          /^(.+?)(?:\.\s+(Applies to\b.*)$|,\s+(Model cannot be changed\b.*)$)/i
        );
        if (mNoteSplit) {
          mName = mNoteSplit[1].trim();
          const rawTailNote = (mNoteSplit[2] || mNoteSplit[3] || '').trim().replace(/\.$/, '');
          if (rawTailNote) {
            noteZh = dictLookup(rawTailNote) || computeTextTranslation(rawTailNote, el) || rawTailNote;
          }
        }
        const directModelZh = dictLookup(mName) || computeTextTranslation(mName, el);
        if (directModelZh) {
          mName = directModelZh;
        } else {
          const mEff = mName.match(RE_EFFORT_SUFFIX);
          if (mEff) {
            const effRaw = mEff[2] || mEff[3];
            const effZh = EFFORT_MAP[effRaw.replace(/\s+/g, ' ').toLowerCase()] || effRaw;
            const baseRaw = mEff[1].trim();
            const baseZh = dictLookup(baseRaw) || computeTextTranslation(baseRaw, el) || baseRaw;
            const ctxTail = mEff[4] ? ' · ' + mEff[4].trim() : '';
            mName = baseZh + (mEff[2] ? ' (' + effZh + ')' : ' · ' + effZh) + ctxTail;
          }
        }
        return '模型，当前：' + mName + (noteZh ? '（' + noteZh + '）' : '');
      }
      const lookupPerm = (s) =>
        dictLookup(s) || dictLookup(s.charAt(0).toUpperCase() + s.slice(1)) || s;
      const mPermSel = atrim.match(RE_ARIA_PERM_SEL);
      if (mPermSel) {
        const pMode = mPermSel[1].trim();
        return '权限模式，当前：' + lookupPerm(pMode);
      }
      const mPermFixed = atrim.match(RE_ARIA_PERM_FIXED);
      if (mPermFixed) {
        const pMode = mPermFixed[1].trim();
        const rawNote = (mPermFixed[2] || mPermFixed[3] || '').trim();
        if (!rawNote) {
          return '权限模式：' + lookupPerm(pMode);
        }
        const mappedNote =
          rawNote.toLowerCase() === 'cannot be changed mid-conversation'
            ? '对话中途无法更改'
            : dictLookup(rawNote) || computeTextTranslation(rawNote, el) || rawNote;
        return '权限模式：' + lookupPerm(pMode) + '（' + mappedNote + '）';
      }
      const mGoTurn = atrim.match(RE_ARIA_GOTO_TURN);
      if (mGoTurn) {
        return '跳转至第 ' + mGoTurn[1] + ' / ' + mGoTurn[2] + ' 轮对话';
      }
      const mTurn = atrim.match(RE_ARIA_TURN);
      if (mTurn) {
        if (mTurn[3] && mTurn[4]) {
          return '第 ' + mTurn[3] + ' / ' + mTurn[4] + ' 轮对话';
        }
        const roleZh = mTurn[2].toLowerCase() === 'user' ? '用户' : 'Agent';
        return '第 ' + mTurn[1] + ' 轮对话（' + roleZh + '）';
      }
      const mOlder = atrim.match(RE_ARIA_LOAD_OLDER);
      if (mOlder) {
        if (mOlder[3] && mOlder[4]) {
          return (/^no/i.test(mOlder[2]) ? '没有更早的消息' : '加载更早的消息') + '（当前显示 ' + mOlder[3] + ' / ' + mOlder[4] + '）';
        }
        return '加载更早的 ' + mOlder[1] + ' 轮对话';
      }
      const mBranch = atrim.match(RE_ARIA_BRANCH);
      if (mBranch) {
        const bName = mBranch[1].trim();
        return '分支，当前：' + (bName === 'Select branch' ? '选择分支' : bName);
      }
      const mProj = atrim.match(RE_ARIA_PROJECT);
      if (mProj) {
        const pName = mProj[1].trim();
        return '选择项目，当前：' + (pName === 'No project' || pName === 'No Project' ? '未关联项目' : pName);
      }
      const mBcEnt = atrim.match(RE_ARIA_BREADCRUMB_ENTITY);
      if (mBcEnt) {
        const prefixZh = /^project$/i.test(mBcEnt[1]) ? '项目：' : '对话：';
        return prefixZh + mBcEnt[2].trim();
      }
      const mStepPlanAttr = atrim.match(RE_STEP_PLAN_CHIP);
      if (mStepPlanAttr) {
        return formatStepPlanChipZh(mStepPlanAttr);
      }
      if (atrim === 'Send' && el && el.tagName === 'BUTTON') {
        return '发送';
      }
      const mLoc = atrim.match(RE_ARIA_LOCATION);
      if (mLoc) {
        const locName = mLoc[1].trim();
        const mappedLoc =
          locName === 'This Computer' ? '本机' : locName === 'Remote' ? '远程' : dictLookup(locName) || locName;
        return 'Agent 运行位置，当前：' + mappedLoc;
      }
      const mVer = atrim.match(RE_ARIA_VERSION);
      if (mVer) {
        return '版本 ' + mVer[1].trim();
      }
      const mExtLink = atrim.match(RE_OPENS_EXT_LINK);
      if (mExtLink) {
        return '打开外部链接：' + mExtLink[1].trim();
      }
      const mOpenConv = atrim.match(RE_OPEN_CONV_ID);
      if (mOpenConv) {
        return '打开对话 ' + mOpenConv[1];
      }
      const mOpenPlugin = atrim.match(RE_OPEN_PLUGIN_NAME);
      if (mOpenPlugin) {
        return '打开 ' + mOpenPlugin[1].trim() + ' 插件';
      }
      if (el && el.getAttribute && el.getAttribute('data-testid') === 'plugin-theme-apply') {
        const mPlugTheme = atrim.match(RE_ARIA_PLUGIN_THEME_APPLY);
        if (mPlugTheme) {
          return (/^Applied/i.test(mPlugTheme[1]) ? '已应用主题：' : '应用主题：') + mPlugTheme[2].trim();
        }
      }
      const mOpenSubAttr = atrim.match(RE_OPEN_SUBAGENT);
      if (mOpenSubAttr) {
        const innerZh = translateSubagentLabel(mOpenSubAttr[1]);
        return '打开子 Agent：' + innerZh;
      }
      const mPaneHdr = atrim.match(RE_ARIA_PANE_HEADER);
      if (
        mPaneHdr &&
        el &&
        el.closest &&
        el.closest('[data-testid*="pane"], [role="region"], header')
      ) {
        const baseZh = dictLookup(mPaneHdr[1].trim());
        if (typeof baseZh === 'string') {
          return baseZh + (/[A-Za-z0-9]$/.test(baseZh) ? ' 标题栏' : '标题栏');
        }
      }
      const mEditSq = atrim.match(RE_EDIT_SIDE_Q_TITLE);
      if (mEditSq) {
        return '编辑支线提问标题：' + mEditSq[1].trim();
      }
      if (IS_SWARM_PLUGIN_FRAME) {
        const mLiveTip = atrim.match(RE_SWARM_LIVE_TIP);
        if (mLiveTip) {
          return (mLiveTip[1] === 'Thinking' ? '思考中：' : '最新动作：') + mLiveTip[2];
        }
        const mRunsOn = atrim.match(RE_SWARM_RUNS_ON);
        if (mRunsOn) {
          return '运行于 ' + mRunsOn[1].trim();
        }
        const mNarRead = atrim.match(RE_SWARM_NARRATOR_READ);
        if (mNarRead) {
          return '纪要员已读至 #' + mNarRead[1] + ' / 共 ' + mNarRead[2] + ' 条';
        }
        const mPostsSince = atrim.match(RE_SWARM_POSTS_SINCE_UPD);
        if (mPostsSince) {
          return '视图更新后新增 ' + mPostsSince[1] + ' 条发言';
        }
        const mNarFail = atrim.match(RE_SWARM_NARRATOR_FAILED_TIP);
        if (mNarFail) {
          return '纪要员上一步失败：' + mNarFail[1].trim();
        }
        const mPostedCh = atrim.match(RE_SWARM_POSTED_IN_CH);
        if (mPostedCh) {
          return '发布于 #' + mPostedCh[1] + '；点击仅看 #' + mPostedCh[1];
        }
        const mGotoSeq = atrim.match(RE_SWARM_GOTO_SEQ);
        if (mGotoSeq) {
          return '跳至 #' + mGotoSeq[1] + (mGotoSeq[2] ? '（' + mGotoSeq[2].trim() + '）' : '');
        }
        const mHiveAgent = atrim.match(RE_SWARM_HIVE_AGENT_TIP);
        if (mHiveAgent) {
          const stZh = dictLookup(mHiveAgent[3]) || mHiveAgent[3];
          return mHiveAgent[1] + (mHiveAgent[2] ? ' · 任务 · ' : ' · ') + stZh;
        }
        const mMsgAria = atrim.match(RE_SWARM_MSG_ARIA);
        if (mMsgAria) {
          return mMsgAria[1] + ' 发给 ' + mMsgAria[2] + '，' + mMsgAria[3];
        }
        const mChipTip = atrim.match(RE_SWARM_CHIP_TIP);
        if (mChipTip) {
          const line1 = mChipTip[1]
            .split(' · ')
            .map((seg) => {
              const t = seg.trim();
              if (RE_SWARM_YOU_SUFFIX.test(t)) return t.replace(RE_SWARM_YOU_SUFFIX, '$1（您）');
              if (RE_POSTS_COUNT.test(t)) return t.replace(RE_POSTS_COUNT, '$1 条发言');
              return SWARM_FRAME_ONLY_DICT[t] || t;
            })
            .join(' · ');
          const line2 = SWARM_FRAME_ONLY_DICT[mChipTip[2]] || mChipTip[2];
          return line1 + '\n' + line2;
        }
        if (el && el.classList && el.classList.contains('o2-tprog')) {
          const mTpDone = atrim.match(RE_SWARM_TPROG_DONE);
          if (mTpDone) {
            return '已完成 ' + mTpDone[1].trim();
          }
        }
      }
      if (
        atrim === 'File' &&
        (IS_SWARM_PLUGIN_FRAME || (el && el.classList && el.classList.contains('segmented')))
      ) {
        return '文件';
      }
      if (
        el &&
        el.getAttribute &&
        el.getAttribute('data-testid') === 'running-row-stop' &&
        /^Stop\s+(.+)$/i.test(atrim)
      ) {
        return '停止 ' + atrim.replace(/^Stop\s+/i, '');
      }
      return computeTextTranslation(atrim, el);
    }

    function translateElementAttrs(el) {
      if (!el || el.nodeType !== 1) return;
      translateSingleAttr(el, 'title', 'data-ag-orig-title', resolveAttrTranslation);
      translateSingleAttr(el, 'placeholder', 'data-ag-orig-placeholder', resolveAttrTranslation);
      translateSingleAttr(el, 'aria-label', 'data-ag-orig-aria-label', resolveAttrTranslation);
    }

    function translateMarkdownChromeSubtree(container) {
      if (!container || container.nodeType !== 1) return;
      if (isMarkdownChromeAttrTarget(container)) {
        translateElementAttrs(container);
      }
      if (!container.querySelectorAll) return;
      const els = container.querySelectorAll(MARKDOWN_UI_ATTR_SELECTOR);
      for (let i = 0; i < els.length; i++) {
        const el = els[i];
        if (!el.closest('pre, code, .monaco-editor, .monaco-diff-editor, .view-lines, .xterm, .code-line .line-content, .code-line .token')) {
          translateElementAttrs(el);
        }
      }
    }

    const walkerFilter = {
      acceptNode(node) {
        if (node.nodeType === 1) {
          if (isPdfSubtree(node)) return NodeFilter.FILTER_REJECT;
          if (
            node.tagName === 'BUTTON' &&
            node.hasAttribute &&
            node.hasAttribute('data-testid') &&
            isUserSettingsWorkspaceNav(node)
          ) {
            return NodeFilter.FILTER_REJECT;
          }
          if (node.matches && node.matches(EXCLUDE_SELECTOR)) {
            if (node.isConnected && node.matches(TEXT_IMMUTABLE_EXCLUDE_SELECTOR)) {
              immutableTextExclCache.set(node, true);
            }
            if (node.matches('[data-markdown-root]')) {
              translateMarkdownChromeSubtree(node);
              return NodeFilter.FILTER_REJECT;
            }
            if (
              isFormAttrTarget(node) &&
              canTranslateElementAttrs(node) &&
              (node.hasAttribute('title') || node.hasAttribute('aria-label') || node.hasAttribute('placeholder'))
            ) {
              translateElementAttrs(node);
            }
            return NodeFilter.FILTER_REJECT;
          }
          if (
            node.hasAttribute &&
            (node.hasAttribute('title') || node.hasAttribute('aria-label') || node.hasAttribute('placeholder'))
          ) {
            translateElementAttrs(node);
          }
          return NodeFilter.FILTER_SKIP;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    };

    function scanAndTranslate(root = document.body) {
      if (!root) return;
      if (root.nodeType === 3) {
        if (root.parentElement && !isExcludedElement(root.parentElement)) {
          translateTextNode(root);
        }
        return;
      }
      if (root.nodeType !== 1) return;
      if (isExcludedElement(root)) {
        if (root.closest && root.closest('[data-markdown-root]')) {
          translateMarkdownChromeSubtree(root);
          return;
        }
        if (
          isFormAttrTarget(root) &&
          canTranslateElementAttrs(root) &&
          (root.hasAttribute('title') || root.hasAttribute('aria-label') || root.hasAttribute('placeholder'))
        ) {
          translateElementAttrs(root);
        }
        return;
      }

      if (
        root.hasAttribute &&
        (root.hasAttribute('title') || root.hasAttribute('aria-label') || root.hasAttribute('placeholder'))
      ) {
        translateElementAttrs(root);
      }

      const walker = document.createTreeWalker(
        root,
        NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
        walkerFilter
      );
      while (walker.nextNode()) {
        translateTextNode(walker.currentNode);
      }
    }

    scanBodyFn = scanAndTranslate;

    const dirtyRoots = new Set();
    let pending = false;
    let fallbackTimer = null;
    let flushRafId = null;

    function flushTranslations() {
      pending = false;
      flushRafId = null;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (isUiEnglish()) {
        dirtyRoots.clear();
        return;
      }
      if (dirtyRoots.size === 0) return;

      // Filter disconnected & PDF preview nodes BEFORE > 1500 full-body scan fallback (Issue #84)
      const roots = [];
      for (const r of dirtyRoots) {
        if (!r || !r.isConnected) continue;
        const probeEl = r.nodeType === 3 ? r.parentElement : r;
        if (probeEl && isPdfSubtree(probeEl)) continue;
        roots.push(r);
      }
      dirtyRoots.clear();
      if (roots.length === 0) return;

      if (roots.length > 1500) {
        try {
          scanAndTranslate(document.body);
        } catch (e) {}
        return;
      }

      const rootSet = new Set(roots);

      const topRoots = [];
      for (let i = 0; i < roots.length; i++) {
        const r = roots[i];
        let covered = false;
        for (let p = r.parentNode; p; p = p.parentNode) {
          if (rootSet.has(p)) {
            covered = true;
            break;
          }
        }
        if (!covered) {
          topRoots.push(r);
        }
      }

      if (topRoots.length > 120) {
        try {
          scanAndTranslate(document.body);
        } catch (e) {}
        return;
      }

      for (let i = 0; i < topRoots.length; i++) {
        try {
          scanAndTranslate(topRoots[i]);
        } catch (e) {}
      }
    }

    let swarmMicrotaskBurst = 0;
    let swarmMicrotaskResetQueued = false;
    function scheduleFlush() {
      if (pending || isUiEnglish()) return;
      pending = true;
      if (IS_SWARM_PLUGIN_FRAME && typeof queueMicrotask === 'function' && swarmMicrotaskBurst < 4) {
        swarmMicrotaskBurst += 1;
        if (!swarmMicrotaskResetQueued) {
          swarmMicrotaskResetQueued = true;
          setTimeout(() => {
            swarmMicrotaskBurst = 0;
            swarmMicrotaskResetQueued = false;
          }, 50);
        }
        queueMicrotask(flushTranslations);
        return;
      }
      flushRafId = requestAnimationFrame(flushTranslations);
      fallbackTimer = setTimeout(flushTranslations, 80);
    }

    // Swarm 侧车 1.5s 轮询防乒乓闪烁护盾（P1-1）：对宿主反复 !== 比对或无条件重写的固定节点挂载可卸载实例级代理
    const swarmShieldCleanups = [];
    const swarmShieldRefreshers = [];
    function cleanupSwarmDomShields(restoreRaw = false) {
      while (swarmShieldCleanups.length > 0) {
        const fn = swarmShieldCleanups.pop();
        try {
          fn(restoreRaw);
        } catch (e) {}
      }
      swarmShieldRefreshers.length = 0;
    }
    function installSwarmDomShields() {
      if (!IS_SWARM_PLUGIN_FRAME || !document.body) return;
      if (typeof window.__ag_cleanup_swarm_dom_shields === 'function') {
        try {
          window.__ag_cleanup_swarm_dom_shields(false);
        } catch (e) {}
      }
      window.__ag_cleanup_swarm_dom_shields = cleanupSwarmDomShields;

      const htmlDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
      const textDesc = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent');
      const titleDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'title');

      if (htmlDesc && typeof htmlDesc.get === 'function' && typeof htmlDesc.set === 'function') {
        const htmlIds = ['ov-notice', 'ov-status', 'ov-system', 'ov-ack', 'channel-tabs', 'f-channel'];
        for (let i = 0; i < htmlIds.length; i++) {
          const el = document.getElementById(htmlIds[i]);
          if (!el) continue;
          const isSelectEl = el.tagName === 'SELECT';
          const st = { hasRaw: false, lastRaw: '', lastTranslated: '' };
          const initialOrig = el.getAttribute('data-ag-swarm-raw-html');
          const curHtml = htmlDesc.get.call(el);
          if (initialOrig !== null) {
            st.hasRaw = true;
            st.lastRaw = initialOrig;
          } else if (curHtml) {
            st.hasRaw = true;
            st.lastRaw = curHtml;
            el.setAttribute('data-ag-swarm-raw-html', curHtml);
          }
          Object.defineProperty(el, 'innerHTML', {
            configurable: true,
            get() {
              const nowHtml = htmlDesc.get.call(el);
              if (!isUiEnglish() && st.hasRaw && nowHtml === st.lastTranslated) {
                return st.lastRaw;
              }
              return nowHtml;
            },
            set(v) {
              const raw = String(v ?? '');
              if (!isUiEnglish() && st.hasRaw && raw === st.lastRaw && htmlDesc.get.call(el) === st.lastTranslated) {
                return;
              }
              const prevSelectVal = isSelectEl ? el.value : null;
              htmlDesc.set.call(el, raw);
              el.setAttribute('data-ag-swarm-raw-html', raw);
              if (!isUiEnglish() && raw) {
                try {
                  scanAndTranslate(el);
                } catch (e) {}
              }
              if (prevSelectVal !== null && el.value !== prevSelectVal) {
                try {
                  el.value = prevSelectVal;
                } catch (e) {}
              }
              st.lastRaw = raw;
              st.lastTranslated = htmlDesc.get.call(el);
              st.hasRaw = true;
            }
          });
          swarmShieldRefreshers.push(() => {
            if (!st.hasRaw) return;
            const prevSelectVal = isSelectEl ? el.value : null;
            htmlDesc.set.call(el, st.lastRaw);
            if (!isUiEnglish() && st.lastRaw) {
              try {
                scanAndTranslate(el);
              } catch (e) {}
            }
            if (prevSelectVal !== null && el.value !== prevSelectVal) {
              try {
                el.value = prevSelectVal;
              } catch (e) {}
            }
            st.lastTranslated = htmlDesc.get.call(el);
          });
          swarmShieldCleanups.push((restoreRaw) => {
            const prevSelectVal = isSelectEl ? el.value : null;
            try {
              delete el.innerHTML;
            } catch (e) {}
            if (restoreRaw && st.hasRaw) {
              htmlDesc.set.call(el, st.lastRaw);
              el.removeAttribute('data-ag-swarm-raw-html');
              if (prevSelectVal !== null && el.value !== prevSelectVal) {
                try {
                  el.value = prevSelectVal;
                } catch (e) {}
              }
            }
          });
        }
      }

      if (textDesc && typeof textDesc.get === 'function' && typeof textDesc.set === 'function') {
        const textTargets = [
          document.getElementById('live-label'),
          document.getElementById('ov-mode'),
          document.querySelector('#tab-overview .ov-label-text')
        ];
        for (let i = 0; i < textTargets.length; i++) {
          const el = textTargets[i];
          if (!el) continue;
          const st = { hasRaw: false, lastRaw: '', lastTranslated: '' };
          const savedRaw = el.getAttribute('data-ag-swarm-raw-text');
          const curTxt = textDesc.get.call(el) || '';
          if (savedRaw !== null) {
            st.hasRaw = true;
            st.lastRaw = savedRaw;
          } else if (curTxt) {
            const firstChild = el.firstChild;
            const origRec = firstChild && firstChild.nodeType === 3 ? origTextMap.get(firstChild) : null;
            st.hasRaw = true;
            st.lastRaw = origRec ? origRec.origRaw : curTxt;
            el.setAttribute('data-ag-swarm-raw-text', st.lastRaw);
          }
          Object.defineProperty(el, 'textContent', {
            configurable: true,
            get() {
              const nowTxt = textDesc.get.call(el);
              if (!isUiEnglish() && st.hasRaw && nowTxt === st.lastTranslated) {
                return st.lastRaw;
              }
              return nowTxt;
            },
            set(v) {
              const raw = String(v ?? '');
              if (!isUiEnglish() && st.hasRaw && raw === st.lastRaw && textDesc.get.call(el) === st.lastTranslated) {
                return;
              }
              const zh = !isUiEnglish() && raw ? computeTextTranslation(raw, el) || raw : raw;
              st.lastRaw = raw;
              st.lastTranslated = zh;
              st.hasRaw = true;
              el.setAttribute('data-ag-swarm-raw-text', raw);
              if (textDesc.get.call(el) !== zh) {
                textDesc.set.call(el, zh);
              }
            }
          });
          swarmShieldRefreshers.push(() => {
            if (!st.hasRaw) return;
            const zh = !isUiEnglish() && st.lastRaw ? computeTextTranslation(st.lastRaw, el) || st.lastRaw : st.lastRaw;
            st.lastTranslated = zh;
            if (textDesc.get.call(el) !== zh) textDesc.set.call(el, zh);
          });
          swarmShieldCleanups.push((restoreRaw) => {
            try {
              delete el.textContent;
            } catch (e) {}
            if (restoreRaw && st.hasRaw) {
              textDesc.set.call(el, st.lastRaw);
              el.removeAttribute('data-ag-swarm-raw-text');
            }
          });
        }

        const titleEl = document.getElementById('swarm-title');
        if (titleEl) {
          const st = { hasRaw: false, lastRaw: '', lastTranslated: '' };
          const savedRaw = titleEl.getAttribute('data-ag-swarm-raw-text');
          const curTxt = textDesc.get.call(titleEl) || '';
          st.hasRaw = true;
          st.lastRaw = savedRaw !== null ? savedRaw : curTxt === '未命名蜂群' ? 'Untitled swarm' : curTxt;
          titleEl.setAttribute('data-ag-swarm-raw-text', st.lastRaw);
          Object.defineProperty(titleEl, 'textContent', {
            configurable: true,
            get() {
              const nowTxt = textDesc.get.call(titleEl);
              if (!isUiEnglish() && st.hasRaw && nowTxt === st.lastTranslated) {
                return st.lastRaw;
              }
              return nowTxt;
            },
            set(v) {
              const raw = String(v ?? '');
              const zh = !isUiEnglish() && raw === 'Untitled swarm' ? '未命名蜂群' : raw;
              st.lastRaw = raw;
              st.lastTranslated = zh;
              st.hasRaw = true;
              titleEl.setAttribute('data-ag-swarm-raw-text', raw);
              if (textDesc.get.call(titleEl) !== zh) {
                textDesc.set.call(titleEl, zh);
              }
            }
          });
          swarmShieldRefreshers.push(() => {
            if (!st.hasRaw) return;
            const zh = !isUiEnglish() && st.lastRaw === 'Untitled swarm' ? '未命名蜂群' : st.lastRaw;
            st.lastTranslated = zh;
            if (textDesc.get.call(titleEl) !== zh) textDesc.set.call(titleEl, zh);
          });
          swarmShieldCleanups.push((restoreRaw) => {
            try {
              delete titleEl.textContent;
            } catch (e) {}
            if (restoreRaw && st.hasRaw) {
              textDesc.set.call(titleEl, st.lastRaw);
              titleEl.removeAttribute('data-ag-swarm-raw-text');
            }
          });
        }

        const countIds = ['tab-count-feed', 'tab-count-members', 'tab-badge-overview'];
        for (let i = 0; i < countIds.length; i++) {
          const cEl = document.getElementById(countIds[i]);
          if (!cEl) continue;
          Object.defineProperty(cEl, 'textContent', {
            configurable: true,
            get() {
              return textDesc.get.call(cEl);
            },
            set(v) {
              const next = String(v ?? '');
              if (textDesc.get.call(cEl) !== next) {
                textDesc.set.call(cEl, next);
              }
            }
          });
          swarmShieldCleanups.push(() => {
            try {
              delete cEl.textContent;
            } catch (e) {}
          });
        }
      }

      if (titleDesc && typeof titleDesc.get === 'function' && typeof titleDesc.set === 'function') {
        const liveEl = document.getElementById('live');
        if (liveEl) {
          const st = { hasRaw: false, lastRaw: '', lastTranslated: '' };
          const savedOrig = liveEl.getAttribute('data-ag-orig-title');
          const curTitle = titleDesc.get.call(liveEl) || '';
          if (savedOrig !== null || curTitle) {
            st.hasRaw = true;
            st.lastRaw = savedOrig !== null ? savedOrig : curTitle;
          }
          Object.defineProperty(liveEl, 'title', {
            configurable: true,
            get() {
              const nowT = titleDesc.get.call(liveEl);
              if (!isUiEnglish() && st.hasRaw && nowT === st.lastTranslated) return st.lastRaw;
              return nowT;
            },
            set(v) {
              const raw = String(v ?? '');
              if (!isUiEnglish() && st.hasRaw && raw === st.lastRaw && titleDesc.get.call(liveEl) === st.lastTranslated) {
                return;
              }
              const zh = !isUiEnglish() && raw ? resolveAttrTranslation(raw.trim(), liveEl) || raw : raw;
              st.lastRaw = raw;
              st.lastTranslated = zh;
              st.hasRaw = true;
              if (titleDesc.get.call(liveEl) !== zh) titleDesc.set.call(liveEl, zh);
            }
          });
          swarmShieldRefreshers.push(() => {
            if (!st.hasRaw) return;
            const zh = !isUiEnglish() && st.lastRaw ? resolveAttrTranslation(st.lastRaw.trim(), liveEl) || st.lastRaw : st.lastRaw;
            st.lastTranslated = zh;
            if (titleDesc.get.call(liveEl) !== zh) titleDesc.set.call(liveEl, zh);
          });
          swarmShieldCleanups.push((restoreRaw) => {
            try {
              delete liveEl.title;
            } catch (e) {}
            if (restoreRaw && st.hasRaw) titleDesc.set.call(liveEl, st.lastRaw);
          });
        }

        const swarmTitleEl = document.getElementById('swarm-title');
        if (swarmTitleEl) {
          const st = { hasRaw: false, lastRaw: '', lastTranslated: '' };
          const curTitle = titleDesc.get.call(swarmTitleEl) || '';
          if (curTitle) {
            st.hasRaw = true;
            st.lastRaw = curTitle.replace(/^未命名蜂群(?=\n|$)/, 'Untitled swarm');
          }
          Object.defineProperty(swarmTitleEl, 'title', {
            configurable: true,
            get() {
              const nowT = titleDesc.get.call(swarmTitleEl);
              if (!isUiEnglish() && st.hasRaw && nowT === st.lastTranslated) return st.lastRaw;
              return nowT;
            },
            set(v) {
              const raw = String(v ?? '');
              if (!isUiEnglish() && st.hasRaw && raw === st.lastRaw && titleDesc.get.call(swarmTitleEl) === st.lastTranslated) {
                return;
              }
              const zh = !isUiEnglish() ? raw.replace(/^Untitled swarm(?=\n|$)/, '未命名蜂群') : raw;
              st.lastRaw = raw;
              st.lastTranslated = zh;
              st.hasRaw = true;
              if (titleDesc.get.call(swarmTitleEl) !== zh) titleDesc.set.call(swarmTitleEl, zh);
            }
          });
          swarmShieldRefreshers.push(() => {
            if (!st.hasRaw) return;
            const zh = !isUiEnglish() ? st.lastRaw.replace(/^Untitled swarm(?=\n|$)/, '未命名蜂群') : st.lastRaw;
            st.lastTranslated = zh;
            if (titleDesc.get.call(swarmTitleEl) !== zh) titleDesc.set.call(swarmTitleEl, zh);
          });
          swarmShieldCleanups.push((restoreRaw) => {
            try {
              delete swarmTitleEl.title;
            } catch (e) {}
            if (restoreRaw && st.hasRaw) titleDesc.set.call(swarmTitleEl, st.lastRaw);
          });
        }
      }

      for (let i = 0; i < swarmShieldRefreshers.length; i++) {
        try {
          swarmShieldRefreshers[i]();
        } catch (e) {}
      }
    }

    window.__ag_i18n_observer = new MutationObserver((mutations) => {
      if (isUiEnglish()) return;
      const batchSafeSet = new Set();
      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        if (m.type === 'characterData') {
          const t = m.target;
          if (!t) continue;
          const rec = origTextMap.get(t);
          if (rec && rec.lastVal === t.nodeValue && rec.ver === PATCH_VERSION) {
            continue;
          }
          if (t.parentElement && !isPdfSubtree(t.parentElement) && !isExcludedElement(t.parentElement, batchSafeSet)) {
            dirtyRoots.add(t);
          }
        } else if (m.type === 'attributes') {
          const el = m.target;
          const attr = m.attributeName;
          if (!el || el.nodeType !== 1 || !attr) continue;
          if (attr !== 'title' && attr !== 'placeholder' && attr !== 'aria-label') continue;
          if (isPdfSubtree(el)) continue;
          const origDataAttr = 'data-ag-orig-' + attr;
          if (
            el['__ag_attr_ver_' + attr] === PATCH_VERSION &&
            el.getAttribute(origDataAttr + '-last') === el.getAttribute(attr)
          ) {
            continue;
          }
          if (canTranslateElementAttrs(el, batchSafeSet)) {
            try {
              translateSingleAttr(el, attr, origDataAttr, resolveAttrTranslation);
            } catch (e) {}
          }
        } else if (m.type === 'childList' && m.addedNodes.length > 0) {
          if (m.target && m.target.nodeType === 1 && isPdfSubtree(m.target)) {
            continue;
          }
          if (m.target && m.target.nodeType === 1 && isExcludedElement(m.target, batchSafeSet)) {
            if (
              m.target.closest &&
              !m.target.closest('pre, code, .monaco-editor, .monaco-diff-editor, .view-lines, .xterm, .code-line .line-content, .code-line .token') &&
              m.target.closest('[data-markdown-root]')
            ) {
              for (let j = 0; j < m.addedNodes.length; j++) {
                const n = m.addedNodes[j];
                if (
                  n.nodeType === 1 &&
                  !isPdfSubtree(n) &&
                  ((n.matches && n.matches(MARKDOWN_UI_ATTR_SELECTOR)) ||
                    (n.firstElementChild && n.querySelector && n.querySelector(MARKDOWN_UI_ATTR_SELECTOR)))
                ) {
                  dirtyRoots.add(n);
                }
              }
            }
            continue;
          }
          for (let j = 0; j < m.addedNodes.length; j++) {
            const n = m.addedNodes[j];
            if (n.nodeType === 1) {
              if (isPdfSubtree(n)) continue;
              dirtyRoots.add(n);
            } else if (n.nodeType === 3) {
              if (n.parentElement && isPdfSubtree(n.parentElement)) continue;
              dirtyRoots.add(n);
            }
          }
        }
      }
      if (dirtyRoots.size > 0) {
        scheduleFlush();
      }
    });

    function installNativeContextMenuTranslator() {
      if (IS_SWARM_PLUGIN_FRAME || typeof document === 'undefined') return;
      if (window.__ag_cm_translate_listener) {
        try {
          document.removeEventListener('__ag_cm_req', window.__ag_cm_translate_listener);
        } catch (e) {}
        window.__ag_cm_translate_listener = null;
      }

      const cmDummyBtn = document.createElement('button');
      cmDummyBtn.type = 'button';
      cmDummyBtn.setAttribute('role', 'menuitem');

      // 用户自定义词条键集（user/i18n.override.json 优先级高于 CM_SCOPED_DICT 与自绘右键卡片）
      const userOverrideExact = new Set();
      const userOverrideCi = new Set();
      if (Array.isArray(boot.i18nOverrideKeys)) {
        for (let i = 0; i < boot.i18nOverrideKeys.length; i++) {
          const ok = String(boot.i18nOverrideKeys[i] || '');
          if (!ok) continue;
          userOverrideExact.add(ok);
          userOverrideCi.add(ok.replace(RE_CURLY_APOS, "'").toLowerCase());
        }
      }
      function hasUserOverrideKey(s) {
        if (userOverrideExact.size === 0 || !s) return false;
        if (userOverrideExact.has(s)) return true;
        const norm = s.replace(RE_CURLY_APOS, "'");
        if (userOverrideExact.has(norm)) return true;
        const c0 = norm.charCodeAt(0);
        return c0 >= 65 && c0 <= 90 && userOverrideCi.has(norm.toLowerCase());
      }
      function lookupUserOverride(s) {
        if (!hasUserOverrideKey(s)) return null;
        const hit = dictLookup(s);
        return typeof hit === 'string' ? hit : null;
      }
      window.__ag_lookup_user_override = lookupUserOverride;

      // 仅作用于原生上下文菜单的限定词表（避免 Forward/Hide/Open In/Quote/Comment 污染主界面非菜单区域，并将菜单 Back 校准为“后退”）
      const CM_SCOPED_DICT = Object.assign(Object.create(null), {
        Back: '后退',
        Forward: '前进',
        Quote: '引用',
        Comment: '评论',
        Hide: '隐藏',
        Standalone: '独立对话',
        'Open In': '打开方式',
        'Open in': '打开方式'
      });

      const FIXED_SUBMENU_ACTION_IDS = new Set([
        'group-new',
        'group-remove',
        'group-outside',
        'group-outside-of-group',
        'project-new',
        'project-remove',
        'project-outside',
        'project-outside-of-project'
      ]);

      const RE_CM_DEFAULT_SUFFIX = /^(.+?)\s*\(Default\)$/i;
      const RE_CM_PIN_ENTIRE = /^(Pin Entire|Unpin)\s+(Project|Workspace|Repository|Repo)$/i;
      const RE_CM_ENTITY_OP = /^(New|Move to|Remove from)\s+(Project|Workspace|Group|Repository|Repo)(\.\.\.|\u2026)?$/i;
      const CM_ENTITY_NOUN_ZH = {
        project: '项目',
        workspace: '工作区',
        group: '分组',
        repository: '仓库',
        repo: '仓库'
      };

      function isUserNamedContextMenuItem(item, parentId) {
        const id = typeof item.id === 'string' ? item.id : '';
        if (
          (parentId === 'move-to-group' || parentId === 'move-to-project') &&
          !FIXED_SUBMENU_ACTION_IDS.has(id)
        ) {
          return true;
        }
        if (
          item.type === 'checkbox' &&
          id &&
          /^(?:group|project)-(?!new$|remove$|outside)/i.test(id)
        ) {
          return true;
        }
        return false;
      }

      function translateSingleContextMenuLabel(rawLabel) {
        if (typeof rawLabel !== 'string' || !rawLabel) return rawLabel;
        const trimmed = rawLabel.trim();
        if (!trimmed) return rawLabel;

        if (hasUserOverrideKey(trimmed)) {
          const userHit = dictLookup(trimmed);
          if (typeof userHit === 'string') {
            return rawLabel.replace(trimmed, () => userHit);
          }
        }

        const scopedHit = CM_SCOPED_DICT[trimmed];
        if (typeof scopedHit === 'string') {
          const polishedScoped = isI18nPolishEnabled() ? applyUserCustomOnlyToString(scopedHit) : scopedHit;
          return rawLabel.replace(trimmed, () => polishedScoped);
        }

        const direct = computeTextTranslation(rawLabel, cmDummyBtn);
        if (typeof direct === 'string' && direct !== rawLabel) return direct;

        const mDef = trimmed.match(RE_CM_DEFAULT_SUFFIX);
        if (mDef) {
          const baseRaw = mDef[1].trim();
          const baseZh =
            (hasUserOverrideKey(baseRaw) && dictLookup(baseRaw)) ||
            CM_SCOPED_DICT[baseRaw] ||
            dictLookup(baseRaw) ||
            computeTextTranslation(baseRaw, cmDummyBtn) ||
            baseRaw;
          return rawLabel.replace(trimmed, () => baseZh + '（默认）');
        }

        const mPin = trimmed.match(RE_CM_PIN_ENTIRE);
        if (mPin) {
          const nounZh = CM_ENTITY_NOUN_ZH[mPin[2].toLowerCase()] || mPin[2];
          const verbZh = /^pin/i.test(mPin[1]) ? '置顶整个' : '取消置顶';
          return rawLabel.replace(trimmed, () => verbZh + nounZh);
        }

        const mOp = trimmed.match(RE_CM_ENTITY_OP);
        if (mOp) {
          const nounZh = CM_ENTITY_NOUN_ZH[mOp[2].toLowerCase()] || mOp[2];
          const actLower = mOp[1].toLowerCase();
          const dots = mOp[3] || '';
          const outZh =
            actLower === 'new'
              ? '新建' + nounZh + dots
              : actLower === 'move to'
                ? '移至' + nounZh + dots
                : '从' + nounZh + '移除' + dots;
          return rawLabel.replace(trimmed, () => outZh);
        }

        return rawLabel;
      }

      function translateContextMenuItems(items, parentId = '') {
        if (!Array.isArray(items) || items.length === 0) return items;
        let anyChanged = false;
        const out = new Array(items.length);
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          if (!it || typeof it !== 'object' || it.type === 'separator') {
            out[i] = it;
            continue;
          }
          const curId = typeof it.id === 'string' ? it.id : '';
          let nextLabel = it.label;
          if (typeof it.label === 'string' && it.label && !isUserNamedContextMenuItem(it, parentId)) {
            nextLabel = translateSingleContextMenuLabel(it.label);
          }
          let nextSub = it.submenu;
          if (Array.isArray(it.submenu) && it.submenu.length > 0) {
            nextSub = translateContextMenuItems(it.submenu, curId);
          }
          if (nextLabel !== it.label || nextSub !== it.submenu) {
            anyChanged = true;
            const copy = Object.assign({}, it, { label: nextLabel });
            if (Array.isArray(it.submenu)) copy.submenu = nextSub;
            out[i] = copy;
          } else {
            out[i] = it;
          }
        }
        return anyChanged ? out : items;
      }

      const onTranslateContextMenuReq = (ev) => {
        if (!ENABLED || !isEffectiveSimplifiedChinese()) return;
        if (isHostNativeSimplifiedChineseLocale() && !isI18nPolishEnabled()) return;
        const rawReq = ev && typeof ev.detail === 'string' ? ev.detail : '';
        if (!rawReq) return;
        try {
          const parsed = JSON.parse(rawReq);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const translated = translateContextMenuItems(parsed, '');
            if (translated !== parsed) {
              document.dispatchEvent(new CustomEvent('__ag_cm_res', { detail: JSON.stringify(translated) }));
            }
            return;
          }
          if (
            parsed &&
            typeof parsed === 'object' &&
            typeof parsed.reqId === 'string' &&
            parsed.reqId &&
            Array.isArray(parsed.items) &&
            parsed.items.length > 0
          ) {
            const translated = translateContextMenuItems(parsed.items, '');
            if (translated !== parsed.items) {
              document.dispatchEvent(
                new CustomEvent('__ag_cm_res', {
                  detail: JSON.stringify({ reqId: parsed.reqId, items: translated })
                })
              );
            }
          }
        } catch (e) {}
      };

      document.addEventListener('__ag_cm_req', onTranslateContextMenuReq);
      window.__ag_cm_translate_listener = onTranslateContextMenuReq;
      window.__ag_translate_context_menu_items = translateContextMenuItems;
      window.__ag_cleanup_fns.push(() => {
        if (window.__ag_cm_translate_listener === onTranslateContextMenuReq) {
          try {
            document.removeEventListener('__ag_cm_req', onTranslateContextMenuReq);
          } catch (e) {}
          window.__ag_cm_translate_listener = null;
        }
        if (window.__ag_translate_context_menu_items === translateContextMenuItems) {
          window.__ag_translate_context_menu_items = null;
        }
        if (window.__ag_lookup_user_override === lookupUserOverride) {
          window.__ag_lookup_user_override = null;
        }
      });
    }

    installNativeContextMenuTranslator();

    // Reconcile mounted UI text nodes & attributes strictly from locked WeakMap anchors + Live GetMessage Emission LRU
    // (`P0-2` + Opus `R2-1/R2-2/R2-3`: zero homonym collision, full `$PLACEHOLDER$` & attribute live revert, zero un-emitted body mutation)
    function reconcileSingleElementAttr(el, attrName, origDataAttr, targetMode) {
      if (!el || !el.hasAttribute || !el.hasAttribute(attrName)) return;
      const cur = el.getAttribute(attrName);
      if (!cur) return;
      const trimmed = cur.trim();
      if (!trimmed) return;
      if (attrName === 'aria-label' && SKIP_ARIA_LABEL_VALUES.has(trimmed)) return;

      let elAnchors = attrAnchorMap.get(el);
      let anchor = elAnchors ? elAnchors[attrName] : null;
      let desiredTrimmed = null;

      if (anchor && anchor.lastTrimmed === trimmed) {
        if (anchor.kind === 'call') {
          const out = formatCatalogCallForMode(anchor, targetMode);
          desiredTrimmed = typeof out === 'string' ? out.trim() : null;
        } else if (anchor.kind === 'dom-attr') {
          if (targetMode === 'en') {
            desiredTrimmed = anchor.origTrim;
          } else if (targetMode === 'official-zh') {
            desiredTrimmed =
              staticOfficialEnToZh[anchor.origTrim] ??
              staticOfficialEnToZhCi.get(anchor.origTrim.toLowerCase()) ??
              anchor.origTrim;
          } else {
            desiredTrimmed = resolveAttrTranslation(anchor.origTrim, el) ?? anchor.origTrim;
          }
        }
      } else {
        anchor = null;
        const lastDataAttr = origDataAttr + '-last';
        const savedOrig = el.getAttribute(origDataAttr);
        const savedLast = el.getAttribute(lastDataAttr);
        if (savedOrig !== null && savedLast === cur) {
          const origTrim = savedOrig.trim();
          const fromLru = resolveCallResolutionFromLru(origTrim, targetMode);
          if (fromLru) {
            anchor = fromLru.lockAnchor;
            desiredTrimmed = fromLru.desiredTrimmed;
          } else if (origTrim) {
            if (targetMode === 'en') {
              desiredTrimmed = origTrim;
            } else if (targetMode === 'official-zh') {
              desiredTrimmed =
                staticOfficialEnToZh[origTrim] ?? staticOfficialEnToZhCi.get(origTrim.toLowerCase()) ?? origTrim;
            } else {
              desiredTrimmed = resolveAttrTranslation(origTrim, el) ?? origTrim;
            }
            anchor = { kind: 'dom-attr', origTrim, lastTrimmed: desiredTrimmed };
          }
        } else {
          const fromLru = resolveCallResolutionFromLru(trimmed, targetMode);
          if (!fromLru) return;
          anchor = fromLru.lockAnchor;
          desiredTrimmed = fromLru.desiredTrimmed;
        }
      }

      if (!desiredTrimmed) return;
      const leadIdx = cur.indexOf(trimmed);
      const lead = leadIdx > 0 ? cur.slice(0, leadIdx) : '';
      const tail = cur.slice((leadIdx >= 0 ? leadIdx : 0) + trimmed.length);
      const nextVal = lead + desiredTrimmed + tail;

      if (anchor) {
        anchor.lastTrimmed = desiredTrimmed;
        if (!elAnchors) {
          elAnchors = Object.create(null);
          attrAnchorMap.set(el, elAnchors);
        }
        elAnchors[attrName] = anchor;
      }

      if (cur !== nextVal) {
        el.setAttribute(attrName, nextVal);
      }

      const lastDataAttr = origDataAttr + '-last';
      const verProp = '__ag_attr_ver_' + attrName;
      if (anchor && anchor.kind === 'call') {
        const hostBase = formatCatalogCallForMode(
          anchor,
          isHostNativeSimplifiedChineseLocale() ? 'official-zh' : 'en'
        );
        const hostBaseTrim = typeof hostBase === 'string' ? hostBase.trim() : '';
        if (hostBaseTrim && desiredTrimmed !== hostBaseTrim) {
          el.setAttribute(origDataAttr, lead + hostBaseTrim + tail);
          el.setAttribute(lastDataAttr, nextVal);
          el[verProp] = getActiveI18nRenderVer();
        } else {
          if (el.hasAttribute(origDataAttr)) el.removeAttribute(origDataAttr);
          if (el.hasAttribute(lastDataAttr)) el.removeAttribute(lastDataAttr);
        }
      } else if (anchor && anchor.kind === 'dom-attr') {
        if (desiredTrimmed !== anchor.origTrim) {
          el.setAttribute(origDataAttr, lead + anchor.origTrim + tail);
          el.setAttribute(lastDataAttr, nextVal);
          el[verProp] = getActiveI18nRenderVer();
        } else {
          if (el.hasAttribute(origDataAttr)) el.removeAttribute(origDataAttr);
          if (el.hasAttribute(lastDataAttr)) el.removeAttribute(lastDataAttr);
        }
      }
    }

    function reconcileElementAttrs(el, targetMode) {
      if (!el || el.nodeType !== 1 || !el.hasAttribute) return;
      if (el.hasAttribute('title')) reconcileSingleElementAttr(el, 'title', 'data-ag-orig-title', targetMode);
      if (el.hasAttribute('placeholder')) {
        reconcileSingleElementAttr(el, 'placeholder', 'data-ag-orig-placeholder', targetMode);
      }
      if (el.hasAttribute('aria-label')) {
        reconcileSingleElementAttr(el, 'aria-label', 'data-ag-orig-aria-label', targetMode);
      }
    }

    function reconcileMarkdownChromeAttrs(container, targetMode) {
      if (!container || container.nodeType !== 1) return;
      if (isMarkdownChromeAttrTarget(container)) {
        reconcileElementAttrs(container, targetMode);
      }
      if (!container.querySelectorAll) return;
      const els = container.querySelectorAll(MARKDOWN_UI_ATTR_SELECTOR);
      for (let i = 0; i < els.length; i++) {
        const el = els[i];
        if (
          !el.closest ||
          !el.closest('pre, code, .monaco-editor, .monaco-diff-editor, .view-lines, .xterm, .code-line .line-content, .code-line .token')
        ) {
          reconcileElementAttrs(el, targetMode);
        }
      }
    }

    function reconcileMountedCatalogDomOnce(targetMode) {
      if (IS_SWARM_PLUGIN_FRAME || !document.body || !polishedZhById) return;
      reconcileElementAttrs(document.body, targetMode);

      const walker = document.createTreeWalker(
        document.body,
        NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
        {
          acceptNode(node) {
            if (node.nodeType === 1) {
              if (isPdfSubtree(node)) return NodeFilter.FILTER_REJECT;
              if (node.matches && node.matches(EXCLUDE_SELECTOR)) {
                if (node.matches('[data-markdown-root]')) {
                  reconcileMarkdownChromeAttrs(node, targetMode);
                  return NodeFilter.FILTER_REJECT;
                }
                if (isFormAttrTarget(node) && canTranslateElementAttrs(node)) {
                  reconcileElementAttrs(node, targetMode);
                }
                return NodeFilter.FILTER_REJECT;
              }
              reconcileElementAttrs(node, targetMode);
              return NodeFilter.FILTER_SKIP;
            }
            return NodeFilter.FILTER_ACCEPT;
          }
        }
      );

      while (walker.nextNode()) {
        const tNode = walker.currentNode;
        const cur = tNode.nodeValue;
        if (!cur) continue;
        const trimmed = cur.trim();
        if (!trimmed) continue;

        let anchor = canonicalDomMap.get(tNode);
        let desiredTrimmed = null;

        if (anchor && anchor.lastTrimmed === trimmed) {
          if (anchor.kind === 'call') {
            const out = formatCatalogCallForMode(anchor, targetMode);
            desiredTrimmed = typeof out === 'string' ? out.trim() : null;
          } else if (anchor.kind === 'dom') {
            if (targetMode === 'en') {
              desiredTrimmed = anchor.origTrim;
            } else if (targetMode === 'official-zh') {
              desiredTrimmed =
                staticOfficialEnToZh[anchor.origTrim] ??
                staticOfficialEnToZhCi.get(anchor.origTrim.toLowerCase()) ??
                anchor.origTrim;
            } else {
              const comp = computeTextTranslation(anchor.origTrim, tNode.parentElement, tNode);
              desiredTrimmed = typeof comp === 'string' ? comp.trim() : anchor.origTrim;
            }
          }
        } else {
          anchor = null;
          const origRec = origTextMap.get(tNode);
          if (origRec && origRec.lastVal === cur && origRec.origRaw) {
            const origTrim = origRec.origRaw.trim();
            const fromLru = resolveCallResolutionFromLru(origTrim, targetMode);
            if (fromLru) {
              anchor = fromLru.lockAnchor;
              desiredTrimmed = fromLru.desiredTrimmed;
            } else if (origTrim) {
              if (targetMode === 'en') {
                desiredTrimmed = origTrim;
              } else if (targetMode === 'official-zh') {
                desiredTrimmed =
                  staticOfficialEnToZh[origTrim] ??
                  staticOfficialEnToZhCi.get(origTrim.toLowerCase()) ??
                  origTrim;
              } else {
                const comp = computeTextTranslation(origTrim, tNode.parentElement, tNode);
                desiredTrimmed = typeof comp === 'string' ? comp.trim() : origTrim;
              }
              anchor = { kind: 'dom', origTrim, lastTrimmed: desiredTrimmed };
            }
          } else {
            const fromLru = resolveCallResolutionFromLru(trimmed, targetMode);
            if (!fromLru) continue;
            anchor = fromLru.lockAnchor;
            desiredTrimmed = fromLru.desiredTrimmed;
          }
        }

        if (!desiredTrimmed) continue;
        const leadIdx = cur.indexOf(trimmed);
        const lead = leadIdx > 0 ? cur.slice(0, leadIdx) : '';
        const tail = cur.slice((leadIdx >= 0 ? leadIdx : 0) + trimmed.length);
        const nextNodeVal = lead + desiredTrimmed + tail;

        if (anchor) {
          anchor.lastTrimmed = desiredTrimmed;
          canonicalDomMap.set(tNode, anchor);
        }
        if (tNode.nodeValue !== nextNodeVal) {
          tNode.nodeValue = nextNodeVal;
        }

        // Keep `origTextMap` synchronized with the host's native baseline (`official-zh` on Cohort A, `en` on Cohort B)
        let hostBaseTrim = '';
        if (anchor && anchor.kind === 'call') {
          const hb = formatCatalogCallForMode(anchor, isHostNativeSimplifiedChineseLocale() ? 'official-zh' : 'en');
          hostBaseTrim = typeof hb === 'string' ? hb.trim() : '';
        } else if (anchor && anchor.kind === 'dom') {
          hostBaseTrim = anchor.origTrim;
        }
        if (hostBaseTrim && desiredTrimmed !== hostBaseTrim) {
          origTextMap.set(tNode, {
            origRaw: lead + hostBaseTrim + tail,
            lastVal: nextNodeVal,
            ver: getActiveI18nRenderVer()
          });
          if (
            tNode.parentElement &&
            tNode.parentElement.setAttribute &&
            /^Orchestrator(?:\s*\([^)]+\))?$/i.test(hostBaseTrim)
          ) {
            tNode.parentElement.setAttribute('data-ag-model-key', 'orchestrator');
            tNode.parentElement.setAttribute('data-ag-model-key-val', desiredTrimmed);
          }
        } else {
          origTextMap.delete(tNode);
          if (
            tNode.parentElement &&
            tNode.parentElement.hasAttribute &&
            tNode.parentElement.hasAttribute('data-ag-model-key')
          ) {
            tNode.parentElement.removeAttribute('data-ag-model-key');
            tNode.parentElement.removeAttribute('data-ag-model-key-val');
          }
        }
      }
    }

    // =========================================================================
    // 原生简体中文下的定点微创汉化兜底（Issue #111 模型菜单 Orchestrator & 用量限额漏翻补齐）
    // 严格遵守：
    //  1. 仅在 suspendDomI18n + 简体中文 + 开启「自定义汉化优化」(polishOn) 时启用；关闭时完全退回官方原貌。
    //  2. 主聊天区 ([data-testid="conversation-view"])、编辑器、终端、PDF 区 0 监听、0 回调，不破坏 v6.5 零扫描性能。
    //  3. 仅接管模型选择器（底部胶囊 + 弹出菜单/子菜单）与用量配额视图（弹出浮层 + 设置页用量区），支持 user/i18n.override.json。
    // =========================================================================
    const TARGETED_POLISH_TRIGGER_SEL =
      '[data-testid="model-selector-trigger"], [data-testid="models-quota-section"], .settings-modal-container [data-testid*="quota"], .settings-modal-container [data-testid*="usage"]';
    const TARGETED_POLISH_PORTAL_SEL =
      '[data-radix-popper-content-wrapper], [data-radix-menu-content], [data-select-popup], [role="menu"], [role="listbox"], [role="tooltip"], [data-slot="tooltip-content"], [data-slot="tooltip-popup"], [data-slot="tooltip-positioner"]';
    const TARGETED_POLISH_HEAVY_DESC_SEL =
      '#root, #app, .monaco-workbench, .agy-home, [data-testid="conversation-view"], [id="antigravity.agentSidePanelInputBox"], [data-markdown-root], .monaco-editor, .monaco-diff-editor, .xterm, .pdf-sdk-root';
    const TARGETED_POLISH_CONTENT_ANC_SEL =
      '[data-markdown-root], .monaco-editor, .monaco-diff-editor, .xterm, .pdf-sdk-root, [data-mention-menu]';
    const TARGETED_POLISH_HEAVY_ANC_SEL = `[data-testid="conversation-view"], ${TARGETED_POLISH_CONTENT_ANC_SEL}`;
    const TARGETED_POLISH_TOOLTIP_EXCL_SEL =
      '[role="menu"], [role="listbox"], [role="dialog"], [role="alertdialog"], [role="status"], [role="alert"], [role="log"], [aria-live], [data-mention-menu], input, textarea';
    const TARGETED_POLISH_HOVER_SCOPE_SEL =
      '[role="menu"], [role="listbox"], [data-radix-menu-content], [data-radix-popper-content-wrapper], [data-floating-ui-portal], [data-base-ui-portal]';
    const TARGETED_POLISH_FLOATING_SIGNAL_SEL =
      '[role="tooltip"], [data-slot*="tooltip"], [data-side], [data-align], [data-floating-ui-focusable], [data-radix-popper-content-wrapper]';
    const TARGETED_POLISH_LIVE_BANNER_SEL =
      '[role="status"], [role="alert"], [role="log"], [role="region"], [role="banner"], [aria-live]';
    const TARGETED_POLISH_PLUGIN_TOOLTIP_IDS = new Set([
      'ag-live-metrics-tooltip',
      'ag-quota-tooltip',
      'ag-theme-btn-tooltip',
      'ag-composer-quota-tooltip'
    ]);
    const TARGETED_APP_ROOT_TAG_OR_ID_RE = /^(?:root|app|workbench)$/i;

    function isDisallowedTargetedAncestor(el, allowInsideConversationView = false) {
      if (!el) return false;
      if (isPdfSubtree(el)) return true;
      const ancSel = allowInsideConversationView ? TARGETED_POLISH_CONTENT_ANC_SEL : TARGETED_POLISH_HEAVY_ANC_SEL;
      return Boolean(el.closest && el.closest(ancSel));
    }

    let targetedBodyPortalObs = null;
    let targetedSubtreeObs = null;
    let targetedObservedSet = new WeakSet();
    let targetedShallowPortalSet = new WeakSet();
    let targetedInteractionBound = false;
    let targetedSyncRafId = null;
    const targetedDirtySet = new Set();
    let targetedMicrotaskQueued = false;

    function flushTargetedDirtyNodes() {
      targetedMicrotaskQueued = false;
      if (!window.__ag_i18n_targeted_polish_active) {
        targetedDirtySet.clear();
        return;
      }
      if (targetedDirtySet.size === 0) return;
      const nodes = Array.from(targetedDirtySet);
      targetedDirtySet.clear();
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (!n || !n.isConnected) continue;
        const probeEl = n.nodeType === 3 ? n.parentElement : n;
        const inModelTrigger = Boolean(
          probeEl && probeEl.closest && probeEl.closest('[data-testid="model-selector-trigger"]')
        );
        if (probeEl && isDisallowedTargetedAncestor(probeEl, inModelTrigger)) {
          continue;
        }
        try {
          scanAndTranslate(n);
        } catch (e) {}
      }
    }

    function enqueueTargetedDirtyNode(node) {
      if (!node) return;
      targetedDirtySet.add(node);
      if (!targetedMicrotaskQueued) {
        targetedMicrotaskQueued = true;
        if (typeof queueMicrotask === 'function') {
          queueMicrotask(flushTargetedDirtyNodes);
        } else {
          Promise.resolve().then(flushTargetedDirtyNodes);
        }
      }
    }

    function isAppWorkbenchRootEl(el) {
      if (!el || el.nodeType !== 1) return false;
      const id = (el.getAttribute && el.getAttribute('id')) || '';
      if (id && TARGETED_APP_ROOT_TAG_OR_ID_RE.test(id)) return true;
      if (el.classList && el.classList.contains('monaco-workbench')) return true;
      if (el.tagName === 'MAIN') return true;
      return false;
    }

    function isPluginOrExcludedTooltipEl(el) {
      if (!el || el.nodeType !== 1) return false;
      if (el.id && TARGETED_POLISH_PLUGIN_TOOLTIP_IDS.has(el.id)) return true;
      if (el.hasAttribute && (el.hasAttribute('data-ag-plugin-ui') || el.hasAttribute('data-ag-no-i18n'))) {
        return true;
      }
      if (el.closest && el.closest('[data-ag-plugin-ui], [data-ag-no-i18n]')) return true;
      return false;
    }

    function isFloatingPortalWrapperEl(el) {
      return Boolean(
        el &&
          el.hasAttribute &&
          (el.hasAttribute('data-floating-ui-portal') || el.hasAttribute('data-base-ui-portal'))
      );
    }

    function hasDirectBodyFloatingTooltipSignal(el) {
      if (!el || el.nodeType !== 1) return false;
      if (el.matches && el.matches(TARGETED_POLISH_LIVE_BANNER_SEL)) return false;
      if (el.matches && el.matches(TARGETED_POLISH_FLOATING_SIGNAL_SEL)) return true;
      if (el.querySelector && el.querySelector(TARGETED_POLISH_FLOATING_SIGNAL_SEL)) return true;
      const st = el.style;
      if (st && (st.position === 'fixed' || st.position === 'absolute' || Boolean(st.transform))) {
        return true;
      }
      return false;
    }

    function isIsolatedFloatingTooltipPortal(el) {
      if (!el || el.nodeType !== 1 || el === document.body || el === document.documentElement) return false;
      if (isAppWorkbenchRootEl(el) || isPdfSubtree(el) || isPluginOrExcludedTooltipEl(el)) return false;
      const tag = el.tagName ? el.tagName.toUpperCase() : '';
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'LINK' || tag === 'NOSCRIPT' || tag === 'TEMPLATE') {
        return false;
      }
      const p = el.parentElement;
      const isFloatingUiChild = isFloatingPortalWrapperEl(p);
      const isDirectBodyFloating = p === document.body && hasDirectBodyFloatingTooltipSignal(el);
      if (!isFloatingUiChild && !isDirectBodyFloating) return false;
      if (el.matches && el.matches(TARGETED_POLISH_LIVE_BANNER_SEL)) return false;
      if (el.closest && el.closest(TARGETED_POLISH_HEAVY_ANC_SEL)) return false;
      if (el.querySelector && (el.querySelector(TARGETED_POLISH_HEAVY_DESC_SEL) || el.querySelector(TARGETED_POLISH_TOOLTIP_EXCL_SEL))) {
        return false;
      }
      const txt = String(el.textContent || '').trim();
      return txt.length > 0 && txt.length <= 400;
    }

    function isIsolatedTargetedSurface(el) {
      if (!el || el.nodeType !== 1 || el === document.body || el === document.documentElement) return false;
      if (isAppWorkbenchRootEl(el) || isPdfSubtree(el) || isPluginOrExcludedTooltipEl(el)) return false;
      if (el.matches && el.matches(TARGETED_POLISH_TRIGGER_SEL)) {
        const allowInsideConversationView = Boolean(el.matches('[data-testid="model-selector-trigger"]'));
        if (isDisallowedTargetedAncestor(el, allowInsideConversationView)) return false;
        return true;
      }
      if (el.matches && el.matches(TARGETED_POLISH_PORTAL_SEL)) {
        if (isDisallowedTargetedAncestor(el, false)) return false;
        if (el.querySelector && el.querySelector(TARGETED_POLISH_HEAVY_DESC_SEL)) return false;
        return true;
      }
      if (isIsolatedFloatingTooltipPortal(el)) {
        return true;
      }
      return false;
    }

    function observeAndScanTargetedSurface(el) {
      if (!el || el.nodeType !== 1 || !el.isConnected) return;
      if (!isIsolatedTargetedSurface(el)) return;
      if (targetedObservedSet.has(el)) return;
      if (targetedSubtreeObs) {
        targetedObservedSet.add(el);
        try {
          targetedSubtreeObs.observe(el, I18N_OBS_OPTS);
        } catch (e) {}
      }
      try {
        scanAndTranslate(el);
      } catch (e) {}
    }

    function inspectCandidateForTargetedPolish(rootEl) {
      if (!rootEl || rootEl.nodeType !== 1 || !rootEl.isConnected || isPdfSubtree(rootEl)) return;
      if (isIsolatedTargetedSurface(rootEl)) {
        observeAndScanTargetedSurface(rootEl);
        return;
      }
      // 若是直接挂在 body 下的非主应用顶层 Portal 包装层（如 <div data-floating-ui-portal>），
      // 仅用 { childList: true, subtree: false } 浅观察 1 层直接子元素挂载，严禁对未知空壳挂 subtree: true！
      if (
        rootEl.parentElement === document.body &&
        !isAppWorkbenchRootEl(rootEl) &&
        !isPluginOrExcludedTooltipEl(rootEl) &&
        rootEl.tagName !== 'SCRIPT' &&
        rootEl.tagName !== 'STYLE' &&
        rootEl.tagName !== 'LINK' &&
        !(rootEl.querySelector && rootEl.querySelector(TARGETED_POLISH_HEAVY_DESC_SEL)) &&
        targetedBodyPortalObs &&
        !targetedShallowPortalSet.has(rootEl)
      ) {
        targetedShallowPortalSet.add(rootEl);
        try {
          targetedBodyPortalObs.observe(rootEl, { childList: true, subtree: false });
        } catch (e) {}
      }
      if (!rootEl.querySelectorAll) return;
      const triggers = rootEl.querySelectorAll(TARGETED_POLISH_TRIGGER_SEL) || [];
      for (let i = 0; i < triggers.length; i++) {
        observeAndScanTargetedSurface(triggers[i]);
      }
      const portals = rootEl.querySelectorAll(TARGETED_POLISH_PORTAL_SEL) || [];
      for (let i = 0; i < portals.length; i++) {
        observeAndScanTargetedSurface(portals[i]);
      }
      if (isFloatingPortalWrapperEl(rootEl) && rootEl.children) {
        for (let i = 0; i < rootEl.children.length; i++) {
          const ch = rootEl.children[i];
          if (isIsolatedFloatingTooltipPortal(ch)) {
            observeAndScanTargetedSurface(ch);
          }
        }
      }
    }

    function syncMountedTargetedSurfacesNow() {
      if (!document.body || !window.__ag_i18n_targeted_polish_active) return;
      if (typeof document.body.querySelectorAll !== 'function') return;
      const triggers = document.body.querySelectorAll(TARGETED_POLISH_TRIGGER_SEL) || [];
      for (let i = 0; i < triggers.length; i++) {
        observeAndScanTargetedSurface(triggers[i]);
      }
      const portals = document.body.querySelectorAll(TARGETED_POLISH_PORTAL_SEL) || [];
      for (let i = 0; i < portals.length; i++) {
        observeAndScanTargetedSurface(portals[i]);
      }
      const bodyChildren = document.body.children || [];
      for (let i = 0; i < bodyChildren.length; i++) {
        const ch = bodyChildren[i];
        if (!ch || ch.nodeType !== 1) continue;
        if (isIsolatedFloatingTooltipPortal(ch)) {
          observeAndScanTargetedSurface(ch);
        } else if (isFloatingPortalWrapperEl(ch) && ch.children) {
          for (let j = 0; j < ch.children.length; j++) {
            const sub = ch.children[j];
            if (isIsolatedFloatingTooltipPortal(sub)) {
              observeAndScanTargetedSurface(sub);
            }
          }
        }
      }
    }

    function onTargetedHoverInteraction(e) {
      if (!window.__ag_i18n_targeted_polish_active) return;
      const t = e && e.target;
      if (t && t.closest && t.closest(TARGETED_POLISH_HOVER_SCOPE_SEL)) {
        onTargetedUserInteraction();
      }
    }

    function onTargetedUserInteraction() {
      if (!window.__ag_i18n_targeted_polish_active || targetedSyncRafId !== null) return;
      const sched = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn) => setTimeout(fn, 16);
      targetedSyncRafId = sched(() => {
        targetedSyncRafId = null;
        syncMountedTargetedSurfacesNow();
      });
    }

    function stopTargetedPolishOverlay() {
      window.__ag_i18n_targeted_polish_active = false;
      targetedDirtySet.clear();
      if (targetedSyncRafId !== null) {
        try {
          if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(targetedSyncRafId);
          else clearTimeout(targetedSyncRafId);
        } catch (e) {}
        targetedSyncRafId = null;
      }
      if (targetedBodyPortalObs) {
        try {
          targetedBodyPortalObs.disconnect();
        } catch (e) {}
        targetedBodyPortalObs = null;
      }
      if (targetedSubtreeObs) {
        try {
          targetedSubtreeObs.disconnect();
        } catch (e) {}
        targetedSubtreeObs = null;
      }
      targetedObservedSet = new WeakSet();
      targetedShallowPortalSet = new WeakSet();
      if (targetedInteractionBound && typeof document !== 'undefined') {
        try {
          document.removeEventListener('pointerdown', onTargetedUserInteraction, true);
          document.removeEventListener('click', onTargetedUserInteraction, true);
          document.removeEventListener('pointerover', onTargetedHoverInteraction, true);
          if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
            window.removeEventListener('popstate', onTargetedUserInteraction);
          }
        } catch (e) {}
        targetedInteractionBound = false;
      }
    }

    function startTargetedPolishOverlay() {
      if (!document.body || typeof MutationObserver === 'undefined') return;
      window.__ag_i18n_targeted_polish_active = true;
      if (!targetedSubtreeObs) {
        targetedSubtreeObs = new MutationObserver((mutations) => {
          if (!window.__ag_i18n_targeted_polish_active) return;
          const activeVer = typeof getActiveI18nRenderVer === 'function' ? getActiveI18nRenderVer() : PATCH_VERSION;
          const batchSafeSet = new Set();
          for (let i = 0; i < mutations.length; i++) {
            const m = mutations[i];
            if (m.type === 'characterData') {
              const t = m.target;
              if (!t) continue;
              const rec = origTextMap.get(t);
              if (rec && rec.lastVal === t.nodeValue && rec.ver === activeVer) continue;
              if (t.parentElement && !isPdfSubtree(t.parentElement) && !isExcludedElement(t.parentElement, batchSafeSet)) {
                enqueueTargetedDirtyNode(t);
              }
            } else if (m.type === 'attributes') {
              const el = m.target;
              const attr = m.attributeName;
              if (!el || el.nodeType !== 1 || !attr) continue;
              if (attr !== 'title' && attr !== 'placeholder' && attr !== 'aria-label') continue;
              if (isPdfSubtree(el)) continue;
              const origDataAttr = 'data-ag-orig-' + attr;
              if (
                el['__ag_attr_ver_' + attr] === activeVer &&
                el.getAttribute(origDataAttr + '-last') === el.getAttribute(attr)
              ) {
                continue;
              }
              if (canTranslateElementAttrs(el, batchSafeSet)) {
                try {
                  translateSingleAttr(el, attr, origDataAttr, resolveAttrTranslation);
                } catch (e) {}
              }
            } else if (m.type === 'childList' && m.addedNodes.length > 0) {
              if (m.target && m.target.nodeType === 1 && isPdfSubtree(m.target)) continue;
              for (let j = 0; j < m.addedNodes.length; j++) {
                const n = m.addedNodes[j];
                if (!n) continue;
                if (n.nodeType === 1) {
                  if (isPdfSubtree(n)) continue;
                  enqueueTargetedDirtyNode(n);
                } else if (n.nodeType === 3) {
                  if (n.parentElement && isPdfSubtree(n.parentElement)) continue;
                  enqueueTargetedDirtyNode(n);
                }
              }
            }
          }
        });
      }
      if (!targetedBodyPortalObs) {
        targetedBodyPortalObs = new MutationObserver((mutations) => {
          if (!window.__ag_i18n_targeted_polish_active) return;
          for (let i = 0; i < mutations.length; i++) {
            const m = mutations[i];
            if (m.type !== 'childList' || !m.addedNodes) continue;
            for (let j = 0; j < m.addedNodes.length; j++) {
              const n = m.addedNodes[j];
              if (n && n.nodeType === 1) {
                inspectCandidateForTargetedPolish(n);
              }
            }
          }
        });
        try {
          targetedBodyPortalObs.observe(document.body, { childList: true, subtree: false });
        } catch (e) {}
      }
      if (!targetedInteractionBound && typeof document !== 'undefined') {
        try {
          document.addEventListener('pointerdown', onTargetedUserInteraction, true);
          document.addEventListener('click', onTargetedUserInteraction, true);
          document.addEventListener('pointerover', onTargetedHoverInteraction, true);
          if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('popstate', onTargetedUserInteraction);
          }
          targetedInteractionBound = true;
        } catch (e) {}
      }
      syncMountedTargetedSurfacesNow();
    }

    window.__ag_i18n_targeted_cleanup = stopTargetedPolishOverlay;
    if (Array.isArray(window.__ag_cleanup_fns)) {
      window.__ag_cleanup_fns.push(() => {
        stopTargetedPolishOverlay();
        if (document.body && document.body.querySelectorAll) {
          document.body.querySelectorAll('[data-ag-model-key="orchestrator"], [data-ag-model-key-val]').forEach((el) => {
            el.removeAttribute('data-ag-model-key');
            el.removeAttribute('data-ag-model-key-val');
          });
        }
      });
    }

    let lastAppliedDomI18nSig = '';
    function applyI18nDomState(forceReconcile = false) {
      if (!document.body) return;
      if (isEffectiveSimplifiedChinese() && !polishedZhById && !IS_SWARM_PLUGIN_FRAME) {
        ensureOfficialCatalogsLoaded();
      }
      if (window.__ag_catalog_overlay_state) {
        window.__ag_catalog_overlay_state.polishEnabled = isI18nPolishEnabled();
      }
      const officialSwitchOn = isOfficialLanguageSwitchActive();
      const zhSimp = isEffectiveSimplifiedChinese();
      const polishOn = isI18nPolishEnabled();
      const curStateSig = `${PATCH_VERSION}|off:${officialSwitchOn ? 1 : 0}|host:${getHostNativeLocale()}|zh:${zhSimp ? 1 : 0}|pol:${polishOn ? 1 : 0}|cat:${polishedZhById ? 1 : 0}`;
      const stateChanged = forceReconcile || curStateSig !== lastAppliedDomI18nSig;
      if (stateChanged) {
        lastAppliedDomI18nSig = curStateSig;
        bumpI18nRenderEpoch();
      }

      const suspendDomI18n = !zhSimp || officialSwitchOn || isHostNativeNonEnLocale();
      window.__ag_i18n_dom_scanning_active = !suspendDomI18n;
      if (suspendDomI18n) {
        dirtyRoots.clear();
        pending = false;
        if (flushRafId) {
          try {
            cancelAnimationFrame(flushRafId);
          } catch (e) {}
          flushRafId = null;
        }
        if (fallbackTimer) {
          clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
        if (window.__ag_i18n_observer) {
          try {
            window.__ag_i18n_observer.disconnect();
          } catch (e) {}
        }
        if (IS_SWARM_PLUGIN_FRAME) {
          if (zhSimp && polishOn) {
            if (swarmShieldCleanups.length === 0) {
              installSwarmDomShields();
            } else {
              for (let i = 0; i < swarmShieldRefreshers.length; i++) {
                try {
                  swarmShieldRefreshers[i]();
                } catch (e) {}
              }
            }
          } else {
            if (swarmShieldCleanups.length === 0 && typeof window.__ag_cleanup_swarm_dom_shields === 'function') {
              try {
                window.__ag_cleanup_swarm_dom_shields(true);
              } catch (e) {}
            }
            for (let i = 0; i < swarmShieldRefreshers.length; i++) {
              try {
                swarmShieldRefreshers[i]();
              } catch (e) {}
            }
            restoreAllTranslations(document.body);
          }
        } else if (stateChanged) {
          if (isHostNativeSimplifiedChineseLocale()) {
            if (polishedZhById) {
              reconcileMountedCatalogDomOnce(polishOn ? 'polished-zh' : 'official-zh');
            } else if (!polishOn) {
              restoreAllTranslations(document.body);
            }
          } else {
            restoreAllTranslations(document.body);
            if (!isHostNativeNonEnLocale() && polishedZhById) {
              reconcileMountedCatalogDomOnce('en');
            }
          }
        }
        const shouldRunTargetedNativePolish = Boolean(
          !IS_SWARM_PLUGIN_FRAME && zhSimp && polishOn && isHostNativeSimplifiedChineseLocale()
        );
        if (shouldRunTargetedNativePolish) {
          startTargetedPolishOverlay();
        } else {
          stopTargetedPolishOverlay();
        }
      } else {
        stopTargetedPolishOverlay();
        if (IS_SWARM_PLUGIN_FRAME) {
          if (polishOn) {
            if (swarmShieldCleanups.length === 0) {
              installSwarmDomShields();
            } else {
              for (let i = 0; i < swarmShieldRefreshers.length; i++) {
                try {
                  swarmShieldRefreshers[i]();
                } catch (e) {}
              }
            }
          } else {
            if (swarmShieldCleanups.length === 0 && typeof window.__ag_cleanup_swarm_dom_shields === 'function') {
              try {
                window.__ag_cleanup_swarm_dom_shields(true);
              } catch (e) {}
            }
            for (let i = 0; i < swarmShieldRefreshers.length; i++) {
              try {
                swarmShieldRefreshers[i]();
              } catch (e) {}
            }
            restoreAllTranslations(document.body);
          }
        }
        if (stateChanged) {
          if (!IS_SWARM_PLUGIN_FRAME && polishedZhById) {
            reconcileMountedCatalogDomOnce(polishOn ? 'polished-zh' : 'official-zh');
          }
          if (!IS_SWARM_PLUGIN_FRAME || polishOn) {
            try {
              scanAndTranslate(document.body);
            } catch (e) {}
          }
        }
        if (window.__ag_i18n_observer && (!IS_SWARM_PLUGIN_FRAME || polishOn)) {
          try {
            window.__ag_i18n_observer.disconnect();
            window.__ag_i18n_observer.observe(document.body, I18N_OBS_OPTS);
          } catch (e) {}
        }
      }
      if (typeof window.__ag_sync_warm_night_btn_fn === 'function') {
        window.__ag_sync_warm_night_btn_fn();
      }
    }
    window.__ag_apply_i18n_dom_state = applyI18nDomState;

    if (document.body) {
      if (!isUiEnglish() && !isHostNativeNonEnLocale()) {
        try {
          const restoredRootSelector = '.code-line .line-content, .code-line .token, .view-lines';
          const excludedCodeNodes = document.body.querySelectorAll(restoredRootSelector);
          for (let i = 0; i < excludedCodeNodes.length; i++) {
            const codeNode = excludedCodeNodes[i];
            if (codeNode.parentElement && codeNode.parentElement.closest(restoredRootSelector)) {
              continue;
            }
            restoreAllTranslations(codeNode);
          }
        } catch (e) {}
      }
      applyI18nDomState();
    }
  } else {
    if (window.__ag_cm_translate_listener) {
      try {
        document.removeEventListener('__ag_cm_req', window.__ag_cm_translate_listener);
      } catch (e) {}
      window.__ag_cm_translate_listener = null;
    }
    window.__ag_translate_context_menu_items = null;
    window.__ag_lookup_user_override = null;
    if (IS_SWARM_PLUGIN_FRAME && typeof window.__ag_cleanup_swarm_dom_shields === 'function') {
      try {
        window.__ag_cleanup_swarm_dom_shields(true);
      } catch (e) {}
    }
    window.__ag_apply_i18n_dom_state = () => {
      if (document.body) restoreAllTranslations(document.body);
    };
    if (document.body) {
      restoreAllTranslations(document.body);
    }
  }

  // 若由 Page.addScriptToEvaluateOnNewDocument 在 <head> 早期触发（此时 document.body === null），
  // 挂载单次 DOMContentLoaded 钩子，确保样式排在原生 <link> 之后，并在 body 就绪后完成监听挂载
  if (document.body) {
    window.__ag_body_ready = true;
  } else {
    window.__ag_body_ready = false;
    window.__ag_dcl_handler = () => {
      window.__ag_dcl_handler = null;
      ensureStylesAtEndOfHead();
      if (document.body) {
        if (window.__ag_theme_mode_observer) {
          try {
            window.__ag_theme_mode_observer.observe(document.body, {
              attributes: true,
              attributeFilter: ['class']
            });
          } catch (e) {}
        } else if (typeof MutationObserver !== 'undefined') {
          try {
            const modeObs = new MutationObserver(() => {
              if (typeof window.__ag_sync_preset_fn === 'function') {
                window.__ag_sync_preset_fn();
              }
            });
            modeObs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
            if (document.documentElement) {
              modeObs.observe(document.documentElement, {
                attributes: true,
                attributeFilter: ['class', 'style', 'data-theme']
              });
            }
            window.__ag_theme_mode_observer = modeObs;
          } catch (e) {}
        }
      }
      syncChuanbanPreset();
      if (typeof window.__ag_ensure_warm_night_btn_fn === 'function' && document.body) {
        if (window.__ag_appearance_toggle_observer) {
          try {
            window.__ag_appearance_toggle_observer.disconnect();
            window.__ag_appearance_toggle_observer.observe(document.body, { childList: true, subtree: true });
          } catch (e) {}
        }
        window.__ag_ensure_warm_night_btn_fn(document);
      }
      ensureMetricsDomObserver();
      checkRouteAndMountMetrics();
      if (typeof window.__ag_sync_token_analytics_fn === 'function' && document.body) {
        try {
          window.__ag_sync_token_analytics_fn();
        } catch (e) {}
      }
      if (typeof window.__ag_apply_i18n_dom_state === 'function' && document.body) {
        window.__ag_apply_i18n_dom_state();
      } else if (document.body) {
        restoreAllTranslations(document.body);
      }
      window.__ag_body_ready = true;
    };
    window.addEventListener('DOMContentLoaded', window.__ag_dcl_handler, { once: true });
  }

