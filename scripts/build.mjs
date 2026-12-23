#!/usr/bin/env node
/**
 * Chuanban Antigravity Theme — Unified v6.2.0 Build Pipeline (`scripts/build.mjs`)
 *
 * Usage:
 *   node scripts/build.mjs [--check] [--target all|tokens|styles|runtime|i18n] [--edition zh|en] [--out-core <dir>]
 *
 * Targets:
 *   - tokens:  `tokens/` -> `plugins/chuanban-antigravity-themes/` + `src/generated/chuanban-themes-bundle.json`
 *   - i18n:    `src/i18n/cn-community-delta.json`（最低优先级补缺）+ `src/i18n/base-zh-CN.json` + `insiders-237-delta.json` -> `core/i18n.json` (or `{}` for `--edition en`)
 *   - styles:  `src/styles/*.css` -> `core/theme.css` (zero static palettes, validated sentinels & balanced braces)
 *   - runtime: `src/runtime/*.js` + generated bundle & wallpaper Data URIs -> `core/runtime.js` (`vm.Script` verified)
 */

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { ASSETS_SRC_DIR, OUT_BUNDLE_PATH, REPO_ROOT, compileTokens } from "./build-official-theme-plugin.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseFlag(name, fallback) {
  const idx = process.argv.indexOf(name);
  if (idx >= 0 && idx + 1 < process.argv.length) return process.argv[idx + 1];
  const eq = process.argv.find((a) => a.startsWith(`${name}=`));
  if (eq) return eq.slice(name.length + 1);
  return fallback;
}

const checkOnly = process.argv.includes("--check");
const target = parseFlag("--target", "all");
const edition = parseFlag("--edition", "zh");
const outCoreDir = path.resolve(REPO_ROOT, parseFlag("--out-core", "core"));

const VALID_TARGETS = new Set(["all", "tokens", "styles", "runtime", "i18n", "sidecar"]);
if (!VALID_TARGETS.has(target)) {
  console.error(`Unknown --target "${target}" (supported: ${[...VALID_TARGETS].join(", ")})`);
  process.exit(1);
}
if (!["zh", "en"].includes(edition)) {
  console.error(`Unknown --edition "${edition}" (supported: zh, en)`);
  process.exit(1);
}

const REQUIRED_CSS_SENTINELS = [
  "/* __AG_THEME_RULES_START__ */",
  "/* __AG_PERF_SHIELD_CSS_START__ */",
  "/* __AG_PERF_SHIELD_CONTAIN_START__ */",
  "/* __AG_PERF_SHIELD_CONTAIN_END__ */",
  "/* __AG_PERF_SHIELD_CSS_END__ */",
  "/* __AG_WIDGETS_CSS_START__ */",
  "/* __AG_CORE_WIDGETS_CSS_START__ */",
  "/* __AG_TOKEN_ANALYTICS_CSS_START__ */",
  "/* __AG_TOKEN_ANALYTICS_CSS_END__ */",
  "/* __AG_CONTEXT_MENU_CSS_START__ */",
  "/* __AG_CONTEXT_MENU_CSS_END__ */",
];

const REQUIRED_RUNTIME_SENTINELS = [
  "/* __AG_TOKEN_ANALYTICS_JS_START__ */",
  "/* __AG_TOKEN_ANALYTICS_JS_END__ */",
  "/* __AG_CONTEXT_MENU_JS_START__ */",
  "/* __AG_CONTEXT_MENU_JS_END__ */",
  "})(__AG_BOOT_PAYLOAD__);",
];

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

function validateCompiledCss(css) {
  for (const marker of REQUIRED_CSS_SENTINELS) {
    if (!css.includes(marker)) {
      throw new Error(`Compiled CSS missing required sentinel: ${marker}`);
    }
  }

  // Check balanced `{` / `}` outside comments and strings
  const clean = stripCssComments(css);
  let depth = 0;
  let inQuote = null;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuote) {
      if (ch === "\\") {
        i++;
        continue;
      }
      if (ch === inQuote) inQuote = null;
      continue;
    }
    if (ch === "'" || ch === '"') {
      inQuote = ch;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth < 0) {
        throw new Error(`Unmatched closing "}" in compiled CSS near offset ${i}`);
      }
    }
  }
  if (depth !== 0) {
    throw new Error(`Unbalanced braces in compiled CSS (final depth=${depth})`);
  }

  // Guard against accidental right-most universal `*` selector regression
  const selectorBlocks = clean.split("}");
  for (const rawBlock of selectorBlocks) {
    const openIdx = rawBlock.indexOf("{");
    if (openIdx < 0) continue;
    const selGroup = rawBlock.slice(0, openIdx).trim();
    if (!selGroup || selGroup.startsWith("@")) continue;
    for (const sel of selGroup.split(",")) {
      const s = sel.trim();
      if (/(?:^|[\s>+~])\*$/.test(s)) {
        throw new Error(`Forbidden right-most universal "*" selector detected: "${s}"`);
      }
    }
  }

  // Guard against Blink document-wide `:has()` style invalidation regression (Issue #61 / #84)
  if (/:has\s*\(/i.test(clean)) {
    const idx = clean.search(/:has\s*\(/i);
    const snippet = clean.slice(Math.max(0, idx - 60), idx + 80).replace(/\s+/g, " ");
    throw new Error(`Forbidden ":has(" selector detected in compiled CSS (Issue #84 zero-:has() gate): "...${snippet}..."`);
  }

  // Guard against THEME_ONLY_CSS `:nth-*(` & `:empty` positional/empty cascade invalidation during PDF scroll (Issue #86)
  const themeStartIdx = css.indexOf("/* __AG_THEME_RULES_START__ */");
  const widgetsStartIdx = css.indexOf("/* __AG_WIDGETS_CSS_START__ */");
  if (themeStartIdx >= 0 && widgetsStartIdx > themeStartIdx) {
    const cleanThemeOnly = stripCssComments(css.slice(themeStartIdx, widgetsStartIdx));
    if (/:nth-(?:last-)?(?:child|of-type)\s*\(/i.test(cleanThemeOnly)) {
      const idx = cleanThemeOnly.search(/:nth-(?:last-)?(?:child|of-type)\s*\(/i);
      const snippet = cleanThemeOnly.slice(Math.max(0, idx - 60), idx + 80).replace(/\s+/g, " ");
      throw new Error(`Forbidden ":nth-*(" selector in THEME_ONLY_CSS (Issue #86 PDF scroll invalidation gate): "...${snippet}..."`);
    }
    if (/:empty\b/i.test(cleanThemeOnly)) {
      const idx = cleanThemeOnly.search(/:empty\b/i);
      const snippet = cleanThemeOnly.slice(Math.max(0, idx - 60), idx + 80).replace(/\s+/g, " ");
      throw new Error(`Forbidden ":empty" selector in THEME_ONLY_CSS (Issue #86 PDF scroll invalidation gate): "...${snippet}..."`);
    }
  }
}

function buildStyles({ checkOnly = false } = {}) {
  const stylesDir = path.join(REPO_ROOT, "src", "styles");
  const files = fs
    .readdirSync(stylesDir)
    .filter((f) => f.endsWith(".css"))
    .sort();
  if (files.length === 0) {
    throw new Error("No CSS source modules found in src/styles/");
  }

  const header =
    "/*\n" +
    " * chuanban-antigravity-theme-patch · Compiled Variable-Driven Stylesheet (core/theme.css)\n" +
    " * Auto-generated from `src/styles/*.css` by `scripts/build.mjs`. Do not hand-edit `core/theme.css`.\n" +
    " */\n\n";

  const combined =
    header +
    files
      .map((f) => fs.readFileSync(path.join(stylesDir, f), "utf8").trim())
      .join("\n\n") +
    "\n";

  validateCompiledCss(combined);

  const outPath = path.join(outCoreDir, "theme.css");
  if (!checkOnly) {
    fs.mkdirSync(outCoreDir, { recursive: true });
    fs.writeFileSync(outPath, combined, "utf8");
  }
  const bytes = Buffer.byteLength(combined, "utf8");
  console.log(`✓ Styles ${checkOnly ? "checked" : "built"}: ${files.length} modules -> ${path.relative(REPO_ROOT, outPath)} (${bytes} B)`);
  return { bytes, moduleCount: files.length };
}

function buildI18n({ checkOnly = false, edition = "zh" } = {}) {
  const basePath = path.join(REPO_ROOT, "src", "i18n", "base-zh-CN.json");
  const deltaPath = path.join(REPO_ROOT, "src", "i18n", "insiders-237-delta.json");
  const cnDeltaPath = path.join(REPO_ROOT, "src", "i18n", "cn-community-delta.json");

  let merged = {};
  if (edition === "zh") {
    const base = JSON.parse(fs.readFileSync(basePath, "utf8"));
    const deltaRaw = fs.existsSync(deltaPath) ? JSON.parse(fs.readFileSync(deltaPath, "utf8")) : {};
    const deltaClean = {};
    for (const [k, v] of Object.entries(deltaRaw)) {
      if (k.startsWith("_") && k === "_comment") continue;
      if (typeof v === "string") deltaClean[k] = v;
    }
    // Preserve calibrated production translations in `base` while backfilling missing 2.37.0 keys from `deltaClean`
    merged = { ...deltaClean, ...base };

    // cn-community 增量词库仅作最低优先级补缺，且按大小写不敏感去重，确保船板既有译文始终优先
    if (fs.existsSync(cnDeltaPath)) {
      const cnDeltaRaw = JSON.parse(fs.readFileSync(cnDeltaPath, "utf8"));
      const seenLower = new Set(Object.keys(merged).map((k) => k.toLowerCase()));
      for (const [k, v] of Object.entries(cnDeltaRaw)) {
        if (typeof k !== "string" || !k || k.startsWith("_")) continue;
        if (typeof v !== "string" || !v) continue;
        const lk = k.toLowerCase();
        if (seenLower.has(lk)) continue;
        merged[k] = v;
        seenLower.add(lk);
      }
    }

    // Guard against case-insensitive key collisions (Windows PowerShell 5.1 ConvertFrom-Json throws DuplicateKeysInJsonString)
    const seenLower = new Map();
    const collisions = [];
    for (const k of Object.keys(merged)) {
      const lk = k.toLowerCase();
      if (seenLower.has(lk)) {
        collisions.push(`${JSON.stringify(seenLower.get(lk))} vs ${JSON.stringify(k)}`);
      } else {
        seenLower.set(lk, k);
      }
    }
    if (collisions.length > 0) {
      throw new Error(
        `Case-insensitive i18n key collision(s) detected (breaks PowerShell 5.1 ConvertFrom-Json): ${collisions.join(", ")}`
      );
    }
  }

  const jsonText = JSON.stringify(merged, null, 2) + "\n";
  const outPath = path.join(outCoreDir, "i18n.json");
  if (!checkOnly) {
    fs.mkdirSync(outCoreDir, { recursive: true });
    fs.writeFileSync(outPath, jsonText, "utf8");
  }
  const bytes = Buffer.byteLength(jsonText, "utf8");
  console.log(
    `✓ i18n ${checkOnly ? "checked" : "built"} [edition=${edition}]: ${Object.keys(merged).length} entries -> ${path.relative(REPO_ROOT, outPath)} (${bytes} B)`
  );
  return { bytes, entryCount: Object.keys(merged).length };
}

function collectWallpaperDataUris(bundle) {
  const mimeByExt = {
    ".webp": "image/webp",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".svg": "image/svg+xml",
  };
  const out = {};
  for (const theme of bundle.themes || []) {
    if (!theme.wallpapers) continue;
    for (const wp of Object.values(theme.wallpapers)) {
      if (!wp?.src || out[wp.src]) continue;
      const fileName = path.basename(wp.src);
      const absPath = path.join(ASSETS_SRC_DIR, fileName);
      if (!fs.existsSync(absPath)) {
        throw new Error(`Missing wallpaper asset for runtime inline: ${absPath}`);
      }
      const ext = path.extname(fileName).toLowerCase();
      const mime = mimeByExt[ext] || "application/octet-stream";
      const b64 = fs.readFileSync(absPath).toString("base64");
      out[wp.src] = `data:${mime};base64,${b64}`;
    }
  }
  return out;
}

const EN_I18N_STUB = [
  "  // ============================================================================",
  "  // 4. International English Edition — Zero DOM Translation Overhead Stub",
  "  // ============================================================================",
  "  const DICT = Object.create(null);",
  "  if (document.documentElement) {",
  "    document.documentElement.setAttribute('data-ag-lang', 'en');",
  "  }",
  "",
].join("\n");

function buildRuntime({ checkOnly = false, edition = "zh" } = {}) {
  if (!fs.existsSync(OUT_BUNDLE_PATH)) {
    compileTokens({ checkOnly: false, quiet: true });
  }
  const bundle = JSON.parse(fs.readFileSync(OUT_BUNDLE_PATH, "utf8"));
  const wallpaperDataUris = collectWallpaperDataUris(bundle);

  const runtimeDir = path.join(REPO_ROOT, "src", "runtime");
  const files = fs
    .readdirSync(runtimeDir)
    .filter((f) => f.endsWith(".js"))
    .sort();
  if (files.length === 0) {
    throw new Error("No runtime source modules found in src/runtime/");
  }

  const chunks = files.map((f) => {
    if (edition === "en" && f === "07-i18n-engine.js") {
      return EN_I18N_STUB;
    }
    return fs.readFileSync(path.join(runtimeDir, f), "utf8");
  });

  let assembled = chunks.join("\n");
  if (!assembled.includes("__AG_THEMES_BUNDLE__")) {
    throw new Error("Runtime source missing __AG_THEMES_BUNDLE__ placeholder");
  }
  if (!assembled.includes("__AG_WALLPAPER_DATA_URIS__")) {
    throw new Error("Runtime source missing __AG_WALLPAPER_DATA_URIS__ placeholder");
  }

  assembled = assembled
    .replace("__AG_THEMES_BUNDLE__", () => JSON.stringify(bundle))
    .replace("__AG_WALLPAPER_DATA_URIS__", () => JSON.stringify(wallpaperDataUris));

  for (const sentinel of REQUIRED_RUNTIME_SENTINELS) {
    if (!assembled.includes(sentinel)) {
      throw new Error(`Compiled runtime missing required sentinel: ${sentinel}`);
    }
  }
  if (!assembled.trimEnd().endsWith("})(__AG_BOOT_PAYLOAD__);")) {
    throw new Error("Compiled runtime must end with `})(__AG_BOOT_PAYLOAD__);`");
  }

  // Verify JavaScript syntax with real V8 parser (both template & hydrated boot payload)
  new vm.Script(assembled, { filename: "core/runtime.js" });
  const hydratedTest = assembled.replace(
    "})(__AG_BOOT_PAYLOAD__);",
    () => `})(${JSON.stringify({ version: "v6.2.0-test", enabled: true, preset: "morandi", darkPreset: "onyx" })});`
  );
  new vm.Script(hydratedTest, { filename: "core/runtime.hydrated.js" });

  const outPath = path.join(outCoreDir, "runtime.js");
  if (!checkOnly) {
    fs.mkdirSync(outCoreDir, { recursive: true });
    fs.writeFileSync(outPath, assembled, "utf8");
  }
  const bytes = Buffer.byteLength(assembled, "utf8");
  console.log(
    `✓ Runtime ${checkOnly ? "checked" : "built"} [edition=${edition}]: ${files.length} modules + ${bundle.themes.length} SSoT themes -> ${path.relative(REPO_ROOT, outPath)} (${bytes} B)`
  );
  return { bytes, moduleCount: files.length };
}

function syncExternalPluginsForEdition({ checkOnly = false, edition = "zh" } = {}) {
  const defaultCoreDir = path.resolve(REPO_ROOT, "core");
  if (checkOnly || path.resolve(outCoreDir) === defaultCoreDir) return;
  const targetPluginsDir = path.resolve(outCoreDir, "..", "plugins");
  const srcPluginsDir = path.join(REPO_ROOT, "plugins");
  if (!fs.existsSync(srcPluginsDir)) return;

  fs.mkdirSync(targetPluginsDir, { recursive: true });
  for (const name of ["chuanban-antigravity-themes", "chuanban-token-analytics"]) {
    const src = path.join(srcPluginsDir, name);
    const dst = path.join(targetPluginsDir, name);
    if (!fs.existsSync(src)) continue;
    fs.rmSync(dst, { recursive: true, force: true });
    fs.cpSync(src, dst, { recursive: true });
  }

  if (edition === "en") {
    const scDir = path.join(targetPluginsDir, "chuanban-token-analytics", "sidecars", "token_analytics");
    const scJsonPath = path.join(scDir, "sidecar.json");
    if (fs.existsSync(scJsonPath)) {
      const sc = JSON.parse(fs.readFileSync(scJsonPath, "utf8"));
      sc.display_name = "Token Analytics";
      sc.description =
        "Read-only local SQLite Token Analytics dashboard (26-week heatmap, equiv. cost, models & quota pools, scenarios, projects, subagents & offline API cost estimation).";
      if (sc.ui_config) {
        sc.ui_config.display_name = "Token Analytics";
        if (Array.isArray(sc.ui_config.views)) {
          for (const v of sc.ui_config.views) {
            if (v && typeof v === "object") v.title = "Token Analytics";
          }
        }
      }
      fs.writeFileSync(scJsonPath, JSON.stringify(sc, null, 2) + "\n", "utf8");
    }
    const indexHtmlPath = path.join(scDir, "index.html");
    if (fs.existsSync(indexHtmlPath)) {
      let html = fs.readFileSync(indexHtmlPath, "utf8");
      html = html
        .replace('<html lang="zh-CN">', '<html lang="en">')
        .replace("<title>Token 统计</title>", "<title>Token Analytics</title>")
        .replace('<h1 id="brand-title" class="brand-title">Token 统计</h1>', '<h1 id="brand-title" class="brand-title">Token Analytics</h1>')
        .replace(
          'title="数据源：只读扫描本机 ~/.gemini/antigravity（正式版）与 antigravity-insiders（预览版）App 会话库、antigravity-cli（CLI）的 conversations/*.db 与 conversation_summaries.db；默认零网络请求，仅在点击「实时配额」时执行一次官方 agy usage --json">默认纯本地离线解析会话数据库；实时配额仅在手动点击时按需调用官方 CLI（绝不后台轮询）</p>',
          'title="Read-only scan of local ~/.gemini/antigravity (Stable) &amp; antigravity-insiders (Insiders) App conversation stores plus antigravity-cli (CLI) conversations/*.db and conversation_summaries.db; offline by default, runs official agy usage --json only when you click Live Quota">Offline local database analytics by default; live quota only queries official CLI on manual click (zero polling)</p>'
        )
        .replace('<span id="quota-toggle-label">实时配额</span>', '<span id="quota-toggle-label">Live Quota</span>');
      fs.writeFileSync(indexHtmlPath, html, "utf8");
    }
  }
  console.log(
    `✓ Synced plugins [edition=${edition}] -> ${path.relative(REPO_ROOT, targetPluginsDir)} (sidecar title: ${edition === "en" ? "Token Analytics" : "Token 统计"})`
  );
}

function verifySidecarPlugin({ checkOnly = false, edition = "zh" } = {}) {
  const sidecarDir = path.join(REPO_ROOT, "plugins", "chuanban-token-analytics");
  const pluginMeta = JSON.parse(fs.readFileSync(path.join(sidecarDir, "plugin.json"), "utf8"));
  const scMeta = JSON.parse(
    fs.readFileSync(path.join(sidecarDir, "sidecars", "token_analytics", "sidecar.json"), "utf8")
  );
  if (pluginMeta.name !== "chuanban-token-analytics") {
    throw new Error(`Unexpected sidecar plugin name: ${pluginMeta.name}`);
  }
  if (!scMeta.has_web_ui || scMeta.ui_config?.views?.[0]?.entrypoint !== "SIDECAR_UI_ENTRYPOINT_AUX_PANE") {
    throw new Error("Sidecar sidecar.json must declare SIDECAR_UI_ENTRYPOINT_AUX_PANE");
  }
  const appJs = fs.readFileSync(path.join(sidecarDir, "sidecars", "token_analytics", "app.js"), "utf8");
  new vm.Script(appJs, { filename: "plugins/chuanban-token-analytics/sidecars/token_analytics/app.js" });
  console.log(
    `✓ Sidecar verified: ${pluginMeta.name}@${pluginMeta.version} (title="${scMeta.display_name}", SIDECAR_UI_ENTRYPOINT_AUX_PANE)`
  );
  syncExternalPluginsForEdition({ checkOnly, edition });
}

function verifyWin32ExeSharedParity() {
  const startMark = "// __AG_WIN32_EXE_SHARED_START__";
  const endMark = "// __AG_WIN32_EXE_SHARED_END__";
  const extract = (filePath, label) => {
    const text = fs.readFileSync(filePath, "utf8");
    const s = text.indexOf(startMark);
    const e = text.indexOf(endMark);
    if (s === -1 || e === -1 || e <= s) {
      throw new Error(`Missing Win32 shared exe block markers in ${label}`);
    }
    return text.slice(s, e + endMark.length);
  };
  const a = extract(path.join(REPO_ROOT, "install.mjs"), "install.mjs");
  const b = extract(path.join(REPO_ROOT, "core", "daemon.mjs"), "core/daemon.mjs");
  if (a !== b) {
    throw new Error("Win32 shared host-exe block drifted between install.mjs and core/daemon.mjs!");
  }
  console.log(`✓ Win32 shared host-exe block verified byte-identical (${a.length} B) across install.mjs & core/daemon.mjs`);
}

console.log(`=== Chuanban v6.2.0 Build Pipeline [target=${target}, edition=${edition}, mode=${checkOnly ? "check" : "emit"}] ===`);
if (target === "all") {
  verifyWin32ExeSharedParity();
}
if (target === "all" || target === "tokens") {
  compileTokens({ checkOnly });
}
if (target === "all" || target === "sidecar") {
  verifySidecarPlugin({ checkOnly, edition });
}
if (target === "all" || target === "i18n") {
  buildI18n({ checkOnly, edition });
}
if (target === "all" || target === "styles") {
  buildStyles({ checkOnly });
}
if (target === "all" || target === "runtime") {
  buildRuntime({ checkOnly, edition });
}
console.log("=== Build Pipeline Succeeded ===");
