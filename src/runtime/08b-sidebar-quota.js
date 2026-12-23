  // ============================================================================
  // 4.8 侧栏全局配额卡片（基于官方公开第一方 CLI `agy usage --json` 纯手动查询）
  // 零后台轮询、零 React Fiber 反射、零私有配额接口；单击主动查询 + 15s 冷却；
  // 支持外观设置总开关与 modules.quotaBar: false 零开销卸载，及外部插件接管钩子。
  // ============================================================================
/**
 * ghang-antigravity-local-ui — Standalone user/custom.js plugin (Quota Bar module)
 *
 * Features:
 * - Bottom-left global quota card above Settings (dual rounded bars / side-by-side dual rings,
 *   auto-collapsing to compact dual rings when sidebar width < 110px via ResizeObserver).
 * - Clickable / hoverable detail popover (#ag-quota-tooltip) with active pool highlight.
 * - Configurable in Settings -> Appearance (Style: Bar/Ring, Click: Details/Refresh/Settings,
 *   5h countdown co-display), persisted via cookie + localStorage dual-write & synced across windows.
 * - Zero core/daemon.mjs edits, zero MutationObserver, full cleanup via ctx.onCleanup.
 * - Optional extension hooks via window.__agQuotaBarHooks.
 */
((ctx) => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.top !== window) return;
  if (window.location && String(window.location.protocol || '').startsWith('plugin:')) return;
  if (ctx?.config?.enabled === false) return;

  const QUOTA_TAKEOVER_PROTOCOL = 'chuanban-quota-v2';
  let activeTeardownQuotaBar = null;

  function bootQuotaBar() {
    if (ctx?.config?.enabled === false || ctx?.modules?.quotaBar !== true) return;
    if (typeof activeTeardownQuotaBar === 'function') {
      try {
        activeTeardownQuotaBar();
      } catch (e) {}
    } else if (typeof window.__ag_teardown_quota_bar_fn === 'function') {
      try {
        window.__ag_teardown_quota_bar_fn({ takeoverProtocol: QUOTA_TAKEOVER_PROTOCOL });
      } catch (e) {}
    }

  const STORAGE_KEY = 'ag-quota-cache-v1';
  const PREFS_STORAGE_KEY = 'ag-quota-bar-prefs-v1';
  const PREFS_COOKIE_KEY = 'ag_qb_prefs';
  const PREFS_COOKIE_MAX_AGE_SEC = 31536000;
  const SIDEBAR_WRAP_ID = 'ag-sidebar-quota-wrap';
  const SIDEBAR_BTN_ID = 'ag-sidebar-quota-btn';
  const LEGACY_PILL_ID = 'ag-titlebar-quota-pill';
  const TOOLTIP_ID = 'ag-quota-tooltip';
  const CD_TOAST_ID = 'ag-quota-cd-toast';
  const COMPACT_WIDTH_PX = 110;
  const POLL_INTERVAL_MS = 60000;
  const MANUAL_COOLDOWN_MS = 15000;
  const HOVER_REFRESH_COOLDOWN_MS = 30000;
  let manualCooldownNoticeUntil = 0;
  const ACCOUNT_META_TTL_MS = 5 * 60 * 1000;
  const STATE_WATCH_INTERVAL_MS = 1500;
  const COLD_BOOT_RETRY_MS = 1500;
  const MAX_COLD_BOOT_RETRIES = 8;

  /* QUOTA_BAR_LOGIC_START */
  function normalizeQuotaBarStyleValue(rawVal) {
    const s = String(rawVal || '').trim().toLowerCase();
    if (s === 'compact' || s === '极简' || s === '極簡' || s === 'コンパクト' || s === 'codex') return 'compact';
    if (s === 'ring' || s === '圆环') return 'ring';
    return 'bar';
  }

  function normalizeQuotaBarClickValue() {
    return 'refresh';
  }

  function normalizeQuotaBarReset5hValue(rawVal) {
    if (typeof rawVal === 'boolean') return rawVal;
    const s = String(rawVal ?? '').trim().toLowerCase();
    return s === 'true' || s === '1' || s === 'yes' || s === 'on';
  }

  function normalizeQuotaBarCardFadeValue(rawVal) {
    if (rawVal === undefined || rawVal === null || rawVal === '') return true;
    if (typeof rawVal === 'boolean') return rawVal;
    const s = String(rawVal).trim().toLowerCase();
    if (s === 'false' || s === '0' || s === 'no' || s === 'off') return false;
    return true;
  }

  function readBucketRemainingFraction(bucket) {
    if (!bucket || typeof bucket !== 'object') return null;
    const rem = bucket.remaining;
    if (rem && typeof rem === 'object') {
      if (rem.case === 'remainingFraction' && typeof rem.value === 'number' && Number.isFinite(rem.value)) {
        return Math.max(0, Math.min(1, rem.value));
      }
      if (rem.case === 'remainingPercent' && typeof rem.value === 'number' && Number.isFinite(rem.value)) {
        return Math.max(0, Math.min(1, rem.value / 100));
      }
      if (rem.case === 'isExhausted' && rem.value) {
        return 0;
      }
      if (typeof rem.value === 'number' && Number.isFinite(rem.value)) {
        return Math.max(0, Math.min(1, rem.value));
      }
    }
    if (typeof bucket.remainingFraction === 'number' && Number.isFinite(bucket.remainingFraction)) {
      return Math.max(0, Math.min(1, bucket.remainingFraction));
    }
    return null;
  }

  function readResetSec(resetTime) {
    if (!resetTime) return null;
    if (typeof resetTime === 'number' && Number.isFinite(resetTime)) {
      return resetTime > 1e12 ? Math.floor(resetTime / 1000) : Math.floor(resetTime);
    }
    if (typeof resetTime === 'string') {
      const s = resetTime.trim();
      if (!s) return null;
      if (/^\d+$/.test(s)) {
        const n = Number(s);
        return Number.isFinite(n) ? (n > 1e12 ? Math.floor(n / 1000) : Math.floor(n)) : null;
      }
      const ms = Date.parse(s);
      return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
    }
    if (typeof resetTime === 'object') {
      const secs = resetTime.seconds ?? resetTime.resetSec;
      if (secs !== undefined && secs !== null) {
        const n = Number(secs);
        if (Number.isFinite(n) && n > 0) return Math.floor(n);
      }
    }
    return null;
  }

  function calcRemainingPct(remainingFraction, withDecimal = false) {
    if (typeof remainingFraction !== 'number' || !Number.isFinite(remainingFraction)) {
      return withDecimal ? '--' : null;
    }
    const pct = Math.max(0, Math.min(1, remainingFraction)) * 100;
    if (withDecimal) {
      return `${(Math.round(pct * 10) / 10).toFixed(1)}%`;
    }
    return Math.round(pct);
  }

  function levelOfRemaining(pct) {
    if (typeof pct !== 'number' || !Number.isFinite(pct)) return 'muted';
    if (pct <= 10) return 'crit';
    if (pct <= 25) return 'warn';
    return 'ok';
  }

  function formatCompactCountdown(resetSec, nowMs = Date.now()) {
    if (typeof resetSec !== 'number' || !Number.isFinite(resetSec) || resetSec <= 0) return '';
    const diffSec = Math.max(0, Math.floor(resetSec - nowMs / 1000));
    if (diffSec < 60) return '<1m';
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return `${mins}m`;
    const hours = Math.floor(mins / 60);
    const remMins = mins % 60;
    if (hours < 24) return remMins > 0 ? `${hours}h${remMins}m` : `${hours}h`;
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return remHours > 0 ? `${days}d${remHours}h` : `${days}d`;
  }

  function formatSpacedCountdown(resetSec, nowMs = Date.now(), isZh = true) {
    if (typeof resetSec !== 'number' || !Number.isFinite(resetSec) || resetSec <= 0) return '';
    const diffSec = Math.max(0, Math.floor(resetSec - nowMs / 1000));
    if (diffSec < 60) return isZh ? '<1min' : '<1m';
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return isZh ? `${mins}min` : `${mins}m`;
    const hours = Math.floor(mins / 60);
    const remMins = mins % 60;
    if (hours < 24) {
      if (isZh) return remMins > 0 ? `${hours}h ${remMins}min` : `${hours}h`;
      return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
    }
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    if (isZh) return remHours > 0 ? `${days}天 ${remHours}h` : `${days}天`;
    return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
  }

  function formatResetCountdown(resetSec, nowMs = Date.now(), isZh = true) {
    if (typeof resetSec !== 'number' || !Number.isFinite(resetSec) || resetSec <= 0) return '';
    const diffSec = Math.max(0, Math.floor(resetSec - nowMs / 1000));
    if (diffSec < 60) return isZh ? '<1分钟' : '<1m';
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return isZh ? `${mins}分钟` : `${mins}m`;
    const hours = Math.floor(mins / 60);
    const remMins = mins % 60;
    if (hours < 24) {
      if (isZh) return remMins > 0 ? `${hours}小时${remMins}分` : `${hours}小时`;
      return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
    }
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    if (isZh) return remHours > 0 ? `${days}天${remHours}小时` : `${days}天`;
    return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
  }

  function formatShortGroupName(displayName) {
    const s = String(displayName || '').trim();
    if (!s) return 'Quota';
    const low = s.toLowerCase();
    if (low.includes('argon')) return 'Argon';
    if (low.includes('claude') && low.includes('gpt')) return 'Claude / GPT';
    if (low.includes('claude')) return 'Claude';
    if (low.includes('gpt')) return 'GPT';
    if (low.includes('gemini')) return 'Gemini';
    return s.length > 18 ? s.slice(0, 18) : s;
  }

  function getBucketByWindow(group, targetWindow) {
    if (!group || !Array.isArray(group.buckets)) return null;
    const win = String(targetWindow || '').toLowerCase();
    const exact = group.buckets.find((b) => String(b?.window || '').toLowerCase() === win);
    if (exact) return exact;
    if (win === 'weekly') {
      return (
        group.buckets.find((b) => /weekly|7d|week/i.test(`${b?.bucketId || ''} ${b?.displayName || ''}`)) || null
      );
    }
    if (win === '5h') {
      return (
        group.buckets.find((b) => /5h|five.?hour|5.?hour/i.test(`${b?.bucketId || ''} ${b?.displayName || ''}`)) ||
        null
      );
    }
    return null;
  }

  function findGlobalGroup(groups) {
    if (!Array.isArray(groups) || groups.length === 0) return null;
    const geminiGroup = groups.find((g) => {
      const name = String(g?.displayName || '').toLowerCase();
      if (name.includes('argon')) return false;
      if (name.includes('gemini')) return true;
      return Array.isArray(g?.buckets) && g.buckets.some((b) => /^gemini-(weekly|5h)$/i.test(String(b?.bucketId || '')));
    });
    return geminiGroup || groups[0];
  }

  function matchGroupForModel(groups, modelName, globalGroup) {
    const fallback = globalGroup || findGlobalGroup(groups);
    if (!Array.isArray(groups) || groups.length === 0) return null;
    const raw = String(modelName || '').trim();
    if (!raw) return fallback;
    const low = raw.toLowerCase();

    if (low.includes('argon')) {
      const argonGroup = groups.find((g) => String(g?.displayName || '').toLowerCase().includes('argon'));
      return argonGroup || fallback;
    }
    if (
      low.includes('claude') ||
      low.includes('opus') ||
      low.includes('sonnet') ||
      low.includes('haiku') ||
      low.includes('gpt') ||
      low.includes('oss')
    ) {
      const thirdParty = groups.find((g) => {
        if (g === fallback) return false;
        const hay = `${g?.displayName || ''} ${g?.description || ''}`.toLowerCase();
        return hay.includes('claude') || hay.includes('gpt') || hay.includes('oss');
      });
      if (thirdParty) return thirdParty;
    }

    const directMatch = groups.find((g) => {
      if (g === fallback) return false;
      const desc = String(g?.description || '').toLowerCase();
      const name = String(g?.displayName || '').toLowerCase();
      return (desc && desc.includes(low)) || (name && low.includes(name));
    });
    if (directMatch) return directMatch;

    return fallback;
  }

  function formatSidebarResetStatus(opts = {}) {
    const {
      remWeekly = null,
      resetWeeklySec = null,
      rem5h = null,
      reset5hSec = null,
      prefer5h = false,
      nowMs = Date.now(),
      isLoading = false,
      hasError = false,
      hasData = false,
      isZh = true
    } = opts;
    if (!hasData) {
      if (isLoading) {
        return { text: isZh ? '正在同步配额…' : 'Syncing quota...', level: 'muted' };
      }
      if (hasError) {
        if (opts.errorCode === 'cli_not_found') {
          return { text: isZh ? '未检测到官方 agy CLI' : 'Official agy CLI not found', level: 'muted' };
        }
        if (opts.errorCode === 'cli_outdated') {
          return { text: isZh ? 'agy 版本过旧 · 请运行 agy update' : 'agy CLI outdated · run agy update', level: 'muted' };
        }
        if (opts.errorCode === 'cli_not_logged_in') {
          return { text: isZh ? 'agy CLI 未登录 · 请先终端登录' : 'agy CLI not signed in', level: 'muted' };
        }
        return { text: isZh ? '点击重试获取配额' : 'Click to retry quota', level: 'muted' };
      }
      return { text: isZh ? '点击主动查询配额' : 'Click to query quota', level: 'muted' };
    }

    const has5h = typeof rem5h === 'number' && Number.isFinite(rem5h);
    const hasWeekly = typeof remWeekly === 'number' && Number.isFinite(remWeekly);
    const fiveHLvl = levelOfRemaining(rem5h);
    const weeklyLvl = levelOfRemaining(remWeekly);

    if (prefer5h && (hasWeekly || resetWeeklySec) && (has5h || reset5hSec)) {
      const cdW = formatSpacedCountdown(resetWeeklySec, nowMs, isZh);
      const cd5h = formatSpacedCountdown(reset5hSec, nowMs, isZh);
      return {
        text: cdW
          ? isZh
            ? `周限额 ${cdW}后重置`
            : `Weekly ${cdW}`
          : isZh
            ? '周限额已重置'
            : 'Weekly reset',
        level: weeklyLvl === 'ok' ? 'muted' : weeklyLvl,
        secondaryText: cd5h
          ? isZh
            ? `5h限额 ${cd5h}后重置`
            : `5h ${cd5h}`
          : isZh
            ? '5h限额已重置'
            : '5h reset',
        secondaryLevel: fiveHLvl === 'ok' ? 'muted' : fiveHLvl
      };
    }

    if (prefer5h && (has5h || reset5hSec)) {
      const cd5h = formatResetCountdown(reset5hSec, nowMs, isZh);
      return {
        text: cd5h
          ? isZh
            ? `5h限额 ${cd5h}后重置`
            : `5h resets in ${cd5h}`
          : isZh
            ? '5h限额已重置'
            : '5h reset',
        level: fiveHLvl === 'ok' ? 'muted' : fiveHLvl
      };
    }

    if (has5h && rem5h <= 25 && (!hasWeekly || (remWeekly > 0 && rem5h <= remWeekly))) {
      const cd5h = formatResetCountdown(reset5hSec, nowMs, isZh);
      return {
        text: cd5h
          ? isZh
            ? `5h限额 ${cd5h}后重置`
            : `5h resets in ${cd5h}`
          : isZh
            ? '5h限额即将重置'
            : '5h resets soon',
        level: fiveHLvl
      };
    }

    if (hasWeekly || resetWeeklySec) {
      const cdW = formatResetCountdown(resetWeeklySec, nowMs, isZh);
      return {
        text: cdW
          ? isZh
            ? `周限额 ${cdW}后重置`
            : `Weekly resets in ${cdW}`
          : isZh
            ? '周限额已重置'
            : 'Weekly reset',
        level: weeklyLvl === 'ok' ? 'muted' : weeklyLvl
      };
    }

    if (has5h || reset5hSec) {
      const cd5h = formatResetCountdown(reset5hSec, nowMs, isZh);
      return {
        text: cd5h
          ? isZh
            ? `5h限额 ${cd5h}后重置`
            : `5h resets in ${cd5h}`
          : isZh
            ? '5h限额已重置'
            : '5h reset',
        level: fiveHLvl === 'ok' ? 'muted' : fiveHLvl
      };
    }

    return { text: isZh ? '周限额待同步' : 'Weekly pending sync', level: 'muted' };
  }

  function maskEmail(email) {
    const s = String(email || '').trim();
    const at = s.indexOf('@');
    if (at <= 0) return '';
    const local = s.slice(0, at);
    const domain = s.slice(at + 1);
    if (!domain) return '';
    return `${local.slice(0, Math.min(2, local.length))}***@${domain}`;
  }

  function normalizeAccountInfo(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const src = raw.userStatus && typeof raw.userStatus === 'object' ? raw.userStatus : raw;
    const userObj = src.user && typeof src.user === 'object' ? src.user : src;
    const email = userObj.email || src.email || src.userEmail || src.accountEmail || '';
    const maskedEmail = maskEmail(email);
    const tierObj = src.userTier && typeof src.userTier === 'object' ? src.userTier : null;
    let tierLabel = String(
      (tierObj && (tierObj.name || tierObj.id)) || src.tierLabel || src.planName || src.subscriptionTier || ''
    ).trim();
    if (/ultra/i.test(tierLabel)) tierLabel = 'Ultra';
    else if (/pro/i.test(tierLabel)) tierLabel = 'Pro';
    else if (/free|standard|individual/i.test(tierLabel)) tierLabel = 'Free';
    else if (tierLabel.length > 18) tierLabel = tierLabel.slice(0, 18);
    if (!maskedEmail && !tierLabel) return null;
    return { maskedEmail, tierLabel };
  }

  function accountsDiffer(prevAcct, nextAcct) {
    if (!prevAcct && !nextAcct) return false;
    return (
      String(prevAcct?.tierLabel || '') !== String(nextAcct?.tierLabel || '') ||
      String(prevAcct?.maskedEmail || '') !== String(nextAcct?.maskedEmail || '')
    );
  }

  function detectQuotaWindowResetOrJump(prevGroups, nextGroups) {
    if (!Array.isArray(prevGroups) || prevGroups.length === 0 || !Array.isArray(nextGroups) || nextGroups.length === 0) {
      return false;
    }
    const prevMap = new Map();
    for (let gi = 0; gi < prevGroups.length; gi++) {
      const g = prevGroups[gi];
      const buckets = Array.isArray(g?.buckets) ? g.buckets : [];
      for (let bi = 0; bi < buckets.length; bi++) {
        const b = buckets[bi];
        const key = b?.bucketId ? `id:${b.bucketId}` : `pos:${gi}:${String(b?.window || bi).toLowerCase()}`;
        prevMap.set(key, b);
      }
    }
    for (let gi = 0; gi < nextGroups.length; gi++) {
      const g = nextGroups[gi];
      const buckets = Array.isArray(g?.buckets) ? g.buckets : [];
      for (let bi = 0; bi < buckets.length; bi++) {
        const b = buckets[bi];
        const key = b?.bucketId ? `id:${b.bucketId}` : `pos:${gi}:${String(b?.window || bi).toLowerCase()}`;
        const prev = prevMap.get(key);
        if (!prev) continue;
        if (
          typeof prev.resetSec === 'number' &&
          prev.resetSec > 0 &&
          typeof b.resetSec === 'number' &&
          b.resetSec > 0 &&
          b.resetSec !== prev.resetSec
        ) {
          return true;
        }
        if (
          typeof prev.remainingFraction === 'number' &&
          typeof b.remainingFraction === 'number' &&
          b.remainingFraction > prev.remainingFraction + 0.05
        ) {
          return true;
        }
      }
    }
    return false;
  }

  function normalizeGroupsForCache(groups) {
    if (!Array.isArray(groups)) return [];
    return groups
      .filter((g) => g && typeof g === 'object')
      .map((g) => ({
        displayName: String(g.displayName || '').trim(),
        description: String(g.description || '').trim(),
        buckets: Array.isArray(g.buckets)
          ? g.buckets
              .filter((b) => b && typeof b === 'object')
              .map((b) => ({
                bucketId: String(b.bucketId || '').trim(),
                displayName: String(b.displayName || '').trim(),
                window: String(b.window || '').trim(),
                remainingFraction: readBucketRemainingFraction(b),
                resetSec: readResetSec(b.resetTime ?? b.resetSec)
              }))
          : []
      }));
  }

  function resolveCompactRingModel(globalGroup, isZh = true) {
    const weekBucket = getBucketByWindow(globalGroup, 'weekly');
    const fiveBucket = getBucketByWindow(globalGroup, '5h');
    const remWeekly = weekBucket ? calcRemainingPct(weekBucket.remainingFraction, false) : null;
    const rem5h = fiveBucket ? calcRemainingPct(fiveBucket.remainingFraction, false) : null;

    if (rem5h !== null && remWeekly !== null) {
      return {
        mode: 'dual',
        outerPct: rem5h,
        innerPct: remWeekly,
        segments: [
          { key: '5h', pct: rem5h },
          { key: '7d', pct: remWeekly }
        ]
      };
    }
    if (remWeekly !== null) {
      return {
        mode: 'single',
        outerPct: remWeekly,
        innerPct: null,
        segments: [{ key: '7d', pct: remWeekly }]
      };
    }
    if (rem5h !== null) {
      return {
        mode: 'single',
        outerPct: rem5h,
        innerPct: null,
        segments: [{ key: '5h', pct: rem5h }]
      };
    }
    const buckets = Array.isArray(globalGroup?.buckets) ? globalGroup.buckets : [];
    for (let i = 0; i < buckets.length; i++) {
      const b = buckets[i];
      const pct = calcRemainingPct(b?.remainingFraction, false);
      if (pct !== null) {
        return {
          mode: 'single',
          outerPct: pct,
          innerPct: null,
          segments: [{ key: b.displayName || (isZh ? '配额' : 'Quota'), pct }]
        };
      }
    }
    return { mode: 'empty', outerPct: null, innerPct: null, segments: [] };
  }

  function encodePrefsCookieValue(prefsObj, updatedAtSec = 0) {
    const style = normalizeQuotaBarStyleValue(prefsObj?.style);
    const click = normalizeQuotaBarClickValue(prefsObj?.click);
    const reset5h = normalizeQuotaBarReset5hValue(prefsObj?.reset5h) ? '1' : '0';
    const cardFade = normalizeQuotaBarCardFadeValue(prefsObj?.cardFade) ? '1' : '0';
    const rawTs = Number(updatedAtSec);
    const ts = Number.isFinite(rawTs) && rawTs > 0 ? Math.floor(rawTs) : 0;
    return `${style}|${click}|${reset5h}|${ts}|${cardFade}`;
  }

  function parsePrefsCookieString(cookieStr, key = 'ag_qb_prefs') {
    const src = String(cookieStr || '');
    if (!src) return null;
    const partsList = src.split(';');
    let rawVal = null;
    for (let i = 0; i < partsList.length; i++) {
      const item = partsList[i].trim();
      if (!item) continue;
      const eq = item.indexOf('=');
      if (eq <= 0) continue;
      if (item.slice(0, eq).trim() === key) {
        rawVal = item.slice(eq + 1).trim();
        break;
      }
    }
    if (rawVal === null || rawVal === '') return null;
    let decoded = rawVal;
    try {
      decoded = decodeURIComponent(rawVal);
    } catch (e) {}
    const fields = decoded.split('|');
    if (fields.length !== 3 && fields.length !== 4 && fields.length !== 5) return null;
    if (!fields[0] || !fields[1] || (fields[2] !== '0' && fields[2] !== '1')) return null;
    let updatedAt = 0;
    if (fields.length >= 4) {
      if (!/^\d+$/.test(fields[3])) return null;
      const n = Number(fields[3]);
      updatedAt = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
    }
    let cardFade;
    if (fields.length === 5) {
      if (fields[4] !== '0' && fields[4] !== '1') return null;
      cardFade = fields[4] === '1';
    }
    const parsed = {
      style: normalizeQuotaBarStyleValue(fields[0]),
      click: normalizeQuotaBarClickValue(fields[1]),
      reset5h: fields[2] === '1',
      updatedAt
    };
    if (cardFade !== undefined) parsed.cardFade = cardFade;
    return parsed;
  }

  function mergeStoredPrefs(localParsed, cookieParsed, defaults = {}) {
    const def = {
      style: normalizeQuotaBarStyleValue(defaults?.style),
      click: normalizeQuotaBarClickValue(defaults?.click),
      reset5h: normalizeQuotaBarReset5hValue(defaults?.reset5h),
      cardFade: normalizeQuotaBarCardFadeValue(defaults?.cardFade)
    };
    const normalizeEntry = (entry) => {
      if (!entry || typeof entry !== 'object') return null;
      const rawTs = Number(entry.updatedAt);
      return {
        style: entry.style !== undefined ? normalizeQuotaBarStyleValue(entry.style) : def.style,
        click: entry.click !== undefined ? normalizeQuotaBarClickValue(entry.click) : def.click,
        reset5h: entry.reset5h !== undefined ? normalizeQuotaBarReset5hValue(entry.reset5h) : def.reset5h,
        cardFade: entry.cardFade !== undefined ? normalizeQuotaBarCardFadeValue(entry.cardFade) : def.cardFade,
        updatedAt: Number.isFinite(rawTs) && rawTs > 0 ? Math.floor(rawTs) : 0
      };
    };

    const localEntry = normalizeEntry(localParsed);
    const cookieEntry = normalizeEntry(cookieParsed);

    if (localEntry && cookieEntry) {
      if (cookieEntry.updatedAt > localEntry.updatedAt) {
        return {
          prefs: {
            style: cookieEntry.style,
            click: cookieEntry.click,
            reset5h: cookieEntry.reset5h,
            cardFade: cookieEntry.cardFade
          },
          source: 'cookie',
          updatedAt: cookieEntry.updatedAt,
          needsLocalBackfill: true,
          needsCookieBackfill: false
        };
      }
      const sameVals =
        localEntry.style === cookieEntry.style &&
        localEntry.click === cookieEntry.click &&
        localEntry.reset5h === cookieEntry.reset5h &&
        localEntry.cardFade === cookieEntry.cardFade;
      return {
        prefs: {
          style: localEntry.style,
          click: localEntry.click,
          reset5h: localEntry.reset5h,
          cardFade: localEntry.cardFade
        },
        source: 'local',
        updatedAt: Math.max(localEntry.updatedAt, cookieEntry.updatedAt),
        needsLocalBackfill: false,
        needsCookieBackfill: !sameVals || localEntry.updatedAt > cookieEntry.updatedAt
      };
    }

    if (localEntry) {
      return {
        prefs: {
          style: localEntry.style,
          click: localEntry.click,
          reset5h: localEntry.reset5h,
          cardFade: localEntry.cardFade
        },
        source: 'local',
        updatedAt: localEntry.updatedAt,
        needsLocalBackfill: false,
        needsCookieBackfill: true
      };
    }

    if (cookieEntry) {
      return {
        prefs: {
          style: cookieEntry.style,
          click: cookieEntry.click,
          reset5h: cookieEntry.reset5h,
          cardFade: cookieEntry.cardFade
        },
        source: 'cookie',
        updatedAt: cookieEntry.updatedAt,
        needsLocalBackfill: true,
        needsCookieBackfill: false
      };
    }

    return {
      prefs: def,
      source: 'default',
      updatedAt: 0,
      needsLocalBackfill: false,
      needsCookieBackfill: false
    };
  }
  /* QUOTA_BAR_LOGIC_END */

  const SETTINGS_UI_STRINGS = {
    'zh-CN': {
      styleLabel: '配额样式',
      reset5hLabel: '同时展示 5h 倒计时',
      reset5hDesc: '不勾选时仅显示周限额倒计时，5h 剩余 ≤25% 时自动切换',
      cardFadeLabel: '卡片褪色',
      cardFadeDesc: '开启褪色时卡片不干扰用户注意力，关闭时恢复色泽，更清晰可见',
      smartRefreshLabel: '按消耗自动刷新',
      smartRefreshDesc: '关闭时，除客户端启动首次同步外仅在点击或悬停卡片时查询；开启后，在长任务或大量 Token 消耗结束后额外自动查询一次官方配额',
      styleBar: '进度条',
      styleRing: '圆环',
      styleCompact: '极简',
      styleBarTip: '双圆角进度条（点击激活查询，悬停查看各池详情；窄边栏自动缩为双圆环）',
      styleRingTip: '左右并列双圆环配额指示器（点击激活查询，悬停查看各池详情）',
      styleCompactTip: '极简单行同心双环（与系统设置齐平，点击激活查询，悬停查看各池详情）'
    },
    ja: {
      styleLabel: 'クォータ表示',
      reset5hLabel: '5時間リセットも同時表示',
      reset5hDesc: 'オフ時は週間リセットのみ表示（5時間残量 ≤25% で自動切替）',
      cardFadeLabel: 'カードフェード',
      cardFadeDesc: 'オン時は待機中に控えめな色調で集中を妨げず、オフ時は本来の色と視認性を保ちます',
      smartRefreshLabel: '消費量に応じた自動更新',
      smartRefreshDesc: 'オフ時は起動時の初回同期を除きカードのクリックまたはホバー時のみクォータを取得；オン時は長時間タスクや大量トークン消費の完了後にも公式CLIで1回自動取得します',
      styleBar: 'バー',
      styleRing: 'リング',
      styleCompact: 'コンパクト',
      styleBarTip: 'デュアル角丸バー（クリックで手動更新・ホバーで詳細表示）',
      styleRingTip: '左右並びリングインジケーター（クリックで手動更新・ホバーで詳細表示）',
      styleCompactTip: '1行のコンパクトなデュアルリング（クリックで手動更新・ホバーで詳細表示）'
    },
    en: {
      styleLabel: 'Quota Display',
      reset5hLabel: 'Also Show 5h Countdown',
      reset5hDesc: 'When off, shows weekly reset only; auto-switches to 5h when ≤25% left',
      cardFadeLabel: 'Card Fade',
      cardFadeDesc: 'Dims the resting card to stay out of your way; turn off to restore full color and clarity',
      smartRefreshLabel: 'Smart Auto-Refresh on Usage',
      smartRefreshDesc: 'When off, queries quota once on client startup and otherwise only on card click or hover; when on, also triggers a single official CLI query after a long task or heavy token usage finishes',
      styleBar: 'Bar',
      styleRing: 'Ring',
      styleCompact: 'Compact',
      styleBarTip: 'Dual rounded bars (click to query, hover for all pools; auto dual-ring when narrow)',
      styleRingTip: 'Side-by-side dual-ring indicator (click to query, hover for all pools)',
      styleCompactTip: 'Minimal single-row dual ring (click to query, hover for all pools)'
    }
  };

  function getCurrentLang() {
    try {
      const attr = String(document.documentElement?.getAttribute('data-ag-lang') || '').trim();
      if (attr) {
        const low = attr.toLowerCase();
        if (low === 'en') return 'en';
        if (low.startsWith('ja')) return 'ja';
        if (low.startsWith('zh')) return 'zh-CN';
      }
    } catch (e) {}
    if (ctx?.modules?.i18n === false) return 'en';
    const inst = String(ctx?.config?.installedLocale || 'zh-CN').trim().toLowerCase();
    if (inst === 'none') return 'en';
    if (inst.startsWith('ja')) return 'ja';
    return 'zh-CN';
  }

  function isZhLang() {
    return getCurrentLang() === 'zh-CN';
  }

  function getQbStrings() {
    const lang = getCurrentLang();
    return SETTINGS_UI_STRINGS[lang] || SETTINGS_UI_STRINGS.en;
  }

  function readPrefsFromLocalStorage() {
    try {
      const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function readPrefsFromCookie() {
    try {
      if (typeof document === 'undefined' || typeof document.cookie !== 'string') return null;
      return parsePrefsCookieString(document.cookie, PREFS_COOKIE_KEY);
    } catch (e) {
      return null;
    }
  }

  function writePrefsToLocalStorage(nextPrefs, updatedAt = 0) {
    try {
      window.localStorage.setItem(
        PREFS_STORAGE_KEY,
        JSON.stringify({
          style: normalizeQuotaBarStyleValue(nextPrefs.style),
          click: normalizeQuotaBarClickValue(nextPrefs.click),
          reset5h: normalizeQuotaBarReset5hValue(nextPrefs.reset5h),
          cardFade: normalizeQuotaBarCardFadeValue(nextPrefs.cardFade),
          updatedAt: updatedAt > 0 ? updatedAt : Math.floor(Date.now() / 1000)
        })
      );
    } catch (e) {}
  }

  function writePrefsToCookie(nextPrefs, updatedAt = 0) {
    try {
      if (typeof document === 'undefined' || typeof document.cookie !== 'string') return;
      const val = encodePrefsCookieValue(nextPrefs, updatedAt);
      const isHttps = typeof window !== 'undefined' && window.location?.protocol === 'https:';
      const secureAttr = isHttps ? '; Secure' : '';
      document.cookie = `${PREFS_COOKIE_KEY}=${val}; Path=/; Max-Age=${PREFS_COOKIE_MAX_AGE_SEC}; SameSite=Lax${secureAttr}`;
    } catch (e) {}
  }

  function readPrefsFromStorage() {
    const cfg = ctx?.config || {};
    const defaults = {
      style: normalizeQuotaBarStyleValue(cfg.quotaBarStyle ?? window.__ag_quota_bar_style),
      click: 'refresh',
      reset5h: normalizeQuotaBarReset5hValue(cfg.quotaBarReset5h ?? window.__ag_quota_bar_reset_5h),
      cardFade: normalizeQuotaBarCardFadeValue(cfg.quotaBarCardFade ?? window.__ag_quota_bar_card_fade)
    };
    const rawLocal = readPrefsFromLocalStorage();
    const rawCookie = readPrefsFromCookie();
    const rawCookieStr = typeof document !== 'undefined' && typeof document.cookie === 'string' ? document.cookie : '';
    const legacyClickMigrated =
      (rawLocal && rawLocal.click && rawLocal.click !== 'refresh') ||
      /(?:^|;\s*)ag_qb_prefs=[^;]*\|(?:settings|popover)\|/i.test(rawCookieStr);
    const merged = mergeStoredPrefs(rawLocal, rawCookie, defaults);
    const backfillTs = merged.updatedAt > 0 ? merged.updatedAt : Math.floor(Date.now() / 1000);
    if (merged.needsCookieBackfill || legacyClickMigrated) {
      writePrefsToCookie(merged.prefs, backfillTs);
    }
    if (merged.needsLocalBackfill || legacyClickMigrated) {
      writePrefsToLocalStorage(merged.prefs, backfillTs);
    }
    return merged.prefs;
  }

  function writePrefsToStorage(nextPrefs, updatedAt = Math.floor(Date.now() / 1000)) {
    const normalized = {
      style: normalizeQuotaBarStyleValue(nextPrefs.style),
      click: normalizeQuotaBarClickValue(nextPrefs.click),
      reset5h: normalizeQuotaBarReset5hValue(nextPrefs.reset5h),
      cardFade: normalizeQuotaBarCardFadeValue(nextPrefs.cardFade)
    };
    writePrefsToLocalStorage(normalized, updatedAt);
    writePrefsToCookie(normalized, updatedAt);
  }

  let prefs = readPrefsFromStorage();
  window.__ag_quota_bar_style = prefs.style;
  window.__ag_quota_bar_click = prefs.click;
  window.__ag_quota_bar_reset_5h = prefs.reset5h;
  window.__ag_quota_bar_card_fade = prefs.cardFade;

  function getStylePref() {
    return normalizeQuotaBarStyleValue(prefs.style);
  }

  function getReset5hPref() {
    return normalizeQuotaBarReset5hValue(prefs.reset5h);
  }

  function getCardFadePref() {
    return normalizeQuotaBarCardFadeValue(prefs.cardFade);
  }

  function getClickPref() {
    return normalizeQuotaBarClickValue(prefs.click);
  }

  function normalizeQuotaBarSmartRefreshValue(v) {
    if (v === null || typeof v === 'object') return false;
    if (v === true || v === 1) return true;
    const s = String(v ?? '').trim().toLowerCase();
    return s === 'true' || s === '1' || s === 'on' || s === 'yes';
  }

  function getSmartRefreshPref() {
    if (typeof window.__ag_quota_smart_refresh === 'boolean') {
      return window.__ag_quota_smart_refresh;
    }
    return normalizeQuotaBarSmartRefreshValue(ctx?.config?.quotaBarSmartRefresh);
  }

  function collectQuotaResetSecsSnapshot() {
    const out = [];
    const groups = Array.isArray(quotaState?.groups) ? quotaState.groups : [];
    for (let i = 0; i < groups.length; i++) {
      const buckets = Array.isArray(groups[i]?.buckets) ? groups[i].buckets : [];
      for (let j = 0; j < buckets.length; j++) {
        const b = buckets[j];
        const rSec = readResetSec(b?.resetSec ?? b?.resetTime ?? b);
        if (typeof rSec === 'number' && rSec > 86400 && !out.includes(rSec)) {
          out.push(rSec);
        }
      }
    }
    return out;
  }

  function reportQuotaVisibilityToDaemon(forceVisibleOverride = null) {
    if (typeof window.__agReportQuotaVisibility !== 'function') return false;
    const visible =
      typeof forceVisibleOverride === 'boolean'
        ? forceVisibleOverride
        : Boolean(!disposed && !document.hidden && document.visibilityState === 'visible');
    try {
      window.__agReportQuotaVisibility(
        JSON.stringify({
          visible,
          cachedUpdatedAtSec: Number(quotaState?.updatedAtSec) || 0,
          resetSecs: collectQuotaResetSecsSnapshot()
        })
      );
      if (forceVisibleOverride !== false) {
        initialVisibilityReportedToDaemon = true;
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function setSmartRefreshPref(nextVal, persist = true) {
    const wantOn = normalizeQuotaBarSmartRefreshValue(nextVal);
    if (typeof window.__ag_set_host_quota_smart_refresh === 'function') {
      window.__ag_set_host_quota_smart_refresh(wantOn, persist);
    } else {
      window.__ag_quota_smart_refresh = wantOn;
      if (ctx?.config && typeof ctx.config === 'object') {
        ctx.config.quotaBarSmartRefresh = wantOn;
      }
      if (persist && typeof window.__agSetQuotaSmartRefresh === 'function') {
        try {
          window.__agSetQuotaSmartRefresh(wantOn ? 'true' : 'false');
        } catch (e) {}
      }
      syncAppearanceQuotaSettingsRows();
    }
    if (wantOn) {
      reportQuotaVisibilityToDaemon();
    }
  }

  function getHooks() {
    const h = window.__agQuotaBarHooks;
    return h && typeof h === 'object' ? h : {};
  }

  let disposed = false;
  let initialHookSynced = false;
  let initialVisibilityReportedToDaemon = false;
  let pendingDomReadyHandler = null;
  let lastFetchMs = 0;
  let isFetching = false;
  let manualIntentDuringFetch = false;
  let hasError = false;
  let lastErrorCode = null;
  let pendingOfficialQuotaReqId = null;
  let pendingOfficialQuotaTimer = null;
  let pendingOfficialQuotaResolve = null;
  let quotaState = { updatedAtSec: 0, account: null, groups: [] };
  let tooltipOpen = false;
  let tooltipPinned = false;
  let sidebarCompact = false;
  let coldBootRetries = 0;

  let coldBootTimer = null;
  let initialHookTimer = null;
  let pollTimer = null;
  let stateWatcherTimer = null;
  let hoverOpenTimer = null;
  let hoverCloseTimer = null;
  let cdToastTimer = null;
  let settingsPollTimer = null;
  let settingsRowTimer = null;
  let optTooltipTimer = null;
  let sidebarResizeObserver = null;
  let observedSidebarEl = null;

  function formatClockTime(resetSec) {
    if (typeof resetSec !== 'number' || !Number.isFinite(resetSec) || resetSec <= 0) return '';
    try {
      const d = new Date(resetSec * 1000);
      const now = new Date();
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      const sameDay =
        d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth() &&
        d.getDate() === now.getDate();
      if (sameDay) return `${hh}:${mm}`;
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${m}/${day} ${hh}:${mm}`;
    } catch (e) {
      return '';
    }
  }

  function formatUpdatedClock(updatedAtSec, nowMs, isZh) {
    if (!updatedAtSec || !Number.isFinite(updatedAtSec)) return '';
    const diffSec = Math.max(0, Math.floor(nowMs / 1000 - updatedAtSec));
    if (diffSec < 15) return isZh ? '刚刚手动查询' : 'Manual · just now';
    if (diffSec < 60) return isZh ? `${diffSec}秒前手动查询` : `Manual · ${diffSec}s ago`;
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return isZh ? `${mins}分钟前手动查询` : `Manual · ${mins}m ago`;
    const hours = Math.floor(mins / 60);
    return isZh ? `${hours}小时前手动查询` : `Manual · ${hours}h ago`;
  }

  function buildRingSvg(outerPct, innerPct, sizePx = 16, opts = null) {
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const compactPalette = Boolean(opts?.compactPalette);
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', compactPalette ? 'ag-qb-ring-svg ag-qb-compact-ring-svg' : 'ag-qb-ring-svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', String(sizePx));
    svg.setAttribute('height', String(sizePx));
    svg.setAttribute('aria-hidden', 'true');

    const addRing = (radius, strokeWidth, pct, slot) => {
      const track = document.createElementNS(SVG_NS, 'circle');
      track.setAttribute('class', 'ag-qb-ring-track');
      track.setAttribute('cx', '8');
      track.setAttribute('cy', '8');
      track.setAttribute('r', String(radius));
      track.setAttribute('stroke-width', String(strokeWidth));
      svg.appendChild(track);

      if (typeof pct === 'number' && Number.isFinite(pct) && pct > 0) {
        const C = 2 * Math.PI * radius;
        const offset = C * (1 - Math.max(0, Math.min(100, pct)) / 100);
        const arc = document.createElementNS(SVG_NS, 'circle');
        arc.setAttribute('class', 'ag-qb-ring-arc');
        arc.setAttribute('data-level', levelOfRemaining(pct));
        if (slot) arc.setAttribute('data-ring-slot', slot);
        arc.setAttribute('cx', '8');
        arc.setAttribute('cy', '8');
        arc.setAttribute('r', String(radius));
        arc.setAttribute('stroke-width', String(strokeWidth));
        arc.setAttribute('stroke-dasharray', C.toFixed(3));
        arc.setAttribute('stroke-dashoffset', offset.toFixed(3));
        arc.setAttribute('transform', 'rotate(-90 8 8)');
        svg.appendChild(arc);
      }
    };

    let effOuter = outerPct;
    let effInner = innerPct;
    if ((effOuter === null || effOuter === undefined) && effInner !== null && effInner !== undefined) {
      effOuter = effInner;
      effInner = null;
    }

    if (effInner === null || effInner === undefined) {
      addRing(compactPalette ? 5.9 : 5.8, compactPalette ? 1.95 : 2.2, effOuter, 'outer');
    } else if (compactPalette) {
      addRing(6.3, 1.85, effOuter, 'outer');
      addRing(3.5, 1.7, effInner, 'inner');
    } else {
      addRing(6.2, 2.0, effOuter, 'outer');
      addRing(3.5, 1.9, effInner, 'inner');
    }
    return svg;
  }

  function buildRefreshIconSvg() {
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '13');
    svg.setAttribute('height', '13');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const p1 = document.createElementNS(SVG_NS, 'path');
    p1.setAttribute('d', 'M21 12a9 9 0 1 1-2.64-6.36');
    const p2 = document.createElementNS(SVG_NS, 'polyline');
    p2.setAttribute('points', '21 3 21 9 15 9');
    svg.appendChild(p1);
    svg.appendChild(p2);
    return svg;
  }

  function readCacheFromStorage() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.groups)) return null;
      return {
        updatedAtSec: Number(parsed.updatedAtSec) || 0,
        account: parsed.account && typeof parsed.account === 'object' ? parsed.account : null,
        groups: normalizeGroupsForCache(parsed.groups)
      };
    } catch (e) {
      return null;
    }
  }

  function writeCacheToStorage(state) {
    try {
      const safePayload = {
        v: 1,
        updatedAtSec: Number(state.updatedAtSec) || Math.floor(Date.now() / 1000),
        account: state.account || null,
        groups: normalizeGroupsForCache(state.groups)
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(safePayload));
    } catch (e) {}
  }

  function readActiveModelName() {
    try {
      const trigger = document.querySelector('[data-testid="model-selector-trigger"]');
      if (!trigger) return '';
      return String(trigger.textContent || '').replace(/\s+/g, ' ').trim();
    } catch (e) {
      return '';
    }
  }

  function notifyQuotaUpdatedHook(rawGroups = null) {
    const hooks = getHooks();
    if (typeof hooks.onQuotaUpdated !== 'function') return;
    try {
      hooks.onQuotaUpdated({
        account: null,
        rawAccountStatus: null,
        groups: quotaState.groups,
        rawGroups,
        nowSec: Math.floor(Date.now() / 1000)
      });
    } catch (e) {}
  }

  function adoptFreshStorageCacheIfNewer() {
    const fresh = readCacheFromStorage();
    if (!fresh) return false;
    const freshMs = fresh.updatedAtSec ? fresh.updatedAtSec * 1000 : 0;
    if (fresh.updatedAtSec > quotaState.updatedAtSec) {
      quotaState = { updatedAtSec: fresh.updatedAtSec, account: null, groups: fresh.groups };
      hasError = false;
      lastErrorCode = null;
      if (freshMs > lastFetchMs) {
        lastFetchMs = freshMs;
      }
      renderAll();
      return true;
    }
    if (freshMs > lastFetchMs) {
      lastFetchMs = freshMs;
    }
    return false;
  }

  function applyOfficialQuotaSnapshot(payload) {
    if (disposed || !payload || typeof payload !== 'object') return false;
    const rawGroups = Array.isArray(payload.groups) ? payload.groups : [];
    const normalizedGroups = normalizeGroupsForCache(rawGroups);
    if (normalizedGroups.length === 0) return false;
    const updatedAtSec = Number(payload.updatedAtSec) || Math.floor(Date.now() / 1000);
    quotaState = {
      updatedAtSec,
      account: null,
      groups: normalizedGroups
    };
    hasError = false;
    lastErrorCode = null;
    lastFetchMs = Math.max(lastFetchMs, updatedAtSec * 1000, Date.now());
    writeCacheToStorage(quotaState);
    initialHookSynced = true;
    reportQuotaVisibilityToDaemon();
    notifyQuotaUpdatedHook(rawGroups);
    return true;
  }

  function requestOfficialQuotaViaDaemon() {
    if (typeof window.__agQueryOfficialQuota !== 'function') {
      return Promise.resolve({ ok: false, errorCode: 'binding_unavailable' });
    }
    return new Promise((resolve) => {
      if (pendingOfficialQuotaTimer) {
        clearTimeout(pendingOfficialQuotaTimer);
        pendingOfficialQuotaTimer = null;
      }
      if (pendingOfficialQuotaResolve) {
        const prevResolve = pendingOfficialQuotaResolve;
        pendingOfficialQuotaResolve = null;
        prevResolve({ ok: false, errorCode: 'superseded' });
      }
      const reqId = `qb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      pendingOfficialQuotaReqId = reqId;
      pendingOfficialQuotaResolve = resolve;
      pendingOfficialQuotaTimer = setTimeout(() => {
        pendingOfficialQuotaTimer = null;
        if (pendingOfficialQuotaReqId === reqId && pendingOfficialQuotaResolve) {
          const r = pendingOfficialQuotaResolve;
          pendingOfficialQuotaReqId = null;
          pendingOfficialQuotaResolve = null;
          r({ ok: false, errorCode: 'cli_timeout' });
        }
      }, 18000);
      try {
        window.__agQueryOfficialQuota(reqId);
      } catch (e) {
        if (pendingOfficialQuotaTimer) {
          clearTimeout(pendingOfficialQuotaTimer);
          pendingOfficialQuotaTimer = null;
        }
        pendingOfficialQuotaReqId = null;
        pendingOfficialQuotaResolve = null;
        resolve({ ok: false, errorCode: 'cli_error', error: String(e?.message || e) });
      }
    });
  }

  window.__ag_on_official_quota_result = (payload) => {
    if (disposed || !payload || typeof payload !== 'object') return;
    if (payload.reqId && payload.reqId === pendingOfficialQuotaReqId && pendingOfficialQuotaResolve) {
      if (pendingOfficialQuotaTimer) {
        clearTimeout(pendingOfficialQuotaTimer);
        pendingOfficialQuotaTimer = null;
      }
      const r = pendingOfficialQuotaResolve;
      pendingOfficialQuotaReqId = null;
      pendingOfficialQuotaResolve = null;
      r(payload);
      return;
    }
    // Cross-window broadcast from another Antigravity window's manual agy usage query
    if (payload.ok && Array.isArray(payload.groups) && payload.groups.length > 0) {
      if (applyOfficialQuotaSnapshot(payload)) {
        renderAll();
      }
    }
  };

  function hideQuotaCooldownToast() {
    if (cdToastTimer) {
      clearTimeout(cdToastTimer);
      cdToastTimer = null;
    }
    const toast = document.getElementById(CD_TOAST_ID);
    if (toast) {
      toast.removeAttribute('data-visible');
    }
  }

  function showQuotaCooldownToast(message, durationMs = 1800) {
    if (disposed || !message || !document.body) return;
    let toast = document.getElementById(CD_TOAST_ID);
    if (!toast) {
      toast = document.createElement('div');
      toast.id = CD_TOAST_ID;
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      toast.setAttribute('data-ag-quota-ui', '1');
      document.body.appendChild(toast);
    }
    toast.textContent = message;

    const btn = document.getElementById(SIDEBAR_BTN_ID);
    const tt = tooltipOpen ? document.getElementById(TOOLTIP_ID) : null;
    const anchor =
      tt && tt.getAttribute('data-open') === '1' && tt.getBoundingClientRect().height > 0 ? tt : btn;
    if (anchor) {
      toast.style.visibility = 'hidden';
      toast.setAttribute('data-visible', '1');
      const ar = anchor.getBoundingClientRect();
      const tr = toast.getBoundingClientRect();
      const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
      const vh = window.innerHeight || document.documentElement.clientHeight || 800;
      let left = sidebarCompact && anchor === btn ? ar.right + 10 : ar.left;
      let top = sidebarCompact && anchor === btn ? ar.top + (ar.height - tr.height) / 2 : ar.top - tr.height - 8;
      if (top < 10) top = ar.bottom + 8;
      left = Math.max(10, Math.min(left, vw - tr.width - 10));
      top = Math.max(10, Math.min(top, vh - tr.height - 10));
      toast.style.left = `${Math.round(left)}px`;
      toast.style.top = `${Math.round(top)}px`;
      toast.style.visibility = '';
    } else {
      toast.setAttribute('data-visible', '1');
    }

    if (cdToastTimer) clearTimeout(cdToastTimer);
    cdToastTimer = setTimeout(() => {
      cdToastTimer = null;
      hideQuotaCooldownToast();
    }, Math.max(1200, Number(durationMs) || 1800));
  }

  async function fetchQuota(force = false, opts = {}) {
    // Hard guard: only explicit user-initiated clicks or intentional hover may query the official `agy usage --json` CLI
    if (!opts || opts.manual !== true) return;
    if (disposed) return;
    const isHoverTrigger = opts.trigger === 'hover';
    const isZh = isZhLang();
    if (isFetching) {
      if (!isHoverTrigger) {
        manualIntentDuringFetch = true;
        showQuotaCooldownToast(isZh ? '正在通过官方接口查询配额，请稍候…' : 'Querying quotas via official CLI…');
      }
      return;
    }
    const now = Date.now();
    const cooldownMs = isHoverTrigger ? HOVER_REFRESH_COOLDOWN_MS : MANUAL_COOLDOWN_MS;
    if (quotaState.groups.length > 0 && lastFetchMs > 0 && now - lastFetchMs < cooldownMs) {
      if (!isHoverTrigger) {
        const remCd = Math.max(1, Math.ceil((MANUAL_COOLDOWN_MS - (now - lastFetchMs)) / 1000));
        manualCooldownNoticeUntil = now + 2200;
        showQuotaCooldownToast(isZh ? `冷却中 · ${remCd}s 后可再次查询` : `Cooldown · retry in ${remCd}s`);
        renderAll();
        setTimeout(() => { if (!disposed) renderAll(); }, 2300);
      }
      return;
    }

    isFetching = true;
    manualIntentDuringFetch = false;
    lastErrorCode = null;
    renderAll();
    const notifyQuotaErrorToast = (code) => {
      const zhNow = isZhLang();
      if (code === 'cli_outdated') {
        showQuotaCooldownToast(
          zhNow
            ? '官方 agy 版本过旧（需 >= 1.5.22），请在终端运行 agy update'
            : 'Official agy CLI outdated (>= 1.5.22) · run: agy update',
          3600
        );
      } else if (code === 'cli_not_found') {
        showQuotaCooldownToast(
          zhNow ? '未检测到官方 agy CLI · 请先安装 agy CLI' : 'Official agy CLI not found · install agy CLI first',
          3200
        );
      } else if (code === 'cli_not_logged_in') {
        showQuotaCooldownToast(
          zhNow ? '官方 agy CLI 未登录 · 请先在终端登录账号' : 'Official agy CLI not signed in · sign in via terminal',
          3200
        );
      } else if (code === 'cli_timeout') {
        showQuotaCooldownToast(
          zhNow ? '官方 agy 查询超时，请稍后重试' : 'Official agy CLI query timed out, retry later',
          2600
        );
      } else if (code !== 'superseded' && code !== 'disposed') {
        showQuotaCooldownToast(
          zhNow ? '官方 agy 查询失败，请检查 CLI 状态后重试' : 'Official agy CLI query failed, check CLI and retry',
          2600
        );
      }
    };
    try {
      const res = await requestOfficialQuotaViaDaemon();
      if (res && res.ok && applyOfficialQuotaSnapshot(res)) {
        // applied & persisted
      } else {
        lastErrorCode = res?.errorCode || 'cli_error';
        hasError = quotaState.groups.length === 0;
        if (!isHoverTrigger || manualIntentDuringFetch) {
          notifyQuotaErrorToast(lastErrorCode);
        }
      }
    } catch (e) {
      lastErrorCode = 'cli_error';
      hasError = quotaState.groups.length === 0;
      if (!isHoverTrigger || manualIntentDuringFetch) {
        notifyQuotaErrorToast(lastErrorCode);
      }
    } finally {
      isFetching = false;
      manualIntentDuringFetch = false;
      renderAll();
    }
  }

  function scheduleColdBootRetry() {
    // Disabled in manual click-to-query mode (zero automatic requests)
  }

  function openModelsSettingsTab() {
    if (settingsPollTimer) {
      clearTimeout(settingsPollTimer);
      settingsPollTimer = null;
    }
    const findVisibleModal = () => {
      const containers = document.querySelectorAll('.settings-modal-container');
      for (let i = 0; i < containers.length; i++) {
        const c = containers[i];
        const backdrop = c.closest('.settings-modal-backdrop');
        if (backdrop && backdrop.getAttribute('aria-hidden') === 'true') continue;
        if (backdrop && backdrop.classList.contains('animate-modalFadeOut')) continue;
        if (c.classList.contains('animate-modalScaleOut')) continue;
        const r = c.getBoundingClientRect();
        if (r.width > 200 && r.height > 200) return c;
      }
      return null;
    };
    const findModelsNavItem = (modal) => {
      if (!modal) return null;
      // Antigravity 2.43.0+ split `Models & Usage` into `Models` and `Usage`, moving plan, credits & quota into `Usage`
      const usageExact =
        modal.querySelector('[data-testid="settings-nav-item-Usage"]') ||
        modal.querySelector('[data-testid="settings-nav-item-usage"]');
      if (usageExact) return usageExact;
      const modelsExact =
        modal.querySelector('[data-testid="settings-nav-item-Models"]') ||
        modal.querySelector('[data-testid="settings-nav-item-models"]');
      if (modelsExact) return modelsExact;
      const items = modal.querySelectorAll('[data-testid^="settings-nav-item-"]');
      for (let i = 0; i < items.length; i++) {
        const el = items[i];
        const text = `${el.getAttribute('data-testid') || ''} ${el.textContent || ''}`;
        if (/\busage\b|用量/i.test(text)) return el;
      }
      for (let i = 0; i < items.length; i++) {
        const el = items[i];
        const text = `${el.getAttribute('data-testid') || ''} ${el.textContent || ''}`;
        if (/models|模型/i.test(text)) return el;
      }
      return null;
    };
    const activateItem = (item) => {
      if (!item) return;
      const clickTarget = item.querySelector('button') || item;
      clickTarget.click();
    };
    const existingModal = findVisibleModal();
    const existingNav = findModelsNavItem(existingModal);
    if (existingNav) {
      activateItem(existingNav);
      return;
    }
    const settingsBtn = document.querySelector('[data-testid="settings-button"]');
    if (!settingsBtn) return;
    settingsBtn.click();
    let tries = 0;
    const step = () => {
      if (disposed) return;
      const modal = findVisibleModal();
      const target = findModelsNavItem(modal);
      if (target) {
        settingsPollTimer = setTimeout(() => {
          settingsPollTimer = null;
          if (!disposed) {
            const liveModal = findVisibleModal() || modal;
            activateItem(findModelsNavItem(liveModal) || target);
          }
        }, 60);
        return;
      }
      if (++tries < 30) {
        settingsPollTimer = setTimeout(step, 80);
      } else {
        settingsPollTimer = null;
      }
    };
    settingsPollTimer = setTimeout(step, 80);
  }

  function hideOptTooltip() {
    if (optTooltipTimer) {
      clearTimeout(optTooltipTimer);
      optTooltipTimer = null;
    }
    const tt = document.getElementById('ag-theme-btn-tooltip');
    if (tt) tt.removeAttribute('data-visible');
  }

  function scheduleOptTooltip(anchorBtn, getText) {
    hideOptTooltip();
    optTooltipTimer = setTimeout(() => {
      optTooltipTimer = null;
      if (disposed || !anchorBtn || !anchorBtn.isConnected || !document.body) return;
      let tt = document.getElementById('ag-theme-btn-tooltip');
      if (!tt) {
        tt = document.createElement('div');
        tt.id = 'ag-theme-btn-tooltip';
        tt.setAttribute('role', 'tooltip');
        document.body.appendChild(tt);
      }
      tt.textContent = typeof getText === 'function' ? getText() : String(getText || '');
      const r = anchorBtn.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      tt.style.left = `${Math.round(r.left + r.width / 2)}px`;
      tt.style.top = `${Math.round(r.top - 7)}px`;
      tt.setAttribute('data-visible', '1');
    }, 260);
  }

  function findAppearanceThemeGroup() {
    const marked = document.querySelector('[data-slot="toggle-group"][data-ag-theme-toggle-group="1"]');
    if (marked) return marked;
    const groups = document.querySelectorAll('.agy-card [data-slot="toggle-group"]');
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      if (g.querySelector('button[data-ag-native-theme-slot="light"]')) return g;
      if (g.getAttribute('data-ag-theme-toggle-group') === '0') continue;
      const btns = g.querySelectorAll('button');
      if (btns.length >= 3) {
        const joined = Array.from(btns)
          .map((b) => String(b.getAttribute('aria-label') || ''))
          .join('|');
        if (/light|dark|system|浅色|深色|跟随系统|ライト|ダーク/i.test(joined)) return g;
      }
    }
    return null;
  }

  function syncAppearanceQuotaSettingsRows() {
    const qbStrings = getQbStrings();
    const curStyle = getStylePref();
    const curReset5h = getReset5hPref();
    const curCardFade = getCardFadePref();

    const styleRows = document.querySelectorAll('[data-ag-quota-style-row="1"]');
    for (let i = 0; i < styleRows.length; i++) {
      const row = styleRows[i];
      const lbl = row.querySelector('[data-ag-quota-style-row-label="1"]');
      if (lbl && lbl.textContent !== qbStrings.styleLabel) lbl.textContent = qbStrings.styleLabel;
      const grp = row.querySelector('[data-ag-quota-style-group="1"]');
      if (grp) {
        if (grp.getAttribute('data-ag-active-val') !== curStyle) grp.setAttribute('data-ag-active-val', curStyle);
        const btns = grp.querySelectorAll('button[data-ag-qb-opt-btn]');
        for (let j = 0; j < btns.length; j++) {
          const b = btns[j];
          const v = b.getAttribute('data-ag-qb-opt-btn');
          const on = v === curStyle;
          if (b.getAttribute('aria-pressed') !== String(on)) b.setAttribute('aria-pressed', String(on));
          const wantText =
            v === 'compact' ? qbStrings.styleCompact : v === 'ring' ? qbStrings.styleRing : qbStrings.styleBar;
          const wantTip =
            v === 'compact' ? qbStrings.styleCompactTip : v === 'ring' ? qbStrings.styleRingTip : qbStrings.styleBarTip;
          if (b.textContent !== wantText) b.textContent = wantText;
          if (b.getAttribute('aria-label') !== wantTip) b.setAttribute('aria-label', wantTip);
        }
      }
    }

    document.querySelectorAll('[data-ag-quota-click-row="1"]').forEach((el) => el.remove());

    const reset5hRows = document.querySelectorAll('[data-ag-quota-reset5h-row="1"]');
    for (let i = 0; i < reset5hRows.length; i++) {
      const row = reset5hRows[i];
      const lbl = row.querySelector('[data-ag-quota-reset5h-row-label="1"]');
      if (lbl && lbl.textContent !== qbStrings.reset5hLabel) lbl.textContent = qbStrings.reset5hLabel;
      const desc = row.querySelector('[data-ag-quota-reset5h-row-desc="1"]');
      if (desc && desc.textContent !== qbStrings.reset5hDesc) desc.textContent = qbStrings.reset5hDesc;
      const sw = row.querySelector('[data-ag-qb-reset5h-switch="1"]');
      if (sw) {
        if (sw.getAttribute('aria-checked') !== String(curReset5h)) sw.setAttribute('aria-checked', String(curReset5h));
        if (sw.getAttribute('aria-label') !== qbStrings.reset5hLabel) sw.setAttribute('aria-label', qbStrings.reset5hLabel);
      }
    }

    const fadeRows = document.querySelectorAll('[data-ag-quota-fade-row="1"]');
    for (let i = 0; i < fadeRows.length; i++) {
      const row = fadeRows[i];
      const lbl = row.querySelector('[data-ag-quota-fade-row-label="1"]');
      if (lbl && lbl.textContent !== qbStrings.cardFadeLabel) lbl.textContent = qbStrings.cardFadeLabel;
      const desc = row.querySelector('[data-ag-quota-fade-row-desc="1"]');
      if (desc && desc.textContent !== qbStrings.cardFadeDesc) desc.textContent = qbStrings.cardFadeDesc;
      const sw = row.querySelector('[data-ag-qb-fade-switch="1"]');
      if (sw) {
        if (sw.getAttribute('aria-checked') !== String(curCardFade)) sw.setAttribute('aria-checked', String(curCardFade));
        if (sw.getAttribute('aria-label') !== qbStrings.cardFadeLabel) sw.setAttribute('aria-label', qbStrings.cardFadeLabel);
      }
    }

    const curSmartRefresh = getSmartRefreshPref();
    const smartRows = document.querySelectorAll('[data-ag-quota-smart-row="1"]');
    for (let i = 0; i < smartRows.length; i++) {
      const row = smartRows[i];
      const lbl = row.querySelector('[data-ag-quota-smart-row-label="1"]');
      if (lbl && lbl.textContent !== qbStrings.smartRefreshLabel) lbl.textContent = qbStrings.smartRefreshLabel;
      const desc = row.querySelector('[data-ag-quota-smart-row-desc="1"]');
      if (desc && desc.textContent !== qbStrings.smartRefreshDesc) desc.textContent = qbStrings.smartRefreshDesc;
      const sw = row.querySelector('[data-ag-qb-smart-switch="1"]');
      if (sw) {
        if (sw.getAttribute('aria-checked') !== String(curSmartRefresh)) {
          sw.setAttribute('aria-checked', String(curSmartRefresh));
        }
        if (sw.getAttribute('aria-label') !== qbStrings.smartRefreshLabel) {
          sw.setAttribute('aria-label', qbStrings.smartRefreshLabel);
        }
      }
    }
  }

  function ensureAppearanceQuotaSettingsRows() {
    const group = findAppearanceThemeGroup();
    if (!group) return false;
    const qbThemeRow = group.closest ? group.closest('.agy-card > div') : null;
    const qbCard = qbThemeRow ? qbThemeRow.parentElement : null;
    if (!qbCard) return false;

    const sampleBtn = group.querySelector('button[data-ag-native-theme-slot="light"]') || group.querySelector('button');
    const btnClassName = sampleBtn ? sampleBtn.className : '';
    const rowClassName =
      qbThemeRow?.className || 'py-2 px-3 w-full bg-transparent flex justify-between gap-4 items-center';
    const qbStrings = getQbStrings();

    const mkSegRow = (rowAttr, labelAttr, groupAttr, initVal, initLabel, options, onSelect) => {
      const row = document.createElement('div');
      row.setAttribute(rowAttr, '1');
      row.setAttribute('data-ag-quota-ui', '1');
      row.className = rowClassName;

      const leftCol = document.createElement('div');
      leftCol.className = 'flex-1 flex flex-col gap-0.5';
      const labelInner = document.createElement('div');
      labelInner.className = 'flex items-center gap-1.5';
      const labelSpan = document.createElement('span');
      labelSpan.setAttribute(labelAttr, '1');
      labelSpan.textContent = initLabel;
      labelInner.appendChild(labelSpan);
      leftCol.appendChild(labelInner);

      const rightCol = document.createElement('div');
      rightCol.className = 'shrink-0';
      const segGroup = document.createElement('div');
      segGroup.setAttribute('data-orientation', 'horizontal');
      segGroup.setAttribute('aria-orientation', 'horizontal');
      segGroup.setAttribute('role', 'group');
      segGroup.setAttribute('data-slot', 'toggle-group');
      segGroup.setAttribute('data-ag-theme-toggle-group', '0');
      segGroup.setAttribute(groupAttr, '1');
      segGroup.setAttribute('data-ag-active-val', initVal);
      segGroup.className = group.className;

      for (let k = 0; k < options.length; k++) {
        const opt = options[k];
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('data-ag-qb-opt-btn', opt.val);
        b.setAttribute('aria-label', opt.getTip());
        b.setAttribute('aria-pressed', String(initVal === opt.val));
        b.className = btnClassName;
        b.textContent = opt.getLabel();
        b.addEventListener('mouseenter', () => {
          scheduleOptTooltip(b, opt.getTip);
        });
        b.addEventListener('mouseleave', hideOptTooltip);
        b.addEventListener('focus', () => {
          scheduleOptTooltip(b, opt.getTip);
        });
        b.addEventListener('blur', hideOptTooltip);
        b.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          onSelect(opt.val);
        });
        segGroup.appendChild(b);
      }

      rightCol.appendChild(segGroup);
      row.appendChild(leftCol);
      row.appendChild(rightCol);
      return row;
    };

    const insertQuotaSubRow = (rowEl, afterEl = null) => {
      const box =
        qbCard.querySelector(':scope > [data-ag-plugin-settings-box="1"]') ||
        (typeof window.__ag_ensure_plugin_settings_box === 'function'
          ? window.__ag_ensure_plugin_settings_box(qbCard, qbThemeRow)
          : null);
      const container = box || qbCard;
      if (afterEl && afterEl.parentElement === container) {
        if (afterEl.nextSibling) container.insertBefore(rowEl, afterEl.nextSibling);
        else container.appendChild(rowEl);
        return;
      }
      const masterRow = container.querySelector('[data-ag-quota-enable-row="1"]');
      if (masterRow && masterRow.parentElement === container) {
        if (masterRow.nextSibling) container.insertBefore(rowEl, masterRow.nextSibling);
        else container.appendChild(rowEl);
        return;
      }
      container.appendChild(rowEl);
    };

    if (!qbCard.querySelector('[data-ag-quota-style-row="1"]')) {
      const curStyle = getStylePref();
      const styleRow = mkSegRow(
        'data-ag-quota-style-row',
        'data-ag-quota-style-row-label',
        'data-ag-quota-style-group',
        curStyle,
        qbStrings.styleLabel,
        [
          {
            val: 'bar',
            getLabel: () => getQbStrings().styleBar,
            getTip: () => getQbStrings().styleBarTip
          },
          {
            val: 'ring',
            getLabel: () => getQbStrings().styleRing,
            getTip: () => getQbStrings().styleRingTip
          },
          {
            val: 'compact',
            getLabel: () => getQbStrings().styleCompact,
            getTip: () => getQbStrings().styleCompactTip
          }
        ],
        (val) => {
          setQuotaBarPrefs({ style: val }, true);
        }
      );
      insertQuotaSubRow(styleRow);
    }

    qbCard.querySelectorAll('[data-ag-quota-click-row="1"]').forEach((el) => el.remove());

    if (!qbCard.querySelector('[data-ag-quota-reset5h-row="1"]')) {
      const curReset5h = getReset5hPref();
      const reset5hRow = document.createElement('div');
      reset5hRow.setAttribute('data-ag-quota-reset5h-row', '1');
      reset5hRow.setAttribute('data-ag-quota-ui', '1');
      reset5hRow.className = rowClassName;

      const leftCol = document.createElement('div');
      leftCol.className = 'flex-1 flex flex-col gap-0.5';
      const labelInner = document.createElement('div');
      labelInner.className = 'flex items-center gap-1.5';
      const labelSpan = document.createElement('span');
      labelSpan.setAttribute('data-ag-quota-reset5h-row-label', '1');
      labelSpan.textContent = qbStrings.reset5hLabel;
      labelInner.appendChild(labelSpan);
      const descSpan = document.createElement('span');
      descSpan.className = 'ag-qb-row-desc';
      descSpan.setAttribute('data-ag-quota-reset5h-row-desc', '1');
      descSpan.textContent = qbStrings.reset5hDesc;
      leftCol.appendChild(labelInner);
      leftCol.appendChild(descSpan);

      const rightCol = document.createElement('div');
      rightCol.className = 'shrink-0 flex items-center';
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.setAttribute('role', 'switch');
      sw.setAttribute('data-ag-qb-reset5h-switch', '1');
      sw.setAttribute('aria-checked', String(curReset5h));
      sw.setAttribute('aria-label', qbStrings.reset5hLabel);
      const thumb = document.createElement('span');
      thumb.className = 'ag-qb-switch-thumb';
      sw.appendChild(thumb);
      sw.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const nextVal = !getReset5hPref();
        setQuotaBarPrefs({ reset5h: nextVal }, true);
      });
      rightCol.appendChild(sw);

      reset5hRow.appendChild(leftCol);
      reset5hRow.appendChild(rightCol);
      insertQuotaSubRow(reset5hRow, qbCard.querySelector('[data-ag-quota-style-row="1"]'));
    }

    if (!qbCard.querySelector('[data-ag-quota-fade-row="1"]')) {
      const curCardFade = getCardFadePref();
      const fadeRow = document.createElement('div');
      fadeRow.setAttribute('data-ag-quota-fade-row', '1');
      fadeRow.setAttribute('data-ag-quota-ui', '1');
      fadeRow.className = rowClassName;

      const leftCol = document.createElement('div');
      leftCol.className = 'flex-1 flex flex-col gap-0.5';
      const labelInner = document.createElement('div');
      labelInner.className = 'flex items-center gap-1.5';
      const labelSpan = document.createElement('span');
      labelSpan.setAttribute('data-ag-quota-fade-row-label', '1');
      labelSpan.textContent = qbStrings.cardFadeLabel;
      labelInner.appendChild(labelSpan);
      const descSpan = document.createElement('span');
      descSpan.className = 'ag-qb-row-desc';
      descSpan.setAttribute('data-ag-quota-fade-row-desc', '1');
      descSpan.textContent = qbStrings.cardFadeDesc;
      leftCol.appendChild(labelInner);
      leftCol.appendChild(descSpan);

      const rightCol = document.createElement('div');
      rightCol.className = 'shrink-0 flex items-center';
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.setAttribute('role', 'switch');
      sw.setAttribute('data-ag-qb-fade-switch', '1');
      sw.setAttribute('aria-checked', String(curCardFade));
      sw.setAttribute('aria-label', qbStrings.cardFadeLabel);
      const thumb = document.createElement('span');
      thumb.className = 'ag-qb-switch-thumb';
      sw.appendChild(thumb);
      sw.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const nextVal = !getCardFadePref();
        setQuotaBarPrefs({ cardFade: nextVal }, true);
      });
      rightCol.appendChild(sw);

      fadeRow.appendChild(leftCol);
      fadeRow.appendChild(rightCol);
      insertQuotaSubRow(
        fadeRow,
        qbCard.querySelector('[data-ag-quota-reset5h-row="1"]') || qbCard.querySelector('[data-ag-quota-style-row="1"]')
      );
    }

    if (!qbCard.querySelector('[data-ag-quota-smart-row="1"]')) {
      const curSmart = getSmartRefreshPref();
      const smartRow = document.createElement('div');
      smartRow.setAttribute('data-ag-quota-smart-row', '1');
      smartRow.setAttribute('data-ag-quota-ui', '1');
      smartRow.className = rowClassName;

      const leftCol = document.createElement('div');
      leftCol.className = 'flex-1 flex flex-col gap-0.5';
      const labelInner = document.createElement('div');
      labelInner.className = 'flex items-center gap-1.5';
      const labelSpan = document.createElement('span');
      labelSpan.setAttribute('data-ag-quota-smart-row-label', '1');
      labelSpan.textContent = qbStrings.smartRefreshLabel;
      labelInner.appendChild(labelSpan);
      const descSpan = document.createElement('span');
      descSpan.className = 'ag-qb-row-desc';
      descSpan.setAttribute('data-ag-quota-smart-row-desc', '1');
      descSpan.textContent = qbStrings.smartRefreshDesc;
      leftCol.appendChild(labelInner);
      leftCol.appendChild(descSpan);

      const rightCol = document.createElement('div');
      rightCol.className = 'shrink-0 flex items-center';
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.setAttribute('role', 'switch');
      sw.setAttribute('data-ag-qb-smart-switch', '1');
      sw.setAttribute('aria-checked', String(curSmart));
      sw.setAttribute('aria-label', qbStrings.smartRefreshLabel);
      const thumb = document.createElement('span');
      thumb.className = 'ag-qb-switch-thumb';
      sw.appendChild(thumb);
      sw.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        setSmartRefreshPref(!getSmartRefreshPref(), true);
      });
      rightCol.appendChild(sw);

      smartRow.appendChild(leftCol);
      smartRow.appendChild(rightCol);
      insertQuotaSubRow(
        smartRow,
        qbCard.querySelector('[data-ag-quota-fade-row="1"]') ||
          qbCard.querySelector('[data-ag-quota-reset5h-row="1"]') ||
          qbCard.querySelector('[data-ag-quota-style-row="1"]')
      );
    }

    syncAppearanceQuotaSettingsRows();
    return true;
  }

  function setQuotaBarPrefs(nextPrefs, persist = true) {
    if (!nextPrefs || typeof nextPrefs !== 'object') return;
    const next = {
      style: nextPrefs.style !== undefined ? normalizeQuotaBarStyleValue(nextPrefs.style) : prefs.style,
      click: nextPrefs.click !== undefined ? normalizeQuotaBarClickValue(nextPrefs.click) : prefs.click,
      reset5h: nextPrefs.reset5h !== undefined ? normalizeQuotaBarReset5hValue(nextPrefs.reset5h) : prefs.reset5h,
      cardFade: nextPrefs.cardFade !== undefined ? normalizeQuotaBarCardFadeValue(nextPrefs.cardFade) : prefs.cardFade
    };
    prefs = next;
    window.__ag_quota_bar_style = next.style;
    window.__ag_quota_bar_click = next.click;
    window.__ag_quota_bar_reset_5h = next.reset5h;
    window.__ag_quota_bar_card_fade = next.cardFade;
    if (persist) {
      writePrefsToStorage(next);
    }
    if (nextPrefs.smartRefresh !== undefined) {
      setSmartRefreshPref(nextPrefs.smartRefresh, persist);
    }
    syncAppearanceQuotaSettingsRows();
    renderAll();
  }

  function cancelHoverOpen() {
    if (hoverOpenTimer) {
      clearTimeout(hoverOpenTimer);
      hoverOpenTimer = null;
    }
  }

  function scheduleHoverOpen(anchorEl) {
    cancelHoverOpen();
    hoverOpenTimer = setTimeout(() => {
      hoverOpenTimer = null;
      if (disposed || !anchorEl || !anchorEl.isConnected) return;
      if (!anchorEl.matches(':hover')) return;
      openTooltip(anchorEl, false);
      // Intentional hover (in sync with prism hover sheen) triggers an on-demand official CLI refresh with 30s cooldown
      void fetchQuota(true, { manual: true, trigger: 'hover' });
    }, 260);
  }

  function cancelHoverClose() {
    if (hoverCloseTimer) {
      clearTimeout(hoverCloseTimer);
      hoverCloseTimer = null;
    }
  }

  function scheduleHoverClose() {
    cancelHoverOpen();
    cancelHoverClose();
    hoverCloseTimer = setTimeout(() => {
      hoverCloseTimer = null;
      if (!tooltipPinned) {
        closeTooltip();
      }
    }, 180);
  }

  function closeTooltip() {
    cancelHoverOpen();
    cancelHoverClose();
    if (!tooltipOpen) return;
    tooltipOpen = false;
    tooltipPinned = false;
    try {
      getHooks().onTooltipClose?.();
    } catch (e) {}
    const tt = document.getElementById(TOOLTIP_ID);
    if (tt) {
      tt.removeAttribute('data-open');
      tt.removeAttribute('data-visible');
    }
    const sb = document.getElementById(SIDEBAR_BTN_ID);
    if (sb) sb.setAttribute('aria-expanded', 'false');
  }

  function positionTooltip(anchorEl) {
    const tt = document.getElementById(TOOLTIP_ID);
    if (!tt || !anchorEl) return;
    const ar = anchorEl.getBoundingClientRect();
    if (ar.width <= 0 || ar.height <= 0) return;

    tt.style.visibility = 'hidden';
    tt.setAttribute('data-open', '1');
    tt.setAttribute('data-visible', '1');
    const tr = tt.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
    const vh = window.innerHeight || document.documentElement.clientHeight || 800;

    let left = ar.left;
    let top = ar.bottom + 8;

    if (sidebarCompact) {
      left = ar.right + 10;
      top = ar.bottom - tr.height;
    } else {
      left = ar.left;
      top = ar.top - tr.height - 8;
      if (top < 10) {
        top = ar.bottom + 8;
      }
    }

    left = Math.max(10, Math.min(left, vw - tr.width - 10));
    top = Math.max(10, Math.min(top, vh - tr.height - 10));
    tt.style.left = `${Math.round(left)}px`;
    tt.style.top = `${Math.round(top)}px`;
    tt.style.visibility = '';
  }

  function openTooltip(anchorEl, pinned = true) {
    if (!anchorEl) return;
    cancelHoverClose();
    tooltipOpen = true;
    tooltipPinned = Boolean(pinned);
    renderTooltip();
    positionTooltip(anchorEl);
    const sb = document.getElementById(SIDEBAR_BTN_ID);
    if (sb) sb.setAttribute('aria-expanded', String(tooltipPinned));
    // Manual mode: opening/hovering tooltip never triggers a network query
  }

  function handleTriggerClick(anchorEl, ev) {
    if (ev) {
      ev.preventDefault();
      ev.stopPropagation();
    }
    cancelHoverOpen();
    void fetchQuota(true, { manual: true });
  }

  function bindTriggerInteraction(el) {
    if (el.__ag_qb_bound) return;
    el.__ag_qb_bound = true;
    const triggerPressPulse = () => {
      try {
        el.setAttribute('data-pressed', '1');
        if (el.__ag_qb_press_timer) clearTimeout(el.__ag_qb_press_timer);
        el.__ag_qb_press_timer = setTimeout(() => {
          el.removeAttribute('data-pressed');
          el.__ag_qb_press_timer = null;
        }, 150);
      } catch (e) {}
    };
    el.addEventListener('pointerdown', () => {
      triggerPressPulse();
    });
    el.addEventListener('click', (ev) => {
      triggerPressPulse();
      handleTriggerClick(el, ev);
    });
    el.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        handleTriggerClick(el, ev);
      }
    });
    el.addEventListener('mouseenter', () => {
      cancelHoverClose();
      if (tooltipOpen) return;
      scheduleHoverOpen(el);
    });
    el.addEventListener('mouseleave', () => {
      cancelHoverOpen();
      if (!tooltipPinned) {
        scheduleHoverClose();
      }
    });
  }

  function isHorizontalFlexRow(el) {
    if (!el || el.nodeType !== 1) return false;
    try {
      if (typeof window.getComputedStyle === 'function') {
        const cs = window.getComputedStyle(el);
        if (cs) {
          const display = (cs.display || '').toLowerCase();
          const dir = (cs.flexDirection || '').toLowerCase();
          if (display === 'flex' || display === 'inline-flex') {
            return dir === 'row' || dir === 'row-reverse' || !dir;
          }
          if (display && display !== 'block' && display !== 'contents') {
            return false;
          }
        }
      }
    } catch (e) {}
    const cls = el.classList;
    if (cls && (cls.contains('flex') || cls.contains('inline-flex'))) {
      if (cls.contains('flex-col') || cls.contains('flex-col-reverse')) return false;
      return true;
    }
    return false;
  }

  function resolveSidebarMountTarget(settingsBtn) {
    if (!settingsBtn || !settingsBtn.parentElement) return null;
    const directParent = settingsBtn.parentElement;
    let anchor = settingsBtn;
    let parent = directParent;
    let hops = 0;
    while (
      parent &&
      parent !== document.body &&
      parent !== document.documentElement &&
      hops < 4 &&
      isHorizontalFlexRow(parent)
    ) {
      const nextParent = parent.parentElement;
      if (!nextParent || nextParent === document.body || nextParent === document.documentElement) {
        return { parent: directParent, anchor: settingsBtn };
      }
      anchor = parent;
      parent = nextParent;
      hops += 1;
    }
    return { parent, anchor };
  }

  function ensureSidebarWrap() {
    const settingsBtn = document.querySelector('[data-testid="settings-button"]');
    const mountTarget = resolveSidebarMountTarget(settingsBtn);
    if (!mountTarget) {
      document.getElementById(SIDEBAR_WRAP_ID)?.remove();
      return null;
    }
    const { parent, anchor } = mountTarget;
    if (parent !== observedSidebarEl) {
      if (sidebarResizeObserver) {
        try {
          sidebarResizeObserver.disconnect();
        } catch (e) {}
      }
      observedSidebarEl = parent;
      const w = parent.getBoundingClientRect().width;
      sidebarCompact = w > 0 && w < COMPACT_WIDTH_PX;
      if (typeof ResizeObserver !== 'undefined') {
        sidebarResizeObserver = new ResizeObserver((entries) => {
          const width = entries?.[0]?.contentRect?.width;
          if (typeof width === 'number' && width > 0) {
            const nextCompact = width < COMPACT_WIDTH_PX;
            if (nextCompact !== sidebarCompact) {
              sidebarCompact = nextCompact;
              renderSidebarWidget();
            }
          }
        });
        sidebarResizeObserver.observe(parent);
      }
    }

    let wrap = document.getElementById(SIDEBAR_WRAP_ID);
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = SIDEBAR_WRAP_ID;
      wrap.setAttribute('data-ag-quota-ui', '1');
    }
    if (wrap.parentElement !== parent || wrap.nextElementSibling !== anchor) {
      parent.insertBefore(wrap, anchor);
    }
    if (sidebarCompact) {
      wrap.setAttribute('data-compact', '1');
    } else {
      wrap.removeAttribute('data-compact');
    }

    let btn = wrap.firstElementChild;
    if (!btn || btn.id !== SIDEBAR_BTN_ID) {
      wrap.replaceChildren();
      btn = document.createElement('div');
      btn.id = SIDEBAR_BTN_ID;
      btn.setAttribute('role', 'button');
      btn.setAttribute('tabindex', '0');
      btn.setAttribute('data-ag-quota-ui', '1');
      btn.setAttribute('aria-expanded', 'false');
      wrap.appendChild(btn);
    }
    bindTriggerInteraction(btn);
    return { wrap, btn };
  }

  function resetSidebarBtnInlineStyle(btn) {
    if (!btn?.style) return;
    btn.style.height = '';
    btn.style.paddingLeft = '';
    btn.style.paddingRight = '';
    btn.style.gap = '';
    btn.style.borderRadius = '';
    btn.style.fontSize = '';
    btn.style.fontWeight = '';
    btn.style.color = '';
  }

  function syncCompactRowGeometry(btn) {
    let iconSize = 16;
    const settingsBtn = document.querySelector('[data-testid="settings-button"]');
    if (!settingsBtn || typeof window.getComputedStyle !== 'function') return iconSize;
    try {
      const cs = window.getComputedStyle(settingsBtn);
      const sRect = settingsBtn.getBoundingClientRect();
      const iconEl = settingsBtn.querySelector('svg');
      const iconRect = iconEl ? iconEl.getBoundingClientRect() : null;
      const textEl =
        Array.from(settingsBtn.querySelectorAll('span')).find((el) => (el.textContent || '').trim().length > 0) ||
        settingsBtn;
      const tcs = window.getComputedStyle(textEl);

      if (sRect && sRect.height >= 22 && sRect.height <= 44) {
        btn.style.height = `${Math.round(sRect.height)}px`;
      }
      if (cs.paddingLeft) btn.style.paddingLeft = cs.paddingLeft;
      if (cs.paddingRight) btn.style.paddingRight = cs.paddingRight;
      if (cs.borderRadius) btn.style.borderRadius = cs.borderRadius;
      if (tcs.fontSize) {
        const basePx = parseFloat(tcs.fontSize);
        btn.style.fontSize = Number.isFinite(basePx)
          ? `${Math.max(12, Math.min(14, Math.round(basePx - 1)))}px`
          : tcs.fontSize;
      }
      if (tcs.fontWeight) btn.style.fontWeight = tcs.fontWeight;
      btn.style.color = '';

      if (iconRect && iconRect.width >= 12 && iconRect.width <= 22) {
        iconSize = Math.max(15, Math.min(18, Math.round(iconRect.width)));
      }
      const textRect = textEl && textEl !== settingsBtn ? textEl.getBoundingClientRect() : null;
      if (iconRect && textRect && textRect.left > iconRect.right) {
        btn.style.gap = `${Math.max(4, Math.min(16, Math.round(textRect.left - iconRect.right)))}px`;
      } else if (cs.columnGap || cs.gap) {
        btn.style.gap = cs.columnGap || cs.gap;
      }
    } catch (e) {}
    return iconSize;
  }

  function renderSidebarWidget() {
    const refs = ensureSidebarWrap();
    if (!refs) return;
    const { wrap, btn } = refs;
    const isZh = isZhLang();
    const stylePref = getStylePref();
    const cardFadePref = getCardFadePref();
    wrap.setAttribute('data-style-mode', stylePref);
    btn.setAttribute('data-style', stylePref);
    wrap.setAttribute('data-card-fade', cardFadePref ? '1' : '0');
    btn.setAttribute('data-card-fade', cardFadePref ? '1' : '0');
    if (isFetching) btn.setAttribute('data-loading', '1');
    else btn.removeAttribute('data-loading');

    const nowMs = Date.now();
    const globalGroup = findGlobalGroup(quotaState.groups);
    const weekBucket = getBucketByWindow(globalGroup, 'weekly');
    const fiveBucket = getBucketByWindow(globalGroup, '5h');
    const remWeekly = weekBucket ? calcRemainingPct(weekBucket.remainingFraction, false) : null;
    const rem5h = fiveBucket ? calcRemainingPct(fiveBucket.remainingFraction, false) : null;
    const reset5hSec = fiveBucket?.resetSec ?? null;

    const actionHint = isZh ? '点击激活查询，悬停查看详情' : 'Click to query, hover for details';
    const ariaSummary = `${isZh ? '全局配额' : 'Global Quota'} · 5h ${rem5h ?? '--'}% · ${isZh ? '周' : 'Weekly'} ${remWeekly ?? '--'}% (${actionHint})`;
    btn.setAttribute('aria-label', ariaSummary);
    if (sidebarCompact) {
      btn.setAttribute('title', ariaSummary);
    } else {
      btn.removeAttribute('title');
    }

    const compactModel = resolveCompactRingModel(globalGroup, isZh);

    btn.replaceChildren();
    if (sidebarCompact) {
      resetSidebarBtnInlineStyle(btn);
      wrap.setAttribute('data-compact', '1');
      btn.appendChild(
        buildRingSvg(compactModel.outerPct, compactModel.innerPct, 16, { compactPalette: stylePref === 'compact' })
      );
      return;
    }
    wrap.removeAttribute('data-compact');

    if (stylePref === 'compact') {
      const iconSize = syncCompactRowGeometry(btn);
      const ringBtn = document.createElement('span');
      ringBtn.className = isFetching ? 'ag-qb-compact-ring-btn ag-qb-spinning' : 'ag-qb-compact-ring-btn';
      ringBtn.setAttribute('aria-hidden', 'true');
      ringBtn.style.width = `${iconSize}px`;
      ringBtn.style.height = `${iconSize}px`;
      ringBtn.appendChild(
        buildRingSvg(compactModel.outerPct, compactModel.innerPct, iconSize, { compactPalette: true })
      );

      const textSpan = document.createElement('span');
      textSpan.className = 'ag-qb-compact-text';
      if (compactModel.segments.length === 0) {
        const statusEl = document.createElement('span');
        statusEl.className = 'ag-qb-compact-val';
        statusEl.setAttribute('data-level', 'muted');
        statusEl.textContent = isFetching
          ? isZh
            ? '配额同步中…'
            : 'Syncing quota…'
          : isZh
            ? '点击查配额'
            : 'Click to query';
        textSpan.appendChild(statusEl);
      } else {
        for (let i = 0; i < compactModel.segments.length; i++) {
          const item = compactModel.segments[i];
          if (i > 0) {
            const sep = document.createElement('span');
            sep.className = 'ag-qb-compact-sep';
            sep.setAttribute('aria-hidden', 'true');
            sep.textContent = '·';
            textSpan.appendChild(sep);
          }
          const seg = document.createElement('span');
          seg.className = 'ag-qb-compact-seg';
          const kEl = document.createElement('span');
          kEl.className = 'ag-qb-compact-k';
          kEl.textContent = item.key;
          const vEl = document.createElement('span');
          vEl.className = 'ag-qb-compact-val';
          vEl.setAttribute('data-level', levelOfRemaining(item.pct));
          vEl.textContent = item.pct === null ? '--' : `${item.pct}%`;
          seg.appendChild(kEl);
          seg.appendChild(vEl);
          textSpan.appendChild(seg);
        }
      }

      btn.appendChild(ringBtn);
      btn.appendChild(textSpan);
      return;
    }

    resetSidebarBtnInlineStyle(btn);

    const appendResetLine = () => {
      const statusInfo = formatSidebarResetStatus({
        remWeekly,
        resetWeeklySec: weekBucket?.resetSec ?? null,
        rem5h,
        reset5hSec,
        prefer5h: getReset5hPref(),
        nowMs,
        isLoading: isFetching,
        hasError,
        errorCode: lastErrorCode,
        hasData: quotaState.groups.length > 0,
        isZh
      });
      if (!statusInfo) return;
      const sub = document.createElement('div');
      sub.className = 'ag-qb-sub-reset';
      if (manualCooldownNoticeUntil > Date.now() && lastFetchMs > 0) {
        const remCd = Math.max(1, Math.ceil((MANUAL_COOLDOWN_MS - (Date.now() - lastFetchMs)) / 1000));
        sub.setAttribute('data-level', 'muted');
        sub.textContent = isZh ? `刚刚已手动查询（${remCd}s 后可再刷）` : `Recently refreshed (${remCd}s cooldown)`;
        btn.appendChild(sub);
        return;
      }
      if (statusInfo.secondaryText) {
        sub.setAttribute('data-dual', '1');
        const s1 = document.createElement('span');
        s1.setAttribute('data-level', statusInfo.level || 'muted');
        s1.textContent = statusInfo.text;
        const sep = document.createElement('span');
        sep.className = 'ag-qb-sub-sep';
        sep.setAttribute('aria-hidden', 'true');
        sep.textContent = '|';
        const s2 = document.createElement('span');
        s2.setAttribute('data-level', statusInfo.secondaryLevel || 'muted');
        s2.textContent = statusInfo.secondaryText;
        sub.appendChild(s1);
        sub.appendChild(sep);
        sub.appendChild(s2);
      } else {
        sub.setAttribute('data-level', statusInfo.level || 'muted');
        sub.textContent = statusInfo.text;
      }
      btn.appendChild(sub);
    };

    if (stylePref === 'ring') {
      const pair = document.createElement('div');
      pair.className = 'ag-qb-ring-pair';

      const mkCell = (label, pct) => {
        const cell = document.createElement('div');
        cell.className = 'ag-qb-ring-cell';
        cell.appendChild(buildRingSvg(pct, null, 22));
        const meta = document.createElement('div');
        meta.className = 'ag-qb-ring-cell-meta';
        const k = document.createElement('span');
        k.className = 'ag-qb-ring-k';
        k.textContent = label;
        const v = document.createElement('span');
        v.className = 'ag-qb-pct-text';
        v.setAttribute('data-level', levelOfRemaining(pct));
        v.textContent = pct === null ? '--' : `${pct}%`;
        meta.appendChild(k);
        meta.appendChild(v);
        cell.appendChild(meta);
        return cell;
      };

      pair.appendChild(mkCell(isZh ? '周限额' : 'Weekly', remWeekly));
      pair.appendChild(mkCell(isZh ? '5h限额' : '5h', rem5h));
      btn.appendChild(pair);
      appendResetLine();
      return;
    }

    const mkBarRow = (labelText, pct) => {
      const row = document.createElement('div');
      row.className = 'ag-qb-row';
      const lbl = document.createElement('span');
      lbl.className = 'ag-qb-label';
      lbl.textContent = labelText;
      const track = document.createElement('div');
      track.className = 'ag-qb-track';
      const fill = document.createElement('div');
      fill.className = 'ag-qb-fill';
      fill.setAttribute('data-level', levelOfRemaining(pct));
      fill.style.width = `${pct === null ? 0 : Math.max(0, Math.min(100, pct))}%`;
      track.appendChild(fill);
      const pctSpan = document.createElement('span');
      pctSpan.className = 'ag-qb-pct';
      pctSpan.setAttribute('data-level', levelOfRemaining(pct));
      pctSpan.textContent = pct === null ? '--' : `${pct}%`;
      row.appendChild(lbl);
      row.appendChild(track);
      row.appendChild(pctSpan);
      return row;
    };

    btn.appendChild(mkBarRow(isZh ? '周限额' : 'Weekly', remWeekly));
    btn.appendChild(mkBarRow(isZh ? '5h限额' : '5h', rem5h));
    appendResetLine();
  }

  function renderTooltip() {
    if (!tooltipOpen) return;
    const hooks = getHooks();
    try {
      hooks.onTooltipClose?.();
    } catch (e) {}

    let tt = document.getElementById(TOOLTIP_ID);
    if (!tt) {
      tt = document.createElement('div');
      tt.id = TOOLTIP_ID;
      tt.setAttribute('role', 'dialog');
      tt.setAttribute('data-ag-quota-ui', '1');
      tt.addEventListener('mouseenter', cancelHoverClose);
      tt.addEventListener('mouseleave', () => {
        if (!tooltipPinned) scheduleHoverClose();
      });
      document.body?.appendChild(tt);
    }
    tt.setAttribute('data-open', '1');
    tt.setAttribute('data-visible', '1');
    tt.replaceChildren();

    const isZh = isZhLang();
    const nowMs = Date.now();

    const titleWrap = document.createElement('div');
    titleWrap.className = 'ag-qb-tt-title-wrap';

    if (quotaState.account?.tierLabel) {
      const badge = document.createElement('span');
      badge.className = 'ag-qb-tier-badge';
      badge.textContent = quotaState.account.tierLabel;
      titleWrap.appendChild(badge);
    }
    if (quotaState.account?.maskedEmail) {
      const maskEl = document.createElement('span');
      maskEl.className = 'ag-qb-acct-mask';
      maskEl.textContent = quotaState.account.maskedEmail;
      titleWrap.appendChild(maskEl);
    }

    const refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.className = isFetching ? 'ag-qb-icon-btn ag-qb-spinning' : 'ag-qb-icon-btn';
    refreshBtn.setAttribute('aria-label', isZh ? '刷新配额' : 'Refresh Quotas');
    refreshBtn.title = isZh ? '刷新配额' : 'Refresh Quotas';
    refreshBtn.appendChild(buildRefreshIconSvg());
    refreshBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      void fetchQuota(true, { manual: true });
    });

    if (titleWrap.childNodes.length > 0) {
      const head = document.createElement('div');
      head.className = 'ag-qb-tt-head';
      head.appendChild(titleWrap);
      tt.appendChild(head);
    }

    if (quotaState.groups.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'ag-qb-tt-empty';
      empty.textContent = isFetching
        ? isZh
          ? '正在通过官方 agy CLI 查询配额...'
          : 'Querying official agy CLI...'
        : lastErrorCode === 'cli_not_found'
          ? isZh
            ? '未检测到官方 agy CLI · 请先在 Antigravity 命令面板安装 agy CLI'
            : 'Official agy CLI not found · Install agy CLI from Antigravity command palette'
          : lastErrorCode === 'cli_outdated'
            ? isZh
              ? '官方 agy CLI 版本过旧（需 >= 1.5.22）· 请在终端运行 agy update 升级'
              : 'Official agy CLI outdated (>= 1.5.22) · Run `agy update` in terminal'
          : lastErrorCode === 'cli_not_logged_in'
            ? isZh
              ? '官方 agy CLI 未登录 · 请先在终端执行登录后再点击查询'
              : 'Official agy CLI not signed in · Sign in via terminal and retry'
          : isZh
            ? '默认不自动查询 · 单击配额卡片通过官方 agy CLI 主动查询一次'
            : 'Auto-polling disabled · Click the card to query once via official agy CLI';
      tt.appendChild(empty);
    } else {
      const list = document.createElement('div');
      list.className = 'ag-qb-pool-list';
      const globalGroup = findGlobalGroup(quotaState.groups);
      const activeGroup = matchGroupForModel(quotaState.groups, readActiveModelName(), globalGroup);

      for (let i = 0; i < quotaState.groups.length; i++) {
        const g = quotaState.groups[i];
        const card = document.createElement('div');
        card.className = 'ag-qb-pool-card';
        if (g === activeGroup) card.setAttribute('data-active', '1');

        const gHead = document.createElement('div');
        gHead.className = 'ag-qb-pool-head';
        const gName = document.createElement('span');
        gName.textContent = formatShortGroupName(g.displayName);
        gHead.appendChild(gName);
        if (g === activeGroup) {
          const tag = document.createElement('span');
          tag.className = 'ag-qb-active-tag';
          tag.textContent = isZh ? '当前' : 'Active';
          gHead.appendChild(tag);
        }
        card.appendChild(gHead);

        const stylePref = getStylePref();
        const buckets = [];
        const bWk = getBucketByWindow(g, 'weekly');
        const b5h = getBucketByWindow(g, '5h');
        if (bWk) buckets.push({ bucket: bWk, label: isZh ? '每周限额' : 'Weekly', shortLabel: isZh ? '周限额' : 'Weekly' });
        if (b5h) buckets.push({ bucket: b5h, label: isZh ? '5小时窗口' : '5h Window', shortLabel: isZh ? '5h限额' : '5h' });
        for (let k = 0; k < (g.buckets || []).length; k++) {
          const b = g.buckets[k];
          if (b !== b5h && b !== bWk) {
            const lbl = b.displayName || b.bucketId || 'Limit';
            buckets.push({ bucket: b, label: lbl, shortLabel: lbl });
          }
        }

        if (stylePref === 'ring') {
          const ringGrid = document.createElement('div');
          ringGrid.className = 'ag-qb-tt-ring-grid';
          if (buckets.length === 1) ringGrid.setAttribute('data-cols', '1');

          for (let j = 0; j < buckets.length; j++) {
            const item = buckets[j];
            const pct = calcRemainingPct(item.bucket.remainingFraction, false);
            const pctText = calcRemainingPct(item.bucket.remainingFraction, true);
            const cdText = formatResetCountdown(item.bucket.resetSec, nowMs, isZh);
            const clockText = formatClockTime(item.bucket.resetSec);
            const lvl = levelOfRemaining(pct);

            const cell = document.createElement('div');
            cell.className = 'ag-qb-tt-ring-cell';
            const fullResetDesc = cdText
              ? clockText
                ? isZh
                  ? `${cdText}后 (${clockText})`
                  : `in ${cdText} (${clockText})`
                : isZh
                  ? `${cdText}后重置`
                  : `in ${cdText}`
              : isZh
                ? '已重置'
                : 'Reset';
            cell.title = `${item.label} · ${isZh ? '剩余 ' : ''}${pctText} · ${fullResetDesc}`;
            cell.appendChild(buildRingSvg(pct, null, 28));

            const meta = document.createElement('div');
            meta.className = 'ag-qb-tt-ring-meta';

            const lblEl = document.createElement('div');
            lblEl.className = 'ag-qb-tt-ring-label';
            lblEl.textContent = item.shortLabel;

            const pctEl = document.createElement('div');
            pctEl.className = 'ag-qb-tt-ring-pct';
            pctEl.setAttribute('data-level', lvl);
            pctEl.textContent = pctText;

            const resetEl = document.createElement('div');
            resetEl.className = 'ag-qb-tt-ring-reset';
            resetEl.textContent = cdText
              ? isZh
                ? `${cdText}后`
                : `${cdText}`
              : clockText || (isZh ? '已重置' : 'Reset');

            meta.appendChild(lblEl);
            meta.appendChild(pctEl);
            meta.appendChild(resetEl);
            cell.appendChild(meta);
            if (typeof hooks.decorateBucketRow === 'function') {
              try {
                hooks.decorateBucketRow(cell, {
                  style: 'ring',
                  group: g,
                  bucket: item.bucket,
                  metaEl: meta,
                  resetEl,
                  account: quotaState.account,
                  rawAccountStatus: quotaState.rawAccountStatus,
                  isZh
                });
              } catch (e) {}
            }
            ringGrid.appendChild(cell);
          }
          card.appendChild(ringGrid);
        } else {
          for (let j = 0; j < buckets.length; j++) {
            const item = buckets[j];
            const pct = calcRemainingPct(item.bucket.remainingFraction, false);
            const pctText = calcRemainingPct(item.bucket.remainingFraction, true);
            const cdText = formatResetCountdown(item.bucket.resetSec, nowMs, isZh);
            const clockText = formatClockTime(item.bucket.resetSec);
            const lvl = levelOfRemaining(pct);

            const dRow = document.createElement('div');
            dRow.className = 'ag-qb-detail-row';

            const dTop = document.createElement('div');
            dTop.className = 'ag-qb-detail-top';
            const dk = document.createElement('span');
            dk.className = 'ag-qb-detail-k';
            dk.textContent = item.label;

            const dv = document.createElement('span');
            dv.className = 'ag-qb-detail-v';
            dv.setAttribute('data-level', lvl);
            dv.textContent = `${isZh ? '剩余 ' : ''}${pctText}`;
            dTop.appendChild(dk);
            dTop.appendChild(dv);

            const dTrack = document.createElement('div');
            dTrack.className = 'ag-qb-detail-track';
            const dFill = document.createElement('div');
            dFill.className = 'ag-qb-fill';
            dFill.setAttribute('data-level', lvl);
            dFill.style.width = `${pct === null ? 0 : Math.max(0, Math.min(100, pct))}%`;
            dTrack.appendChild(dFill);

            dRow.appendChild(dTop);
            dRow.appendChild(dTrack);

            let dReset = null;
            if (cdText || clockText) {
              dReset = document.createElement('div');
              dReset.className = 'ag-qb-detail-reset';
              if (cdText && clockText) {
                dReset.textContent = isZh ? `${cdText}后重置 (${clockText})` : `Resets in ${cdText} (${clockText})`;
              } else if (cdText) {
                dReset.textContent = isZh ? `${cdText}后重置` : `Resets in ${cdText}`;
              } else {
                dReset.textContent = clockText;
              }
              dRow.appendChild(dReset);
            }

            if (typeof hooks.decorateBucketRow === 'function') {
              try {
                hooks.decorateBucketRow(dRow, {
                  style: 'bar',
                  group: g,
                  bucket: item.bucket,
                  resetEl: dReset,
                  account: quotaState.account,
                  rawAccountStatus: quotaState.rawAccountStatus,
                  isZh
                });
              } catch (e) {}
            }

            card.appendChild(dRow);
          }
        }
        list.appendChild(card);
      }
      tt.appendChild(list);
    }

    const foot = document.createElement('div');
    foot.className = 'ag-qb-tt-foot';
    const footLeft = document.createElement('div');
    footLeft.className = 'ag-qb-tt-foot-left';
    const updEl = document.createElement('span');
    updEl.className = 'ag-qb-tt-updated';
    updEl.textContent = formatUpdatedClock(quotaState.updatedAtSec, nowMs, isZh) || (isZh ? '待手动查询' : 'Manual');
    footLeft.appendChild(refreshBtn);
    footLeft.appendChild(updEl);
    foot.appendChild(footLeft);

    const actions = document.createElement('div');
    actions.className = 'ag-qb-tt-actions';

    const isSplitUsageHost = (() => {
      try {
        const ver = String(window.__APP_CONFIG__?.appVersion || '').trim();
        const m = ver.match(/^(\d+)\.(\d+)/);
        if (m && (Number(m[1]) > 2 || (Number(m[1]) === 2 && Number(m[2]) >= 43))) return true;
      } catch (e) {}
      return Boolean(
        document.querySelector('[data-testid="settings-nav-item-Usage"], [data-testid="model-selector-view-usage"]')
      );
    })();
    const modelsBtn = document.createElement('button');
    modelsBtn.type = 'button';
    modelsBtn.className = 'ag-qb-link-btn';
    modelsBtn.textContent = isSplitUsageHost
      ? isZh
        ? '用量与配额'
        : 'Usage'
      : isZh
        ? '模型与用量'
        : 'Models & Usage';
    modelsBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      closeTooltip();
      openModelsSettingsTab();
    });
    actions.appendChild(modelsBtn);

    let hasTokenTabBtn = false;
    const openTokenStatsFn =
      window.__ag_open_token_analytics_sidecar || window.__ag_open_token_analytics_tab || null;
    if (ctx?.modules?.tokenAnalytics !== false && typeof openTokenStatsFn === 'function') {
      const taBtn = document.createElement('button');
      taBtn.type = 'button';
      taBtn.className = 'ag-qb-link-btn';
      taBtn.setAttribute('data-ag-qb-token-btn', '1');
      taBtn.textContent = isZh ? 'Token 统计' : 'Token Stats';
      taBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        closeTooltip();
        try {
          const fn = window.__ag_open_token_analytics_sidecar || window.__ag_open_token_analytics_tab;
          fn?.();
        } catch (e) {}
      });
      actions.appendChild(taBtn);
      hasTokenTabBtn = true;
    }

    foot.appendChild(actions);
    tt.appendChild(foot);

    if (typeof hooks.renderTooltipFooter === 'function') {
      try {
        hooks.renderTooltipFooter(foot, {
          actionsEl: actions,
          closeTooltip,
          isZh,
          hasTokenTabBtn
        });
      } catch (e) {}
    }
  }

  function renderAll() {
    if (disposed || ctx?.config?.enabled === false || ctx?.modules?.quotaBar !== true) return;
    renderSidebarWidget();
    if (tooltipOpen) {
      renderTooltip();
      handleWindowResize();
    }
  }

  function pollRuntimeSignals() {
    if (disposed || document.hidden || document.visibilityState !== 'visible') return;

    if (document.querySelector('.settings-modal-container')) {
      ensureAppearanceQuotaSettingsRows();
    }

    const existingWrap = document.getElementById(SIDEBAR_WRAP_ID);
    if (!existingWrap) {
      renderAll();
    } else {
      const settingsBtn = document.querySelector('[data-testid="settings-button"]');
      const mountTarget = resolveSidebarMountTarget(settingsBtn);
      if (
        !mountTarget ||
        existingWrap.parentElement !== mountTarget.parent ||
        existingWrap.nextElementSibling !== mountTarget.anchor
      ) {
        renderAll();
      }
    }

    if (!initialVisibilityReportedToDaemon && typeof window.__agReportQuotaVisibility === 'function') {
      reportQuotaVisibilityToDaemon();
    }

    if (!initialHookSynced && quotaState.groups.length > 0 && typeof getHooks().onQuotaUpdated === 'function') {
      initialHookSynced = true;
      notifyQuotaUpdatedHook(null);
    }
  }

  function scheduleSettingsRowsSync() {
    if (settingsRowTimer) {
      clearTimeout(settingsRowTimer);
      settingsRowTimer = null;
    }
    let checks = 0;
    const tick = () => {
      if (disposed) return;
      const mounted = ensureAppearanceQuotaSettingsRows();
      if (mounted) {
        syncAppearanceQuotaSettingsRows();
        renderAll();
      }
      if (!mounted && ++checks < 8) {
        settingsRowTimer = setTimeout(tick, 120);
      } else {
        settingsRowTimer = null;
      }
    };
    settingsRowTimer = setTimeout(tick, 50);
  }

  function handleDocumentPointerDown(ev) {
    if (!tooltipOpen) return;
    const target = ev.target;
    if (!(target instanceof Element)) {
      closeTooltip();
      return;
    }
    if (target.closest(`#${TOOLTIP_ID}, #${SIDEBAR_BTN_ID}, #ag-quota-est-popover`)) return;
    closeTooltip();
  }

  function handleDocumentKeydown(ev) {
    if (ev.key === 'Escape' && tooltipOpen) {
      closeTooltip();
      return;
    }
    if ((ev.metaKey || ev.ctrlKey) && ev.key === ',') {
      scheduleSettingsRowsSync();
    }
  }

  function handleDocumentClick(ev) {
    if (disposed) return;
    const target = ev.target;
    if (!(target instanceof Element)) return;
    if (typeof window.__ag_is_pdf_subtree === 'function' && window.__ag_is_pdf_subtree(target)) return;
    if (target.closest('[data-testid="settings-button"], [data-testid^="settings-nav-item-"], [data-ag-lang-btn]')) {
      scheduleSettingsRowsSync();
    }
  }

  function handleStorageSync(ev) {
    if (disposed || !ev) return;
    if (ev.key === PREFS_STORAGE_KEY && ev.newValue) {
      try {
        const parsedPrefs = JSON.parse(ev.newValue);
        if (parsedPrefs && typeof parsedPrefs === 'object') {
          setQuotaBarPrefs(parsedPrefs, false);
        }
      } catch (e) {}
      return;
    }
    if (ev.key !== STORAGE_KEY || !ev.newValue) return;
    const nextCached = readCacheFromStorage();
    if (nextCached && nextCached.updatedAtSec >= quotaState.updatedAtSec) {
      quotaState = { updatedAtSec: nextCached.updatedAtSec, account: null, groups: nextCached.groups };
      const syncedAtMs = nextCached.updatedAtSec ? nextCached.updatedAtSec * 1000 : Date.now();
      lastFetchMs = Math.max(lastFetchMs, syncedAtMs);
      hasError = false;
      lastErrorCode = null;
      renderAll();
      notifyQuotaUpdatedHook(null);
    }
  }

  function handleVisibilityChange() {
    if (disposed) return;
    const isVis = !document.hidden && document.visibilityState === 'visible';
    reportQuotaVisibilityToDaemon(isVis);
    if (!isVis) return;
    adoptFreshStorageCacheIfNewer();
    renderAll();
  }

  function handleWindowResize() {
    if (!tooltipOpen) return;
    const anchorEl = document.getElementById(SIDEBAR_BTN_ID);
    if (anchorEl) positionTooltip(anchorEl);
  }

  let lastReportedExpiredResetSec = 0;
  function checkExpiredWindowsAndFetch() {
    adoptFreshStorageCacheIfNewer();
    renderAll();
    if (!getSmartRefreshPref() || disposed || document.hidden || document.visibilityState !== 'visible') return;
    const nowSec = Math.floor(Date.now() / 1000);
    const updatedSec = Number(quotaState?.updatedAtSec) || 0;
    const resetSecs = collectQuotaResetSecsSnapshot();
    for (let i = 0; i < resetSecs.length; i++) {
      const rSec = resetSecs[i];
      if (nowSec >= rSec + 5 && updatedSec < rSec && lastReportedExpiredResetSec < rSec) {
        lastReportedExpiredResetSec = rSec;
        reportQuotaVisibilityToDaemon(true);
        break;
      }
    }
  }

  function cleanupQuotaBarDom() {
    try {
      document.getElementById(SIDEBAR_WRAP_ID)?.remove();
      document.getElementById(LEGACY_PILL_ID)?.remove();
      document.getElementById(TOOLTIP_ID)?.remove();
      document.getElementById(CD_TOAST_ID)?.remove();
      document.getElementById('ag-quota-bar-standalone-style')?.remove();
      document
        .querySelectorAll('[data-ag-quota-style-row="1"], [data-ag-quota-click-row="1"], [data-ag-quota-reset5h-row="1"], [data-ag-quota-fade-row="1"], [data-ag-quota-smart-row="1"]')
        .forEach((el) => el.remove());
    } catch (e) {}
  }

  function teardownQuotaBar() {
    if (pendingDomReadyHandler) {
      document.removeEventListener('DOMContentLoaded', pendingDomReadyHandler);
      pendingDomReadyHandler = null;
    }
    reportQuotaVisibilityToDaemon(false);
    disposed = true;
    manualIntentDuringFetch = false;
    hideOptTooltip();
    if (coldBootTimer) clearTimeout(coldBootTimer);
    if (initialHookTimer) clearTimeout(initialHookTimer);
    if (pollTimer) clearInterval(pollTimer);
    if (stateWatcherTimer) clearInterval(stateWatcherTimer);
    if (hoverOpenTimer) clearTimeout(hoverOpenTimer);
    if (hoverCloseTimer) clearTimeout(hoverCloseTimer);
    if (cdToastTimer) clearTimeout(cdToastTimer);
    if (settingsPollTimer) clearTimeout(settingsPollTimer);
    if (settingsRowTimer) clearTimeout(settingsRowTimer);
    if (pendingOfficialQuotaTimer) clearTimeout(pendingOfficialQuotaTimer);
    pendingOfficialQuotaTimer = null;
    pendingOfficialQuotaReqId = null;
    if (pendingOfficialQuotaResolve) {
      const r = pendingOfficialQuotaResolve;
      pendingOfficialQuotaResolve = null;
      r({ ok: false, errorCode: 'disposed' });
    }
    coldBootTimer =
      initialHookTimer =
      pollTimer =
      stateWatcherTimer =
      hoverOpenTimer =
      hoverCloseTimer =
      cdToastTimer =
      settingsPollTimer =
      settingsRowTimer =
        null;
    if (sidebarResizeObserver) {
      try {
        sidebarResizeObserver.disconnect();
      } catch (e) {}
      sidebarResizeObserver = null;
    }
    observedSidebarEl = null;
    document.removeEventListener('pointerdown', handleDocumentPointerDown, true);
    document.removeEventListener('mousedown', handleDocumentPointerDown, true);
    document.removeEventListener('keydown', handleDocumentKeydown, true);
    document.removeEventListener('click', handleDocumentClick, true);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('storage', handleStorageSync);
    window.removeEventListener('popstate', renderAll);
    window.removeEventListener('resize', handleWindowResize);
    window.removeEventListener('blur', closeTooltip);
    cleanupQuotaBarDom();
    activeTeardownQuotaBar = null;
    try {
      delete window.__ag_rerender_quota_bar_fn;
      delete window.__ag_sync_quota_bar_fn;
      delete window.__ag_teardown_quota_bar_fn;
      delete window.__ag_set_quota_prefs_fn;
      delete window.__ag_report_quota_visibility_fn;
      delete window.__ag_on_official_quota_result;
    } catch (e) {
      window.__ag_rerender_quota_bar_fn = null;
      window.__ag_sync_quota_bar_fn = null;
      window.__ag_teardown_quota_bar_fn = null;
      window.__ag_set_quota_prefs_fn = null;
      window.__ag_report_quota_visibility_fn = null;
      window.__ag_on_official_quota_result = null;
    }
  }

  activeTeardownQuotaBar = teardownQuotaBar;
  window.__ag_teardown_quota_bar_fn = (opts) => {
    if (!opts || opts.takeoverProtocol !== QUOTA_TAKEOVER_PROTOCOL) {
      try {
        console.warn(
          '[chuanban-theme] Ignored legacy window.__ag_teardown_quota_bar_fn() call from stale user/custom.js. Run "node install.mjs install" to clean legacy __AG_PLUGIN_QUOTA_BAR_* blocks, or pass { takeoverProtocol: "chuanban-quota-v2" } for explicit takeover.'
        );
      } catch (e) {}
      return false;
    }
    teardownQuotaBar();
    return true;
  };
  window.__ag_rerender_quota_bar_fn = () => {
    if (!disposed) renderAll();
  };
  window.__ag_sync_quota_bar_fn = () => {
    if (disposed) return;
    ensureAppearanceQuotaSettingsRows();
    renderAll();
  };
  window.__ag_set_quota_prefs_fn = setQuotaBarPrefs;
  window.__ag_report_quota_visibility_fn = () => {
    if (!disposed) return reportQuotaVisibilityToDaemon();
    return false;
  };

  const initialCache = readCacheFromStorage();
  if (initialCache) {
    quotaState = initialCache;
    lastFetchMs = initialCache.updatedAtSec ? initialCache.updatedAtSec * 1000 : 0;
  }

  document.addEventListener('pointerdown', handleDocumentPointerDown, true);
  document.addEventListener('mousedown', handleDocumentPointerDown, true);
  document.addEventListener('keydown', handleDocumentKeydown, true);
  document.addEventListener('click', handleDocumentClick, true);
  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('storage', handleStorageSync);
  window.addEventListener('popstate', renderAll);
  window.addEventListener('resize', handleWindowResize);
  window.addEventListener('blur', closeTooltip);

  stateWatcherTimer = setInterval(pollRuntimeSignals, STATE_WATCH_INTERVAL_MS);

  // Pure local countdown / cross-tab cache UI ticker — ZERO direct automatic CLI requests from renderer
  pollTimer = setInterval(() => {
    if (disposed || document.hidden || document.visibilityState !== 'visible') return;
    checkExpiredWindowsAndFetch();
  }, POLL_INTERVAL_MS);

  function finalizeQuotaBarDomBoot() {
    if (disposed || !document.body) return;
    document.getElementById(LEGACY_PILL_ID)?.remove();
    ensureAppearanceQuotaSettingsRows();
    renderAll();
    reportQuotaVisibilityToDaemon();
    checkExpiredWindowsAndFetch();
    if (quotaState.groups.length > 0) {
      initialHookTimer = setTimeout(() => {
        initialHookTimer = null;
        if (!disposed && !initialHookSynced && typeof getHooks().onQuotaUpdated === 'function') {
          initialHookSynced = true;
          notifyQuotaUpdatedHook(null);
        }
      }, 50);
    }
  }

  if (document.body) {
    finalizeQuotaBarDomBoot();
  } else {
    pendingDomReadyHandler = () => {
      pendingDomReadyHandler = null;
      finalizeQuotaBarDomBoot();
    };
    document.addEventListener('DOMContentLoaded', pendingDomReadyHandler, { once: true });
  }
  }

  window.__ag_boot_quota_bar_fn = bootQuotaBar;
  const fullTeardownQuotaBar = () => {
    try {
      if (typeof activeTeardownQuotaBar === 'function') {
        activeTeardownQuotaBar();
      } else {
        window.__ag_teardown_quota_bar_fn?.({ takeoverProtocol: QUOTA_TAKEOVER_PROTOCOL });
      }
    } catch (e) {}
    try {
      delete window.__ag_boot_quota_bar_fn;
    } catch (e) {
      window.__ag_boot_quota_bar_fn = null;
    }
  };
  if (typeof ctx?.onCleanup === 'function') {
    ctx.onCleanup(fullTeardownQuotaBar);
  } else if (Array.isArray(window.__ag_cleanup_fns)) {
    window.__ag_cleanup_fns.push(fullTeardownQuotaBar);
  }

  if (ctx?.modules?.quotaBar === true) {
    bootQuotaBar();
  } else {
    try {
      if (typeof activeTeardownQuotaBar === 'function') {
        activeTeardownQuotaBar();
      } else {
        window.__ag_teardown_quota_bar_fn?.({ takeoverProtocol: QUOTA_TAKEOVER_PROTOCOL });
      }
      document.getElementById('ag-sidebar-quota-wrap')?.remove();
      document.getElementById('ag-titlebar-quota-pill')?.remove();
      document.getElementById('ag-quota-tooltip')?.remove();
      document
        .querySelectorAll('[data-ag-quota-style-row="1"], [data-ag-quota-click-row="1"], [data-ag-quota-reset5h-row="1"], [data-ag-quota-fade-row="1"], [data-ag-quota-smart-row="1"]')
        .forEach((el) => el.remove());
    } catch (e) {}
  }
})({
    version: PATCH_VERSION,
    preset: DEFAULT_PRESET,
    darkPreset: DEFAULT_DARK_PRESET,
    config: boot.config || {},
    modules: MODULES,
    features: MODULES,
    onCleanup(fn) {
      if (typeof fn === "function") {
        window.__ag_cleanup_fns.push(fn);
      }
    }
  });
