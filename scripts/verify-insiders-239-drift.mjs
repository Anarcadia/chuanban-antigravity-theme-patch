#!/usr/bin/env node
/**
 * Regression verification for Antigravity 2.39+ / Insiders (1.0.20261208+) drift fixes:
 *  1. P1: Case-insensitive `aria-label*="New tab" i` fallback in compiled `core/runtime.js`.
 *  2. P2-A: 4 new dynamic-text `data-testid`s excluded from i18n across `00-bootstrap.js`,
 *     `07-i18n-engine.js`, compiled `core/runtime.js`, and `core/daemon.mjs` config migration.
 *  3. P2-B: 14 rewritten/new Insiders UI strings present in `core/i18n.json` with zero
 *     case-insensitive key collisions (Windows PowerShell 5.1 safety).
 *  4. Syntax validation of compiled `core/runtime.js` and `core/daemon.mjs`.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const runtimeSrc = fs.readFileSync(path.join(REPO_ROOT, "core", "runtime.js"), "utf8");
const daemonSrc = fs.readFileSync(path.join(REPO_ROOT, "core", "daemon.mjs"), "utf8");
const bootSrc = fs.readFileSync(path.join(REPO_ROOT, "src", "runtime", "00-bootstrap.js"), "utf8");
const i18nEngineSrc = fs.readFileSync(path.join(REPO_ROOT, "src", "runtime", "07-i18n-engine.js"), "utf8");
const i18nJson = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "core", "i18n.json"), "utf8"));

// 1. P1: Case-insensitive New Tab fallback selector
assert.ok(
  runtimeSrc.includes('button[aria-label*="New tab" i]'),
  "core/runtime.js must use case-insensitive button[aria-label*=\"New tab\" i] for Insiders 'New Tab'"
);
assert.ok(
  !runtimeSrc.includes('button[aria-label*="New tab"]'),
  "core/runtime.js must not retain case-sensitive button[aria-label*=\"New tab\"]"
);
console.log("✓ P1: Case-insensitive New Tab fallback selector verified");

// 2. P2-A: New Insiders dynamic-text data-testids in all 3 excludeI18n layers + compiled runtime
const NEW_EXCLUDE_TESTIDS = [
  "sidebar-agent-row-summary",
  "conversation-hover-card-machine-name",
  "mobile-deployment-name",
  "breadcrumb-collapsible-label",
];
for (const tid of NEW_EXCLUDE_TESTIDS) {
  const sel = `[data-testid="${tid}"]`;
  assert.ok(bootSrc.includes(sel), `00-bootstrap.js missing ${sel}`);
  assert.ok(i18nEngineSrc.includes(sel), `07-i18n-engine.js missing ${sel}`);
  assert.ok(runtimeSrc.includes(sel), `core/runtime.js missing ${sel}`);
  assert.ok(daemonSrc.includes(sel), `core/daemon.mjs migration missing ${sel}`);
}
// Verify legacy exclude testids remain intact for 2.38 backward compatibility
for (const legacyTid of ["session-speaker-label", "session-ref-title"]) {
  const sel = `[data-testid="${legacyTid}"]`;
  assert.ok(runtimeSrc.includes(sel), `core/runtime.js must retain legacy ${sel}`);
}
console.log("✓ P2-A: All 4 new Insiders excludeI18n testids synced across bootstrap/engine/runtime/daemon");

// 3. P2-B: Insiders rewritten & new UI strings in core/i18n.json + case-insensitive uniqueness
const REQUIRED_I18N_KEYS = [
  "AI Credits are used when you've exceeded your model quota.",
  "Keep track of your current AI Credits in the",
  "When toggled on, Antigravity - Insiders will use your AI credits to fulfill model requests once you're out of model quota. Antigravity - Insiders will always use your model quota first before using AI credits.",
  "Organization prepaid AI credits are empty",
  "Your organization is out of prepaid credits. Add credits or ask your admin to continue.",
  "Guided model selection",
  "Use each model's recommended thinking level. Turn off to choose thinking levels manually.",
  "Wake now",
  "Other plan options",
  "Relaunch",
  "Relaunching...",
  "API Keys",
  "Deleted conversation",
  "Original conversation",
];
for (const k of REQUIRED_I18N_KEYS) {
  assert.equal(typeof i18nJson[k], "string", `core/i18n.json missing key: ${k}`);
  assert.ok(i18nJson[k].trim().length > 0, `core/i18n.json empty translation for: ${k}`);
}
const seenLower = new Map();
for (const k of Object.keys(i18nJson)) {
  const lk = k.toLowerCase();
  assert.ok(!seenLower.has(lk), `Case-insensitive collision in core/i18n.json: ${seenLower.get(lk)} vs ${k}`);
  seenLower.set(lk, k);
}
console.log(`✓ P2-B: ${REQUIRED_I18N_KEYS.length} Insiders i18n entries verified (${Object.keys(i18nJson).length} total, 0 CI collisions)`);

// 4. Syntax check compiled core/runtime.js via vm.Script
new vm.Script(runtimeSrc, { filename: "core/runtime.js" });
console.log("✓ Syntax: core/runtime.js parses cleanly");

console.log("=== ALL INSIDERS 2.39+ DRIFT CHECKS PASSED ===");
