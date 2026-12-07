#!/usr/bin/env node
/**
 * Regression test for macOS LaunchAgent LWCR / EX_CONFIG (78) self-healing:
 *   1. Accurate parsing of `launchctl print` healthy vs `spawn failed` / `78: EX_CONFIG` / `needs LWCR update`,
 *      plus historical `last exit code = 78` while actively running (`job state = running`, `pid > 0`).
 *   2. Fast-path `kickstart -k` when healthy and PID transitions cleanly without unnecessary `bootout`.
 *   3. Immediate `bootout` + `bootstrap` recovery when already stuck in `spawn failed (78: EX_CONFIG)`
 *      (both RunAtLoad immediate-start without redundant kickstart and fallback kickstart when not yet running).
 *   4. Race-safe recovery when `node` was upgraded in-place behind a symlink while the old daemon was alive
 *      (must wait past old PID termination, catch post-kickstart `78: EX_CONFIG`, and re-bootstrap).
 *   5. Truthful `runningNow: false` reporting (never falling back to `.loaded` on persistent spawn failure).
 *   6. Static guards in `registerSystemService` & `runRollback`.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const installSrc = fs.readFileSync(path.join(ROOT, "install.mjs"), "utf8");

const startMarker = "function parseDarwinLaunchctlPrint(";
const endMarker = "function inspectDarwinLaunchAgent(";
const sIdx = installSrc.indexOf(startMarker);
const eIdx = installSrc.indexOf(endMarker, sIdx);
assert.ok(sIdx !== -1 && eIdx > sIdx, "Could not locate Darwin LaunchAgent helpers in install.mjs");

const helpersSrc = installSrc.slice(sIdx, eIdx);
const sandbox = {
  fs,
  path,
  os,
  process,
  Int32Array,
  SharedArrayBuffer,
  Atomics,
  spawnSync: () => ({ status: 1, stdout: "" })
};
vm.createContext(sandbox);
const api = vm.runInNewContext(
  `${helpersSrc}\n;({ parseDarwinLaunchctlPrint, ensureDarwinLaunchAgentRunning })`,
  sandbox,
  { filename: "darwin-launchagent-helpers.mjs" }
);

const HEALTHY_PRINT = (pid) => `
gui/501/com.antigravity.theme = {
\tactive count = 1
\tpath = /Users/hugo/Library/LaunchAgents/com.antigravity.theme.plist
\ttype = LaunchAgent
\tstate = running
\tjob state = running
\truns = 1
\tpid = ${pid}
}
`;

const HEALTHY_WITH_HISTORICAL_78_PRINT = (pid) => `
gui/501/com.antigravity.theme = {
\tactive count = 1
\tpath = /Users/hugo/Library/LaunchAgents/com.antigravity.theme.plist
\ttype = LaunchAgent
\tstate = running
\tjob state = running
\truns = 2
\tlast exit code = 78: EX_CONFIG
\tpid = ${pid}
\tproperties = keepalive | runatload | managed LWCR | has LWCR
}
`;

const LOADED_IDLE_PRINT = `
gui/501/com.antigravity.theme = {
\tactive count = 0
\tpath = /Users/hugo/Library/LaunchAgents/com.antigravity.theme.plist
\ttype = LaunchAgent
\tstate = not running
\tjob state = exited
\truns = 0
}
`;

const LWCR_BROKEN_PRINT = `
gui/501/com.antigravity.theme = {
\tactive count = 0
\tpath = /Users/hugo/Library/LaunchAgents/com.antigravity.theme.plist
\ttype = LaunchAgent
\tstate = spawn scheduled
\truns = 7056
\tlast exit code = 78: EX_CONFIG
\tjob state = spawn failed
\tproperties = keepalive | runatload | abandon process group | inferred program | needs LWCR update | managed LWCR | has LWCR
}
`;

// Test 1: parseDarwinLaunchctlPrint accuracy (including historical exit 78 while actively running)
{
  const unloaded = api.parseDarwinLaunchctlPrint(113, "");
  assert.equal(unloaded.loaded, false);
  assert.equal(unloaded.running, false);

  const healthy = api.parseDarwinLaunchctlPrint(0, HEALTHY_PRINT(69563));
  assert.equal(healthy.loaded, true);
  assert.equal(healthy.running, true);
  assert.equal(healthy.pid, 69563);
  assert.equal(healthy.spawnFailed, false);

  const recovered = api.parseDarwinLaunchctlPrint(0, HEALTHY_WITH_HISTORICAL_78_PRINT(70001));
  assert.equal(recovered.loaded, true);
  assert.equal(recovered.running, true);
  assert.equal(recovered.pid, 70001);
  assert.equal(recovered.lastExitCode, 78);
  assert.equal(recovered.spawnFailed, false);

  const broken = api.parseDarwinLaunchctlPrint(0, LWCR_BROKEN_PRINT);
  assert.equal(broken.loaded, true);
  assert.equal(broken.running, false);
  assert.equal(broken.pid, null);
  assert.equal(broken.lastExitCode, 78);
  assert.equal(broken.needsLwcrUpdate, true);
  assert.equal(broken.spawnFailed, true);
}
console.log("✓ Darwin LaunchAgent Test 1 passed: launchctl print parser distinguishes running vs 78: EX_CONFIG / LWCR & tolerates historical 78 while actively running.");

// Test 2: Healthy fast-path kickstart without bootout
{
  const calls = [];
  let currentPid = 100;
  let stateText = HEALTHY_PRINT(100);
  const res = api.ensureDarwinLaunchAgentRunning({
    uid: 501,
    label: "com.antigravity.theme",
    plistPath: "/tmp/com.antigravity.theme.plist",
    forceRebootstrap: false,
    sleep: () => {},
    queryState: () => api.parseDarwinLaunchctlPrint(0, stateText),
    spawnLaunchctl: (args) => {
      calls.push(args.join(" "));
      if (args[0] === "kickstart") {
        currentPid += 1;
        stateText = HEALTHY_PRINT(currentPid);
      }
      return { status: 0 };
    }
  });
  assert.equal(res.running, true);
  assert.equal(res.pid, 101);
  assert.equal(res.rebootstrapped, false);
  assert.deepEqual(calls, ["kickstart -k gui/501/com.antigravity.theme"]);
}
console.log("✓ Darwin LaunchAgent Test 2 passed: healthy unchanged plist uses fast-path kickstart without bootout.");

// Test 3a: Already-stuck LWCR / 78: EX_CONFIG heals via bootout + bootstrap (RunAtLoad starts cleanly without extra kickstart)
{
  const calls = [];
  let loaded = true;
  let fixed = false;
  const res = api.ensureDarwinLaunchAgentRunning({
    uid: 501,
    label: "com.antigravity.theme",
    plistPath: "/tmp/com.antigravity.theme.plist",
    forceRebootstrap: false,
    sleep: () => {},
    queryState: () => {
      if (!loaded) return api.parseDarwinLaunchctlPrint(113, "");
      return api.parseDarwinLaunchctlPrint(0, fixed ? HEALTHY_PRINT(202) : LWCR_BROKEN_PRINT);
    },
    spawnLaunchctl: (args) => {
      calls.push(args[0]);
      if (args[0] === "bootout") loaded = false;
      if (args[0] === "bootstrap") {
        loaded = true;
        fixed = true;
      }
      return { status: 0 };
    }
  });
  assert.equal(res.running, true);
  assert.equal(res.pid, 202);
  assert.equal(res.rebootstrapped, true);
  assert.deepEqual(calls, ["bootout", "bootstrap"]);
}
console.log("✓ Darwin LaunchAgent Test 3a passed: pre-existing 78: EX_CONFIG heals via bootout + bootstrap without needlessly killing RunAtLoad PID.");

// Test 3b: If bootstrap loads service without immediate RunAtLoad PID, fallback kickstart starts it
{
  const calls = [];
  let loaded = true;
  let phase = "broken";
  const res = api.ensureDarwinLaunchAgentRunning({
    uid: 501,
    label: "com.antigravity.theme",
    plistPath: "/tmp/com.antigravity.theme.plist",
    forceRebootstrap: false,
    sleep: () => {},
    queryState: () => {
      if (!loaded) return api.parseDarwinLaunchctlPrint(113, "");
      if (phase === "broken") return api.parseDarwinLaunchctlPrint(0, LWCR_BROKEN_PRINT);
      if (phase === "idle") return api.parseDarwinLaunchctlPrint(0, LOADED_IDLE_PRINT);
      return api.parseDarwinLaunchctlPrint(0, HEALTHY_PRINT(303));
    },
    spawnLaunchctl: (args) => {
      calls.push(args[0]);
      if (args[0] === "bootout") loaded = false;
      if (args[0] === "bootstrap") {
        loaded = true;
        phase = "idle";
      }
      if (args[0] === "kickstart") {
        phase = "running";
      }
      return { status: 0 };
    }
  });
  assert.equal(res.running, true);
  assert.equal(res.pid, 303);
  assert.equal(res.rebootstrapped, true);
  assert.deepEqual(calls, ["bootout", "bootstrap", "kickstart"]);
}
console.log("✓ Darwin LaunchAgent Test 3b passed: fallback kickstart triggers when bootstrap leaves service idle.");

// Test 4: In-place brew upgrade node race (multi-tick old-PID drain before LWCR failure -> auto-rebootstrap)
{
  const calls = [];
  let loaded = true;
  let lwcrStale = true;
  let kickstartDone = false;
  let queryTick = 0;
  const res = api.ensureDarwinLaunchAgentRunning({
    uid: 501,
    label: "com.antigravity.theme",
    plistPath: "/tmp/com.antigravity.theme.plist",
    forceRebootstrap: false,
    sleep: () => {},
    queryState: () => {
      if (!loaded) return api.parseDarwinLaunchctlPrint(113, "");
      if (!kickstartDone) return api.parseDarwinLaunchctlPrint(0, HEALTHY_PRINT(100));
      if (lwcrStale) {
        queryTick += 1;
        // First 2 polls still see old PID 100 draining SIGTERM; 3rd poll hits 78: EX_CONFIG
        if (queryTick <= 2) return api.parseDarwinLaunchctlPrint(0, HEALTHY_PRINT(100));
        return api.parseDarwinLaunchctlPrint(0, LWCR_BROKEN_PRINT);
      }
      return api.parseDarwinLaunchctlPrint(0, HEALTHY_PRINT(404));
    },
    spawnLaunchctl: (args) => {
      calls.push(args[0]);
      if (args[0] === "kickstart") kickstartDone = true;
      else if (args[0] === "bootout") loaded = false;
      else if (args[0] === "bootstrap") {
        loaded = true;
        lwcrStale = false;
      }
      return { status: 0 };
    }
  });
  assert.equal(res.running, true);
  assert.equal(res.pid, 404);
  assert.equal(res.rebootstrapped, true);
  assert.deepEqual(calls, ["kickstart", "bootout", "bootstrap"]);
}
console.log("✓ Darwin LaunchAgent Test 4 passed: multi-tick old-PID drain before LWCR failure still self-heals.");

// Test 5: Persistent failure truthfully reports running: false (never falls back to .loaded)
{
  let loaded = true;
  const res = api.ensureDarwinLaunchAgentRunning({
    uid: 501,
    label: "com.antigravity.theme",
    plistPath: "/tmp/com.antigravity.theme.plist",
    forceRebootstrap: false,
    sleep: () => {},
    queryState: () =>
      loaded ? api.parseDarwinLaunchctlPrint(0, LWCR_BROKEN_PRINT) : api.parseDarwinLaunchctlPrint(113, ""),
    spawnLaunchctl: (args) => {
      if (args[0] === "bootout") loaded = false;
      if (args[0] === "bootstrap") loaded = true;
      return { status: 0 };
    }
  });
  assert.equal(res.loaded, true);
  assert.equal(res.running, false);
  assert.equal(res.spawnFailed, true);
  assert.equal(res.lastExitCode, 78);
}
console.log("✓ Darwin LaunchAgent Test 5 passed: persistent failure never falsely reports runningNow: true.");

// Test 6: Static guards in install.mjs
{
  const regStart = installSrc.indexOf("function registerSystemService(");
  const regEnd = installSrc.indexOf("if (process.platform === 'linux')", regStart);
  const darwinRegSlice = installSrc.slice(regStart, regEnd);
  assert.ok(
    !darwinRegSlice.includes("runningNow =") || darwinRegSlice.includes("const runningNow = Boolean(finalState.running)"),
    "registerSystemService darwin branch must set runningNow strictly from finalState.running"
  );
  assert.ok(
    !darwinRegSlice.includes("queryServiceState().loaded"),
    "registerSystemService darwin branch must not fall back to queryServiceState().loaded"
  );
  assert.ok(
    darwinRegSlice.includes("ensureDarwinLaunchAgentRunning"),
    "registerSystemService darwin branch must use ensureDarwinLaunchAgentRunning"
  );
  const rollbackStart = installSrc.indexOf("async function runRollback(");
  const rollbackEnd = installSrc.indexOf("if (process.platform === 'linux')", rollbackStart);
  const darwinRollbackSlice = installSrc.slice(rollbackStart, rollbackEnd);
  assert.ok(
    darwinRollbackSlice.includes("ensureDarwinLaunchAgentRunning"),
    "runRollback darwin branch must use ensureDarwinLaunchAgentRunning"
  );
}
console.log("✓ Darwin LaunchAgent Test 6 passed: static guards verified in registerSystemService & runRollback.");
console.log("PASS verify-darwin-launchagent: all checks passed.");
