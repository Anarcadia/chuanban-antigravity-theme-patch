#!/usr/bin/env node
/**
 * Step 1 End-to-End Verification for `plugins/chuanban-antigravity-themes/`
 * & `src/generated/chuanban-themes-bundle.json`
 *
 * 1. Offline contract assertions:
 *    - Pure Layer 1 plugin has all 8 presets (5 light + 3 dark), zero `x_chuanban` leakage,
 *      valid `plugin.json`, all themes <= 65,536 bytes, all wallpaper assets present.
 *    - Layer 3 deterministic bundle matches all 8 themes with `x_chuanban` preserved and
 *      100% legacy preset alias coverage (`morandi`, `absolutely`, `meadow`,
 *      `claude-desktop-purewhite`, `vintage-deep`, `onyx`, `claude-warm`, `forest-night`).
 * 2. Live Antigravity 2.37.0+ Language Server `GetAllPlugins` RPC round-trip:
 *    - Uses explicit `ANTIGRAVITY_LS_ADDRESS` + `ANTIGRAVITY_CSRF_TOKEN` if provided;
 *      otherwise spawns a clean, isolated ephemeral `language_server` child process from
 *      `/Applications/Antigravity.app` (2.37.0) with its own random CSRF token & temp data dir.
 *    - Mounts compiled `plugins/chuanban-antigravity-themes/` into an isolated temp workspace
 *      `.agents/plugins/chuanban-antigravity-themes` and verifies 100% lossless field-by-field
 *      round-trip of all 8 themes × (18 seeds + 18 syntax + wallpapers).
 */

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const PLUGIN_DIR = path.join(REPO_ROOT, "plugins", "chuanban-antigravity-themes");
const BUNDLE_PATH = path.join(REPO_ROOT, "src", "generated", "chuanban-themes-bundle.json");

const REQUIRED_LEGACY_PRESET_IDS = [
  // Light 5 slots + legacy aliases
  "morandi",
  "high-contrast",
  "chuanban-warm-white",
  "absolutely",
  "claude-orange",
  "meadow",
  "qoder",
  "claude-desktop-purewhite",
  "claude-desktop-official",
  "vintage-deep",
  "absoulutely-chuanban",
  // Dark 3 slots
  "onyx",
  "claude-warm",
  "forest-night",
];

function loadJson(p) {
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

async function runOfflineChecks() {
  assert.ok(fs.existsSync(path.join(PLUGIN_DIR, "plugin.json")), "plugin.json missing");
  const meta = loadJson(path.join(PLUGIN_DIR, "plugin.json"));
  assert.equal(meta.name, "chuanban-antigravity-themes");
  assert.match(meta.version, /^6\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);

  const themeFiles = fs
    .readdirSync(path.join(PLUGIN_DIR, "themes"))
    .filter((f) => f.endsWith(".json"))
    .sort();
  assert.equal(themeFiles.length, 8, `Expected 8 themes, got ${themeFiles.length}`);

  const expectedThemes = new Map();
  let lightCount = 0;
  let darkCount = 0;

  for (const f of themeFiles) {
    const abs = path.join(PLUGIN_DIR, "themes", f);
    const bytes = fs.statSync(abs).size;
    assert.ok(bytes <= 65536, `${f} exceeds 64 KiB (${bytes}B)`);
    const t = loadJson(abs);
    assert.equal("x_chuanban" in t, false, `${f} leaked x_chuanban into Layer 1`);
    assert.equal(Object.keys(t.seeds).length, 18, `${f} should have all 18 seeds`);
    assert.equal(Object.keys(t.syntax).length, 18, `${f} should have all 18 syntax keys`);
    if (t.mode === "light") lightCount++;
    if (t.mode === "dark") darkCount++;
    if (t.wallpapers) {
      for (const [slot, wp] of Object.entries(t.wallpapers)) {
        assert.ok(fs.existsSync(path.join(PLUGIN_DIR, wp.src)), `${f} missing wallpaper ${slot}: ${wp.src}`);
      }
    }
    expectedThemes.set(t.id, t);
  }

  assert.equal(lightCount, 5, `Expected 5 light themes, got ${lightCount}`);
  assert.equal(darkCount, 3, `Expected 3 dark themes, got ${darkCount}`);

  const bundle = loadJson(BUNDLE_PATH);
  assert.equal(bundle.schemaVersion, 2);
  assert.equal(bundle.themes.length, 8, "Bundle should contain 8 themes");
  for (const bt of bundle.themes) {
    assert.ok(bt.x_chuanban && bt.x_chuanban.legacyPresetId, `${bt.id} missing x_chuanban in Layer 3 bundle`);
    assert.ok(bt.x_chuanban.zhLabel && bt.x_chuanban.enLabel, `${bt.id} missing bilingual labels`);
  }

  for (const legacyKey of REQUIRED_LEGACY_PRESET_IDS) {
    const mappedId = bundle.presetLookup[legacyKey];
    assert.ok(mappedId && expectedThemes.has(mappedId), `Missing legacy preset alias lookup for "${legacyKey}"`);
  }

  console.log(
    `✓ Offline checks passed: 8 Layer-1 themes (5 light + 3 dark, 18 seeds + 18 syntax each) & Layer-3 bundle (${Object.keys(bundle.presetLookup).length} aliases) verified.`
  );
  return { meta, expectedThemes };
}

function findLocalLanguageServerBin() {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  const candidates =
    process.platform === "win32"
      ? [
          path.join(localAppData, "Programs", "Antigravity", "resources", "bin", "language_server.exe"),
          path.join(localAppData, "Programs", "Antigravity", "resources", "bin", "language_server_windows_x64.exe"),
          path.join(localAppData, "Programs", "Antigravity", "resources", "app", "bin", "language_server.exe"),
          path.join(localAppData, "Programs", "Antigravity", "resources", "app", "bin", "language_server_windows_x64.exe"),
          path.join(localAppData, "Programs", "Antigravity - Insiders", "resources", "bin", "language_server.exe"),
        ]
      : [
          "/Applications/Antigravity.app/Contents/Resources/bin/language_server",
          "/Applications/Antigravity - Insiders.app/Contents/Resources/bin/language_server",
        ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

async function spawnIsolatedLanguageServer(binPath, tmpRoot) {
  const csrf = crypto.randomUUID();
  const isolatedGeminiDir = path.join(tmpRoot, "isolated-gemini");
  fs.mkdirSync(isolatedGeminiDir, { recursive: true });

  const child = spawn(
    binPath,
    [
      "--standalone",
      "--override_ide_name",
      "antigravity",
      "--override_ide_version",
      "2.37.0",
      "--http_server_port",
      "0",
      "--https_server_port",
      "0",
      "--csrf_token",
      csrf,
      "--gemini_dir",
      isolatedGeminiDir,
      "--app_data_dir",
      "isolated-appdata",
    ],
    { stdio: ["ignore", "pipe", "pipe"], windowsHide: true }
  );

  const port = await new Promise((resolve, reject) => {
    let logs = "";
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for isolated language_server port. Logs:\n${logs.slice(-800)}`));
    }, 10000);

    const onChunk = (chunk) => {
      logs += chunk.toString("utf8");
      const m =
        logs.match(/listening on (?:random )?port at (\d{2,5}) for HTTP\b/i) ||
        logs.match(/http_server_port[:=\s]+(\d{2,5})/i) ||
        logs.match(/listening on (?:127\.0\.0\.1|localhost|\[::1\]|):(\d{2,5})/i) ||
        logs.match(/server listening at http:\/\/127\.0\.0\.1:(\d{2,5})/i);
      if (m) {
        clearTimeout(timer);
        resolve(Number(m[1]));
      }
    };

    child.stdout.on("data", onChunk);
    child.stderr.on("data", onChunk);
    child.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`language_server exited early (${code}). Logs:\n${logs.slice(-800)}`));
    });
  });

  return {
    lsAddr: `127.0.0.1:${port}`,
    csrf,
    label: path.dirname(path.dirname(path.dirname(binPath))),
    close: () => {
      try {
        child.kill("SIGTERM");
      } catch {}
    },
  };
}

async function runLiveRpcCheck(meta, expectedThemes) {
  const tmpWs = fs.mkdtempSync(path.join(os.tmpdir(), "agy-v620-step1-verify-"));
  let spawned = null;

  try {
    let lsAddr = process.env.ANTIGRAVITY_LS_ADDRESS;
    let csrf = process.env.ANTIGRAVITY_CSRF_TOKEN;
    let targetLabel = "env ANTIGRAVITY_LS_ADDRESS";

    if (!lsAddr || !csrf) {
      const binPath = findLocalLanguageServerBin();
      if (!binPath) {
        console.log("⚠ Skipping live RPC check (no local language_server binary found).");
        return;
      }
      spawned = await spawnIsolatedLanguageServer(binPath, tmpWs);
      lsAddr = spawned.lsAddr;
      csrf = spawned.csrf;
      targetLabel = `${path.basename(spawned.label)} isolated language_server (${lsAddr})`;
    }

    const mountParent = path.join(tmpWs, "ws", ".agents", "plugins");
    fs.mkdirSync(mountParent, { recursive: true });
    const mountedPlugin = path.join(mountParent, meta.name);
    fs.cpSync(PLUGIN_DIR, mountedPlugin, { recursive: true });

    const res = await fetch(
      `http://${lsAddr}/exa.language_server_pb.LanguageServerService/GetAllPlugins`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-codeium-csrf-token": csrf,
        },
        body: JSON.stringify({ workspaceUris: [pathToFileURL(path.join(tmpWs, "ws")).href] }),
      }
    );
    assert.equal(res.status, 200, `GetAllPlugins HTTP ${res.status}`);
    const data = await res.json();
    const plugin = (data.plugins || []).find((p) => p.name === meta.name);
    assert.ok(plugin, `Plugin "${meta.name}" not discovered by GetAllPlugins`);
    assert.equal((plugin.themes || []).length, expectedThemes.size, "Theme count mismatch in GetAllPlugins");

    for (const got of plugin.themes) {
      const exp = expectedThemes.get(got.id);
      assert.ok(exp, `Unexpected theme id "${got.id}"`);
      assert.equal(got.label, exp.label, `Label mismatch for ${got.id}`);
      assert.equal(got.mode, exp.mode, `Mode mismatch for ${got.id}`);

      assert.equal(Object.keys(got.seeds || {}).length, 18, `Seed drop detected for ${got.id}`);
      for (const [k, v] of Object.entries(exp.seeds)) {
        assert.equal(got.seeds[k]?.toUpperCase(), v.toUpperCase(), `Seed ${got.id}.${k} mismatch`);
      }

      assert.equal(Object.keys(got.syntax || {}).length, 18, `Syntax drop detected for ${got.id}`);
      for (const [k, v] of Object.entries(exp.syntax)) {
        assert.equal(got.syntax[k]?.toUpperCase(), v.toUpperCase(), `Syntax ${got.id}.${k} mismatch`);
      }

      if (exp.wallpapers) {
        for (const [slot, wp] of Object.entries(exp.wallpapers)) {
          const gotWp = got.wallpapers?.[slot];
          assert.ok(gotWp, `Wallpaper slot ${got.id}.${slot} dropped`);
          assert.ok(gotWp.src.startsWith("file://"), `Wallpaper ${got.id}.${slot}.src not file:// URI: ${gotWp.src}`);
          assert.ok(gotWp.src.endsWith(wp.src), `Wallpaper ${got.id}.${slot}.src suffix mismatch: ${gotWp.src}`);
          assert.equal(gotWp.rendering, wp.rendering, `Wallpaper ${got.id}.${slot}.rendering mismatch`);
          assert.ok(Math.abs(gotWp.opacity - wp.opacity) < 1e-6, `Wallpaper ${got.id}.${slot}.opacity mismatch`);
        }
      }
    }

    console.log(
      `✓ Live GetAllPlugins RPC round-trip PASSED against [${targetLabel}]: ` +
      `8/8 themes × (18 seeds + 18 syntax + wallpapers) 100% lossless!`
    );
  } finally {
    if (spawned) spawned.close();
    fs.rmSync(tmpWs, { recursive: true, force: true });
  }
}

const { meta, expectedThemes } = await runOfflineChecks();
await runLiveRpcCheck(meta, expectedThemes);
