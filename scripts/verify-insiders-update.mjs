#!/usr/bin/env node
/**
 * verify-insiders-update.mjs
 *
 * Verifies restrained Antigravity Insiders host-version compatibility in both
 * `core/daemon.mjs` and `install.mjs`, plus real CLI `--check` behavior via a
 * loopback manifest server against an isolated sandbox target directory.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

function extractSnippet(src, startMarker, endMarker) {
  const start = src.indexOf(startMarker);
  assert.ok(start >= 0, `Missing start marker: ${startMarker}`);
  const end = src.indexOf(endMarker, start);
  assert.ok(end > start, `Missing end marker: ${endMarker}`);
  return src.slice(start, end);
}

function loadCompatHelpersFromDaemon() {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'core', 'daemon.mjs'), 'utf8');
  const semverBlock = extractSnippet(src, 'function extractUpdateSemverTuple(', 'function getAttachedHostChannels(');
  const ctx = vm.createContext({});
  vm.runInContext(
    `${semverBlock}\nthis.api = { isHostAppVersionCompatible, evaluateHostAppCompatibility, formatHostIncompatibleError, DEFAULT_MIN_INSIDERS_BUILD };`,
    ctx
  );
  return ctx.api;
}

function loadCompatHelpersFromInstaller() {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'install.mjs'), 'utf8');
  const semverTupleBlock = extractSnippet(src, 'function extractBaseSemverTuple(', 'function isUpdateAvailableVersion(');
  const compatBlock = extractSnippet(src, 'function semverSatisfiesMin(', 'function resolveEffectiveUpdateChannel(');
  const ctx = vm.createContext({});
  vm.runInContext(
    `${semverTupleBlock}\n${compatBlock}\nthis.api = { isHostAppVersionCompatible, evaluateHostAppCompatibility, formatHostIncompatibleError, DEFAULT_MIN_INSIDERS_BUILD };`,
    ctx
  );
  return ctx.api;
}

function runMatrix(label, api) {
  const minAg = '2.34.0';

  // 1. Stable boundaries
  assert.equal(api.isHostAppVersionCompatible('2.34.0', minAg), true);
  assert.equal(api.isHostAppVersionCompatible('2.37.0', minAg), true);
  assert.equal(api.isHostAppVersionCompatible('2.37.0.0', minAg), true);
  assert.equal(api.isHostAppVersionCompatible('2.33.9', minAg), false);
  assert.equal(api.isHostAppVersionCompatible('1.19.3', minAg), false);

  // 2. Insiders 14-digit timestamp builds (macOS / Windows / Linux)
  assert.equal(api.isHostAppVersionCompatible('1.0.20261101000000', minAg), true);
  assert.equal(api.isHostAppVersionCompatible('1.0.20261201014431', minAg), true);
  assert.equal(api.isHostAppVersionCompatible('1.0.20261203010653', minAg), true);
  assert.equal(api.isHostAppVersionCompatible('1.0.20261203010653.0', minAg), true);
  assert.equal(api.isHostAppVersionCompatible('1.0.20261203010653-insiders', minAg), true);
  assert.equal(api.isHostAppVersionCompatible('1.0.20261031235959', minAg), false);

  // 3. Optional manifest minInsidersBuild override
  assert.equal(api.isHostAppVersionCompatible('1.0.20261201014431', minAg, '20261203010653'), false);
  assert.equal(api.isHostAppVersionCompatible('1.0.20261203010653', minAg, '20261203010653'), true);
  assert.equal(api.isHostAppVersionCompatible('1.0.20261203010654', minAg, '20261203010653'), true);

  // 4. Future-proofing: if Insiders ever adopts 2.x semver, do not reject it
  assert.equal(api.isHostAppVersionCompatible('2.38.0', minAg, '20261203010653'), true);
  assert.equal(api.isHostAppVersionCompatible('2.38.0-insiders', minAg, '20261203010653'), true);

  // 5. Fail-open when app is in a custom non-standard path (version unknown)
  assert.equal(api.isHostAppVersionCompatible(null, minAg, '20261203010653'), true);
  assert.equal(
    api.evaluateHostAppCompatibility({
      channel: 'insiders',
      channelVersions: { stable: '2.37.0', insiders: null },
      minAntigravityVersion: minAg,
      minInsidersBuild: '20261203010653'
    }).compatible,
    true
  );

  // 5b. Unrecognized non-semver Insiders build format fails open instead of comparing against Stable semver floor
  assert.equal(api.isHostAppVersionCompatible('1.0.custom-nightly', minAg, '20261203010653', 'insiders'), true);

  // 6. Co-installed auto mode when idle (no running process): shared core/ blocks if ANY installed channel is incompatible
  const staleInsidersHosts = { stable: '2.37.0', insiders: '1.0.20261001000000' };
  const autoIdle = api.evaluateHostAppCompatibility({
    channel: 'auto',
    channelVersions: staleInsidersHosts,
    activeChannels: [],
    minAntigravityVersion: minAg
  });
  assert.equal(autoIdle.compatible, false);
  assert.equal(autoIdle.channel, 'insiders');
  assert.equal(autoIdle.version, '1.0.20261001000000');

  // 6b. Co-installed auto mode when ONLY healthy Stable is running: stale idle Insiders must NOT block it
  const autoOnlyHealthyRunning = api.evaluateHostAppCompatibility({
    channel: 'auto',
    channelVersions: staleInsidersHosts,
    activeChannels: ['stable'],
    minAntigravityVersion: minAg
  });
  assert.equal(autoOnlyHealthyRunning.compatible, true);
  assert.equal(autoOnlyHealthyRunning.channel, 'stable');
  assert.equal(autoOnlyHealthyRunning.version, '2.37.0');

  // 6c. Co-installed auto mode when BOTH channels are running and one is stale: block with the stale blocker
  const autoBothRunningOneStale = api.evaluateHostAppCompatibility({
    channel: 'auto',
    channelVersions: staleInsidersHosts,
    activeChannels: ['stable', 'insiders'],
    minAntigravityVersion: minAg
  });
  assert.equal(autoBothRunningOneStale.compatible, false);
  assert.equal(autoBothRunningOneStale.channel, 'insiders');

  // 7. Co-installed auto mode: if ONLY the stale Insiders is running, block it
  const autoOnlyStaleRunning = api.evaluateHostAppCompatibility({
    channel: 'auto',
    channelVersions: staleInsidersHosts,
    activeChannels: ['insiders'],
    minAntigravityVersion: minAg
  });
  assert.equal(autoOnlyStaleRunning.compatible, false);
  assert.equal(autoOnlyStaleRunning.channel, 'insiders');

  // 8. Co-installed auto mode: when ONLY healthy Insiders is running, stale idle Stable must NOT block it
  const staleStableHosts = { stable: '2.33.0', insiders: '1.0.20261203010653' };
  const autoHealthyInsiders = api.evaluateHostAppCompatibility({
    channel: 'auto',
    channelVersions: staleStableHosts,
    activeChannels: ['insiders'],
    minAntigravityVersion: minAg
  });
  assert.equal(autoHealthyInsiders.compatible, true);
  assert.equal(autoHealthyInsiders.channel, 'insiders');

  // 8b. Co-installed auto mode when idle: stale Stable blocks shared core/
  const autoIdleStaleStable = api.evaluateHostAppCompatibility({
    channel: 'auto',
    channelVersions: staleStableHosts,
    activeChannels: [],
    minAntigravityVersion: minAg
  });
  assert.equal(autoIdleStaleStable.compatible, false);
  assert.equal(autoIdleStaleStable.channel, 'stable');

  // 9. Explicit channels stay strictly isolated (never borrow the other channel)
  const explicitInsiders = api.evaluateHostAppCompatibility({
    channel: 'insiders',
    channelVersions: staleInsidersHosts,
    minAntigravityVersion: minAg
  });
  assert.equal(explicitInsiders.compatible, false);
  assert.equal(explicitInsiders.version, '1.0.20261001000000');

  const explicitStable = api.evaluateHostAppCompatibility({
    channel: 'stable',
    channelVersions: staleStableHosts,
    minAntigravityVersion: minAg
  });
  assert.equal(explicitStable.compatible, false);
  assert.equal(explicitStable.version, '2.33.0');

  // 10. Both stale -> blocked
  const bothStale = api.evaluateHostAppCompatibility({
    channel: 'auto',
    channelVersions: { stable: '2.33.0', insiders: '1.0.20261001000000' },
    minAntigravityVersion: minAg
  });
  assert.equal(bothStale.compatible, false);

  // 11. Human-readable error formatting
  assert.match(
    api.formatHostIncompatibleError('1.0.20261001000000', minAg, '20261203010653'),
    /Antigravity Insiders build >= 20261203010653/
  );
  assert.match(api.formatHostIncompatibleError('2.33.0', minAg), /Antigravity >= 2\.34\.0/);

  console.log(`✓ Matrix passed (${label})`);
}

async function runCliSandboxCheck() {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'chuanban-insiders-chk-'));
  let manifestOverride = {};
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/r2/latest.json' || url.pathname === '/gh/latest.json') {
      const payload = {
        schemaVersion: 1,
        name: 'chuanban-antigravity-theme-patch',
        channel: 'stable',
        version: '9.9.9',
        releasedAt: '2026-12-04T00:00:00Z',
        minNodeVersion: '22.0.0',
        minAntigravityVersion: '2.34.0',
        ...manifestOverride,
        changelog: ['Test release'],
        coreUpdateBundle: {
          filename: 'core-update-v9.9.9.zip',
          bytes: 400000,
          sha256: '0'.repeat(64),
          mirrors: [{ id: 'cloudflare-r2', url: `http://127.0.0.1:${server.address().port}/r2/core-update-v9.9.9.zip` }]
        },
        fullReleaseUrl: 'https://github.com/Anarcadia/chuanban-antigravity-theme-patch/releases/tag/v9.9.9'
      };
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(payload));
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });

  try {
    fs.mkdirSync(path.join(sandbox, 'core'), { recursive: true });
    fs.mkdirSync(path.join(sandbox, 'user'), { recursive: true });
    fs.copyFileSync(path.join(REPO_ROOT, 'core', 'manifest.json'), path.join(sandbox, 'core', 'manifest.json'));
    fs.writeFileSync(path.join(sandbox, 'user', 'config.json'), JSON.stringify({ enabled: true, channel: 'auto' }, null, 2));

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const env = {
      ...process.env,
      AG_LOOPBACK_UPDATE_ORIGIN: origin,
      NO_PROXY: '127.0.0.1,localhost',
      no_proxy: '127.0.0.1,localhost'
    };

    const runCheck = async (extraArgs = []) => {
      const { stdout } = await execFileAsync(
        process.execPath,
        [path.join(REPO_ROOT, 'install.mjs'), 'upgrade', '--check', '--target-dir', sandbox, ...extraArgs],
        { env, maxBuffer: 5 * 1024 * 1024 }
      );
      return JSON.parse(stdout);
    };

    // Default manifest (no minInsidersBuild): both auto and insiders should be compatible on modern installs
    const autoRes = await runCheck(['--channel', 'auto']);
    assert.equal(autoRes.ok, true);
    assert.equal(autoRes.incompatibleHost, false);
    assert.equal(autoRes.updateAvailable, true);

    const insRes = await runCheck(['--channel', 'insiders']);
    assert.equal(insRes.ok, true);
    assert.equal(insRes.incompatibleHost, false);
    assert.equal(insRes.updateAvailable, true);

    // If a future manifest raises minInsidersBuild above local Insiders (e.g. 20990101000000),
    // explicit `--channel insiders` rejects (when Insiders is installed), while `--channel stable` stays unaffected.
    manifestOverride = { minInsidersBuild: '20990101000000' };
    const insBlocked = await runCheck(['--channel', 'insiders']);
    if (insBlocked.hostAppVersion && /^1\.0\.20\d{12}/.test(insBlocked.hostAppVersion)) {
      assert.equal(insBlocked.incompatibleHost, true);
      assert.equal(insBlocked.updateAvailable, false);
    }
    const stableStillOk = await runCheck(['--channel', 'stable']);
    assert.equal(stableStillOk.incompatibleHost, false);
    assert.equal(stableStillOk.updateAvailable, true);

    const autoCheckWhenHighInsidersFloor = await runCheck(['--channel', 'auto']);
    if (stableStillOk.hostAppVersion) {
      // When only Stable is running, activeChannels=['stable'] keeps auto compatible;
      // when idle with an outdated Insiders also installed, auto blocks with Insiders as blocker.
      if (autoCheckWhenHighInsidersFloor.incompatibleHost) {
        assert.equal(autoCheckWhenHighInsidersFloor.updateAvailable, false);
      } else {
        assert.equal(autoCheckWhenHighInsidersFloor.updateAvailable, true);
      }
    }

    console.log(
      `✓ CLI sandbox check passed (auto=${autoRes.hostAppVersion || 'none'}, insiders=${insRes.hostAppVersion || 'none'}, stable=${stableStillOk.hostAppVersion || 'none'})`
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
}

runMatrix('core/daemon.mjs', loadCompatHelpersFromDaemon());
runMatrix('install.mjs', loadCompatHelpersFromInstaller());
await runCliSandboxCheck();
console.log('ALL INSIDERS UPDATE COMPATIBILITY CHECKS PASSED.');
