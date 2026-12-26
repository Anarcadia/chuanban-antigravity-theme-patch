#!/usr/bin/env node
/**
 * chuanban-antigravity-theme-patch · 一键安装、自检、CDP 接力重启、安全模式验证、打包与回滚 CLI (install.mjs)
 *
 * 支持子命令：
 *   node install.mjs install        [--channel auto|stable|insiders] [--preset native|morandi|absolutely|meadow|claude-desktop-purewhite|vintage-deep] [--dark-preset onyx|claude-warm|forest-night] [--sync-user] [--with-launcher] [--app-exe <path>] [--target-dir <dir>]
 *   node install.mjs upgrade        [--check] [--channel auto|stable|insiders] [--dry-run] [--version <vX.Y.Z>] [--mirror cloudflare-r2|github-release] [--force] [--target-dir <dir>] [--manifest-url <url>]
 *   node install.mjs relaunch       [--channel auto|stable|insiders] [--force] [--app-exe <path>] [--target-dir <dir>]
 *   node install.mjs download-fonts [--dir <download-dir>] [--all] [--force] [--super-ttc]
 *   node install.mjs install-fonts  --auto-download [--dir <download-dir>] [--force] [--super-ttc] [--retire-super-ttc]
 *   node install.mjs install-fonts  --from <font-folder-or-zip-path> [--retire-super-ttc]
 *   node install.mjs doctor         [--channel auto|stable|insiders] [--target-dir <dir>]
 *   node install.mjs verify         [--safe-mode] [--channel auto|stable|insiders] [--target-dir <dir>]
 *   node install.mjs rollback       [--target-dir <dir>]
 *   node install.mjs uninstall      [--target-dir <dir>]
 *   node install.mjs build-manifest
 *   node install.mjs pack
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { execFile, execSync, spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 屏蔽 Node 22.x 动态探测 node:sqlite 时的 ExperimentalWarning 噪声，保持 doctor/verify JSON 输出纯净
const _origEmitWarning = process.emitWarning;
process.emitWarning = function (warning, ...rest) {
  const type = typeof rest[0] === 'string' ? rest[0] : rest[0] && rest[0].type;
  if (type === 'ExperimentalWarning' || (warning && warning.name === 'ExperimentalWarning')) return;
  return _origEmitWarning.call(this, warning, ...rest);
};

const GOOGLE_DRIVE_URL = 'https://drive.google.com/drive/folders/1NX92SgVUqtSjWg6bt6sIJXy-cn7J_boC';
const WINDOWS_SARASA_SPLIT_VIEW_URL = 'https://drive.google.com/file/d/1iVVvZXtwUcDiHy42tJ25X6N-JlOf3l7A/view?usp=sharing';
const SARASA_GITHUB_RELEASES_URL = 'https://github.com/be5invis/Sarasa-Gothic/releases';
const NOTION_GUIDE_URL = 'https://chuanban.notion.site/chuanban-antigravity-theme-patch-db7c5846f37546be9481cd791aed0554';
const FEISHU_LANDING_URL = 'https://www.feishu.cn/wiki/EQyqwJEqmi1LH3k11tzcmkMHnYd';
const FEISHU_FONT_MIRROR_URL = 'https://www.feishu.cn/wiki/V2lbwB8ykiLLXrkzY41cXjQ1nXc';
const GITHUB_REPO_URL = 'https://github.com/Anarcadia/chuanban-antigravity-theme-patch';
const GITHUB_RELEASES_LATEST_URL = `${GITHUB_REPO_URL}/releases/latest`;
const R2_UPDATE_BASE_URL = 'https://img.chuanban.cc/themes/chuanban-antigravity';
const UPDATE_MANIFEST_MIRRORS = [
  { id: 'cloudflare-r2', url: `${R2_UPDATE_BASE_URL}/latest.json` },
  { id: 'github-release', url: `${GITHUB_REPO_URL}/releases/latest/download/latest.json` }
];
const R2_FONT_MIRROR_BASE_URL = 'https://img.chuanban.cc/fonts/chuanban-suite';
const GITHUB_FONT_MIRROR_TAG = 'fonts-sarasa-v1.0.43';
const GITHUB_FONT_MIRROR_BASE_URL = `${GITHUB_REPO_URL}/releases/download/${GITHUB_FONT_MIRROR_TAG}`;
const R2_SARASA_SPLIT_URL = `${R2_FONT_MIRROR_BASE_URL}/Windows-Sarasa-Split-SC-TTF-v1.0.43.zip`;
const GITHUB_SARASA_SPLIT_URL = `${GITHUB_FONT_MIRROR_BASE_URL}/Windows-Sarasa-Split-SC-TTF-v1.0.43.zip`;

function isLoopbackHttpUrl(urlStr) {
  try {
    const u = new URL(String(urlStr || '').trim());
    return (
      u.protocol === 'http:' &&
      (u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '[::1]')
    );
  } catch {
    return false;
  }
}

function withManifestCacheBust(urlStr) {
  try {
    const u = new URL(String(urlStr || '').trim());
    if (u.protocol !== 'https:') return urlStr;
    u.searchParams.set('_cb', String(Math.floor(Date.now() / 60000)));
    return u.toString();
  } catch {
    return urlStr;
  }
}

function readActiveLoopbackUpdateTestConfig(targetDir = null) {
  const validateOrigin = (raw) => {
    const s = String(raw || '').trim().replace(/\/+$/, '');
    const m = s.match(/^http:\/\/127\.0\.0\.1:(\d{4,5})$/);
    if (!m) return null;
    const port = Number(m[1]);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) return null;
    return `http://127.0.0.1:${port}`;
  };
  const envOrigin = validateOrigin(process.env.AG_LOOPBACK_UPDATE_ORIGIN);
  if (envOrigin) {
    return {
      origin: envOrigin,
      r2ManifestUrl: `${envOrigin}/r2/latest.json`,
      ghManifestUrl: `${envOrigin}/gh/latest.json`,
      ghLatestRedirectUrl: `${envOrigin}/gh/releases/latest`
    };
  }
  if (!targetDir) return null;
  try {
    const cfgPath = path.join(targetDir, '.cache', 'loopback-update-test.json');
    if (!fs.existsSync(cfgPath)) return null;
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    const fileOrigin = validateOrigin(parsed?.origin);
    if (!fileOrigin) return null;
    const now = Date.now();
    const exp = Number(parsed?.expiresAt || 0);
    if (!Number.isFinite(exp) || exp <= now || exp - now > 3600 * 1000) return null;
    const srvPid = Number(parsed?.serverPid || 0);
    if (srvPid > 0) {
      try {
        process.kill(srvPid, 0);
      } catch (e) {
        if (!e || e.code !== 'EPERM') return null;
      }
    }
    return {
      origin: fileOrigin,
      r2ManifestUrl: `${fileOrigin}/r2/latest.json`,
      ghManifestUrl: `${fileOrigin}/gh/latest.json`,
      ghLatestRedirectUrl: `${fileOrigin}/gh/releases/latest`
    };
  } catch {
    return null;
  }
}

function isAllowedUpdateUrl(urlStr, { allowLoopbackOrigin = null } = {}) {
  try {
    const u = new URL(String(urlStr || '').trim());
    if (allowLoopbackOrigin && u.origin === allowLoopbackOrigin && isLoopbackHttpUrl(u.href)) {
      return true;
    }
    if (u.protocol !== 'https:') return false;
    if (u.hostname === 'img.chuanban.cc' && u.pathname.startsWith('/themes/chuanban-antigravity/')) {
      return true;
    }
    if (
      u.hostname === 'github.com' &&
      (u.pathname === '/Anarcadia/chuanban-antigravity-theme-patch/releases' ||
        u.pathname.startsWith('/Anarcadia/chuanban-antigravity-theme-patch/releases/'))
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function buildGoogleDriveDirectUrl(fileId) {
  return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`;
}

const FONT_DOWNLOAD_CATALOG = {
  anthropicSerifRegular: {
    id: 'anthropicSerifRegular',
    label: 'Anthropic Serif Regular',
    filename: 'AnthropicSerif-Regular.ttf',
    driveFileId: '1RZ1rMYYFlr5B-slSSZV-DCJtv5AfTMUV',
    sha256: '5806e7fbfebfe6683fdb2c16d8eb91b98ccd6b4ba0d477e8f5167782e0d7b009',
    mirrors: [
      { id: 'cloudflare-r2', url: `${R2_FONT_MIRROR_BASE_URL}/AnthropicSerif-Regular.ttf` },
      { id: 'google-drive', url: buildGoogleDriveDirectUrl('1RZ1rMYYFlr5B-slSSZV-DCJtv5AfTMUV') }
    ],
    url: `${R2_FONT_MIRROR_BASE_URL}/AnthropicSerif-Regular.ttf`,
    kind: 'font',
    minBytes: 100 * 1024,
    timeoutSec: 120
  },
  anthropicSerifBold: {
    id: 'anthropicSerifBold',
    label: 'Anthropic Serif Bold',
    filename: 'AnthropicSerif-Bold.ttf',
    driveFileId: '1-LJfTa1wasIqkoCCHI4mfVyh8tzreiAO',
    sha256: '3e0d9660390f1800f229e2724cf0b09030ec53188cd3d361ca210077ce564426',
    mirrors: [
      { id: 'cloudflare-r2', url: `${R2_FONT_MIRROR_BASE_URL}/AnthropicSerif-Bold.ttf` },
      { id: 'google-drive', url: buildGoogleDriveDirectUrl('1-LJfTa1wasIqkoCCHI4mfVyh8tzreiAO') }
    ],
    url: `${R2_FONT_MIRROR_BASE_URL}/AnthropicSerif-Bold.ttf`,
    kind: 'font',
    minBytes: 100 * 1024,
    timeoutSec: 120
  },
  anthropicMonoRegular: {
    id: 'anthropicMonoRegular',
    label: 'Anthropic Mono Regular',
    filename: 'AnthropicMono-Regular.ttf',
    driveFileId: '1NK_1Q2MBl5yHw94pC_kbzybDgqEFCZVk',
    sha256: '0e686e9d651bf3b7448bbc7ec5c5ffd48e3ae9b07710d26ed332170487f60295',
    mirrors: [
      { id: 'cloudflare-r2', url: `${R2_FONT_MIRROR_BASE_URL}/AnthropicMono-Regular.ttf` },
      { id: 'google-drive', url: buildGoogleDriveDirectUrl('1NK_1Q2MBl5yHw94pC_kbzybDgqEFCZVk') }
    ],
    url: `${R2_FONT_MIRROR_BASE_URL}/AnthropicMono-Regular.ttf`,
    kind: 'font',
    minBytes: 50 * 1024,
    timeoutSec: 120
  },
  sarasaSplitScZip: {
    id: 'sarasaSplitScZip',
    label: 'Sarasa Gothic SC Split TTF (14 weights, 170 MB ZIP)',
    filename: 'Windows-Sarasa-Split-SC-TTF-v1.0.43.zip',
    driveFileId: '1iVVvZXtwUcDiHy42tJ25X6N-JlOf3l7A',
    sha256: '5add515b1bdc35a246e2507f34b3fce45e517e156842e81a948ca91e51dafde3',
    mirrors: [
      { id: 'cloudflare-r2', url: R2_SARASA_SPLIT_URL },
      { id: 'github-release', url: GITHUB_SARASA_SPLIT_URL },
      { id: 'google-drive', url: buildGoogleDriveDirectUrl('1iVVvZXtwUcDiHy42tJ25X6N-JlOf3l7A') }
    ],
    url: R2_SARASA_SPLIT_URL,
    viewUrl: R2_SARASA_SPLIT_URL,
    kind: 'zip',
    minBytes: 50 * 1024 * 1024,
    timeoutSec: 600
  },
  sarasaSuperTtc: {
    id: 'sarasaSuperTtc',
    label: 'Sarasa Gothic SuperTTC (791 MB TTC, macOS/Linux optional)',
    filename: 'Sarasa-SuperTTC.ttc',
    driveFileId: '1i7mqpF2UpjCSR9oBPvPAD3CB6TJn9mwu',
    sha256: 'c66ea03101e8615e3205dc383323f7a3c3100ef783f228b3d877d38ce84ff314',
    mirrors: [
      { id: 'github-release', url: `${GITHUB_FONT_MIRROR_BASE_URL}/Sarasa-SuperTTC.ttc` },
      { id: 'google-drive', url: buildGoogleDriveDirectUrl('1i7mqpF2UpjCSR9oBPvPAD3CB6TJn9mwu') }
    ],
    url: `${GITHUB_FONT_MIRROR_BASE_URL}/Sarasa-SuperTTC.ttc`,
    kind: 'font',
    minBytes: 200 * 1024 * 1024,
    timeoutSec: 1200
  }
};

const ALLOWED_ORIGINS = [
  'http://127.0.0.1',
  'https://127.0.0.1',
  'http://localhost',
  'https://localhost',
  'vscode-file://'
];

const args = process.argv.slice(2);
const subcommand = args.find((a) => !a.startsWith('-')) || 'help';
const hasFlag = (f) => args.some((a) => a === f || a.startsWith(f + '='));
function getArg(flag, fallback = null) {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === flag && i + 1 < args.length) return args[i + 1];
    if (args[i].startsWith(flag + '=')) return args[i].slice(flag.length + 1);
  }
  return fallback;
}

function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function canonicalPath(p) {
  const resolved = path.resolve(p);
  try {
    return fs.realpathSync.native ? fs.realpathSync.native(resolved) : fs.realpathSync(resolved);
  } catch {
    const parent = path.dirname(resolved);
    if (parent && parent !== resolved) {
      try {
        const realParent = fs.realpathSync.native ? fs.realpathSync.native(parent) : fs.realpathSync(parent);
        return path.join(realParent, path.basename(resolved));
      } catch {}
    }
    return resolved;
  }
}

function isSameTargetPath(a, b) {
  const pa = canonicalPath(a);
  const pb = canonicalPath(b);
  return process.platform === 'win32' || process.platform === 'darwin'
    ? pa.toLowerCase() === pb.toLowerCase()
    : pa === pb;
}

function resolveGlobalInstallDir() {
  return path.join(os.homedir(), '.gemini', 'antigravity', 'theme-patch');
}

function resolveDefaultTargetDir() {
  const installed = resolveGlobalInstallDir();
  if (fs.existsSync(path.join(installed, 'core', 'daemon.mjs'))) {
    return installed;
  }
  return __dirname;
}

// ============================================================================
// 1. 生成与校验 core/manifest.json 及 dist/ 发行包
// ============================================================================
const BUNDLED_OFFICIAL_PLUGINS = ['chuanban-token-analytics'];
const RETIRED_OFFICIAL_PLUGINS = ['chuanban-antigravity-themes'];

function buildManifest(baseDir = __dirname) {
  const coreDir = path.join(baseDir, 'core');
  const files = ['daemon.mjs', 'runtime.js', 'theme.css', 'i18n.json'];
  const entries = {};
  for (const name of files) {
    const p = path.join(coreDir, name);
    if (!fs.existsSync(p)) {
      throw new Error(`Missing core file: ${p}`);
    }
    const stat = fs.statSync(p);
    entries[name] = {
      sha256: sha256File(p),
      bytes: stat.size
    };
  }
  const targetVersion = '6.5.0';
  const daemonSrc = fs.readFileSync(path.join(coreDir, 'daemon.mjs'), 'utf8');
  const escapedTargetVer = targetVersion.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!new RegExp(`-v${escapedTargetVer}(?:-en)?['"]`).test(daemonSrc)) {
    throw new Error(`core/daemon.mjs BASE_VERSION does not exactly match manifest version v${targetVersion}`);
  }
  const manifest = {
    name: 'chuanban-antigravity-theme-patch',
    version: targetVersion,
    minNodeVersion: '22.0.0',
    minAntigravityVersion: '2.34.0',
    minInsidersBuild: DEFAULT_MIN_INSIDERS_BUILD,
    fullMetricsNodeVersion: '22.13.0',
    bundledPlugins: BUNDLED_OFFICIAL_PLUGINS,
    distribution: {
      notionGuide: NOTION_GUIDE_URL,
      googleDriveFullBundle: GOOGLE_DRIVE_URL,
      githubRepo: GITHUB_REPO_URL
    },
    files: entries
  };
  const manifestPath = path.join(coreDir, 'manifest.json');
  const nextManifestText = JSON.stringify(manifest, null, 2) + '\n';
  const prevManifestText = fs.existsSync(manifestPath) ? fs.readFileSync(manifestPath, 'utf8') : null;
  if (prevManifestText !== nextManifestText) {
    fs.writeFileSync(manifestPath, nextManifestText, 'utf8');
  }
  return manifest;
}

function collectPackEntries(baseDir, includeItems) {
  const allowedUserFiles = new Set(['config.json', 'custom.css', 'custom.js', 'i18n.override.json']);
  const skipNames = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini']);
  const entriesToPack = [];
  const collectEntries = (relPosix) => {
    const fullPath = path.join(baseDir, ...relPosix.split('/'));
    if (!fs.existsSync(fullPath)) return;
    const st = fs.statSync(fullPath);
    if (st.isDirectory()) {
      for (const child of fs.readdirSync(fullPath).sort()) {
        if (skipNames.has(child)) continue;
        if (relPosix === 'user' && !allowedUserFiles.has(child)) continue;
        collectEntries(`${relPosix}/${child}`);
      }
    } else if (st.isFile()) {
      entriesToPack.push({ abs: fullPath, entry: relPosix });
    }
  };
  for (const item of includeItems) {
    collectEntries(item.replace(/\\/g, '/'));
  }
  return entriesToPack;
}

function packAndVerifyZip(baseDir, zipPath, entriesToPack, manifest) {
  const DETERMINISTIC_ZIP_EPOCH_SEC = 1767225600; // 2026-01-01T00:00:00Z
  const zipName = path.basename(zipPath);
  if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);

  if (process.platform === 'win32') {
    const listTmpPath = path.join(os.tmpdir(), `ag-pack-entries-${process.pid}-${Date.now()}.json`);
    fs.writeFileSync(listTmpPath, JSON.stringify(entriesToPack), 'utf8');
    try {
      const psScript = [
        '$ErrorActionPreference = "Stop"',
        '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
        'Add-Type -AssemblyName System.IO.Compression',
        'Add-Type -AssemblyName System.IO.Compression.FileSystem',
        `$zipPath = '${zipPath.replace(/'/g, "''")}'`,
        `$listPath = '${listTmpPath.replace(/'/g, "''")}'`,
        `$fixedTime = [System.DateTimeOffset]::FromUnixTimeSeconds(${DETERMINISTIC_ZIP_EPOCH_SEC})`,
        '$parsed = Get-Content -LiteralPath $listPath -Raw -Encoding UTF8 | ConvertFrom-Json',
        '$items = @(foreach ($x in $parsed) { if ($null -ne $x) { $x } })',
        '$zip = [System.IO.Compression.ZipFile]::Open($zipPath, [System.IO.Compression.ZipArchiveMode]::Create)',
        'try {',
        '  foreach ($it in $items) {',
        '    $ze = $zip.CreateEntry([string]$it.entry, [System.IO.Compression.CompressionLevel]::Optimal)',
        '    $ze.LastWriteTime = $fixedTime',
        '    $inStream = [System.IO.File]::Open([string]$it.abs, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)',
        '    try {',
        '      $outStream = $ze.Open()',
        '      try { $inStream.CopyTo($outStream) } finally { $outStream.Dispose() }',
        '    } finally {',
        '      $inStream.Dispose()',
        '    }',
        '  }',
        '} finally {',
        '  $zip.Dispose()',
        '}',
        '$zr = [System.IO.Compression.ZipFile]::OpenRead($zipPath)',
        '$sha = [System.Security.Cryptography.SHA256]::Create()',
        '$out = @{ hasBackslash = $false; core = @{} }',
        'try {',
        '  foreach ($e in $zr.Entries) {',
        '    if ($e.FullName.Contains("\\")) { $out.hasBackslash = $true }',
        '    if ($e.FullName.StartsWith("core/") -and $e.Name -ne "") {',
        '      $s = $e.Open()',
        '      $ms = New-Object System.IO.MemoryStream',
        '      try { $s.CopyTo($ms) } finally { $s.Dispose() }',
        '      $bytes = $ms.ToArray()',
        '      $ms.Dispose()',
        '      $hash = ([System.BitConverter]::ToString($sha.ComputeHash($bytes))).Replace("-", "").ToLowerInvariant()',
        '      $out.core[$e.Name] = @{ sha256 = $hash; bytes = $bytes.Length }',
        '    }',
        '  }',
        '} finally {',
        '  $sha.Dispose()',
        '  $zr.Dispose()',
        '}',
        '$out | ConvertTo-Json -Compress -Depth 4'
      ].join('; ');

      const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
        cwd: baseDir,
        encoding: 'utf8',
        windowsHide: true,
        maxBuffer: 10 * 1024 * 1024
      });
      if (r.status !== 0) {
        if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
        throw new Error(`ZipArchive pack failed: ${(r.stderr || r.stdout || '').trim()}`);
      }
      const verifyData = JSON.parse(String(r.stdout || '').trim());
      if (verifyData.hasBackslash) {
        fs.unlinkSync(zipPath);
        throw new Error(`Verification failed: backslash path detected in ${zipName}`);
      }
      for (const [name, meta] of Object.entries(manifest.files)) {
        const actual = verifyData.core?.[name];
        if (!actual) {
          fs.unlinkSync(zipPath);
          throw new Error(`Verification failed: missing core/${name} in ${zipName}`);
        }
        if (actual.sha256 !== meta.sha256 || actual.bytes !== meta.bytes) {
          fs.unlinkSync(zipPath);
          throw new Error(
            `Verification failed for core/${name} in ${zipName}: expected ${meta.sha256} (${meta.bytes}B), got ${actual.sha256} (${actual.bytes}B)`
          );
        }
      }
    } finally {
      try {
        if (fs.existsSync(listTmpPath)) fs.unlinkSync(listTmpPath);
      } catch {}
    }
  } else {
    const packStageDir = path.join(os.tmpdir(), `ag-pack-stage-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
    try {
      const touchedDirs = new Set();
      for (const item of entriesToPack) {
        const dst = path.join(packStageDir, ...item.entry.split('/'));
        const parent = path.dirname(dst);
        fs.mkdirSync(parent, { recursive: true });
        let curDir = parent;
        while (curDir.startsWith(packStageDir) && curDir !== packStageDir) {
          touchedDirs.add(curDir);
          curDir = path.dirname(curDir);
        }
        fs.copyFileSync(item.abs, dst);
        fs.chmodSync(dst, 0o644);
        fs.utimesSync(dst, DETERMINISTIC_ZIP_EPOCH_SEC, DETERMINISTIC_ZIP_EPOCH_SEC);
      }
      const sortedDirs = [...touchedDirs].sort((a, b) => b.length - a.length);
      for (const d of sortedDirs) {
        fs.utimesSync(d, DETERMINISTIC_ZIP_EPOCH_SEC, DETERMINISTIC_ZIP_EPOCH_SEC);
      }
      fs.utimesSync(packStageDir, DETERMINISTIC_ZIP_EPOCH_SEC, DETERMINISTIC_ZIP_EPOCH_SEC);
      const r = spawnSync('zip', ['-q', '-X', zipPath, ...entriesToPack.map((e) => e.entry)], {
        cwd: packStageDir,
        stdio: 'inherit',
        env: { ...process.env, TZ: 'UTC' }
      });
      if (r.status !== 0) throw new Error('zip command failed');
    } finally {
      try {
        fs.rmSync(packStageDir, { recursive: true, force: true });
      } catch {}
    }
    // 逐文件校验 zip 内 core/* 的 SHA-256 与字节数与 manifest 完全一致，杜绝脏包发布
    for (const [name, meta] of Object.entries(manifest.files)) {
      const uz = spawnSync('unzip', ['-p', zipPath, `core/${name}`], { maxBuffer: 20 * 1024 * 1024 });
      if (uz.status !== 0) {
        fs.unlinkSync(zipPath);
        throw new Error(`Verification failed: missing core/${name} in ${zipName}`);
      }
      const actualSha = crypto.createHash('sha256').update(uz.stdout).digest('hex');
      if (actualSha !== meta.sha256 || uz.stdout.length !== meta.bytes) {
        fs.unlinkSync(zipPath);
        throw new Error(
          `Verification failed for core/${name} in ${zipName}: expected ${meta.sha256} (${meta.bytes}B), got ${actualSha} (${uz.stdout.length}B)`
        );
      }
    }
  }
  const st = fs.statSync(zipPath);
  return { zipPath, filename: zipName, bytes: st.size, sha256: sha256File(zipPath) };
}

function extractChangelogHighlights(baseDir, version) {
  const clPath = path.join(baseDir, 'CHANGELOG.md');
  if (!fs.existsSync(clPath)) return [];
  try {
    const lines = fs.readFileSync(clPath, 'utf8').split(/\r?\n/);
    const cleanVer = String(version || '').replace(/^v/i, '');
    const baseCleanVer = cleanVer.replace(/-[0-9A-Za-z.-]+$/, '');
    let inSection = false;
    const bullets = [];
    for (const line of lines) {
      if (/^##\s+\[/.test(line)) {
        if (inSection) break;
        if (
          line.includes(`[v${cleanVer}]`) ||
          line.includes(`[${cleanVer}]`) ||
          line.includes(`[v${baseCleanVer}]`) ||
          line.includes(`[${baseCleanVer}]`)
        ) {
          inSection = true;
        }
        continue;
      }
      if (!inSection) continue;
      if (line.startsWith('- ')) {
        const clean = line
          .slice(2)
          .replace(/\*\*([^*]+)\*\*/g, '$1')
          .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
          .replace(/`([^`]+)`/g, '$1')
          .replace(/[：:]\s*$/, '')
          .trim();
        if (clean) bullets.push(clean.length > 140 ? clean.slice(0, 137) + '...' : clean);
        if (bullets.length >= 4) break;
      }
    }
    return bullets;
  } catch {
    return [];
  }
}

function buildDistZip(baseDir = __dirname, { updateBundleOnly = false } = {}) {
  const manifest = buildManifest(baseDir);
  const distDir = path.join(baseDir, 'dist');
  fs.mkdirSync(distDir, { recursive: true });

  const fullInclude = ['LICENSE', 'SKILL.md', 'README.md', 'CHANGELOG.md', 'install.mjs', '.gitattributes', '.gitignore', 'core', 'plugins', 'user', 'assets'].filter((item) =>
    fs.existsSync(path.join(baseDir, item))
  );
  const slimInclude = ['LICENSE', 'SKILL.md', 'install.mjs', 'core', 'plugins', 'user'].filter((item) =>
    fs.existsSync(path.join(baseDir, item))
  );

  let fullInfo = null;
  if (!updateBundleOnly) {
    const fullZipPath = path.join(distDir, `${manifest.name}-v${manifest.version}.zip`);
    fullInfo = packAndVerifyZip(baseDir, fullZipPath, collectPackEntries(baseDir, fullInclude), manifest);
  }

  const updateZipName = `core-update-v${manifest.version}.zip`;
  const updateZipPath = path.join(distDir, updateZipName);
  const updateInfo = packAndVerifyZip(baseDir, updateZipPath, collectPackEntries(baseDir, slimInclude), manifest);

  const tag = `v${manifest.version}`;
  const latestPayload = {
    schemaVersion: 1,
    name: manifest.name,
    channel: /-(?:alpha|beta|rc)/i.test(manifest.version) ? 'alpha' : 'stable',
    version: manifest.version,
    releasedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    minNodeVersion: manifest.minNodeVersion || '22.0.0',
    minAntigravityVersion: manifest.minAntigravityVersion || '2.34.0',
    ...(manifest.minInsidersBuild ? { minInsidersBuild: manifest.minInsidersBuild } : {}),
    changelog: extractChangelogHighlights(baseDir, manifest.version),
    coreUpdateBundle: {
      filename: updateInfo.filename,
      bytes: updateInfo.bytes,
      sha256: updateInfo.sha256,
      mirrors: [
        { id: 'cloudflare-r2', url: `${R2_UPDATE_BASE_URL}/${updateInfo.filename}` },
        { id: 'github-release', url: `${GITHUB_REPO_URL}/releases/download/${tag}/${updateInfo.filename}` }
      ]
    },
    ...(fullInfo
      ? {
          fullBundle: {
            filename: fullInfo.filename,
            bytes: fullInfo.bytes,
            sha256: fullInfo.sha256,
            mirrors: [
              { id: 'github-release', url: `${GITHUB_REPO_URL}/releases/download/${tag}/${fullInfo.filename}` }
            ]
          }
        }
      : {}),
    fullReleaseUrl: `${GITHUB_REPO_URL}/releases/tag/${tag}`
  };
  const latestJsonPath = path.join(distDir, 'latest.json');
  fs.writeFileSync(latestJsonPath, JSON.stringify(latestPayload, null, 2) + '\n', 'utf8');

  // 自检门禁：确保落盘 latest.json 声明的 sha256 / bytes 与同目录产物 100% 一致
  const checkJson = JSON.parse(fs.readFileSync(latestJsonPath, 'utf8'));
  const diskUpdateSha = sha256File(updateZipPath);
  if (checkJson.coreUpdateBundle?.sha256 !== diskUpdateSha || checkJson.coreUpdateBundle?.bytes !== updateInfo.bytes) {
    throw new Error(`dist/latest.json coreUpdateBundle mismatch against ${updateZipName}`);
  }
  if (fullInfo) {
    const diskFullSha = sha256File(fullInfo.zipPath);
    if (checkJson.fullBundle?.sha256 !== diskFullSha || checkJson.fullBundle?.bytes !== fullInfo.bytes) {
      throw new Error(`dist/latest.json fullBundle mismatch against ${fullInfo.filename}`);
    }
  }

  return {
    zipPath: fullInfo ? fullInfo.zipPath : updateInfo.zipPath,
    ...(fullInfo ? { fullZipPath: fullInfo.zipPath, fullBytes: fullInfo.bytes } : {}),
    updateZipPath: updateInfo.zipPath,
    updateBytes: updateInfo.bytes,
    latestJsonPath,
    version: manifest.version,
    filesVerified: Object.keys(manifest.files).length
  };
}

function verifyCoreIntegrity(baseDir = __dirname) {
  const coreDir = path.join(baseDir, 'core');
  const manifestPath = path.join(coreDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    return { ok: false, reason: 'missing manifest.json', modified: [] };
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const modified = [];
  for (const [name, meta] of Object.entries(manifest.files || {})) {
    const p = path.join(coreDir, name);
    if (!fs.existsSync(p)) {
      modified.push({ file: name, status: 'missing' });
      continue;
    }
    let actualHash = sha256File(p);
    if (actualHash !== meta.sha256) {
      // 自动自愈 Windows Git core.autocrlf=true 导致的 CRLF 换行符哈希差异
      try {
        const rawText = fs.readFileSync(p, 'utf8');
        if (rawText.includes('\r\n')) {
          const lfText = rawText.replace(/\r\n/g, '\n');
          const lfHash = crypto.createHash('sha256').update(Buffer.from(lfText, 'utf8')).digest('hex');
          if (lfHash === meta.sha256) {
            fs.writeFileSync(p, lfText, 'utf8');
            actualHash = lfHash;
          }
        }
      } catch {}
    }
    if (actualHash !== meta.sha256) {
      modified.push({ file: name, status: 'modified', expected: meta.sha256, actual: actualHash });
    }
  }
  return { ok: modified.length === 0, manifest, modified };
}

// ============================================================================
// 2. 环境、字体、2.33.0+ CDP Opt-in 状态、M1 启动器与实时 CDP 窗口检查
// ============================================================================

// __AG_WIN32_EXE_SHARED_START__
const WIN32_HOST_EXE_CACHE_SCHEMA = 1;
const WIN32_HOST_EXE_NAMES = {
  stable: 'Antigravity.exe',
  insiders: 'Antigravity - Insiders.exe'
};
const WIN32_LOW_TRUST_EXE_CACHE_SOURCES = new Set(['path-scan', 'lnk-heuristic', 'ps-lnk']);

function normalizeWin32Channel(channel) {
  return String(channel || '').toLowerCase() === 'insiders' ? 'insiders' : 'stable';
}

function getWin32HostExeCachePath(targetDir) {
  return path.join(targetDir, '.cache', 'win32-host-exe.json');
}

function validateWin32HostExe(exePath, channel) {
  const ch = normalizeWin32Channel(channel);
  const raw = String(exePath || '')
    .trim()
    .replace(/^"(.*)"$/, '$1')
    .replace(/,\s*-?\d+$/, '')
    .trim()
    .replace(/^"(.*)"$/, '$1');
  if (!raw) return null;
  const expectedLeaf = WIN32_HOST_EXE_NAMES[ch];
  const leaf = path.win32.basename(raw);
  if (leaf.toLowerCase() !== expectedLeaf.toLowerCase()) return null;
  let st = null;
  try {
    st = fs.statSync(raw);
    if (!st || !st.isFile()) return null;
  } catch {
    return null;
  }
  const dir = path.dirname(raw);
  const resAsar = path.join(dir, 'resources', 'app.asar');
  const resApp = path.join(dir, 'resources', 'app');
  if (!fs.existsSync(resAsar) && !fs.existsSync(resApp)) return null;
  return {
    exePath: raw,
    size: st.size,
    mtimeMs: Math.round(st.mtimeMs)
  };
}

function readWin32HostExeCache(targetDir) {
  const cachePath = getWin32HostExeCachePath(targetDir);
  if (!fs.existsSync(cachePath)) return { schema: WIN32_HOST_EXE_CACHE_SCHEMA, channels: {} };
  try {
    const raw = fs.readFileSync(cachePath, 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || parsed.schema !== WIN32_HOST_EXE_CACHE_SCHEMA) {
      return { schema: WIN32_HOST_EXE_CACHE_SCHEMA, channels: {} };
    }
    const channels =
      parsed.channels && typeof parsed.channels === 'object' && !Array.isArray(parsed.channels)
        ? parsed.channels
        : {};
    return { schema: WIN32_HOST_EXE_CACHE_SCHEMA, channels };
  } catch {
    return { schema: WIN32_HOST_EXE_CACHE_SCHEMA, channels: {} };
  }
}

function writeWin32HostExeCacheEntry(targetDir, channel, exePath, source) {
  if (!targetDir) return null;
  const ch = normalizeWin32Channel(channel);
  const valid = validateWin32HostExe(exePath, ch);
  if (!valid) return null;
  try {
    const cache = readWin32HostExeCache(targetDir);
    const prev = cache.channels[ch];
    if (
      prev &&
      String(prev.exePath || '').toLowerCase() === valid.exePath.toLowerCase() &&
      prev.size === valid.size &&
      prev.mtimeMs === valid.mtimeMs &&
      prev.source === source
    ) {
      return valid.exePath;
    }
    cache.channels[ch] = {
      exePath: valid.exePath,
      size: valid.size,
      mtimeMs: valid.mtimeMs,
      source: String(source || 'unknown'),
      observedAt: new Date().toISOString()
    };
    const cachePath = getWin32HostExeCachePath(targetDir);
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    const tmpPath = `${cachePath}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    fs.writeFileSync(tmpPath, JSON.stringify(cache, null, 2) + '\n', 'utf8');
    try {
      fs.renameSync(tmpPath, cachePath);
    } catch {
      try {
        fs.copyFileSync(tmpPath, cachePath);
      } finally {
        try {
          if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
        } catch {}
      }
    }
    return valid.exePath;
  } catch {
    return valid.exePath;
  }
}

function getWin32DefaultExeCandidates(channel, env = process.env, homeDir = os.homedir()) {
  const ch = normalizeWin32Channel(channel);
  const localAppData = env.LOCALAPPDATA || path.join(homeDir, 'AppData', 'Local');
  const progFiles = env.ProgramFiles || 'C:\\Program Files';
  const progFilesX86 = env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const dirName = ch === 'insiders' ? 'Antigravity - Insiders' : 'Antigravity';
  const exeName = WIN32_HOST_EXE_NAMES[ch];
  return Array.from(
    new Set([
      path.join(localAppData, 'Programs', dirName, exeName),
      path.join(progFiles, dirName, exeName),
      path.join(progFilesX86, dirName, exeName)
    ])
  );
}

function scanWin32PathForHostExe(channel, env = process.env) {
  const ch = normalizeWin32Channel(channel);
  const exeName = WIN32_HOST_EXE_NAMES[ch];
  const rawPath = env.PATH || env.Path || '';
  if (!rawPath) return '';
  const sep = rawPath.includes(';') ? ';' : path.delimiter;
  const seen = new Set();
  let legacyFallback = '';
  for (const rawDir of rawPath.split(sep)) {
    const dir = String(rawDir || '').trim().replace(/^"(.*)"$/, '$1');
    if (!dir) continue;
    const key = dir.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const candidates = [path.join(dir, exeName)];
    const base = path.win32.basename(dir).toLowerCase();
    if (base === 'bin') {
      candidates.push(path.join(path.dirname(dir), exeName));
    }
    for (const cand of candidates) {
      if (!validateWin32HostExe(cand, ch)) continue;
      if (fs.existsSync(path.join(path.dirname(cand), 'resources', 'app.asar'))) {
        return cand;
      }
      if (!legacyFallback) legacyFallback = cand;
    }
  }
  return legacyFallback;
}

function extractWin32ExePathsFromLnkBuffer(buf, channel) {
  if (!buf || !buf.length || buf.length > 512 * 1024) return [];
  const ch = normalizeWin32Channel(channel);
  const pattern =
    ch === 'insiders'
      ? /[A-Za-z]:\\[^\0\r\n"<>|*?]+?\\Antigravity - Insiders\.exe/gi
      : /[A-Za-z]:\\[^\0\r\n"<>|*?]+?\\Antigravity\.exe/gi;
  const out = [];
  const seen = new Set();
  for (const enc of ['utf16le', 'latin1']) {
    const text = buf.toString(enc);
    pattern.lastIndex = 0;
    let m;
    while ((m = pattern.exec(text)) !== null) {
      const cand = m[0];
      const key = cand.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(cand);
      }
    }
  }
  return out;
}

function scanWin32LnkHeuristicForHostExe(channel, env = process.env, homeDir = os.homedir()) {
  const ch = normalizeWin32Channel(channel);
  const customDirs = env.AG_WIN32_LNK_DIRS
    ? String(env.AG_WIN32_LNK_DIRS)
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean)
    : null;
  const appData = env.APPDATA || path.join(homeDir, 'AppData', 'Roaming');
  const progData = env.ProgramData || 'C:\\ProgramData';
  const userProfile = env.USERPROFILE || homeDir;
  const dirs = customDirs || [
    path.join(userProfile, 'Desktop'),
    path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(progData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(appData, 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar')
  ];

  const walk = (dir, depth) => {
    if (!dir || depth < 0) return '';
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return '';
    }
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (depth > 0) {
          const hit = walk(full, depth - 1);
          if (hit) return hit;
        }
      } else if (ent.isFile() && /\.lnk$/i.test(ent.name) && /antigravity/i.test(ent.name)) {
        try {
          const buf = fs.readFileSync(full);
          const cands = extractWin32ExePathsFromLnkBuffer(buf, ch);
          for (const cand of cands) {
            if (validateWin32HostExe(cand, ch)) return cand;
          }
        } catch {}
      }
    }
    return '';
  };

  for (const d of dirs) {
    const hit = walk(d, 3);
    if (hit) return hit;
  }
  return '';
}

function resolveWin32HostExeFast({
  channel,
  targetDir,
  explicitExe = '',
  configWin32HostExe = null,
  runningProcs = null,
  env = process.env,
  homeDir = os.homedir(),
  writeCache = true
} = {}) {
  const ch = normalizeWin32Channel(channel);
  const envOverride = ch === 'insiders' ? env.ANTIGRAVITY_INSIDERS_EXE : env.ANTIGRAVITY_EXE;
  const cfgOverride =
    configWin32HostExe && typeof configWin32HostExe === 'object' ? configWin32HostExe[ch] : '';

  // 1. Explicit override (CLI --app-exe > env > user/config.json win32HostExe)
  for (const [cand, src] of [
    [explicitExe, 'cli-arg'],
    [envOverride, 'env'],
    [cfgOverride, 'user-config']
  ]) {
    if (cand) {
      const v = validateWin32HostExe(cand, ch);
      if (v) return { exePath: v.exePath, source: src };
    }
  }

  // 2. Running process ExecutablePath (strictly same channel!)
  if (Array.isArray(runningProcs)) {
    for (const p of runningProcs) {
      if (normalizeWin32Channel(p?.channel) !== ch) continue;
      const v = validateWin32HostExe(p?.exePath, ch);
      if (v) {
        if (writeCache && targetDir) writeWin32HostExeCacheEntry(targetDir, ch, v.exePath, 'running-process');
        return { exePath: v.exePath, source: 'running-process' };
      }
    }
  }

  // 3. Validated cache (.cache/win32-host-exe.json); refresh size/mtime on client update without evicting.
  // Low-trust heuristic cache entries (path-scan / lnk-heuristic / ps-lnk) must NOT shadow canonical default-dir installs.
  let lowTrustCacheHit = null;
  if (targetDir) {
    const cache = readWin32HostExeCache(targetDir);
    const entry = cache.channels[ch];
    if (entry && entry.exePath) {
      const v = validateWin32HostExe(entry.exePath, ch);
      if (v) {
        const src = String(entry.source || 'discovered');
        if (!WIN32_LOW_TRUST_EXE_CACHE_SOURCES.has(src)) {
          if (writeCache && (v.size !== entry.size || v.mtimeMs !== entry.mtimeMs)) {
            writeWin32HostExeCacheEntry(targetDir, ch, v.exePath, src);
          }
          return { exePath: v.exePath, source: `cache:${src}` };
        }
        lowTrustCacheHit = { valid: v, entry, source: src };
      }
    }
  }

  // 4. Default install locations (%LOCALAPPDATA%, %ProgramFiles%, %ProgramFiles(x86)%)
  for (const cand of getWin32DefaultExeCandidates(ch, env, homeDir)) {
    const v = validateWin32HostExe(cand, ch);
    if (v) {
      if (writeCache && targetDir && lowTrustCacheHit) {
        writeWin32HostExeCacheEntry(targetDir, ch, v.exePath, 'default-dir');
      }
      return { exePath: v.exePath, source: 'default-dir' };
    }
  }

  if (lowTrustCacheHit) {
    const { valid: v, entry, source: src } = lowTrustCacheHit;
    if (writeCache && (v.size !== entry.size || v.mtimeMs !== entry.mtimeMs)) {
      writeWin32HostExeCacheEntry(targetDir, ch, v.exePath, src);
    }
    return { exePath: v.exePath, source: `cache:${src}` };
  }

  // 5. Pure-fs PATH scan (direct exe or bin\..\Antigravity.exe, zero `where` spawn)
  const pathHit = scanWin32PathForHostExe(ch, env);
  if (pathHit) {
    if (writeCache && targetDir) writeWin32HostExeCacheEntry(targetDir, ch, pathHit, 'path-scan');
    return { exePath: pathHit, source: 'path-scan' };
  }

  // 6. Pure-Node .lnk heuristic scan (UTF-16LE + latin1, zero PowerShell, works under ConstrainedLanguage)
  const lnkHit = scanWin32LnkHeuristicForHostExe(ch, env, homeDir);
  if (lnkHit) {
    if (writeCache && targetDir) writeWin32HostExeCacheEntry(targetDir, ch, lnkHit, 'lnk-heuristic');
    return { exePath: lnkHit, source: 'lnk-heuristic' };
  }

  return { exePath: '', source: null };
}

function buildWin32PebCmdHelperPs() {
  return [
    `function Get-AgProcCmd([int]$targetPid) {`,
    `  if ($targetPid -le 0) { return '' }`,
    `  if (-not ('AgPebNative' -as [type])) {`,
    `    try {`,
    `      $asm = [AppDomain]::CurrentDomain.DefineDynamicAssembly((New-Object Reflection.AssemblyName 'AgPebDynamic'), [Reflection.Emit.AssemblyBuilderAccess]::Run)`,
    `      $mod = $asm.DefineDynamicModule('AgPebMod')`,
    `      $tb = $mod.DefineType('AgPebNative', 'Public,Abstract,Sealed')`,
    `      foreach ($spec in @(`,
    `        @{ d = 'kernel32.dll'; n = 'OpenProcess'; r = [IntPtr]; p = @([uint32], [bool], [int]) },`,
    `        @{ d = 'kernel32.dll'; n = 'CloseHandle'; r = [bool]; p = @([IntPtr]) },`,
    `        @{ d = 'kernel32.dll'; n = 'ReadProcessMemory'; r = [bool]; p = @([IntPtr], [IntPtr], [byte[]], [int], [IntPtr].MakeByRefType()) },`,
    `        @{ d = 'ntdll.dll'; n = 'NtQueryInformationProcess'; r = [int]; p = @([IntPtr], [int], [byte[]], [int], [IntPtr].MakeByRefType()) }`,
    `      )) {`,
    `        $mb = $tb.DefinePInvokeMethod($spec.n, $spec.d, 'Public,Static,PinvokeImpl', [Reflection.CallingConventions]::Standard, $spec.r, $spec.p, [Runtime.InteropServices.CallingConvention]::Winapi, [Runtime.InteropServices.CharSet]::Unicode)`,
    `        $mb.SetImplementationFlags($mb.GetMethodImplementationFlags() -bor [Reflection.MethodImplAttributes]::PreserveSig)`,
    `      }`,
    `      [void]$tb.CreateType()`,
    `    } catch { return '' }`,
    `  }`,
    `  $h = [AgPebNative]::OpenProcess(0x1010, $false, $targetPid)`,
    `  if ($h -eq [IntPtr]::Zero) { return '' }`,
    `  try {`,
    `    $ps = [IntPtr]::Size`,
    `    $pbi = New-Object byte[] ($ps * 6)`,
    `    $rl = [IntPtr]::Zero`,
    `    if ([AgPebNative]::NtQueryInformationProcess($h, 0, $pbi, $pbi.Length, [ref]$rl) -ne 0) { return '' }`,
    `    $peb = if ($ps -eq 8) { [IntPtr][BitConverter]::ToInt64($pbi, 8) } else { [IntPtr][BitConverter]::ToInt32($pbi, 4) }`,
    `    if ($peb -eq [IntPtr]::Zero) { return '' }`,
    `    $pb = New-Object byte[] $ps; $br = [IntPtr]::Zero`,
    `    if (-not [AgPebNative]::ReadProcessMemory($h, [IntPtr]::Add($peb, $(if ($ps -eq 8) { 0x20 } else { 0x10 })), $pb, $ps, [ref]$br)) { return '' }`,
    `    $pp = if ($ps -eq 8) { [IntPtr][BitConverter]::ToInt64($pb, 0) } else { [IntPtr][BitConverter]::ToInt32($pb, 0) }`,
    `    if ($pp -eq [IntPtr]::Zero) { return '' }`,
    `    $usb = New-Object byte[] $(if ($ps -eq 8) { 16 } else { 8 })`,
    `    if (-not [AgPebNative]::ReadProcessMemory($h, [IntPtr]::Add($pp, $(if ($ps -eq 8) { 0x70 } else { 0x40 })), $usb, $usb.Length, [ref]$br)) { return '' }`,
    `    $bl = [BitConverter]::ToUInt16($usb, 0)`,
    `    $sp = if ($ps -eq 8) { [IntPtr][BitConverter]::ToInt64($usb, 8) } else { [IntPtr][BitConverter]::ToInt32($usb, 4) }`,
    `    if ($bl -eq 0 -or $sp -eq [IntPtr]::Zero) { return '' }`,
    `    $sb = New-Object byte[] $bl`,
    `    if (-not [AgPebNative]::ReadProcessMemory($h, $sp, $sb, $bl, [ref]$br)) { return '' }`,
    `    return [Text.Encoding]::Unicode.GetString($sb)`,
    `  } catch { return '' } finally { [void][AgPebNative]::CloseHandle($h) }`,
    `}`
  ];
}
// __AG_WIN32_EXE_SHARED_END__

function readUserConfigWin32HostExe(targetDir) {
  if (!targetDir) return null;
  try {
    const p = path.join(targetDir, 'user', 'config.json');
    if (!fs.existsSync(p)) return null;
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
    if (parsed && typeof parsed.win32HostExe === 'object' && !Array.isArray(parsed.win32HostExe)) {
      return parsed.win32HostExe;
    }
  } catch {}
  return null;
}

function buildWin32LnkSpecsPs() {
  return [
    `$lnkSpecs = if ($env:AG_WIN32_LNK_DIRS) {`,
    `  @($env:AG_WIN32_LNK_DIRS -split ';' | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | ForEach-Object { @{ dir = $_; recurse = $true; depth = 3 } })`,
    `} else {`,
    `  @(`,
    `    @{ dir = [Environment]::GetFolderPath('Desktop'); recurse = $false; depth = 0 },`,
    `    @{ dir = [Environment]::GetFolderPath('CommonDesktopDirectory'); recurse = $false; depth = 0 },`,
    `    @{ dir = [Environment]::GetFolderPath('Startup'); recurse = $false; depth = 0 },`,
    `    @{ dir = [Environment]::GetFolderPath('CommonStartup'); recurse = $false; depth = 0 },`,
    `    @{ dir = (Join-Path $env:APPDATA 'Microsoft\\Windows\\Start Menu\\Programs'); recurse = $true; depth = 3 },`,
    `    @{ dir = (Join-Path $env:ProgramData 'Microsoft\\Windows\\Start Menu\\Programs'); recurse = $true; depth = 3 },`,
    `    @{ dir = (Join-Path $env:APPDATA 'Microsoft\\Internet Explorer\\Quick Launch\\User Pinned\\TaskBar'); recurse = $false; depth = 0 }`,
    `  ) | Where-Object { $_.dir -and (Test-Path -LiteralPath $_.dir) }`,
    `}`,
    `$seenLnkDirs = @{}`
  ];
}

function buildWin32ShellRegistryPatchPs() {
  return [
    `$regPatched = @(); $regAlready = @()`,
    `$hkcuClasses = if ($env:AG_WIN32_SHELL_REG_HKCU) { $env:AG_WIN32_SHELL_REG_HKCU } else { 'HKCU:\\Software\\Classes' }`,
    `$hklmClasses = if ($env:AG_WIN32_SHELL_REG_HKLM) { $env:AG_WIN32_SHELL_REG_HKLM } else { 'HKLM:\\Software\\Classes' }`,
    `$shellContainers = @('Directory\\shell', 'Directory\\Background\\shell', '*\\shell', 'Drive\\shell')`,
    `function Resolve-AgRegTarget([string]$rawPath) {`,
    `  if ($rawPath -match '^HKCU:\\\\(.+)$') { return @{ Hive = [Microsoft.Win32.Registry]::CurrentUser; Sub = $matches[1].TrimEnd('\\'); Prefix = 'HKCU:\\' + $matches[1].TrimEnd('\\') } }`,
    `  if ($rawPath -match '^HKLM:\\\\(.+)$') { return @{ Hive = [Microsoft.Win32.Registry]::LocalMachine; Sub = $matches[1].TrimEnd('\\'); Prefix = 'HKLM:\\' + $matches[1].TrimEnd('\\') } }`,
    `  return $null`,
    `}`,
    `$hkcuReg = Resolve-AgRegTarget $hkcuClasses`,
    `$hklmReg = Resolve-AgRegTarget $hklmClasses`,
    `function Test-AgTargetLeaf([string]$cmdText) {`,
    `  if (-not $cmdText) { return $null }`,
    `  $m = [regex]::Match($cmdText.Trim(), '^(?:"([^"]+\\.exe)"|([^\\s"]+\\.exe))(?:\\s+(.*))?$', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)`,
    `  if (-not $m.Success) { return $null }`,
    `  $exe = if ($m.Groups[1].Success) { $m.Groups[1].Value } else { $m.Groups[2].Value }`,
    `  $tail = if ($m.Groups[3].Success) { $m.Groups[3].Value.Trim() } else { '' }`,
    `  $leaf = [IO.Path]::GetFileName($exe)`,
    `  $ok = (($leaf -ieq 'Antigravity.exe' -and $allowStable) -or ($leaf -ieq 'Antigravity - Insiders.exe' -and $allowInsiders))`,
    `  if (-not $ok) { return $null }`,
    `  return @{ exe = $exe; tail = $tail; hasFlag = ($tail -match '(^|\\s)--remote-debugging-port(=|\\s|$)') }`,
    `}`,
    `function Patch-AgShellVerb([string]$relVerbPath) {`,
    `  if ($hkcuReg -and $hklmReg) {`,
    `    $verbSub = "$($hkcuReg.Sub)\\$relVerbPath"; $cmdSub = "$verbSub\\command"`,
    `    $hklmVerbSub = "$($hklmReg.Sub)\\$relVerbPath"; $hklmCmdSub = "$hklmVerbSub\\command"`,
    `    $hkcuCmd = "$($hkcuReg.Prefix)\\$relVerbPath\\command"`,
    `    $hklmCmd = "$($hklmReg.Prefix)\\$relVerbPath\\command"`,
    `    $hkcuCmdKey = $null; $hklmCmdKey = $null`,
    `    try {`,
    `      $hkcuCmdKey = $hkcuReg.Hive.OpenSubKey($cmdSub)`,
    `      $srcKey = $null; $srcCmdPath = $null`,
    `      if ($hkcuCmdKey) { $srcKey = $hkcuCmdKey; $srcCmdPath = $hkcuCmd } else { $hklmCmdKey = $hklmReg.Hive.OpenSubKey($hklmCmdSub); if ($hklmCmdKey) { $srcKey = $hklmCmdKey; $srcCmdPath = $hklmCmd } }`,
    `      if (-not $srcKey) { return }`,
    `      $rawCmd = [string]$srcKey.GetValue('')`,
    `      $parsed = Test-AgTargetLeaf $rawCmd`,
    `      if ($null -eq $parsed) { return }`,
    `      if ($parsed.hasFlag) { $script:regAlready += $srcCmdPath; return }`,
    `      $newCmd = if ($parsed.tail) { '"' + $parsed.exe + '" --remote-debugging-port=0 ' + $parsed.tail } else { '"' + $parsed.exe + '" --remote-debugging-port=0' }`,
    `      $hkcuVerbCheck = $hkcuReg.Hive.OpenSubKey($verbSub)`,
    `      $createdVerb = ($null -eq $hkcuVerbCheck)`,
    `      if ($hkcuVerbCheck) { $hkcuVerbCheck.Dispose() }`,
    `      $shadowedHklm = ($null -eq $hkcuCmdKey)`,
    `      if ($shadowedHklm) {`,
    `        $hkcuVerbWrite = $hkcuReg.Hive.CreateSubKey($verbSub, $true)`,
    `        if ($hkcuVerbWrite) {`,
    `          try {`,
    `            $srcVerbKey = $hklmReg.Hive.OpenSubKey($hklmVerbSub)`,
    `            if ($srcVerbKey) {`,
    `              try {`,
    `                $defVerbTitle = $srcVerbKey.GetValue(''); if ($null -ne $defVerbTitle -and [string]$defVerbTitle -ne '') { $hkcuVerbWrite.SetValue('', [string]$defVerbTitle) }`,
    `                $iconVal = $srcVerbKey.GetValue('Icon'); if ($null -ne $iconVal -and [string]$iconVal -ne '') { $hkcuVerbWrite.SetValue('Icon', [string]$iconVal) }`,
    `              } finally { $srcVerbKey.Dispose() }`,
    `            }`,
    `            if ($createdVerb) { $hkcuVerbWrite.SetValue('ChuanbanThemeCreatedVerbKey', 1, [Microsoft.Win32.RegistryValueKind]::DWord) }`,
    `          } finally { $hkcuVerbWrite.Dispose() }`,
    `        }`,
    `      }`,
    `      $hkcuCmdWrite = $hkcuReg.Hive.CreateSubKey($cmdSub, $true)`,
    `      if ($hkcuCmdWrite) {`,
    `        try {`,
    `          if ($shadowedHklm) { $hkcuCmdWrite.SetValue('ChuanbanThemeShadowedHklm', 1, [Microsoft.Win32.RegistryValueKind]::DWord) }`,
    `          $hkcuCmdWrite.SetValue('', $newCmd)`,
    `          $script:regPatched += $hkcuCmd`,
    `        } finally { $hkcuCmdWrite.Dispose() }`,
    `      }`,
    `    } catch {} finally {`,
    `      if ($hkcuCmdKey) { $hkcuCmdKey.Dispose() }`,
    `      if ($hklmCmdKey) { $hklmCmdKey.Dispose() }`,
    `    }`,
    `    return`,
    `  }`,
    `  $hkcuVerb = Join-Path $hkcuClasses $relVerbPath`,
    `  $hkcuCmd = Join-Path $hkcuVerb 'command'`,
    `  $hklmVerb = Join-Path $hklmClasses $relVerbPath`,
    `  $hklmCmd = Join-Path $hklmVerb 'command'`,
    `  $srcCmdPath = if (Test-Path -LiteralPath $hkcuCmd) { $hkcuCmd } elseif (Test-Path -LiteralPath $hklmCmd) { $hklmCmd } else { $null }`,
    `  if (-not $srcCmdPath) { return }`,
    `  try {`,
    `    $rawCmd = [string](Get-Item -LiteralPath $srcCmdPath -ErrorAction Stop).GetValue('')`,
    `    $parsed = Test-AgTargetLeaf $rawCmd`,
    `    if ($null -eq $parsed) { return }`,
    `    if ($parsed.hasFlag) { $script:regAlready += $srcCmdPath; return }`,
    `    $newCmd = if ($parsed.tail) { '"' + $parsed.exe + '" --remote-debugging-port=0 ' + $parsed.tail } else { '"' + $parsed.exe + '" --remote-debugging-port=0' }`,
    `    $createdVerb = -not (Test-Path -LiteralPath $hkcuVerb)`,
    `    $shadowedHklm = -not (Test-Path -LiteralPath $hkcuCmd)`,
    `    if (-not (Test-Path -LiteralPath $hkcuCmd)) { [void](New-Item -Path $hkcuCmd -Force -ErrorAction Stop) }`,
    `    if ($shadowedHklm -and (Test-Path -LiteralPath $hklmVerb)) {`,
    `      $srcVerbItem = Get-Item -LiteralPath $hklmVerb -ErrorAction SilentlyContinue`,
    `      if ($srcVerbItem) {`,
    `        $defVerbTitle = $srcVerbItem.GetValue('')`,
    `        if ($null -ne $defVerbTitle -and [string]$defVerbTitle -ne '') { Set-ItemProperty -LiteralPath $hkcuVerb -Name '(Default)' -Value ([string]$defVerbTitle) -ErrorAction SilentlyContinue }`,
    `        $iconVal = $srcVerbItem.GetValue('Icon')`,
    `        if ($null -ne $iconVal -and [string]$iconVal -ne '') { Set-ItemProperty -LiteralPath $hkcuVerb -Name 'Icon' -Value ([string]$iconVal) -ErrorAction SilentlyContinue }`,
    `      }`,
    `      if ($createdVerb) { Set-ItemProperty -LiteralPath $hkcuVerb -Name 'ChuanbanThemeCreatedVerbKey' -Value 1 -Type DWord -ErrorAction SilentlyContinue }`,
    `      Set-ItemProperty -LiteralPath $hkcuCmd -Name 'ChuanbanThemeShadowedHklm' -Value 1 -Type DWord -ErrorAction SilentlyContinue`,
    `    }`,
    `    Set-ItemProperty -LiteralPath $hkcuCmd -Name '(Default)' -Value $newCmd -ErrorAction Stop`,
    `    $script:regPatched += $hkcuCmd`,
    `  } catch {}`,
    `}`,
    `foreach ($container in $shellContainers) {`,
    `  $verbNames = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)`,
    `  if ($hkcuReg -and $hklmReg) {`,
    `    foreach ($rr in @($hkcuReg, $hklmReg)) {`,
    `      $ck = $rr.Hive.OpenSubKey("$($rr.Sub)\\$container")`,
    `      if ($ck) { try { foreach ($sn in $ck.GetSubKeyNames()) { [void]$verbNames.Add($sn) } } finally { $ck.Dispose() } }`,
    `    }`,
    `  } else {`,
    `    foreach ($root in @($hkcuClasses, $hklmClasses)) {`,
    `      $cPath = Join-Path $root $container`,
    `      if (Test-Path -LiteralPath $cPath) {`,
    `        Get-ChildItem -LiteralPath $cPath -ErrorAction SilentlyContinue | ForEach-Object { [void]$verbNames.Add($_.PSChildName) }`,
    `      }`,
    `    }`,
    `  }`,
    `  foreach ($vn in $verbNames) { Patch-AgShellVerb (Join-Path $container $vn) }`,
    `}`,
    `foreach ($appRel in @('Applications\\Antigravity.exe\\shell\\open', 'Applications\\Antigravity - Insiders.exe\\shell\\open', 'antigravity\\shell\\open', 'antigravity-insiders\\shell\\open')) {`,
    `  Patch-AgShellVerb $appRel`,
    `}`
  ];
}

function buildWin32ShellRegistryCleanPs() {
  return [
    `$hkcuClasses = if ($env:AG_WIN32_SHELL_REG_HKCU) { $env:AG_WIN32_SHELL_REG_HKCU } else { 'HKCU:\\Software\\Classes' }`,
    `$shellContainers = @('Directory\\shell', 'Directory\\Background\\shell', '*\\shell', 'Drive\\shell')`,
    `function Resolve-AgRegTargetClean([string]$rawPath) {`,
    `  if ($rawPath -match '^HKCU:\\\\(.+)$') { return @{ Hive = [Microsoft.Win32.Registry]::CurrentUser; Sub = $matches[1].TrimEnd('\\') } }`,
    `  if ($rawPath -match '^HKLM:\\\\(.+)$') { return @{ Hive = [Microsoft.Win32.Registry]::LocalMachine; Sub = $matches[1].TrimEnd('\\') } }`,
    `  return $null`,
    `}`,
    `$hkcuRegClean = Resolve-AgRegTargetClean $hkcuClasses`,
    `function Clean-AgShellVerb([string]$relVerbPath) {`,
    `  if ($hkcuRegClean) {`,
    `    $verbSub = "$($hkcuRegClean.Sub)\\$relVerbPath"; $cmdSub = "$verbSub\\command"`,
    `    $cmdKey = $null`,
    `    try {`,
    `      $cmdKey = $hkcuRegClean.Hive.OpenSubKey($cmdSub, $true)`,
    `      if (-not $cmdKey) { return }`,
    `      $rawCmd = [string]$cmdKey.GetValue('')`,
    `      if ($rawCmd -notmatch 'Antigravity( - Insiders)?\\.exe') { return }`,
    `      $shadowed = ($cmdKey.GetValue('ChuanbanThemeShadowedHklm') -eq 1)`,
    `      if ($shadowed) {`,
    `        $createdByUs = $false`,
    `        $verbKey = $hkcuRegClean.Hive.OpenSubKey($verbSub)`,
    `        if ($verbKey) { try { $createdByUs = ($verbKey.GetValue('ChuanbanThemeCreatedVerbKey') -eq 1) } finally { $verbKey.Dispose() } }`,
    `        $cmdKey.Dispose(); $cmdKey = $null`,
    `        if ($createdByUs) { $hkcuRegClean.Hive.DeleteSubKeyTree($verbSub, $false) } else { $hkcuRegClean.Hive.DeleteSubKeyTree($cmdSub, $false) }`,
    `        return`,
    `      }`,
    `      $cleaned = ([regex]::Replace($rawCmd, '(?i)(?<=\\s)--remote-debugging-port(=\\d+)?(?=\\s|$)', '') -replace '\\s{2,}', ' ').Trim()`,
    `      if ($cleaned -ne $rawCmd.Trim()) { $cmdKey.SetValue('', $cleaned) }`,
    `    } catch {} finally { if ($cmdKey) { $cmdKey.Dispose() } }`,
    `    return`,
    `  }`,
    `  $hkcuVerb = Join-Path $hkcuClasses $relVerbPath`,
    `  $hkcuCmd = Join-Path $hkcuVerb 'command'`,
    `  if (-not (Test-Path -LiteralPath $hkcuCmd)) { return }`,
    `  try {`,
    `    $cmdItem = Get-Item -LiteralPath $hkcuCmd -ErrorAction Stop`,
    `    $rawCmd = [string]$cmdItem.GetValue('')`,
    `    if ($rawCmd -notmatch 'Antigravity( - Insiders)?\\.exe') { return }`,
    `    $shadowed = ($cmdItem.GetValue('ChuanbanThemeShadowedHklm') -eq 1)`,
    `    if ($shadowed) {`,
    `      $verbItem = Get-Item -LiteralPath $hkcuVerb -ErrorAction SilentlyContinue`,
    `      if ($verbItem -and ($verbItem.GetValue('ChuanbanThemeCreatedVerbKey') -eq 1)) {`,
    `        Remove-Item -LiteralPath $hkcuVerb -Recurse -Force -ErrorAction SilentlyContinue`,
    `      } else {`,
    `        Remove-Item -LiteralPath $hkcuCmd -Recurse -Force -ErrorAction SilentlyContinue`,
    `      }`,
    `      return`,
    `    }`,
    `    $cleaned = ([regex]::Replace($rawCmd, '(?i)(?<=\\s)--remote-debugging-port(=\\d+)?(?=\\s|$)', '') -replace '\\s{2,}', ' ').Trim()`,
    `    if ($cleaned -ne $rawCmd.Trim()) { Set-ItemProperty -LiteralPath $hkcuCmd -Name '(Default)' -Value $cleaned -ErrorAction SilentlyContinue }`,
    `  } catch {}`,
    `}`,
    `foreach ($container in $shellContainers) {`,
    `  if ($hkcuRegClean) {`,
    `    $ck = $hkcuRegClean.Hive.OpenSubKey("$($hkcuRegClean.Sub)\\$container")`,
    `    if ($ck) {`,
    `      $subs = @(); try { $subs = $ck.GetSubKeyNames() } finally { $ck.Dispose() }`,
    `      foreach ($sn in $subs) { Clean-AgShellVerb "$container\\$sn" }`,
    `    }`,
    `  } else {`,
    `    $cPath = Join-Path $hkcuClasses $container`,
    `    if (Test-Path -LiteralPath $cPath) {`,
    `      Get-ChildItem -LiteralPath $cPath -ErrorAction SilentlyContinue | ForEach-Object { Clean-AgShellVerb (Join-Path $container $_.PSChildName) }`,
    `    }`,
    `  }`,
    `}`,
    `foreach ($appRel in @('Applications\\Antigravity.exe\\shell\\open', 'Applications\\Antigravity - Insiders.exe\\shell\\open', 'antigravity\\shell\\open', 'antigravity-insiders\\shell\\open')) {`,
    `  Clean-AgShellVerb $appRel`,
    `}`
  ];
}

function readHostVersionAndProcesses(channel = 'auto', opts = {}) {
  const home = os.homedir();
  const allowStable = channel !== 'insiders';
  const allowInsiders = channel !== 'stable';
  const targetDir = opts.targetDir || path.resolve(getArg('--target-dir', resolveDefaultTargetDir()));
  const explicitAppExe = String(opts.appExe ?? getArg('--app-exe', '') ?? '').trim();
  const configWin32HostExe = opts.configWin32HostExe ?? readUserConfigWin32HostExe(targetDir);
  let appVersion = null;
  const channelVersions = { stable: null, insiders: null };
  const detectedExes = { stable: '', insiders: '' };
  let runningProcesses = [];
  let launcherInstalled = false;

  if (process.platform === 'darwin') {
    const channelBundles = {
      stable: ['/Applications/Antigravity.app', path.join(home, 'Applications/Antigravity.app')],
      insiders: ['/Applications/Antigravity - Insiders.app', path.join(home, 'Applications/Antigravity - Insiders.app')]
    };
    for (const [ch, bundles] of Object.entries(channelBundles)) {
      if ((ch === 'stable' && !allowStable) || (ch === 'insiders' && !allowInsiders)) continue;
      for (const appBundle of bundles) {
        const infoPlist = path.join(appBundle, 'Contents', 'Info.plist');
        if (!fs.existsSync(infoPlist)) continue;
        try {
          const xml = fs.readFileSync(infoPlist, 'utf8');
          const m = xml.match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/);
          if (m && m[1]) {
            channelVersions[ch] = m[1].trim();
            break;
          }
        } catch {}
      }
    }
    const launcherApp =
      channel === 'insiders'
        ? path.join(home, 'Applications', 'Antigravity - Insiders (Theme).app')
        : path.join(home, 'Applications', 'Antigravity (Theme).app');
    launcherInstalled = fs.existsSync(path.join(launcherApp, 'Contents', 'MacOS', 'launcher'));

    const ps = spawnSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8', timeout: 2500 });
    if (ps.status === 0 && ps.stdout) {
      for (const line of String(ps.stdout).split(/\r?\n/)) {
        const m = line.trim().match(/^(\d+)\s+(.+)$/);
        if (!m) continue;
        const pid = parseInt(m[1], 10);
        const cmd = m[2];
        if (
          !pid ||
          /--type=|--crashpad|--utility-sub-type=|--import=|sidecar_sdk|--ms-enable-electron-run-as-node/i.test(cmd) ||
          /Helper(?:\s|\.|\/)/i.test(cmd)
        ) {
          continue;
        }
        const appMatch = cmd.match(/^(\/[^\r\n]*?\/Antigravity(?:\s-\sInsiders)?\.app)\/Contents\/MacOS\/(Antigravity(?:\s-\sInsiders)?)(?:\s|$)/);
        if (!appMatch) continue;
        const ch = /Insiders/i.test(appMatch[2]) ? 'insiders' : 'stable';
        if ((ch === 'stable' && !allowStable) || (ch === 'insiders' && !allowInsiders)) continue;
        runningProcesses.push({
          pid,
          channel: ch,
          appPath: appMatch[1],
          exePath: `${appMatch[1]}/Contents/MacOS/${appMatch[2]}`,
          cmd,
          hasCdpFlag: /--remote-debugging-port(?:=|\s|$)/.test(cmd)
        });
      }
    }
  } else if (process.platform === 'win32') {
    const fastStable = allowStable
      ? resolveWin32HostExeFast({
          channel: 'stable',
          targetDir,
          explicitExe: explicitAppExe,
          configWin32HostExe,
          homeDir: home
        })
      : { exePath: '', source: null };
    const fastInsiders = allowInsiders
      ? resolveWin32HostExeFast({
          channel: 'insiders',
          targetDir,
          explicitExe: explicitAppExe,
          configWin32HostExe,
          homeDir: home
        })
      : { exePath: '', source: null };
    let stableExe = fastStable.exePath;
    let insidersExe = fastInsiders.exePath;
    const stableExplicit = ['cli-arg', 'env', 'user-config'].includes(fastStable.source);
    const insidersExplicit = ['cli-arg', 'env', 'user-config'].includes(fastInsiders.source);
    const isLowTrustWin32Source = (src) => {
      const norm = String(src || '').replace(/^cache:/, '');
      return WIN32_LOW_TRUST_EXE_CACHE_SOURCES.has(norm);
    };
    const psProbe = [
      `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8`,
      `$ErrorActionPreference = 'SilentlyContinue'`,
      `$allowStable = $${allowStable ? 'true' : 'false'}`,
      `$allowInsiders = $${allowInsiders ? 'true' : 'false'}`,
      `$stableVer = ${stableExe ? `(Get-Item -LiteralPath '${stableExe.replace(/'/g, "''")}').VersionInfo.ProductVersion` : '$null'}`,
      `$insidersVer = ${insidersExe ? `(Get-Item -LiteralPath '${insidersExe.replace(/'/g, "''")}').VersionInfo.ProductVersion` : '$null'}`,
      `$procs = @()`,
      `try { $procs = @(Get-CimInstance Win32_Process -Filter "Name = 'Antigravity.exe' OR Name = 'Antigravity - Insiders.exe'" -ErrorAction Stop | Where-Object { $_.CommandLine -notmatch '--type=|--crashpad|--utility-sub-type=|--import=|sidecar_sdk|--ms-enable-electron-run-as-node' } | ForEach-Object { @{ pid = [int]$_.ProcessId; name = [string]$_.Name; exe = [string]$_.ExecutablePath; cmd = [string]$_.CommandLine; cmdKnown = $true } }) } catch {}`,
      `if ($procs.Count -eq 0) {`,
      `  $gpList = @(Get-Process -Name 'Antigravity','Antigravity - Insiders' -ErrorAction SilentlyContinue)`,
      `  if ($gpList.Count -gt 0) {`,
      ...buildWin32PebCmdHelperPs(),
      `    $pebAnyCmd = $false; $pebHosts = @()`,
      `    foreach ($gp in $gpList) {`,
      `      $cmd = Get-AgProcCmd ([int]$gp.Id)`,
      `      if ($cmd) {`,
      `        $pebAnyCmd = $true`,
      `        if ($cmd -match '--type=|--crashpad|--utility-sub-type=|--import=|sidecar_sdk|--ms-enable-electron-run-as-node') { continue }`,
      `        $exePath = ''; try { $exePath = [string]$gp.Path } catch {}`,
      `        $pebHosts += @{ pid = [int]$gp.Id; name = ([string]$gp.ProcessName + '.exe'); exe = $exePath; cmd = $cmd; cmdKnown = $true }`,
      `      }`,
      `    }`,
      `    if ($pebAnyCmd) { $procs = $pebHosts }`,
      `    else {`,
      `      $byName = $gpList | Group-Object ProcessName`,
      `      $procs = @(foreach ($g in $byName) { $p = ($g.Group | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1); if ($null -eq $p) { $p = $g.Group | Select-Object -First 1 }; if ($null -ne $p) { $exePath = ''; try { $exePath = [string]$p.Path } catch {}; @{ pid = [int]$p.Id; name = ([string]$p.ProcessName + '.exe'); exe = $exePath; cmd = ''; cmdKnown = $false } } })`,
      `    }`,
      `  }`,
      `}`,
      `$lnkOk = $false`,
      `$lnkStableExe = ''`,
      `$lnkInsidersExe = ''`,
      `try {`,
      `  $wsh = New-Object -ComObject WScript.Shell`,
      ...buildWin32LnkSpecsPs(),
      `  foreach ($spec in $lnkSpecs) { $dk = ([string]$spec.dir).ToLowerInvariant(); if ($seenLnkDirs.ContainsKey($dk)) { continue }; $seenLnkDirs[$dk] = $true; $items = if ($spec.recurse) { Get-ChildItem -LiteralPath $spec.dir -Filter '*.lnk' -File -Recurse -Depth $spec.depth -ErrorAction SilentlyContinue } else { Get-ChildItem -LiteralPath $spec.dir -Filter '*.lnk' -File -ErrorAction SilentlyContinue }; foreach ($item in $items) { try { $s = $wsh.CreateShortcut($item.FullName); $tp = [string]$s.TargetPath; $leaf = [IO.Path]::GetFileName($tp); $isS = ($leaf -ieq 'Antigravity.exe' -and $allowStable); $isI = ($leaf -ieq 'Antigravity - Insiders.exe' -and $allowInsiders); if ($isS -and -not $lnkStableExe -and (Test-Path -LiteralPath $tp)) { $lnkStableExe = $tp }; if ($isI -and -not $lnkInsidersExe -and (Test-Path -LiteralPath $tp)) { $lnkInsidersExe = $tp }; if (($isS -or $isI) -and ($s.Arguments -match '--remote-debugging-port')) { $lnkOk = $true } } catch {} } }`,
      `} catch {}`,
      `$regStableExe = ''`,
      `$regInsidersExe = ''`,
      `foreach ($apRoot in @('HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths', 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths')) {`,
      `  if ($allowStable -and -not $regStableExe) { try { $v = (Get-ItemProperty -LiteralPath (Join-Path $apRoot 'Antigravity.exe') -ErrorAction Stop).'(default)'; if ($v) { $regStableExe = [string]$v } } catch {} }`,
      `  if ($allowInsiders -and -not $regInsidersExe) { try { $v = (Get-ItemProperty -LiteralPath (Join-Path $apRoot 'Antigravity - Insiders.exe') -ErrorAction Stop).'(default)'; if ($v) { $regInsidersExe = [string]$v } } catch {} }`,
      `}`,
      `if (($allowStable -and -not $regStableExe) -or ($allowInsiders -and -not $regInsidersExe)) {`,
      `  foreach ($uRoot in @('HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*', 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*', 'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*')) {`,
      `    try {`,
      `      Get-ItemProperty -Path $uRoot -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -like 'Antigravity*' } | ForEach-Object {`,
      `        $dn = [string]$_.DisplayName`,
      `        $isIns = ($dn -match 'Insiders')`,
      `        $cand = ''`,
      `        if ($_.InstallLocation) { $cand = Join-Path ([string]$_.InstallLocation) $(if ($isIns) { 'Antigravity - Insiders.exe' } else { 'Antigravity.exe' }) }`,
      `        if ((-not $cand -or -not (Test-Path -LiteralPath $cand)) -and $_.DisplayIcon) { $cand = (([string]$_.DisplayIcon) -replace ',\\s*-?\\d+$', '').Trim().Trim('"') }`,
      `        if ($cand -and (Test-Path -LiteralPath $cand)) {`,
      `          if ($isIns -and $allowInsiders -and -not $regInsidersExe) { $regInsidersExe = $cand }`,
      `          elseif (-not $isIns -and $allowStable -and -not $regStableExe) { $regStableExe = $cand }`,
      `        }`,
      `      }`,
      `    } catch {}`,
      `  }`,
      `}`,
      `@{ stableVersion = $stableVer; insidersVersion = $insidersVer; launcherInstalled = $lnkOk; lnkStableExe = $lnkStableExe; lnkInsidersExe = $lnkInsidersExe; regStableExe = $regStableExe; regInsidersExe = $regInsidersExe; procs = $procs } | ConvertTo-Json -Compress -Depth 4`
    ]
      .filter(Boolean)
      .join('\n');
    const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psProbe], {
      windowsHide: true,
      encoding: 'utf8',
      timeout: 6000
    });
    if (r.status === 0 && r.stdout && r.stdout.trim()) {
      try {
        const info = JSON.parse(r.stdout.trim());
        if (typeof info.stableVersion === 'string' && info.stableVersion.trim()) {
          channelVersions.stable = info.stableVersion.trim();
        }
        if (typeof info.insidersVersion === 'string' && info.insidersVersion.trim()) {
          channelVersions.insiders = info.insidersVersion.trim();
        }
        launcherInstalled = Boolean(info.launcherInstalled);

        const tryAcceptDiscovered = (ch, rawPath, src) => {
          const valid = validateWin32HostExe(rawPath, ch);
          if (!valid) return '';
          writeWin32HostExeCacheEntry(targetDir, ch, valid.exePath, src);
          return valid.exePath;
        };
        if (allowStable && (!stableExe || isLowTrustWin32Source(fastStable.source))) {
          const regOrLnkStable =
            tryAcceptDiscovered('stable', info.regStableExe, 'ps-registry') ||
            (!stableExe ? tryAcceptDiscovered('stable', info.lnkStableExe, 'ps-lnk') : '');
          if (regOrLnkStable && (!stableExe || regOrLnkStable.toLowerCase() !== stableExe.toLowerCase())) {
            stableExe = regOrLnkStable;
            delete channelVersions.stable;
          }
        }
        if (allowInsiders && (!insidersExe || isLowTrustWin32Source(fastInsiders.source))) {
          const regOrLnkInsiders =
            tryAcceptDiscovered('insiders', info.regInsidersExe, 'ps-registry') ||
            (!insidersExe ? tryAcceptDiscovered('insiders', info.lnkInsidersExe, 'ps-lnk') : '');
          if (regOrLnkInsiders && (!insidersExe || regOrLnkInsiders.toLowerCase() !== insidersExe.toLowerCase())) {
            insidersExe = regOrLnkInsiders;
            delete channelVersions.insiders;
          }
        }

        const rawProcs = Array.isArray(info.procs) ? info.procs : info.procs ? [info.procs] : [];
        runningProcesses = rawProcs
          .map((p) => {
            const ch = /insiders/i.test(p.name || p.exe || '') ? 'insiders' : 'stable';
            const cmd = String(p.cmd || '');
            const procExe = String(p.exe || '').trim();
            if (procExe && validateWin32HostExe(procExe, ch)) {
              writeWin32HostExeCacheEntry(targetDir, ch, procExe, 'running-process');
              if (ch === 'stable' && !stableExplicit && (!stableExe || stableExe.toLowerCase() !== procExe.toLowerCase())) {
                stableExe = procExe;
                delete channelVersions.stable;
              }
              if (
                ch === 'insiders' &&
                !insidersExplicit &&
                (!insidersExe || insidersExe.toLowerCase() !== procExe.toLowerCase())
              ) {
                insidersExe = procExe;
                delete channelVersions.insiders;
              }
            }
            // Strictly same-channel fallback — NEVER backfill an Insiders process with a Stable exe (or vice versa)!
            const sameChannelExe = ch === 'insiders' ? insidersExe : stableExe;
            const cmdKnown = p.cmdKnown !== false;
            return {
              pid: Number(p.pid) || 0,
              channel: ch,
              appPath: '',
              exePath: procExe || sameChannelExe || '',
              cmd,
              hasCdpFlag: cmdKnown ? /--remote-debugging-port(?:=|\s|$)/i.test(cmd) : null,
              ...(cmdKnown ? {} : { cmdProbeFallback: 'get-process' })
            };
          })
          .filter(
            (p) =>
              p.pid > 0 && ((p.channel === 'stable' && allowStable) || (p.channel === 'insiders' && allowInsiders))
          );

        const versionProbes = [];
        if (allowStable && !channelVersions.stable && stableExe) {
          versionProbes.push(['stable', stableExe]);
        }
        if (allowInsiders && !channelVersions.insiders && insidersExe) {
          versionProbes.push(['insiders', insidersExe]);
        }
        for (const [ch, exeToProbe] of versionProbes) {
          if (!fs.existsSync(exeToProbe)) continue;
          const vRes = spawnSync(
            'powershell',
            [
              '-NoProfile',
              '-NonInteractive',
              '-Command',
              `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; (Get-Item -LiteralPath '${exeToProbe.replace(/'/g, "''")}').VersionInfo.ProductVersion`
            ],
            { windowsHide: true, encoding: 'utf8', timeout: 3000 }
          );
          if (vRes.status === 0 && vRes.stdout.trim()) {
            channelVersions[ch] = vRes.stdout.trim();
          }
        }
      } catch {}
    }
    detectedExes.stable = stableExe || '';
    detectedExes.insiders = insidersExe || '';
  } else {
    const desktopOverride = path.join(home, '.local', 'share', 'applications', 'antigravity.desktop');
    launcherInstalled =
      fs.existsSync(desktopOverride) && fs.readFileSync(desktopOverride, 'utf8').includes('--remote-debugging-port');
    const channelPkgs = {
      stable: ['/usr/share/antigravity/resources/app/package.json', '/opt/Antigravity/resources/app/package.json'],
      insiders: [
        '/usr/share/antigravity-insiders/resources/app/package.json',
        '/opt/Antigravity - Insiders/resources/app/package.json'
      ]
    };
    for (const [ch, pkgCandidates] of Object.entries(channelPkgs)) {
      if ((ch === 'stable' && !allowStable) || (ch === 'insiders' && !allowInsiders)) continue;
      for (const pkgPath of pkgCandidates) {
        if (!fs.existsSync(pkgPath)) continue;
        try {
          const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
          if (pkg.version) {
            channelVersions[ch] = String(pkg.version).trim();
            break;
          }
        } catch {}
      }
    }
    const ps = spawnSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8', timeout: 2500 });
    if (ps.status === 0 && ps.stdout) {
      for (const line of String(ps.stdout).split(/\r?\n/)) {
        const m = line.trim().match(/^(\d+)\s+(.+)$/);
        if (!m) continue;
        const pid = parseInt(m[1], 10);
        const cmd = m[2];
        if (
          !pid ||
          /--type=|--crashpad|--utility-sub-type=|--import=|sidecar_sdk|--ms-enable-electron-run-as-node|daemon\.mjs|install\.mjs/i.test(
            cmd
          )
        ) {
          continue;
        }
        const binMatch = cmd.match(/^(\/\S*\/antigravity(?:-insiders)?)(?:\s|$)/i);
        if (!binMatch) continue;
        const ch = /insiders/i.test(binMatch[1]) ? 'insiders' : 'stable';
        if ((ch === 'stable' && !allowStable) || (ch === 'insiders' && !allowInsiders)) continue;
        runningProcesses.push({
          pid,
          channel: ch,
          appPath: '',
          exePath: binMatch[1],
          cmd,
          hasCdpFlag: /--remote-debugging-port(?:=|\s|$)/.test(cmd)
        });
      }
    }
  }

  if (channel === 'insiders') {
    appVersion = channelVersions.insiders;
  } else if (channel === 'stable') {
    appVersion = channelVersions.stable;
  } else {
    const runningCh = runningProcesses.find((p) => channelVersions[p.channel])?.channel;
    appVersion = (runningCh ? channelVersions[runningCh] : null) || channelVersions.stable || channelVersions.insiders || null;
  }

  return { appVersion, channelVersions, detectedExes, runningProcesses, launcherInstalled };
}

async function detectEnvironment(channel = 'auto') {
  const nodeVer = process.versions.node;
  const [major, minor] = nodeVer.split('.').map((n) => parseInt(n, 10));
  const nodeBasicOk = major >= 22;

  let sqliteAvailable = false;
  try {
    const mod = await import('node:sqlite').catch(() => null);
    sqliteAvailable = !!(mod && typeof mod.DatabaseSync === 'function');
  } catch {
    sqliteAvailable = false;
  }

  const home = os.homedir();
  const winUserFontsDir =
    process.platform === 'win32'
      ? path.join(process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Microsoft', 'Windows', 'Fonts')
      : null;
  const winSystemFontsDir =
    process.platform === 'win32' ? path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts') : null;
  const fontDirs =
    process.platform === 'darwin'
      ? [path.join(home, 'Library/Fonts'), '/Library/Fonts']
      : process.platform === 'win32'
      ? [winUserFontsDir, winSystemFontsDir]
      : [path.join(home, '.local/share/fonts'), '/usr/local/share/fonts', '/usr/share/fonts'];

  let allFontFiles = [];
  let userFontFiles = [];
  let systemFontFiles = [];
  for (const d of fontDirs) {
    try {
      if (d && fs.existsSync(d)) {
        const list = fs.readdirSync(d);
        allFontFiles.push(...list);
        if (process.platform === 'win32') {
          if (winUserFontsDir && isSameTargetPath(d, winUserFontsDir)) {
            userFontFiles = list;
          } else if (winSystemFontsDir && isSameTargetPath(d, winSystemFontsDir)) {
            systemFontFiles = list;
          }
        }
      }
    } catch {}
  }

  let winHkcuFontEntries = null;
  if (process.platform === 'win32') {
    winHkcuFontEntries = readWinHkcuFontRegistryEntries();
  }

  const registeredWinUserBasenames = new Set();
  if (Array.isArray(winHkcuFontEntries)) {
    for (const e of winHkcuFontEntries) {
      const rawData = String(e?.data || '').trim();
      if (!rawData) continue;
      const base = path.win32.basename(rawData).toLowerCase();
      if (base) registeredWinUserBasenames.add(base);
    }
  }

  // Windows 下 Chromium local() 只能识别已写入注册表（HKCU\...\Fonts）或系统目录（C:\Windows\Fonts）的字体；
  // 仅手动复制到 AppData\Local\Microsoft\Windows\Fonts 但未写注册表的文件不算“有效已装”
  const effectiveFontFiles =
    process.platform === 'win32' && Array.isArray(winHkcuFontEntries)
      ? [
          ...systemFontFiles,
          ...userFontFiles.filter((f) => registeredWinUserBasenames.has(f.toLowerCase()))
        ]
      : allFontFiles;

  // v5.5.0+ UI 西文直连官方 Google Sans Flex 引擎，本地仅需 Anthropic Serif（对话正文）+ Anthropic Mono（代码）+ Sarasa（中文）
  const hasAnthropicSerifFont = effectiveFontFiles.some((f) => /AnthropicSerif|Anthropic[ _-]Serif/i.test(f));
  const hasAnthropicSerifRegular = effectiveFontFiles.some((f) =>
    /AnthropicSerif.*(Regular|Text)|Anthropic[ _-]Serif.*(Regular|Text)/i.test(f)
  );
  const hasAnthropicSerifBold = effectiveFontFiles.some((f) =>
    /AnthropicSerif.*(Bold|SemiBold)|Anthropic[ _-]Serif.*(Bold|SemiBold)/i.test(f)
  );
  const hasAnthropicMonoFont = effectiveFontFiles.some((f) => /AnthropicMono|Anthropic[ _-]Mono/i.test(f));
  const hasAnthropicFont = hasAnthropicSerifFont && hasAnthropicMonoFont;
  const hasSarasaUiScSplit = effectiveFontFiles.some((f) => /^Sarasa[-_ ]?Ui[-_ ]?SC[-_ ].*\.ttf$/i.test(f));
  const hasSarasaMonoSlabScSplit = effectiveFontFiles.some((f) => /^Sarasa[-_ ]?Mono[-_ ]?Slab[-_ ]?SC[-_ ].*\.ttf$/i.test(f));
  const hasSarasaSplitScTtf = hasSarasaUiScSplit && hasSarasaMonoSlabScSplit;

  const systemWinFontBasenames = new Set(systemFontFiles.map((f) => f.toLowerCase()));
  const targetFontFilePattern = /AnthropicSerif|Anthropic[ _-]Serif|AnthropicMono|Anthropic[ _-]Mono|Sarasa|更纱|更紗/i;
  const unregisteredWinFonts =
    process.platform === 'win32' && Array.isArray(winHkcuFontEntries)
      ? userFontFiles.filter(
          (f) =>
            /\.(ttf|otf|ttc)$/i.test(f) &&
            targetFontFilePattern.test(f) &&
            !(hasSarasaSplitScTtf && /Sarasa.*\.ttc$/i.test(f)) &&
            !registeredWinUserBasenames.has(f.toLowerCase()) &&
            !systemWinFontBasenames.has(f.toLowerCase())
        )
      : [];
  const diskHasSuperTtc = allFontFiles.some((f) => /Sarasa[ _-]?SuperTTC[^\\\/]*\.ttc$/i.test(f));
  const sysHasSuperTtc = systemFontFiles.some((f) => /Sarasa[ _-]?SuperTTC[^\\\/]*\.ttc$/i.test(f));
  const hkcuHasSuperTtc =
    winHkcuFontEntries !== null
      ? winHkcuFontEntries.some(
          (e) => /Sarasa[ _-]?SuperTTC/i.test(e.name) || /Sarasa[ _-]?SuperTTC[^\\\/]*\.ttc$/i.test(e.data)
        )
      : diskHasSuperTtc;
  const hasSarasaSuperTtc =
    process.platform === 'win32' ? Boolean(sysHasSuperTtc || hkcuHasSuperTtc) : diskHasSuperTtc;
  const orphanSuperTtcPendingReboot = Boolean(process.platform === 'win32' && diskHasSuperTtc && !hasSarasaSuperTtc);
  const hasSarasaFont =
    process.platform === 'win32'
      ? Boolean(
          hasSarasaSplitScTtf ||
            hasSarasaSuperTtc ||
            systemFontFiles.some((f) => /Sarasa|更纱|更紗/i.test(f)) ||
            (winHkcuFontEntries !== null &&
              winHkcuFontEntries.some((e) => /Sarasa|更纱|更紗/i.test(e.name) || /Sarasa|更纱|更紗/i.test(e.data)))
        )
      : effectiveFontFiles.some((f) => /Sarasa|更纱|更紗/i.test(f));

  const checkSingleChannel = (ch) => {
    const isInsiders = ch === 'insiders';
    const appDirName = isInsiders ? 'Antigravity - Insiders' : 'Antigravity';
    const dotDir = path.join(home, isInsiders ? '.antigravity-insiders' : '.antigravity');
    let portFile;
    let appPath;
    if (process.platform === 'darwin') {
      portFile = path.join(home, 'Library/Application Support', appDirName, 'DevToolsActivePort');
      appPath = isInsiders ? '/Applications/Antigravity - Insiders.app' : '/Applications/Antigravity.app';
    } else if (process.platform === 'win32') {
      const appData = process.env.APPDATA || path.join(home, 'AppData/Roaming');
      portFile = path.join(appData, appDirName, 'DevToolsActivePort');
      appPath = '';
    } else {
      const xdg = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
      portFile = path.join(xdg, appDirName, 'DevToolsActivePort');
      appPath = '';
    }
    const portFileExists = fs.existsSync(portFile);
    const appExists = appPath
      ? fs.existsSync(appPath)
      : portFileExists || fs.existsSync(path.dirname(portFile)) || fs.existsSync(dotDir);
    return {
      channel: ch,
      appExists,
      portFile,
      portFileExists
    };
  };

  const primaryChannel = channel === 'insiders' ? 'insiders' : 'stable';
  const stableInfo = checkSingleChannel('stable');
  const insidersInfo = checkSingleChannel('insiders');
  const chInfo = primaryChannel === 'insiders' ? insidersInfo : stableInfo;
  const channelsMap = {
    stable: stableInfo,
    insiders: insidersInfo
  };
  const hostRuntime = readHostVersionAndProcesses(channel);
  const portFileExists =
    channel === 'stable'
      ? stableInfo.portFileExists
      : channel === 'insiders'
      ? insidersInfo.portFileExists
      : hostRuntime.runningProcesses.length > 0
      ? hostRuntime.runningProcesses.some((p) => channelsMap[p.channel]?.portFileExists)
      : stableInfo.portFileExists || insidersInfo.portFileExists;

  let cdpStatus = 'app_not_running';
  if (hostRuntime.runningProcesses.length > 0) {
    const anyReadyRunning = hostRuntime.runningProcesses.some(
      (p) => p.hasCdpFlag || channelsMap[p.channel]?.portFileExists
    );
    cdpStatus = anyReadyRunning ? 'ready' : 'missing_opt_in_flag';
  } else if (portFileExists) {
    cdpStatus = 'stale_port_file';
  }

  const activeRunningChannel = hostRuntime.runningProcesses[0]?.channel || primaryChannel;
  const preferredPortFile =
    channelsMap[activeRunningChannel]?.portFile ||
    (chInfo.portFileExists ? chInfo.portFile : insidersInfo.portFileExists ? insidersInfo.portFile : chInfo.portFile);

  return {
    nodeVer,
    major,
    minor,
    nodeBasicOk,
    sqliteAvailable,
    tier: sqliteAvailable
      ? 'FULL (>= 22.13, Theme + Google Sans Flex/Sarasa/Serif + i18n + SQLite Live Metrics)'
      : nodeBasicOk
      ? 'STANDARD (22.0~22.12, Theme + Fonts + i18n; SQLite Metrics gracefully disabled)'
      : 'UNSUPPORTED (< 22.0, requires Node 22+)',
    hasAnthropicFont,
    hasAnthropicSerifFont,
    hasAnthropicSerifRegular,
    hasAnthropicSerifBold,
    hasAnthropicMonoFont,
    hasSarasaFont,
    hasSarasaSplitScTtf,
    hasSarasaSuperTtc,
    orphanSuperTtcPendingReboot,
    unregisteredWinFonts,
    winUserFontsDir,
    channel,
    appExists: chInfo.appExists || insidersInfo.appExists || hostRuntime.runningProcesses.length > 0,
    appVersion: hostRuntime.appVersion,
    channelVersions: hostRuntime.channelVersions,
    cdpStatus,
    launcherInstalled: hostRuntime.launcherInstalled,
    runningProcesses: hostRuntime.runningProcesses,
    portFile: preferredPortFile,
    portFileExists,
    channels: channelsMap
  };
}

function inspectJsoncRootObject(raw) {
  let i = 0;
  const len = raw.length;
  let depth = 0;
  let openBraceIdx = -1;
  let closeBraceIdx = -1;
  let hasTopProps = false;
  let hasRemoteDebuggingPort = false;

  while (i < len) {
    const ch = raw[i];
    const next = i + 1 < len ? raw[i + 1] : '';

    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && raw[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i + 1 < len && !(raw[i] === '*' && raw[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    if (ch === '"') {
      i++;
      let val = '';
      while (i < len) {
        if (raw[i] === '\\') {
          val += raw.slice(i, i + 2);
          i += 2;
          continue;
        }
        if (raw[i] === '"') {
          i++;
          break;
        }
        val += raw[i++];
      }
      if (depth === 1 && openBraceIdx !== -1 && closeBraceIdx === -1) {
        hasTopProps = true;
        if (val === 'remote-debugging-port') {
          let k = i;
          while (k < len) {
            if (/\s/.test(raw[k])) {
              k++;
            } else if (raw[k] === '/' && raw[k + 1] === '/') {
              k += 2;
              while (k < len && raw[k] !== '\n') k++;
            } else if (raw[k] === '/' && raw[k + 1] === '*') {
              k += 2;
              while (k + 1 < len && !(raw[k] === '*' && raw[k + 1] === '/')) k++;
              k += 2;
            } else {
              break;
            }
          }
          if (raw[k] === ':') {
            hasRemoteDebuggingPort = true;
          }
        }
      }
      continue;
    }

    if (ch === '{') {
      if (depth === 0 && openBraceIdx === -1) {
        openBraceIdx = i;
      }
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0 && openBraceIdx !== -1 && closeBraceIdx === -1) {
        closeBraceIdx = i;
      }
    } else if (depth === 1 && openBraceIdx !== -1 && closeBraceIdx === -1 && !/\s/.test(ch)) {
      hasTopProps = true;
    }
    i++;
  }

  return { openBraceIdx, closeBraceIdx, hasTopProps, hasRemoteDebuggingPort };
}

function ensureArgvRemoteDebugging(channel = 'auto') {
  const home = os.homedir();
  const dirs =
    channel === 'insiders'
      ? ['.antigravity-insiders']
      : channel === 'stable'
      ? ['.antigravity']
      : ['.antigravity', '.antigravity-insiders'];

  const results = [];
  for (const d of dirs) {
    const defaultPort = d === '.antigravity-insiders' ? 9223 : 9222;
    const argvDir = path.join(home, d);
    const argvPath = path.join(argvDir, 'argv.json');
    if (!fs.existsSync(argvDir)) continue;
    try {
      if (!fs.existsSync(argvPath)) {
        fs.writeFileSync(argvPath, JSON.stringify({ 'remote-debugging-port': defaultPort }, null, 2) + '\n', 'utf8');
        results.push({ path: argvPath, port: defaultPort, action: 'created' });
        continue;
      }
      const raw = fs.readFileSync(argvPath, 'utf8');
      const parsedInfo = inspectJsoncRootObject(raw);
      if (parsedInfo.hasRemoteDebuggingPort) {
        results.push({ path: argvPath, action: 'already-present' });
        continue;
      }
      if (parsedInfo.openBraceIdx !== -1 && parsedInfo.closeBraceIdx > parsedInfo.openBraceIdx) {
        const afterOpen = raw.slice(parsedInfo.openBraceIdx + 1);
        const comma = parsedInfo.hasTopProps ? ',' : '';
        const trailingNl = afterOpen.startsWith('\n') || afterOpen.startsWith('\r') ? '' : '\n';
        const patched =
          raw.slice(0, parsedInfo.openBraceIdx + 1) +
          `\n\t"remote-debugging-port": ${defaultPort}${comma}${trailingNl}` +
          afterOpen;
        fs.writeFileSync(argvPath, patched, 'utf8');
        results.push({ path: argvPath, port: defaultPort, action: 'patched' });
      } else {
        results.push({ path: argvPath, action: 'skipped', error: 'root JSON object not found' });
      }
    } catch (e) {
      results.push({ path: argvPath, action: 'skipped', error: e.message });
    }
  }
  return results;
}

function isAllowedOrigin(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return false;
  return ALLOWED_ORIGINS.some((prefix) => urlStr.startsWith(prefix));
}

function fetchTargetsFromPort(port) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/json/list', timeout: 450 }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch {
          resolve([]);
        }
      });
    });
    req.on('error', () => resolve([]));
    req.on('timeout', () => {
      req.destroy();
      resolve([]);
    });
  });
}

async function inspectLiveWindow(portFileOrEnv, fallbackPort = 9222) {
  const candidateFiles = [];
  const candidatePorts = [];

  if (portFileOrEnv && typeof portFileOrEnv === 'object' && portFileOrEnv.channels) {
    if (portFileOrEnv.portFile) candidateFiles.push(portFileOrEnv.portFile);
    if (portFileOrEnv.channels.stable?.portFile) candidateFiles.push(portFileOrEnv.channels.stable.portFile);
    if (portFileOrEnv.channels.insiders?.portFile) candidateFiles.push(portFileOrEnv.channels.insiders.portFile);
    if (portFileOrEnv.channels.stable?.appExists !== false) candidatePorts.push(9222);
    if (portFileOrEnv.channels.insiders?.appExists) candidatePorts.push(9223);
  } else if (typeof portFileOrEnv === 'string' && portFileOrEnv) {
    candidateFiles.push(portFileOrEnv);
    if (fallbackPort > 0) candidatePorts.push(fallbackPort);
  } else if (fallbackPort > 0) {
    candidatePorts.push(fallbackPort);
  }

  let port = null;
  let targets = [];
  const triedPorts = new Set();

  for (const pf of candidateFiles) {
    if (pf && fs.existsSync(pf)) {
      const raw = fs.readFileSync(pf, 'utf8').trim();
      const parsed = parseInt(raw.split(/\r?\n/)[0], 10);
      if (parsed > 0 && !triedPorts.has(parsed)) {
        triedPorts.add(parsed);
        const res = await fetchTargetsFromPort(parsed);
        if (res.length > 0) {
          port = parsed;
          targets = res;
          break;
        }
      }
    }
  }
  if (targets.length === 0) {
    for (const fb of candidatePorts) {
      if (fb > 0 && !triedPorts.has(fb)) {
        triedPorts.add(fb);
        const fbTargets = await fetchTargetsFromPort(fb);
        if (fbTargets.length > 0) {
          port = fb;
          targets = fbTargets;
          break;
        }
      }
    }
  }
  if (!port || targets.length === 0) {
    return { reachable: false, reason: 'No active CDP port responded (checked DevToolsActivePort & fallback port 9222)' };
  }

  const pages = targets.filter(
    (t) =>
      t.type === 'page' &&
      t.webSocketDebuggerUrl &&
      !String(t.url || '').startsWith('devtools://') &&
      isAllowedOrigin(t.url) &&
      !String(t.title || '').includes('Launchpad')
  );

  if (pages.length === 0) {
    return { reachable: true, port, pages: 0, reason: 'No active workbench page target' };
  }

  const evaluatePageState = (candidate) =>
    new Promise((resolve) => {
      const ws = new WebSocket(candidate.webSocketDebuggerUrl);
      const timer = setTimeout(() => {
        try {
          ws.close();
        } catch {}
        resolve(null);
      }, 2000);
      ws.addEventListener('open', () => {
        ws.send(
          JSON.stringify({
            id: 1,
            method: 'Runtime.evaluate',
            params: {
              expression: `(() => {
                const pills = typeof document !== 'undefined' && typeof document.querySelectorAll === 'function'
                  ? Array.from(document.querySelectorAll('[data-ag-metrics-pill="1"], #ag-live-metrics-pill'))
                  : [];
                const primaryPill = (typeof document !== 'undefined' && document.getElementById('ag-live-metrics-pill')) || pills[0] || null;
                return {
                  __isHost: !!(
                    (window.location && window.location.protocol === 'vscode-file:') ||
                    (window.__APP_CONFIG__ && window.__APP_CONFIG__.productName === 'antigravity') ||
                    (window.electronNative && (
                      (typeof window.electronNative.setTitleBarOverlay === 'function' && window.nativeStorage && typeof window.nativeStorage.getItems === 'function') ||
                      (typeof window.electronNative.getZoomLevel === 'function' && window.electronNative.wcvBrowser && typeof window.electronNative.wcvBrowser.setThemeColor === 'function')
                    )) ||
                    (typeof document !== 'undefined' && typeof document.querySelector === 'function' && document.querySelector('link[href*="/jetbox.css"], body[data-agy-theme], body[data-newux-theme], [id="antigravity.agentSidePanelInputBox"]'))
                  ),
                  version: window.__ag_patch_version || null,
                  bodyReady: window.__ag_body_ready === true,
                  hasStyle: !!document.getElementById('ag-custom-fonts'),
                  hasUserStyle: !!document.getElementById('antigravity-user-custom-style'),
                  preset: document.documentElement ? document.documentElement.getAttribute('data-ag-preset') : null,
                  darkPreset: document.documentElement ? document.documentElement.getAttribute('data-ag-dark-preset') : null,
                  uiLang: document.documentElement ? document.documentElement.getAttribute('data-ag-lang') : null,
                  themeMode: document.documentElement ? document.documentElement.getAttribute('data-ag-theme-mode') : null,
                  pageType: document.documentElement ? document.documentElement.getAttribute('data-ag-page-type') : null,
                  waxSeal: document.documentElement ? document.documentElement.getAttribute('data-ag-wax-seal') : null,
                  dictCount: window.__ag_i18n_dict ? Object.keys(window.__ag_i18n_dict).length : 0,
                  i18nObserverActive: Boolean(window.__ag_i18n_observer),
                  protoSafe: window.__ag_i18n_dict ? Object.getPrototypeOf(window.__ag_i18n_dict) === null : false,
                  pillMounted: pills.length > 0,
                  pillCount: pills.length,
                  pillText: primaryPill ? (primaryPill.textContent || null) : null,
                  bridgeMode: window.__ag_v620_bridge_state ? (window.__ag_v620_bridge_state.mode || null) : null,
                  hostNativeLocale: (document.documentElement && document.documentElement.lang) || null,
                  i18nPolishEnabled: window.__ag_i18n_polish_enabled !== false,
                  catalogOverlayLoaded: Boolean(window.__ag_catalog_overlay_state && window.__ag_catalog_overlay_state.loaded),
                  customI18nRuleCount: Number(window.__ag_i18n_custom_slot && window.__ag_i18n_custom_slot.customEntryCount) || 0,
                  domI18nSuspendedForNative: Boolean(
                    window.__ag_i18n_dom_scanning_active === false &&
                      document.documentElement &&
                      document.documentElement.lang &&
                      !/^en(?:-|$)/i.test(document.documentElement.lang)
                  ),
                  hostPluginThemeCachePresent: Boolean(
                    (window.__ag_native_storage_mirror && window.__ag_native_storage_mirror['jetski.pluginThemePresetCache.v1']) ||
                    (typeof localStorage !== 'undefined' && typeof Storage !== 'undefined' && Storage.prototype.getItem.call(localStorage, 'jetski.pluginThemePresetCache.v1')) ||
                    (typeof document !== 'undefined' && document.querySelector && document.querySelector('[data-plugin-theme-wallpaper]:not([data-chuanban-bridge-wallpaper])'))
                  )
                };
              })()`,
              returnByValue: true
            }
          })
        );
      });
      ws.addEventListener('message', (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg.id === 1) {
            clearTimeout(timer);
            ws.close();
            resolve(msg.result?.result?.value || null);
          }
        } catch {}
      });
      ws.addEventListener('error', () => {
        clearTimeout(timer);
        resolve(null);
      });
    });

  let selected = null;
  let firstHostCandidate = null;
  let firstNullCandidate = null;
  const hostPages = [];

  for (const candidate of pages) {
    const rawState = await evaluatePageState(candidate);
    if (rawState === null) {
      if (!firstNullCandidate) {
        firstNullCandidate = { page: candidate, state: null };
      }
      continue;
    }
    const isHost = rawState.__isHost === true;
    const cleanState = { ...rawState };
    delete cleanState.__isHost;
    if (isHost) {
      hostPages.push({ targetId: candidate.id, title: candidate.title, state: cleanState });
      if (!selected && cleanState.hasStyle === true) {
        selected = { page: candidate, state: cleanState };
      }
      if (!firstHostCandidate) {
        firstHostCandidate = { page: candidate, state: cleanState };
      }
    }
  }

  if (!selected) {
    selected = firstHostCandidate || firstNullCandidate;
  }
  if (!selected) {
    return { reachable: true, port, pages: 0, hostPages: [], reason: 'No active workbench page target' };
  }

  return {
    reachable: true,
    port,
    pages: hostPages.length > 0 ? hostPages.length : 1,
    hostPages,
    targetId: selected.page.id,
    title: selected.page.title,
    state: selected.state
  };
}

// ============================================================================
// 3. M1 跨平台 CDP Opt-in 启动器部署与清理 + 子命令实现
// ============================================================================
function ensureCdpLaunchers(channel = 'auto', options = {}) {
  const home = os.homedir();
  const allowStable = channel !== 'insiders';
  const allowInsiders = channel !== 'stable';
  const withDarwinLauncher = Boolean(options && options.withLauncher);

  if (process.platform === 'darwin') {
    // 默认采用「单图标纯净模式」：不额外生成第二个 .app 图标，全靠 M2 守护进程冷启动自动接力 + relaunch 子命令；
    // 若历史安装曾生成过 (Theme).app，默认自动注销 LaunchServices 索引并移入废纸篓，确保启动台/Spotlight 仅保留唯一官方图标。
    if (!withDarwinLauncher) {
      const cleaned = removeCdpLaunchers();
      return {
        platform: 'darwin',
        mode: 'single-icon-m2-relay',
        launchers: [],
        cleanedLegacyLaunchers: cleaned
      };
    }

    const appsDir = path.join(home, 'Applications');
    const specs = [
      allowStable
        ? {
            channel: 'stable',
            srcApp: ['/Applications/Antigravity.app', path.join(appsDir, 'Antigravity.app')].find((p) => fs.existsSync(p)),
            launcherName: 'Antigravity (Theme).app',
            bundleId: 'com.chuanban.antigravity.theme-launcher',
            displayName: 'Antigravity (Theme)'
          }
        : null,
      allowInsiders
        ? {
            channel: 'insiders',
            srcApp: ['/Applications/Antigravity - Insiders.app', path.join(appsDir, 'Antigravity - Insiders.app')].find(
              (p) => fs.existsSync(p)
            ),
            launcherName: 'Antigravity - Insiders (Theme).app',
            bundleId: 'com.chuanban.antigravity.theme-launcher.insiders',
            displayName: 'Antigravity - Insiders (Theme)'
          }
        : null
    ].filter((s) => s && s.srcApp);

    const created = [];
    for (const spec of specs) {
      try {
        const destApp = path.join(appsDir, spec.launcherName);
        const contentsDir = path.join(destApp, 'Contents');
        const macosDir = path.join(contentsDir, 'MacOS');
        const resDir = path.join(contentsDir, 'Resources');
        fs.mkdirSync(macosDir, { recursive: true });
        fs.mkdirSync(resDir, { recursive: true });

        const srcResDir = path.join(spec.srcApp, 'Contents', 'Resources');
        let iconBase = '';
        if (fs.existsSync(srcResDir)) {
          const icnsCandidate =
            ['icon.icns', 'electron.icns'].find((n) => fs.existsSync(path.join(srcResDir, n))) ||
            fs.readdirSync(srcResDir).find((n) => n.endsWith('.icns')) ||
            '';
          if (icnsCandidate) {
            fs.copyFileSync(path.join(srcResDir, icnsCandidate), path.join(resDir, 'icon.icns'));
            iconBase = 'icon';
          }
        }

        const plistXml = [
          '<?xml version="1.0" encoding="UTF-8"?>',
          '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
          '<plist version="1.0">',
          '<dict>',
          '  <key>CFBundleExecutable</key>',
          '  <string>launcher</string>',
          '  <key>CFBundleIdentifier</key>',
          `  <string>${spec.bundleId}</string>`,
          '  <key>CFBundleName</key>',
          `  <string>${spec.displayName}</string>`,
          '  <key>CFBundleDisplayName</key>',
          `  <string>${spec.displayName}</string>`,
          '  <key>CFBundlePackageType</key>',
          '  <string>APPL</string>',
          '  <key>CFBundleShortVersionString</key>',
          '  <string>6.1.0</string>',
          '  <key>CFBundleVersion</key>',
          '  <string>610</string>',
          ...(iconBase ? ['  <key>CFBundleIconFile</key>', `  <string>${iconBase}</string>`] : []),
          '  <key>LSMinimumSystemVersion</key>',
          '  <string>12.0</string>',
          '  <key>LSUIElement</key>',
          '  <true/>',
          '  <key>NSHighResolutionCapable</key>',
          '  <true/>',
          '</dict>',
          '</plist>',
          ''
        ].join('\n');
        fs.writeFileSync(path.join(contentsDir, 'Info.plist'), plistXml, 'utf8');

        const escapedAppPath = spec.srcApp.replace(/(["\\$`])/g, '\\$1');
        const launcherScript = [
          '#!/bin/sh',
          '# Managed by chuanban-antigravity-theme-patch (Optional M1 CDP Opt-in Launcher)',
          `exec /usr/bin/open -a "${escapedAppPath}" --args --remote-debugging-port=0 "$@"`,
          ''
        ].join('\n');
        const binPath = path.join(macosDir, 'launcher');
        fs.writeFileSync(binPath, launcherScript, { encoding: 'utf8', mode: 0o755 });
        fs.chmodSync(binPath, 0o755);

        const lsreg =
          '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';
        if (fs.existsSync(lsreg)) {
          spawnSync(lsreg, ['-f', destApp], { stdio: 'ignore', timeout: 4000 });
        }
        created.push(destApp);
      } catch {}
    }
    return { platform: 'darwin', mode: 'optional-m1-launcher', launchers: created };
  }

  if (process.platform === 'win32') {
    const psPatch = [
      `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8`,
      `$ErrorActionPreference = 'SilentlyContinue'`,
      `$allowStable = $${allowStable ? 'true' : 'false'}`,
      `$allowInsiders = $${allowInsiders ? 'true' : 'false'}`,
      `$wsh = New-Object -ComObject WScript.Shell`,
      ...buildWin32LnkSpecsPs(),
      `$patched = @(); $already = @(); $skipped = @()`,
      `foreach ($spec in $lnkSpecs) {`,
      `  $dk = ([string]$spec.dir).ToLowerInvariant()`,
      `  if ($seenLnkDirs.ContainsKey($dk)) { continue }`,
      `  $seenLnkDirs[$dk] = $true`,
      `  $items = if ($spec.recurse) {`,
      `    Get-ChildItem -LiteralPath $spec.dir -Filter '*.lnk' -File -Recurse -Depth $spec.depth -ErrorAction SilentlyContinue`,
      `  } else {`,
      `    Get-ChildItem -LiteralPath $spec.dir -Filter '*.lnk' -File -ErrorAction SilentlyContinue`,
      `  }`,
      `  foreach ($item in $items) {`,
      `    $lnkPath = $item.FullName`,
      `    try {`,
      `      $sc = $wsh.CreateShortcut($lnkPath)`,
      `      $leaf = [IO.Path]::GetFileName([string]$sc.TargetPath)`,
      `      $isStable = ($leaf -ieq 'Antigravity.exe')`,
      `      $isIns = ($leaf -ieq 'Antigravity - Insiders.exe')`,
      `      if ((-not $isStable -or -not $allowStable) -and (-not $isIns -or -not $allowInsiders)) { continue }`,
      `      $argsStr = [string]$sc.Arguments`,
      `      if ($argsStr -match '--remote-debugging-port') { $already += $lnkPath; continue }`,
      `      $sc.Arguments = if ($argsStr.Trim()) { "$($argsStr.Trim()) --remote-debugging-port=0" } else { '--remote-debugging-port=0' }`,
      `      $sc.Save()`,
      `      $patched += $lnkPath`,
      `    } catch { $skipped += $lnkPath }`,
      `  }`,
      `}`,
      ...buildWin32ShellRegistryPatchPs(),
      `@{ patched = $patched; already = $already; skipped = $skipped; regPatched = $regPatched; regAlready = $regAlready } | ConvertTo-Json -Compress -Depth 3`
    ].join('\n');
    const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psPatch], {
      windowsHide: true,
      encoding: 'utf8',
      timeout: 15000
    });
    try {
      const parsed = JSON.parse(String(r.stdout || '').trim() || '{}');
      const normArr = (v) => (Array.isArray(v) ? v : v ? [v] : []);
      return {
        platform: 'win32',
        patched: normArr(parsed.patched),
        already: normArr(parsed.already),
        skipped: normArr(parsed.skipped),
        patchedRegistryCommands: normArr(parsed.regPatched),
        alreadyRegistryCommands: normArr(parsed.regAlready)
      };
    } catch {
      return { platform: 'win32', patched: [], already: [], skipped: [], patchedRegistryCommands: [], alreadyRegistryCommands: [] };
    }
  }

  if (process.platform === 'linux') {
    const updated = [];
    const sysApps = '/usr/share/applications';
    const userApps = path.join(home, '.local', 'share', 'applications');
    const names = [
      allowStable ? 'antigravity.desktop' : null,
      allowInsiders ? 'antigravity-insiders.desktop' : null
    ].filter(Boolean);
    for (const name of names) {
      try {
        const srcPath = fs.existsSync(path.join(userApps, name))
          ? path.join(userApps, name)
          : path.join(sysApps, name);
        if (!fs.existsSync(srcPath)) continue;
        const raw = fs.readFileSync(srcPath, 'utf8');
        let next = raw.replace(/^(Exec=.*)$/gm, (line) =>
          /--remote-debugging-port/.test(line) ? line : `${line} --remote-debugging-port=0`
        );
        if (!next.includes('# X-Chuanban-Theme-Patch=1')) {
          next = `# X-Chuanban-Theme-Patch=1\n${next}`;
        }
        fs.mkdirSync(userApps, { recursive: true });
        const destPath = path.join(userApps, name);
        fs.writeFileSync(destPath, next, 'utf8');
        updated.push(destPath);
      } catch {}
    }
    return { platform: 'linux', desktopFiles: updated };
  }

  return { platform: process.platform };
}

function removeCdpLaunchers() {
  const home = os.homedir();
  if (process.platform === 'darwin') {
    const appsDir = path.join(home, 'Applications');
    const lsreg =
      '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';
    const removed = [];
    for (const name of ['Antigravity (Theme).app', 'Antigravity - Insiders (Theme).app']) {
      const appPath = path.join(appsDir, name);
      const plistPath = path.join(appPath, 'Contents', 'Info.plist');
      if (!fs.existsSync(plistPath)) continue;
      try {
        const xml = fs.readFileSync(plistPath, 'utf8');
        if (!xml.includes('com.chuanban.antigravity.theme-launcher')) continue;
        if (fs.existsSync(lsreg)) {
          spawnSync(lsreg, ['-u', appPath], { stdio: 'ignore', timeout: 4000 });
        }
        if (fs.existsSync('/usr/bin/trash')) {
          spawnSync('/usr/bin/trash', [appPath], { stdio: 'ignore', timeout: 4000 });
        } else {
          fs.rmSync(appPath, { recursive: true, force: true });
        }
        removed.push(appPath);
      } catch {}
    }
    return removed;
  }

  if (process.platform === 'win32') {
    const psClean = [
      `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8`,
      `$ErrorActionPreference = 'SilentlyContinue'`,
      `$wsh = New-Object -ComObject WScript.Shell`,
      ...buildWin32LnkSpecsPs(),
      `foreach ($spec in $lnkSpecs) {`,
      `  $dk = ([string]$spec.dir).ToLowerInvariant()`,
      `  if ($seenLnkDirs.ContainsKey($dk)) { continue }`,
      `  $seenLnkDirs[$dk] = $true`,
      `  $items = if ($spec.recurse) {`,
      `    Get-ChildItem -LiteralPath $spec.dir -Filter '*.lnk' -File -Recurse -Depth $spec.depth -ErrorAction SilentlyContinue`,
      `  } else {`,
      `    Get-ChildItem -LiteralPath $spec.dir -Filter '*.lnk' -File -ErrorAction SilentlyContinue`,
      `  }`,
      `  foreach ($item in $items) {`,
      `    try {`,
      `      $sc = $wsh.CreateShortcut($item.FullName)`,
      `      $leaf = [IO.Path]::GetFileName([string]$sc.TargetPath)`,
      `      if (($leaf -ieq 'Antigravity.exe') -or ($leaf -ieq 'Antigravity - Insiders.exe')) {`,
      `        $orig = [string]$sc.Arguments`,
      `        $clean = ($orig -replace '(^|\\s)--remote-debugging-port(=\\d+)?(\\s|$)', ' ').Trim()`,
      `        if ($clean -ne $orig.Trim()) { $sc.Arguments = $clean; $sc.Save() }`,
      `      }`,
      `    } catch {}`,
      `  }`,
      `}`,
      ...buildWin32ShellRegistryCleanPs()
    ].join('\n');
    spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psClean], {
      windowsHide: true,
      stdio: 'ignore',
      timeout: 15000
    });
    return;
  }

  if (process.platform === 'linux') {
    const userApps = path.join(home, '.local', 'share', 'applications');
    for (const name of ['antigravity.desktop', 'antigravity-insiders.desktop']) {
      const p = path.join(userApps, name);
      if (!fs.existsSync(p)) continue;
      try {
        const raw = fs.readFileSync(p, 'utf8');
        if (raw.includes('# X-Chuanban-Theme-Patch=1')) {
          fs.unlinkSync(p);
        }
      } catch {}
    }
  }
}

function inspectWindowsTaskXmlTriggers(rawXml) {
  const xml = String(rawXml || '').replace(/\0/g, '');
  const settingsBlock = xml.match(/<Settings\b[^>]*>[\s\S]*?<\/Settings>/i)?.[0] || '';
  const taskEnabled = !/<Enabled>\s*false\s*<\/Enabled>/i.test(settingsBlock);
  const isTriggerEnabled = (block) => !/<Enabled>\s*false\s*<\/Enabled>/i.test(block);
  const hasIntervalRepetition = (block) =>
    /<Repetition\b[^>]*>[\s\S]*?<Interval>\s*[^<\s]+\s*<\/Interval>[\s\S]*?<\/Repetition>/i.test(block);
  const allTriggerBlocks =
    xml.match(
      /<(?:Time|Calendar|Logon|Boot|Event|Idle|Registration|SessionStateChange)Trigger\b[^>]*>[\s\S]*?<\/(?:Time|Calendar|Logon|Boot|Event|Idle|Registration|SessionStateChange)Trigger>/gi
    ) || [];
  const triggerCount = allTriggerBlocks.length;
  const enabledTriggerCount = allTriggerBlocks.filter(isTriggerEnabled).length;
  const noTriggers = triggerCount === 0;
  const timedBlocks = xml.match(/<(?:TimeTrigger|CalendarTrigger)\b[^>]*>[\s\S]*?<\/(?:TimeTrigger|CalendarTrigger)>/gi) || [];
  const hasTimedRepetition = timedBlocks.some((block) => isTriggerEnabled(block) && hasIntervalRepetition(block));
  const logonBlocks = xml.match(/<LogonTrigger\b[^>]*>[\s\S]*?<\/LogonTrigger>/gi) || [];
  const logonHasRepetition = logonBlocks.some((block) => isTriggerEnabled(block) && hasIntervalRepetition(block));
  const legacyLogonOnlyRepetition = logonHasRepetition && !hasTimedRepetition;
  return { taskEnabled, hasTimedRepetition, legacyLogonOnlyRepetition, triggerCount, enabledTriggerCount, noTriggers };
}

function decodeWin32CliBuffer(buf) {
  if (buf == null) return '';
  if (typeof buf === 'string') return buf;
  if (!Buffer.isBuffer(buf) || buf.length === 0) return '';
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.toString('utf16le').replace(/^\uFEFF/, '');
  }
  if (buf.length >= 4 && buf.length % 2 === 0 && buf[1] === 0x00 && buf[3] === 0x00 && buf[0] !== 0x00) {
    return buf.toString('utf16le');
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {}
  try {
    return new TextDecoder('gb18030').decode(buf);
  } catch {}
  return buf.toString('utf8');
}

function inspectWindowsKeepAliveTask(targetDir) {
  if (process.platform !== 'win32') return null;
  try {
    const ps = [
      "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;",
      "try {",
      "  $i = Get-ScheduledTaskInfo -TaskName 'AntigravityThemeDaemon' -ErrorAction Stop;",
      "  [pscustomobject]@{",
      "    registered=$true;",
      "    nextRunTime=$(if($i.NextRunTime){$i.NextRunTime.ToString('o')}else{$null});",
      "    lastRunTime=$(if($i.LastRunTime -and $i.LastRunTime.Year -gt 2000){$i.LastRunTime.ToString('o')}else{$null});",
      "    lastTaskResult=$i.LastTaskResult",
      "  } | ConvertTo-Json -Compress",
      "} catch {",
      "  [pscustomobject]@{ registered=$false; cimError=$_.Exception.Message } | ConvertTo-Json -Compress",
      "}"
    ].join(' ');
    const infoRes = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 8000
    });
    let info = { registered: false, nextRunTime: null, lastRunTime: null, lastTaskResult: null, cimError: null };
    if (infoRes.status === 0) {
      try {
        info = JSON.parse(String(infoRes.stdout || '').trim()) || info;
      } catch {}
    } else {
      info.cimError = String(infoRes.error?.message || infoRes.stderr || infoRes.stdout || `powershell exit ${infoRes.status}`).trim();
    }
    const cimExtra = info.cimError ? { cimError: info.cimError } : {};

    // Always verify via zero-WMI schtasks /Query /XML so transient CIM/WMI failures (e.g. 0x800700a4) never misreport an active task as missing/policy-blocked.
    const queryRes = spawnSync('schtasks', ['/Query', '/TN', 'AntigravityThemeDaemon', '/XML'], {
      windowsHide: true,
      timeout: 4000
    });
    const queryStdout = decodeWin32CliBuffer(queryRes.stdout);
    const queryStderr = decodeWin32CliBuffer(queryRes.stderr);
    if (queryRes.status !== 0) {
      const queryErrText = String(queryRes.error?.message || queryStderr || queryStdout || '').trim();
      const isSpawnOrTimeoutErr = Boolean(queryRes.error) || queryRes.status === null;
      const isAccessDenied = /access is denied|拒绝访问|アクセスが拒否/i.test(queryErrText);
      const queryExtra = queryErrText ? { queryError: queryErrText.slice(0, 240) } : {};
      if (!info.registered && (isSpawnOrTimeoutErr || isAccessDenied)) {
        return {
          registered: null,
          taskEnabled: null,
          nextRunTime: null,
          lastRunTime: null,
          lastTaskResult: null,
          hasTimedRepetition: null,
          legacyLogonOnlyRepetition: null,
          policyBlockedLikely: isAccessDenied,
          ...cimExtra,
          ...queryExtra,
          warning: isAccessDenied
            ? '查询 AntigravityThemeDaemon 计划任务被拒绝访问（可能以高权限/SYSTEM 注册或受策略限制），无法确认注册状态；请确认 Startup VBS 自启或以相应权限查看计划任务'
            : `查询 AntigravityThemeDaemon 计划任务超时或异常（${queryErrText || 'status=null'}），无法确认注册状态`
        };
      }
      if (!info.registered) {
        return {
          registered: false,
          taskEnabled: false,
          nextRunTime: null,
          lastRunTime: null,
          lastTaskResult: null,
          hasTimedRepetition: false,
          legacyLogonOnlyRepetition: false,
          policyBlockedLikely: true,
          ...cimExtra,
          ...queryExtra,
          warning:
            '未找到 AntigravityThemeDaemon 计划任务（若本机安全策略/组策略拦截了 schtasks.exe，会导致 daemon 未常驻且冷启动 cdpAutoRelaunch 自愈无法自动触发；可改用开机启动目录 Startup VBS 常驻或手动执行 `node install.mjs relaunch`）'
        };
      }
      return {
        registered: true,
        taskEnabled: null,
        nextRunTime: info.nextRunTime ?? null,
        lastRunTime: info.lastRunTime ?? null,
        lastTaskResult: info.lastTaskResult ?? null,
        hasTimedRepetition: null,
        legacyLogonOnlyRepetition: null,
        policyBlockedLikely: !isSpawnOrTimeoutErr || isAccessDenied,
        ...cimExtra,
        ...queryExtra,
        warning: `无法读取 AntigravityThemeDaemon 计划任务 XML（exit ${queryRes.status}；若本机安全策略拦截了 schtasks.exe/reg.exe，daemon 保活与冷启动 cdpAutoRelaunch 自愈可能无法常驻，请确认 Startup VBS 自启或手动执行 relaunch）`
      };
    }

    const { taskEnabled, hasTimedRepetition, legacyLogonOnlyRepetition, triggerCount, enabledTriggerCount, noTriggers } =
      inspectWindowsTaskXmlTriggers(queryStdout);

    const installScriptPath = path.join(targetDir || resolveDefaultTargetDir(), 'install.mjs');
    const warning = !taskEnabled
      ? `计划任务 AntigravityThemeDaemon 当前处于禁用状态，保活不会触发；请启用该任务或执行 node "${installScriptPath}" install 重新注册`
      : noTriggers
      ? `计划任务 AntigravityThemeDaemon 未配置任何触发器，保活不会自动触发；请执行 node "${installScriptPath}" install 重新注册`
      : !hasTimedRepetition
      ? legacyLogonOnlyRepetition
        ? `1 分钟保活只挂在登录触发器上，安装后到下次登录前不会重复；请执行 node "${installScriptPath}" install 重新注册`
        : `计划任务 AntigravityThemeDaemon 缺少启用的定时重复触发器（当前共 ${triggerCount} 个触发器，其中已启用 ${enabledTriggerCount} 个），保活可能不会按分钟自愈；请执行 node "${installScriptPath}" install 重新注册`
      : null;

    return {
      registered: true,
      taskEnabled,
      nextRunTime: info.nextRunTime ?? null,
      lastRunTime: info.lastRunTime ?? null,
      lastTaskResult: info.lastTaskResult ?? null,
      hasTimedRepetition,
      legacyLogonOnlyRepetition,
      noTriggers,
      triggerCount,
      ...(info.registered ? {} : { cimFallbackUsed: true }),
      ...cimExtra,
      warning
    };
  } catch (err) {
    return {
      registered: null,
      error: String(err?.message || err)
    };
  }
}

function parseDarwinLaunchctlPrint(exitCode, stdout) {
  const out = String(stdout || '');
  if (exitCode !== 0) {
    return {
      loaded: false,
      running: false,
      pid: null,
      state: null,
      jobState: null,
      lastExitCode: null,
      needsLwcrUpdate: false,
      spawnFailed: false
    };
  }
  const pidMatch = out.match(/^\s*pid\s*=\s*(\d+)\b/im);
  const pid = pidMatch ? parseInt(pidMatch[1], 10) : null;
  const stateMatch = out.match(/^\s*state\s*=\s*(.+)$/im);
  const state = stateMatch ? stateMatch[1].trim() : null;
  const jobStateMatch = out.match(/^\s*job state\s*=\s*(.+)$/im);
  const jobState = jobStateMatch ? jobStateMatch[1].trim() : null;
  const exitMatch = out.match(/^\s*last exit code\s*=\s*(\d+)\b/im);
  const lastExitCode = exitMatch ? parseInt(exitMatch[1], 10) : null;
  const needsLwcrUpdate = /\bneeds LWCR update\b/i.test(out);
  const activeJobRunning = Boolean(pid && pid > 0 && jobState && /\brunning\b/i.test(jobState));
  const spawnFailed = Boolean(
    (jobState && /spawn failed/i.test(jobState)) ||
    needsLwcrUpdate ||
    (!activeJobRunning && lastExitCode === 78)
  );
  const running = Boolean(pid && pid > 0 && !spawnFailed);
  return {
    loaded: true,
    running,
    pid,
    state,
    jobState,
    lastExitCode,
    needsLwcrUpdate,
    spawnFailed
  };
}

function queryDarwinLaunchAgentState(domainTarget, spawnFn = spawnSync) {
  try {
    const r = spawnFn('launchctl', ['print', domainTarget], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    });
    return parseDarwinLaunchctlPrint(r.status, r.stdout);
  } catch {
    return parseDarwinLaunchctlPrint(1, '');
  }
}

function resolveDarwinLaunchAgentTarget(launchAgentsDir = path.join(os.homedir(), 'Library', 'LaunchAgents')) {
  const existingCustomFontPlist = path.join(launchAgentsDir, 'com.antigravity.customfont.plist');
  const themePlist = path.join(launchAgentsDir, 'com.antigravity.theme.plist');
  const customExists = fs.existsSync(existingCustomFontPlist);
  const activePlist = customExists ? existingCustomFontPlist : themePlist;
  const label = path.basename(activePlist, '.plist');
  const uid = process.getuid ? process.getuid() : 501;
  return {
    launchAgentsDir,
    activePlist,
    exists: customExists || fs.existsSync(themePlist),
    label,
    uid,
    domainTarget: `gui/${uid}/${label}`
  };
}

function sleepDarwinLaunchMs(ms) {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch {}
}

/**
 * Ensure a macOS LaunchAgent is running cleanly. When Homebrew upgrades `node`
 * behind a stable symlink (e.g. `/opt/homebrew/bin/node`), the plist stays
 * unchanged while launchd's cached LWCR cdhash turns stale (`78: EX_CONFIG` /
 * `spawn failed`), which `kickstart -k` alone cannot heal.
 */
function ensureDarwinLaunchAgentRunning({
  uid,
  label,
  plistPath,
  forceRebootstrap = false,
  queryState = queryDarwinLaunchAgentState,
  spawnLaunchctl = (args) => spawnSync('launchctl', args, { stdio: 'ignore' }),
  sleep = sleepDarwinLaunchMs
}) {
  const domainTarget = `gui/${uid}/${label}`;
  const pollUntilSettled = (previousPid = null, maxAttempts = 10) => {
    let latest = queryState(domainTarget);
    for (let i = 0; i < maxAttempts; i++) {
      if (latest.spawnFailed) return latest;
      if (latest.running && (previousPid == null || latest.pid !== previousPid)) {
        return latest;
      }
      sleep(80);
      latest = queryState(domainTarget);
    }
    return latest;
  };

  const runRebootstrap = () => {
    if (queryState(domainTarget).loaded) {
      spawnLaunchctl(['bootout', domainTarget]);
      for (let i = 0; i < 20 && queryState(domainTarget).loaded; i++) {
        sleep(100);
      }
    }
    for (let i = 0; i < 6; i++) {
      if (!queryState(domainTarget).loaded) {
        const bootRes = spawnLaunchctl(['bootstrap', `gui/${uid}`, plistPath]);
        if (bootRes && bootRes.status !== 0 && !queryState(domainTarget).loaded) {
          spawnLaunchctl(['load', '-w', plistPath]);
        }
      }
      if (queryState(domainTarget).loaded) break;
      sleep(120);
    }
    // RunAtLoad=true usually spawns the fresh daemon immediately upon bootstrap;
    // check briefly before issuing an extra `kickstart -k` so we don't needlessly kill it.
    const afterBoot = pollUntilSettled(null, 4);
    if (afterBoot.running) {
      return afterBoot;
    }
    spawnLaunchctl(['kickstart', '-k', domainTarget]);
    return pollUntilSettled(afterBoot.pid);
  };

  const initial = queryState(domainTarget);
  if (forceRebootstrap || !initial.loaded || initial.spawnFailed || !initial.running) {
    const finalState = runRebootstrap();
    return { ...finalState, rebootstrapped: true };
  }

  // Fast path: plist unchanged and service already running; kickstart and verify the new
  // process spawned cleanly rather than hitting LWCR/EX_CONFIG (78) behind a symlink.
  spawnLaunchctl(['kickstart', '-k', domainTarget]);
  const afterKickstart = pollUntilSettled(initial.pid);
  if (afterKickstart.running) {
    return { ...afterKickstart, rebootstrapped: false };
  }

  const finalState = runRebootstrap();
  return { ...finalState, rebootstrapped: true };
}

function inspectDarwinLaunchAgent(targetDir) {
  if (process.platform !== 'darwin') return null;
  const target = resolveDarwinLaunchAgentTarget();
  if (!target.exists) {
    return {
      registered: false,
      running: false,
      label: target.label,
      plistPath: target.activePlist,
      warning: null
    };
  }
  const st = queryDarwinLaunchAgentState(target.domainTarget);
  const installScriptPath = path.join(targetDir || resolveDefaultTargetDir(), 'install.mjs');
  const warning = st.spawnFailed
    ? `LaunchAgent ${target.label} 启动失败（lastExitCode=${st.lastExitCode ?? 'unknown'}${st.needsLwcrUpdate ? ', needs LWCR update' : ''}），可能因 Node 升级变更签名哈希所致；请执行 node "${installScriptPath}" install 重新引导服务`
    : !st.loaded
    ? `LaunchAgent ${target.label} 尚未加载；请执行 node "${installScriptPath}" install`
    : !st.running
    ? `LaunchAgent ${target.label} 已加载但当前未运行（lastExitCode=${st.lastExitCode ?? 'none'}）`
    : null;
  return {
    registered: true,
    label: target.label,
    plistPath: target.activePlist,
    ...st,
    warning
  };
}

function buildFontReport(env) {
  const missingFonts = [];
  if (!env.hasAnthropicSerifFont) {
    missingFonts.push('Anthropic Serif (AnthropicSerif-Regular.ttf, AnthropicSerif-Bold.ttf)');
  }
  if (!env.hasAnthropicMonoFont) {
    missingFonts.push('Anthropic Mono (AnthropicMono-Regular.ttf)');
  }
  if (!env.hasSarasaFont) {
    missingFonts.push(
      process.platform === 'win32'
        ? 'Sarasa Gothic (Windows 推荐拆分版 Windows-Sarasa-Split-SC-TTF-v1.0.43.zip，避免 791MB SuperTTC 卡顿)'
        : 'Sarasa Gothic (Sarasa SC Split TTF ZIP 或 Sarasa-SuperTTC.ttc)'
    );
  }
  const allRequiredFontsInstalled = missingFonts.length === 0;
  const superTtcWarning =
    process.platform === 'win32' && env.hasSarasaSuperTtc
      ? `Detected monolithic 791MB Sarasa-SuperTTC.ttc active on Windows; DirectWrite/Chromium may stall 1.5–10.5s on initial weight instantiation and consume >2GB renderer virtual memory. Recommended: run \`node install.mjs install-fonts --auto-download --retire-super-ttc\` (or manually download Windows-Sarasa-Split-SC-TTF-v1.0.43.zip from ${WINDOWS_SARASA_SPLIT_VIEW_URL}).`
      : null;
  const unregisteredFiles = Array.isArray(env.unregisteredWinFonts) ? env.unregisteredWinFonts : [];
  const unregisteredWarning =
    process.platform === 'win32' && unregisteredFiles.length > 0
      ? `Found ${unregisteredFiles.length} font file(s) copied into ${env.winUserFontsDir} without HKCU\\...\\Fonts registry entries (${unregisteredFiles.slice(0, 5).join(', ')}${unregisteredFiles.length > 5 ? ', ...' : ''}). Chromium local() cannot load unregistered Windows user fonts. Fix immediately with: node install.mjs install-fonts --from "${env.winUserFontsDir}"`
      : null;

  const autoDownloadCommand = !allRequiredFontsInstalled
    ? process.platform === 'win32' && env.hasSarasaSuperTtc
      ? 'node install.mjs install-fonts --auto-download --retire-super-ttc'
      : 'node install.mjs install-fonts --auto-download'
    : null;

  return {
    uiLatinEngine: 'Google Sans Flex (native variable font)',
    allRequiredInstalled: allRequiredFontsInstalled,
    anthropicInstalled: env.hasAnthropicFont,
    anthropicSerifInstalled: env.hasAnthropicSerifFont,
    anthropicMonoInstalled: env.hasAnthropicMonoFont,
    sarasaInstalled: env.hasSarasaFont,
    sarasaSplitScInstalled: env.hasSarasaSplitScTtf,
    superTtcActive: env.hasSarasaSuperTtc,
    orphanSuperTtcPendingReboot: env.orphanSuperTtcPendingReboot,
    superTtcWarning,
    unregisteredFiles,
    unregisteredWarning,
    missing: missingFonts,
    autoDownloadCommand,
    downloadUrl: !allRequiredFontsInstalled ? FEISHU_FONT_MIRROR_URL : null,
    directDownloadUrls: !allRequiredFontsInstalled
      ? {
          feishuCnMirrorPage: FEISHU_FONT_MIRROR_URL,
          feishuCnLandingPage: FEISHU_LANDING_URL,
          anthropicSerifRegular: FONT_DOWNLOAD_CATALOG.anthropicSerifRegular.url,
          anthropicSerifBold: FONT_DOWNLOAD_CATALOG.anthropicSerifBold.url,
          anthropicMonoRegular: FONT_DOWNLOAD_CATALOG.anthropicMonoRegular.url,
          sarasaSplitScZip: FONT_DOWNLOAD_CATALOG.sarasaSplitScZip.url,
          sarasaSplitScView: WINDOWS_SARASA_SPLIT_VIEW_URL,
          sarasaGithubReleases: SARASA_GITHUB_RELEASES_URL,
          googleDriveFolder: GOOGLE_DRIVE_URL
        }
      : null
  };
}

function extractBaseSemverTuple(verStr) {
  const m = String(verStr || '').match(/v?(\d+)\.(\d+)\.(\d+)/i);
  if (!m) return null;
  return [parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10)];
}

function compareSemverTuples(a, b) {
  if (!a || !b) return 0;
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
  }
  return 0;
}

function parseFullSemver(verStr) {
  const cleaned = String(verStr || '')
    .trim()
    .replace(/-(?:en|stable|insiders|disabled)(?:-.*)?$/i, '')
    .replace(/\+[0-9A-Za-z.-]+$/, '');
  const m = cleaned.match(/(?:^|v)(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/i);
  if (!m) return null;
  return {
    major: parseInt(m[1], 10),
    minor: parseInt(m[2], 10),
    patch: parseInt(m[3], 10),
    prerelease: m[4] ? m[4].split('.') : []
  };
}

function compareFullSemver(aStr, bStr) {
  const a = parseFullSemver(aStr);
  const b = parseFullSemver(bStr);
  if (!a || !b) return 0;
  if (a.major !== b.major) return a.major > b.major ? 1 : -1;
  if (a.minor !== b.minor) return a.minor > b.minor ? 1 : -1;
  if (a.patch !== b.patch) return a.patch > b.patch ? 1 : -1;
  const preA = a.prerelease;
  const preB = b.prerelease;
  if (preA.length === 0 && preB.length === 0) return 0;
  if (preA.length === 0) return 1; // 正式版严格大于同主次修预发布版 (6.1.1 > 6.1.1-rc.2)
  if (preB.length === 0) return -1;
  const len = Math.min(preA.length, preB.length);
  for (let i = 0; i < len; i++) {
    const sa = preA[i];
    const sb = preB[i];
    if (sa === sb) continue;
    const numA = /^\d+$/.test(sa);
    const numB = /^\d+$/.test(sb);
    if (numA && numB) {
      const na = parseInt(sa, 10);
      const nb = parseInt(sb, 10);
      if (na !== nb) return na > nb ? 1 : -1;
    } else if (numA !== numB) {
      return numA ? -1 : 1; // SemVer 2.0: numeric identifiers have lower precedence than non-numeric
    } else {
      return sa > sb ? 1 : -1;
    }
  }
  if (preA.length !== preB.length) return preA.length > preB.length ? 1 : -1;
  return 0;
}

function inspectSourceSync(sourceDir, targetDir) {
  if (isSameTargetPath(sourceDir, targetDir)) {
    return { sameDirectory: true, inSync: true, sourceOlder: false, outdatedFiles: [] };
  }
  const srcManifestPath = path.join(sourceDir, 'core', 'manifest.json');
  const dstManifestPath = path.join(targetDir, 'core', 'manifest.json');
  if (!fs.existsSync(srcManifestPath)) return null;
  if (!fs.existsSync(dstManifestPath)) {
    return {
      sourceDir,
      targetDir,
      inSync: false,
      sourceOlder: false,
      reason: 'target_manifest_missing',
      outdatedFiles: ['core/manifest.json']
    };
  }
  try {
    const srcManifest = JSON.parse(fs.readFileSync(srcManifestPath, 'utf8'));
    const dstManifest = JSON.parse(fs.readFileSync(dstManifestPath, 'utf8'));
    const fileNames = new Set([
      ...Object.keys(srcManifest.files || {}),
      ...Object.keys(dstManifest.files || {})
    ]);
    const outdatedFiles = [];
    for (const name of fileNames) {
      const srcFile = path.join(sourceDir, 'core', name);
      const dstFile = path.join(targetDir, 'core', name);
      const srcSha = fs.existsSync(srcFile) ? sha256File(srcFile) : null;
      const dstSha = fs.existsSync(dstFile) ? sha256File(dstFile) : null;
      if (srcSha !== dstSha) {
        outdatedFiles.push(`core/${name}`);
      }
    }
    if (sha256File(srcManifestPath) !== sha256File(dstManifestPath)) {
      outdatedFiles.push('core/manifest.json');
    }
    const srcInstaller = path.join(sourceDir, 'install.mjs');
    const dstInstaller = path.join(targetDir, 'install.mjs');
    if (fs.existsSync(srcInstaller) && fs.existsSync(dstInstaller) && sha256File(srcInstaller) !== sha256File(dstInstaller)) {
      outdatedFiles.push('install.mjs');
    }
    const verCmp = compareFullSemver(srcManifest.version, dstManifest.version);
    const sourceOlder = verCmp < 0;
    return {
      sourceDir,
      targetDir,
      sourceVersion: srcManifest.version || null,
      targetVersion: dstManifest.version || null,
      sourceOlder,
      inSync: outdatedFiles.length === 0,
      outdatedFiles,
      syncHint:
        outdatedFiles.length > 0 && !sourceOlder
          ? `node ${JSON.stringify(path.join(sourceDir, 'install.mjs'))} install`
          : null
    };
  } catch {
    return null;
  }
}

function buildDoctorI18nSection(targetDir, integrity, live, isCustomSandboxTarget = false) {
  let installedDictCount = 0;
  try {
    const i18nPath = path.join(targetDir, 'core', 'i18n.json');
    if (fs.existsSync(i18nPath)) {
      const parsed = JSON.parse(fs.readFileSync(i18nPath, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        installedDictCount = Object.keys(parsed).length;
      }
    }
  } catch {}

  let patchEnabled = true;
  let i18nModuleEnabled = true;
  let installedLocale = installedDictCount > 0 ? 'zh-CN' : 'none';
  try {
    const cfgPath = path.join(targetDir, 'user', 'config.json');
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, ''));
      if (cfg && typeof cfg === 'object') {
        if (cfg.enabled === false) patchEnabled = false;
        if (cfg.modules && cfg.modules.i18n === false) i18nModuleEnabled = false;
        if (typeof cfg.installedLocale === 'string' && cfg.installedLocale.trim()) {
          installedLocale = cfg.installedLocale.trim();
        }
      }
    }
  } catch {}

  const isEnglishEdition = installedDictCount === 0 || installedLocale === 'none';
  const enabledInConfig = Boolean(patchEnabled && i18nModuleEnabled && !isEnglishEdition);
  const windowReachable = Boolean(live && live.reachable);
  const st = live && live.state ? live.state : null;
  const liveDictCount = st && typeof st.dictCount === 'number' ? st.dictCount : 0;
  const uiLang = st && typeof st.uiLang === 'string' ? st.uiLang : null;
  const runtimeInjected = Boolean(st && st.version);
  const observerActive = Boolean(st && st.i18nObserverActive);
  const loadedInWindow = Boolean(windowReachable && runtimeInjected && liveDictCount > 0);

  let status = 'unknown';
  let warning = null;
  let remediation = null;
  const verifyCmd = `node ${formatCliPathArg(path.join(targetDir, 'install.mjs'))} verify`;

  if (isEnglishEdition) {
    status = 'english_edition';
  } else if (!patchEnabled || !i18nModuleEnabled || (runtimeInjected && uiLang === 'en')) {
    status = 'disabled_by_user';
  } else if (isCustomSandboxTarget || !windowReachable) {
    status = 'window_not_running';
  } else if (!runtimeInjected) {
    status = 'daemon_not_injected';
    warning =
      'i18n dictionary is installed and enabled, but the live Antigravity window has no active theme/i18n runtime injection (check background daemon).';
    remediation = verifyCmd;
  } else if (liveDictCount === 0 || !observerActive) {
    status = 'dict_empty_or_observer_stopped';
    warning =
      'Theme runtime is attached, but live i18n dictionary is empty or translation observer is inactive.';
    remediation = verifyCmd;
  } else {
    status = 'active';
  }

  return {
    edition: isEnglishEdition ? 'en-lightweight' : 'zh-CN',
    installed: Boolean(integrity && integrity.ok && installedDictCount > 0),
    installedDictCount,
    enabledInConfig,
    windowReachable,
    loadedInWindow,
    observerActive,
    liveDictCount,
    uiLang,
    hostNativeLocale: (st && st.hostNativeLocale) || 'en',
    i18nPolishEnabled: st && typeof st.i18nPolishEnabled === 'boolean' ? st.i18nPolishEnabled : true,
    customRuleCount: st && typeof st.customI18nRuleCount === 'number' ? st.customI18nRuleCount : 0,
    engineMode: isEnglishEdition
      ? 'none'
      : st && st.catalogOverlayLoaded && st.i18nPolishEnabled !== false
        ? 'chrome-i18n-catalog-polish'
        : st && st.domI18nSuspendedForNative
          ? 'official-native-bridged'
          : 'patch-dom-observer',
    status,
    warning,
    remediation
  };
}

async function runDoctor() {
  const channel = getArg('--channel', 'auto');
  const defaultTarget = resolveGlobalInstallDir();
  const targetDir = path.resolve(getArg('--target-dir', resolveDefaultTargetDir()));
  const isCustomSandboxTarget =
    hasFlag('--target-dir') && !isSameTargetPath(targetDir, defaultTarget) && !hasFlag('--register-service');

  const env = await detectEnvironment(channel);
  const integrity = verifyCoreIntegrity(targetDir);
  const sourceSync = inspectSourceSync(__dirname, targetDir);
  const live = await inspectLiveWindow(env);

  const cdpMissingFlag = !isCustomSandboxTarget && !live.reachable && env.cdpStatus === 'missing_opt_in_flag';
  const remediation = cdpMissingFlag ? `node ${JSON.stringify(path.join(targetDir, 'install.mjs'))} relaunch` : null;

  const fontsReport = buildFontReport(env);
  const launcherMode =
    process.platform === 'darwin'
      ? env.launcherInstalled
        ? 'optional-launcher-app'
        : 'single-icon-m2-relay'
      : process.platform === 'win32'
      ? 'in-place-lnk'
      : 'desktop-entry';

  const keepAliveTask = inspectWindowsKeepAliveTask(targetDir);
  const launchAgent = inspectDarwinLaunchAgent(targetDir);
  const report = {
    ok: Boolean(env.nodeBasicOk && integrity.ok && !cdpMissingFlag && (isCustomSandboxTarget || !launchAgent || !launchAgent.spawnFailed)),
    node: {
      version: env.nodeVer,
      execPath: process.execPath,
      serviceExecPath: resolveStableNodeExecPath(),
      tier: env.tier
    },
    fonts: fontsReport,
    antigravity: {
      channel: env.channel,
      appExists: env.appExists,
      appVersion: env.appVersion,
      cdpStatus: live.reachable ? 'ready' : env.cdpStatus,
      launcherMode,
      launcherInstalled: env.launcherInstalled,
      runningProcesses: env.runningProcesses.map(({ cmd: _cmd, ...rest }) => rest),
      remediation,
      portFile: env.portFile,
      portFileExists: env.portFileExists,
      channels: env.channels
    },
    coreIntegrity: {
      targetDir,
      clean: integrity.ok,
      modifiedFiles: integrity.modified,
      ...(sourceSync && !sourceSync.sameDirectory ? { sourceSync } : {})
    },
    officialPlugins: inspectBundledOfficialPlugins(targetDir, live),
    contextUsageIndicator: inspectHostContextUsageIndicatorState(targetDir),
    i18n: buildDoctorI18nSection(targetDir, integrity, live, isCustomSandboxTarget),
    keepAliveTask,
    launchAgent,
    update: buildDoctorUpdateSection(targetDir, env),
    liveWindow: live
  };

  console.log(JSON.stringify(report, null, 2));
  if (!env.nodeBasicOk) {
    console.error('\n[ERROR] Node.js >= 22.0.0 is required. Current:', env.nodeVer);
    process.exit(1);
  }
}

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const item of fs.readdirSync(src)) {
    const s = path.join(src, item);
    const d = path.join(dest, item);
    const st = fs.statSync(s);
    if (st.isDirectory()) {
      copyDirRecursive(s, d);
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

function isFsLockError(err) {
  const code = err && err.code;
  return code === 'EBUSY' || code === 'EPERM' || code === 'EACCES' || code === 'ENOTEMPTY';
}

function syncDirInPlace(src, dest) {
  try {
    const dstStat = fs.lstatSync(dest);
    if (dstStat.isSymbolicLink() || !dstStat.isDirectory()) {
      fs.unlinkSync(dest);
    }
  } catch {}
  fs.mkdirSync(dest, { recursive: true });

  const srcEntries = fs.readdirSync(src);
  const srcNames = new Set(srcEntries);

  // 1. Overwrite files in place (NTFS-safe even when an active Sidecar holds a directory CWD lock)
  for (const item of srcEntries) {
    const s = path.join(src, item);
    const d = path.join(dest, item);
    const st = fs.statSync(s);
    if (st.isDirectory()) {
      syncDirInPlace(s, d);
    } else {
      let copied = false;
      let lastErr = null;
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          fs.copyFileSync(s, d);
          copied = true;
          break;
        } catch (err) {
          lastErr = err;
          if (!isFsLockError(err) || attempt === 3) break;
          sleepSync(60 * (attempt + 1));
        }
      }
      if (!copied && lastErr) throw lastErr;
    }
  }

  // 2. Prune stale entries absent from src (gracefully skip locked dirs on Windows NTFS)
  for (const existing of fs.readdirSync(dest)) {
    if (srcNames.has(existing)) continue;
    const stalePath = path.join(dest, existing);
    try {
      fs.rmSync(stalePath, { recursive: true, force: true });
    } catch (err) {
      if (!isFsLockError(err)) throw err;
    }
  }
}

function removeDirSafe(dirPath) {
  if (!fs.existsSync(dirPath)) return { removed: false, fullyRemoved: true, lockedPaths: [] };
  try {
    fs.rmSync(dirPath, { recursive: true, force: true });
    return { removed: true, fullyRemoved: true, lockedPaths: [] };
  } catch (err) {
    if (!isFsLockError(err)) throw err;
  }

  // Fallback for Windows NTFS CWD locks (e.g., running Antigravity Sidecar holding sidecars/token_analytics):
  // Delete plugin.json, sidecar.json and all unlocked files bottom-up so host stops loading the plugin immediately,
  // while tolerating locked empty shell directories instead of aborting install/uninstall with EBUSY.
  const lockedPaths = [];
  const walkRemove = (cur) => {
    let entries = [];
    try {
      entries = fs.readdirSync(cur);
    } catch (err) {
      if (isFsLockError(err)) {
        lockedPaths.push(cur);
        return;
      }
      throw err;
    }
    for (const name of entries) {
      const child = path.join(cur, name);
      let st;
      try {
        st = fs.lstatSync(child);
      } catch {
        continue;
      }
      if (st.isDirectory() && !st.isSymbolicLink()) {
        walkRemove(child);
      } else {
        try {
          fs.unlinkSync(child);
        } catch (err) {
          if (isFsLockError(err)) lockedPaths.push(child);
          else throw err;
        }
      }
    }
    try {
      fs.rmdirSync(cur);
    } catch (err) {
      if (isFsLockError(err)) lockedPaths.push(cur);
      else if (err.code !== 'ENOENT') throw err;
    }
  };
  walkRemove(dirPath);
  return { removed: true, fullyRemoved: lockedPaths.length === 0, lockedPaths };
}

function resolveHostPluginsDir() {
  return path.join(os.homedir(), '.gemini', 'config', 'plugins');
}

function resolveHostConfigJsonPath() {
  return path.join(os.homedir(), '.gemini', 'config', 'config.json');
}

function resolveRealPathSafe(filePath) {
  try {
    return fs.realpathSync(filePath);
  } catch {
    return filePath;
  }
}

function hostConfigMarkerPath(targetDir) {
  return targetDir ? path.join(targetDir, '.cache', 'host-config-changes.json') : null;
}

function inspectHostContextUsageIndicatorState(targetDir = null) {
  const hostCfgPath = resolveHostConfigJsonPath();
  const markerFile = hostConfigMarkerPath(targetDir);
  let enabledByPatch = false;
  if (markerFile && fs.existsSync(markerFile)) {
    try {
      const m = JSON.parse(fs.readFileSync(markerFile, 'utf8'));
      enabledByPatch = Boolean(m?.contextUsageIndicatorEnabledByPatch);
    } catch {}
  }
  if (!fs.existsSync(hostCfgPath)) {
    return { path: hostCfgPath, exists: false, value: null, enabledByPatch };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(hostCfgPath, 'utf8').replace(/^\uFEFF/, ''));
    const val = parsed?.userSettings?.contextUsageIndicatorEnabled;
    return {
      path: hostCfgPath,
      exists: true,
      value: typeof val === 'boolean' ? val : null,
      enabledByPatch
    };
  } catch {
    return { path: hostCfgPath, exists: true, value: 'invalid-json', enabledByPatch };
  }
}

/**
 * Antigravity 2.38.0+ defaults `userSettings.contextUsageIndicatorEnabled` to off
 * when unset (`undefined`). For users who have NOT explicitly disabled it (`false`),
 * enable the native bottom-right context & quota ring once by default so the official
 * indicator works out of the box without any custom polling.
 */
function ensureHostContextUsageIndicatorDefault({ deployToHostConfig = true, enabled = true, configPath = null, targetDir = null } = {}) {
  if (!deployToHostConfig) {
    return { action: 'skipped-sandbox', path: null };
  }
  if (enabled === false) {
    return { action: 'skipped-disabled-by-config', path: null };
  }
  const rawHostCfgPath = configPath || resolveHostConfigJsonPath();
  if (!fs.existsSync(rawHostCfgPath)) {
    return { action: 'skipped-missing-host-config', path: rawHostCfgPath };
  }
  // Resolve symlinks so atomic rename updates the real file instead of replacing a dotfiles symlink
  const hostCfgPath = resolveRealPathSafe(rawHostCfgPath);
  let raw;
  let origMode = null;
  try {
    origMode = fs.statSync(hostCfgPath).mode & 0o777;
    raw = fs.readFileSync(hostCfgPath, 'utf8');
  } catch (err) {
    return { action: 'error-read', path: hostCfgPath, error: String(err?.message || err) };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch {
    return { action: 'skipped-invalid-json', path: hostCfgPath };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { action: 'skipped-invalid-json', path: hostCfgPath };
  }
  const currentVal = parsed.userSettings?.contextUsageIndicatorEnabled;
  if (currentVal === true) {
    return { action: 'already-enabled', path: hostCfgPath };
  }
  if (currentVal === false) {
    // Strictly respect explicit user opt-out
    return { action: 'preserved-user-disabled', path: hostCfgPath };
  }
  if (!parsed.userSettings || typeof parsed.userSettings !== 'object' || Array.isArray(parsed.userSettings)) {
    parsed.userSettings = {};
  }
  parsed.userSettings.contextUsageIndicatorEnabled = true;
  const tmpPath = `${hostCfgPath}.tmp-ag-${process.pid}-${Date.now()}`;
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(parsed, null, 2) + '\n', {
      encoding: 'utf8',
      ...(origMode ? { mode: origMode } : {})
    });
    atomicRenameWithWinRetrySync(tmpPath, hostCfgPath);
    if (origMode && process.platform !== 'win32') {
      try {
        fs.chmodSync(hostCfgPath, origMode);
      } catch {}
    }
    const markerFile = hostConfigMarkerPath(targetDir);
    if (markerFile) {
      try {
        fs.mkdirSync(path.dirname(markerFile), { recursive: true });
        fs.writeFileSync(
          markerFile,
          JSON.stringify(
            {
              contextUsageIndicatorEnabledByPatch: true,
              hostConfigPath: hostCfgPath,
              appliedAt: new Date().toISOString()
            },
            null,
            2
          ) + '\n',
          'utf8'
        );
      } catch {}
    }
    return { action: 'enabled-default', path: hostCfgPath };
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    return { action: 'error-write', path: hostCfgPath, error: String(err?.message || err) };
  }
}

function rollbackHostContextUsageIndicatorDefault(targetDir, { configPath = null } = {}) {
  const markerFile = hostConfigMarkerPath(targetDir);
  if (!markerFile || !fs.existsSync(markerFile)) {
    return { action: 'skipped-no-marker' };
  }
  let marker;
  try {
    marker = JSON.parse(fs.readFileSync(markerFile, 'utf8'));
  } catch {
    return { action: 'skipped-invalid-marker' };
  }
  if (!marker?.contextUsageIndicatorEnabledByPatch) {
    return { action: 'skipped-not-owned' };
  }
  const rawHostCfgPath = configPath || marker.hostConfigPath || resolveHostConfigJsonPath();
  if (!fs.existsSync(rawHostCfgPath)) {
    return { action: 'skipped-missing-host-config' };
  }
  const hostCfgPath = resolveRealPathSafe(rawHostCfgPath);
  try {
    const origMode = fs.statSync(hostCfgPath).mode & 0o777;
    const raw = fs.readFileSync(hostCfgPath, 'utf8');
    const parsed = JSON.parse(raw.replace(/^\uFEFF/, ''));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { action: 'skipped-invalid-json' };
    }
    // Only roll back if the key is still `true` (never touch explicit user `false`)
    if (parsed.userSettings?.contextUsageIndicatorEnabled !== true) {
      return { action: 'skipped-user-changed' };
    }
    delete parsed.userSettings.contextUsageIndicatorEnabled;
    const tmpPath = `${hostCfgPath}.tmp-ag-rb-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmpPath, JSON.stringify(parsed, null, 2) + '\n', {
      encoding: 'utf8',
      ...(origMode ? { mode: origMode } : {})
    });
    atomicRenameWithWinRetrySync(tmpPath, hostCfgPath);
    if (origMode && process.platform !== 'win32') {
      try {
        fs.chmodSync(hostCfgPath, origMode);
      } catch {}
    }
    return { action: 'rolled-back-default', path: hostCfgPath };
  } catch (err) {
    return { action: 'error-rollback', error: String(err?.message || err) };
  }
}

function readPluginJsonSafe(pluginDir) {
  try {
    const p = path.join(pluginDir, 'plugin.json');
    if (!fs.existsSync(p)) return null;
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

function isWin32SqliteCapableNodeVersion(verStr) {
  const m = String(verStr || '').trim().match(/^v?(\d+)\.(\d+)\.(\d+)/);
  if (!m) return false;
  const major = Number(m[1]);
  const minor = Number(m[2]);
  return major > 22 || (major === 22 && minor >= 13);
}

function resolveWin32TokenSidecarNodeCommand({
  platform = process.platform,
  envPath = process.env.PATH || process.env.Path || '',
  execPath = process.execPath,
  nodeVersion = process.versions?.node || '',
  existsSync = fs.existsSync,
  probeVersion = null
} = {}) {
  if (platform !== 'win32') return null;

  const normWinPath = (p) => String(p || '').trim().replace(/^"+|"+$/g, '').replace(/\//g, '\\').toLowerCase();
  const execNorm = normWinPath(execPath);
  const execIsExe = /\.exe$/i.test(execNorm) && Boolean(execPath) && existsSync(execPath);
  const execSqliteOk = execIsExe && isWin32SqliteCapableNodeVersion(nodeVersion);

  let firstPathNodeExe = null;
  const dirs = String(envPath || '')
    .split(';')
    .map((d) => d.trim().replace(/^"+|"+$/g, ''))
    .filter(Boolean);
  for (const dir of dirs) {
    const candidate = path.win32.join(dir, 'node.exe');
    let found = false;
    try {
      found = existsSync(candidate);
    } catch {
      found = false;
    }
    if (!found) continue;
    if (!firstPathNodeExe) firstPathNodeExe = candidate;
    let ver = '';
    if (normWinPath(candidate) === execNorm) {
      ver = String(nodeVersion || '');
    } else if (typeof probeVersion === 'function') {
      try {
        ver = String(probeVersion(candidate) || '').trim();
      } catch {
        ver = '';
      }
    } else {
      try {
        ver = String(
          execFileSync(candidate, ['-v'], { encoding: 'utf8', timeout: 2500, windowsHide: true }) || ''
        ).trim();
      } catch {
        ver = '';
      }
    }
    if (isWin32SqliteCapableNodeVersion(ver)) {
      return { command: 'node.exe', strategy: 'path-node-exe', resolvedPath: candidate, version: ver.replace(/^v/i, '') };
    }
    // First node.exe on PATH determines what bare "node.exe" spawns — stop scanning PATH if it's too old.
    break;
  }

  if (execSqliteOk) {
    return { command: execPath, strategy: 'exec-path-fallback', resolvedPath: execPath, version: String(nodeVersion || '') };
  }
  if (firstPathNodeExe) {
    return { command: 'node.exe', strategy: 'path-node-exe-compat', resolvedPath: firstPathNodeExe, version: null };
  }
  if (execIsExe) {
    return { command: execPath, strategy: 'exec-path-compat', resolvedPath: execPath, version: String(nodeVersion || '') };
  }
  return null;
}

function patchWin32TokenSidecarCommand(pluginDestDir, opts = {}) {
  const platform = opts.platform ?? process.platform;
  if (platform !== 'win32') return null;
  const sidecarJsonPath = path.join(pluginDestDir, 'sidecars', 'token_analytics', 'sidecar.json');
  if (!fs.existsSync(sidecarJsonPath)) return null;
  const resolved = resolveWin32TokenSidecarNodeCommand(opts);
  if (!resolved || !resolved.command) return null;
  try {
    const raw = fs.readFileSync(sidecarJsonPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.command === resolved.command) {
      return { patched: false, alreadyMatched: true, ...resolved };
    }
    parsed.command = resolved.command;
    const tmpPath = `${sidecarJsonPath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpPath, JSON.stringify(parsed, null, 2) + '\n', 'utf8');
    atomicRenameWithWinRetrySync(tmpPath, sidecarJsonPath);
    return { patched: true, ...resolved };
  } catch (err) {
    return { patched: false, error: String(err?.message || err) };
  }
}

function syncBundledOfficialPlugins(
  srcBaseDir,
  targetInstallDir,
  { deployToHostConfig = true, enableTokenSidecar = true } = {}
) {
  const srcPluginsRoot = path.join(srcBaseDir, 'plugins');
  const targetPluginsRoot = path.join(targetInstallDir, 'plugins');
  const hostPluginsRoot = resolveHostPluginsDir();
  const deployed = [];
  const removed = [];
  const warnings = [];

  if (!isSameTargetPath(srcBaseDir, targetInstallDir) && fs.existsSync(srcPluginsRoot)) {
    fs.mkdirSync(targetPluginsRoot, { recursive: true });
    for (const pluginName of BUNDLED_OFFICIAL_PLUGINS) {
      const s = path.join(srcPluginsRoot, pluginName);
      const d = path.join(targetPluginsRoot, pluginName);
      if (fs.existsSync(s)) {
        syncDirInPlace(s, d);
      }
    }
  }
  for (const retiredName of RETIRED_OFFICIAL_PLUGINS) {
    const retiredTargetDir = path.join(targetPluginsRoot, retiredName);
    try {
      if (fs.existsSync(retiredTargetDir)) {
        const meta = readPluginJsonSafe(retiredTargetDir);
        if (!meta || meta.name === retiredName) {
          removeDirSafe(retiredTargetDir);
        }
      }
    } catch {}
  }

  const effectiveSourceRoot = fs.existsSync(targetPluginsRoot) ? targetPluginsRoot : srcPluginsRoot;
  if (deployToHostConfig) {
    for (const retiredName of RETIRED_OFFICIAL_PLUGINS) {
      const retiredHostDest = path.join(hostPluginsRoot, retiredName);
      try {
        const st = fs.lstatSync(retiredHostDest);
        if (st.isSymbolicLink()) {
          fs.unlinkSync(retiredHostDest);
          removed.push(retiredName);
        } else if (st.isDirectory()) {
          const meta = readPluginJsonSafe(retiredHostDest);
          if (!meta || meta.name === retiredName) {
            removeDirSafe(retiredHostDest);
            removed.push(retiredName);
          }
        }
      } catch {}
    }
  }
  if (deployToHostConfig && fs.existsSync(effectiveSourceRoot)) {
    fs.mkdirSync(hostPluginsRoot, { recursive: true });
    for (const pluginName of BUNDLED_OFFICIAL_PLUGINS) {
      const s = path.join(effectiveSourceRoot, pluginName);
      const hostDest = path.join(hostPluginsRoot, pluginName);
      if (pluginName === 'chuanban-token-analytics' && enableTokenSidecar === false) {
        const existingMeta = readPluginJsonSafe(hostDest);
        if (fs.existsSync(hostDest) && (!existingMeta || existingMeta.name === pluginName)) {
          const rmRes = removeDirSafe(hostDest);
          removed.push(pluginName);
          if (!rmRes.fullyRemoved && rmRes.lockedPaths.length > 0) {
            warnings.push(
              `Plugin "${pluginName}" deactivated (plugin.json removed), but locked empty directory remained while Sidecar is active: ${rmRes.lockedPaths[0]}`
            );
          }
        }
        continue;
      }
      if (!fs.existsSync(s)) continue;
      syncDirInPlace(s, hostDest);
      const win32SidecarPatch =
        pluginName === 'chuanban-token-analytics' ? patchWin32TokenSidecarCommand(hostDest) : null;
      const meta = readPluginJsonSafe(hostDest);
      deployed.push({
        name: pluginName,
        version: meta?.version || null,
        path: hostDest,
        ...(win32SidecarPatch?.command ? { sidecarCommand: win32SidecarPatch.command, sidecarStrategy: win32SidecarPatch.strategy } : {})
      });
    }
  }

  return {
    deployedToHostConfig: deployToHostConfig,
    hostPluginsDir: deployToHostConfig ? hostPluginsRoot : null,
    deployed,
    removed,
    ...(warnings.length > 0 ? { warnings } : {})
  };
}

function removeBundledOfficialPlugins() {
  const hostPluginsRoot = resolveHostPluginsDir();
  const removed = [];
  for (const pluginName of [...BUNDLED_OFFICIAL_PLUGINS, ...RETIRED_OFFICIAL_PLUGINS]) {
    const hostDest = path.join(hostPluginsRoot, pluginName);
    try {
      const st = fs.lstatSync(hostDest);
      if (st.isSymbolicLink()) {
        fs.unlinkSync(hostDest);
        removed.push(pluginName);
      } else if (st.isDirectory()) {
        const meta = readPluginJsonSafe(hostDest);
        if (!meta || meta.name === pluginName) {
          removeDirSafe(hostDest);
          removed.push(pluginName);
        }
      }
    } catch {}
  }
  return removed;
}

function decodeLogBufferWithWinGbkFallback(buf, slicedFromMidFile = false) {
  if (!buf || buf.length === 0) return '';
  let utf8Fatal = null;
  let gbkDecoder = null;
  try {
    utf8Fatal = new TextDecoder('utf-8', { fatal: true });
  } catch {}
  const decodeLine = (lineBuf, isFirstLine) => {
    let view = lineBuf;
    if (isFirstLine && slicedFromMidFile) {
      let skip = 0;
      while (skip < view.length && (view[skip] & 0xc0) === 0x80) skip += 1;
      if (skip > 0) view = view.subarray(skip);
    }
    if (utf8Fatal) {
      try {
        return utf8Fatal.decode(view);
      } catch {}
    } else {
      const s = view.toString('utf8');
      if (!s.includes('\uFFFD')) return s;
    }
    try {
      if (!gbkDecoder) gbkDecoder = new TextDecoder('gb18030', { fatal: false });
      return gbkDecoder.decode(view);
    } catch {
      return view.toString('utf8');
    }
  };

  const parts = [];
  let start = 0;
  let lineIdx = 0;
  for (let i = 0; i < buf.length; i += 1) {
    if (buf[i] === 0x0a) {
      parts.push(decodeLine(buf.subarray(start, i), lineIdx === 0));
      start = i + 1;
      lineIdx += 1;
    }
  }
  parts.push(decodeLine(buf.subarray(start), lineIdx === 0));
  return parts.join('\n');
}

function readFileTailUtf8(filePath, maxBytes = 8192) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size <= 0) return '';
    const size = Math.min(stat.size, maxBytes);
    const offset = Math.max(0, stat.size - size);
    const fd = fs.openSync(filePath, 'r');
    try {
      const buf = Buffer.alloc(size);
      fs.readSync(fd, buf, 0, size, offset);
      return decodeLogBufferWithWinGbkFallback(buf, offset > 0);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return null;
  }
}

function resolveTokenAnalyticsEntryPath(targetInstallDir = null) {
  const candidates = [
    path.join(resolveHostPluginsDir(), 'chuanban-token-analytics', 'sidecars', 'token_analytics', 'main.mjs'),
    targetInstallDir
      ? path.join(targetInstallDir, 'plugins', 'chuanban-token-analytics', 'sidecars', 'token_analytics', 'main.mjs')
      : null,
    path.join(__dirname, 'plugins', 'chuanban-token-analytics', 'sidecars', 'token_analytics', 'main.mjs')
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return candidates[0];
}

function inspectTokenAnalyticsSidecarHealth(targetInstallDir) {
  const homeDir = os.homedir();
  const nonAsciiHomeDir = /[^\x00-\x7F]/.test(homeDir);
  const logPath = path.join(
    homeDir,
    '.gemini',
    'antigravity',
    'sidecar_data',
    'chuanban-token-analytics',
    'token_analytics',
    'logs',
    'sidecar.log'
  );
  const entryPath = resolveTokenAnalyticsEntryPath(targetInstallDir);
  const cliPath = targetInstallDir ? path.join(targetInstallDir, 'install.mjs') : path.join(__dirname, 'install.mjs');
  const workaroundCommand = `node ${formatCliPathArg(cliPath)} token-analytics`;
  const standaloneCommand = `node ${formatCliPathArg(entryPath)} --standalone --port 0 --open`;

  const tail = readFileTailUtf8(logPath, 8192);
  if (tail === null) {
    return {
      logPath,
      logExists: false,
      lastSessionListening: null,
      nonAsciiHomeDir,
      knownHostBug: null,
      isPatchFailure: false,
      ...(process.platform === 'win32' && nonAsciiHomeDir
        ? {
            advisory:
              'Windows non-ASCII user directory detected. If Antigravity 2.38.0 fails to start Sidecar (exit status 1 / TRON_RUN_AS_NODE), this is an upstream host bug; run workaroundCommand to open Token Analytics in your browser.'
          }
        : {}),
      workaroundCommand,
      standaloneCommand
    };
  }

  const sessions = tail.split(/(?=^=== sidecar "chuanban-token-analytics\/token_analytics" started at )/m).filter(Boolean);
  const lastBlock = (sessions[sessions.length - 1] || tail).trim();
  const lastSessionListening = /\[sidecar\]\s+listening on\s+127\.0\.0\.1:\d+/i.test(lastBlock);
  const cmdTruncMatch =
    !lastSessionListening &&
    /(?:['"]?[A-Z_]*RUN_AS_NODE['"]?|['"]?_?AS_NODE['"]?|is not recognized as an internal or external command|不是内部或外部命令|filename, directory name, or volume label syntax is incorrect|文件名、目录名或卷标语法不正确)/i.exec(
      lastBlock
    );

  if (cmdTruncMatch) {
    const matchedLines = lastBlock
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('=== sidecar '))
      .slice(0, 4);
    return {
      logPath,
      logExists: true,
      lastSessionListening: false,
      nonAsciiHomeDir,
      knownHostBug: 'win32_sidecar_non_ascii_cmd_truncation',
      isPatchFailure: false,
      severity: 'host_regression',
      summary:
        'Antigravity Windows host Sidecar launcher failed before plugin execution (cmd.exe env/command truncation such as TRON_RUN_AS_NODE, commonly triggered by non-ASCII Windows user directories on Antigravity 2.38.0 and affecting built-in Sidecars like swarm_board too). This is NOT a theme patch installation failure.',
      matchedSnippet: matchedLines.join(' | ').slice(0, 260),
      workaroundCommand,
      standaloneCommand
    };
  }

  return {
    logPath,
    logExists: true,
    lastSessionListening,
    nonAsciiHomeDir,
    knownHostBug: null,
    isPatchFailure: false,
    workaroundCommand,
    standaloneCommand
  };
}

function inspectBundledOfficialPlugins(targetInstallDir, live = null) {
  const hostPluginsRoot = resolveHostPluginsDir();
  const items = {};
  for (const pluginName of BUNDLED_OFFICIAL_PLUGINS) {
    const bundledMeta = readPluginJsonSafe(path.join(targetInstallDir, 'plugins', pluginName));
    const hostDir = path.join(hostPluginsRoot, pluginName);
    const hostMeta = readPluginJsonSafe(hostDir);
    items[pluginName] = {
      bundledPresent: Boolean(bundledMeta),
      bundledVersion: bundledMeta?.version || null,
      hostInstalled: Boolean(hostMeta),
      hostVersion: hostMeta?.version || null,
      hostPath: hostMeta ? hostDir : null
    };
  }
  const legacyThemeHostDir = path.join(hostPluginsRoot, 'chuanban-antigravity-themes');
  const legacyThemePluginCleaned = !readPluginJsonSafe(legacyThemeHostDir);
  let themeDelivery;
  if (!live || !live.reachable || !live.state) {
    themeDelivery = {
      architecture: 'two-tier-decoupled',
      legacyThemePluginCleaned,
      status: 'ready_window_offline',
      activeChannel: null,
      note: legacyThemePluginCleaned
        ? '双层主题架构已就绪（船板高级主题走顶栏独立全栈引擎；官方 Preset 下拉菜单仅保留官方基础主题与 /theme 自定义壁纸）。当前未连接活动窗口。'
        : '检测到旧版 chuanban-antigravity-themes 插件目录残留，请运行 node install.mjs install 自动清理以保持官方 Preset 菜单纯净。'
    };
  } else if (live.state.preset === 'native' || live.state.bridgeMode === 'native') {
    themeDelivery = {
      architecture: 'two-tier-decoupled',
      legacyThemePluginCleaned,
      status: 'official_base_theme_active',
      activeChannel: 'official-base-passthrough',
      note: '当前处于「Antigravity 基础主题」模式，全局配色与壁纸由官方内置 Preset 及 /theme 自定义主题原生接管（船板右键菜单、IDE 跳转与配额遥测继续运行）。'
    };
  } else {
    themeDelivery = {
      architecture: 'two-tier-decoupled',
      legacyThemePluginCleaned,
      status: 'advanced_theme_active',
      activeChannel: 'cdp-advanced-engine',
      note: '当前由「船板高级主题」全栈引擎独立接管（排版字体、6 级凹陷空间层次、火漆输入框与宣纸色板）；官方 Preset 下拉菜单已解耦专供官方基础主题与 /theme 自定义壁纸。'
    };
  }
  return {
    hostPluginsDir: hostPluginsRoot,
    plugins: items,
    themeDelivery,
    sidecarDiagnostics: inspectTokenAnalyticsSidecarHealth(targetInstallDir)
  };
}

async function runTokenAnalyticsStandalone() {
  const targetDir = path.resolve(getArg('--target-dir', resolveDefaultTargetDir()));
  const entryPath = resolveTokenAnalyticsEntryPath(targetDir);
  if (!fs.existsSync(entryPath)) {
    console.error(`[ERROR] Token Analytics Sidecar entry not found: ${entryPath}`);
    console.error('Run `node install.mjs install` first to deploy official plugins.');
    process.exit(1);
  }
  const portRaw = getArg('--port', '0');
  const portNum = Number(portRaw);
  const port = Number.isFinite(portNum) && portNum >= 0 && portNum <= 65535 ? Math.floor(portNum) : 0;
  const openBrowser = !hasFlag('--no-open');
  const args = ['--disable-warning=ExperimentalWarning', entryPath, '--standalone', '--port', String(port)];
  if (openBrowser) args.push('--open');

  console.log(`[Token Analytics Standalone] Starting local browser fallback (Ctrl+C to stop)...`);
  const child = spawn(process.execPath, args, {
    stdio: 'inherit',
    windowsHide: false
  });
  const forwardSignal = (sig) => {
    try {
      if (!child.killed) child.kill(sig);
    } catch {}
  };
  process.on('SIGINT', forwardSignal);
  process.on('SIGTERM', forwardSignal);
  await new Promise((resolve) => {
    child.on('exit', (code) => {
      process.off('SIGINT', forwardSignal);
      process.off('SIGTERM', forwardSignal);
      process.exitCode = code ?? 0;
      resolve();
    });
    child.on('error', (err) => {
      process.off('SIGINT', forwardSignal);
      process.off('SIGTERM', forwardSignal);
      console.error('[ERROR] Failed to launch Token Analytics standalone server:', err?.message || err);
      process.exitCode = 1;
      resolve();
    });
  });
}

function sleepSync(ms) {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch {}
}

function parsePidFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) return { pid: 0, startMs: 0, stopRequested: false };
    const raw = fs.readFileSync(filePath, 'utf8').trim();
    if (!raw) return { pid: 0, startMs: 0, stopRequested: false };
    const lines = raw.split(/\r?\n/);
    const pid = parseInt(lines[0], 10) || 0;
    const second = (lines[1] || '').trim();
    if (second === 'STOP') return { pid, startMs: 0, stopRequested: true };
    let startMs = parseInt(second, 10) || 0;
    if (!startMs && pid > 0) {
      try {
        startMs = Math.round(fs.statSync(filePath).mtimeMs);
      } catch {}
    }
    return { pid, startMs, stopRequested: false };
  } catch {
    return { pid: 0, startMs: 0, stopRequested: false };
  }
}

function checkDaemonPidState(pid, recordedStartMs = 0) {
  if (!pid || pid <= 0 || pid === process.pid) return 'not_daemon';
  let kill0Eperm = false;
  try {
    process.kill(pid, 0);
  } catch (err) {
    if (err && err.code === 'EPERM') {
      kill0Eperm = true;
    } else {
      return 'not_daemon';
    }
  }
  if (process.platform === 'win32') {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = spawnSync('tasklist', ['/FI', `PID eq ${Number(pid)}`, '/FO', 'CSV', '/NH'], {
          windowsHide: true,
          encoding: 'utf8',
          timeout: 4000
        });
        if (res.status === 0) {
          const out = String(res.stdout || '').toLowerCase();
          if (!out.includes('node.exe')) return 'not_daemon';
        }
        const psCmd = [
          `$gp = Get-Process -Id ${Number(pid)} -ErrorAction SilentlyContinue`,
          `if (-not $gp) { [Console]::Out.WriteLine('STATE=GONE'); exit 0 }`,
          `if ($gp.ProcessName -ne 'node') { [Console]::Out.WriteLine('STATE=NOT_NODE'); exit 0 }`,
          `$ms = try { ([DateTimeOffset]$gp.StartTime).ToUnixTimeMilliseconds() } catch { 0 }`,
          `[Console]::Out.WriteLine("STARTMS=$ms"); [Console]::Out.Flush()`,
          `$cmd = try { (Get-CimInstance Win32_Process -Filter "ProcessId = ${Number(pid)}" -ErrorAction SilentlyContinue).CommandLine } catch { '' }`,
          `[Console]::Out.WriteLine("CMD=$cmd")`
        ].join('; ');
        const cimRes = spawnSync(
          'powershell',
          ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psCmd],
          {
            windowsHide: true,
            encoding: 'utf8',
            timeout: 6000
          }
        );
        const rawOut = String(cimRes.stdout || '');
        if (rawOut.includes('STATE=GONE') || rawOut.includes('STATE=NOT_NODE')) {
          return 'not_daemon';
        }
        const msMatch = rawOut.match(/STARTMS=(\d+)/);
        const procStartMs = msMatch ? parseInt(msMatch[1], 10) || 0 : 0;
        const cmdMatch = rawOut.match(/CMD=([^\r\n]*)/);
        if (cmdMatch) {
          const cmdLine = cmdMatch[1].trim().toLowerCase();
          if (cmdLine) {
            if (cmdLine.includes('daemon.mjs') || cmdLine.includes('antigravity-font-daemon')) {
              return 'confirmed';
            }
            return 'not_daemon';
          }
        }
        if (procStartMs > 0 && recordedStartMs > 0) {
          return Math.abs(procStartMs - recordedStartMs) <= 5000 ? 'confirmed' : 'not_daemon';
        }
        if (cimRes.status === 0) {
          try {
            process.kill(pid, 0);
            return 'uncertain';
          } catch (e) {
            return e && e.code === 'EPERM' ? 'uncertain' : 'not_daemon';
          }
        }
      } catch {}
    }
    return 'uncertain';
  }
  if (kill0Eperm) return 'not_daemon';
  return 'confirmed';
}

function sendCooperativeStop(pidPath, pid, waitMs = 1200) {
  try {
    fs.writeFileSync(pidPath, `${pid}\nSTOP`, 'utf8');
    const steps = Math.max(1, Math.ceil(waitMs / 50));
    for (let i = 0; i < steps; i++) {
      sleepSync(50);
      if (!fs.existsSync(pidPath)) return true;
      if (pid > 0) {
        try {
          process.kill(pid, 0);
        } catch (err) {
          if (!err || err.code !== 'EPERM') return true;
        }
      }
    }
  } catch {}
  return false;
}

function stopRunningDaemonProcesses() {
  const tmpDir = os.tmpdir();
  const stopped = [];
  try {
    for (const f of fs.readdirSync(tmpDir)) {
      if (f.startsWith('ag-theme-daemon-') && f.endsWith('.pid')) {
        const pidPath = path.join(tmpDir, f);
        const { pid, startMs, stopRequested } = parsePidFile(pidPath);
        if (!stopRequested && pid > 0) {
          const pidState = checkDaemonPidState(pid, startMs);
          if (pidState === 'confirmed') {
            let killed = false;
            try {
              process.kill(pid, 'SIGTERM');
              for (let i = 0; i < 8; i++) {
                sleepSync(50);
                try {
                  process.kill(pid, 0);
                } catch (e) {
                  if (!e || e.code !== 'EPERM') {
                    killed = true;
                    break;
                  }
                }
              }
            } catch {}
            if (!killed) {
              killed = sendCooperativeStop(pidPath, pid, 1500);
            }
            if (killed) stopped.push(pid);
          } else if (pidState === 'uncertain') {
            // 不对无法确认的进程发送 SIGTERM，但发出协作 STOP 信号等待片刻后无条件移除陈旧 .pid，防止重装自锁
            sendCooperativeStop(pidPath, pid, 350);
          }
        }
        try {
          if (fs.existsSync(pidPath)) fs.unlinkSync(pidPath);
        } catch {}
      }
    }
  } catch {}
  return stopped;
}

function resolveStableNodeExecPath(execPath = process.execPath, platform = process.platform, home = os.homedir()) {
  if (platform !== 'darwin' && platform !== 'linux') return execPath;
  let realExec = '';
  try {
    realExec = fs.realpathSync(execPath);
  } catch {
    return execPath;
  }

  const dynamicCellarCandidates = [];
  for (const probePath of [execPath, realExec]) {
    const m = String(probePath || '').match(/^(.*)\/Cellar\/([^/]+)\/[^/]+\/bin\/(node)$/i);
    if (m) {
      const brewPrefix = m[1];
      const formula = m[2];
      const binName = m[3];
      dynamicCellarCandidates.push(path.join(brewPrefix, 'bin', binName));
      dynamicCellarCandidates.push(path.join(brewPrefix, 'opt', formula, 'bin', binName));
    }
  }

  const envExtra = process.env.AG_STABLE_NODE_CANDIDATES
    ? String(process.env.AG_STABLE_NODE_CANDIDATES)
        .split(path.delimiter)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const staticCandidates =
    platform === 'darwin'
      ? [
          '/opt/homebrew/bin/node',
          '/usr/local/bin/node',
          '/opt/homebrew/opt/node/bin/node',
          '/usr/local/opt/node/bin/node',
          '/opt/homebrew/opt/node@22/bin/node',
          '/opt/homebrew/opt/node@24/bin/node',
          path.join(home, 'Library', 'Application Support', 'fnm', 'aliases', 'default', 'bin', 'node'),
          path.join(home, '.local', 'share', 'fnm', 'aliases', 'default', 'bin', 'node')
        ]
      : [
          '/home/linuxbrew/.linuxbrew/bin/node',
          '/home/linuxbrew/.linuxbrew/opt/node/bin/node',
          '/usr/local/bin/node',
          '/usr/bin/node',
          path.join(home, '.local', 'share', 'fnm', 'aliases', 'default', 'bin', 'node')
        ];

  const seen = new Set();
  for (const cand of [...envExtra, ...dynamicCellarCandidates, ...staticCandidates]) {
    if (!cand || seen.has(cand)) continue;
    seen.add(cand);
    try {
      if (fs.existsSync(cand) && fs.realpathSync(cand) === realExec) {
        return cand;
      }
    } catch {}
  }
  return execPath;
}

function registerSystemService(targetDir, wrapperDaemon) {
  const home = os.homedir();
  const serviceNodeExec = resolveStableNodeExecPath();
  if (process.platform === 'darwin') {
    const target = resolveDarwinLaunchAgentTarget();
    fs.mkdirSync(target.launchAgentsDir, { recursive: true });
    const activePlist = target.activePlist;
    const label = target.label;

    const plistContent = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>${label}</string>
    <key>ProgramArguments</key>
    <array>
        <string>${serviceNodeExec}</string>
        <string>--disable-warning=ExperimentalWarning</string>
        <string>${wrapperDaemon}</string>
    </array>
    <key>EnvironmentVariables</key>
    <dict>
        <key>PATH</key>
        <string>/opt/homebrew/bin:/usr/local/bin:/Library/Frameworks/Python.framework/Versions/Current/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    </dict>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
    <key>AbandonProcessGroup</key>
    <true/>
    <key>StandardOutPath</key>
    <string>/tmp/antigravity-font-daemon.log</string>
    <key>StandardErrorPath</key>
    <string>/tmp/antigravity-font-daemon.err</string>
</dict>
</plist>
`;
    const prevPlist = fs.existsSync(activePlist) ? fs.readFileSync(activePlist, 'utf8') : '';
    const plistChanged = prevPlist !== plistContent;
    if (plistChanged) {
      fs.writeFileSync(activePlist, plistContent, 'utf8');
    }

    let finalState = { running: false, pid: null, spawnFailed: false, lastExitCode: null, needsLwcrUpdate: false, rebootstrapped: false };
    try {
      finalState = ensureDarwinLaunchAgentRunning({
        uid: target.uid,
        label,
        plistPath: activePlist,
        forceRebootstrap: plistChanged
      });
    } catch {}
    const runningNow = Boolean(finalState.running);
    const serviceWarning = !runningNow
      ? `LaunchAgent ${label} failed to stay running after registration (${finalState.spawnFailed ? `spawnFailed, lastExitCode=${finalState.lastExitCode ?? 'unknown'}${finalState.needsLwcrUpdate ? ', needs LWCR update' : ''}` : `loaded=${Boolean(finalState.loaded)}, lastExitCode=${finalState.lastExitCode ?? 'none'}`}).`
      : null;
    return {
      platform: 'darwin',
      serviceFile: activePlist,
      label,
      nodeExec: serviceNodeExec,
      runningNow,
      ...(finalState.pid ? { pid: finalState.pid } : {}),
      ...(finalState.rebootstrapped ? { rebootstrapped: true } : {}),
      ...(serviceWarning ? { serviceWarning, spawnFailed: Boolean(finalState.spawnFailed), lastExitCode: finalState.lastExitCode ?? null } : {})
    };
  }

  if (process.platform === 'linux') {
    const systemdDir = path.join(home, '.config', 'systemd', 'user');
    fs.mkdirSync(systemdDir, { recursive: true });
    const serviceFile = path.join(systemdDir, 'antigravity-theme.service');
    const unitContent = `[Unit]
Description=Chuanban Antigravity Theme & Live Metrics Daemon
After=default.target

[Service]
ExecStart="${serviceNodeExec}" --disable-warning=ExperimentalWarning "${wrapperDaemon}"
Restart=always
RestartSec=3
KillMode=process

[Install]
WantedBy=default.target
`;
    fs.writeFileSync(serviceFile, unitContent, 'utf8');
    try {
      execSync(
        'systemctl --user daemon-reload && (systemctl --user enable antigravity-theme.service 2>/dev/null || true) && systemctl --user restart antigravity-theme.service 2>/dev/null || true'
      );
    } catch {}
    return { platform: 'linux', serviceFile, runningNow: true };
  }

  if (process.platform === 'win32') {
    stopRunningDaemonProcesses();
    const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    const startupDir = path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
    const vbsFile = path.join(startupDir, 'AntigravityThemeDaemon.vbs');
    const localVbsFile = path.join(targetDir, 'AntigravityThemeDaemon.vbs');
    // 传入 --keep-alive：PT1M 周期保活探测到健康守护仍在运行时直接静默退出（不强杀清缓存），仅在进程意外退出/被误杀后 60 秒内自动复活
    const cmd = `""${process.execPath}"" --disable-warning=ExperimentalWarning ""${wrapperDaemon}"" --keep-alive`;
    const vbsContent = `\uFEFFSet WshShell = CreateObject("WScript.Shell")\r\nWshShell.Run "${cmd}", 0, False\r\n`;
    try {
      // 使用 UTF-16LE (带 BOM) 写入本地启动跳板 VBS，彻底兼容 Windows 中文用户名路径 (wscript.exe 原生支持 UTF-16LE)
      fs.writeFileSync(localVbsFile, vbsContent, 'utf16le');
    } catch {}

    // 单一权威自启策略：优先使用带当前用户 <UserId> 与 ME 完整性 SDDL 的 XML 注册 Windows 计划任务，
    // 兼顾非提权（Medium Integrity）终端零报错创建、跨完整性覆盖与脱离沙盒 Job Object；成功后清理旧版残留避免多路争抢！
    let autostartMethod = 'none';
    let scheduledTaskStarted = false;
    let taskSettingsUpdated = false;
    let taskEnabled = null;
    let taskHasTimedRepetition = null;
    let taskUpdateError = null;
    let taskUpdateWarning = null;
    const xmlEsc = (s) =>
      String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

    let userAuthor = (process.env.USERDOMAIN ? `${process.env.USERDOMAIN}\\` : '') + (process.env.USERNAME || os.userInfo().username);
    let userSid = '';
    try {
      const whoRes = spawnSync('whoami', ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8', windowsHide: true, timeout: 3000 });
      if (whoRes.status === 0) {
        const m = String(whoRes.stdout || '').trim().match(/^"([^"]+)","(S-1-[^"]+)"/);
        if (m) {
          userAuthor = m[1];
          userSid = m[2];
        }
      }
    } catch {}
    const principalId = userSid || userAuthor;
    const sddl = `D:(A;;FA;;;BA)(A;;FA;;;SY)(A;;FA;;;IU)${userSid ? `(A;;FA;;;${userSid})` : ''}S:(ML;;NW;;;ME)`;
    // LogonTrigger 上的 Repetition 要等登录事件发生后才开始，install/升级在登录之后执行，所以下次登录前不会重复；
    // 改由 TimeTrigger 承载每 1 分钟（PT1M）的轻量重复，不写 Duration 即无限期（守护在线时 --keep-alive 25ms 即刻零开销退出，意外被杀后 <=60s 自动复活）；
    // 首次周期触发在 StartBoundary+1min，install 末尾的 /Run 会立即补跑一次。
    const pad2 = (n) => String(n).padStart(2, '0');
    const nowLocal = new Date();
    const startBoundary = `${nowLocal.getFullYear()}-${pad2(nowLocal.getMonth() + 1)}-${pad2(nowLocal.getDate())}T${pad2(nowLocal.getHours())}:${pad2(nowLocal.getMinutes())}:00`;
    const taskXml = [
      '\uFEFF<?xml version="1.0" encoding="UTF-16"?>',
      '<Task version="1.3" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">',
      '  <RegistrationInfo>',
      `    <Author>${xmlEsc(userAuthor)}</Author>`,
      '    <URI>\\AntigravityThemeDaemon</URI>',
      `    <SecurityDescriptor>${xmlEsc(sddl)}</SecurityDescriptor>`,
      '  </RegistrationInfo>',
      '  <Principals>',
      '    <Principal id="Author">',
      `      <UserId>${xmlEsc(principalId)}</UserId>`,
      '      <LogonType>InteractiveToken</LogonType>',
      '      <RunLevel>LeastPrivilege</RunLevel>',
      '    </Principal>',
      '  </Principals>',
      '  <Settings>',
      '    <MultipleInstancesPolicy>Parallel</MultipleInstancesPolicy>',
      '    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>',
      '    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>',
      '    <StartWhenAvailable>true</StartWhenAvailable>',
      '    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>',
      '    <Enabled>true</Enabled>',
      '    <UseUnifiedSchedulingEngine>true</UseUnifiedSchedulingEngine>',
      '  </Settings>',
      '  <Triggers>',
      '    <LogonTrigger>',
      '      <Enabled>true</Enabled>',
      `      <UserId>${xmlEsc(principalId)}</UserId>`,
      '    </LogonTrigger>',
      '    <TimeTrigger>',
      '      <Repetition>',
      '        <Interval>PT1M</Interval>',
      '        <StopAtDurationEnd>false</StopAtDurationEnd>',
      '      </Repetition>',
      `      <StartBoundary>${startBoundary}</StartBoundary>`,
      '      <Enabled>true</Enabled>',
      '    </TimeTrigger>',
      '    <SessionStateChangeTrigger>',
      '      <Enabled>true</Enabled>',
      '      <StateChange>SessionUnlock</StateChange>',
      `      <UserId>${xmlEsc(principalId)}</UserId>`,
      '    </SessionStateChangeTrigger>',
      '  </Triggers>',
      '  <Actions Context="Author">',
      '    <Exec>',
      '      <Command>wscript.exe</Command>',
      `      <Arguments>//B //NoLogo &quot;${xmlEsc(localVbsFile)}&quot;</Arguments>`,
      '    </Exec>',
      '  </Actions>',
      '</Task>',
      ''
    ].join('\r\n');

    const tmpXmlPath = path.join(os.tmpdir(), `ag-theme-task-${process.pid}.xml`);
    try {
      fs.writeFileSync(tmpXmlPath, taskXml, 'utf16le');
      const createRes = spawnSync('schtasks', ['/Create', '/TN', 'AntigravityThemeDaemon', '/XML', tmpXmlPath, '/F'], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 6000
      });
      if (createRes.status === 0) {
        autostartMethod = 'schtasks';
        taskSettingsUpdated = true;
        taskEnabled = true;
        taskHasTimedRepetition = true;
      } else {
        taskUpdateError =
          String(createRes.stderr || createRes.stdout || '').trim() || `schtasks /Create exited with code ${createRes.status}`;
        // 兼容旧版高完整性创建的无 SDDL 计划任务：若同名任务已存在且指向当前 VBS，直接复用而不降级写 HKCU\Run 制造双路并发
        const queryRes = spawnSync('schtasks', ['/Query', '/TN', 'AntigravityThemeDaemon', '/XML'], {
          encoding: 'utf8',
          windowsHide: true,
          timeout: 4000
        });
        if (
          queryRes.status === 0 &&
          String(queryRes.stdout || '')
            .replace(/\0/g, '')
            .toLowerCase()
            .includes('antigravitythemedaemon.vbs')
        ) {
          autostartMethod = 'schtasks';
          const triggerCheck = inspectWindowsTaskXmlTriggers(queryRes.stdout);
          taskEnabled = triggerCheck.taskEnabled;
          taskHasTimedRepetition = triggerCheck.hasTimedRepetition;
          if (!triggerCheck.taskEnabled || !triggerCheck.hasTimedRepetition) {
            const installScriptPath = path.join(targetDir, 'install.mjs');
            const reason = !triggerCheck.taskEnabled
              ? '现有任务当前处于禁用状态（<Settings><Enabled>false</Enabled>）'
              : '现有任务缺少定时重复触发器（安装后至下次登录前 1 分钟保活不会生效）';
            taskUpdateWarning = `未能覆盖更新计划任务 AntigravityThemeDaemon（可能因旧任务由管理员权限创建），且${reason}。请以管理员身份运行 node "${installScriptPath}" install，或先管理员执行 schtasks /Delete /TN AntigravityThemeDaemon /F 后重装。`;
          }
        }
      }
    } catch (err) {
      taskUpdateError = taskUpdateError || String(err?.message || err);
    } finally {
      try {
        if (fs.existsSync(tmpXmlPath)) fs.unlinkSync(tmpXmlPath);
      } catch {}
    }

    if (autostartMethod === 'schtasks') {
      // 清理旧版多重自启残留
      try {
        if (fs.existsSync(vbsFile)) fs.unlinkSync(vbsFile);
      } catch {}
      try {
        spawnSync(
          'reg',
          ['delete', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'AntigravityThemeDaemon', '/f'],
          { stdio: 'ignore', windowsHide: true }
        );
      } catch {}

      try {
        const runRes = spawnSync('schtasks', ['/Run', '/TN', 'AntigravityThemeDaemon'], {
          stdio: 'ignore',
          windowsHide: true,
          timeout: 5000
        });
        if (runRes.status === 0) {
          const tmpDir = os.tmpdir();
          for (let i = 0; i < 15; i++) {
            sleepSync(100);
            const hasLivePid = fs.readdirSync(tmpDir).some((f) => {
              if (!f.startsWith('ag-theme-daemon-') || !f.endsWith('.pid')) return false;
              const parsed = parsePidFile(path.join(tmpDir, f));
              return !parsed.stopRequested && parsed.pid > 0;
            });
            if (hasLivePid) {
              scheduledTaskStarted = true;
              break;
            }
          }
        }
      } catch {}
    }

    // 仅当组策略等禁用了 schtasks 时，按 HKCU\Run -> Startup 目录顺序单路降级自启
    if (autostartMethod === 'none') {
      try {
        const regRes = spawnSync(
          'reg',
          [
            'add',
            'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
            '/v',
            'AntigravityThemeDaemon',
            '/t',
            'REG_SZ',
            '/d',
            `wscript.exe //B //NoLogo "${localVbsFile}"`,
            '/f'
          ],
          { stdio: 'ignore', windowsHide: true }
        );
        if (regRes.status === 0) {
          autostartMethod = 'registry-run';
          try {
            if (fs.existsSync(vbsFile)) fs.unlinkSync(vbsFile);
          } catch {}
        }
      } catch {}
    }
    if (autostartMethod === 'none') {
      try {
        fs.mkdirSync(startupDir, { recursive: true });
        fs.writeFileSync(vbsFile, vbsContent, 'utf16le');
        autostartMethod = 'startup-vbs';
      } catch {}
    }

    // 若计划任务未能即时拉起后台进程，回退到 detached spawn 直接拉起
    let spawnedPid = null;
    if (!scheduledTaskStarted) {
      try {
        // 固定工作目录为用户主目录，避免后台进程继承调用方终端的 CWD 导致该目录被占用无法删除
        const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', wrapperDaemon], {
          cwd: os.homedir(),
          detached: true,
          stdio: 'ignore',
          windowsHide: true
        });
        child.unref();
        spawnedPid = child.pid || null;
      } catch {}
    }
    return {
      platform: 'win32',
      autostartMethod,
      serviceFile: autostartMethod === 'startup-vbs' ? vbsFile : localVbsFile,
      localVbsFile,
      scheduledTask: autostartMethod === 'schtasks' ? 'AntigravityThemeDaemon' : null,
      taskSettingsUpdated,
      taskEnabled,
      hasTimedRepetition: taskHasTimedRepetition,
      taskUpdateError,
      taskUpdateWarning,
      scheduledTaskStarted,
      spawnedPid,
      runningNow: Boolean(scheduledTaskStarted || spawnedPid)
    };
  }

  return { platform: process.platform, serviceFile: null };
}

async function runInstall() {
  const cliChannel = getArg('--channel', null);
  const channel = cliChannel || 'auto';
  const preset = getArg('--preset', null);
  const darkPreset = getArg('--dark-preset', null);
  const syncUser = hasFlag('--sync-user');
  const defaultTarget = resolveGlobalInstallDir();
  const targetDir = path.resolve(getArg('--target-dir', defaultTarget));
  const isCustomSandboxTarget =
    hasFlag('--target-dir') && !isSameTargetPath(targetDir, defaultTarget) && !hasFlag('--register-service');

  const VALID_LIGHT_PRESETS = new Set([
    'native',
    'morandi',
    'absolutely',
    'meadow',
    'high-contrast',
    'claude-desktop-purewhite',
    'vintage-deep'
  ]);
  const VALID_DARK_PRESETS = new Set(['onyx', 'claude-warm', 'forest-night']);
  if (preset && !VALID_LIGHT_PRESETS.has(preset)) {
    console.error(
      `[ERROR] Invalid --preset "${preset}". Expected one of: native, morandi, absolutely, meadow, claude-desktop-purewhite, vintage-deep.`
    );
    process.exit(1);
  }
  if (darkPreset && !VALID_DARK_PRESETS.has(darkPreset)) {
    console.error(`[ERROR] Invalid --dark-preset "${darkPreset}". Expected one of: onyx, claude-warm, forest-night.`);
    process.exit(1);
  }

  const env = await detectEnvironment(channel);
  if (!env.nodeBasicOk) {
    console.error(`[ERROR] Node.js >= 22.0.0 is required (current: ${env.nodeVer}).`);
    process.exit(1);
  }

  buildManifest(__dirname);

  const srcCore = path.join(__dirname, 'core');
  const srcUser = path.join(__dirname, 'user');
  const targetCore = path.join(targetDir, 'core');
  const targetPrev = path.join(targetDir, 'core.prev');
  const backupsDir = path.join(targetDir, 'backups');
  const targetUser = path.join(targetDir, 'user');

  let backupCreated = null;
  let userBackupCreated = null;
  if (!isSameTargetPath(__dirname, targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });

    // 仅当已安装的 core/ 与当前待安装 core/ 的 manifest SHA-256 不同时才备份，防止重复 install 冲掉上一版快照
    const srcManifestPath = path.join(srcCore, 'manifest.json');
    const targetManifestPath = path.join(targetCore, 'manifest.json');
    const shouldBackup =
      fs.existsSync(targetCore) &&
      (!fs.existsSync(targetManifestPath) || sha256File(srcManifestPath) !== sha256File(targetManifestPath));

    if (shouldBackup) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const stampedBackupDir = path.join(backupsDir, stamp);
      fs.mkdirSync(backupsDir, { recursive: true });
      copyDirRecursive(targetCore, stampedBackupDir);
      fs.rmSync(targetPrev, { recursive: true, force: true });
      copyDirRecursive(targetCore, targetPrev);
      backupCreated = stampedBackupDir;
    } else if (fs.existsSync(targetCore) && !fs.existsSync(targetPrev)) {
      copyDirRecursive(targetCore, targetPrev);
      backupCreated = targetPrev;
    }

    fs.rmSync(targetCore, { recursive: true, force: true });
    copyDirRecursive(srcCore, targetCore);

    // user/ 层默认永不覆盖已有文件；仅在显式传入 --sync-user 时先备份旧 user/ 再按标准 4 模板白名单同步
    const USER_TEMPLATE_FILES = ['config.json', 'custom.css', 'i18n.override.json', 'custom.js'];
    if (syncUser && fs.existsSync(targetUser)) {
      const userStamp = new Date().toISOString().replace(/[:.]/g, '-') + '-user';
      const stampedUserBackupDir = path.join(backupsDir, userStamp);
      fs.mkdirSync(backupsDir, { recursive: true });
      copyDirRecursive(targetUser, stampedUserBackupDir);
      userBackupCreated = stampedUserBackupDir;
    }
    fs.mkdirSync(targetUser, { recursive: true });
    for (const item of USER_TEMPLATE_FILES) {
      const s = path.join(srcUser, item);
      const d = path.join(targetUser, item);
      if (fs.existsSync(s) && (!fs.existsSync(d) || syncUser)) {
        fs.copyFileSync(s, d);
      }
    }

    for (const docFile of ['install.mjs', 'SKILL.md', 'README.md', 'CHANGELOG.md']) {
      const s = path.join(__dirname, docFile);
      const d = path.join(targetDir, docFile);
      if (fs.existsSync(s)) fs.copyFileSync(s, d);
    }
  }

  // M1: 非沙盒默认安装或热升级时，若用户已在全局 skills 目录注册同名 Skill，则自动同步最新 SKILL.md，避免热升级后全局契约版本滞留
  if (!isCustomSandboxTarget) {
    const srcSkillFile = path.join(__dirname, 'SKILL.md');
    if (fs.existsSync(srcSkillFile)) {
      const pkgSkillName = readInstalledCoreManifest(__dirname)?.name || 'chuanban-antigravity-theme-patch';
      for (const globalSkillPath of [
        path.join(os.homedir(), '.gemini', 'config', 'skills', pkgSkillName, 'SKILL.md'),
        path.join(os.homedir(), '.agents', 'skills', pkgSkillName, 'SKILL.md')
      ]) {
        try {
          if (fs.existsSync(globalSkillPath) && !isSameTargetPath(path.dirname(globalSkillPath), __dirname)) {
            fs.copyFileSync(srcSkillFile, globalSkillPath);
          }
        } catch {}
      }
    }
  }

  // 安全迁移清理 v6.3.2 内置配额卡之前在 user/custom.{js,css} 中遗留的本补丁试验块（仅匹配精确标记，先备份再剥离，100% 保留用户自写代码与其他外部脚本）
  const legacyQuotaUserCleanup = migrateLegacyChuanbanQuotaUserBlocks(targetUser, backupsDir);

  // 更新 user/config.json（仅在显式传入 CLI 参数或首次初始化时更新对应字段，保留用户自定义；兼容 Windows 记事本 UTF-8 BOM）
  const userConfigPath = path.join(targetUser, 'config.json');
  let currentCfg = {};
  let canWriteUserCfg = true;
  if (fs.existsSync(userConfigPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(userConfigPath, 'utf8').replace(/^\uFEFF/, ''));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        currentCfg = parsed;
      } else {
        canWriteUserCfg = false;
      }
    } catch {
      canWriteUserCfg = false;
      console.warn('[Install] Warning: existing user/config.json is invalid JSON; leaving it untouched to prevent data loss.');
    }
  }
  if (typeof currentCfg.enabled !== 'boolean') currentCfg.enabled = true;
  if (cliChannel) {
    currentCfg.channel = cliChannel;
  } else if (!currentCfg.channel) {
    currentCfg.channel = 'auto';
  }
  if (preset) {
    currentCfg.preset = preset === 'high-contrast' ? 'morandi' : preset;
  } else if (!currentCfg.preset || currentCfg.preset === 'high-contrast') {
    currentCfg.preset = 'morandi';
  }
  if (darkPreset) {
    currentCfg.darkPreset = darkPreset;
  } else if (!currentCfg.darkPreset) {
    currentCfg.darkPreset = 'onyx';
  }
  currentCfg.installedLocale = 'zh-CN';
  if ('fontMode' in currentCfg) {
    delete currentCfg.fontMode;
  }
  if (!currentCfg.modules || typeof currentCfg.modules !== 'object' || Array.isArray(currentCfg.modules)) {
    currentCfg.modules = {};
  }
  for (const modKey of [
    'i18n',
    'metrics',
    'tokenAnalytics',
    'perfShield',
    'cjkTildeFix',
    'composerWaxSeal',
    'contextMenu',
    'updateCheck',
    'deadlockHealer',
    'coldBootHealer',
    'zoomShortcuts',
    'cdpAutoRelaunch',
    'customCss',
    'customJs'
  ]) {
    if (typeof currentCfg.modules[modKey] !== 'boolean') {
      currentCfg.modules[modKey] = true;
    }
  }
  // 自动清理早期版本遗留在 user/config.json 中的出厂默认 selectors，确保后续升级由 core/runtime.js 统一托管
  if (currentCfg.selectors && typeof currentCfg.selectors === 'object') {
    if (currentCfg.selectors.inputBoxId === 'antigravity.agentSidePanelInputBox') {
      delete currentCfg.selectors;
    } else if (
      typeof currentCfg.selectors.excludeI18n === 'string' &&
      (!currentCfg.selectors.excludeI18n.includes('.monaco-editor') ||
        (currentCfg.selectors.excludeI18n.startsWith('code, pre, kbd, samp') &&
          !currentCfg.selectors.excludeI18n.includes('[data-markdown-root]')))
    ) {
      delete currentCfg.selectors.excludeI18n;
      if (Object.keys(currentCfg.selectors).length === 0) {
        delete currentCfg.selectors;
      }
    }
  }
  const cliAppExe = String(getArg('--app-exe', '') || '').trim();
  if (cliAppExe && process.platform === 'win32') {
    const inferredCh = /insiders/i.test(path.win32.basename(cliAppExe)) ? 'insiders' : 'stable';
    const validatedAppExe = validateWin32HostExe(cliAppExe, inferredCh);
    if (validatedAppExe) {
      if (!currentCfg.win32HostExe || typeof currentCfg.win32HostExe !== 'object' || Array.isArray(currentCfg.win32HostExe)) {
        currentCfg.win32HostExe = {};
      }
      currentCfg.win32HostExe[inferredCh] = validatedAppExe.exePath;
      writeWin32HostExeCacheEntry(targetDir, inferredCh, validatedAppExe.exePath, 'cli-arg');
    } else {
      console.warn(`[Install] Warning: --app-exe "${cliAppExe}" did not pass Antigravity executable validation; ignoring.`);
    }
  }
  if (canWriteUserCfg) {
    const tmpCfgPath = `${userConfigPath}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    fs.writeFileSync(tmpCfgPath, JSON.stringify(currentCfg, null, 2) + '\n', 'utf8');
    atomicRenameWithWinRetrySync(tmpCfgPath, userConfigPath);
  }

  const officialPluginsStatus = syncBundledOfficialPlugins(__dirname, targetDir, {
    deployToHostConfig: !isCustomSandboxTarget,
    enableTokenSidecar: currentCfg.modules?.tokenAnalytics !== false
  });
  const contextUsageIndicatorStatus = ensureHostContextUsageIndicatorDefault({
    deployToHostConfig: !isCustomSandboxTarget,
    enabled: currentCfg.modules?.autoEnableContextUsageIndicator !== false,
    targetDir
  });

  const realDaemon = path.join(targetCore, 'daemon.mjs');
  let argvStatus = { skipped: true, reason: 'custom-target-dir' };
  let launcherStatus = { skipped: true, reason: 'custom-target-dir' };
  let serviceInfo = { skipped: true, reason: 'custom-target-dir' };

  if (!isCustomSandboxTarget) {
    // 自动检查并修补 ~/.antigravity/argv.json (兼容 1.x) 与 M1 跨平台单图标参数/可选启动器 (2.33.0+)
    argvStatus = ensureArgvRemoteDebugging(currentCfg.channel);
    launcherStatus = ensureCdpLaunchers(currentCfg.channel, { withLauncher: hasFlag('--with-launcher') });

    // 创建兼容包装脚本 ~/.gemini/antigravity/scripts/antigravity-font-daemon.mjs（使用 pathToFileURL 兼容 Windows C:\ 路径）
    const scriptsDir = path.join(os.homedir(), '.gemini', 'antigravity', 'scripts');
    fs.mkdirSync(scriptsDir, { recursive: true });
    const wrapperDaemon = path.join(scriptsDir, 'antigravity-font-daemon.mjs');
    const realDaemonUrl = pathToFileURL(realDaemon).href;
    fs.writeFileSync(
      wrapperDaemon,
      `#!/usr/bin/env node\n// Auto-generated wrapper -> ${realDaemon}\nawait import(${JSON.stringify(realDaemonUrl)});\n`,
      { encoding: 'utf8', mode: 0o755 }
    );

    // 注册/更新跨平台自启服务（热升级阶段 A 传入 --skip-service-restart 时先执行 --once 实机验活，验收通过后再由外层统一重启服务）
    if (hasFlag('--skip-service-restart')) {
      serviceInfo = { skipped: true, reason: 'skip-service-restart' };
    } else {
      serviceInfo = registerSystemService(targetDir, wrapperDaemon);
    }

    // 立即执行一次 --once 同步注入
    spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', realDaemon, '--once'], {
      stdio: 'inherit'
    });
  }

  let postEnv = isCustomSandboxTarget ? env : await detectEnvironment(currentCfg.channel);
  let live = isCustomSandboxTarget ? { skipped: true, reason: 'custom-target-dir' } : await inspectLiveWindow(postEnv);
  let autoRelaunchStatus = null;
  let needsCdpRelaunch =
    !isCustomSandboxTarget && !live.reachable && postEnv.cdpStatus === 'missing_opt_in_flag';

  if (
    needsCdpRelaunch &&
    !hasFlag('--skip-service-restart') &&
    !hasFlag('--no-auto-relaunch') &&
    currentCfg.enabled !== false &&
    currentCfg.modules?.cdpAutoRelaunch !== false
  ) {
    const sessionCtx = detectAntigravityHostSessionContext();
    const activeWals = hasRecentActiveConversationWal(currentCfg.channel, 15);
    if (sessionCtx.isAgentToolCall) {
      autoRelaunchStatus = {
        performed: false,
        deferred: true,
        reason: 'running_inside_antigravity_agent_turn'
      };
    } else if (activeWals.length > 0) {
      autoRelaunchStatus = {
        performed: false,
        deferred: true,
        reason: 'active_conversation_wal_detected',
        activeWals
      };
    } else if (sessionCtx.isDescendantOfHost) {
      try {
        const relaunchScript = path.join(targetDir, 'install.mjs');
        const relaunchSpawnArgs = [
          '--disable-warning=ExperimentalWarning',
          relaunchScript,
          'relaunch',
          '--channel',
          currentCfg.channel || 'auto',
          '--target-dir',
          targetDir,
          '--delay-ms',
          '1200'
        ];
        if (cliAppExe) {
          relaunchSpawnArgs.push('--app-exe', cliAppExe);
        }
        const child = spawn(
          process.execPath,
          relaunchSpawnArgs,
          {
            cwd: os.homedir(),
            detached: true,
            stdio: 'ignore',
            windowsHide: true
          }
        );
        child.unref();
        autoRelaunchStatus = {
          performed: 'scheduled-detached',
          delayMs: 1200,
          pid: child.pid || null,
          reason: 'integrated_terminal_handoff'
        };
        needsCdpRelaunch = false;
      } catch (err) {
        autoRelaunchStatus = {
          performed: false,
          error: String(err?.message || err)
        };
      }
    } else {
      const relRes = await executeClientRelaunchCore({
        channel: currentCfg.channel,
        targetDir,
        force: false,
        appExe: cliAppExe,
        reason: 'install-auto-takeover'
      });
      autoRelaunchStatus = {
        performed: Boolean(relRes.ok),
        stoppedPids: relRes.stoppedPids || [],
        proxySource: relRes.proxySource || 'none',
        reason: relRes.ok ? 'external_terminal_auto_takeover' : relRes.reason || 'relaunch_incomplete'
      };
      postEnv = await detectEnvironment(currentCfg.channel);
      live = relRes.live?.reachable ? relRes.live : await inspectLiveWindow(postEnv);
      needsCdpRelaunch = !live.reachable && postEnv.cdpStatus === 'missing_opt_in_flag';
    }
  }

  const fontsReport = buildFontReport(postEnv);
  const keepAliveUpgradeWarning =
    !isCustomSandboxTarget && serviceInfo && typeof serviceInfo === 'object' ? serviceInfo.taskUpdateWarning || null : null;
  const warnings = keepAliveUpgradeWarning ? [keepAliveUpgradeWarning] : [];
  if (!isCustomSandboxTarget && serviceInfo && typeof serviceInfo === 'object' && serviceInfo.serviceWarning) {
    warnings.push(serviceInfo.serviceWarning);
  }
  if (!fontsReport.allRequiredInstalled) {
    warnings.push(
      `Missing required fonts (${fontsReport.missing.join('; ')}). Run: node ${JSON.stringify(path.join(targetDir, 'install.mjs'))} install-fonts --auto-download`
    );
  }
  if (fontsReport.unregisteredWarning) {
    warnings.push(fontsReport.unregisteredWarning);
  }
  const installOk = !keepAliveUpgradeWarning;
  console.log(
    '\n[Install Complete]',
    JSON.stringify(
      {
        ok: installOk,
        targetDir,
        backupCreated,
        userSynced: syncUser,
        userBackupCreated,
        legacyQuotaUserCleanup,
        argvStatus,
        launcherStatus,
        officialPluginsStatus,
        contextUsageIndicatorStatus,
        serviceInfo,
        autoRelaunch: autoRelaunchStatus,
        fonts: fontsReport,
        warnings,
        config: currentCfg,
        cdpStatus: isCustomSandboxTarget ? 'sandbox' : live.reachable ? 'ready' : postEnv.cdpStatus,
        relaunchHint: needsCdpRelaunch
          ? `Antigravity (${postEnv.appVersion || '2.33.0+'}) is currently running without --remote-debugging-port. When idle, run: node ${JSON.stringify(path.join(targetDir, 'install.mjs'))} relaunch`
          : null,
        liveWindow: live
      },
      null,
      2
    )
  );
  if (keepAliveUpgradeWarning) {
    console.warn(`\n[WARN] ${keepAliveUpgradeWarning}`);
    process.exitCode = 1;
  }
  if (!fontsReport.allRequiredInstalled) {
    console.warn(
      `\n[WARN] Missing fonts detected: ${fontsReport.missing.join(' | ')}\n       Auto-download & install: node ${JSON.stringify(path.join(targetDir, 'install.mjs'))} install-fonts --auto-download`
    );
  }
}

function stripLegacyMarkedBlocks(content, startMarker, endMarker) {
  let out = String(content || '');
  let removedCount = 0;
  let searchFrom = 0;
  while (true) {
    const startIdx = out.indexOf(startMarker, searchFrom);
    if (startIdx === -1) break;
    const endIdx = out.indexOf(endMarker, startIdx + startMarker.length);
    if (endIdx === -1) break;
    let cutStart = startIdx;
    while (cutStart > 0 && (out[cutStart - 1] === ' ' || out[cutStart - 1] === '\t')) cutStart -= 1;
    let cutEnd = endIdx + endMarker.length;
    while (cutEnd < out.length && (out[cutEnd] === '\r' || out[cutEnd] === '\n')) cutEnd += 1;
    out = out.slice(0, cutStart) + out.slice(cutEnd);
    removedCount += 1;
    searchFrom = cutStart;
  }
  if (removedCount > 0) {
    out = out.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
  }
  return { content: out, removedCount };
}

function migrateLegacyChuanbanQuotaUserBlocks(targetUserDir, backupsDir) {
  const result = { cleaned: false, backupDir: null, files: [] };
  if (!targetUserDir || !fs.existsSync(targetUserDir)) return result;

  const specs = [
    {
      filename: 'custom.js',
      markers: [
        ['/* __CHUANBAN_GHANG_MANUAL_QUOTA_START__ */', '/* __CHUANBAN_GHANG_MANUAL_QUOTA_END__ */'],
        ['/* __AG_PLUGIN_QUOTA_BAR_START__ */', '/* __AG_PLUGIN_QUOTA_BAR_END__ */']
      ]
    },
    {
      filename: 'custom.css',
      markers: [
        ['/* __CHUANBAN_GHANG_MANUAL_QUOTA_CSS_START__ */', '/* __CHUANBAN_GHANG_MANUAL_QUOTA_CSS_END__ */'],
        ['/* __CHUANBAN_PRISM_TACTILE_OVERRIDE_START__ */', '/* __CHUANBAN_PRISM_TACTILE_OVERRIDE_END__ */'],
        ['/* __AG_PLUGIN_QUOTA_BAR_START__ */', '/* __AG_PLUGIN_QUOTA_BAR_END__ */']
      ]
    }
  ];

  const pending = [];
  for (const spec of specs) {
    const filePath = path.join(targetUserDir, spec.filename);
    if (!fs.existsSync(filePath)) continue;
    let orig = '';
    try {
      orig = fs.readFileSync(filePath, 'utf8');
    } catch {
      continue;
    }
    let next = orig;
    let totalRemoved = 0;
    for (const [startMarker, endMarker] of spec.markers) {
      const stripped = stripLegacyMarkedBlocks(next, startMarker, endMarker);
      next = stripped.content;
      totalRemoved += stripped.removedCount;
    }
    if (totalRemoved > 0 && next !== orig) {
      pending.push({ filename: spec.filename, filePath, orig, next, removedBlocks: totalRemoved });
    }
  }

  if (pending.length === 0) return result;

  let backupDir = null;
  if (backupsDir) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-') + '-legacy-quota-user';
    backupDir = path.join(backupsDir, stamp);
    fs.mkdirSync(backupDir, { recursive: true });
  }

  for (const item of pending) {
    if (backupDir) {
      fs.writeFileSync(path.join(backupDir, item.filename), item.orig, 'utf8');
    }
    const tmpPath = `${item.filePath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpPath, item.next, 'utf8');
    fs.renameSync(tmpPath, item.filePath);
    result.files.push({
      file: item.filename,
      removedBlocks: item.removedBlocks,
      bytesBefore: Buffer.byteLength(item.orig, 'utf8'),
      bytesAfter: Buffer.byteLength(item.next, 'utf8')
    });
  }

  result.cleaned = true;
  result.backupDir = backupDir;
  return result;
}

function hasRecentActiveConversationWal(channel = 'auto', windowSec = 15) {
  const home = os.homedir();
  const dirs = [];
  if (channel !== 'insiders') dirs.push(path.join(home, '.gemini', 'antigravity', 'conversations'));
  if (channel !== 'stable') dirs.push(path.join(home, '.gemini', 'antigravity-insiders', 'conversations'));
  const now = Date.now();
  const windowMs = windowSec * 1000;
  const activeFiles = [];
  for (const dir of dirs) {
    try {
      if (!fs.existsSync(dir)) continue;
      for (const name of fs.readdirSync(dir)) {
        if (!name.endsWith('.db-wal')) continue;
        const full = path.join(dir, name);
        const st = fs.statSync(full, { throwIfNoEntry: false });
        if (st && st.size > 4096 && now - st.mtimeMs < windowMs) {
          activeFiles.push({ file: name, ageMs: Math.round(now - st.mtimeMs), bytes: st.size });
        }
      }
    } catch {}
  }
  return activeFiles;
}

function isPidRunning(pid) {
  if (!pid || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return Boolean(err && err.code === 'EPERM');
  }
}

function tokenizeRelaunchCmdLine(cmdLine, platform = process.platform) {
  const src = String(cmdLine || '');
  const tokens = [];
  if (platform === 'win32') {
    // 遵循 Windows CommandLineToArgvW 的 2n / 2n+1 反斜杠 + 双引号规则
    let cur = '';
    let inQuotes = false;
    let hasToken = false;
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (ch === '\\') {
        let bsCount = 1;
        while (i + bsCount < src.length && src[i + bsCount] === '\\') bsCount++;
        if (i + bsCount < src.length && src[i + bsCount] === '"') {
          cur += '\\'.repeat(Math.floor(bsCount / 2));
          hasToken = true;
          if (bsCount % 2 === 1) {
            cur += '"';
          } else {
            inQuotes = !inQuotes;
          }
          i += bsCount;
          continue;
        }
        cur += '\\'.repeat(bsCount);
        hasToken = true;
        i += bsCount - 1;
        continue;
      }
      if (ch === '"') {
        hasToken = true;
        if (inQuotes && i + 1 < src.length && src[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
        continue;
      }
      if (!inQuotes && /\s/.test(ch)) {
        if (hasToken || cur.length > 0) {
          tokens.push(cur);
          cur = '';
          hasToken = false;
        }
        continue;
      }
      cur += ch;
      hasToken = true;
    }
    if (hasToken || cur.length > 0) tokens.push(cur);
    return tokens;
  }

  // POSIX ps -axo command= 输出无外层 shell 引号，禁用单引号配对以免路径中的撇号（如 John's Repo）吞没后续参数
  let cur = '';
  let inDoubleQuote = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inDoubleQuote) {
      if (ch === '\\' && i + 1 < src.length && src[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inDoubleQuote = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inDoubleQuote = true;
    } else if (/\s/.test(ch)) {
      if (cur.length > 0) {
        tokens.push(cur);
        cur = '';
      }
    } else {
      cur += ch;
    }
  }
  if (cur.length > 0) tokens.push(cur);
  return tokens;
}

function stripLeadingExecutableFromCmdLine(cmdLine, exePath = '', platform = process.platform) {
  const src = String(cmdLine || '').trimStart();
  if (!src) return '';
  const exe = String(exePath || '').trim();
  if (exe) {
    const cmpSrc = platform === 'win32' ? src.toLowerCase() : src;
    const cmpExe = platform === 'win32' ? exe.toLowerCase() : exe;
    const quotedExe = `"${cmpExe}"`;
    if (cmpSrc.startsWith(quotedExe)) {
      const rest = src.slice(quotedExe.length);
      if (!rest || /^\s/.test(rest)) return rest.trimStart();
    }
    if (cmpSrc.startsWith(cmpExe)) {
      const rest = src.slice(cmpExe.length);
      if (!rest || /^\s/.test(rest)) return rest.trimStart();
    }
  }
  if (platform === 'darwin') {
    const macAppMatch = src.match(
      /^(?:"[^"]+"|\S.*?\/Antigravity(?:\s-\sInsiders)?\.app\/Contents\/MacOS\/Antigravity(?:\s-\sInsiders)?)(?=\s|$)/
    );
    if (macAppMatch) return src.slice(macAppMatch[0].length).trimStart();
  } else if (platform === 'win32') {
    const winExeMatch = src.match(/^(?:"[^"]+"|[a-zA-Z]:\\[^\r\n]*?\.exe)(?=\s|$)/i);
    if (winExeMatch) return src.slice(winExeMatch[0].length).trimStart();
  }
  if (src.startsWith('"')) {
    const endQuote = src.indexOf('"', 1);
    if (endQuote > 0) return src.slice(endQuote + 1).trimStart();
  }
  const firstWs = src.search(/\s/);
  return firstWs < 0 ? '' : src.slice(firstWs + 1).trimStart();
}

function readLinuxProcCmdlineArgs(pid, platform = process.platform) {
  if (platform !== 'linux' || !Number.isInteger(pid) || pid <= 0) return null;
  try {
    const raw = fs.readFileSync(`/proc/${pid}/cmdline`);
    if (!raw || raw.length === 0) return null;
    const parts = raw.toString('utf8').split('\0');
    if (parts.length > 0 && parts[parts.length - 1] === '') parts.pop();
    return parts.length > 1 ? parts.slice(1) : [];
  } catch {
    return null;
  }
}

function normalizeProxyUrl(address, defaultScheme = 'http') {
  const raw = String(address || '').trim();
  if (!raw) return '';
  // Chromium --proxy-server 允许逗号分隔回退链（如 http://127.0.0.1:7890,direct://），提取首个真实代理节点
  const firstHop = raw
    .split(',')
    .map((s) => s.trim())
    .find((s) => s && !/^direct:\/\//i.test(s));
  if (!firstHop) return '';
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(firstHop)) return firstHop;
  return `${defaultScheme}://${firstHop}`;
}

function parseProxyServerSpec(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  if (!text.includes('=')) {
    const url = normalizeProxyUrl(text, 'http');
    return url ? { httpProxy: url, httpsProxy: url } : null;
  }
  const map = Object.create(null);
  for (const entry of text.split(';')) {
    const eq = entry.indexOf('=');
    if (eq <= 0) continue;
    const scheme = entry.slice(0, eq).trim().toLowerCase();
    const val = entry.slice(eq + 1).trim();
    if (scheme && val) map[scheme] = val;
  }
  let httpProxy = map.http ? normalizeProxyUrl(map.http, 'http') : '';
  let httpsProxy = map.https ? normalizeProxyUrl(map.https, 'http') : '';
  if (map.socks) {
    // WinINet 注册表中的 socks= 协议名无版本后缀，现代本地代理客户端普遍提供 SOCKS5 混合监听，Go net/http 亦仅支持 socks5://
    const socks = normalizeProxyUrl(map.socks, 'socks5');
    if (!httpProxy) httpProxy = socks;
    if (!httpsProxy) httpsProxy = socks;
  }
  if (!httpProxy && httpsProxy) httpProxy = httpsProxy;
  if (!httpsProxy && httpProxy) httpsProxy = httpProxy;
  if (!httpProxy && !httpsProxy) {
    const firstVal = Object.values(map)[0];
    if (firstVal) {
      const url = normalizeProxyUrl(firstVal, 'http');
      httpProxy = url;
      httpsProxy = url;
    }
  }
  return httpProxy || httpsProxy ? { httpProxy, httpsProxy } : null;
}

function normalizeBypassTokenForNoProxy(rawEntry) {
  const trimmed = String(rawEntry || '').trim();
  if (!trimmed) return '';
  const low = trimmed.toLowerCase();
  if (low === '<local>' || low === '<-loopback>') return '';
  if (low === '[::1]') return '::1';
  if (trimmed === '*.*.*.*') return '*';

  // 分离非 IPv6 末尾端口（如 192.168.1.*:8080 或 *corp.com:8443）
  let hostPart = trimmed;
  let portSuffix = '';
  const firstColon = trimmed.indexOf(':');
  const lastColon = trimmed.lastIndexOf(':');
  if (firstColon > 0 && firstColon === lastColon && /^\d{1,5}$/.test(trimmed.slice(firstColon + 1))) {
    hostPart = trimmed.slice(0, firstColon);
    portSuffix = trimmed.slice(firstColon);
  }

  if (/^\d{1,3}(?:\.(?:\d{1,3}|\*)){1,3}$/.test(hostPart) && hostPart.includes('*')) {
    const parts = hostPart.split('.');
    const starIdx = parts.indexOf('*');
    if (starIdx >= 1 && starIdx <= 3 && parts.slice(starIdx).every((p) => p === '*')) {
      const nums = parts.slice(0, starIdx).map((n) => Number(n));
      if (nums.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
        const octets = [...nums, 0, 0, 0].slice(0, 4);
        // Go httpproxy 对 CIDR 条目不支持附带端口后缀，统一输出标准网段 CIDR
        return `${octets.join('.')}/${starIdx * 8}`;
      }
    }
    return '';
  }

  // WinINet 允许 *corp.com（无点号），近似转换为 Go/Node 支持的子域后缀 .corp.com
  if (/^\*[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/i.test(hostPart)) {
    return `.${hostPart.slice(1)}${portSuffix}`;
  }

  return `${hostPart}${portSuffix}`;
}

function parseBypassListEntries(raw) {
  const out = [];
  for (const part of String(raw || '').split(/[;,\s]+/)) {
    const norm = normalizeBypassTokenForNoProxy(part);
    if (norm) out.push(norm);
  }
  return out;
}

function mergeNoProxyValue(existingRaw, extraEntries = []) {
  const LOOPBACK_ENTRIES = ['localhost', '127.0.0.1', '::1'];
  const merged = [];
  const seen = new Set();
  const pushItem = (rawItem) => {
    const norm = normalizeBypassTokenForNoProxy(rawItem);
    if (!norm) return;
    const key = norm.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    merged.push(norm);
  };
  for (const part of String(existingRaw || '').split(/[,;]+/)) {
    pushItem(part);
  }
  for (const extra of extraEntries) {
    pushItem(extra);
  }
  for (const lb of LOOPBACK_ENTRIES) {
    pushItem(lb);
  }
  return merged.join(',');
}

function extractRelaunchArgsFromCmdLine(cmdLine, meta = {}) {
  const platform = meta?.platform || process.platform;
  const procTokens = Array.isArray(meta?.procArgs)
    ? meta.procArgs
    : readLinuxProcCmdlineArgs(meta?.pid, platform);
  const tokens =
    procTokens !== null
      ? procTokens
      : (() => {
          const rest = stripLeadingExecutableFromCmdLine(cmdLine, meta?.exePath || '', platform);
          return rest ? tokenizeRelaunchCmdLine(rest, platform) : [];
        })();
  if (tokens.length === 0) return { allArgs: [], preservedProxyArgs: [] };

  const VALUE_FLAGS = new Set(['--proxy-server', '--proxy-bypass-list', '--proxy-pac-url']);
  const BOOL_FLAGS = new Set(['--no-proxy-server', '--proxy-auto-detect']);
  const DROP_EXACT_FLAGS = new Set(['--updated', '--remote-debugging-pipe', '--inspect', '--inspect-brk']);
  const DROP_VALUE_FLAGS = new Set(['--remote-debugging-port', '--type']);
  const DROP_PREFIXES = ['--squirrel-', '-psn_', '--inspect=', '--inspect-brk='];
  const allArgs = [];
  const preservedProxyArgs = [];
  const seenProxy = new Set();
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!tok) continue;
    if (tok.startsWith('-')) {
      const lowTok = tok.toLowerCase();
      if (DROP_PREFIXES.some((pfx) => lowTok.startsWith(pfx))) {
        continue;
      }
      const eqIdx = tok.indexOf('=');
      const flag = (eqIdx >= 0 ? tok.slice(0, eqIdx) : tok).toLowerCase();
      if (DROP_EXACT_FLAGS.has(flag)) continue;
      if (DROP_VALUE_FLAGS.has(flag)) {
        if (eqIdx < 0 && i + 1 < tokens.length && !tokens[i + 1].startsWith('-')) {
          i++;
        }
        continue;
      }
      if (BOOL_FLAGS.has(flag)) {
        if (!seenProxy.has(flag)) {
          seenProxy.add(flag);
          preservedProxyArgs.push(flag);
          allArgs.push(flag);
        }
        continue;
      }
      if (VALUE_FLAGS.has(flag)) {
        let val = '';
        if (eqIdx >= 0) {
          val = tok.slice(eqIdx + 1).trim();
        } else if (i + 1 < tokens.length && !tokens[i + 1].startsWith('--')) {
          val = tokens[++i].trim();
        }
        if (val && !seenProxy.has(flag)) {
          seenProxy.add(flag);
          const normalized = `${flag}=${val}`;
          preservedProxyArgs.push(normalized);
          allArgs.push(normalized);
        }
        continue;
      }
      if (platform === 'darwin') {
        if (tok.startsWith('--')) {
          allArgs.push(tok);
        }
        continue;
      }
    } else if (platform === 'darwin') {
      // macOS ps -axo command= 不带引号，丢弃无引号位置路径碎片，交由 Electron 原生会话记忆恢复打开的工作区
      continue;
    }
    allArgs.push(tok);
  }
  return { allArgs, preservedProxyArgs };
}

function readWindowsSystemProxyFresh() {
  if (process.platform !== 'win32') return null;
  try {
    const r = spawnSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 3000
    });
    if (r.status !== 0 || !r.stdout) return null;
    const out = String(r.stdout);
    const enabledMatch = out.match(/ProxyEnable[ \t]+REG_DWORD[ \t]+0x([0-9a-f]+)/i);
    if (!enabledMatch || parseInt(enabledMatch[1], 16) !== 1) return null;
    const serverMatch = out.match(/ProxyServer[ \t]+REG_SZ[ \t]*([^\r\n]*)/i);
    if (!serverMatch || !serverMatch[1].trim()) return null;
    const parsed = parseProxyServerSpec(serverMatch[1]);
    if (!parsed) return null;
    const overrideMatch = out.match(/ProxyOverride[ \t]+REG_SZ[ \t]*([^\r\n]*)/i);
    const rawBypassList = overrideMatch ? overrideMatch[1].trim() : '';
    return {
      ...parsed,
      rawBypassList,
      noProxyEntries: parseBypassListEntries(rawBypassList)
    };
  } catch {
    return null;
  }
}

function redactProxyCredentials(text) {
  return String(text || '').replace(/(:\/\/)([^@\s/]+)@/g, '$1<redacted>@');
}

function readEnvCaseInsensitive(envObj, keyName, joinAll = false) {
  const target = keyName.toLowerCase();
  const vals = [];
  for (const [k, v] of Object.entries(envObj)) {
    if (k.toLowerCase() === target && v !== undefined && v !== null && String(v).trim() !== '') {
      if (!joinAll) return String(v);
      vals.push(String(v));
    }
  }
  return joinAll ? vals.join(',') : '';
}

function writeProxyEnvPair(envObj, upperKey, val, platform = process.platform) {
  const lowerKey = upperKey.toLowerCase();
  if (platform === 'win32') {
    for (const k of Object.keys(envObj)) {
      if (k.toLowerCase() === lowerKey && k !== upperKey) {
        delete envObj[k];
      }
    }
    envObj[upperKey] = val;
  } else {
    envObj[upperKey] = val;
    envObj[lowerKey] = val;
  }
}

function buildRelaunchPlan(cmdLine, targetMeta = {}) {
  const platform = targetMeta?.platform || process.platform;
  const { allArgs, preservedProxyArgs } = extractRelaunchArgsFromCmdLine(cmdLine, targetMeta);
  const args = ['--remote-debugging-port=0', ...allArgs];
  const env = { ...(targetMeta?.baseEnv || process.env) };
  const hasExplicitNoProxyFlag = preservedProxyArgs.includes('--no-proxy-server');
  const proxyBypassArg = preservedProxyArgs.find((a) => a.startsWith('--proxy-bypass-list='));
  const cliBypassEntries = proxyBypassArg
    ? parseBypassListEntries(proxyBypassArg.slice('--proxy-bypass-list='.length))
    : [];
  const hasAnyProxyEnv = () =>
    Boolean(
      readEnvCaseInsensitive(env, 'HTTP_PROXY') ||
        readEnvCaseInsensitive(env, 'HTTPS_PROXY') ||
        readEnvCaseInsensitive(env, 'ALL_PROXY')
    );

  let proxySource = 'none';
  let extraBypassEntries = [...cliBypassEntries];
  if (hasExplicitNoProxyFlag) {
    proxySource = 'cli-no-proxy';
  } else if (hasAnyProxyEnv()) {
    proxySource = 'inherited-env';
  } else {
    const proxyServerArg = preservedProxyArgs.find((a) => a.startsWith('--proxy-server='));
    let resolved = proxyServerArg ? parseProxyServerSpec(proxyServerArg.slice('--proxy-server='.length)) : null;
    if (resolved) {
      proxySource = 'cli-proxy-flag';
    } else if (platform === 'win32') {
      resolved = readWindowsSystemProxyFresh();
      if (resolved) proxySource = 'win32-system-proxy';
    }
    if (resolved) {
      if (resolved.httpProxy) {
        writeProxyEnvPair(env, 'HTTP_PROXY', resolved.httpProxy, platform);
      }
      if (resolved.httpsProxy) {
        writeProxyEnvPair(env, 'HTTPS_PROXY', resolved.httpsProxy, platform);
      }
      if (Array.isArray(resolved.noProxyEntries)) {
        extraBypassEntries = [...extraBypassEntries, ...resolved.noProxyEntries];
      }
    }
  }

  // 只要最终环境携带任意 *_PROXY（包括 --no-proxy-server 下仍从父进程继承 HTTP_PROXY 的场景），一律合并环回与绕行列表以防 Node 侧代理库劫持环回请求
  if (hasAnyProxyEnv()) {
    const existingNoProxy = readEnvCaseInsensitive(env, 'NO_PROXY', true);
    const mergedNoProxy = mergeNoProxyValue(existingNoProxy, extraBypassEntries);
    writeProxyEnvPair(env, 'NO_PROXY', mergedNoProxy, platform);
  }

  return { args, env, preservedProxyArgs, proxySource };
}

function detectAntigravityHostSessionContext() {
  const isAgentToolCall = Boolean(
    process.env.ANTIGRAVITY_SOURCE_METADATA ||
      process.env.ANTIGRAVITY_AGENT ||
      process.env.ANTIGRAVITY_CONVERSATION_ID ||
      process.env.AG_FORCE_INSIDE_AGENT_TEST === '1'
  );
  if (process.env.AG_FORCE_EXTERNAL_TERMINAL_TEST === '1') {
    return { isAgentToolCall: false, isDescendantOfHost: false };
  }
  if (isAgentToolCall) {
    return { isAgentToolCall: true, isDescendantOfHost: true };
  }
  if (
    /^antigravity$/i.test(String(process.env.TERM_PROGRAM || '').trim()) ||
    Boolean(process.env.ANTIGRAVITY_IPC_HOOK || process.env.VSCODE_IPC_HOOK_CLI)
  ) {
    return { isAgentToolCall: false, isDescendantOfHost: true };
  }

  let curPid = Number(process.ppid) || 0;
  if (curPid <= 1) return { isAgentToolCall: false, isDescendantOfHost: false };

  if (process.platform === 'darwin' || process.platform === 'linux') {
    try {
      const ps = spawnSync('ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf8', timeout: 2000 });
      if (ps.status === 0 && ps.stdout) {
        const table = new Map();
        for (const line of String(ps.stdout).split(/\r?\n/)) {
          const m = line.trim().match(/^(\d+)\s+(\d+)\s+(.+)$/);
          if (m) {
            table.set(Number(m[1]), { ppid: Number(m[2]), cmd: m[3] });
          }
        }
        for (let hop = 0; hop < 16 && curPid > 1; hop++) {
          const row = table.get(curPid);
          if (!row) break;
          if (/Antigravity(?:\s-\sInsiders)?\.app\/|\/antigravity(?:-insiders)?(?:\s|$)|\/Resources\/bin\/language_server/i.test(row.cmd)) {
            return { isAgentToolCall: false, isDescendantOfHost: true };
          }
          if (row.ppid === curPid) break;
          curPid = row.ppid;
        }
      }
    } catch {}
    return { isAgentToolCall: false, isDescendantOfHost: false };
  }

  if (process.platform === 'win32') {
    try {
      const psTree = [
        `$ErrorActionPreference = 'SilentlyContinue'`,
        `$map = @{}`,
        `Get-CimInstance Win32_Process | ForEach-Object { $map[[int]$_.ProcessId] = @{ ppid = [int]$_.ParentProcessId; name = [string]$_.Name; exe = [string]$_.ExecutablePath } }`,
        `$cur = ${curPid}; $hit = $false`,
        `for ($i = 0; $i -lt 16 -and $cur -gt 4; $i++) {`,
        `  $n = $map[$cur]; if ($null -eq $n) { break }`,
        `  if ($n.name -match '^Antigravity( - Insiders)?\\.exe$|^language_server' -or $n.exe -match '\\\\Antigravity( - Insiders)?\\\\') { $hit = $true; break }`,
        `  if ($n.ppid -eq $cur) { break }`,
        `  $cur = $n.ppid`,
        `}`,
        `Write-Output $(if ($hit) { '1' } else { '0' })`
      ].join('; ');
      const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psTree], {
        windowsHide: true,
        encoding: 'utf8',
        timeout: 3500
      });
      if (String(r.stdout || '').trim() === '1') {
        return { isAgentToolCall: false, isDescendantOfHost: true };
      }
    } catch {}
  }
  return { isAgentToolCall: false, isDescendantOfHost: false };
}

async function executeClientRelaunchCore({
  channel = 'auto',
  targetDir = resolveDefaultTargetDir(),
  force = false,
  delayMs = 0,
  appExe = '',
  reason = 'manual-cli-relaunch'
} = {}) {
  const daemonPath = path.join(targetDir, 'core', 'daemon.mjs');
  if (delayMs > 0) {
    sleepSync(Math.min(10000, delayMs));
  }

  if (!force) {
    const activeWals = hasRecentActiveConversationWal(channel, 15);
    if (activeWals.length > 0) {
      return {
        ok: false,
        exitCode: 2,
        reason: 'active_conversation_detected',
        activeWals,
        hint: 'An Agent conversation updated its WAL within the last 15s. Wait until the turn finishes, or pass --force to relaunch anyway.'
      };
    }
  }

  const hostBefore = readHostVersionAndProcesses(channel, { targetDir, appExe });
  const procsToStop = hostBefore.runningProcesses;
  const home = os.homedir();

  let launchTarget = procsToStop[0] ? { ...procsToStop[0] } : null;
  if (launchTarget && process.platform === 'win32' && (!launchTarget.exePath || !fs.existsSync(launchTarget.exePath))) {
    const targetCh = normalizeWin32Channel(launchTarget.channel);
    const resolved =
      hostBefore.detectedExes?.[targetCh] ||
      resolveWin32HostExeFast({
        channel: targetCh,
        targetDir,
        explicitExe: appExe,
        configWin32HostExe: readUserConfigWin32HostExe(targetDir),
        runningProcs: procsToStop,
        homeDir: home
      }).exePath;
    if (resolved) launchTarget.exePath = resolved;
  }
  if (!launchTarget) {
    if (process.platform === 'darwin') {
      const appPath =
        channel === 'insiders'
          ? '/Applications/Antigravity - Insiders.app'
          : ['/Applications/Antigravity.app', path.join(home, 'Applications/Antigravity.app')].find((p) =>
              fs.existsSync(p)
            ) || '/Applications/Antigravity.app';
      launchTarget = { channel: channel === 'insiders' ? 'insiders' : 'stable', appPath, exePath: '' };
    } else if (process.platform === 'win32') {
      const configWin32HostExe = readUserConfigWin32HostExe(targetDir);
      const tryChList = channel === 'insiders' ? ['insiders'] : channel === 'stable' ? ['stable'] : ['stable', 'insiders'];
      let resolvedCh = tryChList[0];
      let resolvedExe = '';
      for (const chCand of tryChList) {
        const hit =
          hostBefore.detectedExes?.[chCand] ||
          resolveWin32HostExeFast({
            channel: chCand,
            targetDir,
            explicitExe: appExe,
            configWin32HostExe,
            homeDir: home
          }).exePath;
        if (hit && fs.existsSync(hit)) {
          resolvedCh = chCand;
          resolvedExe = hit;
          break;
        }
      }
      launchTarget = { channel: resolvedCh, appPath: '', exePath: resolvedExe };
    } else {
      const exePath = ['/usr/bin/antigravity', '/usr/local/bin/antigravity', '/opt/Antigravity/antigravity'].find((p) =>
        fs.existsSync(p)
      );
      launchTarget = { channel: 'stable', appPath: '', exePath: exePath || 'antigravity' };
    }
  }

  // CRITICAL pre-flight guard: verify target executable BEFORE stopping any running Antigravity process!
  const hasValidLaunchTarget =
    process.platform === 'darwin'
      ? Boolean(launchTarget.appPath)
      : process.platform === 'win32'
      ? Boolean(launchTarget.exePath && fs.existsSync(launchTarget.exePath))
      : Boolean(launchTarget.exePath);
  if (!hasValidLaunchTarget) {
    return {
      ok: false,
      exitCode: 1,
      reason: 'executable_not_found',
      channel: launchTarget.channel || channel,
      hint:
        process.platform === 'win32'
          ? 'Could not locate Antigravity.exe on disk. Pass --app-exe "E:\\Apps\\Antigravity\\Antigravity.exe" or set environment variable ANTIGRAVITY_EXE (ANTIGRAVITY_INSIDERS_EXE for Insiders).'
          : 'Could not locate Antigravity executable to relaunch.'
    };
  }

  // 写入防重入冷却锁，告知后台守护进程 M2 本次为主动接力重启（按通道隔离且保留其他通道及历史熔断状态）
  const guardFile = path.join(os.tmpdir(), 'ag-cdp-relaunch-guard.json');
  try {
    const prevGuard = fs.existsSync(guardFile) ? JSON.parse(fs.readFileSync(guardFile, 'utf8')) : {};
    const prevHandled = Array.isArray(prevGuard.handledPids) ? prevGuard.handledPids : [];
    const relaunchNowMs = Date.now();
    const targetCh = launchTarget.channel || (channel === 'insiders' ? 'insiders' : 'stable');
    const prevByChannel =
      prevGuard && typeof prevGuard.byChannel === 'object' && !Array.isArray(prevGuard.byChannel)
        ? { ...prevGuard.byChannel }
        : {};
    const prevChEntry =
      prevByChannel[targetCh] && typeof prevByChannel[targetCh] === 'object' ? prevByChannel[targetCh] : {};
    prevByChannel[targetCh] = {
      ...prevChEntry,
      lastRelaunchAtMs: relaunchNowMs,
      lastOldPid: procsToStop[0]?.pid || 0,
      cdpConfirmedAtMs: 0,
      unconfirmedStreak: 0,
      reason
    };
    fs.writeFileSync(
      guardFile,
      JSON.stringify(
        {
          lastRelaunchAtMs: relaunchNowMs,
          lastChannel: targetCh,
          reason,
          handledPids: Array.from(new Set([...prevHandled.slice(-15), ...procsToStop.map((p) => p.pid)])),
          byChannel: prevByChannel
        },
        null,
        2
      ) + '\n',
      'utf8'
    );
  } catch {}

  // 在终止旧主进程之前提前构建重启计划（确保 Linux 下 /proc/<pid>/cmdline 存活可读）
  const relaunchPlan = buildRelaunchPlan(launchTarget.cmd, launchTarget);

  for (const p of procsToStop) {
    if (process.platform === 'darwin' && p.appPath) {
      spawnSync('osascript', ['-e', `tell application "${p.appPath}" to quit`], { stdio: 'ignore', timeout: 3000 });
      for (let i = 0; i < 25 && isPidRunning(p.pid); i++) sleepSync(100);
    } else if (process.platform === 'win32') {
      const stopPs = `$gp = Get-Process -Id ${p.pid} -ErrorAction SilentlyContinue; if ($gp) { [void]$gp.CloseMainWindow(); if (-not $gp.WaitForExit(1800)) { Stop-Process -Id ${p.pid} -Force -ErrorAction SilentlyContinue } }`;
      spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', stopPs], {
        windowsHide: true,
        stdio: 'ignore',
        timeout: 5000
      });
    }
    if (isPidRunning(p.pid)) {
      try {
        process.kill(p.pid, 'SIGTERM');
      } catch {}
      for (let i = 0; i < 35 && isPidRunning(p.pid); i++) sleepSync(100);
    }
    if (isPidRunning(p.pid) && process.platform !== 'win32') {
      try {
        process.kill(p.pid, 'SIGKILL');
      } catch {}
      for (let i = 0; i < 15 && isPidRunning(p.pid); i++) sleepSync(80);
    }
  }

  // 确保 Electron SingletonLock 完全释放后再启动带 --remote-debugging-port=0 的新宿主实例
  sleepSync(250);

  if (process.platform === 'darwin' && launchTarget.appPath) {
    spawnSync('/usr/bin/open', ['-a', launchTarget.appPath, '--args', ...relaunchPlan.args], {
      env: relaunchPlan.env,
      stdio: 'ignore',
      timeout: 5000
    });
  } else if (launchTarget.exePath) {
    const child = spawn(launchTarget.exePath, relaunchPlan.args, {
      cwd: os.homedir(),
      env: relaunchPlan.env,
      detached: true,
      stdio: 'ignore',
      windowsHide: false
    });
    child.unref();
  } else {
    return { ok: false, exitCode: 1, reason: 'executable_not_found' };
  }

  let live = { reachable: false };
  for (let i = 0; i < 30; i++) {
    sleepSync(500);
    const curEnv = await detectEnvironment(launchTarget.channel || channel);
    const targetChInfo = curEnv.channels?.[launchTarget.channel || 'stable'];
    if (targetChInfo && !targetChInfo.portFileExists) continue;
    if (fs.existsSync(daemonPath)) {
      spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', daemonPath, '--once'], {
        stdio: 'ignore',
        windowsHide: true
      });
    }
    live = await inspectLiveWindow(curEnv);
    if (live.reachable && live.state?.hasStyle) break;
  }

  const ok = Boolean(live.reachable && live.state?.hasStyle);
  return {
    ok,
    exitCode: ok ? 0 : 1,
    stoppedPids: procsToStop.map((p) => p.pid),
    proxySource: relaunchPlan.proxySource,
    preservedProxyArgs: relaunchPlan.preservedProxyArgs.map(redactProxyCredentials),
    version: live.state?.version || null,
    themeStyle: Boolean(live.state?.hasStyle),
    dictCount: live.state?.dictCount || 0,
    pillMounted: Boolean(live.state?.pillMounted),
    live
  };
}

async function runRelaunch() {
  const channel = getArg('--channel', 'auto');
  const force = hasFlag('--force');
  const delayMs = Math.max(0, parseInt(getArg('--delay-ms', '0'), 10) || 0);
  const appExe = String(getArg('--app-exe', '') || '').trim();
  const targetDir = path.resolve(getArg('--target-dir', resolveDefaultTargetDir()));
  const res = await executeClientRelaunchCore({
    channel,
    targetDir,
    force,
    delayMs,
    appExe,
    reason: 'manual-cli-relaunch'
  });
  if (!res.ok && (res.reason === 'active_conversation_detected' || res.reason === 'executable_not_found')) {
    const { exitCode, ...payload } = res;
    console.error(JSON.stringify(payload, null, 2));
    process.exit(exitCode || 1);
  }
  const { exitCode, ...payload } = res;
  console.log(JSON.stringify(payload, null, 2));
  if (!res.ok) process.exit(exitCode || 1);
}

async function runVerify() {
  const safeMode = hasFlag('--safe-mode');
  const channel = getArg('--channel', 'auto');
  const targetDir = path.resolve(getArg('--target-dir', resolveDefaultTargetDir()));
  const daemonPath = path.join(targetDir, 'core', 'daemon.mjs');

  const daemonArgs = ['--disable-warning=ExperimentalWarning', daemonPath, '--once'];
  if (safeMode) daemonArgs.push('--safe-mode');
  if (channel && channel !== 'auto') daemonArgs.push('--channel', channel);

  spawnSync(process.execPath, daemonArgs, { stdio: 'inherit' });

  const env = await detectEnvironment(channel);
  const live = await inspectLiveWindow(env);
  const fontsReport = buildFontReport(env);
  const ok = Boolean(live.reachable && (live.state?.hasStyle || live.pages === 0));
  console.log(
    JSON.stringify(
      {
        ok,
        version: live.state?.version || null,
        themeStyle: Boolean(live.state?.hasStyle),
        safeMode,
        channel,
        fonts: {
          allRequiredInstalled: fontsReport.allRequiredInstalled,
          missing: fontsReport.missing,
          unregisteredFiles: fontsReport.unregisteredFiles,
          autoDownloadCommand: fontsReport.autoDownloadCommand
        },
        live
      },
      null,
      2
    )
  );
}

async function runRollback() {
  const defaultTarget = resolveGlobalInstallDir();
  const targetDir = path.resolve(getArg('--target-dir', resolveDefaultTargetDir()));
  const isCustomSandboxTarget =
    hasFlag('--target-dir') && !isSameTargetPath(targetDir, defaultTarget) && !hasFlag('--register-service');
  const targetCore = path.join(targetDir, 'core');
  const targetPrev = path.join(targetDir, 'core.prev');
  const backupsDir = path.join(targetDir, 'backups');

  const isValidCoreBackup = (dir) =>
    fs.existsSync(path.join(dir, 'daemon.mjs')) && fs.existsSync(path.join(dir, 'runtime.js'));

  let restoreSource = null;
  if (isValidCoreBackup(targetPrev)) {
    restoreSource = targetPrev;
  } else if (fs.existsSync(backupsDir)) {
    const stamps = fs
      .readdirSync(backupsDir)
      .filter((name) => !name.endsWith('-user') && isValidCoreBackup(path.join(backupsDir, name)))
      .sort()
      .reverse();
    if (stamps.length > 0) {
      restoreSource = path.join(backupsDir, stamps[0]);
    }
  }

  if (!restoreSource) {
    console.error(`[ERROR] No valid core backup found at ${targetPrev} or ${backupsDir}`);
    process.exit(1);
  }

  const skipServiceRestart = hasFlag('--skip-service-restart');
  if (!isCustomSandboxTarget) {
    if (!skipServiceRestart) {
      stopRunningDaemonProcesses();
    }
    const outgoingDaemon = path.join(targetCore, 'daemon.mjs');
    if (fs.existsSync(outgoingDaemon)) {
      try {
        spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', outgoingDaemon, '--cleanup-only'], {
          stdio: 'ignore',
          windowsHide: true,
          timeout: 8000
        });
      } catch {}
    }
  }
  fs.rmSync(targetCore, { recursive: true, force: true });
  copyDirRecursive(restoreSource, targetCore);

  // 重启守护进程并立即执行一次 --once 重新注入（沙箱 --target-dir 隔离模式下跳过全局服务干预）
  const realDaemon = path.join(targetCore, 'daemon.mjs');
  const wrapperDaemon = path.join(os.homedir(), '.gemini', 'antigravity', 'scripts', 'antigravity-font-daemon.mjs');
  if (!isCustomSandboxTarget) {
    if (!skipServiceRestart) {
      if (process.platform === 'darwin') {
        try {
          const target = resolveDarwinLaunchAgentTarget();
          if (target.exists) {
            ensureDarwinLaunchAgentRunning({
              uid: target.uid,
              label: target.label,
              plistPath: target.activePlist
            });
          } else {
            execSync(
              `launchctl kickstart -k gui/${target.uid}/com.antigravity.customfont 2>/dev/null || launchctl kickstart -k gui/${target.uid}/com.antigravity.theme 2>/dev/null || true`
            );
          }
        } catch {}
      } else if (process.platform === 'linux') {
        try {
          execSync('systemctl --user restart antigravity-theme.service 2>/dev/null || true');
        } catch {}
      } else if (process.platform === 'win32') {
        stopRunningDaemonProcesses();
        let restartedViaTask = false;
        try {
          const r = spawnSync('schtasks', ['/Run', '/TN', 'AntigravityThemeDaemon'], {
            stdio: 'ignore',
            windowsHide: true
          });
          restartedViaTask = r.status === 0;
        } catch {}
        if (!restartedViaTask) {
          try {
            const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', fs.existsSync(wrapperDaemon) ? wrapperDaemon : realDaemon], {
              cwd: os.homedir(),
              detached: true,
              stdio: 'ignore',
              windowsHide: true
            });
            child.unref();
          } catch {}
        }
      }
    }
    spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', realDaemon, '--once'], {
      stdio: 'inherit'
    });
  }

  const env = await detectEnvironment('auto');
  const live = isCustomSandboxTarget ? { skipped: true, reason: 'custom-target-dir' } : await inspectLiveWindow(env);
  let presetFallbackNote = null;
  try {
    const restoredManifest = JSON.parse(fs.readFileSync(path.join(targetCore, 'manifest.json'), 'utf8'));
    const userCfgPath = path.join(targetDir, 'user', 'config.json');
    if (fs.existsSync(userCfgPath) && compareSemver(restoredManifest.version || '0.0.0', '6.1.0') < 0) {
      const ucfg = JSON.parse(fs.readFileSync(userCfgPath, 'utf8'));
      if (ucfg && (ucfg.preset === 'meadow' || ucfg.darkPreset === 'forest-night')) {
        presetFallbackNote =
          'user/config.json retains v6.1.0 preset ("meadow"/"forest-night"); older core safely renders fallback ("morandi"/"onyx") until switched.';
      }
    }
  } catch {}
  console.log(
    JSON.stringify(
      {
        ok: true,
        restoredFrom: restoreSource,
        restoredTo: targetCore,
        ...(presetFallbackNote ? { presetFallbackNote } : {}),
        live
      },
      null,
      2
    )
  );
}

// ============================================================================
// 2.6 更新缓存诊断、双源清单探测与事务性自举升级 (upgrade)
// ============================================================================
function getUpdateCheckCachePath(targetDir) {
  return path.join(targetDir, '.cache', 'update-check.json');
}

function readUpdateCheckCache(targetDir) {
  const p = getUpdateCheckCachePath(targetDir);
  if (!fs.existsSync(p)) return null;
  try {
    const raw = fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function atomicRenameWithWinRetrySync(tmpPath, destPath) {
  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        fs.renameSync(tmpPath, destPath);
        return;
      } catch (err) {
        const retryable =
          process.platform === 'win32' &&
          err &&
          (err.code === 'EPERM' || err.code === 'EBUSY' || err.code === 'EACCES');
        if (!retryable) throw err;
        sleepSync(35 * (attempt + 1));
      }
    }
    fs.copyFileSync(tmpPath, destPath);
  } finally {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
  }
}

function formatCliPathArg(filePath) {
  const s = String(filePath || '');
  if (process.platform === 'win32') {
    return `"${s.replace(/\\+$/, (m) => m + m).replace(/"/g, '\\"')}"`;
  }
  return `"${s.replace(/(["\\$`])/g, '\\$1')}"`;
}

function writeUpdateCheckCache(targetDir, data) {
  const cachePath = getUpdateCheckCachePath(targetDir);
  const cacheDir = path.dirname(cachePath);
  fs.mkdirSync(cacheDir, { recursive: true });
  const tmpPath = `${cachePath}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
    atomicRenameWithWinRetrySync(tmpPath, cachePath);
  } catch {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
  }
}

function readInstalledCoreManifest(targetDir) {
  const mp = path.join(targetDir, 'core', 'manifest.json');
  if (!fs.existsSync(mp)) return null;
  try {
    return JSON.parse(fs.readFileSync(mp, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}

function isUpdateAvailableVersion(currentVer, candidateVer) {
  const curParsed = parseFullSemver(currentVer);
  const candParsed = parseFullSemver(candidateVer);
  if (!curParsed || !candParsed) {
    return Boolean(candidateVer && currentVer && String(candidateVer).replace(/^v/i, '') !== String(currentVer).replace(/^v/i, ''));
  }
  return compareFullSemver(candidateVer, currentVer) > 0;
}

const CLI_PLUGIN_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;
const CLI_GH_PLUGIN_REPO_RE = /^([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})$/;
const CLI_STRICT_PLUGIN_SEMVER_RE =
  /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z.-]+))?$/;
const CLI_UNSAFE_HINT_CHARS_RE = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\u2028\u2029\u115F\u1160\u3164\uFFA0]/u;
const CLI_UNSAFE_NAME_CHARS_GLOBAL_RE = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\u2028\u2029\u115F\u1160\u3164\uFFA0]/gu;
const CLI_SELF_REPO_SLUGS = new Set([
  'anarcadia/chuanban-antigravity-theme-patch',
  'anarcadia/chuanban-antigravity-theme'
]);

function parseStrictCliPluginSemver(verStr) {
  if (typeof verStr !== 'string') return null;
  const m = verStr.trim().match(CLI_STRICT_PLUGIN_SEMVER_RE);
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    prerelease: m[4] ? m[4].split('.') : [],
    clean: `${m[1]}.${m[2]}.${m[3]}${m[4] ? `-${m[4]}` : ''}`
  };
}

function isStrictCliPluginNewer(currentVer, candidateVer) {
  const a = parseStrictCliPluginSemver(candidateVer);
  const b = parseStrictCliPluginSemver(currentVer);
  if (!a || !b) return false;
  if (a.major !== b.major) return a.major > b.major;
  if (a.minor !== b.minor) return a.minor > b.minor;
  if (a.patch !== b.patch) return a.patch > b.patch;
  const preA = a.prerelease;
  const preB = b.prerelease;
  if (preA.length === 0 && preB.length === 0) return false;
  if (preA.length === 0) return true;
  if (preB.length === 0) return false;
  const len = Math.min(preA.length, preB.length);
  for (let i = 0; i < len; i++) {
    const sa = preA[i];
    const sb = preB[i];
    if (sa === sb) continue;
    const numA = /^\d+$/.test(sa);
    const numB = /^\d+$/.test(sb);
    if (numA && numB) return Number(sa) > Number(sb);
    if (numA !== numB) return !numA;
    return sa > sb;
  }
  return preA.length > preB.length;
}

function parseCliPluginRepoSpec(rawRepo) {
  if (typeof rawRepo !== 'string') return null;
  let cleaned = rawRepo.trim();
  if (!cleaned || /[\u0000-\u0020\u007F]/.test(cleaned)) return null;
  if (/^https:\/\/github\.com\//i.test(cleaned)) {
    try {
      const u = new URL(cleaned);
      if (u.protocol !== 'https:' || u.hostname !== 'github.com' || u.port || u.username || u.password) return null;
      cleaned = u.pathname.replace(/^\/+|\/+$/g, '').replace(/\.git$/i, '');
    } catch {
      return null;
    }
  } else {
    cleaned = cleaned.replace(/^\/+|\/+$/g, '').replace(/\.git$/i, '');
  }
  const m = cleaned.match(CLI_GH_PLUGIN_REPO_RE);
  if (!m) return null;
  const owner = m[1];
  const repo = m[2];
  if (repo === '.' || repo === '..' || repo.includes('..')) return null;
  const slug = `${owner}/${repo}`;
  if (CLI_SELF_REPO_SLUGS.has(slug.toLowerCase())) return null;
  return { owner, repo, slug };
}

function normalizeCliUpdateHint(rawHint) {
  if (typeof rawHint !== 'string') return null;
  if (CLI_UNSAFE_HINT_CHARS_RE.test(rawHint)) return null;
  const trimmed = rawHint.trim();
  if (!trimmed || trimmed.length > 300) return null;
  return trimmed;
}

function writeFileAtomicCli(targetPath, content) {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${targetPath}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  atomicRenameWithWinRetrySync(tmpPath, targetPath);
}

function loadPluginRegistryPreservingShape(registryPath) {
  if (!fs.existsSync(registryPath)) {
    return { exists: false, shape: 'map', rootMeta: Object.create(null), entries: [] };
  }
  const st = fs.statSync(registryPath);
  if (!st.isFile()) {
    throw new Error('user/plugins.json is not a regular file');
  }
  if (st.size > 65536) {
    throw new Error('user/plugins.json exceeds 64KB size limit');
  }
  const rawText = fs.readFileSync(registryPath, 'utf8').replace(/^\uFEFF/, '');
  if (!rawText.trim()) {
    return { exists: true, shape: 'map', rootMeta: Object.create(null), entries: [] };
  }
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    throw new Error(`Refusing to overwrite malformed user/plugins.json (${err?.message || String(err)})`);
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('user/plugins.json root must be a JSON object or array');
  }

  const isForbiddenKey = (k) => k === '__proto__' || k === 'constructor' || k === 'prototype';
  const rootMeta = Object.create(null);

  if (Array.isArray(parsed)) {
    const entries = [];
    for (let i = 0; i < parsed.length; i++) {
      const it = parsed[i];
      if (!it || typeof it !== 'object' || Array.isArray(it) || typeof it.id !== 'string' || !it.id.trim()) {
        throw new Error(`Invalid array item at index ${i} in user/plugins.json (missing string "id")`);
      }
      const id = it.id.trim();
      if (isForbiddenKey(id)) continue;
      entries.push([id, it]);
    }
    return { exists: true, shape: 'array', rootMeta, entries };
  }

  if (Object.prototype.hasOwnProperty.call(parsed, 'plugins')) {
    const sub = parsed.plugins;
    for (const [k, v] of Object.entries(parsed)) {
      if (k === 'plugins' || isForbiddenKey(k)) continue;
      rootMeta[k] = v;
    }
    if (Array.isArray(sub)) {
      const entries = [];
      for (let i = 0; i < sub.length; i++) {
        const it = sub[i];
        if (!it || typeof it !== 'object' || Array.isArray(it) || typeof it.id !== 'string' || !it.id.trim()) {
          throw new Error(`Invalid plugins[${i}] item in user/plugins.json (missing string "id")`);
        }
        const id = it.id.trim();
        if (isForbiddenKey(id)) continue;
        entries.push([id, it]);
      }
      return { exists: true, shape: 'wrapped-array', rootMeta, entries };
    }
    if (sub && typeof sub === 'object') {
      const entries = [];
      for (const [k, v] of Object.entries(sub)) {
        if (isForbiddenKey(k)) continue;
        if (k.startsWith('_') || k.startsWith('$')) {
          entries.push([k, v]);
          continue;
        }
        if (!v || typeof v !== 'object' || Array.isArray(v)) {
          throw new Error(`Invalid plugin entry "${k}" in user/plugins.json`);
        }
        entries.push([k, v]);
      }
      return { exists: true, shape: 'wrapped-map', rootMeta, entries };
    }
    throw new Error('user/plugins.json "plugins" property must be an object or array');
  }

  const entries = [];
  for (const [k, v] of Object.entries(parsed)) {
    if (isForbiddenKey(k)) continue;
    if (k.startsWith('_') || k.startsWith('$')) {
      rootMeta[k] = v;
      continue;
    }
    if (!v || typeof v !== 'object' || Array.isArray(v)) {
      throw new Error(`Invalid plugin entry "${k}" in user/plugins.json`);
    }
    entries.push([k, v]);
  }
  return { exists: true, shape: 'map', rootMeta, entries };
}

function serializePluginRegistryPreservingShape(shape, rootMeta, entries) {
  if (shape === 'array') {
    const arr = entries.map(([k, v]) => ({
      id: k,
      ...Object.fromEntries(Object.entries(v).filter(([fk]) => fk !== 'id'))
    }));
    return JSON.stringify(arr, null, 2) + '\n';
  }
  if (shape === 'wrapped-array') {
    const out = Object.assign({}, rootMeta);
    out.plugins = entries.map(([k, v]) => ({
      id: k,
      ...Object.fromEntries(Object.entries(v).filter(([fk]) => fk !== 'id'))
    }));
    return JSON.stringify(out, null, 2) + '\n';
  }
  if (shape === 'wrapped-map') {
    const out = Object.assign({}, rootMeta);
    const sub = {};
    for (const [k, v] of entries) sub[k] = v;
    out.plugins = sub;
    return JSON.stringify(out, null, 2) + '\n';
  }
  const out = Object.assign({}, rootMeta);
  for (const [k, v] of entries) out[k] = v;
  return JSON.stringify(out, null, 2) + '\n';
}

function buildDoctorCommunityPluginsSection(targetDir, updateCheckEnabled = true) {
  let pluginUpdateCheckEnabled = Boolean(updateCheckEnabled);
  const userCfgPath = path.join(targetDir, 'user', 'config.json');
  if (fs.existsSync(userCfgPath)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(userCfgPath, 'utf8').replace(/^\uFEFF/, ''));
      if (cfg?.modules && cfg.modules.pluginUpdateCheck === false) {
        pluginUpdateCheckEnabled = false;
      }
    } catch {}
  }
  const registryPath = path.join(targetDir, 'user', 'plugins.json');
  const cachePath = path.join(targetDir, '.cache', 'plugin-updates.json');
  const warnings = [];
  const items = [];
  const seenIds = new Set();

  if (fs.existsSync(registryPath)) {
    try {
      const st = fs.statSync(registryPath);
      if (st.size > 65536) {
        warnings.push('user/plugins.json exceeds 64KB limit and was ignored');
      } else if (st.size > 0) {
        const parsed = JSON.parse(fs.readFileSync(registryPath, 'utf8').replace(/^\uFEFF/, ''));
        const entries = [];
        if (Array.isArray(parsed)) {
          for (const it of parsed) {
            if (it && typeof it === 'object' && typeof it.id === 'string') entries.push([it.id, it]);
          }
        } else if (parsed && typeof parsed === 'object') {
          if (Array.isArray(parsed.plugins)) {
            for (const it of parsed.plugins) {
              if (it && typeof it === 'object' && typeof it.id === 'string') entries.push([it.id, it]);
            }
          } else {
            const container =
              parsed.plugins && typeof parsed.plugins === 'object' && !Array.isArray(parsed.plugins)
                ? parsed.plugins
                : parsed;
            for (const [k, v] of Object.entries(container)) {
              if (k === 'plugins' && container === parsed) continue;
              entries.push([k, v]);
            }
          }
        }
        for (const [rawId, rawEntry] of entries) {
          const id = String(rawId || '').trim();
          if (!id || id.startsWith('_') || id.startsWith('$')) continue;
          if (!CLI_PLUGIN_ID_RE.test(id) || id === '__proto__' || id === 'constructor' || id === 'prototype') {
            warnings.push(`Invalid plugin id "${id}"`);
            continue;
          }
          if (seenIds.has(id) || items.length >= 16) continue;
          if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) {
            warnings.push(`Invalid entry object for "${id}"`);
            continue;
          }
          if (rawEntry.enabled === false) continue;
          const repoSpec = parseCliPluginRepoSpec(rawEntry.repo);
          if (!repoSpec) {
            warnings.push(`Invalid GitHub owner/repo for "${id}"`);
            continue;
          }
          const rawVer = typeof rawEntry.version === 'string' ? rawEntry.version.trim() : '';
          const parsedVer = parseStrictCliPluginSemver(rawVer);
          if (!parsedVer) {
            warnings.push(`Invalid semver version for "${id}"`);
            continue;
          }
          seenIds.add(id);
          const cleanName =
            typeof rawEntry.name === 'string'
              ? rawEntry.name.replace(CLI_UNSAFE_NAME_CHARS_GLOBAL_RE, ' ').trim()
              : '';
          items.push({
            id,
            name: (cleanName || id).slice(0, 80),
            currentVersion: parsedVer.clean,
            repo: repoSpec.slug,
            updateHint: normalizeCliUpdateHint(rawEntry.updateHint)
          });
        }
      }
    } catch (err) {
      warnings.push(`Failed to parse user/plugins.json: ${err?.message || String(err)}`);
    }
  }

  let cacheObj = null;
  if (fs.existsSync(cachePath)) {
    try {
      cacheObj = JSON.parse(fs.readFileSync(cachePath, 'utf8').replace(/^\uFEFF/, ''));
    } catch {}
  }
  const cacheItems = cacheObj && cacheObj.items && typeof cacheObj.items === 'object' ? cacheObj.items : {};
  let updatesAvailable = 0;
  const enriched = items.map((it) => {
    const c = Object.prototype.hasOwnProperty.call(cacheItems, it.id) ? cacheItems[it.id] : null;
    const sameRepo = !c || !c.repo || String(c.repo).toLowerCase() === it.repo.toLowerCase();
    const parsedLatest = sameRepo && c && typeof c.latestVersion === 'string' ? parseStrictCliPluginSemver(c.latestVersion) : null;
    const parsedDismissed =
      sameRepo && c && typeof c.dismissedVersion === 'string' ? parseStrictCliPluginSemver(c.dismissedVersion) : null;
    const latestVersion = parsedLatest ? parsedLatest.clean : null;
    const dismissedVersion = parsedDismissed ? parsedDismissed.clean : null;
    const available = Boolean(latestVersion && isStrictCliPluginNewer(it.currentVersion, latestVersion));
    const dismissed = Boolean(available && dismissedVersion && dismissedVersion === latestVersion);
    if (available && !dismissed) updatesAvailable += 1;
    return {
      ...it,
      latestVersion,
      available,
      dismissed,
      checkedAt: sameRepo && c && typeof c.checkedAt === 'string' ? c.checkedAt : null
    };
  });

  return {
    enabled: pluginUpdateCheckEnabled,
    registryExists: fs.existsSync(registryPath),
    registeredCount: enriched.length,
    updatesAvailable,
    checkedAt: cacheObj && typeof cacheObj.checkedAt === 'string' ? cacheObj.checkedAt : null,
    items: enriched,
    ...(warnings.length > 0 ? { warnings } : {})
  };
}

function runRegisterCommunityPlugin() {
  const targetDir = path.resolve(getArg('--target-dir', resolveDefaultTargetDir()));
  const rawId = String(getArg('--id', '') || '').trim();
  const rawName = String(getArg('--name', '') || '')
    .replace(CLI_UNSAFE_NAME_CHARS_GLOBAL_RE, ' ')
    .trim();
  const rawVer = String(getArg('--version', '') || '').trim();
  const rawRepo = String(getArg('--repo', '') || '').trim();
  const rawHint = getArg('--update-hint', null);

  if (
    !CLI_PLUGIN_ID_RE.test(rawId) ||
    rawId.startsWith('_') ||
    rawId.startsWith('$') ||
    rawId === '__proto__' ||
    rawId === 'constructor' ||
    rawId === 'prototype'
  ) {
    console.error(JSON.stringify({ ok: false, error: 'Invalid --id (must match ^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$)' }));
    process.exit(1);
  }
  const repoSpec = parseCliPluginRepoSpec(rawRepo);
  if (!repoSpec) {
    console.error(JSON.stringify({ ok: false, error: 'Invalid --repo (must be strict GitHub <owner>/<repo>)' }));
    process.exit(1);
  }
  const parsedVer = parseStrictCliPluginSemver(rawVer);
  if (!parsedVer) {
    console.error(JSON.stringify({ ok: false, error: 'Invalid --version (must be strict SemVer e.g. 1.0.1)' }));
    process.exit(1);
  }
  let updateHint = null;
  if (rawHint !== null) {
    updateHint = normalizeCliUpdateHint(String(rawHint));
    if (String(rawHint).trim() && !updateHint) {
      console.error(
        JSON.stringify({
          ok: false,
          error: 'Invalid --update-hint (must be single-line <= 300 chars without control, zero-width, or bidi characters)'
        })
      );
      process.exit(1);
    }
  }

  const registryPath = path.join(targetDir, 'user', 'plugins.json');
  let loaded;
  try {
    loaded = loadPluginRegistryPreservingShape(registryPath);
  } catch (err) {
    console.error(JSON.stringify({ ok: false, error: err?.message || String(err) }));
    process.exit(1);
  }

  const pluginEntries = loaded.entries.filter(([k]) => !k.startsWith('_') && !k.startsWith('$'));
  const existingIdx = loaded.entries.findIndex(([k]) => k === rawId);
  if (existingIdx === -1 && pluginEntries.length >= 16) {
    console.error(JSON.stringify({ ok: false, error: 'Maximum of 16 registered community plugins reached' }));
    process.exit(1);
  }

  const entry = {
    name: (rawName || rawId).slice(0, 80),
    version: parsedVer.clean,
    repo: repoSpec.slug,
    checkStrategy: 'github-release-redirect',
    ...(updateHint ? { updateHint } : {})
  };
  const nextEntries = [...loaded.entries];
  if (existingIdx >= 0) {
    nextEntries[existingIdx] = [rawId, entry];
  } else {
    nextEntries.push([rawId, entry]);
  }
  writeFileAtomicCli(registryPath, serializePluginRegistryPreservingShape(loaded.shape, loaded.rootMeta, nextEntries));
  console.log(JSON.stringify({ ok: true, action: 'register-plugin', id: rawId, registryPath, entry }, null, 2));
}

function runUnregisterCommunityPlugin() {
  const targetDir = path.resolve(getArg('--target-dir', resolveDefaultTargetDir()));
  const rawId = String(getArg('--id', '') || '').trim();
  if (!CLI_PLUGIN_ID_RE.test(rawId) || rawId === '__proto__' || rawId === 'constructor' || rawId === 'prototype') {
    console.error(JSON.stringify({ ok: false, error: 'Invalid --id' }));
    process.exit(1);
  }
  const registryPath = path.join(targetDir, 'user', 'plugins.json');
  if (!fs.existsSync(registryPath)) {
    console.log(JSON.stringify({ ok: true, action: 'unregister-plugin', id: rawId, removed: false, registryPath }, null, 2));
    return;
  }

  let loaded;
  try {
    loaded = loadPluginRegistryPreservingShape(registryPath);
  } catch (err) {
    console.error(JSON.stringify({ ok: false, error: err?.message || String(err) }));
    process.exit(1);
  }

  let removed = false;
  const nextEntries = [];
  for (const [k, v] of loaded.entries) {
    if (k === rawId) {
      removed = true;
      continue;
    }
    nextEntries.push([k, v]);
  }

  if (removed) {
    const remainingPlugins = nextEntries.filter(([k]) => !k.startsWith('_') && !k.startsWith('$'));
    const hasMetaKeys =
      Object.keys(loaded.rootMeta).length > 0 || nextEntries.some(([k]) => k.startsWith('_') || k.startsWith('$'));
    if (remainingPlugins.length === 0 && !hasMetaKeys) {
      fs.unlinkSync(registryPath);
    } else {
      writeFileAtomicCli(registryPath, serializePluginRegistryPreservingShape(loaded.shape, loaded.rootMeta, nextEntries));
    }
  }
  console.log(JSON.stringify({ ok: true, action: 'unregister-plugin', id: rawId, removed, registryPath }, null, 2));
}

function buildDoctorUpdateSection(targetDir, env = null) {
  const manifest = readInstalledCoreManifest(targetDir);
  const current = manifest?.version ? String(manifest.version) : null;
  let updateCheckEnabled = true;
  const userCfgPath = path.join(targetDir, 'user', 'config.json');
  if (fs.existsSync(userCfgPath)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(userCfgPath, 'utf8').replace(/^\uFEFF/, ''));
      if (cfg?.modules && typeof cfg.modules.updateCheck === 'boolean') {
        updateCheckEnabled = cfg.modules.updateCheck;
      }
    } catch {}
  }
  const cache = readUpdateCheckCache(targetDir);
  const latest = cache?.latestVersion ? String(cache.latestVersion) : null;
  const dismissedVersion = cache?.dismissedVersion ? String(cache.dismissedVersion) : null;
  const minAntigravityVersion =
    typeof cache?.minAntigravityVersion === 'string' && cache.minAntigravityVersion.trim()
      ? cache.minAntigravityVersion.trim()
      : null;
  const minInsidersBuild = normalizeInsidersBuildFloor(cache?.minInsidersBuild);
  const minNodeVersion =
    typeof cache?.minNodeVersion === 'string' && cache.minNodeVersion.trim() ? cache.minNodeVersion.trim() : null;
  const hostEval = evaluateHostAppCompatibility({
    channel: env?.channel || resolveEffectiveUpdateChannel(targetDir),
    channelVersions: env?.channelVersions || null,
    activeChannels: Array.isArray(env?.runningProcesses) ? env.runningProcesses.map((p) => p.channel) : [],
    fallbackVersion: env?.appVersion || cache?.hostAppVersion || null,
    minAntigravityVersion,
    minInsidersBuild
  });
  const hostAppVersion = hostEval.version;
  const newer = Boolean(latest && current && isUpdateAvailableVersion(current, latest));
  const hostCompatible = hostEval.compatible;
  const nodeCompatible = !minNodeVersion || semverSatisfiesMin(process.versions.node, minNodeVersion);
  const available = Boolean(newer && hostCompatible && nodeCompatible);
  const dismissed = Boolean(available && dismissedVersion && dismissedVersion === latest);
  return {
    enabled: updateCheckEnabled,
    current,
    latest,
    available,
    incompatibleHost: Boolean(newer && !hostCompatible),
    incompatibleNode: Boolean(newer && !nodeCompatible),
    minAntigravityVersion,
    minNodeVersion,
    hostAppVersion,
    dismissed,
    checkedAt: cache?.checkedAt || null,
    source: cache?.source || null,
    releaseUrl: cache?.releaseUrl || GITHUB_RELEASES_LATEST_URL,
    upgradeCommand: `node ${formatCliPathArg(path.join(targetDir, 'install.mjs'))} upgrade`,
    communityPlugins: buildDoctorCommunityPluginsSection(targetDir, updateCheckEnabled)
  };
}

function hasProcessProxyEnv() {
  return Boolean(
    process.env.HTTPS_PROXY ||
      process.env.https_proxy ||
      process.env.HTTP_PROXY ||
      process.env.http_proxy ||
      process.env.ALL_PROXY ||
      process.env.all_proxy
  );
}

function parseWindowsProxyFromRegStdout(out) {
  const text = String(out || '');
  if (!text) return null;
  const enabledMatch = text.match(/ProxyEnable\s+REG_DWORD\s+0x([0-9a-f]+)/i);
  if (!enabledMatch || parseInt(enabledMatch[1], 16) !== 1) return null;
  const serverMatch = text.match(/ProxyServer\s+REG_SZ\s+([^\r\n]+)/i);
  if (!serverMatch) return null;
  const raw = serverMatch[1].trim();
  if (!raw) return null;
  let picked = raw;
  if (raw.includes('=')) {
    const pairs = raw.split(';').map((s) => s.trim()).filter(Boolean);
    const map = Object.create(null);
    for (const p of pairs) {
      const idx = p.indexOf('=');
      if (idx > 0) map[p.slice(0, idx).trim().toLowerCase()] = p.slice(idx + 1).trim();
    }
    if (map.https) picked = map.https;
    else if (map.http) picked = map.http;
    else if (map.socks) picked = map.socks.includes('://') ? map.socks : `socks5h://${map.socks}`;
    else picked = pairs[0].slice(pairs[0].indexOf('=') + 1).trim();
  }
  if (picked && !/^[a-z0-9+.-]+:\/\//i.test(picked)) {
    picked = `http://${picked}`;
  }
  return picked || null;
}

function execFileAsync(bin, cmdArgs, { timeoutMs = 8000, maxBuffer = 512 * 1024, signal = null } = {}) {
  return new Promise((resolve) => {
    const opts = { encoding: 'utf8', windowsHide: true, maxBuffer, timeout: timeoutMs };
    if (signal) opts.signal = signal;
    execFile(bin, cmdArgs, opts, (err, stdout) => {
      const aborted = Boolean(
        signal?.aborted || (err && (err.name === 'AbortError' || err.code === 'ABORT_ERR'))
      );
      const code = err ? (typeof err.code === 'number' ? err.code : String(err.code || 'ERR')) : 0;
      if (err) resolve({ ok: false, aborted, code, error: err.message || String(err), stdout: String(stdout || '') });
      else resolve({ ok: true, aborted: false, code: 0, error: '', stdout: String(stdout || '') });
    });
  });
}

async function detectWindowsSystemProxyAsync() {
  if (process.platform !== 'win32') return null;
  if (_cachedWinSystemProxy !== undefined) return _cachedWinSystemProxy;
  if (hasProcessProxyEnv()) return null;
  _cachedWinSystemProxy = null;
  try {
    const r = await execFileAsync(
      'reg',
      ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'],
      { timeoutMs: 3000 }
    );
    if (r.ok && r.stdout) {
      _cachedWinSystemProxy = parseWindowsProxyFromRegStdout(r.stdout);
    }
  } catch {
    _cachedWinSystemProxy = null;
  }
  return _cachedWinSystemProxy;
}

async function resolveUpdateCurlProxyAsync() {
  const hasEnvProxy = hasProcessProxyEnv();
  const winProxy = hasEnvProxy ? null : await detectWindowsSystemProxyAsync();
  return {
    proxyUrl: winProxy || '',
    hasEnvProxy,
    hasEffectiveProxy: Boolean(hasEnvProxy || winProxy)
  };
}

function combineAbortSignals(timeoutMs, externalSignal = null) {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  return externalSignal ? AbortSignal.any([timeoutSignal, externalSignal]) : timeoutSignal;
}

function firstTruthyAsync(promises) {
  if (!Array.isArray(promises) || promises.length === 0) return Promise.resolve(null);
  return new Promise((resolve) => {
    let remaining = promises.length;
    let settled = false;
    for (const p of promises) {
      Promise.resolve(p).then(
        (val) => {
          if (settled) return;
          if (val) {
            settled = true;
            resolve(val);
            return;
          }
          remaining -= 1;
          if (remaining <= 0) {
            settled = true;
            resolve(null);
          }
        },
        () => {
          if (settled) return;
          remaining -= 1;
          if (remaining <= 0) {
            settled = true;
            resolve(null);
          }
        }
      );
    }
  });
}

async function fetchTextWithProxyFallback(
  urlStr,
  { timeoutSec = 8, maxBytes = 256 * 1024, signal = null, proxyInfo = null } = {}
) {
  if (signal?.aborted) return { ok: false, aborted: true, error: 'aborted' };
  const isLoopback = isLoopbackHttpUrl(urlStr);
  const resolvedProxy = isLoopback ? { proxyUrl: '', hasEnvProxy: false, hasEffectiveProxy: false } : proxyInfo || (await resolveUpdateCurlProxyAsync());
  if (signal?.aborted) return { ok: false, aborted: true, error: 'aborted' };

  let curlCode = null;
  let curlErrorMsg = '';
  try {
    const curlBin = process.platform === 'win32' ? 'curl.exe' : 'curl';
    const curlArgs = ['-fsSL', '--connect-timeout', '5', '--max-time', String(timeoutSec), '--max-filesize', String(maxBytes)];
    if (isLoopback) curlArgs.push('--noproxy', '*');
    else if (resolvedProxy.proxyUrl) curlArgs.push('--proxy', resolvedProxy.proxyUrl);
    curlArgs.push(urlStr);
    const cr = await execFileAsync(curlBin, curlArgs, {
      timeoutMs: (timeoutSec + 3) * 1000,
      maxBuffer: maxBytes + 64 * 1024,
      signal
    });
    if (cr.ok && typeof cr.stdout === 'string' && cr.stdout.trim()) {
      return { ok: true, text: cr.stdout, method: resolvedProxy.proxyUrl ? 'curl(win-system-proxy)' : 'curl' };
    }
    if (cr.aborted || signal?.aborted) {
      return { ok: false, aborted: true, error: 'aborted' };
    }
    if (cr.code === 22) {
      return { ok: false, curlExitCode: 22, error: 'HTTP error (curl status 22)' };
    }
    curlCode = cr.code;
    curlErrorMsg = cr.error || (typeof cr.code === 'number' ? `curl failed with exit code ${cr.code}` : String(cr.code));
  } catch (e) {
    curlCode = e?.code || 'ERR';
    curlErrorMsg = String(e?.message || e);
  }

  if (!isLoopback && resolvedProxy.hasEffectiveProxy && curlCode !== 'ENOENT') {
    return { ok: false, error: curlErrorMsg || `curl failed with exit code ${curlCode}` };
  }

  try {
    const res = await fetch(urlStr, {
      redirect: 'follow',
      signal: combineAbortSignals(timeoutSec * 1000, signal),
      headers: { Accept: 'application/json, text/plain;q=0.9, */*;q=0.8' }
    });
    if (!res.ok) {
      return { ok: false, httpStatus: res.status, error: `HTTP ${res.status}` };
    }
    const text = await res.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      return { ok: false, error: 'response_too_large' };
    }
    return { ok: true, text, method: 'node-fetch' };
  } catch (err) {
    const aborted = Boolean(signal?.aborted || err?.name === 'AbortError');
    return { ok: false, ...(aborted ? { aborted: true } : {}), error: String(err?.message || err) };
  }
}

async function resolveGithubLatestTagFallback({
  timeoutSec = 8,
  signal = null,
  proxyInfo = null,
  redirectUrlOverride = null,
  allowLoopbackOrigin = null
} = {}) {
  if (signal?.aborted) return { ok: false, aborted: true, error: 'aborted' };
  const resolvedProxy = proxyInfo || (await resolveUpdateCurlProxyAsync());
  if (signal?.aborted) return { ok: false, aborted: true, error: 'aborted' };

  const targetLatestUrl = redirectUrlOverride || GITHUB_RELEASES_LATEST_URL;
  const isLoopback = isLoopbackHttpUrl(targetLatestUrl);
  let headerTarget = '';
  let curlCode = null;
  try {
    const curlBin = process.platform === 'win32' ? 'curl.exe' : 'curl';
    const curlArgs = ['-sSI', '--connect-timeout', '5', '--max-time', String(timeoutSec)];
    if (isLoopback) curlArgs.push('--noproxy', '*');
    else if (resolvedProxy.proxyUrl) curlArgs.push('--proxy', resolvedProxy.proxyUrl);
    curlArgs.push(targetLatestUrl);
    const cr = await execFileAsync(curlBin, curlArgs, {
      timeoutMs: (timeoutSec + 3) * 1000,
      signal
    });
    if (cr.aborted || signal?.aborted) {
      return { ok: false, aborted: true, error: 'aborted' };
    }
    if (cr.ok && cr.stdout) {
      headerTarget = String(cr.stdout);
    }
    curlCode = cr.code;
  } catch (e) {
    curlCode = e?.code || 'ERR';
  }

  let match = String(headerTarget).match(/\/releases\/tag\/(v?\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?)/i);
  if (!match && (isLoopback || !resolvedProxy.hasEffectiveProxy || curlCode === 'ENOENT')) {
    try {
      const res = await fetch(targetLatestUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: combineAbortSignals(timeoutSec * 1000, signal)
      });
      headerTarget = res.headers?.get?.('location') || res.url || '';
      match = String(headerTarget).match(/\/releases\/tag\/(v?\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?)/i);
    } catch {}
  }

  if (!match) {
    return { ok: false, error: `Unable to resolve GitHub latest tag from ${targetLatestUrl}` };
  }
  const tag = match[1].startsWith('v') ? match[1] : `v${match[1]}`;
  const cleanVer = tag.replace(/^v/i, '');
  const baseRepoUrl = allowLoopbackOrigin ? `${allowLoopbackOrigin}/gh` : GITHUB_REPO_URL;
  const baseR2Url = allowLoopbackOrigin ? `${allowLoopbackOrigin}/r2` : R2_UPDATE_BASE_URL;
  return {
    ok: true,
    source: 'github-releases-redirect',
    manifest: {
      schemaVersion: 1,
      name: 'chuanban-antigravity-theme-patch',
      channel: 'stable',
      version: cleanVer,
      releasedAt: null,
      minNodeVersion: '22.0.0',
      changelog: [],
      coreUpdateBundle: {
        filename: `core-update-v${cleanVer}.zip`,
        sha256: null,
        mirrors: [
          { id: 'github-release', url: `${baseRepoUrl}/releases/download/${tag}/core-update-v${cleanVer}.zip` },
          { id: 'github-release-full', url: `${baseRepoUrl}/releases/download/${tag}/chuanban-antigravity-theme-patch-v${cleanVer}.zip` },
          { id: 'cloudflare-r2', url: `${baseR2Url}/core-update-v${cleanVer}.zip` }
        ]
      },
      fullReleaseUrl: `${GITHUB_REPO_URL}/releases/tag/${tag}`
    }
  };
}

function pickBestManifestResult(results) {
  let best = null;
  for (const item of results) {
    if (!item || !item.manifest || typeof item.manifest.version !== 'string') continue;
    if (!best) {
      best = item;
      continue;
    }
    const cmp = compareFullSemver(item.manifest.version, best.manifest.version);
    if (cmp > 0) {
      best = item;
    } else if (cmp === 0) {
      const tCur = Date.parse(item.manifest.releasedAt || '') || 0;
      const tBest = Date.parse(best.manifest.releasedAt || '') || 0;
      if (tCur > tBest) {
        best = item;
      }
    }
  }
  return best;
}

async function fetchRemoteUpdateMetadata({
  manifestUrlOverride = null,
  requestedVersion = null,
  preferredMirror = null,
  currentVersion = null,
  targetDir = null
} = {}) {
  const loopbackCfg = !manifestUrlOverride && !requestedVersion ? readActiveLoopbackUpdateTestConfig(targetDir) : null;
  const allowLoopbackOrigin = manifestUrlOverride && isLoopbackHttpUrl(manifestUrlOverride)
    ? new URL(manifestUrlOverride).origin
    : loopbackCfg?.origin || null;

  if (requestedVersion) {
    const m = String(requestedVersion).trim().match(/^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?)$/i);
    if (!m) {
      return { ok: false, error: `Invalid --version "${requestedVersion}". Expected format like 6.1.1, v6.1.1, or 6.1.1-rc.1.` };
    }
    const cleanVer = m[1];
    const tag = `v${cleanVer}`;
    if (!manifestUrlOverride) {
      return {
        ok: true,
        allowLoopbackOrigin: null,
        source: 'explicit-version-tag',
        manifest: {
          schemaVersion: 1,
          name: 'chuanban-antigravity-theme-patch',
          channel: 'stable',
          version: cleanVer,
          minNodeVersion: '22.0.0',
          changelog: [],
          coreUpdateBundle: {
            filename: `core-update-v${cleanVer}.zip`,
            sha256: null,
            mirrors: [
              { id: 'cloudflare-r2', url: `${R2_UPDATE_BASE_URL}/core-update-v${cleanVer}.zip` },
              { id: 'github-release', url: `${GITHUB_REPO_URL}/releases/download/${tag}/core-update-v${cleanVer}.zip` },
              { id: 'github-release-full', url: `${GITHUB_REPO_URL}/releases/download/${tag}/chuanban-antigravity-theme-patch-v${cleanVer}.zip` }
            ]
          },
          fullReleaseUrl: `${GITHUB_REPO_URL}/releases/tag/${tag}`
        }
      };
    }
  }

  const baseManifestMirrors = loopbackCfg
    ? [
        { id: 'cloudflare-r2', url: loopbackCfg.r2ManifestUrl },
        { id: 'github-release', url: loopbackCfg.ghManifestUrl }
      ]
    : UPDATE_MANIFEST_MIRRORS;

  const candidateMirrors = manifestUrlOverride
    ? [{ id: 'custom-manifest', url: manifestUrlOverride }]
    : resolveAssetMirrors({ mirrors: baseManifestMirrors, url: baseManifestMirrors[0].url }, { preferredMirror });

  const errors = [];
  if (manifestUrlOverride) {
    const m = candidateMirrors[0];
    if (!isAllowedUpdateUrl(m.url, { allowLoopbackOrigin })) {
      errors.push({ mirror: m.id, url: m.url, error: 'blocked_untrusted_manifest_url' });
      return { ok: false, errors, error: 'Failed to fetch update manifest from custom URL' };
    }
    const res = await fetchTextWithProxyFallback(withManifestCacheBust(m.url), { timeoutSec: 6, maxBytes: 256 * 1024 });
    if (!res.ok) {
      errors.push({ mirror: m.id, url: m.url, error: res.error || `HTTP ${res.httpStatus || 0}` });
      return { ok: false, errors, error: 'Failed to fetch update manifest from custom URL' };
    }
    try {
      const parsed = JSON.parse(String(res.text).replace(/^\uFEFF/, ''));
      if (parsed && typeof parsed === 'object' && typeof parsed.version === 'string' && parsed.coreUpdateBundle) {
        return { ok: true, allowLoopbackOrigin, source: m.id, manifest: parsed, errors };
      }
      errors.push({ mirror: m.id, url: m.url, error: 'invalid_manifest_schema' });
    } catch (parseErr) {
      errors.push({ mirror: m.id, url: m.url, error: `invalid_json: ${parseErr?.message || parseErr}` });
    }
    return { ok: false, errors, error: 'Failed to parse custom update manifest' };
  }

  const proxyInfo = await resolveUpdateCurlProxyAsync();
  const ac = new AbortController();
  const probeManifestMirror = async (m) => {
    if (!isAllowedUpdateUrl(m.url, { allowLoopbackOrigin })) {
      errors.push({ mirror: m.id, url: m.url, error: 'blocked_untrusted_manifest_url' });
      return null;
    }
    const res = await fetchTextWithProxyFallback(withManifestCacheBust(m.url), {
      timeoutSec: 6,
      maxBytes: 256 * 1024,
      signal: ac.signal,
      proxyInfo
    });
    if (!res.ok) {
      if (!res.aborted) {
        errors.push({ mirror: m.id, url: m.url, error: res.error || `HTTP ${res.httpStatus || 0}` });
      }
      return null;
    }
    try {
      const parsed = JSON.parse(String(res.text).replace(/^\uFEFF/, ''));
      if (parsed && typeof parsed === 'object' && typeof parsed.version === 'string' && parsed.coreUpdateBundle) {
        return { ok: true, allowLoopbackOrigin, source: m.id, manifest: parsed };
      }
      errors.push({ mirror: m.id, url: m.url, error: 'invalid_manifest_schema' });
    } catch (parseErr) {
      errors.push({ mirror: m.id, url: m.url, error: `invalid_json: ${parseErr?.message || parseErr}` });
    }
    return null;
  };

  try {
    // 显式传 --mirror 时严格按指定优先级顺序请求（若指定源返回合法新版本或已是最新但无其他更高版本需求，优先尊重 --mirror；若指定源失败或未报新版本则顺延核对备源）
    if (preferredMirror) {
      const collected = [];
      for (const m of candidateMirrors) {
        const res = await probeManifestMirror(m);
        if (res) {
          collected.push(res);
          if (!currentVersion || isUpdateAvailableVersion(currentVersion, res.manifest.version)) {
            break;
          }
        }
      }
      const winner = pickBestManifestResult(collected);
      if (winner) {
        return { ...winner, errors };
      }
    } else {
      // 自动模式：并发探测双源；若先返回源已包含更新版本，给慢源最多 800ms 择优窗口避免墙内死等 6s；若先返回源版本 <= 本地版本（可能命中 CDN 旧缓存），完整等待另一源完成再取最高 SemVer 版本
      const collected = [];
      let graceTimer = null;
      const manifestPromises = candidateMirrors.map((m) =>
        probeManifestMirror(m).then((res) => {
          if (res) {
            collected.push(res);
            if (
              !graceTimer &&
              currentVersion &&
              isUpdateAvailableVersion(currentVersion, res.manifest.version)
            ) {
              graceTimer = setTimeout(() => ac.abort(), 800);
              if (typeof graceTimer.unref === 'function') graceTimer.unref();
            }
          }
          return res;
        })
      );
      await Promise.allSettled(manifestPromises);
      if (graceTimer) clearTimeout(graceTimer);
      const winner = pickBestManifestResult(collected);
      if (winner) {
        ac.abort();
        return { ...winner, errors };
      }
    }

    const ghFallback = await resolveGithubLatestTagFallback({
      timeoutSec: 6,
      proxyInfo,
      redirectUrlOverride: loopbackCfg?.ghLatestRedirectUrl || null,
      allowLoopbackOrigin
    }).catch(() => null);
    if (ghFallback && ghFallback.ok) {
      return {
        ok: true,
        allowLoopbackOrigin,
        source: ghFallback.source,
        manifest: ghFallback.manifest,
        errors
      };
    }
    if (ghFallback && ghFallback.error && !ghFallback.aborted) {
      errors.push({ mirror: 'github-releases-redirect', error: ghFallback.error });
    }
    return { ok: false, errors, error: 'Failed to fetch update manifest from all official sources' };
  } finally {
    ac.abort();
  }
}

function inspectZipEntriesSafe(zipPath) {
  if (process.platform === 'win32') {
    const cfgTmp = path.join(os.tmpdir(), `ag-ziplist-cfg-${process.pid}-${Date.now()}.json`);
    try {
      fs.writeFileSync(cfgTmp, JSON.stringify({ zip: path.resolve(zipPath) }), 'utf8');
      const psScript = [
        '$ErrorActionPreference = "Stop"',
        'Add-Type -AssemblyName System.IO.Compression.FileSystem',
        `$cfg = Get-Content -LiteralPath '${cfgTmp.replace(/'/g, "''")}' -Raw -Encoding UTF8 | ConvertFrom-Json`,
        '$zr = [System.IO.Compression.ZipFile]::OpenRead([string]$cfg.zip)',
        '$names = New-Object System.Collections.Generic.List[string]',
        'try { foreach ($e in $zr.Entries) { $names.Add([string]$e.FullName) } } finally { $zr.Dispose() }',
        '$names | ConvertTo-Json -Compress'
      ].join('\n');
      const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript], {
        encoding: 'utf8',
        windowsHide: true,
        maxBuffer: 5 * 1024 * 1024
      });
      if (r.status !== 0) return { ok: false, reason: 'zip_open_failed', error: (r.stderr || r.stdout || '').trim().slice(0, 240) };
      const parsed = JSON.parse(String(r.stdout || '[]').trim() || '[]');
      const entries = Array.isArray(parsed) ? parsed : [parsed];
      for (const entry of entries) {
        const norm = String(entry || '');
        if (!norm || norm.includes('\0') || norm.startsWith('/') || norm.startsWith('\\') || /^[a-zA-Z]:/.test(norm)) {
          return { ok: false, reason: 'unsafe_zip_entry_path', entry: norm };
        }
        const parts = norm.split(/[\\/]+/);
        if (parts.some((p) => p === '..')) {
          return { ok: false, reason: 'zip_slip_traversal_detected', entry: norm };
        }
      }
      return { ok: true, count: entries.length };
    } catch (err) {
      return { ok: false, reason: 'zip_inspect_error', error: String(err?.message || err) };
    } finally {
      try {
        if (fs.existsSync(cfgTmp)) fs.unlinkSync(cfgTmp);
      } catch {}
    }
  }

  const r = spawnSync('unzip', ['-Z1', zipPath], { encoding: 'utf8', maxBuffer: 5 * 1024 * 1024 });
  if (r.status !== 0) return { ok: false, reason: 'zip_list_failed', error: (r.stderr || '').trim().slice(0, 240) };
  const entries = String(r.stdout || '').split(/\r?\n/).filter(Boolean);
  for (const entry of entries) {
    if (entry.includes('\0') || entry.startsWith('/') || entry.startsWith('\\') || /^[a-zA-Z]:/.test(entry)) {
      return { ok: false, reason: 'unsafe_zip_entry_path', entry };
    }
    const parts = entry.split(/[\\/]+/);
    if (parts.some((p) => p === '..')) {
      return { ok: false, reason: 'zip_slip_traversal_detected', entry };
    }
  }
  return { ok: true, count: entries.length };
}

function inspectExtractedTreeSafe(rootDir) {
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      const st = fs.lstatSync(full);
      if (st.isSymbolicLink()) {
        return { ok: false, reason: 'symlink_detected_in_archive', entry: path.relative(rootDir, full) };
      }
      if (st.isDirectory()) {
        const sub = walk(full);
        if (!sub.ok) return sub;
      }
    }
    return { ok: true };
  };
  try {
    if (!fs.existsSync(rootDir)) return { ok: false, reason: 'extracted_dir_missing' };
    return walk(rootDir);
  } catch (err) {
    return { ok: false, reason: 'extracted_tree_scan_error', error: String(err?.message || err) };
  }
}

function locateStagedBundleRoot(unpackedDir) {
  const isRoot = (dir) =>
    fs.existsSync(path.join(dir, 'install.mjs')) &&
    fs.existsSync(path.join(dir, 'core', 'manifest.json')) &&
    fs.existsSync(path.join(dir, 'core', 'daemon.mjs'));
  if (isRoot(unpackedDir)) return unpackedDir;
  for (const child of fs.readdirSync(unpackedDir, { withFileTypes: true })) {
    if (!child.isDirectory()) continue;
    const candidate = path.join(unpackedDir, child.name);
    if (isRoot(candidate)) return candidate;
  }
  return null;
}

function semverSatisfiesMin(currentVer, minVer) {
  const cur = extractBaseSemverTuple(currentVer);
  const min = extractBaseSemverTuple(minVer);
  if (!cur || !min) return true;
  return compareSemverTuples(cur, min) >= 0;
}

const INSIDERS_TIMESTAMP_VER_RE = /^1\.0\.(20\d{12})(?:\.\d+)?(?:[-+].*)?$/;
const DEFAULT_MIN_INSIDERS_BUILD = '20261101000000';

function normalizeInsidersBuildFloor(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  return /^\d{14}$/.test(s) ? s : null;
}

function isHostAppVersionCompatible(hostVer, minVer, minInsidersBuild = null, channel = null) {
  if (!minVer || !hostVer) return true;
  const raw = String(hostVer).trim();
  if (!raw) return true;
  const insidersMatch = raw.match(INSIDERS_TIMESTAMP_VER_RE);
  if (insidersMatch) {
    const floor = normalizeInsidersBuildFloor(minInsidersBuild) || DEFAULT_MIN_INSIDERS_BUILD;
    return insidersMatch[1] >= floor;
  }
  // Fail-open for unrecognized non-semver Insiders version schemes instead of comparing against Stable semver floor
  if (channel === 'insiders' && !/^(?:[2-9]|\d{2,})\.\d+/.test(raw)) {
    return true;
  }
  return semverSatisfiesMin(raw, minVer);
}

function evaluateHostAppCompatibility({
  channel = 'auto',
  channelVersions = null,
  activeChannels = [],
  fallbackVersion = null,
  minAntigravityVersion = null,
  minInsidersBuild = null
} = {}) {
  const normChannel = channel === 'stable' || channel === 'insiders' ? channel : 'auto';
  const versions = channelVersions && typeof channelVersions === 'object' ? channelVersions : {};
  const checkSingle = (ch, ver) => ({
    channel: ch,
    version: ver || null,
    compatible: isHostAppVersionCompatible(ver, minAntigravityVersion, minInsidersBuild, ch)
  });

  if (normChannel === 'stable' || normChannel === 'insiders') {
    const explicitVer = versions[normChannel] || null;
    if (explicitVer) return checkSingle(normChannel, explicitVer);
    const hasProbe = Object.prototype.hasOwnProperty.call(versions, normChannel);
    return checkSingle(normChannel, hasProbe ? null : fallbackVersion);
  }

  const installed = ['stable', 'insiders'].filter((ch) => Boolean(versions[ch]));
  if (installed.length === 0) {
    return checkSingle('auto', fallbackVersion);
  }
  const activeSet = new Set(Array.isArray(activeChannels) ? activeChannels : []);
  const running = installed.filter((ch) => activeSet.has(ch));
  const targetChannels = running.length > 0 ? running : installed;
  const checks = targetChannels.map((ch) => checkSingle(ch, versions[ch]));
  // Shared core/ must be safe for all targeted channels (all running channels, or all installed channels when idle)
  return checks.find((c) => !c.compatible) || checks[0];
}

function formatHostIncompatibleError(version, minAntigravityVersion, minInsidersBuild = null, targetVersion = null) {
  const raw = String(version || '').trim();
  const suffix = targetVersion ? ` for v${targetVersion}` : '';
  if (INSIDERS_TIMESTAMP_VER_RE.test(raw)) {
    const floor = normalizeInsidersBuildFloor(minInsidersBuild) || DEFAULT_MIN_INSIDERS_BUILD;
    return `Antigravity Insiders build >= ${floor} required${suffix} (current: ${raw})`;
  }
  return `Antigravity >= ${minAntigravityVersion} required${suffix} (current: ${raw || 'unknown'})`;
}

function resolveEffectiveUpdateChannel(targetDir) {
  const explicit = getArg('--channel', null);
  if (explicit === 'stable' || explicit === 'insiders' || explicit === 'auto') return explicit;
  try {
    const cfgPath = path.join(targetDir, 'user', 'config.json');
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, ''));
      if (cfg?.channel === 'stable' || cfg?.channel === 'insiders' || cfg?.channel === 'auto') {
        return cfg.channel;
      }
    }
  } catch {}
  return 'auto';
}

function isUpgradeLockPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) return false;
  let exists = false;
  try {
    process.kill(pid, 0);
    exists = true;
  } catch (err) {
    if (err && err.code === 'EPERM') exists = true;
  }
  if (!exists) return false;
  if (process.platform === 'win32') {
    try {
      const r = spawnSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 4000
      });
      if (r.status === 0) {
        return String(r.stdout || '').toLowerCase().includes('node.exe');
      }
    } catch {}
  }
  return true;
}

function acquireUpgradeLock(targetDir) {
  const cacheDir = path.join(targetDir, '.cache');
  const lockPath = path.join(cacheDir, 'upgrade.lock');
  fs.mkdirSync(cacheDir, { recursive: true });
  const startedAt = new Date().toISOString();
  const buildPayload = (phase) => `${JSON.stringify({ pid: process.pid, phase, startedAt })}\n`;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(lockPath, 'wx');
      try {
        fs.writeFileSync(fd, buildPayload('download'), 'utf8');
      } finally {
        fs.closeSync(fd);
      }
      let released = false;
      const setPhase = (nextPhase) => {
        if (released) return;
        const tmpLock = `${lockPath}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        try {
          fs.writeFileSync(tmpLock, buildPayload(nextPhase), 'utf8');
          atomicRenameWithWinRetrySync(tmpLock, lockPath);
        } catch {
          try {
            if (fs.existsSync(tmpLock)) fs.unlinkSync(tmpLock);
          } catch {}
        }
      };
      const release = () => {
        if (released) return;
        released = true;
        try {
          if (!fs.existsSync(lockPath)) return;
          const raw = fs.readFileSync(lockPath, 'utf8');
          const parsed = JSON.parse(raw);
          if (Number(parsed?.pid) === process.pid) {
            fs.unlinkSync(lockPath);
          }
        } catch {}
      };
      return { ok: true, lockPath, setPhase, release };
    } catch (err) {
      if (!err || err.code !== 'EEXIST') {
        return { ok: false, error: `Failed to acquire upgrade lock: ${err?.message || err}` };
      }
      let holderPid = 0;
      let holderStartedAt = null;
      let stale = false;
      try {
        const st = fs.statSync(lockPath);
        const ageMs = Date.now() - st.mtimeMs;
        try {
          const parsed = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
          holderPid = Number(parsed?.pid) || 0;
          holderStartedAt = typeof parsed?.startedAt === 'string' ? parsed.startedAt : null;
        } catch {
          holderPid = 0;
        }
        if (holderPid > 0) {
          const alive = isUpgradeLockPidAlive(holderPid);
          stale = !alive || ageMs > 15 * 60 * 1000;
        } else {
          stale = ageMs > 10000;
        }
      } catch {
        stale = true;
      }
      if (!stale || attempt > 0) {
        return {
          ok: false,
          pid: holderPid || null,
          startedAt: holderStartedAt,
          error: holderPid
            ? `Another upgrade process is already running (PID ${holderPid})`
            : 'Another upgrade process is already running'
        };
      }
      try {
        fs.unlinkSync(lockPath);
      } catch {}
    }
  }
  return { ok: false, error: 'Another upgrade process is already running' };
}

async function runUpgrade() {
  const checkOnly = hasFlag('--check') || hasFlag('--dry-run');
  const force = hasFlag('--force');
  const requestedVersion = getArg('--version', null);
  const preferredMirror = getArg('--mirror', null);
  const manifestUrlOverride = getArg('--manifest-url', null);
  const defaultTarget = resolveGlobalInstallDir();
  const targetDir = path.resolve(getArg('--target-dir', resolveDefaultTargetDir()));
  const isCustomSandboxTarget =
    hasFlag('--target-dir') && !isSameTargetPath(targetDir, defaultTarget) && !hasFlag('--register-service');

  const currentManifest = readInstalledCoreManifest(targetDir);
  if (!currentManifest || !currentManifest.version) {
    console.error(`[ERROR] No valid installation found at ${targetDir} (missing core/manifest.json). Run "node install.mjs install" first.`);
    process.exit(1);
  }
  const fromVersion = String(currentManifest.version);
  const preUpgradeManifestPath = path.join(targetDir, 'core', 'manifest.json');
  const preUpgradeManifestSha = fs.existsSync(preUpgradeManifestPath) ? sha256File(preUpgradeManifestPath) : null;
  const existingCache = readUpdateCheckCache(targetDir) || {};

  const remote = await fetchRemoteUpdateMetadata({
    manifestUrlOverride,
    requestedVersion,
    preferredMirror,
    currentVersion: fromVersion,
    targetDir
  });
  if (!remote.ok || !remote.manifest) {
    console.error(JSON.stringify({ ok: false, currentVersion: fromVersion, error: remote.error, errors: remote.errors || [] }, null, 2));
    process.exit(1);
  }

  const remoteManifest = remote.manifest;
  if (
    remoteManifest.name &&
    currentManifest.name &&
    String(remoteManifest.name).trim() !== String(currentManifest.name).trim()
  ) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          step: 'package_mismatch',
          expectedName: currentManifest.name,
          actualName: remoteManifest.name,
          error: `Remote update package name mismatch: expected "${currentManifest.name}", got "${remoteManifest.name}"`
        },
        null,
        2
      )
    );
    process.exit(1);
  }
  const toVersion = String(remoteManifest.version || '').replace(/^v/i, '');
  const MIN_HOT_UPGRADE_TARGET_VERSION = '6.0.7';
  if (requestedVersion && !semverSatisfiesMin(toVersion, MIN_HOT_UPGRADE_TARGET_VERSION) && !force) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          step: 'downgrade_unsupported',
          requestedVersion: toVersion,
          minSupportedTargetVersion: MIN_HOT_UPGRADE_TARGET_VERSION,
          error: `Target v${toVersion} predates two-phase hot upgrade (< v${MIN_HOT_UPGRADE_TARGET_VERSION}). Use "node install.mjs rollback" or full repository "install" instead.`
        },
        null,
        2
      )
    );
    process.exit(1);
  }
  const semverNewer = isUpdateAvailableVersion(fromVersion, toVersion);
  const requiredMinAgVersion =
    typeof remoteManifest.minAntigravityVersion === 'string' && remoteManifest.minAntigravityVersion.trim()
      ? remoteManifest.minAntigravityVersion.trim()
      : null;
  const requiredMinInsidersBuild = normalizeInsidersBuildFloor(remoteManifest.minInsidersBuild);
  const requiredMinNodeVersion =
    typeof remoteManifest.minNodeVersion === 'string' && remoteManifest.minNodeVersion.trim()
      ? remoteManifest.minNodeVersion.trim()
      : '22.0.0';

  const effectiveChannel = resolveEffectiveUpdateChannel(targetDir);
  const hostEnv = requiredMinAgVersion || !checkOnly ? await detectEnvironment(effectiveChannel) : null;
  const activeHostChannels = Array.isArray(hostEnv?.runningProcesses)
    ? hostEnv.runningProcesses.map((p) => p.channel)
    : [];
  const hostEval = evaluateHostAppCompatibility({
    channel: effectiveChannel,
    channelVersions: hostEnv?.channelVersions || null,
    activeChannels: activeHostChannels,
    fallbackVersion: hostEnv?.appVersion || null,
    minAntigravityVersion: requiredMinAgVersion,
    minInsidersBuild: requiredMinInsidersBuild
  });
  const hostAppVersion = hostEval.version;
  const hostVersionCompatible = hostEval.compatible;
  const nodeVersionCompatible = semverSatisfiesMin(process.versions.node, requiredMinNodeVersion);
  const incompatibleHost = Boolean(semverNewer && !hostVersionCompatible);
  const incompatibleNode = Boolean(semverNewer && !nodeVersionCompatible);
  const updateAvailable = Boolean(semverNewer && hostVersionCompatible && nodeVersionCompatible);

  const candidateReleaseUrl = remoteManifest.fullReleaseUrl || `${GITHUB_REPO_URL}/releases/tag/v${toVersion}`;
  const releaseUrl = isAllowedUpdateUrl(candidateReleaseUrl, { allowLoopbackOrigin: remote.allowLoopbackOrigin })
    ? candidateReleaseUrl
    : `${GITHUB_REPO_URL}/releases/tag/v${toVersion}`;

  const preUpgradeCacheSnapshot = {
    checkedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    source: remote.source,
    currentVersion: fromVersion,
    latestVersion: toVersion,
    updateAvailable,
    minAntigravityVersion: requiredMinAgVersion,
    ...(requiredMinInsidersBuild ? { minInsidersBuild: requiredMinInsidersBuild } : {}),
    minNodeVersion: requiredMinNodeVersion,
    hostAppVersion,
    incompatibleHost,
    incompatibleNode,
    dismissedVersion: checkOnly || !updateAvailable ? null : existingCache.dismissedVersion || null,
    changelog: Array.isArray(remoteManifest.changelog) ? remoteManifest.changelog : [],
    bundleBytes: Number(remoteManifest.coreUpdateBundle?.bytes || 0) || null,
    releaseUrl
  };
  writeUpdateCheckCache(targetDir, preUpgradeCacheSnapshot);

  if (checkOnly) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          checkOnly: true,
          targetDir,
          channel: effectiveChannel,
          currentVersion: fromVersion,
          latestVersion: toVersion,
          updateAvailable,
          incompatibleHost,
          incompatibleNode,
          hostAppVersion,
          minAntigravityVersion: requiredMinAgVersion,
          ...(requiredMinInsidersBuild ? { minInsidersBuild: requiredMinInsidersBuild } : {}),
          minNodeVersion: requiredMinNodeVersion,
          upgraded: false,
          source: remote.source,
          changelog: remoteManifest.changelog || [],
          releaseUrl
        },
        null,
        2
      )
    );
    return;
  }

  if ((semverNewer || requestedVersion || force) && !hostVersionCompatible && !force) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          step: 'antigravity_version',
          currentVersion: fromVersion,
          latestVersion: toVersion,
          hostAppVersion,
          minAntigravityVersion: requiredMinAgVersion,
          ...(requiredMinInsidersBuild ? { minInsidersBuild: requiredMinInsidersBuild } : {}),
          error: formatHostIncompatibleError(hostAppVersion, requiredMinAgVersion, requiredMinInsidersBuild, toVersion)
        },
        null,
        2
      )
    );
    process.exit(1);
  }

  if ((semverNewer || requestedVersion || force) && !nodeVersionCompatible && !force) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          step: 'node_version',
          currentVersion: fromVersion,
          latestVersion: toVersion,
          minNodeVersion: requiredMinNodeVersion,
          error: `Node.js >= ${requiredMinNodeVersion} required for v${toVersion} (current: ${process.versions.node})`
        },
        null,
        2
      )
    );
    process.exit(1);
  }

  if (!updateAvailable && !force && !requestedVersion) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          checkOnly: false,
          targetDir,
          currentVersion: fromVersion,
          latestVersion: toVersion,
          updateAvailable: false,
          hostAppVersion,
          minAntigravityVersion: requiredMinAgVersion,
          upgraded: false,
          source: remote.source,
          changelog: remoteManifest.changelog || [],
          releaseUrl
        },
        null,
        2
      )
    );
    return;
  }

  const candidateBundles = [];
  for (const b of [remoteManifest.coreUpdateBundle, remoteManifest.fullBundle]) {
    if (!b || !Array.isArray(b.mirrors) || b.mirrors.length === 0) continue;
    if (candidateBundles.some((x) => x.filename && b.filename && x.filename === b.filename)) continue;
    const trusted = b.mirrors.filter(
      (m) => m && m.url && isAllowedUpdateUrl(m.url, { allowLoopbackOrigin: remote.allowLoopbackOrigin })
    );
    if (trusted.length > 0) {
      candidateBundles.push({ spec: b, trustedMirrors: trusted });
    }
  }
  if (candidateBundles.length === 0) {
    const rawMirrors = [
      ...(remoteManifest.coreUpdateBundle?.mirrors || []),
      ...(remoteManifest.fullBundle?.mirrors || [])
    ];
    if (rawMirrors.length === 0) {
      console.error('[ERROR] Remote manifest has no downloadable update bundle mirrors.');
      process.exit(1);
    }
    console.error(
      JSON.stringify(
        {
          ok: false,
          error: 'No trusted update bundle URL matched official domain whitelist',
          rejectedUrls: rawMirrors.map((m) => m?.url).filter(Boolean)
        },
        null,
        2
      )
    );
    process.exit(1);
  }

  const lock = acquireUpgradeLock(targetDir);
  if (!lock.ok) {
    console.error(
      JSON.stringify(
        {
          ok: false,
          step: 'lock',
          error: lock.error,
          ...(lock.pid ? { holderPid: lock.pid } : {}),
          ...(lock.startedAt ? { holderStartedAt: lock.startedAt } : {})
        },
        null,
        2
      )
    );
    process.exit(1);
  }
  const releaseLockOnce = () => {
    lock.release();
  };
  process.once('exit', releaseLockOnce);

  const stagingRoot = path.join(targetDir, '.cache', 'staging', `upgrade-v${toVersion}-${process.pid}-${Date.now()}`);
  const unpackedDir = path.join(stagingRoot, 'unpacked');
  const cleanupStaging = () => {
    try {
      fs.rmSync(stagingRoot, { recursive: true, force: true });
    } catch {}
  };

  let backupInstallScriptPath = null;
  const restoreInstallScriptBackup = () => {
    if (backupInstallScriptPath && fs.existsSync(backupInstallScriptPath)) {
      try {
        fs.copyFileSync(backupInstallScriptPath, path.join(targetDir, 'install.mjs'));
      } catch {}
    }
  };

  const writeLastUpgradeResult = (payload) => {
    const cacheDir = path.join(targetDir, '.cache');
    const resultPath = path.join(cacheDir, 'last-upgrade-result.json');
    const tmpPath = `${resultPath}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    try {
      fs.mkdirSync(cacheDir, { recursive: true });
      fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
      atomicRenameWithWinRetrySync(tmpPath, resultPath);
    } catch {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {}
    }
  };

  let winDaemonStopped = false;
  const restoreWindowsDaemonIfNeeded = () => {
    if (!winDaemonStopped || isCustomSandboxTarget || process.platform !== 'win32') return;
    winDaemonStopped = false;
    const realDaemon = path.join(targetDir, 'core', 'daemon.mjs');
    const wrapperDaemon = path.join(os.homedir(), '.gemini', 'antigravity', 'scripts', 'antigravity-font-daemon.mjs');
    let restartedViaTask = false;
    try {
      const r = spawnSync('schtasks', ['/Run', '/TN', 'AntigravityThemeDaemon'], {
        stdio: 'ignore',
        windowsHide: true
      });
      restartedViaTask = r.status === 0;
    } catch {}
    if (!restartedViaTask) {
      try {
        const entryScript = fs.existsSync(wrapperDaemon) ? wrapperDaemon : realDaemon;
        if (fs.existsSync(entryScript)) {
          const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', entryScript], {
            cwd: os.homedir(),
            detached: true,
            stdio: 'ignore',
            windowsHide: true
          });
          child.unref();
        }
      } catch {}
    }
  };

  const extractHandoffStderrSummary = (rawStderr) => {
    const text = String(rawStderr || '').trim();
    if (!text) return '';
    const lastBrace = text.lastIndexOf('}');
    if (lastBrace >= 0) {
      let openPos = text.lastIndexOf('\n{', lastBrace);
      openPos = openPos >= 0 ? openPos + 1 : text.startsWith('{') ? 0 : -1;
      if (openPos >= 0) {
        try {
          const parsed = JSON.parse(text.slice(openPos, lastBrace + 1));
          const jsonMsg =
            (typeof parsed?.error === 'string' && parsed.error.trim()) ||
            (typeof parsed?.reason === 'string' && parsed.reason.trim()) ||
            '';
          if (jsonMsg) return jsonMsg;
        } catch {}
      }
    }
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    for (let i = lines.length - 1; i >= 0; i--) {
      if (/^(?:\[ERROR\]|[A-Za-z]*Error(?:\s*\[[A-Z0-9_]+\])?:)/.test(lines[i])) return lines[i];
    }
    for (let i = lines.length - 1; i >= 0; i--) {
      if (
        !/^at\s+/.test(lines[i]) &&
        !/^Node\.js\s+v\d/i.test(lines[i]) &&
        lines[i] !== '^' &&
        !/^[{}[\],]+$/.test(lines[i])
      ) {
        return lines[i];
      }
    }
    return lines[lines.length - 1] || '';
  };

  let handoffAttempted = false;
  let wrotePostUpgradeCache = false;
  const rollbackCoreAndInstallScriptIfModified = () => {
    restoreInstallScriptBackup();
    if (!handoffAttempted) return true;
    let rollbackOk = false;
    try {
      const postIntegrityNow = verifyCoreIntegrity(targetDir);
      const installedNow = readInstalledCoreManifest(targetDir)?.version || null;
      const postManifestSha = fs.existsSync(preUpgradeManifestPath) ? sha256File(preUpgradeManifestPath) : null;
      const coreWasModified =
        !postIntegrityNow.ok ||
        installedNow !== fromVersion ||
        (preUpgradeManifestSha && postManifestSha !== preUpgradeManifestSha);
      if (!coreWasModified) return true;
      const rbTarget = path.join(targetDir, 'install.mjs');
      const rbArgs = [rbTarget, 'rollback', '--target-dir', targetDir];
      if (!isCustomSandboxTarget) {
        rbArgs.push('--register-service', '--skip-service-restart');
      }
      const rbRes = spawnSync(process.execPath, rbArgs, { encoding: 'utf8', windowsHide: true });
      rollbackOk = rbRes.status === 0;
    } catch {}
    return rollbackOk;
  };
  try {
    fs.mkdirSync(stagingRoot, { recursive: true });
    const failPreHandoff = (step, errorMsg, extra = {}) => {
      writeLastUpgradeResult({
        ts: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
        ok: false,
        fromVersion,
        attemptedVersion: toVersion,
        rolledBack: false,
        error: String(errorMsg || step).slice(0, 180)
      });
      cleanupStaging();
      releaseLockOnce();
      console.error(JSON.stringify({ ok: false, step, error: errorMsg, ...extra }, null, 2));
      process.exit(1);
    };

    let dlRes = null;
    const bundleFailures = [];
    for (let bIdx = 0; bIdx < candidateBundles.length; bIdx++) {
      const { spec: bundleSpec, trustedMirrors } = candidateBundles[bIdx];
      const downloadAssetSpec = {
        id: bIdx === 0 ? `core-update-v${toVersion}` : `full-bundle-v${toVersion}`,
        filename: bundleSpec.filename || `core-update-v${toVersion}.zip`,
        url: trustedMirrors[0].url,
        mirrors: trustedMirrors,
        kind: 'zip',
        minBytes: 32 * 1024,
        sha256: bundleSpec.sha256 || null,
        timeoutSec: 60
      };
      const curDl = await downloadFontAsset(downloadAssetSpec, stagingRoot, {
        force: true,
        preferredMirror
      });
      if (curDl.ok && curDl.filePath) {
        dlRes = curDl;
        break;
      }
      bundleFailures.push(curDl);
      if (bIdx + 1 < candidateBundles.length) {
        console.error(
          `[Upgrade] Primary bundle "${downloadAssetSpec.filename}" failed verification, falling back to verified full bundle...`
        );
      }
    }
    if (!dlRes || !dlRes.ok || !dlRes.filePath) {
      const lastFailure = bundleFailures[bundleFailures.length - 1] || {};
      const attemptReasons = (bundleFailures[0]?.attempts || lastFailure.attempts || [])
        .map((a) => `${a.mirror || 'mirror'}: ${a.reason || a.error || 'failed'}`)
        .join(', ');
      const dlErrMsg = attemptReasons
        ? `Failed to download verified update package (${attemptReasons})`
        : 'Failed to download verified update package';
      failPreHandoff('download', dlErrMsg, {
        details: bundleFailures.length === 1 ? bundleFailures[0] : bundleFailures
      });
    }

    const zipCheck = inspectZipEntriesSafe(dlRes.filePath);
    if (!zipCheck.ok) {
      failPreHandoff('zip_security_check', zipCheck.error || zipCheck.reason || 'Unsafe zip archive', zipCheck);
    }

    const extractRes = extractZipArchive(dlRes.filePath, unpackedDir);
    if (!extractRes.ok) {
      failPreHandoff('extract', extractRes.error || 'Failed to extract update archive', extractRes);
    }

    const treeCheck = inspectExtractedTreeSafe(unpackedDir);
    if (!treeCheck.ok) {
      failPreHandoff('extracted_tree_security_check', treeCheck.error || treeCheck.reason || 'Unsafe extracted tree', treeCheck);
    }

    const stagedRoot = locateStagedBundleRoot(unpackedDir);
    if (!stagedRoot) {
      failPreHandoff('locate_bundle', 'Extracted archive does not contain install.mjs + core/');
    }

    const stagedIntegrity = verifyCoreIntegrity(stagedRoot);
    const stagedManifest = readInstalledCoreManifest(stagedRoot);
    if (!stagedIntegrity.ok || !stagedManifest || !stagedManifest.name) {
      failPreHandoff('staged_integrity', 'Staged package failed core manifest SHA-256 verification', { stagedIntegrity });
    }
    if (
      currentManifest.name &&
      String(stagedManifest.name).trim() !== String(currentManifest.name).trim()
    ) {
      failPreHandoff(
        'package_mismatch',
        `Staged update package name mismatch: expected "${currentManifest.name}", got "${stagedManifest.name}"`,
        { expectedName: currentManifest.name, actualName: stagedManifest.name }
      );
    }
    if (String(stagedManifest.version).replace(/^v/i, '') !== toVersion) {
      failPreHandoff(
        'version_mismatch',
        `Staged package version mismatch: expected "${toVersion}", got "${stagedManifest.version}"`,
        { expected: toVersion, actual: stagedManifest.version }
      );
    }
    if (!semverSatisfiesMin(process.versions.node, stagedManifest.minNodeVersion || '22.0.0') && !force) {
      cleanupStaging();
      console.error(
        JSON.stringify(
          {
            ok: false,
            step: 'node_version',
            error: `Node.js >= ${stagedManifest.minNodeVersion} required for v${toVersion} (current: ${process.versions.node})`
          },
          null,
          2
        )
      );
      process.exit(1);
    }

    const stagedMinAgVersion =
      typeof stagedManifest.minAntigravityVersion === 'string' && stagedManifest.minAntigravityVersion.trim()
        ? stagedManifest.minAntigravityVersion.trim()
        : requiredMinAgVersion;
    const stagedMinInsidersBuild =
      normalizeInsidersBuildFloor(stagedManifest.minInsidersBuild) || requiredMinInsidersBuild;
    const stagedHostEval = evaluateHostAppCompatibility({
      channel: effectiveChannel,
      channelVersions: hostEnv?.channelVersions || null,
      activeChannels: activeHostChannels,
      fallbackVersion: hostAppVersion,
      minAntigravityVersion: stagedMinAgVersion,
      minInsidersBuild: stagedMinInsidersBuild
    });
    if (!stagedHostEval.compatible && !force) {
      cleanupStaging();
      console.error(
        JSON.stringify(
          {
            ok: false,
            step: 'antigravity_version',
            hostAppVersion: stagedHostEval.version,
            minAntigravityVersion: stagedMinAgVersion,
            ...(stagedMinInsidersBuild ? { minInsidersBuild: stagedMinInsidersBuild } : {}),
            error: formatHostIncompatibleError(
              stagedHostEval.version,
              stagedMinAgVersion,
              stagedMinInsidersBuild,
              toVersion
            )
          },
          null,
          2
        )
      );
      process.exit(1);
    }

    let patchEnabledExpected = true;
    try {
      const userCfgPath = path.join(targetDir, 'user', 'config.json');
      if (fs.existsSync(userCfgPath)) {
        const userCfgBefore = JSON.parse(fs.readFileSync(userCfgPath, 'utf8'));
        patchEnabledExpected = userCfgBefore?.enabled !== false;
      }
    } catch {}

    let preUpgradeLiveReachable = false;
    if (!isCustomSandboxTarget) {
      const preEnv = hostEnv || (await detectEnvironment('auto'));
      const preLive = await inspectLiveWindow(preEnv);
      preUpgradeLiveReachable = Boolean(preLive.reachable);
    }

    const currentInstallScript = path.join(targetDir, 'install.mjs');
    if (fs.existsSync(currentInstallScript)) {
      const backupsDir = path.join(targetDir, 'backups');
      fs.mkdirSync(backupsDir, { recursive: true });
      backupInstallScriptPath = path.join(backupsDir, 'install.mjs.prev');
      fs.copyFileSync(currentInstallScript, backupInstallScriptPath);
    }

    // 进入本地替换提交阶段：通知守护进程看门狗严禁中途 SIGKILL，同时挂起旧守护进程 2.5s sync 抢注与 Win32 PT5M 保活抢锁
    lock.setPhase?.('commit');

    // 仅 Windows 提前停守护进程释放 NTFS 文件锁；macOS(launchd)/Linux(systemd) 依托 upgrade.lock 暂停旧守护重注，待阶段 C 再原子重启服务
    if (!isCustomSandboxTarget && process.platform === 'win32') {
      winDaemonStopped = true;
      stopRunningDaemonProcesses();
    }

    // 阶段 A（Bootstrap Handoff）：由暂存区新版 install.mjs 替换 core/ 并执行 --once 单次重注，暂不重启后台服务（防止提前杀死父守护进程）
    const handoffArgs = [path.join(stagedRoot, 'install.mjs'), 'install', '--target-dir', targetDir];
    if (!isCustomSandboxTarget) {
      handoffArgs.push('--register-service', '--skip-service-restart');
    }
    handoffAttempted = true;
    const handoffRes = spawnSync(process.execPath, handoffArgs, {
      cwd: stagedRoot,
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: 10 * 1024 * 1024
    });

    // 阶段 B：校验磁盘 core/ SHA-256 与全部已打开实机宿主页真实注入版本号（仅当阶段 A 正常完成时执行实机验活，防止阶段 A 自身报错被掩盖为版本未推进）
    const postIntegrity = verifyCoreIntegrity(targetDir);
    let postLiveOk = true;
    let postLiveReport = null;
    let postLiveReason = null;
    if (!isCustomSandboxTarget && preUpgradeLiveReachable && handoffRes.status === 0 && postIntegrity.ok) {
      const postEnv = await detectEnvironment('auto');
      postLiveReport = await inspectLiveWindow(postEnv);
      if (!postLiveReport.reachable) {
        postLiveOk = false;
        postLiveReason = 'Live Antigravity CDP window became unreachable after staging';
      } else {
        const pagesToVerify =
          Array.isArray(postLiveReport.hostPages) && postLiveReport.hostPages.length > 0
            ? postLiveReport.hostPages
            : postLiveReport.state
              ? [{ targetId: postLiveReport.targetId, title: postLiveReport.title, state: postLiveReport.state }]
              : [];
        const escapedLiveTargetVer = toVersion.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const exactLiveVerRe = new RegExp(`-v${escapedLiveTargetVer}(?:-en)?-(?:stable|insiders)-[0-9a-f]{8}(?:-disabled)?$`, 'i');
        for (const hp of pagesToVerify) {
          const liveVer = String(hp.state?.version || '');
          const hasTargetVer = exactLiveVerRe.test(liveVer);
          if (!hasTargetVer) {
            postLiveOk = false;
            postLiveReason = `Live window (${hp.targetId || 'page'}) runtime did not advance to v${toVersion} (reported: ${liveVer || 'none'})`;
            break;
          }
          if (patchEnabledExpected) {
            if (!hp.state?.hasStyle || liveVer.endsWith('-disabled')) {
              postLiveOk = false;
              postLiveReason = `Live window (${hp.targetId || 'page'}) missing active theme style after upgrade`;
              break;
            }
          } else if (!liveVer.endsWith('-disabled')) {
            postLiveOk = false;
            postLiveReason = `Expected disabled runtime marker for v${toVersion} on ${hp.targetId || 'page'} (got: ${liveVer})`;
            break;
          }
        }
      }
    }

    if (handoffRes.status !== 0 || !postIntegrity.ok || !postLiveOk) {
      writeUpdateCheckCache(targetDir, preUpgradeCacheSnapshot);
      wrotePostUpgradeCache = false;
      const rollbackOk = rollbackCoreAndInstallScriptIfModified();
      const handoffSpawnErr = handoffRes.error ? String(handoffRes.error.message || handoffRes.error) : '';
      const failSummary =
        postLiveReason ||
        (handoffRes.status !== 0 ? extractHandoffStderrSummary(handoffRes.stderr) : '') ||
        handoffSpawnErr ||
        (!postIntegrity.ok ? 'Post-install core integrity verification failed' : '') ||
        extractHandoffStderrSummary(handoffRes.stderr) ||
        `Handoff exited with code ${handoffRes.status}`;
      writeLastUpgradeResult({
        ts: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
        ok: false,
        fromVersion,
        attemptedVersion: toVersion,
        rolledBack: rollbackOk,
        error: String(failSummary).slice(0, 180)
      });
      cleanupStaging();
      releaseLockOnce();
      restoreWindowsDaemonIfNeeded();
      console.error(
        JSON.stringify(
          {
            ok: false,
            upgraded: false,
            rolledBack: rollbackOk,
            fromVersion,
            attemptedVersion: toVersion,
            error: failSummary,
            handoffExitCode: handoffRes.status,
            postIntegrity,
            postLiveOk,
            postLiveReport,
            stderr: String(handoffRes.stderr || '').trim().slice(0, 600)
          },
          null,
          2
        )
      );
      process.exit(1);
    }

    // 阶段 C：验收全部通过后先切锁至 service_handoff 放行新守护进程启动，落盘完成态缓存，重启系统常驻服务，最后释放升级锁
    lock.setPhase?.('service_handoff');
    const upgradedIso = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    writeUpdateCheckCache(targetDir, {
      checkedAt: upgradedIso,
      upgradedAt: upgradedIso,
      source: dlRes.mirror || remote.source,
      currentVersion: toVersion,
      latestVersion: toVersion,
      updateAvailable: false,
      minAntigravityVersion: stagedMinAgVersion || null,
      ...(stagedMinInsidersBuild ? { minInsidersBuild: stagedMinInsidersBuild } : {}),
      minNodeVersion: stagedManifest.minNodeVersion || requiredMinNodeVersion || null,
      hostAppVersion,
      incompatibleHost: false,
      incompatibleNode: false,
      dismissedVersion: null,
      changelog: Array.isArray(remoteManifest.changelog) ? remoteManifest.changelog : [],
      bundleBytes: dlRes.bytes,
      releaseUrl
    });
    wrotePostUpgradeCache = true;

    let serviceInfo = { skipped: true, reason: 'custom-target-dir' };
    if (!isCustomSandboxTarget) {
      const wrapperDaemon = path.join(os.homedir(), '.gemini', 'antigravity', 'scripts', 'antigravity-font-daemon.mjs');
      serviceInfo = registerSystemService(targetDir, wrapperDaemon);
      winDaemonStopped = false;
    }

    const serviceWarning =
      !isCustomSandboxTarget && serviceInfo && typeof serviceInfo === 'object' ? serviceInfo.taskUpdateWarning || null : null;
    writeLastUpgradeResult({
      ts: upgradedIso,
      ok: true,
      fromVersion,
      toVersion,
      upgradedAt: upgradedIso,
      ...(serviceWarning ? { warning: serviceWarning } : {})
    });

    cleanupStaging();
    releaseLockOnce();
    console.log(
      JSON.stringify(
        {
          ok: true,
          upgraded: true,
          fromVersion,
          toVersion,
          targetDir,
          mirror: dlRes.mirror || remote.source,
          bundleBytes: dlRes.bytes,
          coreIntegrity: postIntegrity,
          serviceInfo,
          ...(serviceWarning ? { warning: serviceWarning } : {}),
          userPreserved: true,
          clientRestarted: false,
          ...(postLiveReport ? { liveWindow: postLiveReport } : {})
        },
        null,
        2
      )
    );
  } catch (err) {
    if (wrotePostUpgradeCache) {
      writeUpdateCheckCache(targetDir, preUpgradeCacheSnapshot);
    }
    const rolledBack = rollbackCoreAndInstallScriptIfModified();
    const errMsg = String(err?.message || err);
    writeLastUpgradeResult({
      ts: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      ok: false,
      fromVersion,
      attemptedVersion: toVersion,
      rolledBack,
      error: errMsg.slice(0, 180)
    });
    cleanupStaging();
    releaseLockOnce();
    try {
      restoreWindowsDaemonIfNeeded();
    } catch {}
    console.error(JSON.stringify({ ok: false, rolledBack, error: errMsg }, null, 2));
    process.exit(1);
  }
}

let _cachedWinSystemProxy = undefined;
function detectWindowsSystemProxy() {
  if (process.platform !== 'win32') return null;
  if (_cachedWinSystemProxy !== undefined) return _cachedWinSystemProxy;
  _cachedWinSystemProxy = null;
  if (hasProcessProxyEnv()) return null;
  try {
    const r = spawnSync(
      'reg',
      ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'],
      { encoding: 'utf8', windowsHide: true, timeout: 4000 }
    );
    if (r.status !== 0 || !r.stdout) return null;
    _cachedWinSystemProxy = parseWindowsProxyFromRegStdout(r.stdout);
  } catch {
    _cachedWinSystemProxy = null;
  }
  return _cachedWinSystemProxy;
}

function sha256FileChunked(filePath) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.allocUnsafe(256 * 1024);
  try {
    let bytesRead = 0;
    while ((bytesRead = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(bytesRead === buf.length ? buf : buf.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

function validateDownloadedBinary(filePath, { kind = 'font', minBytes = 1024, sha256 = null } = {}) {
  try {
    if (!fs.existsSync(filePath)) return { ok: false, reason: 'file_missing', bytes: 0 };
    const st = fs.statSync(filePath);
    const bytes = st.size;
    const fd = fs.openSync(filePath, 'r');
    const head = Buffer.alloc(Math.min(512, Math.max(0, bytes)));
    try {
      if (head.length > 0) fs.readSync(fd, head, 0, head.length, 0);
    } finally {
      fs.closeSync(fd);
    }
    const asciiPrefix = head.toString('utf8').trimStart().toLowerCase();
    if (asciiPrefix.startsWith('<!doctype') || asciiPrefix.startsWith('<html') || asciiPrefix.startsWith('<?xml')) {
      const isQuotaExceeded = /quota exceeded|too many users have viewed or downloaded/i.test(asciiPrefix);
      return {
        ok: false,
        reason: isQuotaExceeded ? 'quota_exceeded_html' : 'html_interstitial_or_quota_exceeded',
        bytes,
        circuitBreakMirror: true
      };
    }
    if (bytes < minBytes) {
      return { ok: false, reason: 'file_too_small', bytes, minBytes };
    }
    if (kind === 'zip') {
      const isZip = head.length >= 4 && head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04;
      if (!isZip) return { ok: false, reason: 'invalid_zip_magic', bytes };
    } else if (kind === 'font') {
      const tag = head.length >= 4 ? head.subarray(0, 4).toString('ascii') : '';
      const isTtf = head.length >= 4 && head[0] === 0x00 && head[1] === 0x01 && head[2] === 0x00 && head[3] === 0x00;
      const isValidFont = isTtf || tag === 'OTTO' || tag === 'true' || tag === 'ttcf';
      if (!isValidFont) return { ok: false, reason: 'invalid_font_magic', bytes };
    }
    if (sha256) {
      const actualSha = sha256FileChunked(filePath);
      if (actualSha.toLowerCase() !== String(sha256).toLowerCase()) {
        return {
          ok: false,
          reason: 'sha256_mismatch',
          bytes,
          expectedSha256: String(sha256).toLowerCase(),
          actualSha256: actualSha
        };
      }
      return { ok: true, bytes, sha256: actualSha };
    }
    return { ok: true, bytes };
  } catch (err) {
    return { ok: false, reason: 'validation_error', error: String(err?.message || err), bytes: 0 };
  }
}

function resolveAssetMirrors(asset, { preferredMirror = null, mirrorOrder = null } = {}) {
  const baseMirrors =
    Array.isArray(asset.mirrors) && asset.mirrors.length > 0
      ? asset.mirrors.map((m) => ({ id: m.id || 'default', url: m.url }))
      : [{ id: 'default', url: asset.url }];

  if (Array.isArray(mirrorOrder) && mirrorOrder.length > 0) {
    const ordered = [];
    const seen = new Set();
    for (const id of mirrorOrder) {
      const found = baseMirrors.find((m) => m.id === id);
      if (found && !seen.has(found.id)) {
        ordered.push(found);
        seen.add(found.id);
      }
    }
    for (const m of baseMirrors) {
      if (!seen.has(m.id)) {
        ordered.push(m);
        seen.add(m.id);
      }
    }
    return ordered;
  }

  if (preferredMirror) {
    const exact = baseMirrors.filter((m) => m.id === preferredMirror);
    if (exact.length > 0) {
      const rest = baseMirrors.filter((m) => m.id !== preferredMirror);
      return [...exact, ...rest];
    }
  }
  return baseMirrors;
}

function shouldCircuitBreakMirror(attempt) {
  if (!attempt) return false;
  if (attempt.circuitBreakMirror) return true;
  if (attempt.reason === 'quota_exceeded_html' || attempt.reason === 'html_interstitial_or_quota_exceeded') return true;
  if (attempt.reason === 'sha256_mismatch') return true;
  const httpStatus = Number(attempt.httpStatus || 0);
  if ([401, 403, 404, 410, 429, 451].includes(httpStatus)) return true;
  const errStr = String(attempt.error || '');
  if (/\b(403|404|410|429)\b/.test(errStr) && /requested URL returned error|status code/i.test(errStr)) return true;
  return false;
}

async function downloadFontAsset(
  asset,
  downloadDir,
  { force = false, preferredMirror = null, mirrorOrder = null } = {}
) {
  fs.mkdirSync(downloadDir, { recursive: true });
  const finalPath = path.join(downloadDir, asset.filename);
  if (!force && fs.existsSync(finalPath)) {
    const cachedCheck = validateDownloadedBinary(finalPath, asset);
    if (cachedCheck.ok) {
      return {
        ok: true,
        id: asset.id,
        filename: asset.filename,
        filePath: finalPath,
        cached: true,
        bytes: cachedCheck.bytes,
        ...(cachedCheck.sha256 ? { sha256: cachedCheck.sha256 } : {}),
        method: 'cache'
      };
    }
  }

  const partPath = `${finalPath}.part-${process.pid}-${Date.now()}`;
  const cleanupPart = () => {
    try {
      if (fs.existsSync(partPath)) fs.unlinkSync(partPath);
    } catch {}
  };
  const timeoutSec = asset.timeoutSec || 300;
  const mirrors = resolveAssetMirrors(asset, { preferredMirror, mirrorOrder });
  const attempts = [];

  for (const mirror of mirrors) {
    let mirrorCircuitBroken = false;
    const recordAttemptAndCheckBreak = (entry) => {
      const fullEntry = { mirror: mirror.id, url: mirror.url, ...entry };
      attempts.push(fullEntry);
      if (shouldCircuitBreakMirror(fullEntry)) {
        mirrorCircuitBroken = true;
        process.stderr.write(
          `[Fonts] Mirror "${mirror.id}" rejected ${asset.filename} (${fullEntry.reason || fullEntry.httpStatus || fullEntry.error || 'blocked'}), switching to next mirror...\n`
        );
      }
    };

    // Strategy 1: curl / curl.exe（跨平台原生支持 HTTP_PROXY/HTTPS_PROXY，Windows 下自动探测系统注册表代理）
    try {
      const curlBin = process.platform === 'win32' ? 'curl.exe' : 'curl';
      const isLoopbackMirror = isLoopbackHttpUrl(mirror.url);
      const winProxy = isLoopbackMirror ? null : detectWindowsSystemProxy();
      const curlArgs = [
        '-fSL',
        '--retry',
        '1',
        '--retry-delay',
        '2',
        '--connect-timeout',
        '15',
        '--max-time',
        String(timeoutSec)
      ];
      if (isLoopbackMirror) curlArgs.push('--noproxy', '*');
      else if (winProxy) curlArgs.push('--proxy', winProxy);
      curlArgs.push('-o', partPath, mirror.url);
      const r = spawnSync(curlBin, curlArgs, {
        stdio: ['ignore', 'ignore', 'pipe'],
        encoding: 'utf8',
        windowsHide: true,
        timeout: (timeoutSec + 15) * 1000
      });
      if (r.status === 0 && !r.error) {
        const chk = validateDownloadedBinary(partPath, asset);
        if (chk.ok) {
          fs.renameSync(partPath, finalPath);
          return {
            ok: true,
            id: asset.id,
            filename: asset.filename,
            filePath: finalPath,
            cached: false,
            bytes: chk.bytes,
            ...(chk.sha256 ? { sha256: chk.sha256 } : {}),
            mirror: mirror.id,
            url: mirror.url,
            method: winProxy ? 'curl(win-system-proxy)' : 'curl',
            ...(attempts.length > 0 ? { failoverAttempts: attempts } : {})
          };
        }
        recordAttemptAndCheckBreak({ method: 'curl', ok: false, ...chk });
      } else {
        recordAttemptAndCheckBreak({
          method: 'curl',
          ok: false,
          status: r.status,
          error: String(r.error?.message || r.stderr || '').trim().slice(0, 240)
        });
      }
    } catch (err) {
      recordAttemptAndCheckBreak({ method: 'curl', ok: false, error: String(err?.message || err).slice(0, 240) });
    }
    cleanupPart();
    if (mirrorCircuitBroken) continue;

    // Strategy 2 (Windows): PowerShell .NET HttpClient（原生继承 WinINET/PAC/系统代理与 TLS 1.2+，流式落盘零高内存）
    if (process.platform === 'win32') {
      const cfgTmp = path.join(os.tmpdir(), `ag-dl-cfg-${process.pid}-${Date.now()}.json`);
      try {
        fs.writeFileSync(cfgTmp, JSON.stringify({ url: mirror.url, out: partPath, timeoutSec }), 'utf8');
        const psScript = [
          '$ErrorActionPreference = "Stop"',
          '[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12',
          'Add-Type -AssemblyName System.Net.Http',
          `$cfg = Get-Content -LiteralPath '${cfgTmp.replace(/'/g, "''")}' -Raw -Encoding UTF8 | ConvertFrom-Json`,
          '$handler = New-Object System.Net.Http.HttpClientHandler',
          '$handler.AllowAutoRedirect = $true',
          '$handler.UseProxy = $true',
          '$client = New-Object System.Net.Http.HttpClient($handler)',
          '$client.Timeout = [TimeSpan]::FromSeconds([int]$cfg.timeoutSec)',
          'try {',
          '  $resp = $client.GetAsync([string]$cfg.url, [System.Net.Http.HttpCompletionOption]::ResponseHeadersRead).GetAwaiter().GetResult()',
          '  $resp.EnsureSuccessStatusCode() | Out-Null',
          '  $inStream = $resp.Content.ReadAsStreamAsync().GetAwaiter().GetResult()',
          '  $outStream = [System.IO.File]::Create([string]$cfg.out)',
          '  try { $inStream.CopyTo($outStream) } finally { $outStream.Dispose(); $inStream.Dispose() }',
          '} finally { $client.Dispose(); $handler.Dispose() }'
        ].join('\n');
        const r = spawnSync(
          'powershell',
          ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
          {
            stdio: ['ignore', 'ignore', 'pipe'],
            encoding: 'utf8',
            windowsHide: true,
            timeout: (timeoutSec + 20) * 1000
          }
        );
        if (r.status === 0 && !r.error) {
          const chk = validateDownloadedBinary(partPath, asset);
          if (chk.ok) {
            fs.renameSync(partPath, finalPath);
            return {
              ok: true,
              id: asset.id,
              filename: asset.filename,
              filePath: finalPath,
              cached: false,
              bytes: chk.bytes,
              ...(chk.sha256 ? { sha256: chk.sha256 } : {}),
              mirror: mirror.id,
              url: mirror.url,
              method: 'powershell-httpclient',
              ...(attempts.length > 0 ? { failoverAttempts: attempts } : {})
            };
          }
          recordAttemptAndCheckBreak({ method: 'powershell-httpclient', ok: false, ...chk });
        } else {
          recordAttemptAndCheckBreak({
            method: 'powershell-httpclient',
            ok: false,
            status: r.status,
            error: String(r.error?.message || r.stderr || '').trim().slice(0, 240)
          });
        }
      } catch (err) {
        recordAttemptAndCheckBreak({
          method: 'powershell-httpclient',
          ok: false,
          error: String(err?.message || err).slice(0, 240)
        });
      } finally {
        try {
          if (fs.existsSync(cfgTmp)) fs.unlinkSync(cfgTmp);
        } catch {}
      }
      cleanupPart();
      if (mirrorCircuitBroken) continue;
    }

    // Strategy 3: Node 22+ 原生 fetch 流式下载兜底
    try {
      const res = await fetch(mirror.url, {
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutSec * 1000)
      });
      if (!res.ok || !res.body) {
        recordAttemptAndCheckBreak({ method: 'node-fetch', ok: false, httpStatus: res.status });
      } else {
        await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(partPath));
        const chk = validateDownloadedBinary(partPath, asset);
        if (chk.ok) {
          fs.renameSync(partPath, finalPath);
          return {
            ok: true,
            id: asset.id,
            filename: asset.filename,
            filePath: finalPath,
            cached: false,
            bytes: chk.bytes,
            ...(chk.sha256 ? { sha256: chk.sha256 } : {}),
            mirror: mirror.id,
            url: mirror.url,
            method: 'node-fetch',
            ...(attempts.length > 0 ? { failoverAttempts: attempts } : {})
          };
        }
        recordAttemptAndCheckBreak({ method: 'node-fetch', ok: false, ...chk });
      }
    } catch (err) {
      recordAttemptAndCheckBreak({ method: 'node-fetch', ok: false, error: String(err?.message || err).slice(0, 240) });
    }
    cleanupPart();
  }

  return {
    ok: false,
    id: asset.id,
    filename: asset.filename,
    url: mirrors[0]?.url || asset.url,
    mirrors: mirrors.map((m) => ({ id: m.id, url: m.url })),
    manualUrl: asset.viewUrl || mirrors[0]?.url || GOOGLE_DRIVE_URL,
    attempts
  };
}

function extractZipArchive(zipPath, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  if (process.platform === 'win32') {
    const cfgTmp = path.join(os.tmpdir(), `ag-unzip-cfg-${process.pid}-${Date.now()}.json`);
    try {
      fs.writeFileSync(cfgTmp, JSON.stringify({ zip: path.resolve(zipPath), dest: path.resolve(destDir) }), 'utf8');
      const psUnzip = [
        '$ErrorActionPreference = "Stop"',
        'Add-Type -AssemblyName System.IO.Compression.FileSystem',
        `$cfg = Get-Content -LiteralPath '${cfgTmp.replace(/'/g, "''")}' -Raw -Encoding UTF8 | ConvertFrom-Json`,
        '[System.IO.Compression.ZipFile]::ExtractToDirectory([string]$cfg.zip, [string]$cfg.dest)'
      ].join('\n');
      const r = spawnSync(
        'powershell',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psUnzip],
        { encoding: 'utf8', windowsHide: true, timeout: 120000 }
      );
      if (r.status === 0 && !r.error) return { ok: true, method: 'dotnet-zipfile' };
      return { ok: false, error: String(r.error?.message || r.stderr || 'ZipFile extract failed').trim().slice(0, 240) };
    } finally {
      try {
        if (fs.existsSync(cfgTmp)) fs.unlinkSync(cfgTmp);
      } catch {}
    }
  }

  const uz = spawnSync('unzip', ['-oq', zipPath, '-d', destDir], { encoding: 'utf8', timeout: 120000 });
  if (uz.status === 0 && !uz.error) return { ok: true, method: 'unzip' };
  if (process.platform === 'darwin') {
    const dt = spawnSync('ditto', ['-xk', zipPath, destDir], { encoding: 'utf8', timeout: 120000 });
    if (dt.status === 0 && !dt.error) return { ok: true, method: 'ditto' };
  }
  const py = spawnSync('python3', ['-m', 'zipfile', '-e', zipPath, destDir], { encoding: 'utf8', timeout: 120000 });
  if (py.status === 0 && !py.error) return { ok: true, method: 'python3-zipfile' };
  return {
    ok: false,
    error: String(uz.stderr || py.stderr || uz.error?.message || 'Failed to extract zip archive').trim().slice(0, 240)
  };
}

function selectMissingFontAssets(env, { includeAll = false, useSuperTtc = false, wantSplitSarasa = false } = {}) {
  const assets = [];
  if (includeAll || !env.hasAnthropicSerifFont || !env.hasAnthropicSerifRegular) {
    if (includeAll || !env.hasAnthropicSerifFont || (!env.hasAnthropicSerifRegular && env.hasAnthropicSerifBold)) {
      assets.push(FONT_DOWNLOAD_CATALOG.anthropicSerifRegular);
    }
  }
  if (includeAll || !env.hasAnthropicSerifFont || !env.hasAnthropicSerifBold) {
    if (includeAll || !env.hasAnthropicSerifFont || (env.hasAnthropicSerifRegular && !env.hasAnthropicSerifBold)) {
      assets.push(FONT_DOWNLOAD_CATALOG.anthropicSerifBold);
    }
  }
  if (includeAll || !env.hasAnthropicMonoFont) {
    assets.push(FONT_DOWNLOAD_CATALOG.anthropicMonoRegular);
  }
  const needSarasa = includeAll || !env.hasSarasaFont || (wantSplitSarasa && !env.hasSarasaSplitScTtf);
  if (needSarasa) {
    if (useSuperTtc && process.platform !== 'win32') {
      assets.push(FONT_DOWNLOAD_CATALOG.sarasaSuperTtc);
    } else {
      assets.push(FONT_DOWNLOAD_CATALOG.sarasaSplitScZip);
    }
  }
  return assets;
}

async function downloadFontsBatch({
  downloadDir,
  includeAll = false,
  force = false,
  useSuperTtc = false,
  wantSplitSarasa = false,
  preferredMirror = null,
  mirrorOrder = null
} = {}) {
  const env = await detectEnvironment('auto');
  const assets = selectMissingFontAssets(env, { includeAll, useSuperTtc, wantSplitSarasa });
  const targetDownloadDir = path.resolve(downloadDir || path.join(os.tmpdir(), 'chuanban-ag-fonts-cache'));
  fs.mkdirSync(targetDownloadDir, { recursive: true });
  const results = [];
  for (const asset of assets) {
    process.stderr.write(`[Fonts] Downloading ${asset.filename} ...\n`);
    const r = await downloadFontAsset(asset, targetDownloadDir, { force, preferredMirror, mirrorOrder });
    results.push(r);
  }
  const failed = results.filter((r) => !r.ok);
  return {
    ok: failed.length === 0,
    downloadDir: targetDownloadDir,
    requestedCount: assets.length,
    downloadedCount: results.filter((r) => r.ok && !r.cached).length,
    cachedCount: results.filter((r) => r.ok && r.cached).length,
    failedCount: failed.length,
    results,
    manualFallbackHint:
      failed.length > 0
        ? `Automatic download failed for ${failed.map((f) => f.filename).join(', ')} (likely terminal network/proxy restriction). In Mainland China (no proxy / slow download), open the Feishu domestic mirror page in browser: ${FEISHU_FONT_MIRROR_URL} (landing page: ${FEISHU_LANDING_URL}) and download the font files to one folder; or use Cloudflare R2 (${R2_SARASA_SPLIT_URL}), GitHub Release (${GITHUB_SARASA_SPLIT_URL}), or Google Drive (${GOOGLE_DRIVE_URL}). Then run: node install.mjs install-fonts --from "<downloaded-folder-or-zip>"`
        : null
  };
}

function parseMirrorOrderArg() {
  const raw = getArg('--mirror-order', null);
  if (!raw) return null;
  const list = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length > 0 ? list : null;
}

async function runDownloadFontsCmd() {
  const downloadDir = getArg('--dir', path.join(os.tmpdir(), 'chuanban-ag-fonts-cache'));
  const includeAll = hasFlag('--all');
  const force = hasFlag('--force');
  const useSuperTtc = hasFlag('--super-ttc');
  const preferredMirror = getArg('--mirror', null);
  const mirrorOrder = parseMirrorOrderArg();
  const summary = await downloadFontsBatch({
    downloadDir,
    includeAll,
    force,
    useSuperTtc,
    preferredMirror,
    mirrorOrder
  });
  console.log(JSON.stringify(summary, null, 2));
  if (!summary.ok) process.exitCode = 1;
}

async function runInstallFonts() {
  const autoDownload = hasFlag('--auto-download');
  const fromArg = getArg('--from', null);
  const shouldRetireSuperTtc = process.platform === 'win32' && hasFlag('--retire-super-ttc');

  if (!autoDownload && !fromArg) {
    console.error(
      'Usage:\n  node install.mjs install-fonts --auto-download [--dir <cache-dir>] [--force] [--retire-super-ttc]\n  node install.mjs install-fonts --from <font-folder-or-zip-path> [--retire-super-ttc]'
    );
    process.exit(1);
  }
  if (fromArg && !fs.existsSync(fromArg)) {
    console.error(`[ERROR] --from path does not exist: ${fromArg}`);
    process.exit(1);
  }

  let downloadSummary = null;
  const sourceInputs = [];
  if (fromArg) sourceInputs.push(path.resolve(fromArg));
  if (autoDownload) {
    const preEnv = await detectEnvironment('auto');
    downloadSummary = await downloadFontsBatch({
      downloadDir: getArg('--dir', null),
      includeAll: hasFlag('--all'),
      force: hasFlag('--force'),
      useSuperTtc: hasFlag('--super-ttc'),
      wantSplitSarasa: shouldRetireSuperTtc,
      preferredMirror: getArg('--mirror', null),
      mirrorOrder: parseMirrorOrderArg()
    });
    if (downloadSummary.requestedCount > 0) {
      for (const r of downloadSummary.results) {
        if (r.ok && r.filePath && fs.existsSync(r.filePath)) {
          sourceInputs.push(r.filePath);
        }
      }
    }
    // Windows 下如果已有手动复制但未写注册表的目标用户字体，仅将其精准加入队列补齐注册表（避免误扫整个目录或重新注册已退订的 SuperTTC）
    if (
      process.platform === 'win32' &&
      Array.isArray(preEnv.unregisteredWinFonts) &&
      preEnv.unregisteredWinFonts.length > 0 &&
      preEnv.winUserFontsDir &&
      fs.existsSync(preEnv.winUserFontsDir)
    ) {
      for (const fname of preEnv.unregisteredWinFonts) {
        const fp = path.join(preEnv.winUserFontsDir, fname);
        if (fs.existsSync(fp)) sourceInputs.push(fp);
      }
    }
    if (downloadSummary.requestedCount === 0 && sourceInputs.length === 0) {
      const superTtcRetirement = shouldRetireSuperTtc
        ? retireWindowsSuperTtc({ force: hasFlag('--force') })
        : null;
      const postEnv = await detectEnvironment('auto');
      console.log(
        JSON.stringify(
          {
            ok: true,
            alreadyInstalled: true,
            platform: process.platform,
            downloadSummary,
            ...(superTtcRetirement ? { superTtcRetirement } : {}),
            postCheck: buildFontReport(postEnv)
          },
          null,
          2
        )
      );
      return;
    }
  }

  const home = os.homedir();
  const destDir =
    process.platform === 'darwin'
      ? path.join(home, 'Library', 'Fonts')
      : process.platform === 'win32'
      ? path.join(process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Microsoft', 'Windows', 'Fonts')
      : path.join(home, '.local', 'share', 'fonts');

  fs.mkdirSync(destDir, { recursive: true });
  const installed = [];
  const skippedLocked = [];
  const extractedArchives = [];
  const archiveExtractErrors = [];
  const tempExtractDirs = [];
  const fontFileQueue = [];
  const seenSourceFiles = new Set();

  const collectFontsFromDir = (dir, depth = 0) => {
    for (const entry of fs.readdirSync(dir)) {
      const full = path.join(dir, entry);
      let st;
      try {
        st = fs.statSync(full);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        if (entry === '__MACOSX') continue;
        collectFontsFromDir(full, depth + 1);
      } else if (/\.(ttf|otf|ttc)$/i.test(entry)) {
        const key = canonicalPath(full).toLowerCase();
        if (!seenSourceFiles.has(key)) {
          seenSourceFiles.add(key);
          fontFileQueue.push({ full, entry });
        }
      } else if (depth <= 2 && /\.zip$/i.test(entry) && /sarasa|anthropic|font/i.test(entry)) {
        const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-font-zip-'));
        tempExtractDirs.push(stageDir);
        const ex = extractZipArchive(full, stageDir);
        if (ex.ok) {
          extractedArchives.push({ archive: full, method: ex.method });
          collectFontsFromDir(stageDir, depth + 1);
        } else {
          archiveExtractErrors.push({ archive: full, error: ex.error });
        }
      }
    }
  };

  try {
    for (const src of sourceInputs) {
      const st = fs.statSync(src);
      if (st.isFile()) {
        if (/\.zip$/i.test(src)) {
          const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-font-zip-'));
          tempExtractDirs.push(stageDir);
          const ex = extractZipArchive(src, stageDir);
          if (ex.ok) {
            extractedArchives.push({ archive: src, method: ex.method });
            collectFontsFromDir(stageDir, 0);
          } else {
            archiveExtractErrors.push({ archive: src, error: ex.error });
          }
        } else if (/\.(ttf|otf|ttc)$/i.test(src)) {
          const key = canonicalPath(src).toLowerCase();
          if (!seenSourceFiles.has(key)) {
            seenSourceFiles.add(key);
            fontFileQueue.push({ full: src, entry: path.basename(src) });
          }
        }
      } else if (st.isDirectory()) {
        collectFontsFromDir(src, 0);
      }
    }

    const seenDestPaths = new Set();
    for (const { full, entry } of fontFileQueue) {
      const destPath = path.join(destDir, entry);
      const destKey = canonicalPath(destPath).toLowerCase();
      if (seenDestPaths.has(destKey)) continue;
      seenDestPaths.add(destKey);
      let copied = false;
      if (isSameTargetPath(full, destPath)) {
        skippedLocked.push(destPath);
      } else {
        try {
          fs.copyFileSync(full, destPath);
          copied = true;
        } catch (err) {
          if (
            process.platform === 'win32' &&
            (err?.code === 'EBUSY' || err?.code === 'EPERM' || err?.code === 'EACCES') &&
            fs.existsSync(destPath)
          ) {
            skippedLocked.push(destPath);
          } else {
            throw err;
          }
        }
      }
      if (copied) installed.push(destPath);
    }
  } finally {
    for (const d of tempExtractDirs) {
      try {
        fs.rmSync(d, { recursive: true, force: true });
      } catch {}
    }
  }

  const allTargetFontPaths = Array.from(new Set([...installed, ...skippedLocked]));
  let fontBroadcastOk = process.platform !== 'win32';
  let fontRegisteredCount = 0;
  let registryWrittenCount = process.platform === 'win32' ? 0 : allTargetFontPaths.length;
  let registryFailed = [];

  if (process.platform === 'win32' && allTargetFontPaths.length > 0) {
    fontBroadcastOk = false;
    const regItems = allTargetFontPaths.map((destPath) => {
      const entry = path.basename(destPath);
      const ext = path.extname(entry).toLowerCase();
      const typeSuffix = ext === '.otf' ? ' (OpenType)' : ' (TrueType)';
      const title = entry.replace(/\.(ttf|otf|ttc)$/i, '') + typeSuffix;
      return { path: destPath, title };
    });
    const listTmp = path.join(os.tmpdir(), `ag-fonts-${process.pid}-${Date.now()}.json`);
    try {
      fs.writeFileSync(listTmp, JSON.stringify(regItems), 'utf8');
      // 使用 .NET Microsoft.Win32.Registry UTF-16 原生写入 HKCU\...\Fonts（规避中文用户名下 reg.exe CP936 路径乱码），并合并广播 WM_FONTCHANGE
      const psNotify = [
        '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
        '$ErrorActionPreference = "Stop"',
        'Add-Type -TypeDefinition @"',
        'using System; using System.Runtime.InteropServices;',
        'public static class AgFontBroadcast {',
        '  [DllImport("gdi32.dll", CharSet = CharSet.Unicode)] public static extern int AddFontResource(string lpFileName);',
        '  [DllImport("user32.dll", CharSet = CharSet.Auto)] public static extern bool SendNotifyMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);',
        '}',
        '"@',
        `$parsed = Get-Content -LiteralPath '${listTmp.replace(/'/g, "''")}' -Raw -Encoding UTF8 | ConvertFrom-Json`,
        '$items = @($parsed)',
        '$regOk = 0',
        '$regFailed = New-Object System.Collections.Generic.List[string]',
        '$sk = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey("SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts")',
        'if ($null -ne $sk) {',
        '  try {',
        '    foreach ($it in $items) {',
        '      if ($null -eq $it -or -not $it.path -or -not $it.title) { continue }',
        '      try {',
        '        $sk.SetValue([string]$it.title, [string]$it.path, [Microsoft.Win32.RegistryValueKind]::String)',
        '        $regOk++',
        '      } catch { $regFailed.Add([string]$it.title) }',
        '    }',
        '  } finally { $sk.Dispose() }',
        '} else {',
        '  foreach ($it in $items) { if ($it.title) { $regFailed.Add([string]$it.title) } }',
        '}',
        '$added = 0',
        'foreach ($it in $items) { if ($it -and $it.path -and ([AgFontBroadcast]::AddFontResource([string]$it.path) -gt 0)) { $added++ } }',
        '$notified = [AgFontBroadcast]::SendNotifyMessage([IntPtr]0xffff, 0x001D, [IntPtr]::Zero, [IntPtr]::Zero)',
        '[PSCustomObject]@{ regOk = $regOk; regFailed = @($regFailed); added = $added; notified = [bool]$notified } | ConvertTo-Json -Compress'
      ].join('\n');
      const psRes = spawnSync(
        'powershell',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psNotify],
        {
          encoding: 'utf8',
          windowsHide: true,
          timeout: 30000
        }
      );
      if (psRes.status === 0) {
        const notifyData = JSON.parse(String(psRes.stdout || '').trim() || '{}');
        registryWrittenCount = Number(notifyData.regOk) || 0;
        registryFailed = Array.isArray(notifyData.regFailed)
          ? notifyData.regFailed
          : notifyData.regFailed
          ? [String(notifyData.regFailed)]
          : [];
        fontRegisteredCount = Number(notifyData.added) || 0;
        fontBroadcastOk = fontRegisteredCount > 0 && Boolean(notifyData.notified);
      } else {
        registryFailed = regItems.map((i) => i.title);
      }
    } catch {
      registryFailed = regItems.map((i) => i.title);
    } finally {
      try {
        if (fs.existsSync(listTmp)) fs.unlinkSync(listTmp);
      } catch {}
    }
  } else if (process.platform === 'linux' && allTargetFontPaths.length > 0) {
    try {
      execSync('fc-cache -f 2>/dev/null || true');
    } catch {}
  }

  const superTtcRetirement = shouldRetireSuperTtc
    ? retireWindowsSuperTtc({ destDir, force: hasFlag('--force') })
    : null;
  const postEnv = await detectEnvironment('auto');
  const postCheck = buildFontReport(postEnv);

  const noFontsFound = allTargetFontPaths.length === 0;
  const winRegistryFailed = process.platform === 'win32' && allTargetFontPaths.length > 0 && registryWrittenCount === 0;
  const downloadFailed = Boolean(downloadSummary && !downloadSummary.ok);
  const ok = !noFontsFound && !winRegistryFailed && !downloadFailed;
  const failureReason = downloadFailed
    ? 'font_download_failed'
    : noFontsFound
    ? 'no_font_files_found'
    : winRegistryFailed
    ? 'windows_font_registry_failed'
    : null;
  const restartAntigravityRequired = Boolean(
    process.platform === 'win32' && allTargetFontPaths.length > 0 && postEnv.runningProcesses.length > 0
  );

  console.log(
    JSON.stringify(
      {
        ok,
        ...(failureReason ? { reason: failureReason } : {}),
        platform: process.platform,
        destDir,
        installedCount: installed.length,
        skippedLockedCount: skippedLocked.length,
        registryWrittenCount,
        ...(registryFailed.length > 0 ? { registryFailed } : {}),
        fontRegisteredCount,
        fontBroadcastOk,
        ...(extractedArchives.length > 0 ? { extractedArchives } : {}),
        ...(archiveExtractErrors.length > 0 ? { archiveExtractErrors } : {}),
        ...(downloadSummary ? { downloadSummary } : {}),
        installed,
        skippedLocked,
        ...(superTtcRetirement ? { superTtcRetirement } : {}),
        restartAntigravityRequired,
        ...(restartAntigravityRequired
          ? {
              restartHint:
                'Windows DirectWrite caches system fonts per process. Restart Antigravity once (e.g. `node install.mjs relaunch` when idle) for newly installed fonts to take effect.'
            }
          : {}),
        postCheck
      },
      null,
      2
    )
  );
  if (!ok) {
    process.exitCode = 1;
  }
}

function readWinHkcuFontRegistryEntries() {
  if (process.platform !== 'win32') return null;
  try {
    const ps = [
      '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
      '$sk = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey("SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts", $false)',
      'if ($null -eq $sk) { Write-Output "[]"; exit 0 }',
      'try {',
      '  $items = @(foreach ($n in $sk.GetValueNames()) {',
      '    if ($n) { [PSCustomObject]@{ name = [string]$n; data = [string]$sk.GetValue($n) } }',
      '  })',
      '  if ($items.Count -eq 0) { Write-Output "[]" } else { ConvertTo-Json -InputObject $items -Compress }',
      '} finally { $sk.Dispose() }'
    ].join('\n');
    const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 12000
    });
    if (r.status === 0) {
      const parsed = JSON.parse(String(r.stdout || '').trim() || '[]');
      return Array.isArray(parsed) ? parsed : [parsed];
    }
  } catch {}
  // PowerShell 被策略拦截或超时时降级到 reg query 只读兜底
  try {
    const rq = spawnSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Fonts'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 5000
    });
    if (rq.status === 0 && rq.stdout) {
      const items = [];
      for (const line of String(rq.stdout).split(/\r?\n/)) {
        const m = line.match(/^\s+(.+?)\s+REG_SZ\s+(.+?)\s*$/);
        if (m) items.push({ name: m[1].trim(), data: m[2].trim() });
      }
      return items;
    }
  } catch {}
  return null;
}

function retireWindowsSuperTtc({ destDir = null, force = false } = {}) {
  if (process.platform !== 'win32') {
    return { ok: true, skipped: true, reason: 'non-win32' };
  }
  const home = os.homedir();
  const userFontsDir =
    destDir || path.join(process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Microsoft', 'Windows', 'Fonts');
  let userFontList = [];
  try {
    if (fs.existsSync(userFontsDir)) userFontList = fs.readdirSync(userFontsDir);
  } catch {}
  const hasUiSplit = userFontList.some((f) => /^Sarasa[-_ ]?Ui[-_ ]?SC[-_ ].*\.ttf$/i.test(f));
  const hasMonoSplit = userFontList.some((f) => /^Sarasa[-_ ]?Mono[-_ ]?Slab[-_ ]?SC[-_ ].*\.ttf$/i.test(f));
  if (!force && (!hasUiSplit || !hasMonoSplit)) {
    return {
      ok: false,
      reason: 'split_sc_ttf_missing',
      hint: 'Install SarasaUiSC-*.ttf and SarasaMonoSlabSC-*.ttf first (or pass --force) before retiring Sarasa-SuperTTC.ttc.'
    };
  }

  const removedRegistryValues = [];
  const candidateTtcPaths = new Set();
  for (const f of userFontList) {
    if (/^Sarasa[ _-]?SuperTTC[^\\\/]*\.ttc$/i.test(f)) {
      candidateTtcPaths.add(path.join(userFontsDir, f));
    }
  }

  let gdiRemovedCount = 0;
  let broadcastOk = false;
  try {
    const seedTmp = path.join(os.tmpdir(), `ag-retire-ttc-${process.pid}-${Date.now()}.json`);
    fs.writeFileSync(seedTmp, JSON.stringify({ userFontsDir, initialPaths: Array.from(candidateTtcPaths) }), 'utf8');
    try {
      const psRetire = [
        '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
        '$ErrorActionPreference = "SilentlyContinue"',
        'Add-Type -TypeDefinition @"',
        'using System; using System.Runtime.InteropServices;',
        'public static class AgFontRetire {',
        '  [DllImport("gdi32.dll", CharSet = CharSet.Unicode)] public static extern bool RemoveFontResource(string lpFileName);',
        '  [DllImport("user32.dll", CharSet = CharSet.Auto)] public static extern bool SendNotifyMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);',
        '}',
        '"@',
        `$seed = Get-Content -LiteralPath '${seedTmp.replace(/'/g, "''")}' -Raw -Encoding UTF8 | ConvertFrom-Json`,
        '$paths = New-Object System.Collections.Generic.HashSet[string]([System.StringComparer]::OrdinalIgnoreCase)',
        'foreach ($p in @($seed.initialPaths)) { if ($p) { [void]$paths.Add([string]$p) } }',
        '$removedNames = New-Object System.Collections.Generic.List[string]',
        '$sk = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey("SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts", $true)',
        'if ($null -ne $sk) {',
        '  try {',
        '    foreach ($n in @($sk.GetValueNames())) {',
        '      if (-not $n) { continue }',
        '      $d = [string]$sk.GetValue($n)',
        '      if (($n -match "Sarasa[ _-]?SuperTTC") -or ($d -match "Sarasa[ _-]?SuperTTC[^\\\\/]*\\.ttc$")) {',
        '        if ($d -and ($d -match "\\.ttc$")) {',
        '          $full = if ([System.IO.Path]::IsPathRooted($d)) { $d } else { Join-Path ([string]$seed.userFontsDir) $d }',
        '          [void]$paths.Add($full)',
        '        }',
        '        $sk.DeleteValue($n, $false)',
        '        if ($null -eq $sk.GetValue($n, $null)) { $removedNames.Add([string]$n) }',
        '      }',
        '    }',
        '  } finally { $sk.Dispose() }',
        '}',
        '$rem = 0',
        '$notified = $false',
        'if ($paths.Count -gt 0 -or $removedNames.Count -gt 0) {',
        '  foreach ($fp in $paths) { if ($fp) { for ($i = 0; $i -lt 4; $i++) { if ([AgFontRetire]::RemoveFontResource([string]$fp)) { $rem++ } else { break } } } }',
        '  $notified = [bool][AgFontRetire]::SendNotifyMessage([IntPtr]0xffff, 0x001D, [IntPtr]::Zero, [IntPtr]::Zero)',
        '}',
        '[PSCustomObject]@{ removedNames = @($removedNames); candidatePaths = @($paths); gdiRemoved = $rem; notified = $notified } | ConvertTo-Json -Compress'
      ].join('\n');
      const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psRetire], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 15000
      });
      if (r.status === 0) {
        const d = JSON.parse(String(r.stdout || '').trim() || '{}');
        if (Array.isArray(d.removedNames)) removedRegistryValues.push(...d.removedNames);
        if (Array.isArray(d.candidatePaths)) {
          for (const cp of d.candidatePaths) {
            if (cp) candidateTtcPaths.add(String(cp));
          }
        }
        gdiRemovedCount = Number(d.gdiRemoved) || 0;
        broadcastOk = Boolean(d.notified);
      }
    } finally {
      try {
        if (fs.existsSync(seedTmp)) fs.unlinkSync(seedTmp);
      } catch {}
    }
  } catch {}

  const deletedFiles = [];
  const lockedPendingRebootFiles = [];
  for (const fp of candidateTtcPaths) {
    if (!fp.toLowerCase().startsWith(userFontsDir.toLowerCase())) continue;
    if (!fs.existsSync(fp)) continue;
    try {
      fs.unlinkSync(fp);
      deletedFiles.push(fp);
    } catch {
      lockedPendingRebootFiles.push(fp);
    }
  }

  return {
    ok: true,
    removedRegistryValues,
    gdiRemovedCount,
    broadcastOk,
    deletedFiles,
    lockedPendingRebootFiles,
    effectiveOnNextAntigravityLaunch: true
  };
}

async function runUninstall() {
  const home = os.homedir();
  const defaultTarget = resolveGlobalInstallDir();
  const targetDir = path.resolve(getArg('--target-dir', resolveDefaultTargetDir()));
  const isCustomSandboxTarget =
    hasFlag('--target-dir') && !isSameTargetPath(targetDir, defaultTarget) && !hasFlag('--register-service');
  const userConfigPath = path.join(targetDir, 'user', 'config.json');
  const realDaemon = path.join(targetDir, 'core', 'daemon.mjs');

  if (isCustomSandboxTarget) {
    const localVbs = path.join(targetDir, 'AntigravityThemeDaemon.vbs');
    const localCacheDir = path.join(targetDir, '.cache');
    try {
      if (fs.existsSync(localVbs)) fs.unlinkSync(localVbs);
    } catch {}
    try {
      if (fs.existsSync(localCacheDir)) fs.rmSync(localCacheDir, { recursive: true, force: true });
    } catch {}
    console.log(`[Uninstall] Cleaned custom sandbox target (${targetDir}); global daemon and services were left untouched.`);
    return;
  }

  // 1. 先移除跨平台开机自启服务（防止 KeepAlive/Restart 自动拉起），再彻底终止残留后台守护进程，消除与 --once 还原注入的并发竞态
  if (process.platform === 'darwin') {
    const uid = process.getuid ? process.getuid() : 501;
    const launchAgentsDir = path.join(home, 'Library', 'LaunchAgents');
    for (const label of ['com.antigravity.customfont', 'com.antigravity.theme']) {
      try {
        execSync(`launchctl bootout gui/${uid}/${label} 2>/dev/null || true`);
      } catch {}
      for (let i = 0; i < 15; i++) {
        const res = spawnSync('launchctl', ['print', `gui/${uid}/${label}`], { stdio: 'ignore' });
        if (res.status !== 0) break;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
      }
      try {
        const plistFile = path.join(launchAgentsDir, `${label}.plist`);
        if (fs.existsSync(plistFile)) fs.unlinkSync(plistFile);
      } catch {}
    }
  } else if (process.platform === 'linux') {
    try {
      execSync('systemctl --user disable --now antigravity-theme.service 2>/dev/null || true');
      const serviceFile = path.join(home, '.config', 'systemd', 'user', 'antigravity-theme.service');
      if (fs.existsSync(serviceFile)) fs.unlinkSync(serviceFile);
      execSync('systemctl --user daemon-reload 2>/dev/null || true');
    } catch {}
  } else if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    const vbsFile = path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'AntigravityThemeDaemon.vbs');
    const localVbs = path.join(targetDir, 'AntigravityThemeDaemon.vbs');
    try {
      spawnSync('schtasks', ['/Delete', '/TN', 'AntigravityThemeDaemon', '/F'], {
        stdio: 'ignore',
        windowsHide: true
      });
    } catch {}
    try {
      spawnSync('reg', ['delete', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'AntigravityThemeDaemon', '/f'], {
        stdio: 'ignore',
        windowsHide: true
      });
    } catch {}
    try {
      if (fs.existsSync(vbsFile)) fs.unlinkSync(vbsFile);
      if (fs.existsSync(localVbs)) fs.unlinkSync(localVbs);
    } catch {}
  }
  stopRunningDaemonProcesses();
  removeCdpLaunchers();
  removeBundledOfficialPlugins();
  rollbackHostContextUsageIndicatorDefault(targetDir);
  try {
    const cacheDir = path.join(targetDir, '.cache');
    if (fs.existsSync(cacheDir)) fs.rmSync(cacheDir, { recursive: true, force: true });
  } catch {}

  // 2. 在无后台守护进程干扰的纯净状态下，向打开的窗口发送一次禁用还原载荷，即时卸载样式并恢复英文原貌
  if (fs.existsSync(userConfigPath) && fs.existsSync(realDaemon)) {
    try {
      const origRaw = fs.readFileSync(userConfigPath, 'utf8');
      const cfg = JSON.parse(origRaw.replace(/^\uFEFF/, ''));
      cfg.enabled = false;
      fs.writeFileSync(userConfigPath, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
      spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', realDaemon, '--once'], {
        stdio: 'ignore',
        windowsHide: true
      });
      fs.writeFileSync(userConfigPath, origRaw, 'utf8');
    } catch {}
  }
  console.log('[Uninstall] Stopped daemon, removed autostart services & CDP launchers, and unloaded live styles. User config in ~/.gemini/antigravity/theme-patch/user/ is preserved.');
}

// ============================================================================
// 4. 路由分发
// ============================================================================
switch (subcommand) {
  case 'build-manifest': {
    const m = buildManifest(__dirname);
    console.log('Built core/manifest.json:', m.version, 'files:', Object.keys(m.files).length);
    break;
  }
  case 'pack': {
    const packed = buildDistZip(__dirname, { updateBundleOnly: hasFlag('--update-bundle') });
    console.log(
      'Packed & verified dist archive:',
      packed.zipPath,
      `| core-update: ${packed.updateZipPath} (${packed.updateBytes}B)`,
      `| latest.json: ${packed.latestJsonPath}`,
      `(verified ${packed.filesVerified} core files)`
    );
    break;
  }
  case 'doctor':
    await runDoctor();
    break;
  case 'token-analytics':
    await runTokenAnalyticsStandalone();
    break;
  case 'install':
    await runInstall();
    break;
  case 'upgrade':
    await runUpgrade();
    break;
  case 'relaunch':
    await runRelaunch();
    break;
  case 'download-fonts':
    await runDownloadFontsCmd();
    break;
  case 'install-fonts':
    await runInstallFonts();
    break;
  case 'retire-super-ttc':
    console.log(JSON.stringify(retireWindowsSuperTtc({ force: hasFlag('--force') }), null, 2));
    break;
  case 'verify':
    await runVerify();
    break;
  case 'rollback':
    await runRollback();
    break;
  case 'uninstall':
    await runUninstall();
    break;
  case 'register-plugin':
    runRegisterCommunityPlugin();
    break;
  case 'unregister-plugin':
    runUnregisterCommunityPlugin();
    break;
  default:
    console.log(`Usage:
  node install.mjs install          [--channel auto|stable|insiders] [--preset native|morandi|absolutely|meadow|claude-desktop-purewhite|vintage-deep] [--dark-preset onyx|claude-warm|forest-night] [--sync-user] [--with-launcher] [--app-exe <path>]
  node install.mjs upgrade          [--check] [--channel auto|stable|insiders] [--version <vX.Y.Z>] [--mirror cloudflare-r2|github-release] [--force]
  node install.mjs relaunch         [--channel auto|stable|insiders] [--force] [--app-exe <path>]
  node install.mjs download-fonts   [--dir <download-dir>] [--all] [--force] [--super-ttc]
  node install.mjs install-fonts    --auto-download [--dir <download-dir>] [--force] [--super-ttc] [--retire-super-ttc]
  node install.mjs install-fonts    --from <font-folder-or-zip-path> [--retire-super-ttc]
  node install.mjs retire-super-ttc [--force]
  node install.mjs doctor           [--channel auto|stable|insiders]
  node install.mjs token-analytics  [--port <port>] [--no-open]
  node install.mjs verify           [--safe-mode] [--channel auto|stable|insiders]
  node install.mjs rollback
  node install.mjs uninstall
  node install.mjs register-plugin  --id <id> --version <x.y.z> --repo <owner/repo> [--name <title>] [--update-hint <cmd>]
  node install.mjs unregister-plugin --id <id>
  node install.mjs build-manifest
  node install.mjs pack             [--update-bundle]`);
    break;
}
