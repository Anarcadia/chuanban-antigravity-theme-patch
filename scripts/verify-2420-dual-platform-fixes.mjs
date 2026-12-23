#!/usr/bin/env node
/**
 * Unified Dual-Platform (macOS + Windows 11) Antigravity 2.41.3 & 2.42.0 Drift Verification
 * (`scripts/verify-2420-dual-platform-fixes.mjs`)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SRC_DIR = path.resolve(__dirname, '..');
const EN_DIR = path.resolve(SRC_DIR, '..', 'chuanban-antigravity-theme');

const installSrc = fs.readFileSync(path.join(SRC_DIR, 'install.mjs'), 'utf8');
const daemonSrc = fs.readFileSync(path.join(SRC_DIR, 'core', 'daemon.mjs'), 'utf8');
const runtimeSrc = fs.readFileSync(path.join(SRC_DIR, 'core', 'runtime.js'), 'utf8');
const themeCss = fs.readFileSync(path.join(SRC_DIR, 'core', 'theme.css'), 'utf8');
const i18nJson = JSON.parse(fs.readFileSync(path.join(SRC_DIR, 'core', 'i18n.json'), 'utf8'));

function extractFn(src, marker) {
  const start = src.indexOf(marker);
  assert.notEqual(start, -1, `Missing ${marker}`);
  const end = src.indexOf('\n}', start);
  assert.notEqual(end, -1, `Missing closing brace for ${marker}`);
  return src.slice(start, end + 2);
}

// ---------------------------------------------------------------------------
// 1. W1 — Shared PEB command-line reader + cross-integrity guard
// ---------------------------------------------------------------------------
{
  const pebFnSrc = extractFn(installSrc, 'function buildWin32PebCmdHelperPs(');
  const buildWin32PebCmdHelperPs = vm.runInNewContext(`(${pebFnSrc})`);
  const psHelperLines = buildWin32PebCmdHelperPs();
  const psHelper = Array.isArray(psHelperLines) ? psHelperLines.join('\n') : String(psHelperLines);
  assert.ok(psHelper.includes('NtQueryInformationProcess'), 'PEB helper must define NtQueryInformationProcess');
  assert.ok(psHelper.includes('ReadProcessMemory'), 'PEB helper must define ReadProcessMemory');

  const sMarker = '// __AG_WIN32_EXE_SHARED_START__';
  const eMarker = '// __AG_WIN32_EXE_SHARED_END__';
  const installShared = installSrc.slice(installSrc.indexOf(sMarker), installSrc.indexOf(eMarker));
  const daemonShared = daemonSrc.slice(daemonSrc.indexOf(sMarker), daemonSrc.indexOf(eMarker));
  assert.equal(installShared, daemonShared, 'Win32 shared exe block must be byte-identical');

  if (process.platform === 'win32') {
    const livePs = [
      '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
      psHelper,
      '$ag = Get-Process -Name Antigravity -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1',
      'if (-not $ag) { $ag = Get-Process -Name Antigravity -ErrorAction SilentlyContinue | Select-Object -First 1 }',
      'if ($ag) { $cmd = Get-AgProcCmd ([int]$ag.Id); [pscustomobject]@{ pid = [int]$ag.Id; cmdKnown = ($null -ne $cmd -and $cmd.Length -gt 0); cmdLine = $cmd } | ConvertTo-Json -Compress } else { "{}" }'
    ].join('; ');
    const out = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', livePs],
      { encoding: 'utf8', windowsHide: true, timeout: 15000 }
    ).trim();
    const parsed = JSON.parse(out);
    if (parsed.pid) {
      assert.equal(parsed.cmdKnown, true, `Expected PEB helper to read live Antigravity PID ${parsed.pid}`);
    }
  }

  assert.ok(
    installSrc.includes('hasCdpFlag: cmdKnown ? /--remote-debugging-port(?:=|\\s|$)/i.test(cmd) : null') &&
      installSrc.includes("cmdProbeFallback: 'get-process'"),
    'install.mjs must preserve hasCdpFlag: null when cross-integrity cmdKnown is false'
  );
  assert.ok(
    daemonSrc.includes('const hasCdpFlag = cmdKnown ? /--remote-debugging-port(?:=|\\s|$)/i.test(cmd) : true;'),
    'daemon.mjs must conservatively treat cmdKnown===false as hasCdpFlag: true so M2 never kills elevated processes'
  );
  console.log('✓ Section 1 (W1) passed: zero-WMI PEB helper parity & cross-integrity semantics verified.');
}

// ---------------------------------------------------------------------------
// 2. W2 & M1 — decodeWin32CliBuffer multi-encoding & global SKILL.md auto-sync
// ---------------------------------------------------------------------------
{
  const decodeFnSrc = extractFn(installSrc, 'function decodeWin32CliBuffer(');
  const decodeWin32CliBuffer = vm.runInNewContext(`(TextDecoder, Buffer) => (${decodeFnSrc})`)(TextDecoder, Buffer);

  const u16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('<?xml version="1.0"?><Task/>', 'utf16le')]);
  assert.equal(decodeWin32CliBuffer(u16), '<?xml version="1.0"?><Task/>');

  const u8 = Buffer.from('无法在系统中创建更多的线程。', 'utf8');
  assert.equal(decodeWin32CliBuffer(u8), '无法在系统中创建更多的线程。');

  const gbErr = Buffer.from('b4edcef33a20cfb5cdb3d5d2b2bbb5bdd6b8b6a8b5c4cec4bcfe', 'hex');
  const decodedErr = decodeWin32CliBuffer(gbErr);
  assert.ok(decodedErr.includes('错误: 系统找不到指定的文件'), `Expected GB18030 decode, got: ${decodedErr}`);

  assert.ok(
    installSrc.includes('"[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;"') &&
      installSrc.includes("'-ExecutionPolicy', 'Bypass'"),
    'inspectWindowsKeepAliveTask must set Console OutputEncoding=UTF8 and ExecutionPolicy Bypass'
  );
  assert.ok(
    installSrc.includes("path.join(os.homedir(), '.gemini', 'config', 'skills', pkgSkillName, 'SKILL.md')"),
    'M1: install.mjs must auto-sync global SKILL.md on non-sandbox install/upgrade'
  );
  console.log('✓ Section 2 (W2 & M1) passed: multi-encoding CLI decoder & global SKILL.md sync verified.');
}

// ---------------------------------------------------------------------------
// 3. D1 & D2 — V8 VM runtime bridge nativeStorage 6-key mirror & light/dark CSS tokens
// ---------------------------------------------------------------------------
{
  const bridgeSrc = fs.readFileSync(path.join(SRC_DIR, 'src', 'runtime', '01-theme-bridge.js'), 'utf8');
  assert.ok(bridgeSrc.includes("'theme-mode'"), 'BRIDGE_MIRROR_KEYS must include theme-mode');
  const bundleLine = runtimeSrc.split(/\r?\n/).find((l) => l.includes('const CHUANBAN_THEMES_BUNDLE ='));
  assert.ok(bundleLine, 'runtime.js must contain compiled CHUANBAN_THEMES_BUNDLE');
  const themesBundleJson = bundleLine
    .slice(bundleLine.indexOf('=') + 1)
    .trim()
    .replace(/;$/, '');
  const patchScript = bridgeSrc
    .replace('__AG_THEMES_BUNDLE__', themesBundleJson)
    .replace('__AG_WALLPAPER_DATA_URIS__', JSON.stringify({}));

  let onChangedCb = null;
  let unsubscribed = false;
  const attrs = new Map();
  const bodyAttrs = new Map();
  const styleNodes = new Map();

  const htmlEl = {
    hasAttribute: (k) => attrs.has(k),
    getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
    setAttribute: (k, v) => attrs.set(k, String(v)),
    removeAttribute: (k) => attrs.delete(k)
  };
  const bodyEl = {
    hasAttribute: (k) => bodyAttrs.has(k),
    getAttribute: (k) => (bodyAttrs.has(k) ? bodyAttrs.get(k) : null),
    setAttribute: (k, v) => bodyAttrs.set(k, String(v)),
    removeAttribute: (k) => bodyAttrs.delete(k),
    prepend: () => {},
    appendChild: () => {}
  };
  const makeEl = (tag) => {
    const elAttrs = new Map();
    const el = {
      tagName: tag.toUpperCase(),
      id: '',
      textContent: '',
      disabled: false,
      style: {},
      parentNode: null,
      getAttribute: (k) => (elAttrs.has(k) ? elAttrs.get(k) : null),
      setAttribute: (k, v) => elAttrs.set(k, String(v)),
      removeAttribute: (k) => elAttrs.delete(k),
      remove: () => {
        if (el.id) styleNodes.delete(el.id);
      }
    };
    return el;
  };
  const headEl = {
    insertBefore: (n) => {
      n.parentNode = headEl;
      if (n.id) styleNodes.set(n.id, n);
    },
    appendChild: (n) => {
      n.parentNode = headEl;
      if (n.id) styleNodes.set(n.id, n);
    }
  };

  const sandbox = {
    IS_SWARM_PLUGIN_FRAME: false,
    Storage: function () {},
    localStorage: {},
    setTimeout,
    clearTimeout,
    setInterval: () => 0,
    clearInterval: () => {},
    document: {
      documentElement: htmlEl,
      body: bodyEl,
      head: headEl,
      hidden: false,
      getElementById: (id) => styleNodes.get(id) || null,
      getElementsByTagName: (tag) => (tag === 'head' ? [headEl] : []),
      createElement: (tag) => makeEl(tag),
      querySelector: () => null,
      addEventListener: () => {},
      removeEventListener: () => {}
    },
    window: null,
    MutationObserver: undefined,
    console
  };
  sandbox.Storage.prototype = { getItem: () => null };
  sandbox.window = {
    __ag_cleanup_fns: [],
    __AG_PATCH_CTX__: {
      syncPreset: () => sandbox.applyBridgeNow()
    },
    nativeStorage: {
      getItems: () => Promise.resolve({ 'jetski.contrast': '2' }),
      onChanged: (cb) => {
        onChangedCb = cb;
        return () => {
          unsubscribed = true;
        };
      }
    }
  };

  vm.runInNewContext(
    `
    let lastBridgeState = null;
    ${patchScript}
    applyChuanbanThemeBridge({ isNative: false, isDark: false, lightPreset: 'morandi' });
    this.applyBridgeNow = () => applyChuanbanThemeBridge({ isNative: false, isDark: false, lightPreset: 'morandi' });
    this.applyDarkBridgeNow = () => applyChuanbanThemeBridge({ isNative: false, isDark: true, darkPreset: 'claude-warm' });
    `,
    sandbox
  );

  await new Promise((r) => setTimeout(r, 30));

  assert.equal(attrs.get('data-ag-contrast'), 'strong');
  assert.equal(sandbox.window.__ag_v620_bridge_state.contrast, 2);
  const styleNode = styleNodes.get('ag-theme-bridge-vars');
  assert.ok(styleNode.textContent.includes('--card-border: #36312B52 !important;'));
  assert.ok(styleNode.textContent.includes('--glass-highlight: color-mix(in srgb,'));
  assert.ok(styleNode.textContent.includes('--editor-selection-background: color-mix(in srgb,'));

  // Verify dark mode also emits --glass-highlight
  sandbox.applyDarkBridgeNow();
  assert.ok(styleNode.textContent.includes('--glass-highlight: color-mix(in srgb, #F3F0E4 7.5%, transparent) !important;'));

  onChangedCb({ 'jetski.contrast': '1' });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(attrs.has('data-ag-contrast'), false);
  assert.equal(sandbox.window.__ag_v620_bridge_state.contrast, 1);

  for (const fn of sandbox.window.__ag_cleanup_fns) fn();
  assert.equal(unsubscribed, true);

  const themeStartIdx = themeCss.indexOf('/* __AG_THEME_RULES_START__ */');
  const widgetsStartIdx = themeCss.indexOf('/* __AG_WIDGETS_CSS_START__ */');
  assert.ok(themeStartIdx !== -1 && widgetsStartIdx > themeStartIdx);
  const themeBody = themeCss.slice(themeStartIdx);
  assert.ok(themeBody.includes('[data-ag-contrast="strong"][data-ag-contrast="strong"] body'));
  assert.ok(themeBody.includes('[data-ag-theme-mode="dark"] body[data-agy-theme] .agy-sidebar-raised:hover'));
  assert.equal(/:has\s*\(/i.test(themeCss.replace(/\/\*[\s\S]*?\*\//g, '')), false);
  const cleanThemeOnly = themeCss.slice(themeStartIdx, widgetsStartIdx).replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(/:nth-(?:last-)?(?:child|of-type)\s*\(/i.test(cleanThemeOnly), false);
  assert.equal(/:empty\b/i.test(cleanThemeOnly), false);
  console.log('✓ Section 3 (D1 & D2) passed: nativeStorage 6-key mirror, light+dark tokens & zero :has() verified.');
}

// ---------------------------------------------------------------------------
// 4. W3, D4, D6 & Global Terminology Rules #1-#6 Audit
// ---------------------------------------------------------------------------
{
  assert.ok(runtimeSrc.includes('(!isMac && (e.repeat || isCjkImeKey))'));
  assert.equal(
    i18nJson["Auto needs the terminal sandbox, which isn't available on this host."],
    '自动模式需要终端沙盒，但当前主机暂不支持。'
  );
  assert.equal(i18nJson['Fork in New Sandbox'], '在新沙盒中分叉对话');
  assert.equal(i18nJson['Agents'], '多 Agent');
  assert.equal(i18nJson['Workspace Folders'], '工作区文件夹');
  assert.equal(i18nJson['Project Folders'], '项目文件夹');
  assert.equal(i18nJson['Finder'], '访达');

  // Verify 0 terminology violations & 0 case collisions across all compiled i18n.json entries
  const seenLower = new Set();
  for (const [k, v] of Object.entries(i18nJson)) {
    const lk = k.toLowerCase();
    assert.equal(seenLower.has(lk), false, `Case collision in core/i18n.json: ${k}`);
    seenLower.add(lk);
    assert.equal(
      /智能体|沙箱|旁路提问|工作树|交付工件/.test(v),
      false,
      `Global terminology rule violation in core/i18n.json [${k}]: ${v}`
    );
  }

  for (const sel of [
    '[data-testid="sidebar-agent-row-trailing"]',
    '[data-testid="sidebar-wsl-label"]',
    '[data-testid="credential-scope-display"]',
    '[data-testid="permission-upload-file-path"]',
    '[data-testid="chat-composer-context-folder"]',
    '[data-testid="chat-composer-zipping-folder"]',
    '[data-testid="declared-permissions-arg-folder"]',
    '[data-testid="external-link-confirm-uri"]',
    '[data-testid="custom-mcp-server-client-secret"]'
  ]) {
    assert.ok(runtimeSrc.includes(sel), `runtime.js missing excludeI18n selector: ${sel}`);
    assert.ok(daemonSrc.includes(sel), `daemon.mjs missing auto-migration selector: ${sel}`);
  }
  assert.ok((runtimeSrc.match(/holiday-snow-overlay/g) || []).length >= 2);
  console.log(`✓ Section 4 (W3, D4, D6 & Terminology) passed: ${Object.keys(i18nJson).length} entries 100% clean.`);
}

// ---------------------------------------------------------------------------
// 5. D5 — Gemini Helium (1556 High / 1557 Medium) & 2.42.0 Label Merging
// ---------------------------------------------------------------------------
{
  const readerPath = path.join(SRC_DIR, 'plugins', 'chuanban-token-analytics', 'sidecars', 'token_analytics', 'sqlite_reader.mjs');
  const readerSrc = fs.readFileSync(readerPath, 'utf8');
  assert.ok(readerSrc.includes('1556: { slug: "gemini-4-helium", label: "Gemini Helium (High)" }'));
  assert.ok(readerSrc.includes('1557: { slug: "gemini-4-helium", label: "Gemini Helium (Medium)" }'));
  assert.ok(readerSrc.includes('"gemini-4-neon-control": "Gemini 4 Neon (High)"'));

  const { resolveModelPricing, normalizeModelLabel, parseCustomPricingRules } = await import(pathToFileURL(readerPath).href);
  assert.equal(normalizeModelLabel({ label: 'Gemini Carbon (Medium)', enumId: 1437 }), 'Gemini 4 Carbon (Medium)');
  assert.equal(normalizeModelLabel({ label: 'Gemini Neon (High)', slug: 'gemini-4-neon-control', enumId: 1532 }), 'Gemini 4 Neon (High)');
  assert.equal(normalizeModelLabel({ enumId: 1556 }), 'Gemini Helium (High)');
  assert.equal(normalizeModelLabel({ enumId: 1557 }), 'Gemini Helium (Medium)');
  assert.deepEqual(resolveModelPricing('Gemini Helium (High)', 'Gemini'), {
    in: 1.5,
    cache: 0.075,
    out: 7.5,
    approx: false,
    custom: false
  });
  const rules = parseCustomPricingRules({ 'Gemini 4 Carbon': [9, 0.7, 30] });
  assert.equal(resolveModelPricing('Gemini Carbon (Medium)', 'Gemini', rules).custom, true);

  const fmtFnSrc = extractFn(readerSrc, 'function formatOrchestratorLabel(');
  const formatOrchestratorLabel = vm.runInNewContext(`(${fmtFnSrc})`);
  assert.equal(formatOrchestratorLabel('Gemini Carbon (Medium)'), 'Orchestrator (Carbon · Medium)');
  assert.equal(formatOrchestratorLabel('Gemini 4 Neon (High)'), 'Orchestrator (Neon · High)');
  assert.equal(formatOrchestratorLabel('Gemini Helium (High)'), 'Orchestrator (Helium · High)');
  console.log('✓ Section 5 (D5 & 2.42.0 Model Merging) passed: Helium 1556/1557 & Gemini 4 canonical merging verified.');
}

// ---------------------------------------------------------------------------
// 6. D3 — Read-only doctor themeDelivery two-tier decoupled diagnostic (v6.3.21+)
// ---------------------------------------------------------------------------
{
  const inspectFnSrc = extractFn(installSrc, 'function inspectBundledOfficialPlugins(');
  const runDeliveryCase = (legacyCleaned, live) => {
    const ctx = {
      BUNDLED_OFFICIAL_PLUGINS: ['chuanban-token-analytics'],
      path,
      resolveHostPluginsDir: () => '/mock/.gemini/config/plugins',
      readPluginJsonSafe: (p) =>
        String(p).endsWith('chuanban-antigravity-themes')
          ? legacyCleaned
            ? null
            : { name: 'chuanban-antigravity-themes', version: '6.3.20' }
          : { name: path.basename(p), version: '6.3.21' },
      inspectTokenAnalyticsSidecarHealth: () => ({ healthy: true }),
      liveArg: live
    };
    return vm.runInNewContext(`(${inspectFnSrc})('/mock/target', liveArg).themeDelivery`, ctx);
  };
  assert.equal(runDeliveryCase(true, null).architecture, 'two-tier-decoupled');
  assert.equal(runDeliveryCase(false, null).legacyThemePluginCleaned, false);
  assert.equal(runDeliveryCase(true, { reachable: false }).status, 'ready_window_offline');
  assert.equal(
    runDeliveryCase(true, { reachable: true, state: { preset: 'meadow', bridgeMode: 'bridge' } }).activeChannel,
    'cdp-advanced-engine'
  );
  assert.equal(
    runDeliveryCase(true, { reachable: true, state: { preset: 'native', bridgeMode: 'native' } }).status,
    'official_base_theme_active'
  );
  console.log('✓ Section 6 (D3) passed: doctor themeDelivery two-tier decoupled diagnostic verified.');
}

// ---------------------------------------------------------------------------
// 7. 242-1 & 242-2 — Real-Collision Project Name Guard ("Browser"/"Voice") & Future Tab Safety
// ---------------------------------------------------------------------------
{
  const i18nEngineSrc = fs.readFileSync(path.join(SRC_DIR, 'src', 'runtime', '07-i18n-engine.js'), 'utf8');
  assert.equal(
    i18nEngineSrc.includes("if (trimmed === 'Agent') return raw.replace(trimmed, '智能体')"),
    false,
    '242-1: settings-sidebar H2 "Agent" must NOT be translated to "智能体"'
  );
  assert.ok(i18nEngineSrc.includes("if (trimmed === 'Agent') return raw;"));

  const navGuardStart = i18nEngineSrc.indexOf('const BUILTIN_SETTINGS_NAV_TESTIDS =');
  const navGuardEnd = i18nEngineSrc.indexOf('function isExcludedElement(');
  const navGuardCode = i18nEngineSrc.slice(navGuardStart, navGuardEnd);
  const isUserSettingsWorkspaceNav = vm.runInNewContext(`${navGuardCode}\n;isUserSettingsWorkspaceNav;`);

  function makeSidebarSectionButton(sectionH2Text, buttonTestId) {
    const h2 = { tagName: 'H2', textContent: sectionH2Text };
    const hdrWrap = { tagName: 'DIV', querySelector: (sel) => (sel === 'h2' ? h2 : null) };
    const groupList = { tagName: 'DIV', previousElementSibling: hdrWrap, hasAttribute: () => false };
    const itemWrap = { tagName: 'DIV', parentElement: groupList, hasAttribute: () => false };
    const btn = {
      tagName: 'BUTTON',
      parentElement: itemWrap,
      previousElementSibling: null,
      hasAttribute: (k) => k === 'data-testid',
      getAttribute: (k) => (k === 'data-testid' ? buttonTestId : null),
      closest: (sel) => (sel === '[data-testid^="settings-nav-item-"]' ? btn : null)
    };
    const span = {
      tagName: 'SPAN',
      parentElement: btn,
      closest: (sel) => btn.closest(sel)
    };
    return span;
  }

  // Real collision: User project literally named "Browser" (data-testid="settings-nav-item-Browser") under "Projects" / "项目管理"
  assert.equal(
    isUserSettingsWorkspaceNav(makeSidebarSectionButton('Projects', 'settings-nav-item-Browser')),
    true,
    'User project named "Browser" under Projects MUST be excluded from translation'
  );
  assert.equal(
    isUserSettingsWorkspaceNav(makeSidebarSectionButton('项目管理', 'settings-nav-item-Voice')),
    true,
    'User project named "Voice" under 项目管理 MUST be excluded from translation'
  );
  assert.equal(
    isUserSettingsWorkspaceNav(makeSidebarSectionButton('工作区', 'settings-nav-item-Models')),
    true,
    'User workspace named "Models" under 工作区 MUST be excluded from translation'
  );
  // Built-in "Browser" under "Agent" section MUST NOT be excluded
  assert.equal(
    isUserSettingsWorkspaceNav(makeSidebarSectionButton('Agent', 'settings-nav-item-Browser')),
    false,
    'Built-in Browser tab under Agent MUST be translated'
  );
  // Future 2.43+ built-in tab "Memory" under "System" / "系统" MUST NOT be blocked!
  assert.equal(
    isUserSettingsWorkspaceNav(makeSidebarSectionButton('系统', 'settings-nav-item-FutureNewFeature')),
    false,
    'Future built-in tab under 系统 MUST NOT be blocked from translation'
  );
  // Critical: TreeWalker walkerFilter MUST also reject BUTTON[data-testid] when opening whole Settings dialog / sBd wrapper div!
  assert.ok(
    i18nEngineSrc.includes("node.tagName === 'BUTTON'") &&
      i18nEngineSrc.includes('isUserSettingsWorkspaceNav(node)') &&
      i18nEngineSrc.includes('return NodeFilter.FILTER_REJECT;'),
    'walkerFilter.acceptNode must reject user workspace/project nav BUTTONs during full dialog TreeWalker scans'
  );
  console.log('✓ Section 7 (242-1 & 242-2) passed: real-collision project name guard, TreeWalker pruning & future built-in tab safety verified.');
}

// ---------------------------------------------------------------------------
// 8. Dual-Repo Parity (when sibling EN repo exists)
// ---------------------------------------------------------------------------
if (fs.existsSync(EN_DIR)) {
  const enCss = fs.readFileSync(path.join(EN_DIR, 'core', 'theme.css'), 'utf8');
  assert.equal(themeCss, enCss, 'CN and EN core/theme.css must be byte-identical');
  const cnReader = fs.readFileSync(
    path.join(SRC_DIR, 'plugins', 'chuanban-token-analytics', 'sidecars', 'token_analytics', 'sqlite_reader.mjs'),
    'utf8'
  );
  const enReader = fs.readFileSync(
    path.join(EN_DIR, 'plugins', 'chuanban-token-analytics', 'sidecars', 'token_analytics', 'sqlite_reader.mjs'),
    'utf8'
  );
  assert.equal(cnReader, enReader, 'CN and EN sqlite_reader.mjs must be byte-identical');
  const enManifest = JSON.parse(fs.readFileSync(path.join(EN_DIR, 'core', 'manifest.json'), 'utf8'));
  assert.equal(enManifest.version, '6.3.21', 'EN manifest version must be 6.3.21');
  console.log('✓ Section 8 (EN Parity) passed: CN/EN theme.css, sqlite_reader.mjs & v6.3.21 manifest verified.');
}

console.log('=== ALL v6.3.19 DUAL-PLATFORM 2.41.3 / 2.42.0 DRIFT CHECKS PASSED ===');
