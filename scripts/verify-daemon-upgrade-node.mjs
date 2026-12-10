#!/usr/bin/env node
/**
 * Regression suite for stale `process.execPath` recovery in `core/daemon.mjs` hot-upgrade spawner
 * (PR #88 by @jaredwang + Opus R1 cross-formula realpath guard & Volta/.fnm/asdf coverage):
 *
 *   1. macOS Homebrew `brew upgrade node && brew cleanup` deletes old Cellar binary while daemon stays alive
 *      -> resolves `/opt/homebrew/bin/node` (or `opt/node/bin/node`) instead of spawning deleted Cellar path (ENOENT).
 *   2. macOS Homebrew `HOMEBREW_NO_INSTALL_CLEANUP=1` keeps old Cellar binary alive while `/opt/homebrew/bin/node`
 *      points to upgraded `Cellar/node/<new>/bin/node` -> promotes to stable symlink, while rejecting cross-formula
 *      hijacking (R1: `/opt/homebrew/bin/node` force-linked to `Cellar/node@20/...` must NOT hijack healthy `Cellar/node/...`).
 *   3. Keg-only Homebrew formula (`node@22`) stays pinned to `opt/node@22/bin/node` and falls back to `bin/node`
 *      only when `node@22` was actually uninstalled.
 *   4. Version managers (`fnm`, legacy `~/.fnm`, `nvm`, `mise`, `asdf`, `volta` POSIX & Win32) recover cleanly
 *      when the old version directory was pruned (prioritizing manager shim ahead of distro `/usr/bin/node`).
 *   5. Non-Cellar healthy `process.execPath` keeps exact binary (fast path) and rejects non-executable / directory paths.
 *   6. `AG_STABLE_NODE_CANDIDATES`, `PATH`, Windows (`node.exe`, quoted PATH, `NVM_SYMLINK`), and full-miss fallback.
 *   7. Real filesystem symlink test (dangling symlink rejected, valid same-formula symlink accepted, cross-formula
 *      symlink rejected while old Cellar is alive, `/var` -> `/private/var` symlinked prefix normalized) & static guard.
 *   8. Isolated temporary sandbox real subprocess smoke test (`node core/daemon.mjs --once`) across CN & EN repos.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CN_ROOT = path.resolve(__dirname, "..");
const EN_ROOT = path.resolve(CN_ROOT, "..", "chuanban-antigravity-theme");

function loadDaemonUpgradeHelpers(repoDir, label) {
  const daemonPath = path.join(repoDir, "core", "daemon.mjs");
  const daemonSrc = fs.readFileSync(daemonPath, "utf8");
  const startMarker = "function isRunnableNodeBinary(";
  const endMarker = "function triggerInPlaceHotUpgradeAsync(";
  const sIdx = daemonSrc.indexOf(startMarker);
  const eIdx = daemonSrc.indexOf(endMarker, sIdx);
  assert.ok(sIdx !== -1 && eIdx > sIdx, `[${label}] Could not locate hot-upgrade Node resolver helpers in core/daemon.mjs`);

  const helpersSrc = daemonSrc.slice(sIdx, eIdx);
  const sandbox = { fs, path, os, process };
  vm.createContext(sandbox);
  const api = vm.runInNewContext(
    `${helpersSrc}\n;({ isRunnableNodeBinary, parseNvmVersionDirName, isSameHomebrewFormulaCandidate, resolveUpgradeNodeExecPath })`,
    sandbox,
    { filename: `${label}-daemon-upgrade-node-helpers.mjs` }
  );

  const fnEnd = daemonSrc.indexOf("\nfunction ", eIdx + endMarker.length);
  const fnSlice = daemonSrc.slice(eIdx, fnEnd > eIdx ? fnEnd : eIdx + 4000);
  assert.ok(
    fnSlice.includes("resolveUpgradeNodeExecPath("),
    `[${label}] triggerInPlaceHotUpgradeAsync must call resolveUpgradeNodeExecPath()`
  );
  assert.ok(
    !fnSlice.includes("spawn(process.execPath,"),
    `[${label}] triggerInPlaceHotUpgradeAsync must not directly call spawn(process.execPath, ...)`
  );
  assert.ok(
    !helpersSrc.includes("execFileSync") && !helpersSrc.includes("spawnSync"),
    `[${label}] hot-upgrade Node resolver must remain zero-subprocess (non-blocking)`
  );

  return api;
}

function makeMockFs({ files = [], dirs = {}, nonExec = [], symlinks = {} } = {}) {
  const fileSet = new Set(files);
  const nonExecSet = new Set(nonExec);
  const resolveTarget = (p) => {
    let cur = p;
    const visited = new Set();
    while (Object.prototype.hasOwnProperty.call(symlinks, cur)) {
      if (visited.has(cur)) {
        const err = new Error(`ELOOP: ${p}`);
        err.code = "ELOOP";
        throw err;
      }
      visited.add(cur);
      cur = symlinks[cur];
    }
    return cur;
  };
  return {
    constants: { X_OK: 1 },
    statSync(p) {
      let target;
      try {
        target = resolveTarget(p);
      } catch {
        return undefined;
      }
      if (fileSet.has(target)) return { isFile: () => true };
      if (Object.prototype.hasOwnProperty.call(dirs, target)) return { isFile: () => false };
      return undefined;
    },
    accessSync(p) {
      const target = resolveTarget(p);
      if (!fileSet.has(target) || nonExecSet.has(p) || nonExecSet.has(target)) {
        const err = new Error(`EACCES: ${p}`);
        err.code = "EACCES";
        throw err;
      }
    },
    realpathSync(p) {
      const target = resolveTarget(p);
      if (fileSet.has(target) || Object.prototype.hasOwnProperty.call(dirs, target)) {
        return target;
      }
      const err = new Error(`ENOENT: ${p}`);
      err.code = "ENOENT";
      throw err;
    },
    readdirSync(p) {
      const target = resolveTarget(p);
      if (Object.prototype.hasOwnProperty.call(dirs, target)) return dirs[target];
      const err = new Error(`ENOENT: ${p}`);
      err.code = "ENOENT";
      throw err;
    }
  };
}

function runUnitSuiteForRepo(repoDir, label) {
  const api = loadDaemonUpgradeHelpers(repoDir, label);

  // Test 1: Deleted Homebrew Cellar execPath after `brew upgrade node && brew cleanup`
  {
    const mockFs = makeMockFs({
      files: ["/opt/homebrew/Cellar/node/26.15.0/bin/node", "/usr/local/bin/node"],
      symlinks: {
        "/opt/homebrew/bin/node": "/opt/homebrew/Cellar/node/26.15.0/bin/node",
        "/opt/homebrew/opt/node/bin/node": "/opt/homebrew/Cellar/node/26.15.0/bin/node"
      }
    });
    const resolved = api.resolveUpgradeNodeExecPath({
      execPath: "/opt/homebrew/Cellar/node/26.14.0_2/bin/node",
      platform: "darwin",
      home: "/Users/test",
      env: { PATH: "/usr/local/bin:/usr/bin:/bin" },
      fsApi: mockFs
    });
    assert.equal(resolved, "/opt/homebrew/bin/node");
  }

  // Test 2: HOMEBREW_NO_INSTALL_CLEANUP=1 + R1 cross-formula symlink hijacking protection
  {
    // 2a: Same formula (`Cellar/node/26.15.0`) -> promotes to stable symlink `/opt/homebrew/bin/node`
    const sameFormulaFs = makeMockFs({
      files: [
        "/opt/homebrew/Cellar/node/26.14.0_2/bin/node",
        "/opt/homebrew/Cellar/node/26.15.0/bin/node"
      ],
      symlinks: {
        "/opt/homebrew/bin/node": "/opt/homebrew/Cellar/node/26.15.0/bin/node",
        "/opt/homebrew/opt/node/bin/node": "/opt/homebrew/Cellar/node/26.15.0/bin/node"
      }
    });
    assert.equal(
      api.resolveUpgradeNodeExecPath({
        execPath: "/opt/homebrew/Cellar/node/26.14.0_2/bin/node",
        platform: "darwin",
        home: "/Users/test",
        env: { PATH: "/opt/homebrew/bin:/usr/bin:/bin" },
        fsApi: sameFormulaFs
      }),
      "/opt/homebrew/bin/node"
    );

    // 2b (R1): `/opt/homebrew/bin/node` force-linked to `node@20`, while `opt/node/bin/node` still points to `Cellar/node/26.15.0`
    const hijackedBinWithOptFs = makeMockFs({
      files: [
        "/opt/homebrew/Cellar/node/26.14.0_2/bin/node",
        "/opt/homebrew/Cellar/node/26.15.0/bin/node",
        "/opt/homebrew/Cellar/node@20/20.18.0/bin/node"
      ],
      symlinks: {
        "/opt/homebrew/bin/node": "/opt/homebrew/Cellar/node@20/20.18.0/bin/node",
        "/opt/homebrew/opt/node/bin/node": "/opt/homebrew/Cellar/node/26.15.0/bin/node"
      }
    });
    assert.equal(
      api.resolveUpgradeNodeExecPath({
        execPath: "/opt/homebrew/Cellar/node/26.14.0_2/bin/node",
        platform: "darwin",
        home: "/Users/test",
        env: { PATH: "/opt/homebrew/bin:/usr/bin:/bin" },
        fsApi: hijackedBinWithOptFs
      }),
      "/opt/homebrew/opt/node/bin/node"
    );

    // 2c (R1): `/opt/homebrew/bin/node` force-linked to `node@20` and `opt/node` missing, while old `execPath` is still alive
    const hijackedBinNoOptFs = makeMockFs({
      files: [
        "/opt/homebrew/Cellar/node/26.14.0_2/bin/node",
        "/opt/homebrew/Cellar/node@20/20.18.0/bin/node"
      ],
      symlinks: {
        "/opt/homebrew/bin/node": "/opt/homebrew/Cellar/node@20/20.18.0/bin/node"
      }
    });
    assert.equal(
      api.resolveUpgradeNodeExecPath({
        execPath: "/opt/homebrew/Cellar/node/26.14.0_2/bin/node",
        platform: "darwin",
        home: "/Users/test",
        env: { PATH: "/opt/homebrew/bin:/usr/bin:/bin" },
        fsApi: hijackedBinNoOptFs
      }),
      "/opt/homebrew/Cellar/node/26.14.0_2/bin/node"
    );
  }

  // Test 3: Keg-only Homebrew formula (`node@22`) stays pinned to opt/node@22/bin/node, falls back if uninstalled
  {
    const mockFs = makeMockFs({
      files: [
        "/opt/homebrew/Cellar/node@22/22.15.0/bin/node",
        "/opt/homebrew/Cellar/node/26.15.0/bin/node"
      ],
      symlinks: {
        "/opt/homebrew/opt/node@22/bin/node": "/opt/homebrew/Cellar/node@22/22.15.0/bin/node",
        "/opt/homebrew/bin/node": "/opt/homebrew/Cellar/node/26.15.0/bin/node"
      }
    });
    assert.equal(
      api.resolveUpgradeNodeExecPath({
        execPath: "/opt/homebrew/Cellar/node@22/22.14.0/bin/node",
        platform: "darwin",
        home: "/Users/test",
        env: { PATH: "/opt/homebrew/bin:/usr/bin:/bin" },
        fsApi: mockFs
      }),
      "/opt/homebrew/opt/node@22/bin/node"
    );

    // If node@22 was completely uninstalled (both Cellar/node@22 and opt/node@22 gone), falls back to /opt/homebrew/bin/node
    const mockFsRemoved = makeMockFs({
      files: ["/opt/homebrew/Cellar/node/26.15.0/bin/node"],
      symlinks: {
        "/opt/homebrew/bin/node": "/opt/homebrew/Cellar/node/26.15.0/bin/node"
      }
    });
    assert.equal(
      api.resolveUpgradeNodeExecPath({
        execPath: "/opt/homebrew/Cellar/node@22/22.14.0/bin/node",
        platform: "darwin",
        home: "/Users/test",
        env: { PATH: "/opt/homebrew/bin:/usr/bin:/bin" },
        fsApi: mockFsRemoved
      }),
      "/opt/homebrew/bin/node"
    );
  }

  // Test 4: fnm / legacy ~/.fnm / nvm / mise / asdf / volta pruned version recovery
  {
    const fnmFs = makeMockFs({
      files: ["/Users/test/Library/Application Support/fnm/aliases/default/bin/node"]
    });
    assert.equal(
      api.resolveUpgradeNodeExecPath({
        execPath: "/Users/test/Library/Application Support/fnm/node-versions/v22.14.0/installation/bin/node",
        platform: "darwin",
        home: "/Users/test",
        env: { PATH: "/usr/bin:/bin" },
        fsApi: fnmFs
      }),
      "/Users/test/Library/Application Support/fnm/aliases/default/bin/node"
    );

    const legacyDotFnmFs = makeMockFs({
      files: ["/Users/test/.fnm/aliases/default/bin/node", "/usr/local/bin/node"]
    });
    assert.equal(
      api.resolveUpgradeNodeExecPath({
        execPath: "/Users/test/.fnm/node-versions/v22.14.0/installation/bin/node",
        platform: "darwin",
        home: "/Users/test",
        env: { PATH: "/usr/local/bin:/usr/bin:/bin" },
        fsApi: legacyDotFnmFs
      }),
      "/Users/test/.fnm/aliases/default/bin/node"
    );

    const nvmFs = makeMockFs({
      files: [
        "/Users/test/.nvm/versions/node/v22.15.0/bin/node",
        "/Users/test/.nvm/versions/node/v24.1.0/bin/node",
        "/Users/test/.nvm/versions/node/v20.19.0/bin/node"
      ],
      dirs: {
        "/Users/test/.nvm/versions/node": ["v20.19.0", "v22.15.0", "v24.1.0", "not-a-ver"]
      }
    });
    assert.equal(
      api.resolveUpgradeNodeExecPath({
        execPath: "/Users/test/.nvm/versions/node/v22.14.0/bin/node",
        platform: "darwin",
        home: "/Users/test",
        env: { PATH: "/usr/bin:/bin" },
        fsApi: nvmFs
      }),
      "/Users/test/.nvm/versions/node/v24.1.0/bin/node"
    );

    const miseFs = makeMockFs({
      files: ["/home/dev/.local/share/mise/shims/node"]
    });
    assert.equal(
      api.resolveUpgradeNodeExecPath({
        execPath: "/home/dev/.local/share/mise/installs/node/22.14.0/bin/node",
        platform: "linux",
        home: "/home/dev",
        env: { PATH: "/usr/bin:/bin" },
        fsApi: miseFs
      }),
      "/home/dev/.local/share/mise/shims/node"
    );

    const asdfFs = makeMockFs({
      files: ["/home/dev/.asdf/shims/node", "/usr/bin/node"]
    });
    assert.equal(
      api.resolveUpgradeNodeExecPath({
        execPath: "/home/dev/.asdf/installs/nodejs/22.14.0/bin/node",
        platform: "linux",
        home: "/home/dev",
        env: { PATH: "/usr/bin:/bin" },
        fsApi: asdfFs
      }),
      "/home/dev/.asdf/shims/node"
    );

    const voltaLinuxFs = makeMockFs({
      files: ["/opt/volta-custom/bin/node", "/usr/bin/node"]
    });
    assert.equal(
      api.resolveUpgradeNodeExecPath({
        execPath: "/opt/volta-custom/tools/image/node/22.14.0/bin/node",
        platform: "linux",
        home: "/home/dev",
        env: { PATH: "/usr/bin:/bin" },
        fsApi: voltaLinuxFs
      }),
      "/opt/volta-custom/bin/node"
    );

    const voltaWinFs = makeMockFs({
      files: ["C:\\Users\\dev\\AppData\\Local\\Volta\\bin\\node.exe", "C:\\Program Files\\nodejs\\node.exe"]
    });
    assert.equal(
      api.resolveUpgradeNodeExecPath({
        execPath: "C:\\Users\\dev\\AppData\\Local\\Volta\\tools\\image\\node\\22.14.0\\node.exe",
        platform: "win32",
        home: "C:\\Users\\dev",
        env: { Path: "C:\\Program Files\\nodejs;C:\\Windows\\System32" },
        fsApi: voltaWinFs
      }),
      "C:\\Users\\dev\\AppData\\Local\\Volta\\bin\\node.exe"
    );
  }

  // Test 5: Healthy non-Cellar execPath stays untouched; non-executable files are skipped
  {
    const mockFs = makeMockFs({
      files: ["/opt/custom-node/bin/node", "/opt/homebrew/bin/node"]
    });
    assert.equal(
      api.resolveUpgradeNodeExecPath({
        execPath: "/opt/custom-node/bin/node",
        platform: "darwin",
        home: "/Users/test",
        env: { PATH: "/opt/homebrew/bin:/usr/bin:/bin" },
        fsApi: mockFs
      }),
      "/opt/custom-node/bin/node"
    );

    const nonExecFs = makeMockFs({
      files: ["/opt/homebrew/Cellar/node/26.15.0/bin/node", "/usr/local/bin/node"],
      symlinks: { "/opt/homebrew/bin/node": "/opt/homebrew/Cellar/node/26.15.0/bin/node" },
      nonExec: ["/opt/homebrew/Cellar/node/26.15.0/bin/node"]
    });
    assert.equal(
      api.resolveUpgradeNodeExecPath({
        execPath: "/opt/homebrew/Cellar/node/26.14.0_2/bin/node",
        platform: "darwin",
        home: "/Users/test",
        env: { PATH: "/opt/homebrew/bin:/usr/local/bin" },
        fsApi: nonExecFs
      }),
      "/usr/local/bin/node"
    );
  }

  // Test 6: AG_STABLE_NODE_CANDIDATES, Windows paths (quoted PATH, NVM_SYMLINK, .exe check), and miss fallback
  {
    const overrideFs = makeMockFs({
      files: ["/custom/stable/node", "/opt/homebrew/Cellar/node/26.15.0/bin/node"],
      symlinks: { "/opt/homebrew/bin/node": "/opt/homebrew/Cellar/node/26.15.0/bin/node" }
    });
    assert.equal(
      api.resolveUpgradeNodeExecPath({
        execPath: "/opt/homebrew/Cellar/node/26.14.0_2/bin/node",
        platform: "darwin",
        home: "/Users/test",
        env: { AG_STABLE_NODE_CANDIDATES: "/missing/node:/custom/stable/node" },
        fsApi: overrideFs
      }),
      "/custom/stable/node"
    );

    const winFs = makeMockFs({
      files: ["C:\\Program Files\\nodejs\\node.exe"]
    });
    assert.equal(
      api.resolveUpgradeNodeExecPath({
        execPath: "C:\\Users\\dev\\AppData\\Local\\fnm\\node-versions\\v22.14.0\\installation\\node.exe",
        platform: "win32",
        home: "C:\\Users\\dev",
        env: { Path: '"C:\\Program Files\\nodejs";C:\\Windows\\System32' },
        fsApi: winFs
      }),
      "C:\\Program Files\\nodejs\\node.exe"
    );

    const emptyFs = makeMockFs({ files: [] });
    assert.equal(
      api.resolveUpgradeNodeExecPath({
        execPath: "/opt/homebrew/Cellar/node/26.14.0_2/bin/node",
        platform: "darwin",
        home: "/Users/test",
        env: { PATH: "/usr/bin:/bin" },
        fsApi: emptyFs
      }),
      "/opt/homebrew/Cellar/node/26.14.0_2/bin/node"
    );
  }

  // Test 7: Real filesystem symlinks (dangling, same-formula via /var -> /private/var, and R1 cross-formula hijack)
  if (process.platform !== "win32") {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-daemon-node-resolve-"));
    try {
      const brewRoot = path.join(tmpDir, "homebrew");
      const oldBinDir = path.join(brewRoot, "Cellar", "node", "26.14.0_2", "bin");
      const newBinDir = path.join(brewRoot, "Cellar", "node", "26.15.0", "bin");
      const otherFormulaBinDir = path.join(brewRoot, "Cellar", "node@20", "20.18.0", "bin");
      const brewBinDir = path.join(brewRoot, "bin");
      const optNodeBinDir = path.join(brewRoot, "opt", "node", "bin");
      fs.mkdirSync(oldBinDir, { recursive: true });
      fs.mkdirSync(newBinDir, { recursive: true });
      fs.mkdirSync(otherFormulaBinDir, { recursive: true });
      fs.mkdirSync(brewBinDir, { recursive: true });
      fs.mkdirSync(optNodeBinDir, { recursive: true });

      const oldNode = path.join(oldBinDir, "node");
      const newNode = path.join(newBinDir, "node");
      const node20 = path.join(otherFormulaBinDir, "node");
      fs.writeFileSync(oldNode, "#!/bin/sh\nexit 0\n", { mode: 0o755 });
      fs.writeFileSync(newNode, "#!/bin/sh\nexit 0\n", { mode: 0o755 });
      fs.writeFileSync(node20, "#!/bin/sh\nexit 0\n", { mode: 0o755 });

      const stableLink = path.join(brewBinDir, "node");
      const optLink = path.join(optNodeBinDir, "node");
      const danglingLink = path.join(tmpDir, "dangling-node");
      fs.symlinkSync(newNode, stableLink);
      fs.symlinkSync(newNode, optLink);
      fs.symlinkSync(path.join(brewRoot, "Cellar", "node", "99.0.0", "bin", "node"), danglingLink);

      assert.equal(api.isRunnableNodeBinary(danglingLink, process.platform, fs), false);
      assert.equal(api.isRunnableNodeBinary(stableLink, process.platform, fs), true);

      // 7a: Same-formula promotion works even when tmpDir is under /var -> /private/var symlink
      assert.equal(
        api.resolveUpgradeNodeExecPath({
          execPath: oldNode,
          platform: process.platform,
          home: tmpDir,
          env: { AG_STABLE_NODE_CANDIDATES: danglingLink, PATH: "/nonexistent" },
          fsApi: fs
        }),
        stableLink
      );

      // 7b: R1 cross-formula protection on real filesystem (`bin/node` relinked to `Cellar/node@20/...`)
      fs.unlinkSync(stableLink);
      fs.symlinkSync(node20, stableLink);
      assert.equal(
        api.resolveUpgradeNodeExecPath({
          execPath: oldNode,
          platform: process.platform,
          home: tmpDir,
          env: { PATH: brewBinDir },
          fsApi: fs
        }),
        optLink
      );

      // 7c: R1 when `opt/node/bin/node` is also missing, preserves healthy `oldNode` instead of `node@20`
      fs.unlinkSync(optLink);
      assert.equal(
        api.resolveUpgradeNodeExecPath({
          execPath: oldNode,
          platform: process.platform,
          home: tmpDir,
          env: { PATH: brewBinDir },
          fsApi: fs
        }),
        oldNode
      );

      // 7d: Once `oldNode` is deleted by cleanup, fallback rescues via `stableLink`
      fs.unlinkSync(oldNode);
      assert.equal(
        api.resolveUpgradeNodeExecPath({
          execPath: oldNode,
          platform: process.platform,
          home: tmpDir,
          env: { PATH: brewBinDir },
          fsApi: fs
        }),
        stableLink
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  console.log(`✓ [${label}] Tests 1–7 passed (Cellar promotion, R1 cross-formula guard, keg-only, fnm/.fnm/nvm/mise/asdf/volta, real fs symlinks).`);
}

function getUnusedPort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 59992;
      srv.close(() => resolve(port));
    });
  });
}

async function runIsolatedDaemonOnceSmoke(repoDir, label) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `agy-daemon-smoke-${label}-`));
  try {
    const coreDst = path.join(tmpDir, "core");
    const userDst = path.join(tmpDir, "user");
    fs.mkdirSync(coreDst, { recursive: true });
    fs.mkdirSync(userDst, { recursive: true });
    for (const f of ["daemon.mjs", "runtime.js", "theme.css", "i18n.json", "manifest.json"]) {
      const src = path.join(repoDir, "core", f);
      if (fs.existsSync(src)) fs.copyFileSync(src, path.join(coreDst, f));
    }
    const unusedPort = await getUnusedPort();
    fs.writeFileSync(
      path.join(userDst, "config.json"),
      JSON.stringify({ enabled: true, cdpPorts: [unusedPort], cdpAutoRelaunch: false }, null, 2)
    );
    const res = spawnSync(
      process.execPath,
      ["--disable-warning=ExperimentalWarning", path.join(coreDst, "daemon.mjs"), "--once"],
      {
        cwd: tmpDir,
        encoding: "utf8",
        timeout: 15000,
        env: { ...process.env, HOME: tmpDir, USERPROFILE: tmpDir }
      }
    );
    assert.equal(res.status, 0, `[${label}] daemon.mjs --once exited with ${res.status}: ${res.stderr}`);
    console.log(`✓ [${label}] Test 8 passed: real subprocess daemon.mjs --once exited cleanly (code 0).`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

const targets = [{ dir: CN_ROOT, label: "zh-CN" }];
if (fs.existsSync(path.join(EN_ROOT, "core", "daemon.mjs"))) {
  targets.push({ dir: EN_ROOT, label: "en" });
}

for (const t of targets) {
  runUnitSuiteForRepo(t.dir, t.label);
  await runIsolatedDaemonOnceSmoke(t.dir, t.label);
}

console.log(`PASS verify-daemon-upgrade-node: all checks passed across ${targets.map((t) => t.label).join(" + ")}.`);
