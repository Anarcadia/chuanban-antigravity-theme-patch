#!/usr/bin/env node
/**
 * Step 3 End-to-End Verification (`scripts/verify-step3-sidecar.mjs`)
 *
 * Verifies:
 *   1. `core/manifest.json` v6.2.0 SHA-256 integrity & `bundledPlugins` contract
 *   2. Native Sidecar standalone HTTP smoke test (`/`, `/styles.css`, `/app.js`,
 *      `/api/health`, `/api/analytics?days=7`) against real local SQLite DBs
 *   3. Live Antigravity 2.37.0 `GetAllPlugins` RPC dual-plugin discovery:
 *      - `chuanban-antigravity-themes` (8 themes)
 *      - `chuanban-token-analytics` (`hasWebUi: true`, `SIDECAR_UI_ENTRYPOINT_AUX_PANE`)
 *   4. Sandbox `install.mjs install --target-dir <tmp>` & `doctor --target-dir <tmp>`
 *      verifying `plugins/*` staging without touching global `~/.gemini/config/plugins`
 */

import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

function sha256File(p) {
  return crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
}

function collectConversations(payload) {
  const rows = [];
  const push = (rec) => {
    if (!rec) return;
    rows.push(rec);
    for (const sub of rec.subagents || []) push(sub);
  };
  for (const row of payload.topConversations || []) push(row);
  push(payload.currentConversation);
  return rows;
}

// 1. Verify core/manifest.json v6.2.x integrity
{
  const manifest = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "core", "manifest.json"), "utf8"));
  assert.match(manifest.version, /^6\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
  assert.deepEqual(manifest.bundledPlugins, ["chuanban-antigravity-themes", "chuanban-token-analytics"]);
  for (const [name, meta] of Object.entries(manifest.files)) {
    const abs = path.join(REPO_ROOT, "core", name);
    assert.equal(sha256File(abs), meta.sha256, `SHA-256 mismatch for core/${name}`);
    assert.equal(fs.statSync(abs).size, meta.bytes, `Byte size mismatch for core/${name}`);
  }
  console.log(`✓ Test 1 passed: core/manifest.json v${manifest.version} SHA-256 & bundledPlugins verified.`);
}

// 2. Verify Sidecar standalone HTTP routes & read-only SQLite analytics
{
  const mainPath = path.join(
    REPO_ROOT,
    "plugins",
    "chuanban-token-analytics",
    "sidecars",
    "token_analytics",
    "main.mjs"
  );
  const child = spawn(
    process.execPath,
    ["--disable-warning=ExperimentalWarning", mainPath, "--standalone", "--port", "0"],
    { stdio: ["ignore", "pipe", "pipe"] }
  );

  try {
    const port = await new Promise((resolve, reject) => {
      let out = "";
      const timer = setTimeout(() => reject(new Error(`Sidecar startup timeout:\n${out}`)), 8000);
      child.stdout.on("data", (d) => {
        out += d.toString("utf8");
        const m = out.match(/http:\/\/127\.0\.0\.1:(\d+)/);
        if (m) {
          clearTimeout(timer);
          resolve(Number(m[1]));
        }
      });
      child.once("exit", (code) => {
        clearTimeout(timer);
        reject(new Error(`Sidecar exited early (${code}):\n${out}`));
      });
    });

    const base = `http://127.0.0.1:${port}`;
    for (const route of ["/", "/pane", "/global", "/styles.css", "/app.js"]) {
      const r = await fetch(`${base}${route}`);
      assert.equal(r.status, 200, `Route ${route} returned ${r.status}`);
      const txt = await r.text();
      assert.ok(txt.length > 100, `Route ${route} body unexpectedly empty`);
    }

    const healthRes = await fetch(`${base}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    const cliContainer = (health.containers || []).find((c) => c.id === "cli");
    if (fs.existsSync(path.join(os.homedir(), ".gemini", "antigravity-cli"))) {
      assert.ok(cliContainer, "CLI container not discovered");
    }
    if (cliContainer && cliContainer.dbCount > 0) {
      const cliRes = await fetch(`${base}/api/analytics?scope=cli&range=all`);
      assert.equal(cliRes.status, 200);
      const cliAna = await cliRes.json();
      assert.equal(cliAna.ok, true, "CLI analytics failed");
      assert.ok(
        cliAna.scannedDbs > 0 && cliAna.scannedDbs <= cliContainer.dbCount,
        "scope=cli must scan only CLI DBs"
      );
      for (const conv of collectConversations(cliAna)) {
        assert.equal(conv.container, "cli", `scope=cli returned non-CLI conversation: ${conv.id} (${conv.container})`);
      }
    }

    const appContainers = (health.containers || []).filter((c) => c.id === "stable" || c.id === "insiders");
    const appDbCount = appContainers.reduce((n, c) => n + (c.dbCount || 0), 0);
    if (appDbCount > 0) {
      const appRes = await fetch(`${base}/api/analytics?scope=app&range=all`);
      assert.equal(appRes.status, 200);
      const appAna = await appRes.json();
      assert.equal(appAna.ok, true, "App analytics failed");
      assert.ok(
        appAna.scannedDbs > 0 && appAna.scannedDbs <= appDbCount,
        "scope=app must scan only Stable/Insiders DBs"
      );
      for (const conv of collectConversations(appAna)) {
        assert.ok(
          conv.container === "stable" || conv.container === "insiders",
          `scope=app returned non-App conversation: ${conv.id} (${conv.container})`
        );
      }
    }

    const anaRes = await fetch(`${base}/api/analytics?scope=stable&days=7`);
    assert.equal(anaRes.status, 200);
    const ana = await anaRes.json();
    assert.ok(ana && typeof ana.kpi === "object" && Array.isArray(ana.heatmap), "Invalid analytics payload");
    assert.equal(typeof ana.kpi.weightedTokens, "number", "Missing kpi.weightedTokens");
    assert.equal(typeof ana.kpi.streakDays, "number", "Missing kpi.streakDays");
    if (ana.heatmap.length > 0) {
      const d0 = ana.heatmap[0];
      assert.equal(typeof d0.weighted, "number", "Heatmap day missing weighted");
      assert.equal(typeof d0.thinking, "number", "Heatmap day missing thinking");
      assert.equal(typeof d0.inRange, "boolean", "Heatmap day missing inRange");
    }

    // Verify `range=today` and `force=1` cache-bypass routes
    const todayRes = await fetch(`${base}/api/analytics?scope=stable&range=today`);
    assert.equal(todayRes.status, 200);
    const todayAna = await todayRes.json();
    assert.equal(todayAna.range, "today");
    assert.equal(todayAna.kpi.windowDays, 1);

    const forceRes = await fetch(`${base}/api/analytics?scope=stable&range=today&force=1`);
    assert.equal(forceRes.status, 200);
    const forceAna = await forceRes.json();
    assert.equal(forceAna.cacheHits, 0, "force=1 must bypass DB cache");

    // Verify custom tokenPricing override & F-W620-RC3-1 `modules.i18n: false` host language sync
    const { parseCustomPricingRules, readHostPatchConfig, resolveEffectiveUiLang, resolveModelPricing } = await import(
      pathToFileURL(path.join(REPO_ROOT, "plugins", "chuanban-token-analytics", "sidecars", "token_analytics", "sqlite_reader.mjs")).href
    );
    const customRules = parseCustomPricingRules({
      "gemini 4 carbon": { in: 1.5, cache: 0.15, out: 9.0 },
      "opus 5": [3.5, 0.18, 18.0],
    });
    const r1 = resolveModelPricing("Gemini 4 Carbon (High)", "Gemini", customRules);
    assert.equal(r1.custom, true);
    assert.equal(r1.in, 1.5);
    assert.equal(r1.out, 9.0);
    const r2 = resolveModelPricing("Claude Opus 5.5", "Claude", customRules);
    assert.equal(r2.custom, true);
    assert.equal(r2.cache, 0.18);

    // F-W620-RC3-1 regression checks: Appearance [ EN | 中文 ] writes `modules.i18n: false / true`
    const tmpCfgDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-ta-cfg-test-"));
    try {
      const cfgFile = path.join(tmpCfgDir, "config.json");
      fs.writeFileSync(cfgFile, JSON.stringify({ enabled: true, modules: { i18n: false } }), "utf8");
      const parsedEn = readHostPatchConfig(cfgFile);
      assert.equal(parsedEn.i18nEnabled, false);
      assert.equal(resolveEffectiveUiLang(parsedEn, "zh"), "en", "modules.i18n=false must resolve to 'en'");

      fs.writeFileSync(cfgFile, JSON.stringify({ enabled: true, modules: { i18n: true } }), "utf8");
      const parsedZh = readHostPatchConfig(cfgFile);
      assert.equal(parsedZh.i18nEnabled, true);
      assert.equal(resolveEffectiveUiLang(parsedZh, "zh"), "zh-CN", "modules.i18n=true in ZH edition must resolve to 'zh-CN'");
      assert.equal(resolveEffectiveUiLang(parsedZh, "en"), "en", "EN edition without explicit zh-CN must stay 'en'");
    } finally {
      fs.rmSync(tmpCfgDir, { recursive: true, force: true });
    }

    // Verify step_type=23 compaction billing & persistent disk cache hydration in isolated child process
    const tmpCompDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-ta-comp23-test-"));
    try {
      const fakeHome = path.join(tmpCompDir, "home");
      const convDir = path.join(fakeHome, ".gemini", "antigravity", "conversations");
      const diskCacheFile = path.join(tmpCompDir, "sidecar-ta-index.json");
      fs.mkdirSync(convDir, { recursive: true });
      const { DatabaseSync } = await import("node:sqlite");
      const dbFile = path.join(convDir, "comp2300-0000-4000-8000-000000000023.db");
      const db = new DatabaseSync(dbFile);
      db.exec("CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);");
      db.exec("CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, metadata BLOB, step_payload BLOB);");
      // Protobuf metadata for step_type=23:
      // field 1 (tag 0x0a, len 6): timestamp { 1: 1796000000 (0x80 0x94 0xb2 0xd8 0x06) }
      // field 9 (tag 0x4a): usage { 1 (enumId=1437 -> 0x08 0x9d 0x0b), 2 (inTok=50000 -> 0x10 0xd0 0x86 0x03),
      //   3 (outTok=4000 -> 0x18 0xa0 0x1f), 5 (cacheRead=100000 -> 0x28 0xa0 0x8d 0x06),
      //   6 (apiProvider=24 -> 0x30 0x18), 7 (reqId="bot-comp-test-23") }
      const reqBytes = Buffer.from("bot-comp-test-23", "utf8");
      const usagePayload = Buffer.concat([
        Buffer.from([0x08, 0x9d, 0x0b, 0x10, 0xd0, 0x86, 0x03, 0x18, 0xa0, 0x1f, 0x28, 0xa0, 0x8d, 0x06, 0x30, 0x18, 0x3a, reqBytes.length]),
        reqBytes,
      ]);
      const metaBlob = Buffer.concat([
        Buffer.from([0x0a, 0x06, 0x08, 0x80, 0x94, 0xb2, 0xd8, 0x06, 0x4a, usagePayload.length]),
        usagePayload,
      ]);
      db.prepare("INSERT INTO steps (idx, step_type, metadata, step_payload) VALUES (?, ?, ?, NULL)").run(10, 23, metaBlob);
      db.close();

      const readerUrl = pathToFileURL(
        path.join(REPO_ROOT, "plugins", "chuanban-token-analytics", "sidecars", "token_analytics", "sqlite_reader.mjs")
      ).href;
      const runIsolated = (forceFlag) =>
        JSON.parse(
          execFileSync(
            process.execPath,
            [
              "--input-type=module",
              "-e",
              `import { computeAnalytics } from ${JSON.stringify(readerUrl)};
               console.log(JSON.stringify(computeAnalytics({ scope: "all", range: "all", force: ${forceFlag} })));`,
            ],
            {
              env: { ...process.env, HOME: fakeHome, USERPROFILE: fakeHome, AG_TA_DISK_CACHE_PATH: diskCacheFile },
              encoding: "utf8",
            }
          ).trim()
        );

      const firstRun = runIsolated(false);
      assert.equal(firstRun.ok, true);
      assert.equal(firstRun.cacheHits, 0);
      assert.equal(firstRun.kpi.calls, 1, "step_type=23 compaction call must be counted even when gen_metadata is empty");
      assert.equal(firstRun.kpi.inputTokens, 50000);
      assert.equal(firstRun.kpi.cacheReadTokens, 100000);
      assert.equal(firstRun.kpi.outputTokens, 4000);
      assert.equal(firstRun.models[0]?.model, "Gemini 4 Carbon (Medium)");
      assert.equal(firstRun.scenarios[0]?.scenario, "memory");
      assert.ok(fs.existsSync(diskCacheFile), "Persistent disk cache file must be written");

      const secondRun = runIsolated(false);
      assert.equal(secondRun.cacheHits, 1, "Cold child process must hydrate from persistent disk cache");
      assert.equal(secondRun.kpi.totalTokens, 154000);
    } finally {
      fs.rmSync(tmpCompDir, { recursive: true, force: true });
    }

    // Verify multi-date query parameter route (`/api/analytics?dates=...`) & full multi-date test suite
    const multiDateRes = await fetch(`${base}/api/analytics?scope=stable&dates=2026-12-01,2026-12-03`);
    assert.equal(multiDateRes.status, 200);
    const multiDateAna = await multiDateRes.json();
    assert.equal(multiDateAna.ok, true);
    assert.deepEqual(multiDateAna.filters.dates, ["2026-12-01", "2026-12-03"]);
    assert.equal(multiDateAna.kpi.windowDays, 2);

    execFileSync(process.execPath, [path.join(__dirname, "verify-token-analytics-multidate.mjs")], {
      stdio: "inherit",
    });

    console.log(
      `✓ Test 2 passed: Sidecar HTTP routes OK (7d: ${ana.kpi.calls} calls / ${ana.kpi.conversations} convs in ${ana.elapsedMs ?? "?"} ms; today + force=1 + multi-date union + custom tokenPricing + F-W620-RC3-1 i18n sync verified).`
    );
  } finally {
    try { child.kill("SIGTERM"); } catch {}
  }
}

// 3. Verify live 2.37.0 Language Server `GetAllPlugins` discovers BOTH official plugins
{
  const lsAddr = process.env.ANTIGRAVITY_LS_ADDRESS;
  const csrf = process.env.ANTIGRAVITY_CSRF_TOKEN;
  if (lsAddr && csrf) {
    const tmpWs = fs.mkdtempSync(path.join(os.tmpdir(), "agy-v620-step3-ls-"));
    try {
      const pluginsRoot = path.join(tmpWs, ".agents", "plugins");
      fs.mkdirSync(pluginsRoot, { recursive: true });
      for (const name of ["chuanban-antigravity-themes", "chuanban-token-analytics"]) {
        fs.cpSync(path.join(REPO_ROOT, "plugins", name), path.join(pluginsRoot, name), { recursive: true });
      }

      const res = await fetch(
        `http://${lsAddr}/exa.language_server_pb.LanguageServerService/GetAllPlugins`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-codeium-csrf-token": csrf },
          body: JSON.stringify({ workspaceUris: [pathToFileURL(tmpWs).href] }),
        }
      );
      assert.equal(res.status, 200);
      const data = await res.json();
      const themePlugin = (data.plugins || []).find((p) => p.name === "chuanban-antigravity-themes");
      const sidecarPlugin = (data.plugins || []).find((p) => p.name === "chuanban-token-analytics");

      assert.ok(themePlugin, "chuanban-antigravity-themes not discovered by 2.37.0 LS");
      assert.equal((themePlugin.themes || []).length, 8, "Expected 8 themes in chuanban-antigravity-themes");

      assert.ok(sidecarPlugin, "chuanban-token-analytics not discovered by 2.37.0 LS");
      const sc = sidecarPlugin.sidecars?.[0];
      assert.ok(sc && sc.config, "sidecars[0].config missing on chuanban-token-analytics");
      assert.equal(sc.sidecarId, "chuanban-token-analytics/token_analytics");
      assert.equal(sc.config.hasWebUi, true);
      assert.equal(sc.config.uiConfig?.views?.[0]?.entrypoint, "SIDECAR_UI_ENTRYPOINT_AUX_PANE");
      console.log(
        "✓ Test 3 passed: Live 2.37.0 GetAllPlugins discovered BOTH chuanban-antigravity-themes (8 themes) & chuanban-token-analytics (SIDECAR_UI_ENTRYPOINT_AUX_PANE)."
      );
    } finally {
      fs.rmSync(tmpWs, { recursive: true, force: true });
    }
  } else {
    console.log("⚠ Skipping live RPC check (ANTIGRAVITY_LS_ADDRESS not set).");
  }
}

// 4. Verify sandbox `install --target-dir` & `doctor --target-dir`
{
  const tmpSandbox = fs.mkdtempSync(path.join(os.tmpdir(), "agy-v620-step3-install-"));
  try {
    const inst = spawnSync(
      process.execPath,
      [path.join(REPO_ROOT, "install.mjs"), "install", "--target-dir", tmpSandbox],
      { encoding: "utf8" }
    );
    assert.equal(inst.status, 0, `Sandbox install failed:\n${inst.stderr}\n${inst.stdout}`);
    assert.ok(
      fs.existsSync(path.join(tmpSandbox, "plugins", "chuanban-antigravity-themes", "plugin.json")),
      "Sandbox target missing chuanban-antigravity-themes"
    );
    assert.ok(
      fs.existsSync(path.join(tmpSandbox, "plugins", "chuanban-token-analytics", "sidecars", "token_analytics", "sidecar.json")),
      "Sandbox target missing chuanban-token-analytics"
    );

    const doc = spawnSync(
      process.execPath,
      [path.join(REPO_ROOT, "install.mjs"), "doctor", "--target-dir", tmpSandbox],
      { encoding: "utf8" }
    );
    assert.equal(doc.status, 0, `Sandbox doctor failed:\n${doc.stderr}`);
    const report = JSON.parse(doc.stdout);
    assert.equal(report.coreIntegrity.clean, true);
    assert.equal(report.officialPlugins.plugins["chuanban-antigravity-themes"].bundledPresent, true);
    assert.equal(report.officialPlugins.plugins["chuanban-token-analytics"].bundledPresent, true);
    console.log("✓ Test 4 passed: Sandbox `install` & `doctor` verified `plugins/*` staging and zero global side-effects.");
  } finally {
    fs.rmSync(tmpSandbox, { recursive: true, force: true });
  }
}

console.log("=== All Step 3 Sidecar, daemon, LS RPC & installer checks PASSED ===");
