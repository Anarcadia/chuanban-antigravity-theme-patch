#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const daemonSrc = fs.readFileSync(path.join(ROOT, 'core', 'daemon.mjs'), 'utf8');

function extractSlice(src, startMarker, endMarker) {
  const s = src.indexOf(startMarker);
  assert.ok(s !== -1, `Missing start marker: ${startMarker}`);
  const e = src.indexOf(endMarker, s);
  assert.ok(e !== -1, `Missing end marker: ${endMarker}`);
  return src.slice(s, e);
}

const quotaSlice = extractSlice(
  daemonSrc,
  'function parseOfficialAgyResetEpochSec(',
  'async function execOfficialAgyUsageOnce('
);

function createQuotaSandbox(timeoutMs = 10000) {
  const ctx = vm.createContext({
    process,
    os,
    path,
    fs,
    execFile,
    spawn,
    setTimeout,
    clearTimeout,
    OFFICIAL_QUOTA_TIMEOUT_MS: timeoutMs
  });
  vm.runInContext(
    `${quotaSlice}\nthis.exports = { parseOfficialAgyUsagePayload, tryParseEarlyOfficialAgyUsagePayload, classifyOfficialAgyExecError, execOfficialAgyBinaryOnce };`,
    ctx
  );
  return ctx.exports;
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chuanban-quota-stream-'));

function makeFakeAgy(name, jsBody) {
  const scriptPath = path.join(tmpDir, `${name}.mjs`);
  fs.writeFileSync(scriptPath, jsBody, 'utf8');
  if (process.platform === 'win32') {
    const cmdPath = path.join(tmpDir, `${name}.cmd`);
    fs.writeFileSync(cmdPath, `@echo off\r\n"${process.execPath}" "${scriptPath}" %*\r\n`, 'utf8');
    return cmdPath;
  }
  const shPath = path.join(tmpDir, name);
  fs.writeFileSync(shPath, `#!/bin/sh\nexec "${process.execPath}" "${scriptPath}" "$@"\n`, { mode: 0o755 });
  return shPath;
}

async function waitForFile(filePath, maxWaitMs = 4000) {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    if (fs.existsSync(filePath)) return true;
    await new Promise((r) => setTimeout(r, 40));
  }
  return fs.existsSync(filePath);
}

const samplePayload = JSON.stringify({
  status: 'SUCCESS',
  data: {
    groups: [
      {
        name: 'Gemini Pro',
        buckets: [
          {
            id: 'b1',
            name: '5h',
            window: '5h',
            remaining_fraction: 0.75,
            reset_time: '2026-12-10T05:00:00Z'
          }
        ]
      }
    ]
  }
});

try {
  const api = createQuotaSandbox(10000);

  const marker1 = path.join(tmpDir, 't1_exited.json');
  const binEarly = makeFakeAgy(
    'agy-early',
    `
    import fs from 'node:fs';
    process.stdout.write(${JSON.stringify(samplePayload)} + '\\n');
    setTimeout(() => {
      fs.writeFileSync(${JSON.stringify(marker1)}, JSON.stringify({
        disableAutoUpdate: process.env.AGY_CLI_DISABLE_AUTO_UPDATE,
        noColor: process.env.NO_COLOR,
        args: process.argv.slice(2)
      }));
      process.exit(0);
    }, 900);
    `
  );
  const r1 = await api.execOfficialAgyBinaryOnce({ cmd: binEarly, bare: false });
  assert.equal(r1.ok, true);
  assert.equal(r1.groups.length, 1);
  assert.equal(r1.groups[0].displayName, 'Gemini Pro');
  assert.equal(r1.groups[0].buckets[0].remainingFraction, 0.75);
  assert.equal(fs.existsSync(marker1), false, 'Should resolve before child finishes slow shutdown');
  assert.equal(await waitForFile(marker1, 3000), true, 'Child should exit cleanly in background without being killed');
  const meta1 = JSON.parse(fs.readFileSync(marker1, 'utf8'));
  assert.equal(meta1.disableAutoUpdate, 'true');
  assert.equal(meta1.noColor, '1');
  assert.deepEqual(meta1.args, ['usage', '--json']);

  const marker2 = path.join(tmpDir, 't2_exited.txt');
  const splitAt = Math.floor(samplePayload.length / 2);
  const binChunked = makeFakeAgy(
    'agy-chunked',
    `
    import fs from 'node:fs';
    process.stdout.write(${JSON.stringify(samplePayload.slice(0, splitAt))});
    setTimeout(() => {
      process.stdout.write(${JSON.stringify(samplePayload.slice(splitAt))} + '\\n');
    }, 150);
    setTimeout(() => {
      fs.writeFileSync(${JSON.stringify(marker2)}, 'done');
      process.exit(0);
    }, 1000);
    `
  );
  const r2 = await api.execOfficialAgyBinaryOnce({ cmd: binChunked, bare: false });
  assert.equal(r2.ok, true);
  assert.equal(r2.groups.length, 1);
  assert.equal(fs.existsSync(marker2), false, 'Chunked JSON should still resolve before trailing shutdown');
  assert.equal(await waitForFile(marker2, 3000), true, 'Chunked child should exit cleanly in background');

  const marker3 = path.join(tmpDir, 't3_exited.txt');
  const binEmpty = makeFakeAgy(
    'agy-empty',
    `
    import fs from 'node:fs';
    process.stdout.write(JSON.stringify({ status: 'SUCCESS', data: { groups: [] } }) + '\\n');
    setTimeout(() => {
      fs.writeFileSync(${JSON.stringify(marker3)}, 'done');
      process.exit(0);
    }, 220);
    `
  );
  const r3 = await api.execOfficialAgyBinaryOnce({ cmd: binEmpty, bare: false });
  assert.equal(r3.ok, true);
  assert.equal(r3.groups.length, 0);
  assert.equal(fs.existsSync(marker3), true, 'Empty groups payload should wait for child close');

  const binAuth = makeFakeAgy(
    'agy-auth',
    `process.stderr.write('You are not logged in. Please sign in first.\\n'); process.exit(1);`
  );
  const rAuth = await api.execOfficialAgyBinaryOnce({ cmd: binAuth, bare: false });
  assert.equal(rAuth.ok, false);
  assert.equal(rAuth.errorCode, 'cli_not_logged_in');

  const binOld = makeFakeAgy(
    'agy-old',
    `process.stderr.write('Error: unknown command "usage"\\n'); process.exit(2);`
  );
  const rOld = await api.execOfficialAgyBinaryOnce({ cmd: binOld, bare: false });
  assert.equal(rOld.ok, false);
  assert.equal(rOld.errorCode, 'cli_outdated');

  const rMissing = await api.execOfficialAgyBinaryOnce({
    cmd: path.join(tmpDir, 'does-not-exist-agy'),
    bare: false
  });
  assert.equal(rMissing.ok, false);
  assert.equal(rMissing.errorCode, 'cli_not_found');

  const fastTimeoutApi = createQuotaSandbox(300);
  const binHung = makeFakeAgy('agy-hung', `setTimeout(() => process.exit(0), 5000);`);
  const rHung = await fastTimeoutApi.execOfficialAgyBinaryOnce({ cmd: binHung, bare: false });
  assert.equal(rHung.ok, false);
  assert.equal(rHung.errorCode, 'cli_timeout');

  assert.equal(
    api.tryParseEarlyOfficialAgyUsagePayload('{"status":"SUCCESS","data":{"groups":[{"name":"A","buckets":[{"id":"1"}]}'),
    null
  );

  console.log('PASS verify-official-quota-stream: all 6 streaming quota checks passed.');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
