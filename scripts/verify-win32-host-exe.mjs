#!/usr/bin/env node
/**
 * Regression test for Issue #70: Windows custom-drive Antigravity.exe discovery,
 * cross-channel isolation (Stable vs Insiders), pre-kill guard, cache lifecycle,
 * pure-Node .lnk heuristic, and byte-exact shared block parity between
 * `install.mjs` and `core/daemon.mjs`.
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
const daemonSrc = fs.readFileSync(path.join(ROOT, "core", "daemon.mjs"), "utf8");

function extractSharedBlock(src, label) {
  const startMark = "// __AG_WIN32_EXE_SHARED_START__";
  const endMark = "// __AG_WIN32_EXE_SHARED_END__";
  const sIdx = src.indexOf(startMark);
  const eIdx = src.indexOf(endMark);
  assert.ok(sIdx !== -1 && eIdx !== -1 && eIdx > sIdx, `${label} missing Win32 shared block markers`);
  return src.slice(sIdx, eIdx + endMark.length);
}

// 1. Byte-exact parity of shared Win32 exe helpers between install.mjs and core/daemon.mjs
const installShared = extractSharedBlock(installSrc, "install.mjs");
const daemonShared = extractSharedBlock(daemonSrc, "core/daemon.mjs");
assert.equal(
  installShared,
  daemonShared,
  "Shared Win32 host exe block in install.mjs and core/daemon.mjs MUST be byte-identical"
);
console.log("✓ Win32 Exe Test 1 passed: install.mjs & core/daemon.mjs shared block is byte-identical.");

// 2. Single-file rollback invariant + security & ordering static assertions
assert.doesNotMatch(
  installSrc,
  /^\s*import\s+.*['"]\.\/core\//m,
  "install.mjs must stay zero-local-import so rollback of core/ never breaks install.mjs"
);
assert.doesNotMatch(
  daemonSrc,
  /^\s*import\s+.*['"]\.\//m,
  "core/daemon.mjs must stay zero-local-import"
);

// Pre-flight executable check must happen BEFORE killing running processes in executeClientRelaunchCore
const relaunchStart = installSrc.indexOf("async function executeClientRelaunchCore");
const relaunchEnd = installSrc.indexOf("async function runRelaunch", relaunchStart);
assert.ok(relaunchStart !== -1 && relaunchEnd > relaunchStart, "executeClientRelaunchCore not found");
const relaunchBody = installSrc.slice(relaunchStart, relaunchEnd);
const guardIdx = relaunchBody.indexOf("if (!hasValidLaunchTarget)");
const killLoopIdx = relaunchBody.indexOf("for (const p of procsToStop)");
assert.ok(guardIdx !== -1 && killLoopIdx !== -1 && guardIdx < killLoopIdx, "Pre-flight executable_not_found guard MUST execute BEFORE stopping running processes");
assert.ok(relaunchBody.includes("--app-exe") && relaunchBody.includes("ANTIGRAVITY_EXE"), "executable_not_found must provide --app-exe / ANTIGRAVITY_EXE hint");

// Cross-channel backfill bug (B2) must be eliminated
const probeStart = installSrc.indexOf("function readHostVersionAndProcesses");
const probeEnd = installSrc.indexOf("async function detectEnvironment", probeStart);
const probeBody = installSrc.slice(probeStart, probeEnd);
assert.ok(!probeBody.includes("const existingExe ="), "Cross-channel existingExe fallback must be removed");
assert.ok(probeBody.includes("sameChannelExe"), "Running process fallback must strictly stay within the same channel");
assert.ok(probeBody.includes("Get-ItemProperty") && probeBody.includes("DisplayName -like 'Antigravity*'"), "Registry discovery must use PowerShell native Get-ItemProperty with Uninstall DisplayName filter");
assert.ok(!probeBody.includes("reg.exe") && !probeBody.includes("[Microsoft.Win32.Registry]"), "Registry discovery must not invoke reg.exe or [Microsoft.Win32.Registry]");

// Daemon M1 shortcut healer & version probe must use resolveWin32HostExeFast
assert.ok(daemonSrc.includes("resolveWin32HostExeFast"), "core/daemon.mjs must use resolveWin32HostExeFast");
console.log("✓ Win32 Exe Test 2 passed: single-file rollback invariant, pre-kill guard, cross-channel isolation & policy-safe registry probe verified.");

// 3. Dynamic execution of shared block in isolated temp filesystem
const sandbox = { fs, path, os, process, Date, Math, Set, Array, Object, String, RegExp, JSON };
const helpers = vm.runInNewContext(
  `${installShared}\n;({ validateWin32HostExe, readWin32HostExeCache, writeWin32HostExeCacheEntry, getWin32DefaultExeCandidates, scanWin32PathForHostExe, extractWin32ExePathsFromLnkBuffer, scanWin32LnkHeuristicForHostExe, resolveWin32HostExeFast })`,
  sandbox,
  { filename: "win32-host-exe-shared.mjs" }
);

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "ag-win32-exe-test-"));
try {
  const makeFakeInstall = (dir, exeName, mode = "asar") => {
    fs.mkdirSync(path.join(dir, "resources"), { recursive: true });
    if (mode === "asar") {
      fs.writeFileSync(path.join(dir, "resources", "app.asar"), "fake-asar", "utf8");
    } else if (mode === "appdir") {
      fs.mkdirSync(path.join(dir, "resources", "app"), { recursive: true });
    }
    const exePath = path.join(dir, exeName);
    fs.writeFileSync(exePath, "MZ-fake-pe-v1", "utf8");
    return exePath;
  };

  const targetDir = path.join(tmpRoot, "patch-home");
  const customStableDir = path.join(tmpRoot, "E_Apps", "Antigravity");
  const customInsidersDir = path.join(tmpRoot, "D_Tools", "Antigravity - Insiders");
  const stableExe = makeFakeInstall(customStableDir, "Antigravity.exe", "asar");
  const insidersExe = makeFakeInstall(customInsidersDir, "Antigravity - Insiders.exe", "appdir");

  // Fake exe without resources/app(.asar) must be rejected
  const brokenDir = path.join(tmpRoot, "Broken");
  fs.mkdirSync(brokenDir, { recursive: true });
  const brokenExe = path.join(brokenDir, "Antigravity.exe");
  fs.writeFileSync(brokenExe, "not-an-electron-app", "utf8");
  assert.equal(helpers.validateWin32HostExe(brokenExe, "stable"), null, "Exe without resources/app(.asar) must fail validation");

  // Channel mismatch must be rejected
  assert.equal(helpers.validateWin32HostExe(stableExe, "insiders"), null, "Stable exe must not validate as Insiders");
  assert.equal(helpers.validateWin32HostExe(insidersExe, "stable"), null, "Insiders exe must not validate as Stable");
  assert.ok(helpers.validateWin32HostExe(`"${stableExe}",0`, "stable"), "DisplayIcon quoted/index suffix must normalize cleanly");
  assert.ok(helpers.validateWin32HostExe(insidersExe, "insiders"), "resources/app directory layout must validate");

  const emptyEnv = {
    LOCALAPPDATA: path.join(tmpRoot, "empty-local"),
    ProgramFiles: path.join(tmpRoot, "empty-pf"),
    "ProgramFiles(x86)": path.join(tmpRoot, "empty-pf86"),
    APPDATA: path.join(tmpRoot, "empty-roaming"),
    ProgramData: path.join(tmpRoot, "empty-progdata"),
    USERPROFILE: path.join(tmpRoot, "empty-user"),
    PATH: ""
  };

  // Priority: CLI --app-exe > env > user-config > running-process > cache > default-dir > PATH
  const rCli = helpers.resolveWin32HostExeFast({
    channel: "stable",
    targetDir,
    explicitExe: stableExe,
    env: { ...emptyEnv, ANTIGRAVITY_EXE: brokenExe },
    homeDir: emptyEnv.USERPROFILE
  });
  assert.equal(rCli.exePath, stableExe);
  assert.equal(rCli.source, "cli-arg");

  const rEnv = helpers.resolveWin32HostExeFast({
    channel: "stable",
    targetDir,
    env: { ...emptyEnv, ANTIGRAVITY_EXE: stableExe },
    homeDir: emptyEnv.USERPROFILE
  });
  assert.equal(rEnv.exePath, stableExe);
  assert.equal(rEnv.source, "env");

  const rCfg = helpers.resolveWin32HostExeFast({
    channel: "insiders",
    targetDir,
    configWin32HostExe: { stable: stableExe, insiders: insidersExe },
    env: emptyEnv,
    homeDir: emptyEnv.USERPROFILE
  });
  assert.equal(rCfg.exePath, insidersExe);
  assert.equal(rCfg.source, "user-config");

  // Running process discovery writes cache and respects strict channel isolation
  const rProcMismatch = helpers.resolveWin32HostExeFast({
    channel: "insiders",
    targetDir,
    runningProcs: [{ channel: "stable", exePath: stableExe }],
    env: emptyEnv,
    homeDir: emptyEnv.USERPROFILE
  });
  assert.equal(rProcMismatch.exePath, "", "Stable running process must never resolve for Insiders channel");

  const rProc = helpers.resolveWin32HostExeFast({
    channel: "stable",
    targetDir,
    runningProcs: [{ channel: "stable", exePath: stableExe }],
    env: emptyEnv,
    homeDir: emptyEnv.USERPROFILE
  });
  assert.equal(rProc.exePath, stableExe);
  assert.equal(rProc.source, "running-process");

  // Cache hit survives size/mtime update (client auto-update) and refreshes metadata without evicting
  fs.writeFileSync(stableExe, "MZ-fake-pe-v2-after-auto-update-longer", "utf8");
  const rCacheUpdated = helpers.resolveWin32HostExeFast({
    channel: "stable",
    targetDir,
    env: emptyEnv,
    homeDir: emptyEnv.USERPROFILE
  });
  assert.equal(rCacheUpdated.exePath, stableExe, "Client update changing exe size/mtime must NOT evict valid cache");
  assert.equal(rCacheUpdated.source, "cache:running-process");
  const updatedCache = helpers.readWin32HostExeCache(targetDir);
  assert.equal(updatedCache.schema, 1);
  assert.equal(updatedCache.channels.stable.size, fs.statSync(stableExe).size);

  // Moving/deleting portable install automatically invalidates stale cache and falls through to PATH bin\ parent scan
  const relocatedDir = path.join(tmpRoot, "F_Portable", "Antigravity");
  const relocatedBinDir = path.join(relocatedDir, "bin");
  fs.mkdirSync(relocatedBinDir, { recursive: true });
  const relocatedExe = makeFakeInstall(relocatedDir, "Antigravity.exe", "asar");
  fs.rmSync(customStableDir, { recursive: true, force: true });

  const rPathFallback = helpers.resolveWin32HostExeFast({
    channel: "stable",
    targetDir,
    env: { ...emptyEnv, PATH: `${path.join(tmpRoot, "nope")};${relocatedBinDir}` },
    homeDir: emptyEnv.USERPROFILE
  });
  assert.equal(rPathFallback.exePath, relocatedExe, "Stale cache must be ignored and fall through to PATH bin/ parent scan");
  assert.equal(rPathFallback.source, "path-scan");

  // Low-trust heuristic cache (path-scan / lnk-heuristic / ps-lnk) works when no default-dir exists,
  // but MUST NOT shadow a canonical default-dir install once present, and purges the stale entry.
  const lowTrustCached = helpers.resolveWin32HostExeFast({
    channel: "stable",
    targetDir,
    env: emptyEnv,
    homeDir: emptyEnv.USERPROFILE
  });
  assert.equal(lowTrustCached.exePath, relocatedExe);
  assert.equal(lowTrustCached.source, "cache:path-scan", "Portable path-scan cache should still work when no default-dir exists");

  const defaultInstallDir = path.join(emptyEnv.LOCALAPPDATA, "Programs", "Antigravity");
  const defaultInstallExe = makeFakeInstall(defaultInstallDir, "Antigravity.exe", "asar");
  const rDefaultBeatsLowTrust = helpers.resolveWin32HostExeFast({
    channel: "stable",
    targetDir,
    env: emptyEnv,
    homeDir: emptyEnv.USERPROFILE
  });
  assert.equal(rDefaultBeatsLowTrust.exePath, defaultInstallExe, "Canonical default-dir must beat stale path-scan cache");
  assert.equal(rDefaultBeatsLowTrust.source, "default-dir");
  const healedCache = helpers.readWin32HostExeCache(targetDir);
  assert.equal(healedCache.channels.stable.exePath, defaultInstallExe, "Poisoned low-trust cache entry must be replaced by default-dir");
  assert.equal(healedCache.channels.stable.source, "default-dir");

  // High-trust running-process cache must still take priority over default-dir
  helpers.writeWin32HostExeCacheEntry(targetDir, "stable", relocatedExe, "running-process");
  const rHighTrustBeatsDefault = helpers.resolveWin32HostExeFast({
    channel: "stable",
    targetDir,
    env: emptyEnv,
    homeDir: emptyEnv.USERPROFILE
  });
  assert.equal(rHighTrustBeatsDefault.exePath, relocatedExe);
  assert.equal(rHighTrustBeatsDefault.source, "cache:running-process");

  // Unknown cache schema degrades safely
  const cacheFile = path.join(targetDir, ".cache", "win32-host-exe.json");
  fs.writeFileSync(cacheFile, JSON.stringify({ schema: 99, channels: { stable: { exePath: relocatedExe } } }), "utf8");
  const degraded = helpers.readWin32HostExeCache(targetDir);
  assert.equal(degraded.schema, 1);
  assert.equal(Object.keys(degraded.channels).length, 0);

  // Default candidates include ProgramFiles(x86) & Insiders ProgramFiles
  const insCands = helpers.getWin32DefaultExeCandidates("insiders", {
    LOCALAPPDATA: "C:\\Users\\u\\AppData\\Local",
    ProgramFiles: "C:\\Program Files",
    "ProgramFiles(x86)": "C:\\Program Files (x86)"
  });
  assert.ok(insCands.some((p) => p.includes("Program Files") && p.includes("Antigravity - Insiders.exe")));
  assert.ok(insCands.some((p) => p.includes("Program Files (x86)") && p.includes("Antigravity - Insiders.exe")));

  // Pure-Node .lnk binary heuristic extracts both UTF-16LE and latin1 paths with strict channel separation
  const fakeLnkUtf16 = Buffer.concat([
    Buffer.from([0x4c, 0x00, 0x00, 0x00]),
    Buffer.from("junk", "latin1"),
    Buffer.from("E:\\Apps\\Antigravity\\Antigravity.exe\0", "utf16le"),
    Buffer.from("D:\\Beta\\Antigravity - Insiders\\Antigravity - Insiders.exe\0", "latin1")
  ]);
  assert.deepEqual(
    Array.from(helpers.extractWin32ExePathsFromLnkBuffer(fakeLnkUtf16, "stable")),
    ["E:\\Apps\\Antigravity\\Antigravity.exe"]
  );
  assert.deepEqual(
    Array.from(helpers.extractWin32ExePathsFromLnkBuffer(fakeLnkUtf16, "insiders")),
    ["D:\\Beta\\Antigravity - Insiders\\Antigravity - Insiders.exe"]
  );

  console.log("✓ Win32 Exe Test 3 passed: 7-layer priority, low-trust cache non-shadowing, strict channel isolation, update-safe cache refresh, stale eviction, PATH bin/ fallback & UTF-16LE/latin1 .lnk heuristic verified.");
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}

// 4. Live process version override invariants in daemon.mjs and install.mjs
const hostVerStart = daemonSrc.indexOf("async function resolveHostAppVersionsAsync");
const hostVerEnd = daemonSrc.indexOf("function computeUpdateDiskSig", hostVerStart);
assert.ok(hostVerStart !== -1 && hostVerEnd > hostVerStart, "resolveHostAppVersionsAsync not found in core/daemon.mjs");
const hostVerBody = daemonSrc.slice(hostVerStart, hostVerEnd);
assert.ok(
  hostVerBody.includes("Win32_Process") &&
    hostVerBody.includes("runningStableExe") &&
    hostVerBody.includes("writeWin32HostExeCacheEntry(ROOT_DIR, ch, valid.exePath, 'running-process')"),
  "daemon.mjs resolveHostAppVersionsAsync must probe live running Win32 process and refresh running-process cache"
);

assert.ok(
  probeBody.includes("delete channelVersions.stable") && probeBody.includes("delete channelVersions.insiders"),
  "install.mjs readHostVersionAndProcesses must invalidate stale cached channelVersions when running process or registry yields a different exePath"
);
console.log("✓ Win32 Exe Test 4 passed: daemon & installer live-process version override invariants verified.");

// ============================================================================
// Test 5: Issue #103 path-scan prefers Antigravity 2.x (resources/app.asar) over legacy 1.x (resources/app)
// ============================================================================
const tmpRoot5 = fs.mkdtempSync(path.join(os.tmpdir(), "ag-win32-exe-test5-"));
try {
  const targetDir5 = path.join(tmpRoot5, "patch-dir");
  fs.mkdirSync(targetDir5, { recursive: true });
  const emptyEnv5 = {
    LOCALAPPDATA: path.join(tmpRoot5, "empty-local"),
    ProgramFiles: path.join(tmpRoot5, "empty-pf"),
    "ProgramFiles(x86)": path.join(tmpRoot5, "empty-pf86"),
    APPDATA: path.join(tmpRoot5, "empty-roaming"),
    USERPROFILE: path.join(tmpRoot5, "empty-home"),
    PATH: ""
  };
  const makeFakeInstall5 = (dir, exeName, markerKind) => {
    fs.mkdirSync(path.join(dir, "resources"), { recursive: true });
    if (markerKind === "asar") fs.writeFileSync(path.join(dir, "resources", "app.asar"), "fake", "utf8");
    else fs.mkdirSync(path.join(dir, "resources", "app"), { recursive: true });
    const exePath = path.join(dir, exeName);
    fs.writeFileSync(exePath, "MZ-fake-pe", "utf8");
    return exePath;
  };
  const legacyDir = path.join(tmpRoot5, "E_Legacy1x", "Antigravity");
  const legacyBin = path.join(legacyDir, "bin");
  fs.mkdirSync(legacyBin, { recursive: true });
  const legacyExe = makeFakeInstall5(legacyDir, "Antigravity.exe", "app");

  const modernDir = path.join(tmpRoot5, "D_Modern2x", "Antigravity");
  const modernBin = path.join(modernDir, "bin");
  fs.mkdirSync(modernBin, { recursive: true });
  const modernExe = makeFakeInstall5(modernDir, "Antigravity.exe", "asar");

  // Even when legacy 1.x precedes modern 2.x in PATH, path-scan MUST pick resources/app.asar (2.x)
  const rPreferAsar = helpers.resolveWin32HostExeFast({
    channel: "stable",
    targetDir: targetDir5,
    env: { ...emptyEnv5, PATH: `${legacyBin};${modernBin}` },
    homeDir: emptyEnv5.USERPROFILE,
    writeCache: false
  });
  assert.equal(rPreferAsar.exePath, modernExe, "path-scan must prefer resources/app.asar (2.x) over earlier legacy resources/app (1.x)");
  assert.equal(rPreferAsar.source, "path-scan");

  // When only legacy resources/app exists, fallback still resolves cleanly
  const rLegacyOnly = helpers.resolveWin32HostExeFast({
    channel: "stable",
    targetDir: targetDir5,
    env: { ...emptyEnv5, PATH: legacyBin },
    homeDir: emptyEnv5.USERPROFILE,
    writeCache: false
  });
  assert.equal(rLegacyOnly.exePath, legacyExe, "path-scan should still fall back to legacy resources/app when no app.asar candidate exists");
  assert.equal(rLegacyOnly.source, "path-scan");
  console.log("✓ Win32 Exe Test 5 passed: Issue #103 path-scan prefers 2.x app.asar over earlier 1.x resources/app while preserving legacy fallback.");
} finally {
  fs.rmSync(tmpRoot5, { recursive: true, force: true });
}

console.log("=== All Win32 Host Exe Regression Checks PASSED ===");
