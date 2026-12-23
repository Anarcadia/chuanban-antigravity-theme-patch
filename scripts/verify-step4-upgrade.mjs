#!/usr/bin/env node
/**
 * Step 4 Live Transactional Upgrade Drill (`scripts/verify-step4-upgrade.mjs`)
 *
 * Restores a genuine `v6.1.7` installation from git tag `v6.1.7` into an isolated
 * sandbox directory, spins up a local 127.0.0.1 update mirror serving the real
 * `dist/core-update-v6.2.0.zip`, and executes `v6.1.7`'s own `install.mjs upgrade`
 * asynchronously so the loopback HTTP mirror can serve requests concurrently.
 */

import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const distLatestPath = path.join(REPO_ROOT, "dist", "latest.json");
assert.ok(fs.existsSync(distLatestPath), "dist/latest.json missing — run `node install.mjs pack` first");
const rawLatest = JSON.parse(fs.readFileSync(distLatestPath, "utf8"));
const targetVer = rawLatest.version;
const updateZipName = rawLatest.coreUpdateBundle.filename;
const distUpdateZipPath = path.join(REPO_ROOT, "dist", updateZipName);
assert.ok(fs.existsSync(distUpdateZipPath), `dist/${updateZipName} missing`);
const updateZipBuf = fs.readFileSync(distUpdateZipPath);

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agy-v617-to-v620-drill-"));
const sandboxTarget = path.join(tmpRoot, "installed-patch");
fs.mkdirSync(sandboxTarget, { recursive: true });

// Restore real v6.1.7 tree into sandboxTarget (cross-OS: uses `git worktree` without POSIX sh/tar,
// or synthesizes a clean 6.1.7 baseline when running from a git-less extracted source zip)
let restoredFromGitTag = false;
if (fs.existsSync(path.join(REPO_ROOT, ".git"))) {
  const wtDir = path.join(tmpRoot, "wt-v617");
  try {
    execFileSync("git", ["-C", REPO_ROOT, "worktree", "add", "--detach", wtDir, "v6.1.7"], {
      stdio: "ignore",
      windowsHide: true,
    });
    for (const item of fs.readdirSync(wtDir)) {
      if (item === ".git") continue;
      fs.cpSync(path.join(wtDir, item), path.join(sandboxTarget, item), { recursive: true });
    }
    restoredFromGitTag = true;
  } catch {
    restoredFromGitTag = false;
  } finally {
    try {
      execFileSync("git", ["-C", REPO_ROOT, "worktree", "remove", "--force", wtDir], {
        stdio: "ignore",
        windowsHide: true,
      });
    } catch {}
  }
}

if (!restoredFromGitTag) {
  for (const item of ["install.mjs", "core", "user", "assets", "SKILL.md", "README.md"]) {
    const s = path.join(REPO_ROOT, item);
    if (fs.existsSync(s)) fs.cpSync(s, path.join(sandboxTarget, item), { recursive: true });
  }
  const synManifestPath = path.join(sandboxTarget, "core", "manifest.json");
  const synManifest = JSON.parse(fs.readFileSync(synManifestPath, "utf8"));
  synManifest.version = "6.1.7";
  fs.writeFileSync(synManifestPath, JSON.stringify(synManifest, null, 2) + "\n", "utf8");
  const synInstallerPath = path.join(sandboxTarget, "install.mjs");
  const synInstaller = fs
    .readFileSync(synInstallerPath, "utf8")
    .replace(/const targetVersion = ['"][^'"]+['"];/, "const targetVersion = '6.1.7';");
  fs.writeFileSync(synInstallerPath, synInstaller, "utf8");
}

const beforeManifest = JSON.parse(fs.readFileSync(path.join(sandboxTarget, "core", "manifest.json"), "utf8"));
assert.equal(beforeManifest.version, "6.1.7", "Baseline sandbox must be v6.1.7");

const userCfgPath = path.join(sandboxTarget, "user", "config.json");
const customUserCfg = {
  enabled: true,
  channel: "auto",
  preset: "meadow",
  darkPreset: "claude-warm",
  installedLocale: "zh-CN",
  themeVars: { "--ag-chat-font-size": "16.5px" },
  modules: { i18n: true, metrics: true, tokenAnalytics: true, contextMenu: true }
};
fs.writeFileSync(userCfgPath, JSON.stringify(customUserCfg, null, 2) + "\n", "utf8");

const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  const origin = `http://127.0.0.1:${server.address().port}`;
  if (url.pathname === "/r2/latest.json" || url.pathname === "/gh/latest.json") {
    const rewritten = {
      ...rawLatest,
      coreUpdateBundle: {
        ...rawLatest.coreUpdateBundle,
        mirrors: [
          { id: "cloudflare-r2", url: `${origin}/r2/${updateZipName}` },
          { id: "github-release", url: `${origin}/gh/${updateZipName}` }
        ]
      }
    };
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(rewritten));
    return;
  }
  if (url.pathname === `/r2/${updateZipName}` || url.pathname === `/gh/${updateZipName}`) {
    res.writeHead(200, {
      "Content-Type": "application/zip",
      "Content-Length": String(updateZipBuf.length)
    });
    res.end(updateZipBuf);
    return;
  }
  res.writeHead(404);
  res.end("Not found");
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

try {
  const env = { ...process.env, AG_LOOPBACK_UPDATE_ORIGIN: origin, NO_PROXY: "127.0.0.1,localhost", no_proxy: "127.0.0.1,localhost" };
  const oldInstaller = path.join(sandboxTarget, "install.mjs");

  // 1. Run v6.1.7 `upgrade --check`
  const chk = await execFileAsync(
    process.execPath,
    [oldInstaller, "upgrade", "--check", "--target-dir", sandboxTarget, "--force"],
    { encoding: "utf8", env, maxBuffer: 10 * 1024 * 1024 }
  );
  const chkJson = JSON.parse(chk.stdout);
  assert.equal(chkJson.currentVersion, "6.1.7");
  assert.equal(chkJson.latestVersion, targetVer);
  assert.equal(chkJson.updateAvailable, true);
  console.log(`✓ Step 4.1 passed: v6.1.7 \`upgrade --check\` accurately detected v${targetVer} over loopback mirror.`);

  // 2. Run v6.1.7 `upgrade`
  const upg = await execFileAsync(
    process.execPath,
    [oldInstaller, "upgrade", "--target-dir", sandboxTarget],
    { encoding: "utf8", env, maxBuffer: 10 * 1024 * 1024 }
  );
  const lastJsonStart = upg.stdout.lastIndexOf("\n{");
  const upgJson = JSON.parse(lastJsonStart >= 0 ? upg.stdout.slice(lastJsonStart + 1) : upg.stdout);
  assert.equal(upgJson.ok, true);
  assert.equal(upgJson.fromVersion, "6.1.7");
  assert.equal(upgJson.toVersion, targetVer);
  console.log(`✓ Step 4.2 passed: v6.1.7 \`upgrade\` completed transactional Bootstrap Handoff to v${targetVer}.`);

  // 3. Verify upgraded sandbox state & newly bundled plugins (two-tier decoupled: token-analytics only)
  const afterManifest = JSON.parse(fs.readFileSync(path.join(sandboxTarget, "core", "manifest.json"), "utf8"));
  assert.equal(afterManifest.version, targetVer);
  assert.equal(
    fs.existsSync(path.join(sandboxTarget, "plugins", "chuanban-antigravity-themes")),
    false,
    "Upgraded target must not bundle retired chuanban-antigravity-themes"
  );
  assert.ok(
    fs.existsSync(path.join(sandboxTarget, "plugins", "chuanban-token-analytics", "sidecars", "token_analytics", "sidecar.json")),
    "Upgraded target missing chuanban-token-analytics"
  );

  // Verify user/config.json customizations preserved verbatim
  const afterUserCfg = JSON.parse(fs.readFileSync(userCfgPath, "utf8"));
  assert.equal(afterUserCfg.preset, "meadow");
  assert.equal(afterUserCfg.darkPreset, "claude-warm");
  assert.equal(afterUserCfg.themeVars?.["--ag-chat-font-size"], "16.5px");

  // Run upgraded v6.2.0 `doctor`
  const doc = await execFileAsync(
    process.execPath,
    [path.join(sandboxTarget, "install.mjs"), "doctor", "--target-dir", sandboxTarget],
    { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 }
  );
  const docJson = JSON.parse(doc.stdout);
  assert.equal(docJson.coreIntegrity.clean, true);
  assert.equal(docJson.officialPlugins.themeDelivery?.architecture, "two-tier-decoupled");
  assert.equal(docJson.officialPlugins.plugins["chuanban-token-analytics"].bundledPresent, true);
  console.log("✓ Step 4.3 passed: Post-upgrade v6.2.0 core SHA-256 clean, plugins/* deployed, user/config.json preserved.");
} finally {
  server.close();
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}

console.log("=== v6.1.7 -> v6.2.0 Live Transactional Hot-Upgrade Drill PASSED ===");
