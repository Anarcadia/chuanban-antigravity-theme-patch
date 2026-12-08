#!/usr/bin/env node
/**
 * Regression suite for Issue #81 (legacy ghang quota block cleanup & daemon memory filter),
 * F-W6310-1 (undefined `log()` crash in core/daemon.mjs), and F-W6310-2 (sidebar quota card
 * hover ridge & tactile press CSS specificity).
 *
 * Runs real `node core/daemon.mjs --once` subprocesses inside isolated temporary sandboxes
 * for both CN (`chuanban-antigravity-theme-patch`) and EN (`chuanban-antigravity-theme`,
 * when present alongside CN), ensuring zero interaction with live Antigravity windows.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CN_ROOT = path.resolve(__dirname, "..");
const EN_ROOT = path.resolve(CN_ROOT, "..", "chuanban-antigravity-theme");

const SAMPLE_LEGACY_CSS = [
  "/* user own custom rule */",
  ":root { --user-keep-css: 1; }",
  "",
  "/* __AG_PLUGIN_QUOTA_BAR_START__ */",
  "#ag-sidebar-quota-wrap { outline: 9px solid red !important; }",
  "/* __AG_PLUGIN_QUOTA_BAR_END__ */",
  ""
].join("\n");

const SAMPLE_LEGACY_JS = [
  "// user own custom script",
  "window.__USER_KEEP_JS__ = true;",
  "",
  "/* __AG_PLUGIN_QUOTA_BAR_START__ */",
  "window.__LEGACY_GHANG_QUOTA__ = true;",
  "/* __AG_PLUGIN_QUOTA_BAR_END__ */",
  ""
].join("\n");

function getUnusedPort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 59991;
      srv.close(() => resolve(port));
    });
  });
}

function checkStaticDaemonNoUndefinedLog(repoDir, label) {
  const daemonPath = path.join(repoDir, "core", "daemon.mjs");
  const src = fs.readFileSync(daemonPath, "utf8");
  const matches = [];
  const lines = src.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*\/\//.test(line) || /^\s*\*/.test(line)) continue;
    if (/(^|[^A-Za-z0-9_.$])log\s*\(/.test(line)) {
      matches.push(`L${i + 1}: ${line.trim()}`);
    }
  }
  assert.equal(
    matches.length,
    0,
    `${label}: unexpected bare log(...) call(s) in core/daemon.mjs:\n${matches.join("\n")}`
  );
  console.log(`✓ Static guard passed [${label}]: 0 undefined bare log(...) calls in core/daemon.mjs`);
}

function runRealDaemonSandbox(repoDir, label, unusedPort) {
  const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), `ag-fw6310-1-${label}-`));
  const sandboxCore = path.join(sandboxRoot, "core");
  const sandboxUser = path.join(sandboxRoot, "user");
  const sandboxTmp = path.join(sandboxRoot, "tmp");
  fs.mkdirSync(sandboxCore, { recursive: true });
  fs.mkdirSync(sandboxUser, { recursive: true });
  fs.mkdirSync(sandboxTmp, { recursive: true });

  try {
    for (const file of ["daemon.mjs", "runtime.js", "theme.css", "i18n.json", "manifest.json"]) {
      fs.copyFileSync(path.join(repoDir, "core", file), path.join(sandboxCore, file));
    }

    const fakePortFile = path.join(sandboxRoot, "DevToolsActivePort.missing");
    fs.writeFileSync(
      path.join(sandboxUser, "config.json"),
      JSON.stringify(
        {
          enabled: true,
          channel: "stable",
          portFile: fakePortFile,
          fallbackPort: unusedPort,
          modules: {
            customCss: true,
            customJs: true
          }
        },
        null,
        2
      ) + "\n",
      "utf8"
    );
    fs.writeFileSync(path.join(sandboxUser, "custom.css"), SAMPLE_LEGACY_CSS, "utf8");
    fs.writeFileSync(path.join(sandboxUser, "custom.js"), SAMPLE_LEGACY_JS, "utf8");

    const env = {
      ...process.env,
      TMPDIR: sandboxTmp,
      TEMP: sandboxTmp,
      TMP: sandboxTmp
    };

    const res = spawnSync(
      process.execPath,
      [
        path.join(sandboxCore, "daemon.mjs"),
        "--once",
        "--channel",
        "stable",
        "--port-file",
        fakePortFile
      ],
      {
        cwd: sandboxRoot,
        env,
        encoding: "utf8",
        timeout: 20000
      }
    );

    const combined = `${res.stdout || ""}\n${res.stderr || ""}`;
    assert.equal(
      res.status,
      0,
      `${label}: real daemon.mjs --once exited with ${res.status}\n${combined}`
    );
    assert.ok(
      !/ReferenceError/i.test(combined),
      `${label}: daemon output contained ReferenceError:\n${combined}`
    );

    const warnMatches = combined.match(
      /\[Daemon\] Ignored legacy user\/custom quota block\(s\) in memory \(css=1, js=1\)/g
    );
    assert.equal(
      warnMatches ? warnMatches.length : 0,
      1,
      `${label}: expected exactly 1 legacy quota warning on console.warn, got:\n${combined}`
    );

    const daemonLogPath = path.join(sandboxTmp, "ag-theme-daemon.log");
    assert.ok(fs.existsSync(daemonLogPath), `${label}: expected daemon log file at ${daemonLogPath}`);
    const daemonLog = fs.readFileSync(daemonLogPath, "utf8");
    assert.ok(
      daemonLog.includes("WARN [Daemon] Ignored legacy user/custom quota block(s) in memory (css=1, js=1)"),
      `${label}: expected WARN notice persisted in ag-theme-daemon.log, got:\n${daemonLog}`
    );

    console.log(
      `✓ F-W6310-1 live subprocess passed [${label}]: daemon --once exit=0, warnCount=1, persisted to ag-theme-daemon.log`
    );
  } finally {
    fs.rmSync(sandboxRoot, { recursive: true, force: true });
  }
}

function checkQuotaButtonSpecificity(cssPath, label) {
  const css = fs.readFileSync(cssPath, "utf8");
  const requiredSelectors = [
    "#ag-sidebar-quota-wrap #ag-sidebar-quota-btn:hover::before",
    "#ag-sidebar-quota-wrap #ag-sidebar-quota-btn:hover::after",
    '#ag-sidebar-quota-wrap #ag-sidebar-quota-btn[aria-expanded="true"]::after',
    "#ag-sidebar-quota-wrap #ag-sidebar-quota-btn:active",
    '#ag-sidebar-quota-wrap #ag-sidebar-quota-btn[data-pressed="1"]',
    "#ag-sidebar-quota-wrap #ag-sidebar-quota-btn:active::after",
    '#ag-sidebar-quota-wrap #ag-sidebar-quota-btn[data-pressed="1"]::after'
  ];
  for (const sel of requiredSelectors) {
    assert.ok(css.includes(sel), `${label}: missing specificity-guarded selector "${sel}"`);
  }

  const forbiddenUnscoped = [
    /^#ag-sidebar-quota-btn:hover::before\b/m,
    /^#ag-sidebar-quota-btn:hover::after\b/m,
    /^#ag-sidebar-quota-btn\[aria-expanded="true"\]::after\b/m,
    /^#ag-sidebar-quota-btn:active\b/m,
    /^#ag-sidebar-quota-btn\[data-pressed="1"\]/m
  ];
  for (const re of forbiddenUnscoped) {
    assert.ok(!re.test(css), `${label}: found shadowed unscoped selector matching ${re}`);
  }
  console.log(`✓ F-W6310-2 CSS specificity guard passed [${label}]`);
}

console.log("=== Verify Legacy Quota Cleanup (Issue #81 / F-W6310-1 / F-W6310-2) ===");
const unusedPort = await getUnusedPort();

checkStaticDaemonNoUndefinedLog(CN_ROOT, "CN");
runRealDaemonSandbox(CN_ROOT, "CN", unusedPort);
checkQuotaButtonSpecificity(path.join(CN_ROOT, "src", "styles", "05-sidebar-quota.css"), "CN src");
checkQuotaButtonSpecificity(path.join(CN_ROOT, "core", "theme.css"), "CN core");

if (fs.existsSync(path.join(EN_ROOT, "core", "daemon.mjs"))) {
  checkStaticDaemonNoUndefinedLog(EN_ROOT, "EN");
  runRealDaemonSandbox(EN_ROOT, "EN", unusedPort);
  checkQuotaButtonSpecificity(path.join(EN_ROOT, "core", "theme.css"), "EN core");
} else {
  console.log("ℹ EN sibling repo not found; skipped EN checks");
}

console.log("=== All Legacy Quota Cleanup & Specificity Checks Passed ===");
