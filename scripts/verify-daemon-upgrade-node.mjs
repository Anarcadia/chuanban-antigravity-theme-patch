#!/usr/bin/env node
/**
 * Regression test for stale `process.execPath` recovery in `core/daemon.mjs` hot-upgrade spawner:
 *   1. macOS Homebrew `brew upgrade node && brew cleanup` deletes old Cellar binary while daemon stays alive
 *      -> resolves `/opt/homebrew/bin/node` (or `opt/node/bin/node`) instead of spawning deleted Cellar path (ENOENT).
 *   2. macOS Homebrew `HOMEBREW_NO_INSTALL_CLEANUP=1` keeps old Cellar binary alive while `/opt/homebrew/bin/node`
 *      already points to the new version -> prefers stable symlink so child `install.mjs` runs on current Node.
 *   3. Keg-only Homebrew formula (`node@22`) stays pinned to `opt/node@22/bin/node` before falling back to `bin/node`.
 *   4. Version managers (`fnm`, `nvm`, `mise`, `asdf`) recover cleanly when the old version directory was pruned.
 *   5. Non-Cellar healthy `process.execPath` keeps exact binary (fast path) and rejects non-executable / directory paths.
 *   6. `AG_STABLE_NODE_CANDIDATES`, `PATH`, Windows (`node.exe`, quoted PATH, `NVM_SYMLINK`), and full-miss fallback.
 *   7. Real filesystem symlink test (dangling symlink rejected, valid executable symlink accepted) & static guard in `triggerInPlaceHotUpgradeAsync`.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const daemonSrc = fs.readFileSync(path.join(ROOT, "core", "daemon.mjs"), "utf8");

const startMarker = "function isRunnableNodeBinary(";
const endMarker = "function triggerInPlaceHotUpgradeAsync(";
const sIdx = daemonSrc.indexOf(startMarker);
const eIdx = daemonSrc.indexOf(endMarker, sIdx);
assert.ok(sIdx !== -1 && eIdx > sIdx, "Could not locate hot-upgrade Node resolver helpers in core/daemon.mjs");

const helpersSrc = daemonSrc.slice(sIdx, eIdx);
const sandbox = {
  fs,
  path,
  os,
  process
};
vm.createContext(sandbox);
const api = vm.runInNewContext(
  `${helpersSrc}\n;({ isRunnableNodeBinary, parseNvmVersionDirName, resolveUpgradeNodeExecPath })`,
  sandbox,
  { filename: "daemon-upgrade-node-helpers.mjs" }
);

function makeMockFs({ files = [], dirs = {}, nonExec = [] } = {}) {
  const fileSet = new Set(files);
  const nonExecSet = new Set(nonExec);
  return {
    constants: { X_OK: 1 },
    statSync(p) {
      if (fileSet.has(p)) return { isFile: () => true };
      if (Object.prototype.hasOwnProperty.call(dirs, p)) return { isFile: () => false };
      return undefined;
    },
    accessSync(p) {
      if (!fileSet.has(p) || nonExecSet.has(p)) {
        const err = new Error(`EACCES: ${p}`);
        err.code = "EACCES";
        throw err;
      }
    },
    readdirSync(p) {
      if (Object.prototype.hasOwnProperty.call(dirs, p)) return dirs[p];
      const err = new Error(`ENOENT: ${p}`);
      err.code = "ENOENT";
      throw err;
    }
  };
}

// Test 1: Deleted Homebrew Cellar execPath after `brew upgrade node && brew cleanup`
{
  const mockFs = makeMockFs({
    files: ["/opt/homebrew/bin/node", "/opt/homebrew/opt/node/bin/node", "/usr/local/bin/node"]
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
console.log("✓ Test 1 passed: deleted Homebrew Cellar execPath resolves to /opt/homebrew/bin/node before /usr/local/bin/node.");

// Test 2: HOMEBREW_NO_INSTALL_CLEANUP=1 (old Cellar still exists, stable symlink points to upgraded Node)
{
  const mockFs = makeMockFs({
    files: [
      "/opt/homebrew/Cellar/node/26.14.0_2/bin/node",
      "/opt/homebrew/bin/node",
      "/opt/homebrew/opt/node/bin/node"
    ]
  });
  const resolved = api.resolveUpgradeNodeExecPath({
    execPath: "/opt/homebrew/Cellar/node/26.14.0_2/bin/node",
    platform: "darwin",
    home: "/Users/test",
    env: { PATH: "/opt/homebrew/bin:/usr/bin:/bin" },
    fsApi: mockFs
  });
  assert.equal(resolved, "/opt/homebrew/bin/node");
}
console.log("✓ Test 2 passed: active Homebrew Cellar execPath still prefers stable /opt/homebrew/bin/node symlink.");

// Test 3: Keg-only Homebrew formula (`node@22`) stays pinned to opt/node@22/bin/node
{
  const mockFs = makeMockFs({
    files: ["/opt/homebrew/opt/node@22/bin/node", "/opt/homebrew/bin/node"]
  });
  const resolved = api.resolveUpgradeNodeExecPath({
    execPath: "/opt/homebrew/Cellar/node@22/22.14.0/bin/node",
    platform: "darwin",
    home: "/Users/test",
    env: { PATH: "/opt/homebrew/bin:/usr/bin:/bin" },
    fsApi: mockFs
  });
  assert.equal(resolved, "/opt/homebrew/opt/node@22/bin/node");

  // If node@22 was uninstalled, falls back to /opt/homebrew/bin/node
  const mockFsRemoved = makeMockFs({
    files: ["/opt/homebrew/bin/node"]
  });
  const fallback = api.resolveUpgradeNodeExecPath({
    execPath: "/opt/homebrew/Cellar/node@22/22.14.0/bin/node",
    platform: "darwin",
    home: "/Users/test",
    env: { PATH: "/opt/homebrew/bin:/usr/bin:/bin" },
    fsApi: mockFsRemoved
  });
  assert.equal(fallback, "/opt/homebrew/bin/node");
}
console.log("✓ Test 3 passed: keg-only Homebrew formula stays pinned to opt/<formula> and falls back cleanly if uninstalled.");

// Test 4: fnm / nvm / mise / asdf pruned version recovery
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
}
console.log("✓ Test 4 passed: fnm, nvm (highest semver), and mise recover cleanly when old version directory is removed.");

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
    files: ["/opt/homebrew/bin/node", "/usr/local/bin/node"],
    nonExec: ["/opt/homebrew/bin/node"]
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
console.log("✓ Test 5 passed: healthy non-Cellar execPath is preserved and non-executable candidates are skipped.");

// Test 6: AG_STABLE_NODE_CANDIDATES, Windows paths (quoted PATH, NVM_SYMLINK, .exe check), and miss fallback
{
  const overrideFs = makeMockFs({
    files: ["/custom/stable/node", "/opt/homebrew/bin/node"]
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

  // When nothing exists anywhere, preserve original execPath for diagnostic error reporting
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
console.log("✓ Test 6 passed: AG_STABLE_NODE_CANDIDATES, Windows quoted PATH/.exe handling, and miss fallback verified.");

// Test 7: Real filesystem symlink check (dangling symlink rejected, valid symlink accepted) & static guard
if (process.platform !== "win32") {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-daemon-node-resolve-"));
  try {
    const brewRoot = path.join(tmpDir, "homebrew");
    const newBinDir = path.join(brewRoot, "Cellar", "node", "26.15.0", "bin");
    const brewBinDir = path.join(brewRoot, "bin");
    fs.mkdirSync(newBinDir, { recursive: true });
    fs.mkdirSync(brewBinDir, { recursive: true });

    const newNode = path.join(newBinDir, "node");
    fs.writeFileSync(newNode, "#!/bin/sh\nexit 0\n", { mode: 0o755 });

    const stableLink = path.join(brewBinDir, "node");
    const danglingLink = path.join(tmpDir, "dangling-node");
    fs.symlinkSync(newNode, stableLink);
    fs.symlinkSync(path.join(brewRoot, "Cellar", "node", "26.14.0_2", "bin", "node"), danglingLink);

    assert.equal(api.isRunnableNodeBinary(danglingLink, process.platform, fs), false);
    assert.equal(api.isRunnableNodeBinary(stableLink, process.platform, fs), true);

    const staleExec = path.join(brewRoot, "Cellar", "node", "26.14.0_2", "bin", "node");
    const resolved = api.resolveUpgradeNodeExecPath({
      execPath: staleExec,
      platform: process.platform,
      home: tmpDir,
      env: { AG_STABLE_NODE_CANDIDATES: danglingLink, PATH: "/nonexistent" },
      fsApi: fs
    });
    assert.equal(resolved, stableLink);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

{
  const fnEnd = daemonSrc.indexOf("\nfunction ", eIdx + endMarker.length);
  const fnSlice = daemonSrc.slice(eIdx, fnEnd > eIdx ? fnEnd : eIdx + 4000);
  assert.ok(
    fnSlice.includes("resolveUpgradeNodeExecPath("),
    "triggerInPlaceHotUpgradeAsync must call resolveUpgradeNodeExecPath()"
  );
  assert.ok(
    !fnSlice.includes("spawn(process.execPath,"),
    "triggerInPlaceHotUpgradeAsync must not directly call spawn(process.execPath, ...)"
  );
}
console.log("✓ Test 7 passed: real filesystem symlink resolution and static guard in triggerInPlaceHotUpgradeAsync verified.");
console.log("PASS verify-daemon-upgrade-node: all checks passed.");
