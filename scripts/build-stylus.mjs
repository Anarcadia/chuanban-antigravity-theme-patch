#!/usr/bin/env node
/**
 * Chuanban Antigravity Remote — Stylus UserCSS & Standalone CSS Compiler
 *
 * Single-Source-of-Truth compiler that reads canonical `tokens/themes/*.json`
 * and `tokens/assets/*` directly from `chuanban-antigravity-theme-patch`,
 * emitting browser-ready Stylus stylesheets for `https://antigravity.google.com/remote`:
 *
 *   1. Unified UserCSS (USO preprocessor, zero stylus-lang CSS4 parser hazards):
 *      `dist/stylus/chuanban-antigravity-remote.user.css`
 *      - Native Stylus `@advanced dropdown` + `@var range` controls
 *      - Light-mode guard (`:not(.dark):not(.theme-dark)`) so native Dark Mode stays intact
 *
 *   2. Standalone pure-CSS sheets (zero preprocessor, compatible with any CSS injector):
 *      `dist/stylus/standalone/chuanban-remote-<preset>.css`
 *
 * Usage:
 *   node scripts/build-stylus.mjs [--check] [--all-themes]
 *
 * Default initial wave: the 3 flagship light themes (`meadow-light`, `morandi-light`, `absolutely-light`).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, "..");
export const TOKENS_DIR = path.join(REPO_ROOT, "tokens");
export const THEMES_SRC_DIR = path.join(TOKENS_DIR, "themes");
export const ASSETS_SRC_DIR = path.join(TOKENS_DIR, "assets");
export const STYLES_SRC_DIR = path.join(REPO_ROOT, "src", "styles");
export const OUT_STYLUS_DIR = path.join(REPO_ROOT, "dist", "stylus");
export const OUT_STANDALONE_DIR = path.join(OUT_STYLUS_DIR, "standalone");

const INITIAL_LIGHT_THEMES = [
  "meadow-light.json",
  "morandi-light.json",
  "absolutely-light.json",
];

const SYNTAX_VAR_MAP = {
  comment: "--syntax-comment",
  punctuation: "--syntax-punctuation",
  property: "--syntax-property",
  deleted: "--syntax-deleted",
  inserted: "--syntax-inserted",
  tag: "--syntax-tag",
  constant: "--syntax-constant",
  number: "--syntax-number",
  string: "--syntax-string",
  attrName: "--syntax-attr-name",
  builtin: "--syntax-builtin",
  operator: "--syntax-operator",
  variable: "--syntax-variable",
  attrValue: "--syntax-attr-value",
  keyword: "--syntax-keyword",
  function: "--syntax-function",
  className: "--syntax-class-name",
  regex: "--syntax-regex",
};

const EXTENDED_SEED_TOKENS = [
  { key: "link", tokens: ["--link", "--color-link"] },
  { key: "success", tokens: ["--success", "--color-success"] },
  { key: "warning", tokens: ["--warning", "--color-warning"] },
  { key: "error", tokens: ["--error", "--color-error"] },
  { key: "homeGlow", tokens: ["--home-glow"] },
  { key: "sidebar", strongKey: "sidebarStrong", tokens: ["--sidebar", "--shell", "--vscode-sideBar-background"] },
  { key: "card", strongKey: "cardStrong", tokens: ["--card", "--glass"] },
  { key: "border", strongKey: "borderStrong", tokens: ["--border", "--sidebar-border"] },
  { key: "cardBorder", strongKey: "cardBorderStrong", tokens: ["--card-border", "--card-edge", "--sash-line", "--glass-border"] },
];

// Scoped light-mode selectors:
// - `body[data-agy-theme]` ensures we only style the Antigravity workspace shell on antigravity.google.com
// - `:not(.dark):not(.theme-dark)` ensures switching Remote to Dark Mode immediately yields cleanly
const LIGHT_HTML = "html:has(> body[data-agy-theme]:not(.dark):not(.theme-dark))";
const LIGHT_BODY = "body[data-agy-theme]:not(.dark):not(.theme-dark)";
const LIGHT_STRONG_HTML = 'html:has(> body[data-agy-theme][data-agy-contrast="strong"]:not(.dark):not(.theme-dark))';
const LIGHT_STRONG_BODY = 'body[data-agy-theme][data-agy-contrast="strong"]:not(.dark):not(.theme-dark)';

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function loadWallpaperDataUri(relSrc) {
  // Token JSON stores e.g. `assets/wallpapers/meadow-limestone-wallpaper.webp`;
  // canonical asset lives in `tokens/assets/<basename>`.
  const baseName = path.basename(relSrc);
  const absPath = path.join(ASSETS_SRC_DIR, baseName);
  if (!fs.existsSync(absPath)) {
    throw new Error(`Wallpaper asset not found: ${absPath} (referenced by ${relSrc})`);
  }
  const ext = path.extname(absPath).toLowerCase();
  const mime =
    ext === ".webp"
      ? "image/webp"
      : ext === ".png"
        ? "image/png"
        : ext === ".svg"
          ? "image/svg+xml"
          : "image/jpeg";
  const b64 = fs.readFileSync(absPath).toString("base64");
  return `data:${mime};base64,${b64}`;
}

function stripBlockComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "").trim();
}

function assertNoCommentClose(str, label) {
  if (str.includes("*/")) {
    throw new Error(`Forbidden "*/" inside UserCSS EOT block (${label}); would prematurely close metadata header.`);
  }
}

function buildFontFacesBlock() {
  const raw = fs.readFileSync(path.join(STYLES_SRC_DIR, "00-font-faces.css"), "utf8");
  return stripBlockComments(raw);
}

function computeThemeTokenVars(theme, isStrong = false) {
  const seeds = theme.seeds || {};
  const ext = theme.x_chuanban || {};
  const rootVars = {};
  const syntaxVars = {};

  if (seeds.background) {
    rootVars["--background"] = seeds.background;
    rootVars["--body-background"] = seeds.background;
    rootVars["--content"] = seeds.background;
    rootVars["--vscode-editor-background"] = seeds.background;
  }

  if (seeds.foreground) {
    rootVars["--foreground"] = seeds.foreground;
    rootVars["--vscode-foreground"] = seeds.foreground;
    const baseBg = seeds.background || "#FFFFFF";
    const mix = (pct) => `color-mix(in srgb, ${seeds.foreground} ${pct}, ${baseBg})`;
    rootVars["--secondary-foreground"] = mix(isStrong ? "88%" : "78%");
    rootVars["--muted-foreground"] = mix(isStrong ? "70%" : "58%");
    rootVars["--placeholder"] = mix(isStrong ? "57%" : "45%");
    rootVars["--secondary"] = `color-mix(in srgb, ${seeds.foreground} 7%, transparent)`;
    rootVars["--muted"] = `color-mix(in srgb, ${seeds.foreground} 5%, transparent)`;
  }

  if (seeds.primary) {
    rootVars["--primary"] = seeds.primary;
    rootVars["--accent"] = seeds.primary;
    rootVars["--cta"] = seeds.primary;
    rootVars["--editor-selection-background"] = `color-mix(in srgb, ${seeds.primary} 28%, transparent)`;
    rootVars["--editor-comment-selection-background"] = `color-mix(in srgb, ${seeds.primary} 18%, transparent)`;
  }

  if (seeds.primaryForeground) {
    rootVars["--primary-foreground"] = seeds.primaryForeground;
    rootVars["--cta-foreground"] = seeds.primaryForeground;
  }

  if (seeds.codeForeground) {
    rootVars["--code-foreground"] = seeds.codeForeground;
  }

  for (const entry of EXTENDED_SEED_TOKENS) {
    const val = (isStrong && entry.strongKey && seeds[entry.strongKey]) || seeds[entry.key];
    if (val) {
      for (const token of entry.tokens) {
        rootVars[token] = val;
      }
    }
  }

  const effCard = (isStrong && seeds.cardStrong) || seeds.card;
  if (effCard) {
    rootVars["--popover"] = effCard;
    rootVars["--popover-foreground"] = seeds.foreground || "#1F1E1D";
    rootVars["--onyx-frame"] = effCard;
    rootVars["--onyx-well"] = (isStrong && seeds.sidebarStrong) || seeds.sidebar || effCard;
    rootVars["--onyx-raised"] = effCard;
    rootVars["--onyx-selected"] = effCard;
    rootVars["--onyx-key"] = effCard;
    rootVars["--glass-highlight"] = `color-mix(in srgb, #FFFFFF 75%, ${effCard})`;
  }

  if (!isStrong && ext.onyxExactOverrides) {
    const ox = ext.onyxExactOverrides;
    if (ox.onyxFrame) rootVars["--onyx-frame"] = ox.onyxFrame;
    if (ox.onyxWell) rootVars["--onyx-well"] = ox.onyxWell;
    if (ox.onyxRaised) rootVars["--onyx-raised"] = ox.onyxRaised;
    if (ox.onyxSelected) rootVars["--onyx-selected"] = ox.onyxSelected;
    if (ox.onyxKey) rootVars["--onyx-key"] = ox.onyxKey;
    if (ox.sidebarSecondary) rootVars["--sidebar-secondary"] = ox.sidebarSecondary;
    if (ox.sidebarMuted) rootVars["--sidebar-muted"] = ox.sidebarMuted;
    if (ox.glass) rootVars["--glass"] = ox.glass;
  }

  const comp = ext.composer || {};
  if (comp.trayBg) rootVars["--ag-composer-tray-bg"] = comp.trayBg;
  if (comp.trayDivider) rootVars["--ag-composer-tray-divider"] = comp.trayDivider;
  if (comp.cardBg) rootVars["--ag-composer-card-bg"] = comp.cardBg;
  if (comp.sealBorder) rootVars["--ag-seal-chat-border"] = comp.sealBorder;
  if (comp.sealHoverBorder) rootVars["--ag-seal-chat-hover-border"] = comp.sealHoverBorder;
  if (comp.sealFocusBorder) rootVars["--ag-seal-chat-focus-border"] = comp.sealFocusBorder;
  if (comp.sealFocusShadow) rootVars["--ag-seal-chat-focus-shadow"] = comp.sealFocusShadow;
  if (comp.sendBtnBg) rootVars["--ag-send-btn-bg"] = comp.sendBtnBg;
  if (comp.sendBtnHoverBg) rootVars["--ag-send-btn-hover-bg"] = comp.sendBtnHoverBg;

  if (theme.syntax) {
    for (const [k, cssVar] of Object.entries(SYNTAX_VAR_MAP)) {
      if (theme.syntax[k]) syntaxVars[cssVar] = theme.syntax[k];
    }
    syntaxVars["--syntax-default-fg"] = seeds.codeForeground || "var(--foreground)";
  }

  return { rootVars, syntaxVars };
}

function formatVarDecls(map, indent = "  ") {
  return Object.entries(map)
    .map(([k, v]) => `${indent}${k}: ${v} !important;`)
    .join("\n");
}

function buildMeadowWallpaperCss(theme) {
  const chatWp = theme.wallpapers?.chat;
  const homeWp = theme.wallpapers?.home;
  if (!chatWp?.src) return "";
  const dataUri = loadWallpaperDataUri(chatWp.src);
  const chatOpacity = typeof chatWp.opacity === "number" ? chatWp.opacity : 0.92;
  const homeOpacity = typeof homeWp?.opacity === "number" ? homeWp.opacity : 0.72;
  const chatVeil = Math.max(0, Math.min(1, Number((1 - chatOpacity).toFixed(2))));
  const homeVeil = Math.max(0, Math.min(1, Number((1 - homeOpacity).toFixed(2))));

  // Apply directly as layered background-image on the main content sheet so it:
  // 1) Stays clipped strictly inside the chat/home canvas (never bleeds over sidebar)
  // 2) Needs zero DOM injection and creates zero z-index stacking hazards
  // 3) Honors both normal (chat: 0.92, home: 0.72) and strong-contrast (+55% veil) readability
  return [
    `${LIGHT_HTML} {`,
    `  --ag-meadow-wp-img: url("${dataUri}");`,
    `}`,
    `${LIGHT_BODY} .agy-sheet[data-sheet-inset] [data-main-content-body],`,
    `${LIGHT_BODY} .agy-sheet:not([data-sheet-inset]) {`,
    `  background-color: var(--background) !important;`,
    `  background-image: linear-gradient(rgb(250 251 249 / ${chatVeil}), rgb(250 251 249 / ${chatVeil})), var(--ag-meadow-wp-img) !important;`,
    `  background-size: cover !important;`,
    `  background-position: center !important;`,
    `  background-repeat: no-repeat !important;`,
    `}`,
    `${LIGHT_BODY} .agy-sheet[data-sheet-inset] [data-main-content-body]:has(.agy-home),`,
    `${LIGHT_BODY} .agy-sheet:not([data-sheet-inset]):has(.agy-home) {`,
    `  background-image: linear-gradient(rgb(250 251 249 / ${homeVeil}), rgb(250 251 249 / ${homeVeil})), var(--ag-meadow-wp-img) !important;`,
    `}`,
    `${LIGHT_STRONG_BODY} .agy-sheet[data-sheet-inset] [data-main-content-body],`,
    `${LIGHT_STRONG_BODY} .agy-sheet:not([data-sheet-inset]) {`,
    `  background-image: linear-gradient(rgb(250 251 249 / 0.58), rgb(250 251 249 / 0.58)), var(--ag-meadow-wp-img) !important;`,
    `}`,
  ].join("\n");
}

function buildThemeSpecificCss(theme, { wallpaperPlaceholder = false } = {}) {
  const { rootVars, syntaxVars } = computeThemeTokenVars(theme, false);
  const { rootVars: strongRootVars } = computeThemeTokenVars(theme, true);
  const ext = theme.x_chuanban || {};
  const proseMode = ext.typography?.proseMode || "editorial-serif";
  const isFlatSurface = Boolean(ext.renderHints?.disableBackdropBlur);

  const blocks = [];

  blocks.push(
    [
      `${LIGHT_HTML},`,
      `${LIGHT_BODY} {`,
      `  color-scheme: light !important;`,
      formatVarDecls(rootVars),
      `}`,
    ].join("\n")
  );

  blocks.push(
    [
      `${LIGHT_STRONG_HTML},`,
      `${LIGHT_STRONG_BODY} {`,
      formatVarDecls(strongRootVars),
      `}`,
    ].join("\n")
  );

  blocks.push(
    [
      `${LIGHT_BODY} {`,
      formatVarDecls(syntaxVars),
      `}`,
    ].join("\n")
  );

  if (proseMode === "native-sans") {
    blocks.push(
      [
        `${LIGHT_BODY}:not([data-agy-font="inter"]) :is([data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, .select-text, .prose, .markdown, article),`,
        `${LIGHT_BODY}:not([data-agy-font="inter"]) :is([data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, .select-text, .prose, .markdown, article) :is(p, li, blockquote, h1, h2, h3, h4, h5, h6, td, th) {`,
        `  font-family: var(--font-sans) !important;`,
        `  font-weight: 400;`,
        `  font-variation-settings: "ROND" 0, "slnt" 0, "wdth" 100 !important;`,
        `  letter-spacing: 0;`,
        `}`,
        `${LIGHT_BODY} :is([data-markdown-root], .select-text, .prose, .markdown) :is(p, li, blockquote) {`,
        `  line-height: 1.65;`,
        `}`,
        `${LIGHT_BODY}:not([data-agy-font="inter"]) :is([data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, .select-text, .prose, .markdown, article) :is(strong, b, h1, h2, h3, h4, h5, h6, th, .font-semibold, .font-bold),`,
        `${LIGHT_BODY}:not([data-agy-font="inter"]) :is([data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, .select-text, .prose, .markdown, article) :is(strong, b, h1, h2, h3, h4, h5, h6, th, .font-semibold, .font-bold) :is(p, li, blockquote, td) {`,
        `  font-weight: var(--ag-native-sans-bold-w, 575) !important;`,
        `  font-variation-settings: "ROND" 0, "slnt" 0, "wdth" 100, "wght" var(--ag-native-sans-bold-w, 575) !important;`,
        `}`,
        `${LIGHT_BODY}:not([data-agy-font="inter"]) :is([data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, .select-text, .prose, .markdown, article) :is(i, em, .italic):not(.codicon, .google-symbols) {`,
        `  font-style: italic !important;`,
        `  font-variation-settings: "ROND" 0, "slnt" -10, "wdth" 100 !important;`,
        `}`,
      ].join("\n")
    );
  } else {
    blocks.push(
      [
        `${LIGHT_BODY} :is([data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, .select-text, .prose, .markdown, article),`,
        `${LIGHT_BODY} :is([data-markdown-root], .select-text, .prose, .markdown, article) :is(p, li, blockquote, h1, h2, h3, h4, h5, h6, td, th) {`,
        `  --font-weight-light: 300;`,
        `  --font-weight-normal: 400;`,
        `  --font-weight-medium: 500;`,
        `  --font-weight-semibold: 600;`,
        `  --font-weight-bold: 700;`,
        `  --font-weight-black: 900;`,
        `  --agy-gsf-bold-wght: 600;`,
        `  --agy-gsf-fvs: normal;`,
        `  --agy-gsf-italic: italic;`,
        `  font-family: var(--ag-prose-serif-stack);`,
        `  font-weight: 400;`,
        `  font-variation-settings: var(--ag-prose-serif-fvs, normal);`,
        `  font-variant-ligatures: normal;`,
        `  font-variant-numeric: lining-nums;`,
        `  letter-spacing: -0.003em;`,
        `}`,
        `${LIGHT_BODY} :is([data-markdown-root], .select-text, .prose, .markdown) :is(p, li, blockquote) {`,
        `  line-height: 1.62;`,
        `}`,
        `${LIGHT_BODY} :is([data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, .select-text, .prose, .markdown, article) :is(strong, b, h1, h2, h3, h4, h5, h6, th, .font-semibold, .font-bold) {`,
        `  font-weight: 600;`,
        `  font-variation-settings: var(--ag-prose-serif-bold-fvs, normal);`,
        `}`,
        `${LIGHT_BODY} :is([data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, .select-text, .prose, .markdown, article) :is(i, em, .italic):not(.codicon, .google-symbols) {`,
        `  font-style: italic !important;`,
        `  font-variation-settings: var(--ag-prose-serif-fvs, normal);`,
        `}`,
      ].join("\n")
    );
  }

  if (isFlatSurface) {
    blocks.push(
      [
        `${LIGHT_BODY} :is([role="menu"], [role="listbox"], [role="dialog"], [data-radix-popper-content-wrapper] > div, .agy-overlay, .surface-glass, [data-slot="dropdown-menu-content"], [data-slot="select-content"], [data-slot="popover-content"]) {`,
        `  backdrop-filter: none !important;`,
        `  -webkit-backdrop-filter: none !important;`,
        `  background-image: none !important;`,
        `}`,
        `${LIGHT_BODY} :is([role="menu"], [data-select-popup], [data-slot="dropdown-menu-content"], [data-slot="select-content"], [data-slot="popover-content"], [data-mention-menu]:where([role="listbox"]), [data-chat-mention-menu]:where([role="listbox"])) {`,
        `  background-color: var(--card) !important;`,
        `  border: 1px solid var(--card-border) !important;`,
        `}`,
        `${LIGHT_BODY} :is(#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"], .surface-composer, .surface-composer.bg-card-border),`,
        `${LIGHT_BODY} :is(#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"], .surface-composer, .surface-composer.bg-card-border):focus-within {`,
        `  --ag-composer-bw: 1px;`,
        `  border-width: 1px !important;`,
        `}`,
      ].join("\n")
    );
  }

  if (theme.wallpapers?.chat?.src) {
    if (wallpaperPlaceholder) {
      // Stylus usercss-meta unescapes `*\/` inside `<<<EOT ... EOT;` via `unescapeComment`
      blocks.push("/*[[meadowWallpaper]]*\\/");
    } else {
      blocks.push(buildMeadowWallpaperCss(theme));
    }
  }

  return blocks.join("\n\n");
}

function buildFontModeCss(mode) {
  if (mode === "native") {
    return [
      `${LIGHT_HTML},`,
      `${LIGHT_BODY},`,
      `${LIGHT_BODY} :where(.font-sans) {`,
      `  --font-sans: 'Google Sans Flex', 'Google Sans', 'PingFang SC', 'Hiragino Sans GB', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, 'Microsoft YaHei UI', 'Microsoft YaHei', sans-serif !important;`,
      `  --editor-font-family: 'Google Sans Code', ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Monaco, 'Cascadia Mono', Consolas, 'PingFang SC', 'Microsoft YaHei UI', monospace !important;`,
      `  --font-mono: var(--editor-font-family) !important;`,
      `  --default-font-family: var(--font-sans) !important;`,
      `  --default-mono-font-family: var(--font-mono) !important;`,
      `  --font-family: var(--font-sans) !important;`,
      `  --ag-prose-serif-stack: var(--font-sans);`,
      `  --ag-composer-font-stack: var(--font-sans);`,
      `}`,
    ].join("\n");
  }

  return [
    buildFontFacesBlock(),
    "",
    `${LIGHT_HTML},`,
    `${LIGHT_BODY},`,
    `${LIGHT_BODY} :where(.font-sans) {`,
    `  --font-sans: 'Google Sans Flex', 'Google Sans', var(--ag-sarasa-ui, 'AgSarasaUI'), 'Sarasa UI SC', '更纱黑体 UI SC', 'PingFang SC', 'Hiragino Sans GB', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, 'Microsoft YaHei UI', 'Microsoft YaHei', sans-serif !important;`,
    `  --vscode-font-family: var(--font-sans) !important;`,
    `  --editor-font-family: 'Anthropic Mono', 'Anthropic Mono Web', 'anthropic-mono', 'Sarasa Mono Slab SC', '等距更纱黑体 Slab SC', 'Google Sans Code', ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Monaco, Consolas, monospace !important;`,
    `  --font-mono: var(--editor-font-family) !important;`,
    `  --default-font-family: var(--font-sans) !important;`,
    `  --default-mono-font-family: var(--font-mono) !important;`,
    `  --font-family: var(--font-sans) !important;`,
    `  --ag-prose-serif-stack: 'Anthropic Serif', 'Anthropic Serif Web Display Light', 'Anthropic Serif Web', 'Anthropic Serif Web Text Light', 'anthropic-serif', 'Tiempos Text', 'Tiempos', 'Sarasa Mono Slab SC', '等距更纱黑体 Slab SC', 'Sarasa Gothic SC', '更纱黑体 SC', 'PingFang SC', Georgia, Cambria, 'Times New Roman', 'Microsoft YaHei UI', serif;`,
    `  --ag-composer-font-stack: 'Sarasa Mono Slab SC', '等距更纱黑体 Slab SC', 'Anthropic Mono', 'Anthropic Mono Web', 'Google Sans Code', ui-monospace, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei UI', 'Microsoft YaHei', monospace;`,
    `}`,
    `${LIGHT_BODY}[data-agy-font="inter"],`,
    `${LIGHT_BODY}[data-agy-font="inter"] :where(.font-sans) {`,
    `  --font-sans: 'Inter', var(--ag-sarasa-ui, 'AgSarasaUI'), 'Sarasa UI SC', '更纱黑体 UI SC', 'PingFang SC', 'Hiragino Sans GB', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, 'Microsoft YaHei UI', 'Microsoft YaHei', sans-serif !important;`,
    `  --vscode-font-family: var(--font-sans) !important;`,
    `}`,
  ].join("\n");
}

function buildPlatformCss(platform) {
  if (platform === "darwin") {
    return [
      `${LIGHT_HTML} {`,
      `  --ag-ink-shadow-xs: 0 0 0.38px color-mix(in srgb, currentColor 48%, transparent);`,
      `  --ag-ink-shadow-sm: 0 0 0.44px color-mix(in srgb, currentColor 54%, transparent);`,
      `  --ag-ink-shadow-md: 0 0 0.48px color-mix(in srgb, currentColor 58%, transparent);`,
      `  --ag-ink-shadow-prose: 0 0 0.48px color-mix(in srgb, currentColor 58%, transparent);`,
      `  --ag-ink-shadow-prose-bold: 0 0 0.55px color-mix(in srgb, currentColor 64%, transparent);`,
      `  --ag-ui-w-row: 388;`,
      `  --ag-ui-w-mid: 430;`,
      `  --ag-ui-w-ctrl: 455;`,
      `  --ag-ui-w-dlg: 488;`,
      `  --ag-ui-w-sel: 488;`,
      `  --ag-native-sans-bold-w: 575;`,
      `}`,
      `${LIGHT_BODY}:not([data-agy-font="inter"]),`,
      `${LIGHT_BODY}:not([data-agy-font="inter"]) :where(.font-sans:not([data-markdown-root]):not([data-markdown-root] *)) {`,
      `  --font-weight-light: 245;`,
      `  --font-weight-normal: 340;`,
      `  --font-weight-medium: 430;`,
      `  --font-weight-semibold: 495;`,
      `  --font-weight-bold: 560;`,
      `  --agy-gsf-bold-wght: 455;`,
      `}`,
      `${LIGHT_BODY} :where(b, strong, .font-semibold, .font-bold) {`,
      `  --agy-gsf-bold-wght: 545;`,
      `  font-weight: 545;`,
      `}`,
      `${LIGHT_BODY},`,
      `${LIGHT_BODY} :is(header, nav, [role="menu"], [role="menuitem"], [role="listbox"], [role="option"], [role="dialog"], .agy-overlay, .agy-overlay-item) {`,
      `  text-shadow: var(--ag-ink-shadow-xs);`,
      `}`,
      `${LIGHT_BODY} :is([role="dialog"] :is(h1, h2, h3, .font-medium, .font-semibold), [role="menu"] :is(h2, h3, h4, .font-medium)) {`,
      `  text-shadow: var(--ag-ink-shadow-sm);`,
      `}`,
      `${LIGHT_BODY} :is([data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, .select-text, .prose, .markdown, article),`,
      `${LIGHT_BODY} :is([data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, .prose, .markdown, article) :is(p, li, blockquote, td, a, em, i) {`,
      `  text-shadow: var(--ag-ink-shadow-prose);`,
      `}`,
      `${LIGHT_BODY} :is([data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, .select-text, .prose, .markdown, article) :is(strong, b, h1, h2, h3, h4, h5, h6, th, .font-semibold, .font-bold) {`,
      `  text-shadow: var(--ag-ink-shadow-prose-bold);`,
      `}`,
    ].join("\n");
  }

  if (platform === "win32") {
    return [
      `${LIGHT_HTML} {`,
      `  --ag-sarasa-ui: 'Sarasa UI SC';`,
      `  --ag-ink-shadow-xs: none !important;`,
      `  --ag-ink-shadow-sm: none !important;`,
      `  --ag-ink-shadow-md: none !important;`,
      `  --ag-ink-shadow-prose: none !important;`,
      `  --ag-ink-shadow-prose-bold: none !important;`,
      `  --ag-native-sans-bold-w: 600;`,
      `  --ag-prose-serif-fvs: 'wght' 400, 'opsz' 16;`,
      `  --ag-prose-serif-bold-fvs: 'wght' 600, 'opsz' 16;`,
      `}`,
      `${LIGHT_BODY}:not([data-agy-font="inter"]),`,
      `${LIGHT_BODY}:not([data-agy-font="inter"]) :where(.font-sans:not([data-markdown-root]):not([data-markdown-root] *)) {`,
      `  --font-weight-normal: 400;`,
      `  font-weight: 400;`,
      `}`,
      `${LIGHT_BODY},`,
      `${LIGHT_BODY} :is([data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, .agy-composer-footer, [data-testid="input-box-bottom-toolbar"], .agy-sidebar-row, button[data-testid="project-header"], button[data-project-card="true"], [data-project-label], [data-testid="conversation-row-sidebar"], [data-testid="conversation-row-history"], [role="menu"], [role="menuitem"], [role="listbox"], [role="option"], [role="dialog"]) {`,
      `  text-shadow: none !important;`,
      `}`,
    ].join("\n");
  }

  return "";
}

function buildWaxSealCss(enabled) {
  if (!enabled) {
    return [
      `${LIGHT_BODY} :is(#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"], .surface-composer, .surface-composer.bg-card-border),`,
      `${LIGHT_BODY} :is(#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"], .surface-composer, .surface-composer.bg-card-border):is(:hover, :focus-within) {`,
      `  --ag-composer-bw: 1px;`,
      `  border: 1px solid var(--card-border) !important;`,
      `  box-shadow: none !important;`,
      `}`,
      `${LIGHT_BODY} :is(.agy-floating-composer-pill.surface-composer, .agy-floating-composer-expanded .surface-composer) {`,
      `  box-shadow: 0 12px 30px -8px rgba(0, 0, 0, 0.18), 0 4px 10px -2px rgba(0, 0, 0, 0.08) !important;`,
      `}`,
    ].join("\n");
  }

  return [
    `${LIGHT_BODY} :is(#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"], .surface-composer, .surface-composer.bg-card-border) {`,
    `  border: var(--ag-composer-bw, 2px) solid var(--ag-seal-chat-border, var(--card-border)) !important;`,
    `  box-shadow: var(--ag-seal-chat-shadow, 0 2px 8px -2px rgba(45, 58, 62, 0.06)) !important;`,
    `}`,
    `${LIGHT_BODY} :is(#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"], .surface-composer, .surface-composer.bg-card-border):hover:not(:focus-within) {`,
    `  border-color: var(--ag-seal-chat-hover-border, color-mix(in srgb, var(--primary) 58%, var(--card-border))) !important;`,
    `}`,
    `${LIGHT_BODY} :is(#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"], .surface-composer, .surface-composer.bg-card-border):focus-within {`,
    `  border: var(--ag-composer-bw, 2px) solid var(--ag-seal-chat-focus-border, var(--primary)) !important;`,
    `  box-shadow: var(--ag-seal-chat-focus-shadow, 0 0 0 3px color-mix(in srgb, var(--primary) 20%, transparent)) !important;`,
    `}`,
    `${LIGHT_BODY} :is(.agy-floating-composer-pill.surface-composer, .agy-floating-composer-expanded .surface-composer) {`,
    `  box-shadow: var(--ag-seal-chat-shadow, 0 2px 8px -2px rgba(45, 58, 62, 0.06)), 0 12px 30px -8px rgba(15, 20, 18, 0.16), 0 4px 10px -2px rgba(15, 20, 18, 0.07) !important;`,
    `}`,
    `${LIGHT_BODY} :is(.agy-floating-composer-pill.surface-composer, .agy-floating-composer-expanded .surface-composer):focus-within {`,
    `  box-shadow: var(--ag-seal-chat-focus-shadow, 0 6px 20px -4px rgba(61, 100, 112, 0.16)), 0 14px 34px -8px rgba(15, 20, 18, 0.18), 0 4px 12px -2px rgba(15, 20, 18, 0.08) !important;`,
    `}`,
  ].join("\n");
}

function buildSharedCoreCss({ chatFontSizeExpr }) {
  return [
    `${LIGHT_HTML} {`,
    `  --ag-chat-font-size: ${chatFontSizeExpr};`,
    `  --ag-ink-shadow-xs: none;`,
    `  --ag-ink-shadow-sm: none;`,
    `  --ag-ink-shadow-md: none;`,
    `  --ag-ink-shadow-prose: none;`,
    `  --ag-ink-shadow-prose-bold: none;`,
    `  --ag-ui-w-row: 400;`,
    `  --ag-ui-w-mid: 450;`,
    `  --ag-ui-w-ctrl: 500;`,
    `  --ag-ui-w-dlg: 500;`,
    `  --ag-ui-w-sel: 520;`,
    `}`,
    ``,
    `${LIGHT_BODY}:not([data-agy-font="inter"]),`,
    `${LIGHT_BODY}:not([data-agy-font="inter"]) :where(.font-sans) {`,
    `  --font-weight-light: 250;`,
    `  --font-weight-normal: 350;`,
    `  --font-weight-medium: 450;`,
    `  --font-weight-semibold: 550;`,
    `  --font-weight-bold: 650;`,
    `  --font-weight-black: 850;`,
    `  --agy-gsf-rond: 0;`,
    `  --agy-gsf-slnt: 0;`,
    `  --agy-gsf-wdth: 92;`,
    `  --agy-gsf-bold-wght: 490;`,
    `  font-weight: var(--font-weight-normal, 350);`,
    `  font-variation-settings: "ROND" var(--agy-gsf-rond, 0), "slnt" var(--agy-gsf-slnt, 0), "wdth" var(--agy-gsf-wdth, 92);`,
    `  font-variant-ligatures: no-contextual;`,
    `}`,
    ``,
    `${LIGHT_BODY}:not([data-agy-font="inter"]) :is(code, pre, kbd, samp, .font-mono, .code-block, .xterm, .monaco-editor, .katex, .google-symbols, .codicon):not(.font-sans) {`,
    `  --font-weight-light: 300;`,
    `  --font-weight-normal: 400;`,
    `  --font-weight-medium: 500;`,
    `  --font-weight-semibold: 600;`,
    `  --font-weight-bold: 700;`,
    `  --font-weight-black: 900;`,
    `  --agy-gsf-bold-wght: 600;`,
    `  --agy-gsf-fvs: normal;`,
    `  --agy-gsf-italic: italic;`,
    `  font-variation-settings: normal;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is(code, pre, kbd, samp, .font-mono, .code-block, .xterm, .monaco-editor) :is(b, strong, .font-semibold) {`,
    `  --agy-gsf-bold-wght: 600;`,
    `  font-weight: 600;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is(code, pre, kbd, samp, .font-mono, .code-block, .xterm, .monaco-editor) .font-bold {`,
    `  --agy-gsf-bold-wght: 700;`,
    `  font-weight: 700;`,
    `}`,
    ``,
    `${LIGHT_BODY},`,
    `${LIGHT_BODY}[data-agy-font],`,
    `${LIGHT_BODY}[data-agy-font="google-sans"] {`,
    `  color: var(--foreground) !important;`,
    `  background-color: var(--background) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} .bg-sidebar:not(.agy-titlebar):not(.surface-opaque),`,
    `${LIGHT_BODY} [data-testid="conversation-list-sidebar"] {`,
    `  background-color: var(--sidebar) !important;`,
    `}`,
    ``,
    `${LIGHT_HTML},`,
    `${LIGHT_BODY},`,
    `${LIGHT_BODY} :is(button, select, nav, header, aside) {`,
    `  font-family: var(--font-sans) !important;`,
    `  -webkit-font-smoothing: antialiased;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is([data-markdown-root], [data-testid="user-message-content"], [data-testid="user-message-content"] .select-text, .agy-user-bubble, .prose, .markdown) {`,
    `  font-size: var(--ag-chat-font-size) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is(code, pre, kbd, samp, .font-mono, code[class*="language-"], pre[class*="language-"], .monaco-editor, .xterm, pre .select-text, .group\\/file-title, .group\\/file-title .select-text, [data-path], [data-file-path], [data-uri^="file:"], [data-uri^="vscode-"], a.inline-pill[href^="file:"], a.inline-pill[href^="vscode-"]),`,
    `${LIGHT_BODY} :is([data-uri^="file:"], [data-uri^="vscode-"], a.inline-pill[href^="file:"], a.inline-pill[href^="vscode-"]) .select-text,`,
    `${LIGHT_BODY} :is([data-markdown-root], .select-text) :is(code, pre, kbd, samp, .font-mono) {`,
    `  font-family: var(--font-mono) !important;`,
    `  font-variation-settings: normal !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} .inline-pill:not([data-uri^="file:"]):not([data-uri^="vscode-"]):not([href^="file:"]):not([href^="vscode-"]),`,
    `${LIGHT_BODY} .inline-pill:not([data-uri^="file:"]):not([data-uri^="vscode-"]):not([href^="file:"]):not([href^="vscode-"]) .select-text {`,
    `  font-family: var(--font-sans) !important;`,
    `  font-variation-settings: "ROND" var(--agy-gsf-rond, 0), "slnt" var(--agy-gsf-slnt, 0), "wdth" var(--agy-gsf-wdth, 92) !important;`,
    `  letter-spacing: normal;`,
    `}`,
    ``,
    `${LIGHT_BODY}[data-agy-font="inter"] .inline-pill:not([data-uri^="file:"]):not([data-uri^="vscode-"]):not([href^="file:"]):not([href^="vscode-"]),`,
    `${LIGHT_BODY}[data-agy-font="inter"] .inline-pill:not([data-uri^="file:"]):not([data-uri^="vscode-"]):not([href^="file:"]):not([href^="vscode-"]) .select-text {`,
    `  font-variation-settings: normal !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is(div[contenteditable="true"], textarea, [data-lexical-editor="true"], [data-lexical-editor="true"] ~ p.pointer-events-none, [data-composer], .ProseMirror),`,
    `${LIGHT_BODY} :is(div[contenteditable="true"], [data-lexical-editor="true"]) :is(p, span, div),`,
    `${LIGHT_BODY} .ProseMirror :is(p, span),`,
    `${LIGHT_BODY} :is(#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"]) div:has(> [data-lexical-editor="true"]) > p.pointer-events-none {`,
    `  font-family: var(--ag-composer-font-stack, var(--font-mono)) !important;`,
    `  font-variation-settings: normal !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is(#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"]) [data-lexical-editor="true"],`,
    `${LIGHT_BODY} :is(#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"]) [data-lexical-editor="true"] span[data-lexical-text="true"] {`,
    `  font-weight: 400 !important;`,
    `  letter-spacing: normal !important;`,
    `  font-variation-settings: normal !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is(.monaco-editor, .monaco-diff-editor, .xterm, pre, pre .select-text, [data-uri^="file:"], [data-uri^="vscode-"], [data-uri^="file:"] .select-text, [data-uri^="vscode-"] .select-text) {`,
    `  text-shadow: none !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} .bg-sidebar :is(a, button, .truncate, .text-sm, .text-xs),`,
    `${LIGHT_BODY} aside :is(a, button) {`,
    `  font-weight: var(--ag-ui-w-mid, 450) !important;`,
    `  color: var(--ag-sidebar-fg, var(--foreground)) !important;`,
    `  text-shadow: var(--ag-ink-shadow-sm);`,
    `}`,
    ``,
    `${LIGHT_BODY} :is([data-testid="conversation-row-sidebar"], [data-testid="conversation-row-history"], .agy-sidebar-row):not([data-selected="true"]) span.truncate,`,
    `${LIGHT_BODY} .bg-sidebar [data-testid="conversation-row-sidebar"]:not([data-selected="true"]) .truncate,`,
    `${LIGHT_BODY} aside [data-testid="conversation-row-sidebar"]:not([data-selected="true"]) span {`,
    `  font-weight: var(--ag-ui-w-row, 400) !important;`,
    `  color: var(--ag-sidebar-row-fg, var(--secondary-foreground, var(--foreground))) !important;`,
    `  text-shadow: var(--ag-ink-shadow-xs);`,
    `}`,
    ``,
    `${LIGHT_BODY} :is(button[data-testid="project-header"], button[data-project-card="true"], [data-project-label]),`,
    `${LIGHT_BODY} [data-subtext] span:is(.text-muted, .text-muted-foreground, .\\!text-muted-foreground, .text-muted-foreground\\/40, .text-muted-foreground\\/60, .text-muted-foreground\\/70) {`,
    `  font-weight: var(--ag-ui-w-mid, 450) !important;`,
    `  color: var(--ag-sidebar-header-fg, var(--secondary-foreground, var(--foreground))) !important;`,
    `  text-shadow: var(--ag-ink-shadow-xs) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is(button[data-testid="project-header"], button[data-project-card="true"]) span {`,
    `  font-weight: var(--ag-ui-w-mid, 450) !important;`,
    `  color: var(--ag-sidebar-header-title-fg, var(--foreground)) !important;`,
    `  text-shadow: var(--ag-ink-shadow-xs) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is([data-testid="conversation-row-sidebar"][data-selected="true"], [data-testid="conversation-row-history"][data-selected="true"], .bg-sidebar :is([data-active="true"], [data-active=""], [aria-selected="true"])),`,
    `${LIGHT_BODY} :is([data-testid="conversation-row-sidebar"][data-selected="true"], [data-testid="conversation-row-history"][data-selected="true"], .bg-sidebar :is([data-active="true"], [data-active=""])) span,`,
    `${LIGHT_BODY} .bg-sidebar [data-testid="conversation-row-sidebar"][data-selected="true"] .truncate {`,
    `  font-weight: var(--ag-ui-w-sel, 520) !important;`,
    `  color: var(--ag-sidebar-selected-fg, var(--foreground)) !important;`,
    `  text-shadow: var(--ag-ink-shadow-md) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} .agy-sidebar-row[data-selected="true"] {`,
    `  background-color: var(--sidebar-secondary, var(--onyx-selected)) !important;`,
    `  --row-bg: var(--sidebar-secondary, var(--onyx-selected)) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} .bg-sidebar :is(.text-muted, .text-muted-foreground, .\\!text-muted-foreground, .text-muted-foreground\\/40, .text-muted-foreground\\/60, .text-muted-foreground\\/70, .text-\\[11px\\], .uppercase) {`,
    `  font-weight: var(--ag-ui-w-ctrl, 500) !important;`,
    `  color: var(--ag-sidebar-muted-fg, var(--muted-foreground)) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is([role="menu"], [role="menuitem"], [role="listbox"], [role="option"], [data-select-popup], .agy-overlay, .agy-overlay-item, [data-radix-menu-content], [data-radix-popper-content-wrapper], [data-side], [role="dialog"]) {`,
    `  font-family: var(--font-sans) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is([role="option"]:not([data-disabled]), [role="menu"] :is([role="menuitem"], .agy-overlay-item) > span, [role="menu"] :is([role="menuitem"], .agy-overlay-item) span:is(.flex-1, .\\!flex-1, .truncate), .agy-overlay .agy-overlay-item > span, .agy-overlay .agy-overlay-item span:is(.flex-1, .\\!flex-1, .truncate)) {`,
    `  font-weight: var(--ag-ui-w-mid, 450) !important;`,
    `  color: var(--ag-menu-item-fg, var(--foreground)) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is([role="menu"] :is([role="menuitem"], .agy-overlay-item, .truncate, .text-xs, .text-\\[13px\\], span), .agy-overlay .agy-overlay-item) {`,
    `  font-weight: var(--ag-ui-w-row, 400) !important;`,
    `  color: var(--ag-menu-item-fg, var(--foreground)) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is([role="menu"] :is(.font-medium, .text-muted-foreground, .\\!text-muted-foreground, .text-muted-foreground\\/60, .text-muted-foreground\\/70, h2, h3, h4), .agy-overlay :is(.font-medium, .text-muted-foreground, .\\!text-muted-foreground, .text-muted-foreground\\/60, .text-muted-foreground\\/70)) {`,
    `  font-weight: var(--ag-ui-w-ctrl, 500) !important;`,
    `  color: var(--ag-menu-header-fg, var(--muted-foreground)) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} [role="dialog"] :is(h2, h3) {`,
    `  font-weight: var(--ag-ui-w-dlg, 500) !important;`,
    `  color: var(--ag-dialog-title-fg, var(--foreground)) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} [role="dialog"] :is(.agy-card, .divide-border, .divide-border\\/40, .divide-border\\/50, .divide-border\\/60) span.text-sm {`,
    `  font-weight: var(--ag-ui-w-mid, 450) !important;`,
    `  color: var(--ag-dialog-item-fg, var(--foreground)) !important;`,
    `  text-shadow: var(--ag-ink-shadow-xs) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is([data-markdown-root], .prose, .markdown) a:not(.inline-pill) {`,
    `  color: var(--link, var(--primary)) !important;`,
    `  text-underline-offset: 3px;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is([data-markdown-root], .prose, .markdown) blockquote {`,
    `  border-inline-start-color: color-mix(in srgb, var(--primary) 55%, var(--border)) !important;`,
    `  color: var(--secondary-foreground, var(--foreground));`,
    `}`,
    ``,
    `${LIGHT_BODY} :is([data-markdown-root], .select-text, .prose, .markdown) :not(pre) > code {`,
    `  background-color: color-mix(in srgb, var(--foreground) 6.5%, var(--card)) !important;`,
    `  border: 1px solid color-mix(in srgb, var(--border) 75%, transparent) !important;`,
    `  color: var(--code-foreground, var(--foreground)) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is(.surface-glass, .agy-fastpick.surface-glass, .quick-input-widget.surface-glass, .agy-user-bubble) {`,
    `  backdrop-filter: none !important;`,
    `  -webkit-backdrop-filter: none !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} .agy-inset-shell {`,
    `  --card-edge: var(--card-border, rgba(0, 0, 0, 0.25)) !important;`,
    `  --sash-line: var(--card-border, rgba(0, 0, 0, 0.25)) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} {`,
    `  --ag-well-hl: 0 1px 0 0 rgba(255, 255, 255, 0.65);`,
    `  --ag-well-inner: inset 0 0 0 0.5px rgba(10, 14, 12, 0.055), inset 0 1px 2.2px 0 rgba(10, 14, 12, 0.082), inset 0 3px 7px -3px rgba(10, 14, 12, 0.058), inset 1px 0 3.5px -1px rgba(10, 14, 12, 0.052), inset -1px 0 3px -1px rgba(10, 14, 12, 0.03), inset 0 -1px 2.5px -1px rgba(10, 14, 12, 0.022);`,
    `}`,
    ``,
    `${LIGHT_STRONG_BODY} {`,
    `  --ag-well-hl: none;`,
    `  --ag-well-inner: inset 0 0 0 1px var(--card-border);`,
    `}`,
    ``,
    `${LIGHT_BODY} .agy-sheet[data-sheet-inset] [data-main-content-body],`,
    `${LIGHT_BODY} .agy-inset-shell [data-side-panel-body] {`,
    `  box-shadow: var(--ag-well-hl, none) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} .agy-sheet[data-sheet-inset] [data-main-content-body]::after,`,
    `${LIGHT_BODY} .agy-inset-shell [data-side-panel-body]::after {`,
    `  box-shadow: var(--ag-well-inner, inset 0 0 0 0.5px var(--card-edge)) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is(#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"], .surface-composer, .surface-composer.bg-card-border) {`,
    `  --ag-composer-bw: 2px;`,
    `  padding: 0 !important;`,
    `  background-color: var(--ag-composer-card-bg, var(--card)) !important;`,
    `  outline: none !important;`,
    `  transition: border-color 180ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 200ms cubic-bezier(0.16, 1, 0.3, 1) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} .surface-composer > .surface-composer-card,`,
    `${LIGHT_BODY}[data-newux-theme="onyx"] .surface-composer > .surface-composer-card,`,
    `${LIGHT_BODY} .surface-composer-card.bg-card,`,
    `${LIGHT_BODY} [id="antigravity.agentSidePanelInputBox"] .surface-composer-card,`,
    `${LIGHT_BODY} [id="antigravity.agentSidePanelInputBox"] > div.bg-card,`,
    `${LIGHT_BODY} .surface-composer:focus-within > .surface-composer-card,`,
    `${LIGHT_BODY}[data-newux-theme="onyx"] .surface-composer:focus-within > .surface-composer-card,`,
    `${LIGHT_BODY} .surface-composer-card:focus-within,`,
    `${LIGHT_BODY} [id="antigravity.agentSidePanelInputBox"]:focus-within .surface-composer-card {`,
    `  background-color: var(--ag-composer-card-bg, var(--card)) !important;`,
    `  border: 0 solid transparent !important;`,
    `  box-shadow: none !important;`,
    `  outline: none !important;`,
    `  border-radius: calc(var(--nux-composer-frame-radius, 21px) - var(--ag-composer-bw, 2px)) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} .agy-floating-composer-pill.surface-composer {`,
    `  --nux-composer-frame-radius: 22px;`,
    `}`,
    ``,
    `${LIGHT_BODY} .agy-floating-composer-pill.surface-composer[data-has-status="true"] {`,
    `  --nux-composer-frame-radius: 18px;`,
    `}`,
    ``,
    `${LIGHT_BODY} .agy-floating-composer-expanded .surface-composer {`,
    `  --nux-composer-frame-radius: 21px;`,
    `  border-radius: var(--nux-composer-frame-radius, 21px) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is(#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"], .surface-composer) > div:not(.surface-composer-card):not([aria-hidden="true"]):not(.voice-glow-ring):not(:where([data-testid^="holiday-"], .pointer-events-none.absolute.inset-0)):not(.agy-floating-composer-shelf-wrap:not([data-open="true"])):not(:has(> .agy-floating-composer-shelf-wrap:not([data-open="true"]))):not(:empty):not([hidden]) ~ .surface-composer-card {`,
    `  border-top-left-radius: 0 !important;`,
    `  border-top-right-radius: 0 !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is(#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"], .surface-composer) > div:nth-child(1 of div:not(.surface-composer-card):not([aria-hidden="true"]):not(.voice-glow-ring):not(:where([data-testid^="holiday-"], .pointer-events-none.absolute.inset-0)):not(.agy-floating-composer-shelf-wrap:not([data-open="true"])):not(:has(> .agy-floating-composer-shelf-wrap:not([data-open="true"]))):not(:empty):not([hidden])) {`,
    `  background-color: var(--ag-composer-tray-bg, var(--onyx-well, var(--sidebar))) !important;`,
    `  border-bottom: 1px solid var(--ag-composer-tray-divider, var(--border)) !important;`,
    `  border-radius: calc(var(--nux-composer-frame-radius, 21px) - var(--ag-composer-bw, 2px)) calc(var(--nux-composer-frame-radius, 21px) - var(--ag-composer-bw, 2px)) 0 0 !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} div.agy-home :is(#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"], .surface-composer) > div:nth-child(1 of div:not(.surface-composer-card):not([aria-hidden="true"]):not(.voice-glow-ring):not(:where([data-testid^="holiday-"], .pointer-events-none.absolute.inset-0)):not(.agy-floating-composer-shelf-wrap:not([data-open="true"])):not(:has(> .agy-floating-composer-shelf-wrap:not([data-open="true"]))):not(:empty):not([hidden])) {`,
    `  border-bottom: 0 solid transparent !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is([id="antigravity.agentSidePanelInputBox"], .agy-floating-composer-expanded .surface-composer) > div:not(.surface-composer-card):not(.voice-glow-ring):not(:where([data-testid^="holiday-"], .pointer-events-none.absolute.inset-0)) :is(button, span, svg) {`,
    `  color: var(--ag-composer-top-fg, var(--secondary-foreground, var(--foreground))) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is([id="antigravity.agentSidePanelInputBox"], .agy-floating-composer-expanded .surface-composer) > div:not(.surface-composer-card):not(.voice-glow-ring):not(:where([data-testid^="holiday-"], .pointer-events-none.absolute.inset-0)) button:hover {`,
    `  background-color: var(--ag-composer-top-hover-bg, color-mix(in srgb, var(--primary) 10%, transparent)) !important;`,
    `  color: var(--ag-composer-top-hover-fg, var(--foreground)) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} .agy-composer-footer button:not([data-testid="send-button"]):not(.agy-send-button):not([data-testid="voice-start-button"]):not([data-testid="input-cancel-button"]):not([data-testid="context-usage-indicator"]),`,
    `${LIGHT_BODY} .surface-composer [data-testid="input-box-bottom-toolbar"] button:not([data-testid="send-button"]):not(.agy-send-button):not([data-testid="voice-start-button"]):not([data-testid="input-cancel-button"]):not([data-testid="context-usage-indicator"]) {`,
    `  font-weight: var(--ag-ui-w-ctrl, 500) !important;`,
    `  color: var(--ag-composer-ctrl-fg, var(--secondary-foreground, var(--foreground))) !important;`,
    `  text-shadow: var(--ag-ink-shadow-sm);`,
    `}`,
    ``,
    `${LIGHT_BODY} [data-testid="model-selector-trigger"] > span > span.opacity-70 {`,
    `  margin-inline-start: 2.5px;`,
    `}`,
    ``,
    `${LIGHT_BODY} #antigravity\\.agentSidePanelInputBox button[data-testid="input-cancel-button"] {`,
    `  background-color: color-mix(in srgb, var(--foreground) 10%, transparent) !important;`,
    `  color: var(--foreground) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} #antigravity\\.agentSidePanelInputBox button[data-testid="input-cancel-button"]:hover {`,
    `  background-color: color-mix(in srgb, var(--foreground) 16%, transparent) !important;`,
    `  color: var(--foreground) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} #antigravity\\.agentSidePanelInputBox :is([data-testid="voice-live-pill"], button[data-testid="send-button"], .agy-send-button),`,
    `${LIGHT_BODY} :is([data-testid="voice-live-pill"], button[data-testid="send-button"], .agy-send-button) {`,
    `  background-color: var(--ag-send-btn-bg, var(--primary)) !important;`,
    `  color: var(--primary-foreground, #FFFFFF) !important;`,
    `  border: 1px solid color-mix(in srgb, var(--primary-foreground, #FFFFFF) 18%, var(--ag-send-btn-bg, var(--primary))) !important;`,
    `  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.16) !important;`,
    `  text-shadow: none !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} #antigravity\\.agentSidePanelInputBox :is([data-testid="voice-live-pill"], button[data-testid="send-button"], .agy-send-button):hover,`,
    `${LIGHT_BODY} :is([data-testid="voice-live-pill"], button[data-testid="send-button"], .agy-send-button):hover {`,
    `  background-color: var(--ag-send-btn-hover-bg, color-mix(in srgb, #000000 10%, var(--primary))) !important;`,
    `  opacity: 1 !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} #antigravity\\.agentSidePanelInputBox :is([data-testid="voice-live-pill"], button[data-testid="send-button"], .agy-send-button) :is(span, svg, path),`,
    `${LIGHT_BODY} :is([data-testid="voice-live-pill"], button[data-testid="send-button"], .agy-send-button) :is(span, svg, path) {`,
    `  color: var(--primary-foreground, #FFFFFF) !important;`,
    `  fill: var(--primary-foreground, #FFFFFF) !important;`,
    `  text-shadow: none !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is(input[placeholder*="Search"], [data-testid="new-tab-search-input"], input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):is(.focus\\:border-primary, .focus\\:border-ring)) {`,
    `  --nux-focus-ring: transparent !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is(input[placeholder*="Search"], [data-testid="new-tab-search-input"], input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):is(.focus\\:border-primary, .focus\\:border-ring)):is(:focus, :focus-visible) {`,
    `  outline: none !important;`,
    `  outline-offset: 0 !important;`,
    `  border-color: var(--primary) !important;`,
    `  box-shadow: none !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is(#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"]) button:focus-visible,`,
    `${LIGHT_BODY} :is([data-testid="model-selector-trigger"], [data-testid="worked-for-collapsible"]):focus-visible {`,
    `  --nux-focus-ring: transparent !important;`,
    `  outline: none !important;`,
    `  outline-offset: 0 !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is(#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"]) button:not([data-testid="send-button"]):focus-visible,`,
    `${LIGHT_BODY} :is([data-testid="model-selector-trigger"], [data-testid="worked-for-collapsible"]):focus-visible {`,
    `  box-shadow: none !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is(#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"]) button:not([data-testid="send-button"]):not([data-testid="input-cancel-button"]):not([data-testid="voice-live-pill"]):not([data-testid="voice-start-button"]):not(.agy-send-button):focus-visible {`,
    `  background-color: color-mix(in srgb, var(--primary) 10%, transparent) !important;`,
    `}`,
    ``,
    `${LIGHT_BODY} :is([data-testid="agent-response"], [data-testid="user-message"], [data-testid="conversation-row-sidebar"], [data-testid="conversation-row-history"], [data-testid="status-loading-spinner"]) {`,
    `  contain: layout style;`,
    `}`,
    ``,
    `${LIGHT_BODY} .agy-sidebar-row {`,
    `  transition-property: background-color, color, border-color, box-shadow, opacity !important;`,
    `}`,
  ].join("\n");
}

function indentBlock(text, spaces = 4) {
  const pad = " ".repeat(spaces);
  return text
    .split("\n")
    .map((line) => (line ? pad + line : ""))
    .join("\n");
}

function buildDropdownOption(name, label, cssContent) {
  assertNoCommentClose(cssContent, `${name} (${label})`);
  if (!cssContent.trim()) {
    return `  ${name} "${label}" <<<EOT\n\n  EOT;`;
  }
  return `  ${name} "${label}" <<<EOT\n${indentBlock(cssContent, 4)}\n  EOT;`;
}

function buildUnifiedUserCss(themes, meta) {
  const meadowTheme = themes.find((t) => t.x_chuanban?.legacyPresetId === "meadow");
  const meadowWallpaperOnCss = meadowTheme ? buildMeadowWallpaperCss(meadowTheme) : "";

  const lightThemeOptions = themes
    .map((t) => {
      const key = t.x_chuanban?.legacyPresetId || t.id;
      const badge = t.x_chuanban?.shortBadge ? `${t.x_chuanban.shortBadge} ` : "";
      const zh = t.x_chuanban?.zhLabel || t.label;
      const en = t.x_chuanban?.enLabel && t.x_chuanban.enLabel !== zh ? ` (${t.x_chuanban.enLabel})` : "";
      const css = buildThemeSpecificCss(t, { wallpaperPlaceholder: Boolean(t.wallpapers?.chat?.src) });
      return buildDropdownOption(key, `${badge}${zh}${en}`, css);
    })
    .join("\n");

  const fontModeOptions = [
    buildDropdownOption("chuanban", "船板完整字库 (Anthropic + 更纱)", buildFontModeCss("chuanban")),
    buildDropdownOption("native", "纯原生字体 (无本地字库兜底)", buildFontModeCss("native")),
  ].join("\n");

  const platformOptions = [
    buildDropdownOption("darwin", "macOS 压印微润 (Darwin)", buildPlatformCss("darwin")),
    buildDropdownOption("win32", "Windows 零晕染 (Win32)", buildPlatformCss("win32")),
    buildDropdownOption("neutral", "关闭平台微调", ""),
  ].join("\n");

  const waxSealOptions = [
    buildDropdownOption("on", "开启火漆封蜡 (草墨 1px / 莫兰迪·Absolutely 2px)", buildWaxSealCss(true)),
    buildDropdownOption("off", "极简 1px 边框", buildWaxSealCss(false)),
  ].join("\n");

  const meadowWallpaperOptions = [
    buildDropdownOption("on", "开启宣石纹壁纸 (仅草墨石砚生效)", meadowWallpaperOnCss),
    buildDropdownOption("off", "关闭壁纸 (纯色画布)", ""),
  ].join("\n");

  const sharedCore = buildSharedCoreCss({ chatFontSizeExpr: "/*[[chatFontSize]]*/" });

  return `/* ==UserStyle==
@name           Chuanban Antigravity Remote Themes (三大白天首发版)
@namespace      github.com/Anarcadia/chuanban-antigravity-theme-patch
@version        ${meta.version}-remote.1
@description    在浏览器 Antigravity Remote (antigravity.google.com) 复刻船板三大白天主题：🌱 草墨石砚、MO 莫兰迪矿灰、✳️ Absolutely!（SSOT 自动编译，自动避让暗色模式）
@author         Chuanban (Anarcadia)
@license        MIT
@preprocessor   uso

@advanced dropdown lightTheme "白天主题" {
${lightThemeOptions}
}

@advanced dropdown fontMode "字体方案" {
${fontModeOptions}
}

@advanced dropdown platform "系统渲染微调" {
${platformOptions}
}

@advanced dropdown waxSeal "输入框封蜡边框" {
${waxSealOptions}
}

@advanced dropdown meadowWallpaper "草墨石砚宣石纹壁纸" {
${meadowWallpaperOptions}
}

@var range chatFontSize "对话正文字号" [16, 13, 20, 0.5, "px"]
==/UserStyle== */

@-moz-document domain("antigravity.google.com") {
/*[[fontMode]]*/

${sharedCore}

/*[[platform]]*/

/*[[waxSeal]]*/

/*[[lightTheme]]*/
}
`;
}

function buildStandaloneCss(theme, meta) {
  const zh = theme.x_chuanban?.zhLabel || theme.label;
  const en = theme.x_chuanban?.enLabel || theme.label;
  const header = [
    `/* ============================================================================`,
    ` * Chuanban Antigravity Remote — Standalone Stylus CSS`,
    ` * Theme:   ${zh} (${en}) [${theme.id}]`,
    ` * Source:  chuanban-antigravity-theme-patch v${meta.version}`,
    ` * Target:  https://antigravity.google.com/remote (Light Mode Only)`,
    ` * Notes:   Pure standard CSS (zero preprocessor). Automatically yields when`,
    ` *          Remote switches to Dark Mode (.dark / .theme-dark).`,
    ` * ============================================================================ */`,
  ].join("\n");

  const body = [
    buildFontModeCss("chuanban"),
    "",
    buildSharedCoreCss({ chatFontSizeExpr: "16px" }),
    "",
    buildPlatformCss("darwin"),
    "",
    buildWaxSealCss(true),
    "",
    buildThemeSpecificCss(theme, { wallpaperPlaceholder: false }),
  ].join("\n");

  return `${header}\n\n@-moz-document domain("antigravity.google.com") {\n${body}\n}\n`;
}

function validateCssSyntax(css, label) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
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
      if (depth < 0) throw new Error(`[${label}] Unmatched closing brace near offset ${i}`);
    }
  }
  if (depth !== 0) {
    throw new Error(`[${label}] Unbalanced braces (final depth=${depth})`);
  }

  // Ensure no right-most universal `*` selector regression
  const blocks = clean.split("}");
  for (const rawBlock of blocks) {
    const openIdx = rawBlock.indexOf("{");
    if (openIdx < 0) continue;
    const selGroup = rawBlock.slice(0, openIdx).trim();
    if (!selGroup || selGroup.startsWith("@")) continue;
    for (const sel of selGroup.split(",")) {
      const s = sel.trim();
      if (/(?:^|[\s>+~])\*$/.test(s)) {
        throw new Error(`[${label}] Forbidden right-most universal "*" selector: "${s}"`);
      }
    }
  }
}

export function buildStylus({ checkOnly = false } = {}) {
  const meta = readJson(path.join(TOKENS_DIR, "plugin-meta.json"));
  const themes = INITIAL_LIGHT_THEMES.map((fname) => {
    const full = path.join(THEMES_SRC_DIR, fname);
    if (!fs.existsSync(full)) {
      throw new Error(`Missing canonical theme token file: ${full}`);
    }
    return readJson(full);
  });

  const unifiedCss = buildUnifiedUserCss(themes, meta);
  validateCssSyntax(unifiedCss, "chuanban-antigravity-remote.user.css");

  const standaloneOutputs = themes.map((theme) => {
    const slug = theme.x_chuanban?.legacyPresetId || theme.id;
    const fileName = `chuanban-remote-${slug}-light.css`;
    const css = buildStandaloneCss(theme, meta);
    validateCssSyntax(css, fileName);
    return { theme, slug, fileName, css };
  });

  if (checkOnly) {
    console.log(`[check] OK: 1 unified UserCSS (${unifiedCss.length} B) + ${standaloneOutputs.length} standalone CSS files validated.`);
    return { unifiedCss, standaloneOutputs };
  }

  fs.mkdirSync(OUT_STYLUS_DIR, { recursive: true });
  fs.mkdirSync(OUT_STANDALONE_DIR, { recursive: true });

  const unifiedPath = path.join(OUT_STYLUS_DIR, "chuanban-antigravity-remote.user.css");
  fs.writeFileSync(unifiedPath, unifiedCss, "utf8");

  for (const item of standaloneOutputs) {
    const outPath = path.join(OUT_STANDALONE_DIR, item.fileName);
    fs.writeFileSync(outPath, item.css, "utf8");
  }

  console.log(`[build-stylus] Emitted unified UserCSS: ${path.relative(REPO_ROOT, unifiedPath)} (${unifiedCss.length} B)`);
  for (const item of standaloneOutputs) {
    const outPath = path.join(OUT_STANDALONE_DIR, item.fileName);
    console.log(`[build-stylus] Emitted standalone CSS: ${path.relative(REPO_ROOT, outPath)} (${item.css.length} B)`);
  }

  return { unifiedPath, unifiedCss, standaloneOutputs };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const checkOnly = process.argv.includes("--check");
  buildStylus({ checkOnly });
}
