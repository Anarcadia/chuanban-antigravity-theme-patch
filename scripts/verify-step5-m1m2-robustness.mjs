#!/usr/bin/env node
/**
 * Step 5 Verification Suite: M1/M2 Auto-Takeover & Level-Triggered Robustness
 *
 * Verifies that all 5 failure modes that previously caused "one-strike permanent
 * blacklisting" (forcing users to seek AI `relaunch` assistance) are eliminated
 * while strictly preserving active-conversation & in-agent safety guards.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const daemonSrc = fs.readFileSync(path.join(ROOT, 'core', 'daemon.mjs'), 'utf8');
const installSrc = fs.readFileSync(path.join(ROOT, 'install.mjs'), 'utf8');

function extractSlice(src, startMarker, endMarker) {
  const s = src.indexOf(startMarker);
  assert.ok(s !== -1, `Missing start marker: ${startMarker}`);
  const e = src.indexOf(endMarker, s);
  assert.ok(e !== -1, `Missing end marker: ${endMarker}`);
  return src.slice(s, e);
}

// 1. Extract & unit-test daemon.mjs M2 guard + WAL + dynamic window state machine in an isolated VM
const guardSlice = extractSlice(
  daemonSrc,
  'const CDP_RELAUNCH_GUARD_FILE =',
  'function parsePosixEtimeSeconds'
);
const walSlice = extractSlice(
  daemonSrc,
  'function hasSustainedConversationWalActivity(',
  'const WIN32_LNK_SIG_FILE ='
);

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-m1m2-verify-'));
const convDir = path.join(tmpRoot, 'conversations');
fs.mkdirSync(convDir, { recursive: true });

let fakeProcessUptime = 120;
let fakeOsUptime = 3600;

const sandbox = {
  path,
  fs,
  os: {
    ...os,
    tmpdir: () => tmpRoot,
    uptime: () => fakeOsUptime
  },
  process: {
    platform: process.platform,
    uptime: () => fakeProcessUptime
  },
  Date,
  Map,
  Set,
  Math,
  Number,
  String,
  Boolean,
  Array,
  JSON,
  RUN_ONCE: false,
  wslDirsCache: new Map(),
  readJsonSafe(p, fallback) {
    try {
      return JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch {
      return fallback;
    }
  }
};

vm.createContext(sandbox);
vm.runInContext(
  `${guardSlice}\n${walSlice}\nglobalThis.__exports = { evaluateCdpRelaunchGuard, markChannelRelaunchCdpConfirmed, normalizeChannelGuardState, hasSustainedConversationWalActivity, computeColdStartTakeoverWindowSec, walSnapshotByFile, CDP_RELAUNCH_GUARD_FILE };`,
  sandbox
);
const api = sandbox.__exports;

try {
  // Test A: 5 healthy confirmed user restarts within 5 minutes MUST ALL BE ALLOWED (no false 3x burst-limit)
  {
    const now = Date.now();
    const guard = {
      byChannel: {
        stable: {
          lastRelaunchAtMs: now - 6000,
          cdpConfirmedAtMs: now - 3500,
          unconfirmedStreak: 0,
          recentRelaunchTimestamps: [now - 240000, now - 180000, now - 120000, now - 60000, now - 6000]
        }
      }
    };
    const res = api.evaluateCdpRelaunchGuard(guard, 'stable', 42424, now, 30000);
    assert.equal(res.action, 'allow', `5th healthy confirmed restart should be allowed, got ${JSON.stringify(res)}`);
  }

  // Test B: 3 consecutive UNCONFIRMED failed relaunches MUST trip circuit breaker to prevent infinite crash loops
  {
    const now = Date.now();
    const guard = {
      byChannel: {
        stable: {
          lastRelaunchAtMs: now - 25000,
          cdpConfirmedAtMs: 0,
          unconfirmedStreak: 3,
          recentRelaunchTimestamps: [now - 90000, now - 55000, now - 25000]
        }
      }
    };
    const res = api.evaluateCdpRelaunchGuard(guard, 'stable', 42425, now, 30000);
    assert.equal(res.action, 'exempt');
    assert.equal(res.reason, 'unconfirmed-streak-limit');
  }

  // Test C: Unconfirmed relaunch 10s ago (10s remaining cooldown) inside 35s window MUST DEFER, NEVER permanently exempt!
  {
    const now = Date.now();
    const guard = {
      byChannel: {
        stable: {
          lastRelaunchAtMs: now - 10000,
          cdpConfirmedAtMs: 0,
          unconfirmedStreak: 1,
          recentRelaunchTimestamps: [now - 10000]
        }
      }
    };
    const res = api.evaluateCdpRelaunchGuard(guard, 'stable', 42426, now, 28000);
    assert.equal(res.action, 'defer', `Cooldown inside 35s window must defer instead of permanently blacklisting: ${JSON.stringify(res)}`);
  }

  // Test D: markChannelRelaunchCdpConfirmed resets unconfirmedStreak to 0 on disk
  {
    const now = Date.now();
    fs.writeFileSync(
      api.CDP_RELAUNCH_GUARD_FILE,
      JSON.stringify({
        lastRelaunchAtMs: now - 2000,
        lastChannel: 'stable',
        byChannel: {
          stable: {
            lastRelaunchAtMs: now - 2000,
            cdpConfirmedAtMs: 0,
            unconfirmedStreak: 2,
            recentRelaunchTimestamps: [now - 30000, now - 2000]
          }
        }
      }),
      'utf8'
    );
    api.markChannelRelaunchCdpConfirmed('stable');
    const saved = JSON.parse(fs.readFileSync(api.CDP_RELAUNCH_GUARD_FILE, 'utf8'));
    assert.equal(saved.byChannel.stable.unconfirmedStreak, 0);
    assert.ok(saved.byChannel.stable.cdpConfirmedAtMs > saved.byChannel.stable.lastRelaunchAtMs);
  }

  // Test E: Cold-boot .db-wal single restoration touch (< 4.5s after procBirthMs) MUST NOT block cold-start takeover,
  // while multi-tick streaming growth MUST trigger temporary deferral!
  {
    const ep = { channel: 'stable', conversationsDir: convDir, portFile: path.join(tmpRoot, 'DevToolsActivePort') };
    const walFile = path.join(convDir, 'restore-session.db-wal');
    const procBirthMs = Date.now() - 2200; // client started 2.2s ago
    fs.writeFileSync(walFile, Buffer.alloc(8192, 1));
    const singleTouchTime = new Date(procBirthMs + 1500);
    fs.utimesSync(walFile, singleTouchTime, singleTouchTime);

    // Tick 1: single cold-boot session-restore touch -> false (safe to take over!)
    assert.equal(
      api.hasSustainedConversationWalActivity(ep, 12, procBirthMs),
      false,
      'Single cold-boot WAL touch within 4.5s of process start must not block takeover'
    );

    // Tick 2: genuine streaming grows the WAL file -> true (defer while streaming!)
    fs.writeFileSync(walFile, Buffer.alloc(16384, 2));
    const streamTime = new Date(Date.now());
    fs.utimesSync(walFile, streamTime, streamTime);
    assert.equal(
      api.hasSustainedConversationWalActivity(ep, 12, procBirthMs),
      true,
      'Growing WAL across ticks must be recognized as active streaming'
    );

    // Tick 3: 13s after streaming finishes -> false (takeover resumes!)
    const idlePast = new Date(Date.now() - 13500);
    fs.utimesSync(walFile, idlePast, idlePast);
    assert.equal(
      api.hasSustainedConversationWalActivity(ep, 12, procBirthMs),
      false,
      'Once WAL has been idle >12s, takeover must unblock'
    );

    // Tick 4 (F-W622-2 regression): Subsequent restart of Antigravity touches the SAME .db-wal once during cold-boot (<4.5s).
    // Prior snapshot from previous process (seenAtMs < newProcBirthMs) MUST reset growthCount to 0 instead of falsely deferring!
    const oldSnap = api.walSnapshotByFile.get(walFile);
    assert.ok(oldSnap, 'Expected prior WAL snapshot from previous process');
    api.walSnapshotByFile.set(walFile, { ...oldSnap, seenAtMs: Date.now() - 8000, growthCount: 2 });
    const nextProcBirthMs = Date.now() - 2000;
    fs.writeFileSync(walFile, Buffer.alloc(17408, 3));
    const nextColdTouch = new Date(nextProcBirthMs + 1200);
    fs.utimesSync(walFile, nextColdTouch, nextColdTouch);
    assert.equal(
      api.hasSustainedConversationWalActivity(ep, 12, nextProcBirthMs),
      false,
      'Single cold-boot WAL touch on a subsequent process restart must reset stale prior-process growthCount'
    );

    // Tick 5: Sustained streaming within the SAME subsequent process MUST still defer!
    fs.writeFileSync(walFile, Buffer.alloc(24576, 4));
    const nextStreamTime = new Date(Date.now());
    fs.utimesSync(walFile, nextStreamTime, nextStreamTime);
    assert.equal(
      api.hasSustainedConversationWalActivity(ep, 12, nextProcBirthMs),
      true,
      'Multi-tick growth within the same restarted process must still be detected as active streaming'
    );
  }

  // Test F: Dynamic takeover windows cover normal (35s), daemon resurrection (65s), update (90s), and OS boot (120s)
  {
    const ep = { channel: 'stable', conversationsDir: convDir, portFile: path.join(tmpRoot, 'DevToolsActivePort') };
    // Age out previous test WAL to > 60s ago
    const oldTime = new Date(Date.now() - 60000);
    fs.utimesSync(path.join(convDir, 'restore-session.db-wal'), oldTime, oldTime);

    fakeOsUptime = 3600;
    fakeProcessUptime = 120;
    assert.deepEqual(
      { ...api.computeColdStartTakeoverWindowSec({ hasUpdatedFlag: false, exePath: '' }, ep) },
      { maxWindowSec: 35, windowMode: 'normal-cold-start' }
    );

    fakeProcessUptime = 5;
    assert.deepEqual(
      { ...api.computeColdStartTakeoverWindowSec({ hasUpdatedFlag: false, exePath: '' }, ep) },
      { maxWindowSec: 65, windowMode: 'daemon-resurrection-catchup' }
    );

    fakeOsUptime = 90;
    assert.deepEqual(
      { ...api.computeColdStartTakeoverWindowSec({ hasUpdatedFlag: false, exePath: '' }, ep) },
      { maxWindowSec: 120, windowMode: 'early-os-boot' }
    );

    assert.deepEqual(
      { ...api.computeColdStartTakeoverWindowSec({ hasUpdatedFlag: true, exePath: '' }, ep) },
      { maxWindowSec: 90, windowMode: 'post-client-update' }
    );
  }

  // Test G: Structural invariants in daemon.mjs & install.mjs
  {
    // 1) WAL activity in daemon.mjs must DEFER (never exemptedHostPidByChannel.set inside WAL block)
    const m2Block = extractSlice(
      daemonSrc,
      'function maybeAutoRelaunchColdStartWithoutCdp(',
      'function trimPosixDaemonLogsIfNeeded('
    );
    const walIfSlice = extractSlice(
      m2Block,
      'if (hasSustainedConversationWalActivity(',
      'const guard = readJsonSafe('
    );
    assert.ok(
      !walIfSlice.includes('exemptedHostPidByChannel.set') && !walIfSlice.includes('ignoredUnflaggedHostPids.add'),
      'WAL activity handler must NEVER permanently blacklist host PID'
    );

    // 2) Dual-channel independent M2 invocation
    assert.ok(
      daemonSrc.includes('hasUnreachedConfiguredChannel'),
      'sync() must invoke M2 per unreached channel even if another channel is already connected'
    );

    // 3) Windows M1 covers Explorer right-click registry verbs + Startup .lnk + PT1M keep-alive + install auto-takeover + PowerShell $script: scope & protocol handler
    assert.ok(installSrc.includes('<Interval>PT1M</Interval>'), 'Windows Scheduled Task must use PT1M keep-alive');
    assert.ok(installSrc.includes('Directory\\\\Background\\\\shell'), 'install.mjs must patch Windows Explorer Background shell verbs');
    assert.ok(installSrc.includes('$script:regPatched += $hkcuCmd') && installSrc.includes('$script:regAlready += $srcCmdPath'), 'install.mjs Patch-AgShellVerb must write to $script:regPatched/$script:regAlready');
    assert.ok(installSrc.includes('antigravity\\\\shell\\\\open'), 'install.mjs must patch antigravity:// URL protocol shell open command');
    assert.ok(daemonSrc.includes('Directory\\\\Background\\\\shell'), 'daemon.mjs must self-heal Windows Explorer Background shell verbs after client updates');
    assert.ok(daemonSrc.includes('antigravity\\\\shell\\\\open'), 'daemon.mjs must self-heal antigravity:// URL protocol shell open command');
    assert.ok(installSrc.includes('detectAntigravityHostSessionContext'), 'install.mjs must guard auto-takeover with host session ancestry detection');
    assert.ok(installSrc.includes('executeClientRelaunchCore'), 'install.mjs must auto-relaunch idle unflagged client during external terminal install');

    const runtimeSrc = fs.readFileSync(path.join(ROOT, 'core', 'runtime.js'), 'utf8');
    assert.ok(runtimeSrc.includes('isStaleLegacyRootTabId'), 'runtime.js must bypass and auto-close legacy v6.2.0 __/ sidecar tabs (O-W622-3)');

    const enRoot = path.resolve(ROOT, '..', 'chuanban-antigravity-theme');
    if (fs.existsSync(path.join(enRoot, 'core', 'daemon.mjs'))) {
      const enDaemon = fs.readFileSync(path.join(enRoot, 'core', 'daemon.mjs'), 'utf8');
      const enInstall = fs.readFileSync(path.join(enRoot, 'install.mjs'), 'utf8');
      const enRuntime = fs.readFileSync(path.join(enRoot, 'core', 'runtime.js'), 'utf8');
      assert.ok(enDaemon.includes('hasSustainedConversationWalActivity') && enDaemon.includes('hasUnreachedConfiguredChannel') && enDaemon.includes('prev.seenAtMs < procBirthMs'), 'EN daemon.mjs must match M2 robustness state machine');
      assert.ok(enInstall.includes('<Interval>PT1M</Interval>') && enInstall.includes('executeClientRelaunchCore') && enInstall.includes('$script:regPatched += $hkcuCmd') && enInstall.includes('antigravity\\\\shell\\\\open'), 'EN install.mjs must match M1/auto-takeover upgrades');
      assert.ok(enRuntime.includes('isStaleLegacyRootTabId'), 'EN runtime.js must include O-W622-3 legacy __/ sidecar tab guard');
    }
  }

  console.log('PASS verify-step5-m1m2-robustness: all 7 M1/M2 level-triggered recovery & safety checks passed.');
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}
