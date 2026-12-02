#!/usr/bin/env node
/**
 * Chuanban Antigravity Theme — v6.2.0 Single-Source-of-Truth Token Compiler
 *
 * Compiles canonical `tokens/themes/*.json` into:
 *   1. Layer 1 Pure Official Plugin: `plugins/chuanban-antigravity-themes/`
 *      (100% compliant with Antigravity 2.37.0+ `exa.cortex_pb.PluginThemeItem`)
 *   2. Layer 3 Unified Consumer Bundle: `src/generated/chuanban-themes-bundle.json`
 *      (Deterministic bundle with official fields + `x_chuanban` metadata + normalized
 *       alias lookup table for the v6.2.0 runtime & settings switcher)
 *
 * Enforces every empirically verified backend/frontend contract:
 *   - Core 5 seeds: opaque 3/6-digit hex ONLY (8-digit alpha hex rejected by LS)
 *   - Extended 13 seeds & syntax: 3/6/8-digit hex
 *   - Syntax keys: strict frontend camelCase whitelist (18 slots)
 *   - Wallpapers: relative path, whitelisted ext (.png/.jpg/.jpeg/.webp/.svg),
 *     rendering in {"auto","pixelated"}, opacity in (0, 1]
 *   - Reserved built-in preset name blacklist (blocks frontend silent drop)
 *   - Strict <= 65,536 bytes (64 KiB) per emitted theme JSON file
 *   - Collision-free `legacyPresetId` & `aliases` across all presets
 *   - WCAG contrast ratio audit & 2.37.0 Onyx derivation simulation
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, "..");
export const TOKENS_DIR = path.join(REPO_ROOT, "tokens");
export const THEMES_SRC_DIR = path.join(TOKENS_DIR, "themes");
export const ASSETS_SRC_DIR = path.join(TOKENS_DIR, "assets");
export const OUT_PLUGIN_DIR = path.join(REPO_ROOT, "plugins", "chuanban-antigravity-themes");
export const OUT_BUNDLE_PATH = path.join(REPO_ROOT, "src", "generated", "chuanban-themes-bundle.json");

const MAX_THEME_FILE_BYTES = 65536; // 64 KiB exact backend cutoff
const HEX_OPAQUE_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const HEX_ALPHA_OK_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

export const CORE_5_SEEDS = [
  "background",
  "foreground",
  "primary",
  "primaryForeground",
  "codeForeground",
];

export const EXTENDED_13_SEEDS = [
  "link",
  "success",
  "warning",
  "error",
  "sidebar",
  "card",
  "homeGlow",
  "border",
  "cardBorder",
  "sidebarStrong",
  "cardStrong",
  "borderStrong",
  "cardBorderStrong",
];

const ALL_SEEDS_SET = new Set([...CORE_5_SEEDS, ...EXTENDED_13_SEEDS]);

export const SYNTAX_KEYS = [
  "comment",
  "punctuation",
  "property",
  "deleted",
  "inserted",
  "tag",
  "constant",
  "number",
  "string",
  "attrName",
  "builtin",
  "operator",
  "variable",
  "attrValue",
  "keyword",
  "function",
  "className",
  "regex",
];
const SYNTAX_KEYS_SET = new Set(SYNTAX_KEYS);

const WALLPAPER_SLOTS = ["home", "chat", "chatColumn"];
const WALLPAPER_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".svg"]);
const WALLPAPER_RENDERINGS = new Set(["auto", "pixelated"]);

const RESERVED_LABELS = {
  light: new Set([
    "",
    "Default",
    "Default Light",
    "Legacy Light",
    "Catppuccin",
    "Everforest",
    "Gruvbox Material",
    "One Light",
    "Solarized Light",
  ]),
  dark: new Set([
    "",
    "Default",
    "Default Dark",
    "Legacy Dark",
    "Catppuccin",
    "Dracula",
    "Everforest",
    "Gruvbox Material",
    "Monokai",
    "Nord",
    "One Dark Pro",
    "Tokyo Night",
    "Solarized Dark",
    "Vesper",
  ]),
};

function expandHex6(hex) {
  const raw = hex.startsWith("#") ? hex.slice(1) : hex;
  if (raw.length === 3) {
    return "#" + raw.split("").map((c) => c + c).join("").toUpperCase();
  }
  return "#" + raw.toUpperCase();
}

function parseRgb(hex) {
  const h = expandHex6(hex).slice(1);
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function toHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`.toUpperCase();
}

function mixSrgb(hexA, pctA, hexB) {
  const [ar, ag, ab] = parseRgb(hexA);
  const [br, bg, bb] = parseRgb(hexB);
  const t = pctA / 100;
  return toHex(ar * t + br * (1 - t), ag * t + bg * (1 - t), ab * t + bb * (1 - t));
}

function relLuminance(hex) {
  const [r, g, b] = parseRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA, hexB) {
  const la = relLuminance(hexA);
  const lb = relLuminance(hexB);
  return la > lb ? (la + 0.05) / (lb + 0.05) : (lb + 0.05) / (la + 0.05);
}

function simulateOnyx(theme, contrastIdx = 0) {
  const isDark = theme.mode === "dark";
  const bg = theme.seeds.background;
  const isStrong = contrastIdx === 1;

  const derived = isDark
    ? {
        sidebar: mixSrgb("#FFFFFF", isStrong ? 4.6 : 4.0, bg),
        card: mixSrgb("#FFFFFF", isStrong ? 6.6 : 4.8, bg),
        onyxFrame: mixSrgb("#FFFFFF", isStrong ? 3.0 : 2.4, bg),
        onyxRaised: mixSrgb("#FFFFFF", isStrong ? 7.0 : 5.6, bg),
      }
    : {
        sidebar: mixSrgb("#0A0A0C", isStrong ? 4.8 : 2.0, bg),
        card: mixSrgb(bg, 30, "#FFFFFF"),
        onyxFrame: mixSrgb("#0A0A0C", isStrong ? 4.8 : 2.4, bg),
        onyxRaised: mixSrgb(bg, 30, "#FFFFFF"),
      };

  const s = theme.seeds;
  const effSidebar = (isStrong && s.sidebarStrong) || s.sidebar || derived.sidebar;
  const effCard = (isStrong && s.cardStrong) || s.card || derived.card;
  const effBorder = (isStrong && s.borderStrong) || s.border || "(derived rgba)";
  const effCardBorder = (isStrong && s.cardBorderStrong) || s.cardBorder || "(derived rgba)";

  let effOnyxFrame = derived.onyxFrame;
  let effOnyxRaised = derived.onyxRaised;
  if (s.card || (isStrong && s.cardStrong)) {
    if (isDark) {
      const basePct = isStrong ? 6.6 : 4.8;
      const frameDelta = Math.round(Math.max(0, (isStrong ? 3.0 : 2.4) - basePct) * 10) / 10;
      const raisedDelta = Math.round(Math.max(0, (isStrong ? 7.0 : 5.6) - basePct) * 10) / 10;
      effOnyxFrame = frameDelta === 0 ? effCard : mixSrgb("#FFFFFF", frameDelta, effCard);
      effOnyxRaised = raisedDelta === 0 ? effCard : mixSrgb("#FFFFFF", raisedDelta, effCard);
    } else {
      effOnyxFrame = effCard;
      effOnyxRaised = effCard;
    }
  }

  return {
    bg,
    fg: theme.seeds.foreground,
    contrastFgBg: Number(contrastRatio(bg, theme.seeds.foreground).toFixed(2)),
    contrastPrimary: theme.seeds.primaryForeground
      ? Number(contrastRatio(theme.seeds.primary, theme.seeds.primaryForeground).toFixed(2))
      : null,
    derivedOnly5Seeds: derived,
    effective18Seeds: {
      sidebar: effSidebar,
      card: effCard,
      border: effBorder,
      cardBorder: effCardBorder,
      onyxFrame: effOnyxFrame,
      onyxRaised: effOnyxRaised,
    },
  };
}

function validateTheme(
  fileName,
  raw,
  seenIds,
  seenModeLabels,
  aliasToThemeId,
  errors,
  warnings,
  referencedAssets
) {
  const ctx = `[${fileName}]`;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    errors.push(`${ctx} Root must be a JSON object.`);
    return null;
  }

  const { id, label, mode, seeds, syntax, wallpapers, x_chuanban: ext } = raw;

  if (typeof id !== "string" || !/^[a-z0-9][a-z0-9-_]{1,63}$/.test(id)) {
    errors.push(`${ctx} Invalid or missing "id": ${JSON.stringify(id)}`);
  } else if (seenIds.has(id)) {
    errors.push(`${ctx} Duplicate theme id "${id}"`);
  } else {
    seenIds.add(id);
  }

  if (mode !== "light" && mode !== "dark") {
    errors.push(`${ctx} "mode" must be "light" or "dark", got ${JSON.stringify(mode)}`);
    return null;
  }

  if (typeof label !== "string" || !label.trim()) {
    errors.push(`${ctx} Missing non-empty "label"`);
  } else {
    const trimmed = label.trim();
    if (trimmed === "__proto__" || Object.prototype.hasOwnProperty.call(Object.prototype, trimmed)) {
      errors.push(`${ctx} Forbidden prototype property label "${trimmed}"`);
    }
    if (RESERVED_LABELS[mode].has(trimmed)) {
      errors.push(`${ctx} Label "${trimmed}" collides with built-in ${mode} preset (frontend silently drops it)`);
    }
    const mk = `${mode}\0${trimmed}`;
    if (seenModeLabels.has(mk)) {
      errors.push(`${ctx} Duplicate (${mode}, "${trimmed}") preset label`);
    } else {
      seenModeLabels.add(mk);
    }
  }

  if (!seeds || typeof seeds !== "object" || Array.isArray(seeds)) {
    errors.push(`${ctx} Missing "seeds" object`);
    return null;
  }

  for (const req of CORE_5_SEEDS) {
    if (typeof seeds[req] !== "string") {
      errors.push(`${ctx} Missing required core seed "seeds.${req}"`);
    }
  }

  const cleanSeeds = {};
  for (const [k, v] of Object.entries(seeds)) {
    if (!ALL_SEEDS_SET.has(k)) {
      errors.push(`${ctx} Unknown seed key "seeds.${k}" (not in 18-slot PluginThemeSeeds)`);
      continue;
    }
    if (typeof v !== "string") {
      errors.push(`${ctx} Seed "seeds.${k}" must be a hex string`);
      continue;
    }
    if (CORE_5_SEEDS.includes(k)) {
      if (!HEX_OPAQUE_RE.test(v)) {
        errors.push(`${ctx} Core seed "seeds.${k}"="${v}" MUST be opaque 3/6-digit hex (8-digit alpha hex is dropped by backend)`);
        continue;
      }
      cleanSeeds[k] = expandHex6(v);
    } else {
      if (!HEX_ALPHA_OK_RE.test(v)) {
        errors.push(`${ctx} Extended seed "seeds.${k}"="${v}" must be valid 3/6/8-digit hex`);
        continue;
      }
      cleanSeeds[k] = v.toUpperCase();
    }
  }

  for (const extKey of EXTENDED_13_SEEDS) {
    if (!(extKey in cleanSeeds)) {
      warnings.push(`${ctx} Extended seed "${extKey}" omitted (will fall back to 5-seed derivation)`);
    }
  }

  let cleanSyntax;
  if (syntax !== undefined) {
    if (!syntax || typeof syntax !== "object" || Array.isArray(syntax)) {
      errors.push(`${ctx} "syntax" must be an object`);
    } else {
      cleanSyntax = {};
      for (const [k, v] of Object.entries(syntax)) {
        if (!SYNTAX_KEYS_SET.has(k)) {
          errors.push(`${ctx} Invalid syntax key "syntax.${k}" (must be camelCase from 18-slot whitelist)`);
          continue;
        }
        if (typeof v !== "string" || !HEX_ALPHA_OK_RE.test(v)) {
          errors.push(`${ctx} Invalid syntax color "syntax.${k}"="${v}"`);
          continue;
        }
        cleanSyntax[k] = v.toUpperCase();
      }
      for (const expectedKey of SYNTAX_KEYS) {
        if (!(expectedKey in cleanSyntax)) {
          warnings.push(`${ctx} Syntax key "${expectedKey}" omitted (will inherit default Prism palette)`);
        }
      }
    }
  }

  let cleanWallpapers;
  if (wallpapers !== undefined) {
    if (!wallpapers || typeof wallpapers !== "object" || Array.isArray(wallpapers)) {
      errors.push(`${ctx} "wallpapers" must be an object`);
    } else {
      cleanWallpapers = {};
      for (const [slot, wp] of Object.entries(wallpapers)) {
        if (!WALLPAPER_SLOTS.includes(slot)) {
          errors.push(`${ctx} Unknown wallpaper slot "wallpapers.${slot}" (allowed: ${WALLPAPER_SLOTS.join(", ")})`);
          continue;
        }
        if (!wp || typeof wp !== "object" || Array.isArray(wp)) {
          errors.push(`${ctx} Wallpaper "wallpapers.${slot}" must be an object`);
          continue;
        }
        const { src, rendering, opacity } = wp;
        if (typeof src !== "string" || !src.trim()) {
          errors.push(`${ctx} Missing "wallpapers.${slot}.src"`);
          continue;
        }
        if (/^(?:https?:|file:|data:|\/)/i.test(src) || src.split(/[\\/]/).includes("..")) {
          errors.push(`${ctx} Wallpaper "wallpapers.${slot}.src"="${src}" must be a safe plugin-relative path`);
          continue;
        }
        const extName = path.extname(src).toLowerCase();
        if (!WALLPAPER_EXTS.has(extName)) {
          errors.push(`${ctx} Wallpaper "wallpapers.${slot}.src" has unsupported extension "${extName}"`);
          continue;
        }
        const assetFileName = path.basename(src);
        const srcAssetPath = path.join(ASSETS_SRC_DIR, assetFileName);
        if (!fs.existsSync(srcAssetPath)) {
          errors.push(`${ctx} Wallpaper asset missing on disk: ${srcAssetPath}`);
          continue;
        }
        referencedAssets.set(src, srcAssetPath);

        const entry = { src };
        if (rendering !== undefined) {
          if (!WALLPAPER_RENDERINGS.has(rendering)) {
            errors.push(`${ctx} Wallpaper "wallpapers.${slot}.rendering" must be "auto" or "pixelated"`);
          } else {
            entry.rendering = rendering;
          }
        }
        if (opacity !== undefined) {
          if (typeof opacity !== "number" || !Number.isFinite(opacity) || opacity <= 0 || opacity > 1) {
            errors.push(`${ctx} Wallpaper "wallpapers.${slot}.opacity" must be in (0, 1]`);
          } else {
            entry.opacity = opacity;
          }
        }
        cleanWallpapers[slot] = entry;
      }
      if (Object.keys(cleanWallpapers).length === 0) cleanWallpapers = undefined;
    }
  }

  // Validate x_chuanban SSoT metadata & alias uniqueness
  if (!ext || typeof ext !== "object" || Array.isArray(ext)) {
    errors.push(`${ctx} Missing required "x_chuanban" metadata block`);
  } else {
    for (const reqMeta of ["legacyPresetId", "zhLabel", "enLabel", "shortBadge"]) {
      if (typeof ext[reqMeta] !== "string" || !ext[reqMeta].trim()) {
        errors.push(`${ctx} Missing non-empty "x_chuanban.${reqMeta}"`);
      }
    }
    if (typeof ext.order !== "number" || !Number.isFinite(ext.order)) {
      errors.push(`${ctx} Missing numeric "x_chuanban.order"`);
    }
    const candidateKeys = [
      id,
      ext.legacyPresetId,
      ...(Array.isArray(ext.aliases) ? ext.aliases : []),
    ]
      .filter((s) => typeof s === "string" && s.trim())
      .map((s) => s.trim().toLowerCase());

    for (const aliasKey of new Set(candidateKeys)) {
      const prevOwner = aliasToThemeId.get(aliasKey);
      if (prevOwner && prevOwner !== id) {
        errors.push(`${ctx} Alias/preset key "${aliasKey}" collides with "${prevOwner}"`);
      } else {
        aliasToThemeId.set(aliasKey, id);
      }
    }
  }

  // WCAG contrast audit
  if (cleanSeeds.background && cleanSeeds.foreground) {
    const cr = contrastRatio(cleanSeeds.background, cleanSeeds.foreground);
    if (cr < 4.0) {
      warnings.push(`${ctx} Low foreground/background contrast ratio: ${cr.toFixed(2)}:1 (< 4.0 triggers host warning)`);
    }
  }
  if (cleanSeeds.primary && cleanSeeds.primaryForeground) {
    const pcr = contrastRatio(cleanSeeds.primary, cleanSeeds.primaryForeground);
    if (pcr < 3.0) {
      warnings.push(`${ctx} Low primary/primaryForeground contrast ratio: ${pcr.toFixed(2)}:1`);
    }
  }

  const official = {
    id,
    label: label.trim(),
    mode,
    seeds: cleanSeeds,
    ...(cleanSyntax ? { syntax: cleanSyntax } : {}),
    ...(cleanWallpapers ? { wallpapers: cleanWallpapers } : {}),
  };

  const jsonBytes = Buffer.byteLength(JSON.stringify(official, null, 2) + "\n", "utf8");
  if (jsonBytes > MAX_THEME_FILE_BYTES) {
    errors.push(`${ctx} Emitted theme JSON is ${jsonBytes} bytes (exceeds strict ${MAX_THEME_FILE_BYTES}-byte 64 KiB limit)`);
  }

  return {
    fileName,
    official,
    jsonBytes,
    x_chuanban: ext ?? null,
    onyxDefault: simulateOnyx(official, 0),
    onyxStrong: simulateOnyx(official, 1),
  };
}

export function compileTokens({ checkOnly = false, quiet = false } = {}) {
  const metaPath = path.join(TOKENS_DIR, "plugin-meta.json");
  const pluginMeta = JSON.parse(fs.readFileSync(metaPath, "utf8"));

  const themeFiles = fs
    .readdirSync(THEMES_SRC_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort();

  if (themeFiles.length === 0) {
    throw new Error("No source theme JSON files found in tokens/themes/");
  }

  const errors = [];
  const warnings = [];
  const seenIds = new Set();
  const seenModeLabels = new Set();
  const aliasToThemeId = new Map();
  const referencedAssets = new Map();
  const compiled = [];

  for (const fileName of themeFiles) {
    const raw = JSON.parse(fs.readFileSync(path.join(THEMES_SRC_DIR, fileName), "utf8"));
    const item = validateTheme(
      fileName,
      raw,
      seenIds,
      seenModeLabels,
      aliasToThemeId,
      errors,
      warnings,
      referencedAssets
    );
    if (item) compiled.push(item);
  }

  // Deterministic ordering by x_chuanban.order then id (locale-independent UTF-16 code-unit order)
  compiled.sort((a, b) => {
    const oa = a.x_chuanban?.order ?? 999;
    const ob = b.x_chuanban?.order ?? 999;
    if (oa !== ob) return oa - ob;
    return a.official.id < b.official.id ? -1 : a.official.id > b.official.id ? 1 : 0;
  });

  if (warnings.length > 0 && !quiet) {
    console.warn("Warnings:");
    for (const w of warnings) console.warn("  !", w);
  }

  if (errors.length > 0) {
    const msg = `Token validation failed with ${errors.length} error(s):\n` + errors.map((e) => `  ✗ ${e}`).join("\n");
    throw new Error(msg);
  }

  // Deterministic sorted lookup table (locale-independent so macOS & Windows zh-CN produce identical bytes)
  const presetLookup = {};
  for (const [k, v] of [...aliasToThemeId.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
    presetLookup[k] = v;
  }

  if (!checkOnly) {
    // 1. Emit Layer 1 Pure Official Plugin -> plugins/chuanban-antigravity-themes/
    fs.rmSync(OUT_PLUGIN_DIR, { recursive: true, force: true });
    fs.mkdirSync(path.join(OUT_PLUGIN_DIR, "themes"), { recursive: true });

    fs.writeFileSync(
      path.join(OUT_PLUGIN_DIR, "plugin.json"),
      JSON.stringify(pluginMeta, null, 2) + "\n",
      "utf8"
    );

    for (const [relDest, srcPath] of referencedAssets.entries()) {
      const absDest = path.join(OUT_PLUGIN_DIR, relDest);
      fs.mkdirSync(path.dirname(absDest), { recursive: true });
      fs.copyFileSync(srcPath, absDest);
    }

    for (const item of compiled) {
      fs.writeFileSync(
        path.join(OUT_PLUGIN_DIR, "themes", item.fileName),
        JSON.stringify(item.official, null, 2) + "\n",
        "utf8"
      );
    }

    const readmeLines = [
      `# ${pluginMeta.display_name}`,
      "",
      pluginMeta.description,
      "",
      "## Included Presets",
      "",
      "| Order | Preset | Legacy ID | Mode | Background | Primary | Wallpapers | JSON Size |",
      "| :---: | :--- | :--- | :---: | :---: | :---: | :---: | ---: |",
      ...compiled.map((c) => {
        const wps = c.official.wallpapers ? Object.keys(c.official.wallpapers).join(", ") : "—";
        return `| ${c.x_chuanban.order} | **${c.official.label}** (\`${c.official.id}\`) | \`${c.x_chuanban.legacyPresetId}\` | \`${c.official.mode}\` | \`${c.official.seeds.background}\` | \`${c.official.seeds.primary}\` | ${wps} | ${c.jsonBytes} B |`;
      }),
      "",
      "> Auto-generated from `tokens/` by `scripts/build.mjs`. Do not hand-edit `plugins/chuanban-antigravity-themes/`.",
      "",
    ];
    fs.writeFileSync(path.join(OUT_PLUGIN_DIR, "README.md"), readmeLines.join("\n"), "utf8");

    // 2. Emit Layer 3 Deterministic Consumer Bundle -> src/generated/chuanban-themes-bundle.json
    fs.mkdirSync(path.dirname(OUT_BUNDLE_PATH), { recursive: true });
    const bundle = {
      schemaVersion: 2,
      pluginName: pluginMeta.name,
      pluginVersion: pluginMeta.version,
      defaultLightPresetId: "chuanban-morandi-light",
      defaultDarkPresetId: "chuanban-onyx-slate-dark",
      warmNightPresetId: "chuanban-claude-warm-dark",
      presetLookup,
      themes: compiled.map((c) => ({
        ...c.official,
        x_chuanban: c.x_chuanban,
      })),
    };
    fs.writeFileSync(OUT_BUNDLE_PATH, JSON.stringify(bundle, null, 2) + "\n", "utf8");
  }

  if (!quiet) {
    console.log(
      `✓ Validated & ${checkOnly ? "checked" : "built"} ${compiled.length} official plugin themes ` +
      `(${compiled.filter((c) => c.official.mode === "light").length} light + ` +
      `${compiled.filter((c) => c.official.mode === "dark").length} dark, ` +
      `${referencedAssets.size} wallpaper asset(s), ${Object.keys(presetLookup).length} alias keys):`
    );
    for (const c of compiled) {
      const d0 = c.onyxDefault;
      const d1 = c.onyxStrong;
      console.log(
        `  • [${String(c.x_chuanban.order).padStart(2, "0")}] ${c.official.label} (${c.x_chuanban.zhLabel} · ${c.x_chuanban.legacyPresetId}) ` +
        `[${c.official.mode}] (${c.jsonBytes}B) | FG/BG ${d0.contrastFgBg}:1 | Primary ${d0.contrastPrimary}:1`
      );
      console.log(
        `      5-seed derived sidebar=${d0.derivedOnly5Seeds.sidebar} card=${d0.derivedOnly5Seeds.card} -> ` +
        `18-seed locked sidebar=${d0.effective18Seeds.sidebar} card=${d0.effective18Seeds.card} | ` +
        `strong sidebar=${d1.effective18Seeds.sidebar} border=${d1.effective18Seeds.border}`
      );
    }
  }

  return { pluginMeta, compiled, warnings, presetLookup };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  try {
    compileTokens({ checkOnly: process.argv.includes("--check") });
  } catch (err) {
    console.error(err.message || err);
    process.exit(1);
  }
}
