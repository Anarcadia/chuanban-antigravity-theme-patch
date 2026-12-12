#!/usr/bin/env node
/**
 * Chuanban Antigravity Theme v6.3.15 — Official Quota Streaming, Smart Reservoir & Decoupled Cold-Boot
 * Full Automated Verification & Adversarial Regression Suite
 *
 * Covers all 38 scenarios across both CN (`chuanban-antigravity-theme-patch`) and
 * EN (`chuanban-antigravity-theme`) repositories:
 *   - Test Plan A (Main Agent): M-01 .. M-13
 *   - Test Plan B (Opus Independent Adversarial): O-01 .. O-25 (with Harnesses H-1 .. H-5)
 *
 * Usage:
 *   node scripts/verify-quota-smart-reservoir.mjs [--json-report /path/to/report.json]
 *
 * Exit code: 0 if all scenarios PASS, 1 if any scenario FAILs.
 */

import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { StringDecoder } from "node:string_decoder";
import { fileURLToPath, pathToFileURL } from "node:url";
import vm from "node:vm";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CN_ROOT = path.resolve(__dirname, "..");
const EN_ROOT = path.resolve(CN_ROOT, "..", "chuanban-antigravity-theme");
const HAS_EN_REPO = fs.existsSync(path.join(EN_ROOT, "core", "daemon.mjs"));

const cliArgs = process.argv.slice(2);
let jsonReportPath = null;
for (let i = 0; i < cliArgs.length; i++) {
  if (cliArgs[i] === "--json-report" && cliArgs[i + 1]) {
    jsonReportPath = path.resolve(cliArgs[i + 1]);
    i++;
  } else if (cliArgs[i].startsWith("--json-report=")) {
    jsonReportPath = path.resolve(cliArgs[i].slice("--json-report=".length));
  }
}

const RUN_TAG = `agqtest_${process.pid}_${Date.now().toString(36)}`;
const suiteStartMs = Date.now();
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), `chuanban-qsr-${process.pid}-`));
// Keep Node event loop alive while awaiting unref'd drain promises in standalone test execution
const suiteKeepAlive = setInterval(() => {}, 5000);

const unhandledRejections = [];
process.on("unhandledRejection", (reason) => {
  unhandledRejections.push(String(reason?.stack || reason));
});

const cnDaemonSrc = fs.readFileSync(path.join(CN_ROOT, "core", "daemon.mjs"), "utf8");
const enDaemonSrc = HAS_EN_REPO ? fs.readFileSync(path.join(EN_ROOT, "core", "daemon.mjs"), "utf8") : "";

function extractSlice(src, startMarker, endMarker, label = "") {
  const s = src.indexOf(startMarker);
  if (s === -1) throw new Error(`Missing start marker (${label}): ${startMarker}`);
  const e = src.indexOf(endMarker, s);
  if (e === -1) throw new Error(`Missing end marker (${label}): ${endMarker}`);
  return src.slice(s, e);
}

function flushMicrotasks(rounds = 4) {
  let p = Promise.resolve();
  for (let i = 0; i < rounds; i++) {
    p = p.then(() => new Promise((r) => setImmediate(r)));
  }
  return p;
}

// =============================================================================
// Virtual Clock (Min-heap deterministic timers + mock Date)
// =============================================================================
class VirtualClock {
  constructor(startMs = Date.UTC(2026, 11, 10, 12, 0, 0)) {
    this.nowMs = startMs;
    this._nextId = 1;
    this._timers = new Map();
    this.clearTimeoutCount = 0;
    this.maxLiveTimers = 0;
  }

  get liveCount() {
    return this._timers.size;
  }

  now() {
    return this.nowMs;
  }

  setTimeout = (fn, delay = 0, ...args) => {
    const id = this._nextId++;
    const ms = Math.max(0, Number(delay) || 0);
    const entry = {
      id,
      fn,
      args,
      dueMs: this.nowMs + ms,
      cleared: false,
    };
    this._timers.set(id, entry);
    if (this._timers.size > this.maxLiveTimers) this.maxLiveTimers = this._timers.size;
    return {
      __vtimerId: id,
      unref() {
        return this;
      },
      ref() {
        return this;
      },
    };
  };

  clearTimeout = (handle) => {
    if (!handle) return;
    const id = typeof handle === "object" ? handle.__vtimerId : handle;
    const entry = this._timers.get(id);
    if (entry && !entry.cleared) {
      entry.cleared = true;
      this._timers.delete(id);
      this.clearTimeoutCount += 1;
    }
  };

  makeMockDate() {
    const clock = this;
    const RealDate = Date;
    function MockDate(...args) {
      if (!(this instanceof MockDate)) {
        return new RealDate(clock.nowMs).toString();
      }
      if (args.length === 0) return new RealDate(clock.nowMs);
      return new RealDate(...args);
    }
    MockDate.now = () => clock.nowMs;
    MockDate.UTC = RealDate.UTC;
    MockDate.parse = RealDate.parse;
    MockDate.prototype = RealDate.prototype;
    return MockDate;
  }

  async advance(deltaMs) {
    const targetMs = this.nowMs + Math.max(0, Number(deltaMs) || 0);
    let safety = 0;
    while (true) {
      let earliest = null;
      for (const entry of this._timers.values()) {
        if (entry.cleared) continue;
        if (entry.dueMs <= targetMs) {
          if (!earliest || entry.dueMs < earliest.dueMs || (entry.dueMs === earliest.dueMs && entry.id < earliest.id)) {
            earliest = entry;
          }
        }
      }
      if (!earliest) break;
      if (++safety > 50000) {
        throw new Error(`VirtualClock safety cap exceeded (>50000 timer firings in advance(${deltaMs}))`);
      }
      this.nowMs = earliest.dueMs;
      this._timers.delete(earliest.id);
      earliest.cleared = true;
      if (typeof earliest.fn === "function") {
        earliest.fn(...earliest.args);
      }
      await flushMicrotasks(3);
    }
    this.nowMs = targetMs;
    await flushMicrotasks(3);
  }
}

// =============================================================================
// H-1: Daemon State Machine VM Sandbox (Virtual Clock, text-anchor sliced)
// =============================================================================
function createDaemonStateMachineSandbox(src = cnDaemonSrc, opts = {}) {
  const clock = new VirtualClock(opts.startMs ?? Date.UTC(2026, 11, 10, 12, 0, 0));
  const userDir = opts.userDir || fs.mkdtempSync(path.join(tmpRoot, "h1-user-"));

  const sliceNormalizePersist = extractSlice(
    src,
    "function normalizeQuotaBarEnabledValue(",
    "function normalizeTokenIconStyleValue(",
    "H1-norm-persist"
  );
  const sliceStateConsts = extractSlice(
    src,
    "let cachedOfficialAgyBinary = null;",
    "function isOfficialAgyExecutable(",
    "H1-consts"
  );
  const sliceStateMachine = extractSlice(
    src,
    "async function queryOfficialQuotaViaAgyCli(",
    "const BROWSER_PREVIEW_EXT_WHITELIST_RE",
    "H1-statemachine"
  );
  const sliceReadJsonSafe = extractSlice(src, "function readJsonSafe(", "function readTextSafe(", "H1-readJsonSafe");

  const cliCalls = [];
  let cliHandler =
    opts.cliHandler ||
    (async () => ({
      ok: true,
      updatedAtSec: Math.floor(clock.now() / 1000),
      groups: [
        {
          poolKey: "Gemini",
          displayName: "Gemini Pro",
          buckets: [
            {
              id: "b5h",
              window: "5h",
              remainingFraction: 0.85,
              resetSec: Math.floor(clock.now() / 1000) + 18000,
            },
          ],
        },
      ],
    }));

  const attachedTargets = new Map();
  const daemonLogs = [];
  let rebuildCalls = 0;

  const activeConfig = Object.assign(
    {
      enabled: true,
      modules: { quotaBar: true, metrics: true },
      quotaBarSmartRefresh: true,
    },
    opts.activeConfig || {}
  );
  if (opts.activeConfig?.modules) {
    activeConfig.modules = Object.assign({ quotaBar: true, metrics: true }, opts.activeConfig.modules);
  }

  const atomicWriteTextFileSync = (tmpPath, destPath, content) => {
    fs.writeFileSync(tmpPath, content, "utf8");
    fs.renameSync(tmpPath, destPath);
  };

  const ctx = vm.createContext({
    console,
    process,
    fs,
    path,
    Date: clock.makeMockDate(),
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    Promise,
    Map,
    Set,
    Number,
    Math,
    Array,
    Object,
    String,
    Boolean,
    JSON,
    RUN_ONCE: Boolean(opts.RUN_ONCE),
    SAFE_MODE: Boolean(opts.SAFE_MODE),
    USER_DIR: userDir,
    cfgWriteSeq: 0,
    activeConfig,
    attachedTargets,
    WebSocket: { OPEN: 1, CLOSED: 3 },
    logDaemonEvent: (m) => daemonLogs.push(String(m)),
    atomicWriteTextFileSync,
    rebuildBundleIfNeeded: (arg) => {
      rebuildCalls += 1;
      if (typeof opts.onRebuild === "function") return opts.onRebuild(arg);
      return false;
    },
    execOfficialAgyUsageOnce: async () => {
      const idx = cliCalls.length;
      const callRecord = { idx, atMs: clock.now() };
      cliCalls.push(callRecord);
      const res = await cliHandler(callRecord);
      callRecord.doneMs = clock.now();
      callRecord.ok = Boolean(res?.ok);
      callRecord.errorCode = res?.errorCode || null;
      return res;
    },
  });

  const evalHistory = [];
  const wrappedCode = `
    ${sliceReadJsonSafe}
    ${sliceNormalizePersist}
    ${sliceStateConsts}
    ${sliceStateMachine}

    const __origEvaluate = evaluateQuotaSmartRefresh;
    evaluateQuotaSmartRefresh = async function(reason = 'reservoir', nowMs = Date.now()) {
      const t = nowMs;
      const out = await __origEvaluate(reason, t);
      __evalHistory.push({ atMs: t, inputReason: reason, triggered: out?.triggered, resultReason: out?.reason });
      return out;
    };

    // Simulate daemon __agSetQuotaSmartRefresh binding handler faithfully matching daemon.mjs:10699-10712
    function __simulateBindingSetQuotaSmartRefresh(targetId, payload) {
      const entry = attachedTargets.get(targetId);
      if (!entry?.hostConfirmed || entry.type !== 'page' || !activeConfig.enabled) return { ignored: true };
      const wantEnabled = normalizeQuotaSmartRefreshValue(payload);
      const persistedOk = SAFE_MODE ? false : persistQuotaSmartRefreshToUserConfig(wantEnabled, true);
      if (persistedOk) {
        broadcastQuotaSmartRefreshToTargets(wantEnabled, targetId);
        return { persistedOk: true, wantEnabled };
      } else {
        const actualEnabled = Boolean(activeConfig.quotaBarSmartRefresh);
        const rollbackExpr = \`window.__ag_set_host_quota_smart_refresh && window.__ag_set_host_quota_smart_refresh(\${JSON.stringify(actualEnabled)}, false)\`;
        entry.send?.('Runtime.evaluate', { expression: rollbackExpr, returnByValue: false }).catch(() => {});
        return { persistedOk: false, rolledBackTo: actualEnabled };
      }
    }

    // Simulate config.json hot-reload section matching daemon.mjs:5867-6225
    function __simulateConfigHotReload(fromUiPersist = false) {
      const prevQuotaBar = activeConfig?.modules ? activeConfig.modules.quotaBar === true : null;
      const prevSmart = activeConfig ? activeConfig.quotaBarSmartRefresh === true : null;
      const userCfg = SAFE_MODE ? {} : readJsonSafe(path.join(USER_DIR, 'config.json'), {});
      const enabled = SAFE_MODE ? true : userCfg.enabled !== false;
      const rawModules = Object.assign({}, userCfg.features || {}, userCfg.modules || {});
      const modules = Object.assign({ metrics: true, quotaBar: false }, rawModules);
      const quotaBarSmartRefresh = SAFE_MODE
        ? false
        : normalizeQuotaSmartRefreshValue(userCfg.quotaBarSmartRefresh ?? userCfg.modules?.quotaBarSmartRefresh);
      activeConfig.enabled = enabled;
      activeConfig.modules = modules;
      activeConfig.quotaBarSmartRefresh = quotaBarSmartRefresh;
      syncQuotaSmartRefreshGateState();
      if (!fromUiPersist && enabled) {
        if (prevQuotaBar !== null && (modules.quotaBar === true) !== prevQuotaBar) {
          broadcastQuotaBarEnabledToTargets(modules.quotaBar === true, null);
        }
        if (prevSmart !== null && quotaBarSmartRefresh !== prevSmart) {
          broadcastQuotaSmartRefreshToTargets(quotaBarSmartRefresh, null);
        }
      }
      return { enabled, quotaBar: modules.quotaBar, quotaBarSmartRefresh };
    }

    this.__exports = {
      getState: () => quotaReservoirState,
      getBaselines: () => quotaCascadeBaselines,
      getVisibilityMap: () => targetQuotaVisibility,
      getDrainingMap: () => targetQuotaDraining,
      getActiveConfig: () => activeConfig,
      getLastResult: () => lastOfficialQuotaResult,
      getLastSuccessMs: () => lastOfficialQuotaSuccessMs,
      setLastSuccessMs: (v) => { lastOfficialQuotaSuccessMs = v; },
      setLastResult: (v) => { lastOfficialQuotaResult = v; },
      getInFlight: () => inFlightOfficialQuotaPromise,
      setInFlight: (p) => { inFlightOfficialQuotaPromise = p; },
      normalizeQuotaSmartRefreshValue,
      broadcastQuotaSmartRefreshToTargets,
      broadcastQuotaBarEnabledToTargets,
      persistQuotaSmartRefreshToUserConfig,
      queryOfficialQuotaViaAgyCli,
      isQuotaColdBootGateOpen,
      isQuotaSmartRefreshGateOpen,
      clearQuotaSmartRefreshTimers,
      clearQuotaReservoirRuntimeState,
      resetQuotaColdBootSessionState,
      pruneStaleQuotaTargetMaps,
      hasAnyAttachedHostPageTarget,
      observeQuotaClientSessionLifecycle,
      hasAnyVisibleQuotaTarget,
      hasAnyQuotaTargetDraining,
      setQuotaTargetDrainingState,
      getEffectiveLastQuotaUpdatedAtSec,
      getEffectiveLastQuotaSuccessMs,
      ingestKnownQuotaResetSecsFromGroups,
      findDueQuotaResetCrossoverSec,
      scheduleNextQuotaResetCrossoverTimer,
      onOfficialQuotaRefreshSucceeded,
      broadcastOfficialQuotaResultToAllPages,
      computeQuotaEquivalentWeightDelta,
      recordQuotaReservoirObservation,
      scheduleQuotaReservoirSettleCheck,
      scheduleQuotaColdBootCheck,
      triggerSmartAutoOfficialQuotaRefresh,
      evaluateQuotaSmartRefresh,
      handleQuotaVisibilityReport,
      syncQuotaSmartRefreshGateState,
      __simulateBindingSetQuotaSmartRefresh,
      __simulateConfigHotReload,
      readJsonSafe,
    };
  `;
  ctx.__evalHistory = evalHistory;
  vm.runInContext(wrappedCode, ctx);

  function addPageTarget(id, overrides = {}) {
    const evals = [];
    let syncCalls = 0;
    let updateDocCalls = 0;
    const entry = {
      id,
      hostConfirmed: true,
      type: "page",
      ws: { readyState: 1 },
      evals,
      get syncCalls() {
        return syncCalls;
      },
      get updateDocCalls() {
        return updateDocCalls;
      },
      send: async (method, params) => {
        evals.push({ atMs: clock.now(), method, expression: params?.expression || "" });
        return { result: { result: { value: true } } };
      },
      updateNewDocScript: async () => {
        updateDocCalls += 1;
      },
      syncMetricsForSession: async () => {
        syncCalls += 1;
      },
      ...overrides,
    };
    attachedTargets.set(id, entry);
    return entry;
  }

  return {
    clock,
    userDir,
    api: ctx.__exports,
    attachedTargets,
    addPageTarget,
    cliCalls,
    evalHistory,
    daemonLogs,
    setCliHandler: (fn) => {
      cliHandler = fn;
    },
    getRebuildCalls: () => rebuildCalls,
  };
}

// =============================================================================
// H-2: Real Subprocess Fake-Agy Harness (Daemon + Sidecar × CN/EN)
// =============================================================================
function listTaggedProcesses(tag) {
  try {
    const out = execFileSync("ps", ["-eo", "pid,ppid,pgid,command"], { encoding: "utf8" });
    const lines = out.split(/\r?\n/);
    const hits = [];
    for (const line of lines) {
      if (!line.includes(tag)) continue;
      if (line.includes("ps -eo")) continue;
      const m = line.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/);
      if (m) {
        const pid = Number(m[1]);
        if (pid === process.pid) continue;
        hits.push({ pid, ppid: Number(m[2]), pgid: Number(m[3]), cmd: m[4] });
      }
    }
    return hits;
  } catch {
    return [];
  }
}

function cleanupTaggedProcesses(tag) {
  const hits = listTaggedProcesses(tag);
  for (const h of hits) {
    try {
      process.kill(h.pid, "SIGKILL");
    } catch {}
  }
  return hits.length;
}

function createDaemonSubprocessSandbox(src, opts = {}) {
  let slice = extractSlice(
    src,
    "function parseOfficialAgyResetEpochSec(",
    "async function execOfficialAgyUsageOnce(",
    "H2-daemon-subproc"
  );
  const drainGraceMs = opts.drainGraceMs ?? 500;
  const sigkillEscalateMs = opts.sigkillEscalateMs ?? 400;
  const exitPipeFlushMs = opts.exitPipeFlushMs ?? 150;
  const timeoutMs = opts.timeoutMs ?? 1500;

  slice = slice
    .replace(/const OFFICIAL_QUOTA_DRAIN_GRACE_MS = \d+;/, `const OFFICIAL_QUOTA_DRAIN_GRACE_MS = ${drainGraceMs};`)
    .replace(/const OFFICIAL_QUOTA_SIGKILL_ESCALATE_MS = \d+;/, `const OFFICIAL_QUOTA_SIGKILL_ESCALATE_MS = ${sigkillEscalateMs};`)
    .replace(/const OFFICIAL_QUOTA_EXIT_PIPE_FLUSH_MS = \d+;/, `const OFFICIAL_QUOTA_EXIT_PIPE_FLUSH_MS = ${exitPipeFlushMs};`);

  const ctx = vm.createContext({
    process,
    os,
    path,
    fs,
    spawn,
    StringDecoder,
    setTimeout,
    clearTimeout,
    OFFICIAL_QUOTA_TIMEOUT_MS: timeoutMs,
  });
  vm.runInContext(
    `${slice}\nthis.exports = { parseOfficialAgyUsagePayload, tryParseEarlyOfficialAgyUsagePayload, classifyOfficialAgyExecError, execOfficialAgyBinaryOnce, waitForDrainingOfficialAgyChild };`,
    ctx
  );
  return ctx.exports;
}

async function createSidecarModuleSandbox(repoRoot, fakeBinPath, opts = {}) {
  const origPath = path.join(repoRoot, "plugins", "chuanban-token-analytics", "sidecars", "token_analytics", "quota_cli.mjs");
  let src = fs.readFileSync(origPath, "utf8");
  const drainGraceMs = opts.drainGraceMs ?? 500;
  const sigkillEscalateMs = opts.sigkillEscalateMs ?? 400;
  const exitPipeFlushMs = opts.exitPipeFlushMs ?? 150;
  const timeoutMs = opts.timeoutMs ?? 1500;
  const minForceMs = opts.minForceMs ?? 0;

  src = src
    .replace(/const DRAIN_GRACE_MS = [\d_]+;/, `const DRAIN_GRACE_MS = ${drainGraceMs};`)
    .replace(/const SIGKILL_ESCALATE_MS = [\d_]+;/, `const SIGKILL_ESCALATE_MS = ${sigkillEscalateMs};`)
    .replace(/const EXIT_PIPE_FLUSH_MS = [\d_]+;/, `const EXIT_PIPE_FLUSH_MS = ${exitPipeFlushMs};`)
    .replace(/const EXEC_TIMEOUT_MS = [\d_]+;/, `const EXEC_TIMEOUT_MS = ${timeoutMs};`)
    .replace(/const MIN_FORCE_INTERVAL_MS = [\d_]+;/, `const MIN_FORCE_INTERVAL_MS = ${minForceMs};`)
    .replace(
      /function resolveAgyBinary\(\) \{/,
      `function resolveAgyBinary() { return { cmd: ${JSON.stringify(fakeBinPath)}, bare: false };`
    );

  const tmpFile = path.join(tmpRoot, `sidecar-${Date.now()}-${Math.random().toString(36).slice(2)}.mjs`);
  fs.writeFileSync(tmpFile, src, "utf8");
  return await import(pathToFileURL(tmpFile).href);
}

function makeFakeAgy(dir, name, jsBody, extraTag = "") {
  const tagName = extraTag ? `${name}-${extraTag}` : name;
  const scriptPath = path.join(dir, `${tagName}.mjs`);
  fs.writeFileSync(scriptPath, jsBody, "utf8");
  const shPath = path.join(dir, tagName);
  fs.writeFileSync(shPath, `#!/bin/sh\nexec "${process.execPath}" "${scriptPath}" "$@"\n`, { mode: 0o755 });
  return shPath;
}

function makeSampleQuotaJson(displayName = "Gemini 旗舰池", resetTime = "2026-12-10T18:00:00Z", extra = {}) {
  return JSON.stringify({
    status: "SUCCESS",
    data: {
      groups: [
        {
          name: displayName,
          buckets: [
            {
              id: "b-5h",
              name: "5h",
              window: "5h",
              remaining_fraction: 0.72,
              reset_time: resetTime,
            },
          ],
        },
      ],
    },
    ...extra,
  });
}

// =============================================================================
// H-3: Real node:sqlite gen_metadata Protobuf Builder + Parser Sandbox
// =============================================================================
function encodeVarint(n) {
  const bytes = [];
  let v = BigInt(n);
  while (v >= 0x80n) {
    bytes.push(Number((v & 0x7fn) | 0x80n));
    v >>= 7n;
  }
  bytes.push(Number(v));
  return Buffer.from(bytes);
}
function pbVarint(fieldNum, val) {
  return Buffer.concat([encodeVarint((fieldNum << 3) | 0), encodeVarint(val)]);
}
function pbBytes(fieldNum, payload) {
  const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), "utf8");
  return Buffer.concat([encodeVarint((fieldNum << 3) | 2), encodeVarint(buf.length), buf]);
}
function buildGenMetadataRow({ reqId, cascadeId, stepIdx, inTok, cacheRead, outTok, thinkTok = 0, parentCascadeId = "" }) {
  const usage = Buffer.concat([
    pbVarint(1, 1402),
    pbVarint(2, inTok),
    pbVarint(3, outTok),
    pbVarint(5, cacheRead),
    pbVarint(6, 26),
    ...(thinkTok > 0 ? [pbVarint(9, thinkTok)] : []),
  ]);
  const kvPairs = [
    ["request_id", reqId],
    ["cascade_id", cascadeId],
    ...(parentCascadeId ? [["parent_cascade_id", parentCascadeId]] : []),
  ].map(([k, v]) => pbBytes(20, Buffer.concat([pbBytes(1, k), pbBytes(2, v)])));
  const chat = Buffer.concat([pbBytes(4, usage), pbBytes(19, "claude-opus-5-5-high"), pbBytes(21, "Claude Opus"), ...kvPairs]);
  return Buffer.concat([pbBytes(1, chat), pbBytes(2, encodeVarint(stepIdx))]);
}

function createRealSqliteMetricsSandbox(src = cnDaemonSrc) {
  // Slice real protobuf + parseConversationMetrics helpers from daemon.mjs
  const protoSlice = extractSlice(src, "const textDecoder = new TextDecoder('utf-8');", "function formatContextCeiling(", "H3-proto");
  const parseSlice = extractSlice(src, "function parseConversationMetrics(", "function buildMetricsSyncState(", "H3-parseConv");
  // Fallback end marker if buildMetricsSyncState doesn't exist
  return { protoSlice, parseSlice };
}

function buildRealSqliteParser(src = cnDaemonSrc) {
  const protoStart = src.indexOf("function parseProtoAll(");
  assert.ok(protoStart !== -1, "Missing parseProtoAll");
  const parseEnd = src.indexOf("\nconst ", src.indexOf("function parseConversationMetrics("));
  const slice = src.slice(protoStart, parseEnd);
  return slice;
}

// =============================================================================
// H-4: Frontend Compiled `core/runtime.js` DOM Sandbox
// =============================================================================
function parseSimpleSelector(sel) {
  const s = sel.trim();
  const tagMatch = s.match(/^[a-zA-Z0-9_-]+/);
  const tag = tagMatch ? tagMatch[0].toUpperCase() : null;
  const idMatch = s.match(/#([a-zA-Z0-9_-]+)/);
  const id = idMatch ? idMatch[1] : null;
  const classes = [...s.matchAll(/\.([a-zA-Z0-9_-]+)/g)].map((m) => m[1]);
  const attrs = [];
  for (const m of s.matchAll(/\[([^\]=~^$*]+)(?:([~^$*]?=)(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/g)) {
    attrs.push({
      name: m[1].trim(),
      op: m[2] || null,
      val: m[3] ?? m[4] ?? m[5] ?? null,
    });
  }
  return { tag, id, classes, attrs };
}

function matchesSimple(el, parsed) {
  if (!el || el.nodeType !== 1) return false;
  if (parsed.tag && el.tagName !== parsed.tag) return false;
  if (parsed.id && el.id !== parsed.id) return false;
  for (const c of parsed.classes) {
    if (!el.classList.contains(c)) return false;
  }
  for (const a of parsed.attrs) {
    const v = el.getAttribute(a.name);
    if (a.op === null) {
      if (v === null) return false;
    } else if (a.op === "=") {
      if (v !== a.val) return false;
    } else if (a.op === "^=") {
      if (v === null || !v.startsWith(a.val)) return false;
    } else if (a.op === "$=") {
      if (v === null || !v.endsWith(a.val)) return false;
    } else if (a.op === "*=") {
      if (v === null || !v.includes(a.val)) return false;
    }
  }
  return true;
}

function matchesSelectorList(el, selectorList, scopeRoot = null) {
  const parts = String(selectorList || "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  for (const part of parts) {
    // Support combinators: space (descendant) and > (direct child), plus :scope
    const tokens = part
      .replace(/\s*>\s*/g, " > ")
      .trim()
      .split(/\s+/);
    const rev = [...tokens].reverse();
    let cur = el;
    let ok = true;
    let idx = 0;
    const matchTok = (node, tok) => (tok === ":scope" ? node === scopeRoot : matchesSimple(node, parseSimpleSelector(tok)));
    while (idx < rev.length) {
      const tok = rev[idx++];
      if (tok === ">") {
        const parentTok = rev[idx++];
        if (!cur.parentElement || !matchTok(cur.parentElement, parentTok)) {
          ok = false;
          break;
        }
        cur = cur.parentElement;
      } else {
        if (idx === 1) {
          if (!matchTok(cur, tok)) {
            ok = false;
            break;
          }
        } else {
          // ancestor match
          let anc = cur.parentElement;
          let found = false;
          while (anc) {
            if (matchTok(anc, tok)) {
              cur = anc;
              found = true;
              break;
            }
            anc = anc.parentElement;
          }
          if (!found) {
            ok = false;
            break;
          }
        }
      }
    }
    if (ok) return true;
  }
  return false;
}

function createFrontendRuntimeSandbox(repoRoot, opts = {}) {
  const runtimeSrc = fs.readFileSync(path.join(repoRoot, "core", "runtime.js"), "utf8");
  const clock = opts.clock || new VirtualClock(opts.startMs ?? Date.UTC(2026, 11, 10, 12, 0, 0));
  const storageMap = new Map(Object.entries(opts.initialStorage || {}));
  const elementsById = new Map();
  const docListeners = new Map();
  const winListeners = new Map();
  const intervals = [];

  class MockClassList {
    constructor() {
      this._set = new Set();
    }
    add(...ns) {
      for (const n of ns) if (n) this._set.add(n);
    }
    remove(...ns) {
      for (const n of ns) this._set.delete(n);
    }
    contains(n) {
      return this._set.has(n);
    }
    toggle(n, force) {
      const next = force !== undefined ? !!force : !this._set.has(n);
      if (next) this._set.add(n);
      else this._set.delete(n);
      return next;
    }
    setFromString(s) {
      this._set = new Set(String(s || "").trim().split(/\s+/).filter(Boolean));
    }
    toString() {
      return [...this._set].join(" ");
    }
  }

  class MockStyle {
    constructor() {
      this._p = new Map();
    }
    setProperty(k, v) {
      this._p.set(k, String(v));
    }
    getPropertyValue(k) {
      return this._p.get(k) || "";
    }
    removeProperty(k) {
      this._p.delete(k);
    }
  }

  let documentElement;
  class MockElement {
    constructor(tagName) {
      this.tagName = String(tagName || "DIV").toUpperCase();
      this.nodeType = 1;
      this.attributes = new Map();
      this.children = [];
      this.parentNode = null;
      this.parentElement = null;
      this.classList = new MockClassList();
      this.style = new MockStyle();
      this._id = "";
      this._textContent = "";
      this.innerHTML = "";
      this._listeners = new Map();
      this.sheet = { disabled: false };
      this.disabled = false;
      this.type = "";
    }
    get id() {
      return this._id;
    }
    set id(v) {
      if (this._id && elementsById.get(this._id) === this) elementsById.delete(this._id);
      this._id = String(v || "");
      if (this._id) elementsById.set(this._id, this);
    }
    get className() {
      return this.classList.toString();
    }
    set className(v) {
      this.classList.setFromString(v);
    }
    get textContent() {
      if (this.children.length === 0) return this._textContent;
      return this.children.map((c) => c.textContent).join("");
    }
    set textContent(v) {
      this.children.forEach((c) => {
        c.parentNode = null;
        c.parentElement = null;
      });
      this.children = [];
      this._textContent = String(v ?? "");
    }
    get childNodes() {
      return this.children;
    }
    get firstElementChild() {
      return this.children[0] || null;
    }
    get lastElementChild() {
      return this.children[this.children.length - 1] || null;
    }
    get nextElementSibling() {
      if (!this.parentElement) return null;
      const idx = this.parentElement.children.indexOf(this);
      return idx >= 0 && idx + 1 < this.parentElement.children.length ? this.parentElement.children[idx + 1] : null;
    }
    get nextSibling() {
      return this.nextElementSibling;
    }
    get previousElementSibling() {
      if (!this.parentElement) return null;
      const idx = this.parentElement.children.indexOf(this);
      return idx > 0 ? this.parentElement.children[idx - 1] : null;
    }
    get isConnected() {
      let cur = this;
      while (cur) {
        if (cur === documentElement) return true;
        cur = cur.parentElement;
      }
      return false;
    }
    setAttribute(k, v) {
      const key = String(k);
      const val = String(v);
      this.attributes.set(key, val);
      if (key === "id") this.id = val;
      if (key === "class") this.className = val;
    }
    getAttribute(k) {
      const key = String(k);
      if (key === "id") return this._id || null;
      if (key === "class") return this.className || null;
      return this.attributes.has(key) ? this.attributes.get(key) : null;
    }
    hasAttribute(k) {
      return this.getAttribute(k) !== null;
    }
    removeAttribute(k) {
      const key = String(k);
      this.attributes.delete(key);
      if (key === "id") this.id = "";
    }
    _detach() {
      if (this.parentElement) {
        const idx = this.parentElement.children.indexOf(this);
        if (idx >= 0) this.parentElement.children.splice(idx, 1);
      }
      this.parentNode = null;
      this.parentElement = null;
    }
    appendChild(child) {
      if (!child || typeof child !== "object") return child;
      child._detach();
      child.parentNode = this;
      child.parentElement = this;
      this.children.push(child);
      return child;
    }
    insertBefore(child, ref) {
      if (!ref) return this.appendChild(child);
      if (child === ref) return child;
      child._detach();
      const idx = this.children.indexOf(ref);
      if (idx < 0) return this.appendChild(child);
      child.parentNode = this;
      child.parentElement = this;
      this.children.splice(idx, 0, child);
      return child;
    }
    after(...nodes) {
      if (!this.parentElement) return;
      let ref = this.nextElementSibling;
      for (const n of nodes) {
        this.parentElement.insertBefore(n, ref);
      }
    }
    remove() {
      const walkRemoveIds = (node) => {
        if (node._id && elementsById.get(node._id) === node) elementsById.delete(node._id);
        for (const c of node.children) walkRemoveIds(c);
      };
      walkRemoveIds(this);
      this._detach();
    }
    contains(other) {
      let cur = other;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentElement;
      }
      return false;
    }
    matches(sel) {
      return matchesSelectorList(this, sel);
    }
    closest(sel) {
      let cur = this;
      while (cur) {
        if (cur.matches(sel)) return cur;
        cur = cur.parentElement;
      }
      return null;
    }
    querySelectorAll(sel) {
      const out = [];
      const self = this;
      const walk = (node) => {
        for (const c of node.children) {
          if (matchesSelectorList(c, sel, self)) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    }
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    }
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, new Set());
      this._listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) {
      this._listeners.get(type)?.delete(fn);
    }
    dispatchEvent(ev) {
      const e = Object.assign({ target: this, currentTarget: this, preventDefault() {}, stopPropagation() {} }, ev);
      for (const fn of this._listeners.get(e.type) || []) {
        fn.call(this, e);
      }
      return true;
    }
    click() {
      this.dispatchEvent({ type: "click" });
    }
    getBoundingClientRect() {
      return { left: 10, top: 10, right: 200, bottom: 40, width: 190, height: 30 };
    }
    getClientRects() {
      return [this.getBoundingClientRect()];
    }
  }

  documentElement = new MockElement("html");
  const head = new MockElement("head");
  const body = new MockElement("body");
  documentElement.appendChild(head);
  documentElement.appendChild(body);

  // Build realistic Appearance settings card DOM
  const agyCard = new MockElement("div");
  agyCard.className = "agy-card";
  const themeRow = new MockElement("div");
  themeRow.className = "py-2 px-3 w-full bg-transparent flex justify-between gap-4 items-center";
  const themeGroup = new MockElement("div");
  themeGroup.setAttribute("data-slot", "toggle-group");
  themeGroup.setAttribute("data-ag-theme-toggle-group", "1");
  themeGroup.className = "inline-flex";
  const lightBtn = new MockElement("button");
  lightBtn.setAttribute("data-ag-native-theme-slot", "light");
  lightBtn.setAttribute("aria-label", "Light");
  lightBtn.className = "btn-opt";
  themeGroup.appendChild(lightBtn);
  themeRow.appendChild(themeGroup);
  agyCard.appendChild(themeRow);
  body.appendChild(agyCard);

  const docState = { hidden: false, visibilityState: "visible" };
  const document = {
    documentElement,
    head,
    body,
    readyState: "complete",
    get hidden() {
      return docState.hidden;
    },
    get visibilityState() {
      return docState.visibilityState;
    },
    createElement: (tag) => new MockElement(tag),
    createElementNS: (_ns, tag) => new MockElement(tag),
    createTextNode: (t) => ({ nodeType: 3, textContent: String(t ?? "") }),
    getElementById: (id) => elementsById.get(String(id)) || null,
    getElementsByTagName: (tag) => documentElement.querySelectorAll(tag),
    querySelector: (sel) => documentElement.querySelector(sel),
    querySelectorAll: (sel) => documentElement.querySelectorAll(sel),
    addEventListener: (type, fn) => {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener: (type, fn) => {
      docListeners.get(type)?.delete(fn);
    },
    dispatchEvent: (ev) => {
      for (const fn of docListeners.get(ev.type) || []) fn(ev);
    },
  };

  const setSmartCalls = [];
  const visReportCalls = [];
  const officialQueryCalls = [];

  const localStorage = {
    getItem: (k) => (storageMap.has(String(k)) ? storageMap.get(String(k)) : null),
    setItem: (k, v) => storageMap.set(String(k), String(v)),
    removeItem: (k) => storageMap.delete(String(k)),
  };

  const windowObj = {
    document,
    localStorage,
    history: { pushState() {}, replaceState() {} },
    __APP_CONFIG__: { productName: "antigravity" },
    location: { protocol: "vscode-file:", hostname: "", pathname: "/", search: "", href: "vscode-file://vscode-app/index.html" },
    navigator: { language: opts.navigatorLanguage || "zh-CN", platform: "MacIntel" },
    innerWidth: 1280,
    innerHeight: 800,
    devicePixelRatio: 2,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    getComputedStyle: () => ({ display: "flex", flexDirection: "column", getPropertyValue: () => "" }),
    requestAnimationFrame: (fn) => clock.setTimeout(fn, 16),
    cancelAnimationFrame: (h) => clock.clearTimeout(h),
    addEventListener: (type, fn) => {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(fn);
    },
    removeEventListener: (type, fn) => {
      winListeners.get(type)?.delete(fn);
    },
    dispatchEvent: (ev) => {
      for (const fn of winListeners.get(ev.type) || []) fn(ev);
    },
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    setInterval: (fn, ms) => {
      const rec = { fn, ms, cleared: false };
      intervals.push(rec);
      return rec;
    },
    clearInterval: (rec) => {
      if (rec) rec.cleared = true;
    },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    __agSetQuotaSmartRefresh: (val) => setSmartCalls.push(val),
    __agReportQuotaVisibility: (raw) => {
      let parsed = null;
      try {
        parsed = JSON.parse(raw);
      } catch {}
      visReportCalls.push({ raw, parsed, atMs: clock.now() });
    },
    __agQueryOfficialQuota: (raw) => officialQueryCalls.push(raw),
  };
  windowObj.window = windowObj;
  windowObj.top = windowObj;
  windowObj.parent = windowObj;
  windowObj.self = windowObj;
  windowObj.globalThis = windowObj;

  const modulesCfg = {
    i18n: opts.i18n !== false,
    metrics: false,
    quotaBar: opts.quotaBar !== false,
    tokenAnalytics: false,
    contextMenu: false,
    perfShield: false,
    updateCheck: false,
    deadlockHealer: false,
    coldBootHealer: false,
    customCss: false,
    customJs: false,
  };
  const bootPayload = {
    version: "6.3.14-test",
    enabled: true,
    preset: "parchment",
    darkPreset: "midnight",
    installedLocale: opts.installedLocale ?? "zh-CN",
    quotaBarSmartRefresh: opts.quotaBarSmartRefresh ?? false,
    cssText: "",
    dict: {},
    modules: modulesCfg,
    config: {
      enabled: true,
      preset: "parchment",
      darkPreset: "midnight",
      installedLocale: opts.installedLocale ?? "zh-CN",
      quotaBarSmartRefresh: opts.quotaBarSmartRefresh ?? false,
      modules: modulesCfg,
    },
  };

  const sandboxCtx = vm.createContext({
    ...windowObj,
    console: { log() {}, warn() {}, error() {}, debug() {} },
    Date: clock.makeMockDate(),
    URLSearchParams,
    DOMParser: class {},
    Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    Element: MockElement,
    HTMLElement: MockElement,
    Event: class {
      constructor(t) {
        this.type = t;
      }
    },
    CustomEvent: class {
      constructor(t, o) {
        this.type = t;
        this.detail = o?.detail;
      }
    },
    __AG_BOOT_PAYLOAD__: bootPayload,
  });

  vm.runInContext(runtimeSrc, sandboxCtx);

  return {
    clock,
    window: windowObj,
    document,
    agyCard,
    docState,
    storageMap,
    setSmartCalls,
    visReportCalls,
    officialQueryCalls,
    intervals,
    setLanguage(lang) {
      const norm = lang === "ja" ? "ja" : lang === "en" ? "en" : "zh-CN";
      documentElement.setAttribute("data-ag-lang", norm);
      documentElement.setAttribute("lang", norm);
      windowObj.__ag_sync_quota_bar_fn?.();
    },
    fireIntervals(msFilter = null) {
      for (const rec of intervals) {
        if (rec.cleared) continue;
        if (msFilter !== null && rec.ms !== msFilter) continue;
        rec.fn();
      }
    },
  };
}

// =============================================================================
// Scenario Registry & Runner
// =============================================================================
const results = [];

async function runScenario(id, title, fn) {
  const t0 = Date.now();
  try {
    const out = await fn();
    const verdict = out.verdict || "PASS";
    results.push({
      id,
      title,
      verdict,
      measured: out.measured || {},
      evidence: out.evidence || "",
      durationMs: Date.now() - t0,
    });
  } catch (err) {
    results.push({
      id,
      title,
      verdict: "FAIL",
      measured: { error: String(err?.message || err) },
      evidence: String(err?.stack || err).split("\n").slice(0, 4).join(" | "),
      durationMs: Date.now() - t0,
    });
  }
}

// =============================================================================
// H-5 / O-24: CN <-> EN Drift & Release Integrity (Static, fast)
// =============================================================================
await runScenario("O-24", "CN↔EN 漂移与发布完整性（切片 diff / manifest / src 重构建 / theme.css / git status / 回归）", async () => {
  const checks = {};
  const failures = [];

  const stripComments = (code) =>
    code
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "")
      .replace(/\s+$/gm, "")
      .replace(/\n{2,}/g, "\n")
      .trim();

  // a) 4-slice CN <-> EN diff + quota_cli.mjs sha256
  if (!HAS_EN_REPO) {
    failures.push(`EN repo not found at ${EN_ROOT}`);
  } else {
    const slicePairs = [
      ["norm_persist", "function normalizeQuotaSmartRefreshValue(", "function normalizeTokenIconStyleValue("],
      ["state_consts", "let cachedOfficialAgyBinary = null;", "function isOfficialAgyExecutable("],
      ["stream_exec", "function parseOfficialAgyResetEpochSec(", "async function execOfficialAgyUsageOnce("],
      ["state_machine", "async function queryOfficialQuotaViaAgyCli(", "const BROWSER_PREVIEW_EXT_WHITELIST_RE"],
    ];
    const diffSlices = [];
    for (const [name, s, e] of slicePairs) {
      const cnS = stripComments(extractSlice(cnDaemonSrc, s, e, `CN:${name}`));
      const enS = stripComments(extractSlice(enDaemonSrc, s, e, `EN:${name}`));
      if (cnS !== enS) diffSlices.push(name);
    }
    checks.daemonSliceDrift = diffSlices;
    if (diffSlices.length > 0) failures.push(`CN/EN daemon slice drift in: ${diffSlices.join(",")}`);

    const shaFile = (p) => crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
    const cnQ = shaFile(path.join(CN_ROOT, "plugins/chuanban-token-analytics/sidecars/token_analytics/quota_cli.mjs"));
    const enQ = shaFile(path.join(EN_ROOT, "plugins/chuanban-token-analytics/sidecars/token_analytics/quota_cli.mjs"));
    checks.quotaCliMatch = cnQ === enQ;
    if (cnQ !== enQ) failures.push(`quota_cli.mjs sha256 mismatch CN=${cnQ.slice(0, 12)} EN=${enQ.slice(0, 12)}`);

    // Check D-14 header comment in quota_cli.mjs
    const quotaCliHeader = fs
      .readFileSync(path.join(CN_ROOT, "plugins/chuanban-token-analytics/sidecars/token_analytics/quota_cli.mjs"), "utf8")
      .split("\n")
      .slice(0, 15)
      .join("\n");
    checks.quotaCliHeaderFixed = !quotaCliHeader.includes("execFile") && quotaCliHeader.includes("spawn");
    if (!checks.quotaCliHeaderFixed) failures.push("quota_cli.mjs header comment still references execFile");
  }

  // b) manifest.json 6.3.16 + sha256/bytes
  for (const [label, root] of HAS_EN_REPO
    ? [
        ["CN", CN_ROOT],
        ["EN", EN_ROOT],
      ]
    : [["CN", CN_ROOT]]) {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, "core", "manifest.json"), "utf8"));
    checks[`${label}_version`] = manifest.version;
    if (manifest.version !== "6.3.16") failures.push(`${label} manifest version=${manifest.version}, expected 6.3.16`);
    for (const rel of ["daemon.mjs", "runtime.js", "theme.css"]) {
      const entry = manifest.files?.[rel];
      const buf = fs.readFileSync(path.join(root, "core", rel));
      const actualSha = crypto.createHash("sha256").update(buf).digest("hex");
      if (!entry || entry.sha256 !== actualSha || entry.bytes !== buf.length) {
        failures.push(`${label} manifest mismatch for ${rel}`);
      }
    }
  }

  // c) Rebuild CN src/ to tmp dir & byte-compare runtime.js and theme.css
  const rebuildDir = fs.mkdtempSync(path.join(tmpRoot, "rebuild-core-"));
  execFileSync(process.execPath, [path.join(CN_ROOT, "scripts/build.mjs"), "--target", "runtime", "--edition", "zh", "--out-core", rebuildDir], {
    cwd: CN_ROOT,
    stdio: "pipe",
  });
  execFileSync(process.execPath, [path.join(CN_ROOT, "scripts/build.mjs"), "--target", "styles", "--edition", "zh", "--out-core", rebuildDir], {
    cwd: CN_ROOT,
    stdio: "pipe",
  });
  const rtByteEq = Buffer.compare(
    fs.readFileSync(path.join(CN_ROOT, "core/runtime.js")),
    fs.readFileSync(path.join(rebuildDir, "runtime.js"))
  ) === 0;
  const cssByteEq = Buffer.compare(
    fs.readFileSync(path.join(CN_ROOT, "core/theme.css")),
    fs.readFileSync(path.join(rebuildDir, "theme.css"))
  ) === 0;
  checks.cnSrcRebuildRuntimeExact = rtByteEq;
  checks.cnSrcRebuildCssExact = cssByteEq;
  if (!rtByteEq) failures.push("CN core/runtime.js differs from fresh src/ build");
  if (!cssByteEq) failures.push("CN core/theme.css differs from fresh src/ build");

  // d) EN runtime.js 3-lang strings & theme.css 4-state selectors
  if (HAS_EN_REPO) {
    const enRt = fs.readFileSync(path.join(EN_ROOT, "core/runtime.js"), "utf8");
    const enCss = fs.readFileSync(path.join(EN_ROOT, "core/theme.css"), "utf8");
    const has3Lang =
      enRt.includes("按消耗自动刷新") &&
      enRt.includes("消費量に応じた自動更新") &&
      enRt.includes("Smart Auto-Refresh on Usage");
    const cssMatches = enCss.match(/\[data-ag-qb-smart-switch="1"\]/g) || [];
    checks.enRuntime3Lang = has3Lang;
    checks.enCssSmartSwitchRules = cssMatches.length;
    if (!has3Lang) failures.push("EN runtime.js missing 3-language smartRefresh strings");
    if (cssMatches.length < 4) failures.push(`EN theme.css has only ${cssMatches.length} smart-switch rules (<4)`);
  }

  // e) git status no UU
  const cnStatus = execFileSync("git", ["-C", CN_ROOT, "status", "--porcelain"], { encoding: "utf8" });
  const hasUU = /^UU\s/m.test(cnStatus);
  checks.cnGitHasUU = hasUU;
  if (hasUU) failures.push("CN git status still contains unmerged UU file");

  // f) Run existing scripts/verify-official-quota-stream.mjs baseline
  const streamOut = execFileSync(process.execPath, [path.join(CN_ROOT, "scripts/verify-official-quota-stream.mjs")], {
    cwd: CN_ROOT,
    encoding: "utf8",
  });
  checks.baselineStreamScriptPass = streamOut.includes("PASS");
  if (!checks.baselineStreamScriptPass) failures.push("scripts/verify-official-quota-stream.mjs did not print PASS");

  return {
    verdict: failures.length === 0 ? "PASS" : "FAIL",
    measured: checks,
    evidence: failures.length === 0 ? "CN/EN slices, quota_cli, manifests, src rebuild, CSS, git status & stream baseline all clean" : failures.join("; "),
  };
});

// =============================================================================
// M-01 & O-01: Default OFF & Safe Mode Red Line (Zero Auto Process Spawns)
// =============================================================================
await runScenario("M-01", "默认关闭与安全模式红线（卡片关/安全模式零派生；卡片开+智能刷新关仅冷启动首拉1次）", async () => {
  const zeroSpawnCases = [
    { name: "quotaBar_false", opts: { activeConfig: { enabled: true, modules: { quotaBar: false }, quotaBarSmartRefresh: true } } },
    { name: "master_enabled_false", opts: { activeConfig: { enabled: false, modules: { quotaBar: true }, quotaBarSmartRefresh: true } } },
    { name: "SAFE_MODE_true", opts: { SAFE_MODE: true, activeConfig: { enabled: true, modules: { quotaBar: true }, quotaBarSmartRefresh: true } } },
    { name: "RUN_ONCE_true", opts: { RUN_ONCE: true, activeConfig: { enabled: true, modules: { quotaBar: true }, quotaBarSmartRefresh: true } } },
  ];
  const measured = {};
  for (const c of zeroSpawnCases) {
    const sb = createDaemonStateMachineSandbox(cnDaemonSrc, c.opts);
    sb.addPageTarget("w1");
    const nowSec = Math.floor(sb.clock.now() / 1000);
    sb.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: 0, resetSecs: [nowSec - 10] }));
    sb.api.recordQuotaReservoirObservation("c-m01", { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 });
    sb.api.recordQuotaReservoirObservation("c-m01", { calls: 30, inTok: 100000, cacheTok: 0, billedOut: 80000 });
    await sb.clock.advance(20000);
    await sb.api.evaluateQuotaSmartRefresh("reservoir");
    const coldGate = sb.api.isQuotaColdBootGateOpen();
    const gate = sb.api.isQuotaSmartRefreshGateOpen();
    measured[c.name] = { coldGate, gate, cliCalls: sb.cliCalls.length, armed: sb.api.getState().armed };
    assert.equal(coldGate, false, `${c.name}: coldGate must be false`);
    assert.equal(gate, false, `${c.name}: gate must be false`);
    assert.equal(sb.cliCalls.length, 0, `${c.name}: cliCalls must be 0`);
  }

  // Issue #91: quotaBar=true + smartRefresh=false -> coldGate=true, smartGate=false -> 1 cold_boot hydration, 0 reservoir calls
  const sbDecoupled = createDaemonStateMachineSandbox(cnDaemonSrc, {
    activeConfig: { enabled: true, modules: { quotaBar: true }, quotaBarSmartRefresh: false },
  });
  sbDecoupled.addPageTarget("w1");
  const nowSecD = Math.floor(sbDecoupled.clock.now() / 1000);
  sbDecoupled.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: 0, resetSecs: [nowSecD - 10] }));
  sbDecoupled.api.recordQuotaReservoirObservation("c-m01d", { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 });
  sbDecoupled.api.recordQuotaReservoirObservation("c-m01d", { calls: 30, inTok: 100000, cacheTok: 0, billedOut: 80000 });
  await sbDecoupled.clock.advance(300000);
  await sbDecoupled.api.evaluateQuotaSmartRefresh("reservoir");
  measured.smartRefresh_default_false = {
    coldGate: sbDecoupled.api.isQuotaColdBootGateOpen(),
    gate: sbDecoupled.api.isQuotaSmartRefreshGateOpen(),
    cliCalls: sbDecoupled.cliCalls.length,
    armed: sbDecoupled.api.getState().armed,
  };
  assert.equal(measured.smartRefresh_default_false.coldGate, true);
  assert.equal(measured.smartRefresh_default_false.gate, false);
  assert.equal(sbDecoupled.cliCalls.length, 1, "Decoupled cold boot must fire once on startup when quotaBar=true");
  assert.equal(sbDecoupled.api.getState().armed, false);

  return { verdict: "PASS", measured, evidence: "4 closed-card states produced 0 CLI spawns; quotaBar=true + smartRefresh=false hydrated once on startup and 0 reservoir spawns" };
});

await runScenario("O-01", "智能刷新 OFF 仅冷启动首拉 1 次、后续零自动子进程（200次大额观测+过期reset+2h推进+基线推进+前端OFF静默）", async () => {
  const sb = createDaemonStateMachineSandbox(cnDaemonSrc, {
    activeConfig: { enabled: true, modules: { quotaBar: true }, quotaBarSmartRefresh: false },
  });
  sb.addPageTarget("w1");
  sb.addPageTarget("w2");
  const nowSec = Math.floor(sb.clock.now() / 1000);
  sb.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: 0, resetSecs: [nowSec - 60] }));
  sb.api.handleQuotaVisibilityReport("w2", JSON.stringify({ visible: true, cachedUpdatedAtSec: 0, resetSecs: [nowSec - 30] }));
  for (let i = 1; i <= 200; i++) {
    sb.api.recordQuotaReservoirObservation("c-heavy", { calls: i, inTok: i * 1000, cacheTok: 0, billedOut: i * 50000 });
  }
  await sb.clock.advance(2 * 3600 * 1000);
  const st = sb.api.getState();
  const base = sb.api.getBaselines().get("c-heavy");
  assert.equal(sb.cliCalls.length, 1, "Only 1 initial cold_boot call allowed over 2h when smartRefresh=false");
  assert.equal(st.accumulatedWeight, 0);
  assert.equal(st.accumulatedCalls, 0);
  assert.equal(st.armed, false);
  assert.equal(st.coldBootTimer, null);
  assert.equal(st.settleTimer, null);
  assert.equal(st.resetTimer, null);
  assert.equal(base?.billedOut, 200 * 50000, "Baseline must still advance to latest high-water while OFF");

  // Frontend H-4 check: OFF state never triggers __agQueryOfficialQuota or expired visibility spam
  const fe = createFrontendRuntimeSandbox(CN_ROOT, {
    quotaBarSmartRefresh: false,
    initialStorage: {
      "ag-quota-cache-v1": JSON.stringify({
        updatedAtSec: nowSec - 3600,
        groups: [{ poolKey: "Gemini", displayName: "Gemini", buckets: [{ id: "b1", window: "5h", remainingFraction: 0.5, resetSec: nowSec - 10 }] }],
      }),
    },
  });
  const visBefore = fe.visReportCalls.length;
  fe.fireIntervals(60000);
  fe.fireIntervals(60000);
  assert.equal(fe.officialQueryCalls.length, 0, "Frontend OFF must never call __agQueryOfficialQuota");
  assert.equal(fe.visReportCalls.length, visBefore, "Frontend OFF checkExpiredWindowsAndFetch must not spam visibility report");

  return {
    verdict: "PASS",
    measured: {
      cliCalls: sb.cliCalls.length,
      accumulatedWeight: st.accumulatedWeight,
      baselineBilledOut: base.billedOut,
      liveTimers: sb.clock.liveCount,
      frontendOfficialQueries: fe.officialQueryCalls.length,
      frontendVisReportsDuringExpiredPoll: fe.visReportCalls.length - visBefore,
    },
    evidence: "Zero spawns over 200 observations + 2h; high-water baseline tracked; frontend OFF completely silent",
  };
});

// =============================================================================
// M-04, O-03, O-04: High-Water Baseline, Monotonicity & 128-cap MRU
// =============================================================================
await runScenario("M-04", "历史长会话基线防误爆 + 回退抗双计 + 128 上限 MRU 淘汰", async () => {
  const sb = createDaemonStateMachineSandbox(cnDaemonSrc);
  sb.addPageTarget("w1");
  sb.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: Math.floor(sb.clock.now() / 1000) }));
  for (let i = 1; i <= 5; i++) {
    sb.api.recordQuotaReservoirObservation(`cascade-${i}`, { calls: 120, inTok: 400000, cacheTok: 2000000, billedOut: 80000 });
  }
  // WSL temporary dip & recovery
  sb.api.recordQuotaReservoirObservation("cascade-1", { calls: 100, inTok: 350000, cacheTok: 1500000, billedOut: 60000 });
  sb.api.recordQuotaReservoirObservation("cascade-1", { calls: 120, inTok: 400000, cacheTok: 2000000, billedOut: 80000 });
  await sb.clock.advance(20000);
  const st = sb.api.getState();
  assert.equal(st.accumulatedWeight, 0);
  assert.equal(st.accumulatedCalls, 0);
  assert.equal(st.armed, false);
  assert.equal(sb.cliCalls.length, 0);

  // Exceed 128 cap
  for (let i = 0; i < 140; i++) {
    sb.api.recordQuotaReservoirObservation(`cap-${i}`, { calls: 1, inTok: 10, cacheTok: 0, billedOut: 10 });
  }
  assert.equal(sb.api.getBaselines().size, 128);
  return {
    verdict: "PASS",
    measured: {
      accumulatedWeight: st.accumulatedWeight,
      accumulatedCalls: st.accumulatedCalls,
      armed: st.armed,
      cliCalls: sb.cliCalls.length,
      baselineSizeAfter145: sb.api.getBaselines().size,
    },
    evidence: "5 long histories + transient dip/recovery yielded 0 delta & 0 CLI calls; 128 MRU cap enforced",
  };
});

await runScenario("O-03", "单调高水位回退抗双计 + 双窗口同会话去重 + 切走回切一次性计入", async () => {
  const sb = createDaemonStateMachineSandbox(cnDaemonSrc);
  sb.addPageTarget("w1");
  sb.addPageTarget("w2");
  sb.api.setLastSuccessMs(sb.clock.now() - 3600000);
  // Sequence: 10 -> 15 -> 12 -> 14 -> 20
  sb.api.recordQuotaReservoirObservation("A", { calls: 10, inTok: 1000, cacheTok: 0, billedOut: 100 });
  sb.api.recordQuotaReservoirObservation("A", { calls: 15, inTok: 1500, cacheTok: 0, billedOut: 150 });
  // Dual window duplicate report of exact same totals
  const dup = sb.api.recordQuotaReservoirObservation("A", { calls: 15, inTok: 1500, cacheTok: 0, billedOut: 150 });
  assert.equal(dup.deltaCalls, 0);
  assert.equal(dup.deltaWeight, 0);
  sb.api.recordQuotaReservoirObservation("A", { calls: 12, inTok: 1200, cacheTok: 0, billedOut: 120 });
  sb.api.recordQuotaReservoirObservation("A", { calls: 14, inTok: 1400, cacheTok: 0, billedOut: 140 });
  sb.api.recordQuotaReservoirObservation("A", { calls: 20, inTok: 2000, cacheTok: 0, billedOut: 200 });
  const callsAfterSeq = sb.api.getState().accumulatedCalls;
  const baseA = sb.api.getBaselines().get("A");
  assert.equal(callsAfterSeq, 10, `Expected accumulatedCalls=10 (5+0+0+5), got ${callsAfterSeq}`);
  assert.equal(baseA.calls, 20);

  // Switch A -> B -> A with offline growth of +30000 billedOut on A
  sb.api.clearQuotaReservoirRuntimeState({ resetBaselines: false });
  sb.api.recordQuotaReservoirObservation("B", { calls: 5, inTok: 100, cacheTok: 0, billedOut: 100 });
  const resReturn = sb.api.recordQuotaReservoirObservation("A", { calls: 21, inTok: 2000, cacheTok: 0, billedOut: 30200 });
  assert.equal(resReturn.deltaWeight, 150000);
  assert.equal(sb.api.getState().armed, true);

  return {
    verdict: "PASS",
    measured: { callsAfterSeq, dupDeltaCalls: dup.deltaCalls, finalBaseCalls: baseA.calls, returnDeltaWeight: resReturn.deltaWeight, armed: sb.api.getState().armed },
    evidence: "Monotonic high-water delta=10, duplicate window delta=0, return-to-A offline growth=+150000 armed",
  };
});

await runScenario("O-04", "基线容量 128 MRU 淘汰顺序（触达 c0 后淘汰 c1，重入 Δ=0）", async () => {
  const sb = createDaemonStateMachineSandbox(cnDaemonSrc);
  for (let i = 0; i < 128; i++) {
    sb.api.recordQuotaReservoirObservation(`c${i}`, { calls: 10, inTok: 100, cacheTok: 0, billedOut: 100 });
  }
  // Touch c0 to promote to MRU
  sb.api.recordQuotaReservoirObservation("c0", { calls: 10, inTok: 100, cacheTok: 0, billedOut: 100 });
  // Insert c128 -> must evict c1, keep c0
  sb.api.recordQuotaReservoirObservation("c128", { calls: 10, inTok: 100, cacheTok: 0, billedOut: 100 });
  const m = sb.api.getBaselines();
  assert.equal(m.size, 128);
  assert.equal(m.has("c0"), true, "c0 should be retained after MRU promotion");
  assert.equal(m.has("c1"), false, "c1 should be evicted as LRU");
  assert.equal(m.has("c128"), true);
  // Re-entering evicted c1 with huge totals must re-baseline with delta=0
  const reenter = sb.api.recordQuotaReservoirObservation("c1", { calls: 999, inTok: 500000, cacheTok: 0, billedOut: 500000 });
  assert.equal(reenter.initialized, true);
  assert.equal(reenter.deltaWeight, 0);
  assert.equal(sb.api.getState().armed, false);
  return {
    verdict: "PASS",
    measured: { size: m.size, hasC0: m.has("c0"), hasC1BeforeReenter: false, reenterInitialized: reenter.initialized, reenterDeltaWeight: reenter.deltaWeight },
    evidence: "c0 promoted, c1 evicted on 129th insert, evicted c1 re-entered with initialized=true delta=0",
  };
});

// =============================================================================
// M-05 & O-02: Equivalent Weight Formula & Dual Threshold Boundaries
// =============================================================================
await runScenario("M-05", "等效消耗公式与双阈值门控（轻问答 / 权重满池 / 步数满池）", async () => {
  const runCase = async (steps) => {
    const sb = createDaemonStateMachineSandbox(cnDaemonSrc);
    sb.addPageTarget("w1");
    const nowSec = Math.floor(sb.clock.now() / 1000);
    sb.api.setLastSuccessMs(sb.clock.now() - 3600000);
    sb.api.getState().coldBootEvaluated = true;
    sb.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: nowSec - 300 }));
    sb.api.recordQuotaReservoirObservation("c1", { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 });
    let totals = { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 };
    for (const s of steps) {
      totals = {
        calls: totals.calls + s.calls,
        inTok: totals.inTok + s.inTok,
        cacheTok: totals.cacheTok + s.cacheTok,
        billedOut: totals.billedOut + s.billedOut,
      };
      sb.api.recordQuotaReservoirObservation("c1", totals);
    }
    const armedBeforeWait = sb.api.getState().armed;
    const accW = sb.api.getState().accumulatedWeight;
    const accC = sb.api.getState().accumulatedCalls;
    await sb.clock.advance(10000);
    return { armedBeforeWait, accW, accC, cliCalls: sb.cliCalls.length };
  };

  const p1 = await runCase([
    { calls: 1, inTok: 1000, cacheTok: 10000, billedOut: 200 },
    { calls: 1, inTok: 1000, cacheTok: 10000, billedOut: 200 },
    { calls: 1, inTok: 1000, cacheTok: 10000, billedOut: 200 },
  ]);
  assert.equal(p1.armedBeforeWait, false);
  assert.equal(p1.accW, 9000);
  assert.equal(p1.cliCalls, 0);

  const p2 = await runCase([
    { calls: 1, inTok: 2500, cacheTok: 0, billedOut: 5500 },
    { calls: 1, inTok: 2500, cacheTok: 0, billedOut: 5500 },
  ]);
  assert.equal(p2.armedBeforeWait, true);
  assert.equal(p2.accW, 60000);
  assert.equal(p2.cliCalls, 1);

  const p3 = await runCase(Array.from({ length: 8 }, () => ({ calls: 1, inTok: 200, cacheTok: 0, billedOut: 50 })));
  assert.equal(p3.armedBeforeWait, true);
  assert.equal(p3.accW, 3600);
  assert.equal(p3.accC, 8);
  assert.equal(p3.cliCalls, 1);

  return { verdict: "PASS", measured: { light3Steps: p1, weightPath: p2, callsPath: p3 }, evidence: "All 3 threshold paths match exact formula & trigger counts" };
});

await runScenario("O-02", "等效权重与双阈值极限边界（59999→60000、600000×0.1浮点累加、NaN/负值防御）", async () => {
  const sb = createDaemonStateMachineSandbox(cnDaemonSrc);
  sb.addPageTarget("w1");
  sb.api.setLastSuccessMs(sb.clock.now() - 3600000);
  assert.equal(sb.api.computeQuotaEquivalentWeightDelta(1, 1, 1), 6.1);

  const init = sb.api.recordQuotaReservoirObservation("A", { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 });
  assert.equal(init.initialized, true);
  assert.equal(init.deltaWeight, 0);

  // a) 59999 & 7 calls -> false
  sb.api.recordQuotaReservoirObservation("A", { calls: 7, inTok: 4, cacheTok: 0, billedOut: 11999 });
  assert.equal(sb.api.getState().armed, false);
  // b) +1 inTok -> 60000 -> true
  sb.api.recordQuotaReservoirObservation("A", { calls: 7, inTok: 5, cacheTok: 0, billedOut: 11999 });
  assert.equal(sb.api.getState().armed, true);

  // c) calls=8, W=0 -> true
  sb.api.clearQuotaReservoirRuntimeState({ resetBaselines: true });
  sb.api.recordQuotaReservoirObservation("C", { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 });
  sb.api.recordQuotaReservoirObservation("C", { calls: 8, inTok: 0, cacheTok: 0, billedOut: 0 });
  assert.equal(sb.api.getState().armed, true);

  // d) cacheTok 599999 -> false, +1 -> 60000.0 -> true
  sb.api.clearQuotaReservoirRuntimeState({ resetBaselines: true });
  sb.api.recordQuotaReservoirObservation("D", { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 });
  sb.api.recordQuotaReservoirObservation("D", { calls: 0, inTok: 0, cacheTok: 599999, billedOut: 0 });
  assert.equal(sb.api.getState().armed, false);
  sb.api.recordQuotaReservoirObservation("D", { calls: 0, inTok: 0, cacheTok: 600000, billedOut: 0 });
  assert.equal(sb.api.getState().armed, true);

  // d2) 600,000 incremental +1 cacheTok floating-point sum check (Opus adversarial check!)
  sb.api.clearQuotaReservoirRuntimeState({ resetBaselines: true });
  sb.api.recordQuotaReservoirObservation("FP", { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 });
  for (let i = 1; i <= 600000; i++) {
    sb.api.recordQuotaReservoirObservation("FP", { calls: 0, inTok: 0, cacheTok: i, billedOut: 0 });
  }
  const fpWeight = sb.api.getState().accumulatedWeight;
  const fpArmed = sb.api.getState().armed;

  // e) NaN / negative / numeric string
  sb.api.clearQuotaReservoirRuntimeState({ resetBaselines: true });
  sb.api.recordQuotaReservoirObservation("E", { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 });
  sb.api.recordQuotaReservoirObservation("E", { billedOut: "abc", inTok: -5, cacheTok: NaN, calls: "9" });
  const eArmed = sb.api.getState().armed;
  const eCalls = sb.api.getState().accumulatedCalls;
  assert.equal(eCalls, 9);
  assert.equal(eArmed, true);

  const fpOk = fpWeight >= 60000 && fpArmed === true;
  return {
    verdict: fpOk ? "PASS" : "FAIL",
    measured: { unitDelta: 6.1, fp600kWeight: fpWeight, fp600kArmed: fpArmed, eCalls, eArmed },
    evidence: fpOk
      ? `All boundary cases passed; 600k x 0.1 float sum=${fpWeight}`
      : `Float drift bug: 600000 x 0.1 accumulatedWeight=${fpWeight} (< 60000), armed=${fpArmed}`,
  };
});

// =============================================================================
// M-06, O-05, O-07: Idle Settle 8s, 180s Cooldown, Draining Hold (D-5 Check!)
// =============================================================================
await runScenario("M-06", "停笔静默防抖（8s）与子 Agent isDraining 扫描期抑制", async () => {
  const sb = createDaemonStateMachineSandbox(cnDaemonSrc);
  sb.addPageTarget("w1");
  const nowSec = Math.floor(sb.clock.now() / 1000);
  sb.api.setLastSuccessMs(sb.clock.now() - 3600000);
  sb.api.getState().coldBootEvaluated = true;
  sb.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: nowSec - 300 }));
  sb.api.recordQuotaReservoirObservation("c1", { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 });

  // t=0, 3s, 6s, 9s continuous activity
  sb.api.recordQuotaReservoirObservation("c1", { calls: 2, inTok: 0, cacheTok: 0, billedOut: 15000 }); // armed at t=0
  for (let step = 1; step <= 3; step++) {
    await sb.clock.advance(3000);
    sb.api.recordQuotaReservoirObservation("c1", { calls: 2 + step, inTok: 0, cacheTok: 0, billedOut: 15000 + step * 500 });
  }
  // Now t=9s. Enable draining before t=17s
  await sb.clock.advance(7000); // t=16s
  sb.api.setQuotaTargetDrainingState("w1", true);
  await sb.clock.advance(3900); // t=19.9s (past 9+8=17s)
  const callsAt19_9s = sb.cliCalls.length;
  assert.equal(callsAt19_9s, 0, "Must be 0 CLI calls while idle_settle or draining_hold");

  await sb.clock.advance(100); // t=20s
  sb.api.setQuotaTargetDrainingState("w1", false);
  await sb.clock.advance(100); // t=20.1s
  assert.equal(sb.cliCalls.length, 1, "Must trigger exactly 1 CLI call once draining clears");

  return {
    verdict: "PASS",
    measured: { callsAt19_9s, callsAfterRelease: sb.cliCalls.length, triggerOffsetMs: sb.cliCalls[0].atMs - (Date.UTC(2026, 11, 10, 12, 0, 0)) },
    evidence: "Zero calls during t=0..19.9s (settle + draining), exact 1 call at t=20.05s after draining cleared",
  };
});

await runScenario("O-05", "停笔静默 8s / 180s 冷却 / 三条件合取与顺延精确时刻", async () => {
  const t0 = Date.UTC(2026, 11, 10, 12, 0, 0);
  const sb = createDaemonStateMachineSandbox(cnDaemonSrc, { startMs: t0 });
  sb.addPageTarget("w1");
  sb.api.setLastSuccessMs(t0 - 100000); // lastSuccess = t0 - 100s -> remCooldown = 80s
  sb.api.getState().coldBootEvaluated = true;
  sb.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: Math.floor((t0 - 100000) / 1000) }));
  sb.api.recordQuotaReservoirObservation("c1", { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 });
  sb.api.recordQuotaReservoirObservation("c1", { calls: 8, inTok: 0, cacheTok: 0, billedOut: 15000 });

  await sb.clock.advance(7999);
  assert.equal(sb.cliCalls.length, 0);
  // Activity at t=5s vs t=79s: test t=79s extension first in clean run, and pure t=80s in this run
  await sb.clock.advance(1); // t=8s -> cooldown pending
  assert.equal(sb.cliCalls.length, 0);
  await sb.clock.advance(72000); // t=80s
  assert.equal(sb.cliCalls.length, 1);
  const firstTriggerOffset = sb.cliCalls[0].atMs - t0;
  assert.ok(Math.abs(firstTriggerOffset - 80000) <= 50, `Expected ~80000ms, got ${firstTriggerOffset}`);
  assert.equal(sb.api.getState().armed, false);
  assert.equal(sb.api.getState().coldBootEvaluated, true);

  // Immediately refill -> next trigger >= success + 180s
  const succMs = sb.api.getLastSuccessMs();
  sb.api.recordQuotaReservoirObservation("c1", { calls: 16, inTok: 0, cacheTok: 0, billedOut: 30000 });
  await sb.clock.advance(179000);
  assert.equal(sb.cliCalls.length, 1);
  await sb.clock.advance(2000);
  assert.equal(sb.cliCalls.length, 2);
  const secondDeltaFromSucc = sb.cliCalls[1].atMs - succMs;
  assert.ok(secondDeltaFromSucc >= 180000, `Expected >=180000ms, got ${secondDeltaFromSucc}`);

  // Sub-case: activity at t=5s (still 80s) & t=79s (deferred to 87s)
  const sb2 = createDaemonStateMachineSandbox(cnDaemonSrc, { startMs: t0 });
  sb2.addPageTarget("w1");
  sb2.api.setLastSuccessMs(t0 - 100000);
  sb2.api.getState().coldBootEvaluated = true;
  sb2.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: Math.floor((t0 - 100000) / 1000) }));
  sb2.api.recordQuotaReservoirObservation("c1", { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 });
  sb2.api.recordQuotaReservoirObservation("c1", { calls: 8, inTok: 0, cacheTok: 0, billedOut: 15000 });
  await sb2.clock.advance(5000);
  sb2.api.recordQuotaReservoirObservation("c1", { calls: 9, inTok: 0, cacheTok: 0, billedOut: 15100 });
  await sb2.clock.advance(74000); // t=79s
  sb2.api.recordQuotaReservoirObservation("c1", { calls: 10, inTok: 0, cacheTok: 0, billedOut: 15200 });
  await sb2.clock.advance(7900); // t=86.9s
  assert.equal(sb2.cliCalls.length, 0);
  await sb2.clock.advance(200); // t=87.1s
  assert.equal(sb2.cliCalls.length, 1);
  const deferredOffset = sb2.cliCalls[0].atMs - t0;
  assert.ok(Math.abs(deferredOffset - 87000) <= 50, `Expected ~87000ms, got ${deferredOffset}`);

  return {
    verdict: "PASS",
    measured: { firstTriggerOffset, secondDeltaFromSucc, deferredOffset },
    evidence: `Conjunction triggers at +${firstTriggerOffset}ms, +${secondDeltaFromSucc}ms post-cooldown, and +${deferredOffset}ms after t=79s activity`,
  };
});

await runScenario("O-07", "排水保持 isDraining 与防 50ms 忙轮询检验（D-5 修复核验）", async () => {
  const sb = createDaemonStateMachineSandbox(cnDaemonSrc);
  sb.addPageTarget("W1");
  sb.addPageTarget("W2");
  const nowSec = Math.floor(sb.clock.now() / 1000);
  sb.api.setLastSuccessMs(sb.clock.now() - 3600000);
  sb.api.getState().coldBootEvaluated = true;
  sb.api.handleQuotaVisibilityReport("W1", JSON.stringify({ visible: true, cachedUpdatedAtSec: nowSec - 300 }));
  sb.api.handleQuotaVisibilityReport("W2", JSON.stringify({ visible: true, cachedUpdatedAtSec: nowSec - 300 }));
  sb.api.recordQuotaReservoirObservation("c1", { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 });
  sb.api.recordQuotaReservoirObservation("c1", { calls: 8, inTok: 0, cacheTok: 0, billedOut: 15000 });
  sb.api.setQuotaTargetDrainingState("W1", true);
  await sb.clock.advance(8000); // settle now satisfied
  const evalBefore = sb.evalHistory.length;
  await sb.clock.advance(10000); // 10s while draining
  const evalDuring10s = sb.evalHistory.length - evalBefore;
  const callsDuringDrain = sb.cliCalls.length;
  assert.equal(callsDuringDrain, 0, "No CLI calls during draining_hold");

  // Two windows: W1 draining, W2 not draining -> still held. Detach W1 -> release immediately
  sb.attachedTargets.delete("W1");
  await sb.clock.advance(1600);
  const callsAfterDetach = sb.cliCalls.length;

  // Separate explicit release test: setQuotaTargetDrainingState('W1', false) -> fires within 50ms
  const sb2 = createDaemonStateMachineSandbox(cnDaemonSrc);
  sb2.addPageTarget("W1");
  sb2.api.setLastSuccessMs(sb2.clock.now() - 3600000);
  sb2.api.getState().coldBootEvaluated = true;
  sb2.api.handleQuotaVisibilityReport("W1", JSON.stringify({ visible: true, cachedUpdatedAtSec: Math.floor(sb2.clock.now() / 1000) - 300 }));
  sb2.api.recordQuotaReservoirObservation("c1", { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 });
  sb2.api.recordQuotaReservoirObservation("c1", { calls: 8, inTok: 0, cacheTok: 0, billedOut: 15000 });
  sb2.api.setQuotaTargetDrainingState("W1", true);
  await sb2.clock.advance(9000);
  assert.equal(sb2.cliCalls.length, 0);
  const tRel = sb2.clock.now();
  sb2.api.setQuotaTargetDrainingState("W1", false);
  await sb2.clock.advance(60);
  const releaseLatencyMs = sb2.cliCalls.length > 0 ? sb2.cliCalls[0].atMs - tRel : -1;

  const ok = evalDuring10s <= 10 && callsAfterDetach === 1 && releaseLatencyMs >= 0 && releaseLatencyMs <= 60;
  return {
    verdict: ok ? "PASS" : "FAIL",
    measured: { evalDuring10s, callsDuringDrain, callsAfterDetach, releaseLatencyMs },
    evidence: ok
      ? `D-5 verified fixed: 10s draining had only ${evalDuring10s} evaluates (<=10, ~1.5s interval); release=${releaseLatencyMs}ms; detach released`
      : `D-5 FAIL: evalDuring10s=${evalDuring10s}, callsAfterDetach=${callsAfterDetach}, releaseLatencyMs=${releaseLatencyMs}`,
  };
});

// =============================================================================
// O-08: Partial-Index Baseline Surge (D-6 Verification — Real Multi-Batch Drain!)
// =============================================================================
await runScenario("O-08", "部分索引期低基线防误爆（D-6 修复深度核验：含最后一帧排水完成切换）", async () => {
  const sb = createDaemonStateMachineSandbox(cnDaemonSrc);
  sb.addPageTarget("W1");
  const nowSec = Math.floor(sb.clock.now() / 1000);
  sb.api.setLastSuccessMs(sb.clock.now() - 3600000);
  sb.api.getState().coldBootEvaluated = true;
  sb.api.handleQuotaVisibilityReport("W1", JSON.stringify({ visible: true, cachedUpdatedAtSec: nowSec - 300 }));

  // Tick 1: first observation while isDraining:true (2 of 50 subagents indexed -> billedOut=40000)
  sb.api.recordQuotaReservoirObservation("X", { calls: 2, inTok: 2000, cacheTok: 0, billedOut: 40000 }, { isIncomplete: true });
  // Ticks 2..5: still draining as more subagents are indexed (12, 24, 36, 42 subagents)
  for (const n of [12, 24, 36, 42]) {
    sb.api.recordQuotaReservoirObservation("X", { calls: n, inTok: n * 1000, cacheTok: 0, billedOut: n * 20000 }, { isIncomplete: true });
  }
  const weightDuringDrain = sb.api.getState().accumulatedWeight;
  const armedDuringDrain = sb.api.getState().armed;

  // Tick 6: FINAL batch finishes draining! refreshLineageIndex returns isDraining:false while bringing subagents from 42 -> 50 (no new user usage!)
  sb.api.recordQuotaReservoirObservation("X", { calls: 50, inTok: 50000, cacheTok: 0, billedOut: 1000000 }, { isIncomplete: false });
  const weightAfterFinalBatch = sb.api.getState().accumulatedWeight;
  const armedAfterFinalBatch = sb.api.getState().armed;
  await sb.clock.advance(10000);
  const cliCalls = sb.cliCalls.length;

  const ok = weightAfterFinalBatch === 0 && armedAfterFinalBatch === false && cliCalls === 0;
  return {
    verdict: ok ? "PASS" : "FAIL",
    measured: { weightDuringDrain, armedDuringDrain, weightAfterFinalBatch, armedAfterFinalBatch, cliCalls },
    evidence: ok
      ? "Zero false delta across all draining ticks including final drain-completion batch"
      : `D-6 residual bug at daemon.mjs:3894-3921: intermediate draining ticks were ignored (W=${weightDuringDrain}), BUT final batch where isDraining flips true->false charged remaining 8 historical subagents as W=${weightAfterFinalBatch} (armed=${armedAfterFinalBatch}, cliCalls=${cliCalls})`,
  };
});

// =============================================================================
// O-09: Baseline Freeze While Disabled with metrics=false (D-7 Verification!)
// =============================================================================
await runScenario("O-09", "指标关闭且智能刷新关闭期间基线冻结重开防误满池（D-7 修复核验）", async () => {
  // Case A: modules.metrics = false
  const sb = createDaemonStateMachineSandbox(cnDaemonSrc, {
    activeConfig: { enabled: true, modules: { quotaBar: true, metrics: false }, quotaBarSmartRefresh: true },
  });
  sb.addPageTarget("W1");
  sb.api.syncQuotaSmartRefreshGateState(); // gateWasOpen = true
  sb.api.recordQuotaReservoirObservation("A", { calls: 1, inTok: 0, cacheTok: 0, billedOut: 0 });
  // Turn OFF smart refresh
  sb.api.broadcastQuotaSmartRefreshToTargets(false);
  // 1h passes with metrics=false -> syncMetricsForSession early-returns, so baseline is NOT updated
  await sb.clock.advance(3600000);
  // Turn ON smart refresh again
  sb.api.broadcastQuotaSmartRefreshToTargets(true);
  // First syncMetricsForSession(true) observes billedOut=500000
  const obs = sb.api.recordQuotaReservoirObservation("A", { calls: 20, inTok: 10000, cacheTok: 0, billedOut: 500000 });
  const offMetricsDelta = obs.deltaWeight;
  const offMetricsArmed = sb.api.getState().armed;

  // Control B: modules.metrics = true (baseline continuously updated while OFF)
  const sbCtrl = createDaemonStateMachineSandbox(cnDaemonSrc, {
    activeConfig: { enabled: true, modules: { quotaBar: true, metrics: true }, quotaBarSmartRefresh: true },
  });
  sbCtrl.addPageTarget("W1");
  sbCtrl.api.syncQuotaSmartRefreshGateState();
  sbCtrl.api.recordQuotaReservoirObservation("A", { calls: 1, inTok: 0, cacheTok: 0, billedOut: 0 });
  sbCtrl.api.broadcastQuotaSmartRefreshToTargets(false);
  sbCtrl.api.recordQuotaReservoirObservation("A", { calls: 20, inTok: 10000, cacheTok: 0, billedOut: 500000 });
  sbCtrl.api.broadcastQuotaSmartRefreshToTargets(true);
  const obsCtrl = sbCtrl.api.recordQuotaReservoirObservation("A", { calls: 20, inTok: 10000, cacheTok: 0, billedOut: 500000 });

  const ok = offMetricsDelta === 0 && offMetricsArmed === false && obsCtrl.deltaWeight === 0 && sbCtrl.api.getState().armed === false;
  return {
    verdict: ok ? "PASS" : "FAIL",
    measured: { offMetricsDelta, offMetricsArmed, offMetricsInitialized: obs.initialized, ctrlDelta: obsCtrl.deltaWeight, ctrlArmed: sbCtrl.api.getState().armed },
    evidence: ok
      ? "D-7 verified fixed: metrics=false resets baselines on gate re-open (delta=0, armed=false); metrics=true control also delta=0"
      : `D-7 FAIL: offMetricsDelta=${offMetricsDelta}, offMetricsArmed=${offMetricsArmed}`,
  };
});

// =============================================================================
// M-07 & O-16: 180s Cooldown, Manual/Auto Bidirectional Clear & Feedback Loop
// =============================================================================
await runScenario("M-07", "全局 180s 自动冷却与手动点击双向联动清池", async () => {
  // M-07a
  const sbA = createDaemonStateMachineSandbox(cnDaemonSrc);
  sbA.addPageTarget("w1");
  const nowSec = Math.floor(sbA.clock.now() / 1000);
  sbA.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: nowSec }));
  await sbA.api.queryOfficialQuotaViaAgyCli(); // t=0s refresh
  assert.equal(sbA.cliCalls.length, 1);
  sbA.api.recordQuotaReservoirObservation("c1", { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 });
  await sbA.clock.advance(20000); // t=20s
  sbA.api.recordQuotaReservoirObservation("c1", { calls: 10, inTok: 0, cacheTok: 0, billedOut: 20000 });
  await sbA.clock.advance(10000); // t=30s (settled 10s, but <180s)
  assert.equal(sbA.cliCalls.length, 1);
  assert.equal(sbA.api.getState().armed, true);
  await sbA.clock.advance(150500); // t=180.5s
  assert.equal(sbA.cliCalls.length, 2);
  assert.equal(sbA.api.getState().armed, false);

  // M-07b: manual click at t=90s clears reservoir & settleTimer
  const sbB = createDaemonStateMachineSandbox(cnDaemonSrc);
  sbB.addPageTarget("w1");
  sbB.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: nowSec }));
  await sbB.api.queryOfficialQuotaViaAgyCli(); // t=0s
  sbB.api.recordQuotaReservoirObservation("c1", { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 });
  await sbB.clock.advance(20000);
  sbB.api.recordQuotaReservoirObservation("c1", { calls: 10, inTok: 0, cacheTok: 0, billedOut: 20000 });
  await sbB.clock.advance(70000); // t=90s
  assert.equal(sbB.api.getState().armed, true);
  await sbB.api.queryOfficialQuotaViaAgyCli(); // manual refresh at t=90s
  assert.equal(sbB.api.getState().accumulatedWeight, 0);
  assert.equal(sbB.api.getState().accumulatedCalls, 0);
  assert.equal(sbB.api.getState().armed, false);
  assert.equal(sbB.api.getState().settleTimer, null);
  await sbB.clock.advance(210000); // t=300s
  assert.equal(sbB.cliCalls.length, 2, "No auto trigger after manual clear");

  return {
    verdict: "PASS",
    measured: { m07aCalls: sbA.cliCalls.length, m07bCalls: sbB.cliCalls.length, m07bArmedAt90sPostManual: sbB.api.getState().armed },
    evidence: "180s auto cooldown honored; manual click at t=90s cleared reservoir & cancelled settleTimer with 0 subsequent auto calls",
  };
});

await runScenario("O-16", "手动/自动双向清池 + 全页面广播前端吸收无反馈环 + 15s 手动节流不清池", async () => {
  const sb = createDaemonStateMachineSandbox(cnDaemonSrc);
  const w1 = sb.addPageTarget("w1");
  const w2 = sb.addPageTarget("w2");
  const ifr = sb.addPageTarget("ifr", { type: "iframe" });
  const nowSec = Math.floor(sb.clock.now() / 1000);
  sb.api.setLastSuccessMs(sb.clock.now() - 3600000);
  sb.api.getState().coldBootEvaluated = true;
  sb.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: nowSec - 300 }));
  sb.api.recordQuotaReservoirObservation("c1", { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 });
  sb.api.recordQuotaReservoirObservation("c1", { calls: 8, inTok: 0, cacheTok: 0, billedOut: 15000 });
  // a) manual click clears armed & resets 180s cooldown
  await sb.api.queryOfficialQuotaViaAgyCli();
  assert.equal(sb.api.getState().armed, false);
  assert.equal(sb.api.getState().accumulatedWeight, 0);

  // c) 15s throttled manual repeat does NOT clear a newly refilled reservoir
  await sb.clock.advance(5000);
  sb.api.recordQuotaReservoirObservation("c1", { calls: 16, inTok: 0, cacheTok: 0, billedOut: 30000 });
  assert.equal(sb.api.getState().armed, true);
  const throttledRes = await sb.api.queryOfficialQuotaViaAgyCli();
  assert.equal(throttledRes.throttled, true);
  assert.equal(sb.api.getState().armed, true, "Throttled manual click must NOT clear reservoir");

  // b) let auto refresh succeed after 180s -> broadcasts to w1 & w2 (not iframe), frontend absorbs & no feedback loop
  await sb.clock.advance(180000);
  assert.equal(sb.cliCalls.length, 2);
  const w1QuotaEvals = w1.evals.filter((e) => e.expression.includes("__ag_on_official_quota_result"));
  const w2QuotaEvals = w2.evals.filter((e) => e.expression.includes("__ag_on_official_quota_result"));
  const ifrQuotaEvals = ifr.evals.filter((e) => e.expression.includes("__ag_on_official_quota_result"));
  assert.equal(w1QuotaEvals.length, 1);
  assert.equal(w2QuotaEvals.length, 1);
  assert.equal(ifrQuotaEvals.length, 0);

  // Feed broadcast payload to compiled frontend H-4 and feed visibility report back to daemon -> no feedback loop
  const fe = createFrontendRuntimeSandbox(CN_ROOT, { quotaBarSmartRefresh: true, startMs: sb.clock.now() });
  const payloadMatch = w1QuotaEvals[0].expression.match(/window\.__ag_on_official_quota_result\((.*)\)$/);
  const broadcastPayload = JSON.parse(payloadMatch[1]);
  assert.equal(broadcastPayload.reqId, "");
  assert.equal(broadcastPayload.autoRefresh, true);
  fe.window.__ag_on_official_quota_result(broadcastPayload);
  const storedRaw = fe.storageMap.get("ag-quota-cache-v1");
  assert.ok(storedRaw, "Frontend must absorb reqId:'' broadcast into localStorage");
  const stored = JSON.parse(storedRaw);
  assert.equal(stored.updatedAtSec, broadcastPayload.updatedAtSec);
  // Trigger frontend visibilitychange -> reportQuotaVisibilityToDaemon MUST succeed and report the new cachedUpdatedAtSec!
  const visCountBefore = fe.visReportCalls.length;
  fe.document.dispatchEvent({ type: "visibilitychange" });
  const visCountAfter = fe.visReportCalls.length;
  assert.equal(
    visCountAfter,
    visCountBefore + 1,
    "Frontend reportQuotaVisibilityToDaemon silently failed after absorbing cached groups (check extractResetSec ReferenceError at 08b-sidebar-quota.js:895)"
  );
  const lastFeReport = fe.visReportCalls[visCountAfter - 1];
  assert.equal(lastFeReport.parsed?.cachedUpdatedAtSec, broadcastPayload.updatedAtSec);
  // Re-report visibility with updatedAtSec -> 5min advance -> 0 new CLI calls
  sb.api.handleQuotaVisibilityReport("w1", lastFeReport.raw);
  await sb.clock.advance(5 * 60 * 1000);
  assert.equal(sb.cliCalls.length, 2, "Must have zero feedback-loop triggers");

  return {
    verdict: "PASS",
    measured: { cliCalls: sb.cliCalls.length, w1Broadcasts: w1QuotaEvals.length, w2Broadcasts: w2QuotaEvals.length, iframeBroadcasts: ifrQuotaEvals.length, throttledPreservedArmed: true },
    evidence: "Manual clear, throttled preserve, non-iframe broadcast, frontend absorption & zero feedback loop verified",
  };
});

// =============================================================================
// M-08, O-06, O-22: Visibility Hold/Release, Multi-Window & Races
// =============================================================================
await runScenario("M-08", "前台可见性挂起（Visibility Hold -> Focus Release）与多窗口广播/断连清理", async () => {
  const sb = createDaemonStateMachineSandbox(cnDaemonSrc);
  const w1 = sb.addPageTarget("win-1");
  const w2 = sb.addPageTarget("win-2");
  const nowSec = Math.floor(sb.clock.now() / 1000);
  sb.api.setLastSuccessMs(sb.clock.now() - 3600000);
  sb.api.handleQuotaVisibilityReport("win-1", JSON.stringify({ visible: false, cachedUpdatedAtSec: nowSec - 300 }));
  sb.api.handleQuotaVisibilityReport("win-2", JSON.stringify({ visible: false, cachedUpdatedAtSec: nowSec - 300 }));
  sb.api.recordQuotaReservoirObservation("c1", { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 });
  sb.api.recordQuotaReservoirObservation("c1", { calls: 10, inTok: 0, cacheTok: 0, billedOut: 20000 });
  await sb.clock.advance(20000);
  assert.equal(sb.cliCalls.length, 0);
  assert.equal(sb.api.getState().armed, true);

  // win-2 becomes visible -> instant refresh + broadcast to both win-1 and win-2
  sb.api.handleQuotaVisibilityReport("win-2", JSON.stringify({ visible: true, cachedUpdatedAtSec: nowSec - 300 }));
  await flushMicrotasks(5);
  assert.equal(sb.cliCalls.length, 1);
  assert.equal(w1.evals.filter((e) => e.expression.includes("__ag_on_official_quota_result")).length, 1);
  assert.equal(w2.evals.filter((e) => e.expression.includes("__ag_on_official_quota_result")).length, 1);

  // win-2 disconnects without reporting visible:false -> pruneStaleQuotaTargetMaps cleans ghost
  sb.attachedTargets.delete("win-2");
  assert.equal(sb.api.hasAnyVisibleQuotaTarget(), false);
  assert.equal(sb.api.getVisibilityMap().has("win-2"), false);

  return {
    verdict: "PASS",
    measured: { hiddenCliCalls: 0, resumeCliCalls: sb.cliCalls.length, visibleAfterDisconnect: sb.api.hasAnyVisibleQuotaTarget() },
    evidence: "Visibility hold -> focus release -> dual-window broadcast -> ghost target auto-pruned",
  };
});

await runScenario("O-06", "可见性挂起零空转 + ws关闭/iframe/未确认/畸形payload防御", async () => {
  const sb = createDaemonStateMachineSandbox(cnDaemonSrc);
  const w1 = sb.addPageTarget("W1");
  const w2 = sb.addPageTarget("W2");
  const nowSec = Math.floor(sb.clock.now() / 1000);
  sb.api.setLastSuccessMs(sb.clock.now() - 3600000);
  sb.api.handleQuotaVisibilityReport("W1", JSON.stringify({ visible: false, cachedUpdatedAtSec: nowSec - 300 }));
  sb.api.handleQuotaVisibilityReport("W2", JSON.stringify({ visible: false, cachedUpdatedAtSec: nowSec - 300 }));
  sb.api.recordQuotaReservoirObservation("c1", { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 });
  sb.api.recordQuotaReservoirObservation("c1", { calls: 8, inTok: 0, cacheTok: 0, billedOut: 15000 });
  await sb.clock.advance(8000);
  const evalBefore10m = sb.evalHistory.length;
  await sb.clock.advance(10 * 60 * 1000);
  const evalDuring10m = sb.evalHistory.length - evalBefore10m;
  assert.equal(sb.cliCalls.length, 0);
  assert.ok(evalDuring10m <= 2, `Expected <=2 evaluates during 10m visibility hold, got ${evalDuring10m}`);

  // Variant a) W2 ws.readyState=3 -> treated as not visible
  w2.ws.readyState = 3;
  sb.api.handleQuotaVisibilityReport("W2", JSON.stringify({ visible: true }));
  await flushMicrotasks(4);
  assert.equal(sb.api.hasAnyVisibleQuotaTarget(), false);
  assert.equal(sb.cliCalls.length, 0);

  // Variant b) iframe & hostConfirmed=false ignored
  sb.addPageTarget("IFR", { type: "iframe" });
  sb.addPageTarget("UNCONF", { hostConfirmed: false });
  sb.api.handleQuotaVisibilityReport("IFR", JSON.stringify({ visible: true }));
  sb.api.handleQuotaVisibilityReport("UNCONF", JSON.stringify({ visible: true }));
  assert.equal(sb.api.hasAnyVisibleQuotaTarget(), false);

  // Variant d) malformed payloads
  sb.api.handleQuotaVisibilityReport("W1", "null");
  assert.equal(sb.api.getVisibilityMap().get("W1")?.visible, false);
  sb.api.handleQuotaVisibilityReport("W1", "123");
  assert.equal(sb.api.getVisibilityMap().get("W1")?.visible, false);
  sb.api.handleQuotaVisibilityReport("W1", "{bad json");
  assert.equal(sb.api.getVisibilityMap().get("W1")?.visible, false);
  sb.api.handleQuotaVisibilityReport("W1", JSON.stringify({ visible: "true" }));
  assert.equal(sb.api.getVisibilityMap().get("W1")?.visible, false);

  // Restore W2 ws OPEN -> same tick trigger
  w2.ws.readyState = 1;
  sb.api.handleQuotaVisibilityReport("W2", JSON.stringify({ visible: true }));
  await flushMicrotasks(5);
  assert.equal(sb.cliCalls.length, 1);

  // Variant c) delete W2 -> prune clears both visibility & draining
  sb.api.setQuotaTargetDrainingState("W2", true);
  sb.attachedTargets.delete("W2");
  sb.api.pruneStaleQuotaTargetMaps();
  assert.equal(sb.api.getVisibilityMap().has("W2"), false);
  assert.equal(sb.api.getDrainingMap().has("W2"), false);

  return {
    verdict: "PASS",
    measured: { evalDuring10m, resumeCliCalls: sb.cliCalls.length, closedWsIgnored: true, malformedSafe: true },
    evidence: "0 idle timers during 10m hold; closed ws/iframe/unconfirmed/malformed payloads safely rejected",
  };
});

await runScenario("O-22", "跨窗口竞态与广播一致性（同 tick 并发开关、无回声、syncMetrics 计数、旧窗口语义）", async () => {
  const sb = createDaemonStateMachineSandbox(cnDaemonSrc, {
    activeConfig: { enabled: true, modules: { quotaBar: true, metrics: true }, quotaBarSmartRefresh: false },
  });
  const w1 = sb.addPageTarget("W1");
  const w2 = sb.addPageTarget("W2");
  const ifr = sb.addPageTarget("IFR", { type: "iframe" });
  const cfgPath = path.join(sb.userDir, "config.json");
  fs.writeFileSync(cfgPath, JSON.stringify({ enabled: true, modules: { quotaBar: true } }, null, 2));

  // a) Same-tick W1->true then W2->false -> last writer wins consistently
  sb.api.__simulateBindingSetQuotaSmartRefresh("W1", "true");
  sb.api.__simulateBindingSetQuotaSmartRefresh("W2", "false");
  const disk1 = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
  assert.equal(disk1.quotaBarSmartRefresh, false);
  assert.equal(sb.api.getActiveConfig().quotaBarSmartRefresh, false);
  const tmpLeftovers = fs.readdirSync(sb.userDir).filter((f) => f.includes(".tmp-"));
  assert.equal(tmpLeftovers.length, 0);

  // b) & c) W1 turns ON -> W2 gets broadcast(true, false), W1 gets NO echo, syncMetricsForSession called on page targets only
  const w1EvalsBefore = w1.evals.length;
  const w2EvalsBefore = w2.evals.length;
  const w1SyncBefore = w1.syncCalls;
  const w2SyncBefore = w2.syncCalls;
  const ifrSyncBefore = ifr.syncCalls;
  sb.api.__simulateBindingSetQuotaSmartRefresh("W1", "true");
  assert.equal(w1.evals.length - w1EvalsBefore, 0, "W1 must not receive echo");
  assert.equal(w2.evals.length - w2EvalsBefore, 1, "W2 must receive broadcast");
  assert.ok(w2.evals[w2.evals.length - 1].expression.includes("(true, false)"));
  assert.equal(w1.syncCalls - w1SyncBefore, 1);
  assert.equal(w2.syncCalls - w2SyncBefore, 1);
  assert.equal(ifr.syncCalls - ifrSyncBefore, 0);

  // d) Legacy W2 never reports visibility; W1 reports visible -> triggers; W1 closes -> visibility_hold (D-11 documented)
  sb.api.setLastSuccessMs(sb.clock.now() - 3600000);
  sb.api.handleQuotaVisibilityReport("W1", JSON.stringify({ visible: true, cachedUpdatedAtSec: Math.floor(sb.clock.now() / 1000) - 60 }));
  sb.attachedTargets.delete("W1");
  const visibleWithOnlyLegacyW2 = sb.api.hasAnyVisibleQuotaTarget();
  assert.equal(visibleWithOnlyLegacyW2, false);

  return {
    verdict: "PASS",
    measured: { finalCfgAfterRace: disk1.quotaBarSmartRefresh, tmpLeftovers: tmpLeftovers.length, w1Echoes: 0, w2Broadcasts: 1, pageSyncCalls: 2, iframeSyncCalls: 0, legacyOnlyVisible: visibleWithOnlyLegacyW2 },
    evidence: "Same-tick race consistent, zero echo, page-only syncMetrics, legacy target conservatively held (D-11 confirmed)",
  };
});

// =============================================================================
// M-09 & O-10: Cold-Boot Short Cooldown Hydration (>= 90s, Issue #91) & Clock Skew
// =============================================================================
await runScenario("M-09", "冷启动 90s 短冷却水合（60s 新鲜防重启抖动免刷 vs 120s/无缓存 2.5s 自动水合）", async () => {
  // M-09a fresh 60s (< 90s cooldown)
  const sbA = createDaemonStateMachineSandbox(cnDaemonSrc);
  sbA.addPageTarget("w1");
  const nowSec = Math.floor(sbA.clock.now() / 1000);
  sbA.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: nowSec - 60 }));
  await sbA.clock.advance(5000);
  assert.equal(sbA.api.getState().coldBootEvaluated, true);
  assert.equal(sbA.cliCalls.length, 0);

  // M-09b stale 120s (>= 90s cooldown)
  const sbB = createDaemonStateMachineSandbox(cnDaemonSrc);
  sbB.addPageTarget("w1");
  const t0 = sbB.clock.now();
  sbB.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: nowSec - 120 }));
  await sbB.clock.advance(2400);
  assert.equal(sbB.cliCalls.length, 0);
  await sbB.clock.advance(200);
  assert.equal(sbB.cliCalls.length, 1);
  const triggerDelay = sbB.cliCalls[0].atMs - t0;
  // Re-report visible -> must not re-trigger cold boot within same client session
  sbB.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: nowSec - 120 }));
  await sbB.clock.advance(10000);
  assert.equal(sbB.cliCalls.length, 1);

  return {
    verdict: "PASS",
    measured: { freshCliCalls: sbA.cliCalls.length, staleCliCalls: sbB.cliCalls.length, staleDelayMs: triggerDelay },
    evidence: `60s fresh skipped (0 calls); 120s stale hydrated at +${triggerDelay}ms once only`,
  };
});

await runScenario("O-10", "冷启动 2.5s 精确边界（89s vs 90s / +59s vs +61s 时钟偏快 / 隐藏推迟 / 手动取消 / 超时退避）", async () => {
  const testCold = async (offsetSec, setupFn = null) => {
    const sb = createDaemonStateMachineSandbox(cnDaemonSrc);
    sb.addPageTarget("w1");
    const t0 = sb.clock.now();
    const nowSec = Math.floor(t0 / 1000);
    if (setupFn) await setupFn(sb, t0, nowSec);
    else {
      sb.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: offsetSec === null ? 0 : nowSec + offsetSec }));
      await sb.clock.advance(3000);
    }
    return { calls: sb.cliCalls.length, delayMs: sb.cliCalls[0] ? sb.cliCalls[0].atMs - t0 : null, st: sb.api.getState() };
  };

  const a = await testCold(null);
  assert.equal(a.calls, 1);
  assert.equal(a.delayMs, 2500);
  assert.equal(a.st.coldBootEvaluated, true);

  const b1 = await testCold(-89);
  const b2 = await testCold(-90);
  assert.equal(b1.calls, 0);
  assert.equal(b2.calls, 1);

  const c1 = await testCold(+59);
  const c2 = await testCold(+61);
  assert.equal(c1.calls, 0, "+59s clock skew should clamp to now and skip");
  assert.equal(c2.calls, 1, "+61s clock skew should be ignored and trigger hydration");

  // d) hide within 2.5s -> hold -> visible again -> 2.5s -> 1 call
  const d = await testCold(null, async (sb, t0) => {
    sb.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: 0 }));
    await sb.clock.advance(1000);
    sb.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: false, cachedUpdatedAtSec: 0 }));
    await sb.clock.advance(3000); // t=4s, timer fired during hidden -> hold
    assert.equal(sb.cliCalls.length, 0);
    assert.equal(sb.api.getState().pendingColdBoot, true);
    sb.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: 0 }));
    await sb.clock.advance(3000);
  });
  assert.equal(d.calls, 1);

  // e) manual query succeeds within 2.5s -> cancels coldBootTimer, total CLI = 1
  const e = await testCold(null, async (sb) => {
    sb.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: 0 }));
    await sb.clock.advance(1000);
    await sb.api.queryOfficialQuotaViaAgyCli();
    assert.equal(sb.api.getState().coldBootTimer, null);
    await sb.clock.advance(5000);
  });
  assert.equal(e.calls, 1);

  // f) cold boot timeout -> coldBootEvaluated=true, lastAutoFailMs set, 0 auto calls for 120s
  const sbF = createDaemonStateMachineSandbox(cnDaemonSrc, {
    cliHandler: async () => ({ ok: false, errorCode: "cli_timeout", error: "timed out" }),
  });
  sbF.addPageTarget("w1");
  sbF.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: 0 }));
  await sbF.clock.advance(3000);
  assert.equal(sbF.cliCalls.length, 1);
  assert.equal(sbF.api.getState().coldBootEvaluated, true);
  assert.ok(sbF.api.getState().lastAutoFailMs > 0);
  await sbF.clock.advance(119000);
  assert.equal(sbF.cliCalls.length, 1);

  return {
    verdict: "PASS",
    measured: { emptyDelayMs: a.delayMs, b89: b1.calls, b90: b2.calls, skew59: c1.calls, skew61: c2.calls, hideResume: d.calls, manualCancel: e.calls, timeoutAutoCalls: sbF.cliCalls.length },
    evidence: "All 6 cold-boot boundary subcases exact",
  };
});

// =============================================================================
// M-10, O-11, O-12 (D-2), O-13 (D-3), O-14 (D-4): Reset Crossover & In-Flight
// =============================================================================
await runScenario("M-10", "配额池跨过 resetSec+5s 重置线满血刷新（绕过 180s 冷却）与防死循环锁", async () => {
  const T = Math.floor(Date.UTC(2026, 11, 10, 12, 0, 0) / 1000) + 100;
  const sb = createDaemonStateMachineSandbox(cnDaemonSrc, {
    startMs: (T - 60) * 1000,
    cliHandler: async () => ({
      ok: true,
      updatedAtSec: Math.floor(sb.clock.now() / 1000),
      groups: [{ poolKey: "Gemini", displayName: "Gemini", buckets: [{ id: "5h", window: "5h", remainingFraction: 1, resetSec: T }] }],
    }),
  });
  sb.addPageTarget("w1");
  sb.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: T - 60 }));
  // Last refresh at T - 60s returns resetSec = T
  await sb.api.queryOfficialQuotaViaAgyCli();
  assert.equal(sb.cliCalls.length, 1);

  // Advance to T + 3s -> must NOT trigger
  await sb.clock.advance(63000);
  assert.equal(sb.cliCalls.length, 1);

  // Advance to T + 5.1s -> must trigger 1 reset_crossover (even though 65s < 180s)
  await sb.clock.advance(2100);
  assert.equal(sb.cliCalls.length, 2);
  assert.equal(sb.api.getState().lastTriggeredResetSec, T);

  // Advance to T + 25s -> server still returned stale resetSec=T, must NOT loop
  await sb.clock.advance(20000);
  assert.equal(sb.cliCalls.length, 2);

  return {
    verdict: "PASS",
    measured: { callsAtTPlus3: 1, callsAtTPlus5: 2, callsAtTPlus25: sb.cliCalls.length, lastTriggeredResetSec: sb.api.getState().lastTriggeredResetSec },
    evidence: "Triggered once at T+5s bypassing 180s cooldown; stale server resetSec locked by lastTriggeredResetSec",
  };
});

await runScenario("O-11", "重置过线单次刷新 + 隐藏挂起 + 多R合并 + 非法秒防御 + 前端单次上报", async () => {
  const T0 = Math.floor(Date.UTC(2026, 11, 10, 12, 0, 0) / 1000);
  const R = T0 + 3600;
  const sb = createDaemonStateMachineSandbox(cnDaemonSrc, { startMs: T0 * 1000 });
  sb.addPageTarget("w1");
  sb.api.setLastSuccessMs(T0 * 1000);
  sb.api.setLastResult({ ok: true, updatedAtSec: T0, groups: [] });
  sb.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: T0, resetSecs: [R, R + 1, 86400, 1.7e12] }));

  // Check ms-timestamp (> 4102444800) and <=86400 rejected
  const known = sb.api.getState().knownResetSecs;
  assert.equal(known.has(86400), false, "<=86400 must be dropped");
  assert.equal(known.has(1.7e12), false, "ms epoch >= year 2100 must be dropped");

  // Variant a & b: hide before R+5, cross both R and R+1 while hidden, then resume -> single trigger with lastTriggeredResetSec = R+1
  sb.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: false }));
  await sb.clock.advance((3600 + 10) * 1000);
  assert.equal(sb.cliCalls.length, 0);
  sb.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true }));
  await flushMicrotasks(5);
  assert.equal(sb.cliCalls.length, 1);
  assert.equal(sb.api.getState().lastTriggeredResetSec, R + 1);
  await sb.clock.advance(3600 * 1000);
  assert.equal(sb.cliCalls.length, 1);

  // Variant d: frontend checkExpiredWindowsAndFetch reports expired reset only once across repeated 60s polls
  const fe = createFrontendRuntimeSandbox(CN_ROOT, {
    quotaBarSmartRefresh: true,
    startMs: (R + 10) * 1000,
    initialStorage: {
      "ag-quota-cache-v1": JSON.stringify({
        updatedAtSec: T0,
        groups: [{ poolKey: "Gemini", displayName: "Gemini", buckets: [{ id: "b1", window: "5h", remainingFraction: 0.1, resetSec: R }] }],
      }),
    },
  });
  const baseVis = fe.visReportCalls.length;
  fe.fireIntervals(60000);
  const after1 = fe.visReportCalls.length;
  fe.fireIntervals(60000);
  fe.fireIntervals(60000);
  const after3 = fe.visReportCalls.length;
  assert.ok(after1 - baseVis <= 1);
  assert.equal(after3, after1, "Repeated 60s polls must not re-report already-reported expired resetSec");

  return {
    verdict: "PASS",
    measured: { droppedInvalidSecs: !known.has(86400) && !known.has(1.7e12), multiRTriggers: sb.cliCalls.length, lastTriggeredResetSec: sb.api.getState().lastTriggeredResetSec, feExpiredReportDelta: after3 - after1 },
    evidence: "Invalid resetSecs rejected, multi-R merged to 1 trigger on focus resume, frontend reports expired window once",
  };
});

await runScenario("O-12", "重置过线撞 15s 基础冷却防 100ms 忙轮询（D-2 修复核验）", async () => {
  const R = Math.floor(Date.UTC(2026, 11, 10, 12, 0, 0) / 1000) + 100;
  const T0 = R - 1;
  const sb = createDaemonStateMachineSandbox(cnDaemonSrc, {
    startMs: T0 * 1000,
    cliHandler: async () => ({
      ok: true,
      updatedAtSec: Math.floor(sb.clock.now() / 1000),
      groups: [{ poolKey: "Gemini", displayName: "Gemini", buckets: [{ id: "5h", window: "5h", remainingFraction: 0.9, resetSec: R }] }],
    }),
  });
  sb.addPageTarget("w1");
  sb.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: T0 }));
  await sb.api.queryOfficialQuotaViaAgyCli(); // manual success at T0 = R - 1s
  assert.equal(sb.cliCalls.length, 1);

  const evalBeforeWindow = sb.evalHistory.length;
  await sb.clock.advance(16000); // T0 + 16s (= R + 15s)
  const evalInWindow = sb.evalHistory.length - evalBeforeWindow;
  const secondTriggerOffsetFromT0 = sb.cliCalls[1] ? sb.cliCalls[1].atMs - T0 * 1000 : -1;

  const ok = evalInWindow <= 3 && sb.cliCalls.length === 2 && secondTriggerOffsetFromT0 >= 15000 && secondTriggerOffsetFromT0 <= 15200;
  return {
    verdict: ok ? "PASS" : "FAIL",
    measured: { evalInWindow, totalCliCalls: sb.cliCalls.length, secondTriggerOffsetFromT0 },
    evidence: ok
      ? `D-2 verified fixed: only ${evalInWindow} evaluates in [R+5s, T0+15s], triggered cleanly at T0+${secondTriggerOffsetFromT0}ms`
      : `D-2 FAIL: evalInWindow=${evalInWindow}, cliCalls=${sb.cliCalls.length}, offset=${secondTriggerOffsetFromT0}ms`,
  };
});

await runScenario("O-13", "重置过线撞 in-flight/瞬时失败后不永久丢失、120s 退避重试（D-3 修复核验）", async () => {
  const R = Math.floor(Date.UTC(2026, 11, 10, 12, 0, 0) / 1000) + 100;
  const T0 = R - 30;

  // Case a: R+5 hits a manual in-flight query that fails after 3s
  let attemptA = 0;
  let releaseManualFail = null;
  const sbA = createDaemonStateMachineSandbox(cnDaemonSrc, {
    startMs: T0 * 1000,
    cliHandler: async () => {
      attemptA += 1;
      if (attemptA === 1) {
        return await new Promise((resolve) => {
          releaseManualFail = () => resolve({ ok: false, errorCode: "cli_timeout", error: "manual fail" });
        });
      }
      return {
        ok: true,
        updatedAtSec: Math.floor(sbA.clock.now() / 1000),
        groups: [{ poolKey: "Gemini", displayName: "Gemini", buckets: [{ id: "5h", window: "5h", remainingFraction: 1, resetSec: R + 18000 }] }],
      };
    },
  });
  sbA.addPageTarget("w1");
  sbA.api.setLastSuccessMs(T0 * 1000);
  sbA.api.setLastResult({ ok: true, updatedAtSec: T0, groups: [] });
  sbA.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: T0, resetSecs: [R] }));
  await sbA.clock.advance(34000); // R + 4s
  const manualP = sbA.api.queryOfficialQuotaViaAgyCli(); // in-flight manual
  await sbA.clock.advance(1500); // R + 5.5s -> reset_crossover hits in_flight
  await sbA.clock.advance(1500); // 3s later manual fails
  releaseManualFail();
  await manualP;
  await sbA.clock.advance(130000); // wait up to 130s for retry
  const caseARetried = sbA.cliCalls.length >= 2 && sbA.cliCalls[sbA.cliCalls.length - 1].ok === true;

  // Case b: R+5 auto CLI returns transient cli_error -> retries after 120s backoff
  let attemptB = 0;
  const sbB = createDaemonStateMachineSandbox(cnDaemonSrc, {
    startMs: T0 * 1000,
    cliHandler: async () => {
      attemptB += 1;
      if (attemptB === 1) return { ok: false, errorCode: "cli_error", error: "transient" };
      return {
        ok: true,
        updatedAtSec: Math.floor(sbB.clock.now() / 1000),
        groups: [{ poolKey: "Gemini", displayName: "Gemini", buckets: [{ id: "5h", window: "5h", remainingFraction: 1, resetSec: R + 18000 }] }],
      };
    },
  });
  sbB.addPageTarget("w1");
  sbB.api.setLastSuccessMs(T0 * 1000);
  sbB.api.setLastResult({ ok: true, updatedAtSec: T0, groups: [] });
  sbB.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: T0, resetSecs: [R] }));
  await sbB.clock.advance(36000); // R + 6s -> attempt 1 fails
  assert.equal(sbB.cliCalls.length, 1);
  assert.equal(sbB.api.getState().lastTriggeredResetSec, 0, "Failed reset crossover must NOT consume lastTriggeredResetSec");
  await sbB.clock.advance(118000);
  assert.equal(sbB.cliCalls.length, 1, "Must respect 120s fail backoff");
  await sbB.clock.advance(5000); // past 120s backoff -> retry succeeds
  const caseBRetried = sbB.cliCalls.length === 2 && sbB.cliCalls[1].ok === true && sbB.api.getState().lastTriggeredResetSec === R;

  const ok = caseARetried && caseBRetried;
  return {
    verdict: ok ? "PASS" : "FAIL",
    measured: { caseACalls: sbA.cliCalls.length, caseARetried, caseBCalls: sbB.cliCalls.length, caseBRetried },
    evidence: ok
      ? "D-3 verified fixed: neither in-flight manual failure nor transient cli_error lost the reset crossover; retried & succeeded"
      : `D-3 FAIL: caseARetried=${caseARetried} (${sbA.cliCalls.length} calls), caseBRetried=${caseBRetried} (${sbB.cliCalls.length} calls)`,
  };
});

await runScenario("O-14", "armed 池撞手动 in-flight 失败后自动恢复重试（D-4 修复核验）", async () => {
  // Case a: manual in-flight fails after 2s, no further activity -> auto must retry
  let attempt = 0;
  let finishManual = null;
  const sb = createDaemonStateMachineSandbox(cnDaemonSrc, {
    cliHandler: async () => {
      attempt += 1;
      if (attempt === 1) {
        return await new Promise((resolve) => {
          finishManual = () => resolve({ ok: false, errorCode: "cli_timeout", error: "manual fail" });
        });
      }
      return {
        ok: true,
        updatedAtSec: Math.floor(sb.clock.now() / 1000),
        groups: [{ poolKey: "Gemini", displayName: "Gemini", buckets: [{ id: "5h", window: "5h", remainingFraction: 0.8, resetSec: Math.floor(sb.clock.now() / 1000) + 18000 }] }],
      };
    },
  });
  sb.addPageTarget("w1");
  sb.api.setLastSuccessMs(sb.clock.now() - 3600000);
  sb.api.getState().coldBootEvaluated = true;
  sb.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: Math.floor(sb.clock.now() / 1000) - 300 }));
  sb.api.recordQuotaReservoirObservation("c1", { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 });
  sb.api.recordQuotaReservoirObservation("c1", { calls: 8, inTok: 0, cacheTok: 0, billedOut: 15000 });
  await sb.clock.advance(7999); // 1ms before settleTimer
  const manualP = sb.api.queryOfficialQuotaViaAgyCli();
  await sb.clock.advance(2000); // settleTimer fired while in_flight, now manual finishes with fail
  finishManual();
  await manualP;
  await sb.clock.advance(120000); // within 120s must auto retry 1x
  const retriedOk = sb.cliCalls.length === 2 && sb.cliCalls[1].ok === true && sb.api.getState().armed === false;

  // Control b: manual succeeds -> reservoir cleared -> 0 auto calls
  let finishCtrl = null;
  const sbCtrl = createDaemonStateMachineSandbox(cnDaemonSrc, {
    cliHandler: async () =>
      await new Promise((resolve) => {
        finishCtrl = () =>
          resolve({
            ok: true,
            updatedAtSec: Math.floor(sbCtrl.clock.now() / 1000),
            groups: [{ poolKey: "Gemini", displayName: "Gemini", buckets: [{ id: "5h", window: "5h", remainingFraction: 0.8, resetSec: Math.floor(sbCtrl.clock.now() / 1000) + 18000 }] }],
          });
      }),
  });
  sbCtrl.addPageTarget("w1");
  sbCtrl.api.setLastSuccessMs(sbCtrl.clock.now() - 3600000);
  sbCtrl.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: Math.floor(sbCtrl.clock.now() / 1000) - 300 }));
  sbCtrl.api.recordQuotaReservoirObservation("c1", { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 });
  sbCtrl.api.recordQuotaReservoirObservation("c1", { calls: 8, inTok: 0, cacheTok: 0, billedOut: 15000 });
  await sbCtrl.clock.advance(7999);
  const ctrlP = sbCtrl.api.queryOfficialQuotaViaAgyCli();
  await sbCtrl.clock.advance(2000);
  finishCtrl();
  await ctrlP;
  await sbCtrl.clock.advance(10 * 60 * 1000);
  const ctrlOk = sbCtrl.cliCalls.length === 1 && sbCtrl.api.getState().armed === false;

  const ok = retriedOk && ctrlOk;
  return {
    verdict: ok ? "PASS" : "FAIL",
    measured: { failCaseCalls: sb.cliCalls.length, failCaseArmedAfter: sb.api.getState().armed, ctrlCaseCalls: sbCtrl.cliCalls.length },
    evidence: ok
      ? "D-4 verified fixed: armed pool rescheduled after failed manual in-flight and recovered cleanly; manual success cleared pool"
      : `D-4 FAIL: retriedOk=${retriedOk}, ctrlOk=${ctrlOk}`,
  };
});

// =============================================================================
// O-15: Failure Backoff, Hard Block, Unlock & Same-Tick Concurrency
// =============================================================================
await runScenario("O-15", "失败 120s 退避、硬阻断与解锁、同 tick 并发去重", async () => {
  // a) transient fail -> 119s 0 calls -> 120s 1 call
  let mode = "timeout";
  const sb = createDaemonStateMachineSandbox(cnDaemonSrc, {
    cliHandler: async () => {
      if (mode === "timeout") return { ok: false, errorCode: "cli_timeout", error: "timeout" };
      if (mode === "hard") return { ok: false, errorCode: "cli_not_logged_in", error: "not logged in" };
      return {
        ok: true,
        updatedAtSec: Math.floor(sb.clock.now() / 1000),
        groups: [{ poolKey: "Gemini", displayName: "Gemini", buckets: [{ id: "5h", window: "5h", remainingFraction: 0.9, resetSec: Math.floor(sb.clock.now() / 1000) + 18000 }] }],
      };
    },
  });
  sb.addPageTarget("w1");
  sb.api.setLastSuccessMs(sb.clock.now() - 3600000);
  sb.api.getState().coldBootEvaluated = true;
  sb.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: Math.floor(sb.clock.now() / 1000) - 300 }));
  sb.api.recordQuotaReservoirObservation("c1", { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 });
  sb.api.recordQuotaReservoirObservation("c1", { calls: 8, inTok: 0, cacheTok: 0, billedOut: 15000 });
  await sb.clock.advance(8100);
  assert.equal(sb.cliCalls.length, 1);
  assert.ok(sb.api.getState().lastAutoFailMs > 0);

  mode = "ok";
  await sb.clock.advance(119000);
  assert.equal(sb.cliCalls.length, 1, "Must not retry before 120s");
  await sb.clock.advance(2000);
  assert.equal(sb.cliCalls.length, 2, "Must retry right after 120s");

  // b) hard block -> all timers cleared -> 1h continuous activity = 0 calls
  mode = "hard";
  await sb.clock.advance(185000);
  sb.api.recordQuotaReservoirObservation("c1", { calls: 16, inTok: 0, cacheTok: 0, billedOut: 30000 });
  await sb.clock.advance(8500);
  assert.equal(sb.api.getState().autoHardBlockedCode, "cli_not_logged_in");
  assert.equal(sb.clock.liveCount, 0);
  for (let i = 0; i < 10; i++) {
    sb.api.recordQuotaReservoirObservation("c1", { calls: 20 + i * 10, inTok: 0, cacheTok: 0, billedOut: 40000 + i * 20000 });
    await sb.clock.advance(360000);
  }
  const callsAfter1hHardBlock = sb.cliCalls.length;
  assert.equal(callsAfter1hHardBlock, 3);

  // c) manual query succeeds -> unlocks hard block
  mode = "ok";
  await sb.api.queryOfficialQuotaViaAgyCli();
  assert.equal(sb.api.getState().autoHardBlockedCode, null);

  // d) toggle OFF/ON clears hard block
  sb.api.getState().autoHardBlockedCode = "cli_outdated";
  sb.api.broadcastQuotaSmartRefreshToTargets(false);
  sb.api.broadcastQuotaSmartRefreshToTargets(true);
  assert.equal(sb.api.getState().autoHardBlockedCode, null);

  // e) same-tick concurrency: two evaluate calls simultaneously -> 1 CLI call, second does NOT set lastAutoFailMs
  let releaseSlow = null;
  const sbE = createDaemonStateMachineSandbox(cnDaemonSrc, {
    cliHandler: async () =>
      await new Promise((r) => {
        releaseSlow = () =>
          r({
            ok: true,
            updatedAtSec: Math.floor(sbE.clock.now() / 1000),
            groups: [{ poolKey: "Gemini", displayName: "Gemini", buckets: [{ id: "5h", window: "5h", remainingFraction: 0.9, resetSec: Math.floor(sbE.clock.now() / 1000) + 18000 }] }],
          });
      }),
  });
  sbE.addPageTarget("w1");
  sbE.api.setLastSuccessMs(sbE.clock.now() - 3600000);
  sbE.api.getState().coldBootEvaluated = true;
  sbE.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: Math.floor(sbE.clock.now() / 1000) - 300 }));
  sbE.api.recordQuotaReservoirObservation("c1", { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 });
  sbE.api.recordQuotaReservoirObservation("c1", { calls: 8, inTok: 0, cacheTok: 0, billedOut: 15000 });
  await sbE.clock.advance(8000);
  const p1 = sbE.api.evaluateQuotaSmartRefresh("reservoir");
  const p2 = sbE.api.evaluateQuotaSmartRefresh("visibility_resume");
  await flushMicrotasks(2);
  assert.equal(sbE.cliCalls.length, 1);
  assert.equal(sbE.api.getState().lastAutoFailMs, 0);
  releaseSlow();
  await Promise.all([p1, p2]);
  assert.equal(sbE.api.getState().lastAutoFailMs, 0);

  return {
    verdict: "PASS",
    measured: { backoffVerified: true, hardBlockCalls1h: 0, manualUnlock: true, toggleUnlock: true, concurrentCliCalls: sbE.cliCalls.length },
    evidence: "120s backoff, hard-block freeze & both unlock paths, and same-tick deduplication verified",
  };
});

// =============================================================================
// O-17, O-18 (D-8 / D-9), O-19: Persistence, Normalization (D-12), Corruption & Teardown
// =============================================================================
await runScenario("O-17", "开关持久化 / 热重载 / 类型归一化（含数组 [\"true\"] 防御 D-12）", async () => {
  const sb = createDaemonStateMachineSandbox(cnDaemonSrc);
  const w1 = sb.addPageTarget("w1");
  const cfgPath = path.join(sb.userDir, "config.json");
  fs.writeFileSync(cfgPath, JSON.stringify({ enabled: true, customKey: "keep-me", modules: { quotaBar: true } }, null, 2));

  // a) persist true preserves other keys, no .tmp, same-value write preserves mtime
  assert.equal(sb.api.persistQuotaSmartRefreshToUserConfig("true"), true);
  const disk = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
  assert.equal(disk.quotaBarSmartRefresh, true);
  assert.equal(disk.customKey, "keep-me");
  assert.equal(fs.readdirSync(sb.userDir).filter((f) => f.includes(".tmp-")).length, 0);
  const mtime1 = fs.statSync(cfgPath).mtimeMs;
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(sb.api.persistQuotaSmartRefreshToUserConfig(true), true);
  const mtime2 = fs.statSync(cfgPath).mtimeMs;
  assert.equal(mtime1, mtime2, "Same-value persist must be a no-op");

  // b) external edit hot-reload
  for (const [raw, expectBool] of [
    ["on", true],
    [1, true],
    ["YES ", true],
    ["false", false],
    [0, false],
    [null, false],
  ]) {
    fs.writeFileSync(cfgPath, JSON.stringify({ enabled: true, modules: { quotaBar: true }, quotaBarSmartRefresh: raw }));
    const r = sb.api.__simulateConfigHotReload(false);
    assert.equal(r.quotaBarSmartRefresh, expectBool, `Hot-reload failed for ${JSON.stringify(raw)}`);
  }

  // c) priority: top-level null falls back to modules; top-level false overrides modules:true
  fs.writeFileSync(cfgPath, JSON.stringify({ enabled: true, quotaBarSmartRefresh: null, modules: { quotaBar: true, quotaBarSmartRefresh: true } }));
  assert.equal(sb.api.__simulateConfigHotReload(false).quotaBarSmartRefresh, true);
  fs.writeFileSync(cfgPath, JSON.stringify({ enabled: true, quotaBarSmartRefresh: false, modules: { quotaBar: true, quotaBarSmartRefresh: true } }));
  assert.equal(sb.api.__simulateConfigHotReload(false).quotaBarSmartRefresh, false);

  // d) D-12 array defense: ["true"], ["on"], [1] must ALL be false!
  const arrTrue = sb.api.normalizeQuotaSmartRefreshValue(["true"]);
  const arrOn = sb.api.normalizeQuotaSmartRefreshValue(["on"]);
  const arrOne = sb.api.normalizeQuotaSmartRefreshValue([1]);

  // e) & f) SAFE_MODE & RUN_ONCE
  const sbSafe = createDaemonStateMachineSandbox(cnDaemonSrc, { SAFE_MODE: true });
  assert.equal(sbSafe.api.persistQuotaSmartRefreshToUserConfig(true), false);
  assert.equal(sbSafe.api.isQuotaSmartRefreshGateOpen(), false);
  const sbOnce = createDaemonStateMachineSandbox(cnDaemonSrc, { RUN_ONCE: true });
  assert.equal(sbOnce.api.isQuotaSmartRefreshGateOpen(), false);

  const d12Fixed = arrTrue === false && arrOn === false && arrOne === false;
  return {
    verdict: d12Fixed ? "PASS" : "FAIL",
    measured: { sameValueMtimeUnchanged: mtime1 === mtime2, arrayTrue: arrTrue, arrayOn: arrOn, arrayOne: arrOne, w1Broadcasts: w1.evals.length },
    evidence: d12Fixed
      ? "Persist, hot-reload, priority, SAFE_MODE/RUN_ONCE & D-12 array rejection all verified"
      : `D-12 FAIL: array inputs returned [${arrTrue}, ${arrOn}, ${arrOne}]`,
  };
});

await runScenario("O-18", "配置损坏与持久化失败回滚（D-8 修复核验 / D-9 热重载卸载 / 只读目录安全）", async () => {
  const sb = createDaemonStateMachineSandbox(cnDaemonSrc, {
    activeConfig: { enabled: true, modules: { quotaBar: true }, quotaBarSmartRefresh: false },
  });
  const w1 = sb.addPageTarget("W1");
  const w2 = sb.addPageTarget("W2");
  const cfgPath = path.join(sb.userDir, "config.json");

  // a) Corrupt JSON -> W1 clicks ON -> persist fails -> daemon MUST send rollback eval(false, false) to W1!
  fs.writeFileSync(cfgPath, '{"enabled":true,');
  const bindRes = sb.api.__simulateBindingSetQuotaSmartRefresh("W1", "true");
  assert.equal(bindRes.persistedOk, false);
  const w1RollbackEvals = w1.evals.filter((e) => e.expression.includes("__ag_set_host_quota_smart_refresh(false, false)"));
  const w2Evals = w2.evals.length;

  // b) Corrupt JSON triggers hot-reload -> readJsonSafe -> {} -> quotaBar=false, smartRefresh=false; repair -> cold boot <= 1
  sb.api.getActiveConfig().modules.quotaBar = true;
  sb.api.getActiveConfig().quotaBarSmartRefresh = true;
  sb.api.syncQuotaSmartRefreshGateState();
  const reloadCorrupt = sb.api.__simulateConfigHotReload(false);
  assert.equal(reloadCorrupt.quotaBar, false);
  assert.equal(reloadCorrupt.quotaBarSmartRefresh, false);
  // Repair file & re-enable
  fs.writeFileSync(cfgPath, JSON.stringify({ enabled: true, modules: { quotaBar: true }, quotaBarSmartRefresh: true }));
  sb.api.handleQuotaVisibilityReport("W1", JSON.stringify({ visible: true, cachedUpdatedAtSec: 0 }));
  sb.api.__simulateConfigHotReload(false);
  await sb.clock.advance(4000);
  const coldCallsAfterRepair = sb.cliCalls.length;

  // c) Array [] or string "x" -> persist false & file byte-identical
  for (const raw of ["[]", '"x"']) {
    fs.writeFileSync(cfgPath, raw);
    const okP = sb.api.persistQuotaSmartRefreshToUserConfig(true);
    assert.equal(okP, false);
    assert.equal(fs.readFileSync(cfgPath, "utf8"), raw, "Must not overwrite non-object config.json");
  }

  // d) Read-only directory (chmod 555) -> persist false, no .tmp leftover, no crash
  const roDir = fs.mkdtempSync(path.join(tmpRoot, "ro-user-"));
  const sbRo = createDaemonStateMachineSandbox(cnDaemonSrc, { userDir: roDir });
  fs.chmodSync(roDir, 0o555);
  let roPersistOk = true;
  try {
    roPersistOk = sbRo.api.persistQuotaSmartRefreshToUserConfig(true);
  } finally {
    fs.chmodSync(roDir, 0o755);
  }
  const roTmp = fs.readdirSync(roDir).filter((f) => f.includes(".tmp-"));
  assert.equal(roPersistOk, false);
  assert.equal(roTmp.length, 0);

  const d8Fixed = w1RollbackEvals.length === 1 && w2Evals === 0 && coldCallsAfterRepair <= 1;
  return {
    verdict: d8Fixed ? "PASS" : "FAIL",
    measured: { w1RollbackEvals: w1RollbackEvals.length, w2BroadcastsOnFail: w2Evals, coldCallsAfterRepair, roPersistOk, roTmpLeftovers: roTmp.length },
    evidence: d8Fixed
      ? "D-8 verified fixed: persist failure sends rollback eval(false,false) to initiator; corrupt reload, non-object guard & chmod 555 safe"
      : `D-8 FAIL: w1RollbackEvals=${w1RollbackEvals.length}, coldCallsAfterRepair=${coldCallsAfterRepair}`,
  };
});

await runScenario("O-19", "关闭总开关/配额卡片/智能刷新时的零残留卸载（3定时器清零 + 前端DOM彻底卸载）", async () => {
  const setupArmedAll3Timers = () => {
    const sb = createDaemonStateMachineSandbox(cnDaemonSrc);
    sb.addPageTarget("w1");
    const nowSec = Math.floor(sb.clock.now() / 1000);
    sb.api.setLastSuccessMs(sb.clock.now() - 3600000);
    sb.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: 0, resetSecs: [nowSec + 600] }));
    sb.api.recordQuotaReservoirObservation("c1", { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 });
    sb.api.recordQuotaReservoirObservation("c1", { calls: 8, inTok: 0, cacheTok: 0, billedOut: 15000 });
    const st = sb.api.getState();
    assert.ok(st.coldBootTimer && st.settleTimer && st.resetTimer, "All 3 timers must be scheduled");
    return sb;
  };

  // a) turn off smart refresh (quotaBar stays ON -> clears 2 smart timers, retains decoupled coldBootTimer for 1 startup hydration)
  const sbA = setupArmedAll3Timers();
  const cBeforeA = sbA.clock.clearTimeoutCount;
  sbA.api.broadcastQuotaSmartRefreshToTargets(false);
  const clearedA = sbA.clock.clearTimeoutCount - cBeforeA;
  assert.equal(sbA.api.getState().settleTimer, null);
  assert.equal(sbA.api.getState().resetTimer, null);
  assert.ok(sbA.api.getState().coldBootTimer, "Decoupled coldBootTimer must remain while quotaBar=true");
  await sbA.clock.advance(24 * 3600 * 1000);
  assert.equal(clearedA, 2);
  assert.equal(sbA.cliCalls.length, 1);

  // b) turn off quotaBar card
  const sbB = setupArmedAll3Timers();
  const cBeforeB = sbB.clock.clearTimeoutCount;
  sbB.api.broadcastQuotaBarEnabledToTargets(false);
  const clearedB = sbB.clock.clearTimeoutCount - cBeforeB;
  await sbB.clock.advance(24 * 3600 * 1000);
  assert.equal(clearedB, 3);
  assert.equal(sbB.cliCalls.length, 0);

  // c) turn off master theme enabled
  const sbC = setupArmedAll3Timers();
  const cBeforeC = sbC.clock.clearTimeoutCount;
  sbC.api.getActiveConfig().enabled = false;
  sbC.api.syncQuotaSmartRefreshGateState();
  const clearedC = sbC.clock.clearTimeoutCount - cBeforeC;
  await sbC.clock.advance(24 * 3600 * 1000);
  assert.equal(clearedC, 3);
  assert.equal(sbC.cliCalls.length, 0);

  // d) Frontend teardownQuotaBar reports visible:false BEFORE disposed and removes all smart rows
  const fe = createFrontendRuntimeSandbox(CN_ROOT, { quotaBar: true, quotaBarSmartRefresh: true });
  fe.window.__ag_rerender_quota_bar_fn();
  assert.equal(fe.document.querySelectorAll('[data-ag-quota-smart-row="1"]').length, 1);
  const visBeforeTear = fe.visReportCalls.length;
  fe.window.__ag_teardown_quota_bar_fn({ takeoverProtocol: "chuanban-quota-v2" });
  const teardownVisReport = fe.visReportCalls[fe.visReportCalls.length - 1];
  assert.equal(fe.visReportCalls.length, visBeforeTear + 1);
  assert.equal(teardownVisReport.parsed?.visible, false);
  assert.equal(fe.document.querySelectorAll('[data-ag-quota-smart-row="1"]').length, 0);

  return {
    verdict: "PASS",
    measured: { clearedSmartOff: clearedA, clearedQuotaBarOff: clearedB, clearedThemeOff: clearedC, feSmartRowsAfterTeardown: 0, feTeardownVisibleReport: teardownVisReport.parsed?.visible },
    evidence: "Smart-off cleared 2 smart timers (retaining 1 startup hydration); quotaBar-off & theme-off cleared all 3 timers with 0 calls over 24h; frontend reported visible:false & removed DOM",
  };
});

// =============================================================================
// M-11: Real node:sqlite `gen_metadata` Scalar Reservoir with `modules.metrics: false`
// =============================================================================
await runScenario("M-11", "关闭实时指标胶囊（modules.metrics:false）下的真实 SQLite gen_metadata 标量蓄水池独立运行", async () => {
  const sqliteDir = fs.mkdtempSync(path.join(tmpRoot, "m11-sqlite-"));
  const cid = "11111111-2222-4333-8444-555555555555";
  const dbPath = path.join(sqliteDir, `${cid}.db`);

  // Step 1: Write initial baseline row to real SQLite DB
  const db = new DatabaseSync(dbPath);
  db.exec("CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);");
  db.exec("CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, status INTEGER, metadata BLOB, step_payload BLOB);");
  db.prepare("INSERT INTO gen_metadata VALUES (?, ?)").run(
    1,
    buildGenMetadataRow({ reqId: "r1", cascadeId: cid, stepIdx: 1, inTok: 1000, cacheRead: 0, outTok: 200 })
  );

  // Extract real parseConversationMetrics + helpers from daemon.mjs and run against real SQLite DB
  const parserSlice = buildRealSqliteParser(cnDaemonSrc);
  const h1 = createDaemonStateMachineSandbox(cnDaemonSrc, {
    activeConfig: { enabled: true, modules: { quotaBar: true, metrics: false }, quotaBarSmartRefresh: true },
  });
  const w1 = h1.addPageTarget("w1");
  h1.api.setLastSuccessMs(h1.clock.now() - 3600000);
  h1.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: Math.floor(h1.clock.now() / 1000) - 60 }));

  const pCtx = vm.createContext({
    process,
    performance,
    DatabaseSync,
    fs,
    path,
    Date: h1.clock.makeMockDate(),
    TextDecoder,
    Uint8Array,
    Map,
    Set,
    Math,
    Number,
    String,
    Array,
    Object,
    Boolean,
    UUID_RE: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    textDecoder: new TextDecoder("utf-8"),
    activeConfig: h1.api.getActiveConfig(),
    metricsCache: new Map(),
    lastBestEffortPayloadCache: new Map(),
    childMetricsCache: new Map(),
    incrementalMetricsMap: new Map(),
    parentParseStateCache: new Map(),
    wslUncBackoffUntil: 0,
    isUncPath: () => false,
    markUncSlowIfExceeded: () => false,
    setBoundedMap: (m, k, v, cap = 64) => {
      if (m.size >= cap) m.delete(m.keys().next().value);
      m.set(k, v);
    },
    setMetricsCache: (k, v) => pCtx.metricsCache.set(k, v),
    setChildMetricsCache: (k, v) => pCtx.childMetricsCache.set(k, v),
    setIncrementalMetrics: (k, v) => pCtx.incrementalMetricsMap.set(k, v),
    getDbStatByPath: (p) => {
      const st = fs.statSync(p);
      return { sig: `${st.size}:${st.mtimeMs}`, mtimeMs: st.mtimeMs };
    },
    getDbState: (id, dir) => {
      const p = path.join(dir, `${id}.db`);
      const st = fs.statSync(p);
      return { dbPath: p, sig: `${st.size}:${st.mtimeMs}`, rawSig: `${st.size}:${st.mtimeMs}` };
    },
    getCompositeChildSnapshot: (_id, dir, parentSig) => ({
      conversationsDir: dir,
      descendantIds: [],
      childSigs: new Map(),
      isDraining: false,
      partialStale: false,
      uncBackoffActive: false,
      sig: parentSig,
    }),
    withReadOnlyDb: (p, _t, fn) => {
      const rdb = new DatabaseSync(p, { readOnly: true });
      try {
        return fn(rdb);
      } finally {
        rdb.close();
      }
    },
    normalizeModelName: (s) => s || "Claude",
    resolveContextLimit: () => 256000,
    fmtTok: (n) => String(n),
    escHtml: (s) => String(s || ""),
  });
  vm.runInContext(`${parserSlice}\nthis.parseConversationMetrics = parseConversationMetrics;`, pCtx);

  // Faithful syncMetricsForSessionInner simulation for modules.metrics=false (daemon.mjs:9964-10105)
  const renderMetricsCalls = [];
  const runSyncTick = async () => {
    const metricsUiOn = Boolean(h1.api.getActiveConfig().modules?.metrics);
    const smartQuotaOn = h1.api.isQuotaSmartRefreshGateOpen();
    if (!metricsUiOn && !smartQuotaOn) return;
    const st = fs.statSync(dbPath);
    const sig = `${st.size}:${st.mtimeMs}`;
    const preState = { dbPath, sig, rawSig: sig };
    const preChild = {
      conversationsDir: sqliteDir,
      descendantIds: [],
      childSigs: new Map(),
      isDraining: false,
      partialStale: false,
      uncBackoffActive: false,
      sig,
    };
    const payload = pCtx.parseConversationMetrics(cid, sqliteDir, preState, preChild);
    if (payload?.hasData && payload.quotaUsageTotals) {
      h1.api.recordQuotaReservoirObservation(cid, payload.quotaUsageTotals, {
        isIncomplete: Boolean(payload.isDraining || payload.partialStale),
      });
    }
    if (metricsUiOn) {
      renderMetricsCalls.push(payload);
      await w1.send("Runtime.evaluate", { expression: `window.__ag_render_metrics(${JSON.stringify(payload)})` });
    }
    return payload;
  };

  // Baseline tick
  const p1 = await runSyncTick();
  assert.equal(p1.hasData, true, `M-11 tick1 expected hasData=true, got ${JSON.stringify(p1)}`);
  assert.equal(p1.quotaUsageTotals.calls, 1);
  assert.equal(h1.api.getState().armed, false);

  // Step 2: Write heavy generation row (> 60,000 equivalent tokens: billedOut=15000 -> W=75000)
  db.prepare("INSERT INTO gen_metadata VALUES (?, ?)").run(
    2,
    buildGenMetadataRow({ reqId: "r2", cascadeId: cid, stepIdx: 2, inTok: 5000, cacheRead: 20000, outTok: 12000, thinkTok: 3000 })
  );
  db.close();
  // Bump mtime by 2s so stat sig reflects the SQLite page write within the same ms
  const bumped = new Date(Date.now() + 2000);
  fs.utimesSync(dbPath, bumped, bumped);

  const p2 = await runSyncTick();
  const st = h1.api.getState();
  const renderMetricEvals = w1.evals.filter((e) => e.expression.includes("__ag_render_metrics")).length;

  assert.equal(p2.quotaUsageTotals.calls, 2);
  assert.ok(p2.quotaUsageTotals.billedOut >= 12200, `Expected billedOut>=12200, got ${p2.quotaUsageTotals.billedOut}`);
  assert.equal(st.armed, true, "Reservoir must arm from real SQLite gen_metadata when metrics UI is OFF");
  assert.equal(renderMetricEvals, 0, "Must send 0 window.__ag_render_metrics calls when modules.metrics=false");

  return {
    verdict: "PASS",
    measured: {
      parsedTotalsTick1: p1.quotaUsageTotals,
      parsedTotalsTick2: p2.quotaUsageTotals,
      accumulatedWeight: st.accumulatedWeight,
      armed: st.armed,
      renderMetricsDomEvals: renderMetricEvals,
    },
    evidence: "Real node:sqlite gen_metadata parsed into quotaUsageTotals -> armed=true with 0 __ag_render_metrics DOM evals",
  };
});

// =============================================================================
// M-12 & O-25: Frontend Smart Row UI Lifecycle, i18n (CN + EN) & Silent Auto-Fail
// =============================================================================
await runScenario("M-12", "前端外观设置开关生命周期、三语文案（CN+EN 编译产物）与 Daemon 自动失败静默硬锁", async () => {
  const checkedRepos = [];
  for (const [label, root] of HAS_EN_REPO
    ? [
        ["CN", CN_ROOT],
        ["EN", EN_ROOT],
      ]
    : [["CN", CN_ROOT]]) {
    const fe = createFrontendRuntimeSandbox(root, { quotaBar: true, quotaBarSmartRefresh: false, installedLocale: label === "CN" ? "zh-CN" : "none" });
    fe.window.__ag_rerender_quota_bar_fn();
    const row = fe.document.querySelector('[data-ag-quota-smart-row="1"]');
    assert.ok(row, `${label}: smart row must mount`);
    const sw = row.querySelector('[data-ag-qb-smart-switch="1"]');
    assert.equal(sw.getAttribute("aria-checked"), "false", `${label}: default aria-checked must be false`);

    // 3 languages check
    const texts = {};
    for (const lang of ["zh-CN", "ja", "en"]) {
      fe.setLanguage(lang);
      const lbl = row.querySelector('[data-ag-quota-smart-row-label="1"]')?.textContent || "";
      const desc = row.querySelector('[data-ag-quota-smart-row-desc="1"]')?.textContent || "";
      assert.ok(lbl.length > 0 && desc.length > 0, `${label}/${lang}: empty smart refresh i18n`);
      texts[lang] = lbl;
    }
    assert.equal(new Set(Object.values(texts)).size, 3, `${label}: zh/ja/en labels must be distinct`);

    // Click switch -> calls __agSetQuotaSmartRefresh & __agReportQuotaVisibility
    const visBeforeClick = fe.visReportCalls.length;
    sw.click();
    assert.equal(fe.setSmartCalls[fe.setSmartCalls.length - 1], "true");
    assert.equal(sw.getAttribute("aria-checked"), "true");
    assert.ok(fe.visReportCalls.length > visBeforeClick, `${label}: turning ON must report visibility`);

    // Turn off quotaBar master switch -> DOM unmounted (0 smart rows)
    fe.window.__ag_set_host_quota_bar_enabled(false, false);
    assert.equal(fe.document.querySelectorAll('[data-ag-quota-smart-row="1"]').length, 0);
    checkedRepos.push({ label, texts });
  }

  // Daemon side: auto-refresh failure sends 0 callbacks to frontend; hard errors lock until manual success
  const sb = createDaemonStateMachineSandbox(cnDaemonSrc, {
    cliHandler: async () => ({ ok: false, errorCode: "cli_not_found", error: "not found" }),
  });
  const w1 = sb.addPageTarget("w1");
  sb.api.setLastSuccessMs(sb.clock.now() - 3600000);
  sb.api.getState().coldBootEvaluated = true;
  sb.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: Math.floor(sb.clock.now() / 1000) - 300 }));
  sb.api.recordQuotaReservoirObservation("c1", { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 });
  sb.api.recordQuotaReservoirObservation("c1", { calls: 8, inTok: 0, cacheTok: 0, billedOut: 15000 });
  await sb.clock.advance(10000);
  assert.equal(sb.api.getState().autoHardBlockedCode, "cli_not_found");
  assert.equal(w1.evals.filter((e) => e.expression.includes("__ag_on_official_quota_result")).length, 0, "Auto failure must send 0 callbacks/toasts to frontend");

  // Unlock via manual success
  sb.setCliHandler(async () => ({
    ok: true,
    updatedAtSec: Math.floor(sb.clock.now() / 1000),
    groups: [{ poolKey: "Gemini", displayName: "Gemini", buckets: [{ id: "5h", window: "5h", remainingFraction: 1, resetSec: Math.floor(sb.clock.now() / 1000) + 18000 }] }],
  }));
  await sb.clock.advance(5000);
  await sb.api.queryOfficialQuotaViaAgyCli();
  assert.equal(sb.api.getState().autoHardBlockedCode, null);

  return {
    verdict: "PASS",
    measured: { checkedRepos, autoFailFrontendToasts: 0, hardBlockUnlockedByManual: true },
    evidence: "CN & EN compiled runtime.js verified for default OFF, 3-lang UI, bindings, unmount; daemon auto-fail silent & hard-block unlock verified",
  };
});

await runScenario("O-25", "前端 Smart 行插入顺序 / 幂等 / 语言切换 / persist 参数 / 宿主函数缺失降级", async () => {
  const fe = createFrontendRuntimeSandbox(CN_ROOT, { quotaBar: true, quotaBarSmartRefresh: false });
  fe.window.__ag_rerender_quota_bar_fn();
  // a) Insert order: smart row immediately follows fade row inside its parent container; repeated rerender produces no duplicate
  const fadeEl = fe.document.querySelector('[data-ag-quota-fade-row="1"]');
  const smartEl = fe.document.querySelector('[data-ag-quota-smart-row="1"]');
  assert.ok(fadeEl && smartEl, "Both fade row and smart row must be mounted");
  assert.equal(smartEl.parentElement, fadeEl.parentElement, "Smart row and fade row must share the same settings container");
  const containerChildren = fadeEl.parentElement.children;
  const fadeIdx = containerChildren.indexOf(fadeEl);
  const smartIdx = containerChildren.indexOf(smartEl);
  assert.ok(fadeIdx >= 0 && smartIdx === fadeIdx + 1, `Expected smartRow immediately after fadeRow (${fadeIdx}), got ${smartIdx}`);
  fe.window.__ag_rerender_quota_bar_fn();
  fe.window.__ag_rerender_quota_bar_fn();
  assert.equal(fe.document.querySelectorAll('[data-ag-quota-smart-row="1"]').length, 1);

  // Fallback insertion when fade row missing (follows reset5h)
  fe.document.querySelector('[data-ag-quota-fade-row="1"]')?.remove();
  fe.document.querySelector('[data-ag-quota-smart-row="1"]')?.remove();
  fe.window.__ag_sync_quota_bar_fn();
  const s2El = fe.document.querySelector('[data-ag-quota-smart-row="1"]');
  const f2El = fe.document.querySelector('[data-ag-quota-fade-row="1"]');
  const r5El = fe.document.querySelector('[data-ag-quota-reset5h-row="1"]');
  const children2 = s2El.parentElement.children;
  const r5Idx = children2.indexOf(r5El);
  const f2Idx = children2.indexOf(f2El);
  const s2Idx = children2.indexOf(s2El);
  assert.ok(s2Idx === f2Idx + 1 || s2Idx === r5Idx + 1);

  // b) Language switch updates label, desc & aria-label
  fe.setLanguage("ja");
  const sw = fe.document.querySelector('[data-ag-qb-smart-switch="1"]');
  assert.equal(sw.getAttribute("aria-label"), "消費量に応じた自動更新");

  // c) setQuotaBarPrefs persist=false vs persist=true
  const beforeCalls = fe.setSmartCalls.length;
  fe.window.__ag_set_quota_prefs_fn({ smartRefresh: true }, false);
  assert.equal(fe.setSmartCalls.length, beforeCalls, "persist=false must NOT call __agSetQuotaSmartRefresh");
  assert.equal(sw.getAttribute("aria-checked"), "true");
  fe.window.__ag_set_quota_prefs_fn({ smartRefresh: false }, true);
  assert.equal(fe.setSmartCalls.length, beforeCalls + 1);
  assert.equal(fe.setSmartCalls[fe.setSmartCalls.length - 1], "false");

  // d) Fallback branch when window.__ag_set_host_quota_smart_refresh is undefined
  fe.window.__ag_set_host_quota_smart_refresh = undefined;
  fe.window.__ag_set_quota_prefs_fn({ smartRefresh: true }, true);
  assert.equal(fe.window.__ag_quota_smart_refresh, true);
  assert.equal(fe.setSmartCalls[fe.setSmartCalls.length - 1], "true");

  return {
    verdict: "PASS",
    measured: { fadeIdx, smartIdx, duplicateCount: 1, persistFalseCalls: 0, persistTrueCalls: 2, fallbackWorked: true },
    evidence: "Smart row ordering, idempotency, i18n aria-label sync, persist flag & missing-host fallback verified",
  };
});

// =============================================================================
// M-02 & O-20: Real Subprocess Streaming Early Return, 1-Byte UTF-8 Split & Edge Cases
// =============================================================================
await runScenario("M-02", "流式提前返回、UTF-8 跨字节切分与环境变量（Daemon + Sidecar × CN/EN 双仓实测）", async () => {
  const binDir = fs.mkdtempSync(path.join(tmpRoot, "m02-bins-"));
  const payloadStr = makeSampleQuotaJson("Gemini 旗舰池");
  const payloadBuf = Buffer.from(payloadStr + "\n", "utf8");
  // Find exact byte offset inside the 3-byte UTF-8 sequence of '旗'
  const cjkIdx = payloadBuf.indexOf(Buffer.from("旗", "utf8"));
  assert.ok(cjkIdx > 0);
  const splitOffset = cjkIdx + 1; // splits 3-byte UTF-8 char right in the middle!

  const measured = {};
  const targets = HAS_EN_REPO
    ? [
        ["CN", CN_ROOT, cnDaemonSrc],
        ["EN", EN_ROOT, enDaemonSrc],
      ]
    : [["CN", CN_ROOT, cnDaemonSrc]];

  for (const [label, root, dSrc] of targets) {
    // 1. Daemon
    const markerD = path.join(binDir, `m02-${label}-daemon.json`);
    const binD = makeFakeAgy(
      binDir,
      `agy-m02-${label}-d`,
      `
      import fs from 'node:fs';
      const full = Buffer.from(${JSON.stringify(payloadBuf.toString("base64"))}, 'base64');
      process.stdout.write(full.subarray(0, ${splitOffset}));
      setTimeout(() => process.stdout.write(full.subarray(${splitOffset})), 30);
      setTimeout(() => {
        fs.writeFileSync(${JSON.stringify(markerD)}, JSON.stringify({
          disableAutoUpdate: process.env.AGY_CLI_DISABLE_AUTO_UPDATE,
          noColor: process.env.NO_COLOR,
          path: process.env.PATH
        }));
        process.exit(0);
      }, 650);
      `,
      RUN_TAG
    );
    const dApi = createDaemonSubprocessSandbox(dSrc, { drainGraceMs: 1800 });
    const t0 = Date.now();
    const rd = await dApi.execOfficialAgyBinaryOnce({ cmd: binD, bare: false });
    const dElapsed = Date.now() - t0;
    assert.equal(rd.ok, true);
    assert.equal(rd.groups[0].displayName, "Gemini 旗舰池");
    assert.ok(!rd.groups[0].displayName.includes("\uFFFD"));
    assert.ok(dElapsed < 600, `${label} daemon early return took ${dElapsed}ms`);
    assert.equal(fs.existsSync(markerD), false, `${label} daemon must resolve before child exits`);
    await dApi.waitForDrainingOfficialAgyChild();
    const metaD = JSON.parse(fs.readFileSync(markerD, "utf8"));
    assert.equal(metaD.disableAutoUpdate, "true");
    assert.equal(metaD.noColor, "1");

    // 2. Sidecar
    const markerS = path.join(binDir, `m02-${label}-sidecar.json`);
    const binS = makeFakeAgy(
      binDir,
      `agy-m02-${label}-s`,
      `
      import fs from 'node:fs';
      const full = Buffer.from(${JSON.stringify(payloadBuf.toString("base64"))}, 'base64');
      process.stdout.write(full.subarray(0, ${splitOffset}));
      setTimeout(() => process.stdout.write(full.subarray(${splitOffset})), 30);
      setTimeout(() => {
        fs.writeFileSync(${JSON.stringify(markerS)}, JSON.stringify({
          disableAutoUpdate: process.env.AGY_CLI_DISABLE_AUTO_UPDATE,
          noColor: process.env.NO_COLOR
        }));
        process.exit(0);
      }, 650);
      `,
      RUN_TAG
    );
    const sc = await createSidecarModuleSandbox(root, binS, { drainGraceMs: 1800 });
    const t1 = Date.now();
    const rs = await sc.fetchOfficialQuota({ force: true });
    const sElapsed = Date.now() - t1;
    assert.equal(rs.ok, true);
    const scGroups = rs.quota?.groups || rs.groups;
    assert.ok(Array.isArray(scGroups) && scGroups.length > 0, `${label} sidecar missing groups`);
    const scName = scGroups[0].displayName || scGroups[0].name;
    assert.equal(scName, "Gemini 旗舰池");
    assert.ok(!scName.includes("\uFFFD"));
    assert.ok(sElapsed < 600, `${label} sidecar early return took ${sElapsed}ms`);
    assert.equal(fs.existsSync(markerS), false);
    // Wait for natural background exit
    const deadline = Date.now() + 2500;
    while (!fs.existsSync(markerS) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 40));
    const metaS = JSON.parse(fs.readFileSync(markerS, "utf8"));
    assert.equal(metaS.disableAutoUpdate, "true");
    assert.equal(metaS.noColor, "1");

    measured[label] = { daemonElapsedMs: dElapsed, sidecarElapsedMs: sElapsed, displayName: rd.groups[0].displayName, envOk: true };
  }

  return { verdict: "PASS", measured, evidence: "CN & EN daemon+sidecar early-resolved <600ms across mid-UTF8 split, natural exit, env verified" };
});

await runScenario("O-20", "真实子进程全边界（1字节UTF-8 / 无status / 空groups / exit1 / 前缀噪声 / >2MiB flood / timeout / 误判防御）", async () => {
  const binDir = fs.mkdtempSync(path.join(tmpRoot, "o20-bins-"));
  const dApi = createDaemonSubprocessSandbox(cnDaemonSrc, { drainGraceMs: 350, sigkillEscalateMs: 300, timeoutMs: 1100 });
  const measured = {};

  // a) print-and-linger 30s -> resolves <=300ms AFTER JSON is printed, then killed at drainGrace (~400ms)
  const lingerTag = `${RUN_TAG}_o20a`;
  const printedTsFile = path.join(binDir, "o20a-printed-ts.txt");
  const binLinger = makeFakeAgy(
    binDir,
    "o20a-linger",
    `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(printedTsFile)}, String(Date.now())); process.stdout.write(${JSON.stringify(makeSampleQuotaJson("Gemini Linger"))} + '\\n'); setTimeout(() => process.exit(0), 30000);`,
    lingerTag
  );
  const tA = Date.now();
  const rA = await dApi.execOfficialAgyBinaryOnce({ cmd: binLinger, bare: false });
  const resolveAtA = Date.now();
  const printedAtA = Number(fs.readFileSync(printedTsFile, "utf8"));
  measured.lingerTotalMs = resolveAtA - tA;
  measured.lingerPostPrintMs = Math.max(0, resolveAtA - printedAtA);
  assert.equal(rA.ok, true);
  assert.ok(measured.lingerPostPrintMs <= 300, `Expected <=300ms after JSON printed, got ${measured.lingerPostPrintMs}ms (total ${measured.lingerTotalMs}ms)`);
  await dApi.waitForDrainingOfficialAgyChild();
  assert.equal(listTaggedProcesses(lingerTag).length, 0, "Linger child must be terminated after drainGrace");

  // b) PATH prepend no duplicates
  const envMarker = path.join(binDir, "o20b-env.json");
  const binEnv = makeFakeAgy(
    binDir,
    "o20b-env",
    `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(envMarker)}, JSON.stringify({ path: process.env.PATH, au: process.env.AGY_CLI_DISABLE_AUTO_UPDATE, nc: process.env.NO_COLOR })); process.stdout.write(${JSON.stringify(makeSampleQuotaJson())} + '\\n');`,
    RUN_TAG
  );
  await dApi.execOfficialAgyBinaryOnce({ cmd: binEnv, bare: false });
  await dApi.waitForDrainingOfficialAgyChild();
  const envObj = JSON.parse(fs.readFileSync(envMarker, "utf8"));
  const origHbCount = String(process.env.PATH || "").split(":").filter((p) => p === "/opt/homebrew/bin").length;
  const pathParts = envObj.path.split(":");
  const newHbCount = pathParts.filter((p) => p === "/opt/homebrew/bin").length;
  measured.envAutoUpdate = envObj.au;
  measured.envNoColor = envObj.nc;
  measured.pathHasHomebrew = pathParts.includes("/opt/homebrew/bin");
  measured.pathNoDupAdded = newHbCount === (origHbCount > 0 ? origHbCount : 1);
  assert.equal(envObj.au, "true");
  assert.equal(envObj.nc, "1");
  assert.equal(measured.pathNoDupAdded, true, `PATH duplicated /opt/homebrew/bin: orig=${origHbCount}, new=${newHbCount}`);

  // c) 1-byte chunked UTF-8 CJK (yield per byte via setImmediate to force cross-byte TCP/pipe chunk boundaries)
  const utf8Json = makeSampleQuotaJson("中文旗舰模型池测试");
  const bin1Byte = makeFakeAgy(
    binDir,
    "o20c-1byte",
    `
    const b = Buffer.from(${JSON.stringify(utf8Json + "\n")}, 'utf8');
    let i = 0;
    function nextByte() {
      if (i >= b.length) return;
      process.stdout.write(b.subarray(i, i + 1), () => {
        i++;
        setImmediate(nextByte);
      });
    }
    nextByte();
    `,
    RUN_TAG
  );
  const rC = await dApi.execOfficialAgyBinaryOnce({ cmd: bin1Byte, bare: false });
  await dApi.waitForDrainingOfficialAgyChild();
  assert.equal(rC.ok, true, `O-20c 1-byte UTF-8 failed: ${JSON.stringify(rC)}`);
  assert.equal(rC.groups[0].displayName, "中文旗舰模型池测试");
  measured.oneByteUtf8Ok = !rC.groups[0].displayName.includes("\uFFFD");

  // d) JSON without status field + linger 350ms -> does NOT early return, resolves on close (D-13 behavior)
  const noStatus = JSON.stringify({ data: { groups: [{ name: "NoStatus", buckets: [{ id: "1", window: "5h", remaining_fraction: 0.5 }] }] } });
  const binNoStatus = makeFakeAgy(
    binDir,
    "o20d-nostatus",
    `process.stdout.write(${JSON.stringify(noStatus)} + '\\n'); setTimeout(() => process.exit(0), 350);`,
    RUN_TAG
  );
  const tD = Date.now();
  const rD = await dApi.execOfficialAgyBinaryOnce({ cmd: binNoStatus, bare: false });
  measured.noStatusWaitMs = Date.now() - tD;
  assert.equal(rD.ok, true);
  assert.ok(measured.noStatusWaitMs >= 300, `Expected close-path wait >=300ms (D-13), got ${measured.noStatusWaitMs}`);

  // e) status:SUCCESS with groups:[] -> waits exit & queryOfficialQuotaViaAgyCli does NOT count as success
  const binEmpty = makeFakeAgy(
    binDir,
    "o20e-empty",
    `process.stdout.write(JSON.stringify({ status: 'SUCCESS', data: { groups: [] } }) + '\\n'); setTimeout(() => process.exit(0), 200);`,
    RUN_TAG
  );
  const rE = await dApi.execOfficialAgyBinaryOnce({ cmd: binEmpty, bare: false });
  assert.equal(rE.ok, true);
  assert.equal(rE.groups.length, 0);
  const sbEmpty = createDaemonStateMachineSandbox(cnDaemonSrc, { cliHandler: async () => rE });
  await sbEmpty.api.queryOfficialQuotaViaAgyCli();
  assert.equal(sbEmpty.api.getLastSuccessMs(), 0, "Empty groups must NOT update lastOfficialQuotaSuccessMs");
  measured.emptyGroupsIgnoredByQuery = sbEmpty.api.getLastSuccessMs() === 0;

  // f) exit1-after-json -> early returns ok
  const binExit1 = makeFakeAgy(
    binDir,
    "o20f-exit1",
    `process.stdout.write(${JSON.stringify(makeSampleQuotaJson("Exit1"))} + '\\n'); setTimeout(() => process.exit(1), 150);`,
    RUN_TAG
  );
  const rF = await dApi.execOfficialAgyBinaryOnce({ cmd: binExit1, bare: false });
  await dApi.waitForDrainingOfficialAgyChild();
  assert.equal(rF.ok, true);
  measured.exit1AfterJsonEarlyOk = rF.ok;

  // g) prefix noise -> close path backscan parses ok
  const binNoise = makeFakeAgy(
    binDir,
    "o20g-noise",
    `process.stdout.write('Update available 1.2.3\\n' + ${JSON.stringify(makeSampleQuotaJson("Noisy"))} + '\\n');`,
    RUN_TAG
  );
  const rG = await dApi.execOfficialAgyBinaryOnce({ cmd: binNoise, bare: false });
  assert.equal(rG.ok, true);
  assert.equal(rG.groups[0].displayName, "Noisy");
  measured.prefixNoiseOk = true;

  // h) >2MiB flood -> maxBufferExceeded, killed, 0 leftover
  const floodTag = `${RUN_TAG}_o20h`;
  const binFlood = makeFakeAgy(
    binDir,
    "o20h-flood",
    `const chunk = 'x'.repeat(65536); for (let i = 0; i < 40; i++) process.stdout.write(chunk); setTimeout(() => process.exit(0), 5000);`,
    floodTag
  );
  const rH = await dApi.execOfficialAgyBinaryOnce({ cmd: binFlood, bare: false });
  assert.equal(rH.ok, false);
  assert.ok(/exceeded maxBuffer/i.test(rH.error || ""), `Expected exceeded maxBuffer error, got: ${rH.error}`);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(listTaggedProcesses(floodTag).length, 0);
  measured.floodHandled = true;

  // i) timeout -> cli_timeout around 800ms +- 300ms
  const binTo = makeFakeAgy(binDir, "o20i-timeout", `setTimeout(() => process.exit(0), 10000);`, RUN_TAG);
  const tI = Date.now();
  const rI = await dApi.execOfficialAgyBinaryOnce({ cmd: binTo, bare: false });
  measured.timeoutMs = Date.now() - tI;
  assert.equal(rI.ok, false);
  assert.equal(rI.errorCode, "cli_timeout");

  // j) not logged in vs valid JSON containing "unknown command"
  const binAuth = makeFakeAgy(binDir, "o20j-auth", `process.stderr.write('not logged in\\n'); process.exit(1);`, RUN_TAG);
  const rJ1 = await dApi.execOfficialAgyBinaryOnce({ cmd: binAuth, bare: false });
  assert.equal(rJ1.errorCode, "cli_not_logged_in");

  const binJsonUnknown = makeFakeAgy(
    binDir,
    "o20j-jsonmsg",
    `process.stdout.write(JSON.stringify({ status: 'ERROR', message: 'unknown command hint' }) + '\\n'); process.exit(1);`,
    RUN_TAG
  );
  const rJ2 = await dApi.execOfficialAgyBinaryOnce({ cmd: binJsonUnknown, bare: false });
  assert.notEqual(rJ2.errorCode, "cli_outdated", "Valid JSON message containing 'unknown command' must NOT be misclassified as cli_outdated");
  measured.jsonUnknownCommandCode = rJ2.errorCode;

  return { verdict: "PASS", measured, evidence: "All 10 real-subprocess edge cases (O-20a..j) passed with zero leftovers" };
});

// =============================================================================
// M-03 & O-21: Single-Instance Drain Guard, Ignore-SIGTERM & Grandchild Pipe (D-1!)
// =============================================================================
await runScenario("M-03", "单实例收尾互斥锁（正常序列化 + 僵死尾进程宽限期回收防死锁）", async () => {
  const binDir = fs.mkdtempSync(path.join(tmpRoot, "m03-bins-"));
  const dApi = createDaemonSubprocessSandbox(cnDaemonSrc, { drainGraceMs: 400, sigkillEscalateMs: 300, timeoutMs: 2000 });

  // M-03a: 1st returns at 50ms, lingers 450ms; 2nd invoked at 0ms gap -> spawn2 >= exit1
  const logA = path.join(binDir, "m03a.log");
  const binA = makeFakeAgy(
    binDir,
    "m03a",
    `
    import fs from 'node:fs';
    const spawnMs = Date.now();
    const id = process.env.RUN_ID || String(process.pid);
    setTimeout(() => process.stdout.write(${JSON.stringify(makeSampleQuotaJson("M03a"))} + '\\n'), 40);
    setTimeout(() => {
      fs.appendFileSync(${JSON.stringify(logA)}, JSON.stringify({ pid: process.pid, spawnMs, exitMs: Date.now() }) + '\\n');
      process.exit(0);
    }, 320);
    `,
    `${RUN_TAG}_m03a`
  );
  const r1 = await dApi.execOfficialAgyBinaryOnce({ cmd: binA, bare: false });
  assert.equal(r1.ok, true);
  const r2 = await dApi.execOfficialAgyBinaryOnce({ cmd: binA, bare: false });
  assert.equal(r2.ok, true);
  await dApi.waitForDrainingOfficialAgyChild();
  const entries = fs
    .readFileSync(logA, "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
  assert.equal(entries.length, 2);
  const serialized = entries[1].spawnMs >= entries[0].exitMs;
  assert.equal(serialized, true, `Expected spawn2 (${entries[1].spawnMs}) >= exit1 (${entries[0].exitMs})`);

  // M-03b: hung tail process 10s -> reclaimed after drainGrace -> 2nd succeeds
  const hungTag = `${RUN_TAG}_m03b`;
  const binHung = makeFakeAgy(
    binDir,
    "m03b-hung",
    `process.stdout.write(${JSON.stringify(makeSampleQuotaJson("M03b"))} + '\\n'); setTimeout(() => process.exit(0), 10000);`,
    hungTag
  );
  const binFast = makeFakeAgy(binDir, "m03b-fast", `process.stdout.write(${JSON.stringify(makeSampleQuotaJson("M03b-2"))} + '\\n');`, RUN_TAG);
  const r3 = await dApi.execOfficialAgyBinaryOnce({ cmd: binHung, bare: false });
  assert.equal(r3.ok, true);
  const tWait = Date.now();
  const r4 = await dApi.execOfficialAgyBinaryOnce({ cmd: binFast, bare: false });
  const waitMs = Date.now() - tWait;
  assert.equal(r4.ok, true);
  assert.equal(listTaggedProcesses(hungTag).length, 0);

  return {
    verdict: "PASS",
    measured: { gapMs: entries[1].spawnMs - entries[0].exitMs, hungReclaimWaitMs: waitMs, hungLeftovers: 0 },
    evidence: `M-03a strictly serialized (spawn2-exit1=+${entries[1].spawnMs - entries[0].exitMs}ms); M-03b reclaimed hung child in ${waitMs}ms`,
  };
});

await runScenario("O-21", "Drain Guard 对抗测试（并发≤1 / ignore-sigterm / grandchild-holds-pipe / sidecar 同步验证 D-1）", async () => {
  const binDir = fs.mkdtempSync(path.join(tmpRoot, "o21-bins-"));
  const dApi = createDaemonSubprocessSandbox(cnDaemonSrc, { drainGraceMs: 400, sigkillEscalateMs: 350, exitPipeFlushMs: 150, timeoutMs: 1200 });
  const measured = {};
  const failures = [];

  // a & b) ps 50ms sampling max concurrent <= 1 & quick exit <= 250ms
  const concTag = `${RUN_TAG}_o21a`;
  const binQuick = makeFakeAgy(
    binDir,
    "o21a-quick",
    `process.stdout.write(${JSON.stringify(makeSampleQuotaJson("O21a"))} + '\\n'); setTimeout(() => process.exit(0), 180);`,
    concTag
  );
  let maxConcurrent = 0;
  const sampler = setInterval(() => {
    const cnt = listTaggedProcesses(concTag).length;
    if (cnt > maxConcurrent) maxConcurrent = cnt;
  }, 40);
  const ra1 = await dApi.execOfficialAgyBinaryOnce({ cmd: binQuick, bare: false });
  const tSecond = Date.now();
  const ra2 = await dApi.execOfficialAgyBinaryOnce({ cmd: binQuick, bare: false });
  const secondWaitMs = Date.now() - tSecond;
  await dApi.waitForDrainingOfficialAgyChild();
  clearInterval(sampler);
  measured.maxConcurrentA = maxConcurrent;
  measured.quickWaitMs = secondWaitMs;
  if (!ra1.ok || !ra2.ok || maxConcurrent > 1) failures.push(`O-21a failed: maxConcurrent=${maxConcurrent}`);

  // c) ignore-sigterm + linger 600s -> MUST escalate to SIGKILL & resolve quickly with 0 leftovers!
  const ignTag = `${RUN_TAG}_o21c`;
  const binIgnoreSigterm = makeFakeAgy(
    binDir,
    "o21c-ignore-sigterm",
    `
    process.on('SIGTERM', () => {});
    process.stdout.write(${JSON.stringify(makeSampleQuotaJson("O21c-1"))} + '\\n');
    setTimeout(() => process.exit(0), 600000);
    `,
    ignTag
  );
  const binFast = makeFakeAgy(binDir, "o21-fast", `process.stdout.write(${JSON.stringify(makeSampleQuotaJson("O21-OK"))} + '\\n');`, RUN_TAG);
  const rc1 = await dApi.execOfficialAgyBinaryOnce({ cmd: binIgnoreSigterm, bare: false });
  assert.equal(rc1.ok, true);
  const tC = Date.now();
  const rc2 = await Promise.race([
    dApi.execOfficialAgyBinaryOnce({ cmd: binFast, bare: false }),
    new Promise((r) => setTimeout(() => r({ ok: false, errorCode: "TEST_WATCHDOG_DEADLOCK" }), 4000)),
  ]);
  const cElapsed = Date.now() - tC;
  await new Promise((r) => setTimeout(r, 100));
  const ignLeftovers = listTaggedProcesses(ignTag).length;
  measured.ignoreSigterm = { rc2Ok: rc2.ok, rc2Error: rc2.errorCode || null, elapsedMs: cElapsed, leftovers: ignLeftovers };
  if (!rc2.ok || ignLeftovers > 0) {
    failures.push(`O-21c daemon ignore-sigterm failed: ok=${rc2.ok}, err=${rc2.errorCode}, leftovers=${ignLeftovers}`);
    cleanupTaggedProcesses(ignTag);
  }

  // d) grandchild-holds-pipe (1: early return + detached grandchild; 2: non-early exit + detached grandchild; 3: non-detached grandchild!)
  const gcTag1 = `${RUN_TAG}_o21d_early`;
  const gcTag2 = `${RUN_TAG}_o21d_nonearly`;
  const gcTag3 = `${RUN_TAG}_o21d_attached_gc`;
  const makeGcScript = (tag, emitJson, detached) => `
    import { spawn } from 'node:child_process';
    const gc = spawn(${JSON.stringify(process.execPath)}, ['-e', 'setTimeout(() => {}, 600000)', '--', ${JSON.stringify("--tag=" + tag)}], {
      stdio: ['ignore', 'inherit', 'inherit'],
      detached: ${detached}
    });
    ${detached ? "gc.unref();" : ""}
    ${emitJson ? `process.stdout.write(${JSON.stringify(makeSampleQuotaJson("O21d"))} + '\\n');` : ""}
    process.exit(0);
  `;
  const binGc1 = makeFakeAgy(binDir, "o21d-gc1", makeGcScript(gcTag1, true, true), RUN_TAG);
  const binGc2 = makeFakeAgy(binDir, "o21d-gc2", makeGcScript(gcTag2, false, true), RUN_TAG);
  const binGc3 = makeFakeAgy(binDir, "o21d-gc3", makeGcScript(gcTag3, true, false), RUN_TAG);

  // d1: early return + detached grandchild -> 2nd call must NOT hang
  const rd1a = await dApi.execOfficialAgyBinaryOnce({ cmd: binGc1, bare: false });
  const tD1 = Date.now();
  const rd1b = await Promise.race([
    dApi.execOfficialAgyBinaryOnce({ cmd: binFast, bare: false }),
    new Promise((r) => setTimeout(() => r({ ok: false, errorCode: "TEST_WATCHDOG_DEADLOCK" }), 4000)),
  ]);
  const d1Elapsed = Date.now() - tD1;
  const gc1Leftovers = listTaggedProcesses(gcTag1).length;
  cleanupTaggedProcesses(gcTag1);

  // d2: non-early exit + detached grandchild holding pipe -> must NOT hang past exitPipeFlush
  const tD2 = Date.now();
  const rd2 = await Promise.race([
    dApi.execOfficialAgyBinaryOnce({ cmd: binGc2, bare: false }),
    new Promise((r) => setTimeout(() => r({ ok: false, errorCode: "TEST_WATCHDOG_DEADLOCK" }), 4000)),
  ]);
  const d2Elapsed = Date.now() - tD2;
  cleanupTaggedProcesses(gcTag2);

  // d3: non-detached grandchild holding pipe -> check whether 2nd call resolves AND whether grandchild is cleaned up
  const rd3a = await dApi.execOfficialAgyBinaryOnce({ cmd: binGc3, bare: false });
  const tD3 = Date.now();
  const rd3b = await Promise.race([
    dApi.execOfficialAgyBinaryOnce({ cmd: binFast, bare: false }),
    new Promise((r) => setTimeout(() => r({ ok: false, errorCode: "TEST_WATCHDOG_DEADLOCK" }), 4000)),
  ]);
  const d3Elapsed = Date.now() - tD3;
  const gc3Leftovers = listTaggedProcesses(gcTag3).length;
  cleanupTaggedProcesses(gcTag3);

  measured.grandchildEarly = { ok1: rd1a.ok, ok2: rd1b.ok, elapsedMs: d1Elapsed, detachedGcStillAliveBeforeTestCleanup: gc1Leftovers };
  measured.grandchildNonEarly = { errorCode: rd2.errorCode, elapsedMs: d2Elapsed };
  measured.grandchildNonDetached = { ok1: rd3a.ok, ok2: rd3b.ok, elapsedMs: d3Elapsed, attachedGcLeftovers: gc3Leftovers };
  if (!rd1b.ok || rd2.errorCode === "TEST_WATCHDOG_DEADLOCK" || !rd3b.ok) {
    failures.push(`O-21d deadlock detected: d1=${rd1b.errorCode}, d2=${rd2.errorCode}, d3=${rd3b.errorCode}`);
  }

  // e) Sidecar quota_cli.mjs: ignore-sigterm + grandchild-holds-pipe + getCachedQuotaStatus non-blocking
  const scIgnTag = `${RUN_TAG}_o21e_ign`;
  const binScIgn = makeFakeAgy(
    binDir,
    "o21e-ign",
    `process.on('SIGTERM', () => {}); process.stdout.write(${JSON.stringify(makeSampleQuotaJson("SC-Ign"))} + '\\n'); setTimeout(() => process.exit(0), 600000);`,
    scIgnTag
  );
  const scMod = await createSidecarModuleSandbox(CN_ROOT, binScIgn, { drainGraceMs: 350, sigkillEscalateMs: 300, exitPipeFlushMs: 150, timeoutMs: 1200, minForceMs: 0 });
  const rsc1 = await scMod.fetchOfficialQuota({ force: true });
  const cachedSync = scMod.getCachedQuotaStatus();
  const tSc2 = Date.now();
  const rsc2 = await Promise.race([
    scMod.fetchOfficialQuota({ force: true }),
    new Promise((r) => setTimeout(() => r({ ok: false, errorCode: "TEST_WATCHDOG_DEADLOCK" }), 4000)),
  ]);
  const sc2Elapsed = Date.now() - tSc2;
  // Wait for 2nd ignore-sigterm child to be killed by SIGKILL escalation
  await new Promise((r) => setTimeout(r, 900));
  const scIgnLeftovers = listTaggedProcesses(scIgnTag).length;
  if (scIgnLeftovers > 0) cleanupTaggedProcesses(scIgnTag);

  const scGcTag = `${RUN_TAG}_o21e_gc`;
  const binScGc = makeFakeAgy(binDir, "o21e-gc", makeGcScript(scGcTag, true, true), RUN_TAG);
  const scModGc = await createSidecarModuleSandbox(CN_ROOT, binScGc, { drainGraceMs: 350, sigkillEscalateMs: 300, exitPipeFlushMs: 150, timeoutMs: 1200, minForceMs: 0 });
  const rgc1 = await scModGc.fetchOfficialQuota({ force: true });
  const tScGc2 = Date.now();
  const rgc2 = await Promise.race([
    scModGc.fetchOfficialQuota({ force: true }),
    new Promise((r) => setTimeout(() => r({ ok: false, errorCode: "TEST_WATCHDOG_DEADLOCK" }), 4000)),
  ]);
  const scGc2Elapsed = Date.now() - tScGc2;
  cleanupTaggedProcesses(scGcTag);

  measured.sidecar = {
    ign1Ok: rsc1.ok,
    ign2Ok: rsc2.ok,
    ign2ElapsedMs: sc2Elapsed,
    ignLeftoversAfterKill: scIgnLeftovers,
    cachedSyncOk: Boolean(cachedSync?.hasData),
    gc1Ok: rgc1.ok,
    gc2Ok: rgc2.ok,
    gc2ElapsedMs: scGc2Elapsed,
  };
  if (!rsc2.ok || !rgc2.ok || scIgnLeftovers > 0) {
    failures.push(`O-21e sidecar failed: ign2=${rsc2.ok}, gc2=${rgc2.ok}, leftovers=${scIgnLeftovers}`);
  }

  return {
    verdict: failures.length === 0 ? "PASS" : "FAIL",
    measured,
    evidence:
      failures.length === 0
        ? `D-1 deadlock verified fixed across daemon & sidecar (ignore-sigterm resolved in ${cElapsed}ms/${sc2Elapsed}ms with 0 leftovers; grandchild pipe resolved in ${d1Elapsed}ms/${d2Elapsed}ms/${scGc2Elapsed}ms; note: non-detached child-spawned grandchild without process-group kill had ${gc3Leftovers} survivor before test cleanup)`
        : failures.join("; "),
  };
});

// =============================================================================
// O-23: 10,000-Step Randomized Long-Stability Fuzz (48h+ Virtual Clock)
// =============================================================================
await runScenario("O-23", "10,000 步随机长稳压测（48h 虚拟时钟 / 定时器与集合上限 / D-10 resetSecs 上限 / 冷却合规 / 零未处理拒绝）", async () => {
  // Seeded Mulberry32 PRNG for deterministic reproducibility
  let seed = 0x20261210;
  const rand = () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  let cliShouldFail = false;
  const reservoirTriggerTimes = [];
  const allCliTimes = [];

  const sb = createDaemonStateMachineSandbox(cnDaemonSrc, {
    cliHandler: async (rec) => {
      allCliTimes.push(rec.atMs);
      if (cliShouldFail) {
        return { ok: false, errorCode: "cli_timeout", error: "fuzz timeout" };
      }
      const nowSec = Math.floor(sb.clock.now() / 1000);
      return {
        ok: true,
        updatedAtSec: nowSec,
        groups: [
          {
            poolKey: "Gemini",
            displayName: "Gemini",
            buckets: [{ id: "5h", window: "5h", remainingFraction: 0.7, resetSec: nowSec + 18000 }],
          },
        ],
      };
    },
  });

  // Track reservoir trigger reasons
  const origEval = sb.api.evaluateQuotaSmartRefresh;
  const targetIds = ["t0", "t1", "t2", "t3"];
  for (const id of targetIds) sb.addPageTarget(id);
  const cascadeTotals = new Map();
  let maxLiveTimers = 0;
  let maxBaselines = 0;
  let maxKnownResetSecs = 0;
  let gateOffTimerViolations = 0;
  let staleKeyViolations = 0;

  for (let step = 0; step < 10000; step++) {
    const r = rand();
    const nowSec = Math.floor(sb.clock.now() / 1000);
    if (r < 0.35) {
      // Random cascade observation
      const cid = `fuzz-c-${Math.floor(rand() * 180)}`;
      const prev = cascadeTotals.get(cid) || { calls: 0, inTok: 0, cacheTok: 0, billedOut: 0 };
      const next = {
        calls: prev.calls + Math.floor(rand() * 3),
        inTok: prev.inTok + Math.floor(rand() * 4000),
        cacheTok: prev.cacheTok + Math.floor(rand() * 20000),
        billedOut: prev.billedOut + Math.floor(rand() * 3500),
      };
      cascadeTotals.set(cid, next);
      sb.api.recordQuotaReservoirObservation(cid, next, { isIncomplete: rand() < 0.1 });
    } else if (r < 0.5) {
      // Visibility toggle + random resetSecs
      const tid = targetIds[Math.floor(rand() * targetIds.length)];
      if (sb.attachedTargets.has(tid)) {
        sb.api.handleQuotaVisibilityReport(
          tid,
          JSON.stringify({
            visible: rand() < 0.7,
            cachedUpdatedAtSec: nowSec - Math.floor(rand() * 2400),
            resetSecs: [nowSec + 600 + step, nowSec + 1200 + step],
          })
        );
      }
    } else if (r < 0.6) {
      // Draining toggle
      const tid = targetIds[Math.floor(rand() * targetIds.length)];
      sb.api.setQuotaTargetDrainingState(tid, rand() < 0.3);
    } else if (r < 0.68) {
      // Manual query (success or fail)
      cliShouldFail = rand() < 0.2;
      await sb.api.queryOfficialQuotaViaAgyCli();
      cliShouldFail = false;
    } else if (r < 0.73) {
      // Toggle smart refresh OFF / ON
      const nextOn = rand() < 0.7;
      sb.api.broadcastQuotaSmartRefreshToTargets(nextOn);
      const stNow = sb.api.getState();
      if (!nextOn && (stNow.settleTimer !== null || stNow.resetTimer !== null || sb.clock.liveCount > (stNow.coldBootTimer ? 1 : 0))) {
        gateOffTimerViolations += 1;
      }
    } else if (r < 0.8) {
      // Target detach / re-attach
      const tid = targetIds[Math.floor(rand() * targetIds.length)];
      if (sb.attachedTargets.has(tid)) sb.attachedTargets.delete(tid);
      else sb.addPageTarget(tid);
      sb.api.pruneStaleQuotaTargetMaps();
      for (const k of sb.api.getVisibilityMap().keys()) {
        if (!sb.attachedTargets.has(k)) staleKeyViolations += 1;
      }
      for (const k of sb.api.getDrainingMap().keys()) {
        if (!sb.attachedTargets.has(k)) staleKeyViolations += 1;
      }
    } else {
      // Advance virtual clock (average ~18s per advance -> ~48h+ total over 2000 advances)
      cliShouldFail = rand() < 0.15;
      await sb.clock.advance(Math.floor(rand() * 175000));
      cliShouldFail = false;
    }

    if (sb.clock.liveCount > maxLiveTimers) maxLiveTimers = sb.clock.liveCount;
    if (sb.api.getBaselines().size > maxBaselines) maxBaselines = sb.api.getBaselines().size;
    if (sb.api.getState().knownResetSecs.size > maxKnownResetSecs) maxKnownResetSecs = sb.api.getState().knownResetSecs.size;
  }

  // Explicit D-10 attack: feed 10,000 distinct resetSecs via handleQuotaVisibilityReport
  const baseSec = Math.floor(sb.clock.now() / 1000) + 100000;
  for (let i = 0; i < 10000; i += 10) {
    sb.api.handleQuotaVisibilityReport(
      "t0",
      JSON.stringify({ visible: true, resetSecs: Array.from({ length: 10 }, (_, j) => baseSec + i + j) })
    );
  }
  const resetSecsSizeAfter10k = sb.api.getState().knownResetSecs.size;

  // Check reservoir trigger spacing (>=180s) & total CLI spacing (15s cooldown on successes)
  for (const h of sb.evalHistory) {
    if (h.triggered && h.resultReason === "reservoir") reservoirTriggerTimes.push(h.atMs);
  }
  let reservoirSpacingViolations = 0;
  for (let i = 1; i < reservoirTriggerTimes.length; i++) {
    if (reservoirTriggerTimes[i] - reservoirTriggerTimes[i - 1] < 180000) {
      reservoirSpacingViolations += 1;
    }
  }
  let successSpacingViolations = 0;
  const succTimes = sb.cliCalls.filter((c) => c.ok).map((c) => c.atMs);
  for (let i = 1; i < succTimes.length; i++) {
    if (succTimes[i] - succTimes[i - 1] < 15000) {
      successSpacingViolations += 1;
    }
  }

  const simulatedHours = Number(((sb.clock.now() - Date.UTC(2026, 11, 10, 12, 0, 0)) / 3600000).toFixed(1));
  const ok =
    maxLiveTimers <= 3 &&
    gateOffTimerViolations === 0 &&
    maxBaselines <= 128 &&
    staleKeyViolations === 0 &&
    maxKnownResetSecs <= 32 &&
    resetSecsSizeAfter10k <= 32 &&
    reservoirSpacingViolations === 0 &&
    successSpacingViolations === 0 &&
    unhandledRejections.length === 0;

  return {
    verdict: ok ? "PASS" : "FAIL",
    measured: {
      steps: 10000,
      simulatedHours,
      totalCliCalls: sb.cliCalls.length,
      reservoirTriggers: reservoirTriggerTimes.length,
      maxLiveTimers,
      gateOffTimerViolations,
      maxBaselines,
      staleKeyViolations,
      maxKnownResetSecs,
      resetSecsSizeAfter10k,
      reservoirSpacingViolations,
      successSpacingViolations,
      unhandledRejections: unhandledRejections.length,
    },
    evidence: ok
      ? `10,000 steps over ${simulatedHours}h virtual time: maxTimers=${maxLiveTimers}, maxBaselines=${maxBaselines}, resetSecsAfter10k=${resetSecsSizeAfter10k} (D-10 fixed), 0 violations, 0 unhandledRejections`
      : `Fuzz invariant violation(s): timers=${maxLiveTimers}, gateOff=${gateOffTimerViolations}, baselines=${maxBaselines}, stale=${staleKeyViolations}, resetSecs10k=${resetSecsSizeAfter10k}, resSpace=${reservoirSpacingViolations}, succSpace=${successSpacingViolations}, unhandled=${unhandledRejections.length}`,
  };
});

// =============================================================================
// M-13: Issue #91 Session-Scoped Decoupled Cold-Boot Hydration & 90s Cooldown
// =============================================================================
await runScenario("M-13", "Issue #91 会话级冷启动解耦：智能刷新关首拉、多开窗口免刷、常驻 Daemon 客户端退出/Dock 5s 空窗重置与 90s 冷却", async () => {
  const sb = createDaemonStateMachineSandbox(cnDaemonSrc, {
    activeConfig: { enabled: true, modules: { quotaBar: true }, quotaBarSmartRefresh: false },
  });

  // 1) Session 1 cold boot with smartRefresh=false & 20m stale cache -> hydrates once at +2.5s
  sb.addPageTarget("w1");
  const s1Sec = Math.floor(sb.clock.now() / 1000);
  sb.api.handleQuotaVisibilityReport("w1", JSON.stringify({ visible: true, cachedUpdatedAtSec: s1Sec - 1200 }));
  await sb.clock.advance(3000);
  assert.equal(sb.cliCalls.length, 1, "Session 1 must hydrate once even with smartRefresh=false");

  // 2) 10 minutes later (cache > 90s old), open 2nd project window w2 while w1 stays open -> 0 extra CLI spawns
  await sb.clock.advance(10 * 60 * 1000);
  sb.addPageTarget("w2");
  const s1bSec = Math.floor(sb.clock.now() / 1000);
  sb.api.handleQuotaVisibilityReport("w2", JSON.stringify({ visible: true, cachedUpdatedAtSec: s1bSec - 600 }));
  await sb.clock.advance(5000);
  assert.equal(sb.cliCalls.length, 1, "Opening 2nd workspace window in same client session must NOT spawn agy CLI");

  // 3) Client quits completely (all targets detached + reachableChannelCount=0) -> immediate session reset; reopen 5m later -> hydrates once
  sb.attachedTargets.clear();
  const resetOnQuit = sb.api.observeQuotaClientSessionLifecycle({ reachableChannelCount: 0, attachingCount: 0 }, sb.clock.now());
  assert.equal(resetOnQuit, true, "Full client quit must immediately reset cold-boot session state");
  assert.equal(sb.api.getState().coldBootEvaluated, false);

  await sb.clock.advance(5 * 60 * 1000);
  sb.addPageTarget("w3");
  sb.api.handleQuotaVisibilityReport("w3", JSON.stringify({ visible: true, cachedUpdatedAtSec: s1bSec - 600 }));
  await sb.clock.advance(3000);
  assert.equal(sb.cliCalls.length, 2, "Reopening client >90s after previous fetch must hydrate fresh quota");

  // 4) Rapid restart 45s later (< 90s short cooldown, e.g. tweaking mcp.json) -> resets session, but skips CLI spawn due to 90s cooldown
  const afterS2Sec = Math.floor(sb.clock.now() / 1000);
  sb.attachedTargets.clear();
  sb.api.observeQuotaClientSessionLifecycle({ reachableChannelCount: 0, attachingCount: 0 }, sb.clock.now());
  await sb.clock.advance(45 * 1000);
  sb.addPageTarget("w4");
  sb.api.handleQuotaVisibilityReport("w4", JSON.stringify({ visible: true, cachedUpdatedAtSec: afterS2Sec }));
  await sb.clock.advance(3000);
  assert.equal(sb.cliCalls.length, 2, "Rapid client restart within 90s cooldown must skip redundant CLI spawn");
  assert.equal(sb.api.getState().coldBootEvaluated, true);

  // 5) macOS Dock 0-window idle: reachableChannelCount=1 with 0 pages -> 4999ms does NOT reset (protects transient reload), >=5000ms DOES reset
  await sb.clock.advance(120 * 1000);
  sb.attachedTargets.clear();
  const tEmpty0 = sb.clock.now();
  assert.equal(sb.api.observeQuotaClientSessionLifecycle({ reachableChannelCount: 1, attachingCount: 0 }, tEmpty0), false);
  await sb.clock.advance(4999);
  assert.equal(sb.api.observeQuotaClientSessionLifecycle({ reachableChannelCount: 1, attachingCount: 0 }, sb.clock.now()), false);
  assert.equal(sb.api.getState().coldBootEvaluated, true, "4999ms empty window gap must not reset session");
  await sb.clock.advance(1);
  assert.equal(sb.api.observeQuotaClientSessionLifecycle({ reachableChannelCount: 1, attachingCount: 0 }, sb.clock.now()), true);
  assert.equal(sb.api.getState().coldBootEvaluated, false, "5000ms empty Dock state must reset session");

  sb.addPageTarget("w5");
  sb.api.handleQuotaVisibilityReport("w5", JSON.stringify({ visible: true, cachedUpdatedAtSec: afterS2Sec }));
  await sb.clock.advance(3000);
  assert.equal(sb.cliCalls.length, 3, "Opening new window from macOS Dock after >=5s empty & >=90s stale must hydrate");

  // 6) M2 defense: transient 450ms HTTP /json/list miss (reachableChannelCount=0) while BrowserWS stays connected (liveBrowserWatcherCount=1) -> must NOT instant-reset
  await sb.clock.advance(120 * 1000);
  sb.attachedTargets.clear();
  const m2TransientReset = sb.api.observeQuotaClientSessionLifecycle(
    { reachableChannelCount: 0, attachingCount: 0, liveBrowserWatcherCount: 1, eventDiscoveryEnabled: true },
    sb.clock.now()
  );
  assert.equal(m2TransientReset, false, "M2: transient HTTP timeout while BrowserWS is open must not instant-reset session");
  assert.equal(sb.api.getState().coldBootEvaluated, true);
  await sb.clock.advance(2500);
  sb.addPageTarget("w5-reattached");
  sb.api.handleQuotaVisibilityReport("w5-reattached", JSON.stringify({ visible: true, cachedUpdatedAtSec: afterS2Sec }));
  await sb.clock.advance(3000);
  assert.equal(sb.cliCalls.length, 3, "M2: recovering on next 2.5s tick must NOT spawn extra agy CLI");

  // 7) M3 defense: cdpEventDiscovery=false (eventDiscoveryEnabled=false) -> 0ms & 4999ms must NOT instant-reset (protects Reload Window), >=5000ms resets
  await sb.clock.advance(120 * 1000);
  sb.attachedTargets.clear();
  assert.equal(
    sb.api.observeQuotaClientSessionLifecycle(
      { reachableChannelCount: 0, attachingCount: 0, liveBrowserWatcherCount: 0, eventDiscoveryEnabled: false },
      sb.clock.now()
    ),
    false,
    "M3: cdpEventDiscovery=false must use 5s debounce rather than instant reset"
  );
  await sb.clock.advance(4999);
  assert.equal(
    sb.api.observeQuotaClientSessionLifecycle(
      { reachableChannelCount: 0, attachingCount: 0, liveBrowserWatcherCount: 0, eventDiscoveryEnabled: false },
      sb.clock.now()
    ),
    false
  );
  await sb.clock.advance(1);
  assert.equal(
    sb.api.observeQuotaClientSessionLifecycle(
      { reachableChannelCount: 0, attachingCount: 0, liveBrowserWatcherCount: 0, eventDiscoveryEnabled: false },
      sb.clock.now()
    ),
    true,
    "M3: cdpEventDiscovery=false resets cleanly after 5000ms empty"
  );

  // 8) M6 self-healing frontend visibility hook (__ag_report_quota_visibility_fn)
  const feHook = createFrontendRuntimeSandbox(CN_ROOT, { quotaBar: true, quotaBarSmartRefresh: false });
  assert.equal(typeof feHook.window.__ag_report_quota_visibility_fn, "function");
  const hookReportsBefore = feHook.visReportCalls.length;
  assert.equal(feHook.window.__ag_report_quota_visibility_fn(), true);
  assert.equal(feHook.visReportCalls.length, hookReportsBefore + 1);
  feHook.window.__ag_teardown_quota_bar_fn({ takeoverProtocol: "chuanban-quota-v2" });
  assert.equal(feHook.window.__ag_report_quota_visibility_fn, undefined);

  return {
    verdict: "PASS",
    measured: { totalCliCallsAcrossLifecycles: sb.cliCalls.length, m2Protected: true, m3Debounced: true, m6HookVerified: true },
    evidence: "Decoupled startup hydration, multi-window 0-spawn, full quit reset, <90s rapid-restart skip, macOS 5s Dock reset & M2/M3/M6 defenses all verified",
  };
});

// =============================================================================
// Final Cleanup & Report Output
// =============================================================================
clearInterval(suiteKeepAlive);
const lingeringTagged = cleanupTaggedProcesses(RUN_TAG);
try {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
} catch {}

// Sort results cleanly: M-01..M-12 then O-01..O-25
const sortKey = (id) => {
  const m = id.match(/^([MO])-(\d+)$/);
  return m ? (m[1] === "M" ? 0 : 100) + Number(m[2]) : 999;
};
results.sort((a, b) => sortKey(a.id) - sortKey(b.id));

const mResults = results.filter((r) => r.id.startsWith("M-"));
const oResults = results.filter((r) => r.id.startsWith("O-"));
const passCount = results.filter((r) => r.verdict === "PASS").length;
const failCount = results.filter((r) => r.verdict === "FAIL").length;
const totalDurationMs = Date.now() - suiteStartMs;

const summary = {
  total: results.length,
  pass: passCount,
  fail: failCount,
  mainPlan: { total: mResults.length, pass: mResults.filter((r) => r.verdict === "PASS").length, fail: mResults.filter((r) => r.verdict === "FAIL").length },
  opusPlan: { total: oResults.length, pass: oResults.filter((r) => r.verdict === "PASS").length, fail: oResults.filter((r) => r.verdict === "FAIL").length },
  totalDurationMs,
  lingeringTaggedProcessesCleaned: lingeringTagged,
  unhandledRejections: unhandledRejections.length,
  results,
};

if (jsonReportPath) {
  fs.mkdirSync(path.dirname(jsonReportPath), { recursive: true });
  fs.writeFileSync(jsonReportPath, JSON.stringify(summary, null, 2) + "\n", "utf8");
}

for (const r of results) {
  const icon = r.verdict === "PASS" ? "PASS" : "FAIL";
  console.log(`[${icon}] ${r.id.padEnd(4)} (${String(r.durationMs).padStart(4)}ms) ${r.title}`);
  if (r.verdict === "FAIL") {
    console.log(`       -> ${r.evidence}`);
  }
}
console.log(
  `\nSummary: ${passCount}/${results.length} PASS, ${failCount} FAIL | Main: ${summary.mainPlan.pass}/${summary.mainPlan.total} | Opus: ${summary.opusPlan.pass}/${summary.opusPlan.total} | Duration: ${(totalDurationMs / 1000).toFixed(2)}s | Leftover procs cleaned: ${lingeringTagged}`
);

process.exit(failCount === 0 ? 0 : 1);
