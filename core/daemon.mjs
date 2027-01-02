#!/usr/bin/env node
/**
 * chuanban-antigravity-theme-patch · CDP Theme & Live Metrics Daemon (core/daemon.mjs)
 *
 * 架构特性（v6.0.3）：
 * 1. 动态 Node 分级：
 *    - Node >= 22.0：完整启用昼夜双模式独立主题（浅色四预设 morandi / absolutely / meadow 等 + 深色 onyx / claude-warm / forest-night 三预设 + 外观「跟随系统」开关）、Google Sans Flex 原生西文引擎 × 更纱黑体 UI 精密字重桥接 + Anthropic Serif / 无衬线正文、输入框三态、2226条母语级汉化（含原生右键菜单跨隔离世界零 GC 汉化）、宿主独占指纹门禁、死锁与冷启动兜底包自愈及 2.33.0+ ~ 2.35.2+ CDP Opt-in 自动接力（M2 · SingletonLock/lockfile 零子进程空闲短路 + OS 分层启动参数与代理保留）。
 *    - Node >= 22.13：动态 `await import('node:sqlite')` 解锁底部实时会话指标胶囊（O(1) 增量尾行解析 + WSL2 双轨只读读取）；低版本优雅降级绝不崩溃。
 * 2. 模块化与热重载：
 *    - 周期性检测 `user/config.json`、`user/custom.css`、`user/i18n.override.json`、`user/custom.js` 的 mtime，
 *      用户或对方 Agent 修改 `user/` 层后 2.5 秒内自动重新构建签名并热更新至所有打开的 Antigravity 窗口。
 * 3. 双通道同进程共生：
 *    - 默认 `channel: "auto"` 同时探测 Stable 与 Insiders 调试端口（亦可通过 `--channel stable|insiders` 锁定单通道）。
 * 4. 安全模式隔离：
 *    - 支持 `--safe-mode` 启动参数，一键绕过 `user/` 改装层，仅加载 `core/` 黄金内核用于故障定界。
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { execFile, spawn, spawnSync } from 'node:child_process';
import { StringDecoder } from 'node:string_decoder';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const CORE_DIR = path.join(ROOT_DIR, 'core');
const USER_DIR = path.join(ROOT_DIR, 'user');
const CACHE_DIR = path.join(ROOT_DIR, '.cache');

// ============================================================================
// 0. 动态探测 node:sqlite（Node >= 22.13 自动解锁，低版本优雅降级）
// ============================================================================
let DatabaseSync = null;
try {
  const sqliteMod = await import('node:sqlite').catch(() => null);
  if (sqliteMod && typeof sqliteMod.DatabaseSync === 'function') {
    DatabaseSync = sqliteMod.DatabaseSync;
  }
} catch {
  DatabaseSync = null;
}

// ============================================================================
// 1. CLI 参数解析（同时兼容 --flag value 与 --flag=value）与跨平台路径探测
// ============================================================================
const args = process.argv.slice(2);
const hasFlag = (f) => args.some((a) => a === f || a.startsWith(f + '='));
function getArg(flag, fallback = null) {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === flag && i + 1 < args.length) return args[i + 1];
    if (args[i].startsWith(flag + '=')) return args[i].slice(flag.length + 1);
  }
  return fallback;
}

const SAFE_MODE = hasFlag('--safe-mode');
const FORCE_CLEANUP = hasFlag('--cleanup-only');
const RUN_ONCE = hasFlag('--once') || FORCE_CLEANUP;
const KEEP_ALIVE_ONLY = hasFlag('--keep-alive') || hasFlag('--if-not-running');
const CLI_CHANNEL = getArg('--channel', null);

function readJsonSafe(filePath, fallback = {}) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function readTextSafe(filePath, fallback = '') {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return fallback;
  }
}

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

function getFileMtimeSig(filePath) {
  try {
    const st = fs.statSync(filePath, { throwIfNoEntry: false });
    return st ? `${st.mtimeMs}:${st.size}` : '0:0';
  } catch {
    return '0:0';
  }
}

const wslDirsCache = new Map(); // cacheKey -> { sig, distro, dirs, probedAt, ttlMs }
let cachedRegWslDistros = { distros: [], probedAt: 0, promise: null };
let cachedRunningWslDistros = { ok: false, distros: new Set(), probedAt: 0, promise: null };
let wslUncBackoffUntil = 0;

function markUncSlowIfExceeded(unc, startMs, budgetMs = 400) {
  if (unc && Date.now() - startMs > budgetMs) {
    wslUncBackoffUntil = Date.now() + 45000;
    return true;
  }
  return false;
}

function parseWslRunningStdout(rawOut, exitCode = 0) {
  const buf = Buffer.isBuffer(rawOut) ? rawOut : Buffer.from(String(rawOut || ''), 'utf8');
  const text = (buf.includes(0) ? buf.toString('utf16le') : buf.toString('utf8')).replace(/^\uFEFF/, '');
  const running = new Set();
  if (exitCode === 0) {
    for (const line of text.split(/\r?\n/)) {
      const name = line.replace(/\0/g, '').trim();
      if (name && !/^docker-desktop/i.test(name) && /^[A-Za-z0-9._-]+$/.test(name)) {
        running.add(name.toLowerCase());
      }
    }
  }
  return running;
}

function parseWslLxssRegistryStdout(outText) {
  const distros = [];
  const out = String(outText || '');
  if (!out) return distros;
  const defMatch = out.match(/^\s*DefaultDistribution\s+REG_SZ\s+(\{[^\r\n]+\})/im);
  const defaultGuid = defMatch ? defMatch[1].trim().toLowerCase() : '';
  const byGuid = new Map();
  const blocks = out.split(/\r?\n(?=\s*HKEY_CURRENT_USER\\)/i);
  for (const blk of blocks) {
    const hdrMatch = blk.match(/\\Lxss\\(\{[^\\\r\n]+\})\s*$/im);
    if (!hdrMatch) continue;
    const guid = hdrMatch[1].trim().toLowerCase();
    const nameMatch = blk.match(/^\s*DistributionName\s+REG_SZ\s+([^\r\n]+)/im);
    if (!nameMatch) continue;
    const name = nameMatch[1].trim();
    if (!name || /^docker-desktop/i.test(name) || !/^[A-Za-z0-9._-]+$/.test(name)) continue;
    byGuid.set(guid, name);
  }
  if (defaultGuid && byGuid.has(defaultGuid)) {
    // wsl_state.json {"distro":""} 特指连接默认发行版；仅返回默认发行版，杜绝触碰其它已停止发行版触发 P9 冷启动唤醒
    distros.push(byGuid.get(defaultGuid));
  } else {
    for (const [, name] of byGuid.entries()) {
      if (!distros.includes(name)) {
        distros.push(name);
      }
    }
  }
  return distros;
}

function refreshRunningWslDistrosAsync() {
  if (process.platform !== 'win32') return Promise.resolve(cachedRunningWslDistros);
  if (cachedRunningWslDistros.promise) return cachedRunningWslDistros.promise;
  const p = new Promise((resolve) => {
    execFile(
      'wsl.exe',
      ['--list', '--running', '--quiet'],
      {
        windowsHide: true,
        timeout: 1200,
        encoding: 'buffer',
        maxBuffer: 256 * 1024,
        env: { ...process.env, WSL_UTF8: '1' }
      },
      (err, stdout) => {
        const now = Date.now();
        if (err && err.killed) {
          cachedRunningWslDistros = { ok: false, distros: cachedRunningWslDistros.distros, probedAt: now, promise: null };
        } else if (err && typeof err.code !== 'number') {
          cachedRunningWslDistros = { ok: false, distros: new Set(), probedAt: now, promise: null };
        } else {
          const code = err && typeof err.code === 'number' ? err.code : 0;
          const running = parseWslRunningStdout(stdout, code);
          cachedRunningWslDistros = { ok: code === 0, distros: running, probedAt: now, promise: null };
        }
        resolve(cachedRunningWslDistros);
      }
    );
  });
  cachedRunningWslDistros.promise = p;
  return p;
}

function refreshWslRegistryDistrosAsync() {
  if (process.platform !== 'win32') return Promise.resolve(cachedRegWslDistros.distros);
  if (cachedRegWslDistros.promise) return cachedRegWslDistros.promise;
  const p = new Promise((resolve) => {
    execFile(
      'reg',
      ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Lxss', '/s'],
      {
        windowsHide: true,
        encoding: 'buffer',
        timeout: 1500,
        maxBuffer: 512 * 1024
      },
      (err, stdout) => {
        const outStr = Buffer.isBuffer(stdout) ? stdout.toString('latin1') : String(stdout || '');
        const distros = !err && outStr ? parseWslLxssRegistryStdout(outStr) : cachedRegWslDistros.distros;
        cachedRegWslDistros = { distros, probedAt: Date.now(), promise: null };
        resolve(distros);
      }
    );
  });
  cachedRegWslDistros.promise = p;
  return p;
}

function inspectWin32WslProbeDemand(endpointsOrSingle) {
  try {
    if (process.platform !== 'win32') return { hasWsl: false, needsRegistry: false };
    const envDistro = String(process.env.ANTIGRAVITY_WSL_DISTRO || '').trim();
    const validEnvDistro = envDistro && !/^docker-desktop/i.test(envDistro) ? envDistro : '';
    if (endpointsOrSingle === undefined || endpointsOrSingle === null) {
      return validEnvDistro ? { hasWsl: true, needsRegistry: false } : { hasWsl: true, needsRegistry: true };
    }
    const list = Array.isArray(endpointsOrSingle) ? endpointsOrSingle : [endpointsOrSingle];
    let hasEligibleEndpoint = false;
    let hasWsl = false;
    let needsRegistry = false;
    for (const ep of list) {
      if (!ep || ep.explicitConvDir || !ep.portFile) continue;
      hasEligibleEndpoint = true;
      const wslStatePath = path.join(path.dirname(ep.portFile), 'wsl_state.json');
      if (getFileMtimeSig(wslStatePath) === '0:0') continue;
      hasWsl = true;
      const wslState = readJsonSafe(wslStatePath, {});
      const persisted = String(wslState?.distro || wslState?.distroName || wslState?.defaultDistro || '').trim();
      if (!persisted && !validEnvDistro) needsRegistry = true;
    }
    if (hasEligibleEndpoint && validEnvDistro) {
      hasWsl = true;
    }
    return { hasWsl, needsRegistry };
  } catch {
    return { hasWsl: false, needsRegistry: false };
  }
}

async function ensureWin32WslProbesWarmAsync() {
  try {
    if (process.platform !== 'win32') return;
    const demand = inspectWin32WslProbeDemand(arguments.length > 0 ? arguments[0] : undefined);
    if (!demand.hasWsl) return;
    const now = Date.now();
    const tasks = [];
    if (now - cachedRunningWslDistros.probedAt >= 30000) {
      tasks.push(refreshRunningWslDistrosAsync());
    }
    if (demand.needsRegistry && now - cachedRegWslDistros.probedAt >= 60000) {
      tasks.push(refreshWslRegistryDistrosAsync());
    }
    if (tasks.length > 0) {
      await Promise.all(tasks);
    }
  } catch {}
}

function resolveRunningWslDistros() {
  if (process.platform !== 'win32') return { ok: false, distros: new Set() };
  const now = Date.now();
  if (now - cachedRunningWslDistros.probedAt < 30000) {
    return cachedRunningWslDistros;
  }
  // 常驻守护态采用非阻塞 Stale-While-Revalidate，彻底消除 wsl.exe 80~1200ms 同步阻塞主事件循环；仅单次 CLI (--once) 冷态才同步探测一次
  if (!RUN_ONCE) {
    void refreshRunningWslDistrosAsync();
    return cachedRunningWslDistros;
  }
  try {
    const res = spawnSync('wsl.exe', ['--list', '--running', '--quiet'], {
      windowsHide: true,
      timeout: 1000,
      env: { ...process.env, WSL_UTF8: '1' }
    });
    if (res.error || res.status === null) {
      cachedRunningWslDistros = { ok: false, distros: new Set(), probedAt: now, promise: null };
      return cachedRunningWslDistros;
    }
    const running = parseWslRunningStdout(res.stdout, res.status);
    cachedRunningWslDistros = { ok: res.status === 0, distros: running, probedAt: now, promise: null };
    return cachedRunningWslDistros;
  } catch {
    cachedRunningWslDistros = { ok: false, distros: new Set(), probedAt: now, promise: null };
    return cachedRunningWslDistros;
  }
}

function resolveWslDistrosFromRegistry() {
  if (process.platform !== 'win32') return [];
  const now = Date.now();
  if (now - cachedRegWslDistros.probedAt < 60000) {
    return cachedRegWslDistros.distros;
  }
  if (!RUN_ONCE) {
    void refreshWslRegistryDistrosAsync();
    return cachedRegWslDistros.distros;
  }
  let distros = [];
  try {
    const res = spawnSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Lxss', '/s'], {
      windowsHide: true,
      encoding: 'buffer',
      timeout: 1200
    });
    if (res.status === 0 && res.stdout) {
      distros = parseWslLxssRegistryStdout(res.stdout.toString('latin1'));
    }
  } catch {}
  cachedRegWslDistros = { distros, probedAt: now, promise: null };
  return distros;
}

function resolveWin32WslConversationsDirs(portFile, geminiSubDir) {
  if (process.platform !== 'win32' || !portFile || !geminiSubDir) return [];
  const now = Date.now();
  if (now < wslUncBackoffUntil) return [];
  try {
    const wslStatePath = path.join(path.dirname(portFile), 'wsl_state.json');
    const fileSig = getFileMtimeSig(wslStatePath);
    const envDistro = String(process.env.ANTIGRAVITY_WSL_DISTRO || '').trim();
    if (fileSig === '0:0' && !envDistro) {
      wslDirsCache.delete(wslStatePath);
      return [];
    }
    const wslState = fileSig !== '0:0' ? readJsonSafe(wslStatePath, {}) : {};
    const persistedDistro = String(wslState?.distro || wslState?.distroName || wslState?.defaultDistro || '').trim();
    const rawDistro = persistedDistro || envDistro;

    const regList = rawDistro ? [] : resolveWslDistrosFromRegistry();
    const runningWsl = resolveRunningWslDistros();
    const regSig = rawDistro ? '' : regList.join(',');
    const runSig = runningWsl.ok ? [...runningWsl.distros].sort().join(',') : 'unavail';
    const compositeSig = `${fileSig}|env:${envDistro}|reg:${regSig}|run:${runSig}`;

    const cached = wslDirsCache.get(wslStatePath);
    const probesPending =
      !RUN_ONCE &&
      (cachedRunningWslDistros.probedAt === 0 || (!rawDistro && cachedRegWslDistros.probedAt === 0));
    const cachedTtl = cached?.ttlMs || (cached?.dirs?.length > 0 ? 60000 : 30000);
    if (cached && cached.sig === compositeSig && now - cached.probedAt < cachedTtl && !probesPending) {
      return cached.dirs;
    }

    let candidateDistros = [];
    if (rawDistro) {
      if (!/^docker-desktop/i.test(rawDistro) && /^[A-Za-z0-9._-]+$/.test(rawDistro)) {
        candidateDistros = [rawDistro];
      }
    } else if (fileSig !== '0:0') {
      candidateDistros = regList.slice();
    }
    if (candidateDistros.length === 0) {
      const ttlMs = !rawDistro && cachedRegWslDistros.probedAt === 0 ? 3000 : 45000;
      wslDirsCache.set(wslStatePath, { sig: compositeSig, distro: '', dirs: [], probedAt: now, ttlMs });
      return [];
    }

    // 仅探测已确认正在运行的 WSL 发行版；在异步探测尚未完成预热或 wsl.exe 失败/超时(!ok)时绝不穿透触碰 UNC，彻底杜绝冷唤醒 Stopped VM
    if (!RUN_ONCE && cachedRunningWslDistros.probedAt === 0) {
      return cached?.dirs || [];
    }
    if (!runningWsl.ok) {
      wslDirsCache.set(wslStatePath, { sig: compositeSig, distro: '', dirs: [], probedAt: now, ttlMs: 30000 });
      return [];
    }
    candidateDistros = candidateDistros.filter((d) => runningWsl.distros.has(d.toLowerCase()));
    if (candidateDistros.length === 0) {
      wslDirsCache.set(wslStatePath, { sig: compositeSig, distro: '', dirs: [], probedAt: now, ttlMs: 30000 });
      return [];
    }

    const t0 = Date.now();
    const subParts = geminiSubDir.split('/');
    const found = [];
    outer: for (const distro of candidateDistros) {
      for (const uncHost of ['wsl.localhost', 'wsl$']) {
        const distroRoot = `\\\\${uncHost}\\${distro}`;
        if (!fs.existsSync(distroRoot)) {
          if (markUncSlowIfExceeded(true, t0)) break outer;
          continue;
        }
        const homeRoot = path.join(distroRoot, 'home');
        if (fs.existsSync(homeRoot)) {
          try {
            for (const userEntry of fs.readdirSync(homeRoot)) {
              const convDir = path.join(homeRoot, userEntry, ...subParts, 'conversations');
              if (fs.existsSync(convDir)) found.push(convDir);
            }
          } catch {}
        }
        const rootConvDir = path.join(distroRoot, 'root', ...subParts, 'conversations');
        if (fs.existsSync(rootConvDir)) found.push(rootConvDir);
        if (markUncSlowIfExceeded(true, t0)) break outer;
        // 首个发行版命中会话目录后立即终止内外层探测，杜绝继续访问其它已停止发行版触发虚拟机唤醒
        if (found.length > 0) break outer;
      }
      if (markUncSlowIfExceeded(true, t0)) break;
    }
    markUncSlowIfExceeded(true, t0);
    const uniqueDirs = Array.from(new Set(found));
    if (Date.now() < wslUncBackoffUntil && uniqueDirs.length === 0 && cached?.dirs?.length) {
      return cached.dirs;
    }
    wslDirsCache.set(wslStatePath, {
      sig: compositeSig,
      distro: candidateDistros.join(','),
      dirs: uniqueDirs,
      probedAt: Date.now(),
      ttlMs: uniqueDirs.length > 0 ? 60000 : 30000
    });
    return uniqueDirs;
  } catch {
    wslUncBackoffUntil = Date.now() + 45000;
    return [];
  }
}

function resolveChannelPaths(singleChannel = 'stable', userCfg = {}) {
  const home = os.homedir();
  const isInsiders = singleChannel === 'insiders';
  const appDirName = isInsiders ? 'Antigravity - Insiders' : 'Antigravity';
  const geminiSubDir = isInsiders ? '.gemini/antigravity-insiders' : '.gemini/antigravity';

  let defaultPortFile;
  if (process.platform === 'darwin') {
    defaultPortFile = path.join(home, 'Library', 'Application Support', appDirName, 'DevToolsActivePort');
  } else if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    defaultPortFile = path.join(appData, appDirName, 'DevToolsActivePort');
  } else {
    const xdgConfig = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
    defaultPortFile = path.join(xdgConfig, appDirName, 'DevToolsActivePort');
  }

  const defaultConvDir = path.join(home, geminiSubDir, 'conversations');
  const dotDir = path.join(home, isInsiders ? '.antigravity-insiders' : '.antigravity');
  const argvPath = path.join(dotDir, 'argv.json');
  let fallbackPort = isInsiders ? 9223 : 9222;
  try {
    if (fs.existsSync(argvPath)) {
      const stripped = fs
        .readFileSync(argvPath, 'utf8')
        .replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
      const m = stripped.match(/"remote-debugging-port"\s*:\s*(\d+)/);
      if (m && parseInt(m[1], 10) > 0) fallbackPort = parseInt(m[1], 10);
    }
  } catch {}

  const portFile = getArg('--port-file', userCfg.portFile || defaultPortFile);
  const channelInstalled =
    fs.existsSync(portFile) || fs.existsSync(path.dirname(defaultPortFile)) || fs.existsSync(dotDir);
  const explicitConvDir = getArg('--conversations-dir', userCfg.conversationsDir || '');
  const primaryConvDir = explicitConvDir || defaultConvDir;

  const customFallbackPort =
    Number(userCfg.fallbackPort) > 0 ? Number(userCfg.fallbackPort) : Number(userCfg.port) > 0 ? Number(userCfg.port) : 0;

  return {
    channel: singleChannel,
    portFile,
    geminiSubDir,
    explicitConvDir: Boolean(explicitConvDir),
    fallbackPort: customFallbackPort || fallbackPort,
    channelInstalled,
    conversationsDir: primaryConvDir
  };
}

function resolveActiveChannelEndpoints(channelMode = 'auto', userCfg = {}) {
  const explicitPortFile = getArg('--port-file', userCfg.portFile || '');
  if (explicitPortFile) {
    const ch = channelMode === 'insiders' ? 'insiders' : 'stable';
    return [resolveChannelPaths(ch, userCfg)];
  }
  if (channelMode === 'stable') {
    return [resolveChannelPaths('stable', userCfg)];
  }
  if (channelMode === 'insiders') {
    return [resolveChannelPaths('insiders', userCfg)];
  }
  // 'auto' 或 'both'：同时轮询 Stable 与 Insiders 两个通道，互不抢占
  return [resolveChannelPaths('stable', userCfg), resolveChannelPaths('insiders', userCfg)];
}

// ============================================================================
// 2. 动态构建注入载荷（支持 core/ + user/ 实时合并与热更新签名）
// ============================================================================
const BASE_VERSION = '20270102-v6.5.3';
let cachedBundleSig = '';
let cachedInjectScript = '';
let cachedIframeInjectScript = '';
let cachedPatchVersion = '';

const UPDATE_CACHE_FILE = path.join(CACHE_DIR, 'update-check.json');
const PLUGIN_UPDATE_CACHE_FILE = path.join(CACHE_DIR, 'plugin-updates.json');
const PLUGIN_REGISTRY_FILE = path.join(USER_DIR, 'plugins.json');
const PLUGIN_MAX_REGISTERED = 16;
const PLUGIN_REGISTRY_MAX_BYTES = 65536;
const PLUGIN_INTER_REQUEST_DELAY_MS = 150;
const PLUGIN_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;
const GH_PLUGIN_REPO_RE = /^([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})$/;
const STRICT_PLUGIN_SEMVER_RE =
  /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z.-]+))?$/;
const UNSAFE_HINT_CHARS_RE = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\u2028\u2029\u115F\u1160\u3164\uFFA0]/u;
const UNSAFE_NAME_CHARS_GLOBAL_RE = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\u2028\u2029\u115F\u1160\u3164\uFFA0]/gu;
const SELF_REPO_SLUGS = new Set([
  'anarcadia/chuanban-antigravity-theme-patch',
  'anarcadia/chuanban-antigravity-theme'
]);
const UPDATE_LOCK_FILE = path.join(CACHE_DIR, 'upgrade.lock');
const UPDATE_LAST_RESULT_FILE = path.join(CACHE_DIR, 'last-upgrade-result.json');
const UPDATE_UPGRADE_LOG_FILE = path.join(CACHE_DIR, 'last-upgrade.log');
const UPDATE_LOOPBACK_TEST_FILE = path.join(CACHE_DIR, 'loopback-update-test.json');

function readActiveUpgradeLock() {
  try {
    if (!fs.existsSync(UPDATE_LOCK_FILE)) return { active: false, pid: 0, phase: '' };
    const st = fs.statSync(UPDATE_LOCK_FILE);
    if (Date.now() - st.mtimeMs > 15 * 60 * 1000) return { active: false, pid: 0, phase: '' };
    const parsed = JSON.parse(fs.readFileSync(UPDATE_LOCK_FILE, 'utf8'));
    const pid = Number(parsed?.pid) || 0;
    if (pid <= 0) return { active: false, pid: 0, phase: '' };
    let alive = false;
    try {
      process.kill(pid, 0);
      alive = true;
    } catch (err) {
      if (err && err.code === 'EPERM') alive = true;
    }
    if (!alive) return { active: false, pid: 0, phase: '' };
    return { active: true, pid, phase: typeof parsed?.phase === 'string' ? parsed.phase : 'download' };
  } catch {
    return { active: false, pid: 0, phase: '' };
  }
}
const UPDATE_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const UPDATE_CHECK_ERROR_BACKOFF_MS = 60 * 60 * 1000;
const UPDATE_MANUAL_COOLDOWN_MS = 2000;
const UPDATE_UPGRADE_COOLDOWN_MS = 10000;
const UPDATE_UPGRADE_TIMEOUT_MS = 360000;
const UPDATE_HOST_VERSION_TTL_MS = 10 * 60 * 1000;
const UPDATE_INITIAL_DELAY_MS = 30 * 1000;
const UPDATE_REPO_URL = 'https://github.com/Anarcadia/chuanban-antigravity-theme-patch';
const UPDATE_OFFICIAL_R2_URL = 'https://img.chuanban.cc/themes/chuanban-antigravity/latest.json';
const UPDATE_OFFICIAL_GH_URL = `${UPDATE_REPO_URL}/releases/latest/download/latest.json`;
const UPDATE_OFFICIAL_GH_LATEST_URL = `${UPDATE_REPO_URL}/releases/latest`;
let updateCheckInFlight = false;
let pluginUpdateCheckInFlight = false;
let updateUpgradeInFlight = false;
let lastManualUpdateCheckAt = 0;
let lastManualPluginUpdateCheckAt = 0;
let lastUpgradeTriggerAt = 0;
let lastUpdateErrorAt = 0;
let lastPluginUpdateErrorAt = 0;
let pluginAutoInitialCheckTimer = null;
let lastUpgradeError = '';
let updateUpgradeWatchdog = null;
let cachedHostAppVersions = { versions: null, probedAt: 0, promise: null };
let cachedRegisteredPlugins = { diskSig: '', list: [], byId: Object.create(null) };
let pluginUpdateCacheState = {
  loaded: false,
  checkedAt: null,
  items: Object.create(null)
};
let updateCheckState = {
  loaded: false,
  checkedAt: null,
  source: null,
  latestVersion: null,
  minAntigravityVersion: null,
  minInsidersBuild: null,
  minNodeVersion: null,
  hostAppVersion: null,
  dismissedVersion: null,
  changelog: [],
  bundleBytes: null,
  releaseUrl: UPDATE_OFFICIAL_GH_LATEST_URL
};

function isDaemonLoopbackHttpUrl(urlStr) {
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

function withDaemonManifestCacheBust(urlStr) {
  try {
    const u = new URL(String(urlStr || '').trim());
    if (u.protocol !== 'https:') return urlStr;
    u.searchParams.set('_cb', String(Math.floor(Date.now() / 60000)));
    return u.toString();
  } catch {
    return urlStr;
  }
}

function readActiveDaemonLoopbackUpdateConfig() {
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
      r2Url: `${envOrigin}/r2/latest.json`,
      ghUrl: `${envOrigin}/gh/latest.json`,
      ghLatestUrl: `${envOrigin}/gh/releases/latest`
    };
  }
  try {
    if (!fs.existsSync(UPDATE_LOOPBACK_TEST_FILE)) return null;
    const parsed = JSON.parse(fs.readFileSync(UPDATE_LOOPBACK_TEST_FILE, 'utf8'));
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
      r2Url: `${fileOrigin}/r2/latest.json`,
      ghUrl: `${fileOrigin}/gh/latest.json`,
      ghLatestUrl: `${fileOrigin}/gh/releases/latest`
    };
  } catch {
    return null;
  }
}

function isAllowedOfficialUpdateUrl(urlStr, { allowLoopbackOrigin = null } = {}) {
  try {
    const u = new URL(String(urlStr || '').trim());
    if (allowLoopbackOrigin && u.origin === allowLoopbackOrigin && isDaemonLoopbackHttpUrl(u.href)) {
      return true;
    }
    if (u.protocol !== 'https:') return false;
    if (u.hostname === 'img.chuanban.cc' && u.pathname.startsWith('/themes/chuanban-antigravity/')) return true;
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

function isAllowedOfficialReleasePageUrl(urlStr) {
  try {
    const raw = String(urlStr || '').trim();
    if (!raw || /[\u0000-\u0020\u007F]/.test(raw)) return false;
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.hostname !== 'github.com' || u.port || u.username || u.password || u.search || u.hash) {
      return false;
    }
    if (u.pathname === '/Anarcadia/chuanban-antigravity-theme-patch/releases') return true;
    if (
      u.pathname.startsWith('/Anarcadia/chuanban-antigravity-theme-patch/releases/') &&
      !u.pathname.startsWith('/Anarcadia/chuanban-antigravity-theme-patch/releases/download/') &&
      !u.pathname.includes('..')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function extractUpdateSemverTuple(verStr) {
  const m = String(verStr || '').trim().match(/(\d+)\.(\d+)\.(\d+)/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function compareUpdateSemverTuples(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

function parseUpdateFullSemver(verStr) {
  const cleaned = String(verStr || '')
    .trim()
    .replace(/-(?:en|stable|insiders|disabled)(?:-.*)?$/i, '')
    .replace(/\+[0-9A-Za-z.-]+$/, '');
  const m = cleaned.match(/(?:^|v)(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/i);
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    prerelease: m[4] ? m[4].split('.') : []
  };
}

function compareUpdateFullSemver(aStr, bStr) {
  const a = parseUpdateFullSemver(aStr);
  const b = parseUpdateFullSemver(bStr);
  if (!a || !b) return 0;
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  if (a.patch !== b.patch) return a.patch - b.patch;
  const preA = a.prerelease;
  const preB = b.prerelease;
  if (preA.length === 0 && preB.length === 0) return 0;
  if (preA.length === 0) return 1;
  if (preB.length === 0) return -1;
  const len = Math.min(preA.length, preB.length);
  for (let i = 0; i < len; i++) {
    const sa = preA[i];
    const sb = preB[i];
    if (sa === sb) continue;
    const numA = /^\d+$/.test(sa);
    const numB = /^\d+$/.test(sb);
    if (numA && numB) {
      const diff = Number(sa) - Number(sb);
      if (diff !== 0) return diff;
    } else if (numA !== numB) {
      return numA ? -1 : 1;
    } else {
      return sa > sb ? 1 : -1;
    }
  }
  return preA.length - preB.length;
}

function isPatchUpdateNewer(currentVer, candidateVer) {
  const cur = parseUpdateFullSemver(currentVer);
  const cand = parseUpdateFullSemver(candidateVer);
  if (!cur || !cand) return false;
  return compareUpdateFullSemver(candidateVer, currentVer) > 0;
}

function isPatchMinVersionSatisfied(currentVer, minVer) {
  if (!minVer || !currentVer) return true;
  const cur = extractUpdateSemverTuple(currentVer);
  const min = extractUpdateSemverTuple(minVer);
  if (!cur || !min) return true;
  return compareUpdateSemverTuples(cur, min) >= 0;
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
  // Fail-open for unrecognized non-semver Insiders version schemes (e.g. non-macOS builds) instead of comparing against Stable semver floor
  if (channel === 'insiders' && !/^(?:[2-9]|\d{2,})\.\d+/.test(raw)) {
    return true;
  }
  return isPatchMinVersionSatisfied(raw, minVer);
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
    // Only use cached fallback when no fresh per-channel probe exists yet.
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

function formatHostIncompatibleError(version, minAntigravityVersion, minInsidersBuild = null) {
  const raw = String(version || '').trim();
  if (INSIDERS_TIMESTAMP_VER_RE.test(raw)) {
    const floor = normalizeInsidersBuildFloor(minInsidersBuild) || DEFAULT_MIN_INSIDERS_BUILD;
    return `Antigravity Insiders build >= ${floor} required (current: ${raw})`;
  }
  return `Antigravity >= ${minAntigravityVersion} required (current: ${raw || 'unknown'})`;
}

function getAttachedHostChannels() {
  const channels = new Set();
  for (const [, entry] of attachedTargets.entries()) {
    const ch = entry?.endpoint?.channel;
    if (ch === 'stable' || ch === 'insiders') channels.add(ch);
  }
  return [...channels];
}

async function resolveHostAppVersionsAsync({ force = false } = {}) {
  const now = Date.now();
  if (!force && cachedHostAppVersions.probedAt > 0 && now - cachedHostAppVersions.probedAt < UPDATE_HOST_VERSION_TTL_MS) {
    return cachedHostAppVersions.versions;
  }
  if (cachedHostAppVersions.promise) return cachedHostAppVersions.promise;

  const p = (async () => {
    const home = os.homedir();
    const detected = { stable: null, insiders: null };
    try {
      if (process.platform === 'darwin') {
        const channelPlists = {
          stable: [
            '/Applications/Antigravity.app/Contents/Info.plist',
            path.join(home, 'Applications', 'Antigravity.app', 'Contents', 'Info.plist')
          ],
          insiders: [
            '/Applications/Antigravity - Insiders.app/Contents/Info.plist',
            path.join(home, 'Applications', 'Antigravity - Insiders.app', 'Contents', 'Info.plist')
          ]
        };
        for (const [ch, candidates] of Object.entries(channelPlists)) {
          for (const plist of candidates) {
            if (!fs.existsSync(plist)) continue;
            const xml = fs.readFileSync(plist, 'utf8');
            const m = xml.match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/);
            if (m && m[1]) {
              detected[ch] = m[1].trim();
              break;
            }
          }
        }
      } else if (process.platform === 'linux') {
        const channelPkgs = {
          stable: [
            '/usr/share/antigravity/resources/app/package.json',
            '/opt/Antigravity/resources/app/package.json'
          ],
          insiders: [
            '/usr/share/antigravity-insiders/resources/app/package.json',
            '/opt/Antigravity - Insiders/resources/app/package.json'
          ]
        };
        for (const [ch, candidates] of Object.entries(channelPkgs)) {
          for (const pkgPath of candidates) {
            if (!fs.existsSync(pkgPath)) continue;
            const pkg = readJsonSafe(pkgPath, null);
            if (pkg && typeof pkg.version === 'string' && pkg.version.trim()) {
              detected[ch] = pkg.version.trim();
              break;
            }
          }
        }
      } else if (process.platform === 'win32') {
        const stableRes = resolveWin32HostExeFast({
          channel: 'stable',
          targetDir: ROOT_DIR,
          configWin32HostExe: activeConfig.win32HostExe,
          homeDir: home
        });
        const insidersRes = resolveWin32HostExeFast({
          channel: 'insiders',
          targetDir: ROOT_DIR,
          configWin32HostExe: activeConfig.win32HostExe,
          homeDir: home
        });
        const stableExplicit = ['cli-arg', 'env', 'user-config'].includes(stableRes.source);
        const insidersExplicit = ['cli-arg', 'env', 'user-config'].includes(insidersRes.source);
        const stableExe = stableRes.exePath;
        const insidersExe = insidersRes.exePath;
        const ps = [
          `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8`,
          `$ErrorActionPreference = 'SilentlyContinue'`,
          `$running = @{}`,
          `try { Get-CimInstance Win32_Process -Filter "Name = 'Antigravity.exe' OR Name = 'Antigravity - Insiders.exe'" -ErrorAction Stop | Where-Object { $_.CommandLine -notmatch '--type=|--crashpad|--utility-sub-type=|--import=|sidecar_sdk|--ms-enable-electron-run-as-node' -and $_.ExecutablePath } | ForEach-Object { $ch = if ($_.Name -match 'Insiders') { 'insiders' } else { 'stable' }; if (-not $running.ContainsKey($ch)) { $running[$ch] = [string]$_.ExecutablePath } } } catch {}`,
          `if ($running.Count -eq 0) { Get-Process -Name 'Antigravity','Antigravity - Insiders' -ErrorAction SilentlyContinue | Group-Object ProcessName | ForEach-Object { $p = ($_.Group | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1); if ($null -eq $p) { $p = $_.Group | Select-Object -First 1 }; if ($null -ne $p) { try { $ep = [string]$p.Path; if ($ep) { $ch = if ($_.ProcessName -match 'Insiders') { 'insiders' } else { 'stable' }; if (-not $running.ContainsKey($ch)) { $running[$ch] = $ep } } } catch {} } } }`,
          `$rStableExe = [string]$running['stable']`,
          `$rInsidersExe = [string]$running['insiders']`,
          `$rStableVer = if ($rStableExe -and (Test-Path -LiteralPath $rStableExe)) { (Get-Item -LiteralPath $rStableExe).VersionInfo.ProductVersion } else { $null }`,
          `$rInsidersVer = if ($rInsidersExe -and (Test-Path -LiteralPath $rInsidersExe)) { (Get-Item -LiteralPath $rInsidersExe).VersionInfo.ProductVersion } else { $null }`,
          `$s = ${stableExe ? `(Get-Item -LiteralPath '${stableExe.replace(/'/g, "''")}').VersionInfo.ProductVersion` : '$null'}`,
          `$i = ${insidersExe ? `(Get-Item -LiteralPath '${insidersExe.replace(/'/g, "''")}').VersionInfo.ProductVersion` : '$null'}`,
          `@{ stable = $s; insiders = $i; runningStableExe = $rStableExe; runningStableVer = $rStableVer; runningInsidersExe = $rInsidersExe; runningInsidersVer = $rInsidersVer } | ConvertTo-Json -Compress`
        ].join('; ');
        const r = await execFileAsync(
          'powershell',
          ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps],
          4500
        );
        if (r.ok && r.stdout.trim()) {
          try {
            const info = JSON.parse(r.stdout.trim());
            const pickChannelVersion = (ch, explicit, fallbackVer, runExe, runVer) => {
              if (!explicit && typeof runExe === 'string' && runExe.trim()) {
                const valid = validateWin32HostExe(runExe, ch);
                if (valid) {
                  writeWin32HostExeCacheEntry(ROOT_DIR, ch, valid.exePath, 'running-process');
                  if (typeof runVer === 'string' && runVer.trim()) {
                    return runVer.trim();
                  }
                }
              }
              return typeof fallbackVer === 'string' && fallbackVer.trim() ? fallbackVer.trim() : null;
            };
            detected.stable = pickChannelVersion(
              'stable',
              stableExplicit,
              info.stable,
              info.runningStableExe,
              info.runningStableVer
            );
            detected.insiders = pickChannelVersion(
              'insiders',
              insidersExplicit,
              info.insiders,
              info.runningInsidersExe,
              info.runningInsidersVer
            );
          } catch {}
        }
      }
    } catch {}
    cachedHostAppVersions = { versions: detected, probedAt: Date.now(), promise: null };
    return detected;
  })();

  cachedHostAppVersions.promise = p;
  return p;
}

let lastObservedUpdateDiskSig = '';

function computeUpdateDiskSig() {
  return `${getFileMtimeSig(UPDATE_CACHE_FILE)}|${getFileMtimeSig(PLUGIN_UPDATE_CACHE_FILE)}|${getFileMtimeSig(PLUGIN_REGISTRY_FILE)}|${getFileMtimeSig(UPDATE_LAST_RESULT_FILE)}|${getFileMtimeSig(path.join(CORE_DIR, 'manifest.json'))}|${getFileMtimeSig(UPDATE_LOOPBACK_TEST_FILE)}`;
}

function readUpdateCacheFromDisk() {
  const parsed = readJsonSafe(UPDATE_CACHE_FILE, null);
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    updateCheckState = {
      loaded: true,
      checkedAt: typeof parsed.checkedAt === 'string' ? parsed.checkedAt : null,
      source: typeof parsed.source === 'string' ? parsed.source : null,
      latestVersion: typeof parsed.latestVersion === 'string' ? parsed.latestVersion.replace(/^v/i, '') : null,
      minAntigravityVersion:
        typeof parsed.minAntigravityVersion === 'string' && parsed.minAntigravityVersion.trim()
          ? parsed.minAntigravityVersion.trim()
          : null,
      minInsidersBuild: normalizeInsidersBuildFloor(parsed.minInsidersBuild),
      minNodeVersion:
        typeof parsed.minNodeVersion === 'string' && parsed.minNodeVersion.trim() ? parsed.minNodeVersion.trim() : null,
      hostAppVersion:
        typeof parsed.hostAppVersion === 'string' && parsed.hostAppVersion.trim() ? parsed.hostAppVersion.trim() : null,
      dismissedVersion: typeof parsed.dismissedVersion === 'string' ? parsed.dismissedVersion.replace(/^v/i, '') : null,
      changelog: Array.isArray(parsed.changelog) ? parsed.changelog.filter((s) => typeof s === 'string').slice(0, 6) : [],
      bundleBytes: Number.isFinite(Number(parsed.bundleBytes)) && Number(parsed.bundleBytes) > 0 ? Number(parsed.bundleBytes) : null,
      releaseUrl:
        typeof parsed.releaseUrl === 'string' && isAllowedOfficialReleasePageUrl(parsed.releaseUrl)
          ? parsed.releaseUrl
          : UPDATE_OFFICIAL_GH_LATEST_URL
    };
  } else {
    updateCheckState.loaded = true;
  }
  const lastRes = readJsonSafe(UPDATE_LAST_RESULT_FILE, null);
  if (lastRes && typeof lastRes === 'object' && !Array.isArray(lastRes)) {
    const curInstalled = getInstalledCurrentVersion();
    const attempted = typeof lastRes.attemptedVersion === 'string' ? lastRes.attemptedVersion.replace(/^v/i, '') : '';
    if (lastRes.ok === false && typeof lastRes.error === 'string' && lastRes.error.trim() && (!attempted || attempted !== curInstalled)) {
      lastUpgradeError = lastRes.error.trim().slice(0, 140);
    } else if (lastRes.ok === true) {
      lastUpgradeError = '';
    }
  }
  lastObservedUpdateDiskSig = computeUpdateDiskSig();
  return updateCheckState;
}

function writeUpdateCacheAtomic(nextObj) {
  const tmpPath = `${UPDATE_CACHE_FILE}.tmp-${process.pid}-${Date.now()}`;
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    atomicWriteTextFileSync(tmpPath, UPDATE_CACHE_FILE, `${JSON.stringify(nextObj, null, 2)}\n`);
    lastObservedUpdateDiskSig = computeUpdateDiskSig();
  } catch {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
  }
}

function syncUpdateDiskStateIfChanged() {
  if (SAFE_MODE || RUN_ONCE || daemonExiting) return false;
  if (!updateCheckState.loaded) {
    readUpdateCacheFromDisk();
    readPluginUpdateCacheFromDisk();
    return false;
  }
  if (updateCheckInFlight || pluginUpdateCheckInFlight || updateUpgradeInFlight) return false;
  const curSig = computeUpdateDiskSig();
  if (curSig === lastObservedUpdateDiskSig) return false;
  readUpdateCacheFromDisk();
  readPluginUpdateCacheFromDisk();
  cachedBundleSig = '';
  if (activeConfig?.enabled && activeConfig?.modules?.updateCheck !== false && attachedTargets.size > 0) {
    broadcastUpdateStatusToTargets(getPublicUpdateStatus());
  }
  // D7: 新登记且从未检查过的社区插件，防抖 1.5s 后自动触发一次非 force 首查（无需苦等 6h）
  if (
    activeConfig?.enabled &&
    activeConfig?.modules?.updateCheck !== false &&
    activeConfig?.modules?.pluginUpdateCheck !== false
  ) {
    const reg = readRegisteredCommunityPlugins();
    const hasNeverChecked = reg.list.some((entry) => {
      const c = Object.prototype.hasOwnProperty.call(pluginUpdateCacheState.items, entry.id)
        ? pluginUpdateCacheState.items[entry.id]
        : null;
      return !c || !c.checkedAt || c.repo !== entry.repo;
    });
    if (hasNeverChecked && !pluginAutoInitialCheckTimer) {
      pluginAutoInitialCheckTimer = setTimeout(() => {
        pluginAutoInitialCheckTimer = null;
        void checkForPluginUpdatesAsync({ force: false });
      }, 1500);
      if (typeof pluginAutoInitialCheckTimer.unref === 'function') {
        pluginAutoInitialCheckTimer.unref();
      }
    }
  }
  return true;
}

function getInstalledCurrentVersion() {
  const manifest = readJsonSafe(path.join(CORE_DIR, 'manifest.json'), null);
  if (manifest && typeof manifest.version === 'string' && manifest.version.trim()) {
    return manifest.version.trim().replace(/^v/i, '');
  }
  const cleaned = String(BASE_VERSION || '').replace(/-(?:en|stable|insiders|disabled)(?:-.*)?$/i, '');
  const m = cleaned.match(/(\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?)/);
  return m ? m[1] : '6.1.7';
}

function formatCliPathArg(filePath) {
  const s = String(filePath || '');
  if (process.platform === 'win32') {
    return `"${s.replace(/\\+$/, (m) => m + m).replace(/"/g, '\\"')}"`;
  }
  return `"${s.replace(/(["\\$`])/g, '\\$1')}"`;
}

function getPublicUpdateStatus() {
  if (!updateCheckState.loaded) {
    readUpdateCacheFromDisk();
  }
  const currentVersion = getInstalledCurrentVersion();
  const latestVersion = updateCheckState.latestVersion || null;
  const minAntigravityVersion = updateCheckState.minAntigravityVersion || null;
  const minInsidersBuild = updateCheckState.minInsidersBuild || null;
  const minNodeVersion = updateCheckState.minNodeVersion || null;
  const hostEval = evaluateHostAppCompatibility({
    channel: activeConfig?.channel || CLI_CHANNEL || 'auto',
    channelVersions: cachedHostAppVersions.versions,
    activeChannels: getAttachedHostChannels(),
    fallbackVersion: updateCheckState.hostAppVersion || null,
    minAntigravityVersion,
    minInsidersBuild
  });
  const hostAppVersion = hostEval.version;
  const semverNewer = Boolean(latestVersion && isPatchUpdateNewer(currentVersion, latestVersion));
  const hostCompatible = hostEval.compatible;
  const nodeCompatible = isPatchMinVersionSatisfied(process.versions.node, minNodeVersion);
  const incompatibleHost = Boolean(semverNewer && !hostCompatible);
  const hostCompatibilityBlocker = incompatibleHost
    ? {
        channel:
          hostEval.channel === 'insiders' || INSIDERS_TIMESTAMP_VER_RE.test(String(hostAppVersion || ''))
            ? 'insiders'
            : 'stable',
        minimum:
          hostEval.channel === 'insiders' || INSIDERS_TIMESTAMP_VER_RE.test(String(hostAppVersion || ''))
            ? normalizeInsidersBuildFloor(minInsidersBuild) || DEFAULT_MIN_INSIDERS_BUILD
            : minAntigravityVersion || '2.34.0',
        current: hostAppVersion || null
      }
    : null;
  const incompatibleNode = Boolean(semverNewer && !nodeCompatible);
  const updateAvailable = Boolean(semverNewer && hostCompatible && nodeCompatible);
  const dismissedVersion = updateCheckState.dismissedVersion || null;
  const dismissed = Boolean(updateAvailable && dismissedVersion && dismissedVersion === latestVersion);
  const enabled = Boolean(activeConfig?.modules?.updateCheck !== false);
  if (
    !SAFE_MODE &&
    !RUN_ONCE &&
    enabled &&
    minAntigravityVersion &&
    cachedHostAppVersions.probedAt === 0 &&
    !cachedHostAppVersions.promise
  ) {
    void resolveHostAppVersionsAsync().then((versions) => {
      const refreshed = evaluateHostAppCompatibility({
        channel: activeConfig?.channel || CLI_CHANNEL || 'auto',
        channelVersions: versions,
        activeChannels: getAttachedHostChannels(),
        fallbackVersion: updateCheckState.hostAppVersion || null,
        minAntigravityVersion: updateCheckState.minAntigravityVersion || null,
        minInsidersBuild: updateCheckState.minInsidersBuild || null
      });
      if (refreshed.version && refreshed.version !== updateCheckState.hostAppVersion) {
        updateCheckState.hostAppVersion = refreshed.version;
      }
      if (!daemonExiting && attachedTargets.size > 0) {
        broadcastUpdateStatusToTargets(getPublicUpdateStatus());
      }
    });
  }
  return {
    enabled,
    currentVersion,
    latestVersion,
    updateAvailable,
    incompatibleHost,
    hostCompatibilityBlocker,
    incompatibleNode,
    hostAppVersion,
    minAntigravityVersion,
    minNodeVersion,
    dismissed,
    dismissedVersion,
    checkedAt: updateCheckState.checkedAt,
    source: updateCheckState.source,
    changelog: updateCheckState.changelog,
    bundleBytes: updateCheckState.bundleBytes,
    releaseUrl: updateCheckState.releaseUrl || UPDATE_OFFICIAL_GH_LATEST_URL,
    upgradeCommand: `node ${formatCliPathArg(path.join(ROOT_DIR, 'install.mjs'))} upgrade`,
    checking: updateCheckInFlight,
    upgrading: updateUpgradeInFlight,
    upgradeError: lastUpgradeError || null,
    pluginUpdates: getPublicPluginUpdatesStatus()
  };
}

function getUpdateStatusPreloadSig() {
  if (SAFE_MODE || activeConfig?.modules?.updateCheck === false) return 'off';
  const st = getPublicUpdateStatus();
  const blocker = st.hostCompatibilityBlocker
    ? `${st.hostCompatibilityBlocker.channel || ''}:${st.hostCompatibilityBlocker.minimum || ''}:${st.hostCompatibilityBlocker.current || ''}`
    : '';
  const pSt = st.pluginUpdates;
  const pSig = pSt
    ? `${pSt.enabled ? 1 : 0}:${pSt.checking ? 1 : 0}:${pSt.count}:${pSt.availableCount}:${pSt.dismissedCount}:${pSt.checkedAt || ''}:${Object.keys(pSt.items || {})
        .map((k) => {
          const it = pSt.items[k];
          return `${k}@${it.currentVersion}->${it.latestVersion || ''}:${it.updateAvailable ? 1 : 0}:${it.dismissed ? 1 : 0}`;
        })
        .join(',')}`
    : 'none';
  return `${st.currentVersion || ''}|${st.latestVersion || ''}|${st.updateAvailable ? 1 : 0}|${st.dismissed ? 1 : 0}|${st.incompatibleHost ? 1 : 0}|${blocker}|${st.incompatibleNode ? 1 : 0}|${st.hostAppVersion || ''}|${st.minAntigravityVersion || ''}|${updateCheckState.minInsidersBuild || ''}|${st.minNodeVersion || ''}|${st.checkedAt || ''}|${st.checking ? 1 : 0}|${st.upgrading ? 1 : 0}|${st.upgradeError || ''}|p:${pSig}`;
}

function broadcastUpdateStatusToTargets(statusPayload) {
  if (!activeConfig?.enabled) return;
  cachedBundleSig = '';
  rebuildBundleIfNeeded({ fromUiPersist: true });
  const expr = `window.__ag_on_update_status && window.__ag_on_update_status(${JSON.stringify(statusPayload)})`;
  const tasks = [];
  for (const [, entry] of attachedTargets.entries()) {
    if (!entry?.hostConfirmed || entry.type !== 'page') continue;
    if (entry.updateNewDocScript) {
      tasks.push(entry.updateNewDocScript(true).catch(() => {}));
    }
    if (entry.send) {
      tasks.push(entry.send('Runtime.evaluate', { expression: expr, returnByValue: false }).catch(() => {}));
    }
  }
  if (tasks.length > 0) void Promise.allSettled(tasks);
}

function execFileAsync(bin, cmdArgs, timeoutMs = 8000, signal = null) {
  return new Promise((resolve) => {
    const opts = { encoding: 'utf8', windowsHide: true, maxBuffer: 512 * 1024, timeout: timeoutMs };
    if (signal) opts.signal = signal;
    execFile(bin, cmdArgs, opts, (err, stdout) => {
      const aborted = Boolean(
        signal?.aborted || (err && (err.name === 'AbortError' || err.code === 'ABORT_ERR'))
      );
      const code = err ? (typeof err.code === 'number' ? err.code : String(err.code || 'ERR')) : 0;
      if (err) resolve({ ok: false, aborted, code, stdout: String(stdout || '') });
      else resolve({ ok: true, aborted: false, code: 0, stdout: String(stdout || '') });
    });
  });
}

function hasDaemonProxyEnv() {
  return Boolean(
    process.env.HTTPS_PROXY ||
      process.env.https_proxy ||
      process.env.HTTP_PROXY ||
      process.env.http_proxy ||
      process.env.ALL_PROXY ||
      process.env.all_proxy
  );
}

async function resolveDaemonUpdateProxyAsync() {
  const hasEnvProxy = hasDaemonProxyEnv();
  if (hasEnvProxy) {
    return { proxyUrl: '', hasEnvProxy: true, hasEffectiveProxy: true };
  }
  if (process.platform !== 'win32') {
    return { proxyUrl: '', hasEnvProxy: false, hasEffectiveProxy: false };
  }
  try {
    const r = await execFileAsync(
      'reg',
      ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'],
      2500
    );
    if (!r.ok || !r.stdout) {
      return { proxyUrl: '', hasEnvProxy: false, hasEffectiveProxy: false };
    }
    const out = String(r.stdout);
    const enabledMatch = out.match(/ProxyEnable[ \t]+REG_DWORD[ \t]+0x([0-9a-f]+)/i);
    if (!enabledMatch || parseInt(enabledMatch[1], 16) !== 1) {
      return { proxyUrl: '', hasEnvProxy: false, hasEffectiveProxy: false };
    }
    const serverMatch = out.match(/ProxyServer[ \t]+REG_SZ[ \t]*([^\r\n]*)/i);
    if (!serverMatch || !serverMatch[1].trim()) {
      return { proxyUrl: '', hasEnvProxy: false, hasEffectiveProxy: false };
    }
    const parsed = parseProxyServerSpec(serverMatch[1]);
    const proxyUrl = parsed?.httpsProxy || parsed?.httpProxy || '';
    return { proxyUrl, hasEnvProxy: false, hasEffectiveProxy: Boolean(proxyUrl) };
  } catch {
    return { proxyUrl: '', hasEnvProxy: false, hasEffectiveProxy: false };
  }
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

async function fetchUpdateTextAsync(urlStr, timeoutMs = 6000, signal = null, proxyInfo = null, allowLoopbackOrigin = null) {
  if (!isAllowedOfficialUpdateUrl(urlStr, { allowLoopbackOrigin }) || signal?.aborted) return null;
  const isLoopback = isDaemonLoopbackHttpUrl(urlStr);
  const resolvedProxy = proxyInfo || (await resolveDaemonUpdateProxyAsync());
  if (signal?.aborted) return null;
  const curlBin = process.platform === 'win32' ? 'curl.exe' : 'curl';
  const curlArgs = ['-fsSL', '--connect-timeout', '4', '--max-time', String(Math.ceil(timeoutMs / 1000)), '--max-filesize', '262144'];
  if (isLoopback) curlArgs.push('--noproxy', '*');
  else if (resolvedProxy.proxyUrl) curlArgs.push('--proxy', resolvedProxy.proxyUrl);
  curlArgs.push(urlStr);
  const cr = await execFileAsync(curlBin, curlArgs, timeoutMs + 1500, signal);
  if (cr.ok && cr.stdout.trim()) return cr.stdout;
  if (cr.aborted || signal?.aborted) return null;
  // curl 返回 22（远端 HTTP 4xx/5xx）或已配置系统/环境变量代理且非 ENOENT 时，不再回退无代理 fetch 死等超时
  if (cr.code === 22 || (!isLoopback && resolvedProxy.hasEffectiveProxy && cr.code !== 'ENOENT')) {
    return null;
  }
  try {
    const res = await fetch(urlStr, { redirect: 'follow', signal: combineAbortSignals(timeoutMs, signal) });
    if (!res.ok) return null;
    const text = await res.text();
    if (Buffer.byteLength(text, 'utf8') > 262144) return null;
    return text;
  } catch {
    return null;
  }
}

async function resolveGithubLatestTagAsync(timeoutMs = 6000, signal = null, proxyInfo = null, redirectUrlOverride = null) {
  if (signal?.aborted) return null;
  const targetUrl = redirectUrlOverride || UPDATE_OFFICIAL_GH_LATEST_URL;
  const isLoopback = isDaemonLoopbackHttpUrl(targetUrl);
  const resolvedProxy = proxyInfo || (await resolveDaemonUpdateProxyAsync());
  if (signal?.aborted) return null;
  const curlBin = process.platform === 'win32' ? 'curl.exe' : 'curl';
  const curlArgs = [
    '-sSI',
    '--connect-timeout',
    '4',
    '--max-time',
    String(Math.ceil(timeoutMs / 1000))
  ];
  if (isLoopback) curlArgs.push('--noproxy', '*');
  else if (resolvedProxy.proxyUrl) curlArgs.push('--proxy', resolvedProxy.proxyUrl);
  curlArgs.push(targetUrl);
  const cr = await execFileAsync(curlBin, curlArgs, timeoutMs + 1500, signal);
  if (cr.aborted || signal?.aborted) return null;
  let headerTarget = cr.ok ? cr.stdout : '';
  let match = String(headerTarget).match(/\/releases\/tag\/(v?\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?)/i);
  if (!match && (isLoopback || !resolvedProxy.hasEffectiveProxy || cr.code === 'ENOENT')) {
    try {
      const res = await fetch(targetUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: combineAbortSignals(timeoutMs, signal)
      });
      headerTarget = res.headers?.get?.('location') || res.url || '';
      match = String(headerTarget).match(/\/releases\/tag\/(v?\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?)/i);
    } catch {}
  }
  if (!match) return null;
  const cleanVer = match[1].replace(/^v/i, '');
  return {
    source: 'github-releases-redirect',
    latestVersion: cleanVer,
    releasedAtMs: 0,
    changelog: [],
    bundleBytes: null,
    releaseUrl: `${UPDATE_REPO_URL}/releases/tag/v${cleanVer}`
  };
}

function pickBestDaemonUpdateCandidate(candidates) {
  let best = null;
  for (const item of candidates) {
    if (!item || !item.latestVersion) continue;
    if (!best) {
      best = item;
      continue;
    }
    const cmp = compareUpdateFullSemver(item.latestVersion, best.latestVersion);
    if (cmp > 0) {
      best = item;
    } else if (cmp === 0 && (item.releasedAtMs || 0) > (best.releasedAtMs || 0)) {
      best = item;
    }
  }
  return best;
}

async function checkForPatchUpdateAsync({ force = false } = {}) {
  if (SAFE_MODE || RUN_ONCE || daemonExiting) return false;
  if (activeConfig?.modules?.updateCheck === false) return false;
  if (updateCheckInFlight || updateUpgradeInFlight || readActiveUpgradeLock().active) return false;

  const now = Date.now();
  if (force) {
    if (now - lastManualUpdateCheckAt < UPDATE_MANUAL_COOLDOWN_MS) return false;
    lastManualUpdateCheckAt = now;
  } else {
    if (!updateCheckState.loaded) readUpdateCacheFromDisk();
    if (lastUpdateErrorAt && now - lastUpdateErrorAt < UPDATE_CHECK_ERROR_BACKOFF_MS) return false;
    const lastCheckedMs = updateCheckState.checkedAt ? Date.parse(updateCheckState.checkedAt) : 0;
    if (Number.isFinite(lastCheckedMs) && lastCheckedMs > 0 && now - lastCheckedMs < UPDATE_CHECK_INTERVAL_MS) {
      return false;
    }
  }

  updateCheckInFlight = true;
  if (force) {
    broadcastUpdateStatusToTargets(getPublicUpdateStatus());
  }
  const ac = new AbortController();
  let graceTimer = null;
  try {
    const loopbackCfg = readActiveDaemonLoopbackUpdateConfig();
    const allowLoopbackOrigin = loopbackCfg?.origin || null;
    const currentVersion = getInstalledCurrentVersion();
    const proxyInfo = await resolveDaemonUpdateProxyAsync();
    const fetchManifestCandidate = async (candidate) => {
      const targetUrl = withDaemonManifestCacheBust(candidate.url);
      const txt = await fetchUpdateTextAsync(targetUrl, 6000, ac.signal, proxyInfo, allowLoopbackOrigin);
      if (!txt) return null;
      try {
        const parsed = JSON.parse(txt.replace(/^\uFEFF/, ''));
        if (
          parsed &&
          typeof parsed === 'object' &&
          (!parsed.name || String(parsed.name).trim() === 'chuanban-antigravity-theme-patch') &&
          typeof parsed.version === 'string' &&
          parsed.coreUpdateBundle
        ) {
          const cleanVer = parsed.version.trim().replace(/^v/i, '');
          const releaseUrl =
            typeof parsed.fullReleaseUrl === 'string' && isAllowedOfficialReleasePageUrl(parsed.fullReleaseUrl)
              ? parsed.fullReleaseUrl
              : `${UPDATE_REPO_URL}/releases/tag/v${cleanVer}`;
          return {
            source: candidate.id,
            latestVersion: cleanVer,
            releasedAtMs: Date.parse(parsed.releasedAt || '') || 0,
            minAntigravityVersion:
              typeof parsed.minAntigravityVersion === 'string' && parsed.minAntigravityVersion.trim()
                ? parsed.minAntigravityVersion.trim()
                : null,
            minInsidersBuild: normalizeInsidersBuildFloor(parsed.minInsidersBuild),
            minNodeVersion:
              typeof parsed.minNodeVersion === 'string' && parsed.minNodeVersion.trim()
                ? parsed.minNodeVersion.trim()
                : null,
            changelog: Array.isArray(parsed.changelog) ? parsed.changelog.filter((s) => typeof s === 'string').slice(0, 6) : [],
            bundleBytes: Number.isFinite(Number(parsed.coreUpdateBundle?.bytes)) ? Number(parsed.coreUpdateBundle.bytes) : null,
            releaseUrl
          };
        }
      } catch {}
      return null;
    };

    const r2Url = loopbackCfg ? loopbackCfg.r2Url : UPDATE_OFFICIAL_R2_URL;
    const ghUrl = loopbackCfg ? loopbackCfg.ghUrl : UPDATE_OFFICIAL_GH_URL;
    const hostVersionsPromise = resolveHostAppVersionsAsync({ force }).catch(() => null);

    const collected = [];
    const mirrorPromises = [
      { id: 'cloudflare-r2', url: r2Url },
      { id: 'github-release', url: ghUrl }
    ].map((cand) =>
      fetchManifestCandidate(cand).then((res) => {
        if (res) {
          collected.push(res);
          if (!graceTimer && isPatchUpdateNewer(currentVersion, res.latestVersion)) {
            graceTimer = setTimeout(() => ac.abort(), 800);
            if (typeof graceTimer.unref === 'function') graceTimer.unref();
          }
        }
        return res;
      })
    );

    await Promise.allSettled(mirrorPromises);
    if (graceTimer) {
      clearTimeout(graceTimer);
      graceTimer = null;
    }

    let resolved = pickBestDaemonUpdateCandidate(collected);
    if (!resolved) {
      resolved = await resolveGithubLatestTagAsync(
        6000,
        null,
        proxyInfo,
        loopbackCfg?.ghLatestUrl || null
      ).catch(() => null);
    }

    if (!resolved) {
      lastUpdateErrorAt = Date.now();
      return false;
    }

    const hostVersions = await hostVersionsPromise;
    const checkedAt = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const prevDismissed = updateCheckState.dismissedVersion || null;
    const minAntigravityVersion = resolved.minAntigravityVersion || null;
    const minInsidersBuild = normalizeInsidersBuildFloor(resolved.minInsidersBuild);
    const minNodeVersion = resolved.minNodeVersion || null;
    const semverNewer = isPatchUpdateNewer(currentVersion, resolved.latestVersion);
    const hostEval = evaluateHostAppCompatibility({
      channel: activeConfig?.channel || CLI_CHANNEL || 'auto',
      channelVersions: hostVersions,
      activeChannels: getAttachedHostChannels(),
      minAntigravityVersion,
      minInsidersBuild
    });
    const hostAppVersion = hostEval.version;
    const hostCompatible = hostEval.compatible;
    const nodeCompatible = isPatchMinVersionSatisfied(process.versions.node, minNodeVersion);
    const incompatibleHost = Boolean(semverNewer && !hostCompatible);
    const incompatibleNode = Boolean(semverNewer && !nodeCompatible);
    const updateAvailable = Boolean(semverNewer && hostCompatible && nodeCompatible);
    const nextCache = {
      checkedAt,
      source: resolved.source,
      currentVersion,
      latestVersion: resolved.latestVersion,
      updateAvailable,
      minAntigravityVersion,
      ...(minInsidersBuild ? { minInsidersBuild } : {}),
      minNodeVersion,
      hostAppVersion,
      incompatibleHost,
      incompatibleNode,
      dismissedVersion: force || !updateAvailable ? null : prevDismissed,
      changelog: resolved.changelog,
      bundleBytes: resolved.bundleBytes,
      releaseUrl: resolved.releaseUrl
    };
    updateCheckState = { loaded: true, ...nextCache };
    writeUpdateCacheAtomic(nextCache);
    lastUpdateErrorAt = 0;
    return true;
  } finally {
    if (graceTimer) clearTimeout(graceTimer);
    ac.abort();
    updateCheckInFlight = false;
    broadcastUpdateStatusToTargets(getPublicUpdateStatus());
  }
}

function launchSafeHttpsReleaseUrlInDefaultBrowser(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || /[\u0000-\u0020\u007F]/.test(trimmed)) return false;
  if (!isAllowedOfficialReleasePageUrl(trimmed) && !isAllowedRegisteredPluginReleasePageUrl(trimmed)) return false;
  let canonicalUrl = '';
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' || u.hostname !== 'github.com' || u.port || u.username || u.password) return false;
    canonicalUrl = u.href;
  } catch {
    return false;
  }
  if (!canonicalUrl || /[\u0000-\u0020\u007F]/.test(canonicalUrl)) return false;
  if (process.platform === 'win32') {
    execFile('rundll32.exe', ['url.dll,FileProtocolHandler', canonicalUrl], { windowsHide: true }, () => {});
  } else if (process.platform === 'darwin') {
    execFile('open', [canonicalUrl], () => {});
  } else {
    execFile('xdg-open', [canonicalUrl], () => {});
  }
  return true;
}

// ============================================================================
// 2.1 社区扩展插件轻量元数据只读登记与受控版本比对 (Issue #101 · 零静默代码拉取)
// ============================================================================
function parseStrictPluginSemver(verStr) {
  if (typeof verStr !== 'string') return null;
  const trimmed = verStr.trim();
  const m = trimmed.match(STRICT_PLUGIN_SEMVER_RE);
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    prerelease: m[4] ? m[4].split('.') : [],
    clean: `${m[1]}.${m[2]}.${m[3]}${m[4] ? `-${m[4]}` : ''}`
  };
}

function compareStrictPluginSemver(aStr, bStr) {
  const a = parseStrictPluginSemver(aStr);
  const b = parseStrictPluginSemver(bStr);
  if (!a || !b) return 0;
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  if (a.patch !== b.patch) return a.patch - b.patch;
  const preA = a.prerelease;
  const preB = b.prerelease;
  if (preA.length === 0 && preB.length === 0) return 0;
  if (preA.length === 0) return 1;
  if (preB.length === 0) return -1;
  const len = Math.min(preA.length, preB.length);
  for (let i = 0; i < len; i++) {
    const sa = preA[i];
    const sb = preB[i];
    if (sa === sb) continue;
    const numA = /^\d+$/.test(sa);
    const numB = /^\d+$/.test(sb);
    if (numA && numB) {
      const diff = Number(sa) - Number(sb);
      if (diff !== 0) return diff;
    } else if (numA !== numB) {
      return numA ? -1 : 1;
    } else {
      return sa > sb ? 1 : -1;
    }
  }
  return preA.length - preB.length;
}

function isPluginUpdateNewer(currentVer, candidateVer) {
  const cur = parseStrictPluginSemver(currentVer);
  const cand = parseStrictPluginSemver(candidateVer);
  if (!cur || !cand) return false;
  return compareStrictPluginSemver(candidateVer, currentVer) > 0;
}

function normalizeSingleLineUpdateHint(rawHint) {
  if (typeof rawHint !== 'string') return null;
  if (UNSAFE_HINT_CHARS_RE.test(rawHint)) return null;
  const trimmed = rawHint.trim();
  if (!trimmed || trimmed.length > 300) return null;
  return trimmed;
}

function parsePluginGithubRepoSpec(rawRepo) {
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
  const m = cleaned.match(GH_PLUGIN_REPO_RE);
  if (!m) return null;
  const owner = m[1];
  const repo = m[2];
  if (repo === '.' || repo === '..' || repo.includes('..')) return null;
  const slug = `${owner}/${repo}`;
  if (SELF_REPO_SLUGS.has(slug.toLowerCase())) return null;
  return { owner, repo, slug };
}

function normalizePluginRegistryEntry(rawId, rawEntry) {
  if (typeof rawId !== 'string') return null;
  const id = rawId.trim();
  if (!id || id.startsWith('_') || id.startsWith('$') || !PLUGIN_ID_RE.test(id)) return null;
  if (id === '__proto__' || id === 'constructor' || id === 'prototype') return null;
  if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) return null;
  if (rawEntry.enabled === false) return null;
  const repoSpec = parsePluginGithubRepoSpec(rawEntry.repo);
  if (!repoSpec) return null;
  const rawVer = typeof rawEntry.version === 'string' ? rawEntry.version.trim() : '';
  const parsedVer = parseStrictPluginSemver(rawVer);
  if (!parsedVer) return null;
  const rawName =
    typeof rawEntry.name === 'string'
      ? rawEntry.name.replace(UNSAFE_NAME_CHARS_GLOBAL_RE, ' ').trim()
      : '';
  const name = (rawName || id).slice(0, 80);
  const updateHint = normalizeSingleLineUpdateHint(rawEntry.updateHint);
  return {
    id,
    name,
    version: parsedVer.clean,
    repo: repoSpec.slug,
    owner: repoSpec.owner,
    repoName: repoSpec.repo,
    updateHint
  };
}

function readRegisteredCommunityPlugins() {
  if (SAFE_MODE) {
    return { list: [], byId: Object.create(null) };
  }
  const regFileSig = getFileMtimeSig(PLUGIN_REGISTRY_FILE);
  if (cachedRegisteredPlugins.diskSig === regFileSig) {
    return cachedRegisteredPlugins;
  }

  const byId = Object.create(null);
  const list = [];

  // 无 user/plugins.json 时（getFileMtimeSig === '0:0'）直接 O(1) 零 I/O 短路返回
  if (regFileSig === '0:0' || regFileSig === 'none') {
    cachedRegisteredPlugins = { diskSig: regFileSig, list, byId };
    return cachedRegisteredPlugins;
  }

  const addEntry = (entry) => {
    if (!entry || list.length >= PLUGIN_MAX_REGISTERED) return;
    if (Object.prototype.hasOwnProperty.call(byId, entry.id)) return;
    byId[entry.id] = entry;
    list.push(entry);
  };

  try {
    const st = fs.statSync(PLUGIN_REGISTRY_FILE);
    if (st.isFile() && st.size > 0 && st.size <= PLUGIN_REGISTRY_MAX_BYTES) {
      const rawText = fs.readFileSync(PLUGIN_REGISTRY_FILE, 'utf8').replace(/^\uFEFF/, '');
      const parsed = JSON.parse(rawText);
      if (parsed && typeof parsed === 'object') {
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (item && typeof item === 'object' && typeof item.id === 'string') {
              addEntry(normalizePluginRegistryEntry(item.id, item));
            }
          }
        } else if (Array.isArray(parsed.plugins)) {
          for (const item of parsed.plugins) {
            if (item && typeof item === 'object' && typeof item.id === 'string') {
              addEntry(normalizePluginRegistryEntry(item.id, item));
            }
          }
        } else {
          const container =
            parsed.plugins && typeof parsed.plugins === 'object' && !Array.isArray(parsed.plugins)
              ? parsed.plugins
              : parsed;
          for (const [k, v] of Object.entries(container)) {
            if (k === 'plugins' && container === parsed) continue;
            addEntry(normalizePluginRegistryEntry(k, v));
          }
        }
      }
    }
  } catch {}

  cachedRegisteredPlugins = { diskSig: regFileSig, list, byId };
  return cachedRegisteredPlugins;
}

function isPluginReleaseUrlMatchingRepo(urlStr, owner, repoName) {
  try {
    const raw = String(urlStr || '').trim();
    if (!raw || /[\u0000-\u0020\u007F]/.test(raw)) return false;
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.hostname !== 'github.com' || u.port || u.username || u.password || u.search || u.hash) {
      return false;
    }
    const prefix = `/${owner}/${repoName}/releases`;
    if (u.pathname === prefix) return true;
    if (u.pathname.startsWith(`${prefix}/tag/`)) {
      const tagPart = u.pathname.slice(`${prefix}/tag/`.length);
      return /^[0-9A-Za-z._%+-]+$/.test(tagPart) && !tagPart.includes('..') && !/%2f|%5c/i.test(tagPart);
    }
    return false;
  } catch {
    return false;
  }
}

function isAllowedRegisteredPluginReleasePageUrl(urlStr, pluginId = null) {
  const registered = readRegisteredCommunityPlugins();
  if (registered.list.length === 0) return false;
  if (pluginId) {
    const target = Object.prototype.hasOwnProperty.call(registered.byId, pluginId) ? registered.byId[pluginId] : null;
    if (!target) return false;
    return isPluginReleaseUrlMatchingRepo(urlStr, target.owner, target.repoName);
  }
  for (const item of registered.list) {
    if (isPluginReleaseUrlMatchingRepo(urlStr, item.owner, item.repoName)) return true;
  }
  return false;
}

function readPluginUpdateCacheFromDisk() {
  const parsed = readJsonSafe(PLUGIN_UPDATE_CACHE_FILE, null);
  const items = Object.create(null);
  let checkedAt = null;
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    checkedAt = typeof parsed.checkedAt === 'string' ? parsed.checkedAt : null;
    const rawItems = parsed.items && typeof parsed.items === 'object' && !Array.isArray(parsed.items) ? parsed.items : {};
    for (const [k, v] of Object.entries(rawItems)) {
      if (!PLUGIN_ID_RE.test(k) || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
      const parsedLatest = typeof v.latestVersion === 'string' ? parseStrictPluginSemver(v.latestVersion) : null;
      const parsedDismissed = typeof v.dismissedVersion === 'string' ? parseStrictPluginSemver(v.dismissedVersion) : null;
      items[k] = {
        repo: typeof v.repo === 'string' ? v.repo : null,
        latestVersion: parsedLatest ? parsedLatest.clean : null,
        dismissedVersion: parsedDismissed ? parsedDismissed.clean : null,
        checkedAt: typeof v.checkedAt === 'string' ? v.checkedAt : null,
        releaseUrl: typeof v.releaseUrl === 'string' ? v.releaseUrl : null
      };
    }
  }
  pluginUpdateCacheState = { loaded: true, checkedAt, items };
  lastObservedUpdateDiskSig = computeUpdateDiskSig();
  return pluginUpdateCacheState;
}

function writePluginUpdateCacheAtomic(nextObj) {
  const tmpPath = `${PLUGIN_UPDATE_CACHE_FILE}.tmp-${process.pid}-${Date.now()}`;
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    atomicWriteTextFileSync(tmpPath, PLUGIN_UPDATE_CACHE_FILE, `${JSON.stringify(nextObj, null, 2)}\n`);
    lastObservedUpdateDiskSig = computeUpdateDiskSig();
  } catch {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
  }
}

function getPublicPluginUpdatesStatus() {
  const enabled = Boolean(
    !SAFE_MODE && activeConfig?.modules?.updateCheck !== false && activeConfig?.modules?.pluginUpdateCheck !== false
  );
  if (!enabled) {
    return {
      enabled: false,
      checking: false,
      checkedAt: null,
      count: 0,
      availableCount: 0,
      dismissedCount: 0,
      items: {}
    };
  }
  const registered = readRegisteredCommunityPlugins();
  if (registered.list.length === 0) {
    return {
      enabled: true,
      checking: false,
      checkedAt: null,
      count: 0,
      availableCount: 0,
      dismissedCount: 0,
      items: {}
    };
  }
  if (!pluginUpdateCacheState.loaded) {
    readPluginUpdateCacheFromDisk();
  }
  const itemsOut = {};
  let availableCount = 0;
  let dismissedCount = 0;
  for (const reg of registered.list) {
    const cached = Object.prototype.hasOwnProperty.call(pluginUpdateCacheState.items, reg.id)
      ? pluginUpdateCacheState.items[reg.id]
      : null;
    const sameRepo = !cached || !cached.repo || cached.repo.toLowerCase() === reg.repo.toLowerCase();
    const latestVersion = sameRepo && cached ? cached.latestVersion : null;
    const checkedAt = sameRepo && cached ? cached.checkedAt : null;
    const dismissedVersion = sameRepo && cached ? cached.dismissedVersion : null;
    const updateAvailable = Boolean(latestVersion && isPluginUpdateNewer(reg.version, latestVersion));
    const dismissed = Boolean(updateAvailable && dismissedVersion && dismissedVersion === latestVersion);
    if (updateAvailable && !dismissed) availableCount += 1;
    if (updateAvailable && dismissed) dismissedCount += 1;
    const defaultReleaseUrl = `https://github.com/${reg.owner}/${reg.repoName}/releases`;
    const releaseUrl =
      sameRepo && cached && cached.releaseUrl && isPluginReleaseUrlMatchingRepo(cached.releaseUrl, reg.owner, reg.repoName)
        ? cached.releaseUrl
        : defaultReleaseUrl;
    itemsOut[reg.id] = {
      id: reg.id,
      name: reg.name,
      repo: reg.repo,
      currentVersion: reg.version,
      latestVersion,
      updateAvailable,
      dismissed,
      dismissedVersion,
      checkedAt,
      releaseUrl,
      updateHint: reg.updateHint
    };
  }
  return {
    enabled: true,
    checking: pluginUpdateCheckInFlight,
    checkedAt: pluginUpdateCacheState.checkedAt,
    count: registered.list.length,
    availableCount,
    dismissedCount,
    items: itemsOut
  };
}

async function resolvePluginGithubLatestTagAsync(entry, timeoutMs = 6000, signal = null, proxyInfo = null, loopbackCfg = null) {
  if (!entry || signal?.aborted) return null;
  const targetUrl = loopbackCfg
    ? `${loopbackCfg.origin}/plugin-gh/${entry.owner}/${entry.repoName}/releases/latest`
    : `https://github.com/${entry.owner}/${entry.repoName}/releases/latest`;
  const isLoopback = isDaemonLoopbackHttpUrl(targetUrl);
  const resolvedProxy = proxyInfo || (await resolveDaemonUpdateProxyAsync());
  if (signal?.aborted) return null;

  const parseHeadersStatusAndLocation = (rawHeaders) => {
    let lastLoc = '';
    let lastStatus = 0;
    const lines = String(rawHeaders || '').split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const sm = line.match(/^HTTP\/\d+(?:\.\d+)?\s+(\d{3})\b/i);
      if (sm) {
        lastStatus = Number(sm[1]);
        continue;
      }
      const lm = line.match(/^location:[ \t]*([^\r\n]+)/i);
      if (lm && lm[1] && lm[1].trim()) {
        lastLoc = lm[1].trim();
      }
    }
    return { status: lastStatus, location: lastLoc };
  };

  let httpStatus = 0;
  let locationVal = '';
  const curlBin = process.platform === 'win32' ? 'curl.exe' : 'curl';
  const curlArgs = ['-sSI', '--connect-timeout', '4', '--max-time', String(Math.ceil(timeoutMs / 1000))];
  if (isLoopback) curlArgs.push('--noproxy', '*');
  else if (resolvedProxy.proxyUrl) curlArgs.push('--proxy', resolvedProxy.proxyUrl);
  curlArgs.push(targetUrl);
  const cr = await execFileAsync(curlBin, curlArgs, timeoutMs + 1500, signal);
  if (cr.aborted || signal?.aborted) return null;
  if (cr.ok && cr.stdout) {
    const parsed = parseHeadersStatusAndLocation(cr.stdout);
    httpStatus = parsed.status;
    locationVal = parsed.location;
  } else if (!cr.ok && (isLoopback || !resolvedProxy.hasEffectiveProxy || cr.code === 'ENOENT')) {
    // 仅在 curl 传输层失败 / ENOENT 时回退 fetch，避免 HTTP 404/429 时重复打第二次请求 (D4)
    try {
      const res = await fetch(targetUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: combineAbortSignals(timeoutMs, signal)
      });
      httpStatus = Number(res.status) || 0;
      locationVal = (res.headers?.get?.('location') || '').trim();
    } catch {}
  }

  // 网络超时、5xx 或 429 限流 -> 计为临时失败（进入退避，保留旧缓存）
  if (!httpStatus || httpStatus === 429 || httpStatus >= 500) {
    if (!locationVal) return null;
  }

  const defaultReleasesPage = `https://github.com/${entry.owner}/${entry.repoName}/releases`;
  if (!locationVal) {
    // 仅将明确无 Location 的 404 / 410 记为无可用 Release；403（二级限流/代理拦截）或 200（Captive Portal）按临时失败返回 null 保护既有缓存 (N1)
    if (httpStatus === 404 || httpStatus === 410) {
      return { ok: true, noRelease: true, latestVersion: null, releaseUrl: defaultReleasesPage };
    }
    return null;
  }

  const tagSegMatch = locationVal.match(/\/releases\/tag\/([^/?#\s]+)(?:[/?#]|$)/i);
  if (!tagSegMatch) {
    // 仅当 302 明确跳回同仓库 `/releases`（尚未发布过任何 Release）时记为确定无 Release
    const escapedSlug = `${entry.owner}/${entry.repoName}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`/${escapedSlug}/releases/?$`, 'i').test(locationVal)) {
      return { ok: true, noRelease: true, latestVersion: null, releaseUrl: defaultReleasesPage };
    }
    return null;
  }

  const rawTagSeg = tagSegMatch[1];
  if (!/^[0-9A-Za-z._%+-]+$/.test(rawTagSeg) || rawTagSeg.includes('..') || /%2f|%5c/i.test(rawTagSeg)) {
    return { ok: true, unsupportedTag: true, noRelease: true, latestVersion: null, releaseUrl: defaultReleasesPage };
  }
  let decodedTag = rawTagSeg;
  try {
    decodedTag = decodeURIComponent(rawTagSeg);
  } catch {}
  let parsedSemver = parseStrictPluginSemver(decodedTag);
  // 兼容 `<pluginId>-v1.2.3` 或 `<repoName>-v1.2.3` 形式的 Monorepo / 前缀 Tag
  if (!parsedSemver) {
    const lowerTag = decodedTag.toLowerCase();
    for (const prefixCand of [`${entry.id.toLowerCase()}-`, `${entry.repoName.toLowerCase()}-`, 'release-']) {
      if (lowerTag.startsWith(prefixCand)) {
        parsedSemver = parseStrictPluginSemver(decodedTag.slice(prefixCand.length));
        if (parsedSemver) break;
      }
    }
  }
  if (!parsedSemver) {
    // 非 SemVer 或 Monorepo 其他子包最新 Tag -> 标记 unsupportedTag 进入 24h 冷却，写盘时保留此前已探测到的旧 latestVersion (N1)
    return { ok: true, unsupportedTag: true, noRelease: true, latestVersion: null, releaseUrl: defaultReleasesPage };
  }

  const safeEncodedTag = encodeURIComponent(decodedTag);
  return {
    ok: true,
    noRelease: false,
    latestVersion: parsedSemver.clean,
    releaseUrl: `https://github.com/${entry.owner}/${entry.repoName}/releases/tag/${safeEncodedTag}`
  };
}

async function checkForPluginUpdatesAsync({ force = false, sharedProxyInfo = null } = {}) {
  if (SAFE_MODE || RUN_ONCE || daemonExiting) return false;
  if (activeConfig?.modules?.updateCheck === false || activeConfig?.modules?.pluginUpdateCheck === false) return false;
  if (pluginUpdateCheckInFlight || updateUpgradeInFlight || readActiveUpgradeLock().active) return false;

  const registered = readRegisteredCommunityPlugins();
  if (registered.list.length === 0) return false;

  if (!pluginUpdateCacheState.loaded) readPluginUpdateCacheFromDisk();
  const now = Date.now();
  let targetsToCheck = registered.list;

  if (force) {
    if (now - lastManualPluginUpdateCheckAt < UPDATE_MANUAL_COOLDOWN_MS) return false;
    lastManualPluginUpdateCheckAt = now;
  } else {
    if (lastPluginUpdateErrorAt && now - lastPluginUpdateErrorAt < UPDATE_CHECK_ERROR_BACKOFF_MS) return false;
    targetsToCheck = registered.list.filter((entry) => {
      const cached = Object.prototype.hasOwnProperty.call(pluginUpdateCacheState.items, entry.id)
        ? pluginUpdateCacheState.items[entry.id]
        : null;
      if (!cached || !cached.checkedAt || cached.repo !== entry.repo) return true;
      const lastMs = Date.parse(cached.checkedAt);
      return !Number.isFinite(lastMs) || lastMs <= 0 || now - lastMs >= UPDATE_CHECK_INTERVAL_MS;
    });
    if (targetsToCheck.length === 0) return false;
  }

  pluginUpdateCheckInFlight = true;
  if (force) {
    broadcastUpdateStatusToTargets(getPublicUpdateStatus());
  }
  const ac = new AbortController();
  try {
    const loopbackCfg = readActiveDaemonLoopbackUpdateConfig();
    const proxyInfo = sharedProxyInfo || (await resolveDaemonUpdateProxyAsync());
    const fetchedResults = Object.create(null);

    let successCount = 0;
    let failCount = 0;
    for (let i = 0; i < targetsToCheck.length; i++) {
      if (daemonExiting) break;
      if (i > 0) {
        await new Promise((r) => setTimeout(r, PLUGIN_INTER_REQUEST_DELAY_MS));
      }
      const entry = targetsToCheck[i];
      const res = await resolvePluginGithubLatestTagAsync(entry, 6000, ac.signal, proxyInfo, loopbackCfg).catch(
        () => null
      );
      if (res && res.ok) {
        successCount += 1;
        fetchedResults[entry.id] = {
          res,
          checkedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
        };
      } else {
        failCount += 1;
      }
    }

    if (successCount === 0 && failCount > 0) {
      lastPluginUpdateErrorAt = Date.now();
      return false;
    }

    // D1: 在写盘前的同步临界区实时读取最新登记表与最新内存 pluginUpdateCacheState，彻底消除检查期间用户点「忽略/恢复」的 Lost Update 竞态
    const liveRegistered = readRegisteredCommunityPlugins();
    const nextItems = Object.create(null);
    for (const reg of liveRegistered.list) {
      const livePrev = Object.prototype.hasOwnProperty.call(pluginUpdateCacheState.items, reg.id)
        ? pluginUpdateCacheState.items[reg.id]
        : null;
      const samePrevRepo = livePrev && (!livePrev.repo || livePrev.repo.toLowerCase() === reg.repo.toLowerCase());
      const fetched = Object.prototype.hasOwnProperty.call(fetchedResults, reg.id) ? fetchedResults[reg.id] : null;
      if (fetched) {
        const effectiveLatest =
          fetched.res.latestVersion ||
          (fetched.res.unsupportedTag && samePrevRepo && livePrev.latestVersion ? livePrev.latestVersion : null);
        const effectiveReleaseUrl =
          fetched.res.latestVersion || !(fetched.res.unsupportedTag && samePrevRepo && livePrev.releaseUrl)
            ? fetched.res.releaseUrl
            : livePrev.releaseUrl;
        const updateAvail = Boolean(effectiveLatest && isPluginUpdateNewer(reg.version, effectiveLatest));
        nextItems[reg.id] = {
          repo: reg.repo,
          latestVersion: effectiveLatest,
          dismissedVersion: force || !updateAvail ? null : samePrevRepo ? livePrev.dismissedVersion || null : null,
          checkedAt: fetched.checkedAt,
          releaseUrl: effectiveReleaseUrl
        };
      } else if (samePrevRepo) {
        nextItems[reg.id] = { ...livePrev, repo: reg.repo };
      }
    }

    const batchCheckedAt = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const nextCacheObj = {
      checkedAt: batchCheckedAt,
      items: nextItems
    };
    pluginUpdateCacheState = { loaded: true, ...nextCacheObj };
    writePluginUpdateCacheAtomic(nextCacheObj);
    lastPluginUpdateErrorAt = 0;
    return true;
  } finally {
    ac.abort();
    pluginUpdateCheckInFlight = false;
    broadcastUpdateStatusToTargets(getPublicUpdateStatus());
  }
}

async function runCombinedUpdateChecksAsync({ force = false } = {}) {
  await checkForPatchUpdateAsync({ force }).catch(() => false);
  await checkForPluginUpdatesAsync({ force }).catch(() => false);
}

function parseTrailingTopLevelJsonObject(text) {
  const lastClose = text.lastIndexOf('}');
  if (lastClose < 0) return null;

  // 1) 优先从末尾向上匹配顶层行首 `{`（命中 JSON.stringify(..., null, 2) 输出的完整外层对象，不被嵌套子对象干扰）
  const col0Starts = [];
  const col0Re = /(?:^|\r?\n)\{/g;
  let m;
  while ((m = col0Re.exec(text)) !== null) {
    const bracePos = m.index + m[0].length - 1;
    if (bracePos < lastClose) col0Starts.push(bracePos);
  }
  for (let i = col0Starts.length - 1; i >= 0; i--) {
    try {
      const parsed = JSON.parse(text.slice(col0Starts[i], lastClose + 1));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch {}
  }

  // 2) 兼容单行带前缀的嵌套 JSON（如 "[ERR] {\"ok\":false,...}"）：从该行最左侧 `{` 向右尝试找到最外层合法对象
  const lineStart = text.lastIndexOf('\n', lastClose) + 1;
  let pos = text.indexOf('{', lineStart);
  while (pos >= 0 && pos < lastClose) {
    try {
      const parsed = JSON.parse(text.slice(pos, lastClose + 1));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch {}
    pos = text.indexOf('{', pos + 1);
  }
  return null;
}

function readUpgradeLogTailSummary(logPath) {
  try {
    if (!fs.existsSync(logPath)) return '';
    const st = fs.statSync(logPath);
    const readSize = Math.min(8192, Math.max(0, Number(st.size) || 0));
    if (readSize === 0) return '';
    const fd = fs.openSync(logPath, 'r');
    let text = '';
    try {
      const buf = Buffer.alloc(readSize);
      fs.readSync(fd, buf, 0, readSize, Math.max(0, st.size - readSize));
      text = buf.toString('utf8');
    } finally {
      fs.closeSync(fd);
    }
    const parsed = parseTrailingTopLevelJsonObject(text);
    if (parsed) {
      const msg =
        (typeof parsed.error === 'string' && parsed.error.trim()) ||
        (typeof parsed.reason === 'string' && parsed.reason.trim()) ||
        (typeof parsed.stderr === 'string' && parsed.stderr.trim()) ||
        '';
      if (msg) return msg.slice(0, 140);
    }
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !/^[{}[\],]+$/.test(l));
    const lastLine = lines.length > 0 ? lines[lines.length - 1] : '';
    return lastLine.slice(0, 140);
  } catch {
    return '';
  }
}

function isRunnableNodeBinary(filePath, platform = process.platform, fsApi = fs) {
  if (typeof filePath !== 'string' || !filePath || /[\0\r\n]/.test(filePath)) return false;
  try {
    const st = fsApi.statSync(filePath, { throwIfNoEntry: false });
    if (!st || !st.isFile()) return false;
    if (platform === 'win32') {
      return /\.exe$/i.test(filePath);
    }
    if (typeof fsApi.accessSync === 'function') {
      const xOk = fsApi.constants?.X_OK ?? fs.constants.X_OK;
      fsApi.accessSync(filePath, xOk);
    }
    return true;
  } catch {
    return false;
  }
}

function parseNvmVersionDirName(name) {
  const m = String(name || '').match(/^v?(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function isSameHomebrewFormulaCandidate(candPath, brewPrefix, formula, platform = process.platform, fsApi = fs) {
  if (!candPath || !brewPrefix || !formula || typeof fsApi?.realpathSync !== 'function') return false;
  try {
    const realCand = String(fsApi.realpathSync(candPath) || '');
    if (!realCand) return false;
    let realPrefix = String(brewPrefix || '');
    try {
      realPrefix = String(fsApi.realpathSync(brewPrefix) || brewPrefix);
    } catch {}
    const expectedPrefix = `${realPrefix.replace(/\/+$/, '')}/Cellar/${formula}/`;
    if (platform === 'darwin') {
      return realCand.slice(0, expectedPrefix.length).toLowerCase() === expectedPrefix.toLowerCase();
    }
    return realCand.startsWith(expectedPrefix);
  } catch {
    return false;
  }
}

function resolveUpgradeNodeExecPath({
  execPath = process.execPath,
  platform = process.platform,
  home = os.homedir(),
  env = process.env,
  fsApi = fs
} = {}) {
  const pathMod = platform === 'win32' ? path.win32 : path.posix;
  const delim = platform === 'win32' ? ';' : ':';
  const nodeBinName = platform === 'win32' ? 'node.exe' : 'node';

  const envExtra = env?.AG_STABLE_NODE_CANDIDATES
    ? String(env.AG_STABLE_NODE_CANDIDATES)
        .split(delim)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  let cellarBrewPrefix = '';
  let cellarFormula = '';
  const cellarCandidates = [];
  const derivedManagerCandidates = [];
  const normalizedExec = String(execPath || '');

  if (platform === 'darwin' || platform === 'linux') {
    const cellarMatch = normalizedExec.match(/^(.*)\/Cellar\/([^/]+)\/[^/]+\/bin\/(node)$/i);
    if (cellarMatch) {
      cellarBrewPrefix = cellarMatch[1];
      cellarFormula = cellarMatch[2];
      const binName = cellarMatch[3];
      if (cellarFormula.toLowerCase() !== 'node') {
        cellarCandidates.push(pathMod.join(cellarBrewPrefix, 'opt', cellarFormula, 'bin', binName));
        cellarCandidates.push(pathMod.join(cellarBrewPrefix, 'bin', binName));
      } else {
        cellarCandidates.push(pathMod.join(cellarBrewPrefix, 'bin', binName));
        cellarCandidates.push(pathMod.join(cellarBrewPrefix, 'opt', cellarFormula, 'bin', binName));
      }
    }

    const fnmMatch = normalizedExec.match(/^(.*\/\.?fnm)\/node-versions\/[^/]+\/installation\/bin\/(node)$/i);
    if (fnmMatch) {
      derivedManagerCandidates.push(pathMod.join(fnmMatch[1], 'aliases', 'default', 'bin', fnmMatch[2]));
    }

    const nvmMatch = normalizedExec.match(/^(.*\/\.nvm)\/versions\/node\/[^/]+\/bin\/(node)$/i);
    if (nvmMatch) {
      const nvmDir = nvmMatch[1];
      const binName = nvmMatch[2];
      derivedManagerCandidates.push(pathMod.join(nvmDir, 'current', 'bin', binName));
      try {
        const versionsDir = pathMod.join(nvmDir, 'versions', 'node');
        if (typeof fsApi.readdirSync === 'function') {
          const versions = fsApi
            .readdirSync(versionsDir)
            .map((entry) => ({ entry, parsed: parseNvmVersionDirName(entry) }))
            .filter((item) => item.parsed)
            .sort((a, b) => {
              for (let i = 0; i < 3; i++) {
                if (b.parsed[i] !== a.parsed[i]) return b.parsed[i] - a.parsed[i];
              }
              return 0;
            });
          for (const item of versions) {
            derivedManagerCandidates.push(pathMod.join(versionsDir, item.entry, 'bin', binName));
          }
        }
      } catch {}
    }

    const miseMatch = normalizedExec.match(/^(.*\/mise)\/installs\/node\/[^/]+\/bin\/(node)$/i);
    if (miseMatch) {
      derivedManagerCandidates.push(pathMod.join(miseMatch[1], 'shims', miseMatch[2]));
    }

    const asdfMatch = normalizedExec.match(/^(.*\/\.asdf)\/installs\/nodejs\/[^/]+\/bin\/(node)$/i);
    if (asdfMatch) {
      derivedManagerCandidates.push(pathMod.join(asdfMatch[1], 'shims', asdfMatch[2]));
    }

    const voltaMatch = normalizedExec.match(/^(.*)\/tools\/image\/node\/[^/]+\/bin\/(node)$/i);
    if (voltaMatch) {
      derivedManagerCandidates.push(pathMod.join(voltaMatch[1], 'bin', voltaMatch[2]));
    }
  } else if (platform === 'win32') {
    const winFnmMatch = normalizedExec.match(
      /^(.*[\\/]\.?fnm)[\\/]node-versions[\\/][^\\/]+[\\/]installation[\\/](node\.exe)$/i
    );
    if (winFnmMatch) {
      derivedManagerCandidates.push(pathMod.join(winFnmMatch[1], 'aliases', 'default', winFnmMatch[2]));
    }

    const winVoltaMatch = normalizedExec.match(
      /^(.*)[\\/]tools[\\/]image[\\/]node[\\/][^\\/]+[\\/](node\.exe)$/i
    );
    if (winVoltaMatch) {
      derivedManagerCandidates.push(pathMod.join(winVoltaMatch[1], 'bin', winVoltaMatch[2]));
    }
  }

  // 常驻 daemon 从 Homebrew 版本化 Cellar 路径运行时，优先解析回同公式稳定软链：
  // 既避免 `brew upgrade node && brew cleanup` 后旧路径被删导致 ENOENT，
  // 也避免 `HOMEBREW_NO_INSTALL_CLEANUP=1` 时子进程仍沿用旧 Cellar 导致 plist 退化，
  // 同时通过 realpathSync 核验候选确实属于同一 Cellar/<formula>/，防止被跨公式软链（如 node@20）劫持降级。
  if (cellarCandidates.length > 0) {
    for (const cand of envExtra) {
      if (isRunnableNodeBinary(cand, platform, fsApi)) return cand;
    }
    for (const cand of cellarCandidates) {
      if (
        isRunnableNodeBinary(cand, platform, fsApi) &&
        isSameHomebrewFormulaCandidate(cand, cellarBrewPrefix, cellarFormula, platform, fsApi)
      ) {
        return cand;
      }
    }
  }

  if (isRunnableNodeBinary(execPath, platform, fsApi)) {
    return execPath;
  }

  const rawPathEnv = platform === 'win32' ? env?.Path || env?.PATH || '' : env?.PATH || '';
  const pathCandidates = String(rawPathEnv)
    .split(delim)
    .map((dir) => dir.trim().replace(/^"+|"+$/g, ''))
    .filter(Boolean)
    .map((dir) => pathMod.join(dir, nodeBinName));

  const staticCandidates =
    platform === 'darwin'
      ? [
          '/opt/homebrew/bin/node',
          '/usr/local/bin/node',
          '/opt/homebrew/opt/node/bin/node',
          '/usr/local/opt/node/bin/node',
          '/opt/homebrew/opt/node@24/bin/node',
          '/opt/homebrew/opt/node@22/bin/node',
          pathMod.join(home, 'Library', 'Application Support', 'fnm', 'aliases', 'default', 'bin', 'node'),
          pathMod.join(home, '.local', 'share', 'fnm', 'aliases', 'default', 'bin', 'node'),
          pathMod.join(home, '.volta', 'bin', 'node')
        ]
      : platform === 'linux'
        ? [
            '/home/linuxbrew/.linuxbrew/bin/node',
            '/home/linuxbrew/.linuxbrew/opt/node/bin/node',
            '/usr/local/bin/node',
            '/usr/bin/node',
            pathMod.join(home, '.local', 'share', 'fnm', 'aliases', 'default', 'bin', 'node'),
            pathMod.join(home, '.volta', 'bin', 'node')
          ]
        : [
            ...(env?.NVM_SYMLINK ? [pathMod.join(env.NVM_SYMLINK, 'node.exe')] : []),
            pathMod.join(env?.ProgramFiles || 'C:\\Program Files', 'nodejs', 'node.exe'),
            pathMod.join(env?.['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'nodejs', 'node.exe'),
            pathMod.join(env?.LOCALAPPDATA || pathMod.join(home, 'AppData', 'Local'), 'Programs', 'nodejs', 'node.exe'),
            pathMod.join(home, '.volta', 'bin', 'node.exe')
          ];

  const seen = new Set();
  for (const cand of [...envExtra, ...cellarCandidates, ...derivedManagerCandidates, ...pathCandidates, ...staticCandidates]) {
    if (!cand || seen.has(cand)) continue;
    seen.add(cand);
    if (isRunnableNodeBinary(cand, platform, fsApi)) {
      return cand;
    }
  }

  return execPath;
}

function triggerInPlaceHotUpgradeAsync() {
  if (SAFE_MODE || RUN_ONCE || daemonExiting) return false;
  if (activeConfig?.modules?.updateCheck === false) return false;
  if (updateUpgradeInFlight) return false;

  const now = Date.now();
  if (now - lastUpgradeTriggerAt < UPDATE_UPGRADE_COOLDOWN_MS) return false;

  const statusNow = getPublicUpdateStatus();
  if (statusNow.incompatibleHost && statusNow.minAntigravityVersion) {
    lastUpgradeError = formatHostIncompatibleError(
      statusNow.hostAppVersion,
      statusNow.minAntigravityVersion,
      updateCheckState.minInsidersBuild
    );
    broadcastUpdateStatusToTargets(getPublicUpdateStatus());
    return false;
  }
  if (statusNow.incompatibleNode && statusNow.minNodeVersion) {
    lastUpgradeError = `Node.js >= ${statusNow.minNodeVersion} required (current: ${process.versions.node})`;
    broadcastUpdateStatusToTargets(getPublicUpdateStatus());
    return false;
  }

  const installScript = path.join(ROOT_DIR, 'install.mjs');
  if (!fs.existsSync(installScript)) {
    lastUpgradeError = 'Missing install.mjs';
    broadcastUpdateStatusToTargets(getPublicUpdateStatus());
    return false;
  }

  lastUpgradeTriggerAt = now;
  updateUpgradeInFlight = true;
  lastUpgradeError = '';
  broadcastUpdateStatusToTargets(getPublicUpdateStatus());

  let logFd = null;
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    logFd = fs.openSync(UPDATE_UPGRADE_LOG_FILE, 'w');
  } catch {
    logFd = null;
  }

  const upgradeNodeExec = resolveUpgradeNodeExecPath();
  if (upgradeNodeExec !== process.execPath) {
    try {
      logDaemonEvent(
        `[Update] Resolved hot-upgrade Node runtime ${upgradeNodeExec} (process.execPath=${process.execPath})`
      );
    } catch {}
  }

  let child = null;
  try {
    child = spawn(upgradeNodeExec, [installScript, 'upgrade', '--target-dir', ROOT_DIR], {
      cwd: ROOT_DIR,
      detached: true,
      windowsHide: true,
      stdio: logFd !== null ? ['ignore', logFd, logFd] : 'ignore'
    });
    if (logFd !== null) {
      try {
        fs.closeSync(logFd);
      } catch {}
      logFd = null;
    }
    child.unref();
  } catch (err) {
    if (logFd !== null) {
      try {
        fs.closeSync(logFd);
      } catch {}
    }
    updateUpgradeInFlight = false;
    lastUpgradeError = String(err?.message || err || 'Failed to spawn upgrader').slice(0, 140);
    broadcastUpdateStatusToTargets(getPublicUpdateStatus());
    return false;
  }

  if (updateUpgradeWatchdog) {
    try {
      clearTimeout(updateUpgradeWatchdog);
    } catch {}
    updateUpgradeWatchdog = null;
  }

  let settled = false;
  let timedOut = false;
  let forceKillFallbackTimer = null;
  const clearUpgradeTimers = () => {
    if (updateUpgradeWatchdog) {
      try {
        clearTimeout(updateUpgradeWatchdog);
      } catch {}
      updateUpgradeWatchdog = null;
    }
    if (forceKillFallbackTimer) {
      try {
        clearTimeout(forceKillFallbackTimer);
      } catch {}
      forceKillFallbackTimer = null;
    }
  };
  const finishUpgrade = (code, errMsg = '') => {
    if (settled) return;
    settled = true;
    clearUpgradeTimers();
    updateUpgradeInFlight = false;
    if (code === 0 && !errMsg) {
      lastUpgradeError = '';
      readUpdateCacheFromDisk();
    } else {
      // 升级失败已完整收敛后仅保留 1.5s 防连击消抖，避免用户排障重试点击按钮无响应
      lastUpgradeTriggerAt = Math.min(lastUpgradeTriggerAt, Date.now() - UPDATE_UPGRADE_COOLDOWN_MS + 1500);
      const detail = errMsg || readUpgradeLogTailSummary(UPDATE_UPGRADE_LOG_FILE) || `Exit code ${code}`;
      lastUpgradeError = String(detail).slice(0, 140);
    }
    if (!daemonExiting) {
      broadcastUpdateStatusToTargets(getPublicUpdateStatus());
    }
  };

  const scheduleUpgradeWatchdog = (delayMs) => {
    updateUpgradeWatchdog = setTimeout(() => {
      updateUpgradeWatchdog = null;
      if (settled || !updateUpgradeInFlight) return;
      const lk = readActiveUpgradeLock();
      // 若子进程已进入 commit / service_handoff 本地替换提交阶段，严禁中途 SIGKILL 造成半替换残损，给予 60s 提交/回滚收敛宽限
      if (lk.active && (lk.phase === 'commit' || lk.phase === 'service_handoff')) {
        scheduleUpgradeWatchdog(60000);
        return;
      }
      timedOut = true;
      // 仅在下载阶段卡死时显式终止升级子进程树，避免释放状态后与下一次重试并发改写 core/
      try {
        if (process.platform === 'win32' && child.pid) {
          execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {});
        } else if (child.pid) {
          try {
            process.kill(-child.pid, 'SIGTERM');
          } catch {
            try {
              child.kill('SIGTERM');
            } catch {}
          }
        }
      } catch {}
      forceKillFallbackTimer = setTimeout(() => {
        forceKillFallbackTimer = null;
        if (settled) return;
        if (process.platform !== 'win32' && child.pid) {
          try {
            process.kill(-child.pid, 'SIGKILL');
          } catch {
            try {
              child.kill('SIGKILL');
            } catch {}
          }
        }
        finishUpgrade(1, 'Timed out waiting for hot upgrade');
      }, 4000);
      if (typeof forceKillFallbackTimer.unref === 'function') {
        forceKillFallbackTimer.unref();
      }
    }, delayMs);
    if (typeof updateUpgradeWatchdog.unref === 'function') {
      updateUpgradeWatchdog.unref();
    }
  };
  scheduleUpgradeWatchdog(UPDATE_UPGRADE_TIMEOUT_MS);

  child.once('error', (err) => {
    finishUpgrade(1, err?.message || String(err));
  });
  child.once('close', (code) => {
    finishUpgrade(timedOut ? 1 : typeof code === 'number' ? code : 1, timedOut ? 'Timed out waiting for hot upgrade' : '');
  });
  return true;
}
let metricsConfigEpoch = 0;
const metricsCache = new Map(); // dbPath -> { sig, payload }
// Must be declared before the top-level rebuildBundleIfNeeded() call: it clears this cache
// when user/config.json contextLimit differs from the default, which would otherwise hit the TDZ.
const lastBestEffortPayloadCache = new Map(); // dbPath -> payload
const incrementalMetricsMap = new Map(); // dbPath -> { rowCount, maxIdx, userStepsCount, lastUserStepIdx, items, validItems, totalIn, totalCache, totalOut, totalThink, totalResp }
// Legacy modal Token Analytics caches removed in v6.2.0 (migrated to zero-CDP native Sidecar)
const MAX_METRICS_CACHE_SIZE = 30;

function setMetricsCache(dbPath, entry) {
  if (metricsCache.has(dbPath)) metricsCache.delete(dbPath);
  metricsCache.set(dbPath, entry);
  if (metricsCache.size > MAX_METRICS_CACHE_SIZE) {
    const oldestKey = metricsCache.keys().next().value;
    if (oldestKey) {
      metricsCache.delete(oldestKey);
      incrementalMetricsMap.delete(oldestKey);
    }
  }
}

function setIncrementalMetrics(dbPath, state) {
  if (incrementalMetricsMap.has(dbPath)) incrementalMetricsMap.delete(dbPath);
  incrementalMetricsMap.set(dbPath, state);
  if (incrementalMetricsMap.size > MAX_METRICS_CACHE_SIZE) {
    const oldestKey = incrementalMetricsMap.keys().next().value;
    if (oldestKey) incrementalMetricsMap.delete(oldestKey);
  }
}

let activeConfig = {
  enabled: true,
  channel: 'auto',
  preset: 'morandi',
  darkPreset: 'onyx',
  installedLocale: 'zh-CN',
  metricsMode: 'compact',
  contextLimit: 256000,
  contextLimitOverride: 0,
  modules: {
    i18n: true,
    metrics: true,
    tokenAnalytics: true,
    composerWaxSeal: true,
    perfShield: true,
    perfShieldContain: false,
    cjkTildeFix: true,
    contextMenu: true,
    updateCheck: true,
    deadlockHealer: true,
    coldBootHealer: true,
    zoomShortcuts: true,
    cdpAutoRelaunch: true,
    customCss: true,
    customJs: true
  },
  themeVars: {},
  darkThemeVars: {},
  win32HostExe: null,
  allowedOrigins: [
    'http://127.0.0.1',
    'https://127.0.0.1',
    'http://localhost',
    'https://localhost',
    'vscode-file://',
    'plugin://swarm--'
  ],
  endpoints: []
};

function normalizeOverrideDict(rawObj) {
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) return {};
  const clean = {};
  const mergeMap = (src) => {
    if (!src || typeof src !== 'object' || Array.isArray(src)) return;
    for (const [k, v] of Object.entries(src)) {
      if (!k || k.startsWith('_')) continue;
      if (typeof v === 'string' && k.length <= 4096 && v.length <= 4096) {
        clean[k.replace(/\0/g, '')] = v.replace(/\0/g, '');
      }
    }
  };
  const RESERVED = new Set(['terms', 'byZh', 'byOfficialZh', 'zh', 'byEn', 'exact']);
  for (const [k, v] of Object.entries(rawObj)) {
    if (!k || k.startsWith('_') || RESERVED.has(k)) continue;
    if (typeof v === 'string' && k.length <= 4096 && v.length <= 4096) {
      clean[k.replace(/\0/g, '')] = v.replace(/\0/g, '');
    }
  }
  mergeMap(rawObj.exact);
  mergeMap(rawObj.byEn);
  return clean;
}

const MAX_CUSTOM_I18N_PACKS = 32;
const MAX_CUSTOM_I18N_PACK_BYTES = 512 * 1024;
const lastKnownGoodCustomI18nFiles = new Map(); // absPath -> { terms, byZh, byEn, hadRules: boolean }
const transientEmptyCustomI18nFiles = new Set(); // absPath seen 0-byte once after having rules
let lastOpenCustomI18nAt = 0;

function getCustomI18nPacksDirSig() {
  const packsDir = path.join(USER_DIR, 'i18n');
  if (!fs.existsSync(packsDir)) return '0';
  try {
    const entries = fs
      .readdirSync(packsDir, { withFileTypes: true })
      .filter((d) => d.isFile() && d.name.toLowerCase().endsWith('.json') && !d.name.startsWith('.'))
      .map((d) => d.name)
      .sort()
      .slice(0, MAX_CUSTOM_I18N_PACKS);
    if (entries.length === 0) return 'empty';
    return entries.map((name) => `${name}:${getFileMtimeSig(path.join(packsDir, name))}`).join(',');
  } catch {
    return 'err';
  }
}

function createEmptyCustomI18nLayer() {
  return {
    terms: Object.create(null),
    byZh: Object.create(null),
    byEn: Object.create(null)
  };
}

function mergeCustomI18nLayer(target, src) {
  if (!src) return;
  Object.assign(target.terms, src.terms);
  Object.assign(target.byZh, src.byZh);
  Object.assign(target.byEn, src.byEn);
}

function parseSingleCustomI18nObject(rawObj, acc) {
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) return;
  const RESERVED = new Set(['terms', 'byZh', 'byOfficialZh', 'zh', 'byEn', 'exact']);
  const copyCleanPairs = (src, dest, trimKey = true) => {
    if (!src || typeof src !== 'object' || Array.isArray(src)) return;
    for (const [k, v] of Object.entries(src)) {
      if (!k || k.startsWith('_') || typeof v !== 'string') continue;
      if (k.length > 4096 || v.length > 4096) continue;
      const ck = trimKey ? k.replace(/\0/g, '').trim() : k.replace(/\0/g, '');
      if (!ck) continue;
      dest[ck] = v.replace(/\0/g, '');
    }
  };
  // Flat top-level string entries remain 100% backwards-compatible with legacy `{"English": "中文"}`
  for (const [k, v] of Object.entries(rawObj)) {
    if (!k || k.startsWith('_') || RESERVED.has(k) || typeof v !== 'string') continue;
    if (k.length > 4096 || v.length > 4096) continue;
    const ck = k.replace(/\0/g, '').trim();
    if (!ck) continue;
    acc.byEn[ck] = v.replace(/\0/g, '');
  }
  copyCleanPairs(rawObj.exact, acc.byEn, true);
  copyCleanPairs(rawObj.byEn, acc.byEn, true);
  copyCleanPairs(rawObj.zh, acc.byZh, true);
  copyCleanPairs(rawObj.byOfficialZh, acc.byZh, true);
  copyCleanPairs(rawObj.byZh, acc.byZh, true);
  // Preserve intentional leading/trailing spaces in `terms` keys (e.g. `{" Agent ": " AI "}`)
  copyCleanPairs(rawObj.terms, acc.terms, false);
}

function layerHasAnyRule(layer) {
  if (!layer) return false;
  return (
    Object.keys(layer.terms || {}).length > 0 ||
    Object.keys(layer.byZh || {}).length > 0 ||
    Object.keys(layer.byEn || {}).length > 0
  );
}

function readCustomI18nJsonWithLkg(fullPath, displayFile, parseErrors) {
  let rawText = '';
  try {
    rawText = fs.readFileSync(fullPath, 'utf8').replace(/^\uFEFF/, '');
  } catch (err) {
    parseErrors.push({ file: displayFile, message: String(err?.message || 'read_failed').slice(0, 140) });
    return lastKnownGoodCustomI18nFiles.get(fullPath) || null;
  }
  if (!rawText.trim()) {
    const prev = lastKnownGoodCustomI18nFiles.get(fullPath);
    if (prev && layerHasAnyRule(prev) && !transientEmptyCustomI18nFiles.has(fullPath)) {
      // Guard against non-atomic editor save (truncate-to-0 before write): hold LKG for 1 poll cycle
      transientEmptyCustomI18nFiles.add(fullPath);
      return prev;
    }
    transientEmptyCustomI18nFiles.delete(fullPath);
    const emptyLayer = createEmptyCustomI18nLayer();
    lastKnownGoodCustomI18nFiles.set(fullPath, emptyLayer);
    return emptyLayer;
  }
  transientEmptyCustomI18nFiles.delete(fullPath);
  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      parseErrors.push({ file: displayFile, message: 'Top-level JSON value must be an object {...}' });
      return lastKnownGoodCustomI18nFiles.get(fullPath) || null;
    }
    const singleLayer = createEmptyCustomI18nLayer();
    parseSingleCustomI18nObject(parsed, singleLayer);
    lastKnownGoodCustomI18nFiles.set(fullPath, singleLayer);
    return singleLayer;
  } catch (err) {
    parseErrors.push({ file: displayFile, message: String(err?.message || 'invalid_json').slice(0, 140) });
    return lastKnownGoodCustomI18nFiles.get(fullPath) || null;
  }
}

function loadStructuredUserI18nSlot() {
  const packLayer = createEmptyCustomI18nLayer();
  const overrideLayer = createEmptyCustomI18nLayer();
  const packFiles = [];
  const parseErrors = [];
  const activePaths = new Set();

  const packsDir = path.join(USER_DIR, 'i18n');
  if (fs.existsSync(packsDir)) {
    try {
      const files = fs
        .readdirSync(packsDir, { withFileTypes: true })
        .filter((d) => d.isFile() && d.name.toLowerCase().endsWith('.json') && !d.name.startsWith('.'))
        .map((d) => d.name)
        .sort()
        .slice(0, MAX_CUSTOM_I18N_PACKS);
      for (const name of files) {
        const fullPath = path.join(packsDir, name);
        activePaths.add(fullPath);
        try {
          const st = fs.statSync(fullPath);
          if (!st.isFile()) continue;
          if (st.size > MAX_CUSTOM_I18N_PACK_BYTES) {
            parseErrors.push({ file: `i18n/${name}`, message: 'File exceeds 512KB limit' });
            continue;
          }
          const layer = readCustomI18nJsonWithLkg(fullPath, `i18n/${name}`, parseErrors);
          if (layer) {
            mergeCustomI18nLayer(packLayer, layer);
            packFiles.push(name);
          }
        } catch {}
      }
    } catch {}
  }

  // Personal `user/i18n.override.json` stays strictly separated as highest-priority layer (never flattened under pack byEn!)
  const overridePath = path.join(USER_DIR, 'i18n.override.json');
  if (fs.existsSync(overridePath)) {
    activePaths.add(overridePath);
    try {
      const st = fs.statSync(overridePath);
      if (st.isFile()) {
        if (st.size > MAX_CUSTOM_I18N_PACK_BYTES) {
          parseErrors.push({ file: 'i18n.override.json', message: 'File exceeds 512KB limit' });
        } else {
          const layer = readCustomI18nJsonWithLkg(overridePath, 'i18n.override.json', parseErrors);
          if (layer) {
            mergeCustomI18nLayer(overrideLayer, layer);
          }
        }
      }
    } catch {}
  }

  // Prune deleted files from LKG cache so removed wordpacks revert immediately
  for (const cachedPath of [...lastKnownGoodCustomI18nFiles.keys()]) {
    if (!activePaths.has(cachedPath)) {
      lastKnownGoodCustomI18nFiles.delete(cachedPath);
      transientEmptyCustomI18nFiles.delete(cachedPath);
    }
  }

  const combinedTerms = Object.assign({}, packLayer.terms, overrideLayer.terms);
  const combinedByZh = Object.assign({}, packLayer.byZh, overrideLayer.byZh);
  const combinedByEn = Object.assign({}, packLayer.byEn, overrideLayer.byEn);
  const customEntryCount =
    Object.keys(combinedTerms).length + Object.keys(combinedByZh).length + Object.keys(combinedByEn).length;

  return {
    packLayer: {
      terms: Object.assign({}, packLayer.terms),
      byZh: Object.assign({}, packLayer.byZh),
      byEn: Object.assign({}, packLayer.byEn)
    },
    overrideLayer: {
      terms: Object.assign({}, overrideLayer.terms),
      byZh: Object.assign({}, overrideLayer.byZh),
      byEn: Object.assign({}, overrideLayer.byEn)
    },
    terms: combinedTerms,
    byZh: combinedByZh,
    byEn: combinedByEn,
    packFiles,
    parseErrors,
    customEntryCount
  };
}

function normalizeI18nPolishValue(rawVal) {
  if (typeof rawVal === 'boolean') return rawVal;
  if (rawVal === undefined || rawVal === null) return true;
  const s = String(rawVal).trim().toLowerCase();
  if (s === 'false' || s === '0' || s === 'off' || s === 'no') return false;
  return true;
}

const HOST_CONFIG_PATH = path.join(os.homedir(), '.gemini', 'config', 'config.json');
let cachedHostCfgFileSig = '';
let cachedHostThemeMode = null;

// ============================================================================
// 2.2b v6.5 L2 User & Third-Party Sub-Theme Slot (`user/themes/*.json[c]` + `<id>.css`)
// ============================================================================
const MAX_USER_THEMES = 32;
const MAX_USER_THEME_JSON_BYTES = 128 * 1024;
const MAX_USER_THEME_CSS_BYTES = 128 * 1024;
const MAX_USER_WALLPAPER_SVG_BYTES = 512 * 1024;
const MAX_USER_WALLPAPER_RASTER_BYTES = 2 * 1024 * 1024;
const MAX_USER_WALLPAPER_TOTAL_BYTES = 6 * 1024 * 1024;

const RESERVED_BUILTIN_THEME_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'tostring',
  'valueof',
  'hasownproperty',
  'native',
  'stock',
  'original',
  'default',
  'default light',
  'default dark',
  '原版配色',
  'morandi',
  'absolutely',
  'absolutely!',
  'absolutely！',
  'claude-orange',
  'meadow',
  'qoder',
  'qoder-light',
  'grass-green',
  '草墨石砚',
  '清野草绿',
  'high-contrast',
  'claude-desktop-purewhite',
  'claude-desktop-official',
  'claudedesktop 净白',
  'vintage-deep',
  'absoulutely-chuanban',
  '复古深色',
  'chuanban-warm-white',
  '莫兰迪矿灰',
  '莫兰迪宣纸矿灰',
  '素绢浅雾',
  '敦煌古壁',
  '暖岩矿彩',
  'onyx',
  'deep-slate',
  'claude-warm',
  'warm-night',
  'warm-paper-night',
  'claude-night',
  '暖炭',
  'forest-night',
  'qoder-dark',
  'forest-dark',
  '幽林深色',
  '深海石青',
  '暖纸深色',
  'chuanban-morandi-light',
  'chuanban-absolutely-light',
  'chuanban-silk-mist-light',
  'chuanban-claude-purewhite-light',
  'chuanban-dunhuang-fresco-light',
  'chuanban-vintage-deep-light',
  'chuanban-meadow-light',
  'chuanban-onyx-slate-dark',
  'chuanban-onyx-dark',
  'chuanban-warm-parchment-dark',
  'chuanban-claude-warm-dark',
  'chuanban-forest-night-dark'
]);

const ALLOWED_USER_THEME_SYNTAX_KEYS = [
  'comment',
  'punctuation',
  'property',
  'deleted',
  'inserted',
  'tag',
  'constant',
  'number',
  'string',
  'attrName',
  'builtin',
  'operator',
  'variable',
  'attrValue',
  'keyword',
  'function',
  'className',
  'regex'
];

const lastKnownGoodUserThemeFiles = new Map(); // absJsonPath -> normalizedThemeObj | null
const transientEmptyUserThemeFiles = new Set(); // absJsonPath seen 0-byte once after valid LKG
let knownUserLightThemeIdMap = new Map(); // lowerId -> canonicalId
let knownUserDarkThemeIdMap = new Map(); // lowerId -> canonicalId
let lastOpenUserThemesDirAt = 0;

function stripJsoncToJson(rawSrc) {
  const src = String(rawSrc || '');
  const len = src.length;
  let out = '';
  let inStr = false;
  let esc = false;
  for (let i = 0; i < len; i++) {
    const ch = src[i];
    if (inStr) {
      out += ch;
      if (esc) {
        esc = false;
      } else if (ch === '\\') {
        esc = true;
      } else if (ch === '"') {
        inStr = false;
      }
      continue;
    }
    if (ch === '"') {
      inStr = true;
      out += ch;
      continue;
    }
    if (ch === '/' && i + 1 < len) {
      const nxt = src[i + 1];
      if (nxt === '/') {
        i += 2;
        while (i < len && src[i] !== '\n' && src[i] !== '\r') i++;
        if (i < len) out += src[i];
        continue;
      }
      if (nxt === '*') {
        i += 2;
        let closed = false;
        while (i < len) {
          if (src[i] === '*' && i + 1 < len && src[i + 1] === '/') {
            i += 1;
            closed = true;
            break;
          }
          if (src[i] === '\n' || src[i] === '\r') out += src[i];
          i++;
        }
        if (!closed) {
          throw new SyntaxError('Unclosed /* block comment in JSONC');
        }
        continue;
      }
    }
    out += ch;
  }

  // Second pass: strip trailing commas outside strings while preserving newlines
  let finalOut = '';
  inStr = false;
  esc = false;
  for (let i = 0; i < out.length; i++) {
    const ch = out[i];
    if (inStr) {
      finalOut += ch;
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      finalOut += ch;
      continue;
    }
    if (ch === ',') {
      let j = i + 1;
      while (j < out.length && (out[j] === ' ' || out[j] === '\t' || out[j] === '\r' || out[j] === '\n')) {
        j++;
      }
      if (j < out.length && (out[j] === '}' || out[j] === ']')) {
        continue;
      }
    }
    finalOut += ch;
  }
  return finalOut;
}

function normalizeOpaqueHex6(val) {
  if (typeof val !== 'string') return null;
  const s = val.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    return ('#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toUpperCase();
  }
  return null;
}

function normalizeSafeCssColorToken(val) {
  if (typeof val !== 'string') return null;
  const s = val.trim();
  if (!s || s.length > 96) return null;
  if (/[;{}<>\\\r\n]|\/\*|\*\/|url\s*\(|@import|expression\s*\(/i.test(s)) return null;
  if (/^#[0-9a-fA-F]{3,4}$/.test(s)) {
    return (
      '#' +
      s
        .slice(1)
        .split('')
        .map((c) => c + c)
        .join('')
        .toUpperCase()
    );
  }
  if (/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(s)) return s.toUpperCase();
  if (/^rgba?\(\s*[\d.%\s,/]+\)$/i.test(s)) return s;
  if (/^hsla?\(\s*[\d.deg%\s,/]+\)$/i.test(s)) return s;
  if (/^transparent$/i.test(s)) return 'transparent';
  return null;
}

function normalizeSafeCssShadowToken(val) {
  if (typeof val !== 'string') return null;
  const s = val.trim();
  if (!s || s.length > 180) return null;
  if (/[;{}<>\\\r\n]|\/\*|\*\/|url\s*\(|@import|expression\s*\(/i.test(s)) return null;
  return s;
}

function sanitizeScopedThemeCss(rawCss) {
  if (typeof rawCss !== 'string' || !rawCss.trim()) return '';
  let cleaned = rawCss
    .replace(/^\uFEFF/, '')
    .replace(/<\/style/gi, '<\\/style')
    .replace(
      /\/\*[\s\S]*?\*\/|@import\b[^;\r\n]*;?|url\(\s*(['"]?)(?!\s*data:image\/)[^)'"]*\1\s*\)/gi,
      (m) => (m.startsWith('/*') ? m : m.slice(0, 3).toLowerCase() === 'url' ? 'none' : '')
    );
  // Close any trailing unclosed block comment
  const lastOpen = cleaned.lastIndexOf('/*');
  if (lastOpen !== -1 && cleaned.indexOf('*/', lastOpen + 2) === -1) {
    cleaned += ' */';
  }
  return cleaned;
}

function mixHex6Srgb(hexA, pctA, hexB) {
  const a = normalizeOpaqueHex6(hexA) || '#000000';
  const b = normalizeOpaqueHex6(hexB) || '#FFFFFF';
  const ar = parseInt(a.slice(1, 3), 16);
  const ag = parseInt(a.slice(3, 5), 16);
  const ab = parseInt(a.slice(5, 7), 16);
  const br = parseInt(b.slice(1, 3), 16);
  const bg = parseInt(b.slice(3, 5), 16);
  const bb = parseInt(b.slice(5, 7), 16);
  const t = Math.max(0, Math.min(100, Number(pctA) || 0)) / 100;
  const h2 = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return ('#' + h2(ar * t + br * (1 - t)) + h2(ag * t + bg * (1 - t)) + h2(ab * t + bb * (1 - t))).toUpperCase();
}

function hex6WithAlpha(hex6, alpha01) {
  const h = normalizeOpaqueHex6(hex6) || '#000000';
  const aByte = Math.max(0, Math.min(255, Math.round(alpha01 * 255)))
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();
  return `${h}${aByte}`;
}

function hex6RelLuminance(hex6) {
  const h = normalizeOpaqueHex6(hex6) || '#000000';
  const chan = [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)].map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * chan[0] + 0.7152 * chan[1] + 0.0722 * chan[2];
}

function pickHighContrastFgForBg(bgHex6) {
  const lumBg = hex6RelLuminance(bgHex6);
  const contrastWhite = (1.0 + 0.05) / (lumBg + 0.05);
  const lumDark = hex6RelLuminance('#141618');
  const contrastDark = (lumBg + 0.05) / (lumDark + 0.05);
  return contrastWhite >= contrastDark ? '#FFFFFF' : '#141618';
}

function getUserThemesDirSig() {
  const themesDir = path.join(USER_DIR, 'themes');
  if (!fs.existsSync(themesDir)) return '0';
  try {
    const walkSig = (dir, prefix = '', depth = 0) => {
      if (depth > 2) return '';
      const entries = fs
        .readdirSync(dir, { withFileTypes: true })
        .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      const parts = [];
      for (const ent of entries) {
        if (ent.name.startsWith('.') || ent.name.startsWith('_')) continue;
        const full = path.join(dir, ent.name);
        const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
        if (ent.isDirectory() && depth < 2) {
          parts.push(`d:${rel}[${walkSig(full, rel, depth + 1)}]`);
        } else if ((ent.isFile() || ent.isSymbolicLink()) && /\.(json|jsonc|css|svg|webp|png|jpe?g)$/i.test(ent.name)) {
          parts.push(`${rel}:${getFileMtimeSig(full)}`);
        }
      }
      return parts.join(',');
    };
    return walkSig(themesDir) || 'empty';
  } catch {
    return 'err';
  }
}

function resolveUserThemeWallpaperAsset(themesRealDir, themeId, surfaceKey, rawWp, parseErrors, displayFile, wpState) {
  if (!rawWp || typeof rawWp !== 'object' || typeof rawWp.src !== 'string') return null;
  const relSrc = rawWp.src.trim();
  if (!relSrc || /^https?:|^data:|^file:/i.test(relSrc) || path.isAbsolute(relSrc)) {
    parseErrors.push({ file: displayFile, message: `wallpapers.${surfaceKey}.src must be a relative path inside user/themes/` });
    return null;
  }
  const ext = path.extname(relSrc).toLowerCase();
  const mimeMap = {
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg'
  };
  const mime = mimeMap[ext];
  if (!mime) {
    parseErrors.push({ file: displayFile, message: `Unsupported wallpaper format "${ext}" (use .svg, .webp, .png, .jpg)` });
    return null;
  }
  try {
    const candidatePath = path.resolve(themesRealDir, relSrc);
    if (!fs.existsSync(candidatePath)) {
      parseErrors.push({ file: displayFile, message: `Wallpaper file not found: ${relSrc}` });
      return null;
    }
    const realTarget = fs.realpathSync(candidatePath);
    const relCheck = path.relative(themesRealDir, realTarget);
    if (!relCheck || relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
      parseErrors.push({ file: displayFile, message: `Wallpaper path escapes user/themes/: ${relSrc}` });
      return null;
    }
    const st = fs.statSync(realTarget);
    if (!st.isFile()) return null;
    const maxBytes = ext === '.svg' ? MAX_USER_WALLPAPER_SVG_BYTES : MAX_USER_WALLPAPER_RASTER_BYTES;
    if (st.size > maxBytes) {
      parseErrors.push({
        file: displayFile,
        message: `Wallpaper ${relSrc} exceeds ${ext === '.svg' ? '512KB' : '2MB'} limit`
      });
      return null;
    }
    if (wpState.totalBytes + st.size > MAX_USER_WALLPAPER_TOTAL_BYTES) {
      parseErrors.push({ file: displayFile, message: `Skipped wallpaper ${relSrc} (total user wallpaper budget > 6MB)` });
      return null;
    }
    const buf = fs.readFileSync(realTarget);
    if (ext === '.svg') {
      const svgText = buf.toString('utf8');
      if (/<script\b|<!DOCTYPE\b|<!ENTITY\b|javascript:/i.test(svgText) || !/<svg\b/i.test(svgText)) {
        parseErrors.push({ file: displayFile, message: `Rejected unsafe or malformed SVG wallpaper: ${relSrc}` });
        return null;
      }
    }
    wpState.totalBytes += st.size;
    const namespacedKey = `user:${themeId}:${relCheck.replace(/\\/g, '/')}`;
    const dataUri = `data:${mime};base64,${buf.toString('base64')}`;
    const digest = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12);
    if (!wpState.wallpaperDataUris[namespacedKey]) {
      wpState.wallpaperDataUris[namespacedKey] = dataUri;
      wpState.wallpaperDigests[namespacedKey] = digest;
    }
    const rawOpacity = Number(rawWp.opacity);
    const opacity = Number.isFinite(rawOpacity) && rawOpacity > 0 && rawOpacity <= 1 ? rawOpacity : 1;
    const rendering = rawWp.rendering === 'pixelated' ? 'pixelated' : 'auto';
    return { src: namespacedKey, opacity, rendering, _dataUri: dataUri, _digest: digest, _bytes: st.size };
  } catch (err) {
    parseErrors.push({ file: displayFile, message: `Wallpaper error (${relSrc}): ${String(err?.message || err).slice(0, 100)}` });
    return null;
  }
}

function readCompanionUserThemeCss(themesRealDir, stem, themeId, parseErrors) {
  const candidates = [
    { name: `${stem}.css`, full: path.join(themesRealDir, `${stem}.css`) },
    ...(themeId !== stem ? [{ name: `${themeId}.css`, full: path.join(themesRealDir, `${themeId}.css`) }] : [])
  ];
  for (const cand of candidates) {
    try {
      if (!fs.existsSync(cand.full)) continue;
      const realCss = fs.realpathSync(cand.full);
      const relCheck = path.relative(themesRealDir, realCss);
      if (!relCheck || relCheck.startsWith('..') || path.isAbsolute(relCheck)) continue;
      const st = fs.statSync(realCss);
      if (!st.isFile()) continue;
      if (st.size > MAX_USER_THEME_CSS_BYTES) {
        parseErrors.push({ file: `themes/${cand.name}`, message: 'Companion CSS exceeds 128KB limit' });
        return '';
      }
      return sanitizeScopedThemeCss(fs.readFileSync(realCss, 'utf8'));
    } catch (err) {
      parseErrors.push({ file: `themes/${cand.name}`, message: String(err?.message || 'css_read_failed').slice(0, 120) });
    }
  }
  return '';
}

function parseAndDeriveSingleUserThemeFile(fullJsonPath, stem, displayFile, themesRealDir, seenIds, parseErrors, wpState) {
  const restoreLkgIfUnique = () => {
    const rec = lastKnownGoodUserThemeFiles.get(fullJsonPath);
    if (!rec || !rec.themeObj) return null;
    if (seenIds.has(rec.themeObj.id)) {
      parseErrors.push({
        file: displayFile,
        message: `Duplicate theme id "${rec.themeObj.id}" (LKG skipped)`
      });
      return null;
    }
    seenIds.add(rec.themeObj.id);
    if (Array.isArray(rec.wallpaperEntries)) {
      for (const [k, uri, dig, byteLen] of rec.wallpaperEntries) {
        if (!wpState.wallpaperDataUris[k] && wpState.totalBytes + byteLen <= MAX_USER_WALLPAPER_TOTAL_BYTES) {
          wpState.totalBytes += byteLen;
          wpState.wallpaperDataUris[k] = uri;
          wpState.wallpaperDigests[k] = dig;
        }
      }
    }
    return rec.themeObj;
  };

  let rawText = '';
  try {
    rawText = fs.readFileSync(fullJsonPath, 'utf8').replace(/^\uFEFF/, '');
  } catch (err) {
    parseErrors.push({ file: displayFile, message: String(err?.message || 'read_failed').slice(0, 140) });
    return restoreLkgIfUnique();
  }

  if (!rawText.trim()) {
    const prev = lastKnownGoodUserThemeFiles.get(fullJsonPath);
    if (prev && prev.themeObj && !transientEmptyUserThemeFiles.has(fullJsonPath)) {
      transientEmptyUserThemeFiles.add(fullJsonPath);
      return restoreLkgIfUnique();
    }
    transientEmptyUserThemeFiles.delete(fullJsonPath);
    lastKnownGoodUserThemeFiles.delete(fullJsonPath);
    return null;
  }
  transientEmptyUserThemeFiles.delete(fullJsonPath);

  let parsed = null;
  try {
    parsed = JSON.parse(stripJsoncToJson(rawText));
  } catch (err) {
    parseErrors.push({ file: displayFile, message: String(err?.message || 'invalid_jsonc').slice(0, 140) });
    return restoreLkgIfUnique();
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    parseErrors.push({ file: displayFile, message: 'Theme root must be a JSON object {...}' });
    return restoreLkgIfUnique();
  }

  const fallbackStemId = stem
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  const rawId = typeof parsed.id === 'string' && parsed.id.trim() ? parsed.id.trim().toLowerCase() : fallbackStemId;
  if (!rawId || !/^[a-z0-9][a-z0-9-_]{1,63}$/.test(rawId)) {
    parseErrors.push({
      file: displayFile,
      message: `Invalid theme "id" (${JSON.stringify(rawId)}): use 2-64 lowercase [a-z0-9-_]`
    });
    return restoreLkgIfUnique();
  }
  if (RESERVED_BUILTIN_THEME_KEYS.has(rawId)) {
    parseErrors.push({
      file: displayFile,
      message: `"${rawId}" is a reserved built-in preset ID; rename to e.g. "custom-${rawId}"`
    });
    return null;
  }
  if (seenIds.has(rawId)) {
    parseErrors.push({ file: displayFile, message: `Duplicate theme id "${rawId}" (ignored duplicate file)` });
    return null;
  }

  const mode = String(parsed.mode || 'dark').trim().toLowerCase() === 'light' ? 'light' : 'dark';
  const isDark = mode === 'dark';
  const rawSeeds = parsed.seeds && typeof parsed.seeds === 'object' ? parsed.seeds : {};

  const bg = normalizeOpaqueHex6(rawSeeds.background);
  const fg = normalizeOpaqueHex6(rawSeeds.foreground);
  const primary = normalizeOpaqueHex6(rawSeeds.primary);
  if (!bg || !fg || !primary) {
    parseErrors.push({
      file: displayFile,
      message: 'Missing or invalid core hex seeds ("seeds.background", "seeds.foreground", "seeds.primary" must be #RGB or #RRGGBB)'
    });
    return restoreLkgIfUnique();
  }

  const primaryFg = normalizeOpaqueHex6(rawSeeds.primaryForeground) || pickHighContrastFgForBg(primary);
  const codeFg = normalizeOpaqueHex6(rawSeeds.codeForeground) || mixHex6Srgb(fg, 92, bg);

  const autoCard = isDark ? mixHex6Srgb('#FFFFFF', 4.5, bg) : mixHex6Srgb('#FFFFFF', 72, bg);
  const autoCardStrong = isDark ? mixHex6Srgb('#FFFFFF', 6.8, bg) : '#FFFFFF';
  const autoSidebar = isDark ? mixHex6Srgb('#000000', 32, bg) : mixHex6Srgb(fg, 6.5, bg);
  const autoSidebarStrong = isDark ? mixHex6Srgb('#000000', 45, bg) : mixHex6Srgb(fg, 10.5, bg);

  const seeds = {
    background: bg,
    foreground: fg,
    primary,
    primaryForeground: primaryFg,
    codeForeground: codeFg,
    sidebar: normalizeSafeCssColorToken(rawSeeds.sidebar) || autoSidebar,
    card: normalizeSafeCssColorToken(rawSeeds.card) || autoCard,
    homeGlow: normalizeSafeCssColorToken(rawSeeds.homeGlow) || '#00000000',
    border: normalizeSafeCssColorToken(rawSeeds.border) || hex6WithAlpha(fg, isDark ? 0.14 : 0.13),
    cardBorder: normalizeSafeCssColorToken(rawSeeds.cardBorder) || hex6WithAlpha(fg, isDark ? 0.15 : 0.14),
    link: normalizeSafeCssColorToken(rawSeeds.link) || primary,
    success: normalizeSafeCssColorToken(rawSeeds.success) || (isDark ? '#4CC38A' : '#1A7F37'),
    warning: normalizeSafeCssColorToken(rawSeeds.warning) || (isDark ? '#E5A93C' : '#B45309'),
    error: normalizeSafeCssColorToken(rawSeeds.error) || (isDark ? '#F85149' : '#CF222E'),
    sidebarStrong: normalizeSafeCssColorToken(rawSeeds.sidebarStrong) || normalizeSafeCssColorToken(rawSeeds.sidebar) || autoSidebarStrong,
    cardStrong: normalizeSafeCssColorToken(rawSeeds.cardStrong) || normalizeSafeCssColorToken(rawSeeds.card) || autoCardStrong,
    borderStrong: normalizeSafeCssColorToken(rawSeeds.borderStrong) || hex6WithAlpha(fg, 0.24),
    cardBorderStrong: normalizeSafeCssColorToken(rawSeeds.cardBorderStrong) || hex6WithAlpha(fg, 0.25)
  };

  const syntax = {};
  if (parsed.syntax && typeof parsed.syntax === 'object') {
    for (const sk of ALLOWED_USER_THEME_SYNTAX_KEYS) {
      const sv = normalizeSafeCssColorToken(parsed.syntax[sk]);
      if (sv) syntax[sk] = sv;
    }
  }

  const rawExt = parsed.x_chuanban && typeof parsed.x_chuanban === 'object' ? parsed.x_chuanban : {};
  const label = typeof parsed.label === 'string' && parsed.label.trim() ? parsed.label.trim().slice(0, 64) : rawId;
  const zhLabel =
    typeof rawExt.zhLabel === 'string' && rawExt.zhLabel.trim() ? rawExt.zhLabel.trim().slice(0, 64) : label;
  const enLabel =
    typeof rawExt.enLabel === 'string' && rawExt.enLabel.trim() ? rawExt.enLabel.trim().slice(0, 64) : label;

  const rawProse = String(rawExt.typography?.proseMode || rawExt.proseMode || '').trim().toLowerCase();
  const proseMode =
    rawProse === 'native-sans' || rawProse === 'clean-sans' || rawProse === 'sans'
      ? 'native-sans'
      : 'editorial-serif';

  const cleanComposer = {};
  if (rawExt.composer && typeof rawExt.composer === 'object') {
    for (const ck of [
      'trayBg',
      'trayDivider',
      'cardBg',
      'sealBorder',
      'sealHoverBorder',
      'sealFocusBorder',
      'sendBtnBg',
      'sendBtnHoverBg'
    ]) {
      const cv = normalizeSafeCssColorToken(rawExt.composer[ck]);
      if (cv) cleanComposer[ck] = cv;
    }
    const sh = normalizeSafeCssShadowToken(rawExt.composer.sealFocusShadow);
    if (sh) cleanComposer.sealFocusShadow = sh;
  }

  const cleanOnyxOverrides = {};
  if (rawExt.onyxExactOverrides && typeof rawExt.onyxExactOverrides === 'object') {
    for (const ok of [
      'onyxFrame',
      'onyxWell',
      'onyxRaised',
      'onyxSelected',
      'onyxKey',
      'sidebarSecondary',
      'sidebarMuted',
      'glass'
    ]) {
      const ov = normalizeSafeCssColorToken(rawExt.onyxExactOverrides[ok]);
      if (ov) cleanOnyxOverrides[ok] = ov;
    }
  }

  const wallpapers = {};
  const lkgWallpaperEntries = [];
  if (parsed.wallpapers && typeof parsed.wallpapers === 'object') {
    // Only load `wallpapers.chat` (mounted by `01-theme-bridge.js`); skip `wallpapers.home` to prevent unused base64 bloat (`Opus D4`),
    // while still validating `wallpapers.home.src` confinement if specified!
    if (parsed.wallpapers.home && typeof parsed.wallpapers.home.src === 'string') {
      const hSrc = parsed.wallpapers.home.src.trim();
      if (hSrc && (/^https?:|^data:|^file:/i.test(hSrc) || path.isAbsolute(hSrc) || hSrc.split(/[\\/]/).includes('..'))) {
        parseErrors.push({ file: displayFile, message: `Wallpaper path escapes user/themes/: ${hSrc}` });
      }
    }
    if (parsed.wallpapers.chat) {
      const resolvedWp = resolveUserThemeWallpaperAsset(
        themesRealDir,
        rawId,
        'chat',
        parsed.wallpapers.chat,
        parseErrors,
        displayFile,
        wpState
      );
      if (resolvedWp) {
        wallpapers.chat = { src: resolvedWp.src, opacity: resolvedWp.opacity, rendering: resolvedWp.rendering };
        lkgWallpaperEntries.push([resolvedWp.src, resolvedWp._dataUri, resolvedWp._digest, resolvedWp._bytes]);
      }
    }
  }

  const inlineCss =
    typeof rawExt.customCss === 'string' && rawExt.customCss.trim()
      ? sanitizeScopedThemeCss(rawExt.customCss).slice(0, MAX_USER_THEME_CSS_BYTES)
      : '';
  const fileCss = readCompanionUserThemeCss(themesRealDir, stem, rawId, parseErrors);
  const combinedScopedCss = [inlineCss, fileCss].filter(Boolean).join('\n');

  const themeObj = {
    id: rawId,
    label,
    mode,
    isUserTheme: true,
    seeds,
    syntax,
    ...(Object.keys(wallpapers).length > 0 ? { wallpapers } : {}),
    ...(combinedScopedCss ? { scopedCss: combinedScopedCss } : {}),
    x_chuanban: {
      legacyPresetId: rawId,
      zhLabel,
      enLabel,
      typography: { proseMode },
      renderHints: {
        disableBackdropBlur: Boolean(rawExt.renderHints?.disableBackdropBlur),
        zeroInkBleedWin32: Boolean(rawExt.renderHints?.zeroInkBleedWin32)
      },
      ...(Object.keys(cleanComposer).length > 0 ? { composer: cleanComposer } : {}),
      ...(Object.keys(cleanOnyxOverrides).length > 0 ? { onyxExactOverrides: cleanOnyxOverrides } : {})
    }
  };

  seenIds.add(rawId);
  lastKnownGoodUserThemeFiles.set(fullJsonPath, { themeObj, wallpaperEntries: lkgWallpaperEntries });
  return themeObj;
}

const DEFAULT_VIBE_USER_THEME_TEMPLATE_JSONC = `// ============================================================================
// 船板 v6.5 后台自定义/第三方子主题配置槽模板 (100% 兼容官方 /theme JSONC 格式)
// Chuanban v6.5 Backend Custom Sub-Theme Config Slot (Official /theme JSONC compatible)
//
// 使用方式（或直接将本文件拖给 AI Vibe Coding 一句话生成）：
//   1. 将本文件复制并重命名为不带开头下划线 "_" 的文件名（例如 "my-paper-light.jsonc"）；
//      （以 "_" 开头的文件仅作说明模板，平时隐藏不占界面。）
//   2. 保存后约 1 秒自动热生效！此时打开「设置 → 外观」，会自动浮现「自定义主题」下拉栏供你一键点选；
//      （亦可在 user/config.json 中修改 "preset" / "darkPreset"，或由插件调用 ctx.setLightPreset / ctx.setDarkPreset。）
//   3. 随时点击外观设置顶排任意经典图标，或下拉栏切回「未启用」，即可一键切回船板主主题。
//   4. 可选 L2 同名附加样式：在同目录放入同名 "my-paper-light.css"，仅在该主题激活时自动挂载，
//      切回其他主题或官方原版时 100% 零残留自动卸载。
// ============================================================================
{
  "id": "my-sample-light",
  "label": "My Sample Light",
  "mode": "light", // "light" 或 "dark"
  "seeds": {
    // 最少只需填这 3 个核心色！船板引擎会自动推导侧栏凹陷层、浮动卡片、火漆输入框与配额卡全套配色：
    "background": "#F7F6F2",
    "foreground": "#1F2328",
    "primary": "#3B6E8C"
    // 可选官方扩展种子色（不填则自动数学推导）：
    // "sidebar": "#ECEAE3",
    // "card": "#FFFFFF",
    // "border": "#1F232822",
    // "cardBorder": "#1F232824",
    // "link": "#2F6585",
    // "success": "#1A7F37",
    // "warning": "#B45309",
    // "error": "#CF222E"
  },
  "syntax": {
    // 可选 18 项代码语法高亮色 (comment, keyword, string, function 等)
  },
  "x_chuanban": {
    // 可选船板增强项（官方 /theme 原生插件会安全忽略此块，同一份文件可双生态通用）：
    "zhLabel": "我的示例浅色",
    "enLabel": "My Sample Light",
    "typography": {
      "proseMode": "editorial-serif" // "editorial-serif" (衬线阅读体) 或 "native-sans" (现代无衬线体)
    }
  }
}
`;

let userThemesScaffoldSeeded = false;

function ensureUserThemesSlotScaffoldOnce() {
  if (userThemesScaffoldSeeded || SAFE_MODE || RUN_ONCE) return;
  userThemesScaffoldSeeded = true;
  try {
    if (!fs.existsSync(USER_DIR)) return;
    const themesDir = path.join(USER_DIR, 'themes');
    const assetsDir = path.join(themesDir, 'assets');
    const templatePath = path.join(themesDir, '_template.jsonc');
    fs.mkdirSync(themesDir, { recursive: true });
    fs.mkdirSync(assetsDir, { recursive: true });
    if (!fs.existsSync(templatePath)) {
      const tmpPath = `${templatePath}.tmp-${process.pid}-init`;
      atomicWriteTextFileSync(tmpPath, templatePath, DEFAULT_VIBE_USER_THEME_TEMPLATE_JSONC);
    }
  } catch {}
}

function loadUserThemesSlot() {
  ensureUserThemesSlotScaffoldOnce();
  const themes = [];
  const parseErrors = [];
  const wpState = { totalBytes: 0, wallpaperDataUris: {}, wallpaperDigests: {} };
  const activeJsonPaths = new Set();
  const seenIds = new Set();
  const nextLightMap = new Map();
  const nextDarkMap = new Map();

  const themesDir = path.join(USER_DIR, 'themes');
  if (!SAFE_MODE && fs.existsSync(themesDir)) {
    try {
      const themesRealDir = fs.realpathSync(themesDir);
      const files = fs
        .readdirSync(themesRealDir, { withFileTypes: true })
        .filter(
          (e) =>
            (e.isFile() || e.isSymbolicLink()) &&
            !e.name.startsWith('.') &&
            !e.name.startsWith('_') &&
            /\.jsonc?$/i.test(e.name)
        )
        .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
        .slice(0, 128);

      for (const ent of files) {
        if (themes.length >= MAX_USER_THEMES) break;
        const candidatePath = path.join(themesRealDir, ent.name);
        try {
          const fullPath = fs.realpathSync(candidatePath);
          const relJson = path.relative(themesRealDir, fullPath);
          if (!relJson || relJson.startsWith('..') || path.isAbsolute(relJson)) {
            parseErrors.push({
              file: `themes/${ent.name}`,
              message: 'Symlinked theme JSON escapes user/themes/ directory'
            });
            continue;
          }
          const st = fs.statSync(fullPath);
          if (!st.isFile()) continue;
          if (st.size > MAX_USER_THEME_JSON_BYTES) {
            parseErrors.push({
              file: `themes/${ent.name}`,
              message: 'Theme JSON exceeds 128KB limit'
            });
            continue;
          }
          activeJsonPaths.add(fullPath);
          const stem = ent.name.replace(/\.jsonc?$/i, '');
          const loadedTheme = parseAndDeriveSingleUserThemeFile(
            fullPath,
            stem,
            `themes/${ent.name}`,
            themesRealDir,
            seenIds,
            parseErrors,
            wpState
          );
          if (loadedTheme) {
            themes.push(loadedTheme);
            if (loadedTheme.mode === 'light') {
              nextLightMap.set(loadedTheme.id.toLowerCase(), loadedTheme.id);
            } else {
              nextDarkMap.set(loadedTheme.id.toLowerCase(), loadedTheme.id);
            }
          }
        } catch (err) {
          parseErrors.push({
            file: `themes/${ent.name}`,
            message: String(err?.message || 'theme_load_failed').slice(0, 140)
          });
        }
      }
    } catch {}
  }

  for (const cachedPath of [...lastKnownGoodUserThemeFiles.keys()]) {
    if (!activeJsonPaths.has(cachedPath)) {
      lastKnownGoodUserThemeFiles.delete(cachedPath);
      transientEmptyUserThemeFiles.delete(cachedPath);
    }
  }

  knownUserLightThemeIdMap = nextLightMap;
  knownUserDarkThemeIdMap = nextDarkMap;

  return {
    themes,
    wallpaperDataUris: wpState.wallpaperDataUris,
    wallpaperDigests: wpState.wallpaperDigests,
    parseErrors,
    count: themes.length
  };
}

function isValidDarkPresetName(val) {
  const s = String(val || '').trim().toLowerCase();
  return s === 'claude-warm' || s === 'onyx' || s === 'forest-night' || knownUserDarkThemeIdMap.has(s);
}

function normalizeDarkPresetValue(rawVal) {
  const s = String(rawVal || '').trim().toLowerCase();
  if (s === 'claude-warm' || s === 'warm-paper-night' || s === 'claude-night' || s === '暖炭') {
    return 'claude-warm';
  }
  if (s === 'forest-night' || s === 'qoder-dark' || s === 'forest-dark' || s === '幽林深色') {
    return 'forest-night';
  }
  if (knownUserDarkThemeIdMap.has(s)) {
    return knownUserDarkThemeIdMap.get(s);
  }
  return 'onyx';
}

function normalizeLightPresetValue(rawVal) {
  const s = String(rawVal || '').trim().toLowerCase();
  if (s === 'native' || s === 'stock' || s === 'original' || s === '原版配色') return 'native';
  if (s === 'absolutely' || s === 'claude-orange' || s === 'absolutely!' || s === 'absolutely！') {
    return 'absolutely';
  }
  if (
    s === 'meadow' ||
    s === 'qoder' ||
    s === 'qoder-light' ||
    s === 'grass-green' ||
    s === '草墨石砚' ||
    s === '清野草绿'
  ) {
    return 'meadow';
  }
  if (
    s === 'claude-desktop-purewhite' ||
    s === 'claude-desktop-official' ||
    s === 'claudedesktop 净白' ||
    s === '素绢浅雾'
  ) {
    return 'claude-desktop-purewhite';
  }
  if (s === 'vintage-deep' || s === 'absoulutely-chuanban' || s === '复古深色' || s === '敦煌古壁') {
    return 'vintage-deep';
  }
  if (knownUserLightThemeIdMap.has(s)) {
    return knownUserLightThemeIdMap.get(s);
  }
  return 'morandi';
}

function broadcastPresetToTargets(kind, normalizedVal, excludeTargetId = null) {
  if (!activeConfig.enabled) return;
  const fnName = kind === 'dark' ? '__ag_set_host_dark_preset' : '__ag_set_host_light_preset';
  const expr = `window.${fnName} && window.${fnName}(${JSON.stringify(normalizedVal)})`;
  const tasks = [];
  for (const [id, entry] of attachedTargets.entries()) {
    if (!entry?.hostConfirmed) continue;
    if (excludeTargetId && id === excludeTargetId) {
      if (entry.updateNewDocScript) tasks.push(entry.updateNewDocScript().catch(() => {}));
      continue;
    }
    if (entry.send) {
      tasks.push(entry.send('Runtime.evaluate', { expression: expr, returnByValue: false }).catch(() => {}));
    }
    if (entry.updateNewDocScript) {
      tasks.push(entry.updateNewDocScript().catch(() => {}));
    }
  }
  if (tasks.length > 0) {
    void Promise.allSettled(tasks);
  }
}

let cfgWriteSeq = 0;

function atomicWriteTextFileSync(tmpPath, targetPath, content) {
  fs.writeFileSync(tmpPath, content, 'utf8');
  const maxAttempts = process.platform === 'win32' ? 5 : 1;
  let lastErr = null;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      fs.renameSync(tmpPath, targetPath);
      return;
    } catch (err) {
      lastErr = err;
      const code = err && err.code;
      const retryable = process.platform === 'win32' && (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES');
      if (!retryable) throw err;
      if (attempt < maxAttempts - 1) {
        sleepSync(15 * (attempt + 1));
      }
    }
  }
  // Windows Defender / 索引器持续持锁时回退直接覆写并清理临时文件，避免配置修改静默丢失
  try {
    fs.writeFileSync(targetPath, content, 'utf8');
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    return;
  } catch (fallbackErr) {
    throw lastErr || fallbackErr;
  }
}

function persistDarkPresetToUserConfig(rawDarkPreset) {
  if (SAFE_MODE) return false;
  const nextDarkPreset = normalizeDarkPresetValue(rawDarkPreset);
  const cfgPath = path.join(USER_DIR, 'config.json');
  const tmpPath = `${cfgPath}.tmp-${process.pid}-dp-${++cfgWriteSeq}`;
  try {
    fs.mkdirSync(USER_DIR, { recursive: true });
    let currentObj = {};
    if (fs.existsSync(cfgPath)) {
      let parsed = null;
      try {
        const rawText = fs.readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, '');
        parsed = JSON.parse(rawText);
      } catch (parseErr) {
        logDaemonEvent(`persistDarkPreset skipped: user/config.json unreadable (${parseErr?.message || parseErr})`);
        return false;
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        logDaemonEvent('persistDarkPreset skipped: user/config.json root is not a plain object');
        return false;
      }
      currentObj = parsed;
    }
    const prevNorm = normalizeDarkPresetValue(currentObj.darkPreset);
    if (prevNorm === nextDarkPreset && currentObj.darkPreset === nextDarkPreset) {
      return false;
    }
    const updatedObj = {};
    let inserted = false;
    for (const [k, v] of Object.entries(currentObj)) {
      if (k === 'darkPreset') {
        updatedObj.darkPreset = nextDarkPreset;
        inserted = true;
      } else {
        updatedObj[k] = v;
        if (k === 'preset' && !('darkPreset' in currentObj)) {
          updatedObj.darkPreset = nextDarkPreset;
          inserted = true;
        }
      }
    }
    if (!inserted) {
      updatedObj.darkPreset = nextDarkPreset;
    }
    atomicWriteTextFileSync(tmpPath, cfgPath, `${JSON.stringify(updatedObj, null, 2)}\n`);
    if (rebuildBundleIfNeeded({ fromUiPersist: true })) {
      const tasks = [];
      for (const [, entry] of attachedTargets.entries()) {
        if (entry?.hostConfirmed && entry.updateNewDocScript) {
          tasks.push(entry.updateNewDocScript().catch(() => {}));
        }
      }
      if (tasks.length > 0) void Promise.allSettled(tasks);
    }
    return true;
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    logDaemonEvent(`persistDarkPreset error: ${err?.message || err}`);
    return false;
  }
}

function persistLightPresetToUserConfig(rawLightPreset) {
  if (SAFE_MODE) return false;
  const nextPreset = normalizeLightPresetValue(rawLightPreset);
  const cfgPath = path.join(USER_DIR, 'config.json');
  const tmpPath = `${cfgPath}.tmp-${process.pid}-lp-${++cfgWriteSeq}`;
  try {
    fs.mkdirSync(USER_DIR, { recursive: true });
    let currentObj = {};
    if (fs.existsSync(cfgPath)) {
      let parsed = null;
      try {
        const rawText = fs.readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, '');
        parsed = JSON.parse(rawText);
      } catch (parseErr) {
        logDaemonEvent(`persistLightPreset skipped: user/config.json unreadable (${parseErr?.message || parseErr})`);
        return false;
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return false;
      }
      currentObj = parsed;
    }
    if (currentObj.preset === nextPreset) {
      return false;
    }
    const updatedObj = {};
    let inserted = false;
    for (const [k, v] of Object.entries(currentObj)) {
      if (k === 'preset') {
        updatedObj.preset = nextPreset;
        inserted = true;
      } else {
        updatedObj[k] = v;
      }
    }
    if (!inserted) {
      updatedObj.preset = nextPreset;
    }
    atomicWriteTextFileSync(tmpPath, cfgPath, `${JSON.stringify(updatedObj, null, 2)}\n`);
    if (rebuildBundleIfNeeded({ fromUiPersist: true })) {
      const tasks = [];
      for (const [, entry] of attachedTargets.entries()) {
        if (entry?.hostConfirmed && entry.updateNewDocScript) {
          tasks.push(entry.updateNewDocScript().catch(() => {}));
        }
      }
      if (tasks.length > 0) void Promise.allSettled(tasks);
    }
    return true;
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    logDaemonEvent(`persistLightPreset error: ${err?.message || err}`);
    return false;
  }
}

function normalizeUiLangValue(rawVal) {
  const s = String(rawVal || '').trim().toLowerCase();
  if (s === 'en' || s === 'en-us' || s === 'english' || s === 'off' || s === 'false' || s === '0') {
    return 'en';
  }
  return 'target';
}

function broadcastUiLangToTargets(rawUiLang, excludeTargetId = null) {
  if (!activeConfig.enabled) return;
  const normLang = normalizeUiLangValue(rawUiLang);
  const wantI18n = normLang !== 'en';
  if (activeConfig.modules && typeof activeConfig.modules === 'object') {
    activeConfig.modules.i18n = wantI18n;
    metricsConfigEpoch += 1;
  }
  const expr = `window.__ag_set_host_ui_lang && window.__ag_set_host_ui_lang(${JSON.stringify(normLang)})`;
  const tasks = [];
  for (const [id, entry] of attachedTargets.entries()) {
    if (!entry?.hostConfirmed) continue;
    if (entry.updateNewDocScript) {
      tasks.push(entry.updateNewDocScript().catch(() => {}));
    }
    if (!excludeTargetId || id !== excludeTargetId) {
      if (entry.send) {
        tasks.push(entry.send('Runtime.evaluate', { expression: expr, returnByValue: false }).catch(() => {}));
      }
    }
    if (entry.type !== 'iframe') {
      if (wantI18n && entry.ensurePreloadContextMenuHook) {
        tasks.push(entry.ensurePreloadContextMenuHook().catch(() => {}));
      } else if (!wantI18n && entry.removePreloadContextMenuHook) {
        tasks.push(entry.removePreloadContextMenuHook().catch(() => {}));
      }
      if (entry.syncMetricsForSession) {
        tasks.push(entry.syncMetricsForSession(true).catch(() => {}));
      }
    }
  }
  if (tasks.length > 0) {
    void Promise.allSettled(tasks);
  }
}

function persistUiLangToUserConfig(rawUiLang, skipNewDocSync = false) {
  if (SAFE_MODE) return false;
  const normLang = normalizeUiLangValue(rawUiLang);
  const wantI18n = normLang !== 'en';
  const cfgPath = path.join(USER_DIR, 'config.json');
  const tmpPath = `${cfgPath}.tmp-${process.pid}-ul-${++cfgWriteSeq}`;
  try {
    fs.mkdirSync(USER_DIR, { recursive: true });
    let currentObj = {};
    if (fs.existsSync(cfgPath)) {
      let parsed = null;
      try {
        const rawText = fs.readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, '');
        parsed = JSON.parse(rawText);
      } catch (parseErr) {
        logDaemonEvent(`persistUiLang skipped: user/config.json unreadable (${parseErr?.message || parseErr})`);
        return false;
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return false;
      }
      currentObj = parsed;
    }
    const curModules =
      currentObj.modules && typeof currentObj.modules === 'object' && !Array.isArray(currentObj.modules)
        ? currentObj.modules
        : {};
    if (curModules.i18n === wantI18n && 'i18n' in curModules) {
      return true;
    }
    const nextModules = Object.assign({ i18n: wantI18n }, curModules, { i18n: wantI18n });
    const updatedObj = {};
    let inserted = false;
    for (const [k, v] of Object.entries(currentObj)) {
      if (k === 'modules') {
        updatedObj.modules = nextModules;
        inserted = true;
      } else {
        updatedObj[k] = v;
      }
    }
    if (!inserted) {
      updatedObj.modules = nextModules;
    }
    atomicWriteTextFileSync(tmpPath, cfgPath, `${JSON.stringify(updatedObj, null, 2)}\n`);
    if (rebuildBundleIfNeeded({ fromUiPersist: true }) && !skipNewDocSync) {
      const tasks = [];
      for (const [, entry] of attachedTargets.entries()) {
        if (entry?.hostConfirmed && entry.updateNewDocScript) {
          tasks.push(entry.updateNewDocScript().catch(() => {}));
        }
      }
      if (tasks.length > 0) void Promise.allSettled(tasks);
    }
    return true;
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    logDaemonEvent(`persistUiLang error: ${err?.message || err}`);
    return false;
  }
}

function broadcastI18nPolishToTargets(rawEnabled, excludeTargetId = null) {
  if (!activeConfig.enabled) return;
  const wantEnabled = normalizeI18nPolishValue(rawEnabled);
  activeConfig.i18nPolish = wantEnabled;
  const expr = `window.__ag_set_i18n_polish_fn && window.__ag_set_i18n_polish_fn(${JSON.stringify(wantEnabled)}, false)`;
  const tasks = [];
  for (const [id, entry] of attachedTargets.entries()) {
    if (!entry?.hostConfirmed) continue;
    if (entry.updateNewDocScript) {
      tasks.push(entry.updateNewDocScript().catch(() => {}));
    }
    if (!excludeTargetId || id !== excludeTargetId) {
      if (entry.send) {
        tasks.push(entry.send('Runtime.evaluate', { expression: expr, returnByValue: false }).catch(() => {}));
      }
    }
  }
  if (tasks.length > 0) {
    void Promise.allSettled(tasks);
  }
}

function persistI18nPolishToUserConfig(rawEnabled, skipNewDocSync = false) {
  if (SAFE_MODE) return false;
  const wantEnabled = normalizeI18nPolishValue(rawEnabled);
  const cfgPath = path.join(USER_DIR, 'config.json');
  const tmpPath = `${cfgPath}.tmp-${process.pid}-ip-${++cfgWriteSeq}`;
  try {
    fs.mkdirSync(USER_DIR, { recursive: true });
    let currentObj = {};
    if (fs.existsSync(cfgPath)) {
      let parsed = null;
      try {
        const rawText = fs.readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, '');
        parsed = JSON.parse(rawText);
      } catch (parseErr) {
        logDaemonEvent(`persistI18nPolish skipped: user/config.json unreadable (${parseErr?.message || parseErr})`);
        return false;
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return false;
      }
      currentObj = parsed;
    }
    if (currentObj.i18nPolish === wantEnabled && 'i18nPolish' in currentObj) {
      return true;
    }
    const updatedObj = Object.assign({}, currentObj, { i18nPolish: wantEnabled });
    atomicWriteTextFileSync(tmpPath, cfgPath, `${JSON.stringify(updatedObj, null, 2)}\n`);
    if (rebuildBundleIfNeeded({ fromUiPersist: true }) && !skipNewDocSync) {
      const tasks = [];
      for (const [, entry] of attachedTargets.entries()) {
        if (entry?.hostConfirmed && entry.updateNewDocScript) {
          tasks.push(entry.updateNewDocScript().catch(() => {}));
        }
      }
      if (tasks.length > 0) void Promise.allSettled(tasks);
    }
    return true;
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    logDaemonEvent(`persistI18nPolish error: ${err?.message || err}`);
    return false;
  }
}

function normalizeMetricsOfficialBtnEnabledValue(rawVal) {
  if (typeof rawVal === 'boolean') return rawVal;
  const s = String(rawVal ?? '').trim().toLowerCase();
  if (s === 'false' || s === '0' || s === 'off' || s === 'no') return false;
  return true;
}

function broadcastMetricsOfficialBtnEnabledToTargets(rawEnabled, excludeTargetId = null) {
  if (!activeConfig.enabled) return;
  const wantEnabled = normalizeMetricsOfficialBtnEnabledValue(rawEnabled);
  if (activeConfig.modules && typeof activeConfig.modules === 'object') {
    activeConfig.modules.metricsOfficialBtn = wantEnabled;
  }
  const expr = `window.__ag_set_host_metrics_official_btn_enabled && window.__ag_set_host_metrics_official_btn_enabled(${JSON.stringify(wantEnabled)}, false)`;
  const tasks = [];
  for (const [id, entry] of attachedTargets.entries()) {
    if (!entry?.hostConfirmed) continue;
    if (entry.updateNewDocScript) {
      tasks.push(entry.updateNewDocScript().catch(() => {}));
    }
    if (!excludeTargetId || id !== excludeTargetId) {
      if (entry.send && entry.type !== 'iframe') {
        tasks.push(entry.send('Runtime.evaluate', { expression: expr, returnByValue: false }).catch(() => {}));
      }
    }
  }
  if (tasks.length > 0) {
    void Promise.allSettled(tasks);
  }
}

function persistMetricsOfficialBtnEnabledToUserConfig(rawEnabled, skipNewDocSync = false) {
  if (SAFE_MODE) return false;
  const wantEnabled = normalizeMetricsOfficialBtnEnabledValue(rawEnabled);
  const cfgPath = path.join(USER_DIR, 'config.json');
  const tmpPath = `${cfgPath}.tmp-${process.pid}-mob-${++cfgWriteSeq}`;
  try {
    fs.mkdirSync(USER_DIR, { recursive: true });
    let currentObj = {};
    if (fs.existsSync(cfgPath)) {
      let parsed = null;
      try {
        const rawText = fs.readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, '');
        parsed = JSON.parse(rawText);
      } catch (parseErr) {
        logDaemonEvent(`persistMetricsOfficialBtnEnabled skipped: user/config.json unreadable (${parseErr?.message || parseErr})`);
        return false;
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return false;
      }
      currentObj = parsed;
    }
    const curModules =
      currentObj.modules && typeof currentObj.modules === 'object' && !Array.isArray(currentObj.modules)
        ? currentObj.modules
        : {};
    if (curModules.metricsOfficialBtn === wantEnabled && 'metricsOfficialBtn' in curModules) {
      return true;
    }
    const nextModules = Object.assign({ metricsOfficialBtn: wantEnabled }, curModules, {
      metricsOfficialBtn: wantEnabled
    });
    const updatedObj = {};
    let inserted = false;
    for (const [k, v] of Object.entries(currentObj)) {
      if (k === 'modules') {
        updatedObj.modules = nextModules;
        inserted = true;
      } else {
        updatedObj[k] = v;
      }
    }
    if (!inserted) {
      updatedObj.modules = nextModules;
    }
    atomicWriteTextFileSync(tmpPath, cfgPath, `${JSON.stringify(updatedObj, null, 2)}\n`);
    if (rebuildBundleIfNeeded({ fromUiPersist: true }) && !skipNewDocSync) {
      const tasks = [];
      for (const [, entry] of attachedTargets.entries()) {
        if (entry?.hostConfirmed && entry.updateNewDocScript) {
          tasks.push(entry.updateNewDocScript().catch(() => {}));
        }
      }
      if (tasks.length > 0) void Promise.allSettled(tasks);
    }
    return true;
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    logDaemonEvent(`persistMetricsOfficialBtnEnabled error: ${err?.message || err}`);
    return false;
  }
}

function normalizeQuotaBarEnabledValue(rawVal) {
  if (typeof rawVal === 'boolean') return rawVal;
  const s = String(rawVal ?? '').trim().toLowerCase();
  if (s === 'false' || s === '0' || s === 'off' || s === 'no') return false;
  return true;
}

function broadcastQuotaBarEnabledToTargets(rawEnabled, excludeTargetId = null) {
  if (!activeConfig.enabled) return;
  const wantEnabled = normalizeQuotaBarEnabledValue(rawEnabled);
  if (activeConfig.modules && typeof activeConfig.modules === 'object') {
    activeConfig.modules.quotaBar = wantEnabled;
  }
  syncQuotaSmartRefreshGateState();
  const expr = `window.__ag_set_host_quota_bar_enabled && window.__ag_set_host_quota_bar_enabled(${JSON.stringify(wantEnabled)}, false)`;
  const tasks = [];
  for (const [id, entry] of attachedTargets.entries()) {
    if (!entry?.hostConfirmed) continue;
    if (entry.updateNewDocScript) {
      tasks.push(entry.updateNewDocScript().catch(() => {}));
    }
    if (!excludeTargetId || id !== excludeTargetId) {
      if (entry.send && entry.type !== 'iframe') {
        tasks.push(entry.send('Runtime.evaluate', { expression: expr, returnByValue: false }).catch(() => {}));
      }
    }
  }
  if (tasks.length > 0) {
    void Promise.allSettled(tasks);
  }
}

function persistQuotaBarEnabledToUserConfig(rawEnabled, skipNewDocSync = false) {
  if (SAFE_MODE) return false;
  const wantEnabled = normalizeQuotaBarEnabledValue(rawEnabled);
  const cfgPath = path.join(USER_DIR, 'config.json');
  const tmpPath = `${cfgPath}.tmp-${process.pid}-qb-${++cfgWriteSeq}`;
  try {
    fs.mkdirSync(USER_DIR, { recursive: true });
    let currentObj = {};
    if (fs.existsSync(cfgPath)) {
      let parsed = null;
      try {
        const rawText = fs.readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, '');
        parsed = JSON.parse(rawText);
      } catch (parseErr) {
        logDaemonEvent(`persistQuotaBarEnabled skipped: user/config.json unreadable (${parseErr?.message || parseErr})`);
        return false;
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return false;
      }
      currentObj = parsed;
    }
    const curModules =
      currentObj.modules && typeof currentObj.modules === 'object' && !Array.isArray(currentObj.modules)
        ? currentObj.modules
        : {};
    if (curModules.quotaBar === wantEnabled && 'quotaBar' in curModules) {
      return true;
    }
    const nextModules = Object.assign({ quotaBar: wantEnabled }, curModules, { quotaBar: wantEnabled });
    const updatedObj = {};
    let inserted = false;
    for (const [k, v] of Object.entries(currentObj)) {
      if (k === 'modules') {
        updatedObj.modules = nextModules;
        inserted = true;
      } else {
        updatedObj[k] = v;
      }
    }
    if (!inserted) {
      updatedObj.modules = nextModules;
    }
    atomicWriteTextFileSync(tmpPath, cfgPath, `${JSON.stringify(updatedObj, null, 2)}\n`);
    if (rebuildBundleIfNeeded({ fromUiPersist: true }) && !skipNewDocSync) {
      const tasks = [];
      for (const [, entry] of attachedTargets.entries()) {
        if (entry?.hostConfirmed && entry.updateNewDocScript) {
          tasks.push(entry.updateNewDocScript().catch(() => {}));
        }
      }
      if (tasks.length > 0) void Promise.allSettled(tasks);
    }
    return true;
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    logDaemonEvent(`persistQuotaBarEnabled error: ${err?.message || err}`);
    return false;
  }
}

function normalizeQuotaSmartRefreshValue(rawVal) {
  if (rawVal === null || typeof rawVal === 'object') return false;
  if (rawVal === true || rawVal === 1) return true;
  const s = String(rawVal ?? '').trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'on' || s === 'yes';
}

function broadcastQuotaSmartRefreshToTargets(rawEnabled, excludeTargetId = null) {
  if (!activeConfig.enabled) return;
  const wantEnabled = SAFE_MODE ? false : normalizeQuotaSmartRefreshValue(rawEnabled);
  activeConfig.quotaBarSmartRefresh = wantEnabled;
  syncQuotaSmartRefreshGateState();
  const expr = `window.__ag_set_host_quota_smart_refresh && window.__ag_set_host_quota_smart_refresh(${JSON.stringify(wantEnabled)}, false)`;
  const tasks = [];
  for (const [id, entry] of attachedTargets.entries()) {
    if (!entry?.hostConfirmed) continue;
    if (entry.updateNewDocScript) {
      tasks.push(entry.updateNewDocScript().catch(() => {}));
    }
    if (wantEnabled && entry.type === 'page' && entry.syncMetricsForSession) {
      tasks.push(entry.syncMetricsForSession(true).catch(() => {}));
    }
    if (!excludeTargetId || id !== excludeTargetId) {
      if (entry.send && entry.type !== 'iframe') {
        tasks.push(entry.send('Runtime.evaluate', { expression: expr, returnByValue: false }).catch(() => {}));
      }
    }
  }
  if (tasks.length > 0) {
    void Promise.allSettled(tasks);
  }
}

function persistQuotaSmartRefreshToUserConfig(rawEnabled, skipNewDocSync = false) {
  if (SAFE_MODE) return false;
  const wantEnabled = normalizeQuotaSmartRefreshValue(rawEnabled);
  const cfgPath = path.join(USER_DIR, 'config.json');
  const tmpPath = `${cfgPath}.tmp-${process.pid}-qbsr-${++cfgWriteSeq}`;
  try {
    fs.mkdirSync(USER_DIR, { recursive: true });
    let currentObj = {};
    if (fs.existsSync(cfgPath)) {
      let parsed = null;
      try {
        const rawText = fs.readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, '');
        parsed = JSON.parse(rawText);
      } catch (parseErr) {
        logDaemonEvent(`persistQuotaSmartRefresh skipped: user/config.json unreadable (${parseErr?.message || parseErr})`);
        return false;
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return false;
      }
      currentObj = parsed;
    }
    if (
      normalizeQuotaSmartRefreshValue(currentObj.quotaBarSmartRefresh) === wantEnabled &&
      'quotaBarSmartRefresh' in currentObj
    ) {
      return true;
    }
    const updatedObj = Object.assign({}, currentObj, { quotaBarSmartRefresh: wantEnabled });
    atomicWriteTextFileSync(tmpPath, cfgPath, `${JSON.stringify(updatedObj, null, 2)}\n`);
    if (rebuildBundleIfNeeded({ fromUiPersist: true }) && !skipNewDocSync) {
      const tasks = [];
      for (const [, entry] of attachedTargets.entries()) {
        if (entry?.hostConfirmed && entry.updateNewDocScript) {
          tasks.push(entry.updateNewDocScript().catch(() => {}));
        }
      }
      if (tasks.length > 0) void Promise.allSettled(tasks);
    }
    return true;
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    logDaemonEvent(`persistQuotaSmartRefresh error: ${err?.message || err}`);
    return false;
  }
}

function normalizeTokenIconStyleValue(rawVal) {
  const s = String(rawVal ?? '').trim().toLowerCase();
  if (s === 'color' || s === 'colorful' || s === 'colour' || s === '彩色') {
    return 'color';
  }
  return 'monochrome';
}

function broadcastTokenIconStyleToTargets(rawStyle, excludeTargetId = null) {
  if (!activeConfig.enabled) return;
  const normStyle = normalizeTokenIconStyleValue(rawStyle);
  activeConfig.tokenIconStyle = normStyle;
  const expr = `window.__ag_set_host_token_icon_style && window.__ag_set_host_token_icon_style(${JSON.stringify(normStyle)}, false)`;
  const tasks = [];
  for (const [id, entry] of attachedTargets.entries()) {
    if (!entry?.hostConfirmed) continue;
    if (entry.updateNewDocScript) {
      tasks.push(entry.updateNewDocScript().catch(() => {}));
    }
    if (!excludeTargetId || id !== excludeTargetId) {
      if (entry.send && entry.type !== 'iframe') {
        tasks.push(entry.send('Runtime.evaluate', { expression: expr, returnByValue: false }).catch(() => {}));
      }
    }
  }
  if (tasks.length > 0) {
    void Promise.allSettled(tasks);
  }
}

function persistTokenIconStyleToUserConfig(rawStyle, skipNewDocSync = false) {
  if (SAFE_MODE) return false;
  const normStyle = normalizeTokenIconStyleValue(rawStyle);
  const cfgPath = path.join(USER_DIR, 'config.json');
  const tmpPath = `${cfgPath}.tmp-${process.pid}-ti-${++cfgWriteSeq}`;
  try {
    fs.mkdirSync(USER_DIR, { recursive: true });
    let currentObj = {};
    if (fs.existsSync(cfgPath)) {
      let parsed = null;
      try {
        const rawText = fs.readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, '');
        parsed = JSON.parse(rawText);
      } catch (parseErr) {
        logDaemonEvent(`persistTokenIconStyle skipped: user/config.json unreadable (${parseErr?.message || parseErr})`);
        return false;
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return false;
      }
      currentObj = parsed;
    }
    if (normalizeTokenIconStyleValue(currentObj.tokenIconStyle) === normStyle && 'tokenIconStyle' in currentObj) {
      return true;
    }
    const updatedObj = Object.assign({}, currentObj, { tokenIconStyle: normStyle });
    atomicWriteTextFileSync(tmpPath, cfgPath, `${JSON.stringify(updatedObj, null, 2)}\n`);
    if (rebuildBundleIfNeeded({ fromUiPersist: true }) && !skipNewDocSync) {
      const tasks = [];
      for (const [, entry] of attachedTargets.entries()) {
        if (entry?.hostConfirmed && entry.updateNewDocScript) {
          tasks.push(entry.updateNewDocScript().catch(() => {}));
        }
      }
      if (tasks.length > 0) void Promise.allSettled(tasks);
    }
    return true;
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    logDaemonEvent(`persistTokenIconStyle error: ${err?.message || err}`);
    return false;
  }
}

let cachedOfficialAgyBinary = null;
let inFlightOfficialQuotaPromise = null;
let lastOfficialQuotaResult = null;
let lastOfficialQuotaSuccessMs = 0;
let lastOfficialQuotaFastFailResult = null;
let lastOfficialQuotaFastFailMs = 0;
const OFFICIAL_QUOTA_COOLDOWN_MS = 15000;
const OFFICIAL_QUOTA_FAST_FAIL_COOLDOWN_MS = 4000;
const OFFICIAL_QUOTA_TIMEOUT_MS = 16000;

const QUOTA_RESERVOIR_WEIGHT_THRESHOLD = 60000;
const QUOTA_RESERVOIR_CALLS_THRESHOLD = 8;
const QUOTA_RESERVOIR_IDLE_SETTLE_MS = 8000;
const QUOTA_SMART_AUTO_COOLDOWN_MS = 180000;
const QUOTA_COLD_BOOT_STALE_SEC = 90;
const QUOTA_COLD_BOOT_DELAY_MS = 2500;
const QUOTA_SESSION_EMPTY_RESET_MS = 5000;
const QUOTA_RESET_SETTLE_SEC = 5;
const QUOTA_AUTO_FAIL_BACKOFF_MS = 120000;
const QUOTA_CASCADE_BASELINE_CAP = 128;

const quotaCascadeBaselines = new Map();
const targetQuotaVisibility = new Map();
const targetQuotaDraining = new Map();
const quotaReservoirState = {
  coldBootGateWasOpen: false,
  gateWasOpen: false,
  hadActiveHostSession: false,
  emptyHostTargetsSinceMs: 0,
  accumulatedWeight: 0,
  accumulatedCalls: 0,
  armed: false,
  lastActivityMs: 0,
  knownCachedUpdatedAtSec: 0,
  knownResetSecs: new Set(),
  lastTriggeredResetSec: 0,
  pendingColdBoot: false,
  coldBootEvaluated: false,
  coldBootTimer: null,
  settleTimer: null,
  resetTimer: null,
  lastAutoFailMs: 0,
  autoHardBlockedCode: null,
  autoRefreshInFlight: false
};

function isOfficialAgyExecutable(filePath) {
  try {
    const st = fs.statSync(filePath);
    if (!st.isFile()) return false;
    if (process.platform === 'win32') {
      if (!/\.(exe|cmd|bat)$/i.test(filePath)) return false;
      // Reject `%` / `"` in .cmd/.bat paths so cmd.exe /d /s /c never expands %VAR% or breaks quoting
      if (/\.(cmd|bat)$/i.test(filePath) && /[%"]/.test(filePath)) return false;
      return true;
    }
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function canonicalAgyPathKey(filePath) {
  let resolved = path.resolve(filePath);
  try {
    resolved = fs.realpathSync(resolved);
  } catch {}
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function resolveOfficialAgyCandidates() {
  const home = os.homedir();
  const rawCandidates = [];
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    // Priority 1: standalone official agy CLI (%LOCALAPPDATA%\agy\bin)
    rawCandidates.push(
      path.join(localAppData, 'agy', 'bin', 'agy.exe'),
      path.join(localAppData, 'agy', 'bin', 'agy.cmd')
    );
    // Priority 2: host-installed Antigravity directories (stable before insiders when channel=auto)
    try {
      const tryChs =
        activeConfig?.channel === 'insiders'
          ? ['insiders']
          : activeConfig?.channel === 'stable'
            ? ['stable']
            : ['stable', 'insiders'];
      for (const ch of tryChs) {
        const hostRes = resolveWin32HostExeFast({
          channel: ch,
          targetDir: ROOT_DIR,
          configWin32HostExe: activeConfig?.win32HostExe || null,
          writeCache: false,
          homeDir: home
        });
        if (hostRes?.exePath) {
          const hostDir = path.dirname(hostRes.exePath);
          rawCandidates.push(
            path.join(hostDir, 'bin', 'agy.exe'),
            path.join(hostDir, 'bin', 'agy.cmd'),
            path.join(hostDir, 'resources', 'bin', 'agy.exe'),
            path.join(hostDir, 'resources', 'bin', 'agy.cmd')
          );
        }
      }
    } catch {}
    // Priority 3: standard fallback locations
    rawCandidates.push(
      path.join(localAppData, 'Programs', 'Antigravity', 'bin', 'agy.exe'),
      path.join(localAppData, 'Programs', 'Antigravity', 'resources', 'bin', 'agy.exe'),
      path.join(home, '.local', 'bin', 'agy.exe'),
      path.join(appData, 'npm', 'agy.cmd')
    );
  } else {
    rawCandidates.push(
      path.join(home, '.local', 'bin', 'agy'),
      '/opt/homebrew/bin/agy',
      '/usr/local/bin/agy',
      '/usr/bin/agy',
      path.join(home, '.npm-global', 'bin', 'agy'),
      path.join(home, '.bun', 'bin', 'agy'),
      path.join(home, '.volta', 'bin', 'agy'),
      path.join(home, '.asdf', 'shims', 'agy')
    );
  }
  const pathEnv = String(process.env.PATH || process.env.Path || '');
  const sep = process.platform === 'win32' ? ';' : ':';
  const names = process.platform === 'win32' ? ['agy.exe', 'agy.cmd', 'agy.bat'] : ['agy'];
  for (const dir of pathEnv.split(sep)) {
    const d = dir.trim().replace(/^"+|"+$/g, '');
    if (!d) continue;
    for (const n of names) {
      rawCandidates.push(path.join(d, n));
    }
  }
  const seen = new Set();
  const valid = [];
  for (const cand of rawCandidates) {
    if (!isOfficialAgyExecutable(cand)) continue;
    const key = canonicalAgyPathKey(cand);
    if (seen.has(key)) continue;
    seen.add(key);
    valid.push({ cmd: cand, bare: false, key });
  }
  if (valid.length === 0) {
    return [{ cmd: process.platform === 'win32' ? 'agy.exe' : 'agy', bare: true, key: '__bare__' }];
  }
  return valid;
}

function resolveOfficialAgyBinary() {
  if (cachedOfficialAgyBinary && !cachedOfficialAgyBinary.bare && isOfficialAgyExecutable(cachedOfficialAgyBinary.cmd)) {
    return cachedOfficialAgyBinary;
  }
  return resolveOfficialAgyCandidates()[0];
}

function parseOfficialAgyResetEpochSec(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const ms = Date.parse(s);
  if (!Number.isFinite(ms)) return null;
  const sec = Math.floor(ms / 1000);
  if (sec <= 86400) return null;
  return sec;
}

function normalizeOfficialAgyUsagePayload(parsed) {
  if (!parsed || typeof parsed !== 'object') {
    throw Object.assign(new Error('Invalid JSON output from agy usage'), { code: 'cli_parse_error' });
  }
  if (parsed.status && String(parsed.status).toUpperCase() !== 'SUCCESS') {
    throw Object.assign(new Error(String(parsed.error || parsed.response || `agy usage status ${parsed.status}`)), {
      code: 'cli_status_error'
    });
  }
  const data = parsed?.command?.data || parsed?.data || parsed;
  const rawGroups = Array.isArray(data?.groups) ? data.groups : [];
  const groups = rawGroups.map((g) => ({
    displayName: String(g?.name || g?.displayName || 'Quota').trim() || 'Quota',
    buckets: Array.isArray(g?.buckets)
      ? g.buckets.map((b) => {
          const remRaw =
            b?.remaining_fraction !== undefined
              ? b.remaining_fraction
              : b?.remainingFraction !== undefined
                ? b.remainingFraction
                : null;
          const remNum = typeof remRaw === 'number' ? remRaw : Number(remRaw);
          return {
            bucketId: String(b?.id || b?.bucketId || ''),
            displayName: String(b?.name || b?.displayName || ''),
            window: String(b?.window || ''),
            remainingFraction: Number.isFinite(remNum) ? Math.max(0, Math.min(1, remNum)) : null,
            resetSec: parseOfficialAgyResetEpochSec(b?.reset_time || b?.resetTime)
          };
        })
      : []
  }));
  return {
    ok: true,
    source: 'agy-cli',
    updatedAtSec: Math.floor(Date.now() / 1000),
    groups
  };
}

function parseOfficialAgyUsagePayload(stdoutText) {
  const trimmed = String(stdoutText || '').trim();
  if (!trimmed) {
    throw Object.assign(new Error('Empty response from agy usage'), { code: 'cli_empty' });
  }
  let parsed = null;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    const lastBrace = trimmed.lastIndexOf('}');
    if (lastBrace >= 0) {
      for (let idx = trimmed.indexOf('{'); idx >= 0 && idx < lastBrace; idx = trimmed.indexOf('{', idx + 1)) {
        try {
          parsed = JSON.parse(trimmed.slice(idx, lastBrace + 1));
          break;
        } catch {}
      }
    }
  }
  return normalizeOfficialAgyUsagePayload(parsed);
}

function classifyOfficialAgyExecError(err, stdout, stderr, timedOut = false) {
  const stderrStr = String(stderr || '').trim();
  const stdoutStr = String(stdout || '').trim();
  let stdoutIsJson = false;
  if (stdoutStr.startsWith('{') && stdoutStr.endsWith('}')) {
    try {
      const p = JSON.parse(stdoutStr);
      if (p && typeof p === 'object') stdoutIsJson = true;
    } catch {}
  }
  // Avoid scanning valid JSON stdout so message payloads never misclassify as CLI usage/outdated errors
  const outLower = (stdoutIsJson ? stderrStr : `${stderrStr} ${stdoutStr}`).toLowerCase();
  const combinedLower = `${String(err?.message || '')} ${outLower}`.toLowerCase();
  if (err?.code === 'ENOENT') {
    return { errorCode: 'cli_not_found', error: String(stderrStr || err.message || 'cli_not_found').trim().slice(0, 240) };
  }
  if (timedOut || err?.killed || err?.signal === 'SIGTERM' || combinedLower.includes('timed out')) {
    return { errorCode: 'cli_timeout', error: String(stderrStr || err.message || 'cli_timeout').trim().slice(0, 240) };
  }
  const isOutdated =
    outLower.includes('unexpected argument') ||
    outLower.includes('unknown command') ||
    outLower.includes('unknown subcommand') ||
    outLower.includes('unrecognized subcommand') ||
    outLower.includes('unrecognized option') ||
    outLower.includes('unknown flag') ||
    outLower.includes('flag provided but not defined');
  if (isOutdated) {
    return { errorCode: 'cli_outdated', error: String(stderrStr || err.message || 'cli_outdated').trim().slice(0, 240) };
  }
  if (/not logged in|please (?:log ?in|sign in)|unauthenticated|not signed in|authentication required/i.test(outLower)) {
    return { errorCode: 'cli_not_logged_in', error: String(stderrStr || err.message || 'cli_not_logged_in').trim().slice(0, 240) };
  }
  return { errorCode: 'cli_error', error: String(stderrStr || err?.message || 'cli_error').trim().slice(0, 240) };
}

function tryParseEarlyOfficialAgyUsagePayload(stdoutText) {
  const trimmed = String(stdoutText || '').trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
  let parsed = null;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  if (String(parsed.status || '').toUpperCase() !== 'SUCCESS') return null;
  try {
    const result = normalizeOfficialAgyUsagePayload(parsed);
    return result.groups.length > 0 ? result : null;
  } catch {
    return null;
  }
}

const OFFICIAL_QUOTA_DRAIN_GRACE_MS = 6500;
const OFFICIAL_QUOTA_SIGKILL_ESCALATE_MS = 1500;
const OFFICIAL_QUOTA_EXIT_PIPE_FLUSH_MS = 250;
let drainingOfficialAgyState = null;

async function waitForDrainingOfficialAgyChild() {
  const current = drainingOfficialAgyState;
  if (!current || !current.promise) return;
  let capTimer = null;
  try {
    await Promise.race([
      current.promise,
      new Promise((r) => {
        capTimer = setTimeout(() => {
          capTimer = null;
          try {
            current.kill?.();
          } catch {}
          if (drainingOfficialAgyState === current) {
            drainingOfficialAgyState = null;
          }
          r();
        }, OFFICIAL_QUOTA_DRAIN_GRACE_MS + OFFICIAL_QUOTA_SIGKILL_ESCALATE_MS + 500);
      })
    ]);
  } catch {} finally {
    if (capTimer) clearTimeout(capTimer);
  }
}

function createSafeUtf8ChunkDecoder() {
  if (typeof StringDecoder === 'function') {
    const dec = new StringDecoder('utf8');
    return {
      write: (buf) => dec.write(buf),
      end: () => dec.end()
    };
  }
  return {
    write: (buf) => buf.toString('utf8'),
    end: () => ''
  };
}

async function execOfficialAgyBinaryOnce(bin) {
  await waitForDrainingOfficialAgyChild();
  return new Promise((resolve) => {
    const isWinCmd = process.platform === 'win32' && /\.(cmd|bat)$/i.test(bin.cmd);
    const exe = isWinCmd ? process.env.ComSpec || 'cmd.exe' : bin.cmd;
    // With cmd /d /s /c + windowsVerbatimArguments, outer quotes are stripped leaving `"<path>" usage --json` intact even with spaces or CJK chars
    const args = isWinCmd ? ['/d', '/s', '/c', `""${bin.cmd}" usage --json"`] : ['usage', '--json'];
    const env = { ...process.env, NO_COLOR: '1', AGY_CLI_DISABLE_AUTO_UPDATE: 'true' };
    if (process.platform === 'darwin' || process.platform === 'linux') {
      const home = os.homedir();
      const extraPaths = [
        path.join(home, '.local', 'bin'),
        '/opt/homebrew/bin',
        '/usr/local/bin',
        path.join(home, '.npm-global', 'bin'),
        path.join(home, '.bun', 'bin')
      ];
      const existing = String(env.PATH || '');
      const existingSet = new Set(existing.split(':').filter(Boolean));
      const missing = extraPaths.filter((p) => !existingSet.has(p));
      if (missing.length > 0) {
        env.PATH = [...missing, existing].filter(Boolean).join(':');
      }
    }
    const maxBuffer = 2 * 1024 * 1024;
    const stdoutDecoder = createSafeUtf8ChunkDecoder();
    const stderrDecoder = createSafeUtf8ChunkDecoder();
    let settled = false;
    let finalized = false;
    let timedOut = false;
    let maxBufferExceeded = false;
    let stdout = '';
    let stderr = '';
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let drainGraceTimer = null;
    let sigkillTimer = null;
    let exitPipeTimer = null;
    let resolveDrain = null;
    const drainPromise = new Promise((r) => {
      resolveDrain = r;
    });

    const child = spawn(exe, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      env,
      ...(isWinCmd ? { windowsVerbatimArguments: true } : {})
    });

    const destroyChildPipes = () => {
      try {
        child.stdout?.destroy();
      } catch {}
      try {
        child.stderr?.destroy();
      } catch {}
    };

    const killChildTree = () => {
      destroyChildPipes();
      if (process.platform === 'win32' && child?.pid) {
        try {
          const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
            windowsHide: true,
            stdio: 'ignore'
          });
          killer.unref();
        } catch {}
      }
      try {
        child.kill('SIGTERM');
      } catch {}
      if (!finalized && !sigkillTimer) {
        sigkillTimer = setTimeout(() => {
          sigkillTimer = null;
          destroyChildPipes();
          try {
            child.kill('SIGKILL');
          } catch {}
          finalizeDrain();
          if (!settled) {
            const err = Object.assign(new Error('agy usage terminated by SIGKILL'), {
              code: null,
              signal: 'SIGKILL',
              killed: true
            });
            const classified = classifyOfficialAgyExecError(err, stdout, stderr, timedOut);
            settle({
              ok: false,
              errorCode: classified.errorCode,
              error: classified.error,
              binaryPath: bin.cmd
            });
          }
        }, OFFICIAL_QUOTA_SIGKILL_ESCALATE_MS);
        if (typeof sigkillTimer.unref === 'function') sigkillTimer.unref();
      }
    };

    const finalizeDrain = () => {
      if (finalized) return;
      finalized = true;
      if (drainGraceTimer) {
        clearTimeout(drainGraceTimer);
        drainGraceTimer = null;
      }
      if (sigkillTimer) {
        clearTimeout(sigkillTimer);
        sigkillTimer = null;
      }
      if (exitPipeTimer) {
        clearTimeout(exitPipeTimer);
        exitPipeTimer = null;
      }
      if (drainingOfficialAgyState && drainingOfficialAgyState.promise === drainPromise) {
        drainingOfficialAgyState = null;
      }
      if (resolveDrain) {
        const r = resolveDrain;
        resolveDrain = null;
        r();
      }
    };

    const finishFromExitOrClose = (code, signal) => {
      clearTimeout(killTimer);
      finalizeDrain();
      if (settled) return;
      stdout += stdoutDecoder.end();
      stderr += stderrDecoder.end();
      if (timedOut || maxBufferExceeded || code !== 0 || signal) {
        const msg = maxBufferExceeded
          ? 'agy usage stdout exceeded maxBuffer'
          : signal
            ? `agy usage terminated by ${signal}`
            : `agy usage exited with code ${code}`;
        const err = Object.assign(new Error(msg), {
          code,
          signal,
          killed: Boolean(timedOut || signal)
        });
        const classified = classifyOfficialAgyExecError(err, stdout, stderr, timedOut);
        settle({
          ok: false,
          errorCode: classified.errorCode,
          error: classified.error,
          binaryPath: bin.cmd
        });
        return;
      }
      try {
        const parsed = parseOfficialAgyUsagePayload(stdout);
        settle(Object.assign(parsed, { binaryPath: bin.cmd }));
      } catch (parseErr) {
        settle({
          ok: false,
          errorCode: parseErr?.code || 'cli_parse_error',
          error: String(parseErr?.message || parseErr).slice(0, 240),
          binaryPath: bin.cmd
        });
      }
    };

    const settle = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const onStdoutData = (chunk) => {
      if (settled) return;
      stdoutBytes += chunk.length;
      if (stdoutBytes > maxBuffer) {
        maxBufferExceeded = true;
        killChildTree();
        return;
      }
      stdout += stdoutDecoder.write(chunk);
      const early = tryParseEarlyOfficialAgyUsagePayload(stdout);
      if (early) {
        clearTimeout(killTimer);
        child.stdout?.off('data', onStdoutData);
        child.stderr?.off('data', onStderrData);
        stdout = '';
        stderr = '';
        if (!finalized) {
          drainingOfficialAgyState = { promise: drainPromise, kill: killChildTree };
          drainGraceTimer = setTimeout(() => {
            drainGraceTimer = null;
            killChildTree();
          }, OFFICIAL_QUOTA_DRAIN_GRACE_MS);
          if (typeof drainGraceTimer.unref === 'function') drainGraceTimer.unref();
        }
        child.stdout?.resume();
        child.stderr?.resume();
        if (typeof child.stdout?.unref === 'function') child.stdout.unref();
        if (typeof child.stderr?.unref === 'function') child.stderr.unref();
        if (typeof child.unref === 'function') child.unref();
        settle(Object.assign(early, { binaryPath: bin.cmd }));
      }
    };

    const onStderrData = (chunk) => {
      if (settled) return;
      if (stderrBytes >= maxBuffer) return;
      const remaining = maxBuffer - stderrBytes;
      const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
      stderrBytes += slice.length;
      stderr += stderrDecoder.write(slice);
    };

    child.stdout?.on('data', onStdoutData);
    child.stderr?.on('data', onStderrData);

    const killTimer = setTimeout(() => {
      timedOut = true;
      killChildTree();
    }, OFFICIAL_QUOTA_TIMEOUT_MS);
    if (typeof killTimer.unref === 'function') killTimer.unref();

    child.on('error', (err) => {
      clearTimeout(killTimer);
      destroyChildPipes();
      finalizeDrain();
      if (settled) return;
      stdout += stdoutDecoder.end();
      stderr += stderrDecoder.end();
      const classified = classifyOfficialAgyExecError(err, stdout, stderr, timedOut);
      settle({
        ok: false,
        errorCode: classified.errorCode,
        error: classified.error,
        binaryPath: bin.cmd
      });
    });

    child.on('exit', (code, signal) => {
      clearTimeout(killTimer);
      if (settled) {
        destroyChildPipes();
        finalizeDrain();
        return;
      }
      if (!exitPipeTimer) {
        exitPipeTimer = setTimeout(() => {
          exitPipeTimer = null;
          destroyChildPipes();
          finishFromExitOrClose(code, signal);
        }, OFFICIAL_QUOTA_EXIT_PIPE_FLUSH_MS);
        if (typeof exitPipeTimer.unref === 'function') exitPipeTimer.unref();
      }
    });

    child.on('close', (code, signal) => {
      destroyChildPipes();
      finishFromExitOrClose(code, signal);
    });
  });
}

async function execOfficialAgyUsageOnce() {
  const hasValidCache =
    cachedOfficialAgyBinary && !cachedOfficialAgyBinary.bare && isOfficialAgyExecutable(cachedOfficialAgyBinary.cmd);
  let snapshot = null;
  const firstBin = hasValidCache ? cachedOfficialAgyBinary : (snapshot = resolveOfficialAgyCandidates())[0];
  const firstRes = await execOfficialAgyBinaryOnce(firstBin);
  if (firstRes.ok) {
    if (!firstBin.bare) cachedOfficialAgyBinary = firstBin;
    return firstRes;
  }
  if (firstRes.errorCode === 'cli_not_found' && cachedOfficialAgyBinary?.cmd === firstBin.cmd) {
    cachedOfficialAgyBinary = null;
  }
  // If an outdated binary was hit (not timeout, not bare), fall through once to the next distinct candidate
  if (firstRes.errorCode === 'cli_outdated' && !firstBin.bare) {
    const allCands = snapshot || resolveOfficialAgyCandidates();
    const firstKey = firstBin.key || canonicalAgyPathKey(firstBin.cmd);
    const nextBin = allCands.find((c) => !c.bare && c.key !== firstKey);
    if (nextBin) {
      const secondRes = await execOfficialAgyBinaryOnce(nextBin);
      if (secondRes.ok) {
        cachedOfficialAgyBinary = nextBin;
        return secondRes;
      }
      if (secondRes.errorCode === 'cli_outdated') {
        if (cachedOfficialAgyBinary?.cmd === firstBin.cmd) cachedOfficialAgyBinary = null;
        return {
          ok: false,
          errorCode: 'cli_outdated',
          error: `${secondRes.error} [tried: ${firstBin.cmd}, ${nextBin.cmd}]`.slice(0, 240)
        };
      }
      // Second candidate is newer (failed for another reason such as not_logged_in/timeout), so its error is more actionable
      return secondRes;
    }
    if (cachedOfficialAgyBinary?.cmd === firstBin.cmd) cachedOfficialAgyBinary = null;
  }
  return firstRes;
}

async function queryOfficialQuotaViaAgyCli() {
  const now = Date.now();
  if (lastOfficialQuotaResult && lastOfficialQuotaSuccessMs > 0 && now - lastOfficialQuotaSuccessMs < OFFICIAL_QUOTA_COOLDOWN_MS) {
    return Object.assign({}, lastOfficialQuotaResult, { throttled: true });
  }
  if (
    lastOfficialQuotaFastFailResult &&
    lastOfficialQuotaFastFailMs > 0 &&
    now - lastOfficialQuotaFastFailMs < OFFICIAL_QUOTA_FAST_FAIL_COOLDOWN_MS
  ) {
    return Object.assign({}, lastOfficialQuotaFastFailResult, { throttled: true });
  }
  if (inFlightOfficialQuotaPromise) {
    return inFlightOfficialQuotaPromise;
  }
  inFlightOfficialQuotaPromise = (async () => {
    try {
      const res = await execOfficialAgyUsageOnce();
      if (res && res.ok && Array.isArray(res.groups) && res.groups.length > 0) {
        const nowDoneMs = Date.now();
        lastOfficialQuotaResult = res;
        lastOfficialQuotaSuccessMs = nowDoneMs;
        lastOfficialQuotaFastFailResult = null;
        lastOfficialQuotaFastFailMs = 0;
        onOfficialQuotaRefreshSucceeded(res, nowDoneMs);
      } else if (res && (res.errorCode === 'cli_outdated' || res.errorCode === 'cli_not_found')) {
        lastOfficialQuotaFastFailResult = res;
        lastOfficialQuotaFastFailMs = Date.now();
      }
      return res;
    } finally {
      inFlightOfficialQuotaPromise = null;
    }
  })();
  return inFlightOfficialQuotaPromise;
}

function isQuotaColdBootGateOpen() {
  if (RUN_ONCE || SAFE_MODE) return false;
  if (!activeConfig || !activeConfig.enabled) return false;
  return activeConfig.modules?.quotaBar === true;
}

function isQuotaSmartRefreshGateOpen() {
  if (!isQuotaColdBootGateOpen()) return false;
  return activeConfig.quotaBarSmartRefresh === true;
}

function clearQuotaColdBootTimer() {
  if (quotaReservoirState.coldBootTimer) {
    clearTimeout(quotaReservoirState.coldBootTimer);
    quotaReservoirState.coldBootTimer = null;
  }
}

function clearQuotaSmartOnlyTimers() {
  if (quotaReservoirState.settleTimer) {
    clearTimeout(quotaReservoirState.settleTimer);
    quotaReservoirState.settleTimer = null;
  }
  if (quotaReservoirState.resetTimer) {
    clearTimeout(quotaReservoirState.resetTimer);
    quotaReservoirState.resetTimer = null;
  }
}

function clearQuotaSmartRefreshTimers() {
  clearQuotaColdBootTimer();
  clearQuotaSmartOnlyTimers();
}

function resetQuotaColdBootSessionState({ clearAutoBlock = false } = {}) {
  clearQuotaColdBootTimer();
  quotaReservoirState.pendingColdBoot = false;
  quotaReservoirState.coldBootEvaluated = false;
  quotaReservoirState.hadActiveHostSession = false;
  quotaReservoirState.emptyHostTargetsSinceMs = 0;
  if (clearAutoBlock) {
    quotaReservoirState.lastAutoFailMs = 0;
    quotaReservoirState.autoHardBlockedCode = null;
  }
}

function clearQuotaSmartOnlyRuntimeState({ resetBaselines = false } = {}) {
  clearQuotaSmartOnlyTimers();
  quotaReservoirState.accumulatedWeight = 0;
  quotaReservoirState.accumulatedCalls = 0;
  quotaReservoirState.armed = false;
  if (resetBaselines) {
    quotaCascadeBaselines.clear();
  }
}

function clearQuotaReservoirRuntimeState({ resetBaselines = false } = {}) {
  resetQuotaColdBootSessionState({ clearAutoBlock: true });
  clearQuotaSmartOnlyRuntimeState({ resetBaselines });
}

function pruneStaleQuotaTargetMaps() {
  for (const id of targetQuotaVisibility.keys()) {
    if (!attachedTargets.has(id)) targetQuotaVisibility.delete(id);
  }
  for (const id of targetQuotaDraining.keys()) {
    if (!attachedTargets.has(id)) targetQuotaDraining.delete(id);
  }
}

function hasAnyAttachedHostPageTarget() {
  for (const [, entry] of attachedTargets.entries()) {
    if (!entry?.hostConfirmed || entry.type !== 'page') continue;
    if (entry.ws && entry.ws.readyState !== WebSocket.OPEN) continue;
    return true;
  }
  return false;
}

function observeQuotaClientSessionLifecycle(
  { reachableChannelCount = 0, attachingCount = 0, liveBrowserWatcherCount = 0, eventDiscoveryEnabled = true } = {},
  nowMs = Date.now()
) {
  pruneStaleQuotaTargetMaps();
  if (hasAnyAttachedHostPageTarget()) {
    quotaReservoirState.hadActiveHostSession = true;
    quotaReservoirState.emptyHostTargetsSinceMs = 0;
    return false;
  }
  if (attachingCount > 0) {
    return false;
  }
  const hasSessionMarker =
    quotaReservoirState.hadActiveHostSession ||
    quotaReservoirState.coldBootEvaluated ||
    quotaReservoirState.pendingColdBoot ||
    Boolean(quotaReservoirState.coldBootTimer);
  if (!hasSessionMarker) {
    quotaReservoirState.emptyHostTargetsSinceMs = 0;
    return false;
  }
  if (eventDiscoveryEnabled && liveBrowserWatcherCount <= 0 && reachableChannelCount <= 0) {
    resetQuotaColdBootSessionState({ clearAutoBlock: true });
    clearQuotaSmartOnlyRuntimeState({ resetBaselines: false });
    return true;
  }
  if (quotaReservoirState.emptyHostTargetsSinceMs <= 0) {
    quotaReservoirState.emptyHostTargetsSinceMs = nowMs;
    return false;
  }
  if (nowMs - quotaReservoirState.emptyHostTargetsSinceMs >= QUOTA_SESSION_EMPTY_RESET_MS) {
    resetQuotaColdBootSessionState({ clearAutoBlock: true });
    if (reachableChannelCount <= 0 && liveBrowserWatcherCount <= 0) {
      clearQuotaSmartOnlyRuntimeState({ resetBaselines: false });
    }
    return true;
  }
  return false;
}

function hasAnyVisibleQuotaTarget() {
  pruneStaleQuotaTargetMaps();
  for (const [id, entry] of attachedTargets.entries()) {
    if (!entry?.hostConfirmed || entry.type !== 'page') continue;
    if (entry.ws && entry.ws.readyState !== WebSocket.OPEN) continue;
    const vis = targetQuotaVisibility.get(id);
    if (vis && vis.visible === true) return true;
  }
  return false;
}

function hasAnyQuotaTargetDraining() {
  pruneStaleQuotaTargetMaps();
  for (const [id, isDraining] of targetQuotaDraining.entries()) {
    if (!isDraining) continue;
    const entry = attachedTargets.get(id);
    if (entry?.hostConfirmed && entry.type === 'page') return true;
  }
  return false;
}

function setQuotaTargetDrainingState(targetId, isDraining) {
  const prev = Boolean(targetQuotaDraining.get(targetId));
  const next = Boolean(isDraining);
  if (next) {
    targetQuotaDraining.set(targetId, true);
  } else {
    targetQuotaDraining.delete(targetId);
  }
  if (prev && !next && quotaReservoirState.armed && isQuotaSmartRefreshGateOpen()) {
    scheduleQuotaReservoirSettleCheck();
  }
}

function getEffectiveLastQuotaUpdatedAtSec(nowMs = Date.now()) {
  const nowSec = Math.floor(nowMs / 1000);
  const daemonSec = Number(lastOfficialQuotaResult?.updatedAtSec) || 0;
  const knownSec = Number(quotaReservoirState.knownCachedUpdatedAtSec) || 0;
  const best = Math.max(daemonSec, knownSec);
  return best > 0 ? Math.min(best, nowSec) : 0;
}

function getEffectiveLastQuotaSuccessMs(nowMs = Date.now()) {
  const secMs = getEffectiveLastQuotaUpdatedAtSec(nowMs) * 1000;
  const best = Math.max(lastOfficialQuotaSuccessMs, secMs);
  return best > 0 ? Math.min(best, nowMs) : 0;
}

function trimKnownQuotaResetSecs() {
  if (quotaReservoirState.knownResetSecs.size > 32) {
    const sorted = Array.from(quotaReservoirState.knownResetSecs).sort((a, b) => a - b);
    quotaReservoirState.knownResetSecs.clear();
    for (const s of sorted.slice(-16)) quotaReservoirState.knownResetSecs.add(s);
  }
}

function ingestKnownQuotaResetSecsFromGroups(groups) {
  if (!Array.isArray(groups)) return;
  for (const g of groups) {
    const buckets = Array.isArray(g?.buckets) ? g.buckets : [];
    for (const b of buckets) {
      const sec = Number(b?.resetSec);
      if (Number.isFinite(sec) && sec > 86400 && sec < 4102444800) {
        quotaReservoirState.knownResetSecs.add(Math.floor(sec));
      }
    }
  }
  trimKnownQuotaResetSecs();
}

function findDueQuotaResetCrossoverSec(nowMs = Date.now()) {
  if (quotaReservoirState.knownResetSecs.size === 0) return 0;
  const nowSec = Math.floor(nowMs / 1000);
  const lastUpdatedSec = getEffectiveLastQuotaUpdatedAtSec(nowMs);
  let dueSec = 0;
  for (const resetSec of quotaReservoirState.knownResetSecs) {
    if (nowSec >= resetSec + QUOTA_RESET_SETTLE_SEC) {
      if (lastUpdatedSec < resetSec && quotaReservoirState.lastTriggeredResetSec < resetSec) {
        if (resetSec > dueSec) dueSec = resetSec;
      }
    }
  }
  return dueSec;
}

function scheduleNextQuotaResetCrossoverTimer(nowMs = Date.now()) {
  if (quotaReservoirState.resetTimer) {
    clearTimeout(quotaReservoirState.resetTimer);
    quotaReservoirState.resetTimer = null;
  }
  if (!isQuotaSmartRefreshGateOpen() || quotaReservoirState.knownResetSecs.size === 0) return;
  quotaReservoirState.coldBootGateWasOpen = true;
  quotaReservoirState.gateWasOpen = true;
  const nowSec = Math.floor(nowMs / 1000);
  const lastUpdatedSec = getEffectiveLastQuotaUpdatedAtSec(nowMs);
  let nextTargetSec = 0;
  for (const resetSec of quotaReservoirState.knownResetSecs) {
    if (resetSec <= lastUpdatedSec || resetSec <= quotaReservoirState.lastTriggeredResetSec) continue;
    const fireSec = resetSec + QUOTA_RESET_SETTLE_SEC;
    if (fireSec <= nowSec) {
      nextTargetSec = fireSec;
      break;
    }
    if (nextTargetSec === 0 || fireSec < nextTargetSec) {
      nextTargetSec = fireSec;
    }
  }
  if (nextTargetSec <= 0) return;
  const remFailMs =
    quotaReservoirState.lastAutoFailMs > 0
      ? Math.max(0, QUOTA_AUTO_FAIL_BACKOFF_MS - (nowMs - quotaReservoirState.lastAutoFailMs))
      : 0;
  const delayMs = Math.max(100, remFailMs, Math.min(2147483647, nextTargetSec * 1000 - nowMs + 50));
  quotaReservoirState.resetTimer = setTimeout(() => {
    quotaReservoirState.resetTimer = null;
    void evaluateQuotaSmartRefresh('reset_crossover');
  }, delayMs);
  if (typeof quotaReservoirState.resetTimer.unref === 'function') {
    quotaReservoirState.resetTimer.unref();
  }
}

function onOfficialQuotaRefreshSucceeded(res, nowMs = Date.now()) {
  if (quotaReservoirState.coldBootTimer) {
    clearTimeout(quotaReservoirState.coldBootTimer);
    quotaReservoirState.coldBootTimer = null;
  }
  if (quotaReservoirState.settleTimer) {
    clearTimeout(quotaReservoirState.settleTimer);
    quotaReservoirState.settleTimer = null;
  }
  quotaReservoirState.accumulatedWeight = 0;
  quotaReservoirState.accumulatedCalls = 0;
  quotaReservoirState.armed = false;
  quotaReservoirState.pendingColdBoot = false;
  quotaReservoirState.coldBootEvaluated = true;
  quotaReservoirState.lastAutoFailMs = 0;
  quotaReservoirState.autoHardBlockedCode = null;
  const updatedSec = Number(res?.updatedAtSec) || Math.floor(nowMs / 1000);
  if (updatedSec > quotaReservoirState.knownCachedUpdatedAtSec) {
    quotaReservoirState.knownCachedUpdatedAtSec = updatedSec;
  }
  quotaReservoirState.knownResetSecs.clear();
  ingestKnownQuotaResetSecsFromGroups(res?.groups);
  scheduleNextQuotaResetCrossoverTimer(nowMs);
}

function broadcastOfficialQuotaResultToAllPages(payload) {
  const expr = `window.__ag_on_official_quota_result && window.__ag_on_official_quota_result(${JSON.stringify(payload)})`;
  for (const [, entry] of attachedTargets.entries()) {
    if (entry?.hostConfirmed && entry.send && entry.type !== 'iframe') {
      entry.send('Runtime.evaluate', { expression: expr, returnByValue: false }).catch(() => {});
    }
  }
}

function computeQuotaEquivalentWeightDelta(dOut, dIn, dCache) {
  const tenths = Math.max(0, dOut) * 50 + Math.max(0, dIn) * 10 + Math.max(0, dCache) * 1;
  return Math.round(tenths) / 10;
}

function recordQuotaReservoirObservation(cascadeId, totals, { nowMs = Date.now(), isIncomplete = false } = {}) {
  if (!cascadeId || !totals || typeof totals !== 'object') return { initialized: false, deltaWeight: 0, deltaCalls: 0 };
  const calls = Math.max(0, Math.floor(Number(totals.calls) || 0));
  const inTok = Math.max(0, Math.floor(Number(totals.inTok) || 0));
  const cacheTok = Math.max(0, Math.floor(Number(totals.cacheTok) || 0));
  const billedOut = Math.max(0, Math.floor(Number(totals.billedOut) || 0));

  const existing = quotaCascadeBaselines.get(cascadeId);
  if (!existing) {
    if (quotaCascadeBaselines.size >= QUOTA_CASCADE_BASELINE_CAP) {
      const oldestKey = quotaCascadeBaselines.keys().next().value;
      if (oldestKey !== undefined) quotaCascadeBaselines.delete(oldestKey);
    }
    quotaCascadeBaselines.set(cascadeId, {
      calls,
      inTok,
      cacheTok,
      billedOut,
      provisional: Boolean(isIncomplete)
    });
    return { initialized: true, deltaWeight: 0, deltaCalls: 0 };
  }

  // Promote MRU order and compute monotonic high-water positive delta only
  quotaCascadeBaselines.delete(cascadeId);
  const wasProvisional = Boolean(existing.provisional);
  const dCalls = Math.max(0, calls - existing.calls);
  const dIn = Math.max(0, inTok - existing.inTok);
  const dCache = Math.max(0, cacheTok - existing.cacheTok);
  const dOut = Math.max(0, billedOut - existing.billedOut);
  const updatedBase = {
    calls: Math.max(existing.calls, calls),
    inTok: Math.max(existing.inTok, inTok),
    cacheTok: Math.max(existing.cacheTok, cacheTok),
    billedOut: Math.max(existing.billedOut, billedOut),
    provisional: Boolean(isIncomplete)
  };
  quotaCascadeBaselines.set(cascadeId, updatedBase);

  // While subagent lineage index is draining or sealing its first complete backfill frame, advance baseline without charging reservoir
  if (isIncomplete || wasProvisional) {
    return { initialized: false, deltaWeight: 0, deltaCalls: 0 };
  }

  const deltaWeight = computeQuotaEquivalentWeightDelta(dOut, dIn, dCache);
  if (dCalls <= 0 && deltaWeight <= 0) {
    return { initialized: false, deltaWeight: 0, deltaCalls: 0 };
  }

  quotaReservoirState.lastActivityMs = nowMs;
  if (!isQuotaSmartRefreshGateOpen()) {
    return { initialized: false, deltaWeight: 0, deltaCalls: 0 };
  }
  quotaReservoirState.coldBootGateWasOpen = true;
  quotaReservoirState.gateWasOpen = true;

  quotaReservoirState.accumulatedCalls += dCalls;
  quotaReservoirState.accumulatedWeight = Math.round((quotaReservoirState.accumulatedWeight + deltaWeight) * 10) / 10;
  if (
    quotaReservoirState.accumulatedWeight >= QUOTA_RESERVOIR_WEIGHT_THRESHOLD ||
    quotaReservoirState.accumulatedCalls >= QUOTA_RESERVOIR_CALLS_THRESHOLD
  ) {
    quotaReservoirState.armed = true;
  }
  if (quotaReservoirState.armed) {
    scheduleQuotaReservoirSettleCheck(nowMs);
  }
  return { initialized: false, deltaWeight, deltaCalls: dCalls };
}

function scheduleQuotaReservoirSettleCheck(nowMs = Date.now()) {
  if (quotaReservoirState.settleTimer) {
    clearTimeout(quotaReservoirState.settleTimer);
    quotaReservoirState.settleTimer = null;
  }
  if (!isQuotaSmartRefreshGateOpen() || !quotaReservoirState.armed) return;
  if (quotaReservoirState.autoHardBlockedCode) return;

  const sinceActivity = quotaReservoirState.lastActivityMs > 0 ? nowMs - quotaReservoirState.lastActivityMs : QUOTA_RESERVOIR_IDLE_SETTLE_MS;
  const remSettleMs = Math.max(0, QUOTA_RESERVOIR_IDLE_SETTLE_MS - sinceActivity);
  const lastSuccMs = getEffectiveLastQuotaSuccessMs(nowMs);
  const remCooldownMs = lastSuccMs > 0 ? Math.max(0, QUOTA_SMART_AUTO_COOLDOWN_MS - (nowMs - lastSuccMs)) : 0;
  const remFailMs =
    quotaReservoirState.lastAutoFailMs > 0
      ? Math.max(0, QUOTA_AUTO_FAIL_BACKOFF_MS - (nowMs - quotaReservoirState.lastAutoFailMs))
      : 0;
  const drainHoldMs = hasAnyQuotaTargetDraining() ? 1500 : 0;
  const waitMs = Math.max(50, remSettleMs, remCooldownMs, remFailMs, drainHoldMs);

  quotaReservoirState.settleTimer = setTimeout(() => {
    quotaReservoirState.settleTimer = null;
    void evaluateQuotaSmartRefresh('reservoir');
  }, waitMs);
  if (typeof quotaReservoirState.settleTimer.unref === 'function') {
    quotaReservoirState.settleTimer.unref();
  }
}

function scheduleQuotaColdBootCheck(nowMs = Date.now()) {
  if (!isQuotaColdBootGateOpen()) return;
  quotaReservoirState.coldBootGateWasOpen = true;
  if (hasAnyAttachedHostPageTarget()) {
    quotaReservoirState.hadActiveHostSession = true;
    quotaReservoirState.emptyHostTargetsSinceMs = 0;
  }
  if (quotaReservoirState.coldBootEvaluated || quotaReservoirState.autoHardBlockedCode) return;
  const nowSec = Math.floor(nowMs / 1000);
  const lastUpdatedSec = getEffectiveLastQuotaUpdatedAtSec(nowMs);
  if (lastUpdatedSec > 0 && nowSec - lastUpdatedSec < QUOTA_COLD_BOOT_STALE_SEC) {
    quotaReservoirState.pendingColdBoot = false;
    quotaReservoirState.coldBootEvaluated = true;
    return;
  }
  quotaReservoirState.pendingColdBoot = true;
  if (!hasAnyVisibleQuotaTarget()) return;
  if (quotaReservoirState.coldBootTimer) return;
  quotaReservoirState.coldBootTimer = setTimeout(() => {
    quotaReservoirState.coldBootTimer = null;
    void evaluateQuotaSmartRefresh('cold_boot');
  }, QUOTA_COLD_BOOT_DELAY_MS);
  if (typeof quotaReservoirState.coldBootTimer.unref === 'function') {
    quotaReservoirState.coldBootTimer.unref();
  }
}

async function triggerSmartAutoOfficialQuotaRefresh(reason) {
  const requiredGateOpen = reason === 'cold_boot' ? isQuotaColdBootGateOpen() : isQuotaSmartRefreshGateOpen();
  if (!requiredGateOpen) return { ok: false, skipped: 'gate_closed' };
  if (!hasAnyVisibleQuotaTarget()) return { ok: false, skipped: 'no_visible_target' };
  if (quotaReservoirState.autoRefreshInFlight || inFlightOfficialQuotaPromise) {
    if (inFlightOfficialQuotaPromise && !quotaReservoirState.autoRefreshInFlight) {
      void inFlightOfficialQuotaPromise.finally(() => {
        if (!isQuotaSmartRefreshGateOpen()) return;
        if (quotaReservoirState.armed) scheduleQuotaReservoirSettleCheck();
        if (findDueQuotaResetCrossoverSec() > 0) scheduleNextQuotaResetCrossoverTimer();
      });
    }
    return { ok: false, skipped: 'in_flight' };
  }
  quotaReservoirState.autoRefreshInFlight = true;
  try {
    const res = await queryOfficialQuotaViaAgyCli();
    if (res && res.ok && Array.isArray(res.groups) && res.groups.length > 0) {
      const payload = Object.assign({ reqId: '', autoRefresh: true, autoReason: reason }, res);
      broadcastOfficialQuotaResultToAllPages(payload);
      return res;
    }
    const code = res?.errorCode || 'cli_error';
    if (code === 'cli_not_found' || code === 'cli_outdated' || code === 'cli_not_logged_in') {
      quotaReservoirState.autoHardBlockedCode = code;
      clearQuotaSmartRefreshTimers();
    } else {
      quotaReservoirState.lastAutoFailMs = Date.now();
      if (isQuotaSmartRefreshGateOpen()) {
        if (quotaReservoirState.armed) {
          scheduleQuotaReservoirSettleCheck();
        }
        if (findDueQuotaResetCrossoverSec() > 0) {
          scheduleNextQuotaResetCrossoverTimer();
        }
      }
    }
    return res || { ok: false, errorCode: code };
  } finally {
    quotaReservoirState.autoRefreshInFlight = false;
  }
}

async function evaluateQuotaSmartRefresh(reason = 'reservoir', nowMs = Date.now()) {
  if (!isQuotaColdBootGateOpen()) {
    clearQuotaReservoirRuntimeState({ resetBaselines: false });
    return { triggered: false, reason: 'gate_closed' };
  }
  const smartOpen = isQuotaSmartRefreshGateOpen();
  if (!smartOpen) {
    clearQuotaSmartOnlyRuntimeState({ resetBaselines: false });
    const hasPendingColdBoot = quotaReservoirState.pendingColdBoot && !quotaReservoirState.coldBootEvaluated;
    if (reason !== 'cold_boot' && !hasPendingColdBoot) {
      return { triggered: false, reason: 'gate_closed' };
    }
  }
  if (quotaReservoirState.autoHardBlockedCode) {
    return { triggered: false, reason: 'hard_blocked' };
  }
  if (
    quotaReservoirState.lastAutoFailMs > 0 &&
    nowMs - quotaReservoirState.lastAutoFailMs < QUOTA_AUTO_FAIL_BACKOFF_MS
  ) {
    if (smartOpen) {
      if (quotaReservoirState.armed) scheduleQuotaReservoirSettleCheck(nowMs);
      if (findDueQuotaResetCrossoverSec(nowMs) > 0) scheduleNextQuotaResetCrossoverTimer(nowMs);
    }
    return { triggered: false, reason: 'fail_backoff' };
  }
  if (!hasAnyVisibleQuotaTarget()) {
    return { triggered: false, reason: 'visibility_hold' };
  }

  // Priority 1: Bucket reset window crossover (not subject to 180s reservoir cooldown, only 15s base cooldown)
  const dueResetSec = smartOpen ? findDueQuotaResetCrossoverSec(nowMs) : 0;
  if (dueResetSec > 0) {
    const lastSuccMs = getEffectiveLastQuotaSuccessMs(nowMs);
    if (lastSuccMs > 0 && nowMs - lastSuccMs < OFFICIAL_QUOTA_COOLDOWN_MS) {
      if (quotaReservoirState.resetTimer) {
        clearTimeout(quotaReservoirState.resetTimer);
        quotaReservoirState.resetTimer = null;
      }
      const remBaseMs = Math.max(100, OFFICIAL_QUOTA_COOLDOWN_MS - (nowMs - lastSuccMs) + 50);
      quotaReservoirState.resetTimer = setTimeout(() => {
        quotaReservoirState.resetTimer = null;
        void evaluateQuotaSmartRefresh('reset_crossover');
      }, remBaseMs);
      if (typeof quotaReservoirState.resetTimer.unref === 'function') {
        quotaReservoirState.resetTimer.unref();
      }
      return { triggered: false, reason: 'base_cooldown' };
    }
    const res = await triggerSmartAutoOfficialQuotaRefresh('reset_crossover');
    if (res?.ok) {
      quotaReservoirState.lastTriggeredResetSec = Math.max(quotaReservoirState.lastTriggeredResetSec, dueResetSec);
      scheduleNextQuotaResetCrossoverTimer();
    } else if (quotaReservoirState.autoHardBlockedCode) {
      quotaReservoirState.lastTriggeredResetSec = Math.max(quotaReservoirState.lastTriggeredResetSec, dueResetSec);
    }
    return { triggered: Boolean(res?.ok), reason: 'reset_crossover' };
  }

  // Priority 2: Client session cold-boot hydration (>= 90s short cooldown or empty, decoupled from smartRefresh)
  if (quotaReservoirState.pendingColdBoot && !quotaReservoirState.coldBootEvaluated) {
    const nowSec = Math.floor(nowMs / 1000);
    const lastUpdatedSec = getEffectiveLastQuotaUpdatedAtSec(nowMs);
    quotaReservoirState.pendingColdBoot = false;
    quotaReservoirState.coldBootEvaluated = true;
    if (lastUpdatedSec <= 0 || nowSec - lastUpdatedSec >= QUOTA_COLD_BOOT_STALE_SEC) {
      const res = await triggerSmartAutoOfficialQuotaRefresh('cold_boot');
      return { triggered: Boolean(res?.ok), reason: 'cold_boot' };
    }
  }

  // Priority 3: Token budget reservoir full + idle settle >= 8s + cooldown >= 180s
  if (smartOpen && quotaReservoirState.armed) {
    if (hasAnyQuotaTargetDraining()) {
      scheduleQuotaReservoirSettleCheck(nowMs);
      return { triggered: false, reason: 'draining_hold' };
    }
    const sinceActivity =
      quotaReservoirState.lastActivityMs > 0 ? nowMs - quotaReservoirState.lastActivityMs : QUOTA_RESERVOIR_IDLE_SETTLE_MS;
    if (sinceActivity < QUOTA_RESERVOIR_IDLE_SETTLE_MS) {
      scheduleQuotaReservoirSettleCheck(nowMs);
      return { triggered: false, reason: 'idle_settle_pending' };
    }
    const lastSuccMs = getEffectiveLastQuotaSuccessMs(nowMs);
    if (lastSuccMs > 0 && nowMs - lastSuccMs < QUOTA_SMART_AUTO_COOLDOWN_MS) {
      scheduleQuotaReservoirSettleCheck(nowMs);
      return { triggered: false, reason: 'auto_cooldown_pending' };
    }
    const res = await triggerSmartAutoOfficialQuotaRefresh('reservoir');
    return { triggered: Boolean(res?.ok), reason: 'reservoir' };
  }

  return { triggered: false, reason: 'idle' };
}

function handleQuotaVisibilityReport(targetId, rawPayload, nowMs = Date.now()) {
  let data = {};
  try {
    data = typeof rawPayload === 'string' && rawPayload ? JSON.parse(rawPayload) : rawPayload || {};
  } catch {
    return;
  }
  const visible = data?.visible === true;
  targetQuotaVisibility.set(targetId, { visible, updatedAtMs: nowMs });
  if (hasAnyAttachedHostPageTarget()) {
    quotaReservoirState.hadActiveHostSession = true;
    quotaReservoirState.emptyHostTargetsSinceMs = 0;
  }

  const nowSec = Math.floor(nowMs / 1000);
  const reportedCachedSec = Math.floor(Number(data?.cachedUpdatedAtSec) || 0);
  if (reportedCachedSec > 86400 && reportedCachedSec <= nowSec + 60) {
    const clampedSec = Math.min(reportedCachedSec, nowSec);
    if (clampedSec > quotaReservoirState.knownCachedUpdatedAtSec) {
      quotaReservoirState.knownCachedUpdatedAtSec = clampedSec;
    }
  }
  if (Array.isArray(data?.resetSecs)) {
    const limit = Math.min(16, data.resetSecs.length);
    for (let i = 0; i < limit; i++) {
      const sec = Math.floor(Number(data.resetSecs[i]) || 0);
      if (sec > 86400 && sec < 4102444800) quotaReservoirState.knownResetSecs.add(sec);
    }
    trimKnownQuotaResetSecs();
  }

  if (!isQuotaColdBootGateOpen()) return;
  quotaReservoirState.coldBootGateWasOpen = true;
  const smartOpen = isQuotaSmartRefreshGateOpen();
  if (smartOpen) {
    quotaReservoirState.gateWasOpen = true;
    scheduleNextQuotaResetCrossoverTimer(nowMs);
  }

  if (visible) {
    if (!quotaReservoirState.coldBootEvaluated) {
      scheduleQuotaColdBootCheck(nowMs);
    }
    if (smartOpen && (findDueQuotaResetCrossoverSec(nowMs) > 0 || quotaReservoirState.armed)) {
      void evaluateQuotaSmartRefresh('visibility_resume', nowMs);
    }
  }
}

function syncQuotaSmartRefreshGateState(nowMs = Date.now()) {
  const coldOpenNow = isQuotaColdBootGateOpen();
  const wasColdOpen = quotaReservoirState.coldBootGateWasOpen;
  quotaReservoirState.coldBootGateWasOpen = coldOpenNow;

  const smartOpenNow = isQuotaSmartRefreshGateOpen();
  const wasSmartOpen = quotaReservoirState.gateWasOpen;
  quotaReservoirState.gateWasOpen = smartOpenNow;

  if (!coldOpenNow) {
    clearQuotaReservoirRuntimeState({ resetBaselines: false });
    return;
  }
  if (!wasColdOpen) {
    resetQuotaColdBootSessionState({ clearAutoBlock: true });
    scheduleQuotaColdBootCheck(nowMs);
  }
  if (!smartOpenNow) {
    clearQuotaSmartOnlyRuntimeState({ resetBaselines: false });
    return;
  }
  if (!wasSmartOpen) {
    const metricsContinuouslyTracked = Boolean(activeConfig?.modules?.metrics);
    clearQuotaSmartOnlyRuntimeState({ resetBaselines: !metricsContinuouslyTracked });
    quotaReservoirState.lastAutoFailMs = 0;
    quotaReservoirState.autoHardBlockedCode = null;
    if (!quotaReservoirState.coldBootEvaluated) {
      scheduleQuotaColdBootCheck(nowMs);
    }
    scheduleNextQuotaResetCrossoverTimer(nowMs);
  }
}

const BROWSER_PREVIEW_EXT_WHITELIST_RE = /^\.(html?|pdf|svg)$/i;
const EXTERNAL_EDITOR_PROBE_TTL_MS = 300000;
const EXTERNAL_EDITORS_CACHE_FILE = path.join(CACHE_DIR, 'external-editors.json');
let lastOpenExternalActionAt = 0;
let externalEditorsRefreshPromise = null;
let cachedExternalEditors = {
  probedAt: 0,
  platform: '',
  sig: '',
  publicList: [],
  byId: new Map()
};

const EXTERNAL_EDITOR_SPECS = [
  {
    id: 'vscode',
    label: 'VS Code',
    scheme: 'vscode',
    family: 'vscode',
    winExeNames: ['Code.exe'],
    winRelPaths: ['Microsoft VS Code\\Code.exe'],
    winRegCheck: true,
    macApps: ['/Applications/Visual Studio Code.app', '~/Applications/Visual Studio Code.app'],
    macCliRel: 'Contents/Resources/app/bin/code',
    linuxBins: ['code']
  },
  {
    id: 'vscode-insiders',
    label: 'VS Code Insiders',
    scheme: 'vscode-insiders',
    family: 'vscode',
    winExeNames: ['Code - Insiders.exe'],
    winRelPaths: ['Microsoft VS Code Insiders\\Code - Insiders.exe'],
    winRegCheck: true,
    macApps: ['/Applications/Visual Studio Code - Insiders.app', '~/Applications/Visual Studio Code - Insiders.app'],
    macCliRel: 'Contents/Resources/app/bin/code-insiders',
    linuxBins: ['code-insiders']
  },
  {
    id: 'cursor',
    label: 'Cursor',
    scheme: 'cursor',
    family: 'vscode',
    winExeNames: ['Cursor.exe'],
    winRelPaths: ['cursor\\Cursor.exe', 'Cursor\\Cursor.exe'],
    winRegCheck: true,
    macApps: ['/Applications/Cursor.app', '~/Applications/Cursor.app'],
    macCliRel: 'Contents/Resources/app/bin/cursor',
    linuxBins: ['cursor']
  },
  {
    id: 'windsurf',
    label: 'Windsurf',
    scheme: 'windsurf',
    family: 'vscode',
    winExeNames: ['Windsurf.exe'],
    winRelPaths: ['Windsurf\\Windsurf.exe'],
    winRegCheck: true,
    macApps: ['/Applications/Windsurf.app', '~/Applications/Windsurf.app'],
    macCliRel: 'Contents/Resources/app/bin/windsurf',
    linuxBins: ['windsurf']
  },
  {
    id: 'zed',
    label: 'Zed',
    scheme: 'zed',
    family: 'zed',
    winExeNames: ['Zed.exe', 'zed.exe'],
    winRelPaths: ['Zed\\Zed.exe', 'Zed\\bin\\zed.exe'],
    winRegCheck: true,
    macApps: ['/Applications/Zed.app', '~/Applications/Zed.app'],
    macCliRel: 'Contents/MacOS/cli',
    linuxBins: ['zed', 'zeditor']
  },
  {
    id: 'idea',
    label: 'IntelliJ IDEA',
    scheme: 'jetbrains',
    family: 'jetbrains',
    winExeNames: ['idea64.exe', 'idea.exe'],
    winCmdNames: ['idea.cmd', 'idea64.cmd'],
    winRelPaths: [],
    macApps: [
      '/Applications/IntelliJ IDEA.app',
      '/Applications/IntelliJ IDEA CE.app',
      '~/Applications/IntelliJ IDEA.app',
      '~/Applications/IntelliJ IDEA CE.app'
    ],
    macCliRel: 'Contents/MacOS/idea',
    linuxBins: ['idea', 'idea.sh', 'intellij-idea-ultimate', 'intellij-idea-community']
  },
  {
    id: 'pycharm',
    label: 'PyCharm',
    scheme: 'jetbrains',
    family: 'jetbrains',
    winExeNames: ['pycharm64.exe', 'pycharm.exe'],
    winCmdNames: ['pycharm.cmd', 'pycharm64.cmd'],
    winRelPaths: [],
    macApps: [
      '/Applications/PyCharm.app',
      '/Applications/PyCharm CE.app',
      '~/Applications/PyCharm.app',
      '~/Applications/PyCharm CE.app'
    ],
    macCliRel: 'Contents/MacOS/pycharm',
    linuxBins: ['pycharm', 'pycharm.sh', 'pycharm-professional', 'pycharm-community']
  },
  {
    id: 'webstorm',
    label: 'WebStorm',
    scheme: 'jetbrains',
    family: 'jetbrains',
    winExeNames: ['webstorm64.exe', 'webstorm.exe'],
    winCmdNames: ['webstorm.cmd', 'webstorm64.cmd'],
    winRelPaths: [],
    macApps: ['/Applications/WebStorm.app', '~/Applications/WebStorm.app'],
    macCliRel: 'Contents/MacOS/webstorm',
    linuxBins: ['webstorm', 'webstorm.sh']
  },
  {
    id: 'goland',
    label: 'GoLand',
    scheme: 'jetbrains',
    family: 'jetbrains',
    winExeNames: ['goland64.exe', 'goland.exe'],
    winCmdNames: ['goland.cmd', 'goland64.cmd'],
    winRelPaths: [],
    macApps: ['/Applications/GoLand.app', '~/Applications/GoLand.app'],
    macCliRel: 'Contents/MacOS/goland',
    linuxBins: ['goland', 'goland.sh']
  },
  {
    id: 'clion',
    label: 'CLion',
    scheme: 'jetbrains',
    family: 'jetbrains',
    winExeNames: ['clion64.exe', 'clion.exe'],
    winCmdNames: ['clion.cmd', 'clion64.cmd'],
    winRelPaths: [],
    macApps: ['/Applications/CLion.app', '~/Applications/CLion.app'],
    macCliRel: 'Contents/MacOS/clion',
    linuxBins: ['clion', 'clion.sh']
  },
  {
    id: 'rustrover',
    label: 'RustRover',
    scheme: 'jetbrains',
    family: 'jetbrains',
    winExeNames: ['rustrover64.exe', 'rustrover.exe'],
    winCmdNames: ['rustrover.cmd', 'rustrover64.cmd'],
    winRelPaths: [],
    macApps: ['/Applications/RustRover.app', '~/Applications/RustRover.app'],
    macCliRel: 'Contents/MacOS/rustrover',
    linuxBins: ['rustrover', 'rustrover.sh']
  },
  {
    id: 'sublimetext',
    label: 'Sublime Text',
    scheme: '',
    family: 'sublime',
    winExeNames: ['subl.exe', 'sublime_text.exe'],
    winRelPaths: [
      'Sublime Text\\subl.exe',
      'Sublime Text\\sublime_text.exe',
      'Sublime Text 3\\sublime_text.exe'
    ],
    winRegCheck: false,
    macApps: ['/Applications/Sublime Text.app', '~/Applications/Sublime Text.app'],
    macCliRel: 'Contents/SharedSupport/bin/subl',
    linuxBins: ['subl', 'sublime_text']
  }
];
const EXTERNAL_EDITOR_SPEC_MAP = new Map(EXTERNAL_EDITOR_SPECS.map((s) => [s.id, s]));

function isExistingRegularFile(filePath) {
  try {
    return Boolean(filePath && fs.statSync(filePath, { throwIfNoEntry: false })?.isFile());
  } catch {
    return false;
  }
}

function isValidEditorEntryOnDisk(spec, execPath, isMacApp = false) {
  if (!spec || typeof execPath !== 'string' || !execPath || /[\0\r\n]/.test(execPath) || !path.isAbsolute(execPath)) {
    return false;
  }
  if (process.platform === 'win32') {
    return /\.exe$/i.test(execPath) && isExistingRegularFile(execPath);
  }
  if (process.platform === 'darwin' && isMacApp) {
    try {
      return fs.existsSync(execPath);
    } catch {
      return false;
    }
  }
  return isExistingRegularFile(execPath);
}

function extractExeFromWinCmdWrapper(cmdPath, allowedExeNames = []) {
  try {
    if (!isExistingRegularFile(cmdPath)) return '';
    const raw = fs.readFileSync(cmdPath, 'utf8');
    const matches = raw.match(/"([^"\r\n]+\.exe)"/gi) || [];
    for (const m of matches) {
      const exe = m.slice(1, -1).trim();
      if (!exe) continue;
      if (allowedExeNames.length > 0) {
        const base = path.win32.basename(exe).toLowerCase();
        if (!allowedExeNames.some((n) => n.toLowerCase() === base)) continue;
      }
      if (isExistingRegularFile(exe)) return exe;
    }
  } catch {}
  return '';
}

function parseWin32ProtocolCommandStdout(stdout) {
  const m = String(stdout || '').match(/REG_SZ\s+(?:"([^"\r\n]+\.exe)"|([^\r\n"]*?\.exe))(?:\s|$)/i);
  const candidate = m && (m[1] || m[2]) ? (m[1] || m[2]).trim() : '';
  return candidate && isExistingRegularFile(candidate) ? candidate : '';
}

function probeWin32ProtocolExeSync(scheme) {
  if (process.platform !== 'win32' || !/^[a-z][a-z0-9+.-]*$/i.test(scheme)) return '';
  try {
    // HKCR 已由系统自动合并 HKCU\Software\Classes 与 HKLM\Software\Classes，单次查询即可替代双重 hive 子进程
    const r = spawnSync('reg', ['query', `HKCR\\${scheme}\\shell\\open\\command`, '/ve'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 900
    });
    if (r.status === 0 && r.stdout) {
      return parseWin32ProtocolCommandStdout(r.stdout);
    }
  } catch {}
  return '';
}

function probeWin32ProtocolExeAsync(scheme) {
  if (process.platform !== 'win32' || !/^[a-z][a-z0-9+.-]*$/i.test(scheme)) return Promise.resolve('');
  return new Promise((resolve) => {
    try {
      execFile(
        'reg',
        ['query', `HKCR\\${scheme}\\shell\\open\\command`, '/ve'],
        { encoding: 'utf8', windowsHide: true, timeout: 900 },
        (err, stdout) => {
          resolve(!err && stdout ? parseWin32ProtocolCommandStdout(stdout) : '');
        }
      );
    } catch {
      resolve('');
    }
  });
}

function applyExternalEditorsEntries(entries, probedAt = Date.now()) {
  const byId = new Map();
  const publicList = [];
  const rawById = new Map();
  for (const item of Array.isArray(entries) ? entries : []) {
    if (item && item.id) rawById.set(item.id, item);
  }
  for (const spec of EXTERNAL_EDITOR_SPECS) {
    const item = rawById.get(spec.id);
    if (!item || !item.execPath) continue;
    const entry = {
      id: spec.id,
      label: spec.label,
      scheme: spec.scheme,
      family: spec.family,
      execPath: item.execPath,
      isMacApp: Boolean(item.isMacApp)
    };
    byId.set(spec.id, entry);
    publicList.push({ id: spec.id, label: spec.label, scheme: spec.scheme });
  }
  cachedExternalEditors = {
    probedAt,
    platform: process.platform,
    sig: publicList.map((e) => e.id).join(','),
    publicList,
    byId
  };
  return cachedExternalEditors;
}

function loadExternalEditorsDiskCache(now = Date.now()) {
  const parsed = readJsonSafe(EXTERNAL_EDITORS_CACHE_FILE, null);
  if (
    !parsed ||
    parsed.version !== 1 ||
    parsed.platform !== process.platform ||
    !Number.isFinite(parsed.probedAt) ||
    now - parsed.probedAt < 0 ||
    now - parsed.probedAt >= EXTERNAL_EDITOR_PROBE_TTL_MS ||
    !Array.isArray(parsed.entries)
  ) {
    return null;
  }
  const rawMap = new Map();
  for (const item of parsed.entries) {
    if (item && typeof item.id === 'string') rawMap.set(item.id, item);
  }
  const validEntries = [];
  for (const spec of EXTERNAL_EDITOR_SPECS) {
    const item = rawMap.get(spec.id);
    if (!item) continue;
    const isMacApp = Boolean(item.isMacApp);
    if (!isValidEditorEntryOnDisk(spec, item.execPath, isMacApp)) continue;
    validEntries.push({
      id: spec.id,
      label: spec.label,
      scheme: spec.scheme,
      family: spec.family,
      execPath: item.execPath,
      isMacApp
    });
  }
  return applyExternalEditorsEntries(validEntries, parsed.probedAt);
}

function saveExternalEditorsDiskCache(state) {
  if (!state || !state.platform) return;
  const tmpPath = `${EXTERNAL_EDITORS_CACHE_FILE}.tmp-${process.pid}`;
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    const payload = {
      version: 1,
      platform: state.platform,
      probedAt: state.probedAt,
      entries: Array.from(state.byId.values()).map((e) => ({
        id: e.id,
        execPath: e.execPath,
        isMacApp: Boolean(e.isMacApp)
      }))
    };
    atomicWriteTextFileSync(tmpPath, EXTERNAL_EDITORS_CACHE_FILE, `${JSON.stringify(payload, null, 2)}\n`);
  } catch {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
  }
}

function pruneMissingCachedExternalEditors() {
  if (cachedExternalEditors.platform !== process.platform || cachedExternalEditors.probedAt <= 0) {
    return cachedExternalEditors;
  }
  let changed = false;
  const kept = [];
  for (const [id, entry] of cachedExternalEditors.byId.entries()) {
    const spec = EXTERNAL_EDITOR_SPEC_MAP.get(id);
    if (isValidEditorEntryOnDisk(spec, entry.execPath, entry.isMacApp)) {
      kept.push(entry);
    } else {
      changed = true;
    }
  }
  if (!changed) return cachedExternalEditors;
  const next = applyExternalEditorsEntries(kept, cachedExternalEditors.probedAt);
  saveExternalEditorsDiskCache(next);
  return next;
}

function scanExternalEditorsFilesystem() {
  const home = os.homedir();
  const pathDirs = String(process.env.PATH || '')
    .split(path.delimiter)
    .map((s) => s.trim().replace(/^"+|"+$/g, ''))
    .filter(Boolean);
  const fsResolvedById = new Map();
  const pendingWinRegSpecs = [];

  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    const progFiles = process.env.ProgramFiles || 'C:\\Program Files';
    const progFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const jbToolboxScripts = path.join(localAppData, 'JetBrains', 'Toolbox', 'scripts');

    const winSearchRoots = [localAppData, path.join(localAppData, 'Programs'), progFiles, progFilesX86];
    const extraJbDirs = [];
    for (const parent of [
      path.join(progFiles, 'JetBrains'),
      path.join(localAppData, 'Programs'),
      path.join(localAppData, 'JetBrains')
    ]) {
      try {
        if (!fs.existsSync(parent)) continue;
        for (const entry of fs.readdirSync(parent, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue;
          extraJbDirs.push(path.join(parent, entry.name, 'bin'));
        }
      } catch {}
    }

    const searchDirs = Array.from(new Set([...pathDirs, jbToolboxScripts, ...extraJbDirs]));
    const dirEntriesCache = new Map();
    const getDirEntriesMap = (dirPath) => {
      if (dirEntriesCache.has(dirPath)) return dirEntriesCache.get(dirPath);
      const fileMap = new Map();
      try {
        for (const name of fs.readdirSync(dirPath)) {
          const low = name.toLowerCase();
          if (!fileMap.has(low)) fileMap.set(low, name);
        }
      } catch {}
      dirEntriesCache.set(dirPath, fileMap);
      return fileMap;
    };

    for (const spec of EXTERNAL_EDITOR_SPECS) {
      let resolvedExe = '';

      for (const dir of searchDirs) {
        const dirMap = getDirEntriesMap(dir);
        for (const exeName of spec.winExeNames || []) {
          const hitDirect = dirMap.get(exeName.toLowerCase());
          if (hitDirect) {
            const direct = path.join(dir, hitDirect);
            if (isExistingRegularFile(direct)) {
              resolvedExe = direct;
              break;
            }
          }
          const parentDir = path.dirname(dir);
          if (parentDir && parentDir !== dir) {
            const hitParent = getDirEntriesMap(parentDir).get(exeName.toLowerCase());
            if (hitParent) {
              const parentExe = path.join(parentDir, hitParent);
              if (isExistingRegularFile(parentExe)) {
                resolvedExe = parentExe;
                break;
              }
            }
          }
        }
        if (resolvedExe) break;

        for (const cmdName of spec.winCmdNames || []) {
          const hitCmd = dirMap.get(cmdName.toLowerCase());
          if (!hitCmd) continue;
          const cmdPath = path.join(dir, hitCmd);
          const extracted = extractExeFromWinCmdWrapper(cmdPath, spec.winExeNames || []);
          if (extracted) {
            resolvedExe = extracted;
            break;
          }
        }
        if (resolvedExe) break;
      }

      if (!resolvedExe && Array.isArray(spec.winRelPaths)) {
        for (const rootDir of winSearchRoots) {
          for (const rel of spec.winRelPaths) {
            const cand = path.join(rootDir, rel);
            if (isExistingRegularFile(cand)) {
              resolvedExe = cand;
              break;
            }
          }
          if (resolvedExe) break;
        }
      }

      if (resolvedExe) {
        fsResolvedById.set(spec.id, { execPath: resolvedExe, isMacApp: false });
      } else if (spec.winRegCheck && spec.scheme) {
        pendingWinRegSpecs.push(spec);
      }
    }
  } else if (process.platform === 'darwin') {
    for (const spec of EXTERNAL_EDITOR_SPECS) {
      let resolvedPath = '';
      let isMacApp = false;
      for (const rawApp of spec.macApps || []) {
        const appPath = rawApp.startsWith('~/') ? path.join(home, rawApp.slice(2)) : rawApp;
        if (!fs.existsSync(appPath)) continue;
        if (spec.macCliRel) {
          const cliPath = path.join(appPath, spec.macCliRel);
          if (isExistingRegularFile(cliPath)) {
            resolvedPath = cliPath;
            isMacApp = false;
            break;
          }
        }
        resolvedPath = appPath;
        isMacApp = true;
        break;
      }
      if (resolvedPath) {
        fsResolvedById.set(spec.id, { execPath: resolvedPath, isMacApp });
      }
    }
  } else {
    const linuxSearchDirs = Array.from(
      new Set([...pathDirs, '/usr/local/bin', '/usr/bin', '/snap/bin', path.join(home, '.local', 'bin')])
    );
    for (const spec of EXTERNAL_EDITOR_SPECS) {
      let resolvedBin = '';
      for (const dir of linuxSearchDirs) {
        for (const binName of spec.linuxBins || []) {
          const cand = path.join(dir, binName);
          if (isExistingRegularFile(cand)) {
            resolvedBin = cand;
            break;
          }
        }
        if (resolvedBin) break;
      }
      if (resolvedBin) {
        fsResolvedById.set(spec.id, { execPath: resolvedBin, isMacApp: false });
      }
    }
  }

  return { fsResolvedById, pendingWinRegSpecs };
}

function buildEntriesFromResolvedMaps(fsResolvedById, regResolvedById) {
  const entries = [];
  for (const spec of EXTERNAL_EDITOR_SPECS) {
    const hit = fsResolvedById.get(spec.id) || regResolvedById?.get(spec.id);
    if (!hit || !hit.execPath) continue;
    entries.push({
      id: spec.id,
      label: spec.label,
      scheme: spec.scheme,
      family: spec.family,
      execPath: hit.execPath,
      isMacApp: Boolean(hit.isMacApp)
    });
  }
  return entries;
}

function detectInstalledExternalEditors(opts = {}) {
  const force = Boolean(opts && opts.force);
  const now = Date.now();
  if (
    !force &&
    cachedExternalEditors.platform === process.platform &&
    cachedExternalEditors.probedAt > 0 &&
    now - cachedExternalEditors.probedAt < EXTERNAL_EDITOR_PROBE_TTL_MS
  ) {
    return pruneMissingCachedExternalEditors();
  }
  if (!force) {
    const diskHit = loadExternalEditorsDiskCache(now);
    if (diskHit) return diskHit;
  }

  const { fsResolvedById, pendingWinRegSpecs } = scanExternalEditorsFilesystem();
  const regResolvedById = new Map();
  for (const spec of pendingWinRegSpecs) {
    const regExe = probeWin32ProtocolExeSync(spec.scheme);
    if (regExe) {
      regResolvedById.set(spec.id, { execPath: regExe, isMacApp: false });
    }
  }
  const next = applyExternalEditorsEntries(buildEntriesFromResolvedMaps(fsResolvedById, regResolvedById), Date.now());
  saveExternalEditorsDiskCache(next);
  return next;
}

async function refreshInstalledExternalEditorsAsync(opts = {}) {
  const force = Boolean(opts && opts.force);
  if (externalEditorsRefreshPromise) {
    return externalEditorsRefreshPromise;
  }
  const now = Date.now();
  if (
    !force &&
    cachedExternalEditors.platform === process.platform &&
    cachedExternalEditors.probedAt > 0 &&
    now - cachedExternalEditors.probedAt < EXTERNAL_EDITOR_PROBE_TTL_MS
  ) {
    return pruneMissingCachedExternalEditors();
  }
  if (!force) {
    const diskHit = loadExternalEditorsDiskCache(now);
    if (diskHit) return diskHit;
  }

  const p = (async () => {
    const { fsResolvedById, pendingWinRegSpecs } = scanExternalEditorsFilesystem();
    const regResolvedById = new Map();
    if (pendingWinRegSpecs.length > 0) {
      const regHits = await Promise.all(
        pendingWinRegSpecs.map(async (spec) => [spec.id, await probeWin32ProtocolExeAsync(spec.scheme)])
      );
      for (const [id, regExe] of regHits) {
        if (regExe) {
          regResolvedById.set(id, { execPath: regExe, isMacApp: false });
        }
      }
    }
    const next = applyExternalEditorsEntries(buildEntriesFromResolvedMaps(fsResolvedById, regResolvedById), Date.now());
    saveExternalEditorsDiskCache(next);
    return next;
  })();

  externalEditorsRefreshPromise = p;
  try {
    return await p;
  } finally {
    if (externalEditorsRefreshPromise === p) {
      externalEditorsRefreshPromise = null;
    }
  }
}

function getExternalEditorsBundleState() {
  const now = Date.now();
  if (cachedExternalEditors.probedAt === 0 || cachedExternalEditors.platform !== process.platform) {
    if (!loadExternalEditorsDiskCache(now)) {
      detectInstalledExternalEditors({ force: true });
    }
  } else {
    pruneMissingCachedExternalEditors();
    if (!RUN_ONCE && now - cachedExternalEditors.probedAt >= EXTERNAL_EDITOR_PROBE_TTL_MS) {
      void refreshInstalledExternalEditorsAsync({ force: true });
    }
  }
  return cachedExternalEditors;
}

function readHostThemeMode() {
  const fileSig = getFileMtimeSig(HOST_CONFIG_PATH);
  if (fileSig === cachedHostCfgFileSig) {
    return cachedHostThemeMode;
  }
  cachedHostCfgFileSig = fileSig;
  if (fileSig === '0:0') {
    cachedHostThemeMode = null;
    return null;
  }
  try {
    const hostCfg = readJsonSafe(HOST_CONFIG_PATH, {});
    const raw = String(hostCfg?.userSettings?.themeMode || '').toUpperCase();
    if (raw === 'THEME_MODE_DARK') cachedHostThemeMode = 'dark';
    else if (raw === 'THEME_MODE_LIGHT') cachedHostThemeMode = 'light';
    else if (raw === 'THEME_MODE_INHERIT') cachedHostThemeMode = 'inherit';
    else cachedHostThemeMode = null;
  } catch {
    cachedHostThemeMode = null;
  }
  return cachedHostThemeMode;
}

// ============================================================================
// 2.45 Amark 插件按需零耦合联动探针（未安装 Amark 时 0 监听、0 界面痕迹、0 性能开销）
// ============================================================================
let cachedAmarkPluginState = { sig: '', installed: false, pluginDataDirs: [] };
const amarkFocusWatchers = new Map();
const amarkThemeBridgeCapsDirs = new Set();
let lastDispatchedAmarkCid = '';
let lastDispatchedAmarkAt = 0;
let lastDispatchedCreateReqId = '';
let lastDispatchedCreateReqAt = 0;
let lastObservedHostThemeMode = null;
let lastObservedLightPreset = null;
let lastObservedDarkPreset = null;
let lastAmarkHostThemeStateSig = '';

function buildAmarkHostThemeStateSnapshot({ mode = null, lightPreset = null, darkPreset = null } = {}) {
  const effectiveMode =
    mode === 'dark' || mode === 'light'
      ? mode
      : lastObservedHostThemeMode === 'dark' || lastObservedHostThemeMode === 'light'
      ? lastObservedHostThemeMode
      : (() => {
          const pref = readHostThemeMode();
          return pref === 'dark' || pref === 'light' ? pref : null;
        })();
  const effLight = String(lightPreset || lastObservedLightPreset || activeConfig.preset || 'morandi').trim() || 'morandi';
  const effDark = String(darkPreset || lastObservedDarkPreset || activeConfig.darkPreset || 'onyx').trim() || 'onyx';
  const activePreset = effLight === 'native' ? 'native' : effectiveMode === 'dark' ? effDark : effLight;
  return {
    schema: 1,
    pid: process.pid,
    enabled: activeConfig.enabled !== false,
    mode: effectiveMode,
    lightPreset: effLight,
    darkPreset: effDark,
    activePreset,
    updatedAt: new Date().toISOString()
  };
}

function writeAmarkHostThemeStateFile(focusDir, stateObj) {
  const statePath = path.join(focusDir, '_host_theme_state.json');
  const payload = JSON.stringify(stateObj, null, 2);
  const tmpPath = `${statePath}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmpPath, payload, 'utf8');
    try {
      fs.renameSync(tmpPath, statePath);
    } catch {
      fs.writeFileSync(statePath, payload, 'utf8');
      try {
        fs.unlinkSync(tmpPath);
      } catch {}
    }
  } catch {
    try {
      fs.unlinkSync(tmpPath);
    } catch {}
  }
}

function syncAmarkHostThemeState({ mode = null, lightPreset = null, darkPreset = null, force = false } = {}) {
  if (mode === 'dark' || mode === 'light') lastObservedHostThemeMode = mode;
  if (lightPreset) lastObservedLightPreset = lightPreset;
  if (darkPreset) lastObservedDarkPreset = darkPreset;
  if (amarkThemeBridgeCapsDirs.size === 0) return;
  const snap = buildAmarkHostThemeStateSnapshot({ mode, lightPreset, darkPreset });
  const sig = `${snap.enabled ? 1 : 0}|${snap.mode || ''}|${snap.lightPreset}|${snap.darkPreset}|${snap.activePreset}`;
  if (!force && sig === lastAmarkHostThemeStateSig) return;
  lastAmarkHostThemeStateSig = sig;
  for (const fDir of Array.from(amarkThemeBridgeCapsDirs)) {
    writeAmarkHostThemeStateFile(fDir, snap);
  }
}

function writeAmarkThemeBridgeCaps(focusDir) {
  const capsPath = path.join(focusDir, '_theme_bridge_caps.json');
  const payload = JSON.stringify(
    {
      bridge: 'chuanban-antigravity-theme',
      version: 3,
      createConversation: true,
      navigateConversation: true,
      openAuxPane: true,
      themeSync: true,
      pid: process.pid,
      updatedAt: new Date().toISOString()
    },
    null,
    2
  );
  const tmpPath = `${capsPath}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmpPath, payload, 'utf8');
    try {
      fs.renameSync(tmpPath, capsPath);
    } catch {
      fs.writeFileSync(capsPath, payload, 'utf8');
      try {
        fs.unlinkSync(tmpPath);
      } catch {}
    }
    amarkThemeBridgeCapsDirs.add(focusDir);
    writeAmarkHostThemeStateFile(focusDir, buildAmarkHostThemeStateSnapshot());
  } catch {
    try {
      fs.unlinkSync(tmpPath);
    } catch {}
  }
}

function removeAmarkThemeBridgeCaps(focusDir) {
  amarkThemeBridgeCapsDirs.delete(focusDir);
  for (const fname of ['_theme_bridge_caps.json', '_host_theme_state.json']) {
    const fp = path.join(focusDir, fname);
    try {
      if (fs.existsSync(fp)) {
        fs.unlinkSync(fp);
      }
    } catch {}
  }
  if (amarkThemeBridgeCapsDirs.size === 0) {
    lastAmarkHostThemeStateSig = '';
  }
}

function clearAllAmarkThemeBridgeCaps() {
  for (const fDir of Array.from(amarkThemeBridgeCapsDirs)) {
    removeAmarkThemeBridgeCaps(fDir);
  }
}

function broadcastAmarkConversationNav(conversationId, workspaceRoot = '', openAuxPane = false) {
  const cid = String(conversationId || '').trim();
  if (!/^[A-Za-z0-9._-]{6,128}$/.test(cid)) return;
  const now = Date.now();
  if (cid === lastDispatchedAmarkCid && now - lastDispatchedAmarkAt < 2000) return;
  lastDispatchedAmarkCid = cid;
  lastDispatchedAmarkAt = now;
  const wsName = workspaceRoot
    ? path.basename(String(workspaceRoot).replace(/[\\/]+$/, ''))
    : '';
  const pageEntries = [];
  for (const [, entry] of attachedTargets.entries()) {
    if (entry?.hostConfirmed && entry.type === 'page' && entry.send) {
      pageEntries.push(entry);
    }
  }
  if (pageEntries.length === 0) return;
  const navOpts = JSON.stringify({
    workspaceName: wsName,
    multiWindow: pageEntries.length > 1,
    openAuxPane: Boolean(openAuxPane)
  });
  const expr = `if (typeof window.__ag_navigate_to_conversation === 'function') { window.__ag_navigate_to_conversation(${JSON.stringify(cid)}, ${navOpts}); }`;
  const tasks = pageEntries.map((entry) =>
    entry.send('Runtime.evaluate', { expression: expr, returnByValue: false }).catch(() => {})
  );
  void Promise.allSettled(tasks);
}

function broadcastAmarkCreateConversation(req) {
  if (!req || typeof req !== 'object') return;
  const requestId = String(req.requestId || '').trim() || `req-${Date.now()}`;
  const now = Date.now();
  if (requestId === lastDispatchedCreateReqId && now - lastDispatchedCreateReqAt < 3000) return;
  lastDispatchedCreateReqId = requestId;
  lastDispatchedCreateReqAt = now;

  const workspaceRoot = String(req.workspaceRoot || '').trim();
  const wsName =
    String(req.workspaceName || '').trim() ||
    (workspaceRoot ? path.basename(workspaceRoot.replace(/[\\/]+$/, '')) : '');
  const prompt = typeof req.prompt === 'string' ? req.prompt.slice(0, 32000) : '';
  const autoSubmit = req.autoSubmit !== false;
  const openAuxPane = req.openAuxPane !== false;

  const pageEntries = [];
  for (const [, entry] of attachedTargets.entries()) {
    if (entry?.hostConfirmed && entry.type === 'page' && entry.send) {
      pageEntries.push(entry);
    }
  }
  if (pageEntries.length === 0) return;

  const payloadJson = JSON.stringify({
    requestId,
    workspaceName: wsName,
    prompt,
    autoSubmit,
    openAuxPane
  });
  const optsJson = JSON.stringify({
    workspaceName: wsName,
    multiWindow: pageEntries.length > 1
  });
  const expr = `if (typeof window.__ag_amark_create_conversation === 'function') { window.__ag_amark_create_conversation(${payloadJson}, ${optsJson}); }`;
  const tasks = pageEntries.map((entry) =>
    entry.send('Runtime.evaluate', { expression: expr, returnByValue: false }).catch(() => {})
  );
  void Promise.allSettled(tasks);
}

function consumeAmarkActivatedChatSignal(focusDir) {
  const sigPath = path.join(focusDir, '_activated_chat.json');
  try {
    if (!fs.existsSync(sigPath)) return;
    const raw = fs.readFileSync(sigPath, 'utf8');
    try {
      fs.unlinkSync(sigPath);
    } catch {}
    const rec = raw ? JSON.parse(raw) : null;
    if (!rec || typeof rec !== 'object') return;
    const ageMs = rec.createdAt ? Date.now() - Date.parse(rec.createdAt) : Infinity;
    if (ageMs >= -2000 && ageMs <= 12000 && rec.conversationId) {
      broadcastAmarkConversationNav(
        rec.conversationId,
        rec.workspaceRoot || '',
        Boolean(rec.openAuxPane)
      );
    }
  } catch {}
}

function consumeAmarkCreateChatSignal(focusDir) {
  const sigPath = path.join(focusDir, '_create_chat_request.json');
  try {
    if (!fs.existsSync(sigPath)) return;
    const raw = fs.readFileSync(sigPath, 'utf8');
    try {
      fs.unlinkSync(sigPath);
    } catch {}
    const rec = raw ? JSON.parse(raw) : null;
    if (!rec || typeof rec !== 'object') return;
    const ageMs = rec.createdAt ? Date.now() - Date.parse(rec.createdAt) : Infinity;
    if (ageMs >= -2000 && ageMs <= 15000) {
      broadcastAmarkCreateConversation(rec);
    }
  } catch {}
}

function syncAmarkFocusWatchers(pluginDataDirs) {
  const desiredFocusDirs = new Set();
  for (const baseDir of pluginDataDirs) {
    const fDir = path.join(baseDir, 'focus');
    try {
      if (fs.existsSync(fDir) && fs.statSync(fDir).isDirectory()) {
        desiredFocusDirs.add(fDir);
      }
    } catch {}
  }
  for (const [fDir, watcher] of amarkFocusWatchers.entries()) {
    if (!desiredFocusDirs.has(fDir)) {
      try {
        watcher.close();
      } catch {}
      amarkFocusWatchers.delete(fDir);
      removeAmarkThemeBridgeCaps(fDir);
    }
  }
  for (const fDir of Array.from(amarkThemeBridgeCapsDirs)) {
    if (!desiredFocusDirs.has(fDir)) {
      removeAmarkThemeBridgeCaps(fDir);
    }
  }
  for (const fDir of desiredFocusDirs) {
    if (!amarkThemeBridgeCapsDirs.has(fDir)) {
      writeAmarkThemeBridgeCaps(fDir);
    }
    consumeAmarkActivatedChatSignal(fDir);
    consumeAmarkCreateChatSignal(fDir);
    if (amarkFocusWatchers.has(fDir)) continue;
    try {
      const w = fs.watch(fDir, (_evt, fname) => {
        if (!fname || fname === '_activated_chat.json') {
          consumeAmarkActivatedChatSignal(fDir);
        }
        if (!fname || fname === '_create_chat_request.json') {
          consumeAmarkCreateChatSignal(fDir);
        }
      });
      w.on?.('error', () => {
        try {
          w.close();
        } catch {}
        amarkFocusWatchers.delete(fDir);
      });
      w.unref?.();
      amarkFocusWatchers.set(fDir, w);
    } catch {}
  }
}

function getAmarkPluginBundleState() {
  const home = os.homedir();
  const pluginManifest = path.join(home, '.gemini', 'config', 'plugins', 'amark', 'plugin.json');
  const userCfgPath = path.join(USER_DIR, 'config.json');
  const mSig = getFileMtimeSig(pluginManifest);
  const cSig = getFileMtimeSig(HOST_CONFIG_PATH);
  const uSig = getFileMtimeSig(userCfgPath);
  const sig = `${mSig}|${cSig}|${uSig}`;
  if (sig === cachedAmarkPluginState.sig) {
    if (!RUN_ONCE && !SAFE_MODE && cachedAmarkPluginState.installed) {
      syncAmarkFocusWatchers(cachedAmarkPluginState.pluginDataDirs);
    }
    return cachedAmarkPluginState;
  }
  if (mSig === '0:0') {
    cachedAmarkPluginState = { sig, installed: false, pluginDataDirs: [] };
    syncAmarkFocusWatchers([]);
    return cachedAmarkPluginState;
  }
  let enabled = true;
  try {
    const hostCfg = readJsonSafe(HOST_CONFIG_PATH, {});
    if (hostCfg?.plugins?.amark?.enabled === false) {
      enabled = false;
    }
    const userCfg = readJsonSafe(userCfgPath, {});
    if (userCfg?.enabled === false) {
      enabled = false;
    }
  } catch {}
  const pluginDataDirs = enabled
    ? [
        path.join(home, '.gemini', 'antigravity', 'plugin_data', 'amark'),
        path.join(home, '.gemini', 'antigravity-insiders', 'plugin_data', 'amark')
      ]
    : [];
  cachedAmarkPluginState = { sig, installed: enabled, pluginDataDirs };
  if (!RUN_ONCE && !SAFE_MODE) {
    syncAmarkFocusWatchers(pluginDataDirs);
  }
  return cachedAmarkPluginState;
}

function preloadSafeFileInAmark(rawPayload, endpoint = null) {
  if (typeof rawPayload !== 'string' || rawPayload.length > 4608) {
    return { ok: false, reason: 'invalid_payload' };
  }
  let req;
  try {
    req = JSON.parse(rawPayload);
  } catch {
    return { ok: false, reason: 'invalid_json' };
  }
  const amarkState = getAmarkPluginBundleState();
  if (!amarkState.installed) {
    return { ok: false, reason: 'amark_not_installed' };
  }
  const fileRes = resolveSafeLocalFileFromUrl(req?.fileUrl, endpoint);
  if (!fileRes.ok) return fileRes;
  if (!/\.(?:md|markdown|mdown|mkd|mdx|txt)$/i.test(fileRes.realPath)) {
    return { ok: false, reason: 'unsupported_extension' };
  }
  const rawCid = String(req?.conversationId || '').trim();
  const validCid = /^[A-Za-z0-9._-]{1,128}$/.test(rawCid) ? rawCid : '';
  const targetSids = validCid && validCid !== 'default' ? [validCid, 'default'] : ['default'];
  const payloadStr = JSON.stringify({
    filePath: fileRes.realPath,
    forceReplace: true
  });
  let wroteAny = false;
  for (const pDir of amarkState.pluginDataDirs) {
    const sessionsDir = path.join(pDir, 'sessions');
    try {
      if (!fs.existsSync(sessionsDir)) continue;
      for (const sid of targetSids) {
        const tmp = path.join(
          sessionsDir,
          `${sid}.preload.json.tmp.${process.pid}.${Date.now().toString(36)}`
        );
        const dst = path.join(sessionsDir, `${sid}.preload.json`);
        fs.writeFileSync(tmp, payloadStr, 'utf8');
        try {
          fs.renameSync(tmp, dst);
        } catch (err) {
          if (err && (err.code === 'EPERM' || err.code === 'EACCES' || err.code === 'EBUSY')) {
            fs.copyFileSync(tmp, dst);
            try {
              fs.unlinkSync(tmp);
            } catch {}
          } else {
            try {
              fs.unlinkSync(tmp);
            } catch {}
            throw err;
          }
        }
        wroteAny = true;
      }
    } catch {}
  }
  return wroteAny ? { ok: true } : { ok: false, reason: 'write_failed' };
}

// ============================================================================
// 2.5 Blink CSS 选择器分桶编译器（消除右端裸 :is() 退化入 universal_rules_ 全局桶 + 静态裁剪异构 OS 分支）
// ============================================================================
function splitCssTopLevel(str, sepChar) {
  const out = [];
  let cur = '';
  let p = 0;
  let b = 0;
  let q = '';
  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (q) {
      cur += c;
      if (c === '\\' && i + 1 < str.length) cur += str[++i];
      else if (c === q) q = '';
      continue;
    }
    if (c === '"' || c === "'") {
      q = c;
      cur += c;
      continue;
    }
    if (c === '(') p++;
    else if (c === ')') p = Math.max(0, p - 1);
    else if (c === '[') b++;
    else if (c === ']') b = Math.max(0, b - 1);
    if (c === sepChar && p === 0 && b === 0) {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
      continue;
    }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function consumeCssEscapedIdent(sel, startIdx, allowSlash = false) {
  let i = startIdx;
  const n = sel.length;
  while (i < n) {
    const ch = sel[i];
    if (ch === '\\') {
      i++;
      if (i < n && /[0-9a-fA-F]/.test(sel[i])) {
        let hexCount = 0;
        while (i < n && hexCount < 6 && /[0-9a-fA-F]/.test(sel[i])) {
          i++;
          hexCount++;
        }
        if (i < n && /\s/.test(sel[i])) i++;
      } else if (i < n) {
        i++;
      }
      continue;
    }
    const code = sel.charCodeAt(i);
    if (
      code >= 128 ||
      /[a-zA-Z0-9_-]/.test(ch) ||
      (allowSlash && ch === '/')
    ) {
      i++;
      continue;
    }
    break;
  }
  return i;
}

function maxSpecificityOfSelectorList(listText) {
  const subs = splitCssTopLevel(listText, ',');
  let maxS = [0, 0, 0];
  for (const sub of subs) {
    const sp = calcCssSpecificity(sub);
    if (
      sp[0] > maxS[0] ||
      (sp[0] === maxS[0] && sp[1] > maxS[1]) ||
      (sp[0] === maxS[0] && sp[1] === maxS[1] && sp[2] > maxS[2])
    ) {
      maxS = sp;
    }
  }
  return maxS;
}

function calcCssSpecificity(sel) {
  let a = 0;
  let b = 0;
  let c = 0;
  let i = 0;
  const n = sel.length;
  while (i < n) {
    const ch = sel[i];
    if (/\s|>|\+|~|\*/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '#') {
      a++;
      i = consumeCssEscapedIdent(sel, i + 1, false);
      continue;
    }
    if (ch === '.') {
      b++;
      i = consumeCssEscapedIdent(sel, i + 1, true);
      continue;
    }
    if (ch === '[') {
      b++;
      i++;
      let q = '';
      while (i < n) {
        if (q) {
          if (sel[i] === '\\') i += 2;
          else {
            if (sel[i] === q) q = '';
            i++;
          }
          continue;
        }
        if (sel[i] === '"' || sel[i] === "'") {
          q = sel[i];
          i++;
          continue;
        }
        if (sel[i] === ']') {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === ':' && sel[i + 1] === ':') {
      c++;
      i += 2;
      let peName = '';
      while (i < n && /[a-zA-Z0-9_-]/.test(sel[i])) peName += sel[i++];
      if (sel[i] === '(') {
        let depth = 1;
        i++;
        let inner = '';
        let q = '';
        while (i < n && depth > 0) {
          const cc = sel[i];
          if (q) {
            inner += cc;
            if (cc === '\\' && i + 1 < n) inner += sel[++i];
            else if (cc === q) q = '';
            i++;
            continue;
          }
          if (cc === '"' || cc === "'") {
            q = cc;
            inner += cc;
            i++;
            continue;
          }
          if (cc === '(') depth++;
          else if (cc === ')') {
            depth--;
            if (depth === 0) {
              i++;
              break;
            }
          }
          inner += cc;
          i++;
        }
        if (peName.toLowerCase() === 'slotted') {
          const sp = calcCssSpecificity(inner);
          a += sp[0];
          b += sp[1];
          c += sp[2];
        }
      }
      continue;
    }
    if (ch === ':') {
      i++;
      let name = '';
      while (i < n && /[a-zA-Z0-9_-]/.test(sel[i])) name += sel[i++];
      const lname = name.toLowerCase();
      if (sel[i] === '(') {
        let depth = 1;
        i++;
        let inner = '';
        let q = '';
        while (i < n && depth > 0) {
          const cc = sel[i];
          if (q) {
            inner += cc;
            if (cc === '\\' && i + 1 < n) inner += sel[++i];
            else if (cc === q) q = '';
            i++;
            continue;
          }
          if (cc === '"' || cc === "'") {
            q = cc;
            inner += cc;
            i++;
            continue;
          }
          if (cc === '(') depth++;
          else if (cc === ')') {
            depth--;
            if (depth === 0) {
              i++;
              break;
            }
          }
          inner += cc;
          i++;
        }
        if (lname === 'where') {
          // 0 specificity
        } else if (lname === 'is' || lname === 'not' || lname === 'has') {
          const maxS = maxSpecificityOfSelectorList(inner);
          a += maxS[0];
          b += maxS[1];
          c += maxS[2];
        } else if (lname === 'nth-child' || lname === 'nth-last-child') {
          b++;
          const ofMatch = inner.match(/^[\s\S]*?\bof\s+([\s\S]+)$/i);
          if (ofMatch && ofMatch[1]) {
            const maxS = maxSpecificityOfSelectorList(ofMatch[1]);
            a += maxS[0];
            b += maxS[1];
            c += maxS[2];
          }
        } else {
          b++;
        }
      } else if (
        lname === 'before' ||
        lname === 'after' ||
        lname === 'first-line' ||
        lname === 'first-letter'
      ) {
        c++;
      } else {
        b++;
      }
      continue;
    }
    if (/[a-zA-Z]/.test(ch) || sel.charCodeAt(i) >= 128 || ch === '\\') {
      c++;
      i = consumeCssEscapedIdent(sel, i, false);
      continue;
    }
    i++;
  }
  return [a, b, c];
}

function cmpCssSpecificity(s1, s2) {
  return s1[0] - s2[0] || s1[1] - s2[1] || s1[2] - s2[2];
}

function splitRightmostCompound(sel) {
  let lastBreak = -1;
  let p = 0;
  let b = 0;
  let q = '';
  for (let i = 0; i < sel.length; i++) {
    const c = sel[i];
    if (q) {
      if (c === '\\') i++;
      else if (c === q) q = '';
      continue;
    }
    if (c === '"' || c === "'") {
      q = c;
      continue;
    }
    if (c === '(') p++;
    else if (c === ')') p = Math.max(0, p - 1);
    else if (c === '[') b++;
    else if (c === ']') b = Math.max(0, b - 1);
    else if (p === 0 && b === 0 && (/\s/.test(c) || c === '>' || c === '+' || c === '~')) lastBreak = i;
  }
  if (lastBreak < 0) return { prefix: '', rightmost: sel.trim() };
  return { prefix: sel.slice(0, lastBreak + 1), rightmost: sel.slice(lastBreak + 1).trim() };
}

function hasOuterBlinkBucketAnchor(rm) {
  let stripped = '';
  let p = 0;
  let q = '';
  for (let i = 0; i < rm.length; i++) {
    const c = rm[i];
    if (q) {
      if (p === 0) stripped += c;
      if (c === '\\' && i + 1 < rm.length) {
        const nx = rm[++i];
        if (p === 0) stripped += nx;
      } else if (c === q) q = '';
      continue;
    }
    if (c === '"' || c === "'") {
      q = c;
      if (p === 0) stripped += c;
      continue;
    }
    if (c === '(') {
      p++;
      continue;
    }
    if (c === ')') {
      p = Math.max(0, p - 1);
      continue;
    }
    if (p === 0) stripped += c;
  }
  const base = stripped.replace(/::?[a-zA-Z0-9_-]+/g, '').trim();
  if (!base || base === '*') return false;
  if (/#[a-zA-Z0-9_\\-]+/.test(base)) return true;
  if (/\.[a-zA-Z0-9_\\/-]+/.test(base)) return true;
  if (/^[a-zA-Z][a-zA-Z0-9-]*/.test(base)) return true;
  const attrs = base.match(/\[[^\]]+\]/g) || [];
  if (attrs.some((attr) => !/^\[class\*=/.test(attr))) return true;
  return false;
}

function hasTopLevelCssCombinator(sel) {
  const s = sel.trim();
  let p = 0;
  let b = 0;
  let q = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '\\') i++;
      else if (c === q) q = '';
      continue;
    }
    if (c === '"' || c === "'") {
      q = c;
      continue;
    }
    if (c === '(') p++;
    else if (c === ')') p = Math.max(0, p - 1);
    else if (c === '[') b++;
    else if (c === ']') b = Math.max(0, b - 1);
    else if (p === 0 && b === 0 && (/\s/.test(c) || c === '>' || c === '+' || c === '~')) return true;
  }
  return false;
}

function makeCssSpecificityPad(da, db, dc) {
  if (da === 0 && db === 0 && dc === 0) return '';
  const tagPad = dc > 0 ? Array(dc).fill('ag-s').join(' ') : '';
  const attrPad = '#__ag_s'.repeat(da) + '.__ag_s'.repeat(db);
  return `:is(*, ${tagPad + attrPad})`;
}

function unwrapRightmostIsSelector(sel) {
  const { prefix, rightmost } = splitRightmostCompound(sel);
  if (hasOuterBlinkBucketAnchor(rightmost)) return [sel];
  if (!rightmost.startsWith(':is(')) return [sel];
  let depth = 0;
  let q = '';
  let closeIdx = -1;
  for (let i = 3; i < rightmost.length; i++) {
    const c = rightmost[i];
    if (q) {
      if (c === '\\') i++;
      else if (c === q) q = '';
      continue;
    }
    if (c === '"' || c === "'") {
      q = c;
      continue;
    }
    if (c === '(') depth++;
    else if (c === ')') {
      depth--;
      if (depth === 0) {
        closeIdx = i;
        break;
      }
    }
  }
  if (closeIdx < 0) return [sel];
  const inner = rightmost.slice(4, closeIdx);
  const suffix = rightmost.slice(closeIdx + 1);
  const branches = splitCssTopLevel(inner, ',');
  const origInnerSpec = calcCssSpecificity(`:is(${inner})`);
  const fullOrigSpec = calcCssSpecificity(sel);
  const trimmedPrefix = prefix.trim();
  const prefixSplitMatch = trimmedPrefix ? prefix.match(/^([\s\S]*?)(\s*[>+~]\s*|\s+)$/) : null;

  const expanded = [];
  const leftoverMixed = [];
  for (const br of branches) {
    // 1) 防 P :is(A B) -> P A B 组合器语义不等价；防伪元素分支后跟垫片语法非法
    if (
      (trimmedPrefix && hasTopLevelCssCombinator(br)) ||
      /::|(?:^|:)(?:before|after|first-line|first-letter)\b/i.test(br)
    ) {
      leftoverMixed.push(br);
      continue;
    }
    // 2) 优先直接垫权（保留原前缀）
    const directBase = `${prefix}${br}${suffix}`;
    const directSpec = calcCssSpecificity(directBase);
    const da1 = fullOrigSpec[0] - directSpec[0];
    const db1 = fullOrigSpec[1] - directSpec[1];
    const dc1 = fullOrigSpec[2] - directSpec[2];
    if (da1 >= 0 && db1 >= 0 && dc1 >= 0) {
      const candidate = `${prefix}${br}${makeCssSpecificityPad(da1, db1, dc1)}${suffix}`;
      if (cmpCssSpecificity(calcCssSpecificity(candidate), fullOrigSpec) === 0) {
        for (const sub of unwrapRightmostIsSelector(candidate)) expanded.push(sub);
        continue;
      }
    }
    // 3) 前缀 :where() 特异性借位法（解决 tag 分支在 .class/:id 混合 :is 中 c 列借位展开，100% 保持原总特异性与匹配语义）
    if (prefixSplitMatch && prefixSplitMatch[1] && prefixSplitMatch[1].trim()) {
      const borrowedPrefix = `:where(${prefixSplitMatch[1].trim()})${prefixSplitMatch[2]}`;
      const borrowedBase = `${borrowedPrefix}${br}${suffix}`;
      const borrowedSpec = calcCssSpecificity(borrowedBase);
      const da2 = fullOrigSpec[0] - borrowedSpec[0];
      const db2 = fullOrigSpec[1] - borrowedSpec[1];
      const dc2 = fullOrigSpec[2] - borrowedSpec[2];
      if (da2 >= 0 && db2 >= 0 && dc2 >= 0) {
        const candidate = `${borrowedPrefix}${br}${makeCssSpecificityPad(da2, db2, dc2)}${suffix}`;
        if (cmpCssSpecificity(calcCssSpecificity(candidate), fullOrigSpec) === 0) {
          for (const sub of unwrapRightmostIsSelector(candidate)) expanded.push(sub);
          continue;
        }
      }
    }
    leftoverMixed.push(br);
  }
  if (leftoverMixed.length > 0) {
    const tagPad = origInnerSpec[2] > 0 ? Array(origInnerSpec[2]).fill('ag-s').join(' ') : '';
    const attrPad = '#__ag_s'.repeat(origInnerSpec[0]) + '.__ag_s'.repeat(origInnerSpec[1]);
    const dummy = tagPad + attrPad;
    const groupInner = dummy ? [...leftoverMixed, dummy].join(', ') : leftoverMixed.join(', ');
    expanded.push(`${prefix}:is(${groupInner})${suffix}`);
  }
  return expanded;
}

function optimizeCssForBlinkBuckets(src, targetPlatform = process.platform) {
  if (!src) return '';
  const excludeOsList =
    targetPlatform === 'win32'
      ? ['darwin']
      : targetPlatform === 'darwin'
        ? ['win32']
        : ['darwin', 'win32'];

  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    if (/\s/.test(src[i])) {
      out += src[i++];
      continue;
    }
    if (src[i] === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      if (end < 0) {
        out += src.slice(i);
        break;
      }
      out += src.slice(i, end + 2);
      i = end + 2;
      continue;
    }
    let p = 0;
    let b = 0;
    let q = '';
    const start = i;
    while (i < n) {
      const ch = src[i];
      if (q) {
        if (ch === '\\') i += 2;
        else {
          if (ch === q) q = '';
          i++;
        }
        continue;
      }
      if (ch === '"' || ch === "'") {
        q = ch;
        i++;
        continue;
      }
      if (ch === '/' && src[i + 1] === '*') {
        const end = src.indexOf('*/', i + 2);
        i = end < 0 ? n : end + 2;
        continue;
      }
      if (ch === '(') p++;
      else if (ch === ')') p = Math.max(0, p - 1);
      else if (ch === '[') b++;
      else if (ch === ']') b = Math.max(0, b - 1);
      else if (p === 0 && b === 0 && (ch === '{' || ch === ';')) break;
      i++;
    }
    const header = src.slice(start, i).trim();
    if (i >= n) {
      out += src.slice(start);
      break;
    }
    if (src[i] === ';') {
      out += src.slice(start, i + 1);
      i++;
      continue;
    }
    const bodyStart = i;
    let cDepth = 0;
    while (i < n) {
      const ch = src[i];
      if (q) {
        if (ch === '\\') i += 2;
        else {
          if (ch === q) q = '';
          i++;
        }
        continue;
      }
      if (ch === '"' || ch === "'") {
        q = ch;
        i++;
        continue;
      }
      if (ch === '/' && src[i + 1] === '*') {
        const end = src.indexOf('*/', i + 2);
        i = end < 0 ? n : end + 2;
        continue;
      }
      if (ch === '{') cDepth++;
      else if (ch === '}') {
        cDepth--;
        if (cDepth === 0) {
          i++;
          break;
        }
      }
      i++;
    }
    const body = src.slice(bodyStart, i);
    if (header.startsWith('@media') || header.startsWith('@supports')) {
      const innerBody = body.slice(1, -1);
      out += `${header} {${optimizeCssForBlinkBuckets(innerBody, targetPlatform)}}`;
    } else if (header.startsWith('@') || header === ':root') {
      out += `${header} ${body}`;
    } else {
      const cleanHeader = header.replace(/\/\*[\s\S]*?\*\//g, '');
      const subs = splitCssTopLevel(cleanHeader, ',');
      const isExclusivelyExcludedOs = (selectorBranch) => {
        const t = selectorBranch.trim();
        for (let k = 0; k < excludeOsList.length; k++) {
          const tag = `html[data-ag-os="${excludeOsList[k]}"]`;
          if (t.startsWith(tag)) return true;
        }
        if (t.startsWith(':is(')) {
          let depth = 0;
          let q = '';
          let closeIdx = -1;
          for (let x = 3; x < t.length; x++) {
            const ch = t[x];
            if (q) {
              if (ch === '\\') x++;
              else if (ch === q) q = '';
              continue;
            }
            if (ch === '"' || ch === "'") {
              q = ch;
              continue;
            }
            if (ch === '(') depth++;
            else if (ch === ')') {
              depth--;
              if (depth === 0) {
                closeIdx = x;
                break;
              }
            }
          }
          if (closeIdx > 4) {
            const innerBranches = splitCssTopLevel(t.slice(4, closeIdx), ',');
            if (
              innerBranches.length > 0 &&
              innerBranches.every((ib) =>
                excludeOsList.some((osName) => ib.trim().startsWith(`html[data-ag-os="${osName}"]`))
              )
            ) {
              return true;
            }
          }
        }
        return false;
      };
      const osFiltered = subs.filter((sub) => !isExclusivelyExcludedOs(sub));
      if (osFiltered.length === 0) continue;
      const nextSubs = [];
      for (const sub of osFiltered) {
        for (const u of unwrapRightmostIsSelector(sub)) nextSubs.push(u);
      }
      out += `${nextSubs.join(',\n')} ${body}`;
    }
  }
  return out;
}

function rebuildBundleIfNeeded(opts = {}) {
  const fromUiPersist = !!(opts && opts.fromUiPersist);
  const coreFiles = [
    path.join(CORE_DIR, 'theme.css'),
    path.join(CORE_DIR, 'i18n.json'),
    path.join(CORE_DIR, 'runtime.js')
  ];
  const userFiles = SAFE_MODE
    ? []
    : [
        path.join(USER_DIR, 'config.json'),
        path.join(USER_DIR, 'custom.css'),
        path.join(USER_DIR, 'i18n.override.json'),
        path.join(USER_DIR, 'custom.js')
      ];

  const hostThemeMode = readHostThemeMode();
  const editorsState = getExternalEditorsBundleState();
  const amarkState = getAmarkPluginBundleState();
  const tokenSidecarInstalled = fs.existsSync(
    path.join(os.homedir(), '.gemini', 'config', 'plugins', 'chuanban-token-analytics', 'sidecars', 'token_analytics', 'sidecar.json')
  );
  const updPreloadSig = !SAFE_MODE ? getUpdateStatusPreloadSig() : 'safe';
  const customI18nPacksSig = !SAFE_MODE ? getCustomI18nPacksDirSig() : 'safe';
  const userThemesSig = !SAFE_MODE ? getUserThemesDirSig() : 'safe';
  const preserveUpdateUiDuringCommit = Boolean(RUN_ONCE && !SAFE_MODE && readActiveUpgradeLock().active);
  const prevPatchVersion = cachedPatchVersion;
  const sig =
    [...coreFiles, ...userFiles].map(getFileMtimeSig).join('|') +
    `|i18nPacks:${customI18nPacksSig}|userThemes:${userThemesSig}|hostTheme:${hostThemeMode || ''}|safe:${SAFE_MODE}|cleanup:${FORCE_CLEANUP ? 1 : 0}|cli:${CLI_CHANNEL || ''}|editors:${editorsState.sig}|amark:${amarkState.installed ? 1 : 0}|taSidecar:${tokenSidecarInstalled ? 1 : 0}|upd:${updPreloadSig}|keepUpd:${preserveUpdateUiDuringCommit ? 1 : 0}`;
  if (sig === cachedBundleSig && cachedInjectScript) {
    return false;
  }

  // Load `user/themes/` BEFORE normalizing `preset` & `darkPreset` so cold boot recognizes custom theme IDs!
  const userThemesSlot = SAFE_MODE
    ? { themes: [], wallpaperDataUris: {}, wallpaperDigests: {}, parseErrors: [], count: 0 }
    : loadUserThemesSlot();

  const userCfg = SAFE_MODE ? {} : readJsonSafe(path.join(USER_DIR, 'config.json'), {});
  const enabled = FORCE_CLEANUP ? false : SAFE_MODE ? true : userCfg.enabled !== false;
  const channel = CLI_CHANNEL || userCfg.channel || 'auto';
  const preset = SAFE_MODE && activeConfig ? activeConfig.preset : normalizeLightPresetValue(userCfg.preset);
  const darkPreset =
    SAFE_MODE && activeConfig ? activeConfig.darkPreset : normalizeDarkPresetValue(userCfg.darkPreset);
  const rawInstalledLocale = String(userCfg.installedLocale || 'zh-CN').trim() || 'zh-CN';
  const installedLocale =
    rawInstalledLocale === 'none' || rawInstalledLocale === 'zh-CN' ? rawInstalledLocale : 'zh-CN';
  const prevActivePreset = activeConfig ? activeConfig.preset : null;
  const prevActiveDarkPreset = activeConfig ? activeConfig.darkPreset : null;
  const prevActiveI18nEnabled = activeConfig?.modules ? activeConfig.modules.i18n !== false : null;
  const prevActiveI18nPolish = activeConfig && typeof activeConfig.i18nPolish === 'boolean' ? activeConfig.i18nPolish : null;
  const prevActiveQuotaBarEnabled = activeConfig?.modules ? activeConfig.modules.quotaBar === true : null;
  const prevActiveQuotaSmartRefresh = activeConfig ? activeConfig.quotaBarSmartRefresh === true : null;
  if (activeConfig && preset !== prevActivePreset) {
    targetLightPresets.clear();
  }
  if (activeConfig && darkPreset !== prevActiveDarkPreset) {
    targetDarkPresets.clear();
  }
  const rawCtxLimit = Number(userCfg.contextLimit);
  const contextLimit = Number.isFinite(rawCtxLimit) && rawCtxLimit > 0 ? rawCtxLimit : 256000;
  const rawCtxOverride = Number(userCfg.contextLimitOverride);
  const contextLimitOverride = Number.isFinite(rawCtxOverride) && rawCtxOverride > 0 ? rawCtxOverride : 0;
  const rawMetricsMode = String(userCfg.metricsMode || 'compact').trim().toLowerCase();
  const metricsMode = rawMetricsMode === 'full' || rawMetricsMode === 'legacy' ? 'full' : 'compact';
  if (
    activeConfig &&
    (contextLimit !== activeConfig.contextLimit ||
      contextLimitOverride !== activeConfig.contextLimitOverride ||
      metricsMode !== activeConfig.metricsMode)
  ) {
    metricsCache.clear();
    lastBestEffortPayloadCache.clear();
    metricsConfigEpoch += 1;
  }

  const rawModules = Object.assign({}, userCfg.features || {}, userCfg.modules || {});
  if (typeof rawModules.metricsCapsule === 'boolean' && typeof rawModules.metrics !== 'boolean') {
    rawModules.metrics = rawModules.metricsCapsule;
  }
  if (typeof rawModules.tildeStrikeGuard === 'boolean' && typeof rawModules.cjkTildeFix !== 'boolean') {
    rawModules.cjkTildeFix = rawModules.tildeStrikeGuard;
  }
  const modules = Object.assign(
    {
      i18n: true,
      metrics: true,
      metricsOfficialBtn: true,
      quotaBar: false,
      tokenAnalytics: true,
      composerWaxSeal: true,
      perfShield: true,
      perfShieldContain: false,
      cjkTildeFix: true,
      contextMenu: true,
      updateCheck: true,
      pluginUpdateCheck: true,
      deadlockHealer: true,
      coldBootHealer: true,
      zoomShortcuts: true,
      cdpAutoRelaunch: true,
      cdpEventDiscovery: true,
      googleFonts: true,
      customCss: true,
      customJs: true
    },
    rawModules
  );
  modules.metricsOfficialBtn = normalizeMetricsOfficialBtnEnabledValue(modules.metricsOfficialBtn);
  modules.pluginUpdateCheck = modules.pluginUpdateCheck !== false;
  if (SAFE_MODE) {
    modules.pluginUpdateCheck = false;
    if (activeConfig?.modules && typeof activeConfig.modules.i18n === 'boolean') {
      modules.i18n = activeConfig.modules.i18n;
    }
    const safeDiskCfg = readJsonSafe(path.join(USER_DIR, 'config.json'), {});
    const safeDiskMods = Object.assign({}, safeDiskCfg.features || {}, safeDiskCfg.modules || {});
    if (
      activeConfig?.modules?.cjkTildeFix === false ||
      safeDiskMods.cjkTildeFix === false ||
      safeDiskMods.tildeStrikeGuard === false
    ) {
      modules.cjkTildeFix = false;
    }
  }
  if (!DatabaseSync) {
    modules.metrics = false;
    modules.tokenAnalytics = false;
  }
  modules.metricsCapsule = modules.metrics;

  const themeVars = !SAFE_MODE && userCfg.themeVars && typeof userCfg.themeVars === 'object' ? userCfg.themeVars : {};
  const darkThemeVars =
    !SAFE_MODE && userCfg.darkThemeVars && typeof userCfg.darkThemeVars === 'object' ? userCfg.darkThemeVars : {};
  const endpoints = resolveActiveChannelEndpoints(channel, userCfg);

  const normalizedSelectors = Object.assign({}, userCfg.selectors || {});
  if (
    normalizedSelectors.branchPillInBox &&
    !String(normalizedSelectors.branchPillInBox).includes('project-branch-picker')
  ) {
    delete normalizedSelectors.branchPillInBox;
  }
  if (normalizedSelectors.homeGreeting && !String(normalizedSelectors.homeGreeting).includes('home-splash-content')) {
    delete normalizedSelectors.homeGreeting;
  }
  if (
    typeof normalizedSelectors.excludeI18n === 'string' &&
    normalizedSelectors.excludeI18n.trim() &&
    !normalizedSelectors.excludeI18n.includes('.monaco-editor')
  ) {
    normalizedSelectors.excludeI18n +=
      ', .monaco-editor, .monaco-diff-editor, .xterm, [data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, [class*="onyx-key"]';
  }
  if (
    typeof normalizedSelectors.excludeI18n === 'string' &&
    normalizedSelectors.excludeI18n.trim() &&
    !normalizedSelectors.excludeI18n.includes('conversation-row-history')
  ) {
    normalizedSelectors.excludeI18n +=
      ', [data-testid="conversation-row-history"] a[href^="/c/"], [data-testid="conversation-row-history"] span.truncate';
  }
  if (
    typeof normalizedSelectors.excludeI18n === 'string' &&
    normalizedSelectors.excludeI18n.trim() &&
    !normalizedSelectors.excludeI18n.includes('sidebar-agent-row-')
  ) {
    normalizedSelectors.excludeI18n +=
      ', [data-testid^="sidebar-agent-row-"] span.truncate, [data-testid="sidebar-agent-hover-card-title"], [data-testid="coordinator-hover-card-title"], [data-testid="doc-row-title"], [data-ag-sys-follow-row="1"], [data-ag-ext-themes-row="1"]';
  }
  if (
    typeof normalizedSelectors.excludeI18n === 'string' &&
    normalizedSelectors.excludeI18n.trim() &&
    !normalizedSelectors.excludeI18n.includes('ag-live-metrics-pill')
  ) {
    normalizedSelectors.excludeI18n += ', .ag-live-metrics-pill, [data-ag-metrics-pill], [data-ag-quota-ui="1"]';
  }
  if (
    typeof normalizedSelectors.excludeI18n === 'string' &&
    normalizedSelectors.excludeI18n.trim() &&
    !normalizedSelectors.excludeI18n.includes('data-uri^=')
  ) {
    normalizedSelectors.excludeI18n +=
      ', [data-uri^="file:"], [data-uri^="vscode-"], a.inline-pill[href^="file:"], a.inline-pill[href^="vscode-"]';
  }
  if (
    typeof normalizedSelectors.excludeI18n === 'string' &&
    normalizedSelectors.excludeI18n.trim() &&
    !normalizedSelectors.excludeI18n.includes('ag-token-analytics-panel')
  ) {
    normalizedSelectors.excludeI18n +=
      ', #ag-token-nav-section, #ag-token-analytics-panel, #ag-ta-tooltip, [data-ag-token-ui]';
  }
  if (
    typeof normalizedSelectors.excludeI18n === 'string' &&
    normalizedSelectors.excludeI18n.trim() &&
    !normalizedSelectors.excludeI18n.includes('.code-line .line-content')
  ) {
    normalizedSelectors.excludeI18n += ', .view-lines, .code-line .line-content, .code-line .token';
  }
  if (
    typeof normalizedSelectors.excludeI18n === 'string' &&
    normalizedSelectors.excludeI18n.trim() &&
    !normalizedSelectors.excludeI18n.includes('data-ag-patch-update-row')
  ) {
    normalizedSelectors.excludeI18n +=
      ', [data-ag-patch-update-row="1"], [data-ag-patch-update-drawer="1"], [data-ag-update-nav-dot="1"]';
  }
  if (
    typeof normalizedSelectors.excludeI18n === 'string' &&
    normalizedSelectors.excludeI18n.trim() &&
    !normalizedSelectors.excludeI18n.includes('data-ag-base-theme-banner')
  ) {
    normalizedSelectors.excludeI18n +=
      ', [data-ag-adv-theme-badge="1"], [data-ag-adv-theme-desc="1"], [data-ag-base-theme-banner="1"], [data-ag-usage-token-card="1"]';
  }
  if (
    typeof normalizedSelectors.excludeI18n === 'string' &&
    normalizedSelectors.excludeI18n.trim() &&
    !normalizedSelectors.excludeI18n.includes('credential-host-chips')
  ) {
    normalizedSelectors.excludeI18n +=
      ', [data-testid^="credential-row-"] [data-testid="credential-scope-display"], [data-testid="credential-host-chips"], [data-testid="chat-credential-card-hosts"], [data-testid="chat-mention-chip"], [data-testid^="chat-mention-option-"], [data-testid="session-speaker-label"], [data-testid="session-ref-title"]';
  }
  if (
    typeof normalizedSelectors.excludeI18n === 'string' &&
    normalizedSelectors.excludeI18n.trim() &&
    !normalizedSelectors.excludeI18n.includes('sidebar-agent-row-summary')
  ) {
    normalizedSelectors.excludeI18n +=
      ', [data-testid="sidebar-agent-row-summary"], [data-testid="conversation-hover-card-machine-name"], [data-testid="mobile-deployment-name"], [data-testid="breadcrumb-collapsible-label"]';
  }
  if (
    typeof normalizedSelectors.excludeI18n === 'string' &&
    normalizedSelectors.excludeI18n.trim() &&
    !normalizedSelectors.excludeI18n.includes('sidebar-agent-row-provisioning-status')
  ) {
    normalizedSelectors.excludeI18n += ', [data-testid="sidebar-agent-row-provisioning-status"]';
  }
  if (
    typeof normalizedSelectors.excludeI18n === 'string' &&
    normalizedSelectors.excludeI18n.trim() &&
    !normalizedSelectors.excludeI18n.includes('side-question-tab-header-name')
  ) {
    let extra2401 = '';
    for (const tok of [
      '[data-testid="side-question-tab-header-name"]',
      '[data-testid="subagent-tab-header-title"]',
      '[data-testid="branch-pill-label"]',
      '[data-testid="branch-repo-label"]',
      '[data-testid="file-title-name"]',
      '[data-testid="builtin-browser-download-dir-value"]',
      '[data-testid="webview-download-filename"]',
      '[data-testid="background-task-command"]',
      '[data-testid="ssh-host-label"]',
      '[data-testid="ssh-config-file-name"]'
    ]) {
      if (!normalizedSelectors.excludeI18n.includes(tok)) {
        extra2401 += `, ${tok}`;
      }
    }
    normalizedSelectors.excludeI18n += extra2401;
  }
  if (
    typeof normalizedSelectors.excludeI18n === 'string' &&
    normalizedSelectors.excludeI18n.trim() &&
    !normalizedSelectors.excludeI18n.includes('custom-view-pane-title')
  ) {
    let extra2413 = '';
    for (const tok of [
      '[data-testid="custom-view-pane-title"]',
      '[data-testid="plugin-view-title-bar-title"]',
      '[data-testid="voice-picker-name"]',
      '[data-testid="voice-settings-name"]',
      '[data-testid="bottom-terminal-panel-title"]',
      '[data-testid="url-security-host"]'
    ]) {
      if (!normalizedSelectors.excludeI18n.includes(tok)) {
        extra2413 += `, ${tok}`;
      }
    }
    normalizedSelectors.excludeI18n += extra2413;
  }
  if (
    typeof normalizedSelectors.excludeI18n === 'string' &&
    normalizedSelectors.excludeI18n.trim() &&
    (!normalizedSelectors.excludeI18n.includes('sidebar-wsl-label') ||
      !normalizedSelectors.excludeI18n.includes('sidebar-agent-row-trailing'))
  ) {
    let extra2413Win = '';
    for (const tok of [
      '[data-testid="sidebar-agent-row-trailing"]',
      '[data-testid="sidebar-wsl-label"]'
    ]) {
      if (!normalizedSelectors.excludeI18n.includes(tok)) {
        extra2413Win += `, ${tok}`;
      }
    }
    normalizedSelectors.excludeI18n += extra2413Win;
  }
  if (
    typeof normalizedSelectors.excludeI18n === 'string' &&
    normalizedSelectors.excludeI18n.trim() &&
    (!normalizedSelectors.excludeI18n.includes('permission-upload-file-path') ||
      !normalizedSelectors.excludeI18n.includes('external-link-confirm-uri'))
  ) {
    let extra2420 = '';
    for (const tok of [
      '[data-testid="credential-scope-display"]',
      '[data-testid="computer-app-policy-path"]',
      '[data-testid="computer-app-policy-signer"]',
      '[data-testid="configure-branches-folder-label"]',
      '[data-testid="custom-mcp-server-name"]',
      '[data-testid="custom-mcp-server-url"]',
      '[data-testid="custom-mcp-server-url-readonly"]',
      '[data-testid="custom-mcp-server-client-id"]',
      '[data-testid="custom-mcp-server-client-secret"]',
      '[data-testid="permission-upload-file-label"]',
      '[data-testid="permission-upload-file-path"]',
      '[data-testid="permission-upload-file-stem"]',
      '[data-testid="permission-upload-file-tail"]',
      '[data-testid="rc-pairing-code"]',
      '[data-testid^="rc-device-row-"]',
      '[data-testid="chat-composer-context-folder"]',
      '[data-testid="chat-composer-zipping-folder"]',
      '[data-testid="declared-permissions-arg-folder"]',
      '[data-testid="external-link-confirm-uri"]',
      '[data-testid="coordinator-settings-name"]',
      '[data-testid="mobile-plugin-view-title"]',
      '[data-testid="new-sidecar-name"]',
      '[data-testid="new-sidecar-project"]'
    ]) {
      if (!normalizedSelectors.excludeI18n.includes(tok)) {
        extra2420 += `, ${tok}`;
      }
    }
    normalizedSelectors.excludeI18n += extra2420;
  }
  if (
    typeof normalizedSelectors.excludeI18n === 'string' &&
    normalizedSelectors.excludeI18n.trim() &&
    !normalizedSelectors.excludeI18n.includes('data-ag-plugin-update-row')
  ) {
    normalizedSelectors.excludeI18n += ', [data-ag-plugin-update-row="1"]';
  }
  if (
    typeof normalizedSelectors.excludeI18n === 'string' &&
    normalizedSelectors.excludeI18n.trim() &&
    !normalizedSelectors.excludeI18n.includes('csv-scroll-viewport')
  ) {
    normalizedSelectors.excludeI18n += ', [data-testid="csv-scroll-viewport"]';
  }
  if (
    typeof normalizedSelectors.excludeI18n === 'string' &&
    normalizedSelectors.excludeI18n.trim() &&
    !normalizedSelectors.excludeI18n.includes('.pdf-viewport')
  ) {
    let pdfExtra = '';
    for (const pdfTok of [
      '.pdf-sdk-root',
      '.pdf-viewer',
      '.pdfViewer',
      '.pdf-viewport',
      '.page-container',
      '.textLayer',
      '.annotationLayer',
      '.canvasWrapper',
      '[data-page-number]',
      'canvas'
    ]) {
      if (!normalizedSelectors.excludeI18n.includes(pdfTok)) {
        pdfExtra += `, ${pdfTok}`;
      }
    }
    normalizedSelectors.excludeI18n += pdfExtra;
  }

  const DEFAULT_ALLOWED_ORIGINS = [
    'http://127.0.0.1',
    'https://127.0.0.1',
    'http://localhost',
    'https://localhost',
    'vscode-file://',
    'plugin://swarm--'
  ];

  const tokenPricing =
    !SAFE_MODE && userCfg.tokenPricing && typeof userCfg.tokenPricing === 'object' && !Array.isArray(userCfg.tokenPricing)
      ? userCfg.tokenPricing
      : null;
  const win32HostExe =
    !SAFE_MODE && userCfg.win32HostExe && typeof userCfg.win32HostExe === 'object' && !Array.isArray(userCfg.win32HostExe)
      ? userCfg.win32HostExe
      : null;

  const quotaBarSmartRefresh = SAFE_MODE
    ? false
    : normalizeQuotaSmartRefreshValue(userCfg.quotaBarSmartRefresh ?? userCfg.modules?.quotaBarSmartRefresh);
  const i18nPolish = SAFE_MODE
    ? true
    : normalizeI18nPolishValue(userCfg.i18nPolish ?? userCfg.modules?.i18nPolish);

  activeConfig = {
    enabled,
    channel,
    preset,
    darkPreset,
    installedLocale,
    i18nPolish,
    quotaBarSmartRefresh,
    metricsMode,
    contextLimit,
    contextLimitOverride,
    tokenPricing,
    win32HostExe,
    modules,
    themeVars,
    darkThemeVars,
    selectors: normalizedSelectors,
    allowedOrigins: Array.isArray(userCfg.allowedOrigins)
      ? Array.from(new Set([...DEFAULT_ALLOWED_ORIGINS, ...userCfg.allowedOrigins]))
      : DEFAULT_ALLOWED_ORIGINS,
    endpoints
  };
  lastObservedLightPreset = preset;
  lastObservedDarkPreset = darkPreset;
  syncAmarkHostThemeState();

  const stripLegacyQuotaUserBlocks = (rawText, kind) => {
    const src = String(rawText || '');
    if (!src) return { text: '', removed: 0 };
    const markerPairs =
      kind === 'js'
        ? [
            ['/* __CHUANBAN_GHANG_MANUAL_QUOTA_START__ */', '/* __CHUANBAN_GHANG_MANUAL_QUOTA_END__ */'],
            ['/* __AG_PLUGIN_QUOTA_BAR_START__ */', '/* __AG_PLUGIN_QUOTA_BAR_END__ */']
          ]
        : [
            ['/* __CHUANBAN_GHANG_MANUAL_QUOTA_CSS_START__ */', '/* __CHUANBAN_GHANG_MANUAL_QUOTA_CSS_END__ */'],
            ['/* __CHUANBAN_PRISM_TACTILE_OVERRIDE_START__ */', '/* __CHUANBAN_PRISM_TACTILE_OVERRIDE_END__ */'],
            ['/* __AG_PLUGIN_QUOTA_BAR_START__ */', '/* __AG_PLUGIN_QUOTA_BAR_END__ */']
          ];
    let out = src;
    let removed = 0;
    for (const [startMarker, endMarker] of markerPairs) {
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
        removed += 1;
        searchFrom = cutStart;
      }
    }
    return { text: out, removed };
  };

  const baseCss = readTextSafe(path.join(CORE_DIR, 'theme.css'), '');
  const rawCustomCss = !SAFE_MODE && modules.customCss ? readTextSafe(path.join(USER_DIR, 'custom.css'), '') : '';
  const filteredCustomCss = stripLegacyQuotaUserBlocks(rawCustomCss, 'css');
  const customCss = filteredCustomCss.text;

  const i18nCustomSlot =
    installedLocale === 'none' || SAFE_MODE
      ? {
          packLayer: { terms: {}, byZh: {}, byEn: {} },
          overrideLayer: { terms: {}, byZh: {}, byEn: {} },
          terms: {},
          byZh: {},
          byEn: {},
          packFiles: [],
          parseErrors: [],
          customEntryCount: 0
        }
      : loadStructuredUserI18nSlot();
  const userOverrideDict = i18nCustomSlot.byEn;
  const i18nOverrideKeys = Object.keys(userOverrideDict);

  // Pass pure Chuanban core/i18n.json as `i18nDict` so runtime's 4-layer Onion evaluator
  // (`Official -> Chuanban Core -> user/i18n/*.json Packs -> user/i18n.override.json`) never loses
  // Chuanban's original translations when matching `byZh` against screen text (`P0-1` + `P1-1`).
  const coreDictOnly =
    installedLocale === 'none' ? {} : readJsonSafe(path.join(CORE_DIR, 'i18n.json'), {});
  const mergedDict = coreDictOnly;

  const rawCustomJs = !SAFE_MODE && modules.customJs ? readTextSafe(path.join(USER_DIR, 'custom.js'), '') : '';
  const filteredCustomJs = stripLegacyQuotaUserBlocks(rawCustomJs, 'js');
  const customJs = filteredCustomJs.text;
  if (filteredCustomCss.removed > 0 || filteredCustomJs.removed > 0) {
    const noticeKey = `${filteredCustomCss.removed}:${filteredCustomJs.removed}`;
    if (rebuildBundleIfNeeded._lastLegacyQuotaNotice !== noticeKey) {
      rebuildBundleIfNeeded._lastLegacyQuotaNotice = noticeKey;
      const noticeMsg = `[Daemon] Ignored legacy user/custom quota block(s) in memory (css=${filteredCustomCss.removed}, js=${filteredCustomJs.removed}) to prevent conflict with built-in quota card. Run "node install.mjs install" to back up and permanently clean user/custom.*.`;
      console.warn(noticeMsg);
      try {
        if (typeof logDaemonEvent === 'function') logDaemonEvent(`WARN ${noticeMsg}`);
      } catch {}
    }
  } else {
    rebuildBundleIfNeeded._lastLegacyQuotaNotice = null;
  }
  const runtimeTemplate = readTextSafe(path.join(CORE_DIR, 'runtime.js'), '');
  const installedEditors = editorsState.publicList;

  const { i18n: _omitI18nFromHash, ...hashModules } = modules;
  const hash = crypto
    .createHash('sha256')
    .update(String(enabled))
    .update(runtimeTemplate)
    .update(baseCss)
    .update(customCss)
    .update(JSON.stringify(mergedDict))
    .update(customJs)
    .update(
      JSON.stringify({
        installedLocale,
        i18nPolish,
        i18nOverrideKeys,
        i18nCustomSlot,
        userThemesSlot: {
          themes: userThemesSlot.themes,
          parseErrors: userThemesSlot.parseErrors,
          wallpaperDigests: userThemesSlot.wallpaperDigests
        },
        metricsMode,
        tokenPricing,
        modules: hashModules,
        themeVars,
        darkThemeVars,
        selectors: activeConfig.selectors,
        hostThemeMode,
        installedEditors,
        amarkInstalled: amarkState.installed,
        tokenSidecarInstalled,
        tokenIconStyle: normalizeTokenIconStyleValue(userCfg.tokenIconStyle),
        quotaBarSmartRefresh
      })
    )
    .digest('hex')
    .slice(0, 8);

  syncQuotaSmartRefreshGateState();

  if (!fromUiPersist && enabled) {
    if (prevActivePreset && preset !== prevActivePreset) {
      broadcastPresetToTargets('light', preset, null);
    }
    if (prevActiveDarkPreset && darkPreset !== prevActiveDarkPreset) {
      broadcastPresetToTargets('dark', darkPreset, null);
    }
    if (prevActiveI18nEnabled !== null && (modules.i18n !== false) !== prevActiveI18nEnabled) {
      broadcastUiLangToTargets(modules.i18n === false ? 'en' : 'target', null);
    }
    if (prevActiveI18nPolish !== null && i18nPolish !== prevActiveI18nPolish) {
      broadcastI18nPolishToTargets(i18nPolish, null);
    }
    if (prevActiveQuotaBarEnabled !== null && (modules.quotaBar === true) !== prevActiveQuotaBarEnabled) {
      broadcastQuotaBarEnabledToTargets(modules.quotaBar === true, null);
    }
    if (prevActiveQuotaSmartRefresh !== null && quotaBarSmartRefresh !== prevActiveQuotaSmartRefresh) {
      broadcastQuotaSmartRefreshToTargets(quotaBarSmartRefresh, null);
    }
  }

  const channelTag = channel === 'insiders' ? 'insiders' : 'stable';
  cachedPatchVersion = `${BASE_VERSION}-${channelTag}-${hash}`;

  const RE_STRIP_TA_CSS = /\/\* __AG_TOKEN_ANALYTICS_CSS_START__ \*\/[\s\S]*?\/\* __AG_TOKEN_ANALYTICS_CSS_END__ \*\//g;
  const RE_STRIP_TA_JS = /\/\* __AG_TOKEN_ANALYTICS_JS_START__ \*\/[\s\S]*?\/\* __AG_TOKEN_ANALYTICS_JS_END__ \*\//g;
  const RE_STRIP_CM_CSS = /\/\* __AG_CONTEXT_MENU_CSS_START__ \*\/[\s\S]*?\/\* __AG_CONTEXT_MENU_CSS_END__ \*\//g;
  const RE_STRIP_CM_JS = /\/\* __AG_CONTEXT_MENU_JS_START__ \*\/[\s\S]*?\/\* __AG_CONTEXT_MENU_JS_END__ \*\//g;
  const RE_STRIP_PERF_SHIELD_CSS = /\/\* __AG_PERF_SHIELD_CSS_START__ \*\/[\s\S]*?\/\* __AG_PERF_SHIELD_CSS_END__ \*\//g;
  const RE_STRIP_PERF_SHIELD_CONTAIN_CSS =
    /\/\* __AG_PERF_SHIELD_CONTAIN_START__ \*\/[\s\S]*?\/\* __AG_PERF_SHIELD_CONTAIN_END__ \*\//g;

  let cssPrePerf = modules.perfShield === false ? baseCss.replace(RE_STRIP_PERF_SHIELD_CSS, '') : baseCss;
  if (modules.perfShield === false || modules.perfShieldContain !== true) {
    cssPrePerf = cssPrePerf.replace(RE_STRIP_PERF_SHIELD_CONTAIN_CSS, '');
  }
  const optimizedBaseCss = optimizeCssForBlinkBuckets(cssPrePerf, process.platform);

  let pageCss = modules.tokenAnalytics ? optimizedBaseCss : optimizedBaseCss.replace(RE_STRIP_TA_CSS, '');
  let pageRuntime = modules.tokenAnalytics
    ? runtimeTemplate
    : runtimeTemplate.replace(RE_STRIP_TA_JS, '  cleanupTokenAnalyticsDom();');
  if (modules.contextMenu === false) {
    pageCss = pageCss.replace(RE_STRIP_CM_CSS, '');
    pageRuntime = pageRuntime.replace(RE_STRIP_CM_JS, '  cleanupContextMenuDom();');
  }

  const tokenIconStyle = normalizeTokenIconStyleValue(userCfg.tokenIconStyle);
  activeConfig.tokenIconStyle = tokenIconStyle;
  const bootPayload = {
    version: cachedPatchVersion,
    platform: process.platform,
    hostThemeMode,
    enabled,
    preset,
    darkPreset,
    installedLocale,
    i18nPolish,
    tokenIconStyle,
    quotaBarSmartRefresh,
    cssText: pageCss,
    customCss,
    themeVars,
    darkThemeVars,
    i18nDict: mergedDict,
    i18nOverrideKeys,
    i18nCustomSlot,
    userThemesSlot,
    modules,
    installedEditors,
    amarkInstalled: amarkState.installed,
    tokenSidecarInstalled,
    preserveUpdateUiDuringCommit,
    updateStatus: modules.updateCheck !== false && !SAFE_MODE ? getPublicUpdateStatus() : null,
    tokenPricing,
    selectors: activeConfig.selectors,
    config: {
      enabled,
      channel,
      preset,
      darkPreset,
      installedLocale,
      i18nPolish,
      tokenIconStyle,
      quotaBarSmartRefresh,
      contextLimit,
      contextLimitOverride,
      modules,
      themeVars,
      darkThemeVars
    },
    customJs
  };

  cachedInjectScript = pageRuntime.replace('})(__AG_BOOT_PAYLOAD__);', () => `})(${JSON.stringify(bootPayload)});`);

  // Swarm 等跨进程子 iframe 永不承载设置弹窗或顶层右键菜单，固定裁剪对应 CSS+JS 载荷并保持同一 version 哈希
  const iframeCss = optimizedBaseCss.replace(RE_STRIP_TA_CSS, '').replace(RE_STRIP_CM_CSS, '');
  const iframeRuntime = runtimeTemplate.replace(RE_STRIP_TA_JS, '').replace(RE_STRIP_CM_JS, '');
  const iframeModules = Object.assign({}, modules, { tokenAnalytics: false, contextMenu: false, updateCheck: false });
  const iframePayload = Object.assign({}, bootPayload, {
    cssText: iframeCss,
    installedEditors: [],
    updateStatus: null,
    userThemesSlot: {
      themes: userThemesSlot.themes.map(({ scopedCss: _s, wallpapers: _w, ...rest }) => rest),
      wallpaperDataUris: {},
      wallpaperDigests: {},
      parseErrors: [],
      count: userThemesSlot.count
    },
    modules: iframeModules,
    config: Object.assign({}, bootPayload.config, { modules: iframeModules })
  });
  cachedIframeInjectScript = iframeRuntime.replace(
    '})(__AG_BOOT_PAYLOAD__);',
    () => `})(${JSON.stringify(iframePayload)});`
  );
  if (transientEmptyCustomI18nFiles.size > 0 || transientEmptyUserThemeFiles.size > 0) {
    // Force the next daemon poll tick to re-enter `rebuildBundleIfNeeded` so an intentional 0-byte
    // empty file clears LKG on tick 2 (instead of getting stuck forever behind unchanged `mtime:0`!).
    cachedBundleSig = '__pending_empty_i18n_confirm__';
    if (!fromUiPersist && prevPatchVersion && cachedPatchVersion === prevPatchVersion) {
      return false;
    }
    return true;
  }
  cachedBundleSig = sig;
  return true;
}

// ============================================================================
// 3. 单实例 PID 锁与协作式所有权围栏（防跨周期陈旧锁自杀、防跨完整性双实例并存）
// ============================================================================
const attachedTargets = new Map();
const targetThemeModes = new Map();
const targetDarkPresets = new Map();
const targetLightPresets = new Map();
const targetMetaMap = new Map();
const skippedNonHostTargets = new Map(); // targetId -> { origin, skippedAt }
const browserWatchers = new Map(); // `${channel}:${port}` -> { ws, wsUrl, port, channel, endpoint, reconnectAfterMs, closing }
const browserWatcherBackoffUntil = new Map(); // `${channel}:${port}` -> timestamp ms
const attachingTargetIds = new Set();
const destroyedWhileAttaching = new Set();

const MY_PROC_START_MS = Math.round(Date.now() - process.uptime() * 1000);
const DAEMON_LOG_FILE = path.join(os.tmpdir(), 'ag-theme-daemon.log');

function logDaemonEvent(msg) {
  try {
    const line = `[${new Date().toISOString()}] [PID ${process.pid}] ${msg}\n`;
    if (fs.existsSync(DAEMON_LOG_FILE)) {
      const st = fs.statSync(DAEMON_LOG_FILE);
      if (st.size > 131072) {
        const buf = fs.readFileSync(DAEMON_LOG_FILE);
        const tail = buf.subarray(Math.max(0, buf.length - 32768));
        fs.writeFileSync(DAEMON_LOG_FILE, Buffer.concat([tail, Buffer.from(line, 'utf8')]));
        return;
      }
    }
    fs.appendFileSync(DAEMON_LOG_FILE, line, 'utf8');
  } catch {}
}

// 记录致命异常（含未处理的 Promise rejection）与非零退出码，便于排查 daemon 意外退出；
// 使用 uncaughtExceptionMonitor 仅旁路观测，不改变 Node 默认的崩溃退出语义（保活任务会按周期重新拉起）
process.on('uncaughtExceptionMonitor', (err, origin) => {
  logDaemonEvent(`FATAL ${origin}: ${err?.stack || err}`);
});
process.on('exit', (code) => {
  if (code) logDaemonEvent(`Process exiting with code ${code}`);
});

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
          `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8`,
          `$gp = Get-Process -Id ${Number(pid)} -ErrorAction SilentlyContinue`,
          `if (-not $gp) { [Console]::Out.WriteLine('STATE=GONE'); exit 0 }`,
          `if ($gp.ProcessName -ne 'node') { [Console]::Out.WriteLine('STATE=NOT_NODE'); exit 0 }`,
          `$ms = try { ([DateTimeOffset]$gp.StartTime).ToUnixTimeMilliseconds() } catch { 0 }`,
          `[Console]::Out.WriteLine("STARTMS=$ms"); [Console]::Out.Flush()`,
          `$cmd = try { (Get-CimInstance Win32_Process -Filter "ProcessId = ${Number(pid)}" -ErrorAction Stop).CommandLine } catch { '' }`,
          `if ([string]::IsNullOrWhiteSpace($cmd)) {`,
          ...buildWin32PebCmdHelperPs(),
          `  $cmd = Get-AgProcCmd ${Number(pid)}`,
          `}`,
          `[Console]::Out.WriteLine("CMD=$cmd")`
        ].join('\n');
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
        // cmdLine 为空（如中完整性探测高完整性 node.exe 或登录风暴期 WMI 超时）：用 Win32 GetProcessTimes 内核创建时间精准比对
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

const pidKey = CLI_CHANNEL || 'default';
const PID_FILE = path.join(os.tmpdir(), `ag-theme-daemon-${pidKey}.pid`);
const MY_PID_PAYLOAD = `${process.pid}\n${MY_PROC_START_MS}`;
let daemonExiting = false;
let pidHealTimer = null;
let pidWatcher = null;

function requestCooperativeStop(targetPid, waitMs = 800) {
  try {
    fs.writeFileSync(PID_FILE, `${targetPid}\nSTOP`, 'utf8');
    const steps = Math.max(1, Math.ceil(waitMs / 50));
    for (let i = 0; i < steps; i++) {
      sleepSync(50);
      if (!fs.existsSync(PID_FILE)) return true;
      if (targetPid > 0) {
        try {
          process.kill(targetPid, 0);
        } catch (err) {
          if (!err || err.code !== 'EPERM') return true;
        }
      }
    }
  } catch {}
  return false;
}

function shutdownDaemon(reason, unlinkStopFile = false) {
  if (daemonExiting) return;
  daemonExiting = true;
  if (pidHealTimer) {
    clearTimeout(pidHealTimer);
    pidHealTimer = null;
  }
  if (pidWatcher) {
    try {
      pidWatcher.close();
    } catch {}
    pidWatcher = null;
  }
  if (unlinkStopFile) {
    try {
      const cur = parsePidFile(PID_FILE);
      if (cur.stopRequested && (cur.pid === 0 || cur.pid === process.pid)) {
        fs.unlinkSync(PID_FILE);
      }
    } catch {}
  }
  logDaemonEvent(reason);
  clearAllAmarkThemeBridgeCaps();
  syncAmarkFocusWatchers([]);
  closeAllBrowserWatchers();
  for (const [, entry] of attachedTargets.entries()) {
    try {
      entry.ws.close();
    } catch {}
  }
  attachedTargets.clear();
  attachingTargetIds.clear();
  destroyedWhileAttaching.clear();
  targetThemeModes.clear();
  targetDarkPresets.clear();
  targetLightPresets.clear();
  targetMetaMap.clear();
  skippedNonHostTargets.clear();
  process.exit(0);
}

function armPidWatcher() {
  if (RUN_ONCE || daemonExiting || pidWatcher) return;
  try {
    if (!fs.existsSync(PID_FILE)) return;
    pidWatcher = fs.watch(PID_FILE, { persistent: false }, () => {
      checkPidFileOwnership();
    });
    pidWatcher.on('error', () => {
      try {
        pidWatcher?.close();
      } catch {}
      pidWatcher = null;
    });
  } catch {
    pidWatcher = null;
  }
}

function checkPidFileOwnership() {
  if (RUN_ONCE || daemonExiting) return;
  try {
    if (!fs.existsSync(PID_FILE)) {
      if (pidWatcher) {
        try {
          pidWatcher.close();
        } catch {}
        pidWatcher = null;
      }
      if (!pidHealTimer) {
        pidHealTimer = setTimeout(() => {
          pidHealTimer = null;
          if (daemonExiting) return;
          try {
            if (!fs.existsSync(PID_FILE)) {
              fs.writeFileSync(PID_FILE, MY_PID_PAYLOAD, 'utf8');
              armPidWatcher();
            } else {
              checkPidFileOwnership();
            }
          } catch {}
        }, 80);
        pidHealTimer.unref?.();
      }
      return;
    }
    const cur = parsePidFile(PID_FILE);
    if (cur.stopRequested && (cur.pid === 0 || cur.pid === process.pid)) {
      shutdownDaemon('Received cooperative STOP signal via PID file; exiting cleanly.', true);
      return;
    }
    if (!cur.stopRequested && cur.pid > 0 && cur.pid !== process.pid) {
      let otherAlive = false;
      try {
        process.kill(cur.pid, 0);
        otherAlive = true;
      } catch (err) {
        if (err && err.code === 'EPERM') otherAlive = true;
      }
      if (otherAlive) {
        shutdownDaemon(`PID lock superseded by newer daemon PID ${cur.pid}; yielding cleanly.`, false);
        return;
      }
      fs.writeFileSync(PID_FILE, MY_PID_PAYLOAD, 'utf8');
      armPidWatcher();
    }
  } catch {}
}

if (!RUN_ONCE) {
  if (KEEP_ALIVE_ONLY) {
    const activeLock = readActiveUpgradeLock();
    if (activeLock.active && activeLock.phase !== 'service_handoff') {
      process.exit(0);
    }
  }
  try {
    let prevPid = 0;
    let prevPidState = 'none';
    if (fs.existsSync(PID_FILE)) {
      const { pid: oldPid, startMs: oldStartMs, stopRequested } = parsePidFile(PID_FILE);
      prevPid = oldPid;
      prevPidState = stopRequested ? 'stop-requested' : 'self-or-empty';
      if (!stopRequested && oldPid > 0 && oldPid !== process.pid) {
        const pidState = checkDaemonPidState(oldPid, oldStartMs);
        prevPidState = pidState;
        if (KEEP_ALIVE_ONLY) {
          if (pidState === 'confirmed' || pidState === 'uncertain') {
            process.exit(0);
          }
        } else if (pidState === 'confirmed') {
          let killed = false;
          try {
            process.kill(oldPid, 'SIGTERM');
            for (let i = 0; i < 8; i++) {
              sleepSync(50);
              try {
                process.kill(oldPid, 0);
              } catch (e) {
                if (!e || e.code !== 'EPERM') {
                  killed = true;
                  break;
                }
              }
            }
          } catch {}
          if (!killed) {
            requestCooperativeStop(oldPid, 1200);
          }
          logDaemonEvent(`Replaced existing daemon PID ${oldPid}.`);
        } else if (pidState === 'uncertain') {
          requestCooperativeStop(oldPid, 350);
          logDaemonEvent(`PID state uncertain for PID ${oldPid}; taking over lock instead of exiting.`);
        }
      }
    }
    fs.writeFileSync(PID_FILE, MY_PID_PAYLOAD, 'utf8');
    armPidWatcher();
    logDaemonEvent(
      `Daemon started (${BASE_VERSION}, ${KEEP_ALIVE_ONLY ? 'via --keep-alive' : 'direct start'}); previous PID ${prevPid || 'none'} [${prevPidState}]`
    );
    const cleanPid = () => {
      cleanupWslSqliteStagingCache();
      if (pidWatcher) {
        try {
          pidWatcher.close();
        } catch {}
        pidWatcher = null;
      }
      try {
        const cur = parsePidFile(PID_FILE);
        if (cur.pid === process.pid && !cur.stopRequested) {
          fs.unlinkSync(PID_FILE);
        }
      } catch {}
    };
    process.on('exit', cleanPid);
    process.on('SIGINT', () => {
      daemonExiting = true;
      closeAllBrowserWatchers();
      cleanPid();
      process.exit(0);
    });
    process.on('SIGTERM', () => {
      daemonExiting = true;
      closeAllBrowserWatchers();
      cleanPid();
      process.exit(0);
    });
  } catch (err) {
    logDaemonEvent(`PID lock init warning: ${err?.message || err}`);
  }
}

// 确认单实例 PID 锁已由本进程持有（或 --once 单次运行）后，异步刷新外部 IDE 缓存并构建注入 bundle
await refreshInstalledExternalEditorsAsync();
rebuildBundleIfNeeded();

// ============================================================================
// 4. SQLite + Protobuf 实时会话指标解析器（读取 ~/.gemini/antigravity/conversations/<id>.db）
// ============================================================================

function parseProtoAll(buf, tolerant = false) {
  const fields = [];
  if (!buf || typeof buf.length !== 'number' || buf.length === 0) return fields;
  let i = 0;
  const n = buf.length;
  while (i < n) {
    let tag = 0;
    let shift = 0;
    while (i < n) {
      const b = buf[i++];
      tag |= (b & 0x7f) << shift;
      if (!(b & 0x80)) break;
      shift += 7;
      if (shift > 35) return fields;
    }
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (fn <= 0 || fn > 10000) break;
    if (wt === 0) {
      let val = 0;
      let m = 1;
      while (i < n) {
        const b = buf[i++];
        val += (b & 0x7f) * m;
        if (!(b & 0x80)) break;
        m *= 128;
        if (m > 2 ** 64) return fields;
      }
      fields.push({ f: fn, w: 0, v: val });
    } else if (wt === 2) {
      let len = 0;
      let s = 0;
      while (i < n) {
        const b = buf[i++];
        len |= (b & 0x7f) << s;
        if (!(b & 0x80)) break;
        s += 7;
        if (s > 35) return fields;
      }
      if (len < 0 || i + len > n) {
        if (tolerant && i < n) {
          fields.push({ f: fn, w: 2, buf: buf.subarray(i), partial: true });
        }
        break;
      }
      fields.push({ f: fn, w: 2, buf: buf.subarray(i, i + len) });
      i += len;
    } else if (wt === 1) {
      if (i + 8 > n) break;
      fields.push({ f: fn, w: 1, buf: buf.subarray(i, i + 8) });
      i += 8;
    } else if (wt === 5) {
      if (i + 4 > n) break;
      fields.push({ f: fn, w: 5, buf: buf.subarray(i, i + 4) });
      i += 4;
    } else {
      break;
    }
  }
  return fields;
}

function parseProto(buf) {
  const out = new Map();
  for (const fld of parseProtoAll(buf, false)) {
    out.set(fld.f, fld.w === 0 ? fld.v : fld.buf);
  }
  return out;
}

function fmtTok(n) {
  if (!n || n <= 0) return '0';
  if (n >= 1000000) return (n / 1000000).toFixed(2) + 'M';
  if (n >= 10000) return Math.round(n / 1000) + 'k';
  if (n >= 1000) return (n / 1000).toFixed(1) + 'k';
  return String(n);
}

function fmtNum(n) {
  return (n || 0).toLocaleString('en-US');
}

const resolvedCascadeDbCache = new Map();
const negativeCascadeWslCache = new Map(); // cacheKey -> expireAtMs
const lastKnownDbStateCache = new Map(); // dbPath -> { dbPath, rawSig, sig }
const UUID_RE = /^[0-9a-f-]{36}$/i;
const DB_FILE_RE = /^([0-9a-f-]{36})\.db$/i;
const textDecoder = new TextDecoder('utf-8', { fatal: false });
const MAX_CHILD_METRICS_CACHE_SIZE = 4096;
const MAX_NO_META_PENDING_IDS = 64;
const LINEAGE_TICK_MAX_OPENS = 45;
const LINEAGE_TICK_MAX_OPENS_UNC = 8;
const LINEAGE_TICK_MAX_MS = 60;
const NO_META_RESCAN_LOCAL_MS = 2500;
const NO_META_RESCAN_UNC_MS = 15000;
const childMetricsCache = new Map(); // dbPath -> { sig, hasData, calls, totalIn, totalCache, totalOut, totalThink, totalResp }
const lineageStateByDir = new Map(); // conversationsDir -> dirState
let zhTitleStatus = { state: 'ok', label: '', detail: '', cmd: '' };

function escapeHtmlSafe(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function setZhTitleStatus(nextState, label = '', detail = '', cmd = '') {
  if (
    zhTitleStatus.state === nextState &&
    zhTitleStatus.label === label &&
    zhTitleStatus.detail === detail &&
    zhTitleStatus.cmd === cmd
  ) {
    return;
  }
  zhTitleStatus = { state: nextState, label, detail, cmd };
  metricsCache.clear();
  lastBestEffortPayloadCache.clear();
  metricsConfigEpoch += 1;
}

function setChildMetricsCache(dbPath, entry) {
  if (childMetricsCache.has(dbPath)) childMetricsCache.delete(dbPath);
  childMetricsCache.set(dbPath, entry);
  if (childMetricsCache.size > MAX_CHILD_METRICS_CACHE_SIZE) {
    const oldestKey = childMetricsCache.keys().next().value;
    if (oldestKey !== undefined) childMetricsCache.delete(oldestKey);
  }
}

function isUncPath(p) {
  if (!p || process.platform !== 'win32') return false;
  return (
    p.startsWith('\\\\wsl.localhost\\') ||
    p.startsWith('\\\\wsl$\\') ||
    p.startsWith('\\\\?\\UNC\\') ||
    p.startsWith('\\\\') ||
    p.startsWith('//wsl')
  );
}

function setBoundedMap(map, key, val, maxEntries = 64) {
  if (map.has(key)) map.delete(key);
  map.set(key, val);
  if (map.size > maxEntries) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) map.delete(oldestKey);
  }
}

function readUtf8(val) {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (val instanceof Uint8Array) return textDecoder.decode(val);
  return '';
}

function getSqliteFileSig(dbPath, { trackUnc = false, uncBudgetMs = 400 } = {}) {
  try {
    const unc = trackUnc && isUncPath(dbPath);
    if (unc && Date.now() < wslUncBackoffUntil) return null;
    const t0 = Date.now();
    const st = fs.statSync(dbPath, { throwIfNoEntry: false });
    markUncSlowIfExceeded(unc, t0, uncBudgetMs);
    if (!st) return null;
    let wst = null;
    if (!unc || Date.now() >= wslUncBackoffUntil) {
      wst = fs.statSync(`${dbPath}-wal`, { throwIfNoEntry: false });
      markUncSlowIfExceeded(unc, t0, uncBudgetMs);
    }
    const baseSig = `${st.mtimeMs}:${st.size}`;
    const walSig = wst ? `${wst.mtimeMs}:${wst.size}` : '0:0';
    return {
      dbPath,
      baseSig,
      walSize: wst ? wst.size || 0 : 0,
      mtimeMs: Math.max(st.mtimeMs || 0, wst ? wst.mtimeMs || 0 : 0),
      sig: `${baseSig}|${walSig}`
    };
  } catch {
    return null;
  }
}

function getDbStatByPath(dbPath) {
  return getSqliteFileSig(dbPath, { trackUnc: false });
}

function resolveConversationDbPath(cascadeId, endpointOrDir) {
  if (!cascadeId || !endpointOrDir) return '';
  if (Array.isArray(endpointOrDir)) {
    const dirs = endpointOrDir.filter(Boolean);
    for (let i = 0; i < dirs.length; i++) {
      const candidate = path.join(dirs[i], `${cascadeId}.db`);
      if (fs.existsSync(candidate)) return candidate;
    }
    return dirs.length > 0 ? path.join(dirs[0], `${cascadeId}.db`) : '';
  }
  if (typeof endpointOrDir === 'string') {
    return path.join(endpointOrDir, `${cascadeId}.db`);
  }

  const primaryDir = endpointOrDir.conversationsDir || '';
  const cacheKey = `${endpointOrDir.channel || 'default'}|${primaryDir}|${cascadeId}`;
  const cachedPath = resolvedCascadeDbCache.get(cacheKey);
  if (cachedPath) {
    const cachedUnc = isUncPath(cachedPath);
    if (cachedUnc && Date.now() < wslUncBackoffUntil) {
      return cachedPath;
    }
    const tCheck = Date.now();
    const exists = fs.existsSync(cachedPath);
    markUncSlowIfExceeded(cachedUnc, tCheck);
    if (exists) {
      return cachedPath;
    }
    resolvedCascadeDbCache.delete(cacheKey);
  }

  const remember = (foundPath) => {
    negativeCascadeWslCache.delete(cacheKey);
    if (resolvedCascadeDbCache.size >= 64) {
      const oldestKey = resolvedCascadeDbCache.keys().next().value;
      if (oldestKey !== undefined) resolvedCascadeDbCache.delete(oldestKey);
    }
    resolvedCascadeDbCache.set(cacheKey, foundPath);
    return foundPath;
  };

  if (primaryDir) {
    const primaryCandidate = path.join(primaryDir, `${cascadeId}.db`);
    if (fs.existsSync(primaryCandidate)) {
      return remember(primaryCandidate);
    }
  }

  const now = Date.now();
  if (
    process.platform === 'win32' &&
    !endpointOrDir.explicitConvDir &&
    endpointOrDir.portFile &&
    now >= wslUncBackoffUntil &&
    (negativeCascadeWslCache.get(cacheKey) || 0) <= now
  ) {
    const t0 = Date.now();
    const wslDirs = resolveWin32WslConversationsDirs(
      endpointOrDir.portFile,
      endpointOrDir.geminiSubDir || '.gemini/antigravity'
    );
    for (let i = 0; i < wslDirs.length; i++) {
      const wslCandidate = path.join(wslDirs[i], `${cascadeId}.db`);
      if (fs.existsSync(wslCandidate)) {
        return remember(wslCandidate);
      }
      if (markUncSlowIfExceeded(true, t0)) break;
    }
    markUncSlowIfExceeded(true, t0);
    const probesStillCold = !RUN_ONCE && cachedRunningWslDistros.probedAt === 0;
    if (!probesStillCold) {
      if (negativeCascadeWslCache.size >= 128) {
        negativeCascadeWslCache.clear();
      }
      negativeCascadeWslCache.set(cacheKey, Date.now() + 10000);
    }
  }

  return primaryDir ? path.join(primaryDir, `${cascadeId}.db`) : '';
}

function getDbState(cascadeId, endpointOrDir) {
  try {
    const dbPath = resolveConversationDbPath(cascadeId, endpointOrDir);
    if (!dbPath) return null;
    const unc = isUncPath(dbPath);
    if (unc && Date.now() < wslUncBackoffUntil) {
      const prev = lastKnownDbStateCache.get(dbPath);
      return prev ? { ...prev, uncDeferred: true } : { dbPath, rawSig: 'unc_deferred', sig: `${dbPath}#unc_deferred`, uncDeferred: true };
    }
    const info = getSqliteFileSig(dbPath, { trackUnc: true });
    if (!info) {
      if (!unc || Date.now() >= wslUncBackoffUntil) {
        lastKnownDbStateCache.delete(dbPath);
      }
      return null;
    }
    const stateObj = {
      dbPath,
      rawSig: info.sig,
      sig: `${dbPath}#${info.sig}`
    };
    setBoundedMap(lastKnownDbStateCache, dbPath, stateObj, 64);
    return stateObj;
  } catch {
    return null;
  }
}

function getDbSignature(cascadeId, endpointOrDir) {
  return getDbState(cascadeId, endpointOrDir)?.sig || null;
}

let wslSqliteTmpSeq = 0;
let sqliteUriSupported = null;
let wslOrphanTmpSwept = false;
const wslSqliteStagingCache = new Map(); // dbPath -> { tmpBase, baseSig, lastUsedMs }
const MAX_WSL_STAGING_ENTRIES = 6;

function sweepOrphanWslStagingFilesOnce() {
  if (wslOrphanTmpSwept || process.platform !== 'win32') return;
  wslOrphanTmpSwept = true;
  try {
    const tmpDir = os.tmpdir();
    const now = Date.now();
    for (const name of fs.readdirSync(tmpDir)) {
      if (!name.startsWith('ag-wsl-sqlite-') || name.startsWith(`ag-wsl-sqlite-${process.pid}-`)) continue;
      const full = path.join(tmpDir, name);
      try {
        const st = fs.statSync(full, { throwIfNoEntry: false });
        if (st && now - (st.mtimeMs || 0) > 7200000) {
          fs.rmSync(full, { force: true });
        }
      } catch {}
    }
  } catch {}
}

function removeWslStagingEntry(dbPath) {
  const ent = wslSqliteStagingCache.get(dbPath);
  if (!ent) return;
  wslSqliteStagingCache.delete(dbPath);
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      fs.rmSync(`${ent.tmpBase}${suffix}`, { force: true });
    } catch {}
  }
}

function cleanupWslSqliteStagingCache() {
  for (const key of [...wslSqliteStagingCache.keys()]) {
    removeWslStagingEntry(key);
  }
}

function canUseSqliteFileUri() {
  if (sqliteUriSupported !== null) return sqliteUriSupported;
  if (!DatabaseSync) return false;
  let probeDb = null;
  try {
    // Node >= 22.15 / 24 启用 SQLITE_OPEN_URI 时 file::memory: 零磁盘 I/O 秒开；Node 22.13~22.14 未启用时立即失败且 readOnly 绝不落盘建文件
    probeDb = new DatabaseSync('file::memory:', { readOnly: true });
    sqliteUriSupported = true;
  } catch {
    sqliteUriSupported = false;
  } finally {
    try {
      probeDb?.close();
    } catch {}
  }
  return sqliteUriSupported;
}

function buildSqliteImmutableUncUri(uncDbPath) {
  let normalized = String(uncDbPath || '').replace(/\\/g, '/');
  if (normalized.startsWith('//?/UNC/')) {
    normalized = '//' + normalized.slice(8);
  }
  const encoded = normalized
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  return `file://${encoded}?immutable=1`;
}

function withReadOnlyDb(dbPath, timeoutMs, fn, { bypassStagingLru = false } = {}) {
  if (!isUncPath(dbPath)) {
    const db = new DatabaseSync(dbPath, { readOnly: true, timeout: timeoutMs });
    try {
      return fn(db);
    } finally {
      try {
        db.close();
      } catch {}
    }
  }

  const walPath = `${dbPath}-wal`;
  let baseSig = '';
  let hasActiveWal = false;
  try {
    const st = fs.statSync(dbPath, { throwIfNoEntry: false });
    if (st) baseSig = `${st.mtimeMs}:${st.size}`;
    const wst = fs.statSync(walPath, { throwIfNoEntry: false });
    hasActiveWal = Boolean(wst && wst.size > 0);
  } catch {}

  if (!hasActiveWal && canUseSqliteFileUri()) {
    let immDb = null;
    try {
      immDb = new DatabaseSync(buildSqliteImmutableUncUri(dbPath), { readOnly: true, timeout: timeoutMs });
      const out = fn(immDb);
      immDb.close();
      immDb = null;
      return out;
    } catch (immErr) {
      try {
        immDb?.close();
      } catch {}
      const msg = String(immErr?.message || '');
      if (/no such table/i.test(msg)) {
        throw immErr;
      }
    }
  }

  // 活跃 WAL 流式会话主库副本按 baseSig 缓存复用（O(1) LRU）：主库未发生 checkpoint 时每拍仅拷贝轻量 -wal，消除每 2.5s 跨 P9 拷贝数十 MB 主库；
  // 批量 Token 统计传 bypassStagingLru=true，可复用已有副本但绝不挤占实时胶囊专用的 6 个缓存槽位。
  sweepOrphanWslStagingFilesOnce();
  let staged = baseSig ? wslSqliteStagingCache.get(dbPath) : null;
  let tmpBase = '';
  let reuseStaged = false;
  let stagedInCache = false;
  const shouldStageInLru = Boolean(baseSig && !bypassStagingLru && hasActiveWal);
  if (staged && staged.baseSig === baseSig && fs.existsSync(staged.tmpBase)) {
    tmpBase = staged.tmpBase;
    staged.lastUsedMs = Date.now();
    wslSqliteStagingCache.delete(dbPath);
    wslSqliteStagingCache.set(dbPath, staged);
    reuseStaged = true;
    stagedInCache = true;
  } else if (!shouldStageInLru) {
    if (!bypassStagingLru && staged) removeWslStagingEntry(dbPath);
    wslSqliteTmpSeq = (wslSqliteTmpSeq + 1) % 1000000;
    tmpBase = path.join(os.tmpdir(), `ag-wsl-sqlite-${process.pid}-${wslSqliteTmpSeq}.db`);
  } else {
    if (staged) removeWslStagingEntry(dbPath);
    while (wslSqliteStagingCache.size >= MAX_WSL_STAGING_ENTRIES) {
      const oldestKey = wslSqliteStagingCache.keys().next().value;
      if (!oldestKey) break;
      removeWslStagingEntry(oldestKey);
    }
    wslSqliteTmpSeq = (wslSqliteTmpSeq + 1) % 1000000;
    tmpBase = path.join(os.tmpdir(), `ag-wsl-sqlite-${process.pid}-${wslSqliteTmpSeq}.db`);
  }

  let tmpDb = null;
  let copySucceeded = reuseStaged;
  try {
    for (const suffix of ['-wal', '-shm']) {
      try {
        fs.rmSync(`${tmpBase}${suffix}`, { force: true });
      } catch {}
    }
    if (!reuseStaged) {
      fs.copyFileSync(dbPath, tmpBase);
      copySucceeded = true;
      if (shouldStageInLru) {
        wslSqliteStagingCache.set(dbPath, { tmpBase, baseSig, lastUsedMs: Date.now() });
        stagedInCache = true;
      }
    }
    if (hasActiveWal) {
      try {
        fs.copyFileSync(walPath, `${tmpBase}-wal`);
        if (reuseStaged) {
          const postSt = fs.statSync(dbPath, { throwIfNoEntry: false });
          const postSig = postSt ? `${postSt.mtimeMs}:${postSt.size}` : '';
          if (postSig && postSig !== baseSig) {
            // 拷贝 -wal 瞬间恰好发生 SQLite checkpoint，重拷最新主库保证主库与 WAL 一致
            fs.copyFileSync(dbPath, tmpBase);
            baseSig = postSig;
            wslSqliteStagingCache.set(dbPath, { tmpBase, baseSig, lastUsedMs: Date.now() });
            stagedInCache = true;
          }
        }
      } catch (walErr) {
        if (walErr?.code === 'ENOENT') {
          // 拷贝瞬间 -wal 已被 checkpoint 回收，重拷最新主库即可获得完整数据
          fs.copyFileSync(dbPath, tmpBase);
          const postSt = fs.statSync(dbPath, { throwIfNoEntry: false });
          baseSig = postSt ? `${postSt.mtimeMs}:${postSt.size}` : '';
          if (baseSig && reuseStaged) {
            wslSqliteStagingCache.set(dbPath, { tmpBase, baseSig, lastUsedMs: Date.now() });
            stagedInCache = true;
          } else if (stagedInCache) {
            wslSqliteStagingCache.delete(dbPath);
            stagedInCache = false;
          }
        } else {
          throw walErr;
        }
      }
    }
    tmpDb = new DatabaseSync(tmpBase, { readOnly: true, timeout: timeoutMs });
    let fnOpened = true;
    try {
      return fn(tmpDb);
    } catch (fnErr) {
      if (stagedInCache && /malformed|not a database|disk i\/o/i.test(String(fnErr?.message || ''))) {
        removeWslStagingEntry(dbPath);
        stagedInCache = false;
        copySucceeded = false;
      }
      fnOpened = false;
      throw fnErr;
    } finally {
      void fnOpened;
    }
  } catch (err) {
    if (stagedInCache && !tmpDb) {
      removeWslStagingEntry(dbPath);
      stagedInCache = false;
    }
    if (!tmpDb) {
      copySucceeded = false;
    }
    throw err;
  } finally {
    try {
      tmpDb?.close();
    } catch {}
    // 每次关闭后必删 -wal 与 -shm 以防下一拍 WAL 索引错位；若未纳入 baseSig 复用则一并删主库
    const suffixesToClean = copySucceeded && baseSig && stagedInCache ? ['-wal', '-shm'] : ['', '-wal', '-shm'];
    for (const suffix of suffixesToClean) {
      try {
        fs.rmSync(`${tmpBase}${suffix}`, { force: true });
      } catch {}
    }
  }
}

function readTrajectoryLineage(dbPath) {
  try {
    return withReadOnlyDb(
      dbPath,
      20,
      (db) => {
        const row = db.prepare('SELECT data FROM trajectory_metadata_blob LIMIT 1').get();
        if (!row || !row.data) {
          return { ok: true, hasMeta: false, parentId: '', rootId: '' };
        }
        const meta = parseProto(row.data);
        const parentId = readUtf8(meta.get(5)).trim();
        const rootId = readUtf8(meta.get(6)).trim();
        return { ok: true, hasMeta: true, parentId, rootId };
      },
      { bypassStagingLru: true }
    );
  } catch (err) {
    const msg = String(err?.message || '');
    if (/no such table/i.test(msg)) {
      return { ok: true, hasMeta: false, parentId: '', rootId: '' };
    }
    if (isUncPath(dbPath) && /locked|busy|malformed|disk i\/o|ebusy|eacces|enoent/i.test(msg)) {
      return { ok: false, error: err };
    }
    if (!/locked|busy/i.test(msg)) {
      return { ok: true, hasMeta: false, permanentInvalid: true, parentId: '', rootId: '' };
    }
    return { ok: false, error: err };
  }
}

function addAdjacencyEdge(map, key, childId) {
  if (!key || !childId || key === childId) return;
  let set = map.get(key);
  if (!set) {
    set = new Set();
    map.set(key, set);
  }
  set.add(childId);
}

function removeAdjacencyEdge(map, key, childId) {
  if (!key) return;
  const set = map.get(key);
  if (!set) return;
  set.delete(childId);
  if (set.size === 0) map.delete(key);
}

function setNodeLineage(dirState, uuid, node) {
  const prev = dirState.nodes.get(uuid);
  if (prev) {
    if (prev.parentId && prev.parentId !== node.parentId) {
      removeAdjacencyEdge(dirState.byParent, prev.parentId, uuid);
    }
    if (prev.rootId && prev.rootId !== node.rootId) {
      removeAdjacencyEdge(dirState.byRoot, prev.rootId, uuid);
    }
  }
  dirState.nodes.set(uuid, node);
  if (node.parentId) addAdjacencyEdge(dirState.byParent, node.parentId, uuid);
  if (node.rootId) addAdjacencyEdge(dirState.byRoot, node.rootId, uuid);
}

function deleteNodeLineage(dirState, uuid) {
  const prev = dirState.nodes.get(uuid);
  if (prev) {
    removeAdjacencyEdge(dirState.byParent, prev.parentId, uuid);
    removeAdjacencyEdge(dirState.byRoot, prev.rootId, uuid);
    dirState.nodes.delete(uuid);
  }
  dirState.noMetaPending.delete(uuid);
}

function rememberNoMetaPending(dirState, uuid, statSig) {
  if (dirState.noMetaPending.has(uuid)) dirState.noMetaPending.delete(uuid);
  dirState.noMetaPending.set(uuid, statSig);
  while (dirState.noMetaPending.size > MAX_NO_META_PENDING_IDS) {
    const oldest = dirState.noMetaPending.keys().next().value;
    if (oldest === undefined) break;
    dirState.noMetaPending.delete(oldest);
  }
}

function refreshLineageIndex(conversationsDir) {
  if (!conversationsDir || !DatabaseSync) {
    return { dirState: null, isDraining: false, backoffSkipped: false };
  }
  let dirState = lineageStateByDir.get(conversationsDir);
  if (!dirState) {
    dirState = {
      dirMtimeMs: -1,
      scanningDirMtimeMs: -1,
      dirScanEntries: null,
      dirScanIndex: 0,
      dirSeenIds: null,
      dirScanEnqueued: false,
      lastPendingScanAt: 0,
      unindexedQueue: [],
      unindexedSet: new Set(),
      noMetaPending: new Map(),
      nodes: new Map(),
      byParent: new Map(),
      byRoot: new Map()
    };
    lineageStateByDir.set(conversationsDir, dirState);
  }

  const unc = isUncPath(conversationsDir);
  const nowMs = Date.now();
  if (unc && nowMs < wslUncBackoffUntil) {
    return {
      dirState,
      isDraining: Boolean(dirState.dirScanEntries || dirState.unindexedQueue.length > 0),
      backoffSkipped: true
    };
  }

  const tDirStat = Date.now();
  const dirSt = fs.statSync(conversationsDir, { throwIfNoEntry: false });
  if (markUncSlowIfExceeded(unc, tDirStat, 1200)) {
    return {
      dirState,
      isDraining: Boolean(dirState.dirScanEntries || dirState.unindexedQueue.length > 0),
      backoffSkipped: true
    };
  }
  if (!dirSt || !dirSt.isDirectory()) {
    return { dirState, isDraining: false, backoffSkipped: false };
  }

  const dirChanged = dirSt.mtimeMs !== dirState.dirMtimeMs && dirSt.mtimeMs !== dirState.scanningDirMtimeMs;
  let backoffSkipped = false;
  let sliceDeferred = false;

  if (dirChanged) {
    let entries;
    const tReaddir = Date.now();
    try {
      entries = fs.readdirSync(conversationsDir);
    } catch {
      if (markUncSlowIfExceeded(unc, tReaddir, 1500)) {
        backoffSkipped = true;
      }
      return {
        dirState,
        isDraining: Boolean(dirState.dirScanEntries || dirState.unindexedQueue.length > 0),
        backoffSkipped
      };
    }
    if (markUncSlowIfExceeded(unc, tReaddir, 1500)) {
      return {
        dirState,
        isDraining: Boolean(dirState.dirScanEntries || dirState.unindexedQueue.length > 0),
        backoffSkipped: true
      };
    }
    dirState.scanningDirMtimeMs = dirSt.mtimeMs;
    dirState.dirScanEntries = entries;
    dirState.dirScanIndex = 0;
    dirState.dirSeenIds = new Set();
    dirState.dirScanEnqueued = false;
  }

  if (Array.isArray(dirState.dirScanEntries)) {
    const entries = dirState.dirScanEntries;
    const seenIds = dirState.dirSeenIds || (dirState.dirSeenIds = new Set());
    const tStatSliceStart = Date.now();
    const statSliceBudgetMs = unc ? 120 : 400;
    let statsInSlice = 0;

    while (dirState.dirScanIndex < entries.length) {
      if (unc && Date.now() < wslUncBackoffUntil) {
        backoffSkipped = true;
        break;
      }
      if (statsInSlice > 0 && Date.now() - tStatSliceStart >= statSliceBudgetMs) {
        sliceDeferred = true;
        break;
      }
      const entryName = entries[dirState.dirScanIndex++];
      const m = entryName.match(DB_FILE_RE);
      if (!m) continue;
      const uuid = m[1];
      seenIds.add(uuid);
      const existingNode = dirState.nodes.get(uuid);
      if (existingNode?.hasMeta === true) continue;
      if (existingNode && !dirState.noMetaPending.has(uuid)) continue;
      if (dirState.unindexedSet.has(uuid)) continue;

      const dbPath = path.join(conversationsDir, entryName);
      const tFileStat = Date.now();
      const statInfo = getDbStatByPath(dbPath);
      statsInSlice += 1;
      if (markUncSlowIfExceeded(unc, tFileStat, 800)) {
        backoffSkipped = true;
        break;
      }
      if (!statInfo) continue;

      if (existingNode && existingNode.statSig === statInfo.sig) continue;
      if (dirState.noMetaPending.has(uuid) && dirState.noMetaPending.get(uuid) === statInfo.sig) {
        continue;
      }
      dirState.unindexedQueue.push({ uuid, dbPath, mtimeMs: statInfo.mtimeMs, statSig: statInfo.sig });
      dirState.unindexedSet.add(uuid);
      dirState.dirScanEnqueued = true;
    }

    if (!backoffSkipped && !sliceDeferred && dirState.dirScanIndex >= entries.length) {
      for (const existingId of Array.from(dirState.nodes.keys())) {
        if (!seenIds.has(existingId)) {
          deleteNodeLineage(dirState, existingId);
        }
      }
      if (dirState.unindexedQueue.length > 0) {
        const nextQueue = [];
        for (let i = 0; i < dirState.unindexedQueue.length; i++) {
          const item = dirState.unindexedQueue[i];
          if (seenIds.has(item.uuid)) {
            nextQueue.push(item);
          } else {
            dirState.unindexedSet.delete(item.uuid);
          }
        }
        if (dirState.dirScanEnqueued || nextQueue.length !== dirState.unindexedQueue.length) {
          nextQueue.sort((a, b) => b.mtimeMs - a.mtimeMs);
        }
        dirState.unindexedQueue = nextQueue;
      }
      dirState.dirScanEntries = null;
      dirState.dirScanIndex = 0;
      dirState.dirSeenIds = null;
      dirState.dirScanEnqueued = false;
    } else if (dirState.dirScanEnqueued && dirState.unindexedQueue.length > 1) {
      dirState.unindexedQueue.sort((a, b) => b.mtimeMs - a.mtimeMs);
      dirState.dirScanEnqueued = false;
    }
  } else if (dirState.unindexedQueue.length === 0) {
    const pendingRescanMs = unc ? NO_META_RESCAN_UNC_MS : NO_META_RESCAN_LOCAL_MS;
    if (dirState.noMetaPending.size > 0 && nowMs - dirState.lastPendingScanAt >= pendingRescanMs) {
      dirState.lastPendingScanAt = nowMs;
      const newlyChanged = [];
      const tPendingSlice = Date.now();
      let pendingStats = 0;
      for (const [uuid, prevSig] of Array.from(dirState.noMetaPending.entries())) {
        if (unc && Date.now() < wslUncBackoffUntil) {
          backoffSkipped = true;
          break;
        }
        if (unc && pendingStats > 0 && Date.now() - tPendingSlice >= 120) {
          sliceDeferred = true;
          break;
        }
        if (dirState.nodes.get(uuid)?.hasMeta) {
          dirState.noMetaPending.delete(uuid);
          continue;
        }
        const dbPath = path.join(conversationsDir, `${uuid}.db`);
        const tFileStat = Date.now();
        const statInfo = getDbStatByPath(dbPath);
        pendingStats += 1;
        if (markUncSlowIfExceeded(unc, tFileStat, 800)) {
          backoffSkipped = true;
          break;
        }
        if (!statInfo) {
          dirState.noMetaPending.delete(uuid);
          continue;
        }
        if (statInfo.sig !== prevSig && !dirState.unindexedSet.has(uuid)) {
          newlyChanged.push({ uuid, dbPath, mtimeMs: statInfo.mtimeMs, statSig: statInfo.sig });
          dirState.unindexedSet.add(uuid);
        } else if (statInfo.sig === prevSig && nowMs - statInfo.mtimeMs >= 300000) {
          // 超过 5 分钟仍未写入 trajectory_metadata 的历史空库移出高频轮询队列（后续若产生新 -wal 仍由 dirChanged 自动捕获）
          dirState.noMetaPending.delete(uuid);
        }
      }
      if (newlyChanged.length > 0) {
        newlyChanged.sort((a, b) => b.mtimeMs - a.mtimeMs);
        dirState.unindexedQueue.push(...newlyChanged);
      }
    }
  }

  if (dirState.unindexedQueue.length === 0) {
    if (!backoffSkipped && !dirState.dirScanEntries && dirState.scanningDirMtimeMs >= 0) {
      dirState.dirMtimeMs = dirState.scanningDirMtimeMs;
    }
    return { dirState, isDraining: Boolean(dirState.dirScanEntries), backoffSkipped };
  }

  if (backoffSkipped || (unc && Date.now() < wslUncBackoffUntil)) {
    return {
      dirState,
      isDraining: Boolean(dirState.dirScanEntries || dirState.unindexedQueue.length > 0),
      backoffSkipped: true
    };
  }

  if (unc && Date.now() - nowMs >= 140) {
    return {
      dirState,
      isDraining: true,
      backoffSkipped: false
    };
  }

  const tPerfStart = performance.now();
  const maxTickOpens = unc ? 4 : LINEAGE_TICK_MAX_OPENS;
  const maxTickSliceMs = unc ? 160 : LINEAGE_TICK_MAX_MS;
  let opens = 0;
  let qIdx = 0;
  const busyRetry = [];

  while (qIdx < dirState.unindexedQueue.length) {
    if (opens > 0 && (opens >= maxTickOpens || performance.now() - tPerfStart >= maxTickSliceMs)) {
      break;
    }
    if (unc && Date.now() < wslUncBackoffUntil) {
      backoffSkipped = true;
      break;
    }
    const item = dirState.unindexedQueue[qIdx++];
    dirState.unindexedSet.delete(item.uuid);
    opens += 1;
    const tOpen = Date.now();
    const res = readTrajectoryLineage(item.dbPath);
    if (markUncSlowIfExceeded(unc, tOpen, 1500)) {
      backoffSkipped = true;
    }
    if (res.ok) {
      if (res.hasMeta) {
        dirState.noMetaPending.delete(item.uuid);
        setNodeLineage(dirState, item.uuid, {
          hasMeta: true,
          parentId: res.parentId,
          rootId: res.rootId,
          statSig: item.statSig
        });
      } else {
        setNodeLineage(dirState, item.uuid, {
          hasMeta: false,
          parentId: '',
          rootId: '',
          statSig: item.statSig
        });
        if (!res.permanentInvalid && Date.now() - item.mtimeMs < 300000) {
          rememberNoMetaPending(dirState, item.uuid, item.statSig);
          dirState.lastPendingScanAt = Date.now();
        } else {
          dirState.noMetaPending.delete(item.uuid);
        }
      }
    } else {
      busyRetry.push(item);
      dirState.unindexedSet.add(item.uuid);
    }
    if (backoffSkipped) break;
  }

  if (qIdx > 0 || busyRetry.length > 0) {
    const remaining = dirState.unindexedQueue.slice(qIdx);
    if (busyRetry.length > 0) {
      remaining.push(...busyRetry);
    }
    dirState.unindexedQueue = remaining;
  }

  if (!dirState.dirScanEntries && dirState.unindexedQueue.length === 0 && !backoffSkipped && dirState.scanningDirMtimeMs >= 0) {
    dirState.dirMtimeMs = dirState.scanningDirMtimeMs;
  }

  return {
    dirState,
    isDraining: Boolean(dirState.dirScanEntries || dirState.unindexedQueue.length > 0),
    backoffSkipped
  };
}

function findDescendantIds(cascadeId, dirState) {
  if (!dirState) return [];
  const visited = new Set([cascadeId]);
  const queue = [];

  const selfNode = dirState.nodes.get(cascadeId);
  if (!selfNode || !selfNode.parentId) {
    const rootSet = dirState.byRoot.get(cascadeId);
    if (rootSet) {
      for (const id of rootSet) {
        if (id === cascadeId || visited.has(id)) continue;
        visited.add(id);
        queue.push(id);
      }
    }
  }

  const directSet = dirState.byParent.get(cascadeId);
  if (directSet) {
    for (const id of directSet) {
      if (id === cascadeId || visited.has(id)) continue;
      visited.add(id);
      queue.push(id);
    }
  }

  let qi = 0;
  while (qi < queue.length) {
    const curId = queue[qi++];
    const nextSet = dirState.byParent.get(curId);
    if (!nextSet) continue;
    for (const id of nextSet) {
      if (id === cascadeId || visited.has(id)) continue;
      visited.add(id);
      queue.push(id);
    }
  }

  queue.sort();
  return queue;
}

function getCompositeChildSnapshot(cascadeId, conversationsDir, parentSig = '') {
  if (!cascadeId || !UUID_RE.test(cascadeId) || !conversationsDir) {
    return {
      conversationsDir: '',
      descendantIds: [],
      childSigs: new Map(),
      isDraining: false,
      partialStale: false,
      sig: parentSig
    };
  }

  const { dirState, isDraining, backoffSkipped } = refreshLineageIndex(conversationsDir);
  const descendantIds = findDescendantIds(cascadeId, dirState);
  const childSigs = new Map();
  const childSigParts = [];
  let partialStale = Boolean(backoffSkipped);
  const unc = isUncPath(conversationsDir);
  const t0 = Date.now();

  if (unc && Date.now() < wslUncBackoffUntil) {
    partialStale = true;
    for (let i = 0; i < descendantIds.length; i++) {
      const cid = descendantIds[i];
      const prev = childMetricsCache.get(path.join(conversationsDir, `${cid}.db`))?.sig || '';
      childSigs.set(cid, prev || 'unc_deferred');
      childSigParts.push(`${cid}=${prev || '0:0|0:0'}`);
    }
  } else {
    let childStatCount = 0;
    for (let i = 0; i < descendantIds.length; i++) {
      const cid = descendantIds[i];
      if (unc && (Date.now() < wslUncBackoffUntil || (childStatCount > 0 && Date.now() - t0 >= 160))) {
        partialStale = true;
        const prev = childMetricsCache.get(path.join(conversationsDir, `${cid}.db`))?.sig || '';
        childSigs.set(cid, prev || 'unc_deferred');
        childSigParts.push(`${cid}=${prev || '0:0|0:0'}`);
        continue;
      }
      const tChildStat = Date.now();
      const statInfo = getDbStatByPath(path.join(conversationsDir, `${cid}.db`));
      childStatCount += 1;
      if (markUncSlowIfExceeded(unc, tChildStat, 800)) {
        partialStale = true;
      }
      childSigs.set(cid, statInfo ? statInfo.sig : 'missing');
      childSigParts.push(`${cid}=${statInfo ? statInfo.sig : '0:0|0:0'}`);
    }
  }

  const childSigSummary =
    childSigParts.length > 0
      ? `${childSigParts.length}:${crypto.createHash('sha1').update(childSigParts.join(',')).digest('hex').slice(0, 16)}`
      : '';
  const uncBackoffActive = Boolean(unc && Date.now() < wslUncBackoffUntil);
  return {
    conversationsDir,
    descendantIds,
    childSigs,
    isDraining: Boolean(isDraining),
    partialStale,
    uncBackoffActive,
    sig: `${parentSig}|children:${childSigSummary}${isDraining ? '|draining' : ''}${partialStale ? '|stale' : ''}`
  };
}

function loadChildScalarMetrics(childId, conversationsDir, knownStatSig = null, allowUncachedOpen = true) {
  if (knownStatSig === 'missing') return { exists: false };
  const dbPath = path.join(conversationsDir, `${childId}.db`);
  const cached = childMetricsCache.get(dbPath);
  if (knownStatSig === 'unc_deferred') {
    return { exists: true, deferred: true, staleMetrics: cached || null };
  }
  if (!knownStatSig && !allowUncachedOpen) {
    return cached ? { exists: true, deferred: true, staleMetrics: cached } : { exists: true, deferred: true, staleMetrics: null };
  }
  const sig = knownStatSig || getDbStatByPath(dbPath)?.sig || '';
  if (!sig) return { exists: false };

  if (cached && cached.sig === sig) {
    setChildMetricsCache(dbPath, cached);
    return { exists: true, fromCache: true, metrics: cached };
  }
  if (!allowUncachedOpen) {
    return { exists: true, deferred: true, staleMetrics: cached || null };
  }

  try {
    return withReadOnlyDb(dbPath, 20, (db) => {
      const rows = db.prepare('SELECT idx, data FROM gen_metadata ORDER BY idx ASC').all();
      let calls = 0;
      let totalIn = 0;
      let totalCache = 0;
      let totalOut = 0;
      let totalThink = 0;
      let totalResp = 0;
      for (let i = 0; i < rows.length; i++) {
        const p = parseGenMetadataRow(rows[i]);
        if (p.ctx > 0 || p.outTok > 0) {
          calls += 1;
          totalIn += p.inTok;
          totalCache += p.cacheRead;
          totalOut += p.outTok;
          totalThink += p.thinkTok;
          totalResp += p.respTok;
        }
      }
      const entry = {
        sig,
        hasData: calls > 0,
        calls,
        totalIn,
        totalCache,
        totalOut,
        totalThink,
        totalResp
      };
      setChildMetricsCache(dbPath, entry);
      return { exists: true, fromCache: false, metrics: entry };
    });
  } catch (err) {
    const msg = String(err?.message || '');
    if (
      /locked|busy/i.test(msg) ||
      (isUncPath(dbPath) && /malformed|disk i\/o|ebusy|eacces|enoent/i.test(msg))
    ) {
      return { exists: true, fromCache: false, transientError: true, staleMetrics: cached || null };
    }
    const emptyEntry = {
      sig,
      hasData: false,
      calls: 0,
      totalIn: 0,
      totalCache: 0,
      totalOut: 0,
      totalThink: 0,
      totalResp: 0
    };
    setChildMetricsCache(dbPath, emptyEntry);
    return { exists: true, fromCache: false, metrics: emptyEntry };
  }
}

function extractConvTokensFromBreakdown(buf) {
  if (!(buf instanceof Uint8Array) || buf.length === 0) return null;
  let totalConv = 0;
  let foundAnyGroup = false;
  let pos = 0;
  const readVarint = (b, start, end) => {
    let v = 0;
    let shift = 0;
    let p = start;
    while (p < end) {
      const byte = b[p++];
      v += (byte & 0x7f) * 2 ** shift;
      if ((byte & 0x80) === 0) return [v, p];
      shift += 7;
      if (shift > 53) return [0, end];
    }
    return [v, p];
  };
  while (pos < buf.length) {
    let tag;
    [tag, pos] = readVarint(buf, pos, buf.length);
    const field = tag >>> 3;
    const wire = tag & 7;
    if (wire === 0) {
      [, pos] = readVarint(buf, pos, buf.length);
    } else if (wire === 2) {
      let len;
      [len, pos] = readVarint(buf, pos, buf.length);
      const subEnd = Math.min(buf.length, pos + len);
      if (field === 1) {
        foundAnyGroup = true;
        let gPos = pos;
        let gType = 0;
        let gTok = 0;
        while (gPos < subEnd) {
          let gTag;
          [gTag, gPos] = readVarint(buf, gPos, subEnd);
          const gField = gTag >>> 3;
          const gWire = gTag & 7;
          if (gWire === 0) {
            let gVal;
            [gVal, gPos] = readVarint(buf, gPos, subEnd);
            if (gField === 2) gType = gVal;
            else if (gField === 4) gTok = gVal;
          } else if (gWire === 2) {
            let gLen;
            [gLen, gPos] = readVarint(buf, gPos, subEnd);
            gPos = Math.min(subEnd, gPos + gLen);
          } else if (gWire === 5) {
            gPos += 4;
          } else if (gWire === 1) {
            gPos += 8;
          } else {
            break;
          }
        }
        if (gType === 7 && gTok > 0) {
          totalConv += gTok;
        }
      }
      pos = subEnd;
    } else if (wire === 5) {
      pos += 4;
    } else if (wire === 1) {
      pos += 8;
    } else {
      break;
    }
  }
  return foundAnyGroup ? totalConv : null;
}

function parseGenMetadataRow(r) {
  const top = parseProto(r.data);
  const chatRaw = top.get(1);
  const chat = chatRaw instanceof Uint8Array ? parseProto(chatRaw) : new Map();
  const usageRaw = chat.get(4);
  const usage = usageRaw instanceof Uint8Array ? parseProto(usageRaw) : new Map();
  const chatStartRaw = chat.get(9);
  const chatStart = chatStartRaw instanceof Uint8Array ? parseProto(chatStartRaw) : new Map();
  const ctxWinRaw = chatStart.get(10);
  const ctxWin = ctxWinRaw instanceof Uint8Array ? parseProto(ctxWinRaw) : new Map();
  const estCtx = ctxWin.get(1) || 0;
  const convCtx = extractConvTokensFromBreakdown(ctxWin.get(3));
  const maxCtx = ctxWin.get(4) || 0;
  const ttftRaw = chat.get(11);
  const ttftMap = ttftRaw instanceof Uint8Array ? parseProto(ttftRaw) : new Map();
  const streamRaw = chat.get(12);
  const streamMap = streamRaw instanceof Uint8Array ? parseProto(streamRaw) : new Map();

  const inTok = usage.get(2) || 0;
  const outTok = usage.get(3) || 0;
  const cacheRead = usage.get(5) || 0;
  const apiProvider = usage.get(6) || 0;
  const thinkTok = usage.get(9) || 0;
  const respTok = usage.get(10) || 0;
  const slugRaw = chat.get(19);
  const slug = slugRaw instanceof Uint8Array ? textDecoder.decode(slugRaw) : '';
  const thinkUnreported =
    !usage.has(9) &&
    thinkTok === 0 &&
    (apiProvider === 26 || apiProvider === 31 || apiProvider === 32 || /^(?:claude|gpt)-/i.test(slug));
  const ttft = (ttftMap.get(1) || 0) + (ttftMap.get(2) || 0) / 1e9;
  const stream = (streamMap.get(1) || 0) + (streamMap.get(2) || 0) / 1e9;

  return {
    idx: r.idx,
    inTok,
    outTok,
    cacheRead,
    ctx: inTok + cacheRead,
    estCtx,
    convCtx,
    maxCtx,
    thinkTok,
    respTok,
    thinkUnreported,
    ttft,
    stream,
    totDur: ttft + stream
  };
}

function formatContextCeiling(tokens) {
  if (tokens >= 1000000) {
    return `${Number((tokens / 1000000).toFixed(1))}M`;
  }
  return `${Math.round(tokens / 1000)}k`;
}

function parseConversationMetrics(cascadeId, endpointOrDir, precomputedState = null, precomputedChildSnap = null) {
  if (!DatabaseSync) return null;
  if (!cascadeId || !UUID_RE.test(cascadeId)) return null;
  const state = precomputedState || getDbState(cascadeId, endpointOrDir);
  if (!state || !state.dbPath || !state.sig) return { cascadeId, hasData: false, dbFound: false };
  const { dbPath, sig } = state;
  const conversationsDir = path.dirname(dbPath);
  const childSnap =
    precomputedChildSnap || getCompositeChildSnapshot(cascadeId, conversationsDir, state.rawSig || sig);
  const isEnMetrics = activeConfig.modules?.i18n === false || activeConfig.installedLocale === 'none';
  const compositeSig = `${childSnap?.sig || sig}|${isEnMetrics ? 'en' : 'zh'}`;

  const cached = metricsCache.get(dbPath);
  if (cached && cached.sig === compositeSig && !childSnap?.isDraining && !childSnap?.partialStale) {
    return cached.payload;
  }

  const uncParent = isUncPath(dbPath);
  if (uncParent && Date.now() < wslUncBackoffUntil) {
    const bestEffort = cached?.payload || lastBestEffortPayloadCache.get(dbPath) || null;
    if (bestEffort) {
      return {
        ...bestEffort,
        partialStale: true,
        uncBackoffActive: true
      };
    }
    return {
      cascadeId,
      transientError: true,
      uncBackoffActive: true,
      cachedPayload: null
    };
  }

  const tParentWallStart = Date.now();
  try {
    const parentDbRes = withReadOnlyDb(dbPath, 200, (db) => {
      const metaStat = db.prepare('SELECT COUNT(*) AS cnt, COALESCE(MAX(idx), -1) AS maxIdx FROM gen_metadata').get();
      const rowCount = metaStat?.cnt ?? 0;
      const maxIdx = metaStat?.maxIdx ?? -1;
      if (rowCount === 0 || maxIdx < 0) {
        return { empty: true };
      }

      // 利用 idx_steps_step_type 覆盖索引直接在 SQLite C 引擎内完成聚合计数，0 数组分配
      // 注意：gen_metadata.idx 与 steps.idx 属于两套独立递增坐标系，绝不可混用！
      const userStat = db
        .prepare('SELECT COUNT(*) AS cnt, COALESCE(MAX(idx), -1) AS lastIdx FROM steps WHERE step_type = 14')
        .get();
      const rawUserLastIdx = userStat?.lastIdx ?? -1;
      const rawUserStepsCount = userStat?.cnt ?? 0;
      let lastTurnStepIdx = rawUserLastIdx;
      let effectiveTurnsCount = rawUserStepsCount;
      let isSubagentWakeTurns = false;
      if (rawUserStepsCount === 0) {
        // 子 Agent 与 Swarm Worker 会话不含 step_type=14，改按外部消息唤醒边界切分轮次（合并连发 [Message] 并排除自身后台 /task- 与系统广播）
        isSubagentWakeTurns = true;
        const wakeStat = db
          .prepare(
            `SELECT COUNT(*) AS cnt, COALESCE(MAX(s.idx), -1) AS lastIdx
             FROM steps s
             WHERE s.step_type = 101
               AND instr(substr(s.step_payload, 1, 1024), CAST('[Message]' AS BLOB)) > 0
               AND instr(substr(s.step_payload, 1, 1024), CAST('/task-' AS BLOB)) = 0
               AND instr(substr(s.step_payload, 1, 1024), CAST('sender=system' AS BLOB)) = 0
               AND NOT EXISTS (
                 SELECT 1 FROM steps p
                 WHERE p.idx = s.idx - 1
                   AND p.step_type = 101
                   AND instr(substr(p.step_payload, 1, 1024), CAST('[Message]' AS BLOB)) > 0
               )`
          )
          .get();
        const wakeCnt = wakeStat?.cnt ?? 0;
        lastTurnStepIdx = wakeStat?.lastIdx ?? -1;
        effectiveTurnsCount = wakeCnt > 0 ? wakeCnt : 1;
      }
      const turnStat = db
        .prepare('SELECT COUNT(*) AS cnt FROM steps WHERE step_type = 15 AND idx > ?')
        .get(lastTurnStepIdx);
      const rawTurnSteps = turnStat?.cnt ?? 0;

      let inc = incrementalMetricsMap.get(dbPath);
      if (
        inc &&
        (rowCount < inc.rowCount ||
          maxIdx < inc.maxIdx ||
          effectiveTurnsCount < inc.userStepsCount ||
          lastTurnStepIdx < inc.lastUserStepIdx ||
          isSubagentWakeTurns !== Boolean(inc.isSubagentWakeTurns) ||
          (lastTurnStepIdx !== inc.lastUserStepIdx && effectiveTurnsCount <= inc.userStepsCount))
      ) {
        inc = null;
      }

      if (inc) {
        const startIdx = inc.maxIdx;
        const deltaRows = db.prepare('SELECT idx, data FROM gen_metadata WHERE idx >= ? ORDER BY idx ASC').all(startIdx);
        while (inc.items.length > 0 && inc.items[inc.items.length - 1].idx >= startIdx) {
          const popped = inc.items.pop();
          inc.totalIn -= popped.inTok;
          inc.totalCache -= popped.cacheRead;
          inc.totalOut -= popped.outTok;
          inc.totalThink -= popped.thinkTok;
          inc.totalResp -= popped.respTok;
        }
        while (inc.validItems.length > 0 && inc.validItems[inc.validItems.length - 1].idx >= startIdx) {
          inc.validItems.pop();
        }
        if (inc.items.length + deltaRows.length === rowCount) {
          for (let i = 0; i < deltaRows.length; i++) {
            const p = parseGenMetadataRow(deltaRows[i]);
            inc.items.push(p);
            inc.totalIn += p.inTok;
            inc.totalCache += p.cacheRead;
            inc.totalOut += p.outTok;
            inc.totalThink += p.thinkTok;
            inc.totalResp += p.respTok;
            if (p.ctx > 0 || p.outTok > 0) {
              inc.validItems.push(p);
            }
          }
          inc.rowCount = rowCount;
          inc.maxIdx = maxIdx;
          inc.userStepsCount = effectiveTurnsCount;
          inc.lastUserStepIdx = lastTurnStepIdx;
          inc.isSubagentWakeTurns = isSubagentWakeTurns;
        } else {
          inc = null;
        }
      }

      if (!inc) {
        const rows = db.prepare('SELECT idx, data FROM gen_metadata ORDER BY idx ASC').all();
        const items = [];
        const validItems = [];
        let totalIn = 0;
        let totalCache = 0;
        let totalOut = 0;
        let totalThink = 0;
        let totalResp = 0;
        for (let i = 0; i < rows.length; i++) {
          const p = parseGenMetadataRow(rows[i]);
          items.push(p);
          totalIn += p.inTok;
          totalCache += p.cacheRead;
          totalOut += p.outTok;
          totalThink += p.thinkTok;
          totalResp += p.respTok;
          if (p.ctx > 0 || p.outTok > 0) {
            validItems.push(p);
          }
        }
        inc = {
          rowCount: rows.length,
          maxIdx: rows.length > 0 ? rows[rows.length - 1].idx : -1,
          userStepsCount: effectiveTurnsCount,
          lastUserStepIdx: lastTurnStepIdx,
          isSubagentWakeTurns,
          items,
          validItems,
          totalIn,
          totalCache,
          totalOut,
          totalThink,
          totalResp
        };
      }

      const compactStat = db
        .prepare('SELECT COALESCE(MAX(idx), -1) AS lastCompactIdx FROM steps WHERE step_type = 23 AND status = 3')
        .get();
      const lastCompactIdx = compactStat?.lastCompactIdx ?? -1;
      const postCompactCnt =
        lastCompactIdx >= 0
          ? (db.prepare('SELECT COUNT(*) AS cnt FROM steps WHERE step_type = 15 AND idx > ?').get(lastCompactIdx)?.cnt ?? 0)
          : 0;
      const compactedSinceLastCall = lastCompactIdx >= 0 && postCompactCnt === 0;

      return {
        empty: false,
        inc,
        userStepsCount: effectiveTurnsCount,
        isSubagentWakeTurns,
        rawTurnSteps,
        compactedSinceLastCall
      };
    });

    if (parentDbRes.empty) {
      incrementalMetricsMap.delete(dbPath);
      const emptyPayload = {
        cascadeId,
        hasData: false,
        dbFound: true,
        sig: compositeSig,
        isDraining: Boolean(childSnap?.isDraining),
        partialStale: Boolean(childSnap?.partialStale)
      };
      if (!childSnap?.isDraining && !childSnap?.partialStale) {
        setMetricsCache(dbPath, { sig: compositeSig, payload: emptyPayload });
      }
      return emptyPayload;
    }

    const { inc, userStepsCount, isSubagentWakeTurns, rawTurnSteps, compactedSinceLastCall } = parentDbRes;
    markUncSlowIfExceeded(uncParent, tParentWallStart, 1500);
    setIncrementalMetrics(dbPath, inc);

    const { validItems: valid, totalIn, totalCache, totalOut, totalThink, totalResp } = inc;
    if (valid.length === 0) {
      const emptyPayload = {
        cascadeId,
        hasData: false,
        dbFound: true,
        sig: compositeSig,
        isDraining: Boolean(childSnap?.isDraining),
        partialStale: Boolean(childSnap?.partialStale)
      };
      if (!childSnap?.isDraining && !childSnap?.partialStale) {
        setMetricsCache(dbPath, { sig: compositeSig, payload: emptyPayload });
      }
      return emptyPayload;
    }

    const descendantIds = childSnap?.descendantIds || [];
    const isDraining = Boolean(childSnap?.isDraining);
    let partialStale = Boolean(childSnap?.partialStale);
    let childCount = 0;
    let childCalls = 0;
    let childIn = 0;
    let childCache = 0;
    let childOut = 0;
    let childThink = 0;
    let childResp = 0;
    let childSqlOpens = 0;
    const tChildPerfStart = performance.now();
    const tChildWallStart = Date.now();
    const uncChildren = isUncPath(conversationsDir);

    const maxChildOpens = uncChildren ? LINEAGE_TICK_MAX_OPENS_UNC : LINEAGE_TICK_MAX_OPENS;

    for (let i = 0; i < descendantIds.length; i++) {
      const childId = descendantIds[i];
      if (childId === cascadeId) continue;

      const knownChildSig = childSnap.childSigs?.get(childId) || null;
      const uncSliceExhausted = uncChildren && childSqlOpens > 0 && Date.now() - tChildWallStart >= 180;
      const uncNowBlocked = uncChildren && (Date.now() < wslUncBackoffUntil || uncSliceExhausted);
      const allowUncachedOpen =
        !uncNowBlocked &&
        (childSqlOpens === 0 ||
          (childSqlOpens < maxChildOpens &&
            performance.now() - tChildPerfStart < (uncChildren ? 180 : LINEAGE_TICK_MAX_MS)));
      const tSingleChild = Date.now();
      const childRes = loadChildScalarMetrics(
        childId,
        conversationsDir,
        knownChildSig,
        allowUncachedOpen
      );
      if (!childRes.exists) continue;
      if (!childRes.fromCache && !childRes.deferred) {
        childSqlOpens += 1;
        markUncSlowIfExceeded(uncChildren, tSingleChild, 1500);
      }

      let cm = null;
      if (childRes.deferred || childRes.transientError) {
        partialStale = true;
        if (childRes.staleMetrics && childRes.staleMetrics.hasData) {
          cm = childRes.staleMetrics;
        } else {
          continue;
        }
      } else {
        cm = childRes.metrics;
      }

      if (!cm || !cm.hasData) continue;
      childCount += 1;
      childCalls += cm.calls;
      childIn += cm.totalIn;
      childCache += cm.totalCache;
      childOut += cm.totalOut;
      childThink += cm.totalThink;
      childResp += cm.totalResp;
    }

    // 统计最后一条用户提问之后的模型规划步数，并从有效调用末尾切片汇总，消除按位置对齐的错位风险
    const turnSlice = rawTurnSteps > 0 ? valid.slice(-rawTurnSteps) : [];
    const turnSteps = turnSlice.length;
    let turnIn = 0;
    let turnOut = 0;
    let turnThink = 0;
    let turnResp = 0;
    let turnDur = 0;
    let turnAllThinkUnreported = turnSlice.length > 0;
    for (let i = 0; i < turnSlice.length; i++) {
      turnIn += turnSlice[i].inTok;
      turnOut += turnSlice[i].outTok;
      turnThink += turnSlice[i].thinkTok;
      turnResp += turnSlice[i].respTok;
      turnDur += turnSlice[i].totDur;
      if (!turnSlice[i].thinkUnreported || turnSlice[i].thinkTok > 0) {
        turnAllThinkUnreported = false;
      }
    }
    let sessionAllThinkUnreported = totalThink === 0 && valid.length > 0;
    if (sessionAllThinkUnreported) {
      for (let i = 0; i < valid.length; i++) {
        if (!valid[i].thinkUnreported) {
          sessionAllThinkUnreported = false;
          break;
        }
      }
    }

    const last = valid[valid.length - 1];
    const fallbackContextLimit = activeConfig.contextLimit || 256000;
    const contextLimitTokens =
      activeConfig.contextLimitOverride > 0
        ? activeConfig.contextLimitOverride
        : last.maxCtx > 0
          ? last.maxCtx
          : fallbackContextLimit;
    const limitStr = formatContextCeiling(contextLimitTokens);

    const rawStreamTps = last.stream >= 0.5 ? last.outTok / last.stream : 0;
    const e2eTps = last.totDur > 0 ? last.outTok / last.totDur : 0;
    const streamRatio = last.totDur > 0 ? last.stream / last.totDur : 0;
    const useStream =
      rawStreamTps > 0 &&
      rawStreamTps <= 600 &&
      (streamRatio >= 0.15 || (last.stream >= 2.0 && rawStreamTps <= 250));
    const displayTps = useStream ? rawStreamTps : e2eTps;
    // 统一以真实计费上下文 last.ctx 计算胶囊水位与压缩预警（实证 61 次压缩前夕 last.ctx 落在 92%~100%），消除双数不一致
    const ctxPct = Math.round((last.ctx / contextLimitTokens) * 100);
    const ctxClass = ctxPct >= 90 ? 'ag-ctx-crit' : ctxPct >= 75 ? 'ag-ctx-warn' : 'ag-ctx-ok';
    const lastCacheRate = last.ctx > 0 ? ((last.cacheRead / last.ctx) * 100).toFixed(1) : '0.0';
    const sessionCacheRate = totalIn + totalCache > 0 ? ((totalCache / (totalIn + totalCache)) * 100).toFixed(1) : '0.0';
    const remainCtx = Math.max(0, contextLimitTokens - last.ctx);

    const zhWarnActive =
      !isEnMetrics &&
      process.platform === 'darwin' &&
      (zhTitleStatus.state === 'tcc_blocked' || zhTitleStatus.state === 'stale_inode');
    const zhWarnInlineHtml = zhWarnActive
      ? `<span class="ag-sep">·</span><span class="ag-zh-warn-dot" title="${escapeHtmlSafe(zhTitleStatus.label)}">●</span>`
      : '';
    const subSyncing = isDraining || partialStale;
    const zhCmdEsc = zhWarnActive && zhTitleStatus.cmd ? escapeHtmlSafe(zhTitleStatus.cmd) : '';
    const zhCmdRowHtml = zhCmdEsc
      ? `<div class="ag-tt-warn-cmd-row"><code class="ag-tt-warn-cmd">${zhCmdEsc}</code><button type="button" class="ag-tt-copy-btn" data-ag-copy-cmd="${zhCmdEsc}">复制命令</button></div>`
      : '';
    const zhWarnRowHtml = zhWarnActive
      ? `<div class="ag-tt-warn"><div class="ag-tt-warn-hdr"><span class="ag-tt-warn-lbl">⚠ ${escapeHtmlSafe(zhTitleStatus.label)}</span></div><span class="ag-tt-warn-val">${escapeHtmlSafe(zhTitleStatus.detail)}</span>${zhCmdRowHtml}</div>`
      : '';

    const isFullMetrics = activeConfig.metricsMode === 'full';
    const turnsUnitEn = isSubagentWakeTurns ? (userStepsCount === 1 ? 'wake' : 'wakes') : (userStepsCount === 1 ? 'turn' : 'turns');
    const turnsUnitZh = isSubagentWakeTurns ? '次唤醒' : '轮提问';
    const clampedPct = Math.max(0, Math.min(100, ctxPct));
    const ringVisualPct = last.ctx > 0 && clampedPct < 5 ? 5 : clampedPct;
    const ringCircum = 36.44;
    const ringOffset = (ringCircum * (1 - ringVisualPct / 100)).toFixed(2);
    const ringSvg = `<svg class="ag-ctx-ring ag-ctx-ring-right ${ctxClass}" width="13" height="13" viewBox="0 0 16 16" aria-hidden="true"><circle class="ag-ctx-ring-track" cx="8" cy="8" r="5.8" fill="none" stroke-width="2.1"/><circle class="ag-ctx-ring-fill" cx="8" cy="8" r="5.8" fill="none" stroke-width="2.1" stroke-linecap="round" stroke-dasharray="${ringCircum}" stroke-dashoffset="${ringOffset}" transform="rotate(-90 8 8)"/></svg>`;
    const usedTokStr = fmtTok(last.ctx);
    const ctxRatioStr =
      usedTokStr.endsWith('k') && limitStr.endsWith('k')
        ? `${usedTokStr.slice(0, -1)}/${limitStr}`
        : `${usedTokStr}/${limitStr}`;
    const cachePctInt = Math.max(0, Math.min(100, Math.round(Number(lastCacheRate) || 0)));
    const resolveCacheTier = (rateVal) =>
      rateVal >= 95 ? 'good' : rateVal >= 90 ? 'fair' : rateVal >= 50 ? 'low' : 'bad';
    const lastCacheTier = resolveCacheTier(Number(lastCacheRate) || 0);
    const sessionCacheTier = resolveCacheTier(Number(sessionCacheRate) || 0);
    const ctxVolTier = last.ctx > 400000 ? 'bad' : last.ctx >= 200000 ? 'fair' : 'good';
    const compactPillTag = compactedSinceLastCall
      ? `<span class="ag-sep">·</span><span class="ag-ctx-compacted-dot" title="${isEnMetrics ? 'Compacted since last response' : '上一轮刚完成上下文自动压缩'}">${isEnMetrics ? 'Cmp' : '已压'}</span>`
      : '';

    // Official Context Window Breakdown aligned to API-verified `last.ctx` so Instr + Conv === Used
    const hasBreakdown = typeof last.convCtx === 'number' && last.estCtx > 0;
    const rawInstrEst = hasBreakdown ? Math.max(0, last.estCtx - Math.min(last.convCtx, last.estCtx)) : 0;
    const instrTok = hasBreakdown ? Math.min(last.ctx, Math.round(last.ctx * (rawInstrEst / last.estCtx))) : 0;
    const convTok = hasBreakdown ? Math.max(0, last.ctx - instrTok) : last.ctx;
    const freeTok = Math.max(0, contextLimitTokens - last.ctx);
    const instrBarPct = contextLimitTokens > 0 ? Math.min(100, (instrTok / contextLimitTokens) * 100) : 0;
    const convBarPct = contextLimitTokens > 0 ? Math.min(100 - instrBarPct, (convTok / contextLimitTokens) * 100) : 0;

    const ctxBreakdownSectionEn = [
      `<div class="ag-tt-hdr"><span>Context Window</span><span class="ag-tt-hdr-meta ag-tt-num-${ctxVolTier}">${clampedPct}% used · ${fmtTok(last.ctx)} / ${limitStr}</span></div>`,
      `<div class="ag-tt-ctx-stack" role="img"><span class="ag-tt-ctx-seg-instr" style="width:${instrBarPct.toFixed(1)}%"></span><span class="ag-tt-ctx-seg-conv" style="width:${convBarPct.toFixed(1)}%"></span></div>`,
      hasBreakdown
        ? `<div class="ag-tt-ctx-legend"><span class="ag-tt-leg-item"><i class="ag-tt-swatch ag-tt-swatch-instr"></i>Instructions &amp; tools <b>${fmtTok(instrTok)}</b></span><span class="ag-tt-leg-item"><i class="ag-tt-swatch ag-tt-swatch-conv"></i>Conversation <b>${fmtTok(convTok)}</b></span><span class="ag-tt-leg-item"><i class="ag-tt-swatch ag-tt-swatch-free"></i>Free <b>${fmtTok(freeTok)}</b></span></div>`
        : `<div class="ag-tt-ctx-legend"><span class="ag-tt-leg-item"><i class="ag-tt-swatch ag-tt-swatch-conv"></i>Used <b>${fmtTok(last.ctx)}</b></span><span class="ag-tt-leg-item"><i class="ag-tt-swatch ag-tt-swatch-free"></i>Free <b>${fmtTok(freeTok)}</b></span></div>`,
      compactedSinceLastCall
        ? `<div class="ag-tt-compact-note">⟳ Compacted since the last response; counts update after the next turn.</div>`
        : ''
    ].join('');

    const ctxBreakdownSectionZh = [
      `<div class="ag-tt-hdr"><span>上下文窗口</span><span class="ag-tt-hdr-meta ag-tt-num-${ctxVolTier}">已用 ${clampedPct}% · ${fmtTok(last.ctx)} / ${limitStr}</span></div>`,
      `<div class="ag-tt-ctx-stack" role="img"><span class="ag-tt-ctx-seg-instr" style="width:${instrBarPct.toFixed(1)}%"></span><span class="ag-tt-ctx-seg-conv" style="width:${convBarPct.toFixed(1)}%"></span></div>`,
      hasBreakdown
        ? `<div class="ag-tt-ctx-legend"><span class="ag-tt-leg-item"><i class="ag-tt-swatch ag-tt-swatch-instr"></i>指令与工具 <b>${fmtTok(instrTok)}</b></span><span class="ag-tt-leg-item"><i class="ag-tt-swatch ag-tt-swatch-conv"></i>对话上下文 <b>${fmtTok(convTok)}</b></span><span class="ag-tt-leg-item"><i class="ag-tt-swatch ag-tt-swatch-free"></i>剩余可用 <b>${fmtTok(freeTok)}</b></span></div>`
        : `<div class="ag-tt-ctx-legend"><span class="ag-tt-leg-item"><i class="ag-tt-swatch ag-tt-swatch-conv"></i>当前已用 <b>${fmtTok(last.ctx)}</b></span><span class="ag-tt-leg-item"><i class="ag-tt-swatch ag-tt-swatch-free"></i>剩余可用 <b>${fmtTok(freeTok)}</b></span></div>`,
      compactedSinceLastCall
        ? `<div class="ag-tt-compact-note">⟳ 上一轮回复后已完成上下文自动压缩，下一轮将刷新水位。</div>`
        : ''
    ].join('');

    let inlineHtml = '';
    let tooltipHtml = '';

    if (isFullMetrics) {
      const subInlineHtml =
        childCount > 0 ? `<span class="ag-sep">·</span><span class="ag-sub-badge">+${childCount} sub</span>` : '';
      inlineHtml = [
        `<span class="ag-ring-after">${Math.round(displayTps)}tok/s</span>`,
        `<span class="ag-sep">·</span>`,
        `<span class="${ctxClass}">${ctxRatioStr}</span>`,
        `<span class="ag-sep">·</span>`,
        `<span>Out ${fmtTok(last.outTok)}</span>`,
        compactPillTag,
        subInlineHtml,
        zhWarnInlineHtml,
        ringSvg
      ].join('');

      const turnOutDetailEn = turnAllThinkUnreported
        ? `Out ${fmtNum(turnOut)} (Think+Resp merged)`
        : `Out ${fmtNum(turnOut)} (Think ${fmtNum(turnThink)} + Resp ${fmtNum(turnResp)})`;
      const turnOutDetailZh = turnAllThinkUnreported
        ? `输出 ${fmtNum(turnOut)} (含思考链)`
        : `输出 ${fmtNum(turnOut)} (思考 ${fmtNum(turnThink)} + 响应 ${fmtNum(turnResp)})`;
      const turnRowHtml =
        turnSteps > 1
          ? isEnMetrics
            ? `<div class="ag-tt-row"><span class="ag-tt-lbl">Turn Total (${turnSteps} steps)</span><span class="ag-tt-val">${turnOutDetailEn} | ${turnDur.toFixed(1)}s</span></div>`
            : `<div class="ag-tt-row"><span class="ag-tt-lbl">本轮合计 (${turnSteps}步)</span><span class="ag-tt-val">${turnOutDetailZh} | 耗时 ${turnDur.toFixed(1)}s</span></div>`
          : '';
      const combinedOut = totalOut + childOut;
      const subRowHtml =
        childCount > 0
          ? isEnMetrics
            ? `<div class="ag-tt-row"><span class="ag-tt-lbl">Subagents (${childCount}${subSyncing ? ' · syncing' : ''})</span><span class="ag-tt-val">${childCalls} calls · New ${fmtTok(childIn)} + Cache ${fmtTok(childCache)} · Out ${fmtTok(childOut)}</span></div>`
            : `<div class="ag-tt-row"><span class="ag-tt-lbl">子 Agent (${childCount}${subSyncing ? ' · 同步中' : ''})</span><span class="ag-tt-val">${childCalls} 次 · 新增 ${fmtTok(childIn)} + 缓存 ${fmtTok(childCache)} · 输出 ${fmtTok(childOut)}</span></div>`
          : descendantIds.length > 0 && subSyncing
            ? isEnMetrics
              ? `<div class="ag-tt-row"><span class="ag-tt-lbl">Subagents (syncing)</span><span class="ag-tt-val">Indexing ${descendantIds.length} sub-sessions…</span></div>`
              : `<div class="ag-tt-row"><span class="ag-tt-lbl">子 Agent (同步中)</span><span class="ag-tt-val">正在索引 ${descendantIds.length} 个子会话…</span></div>`
            : '';
      const outputRowHtml =
        childCount > 0
          ? isEnMetrics
            ? `<div class="ag-tt-row"><span class="ag-tt-lbl">Total Output</span><span class="ag-tt-val">Total ${fmtTok(combinedOut)} (Main ${fmtTok(totalOut)} + Sub ${fmtTok(childOut)})</span></div>`
            : `<div class="ag-tt-row"><span class="ag-tt-lbl">累计输出量</span><span class="ag-tt-val">总计 ${fmtTok(combinedOut)} (主 ${fmtTok(totalOut)} + 子 ${fmtTok(childOut)})</span></div>`
          : sessionAllThinkUnreported
            ? isEnMetrics
              ? `<div class="ag-tt-row"><span class="ag-tt-lbl">Total Output</span><span class="ag-tt-val">Total ${fmtTok(totalOut)} (Think+Resp merged)</span></div>`
              : `<div class="ag-tt-row"><span class="ag-tt-lbl">累计输出量</span><span class="ag-tt-val">总计 ${fmtTok(totalOut)} (接口合并计入思考链)</span></div>`
            : isEnMetrics
              ? `<div class="ag-tt-row"><span class="ag-tt-lbl">Total Output</span><span class="ag-tt-val">Total ${fmtTok(totalOut)} (Think ${fmtTok(totalThink)} + Resp ${fmtTok(totalResp)})</span></div>`
              : `<div class="ag-tt-row"><span class="ag-tt-lbl">累计输出量</span><span class="ag-tt-val">总计 ${fmtTok(totalOut)} (思考链 ${fmtTok(totalThink)} + 正文/工具 ${fmtTok(totalResp)})</span></div>`;
      const stepOutValEn = last.thinkUnreported
        ? `${fmtNum(last.outTok)} (Think+Resp merged)`
        : `${fmtNum(last.outTok)} (Think ${fmtNum(last.thinkTok)} + Resp ${fmtNum(last.respTok)})`;
      const stepOutValZh = last.thinkUnreported
        ? `${fmtNum(last.outTok)} (接口合并计入思考链)`
        : `${fmtNum(last.outTok)} (思考链 ${fmtNum(last.thinkTok)} + 正文/工具 ${fmtNum(last.respTok)})`;

      tooltipHtml = isEnMetrics
        ? [
            ctxBreakdownSectionEn,
            `<div class="ag-tt-hdr ag-tt-sec">Latest Call (Gen #${last.idx + 1})</div>`,
            `<div class="ag-tt-row"><span class="ag-tt-lbl">Throughput</span><span class="ag-tt-val">${useStream ? `Stream ${rawStreamTps.toFixed(1)} tok/s | ` : ''}E2E ${e2eTps.toFixed(1)} tok/s</span></div>`,
            `<div class="ag-tt-row"><span class="ag-tt-lbl">Latency</span><span class="ag-tt-val">${useStream ? `TTFT ${last.ttft.toFixed(2)}s | Stream ${last.stream.toFixed(2)}s | Total ${last.totDur.toFixed(2)}s` : `Wait ${last.ttft.toFixed(2)}s | Flush ${last.stream.toFixed(2)}s | Total ${last.totDur.toFixed(2)}s`}</span></div>`,
            `<div class="ag-tt-row"><span class="ag-tt-lbl">Context</span><span class="ag-tt-val">${fmtNum(last.ctx)} (New ${fmtNum(last.inTok)} + Cache ${fmtNum(last.cacheRead)}, ${lastCacheRate}%)</span></div>`,
            `<div class="ag-tt-row"><span class="ag-tt-lbl">Step Output</span><span class="ag-tt-val">${stepOutValEn}</span></div>`,
            turnRowHtml,
            `<div class="ag-tt-hdr ag-tt-sec">Session Total (${userStepsCount} ${turnsUnitEn} / ${valid.length} calls)</div>`,
            `<div class="ag-tt-row"><span class="ag-tt-lbl">Total Input</span><span class="ag-tt-val">New ${fmtTok(totalIn)} + Cache ${fmtTok(totalCache)} (${sessionCacheRate}% hit)</span></div>`,
            subRowHtml,
            outputRowHtml
          ].join('')
        : [
            ctxBreakdownSectionZh,
            `<div class="ag-tt-hdr ag-tt-sec">本轮最新调用 (Gen #${last.idx + 1})</div>`,
            `<div class="ag-tt-row"><span class="ag-tt-lbl">生成速度</span><span class="ag-tt-val">${useStream ? `流式 ${rawStreamTps.toFixed(1)} tok/s | ` : ''}端到端（含等待） ${e2eTps.toFixed(1)} tok/s</span></div>`,
            `<div class="ag-tt-row"><span class="ag-tt-lbl">响应耗时</span><span class="ag-tt-val">${useStream ? `TTFT ${last.ttft.toFixed(2)}s | 流式 ${last.stream.toFixed(2)}s | 总计 ${last.totDur.toFixed(2)}s` : `等待 ${last.ttft.toFixed(2)}s | 刷出 ${last.stream.toFixed(2)}s | 总计 ${last.totDur.toFixed(2)}s`}</span></div>`,
            `<div class="ag-tt-row"><span class="ag-tt-lbl">当前上下文</span><span class="ag-tt-val">${fmtNum(last.ctx)} (新增 ${fmtNum(last.inTok)} + 缓存 ${fmtNum(last.cacheRead)}, ${lastCacheRate}%)</span></div>`,
            `<div class="ag-tt-row"><span class="ag-tt-lbl">本步输出量</span><span class="ag-tt-val">${stepOutValZh}</span></div>`,
            turnRowHtml,
            `<div class="ag-tt-hdr ag-tt-sec">当前会话累计 (${userStepsCount} ${turnsUnitZh} / ${valid.length} 次有效调用)</div>`,
            `<div class="ag-tt-row"><span class="ag-tt-lbl">累计输入量</span><span class="ag-tt-val">新增 ${fmtTok(totalIn)} + 缓存读取 ${fmtTok(totalCache)} (命中率 ${sessionCacheRate}%)</span></div>`,
            subRowHtml,
            outputRowHtml,
            zhWarnRowHtml
          ].join('');
    } else {
      inlineHtml = [
        `<span class="ag-ring-after">${Math.round(displayTps)}tok/s</span>`,
        `<span class="ag-sep">·</span>`,
        `<span class="${ctxClass}">${ctxRatioStr}</span>`,
        compactPillTag,
        zhWarnInlineHtml,
        ringSvg
      ].join('');

      const turnDisplayNum = userStepsCount > 0 ? userStepsCount : last.idx + 1;
      const effectiveTurnSteps = turnSteps > 0 ? turnSteps : 1;
      const effectiveTurnDur = turnSteps > 0 ? turnDur : last.totDur;
      const turnDurStr = effectiveTurnDur >= 10 ? `${Math.round(effectiveTurnDur)}s` : `${effectiveTurnDur.toFixed(1)}s`;

      const effectiveTurnIn = turnSteps > 0 ? turnIn : last.inTok;
      const effectiveTurnOut = turnSteps > 0 ? turnOut : last.outTok;
      const effectiveTurnThink = turnSteps > 0 ? turnThink : last.thinkTok;
      const effectiveTurnResp = turnSteps > 0 ? turnResp : last.respTok;
      const effectiveThinkUnreported = turnSteps > 0 ? turnAllThinkUnreported : Boolean(last.thinkUnreported);
      const splitSum = (effectiveTurnThink || 0) + (effectiveTurnResp || 0);
      const thinkRatioPct = splitSum > 0 ? Math.round(((effectiveTurnThink || 0) / splitSum) * 100) : 0;
      const respRatioPct = 100 - thinkRatioPct;

      const compactSplitRowEn = effectiveThinkUnreported
        ? `<div class="ag-tt-row ag-tt-row-merged"><span class="ag-tt-lbl">Output</span><span class="ag-tt-val">${fmtTok(effectiveTurnOut)} <span class="ag-tt-lbl">(Think+Resp merged)</span></span></div>`
        : `<div class="ag-tt-row ag-tt-row-merged"><span class="ag-tt-lbl">Output Split</span><span class="ag-tt-split-group"><span class="ag-tt-split-ratio ag-tt-think-lbl">Think ${thinkRatioPct}%</span><span class="ag-tt-split-track"><span class="ag-tt-split-think" style="width:${thinkRatioPct}%"></span><span class="ag-tt-split-resp" style="width:${respRatioPct}%"></span></span><span class="ag-tt-split-ratio ag-tt-resp-lbl">Resp ${respRatioPct}%</span></span></div>`;
      const compactSplitRowZh = effectiveThinkUnreported
        ? `<div class="ag-tt-row ag-tt-row-merged"><span class="ag-tt-lbl">本轮输出</span><span class="ag-tt-val">${fmtTok(effectiveTurnOut)} <span class="ag-tt-lbl">(接口合并计入思考链)</span></span></div>`
        : `<div class="ag-tt-row ag-tt-row-merged"><span class="ag-tt-lbl">输出比例</span><span class="ag-tt-split-group"><span class="ag-tt-split-ratio ag-tt-think-lbl">思考链 ${thinkRatioPct}%</span><span class="ag-tt-split-track"><span class="ag-tt-split-think" style="width:${thinkRatioPct}%"></span><span class="ag-tt-split-resp" style="width:${respRatioPct}%"></span></span><span class="ag-tt-split-ratio ag-tt-resp-lbl">正文/工具 ${respRatioPct}%</span></span></div>`;
      const turnHdrLabelEn = isSubagentWakeTurns ? `Wake #${turnDisplayNum}` : `Turn #${turnDisplayNum}`;
      const turnHdrLabelZh = isSubagentWakeTurns ? `第${turnDisplayNum}次唤醒` : `第${turnDisplayNum}轮`;

      tooltipHtml = isEnMetrics
        ? [
            ctxBreakdownSectionEn,
            `<div class="ag-tt-hdr ag-tt-sec"><span>Cache &amp; Telemetry</span><span class="ag-tt-hdr-meta">${turnHdrLabelEn} · ${effectiveTurnSteps} ${effectiveTurnSteps === 1 ? 'step' : 'steps'} · ${userStepsCount} ${turnsUnitEn}</span></div>`,
            `<div class="ag-tt-row ag-tt-row-merged"><span class="ag-tt-lbl">Prompt Cache</span><span class="ag-tt-compact-right"><span class="ag-tt-val">+${fmtTok(effectiveTurnIn)} new</span><span class="ag-tt-cache-tag ag-cache-${lastCacheTier}">Turn ${lastCacheRate}%</span><span class="ag-tt-lbl">· Avg <b class="ag-tt-num-${sessionCacheTier}">${sessionCacheRate}%</b></span></span></div>`,
            `<div class="ag-tt-row"><span class="ag-tt-lbl">Throughput</span><span class="ag-tt-val">${useStream ? `Stream ${rawStreamTps.toFixed(1)} tok/s | ` : ''}E2E ${e2eTps.toFixed(1)} tok/s</span></div>`,
            `<div class="ag-tt-row"><span class="ag-tt-lbl">Latency</span><span class="ag-tt-val">${useStream ? `TTFT ${last.ttft.toFixed(2)}s | Stream ${last.stream.toFixed(2)}s | Total ${last.totDur.toFixed(2)}s` : `Wait ${last.ttft.toFixed(2)}s | Flush ${last.stream.toFixed(2)}s | Total ${last.totDur.toFixed(2)}s`}</span></div>`,
            compactSplitRowEn
          ].join('')
        : [
            ctxBreakdownSectionZh,
            `<div class="ag-tt-hdr ag-tt-sec"><span>缓存与轮次指标</span><span class="ag-tt-hdr-meta">${turnHdrLabelZh} (${effectiveTurnSteps}步/${turnDurStr}) · 累计${userStepsCount}${turnsUnitZh}</span></div>`,
            `<div class="ag-tt-row ag-tt-row-merged"><span class="ag-tt-lbl">缓存与净增</span><span class="ag-tt-compact-right"><span class="ag-tt-val">净增 +${fmtTok(effectiveTurnIn)}</span><span class="ag-tt-cache-tag ag-cache-${lastCacheTier}">本轮 ${lastCacheRate}%</span><span class="ag-tt-lbl">· 均缓 <b class="ag-tt-num-${sessionCacheTier}">${sessionCacheRate}%</b></span></span></div>`,
            `<div class="ag-tt-row"><span class="ag-tt-lbl">生成速度</span><span class="ag-tt-val">${useStream ? `流式 ${rawStreamTps.toFixed(1)} tok/s | ` : ''}端到端 ${e2eTps.toFixed(1)} tok/s</span></div>`,
            `<div class="ag-tt-row"><span class="ag-tt-lbl">响应耗时</span><span class="ag-tt-val">${useStream ? `TTFT ${last.ttft.toFixed(2)}s | 流式 ${last.stream.toFixed(2)}s | 总计 ${last.totDur.toFixed(2)}s` : `等待 ${last.ttft.toFixed(2)}s | 刷出 ${last.stream.toFixed(2)}s | 总计 ${last.totDur.toFixed(2)}s`}</span></div>`,
            compactSplitRowZh,
            zhWarnRowHtml
          ].join('');
    }

    const uncBackoffActive = Boolean(
      childSnap?.uncBackoffActive || (uncParent && Date.now() < wslUncBackoffUntil)
    );
    const parentBilledOut = Math.max(totalOut, (totalThink || 0) + (totalResp || 0));
    const childBilledOut = Math.max(childOut, (childThink || 0) + (childResp || 0));
    const quotaUsageTotals = {
      calls: valid.length + childCalls,
      inTok: totalIn + childIn,
      cacheTok: totalCache + childCache,
      billedOut: parentBilledOut + childBilledOut
    };
    const payload = {
      cascadeId,
      hasData: true,
      dbFound: true,
      sig: compositeSig,
      isDraining,
      partialStale,
      uncBackoffActive,
      quotaUsageTotals,
      inlineHtml,
      tooltipHtml
    };
    setBoundedMap(lastBestEffortPayloadCache, dbPath, payload, 64);
    if (!isDraining && !partialStale) {
      setMetricsCache(dbPath, { sig: compositeSig, payload });
    }
    return payload;
  } catch {
    // 若遇 SQLITE_BUSY 等瞬态锁竞争，标记 transientError 使得上层不锁死 lastPushedHash，下一轮自动重试
    return {
      cascadeId,
      transientError: true,
      cachedPayload: cached?.payload || null
    };
  }
}

// Section 4.5 retired in v6.2.0: full SQLite Token Analytics now runs in native zero-CDP Sidecar plugin.

// ============================================================================
// 5. CDP 目标发现、WebSocket 会话挂载与热更新推送
// ============================================================================

function belongsToParentTarget(entry, parentTargetId, parentChannel) {
  let curId = entry.parentId || null;
  if (!curId) {
    return !parentChannel || entry.endpoint?.channel === parentChannel;
  }
  const seen = new Set();
  while (curId && !seen.has(curId)) {
    if (curId === parentTargetId) return true;
    const known = attachedTargets.get(curId);
    if (known && known.type === 'page') return false;
    seen.add(curId);
    curId = targetMetaMap.get(curId)?.parentId || null;
  }
  return !parentChannel || entry.endpoint?.channel === parentChannel;
}

function resolveParentThemeMode(target, endpoint) {
  let curId = target?.parentId || null;
  const seen = new Set();
  while (curId && !seen.has(curId)) {
    seen.add(curId);
    if (targetThemeModes.has(curId)) {
      return targetThemeModes.get(curId);
    }
    curId = targetMetaMap.get(curId)?.parentId || null;
  }
  const ch = endpoint?.channel || null;
  for (const [id, entry] of attachedTargets.entries()) {
    if (
      entry.hostConfirmed &&
      entry.type === 'page' &&
      (!ch || entry.endpoint?.channel === ch) &&
      targetThemeModes.has(id)
    ) {
      return targetThemeModes.get(id);
    }
  }
  return null;
}

function syncThemeToChildIframes(parentTargetId, mode) {
  if (!activeConfig.enabled || (mode !== 'dark' && mode !== 'light')) return;
  const parentEntry = attachedTargets.get(parentTargetId);
  const parentChannel = parentEntry?.endpoint?.channel || null;
  for (const [, entry] of attachedTargets.entries()) {
    if (!entry.hostConfirmed || entry.type !== 'iframe') continue;
    if (!belongsToParentTarget(entry, parentTargetId, parentChannel)) continue;
    entry
      .send('Runtime.evaluate', {
        expression: `window.__ag_set_host_theme_mode && window.__ag_set_host_theme_mode(${JSON.stringify(mode)})`,
        returnByValue: false
      })
      .catch(() => {});
    if (entry.updateNewDocScript) {
      entry.updateNewDocScript().catch(() => {});
    }
  }
}

function resolveParentDarkPreset(target, endpoint) {
  let curId = target?.parentId || null;
  const seen = new Set();
  while (curId && !seen.has(curId)) {
    seen.add(curId);
    if (targetDarkPresets.has(curId)) {
      return targetDarkPresets.get(curId);
    }
    curId = targetMetaMap.get(curId)?.parentId || null;
  }
  const ch = endpoint?.channel || null;
  for (const [id, entry] of attachedTargets.entries()) {
    if (
      entry.hostConfirmed &&
      entry.type === 'page' &&
      (!ch || entry.endpoint?.channel === ch) &&
      targetDarkPresets.has(id)
    ) {
      return targetDarkPresets.get(id);
    }
  }
  return null;
}

function syncDarkPresetToChildIframes(parentTargetId, rawDarkPreset) {
  if (!activeConfig.enabled) return;
  const nextDarkPreset = normalizeDarkPresetValue(rawDarkPreset);
  targetDarkPresets.set(parentTargetId, nextDarkPreset);
  const parentEntry = attachedTargets.get(parentTargetId);
  const parentChannel = parentEntry?.endpoint?.channel || null;
  for (const [, entry] of attachedTargets.entries()) {
    if (!entry.hostConfirmed || entry.type !== 'iframe') continue;
    if (!belongsToParentTarget(entry, parentTargetId, parentChannel)) continue;
    entry
      .send('Runtime.evaluate', {
        expression: `window.__ag_set_host_dark_preset && window.__ag_set_host_dark_preset(${JSON.stringify(nextDarkPreset)})`,
        returnByValue: false
      })
      .catch(() => {});
    if (entry.updateNewDocScript) {
      entry.updateNewDocScript().catch(() => {});
    }
  }
}

function resolveParentLightPreset(target, endpoint) {
  let curId = target?.parentId || null;
  const seen = new Set();
  while (curId && !seen.has(curId)) {
    seen.add(curId);
    if (targetLightPresets.has(curId)) {
      return targetLightPresets.get(curId);
    }
    curId = targetMetaMap.get(curId)?.parentId || null;
  }
  const ch = endpoint?.channel || null;
  for (const [id, entry] of attachedTargets.entries()) {
    if (
      entry.hostConfirmed &&
      entry.type === 'page' &&
      (!ch || entry.endpoint?.channel === ch) &&
      targetLightPresets.has(id)
    ) {
      return targetLightPresets.get(id);
    }
  }
  return null;
}

function syncLightPresetToChildIframes(parentTargetId, rawLightPreset) {
  if (!activeConfig.enabled) return;
  const nextLightPreset = normalizeLightPresetValue(rawLightPreset);
  targetLightPresets.set(parentTargetId, nextLightPreset);
  const parentEntry = attachedTargets.get(parentTargetId);
  const parentChannel = parentEntry?.endpoint?.channel || null;
  for (const [, entry] of attachedTargets.entries()) {
    if (!entry.hostConfirmed || entry.type !== 'iframe') continue;
    if (!belongsToParentTarget(entry, parentTargetId, parentChannel)) continue;
    entry
      .send('Runtime.evaluate', {
        expression: `window.__ag_set_host_light_preset && window.__ag_set_host_light_preset(${JSON.stringify(nextLightPreset)})`,
        returnByValue: false
      })
      .catch(() => {});
    if (entry.updateNewDocScript) {
      entry.updateNewDocScript().catch(() => {});
    }
  }
}

function getTargetOriginKey(urlStr) {
  const raw = String(urlStr || '').trim();
  if (!raw) return '';
  try {
    const u = new URL(raw);
    if (u.origin && u.origin !== 'null') {
      return u.origin.toLowerCase();
    }
    return `${u.protocol}//${u.host || u.pathname || ''}`.toLowerCase();
  } catch {
    return raw.toLowerCase();
  }
}

function isExemptInternalTarget(target) {
  const url = String(target?.url || '');
  if (target?.type === 'iframe' && url.startsWith('plugin://swarm--')) return true;
  if (url.startsWith('vscode-file://')) return true;
  return false;
}

const HOST_PROBE_EXPRESSION = `(function(){
  try {
    var loc = window.location;
    var isSwarm = !!(loc && ((loc.protocol === 'plugin:' && /^swarm--/i.test(loc.hostname || '')) || /^plugin:\\/\\/swarm--/i.test(String(loc.href || ''))));
    if (isSwarm || (loc && loc.protocol === 'vscode-file:')) return 'host';
    if (window.__APP_CONFIG__ && window.__APP_CONFIG__.productName === 'antigravity') return 'host';
    if (
      window.electronNative &&
      ((typeof window.electronNative.setTitleBarOverlay === 'function' &&
        window.nativeStorage &&
        typeof window.nativeStorage.getItems === 'function') ||
        (typeof window.electronNative.getZoomLevel === 'function' &&
          window.electronNative.wcvBrowser &&
          typeof window.electronNative.wcvBrowser.setThemeColor === 'function'))
    ) return 'host';
    if (
      typeof document !== 'undefined' &&
      typeof document.querySelector === 'function' &&
      document.querySelector('link[href*="/jetbox.css"], body[data-agy-theme], body[data-newux-theme], [id="antigravity.agentSidePanelInputBox"]')
    ) return 'host';
    if (
      typeof document === 'undefined' ||
      !document.documentElement ||
      document.readyState === 'loading' ||
      (loc && (loc.protocol === 'chrome-error:' || loc.protocol === 'about:' || loc.protocol === 'data:'))
    ) {
      return 'pending';
    }
    return 'non_host';
  } catch (e) {
    return 'pending';
  }
})()`;

function readPortInfo(portFile) {
  try {
    const raw = fs.readFileSync(portFile, 'utf8').trim();
    const lines = raw.split(/\r?\n/);
    const port = parseInt(lines[0], 10);
    const wsPath = (lines[1] || '').trim();
    return {
      port: Number.isFinite(port) && port > 0 ? port : null,
      browserWsPath: wsPath.startsWith('/') ? wsPath : ''
    };
  } catch {
    return { port: null, browserWsPath: '' };
  }
}

function readPort(portFile) {
  return readPortInfo(portFile).port;
}

function redactTargetLabelForLog(raw) {
  return String(raw || '').replace(/([?&#](?:access_)?token=)[^&#\s)]+/gi, '$1<redacted>');
}

let lastIframeInjectLogAt = 0;
let lastIframeInjectLogVer = '';
let suppressedIframeInjectCount = 0;

function shouldLogIframeTargetLifecycle(patchVer) {
  const now = Date.now();
  if (patchVer !== lastIframeInjectLogVer || now - lastIframeInjectLogAt >= 600000) {
    const extra = suppressedIframeInjectCount > 0 ? ` (+${suppressedIframeInjectCount} routine iframe mounts)` : '';
    lastIframeInjectLogVer = patchVer;
    lastIframeInjectLogAt = now;
    suppressedIframeInjectCount = 0;
    return { log: true, suffix: extra };
  }
  suppressedIframeInjectCount += 1;
  return { log: false, suffix: '' };
}

function isExternalNonHostBrowserProduct(browserStr, userAgentStr = '') {
  const b = String(browserStr || '').trim();
  const ua = String(userAgentStr || '').trim();
  if (!b && !ua) return false;
  if (/electron|antigravity/i.test(b) || /electron\/|antigravity\//i.test(ua)) return false;
  return /^(?:Headless)?Chrome\/|^Edg\/|^Brave\//i.test(b);
}

function fetchBrowserVersionInfo(port) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (val) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };
    const req = http.get(
      { host: '127.0.0.1', port, path: '/json/version', timeout: 450 },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          done({ wsUrl: '', externalBrowser: false });
          return;
        }
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            const rawWs = typeof parsed?.webSocketDebuggerUrl === 'string' ? parsed.webSocketDebuggerUrl.trim() : '';
            const wsUrl = rawWs.startsWith('ws://') || rawWs.startsWith('wss://') ? rawWs : '';
            done({
              wsUrl,
              externalBrowser: isExternalNonHostBrowserProduct(parsed?.Browser, parsed?.['User-Agent'])
            });
          } catch {
            done({ wsUrl: '', externalBrowser: false });
          }
        });
        res.on('error', () => done({ wsUrl: '', externalBrowser: false }));
      }
    );
    req.on('error', () => done({ wsUrl: '', externalBrowser: false }));
    req.on('timeout', () => {
      req.destroy();
      done({ wsUrl: '', externalBrowser: false });
    });
  });
}

async function fetchBrowserWsUrl(port, rejectExternal = false) {
  const info = await fetchBrowserVersionInfo(port);
  if (rejectExternal && info.externalBrowser) return '';
  return info.wsUrl;
}

function fetchTargetsResult(port) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (val) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };
    const req = http.get(
      { host: '127.0.0.1', port, path: '/json/list', timeout: 450 },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          done({ reachable: false, targets: [] });
          return;
        }
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            if (Array.isArray(parsed)) {
              done({ reachable: true, targets: parsed });
            } else {
              done({ reachable: false, targets: [] });
            }
          } catch {
            done({ reachable: false, targets: [] });
          }
        });
        res.on('error', () => done({ reachable: false, targets: [] }));
      }
    );
    req.on('error', () => done({ reachable: false, targets: [] }));
    req.on('timeout', () => {
      req.destroy();
      done({ reachable: false, targets: [] });
    });
  });
}

async function fetchTargets(port) {
  const res = await fetchTargetsResult(port);
  return res.targets;
}

function isAllowedOrigin(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return false;
  return activeConfig.allowedOrigins.some((prefix) => urlStr.startsWith(prefix));
}

function isEventDiscoveryEnabled() {
  return Boolean(
    !RUN_ONCE &&
      !daemonExiting &&
      activeConfig.enabled &&
      activeConfig.modules?.cdpEventDiscovery !== false
  );
}

function closeAllBrowserWatchers() {
  for (const [, entry] of browserWatchers.entries()) {
    entry.closing = true;
    try {
      entry.ws?.close();
    } catch {}
  }
  browserWatchers.clear();
  browserWatcherBackoffUntil.clear();
}

function isSkippedNonHost(t, nowMs = Date.now()) {
  const id = String(t?.id || t?.targetId || '').trim();
  if (!id) return false;
  const skipped = skippedNonHostTargets.get(id);
  if (!skipped || skipped.origin !== getTargetOriginKey(t.url)) return false;
  const attempts = skipped.attempts || 1;
  const ageMs = nowMs - (skipped.skippedAt || 0);
  const titleHasAg = String(t.title || '').includes('Antigravity');
  if (titleHasAg && !skipped.titleHadAg && attempts < 6 && ageMs >= 150) return false;
  if (titleHasAg && attempts < 6 && ageMs >= 3000) return false;
  if (attempts < 3 && ageMs >= 8000) return false;
  return true;
}

function isCandidateTargetInfo(t, nowMs = Date.now()) {
  if (!t || typeof t !== 'object') return false;
  const id = String(t.id || t.targetId || '').trim();
  if (!id) return false;
  const type = String(t.type || '');
  const url = String(t.url || '');
  if (!(type === 'page' || (type === 'iframe' && url.startsWith('plugin://swarm--')))) {
    return false;
  }
  if (url.startsWith('devtools://')) return false;
  if (!isAllowedOrigin(url)) return false;
  if (String(t.title || '').includes('Launchpad')) return false;
  if (isSkippedNonHost(t, nowMs)) return false;
  return true;
}

function handleBrowserTargetUpsert(info, watcherEntry) {
  if (!isEventDiscoveryEnabled()) return;
  if (!info || typeof info !== 'object') return;
  const targetId = String(info.targetId || info.id || '').trim();
  if (!targetId) return;

  const url = String(info.url || '');
  const title = String(info.title || '');
  const prevMeta = targetMetaMap.get(targetId);
  const nextParentId = info.parentId || prevMeta?.parentId || null;
  targetMetaMap.set(targetId, {
    type: info.type || prevMeta?.type || '',
    parentId: nextParentId,
    channel: watcherEntry.channel || prevMeta?.channel || 'stable',
    updatedAt: Date.now()
  });

  const skipped = skippedNonHostTargets.get(targetId);
  if (skipped && (!isAllowedOrigin(url) || getTargetOriginKey(url) !== skipped.origin)) {
    skippedNonHostTargets.delete(targetId);
  }

  const existingAttached = attachedTargets.get(targetId);
  if (existingAttached) {
    if (url || title) {
      existingAttached.updateTargetUrl?.(url, title);
    }
    return;
  }

  if (attachingTargetIds.has(targetId)) return;
  if (!isCandidateTargetInfo(info, Date.now())) return;

  const syntheticTarget = {
    id: targetId,
    type: info.type,
    title: info.title || '',
    url,
    parentId: nextParentId,
    webSocketDebuggerUrl: `ws://127.0.0.1:${watcherEntry.port}/devtools/page/${targetId}`
  };
  void attachTarget(syntheticTarget, watcherEntry.endpoint);
}

function handleBrowserTargetDestroyed(rawTargetId) {
  const targetId = String(rawTargetId || '').trim();
  if (!targetId) return;
  if (attachingTargetIds.has(targetId)) {
    destroyedWhileAttaching.add(targetId);
  }
  const entry = attachedTargets.get(targetId);
  if (entry) {
    attachedTargets.delete(targetId);
    try {
      entry.ws?.close();
    } catch {}
  }
  targetThemeModes.delete(targetId);
  targetDarkPresets.delete(targetId);
  targetLightPresets.delete(targetId);
  targetMetaMap.delete(targetId);
  skippedNonHostTargets.delete(targetId);
}

async function ensureBrowserWatcher(endpoint, port, browserWsPath = '', isFallbackPort = false) {
  if (!isEventDiscoveryEnabled() || !port) return false;
  const channel = endpoint?.channel || 'stable';
  const watcherKey = `${channel}:${port}`;

  // 同通道切换了新端口时，主动关闭旧端口上的残留 BrowserWatcher
  for (const [key, entry] of Array.from(browserWatchers.entries())) {
    if (entry.channel === channel && entry.port !== port) {
      entry.closing = true;
      browserWatchers.delete(key);
      browserWatcherBackoffUntil.delete(key);
      try {
        entry.ws?.close();
      } catch {}
    }
  }

  const desiredWsUrl = browserWsPath && browserWsPath.startsWith('/') ? `ws://127.0.0.1:${port}${browserWsPath}` : '';
  const existing = browserWatchers.get(watcherKey);
  if (existing && existing.ws) {
    const isAlive = existing.ws.readyState === WebSocket.CONNECTING || existing.ws.readyState === WebSocket.OPEN;
    const sameEndpointUrl = !desiredWsUrl || existing.wsUrl === desiredWsUrl;
    if (isAlive && sameEndpointUrl) {
      existing.endpoint = endpoint;
      return true;
    }
    existing.closing = true;
    browserWatchers.delete(watcherKey);
    try {
      existing.ws.close();
    } catch {}
  }

  const backoffUntil = browserWatcherBackoffUntil.get(watcherKey) || 0;
  if (Date.now() < backoffUntil) {
    return false;
  }

  const wsUrl = desiredWsUrl || (await fetchBrowserWsUrl(port, isFallbackPort));
  if (!wsUrl || !isEventDiscoveryEnabled()) return false;

  const existingAfterAwait = browserWatchers.get(watcherKey);
  if (
    existingAfterAwait &&
    existingAfterAwait.ws &&
    (existingAfterAwait.ws.readyState === WebSocket.CONNECTING || existingAfterAwait.ws.readyState === WebSocket.OPEN) &&
    existingAfterAwait.wsUrl === wsUrl
  ) {
    existingAfterAwait.endpoint = endpoint;
    return true;
  }

  try {
    const ws = new WebSocket(wsUrl);
    const watcherEntry = {
      ws,
      wsUrl,
      port,
      channel,
      endpoint,
      reconnectAfterMs: 0,
      closing: false
    };
    browserWatchers.set(watcherKey, watcherEntry);

    let msgId = 1;
    let disconnected = false;
    const watcherConnectTimer = setTimeout(() => {
      if (!disconnected && ws.readyState === WebSocket.CONNECTING) {
        try {
          ws.close();
        } catch {}
        handleDisconnect();
      }
    }, 3000);

    ws.addEventListener('open', () => {
      clearTimeout(watcherConnectTimer);
      if (watcherEntry.closing || !isEventDiscoveryEnabled()) {
        try {
          ws.close();
        } catch {}
        return;
      }
      browserWatcherBackoffUntil.delete(watcherKey);
      watcherEntry.reconnectAfterMs = 0;
      try {
        ws.send(
          JSON.stringify({
            id: msgId++,
            method: 'Target.setDiscoverTargets',
            params: { discover: true }
          })
        );
        console.log(`[Daemon] Browser CDP watcher connected (${channel}:${port})`);
      } catch {}
    });

    ws.addEventListener('message', (event) => {
      if (watcherEntry.closing || !isEventDiscoveryEnabled()) return;
      let msg;
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (!msg || !msg.method) return;
      if (msg.method === 'Target.targetCreated' || msg.method === 'Target.targetInfoChanged') {
        handleBrowserTargetUpsert(msg.params?.targetInfo, watcherEntry);
      } else if (msg.method === 'Target.targetDestroyed') {
        handleBrowserTargetDestroyed(msg.params?.targetId);
      }
    });

    const handleDisconnect = () => {
      if (disconnected) return;
      disconnected = true;
      clearTimeout(watcherConnectTimer);
      if (browserWatchers.get(watcherKey) === watcherEntry) {
        browserWatchers.delete(watcherKey);
      }
      if (
        !watcherEntry.closing &&
        isEventDiscoveryEnabled() &&
        browserWatchers.size === 0 &&
        attachingTargetIds.size === 0 &&
        !hasAnyAttachedHostPageTarget()
      ) {
        observeQuotaClientSessionLifecycle({
          reachableChannelCount: 0,
          attachingCount: 0,
          liveBrowserWatcherCount: 0,
          eventDiscoveryEnabled: true
        });
      }
      if (!watcherEntry.closing && isEventDiscoveryEnabled()) {
        const until = Date.now() + 5000;
        watcherEntry.reconnectAfterMs = until;
        browserWatcherBackoffUntil.set(watcherKey, until);
      }
    };

    ws.addEventListener('close', handleDisconnect);
    ws.addEventListener('error', handleDisconnect);
    return true;
  } catch {
    if (isEventDiscoveryEnabled()) {
      browserWatcherBackoffUntil.set(watcherKey, Date.now() + 5000);
    }
    return false;
  }
}

const CASCADE_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_WATCHED_CASCADES = 12;

function normalizeCascadeIdList(raw) {
  const candidates = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string') candidates.push(item);
    }
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed) {
      let decoded = trimmed;
      try {
        decoded = decodeURIComponent(trimmed);
      } catch {}
      for (const part of decoded.split(/[+,]/)) {
        candidates.push(part);
      }
    }
  }
  const seen = new Set();
  const out = [];
  for (const item of candidates) {
    const clean = String(item || '').trim().toLowerCase();
    if (!CASCADE_UUID_RE.test(clean) || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= MAX_WATCHED_CASCADES) break;
  }
  return out;
}

function parseMetricsSubscriptionPayload(rawPayload) {
  const raw = String(rawPayload ?? '').trim();
  if (!raw) return { valid: false, ids: [] };
  if (raw.startsWith('[')) {
    try {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        return { valid: true, ids: normalizeCascadeIdList(arr) };
      }
    } catch {}
    return { valid: false, ids: [] };
  }
  const ids = normalizeCascadeIdList(raw);
  return { valid: ids.length > 0, ids };
}

function resolveWslCandidatePathsForPosixPath(decodedPosixPath, endpoint = null) {
  if (process.platform !== 'win32') return [];
  const posix = String(decodedPosixPath || '');
  if (!posix.startsWith('/') || posix.includes('\0')) return [];

  const mntMatch = posix.match(/^\/mnt\/([a-zA-Z])(?:\/(.*))?$/);
  if (mntMatch) {
    const drive = mntMatch[1].toUpperCase();
    const rest = (mntMatch[2] || '').replace(/\//g, '\\');
    return [`${drive}:\\${rest}`];
  }

  if (/^\/(?:\/|[A-Za-z]:(?:\/|$))/.test(posix) || !/^\/[A-Za-z0-9._-]+\/[^\0\r\n]+$/.test(posix)) {
    return [];
  }

  const candidateDistros = [];
  const addDistro = (name) => {
    const clean = String(name || '').trim();
    if (!clean || /^docker-desktop/i.test(clean) || !/^[A-Za-z0-9._-]+$/.test(clean)) return;
    if (!candidateDistros.includes(clean)) candidateDistros.push(clean);
  };

  if (endpoint && endpoint.portFile) {
    const wslStatePath = path.join(path.dirname(endpoint.portFile), 'wsl_state.json');
    const wslState = readJsonSafe(wslStatePath, {});
    addDistro(wslState?.distro || wslState?.distroName || wslState?.defaultDistro);
  }
  addDistro(process.env.ANTIGRAVITY_WSL_DISTRO);
  for (const d of resolveWslDistrosFromRegistry()) {
    addDistro(d);
  }
  if (candidateDistros.length === 0) return [];

  const runningWsl = resolveRunningWslDistros();
  const activeDistros = runningWsl.ok
    ? candidateDistros.filter((d) => runningWsl.distros.has(d.toLowerCase()))
    : [];
  if (activeDistros.length === 0) return [];

  const winRel = posix.replace(/\//g, '\\');
  const out = [];
  for (const distro of activeDistros) {
    out.push(`\\\\wsl.localhost\\${distro}${winRel}`);
    out.push(`\\\\wsl$\\${distro}${winRel}`);
  }
  return out;
}

function resolveSafeLocalFileFromUrl(rawUrl, endpoint = null) {
  if (typeof rawUrl !== 'string') {
    return { ok: false, reason: 'invalid_payload_type' };
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 4096 || /[\0\r\n]/.test(trimmed)) {
    return { ok: false, reason: 'invalid_payload_format' };
  }

  let u;
  try {
    u = new URL(trimmed);
  } catch {
    return { ok: false, reason: 'invalid_url' };
  }
  if (u.protocol !== 'file:' || u.username || u.password) {
    return { ok: false, reason: 'disallowed_scheme_or_auth' };
  }
  u.search = '';
  u.hash = '';
  u.pathname = u.pathname.replace(/^\/([A-Za-z])%3A(\/|$)/i, '/$1:$2');

  const hostLow = (u.hostname || '').toLowerCase();
  const candidatePaths = [];
  if (hostLow === '' || hostLow === 'localhost') {
    let directPath = '';
    try {
      directPath = fileURLToPath(u);
    } catch {
      directPath = '';
    }
    if (directPath) {
      candidatePaths.push(directPath);
    } else if (process.platform === 'win32') {
      let decoded = '';
      try {
        decoded = decodeURIComponent(u.pathname || '');
      } catch {
        return { ok: false, reason: 'invalid_uri_encoding' };
      }
      if (!decoded || decoded.includes('\0')) {
        return { ok: false, reason: 'invalid_pathname' };
      }
      candidatePaths.push(...resolveWslCandidatePathsForPosixPath(decoded, endpoint));
    }
  } else if (
    process.platform === 'win32' &&
    (hostLow === 'wsl.localhost' || hostLow === 'wsl$' || hostLow === 'wsl%24')
  ) {
    let decoded = '';
    try {
      decoded = decodeURIComponent(u.pathname || '');
    } catch {
      return { ok: false, reason: 'invalid_uri_encoding' };
    }
    if (!/^\/[^/]+\/.+/.test(decoded) || decoded.includes('\0')) {
      return { ok: false, reason: 'invalid_wsl_unc_path' };
    }
    const winRel = decoded.replace(/\//g, '\\');
    const hosts = hostLow === 'wsl.localhost' ? ['wsl.localhost', 'wsl$'] : ['wsl$', 'wsl.localhost'];
    for (const h of hosts) {
      candidatePaths.push(`\\\\${h}${winRel}`);
    }
  } else {
    return { ok: false, reason: 'disallowed_file_host' };
  }

  if (candidatePaths.length === 0) {
    return { ok: false, reason: 'no_candidate_path' };
  }

  let realPath = '';
  for (const cand of candidatePaths) {
    if (!cand || typeof cand !== 'string' || cand.includes('\0')) continue;
    try {
      realPath = fs.realpathSync(cand);
      if (realPath) break;
    } catch {}
  }
  if (!realPath) {
    return { ok: false, reason: 'realpath_failed' };
  }

  if (!/^(?:[A-Za-z]:[\\/]|\\\\|\/)/.test(realPath) || /[\0\r\n]/.test(realPath)) {
    return { ok: false, reason: 'invalid_resolved_path' };
  }

  if (process.platform === 'win32' && realPath.replace(/^[A-Za-z]:/, '').includes(':')) {
    return { ok: false, reason: 'ntfs_ads_forbidden' };
  }

  let st;
  try {
    st = fs.statSync(realPath);
  } catch {
    return { ok: false, reason: 'stat_failed' };
  }
  if (!st.isFile()) {
    return { ok: false, reason: 'not_regular_file' };
  }

  return { ok: true, realPath };
}

function resolveSafeBrowserPreviewFileUrl(rawPayload, endpoint = null) {
  const fileRes = resolveSafeLocalFileFromUrl(rawPayload, endpoint);
  if (!fileRes.ok) return fileRes;

  const { realPath } = fileRes;
  const ext = path.extname(realPath);
  if (!BROWSER_PREVIEW_EXT_WHITELIST_RE.test(ext)) {
    return { ok: false, reason: 'extension_not_allowed', ext };
  }

  const safeFileUrl = pathToFileURL(realPath).href;
  if (!safeFileUrl.startsWith('file://') || /[\0\r\n]/.test(safeFileUrl)) {
    return { ok: false, reason: 'invalid_safe_file_url' };
  }
  return { ok: true, realPath, safeFileUrl };
}

function launchSafeFileUrlInDefaultBrowser(safeFileUrl, realPath = '') {
  if (!safeFileUrl || typeof safeFileUrl !== 'string') return;
  if (process.platform === 'win32') {
    let winTarget = typeof realPath === 'string' && realPath.trim() ? realPath.trim() : '';
    if (!winTarget && safeFileUrl.startsWith('file://')) {
      try {
        winTarget = fileURLToPath(safeFileUrl);
      } catch {}
    }
    if (!winTarget || /[\0\r\n]/.test(winTarget)) return;
    winTarget = winTarget.replace(/^\\\\\?\\UNC\\/i, '\\\\').replace(/^\\\\\?\\/, '');
    if (!BROWSER_PREVIEW_EXT_WHITELIST_RE.test(path.win32.extname(winTarget))) return;
    const isPureAscii = /^[\x20-\x7e]+$/.test(winTarget) && /^[\x20-\x7e]+$/.test(safeFileUrl);
    if (isPureAscii && safeFileUrl.startsWith('file://')) {
      execFile('rundll32.exe', ['url.dll,FileProtocolHandler', safeFileUrl], { windowsHide: true, timeout: 15000 }, () => {});
      return;
    }
    const cleanEnv = { ...process.env };
    delete cleanEnv.ELECTRON_RUN_AS_NODE;
    cleanEnv.__AG_OPEN_TARGET = winTarget;
    const psExe = process.env.SystemRoot
      ? path.win32.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
      : 'powershell.exe';
    execFile(
      psExe,
      ['-NoProfile', '-NonInteractive', '-Command', 'Invoke-Item -LiteralPath $env:__AG_OPEN_TARGET'],
      { windowsHide: true, timeout: 15000, env: cleanEnv },
      () => {}
    );
  } else if (process.platform === 'darwin') {
    execFile('open', [safeFileUrl], () => {});
  } else {
    execFile('xdg-open', [safeFileUrl], () => {});
  }
}

function launchSafeFileInDetectedEditor(rawPayload, endpoint = null) {
  if (typeof rawPayload !== 'string' || rawPayload.length > 4608) {
    return { ok: false, reason: 'invalid_payload' };
  }
  let req;
  try {
    req = JSON.parse(rawPayload);
  } catch {
    return { ok: false, reason: 'invalid_json' };
  }
  const editorId = typeof req?.id === 'string' ? req.id.trim().toLowerCase() : '';
  const editors = detectInstalledExternalEditors();
  const editor = editors.byId.get(editorId);
  if (!editor || !editor.execPath) {
    return { ok: false, reason: 'editor_not_installed' };
  }
  if (!fs.existsSync(editor.execPath)) {
    return { ok: false, reason: 'editor_missing_on_disk' };
  }

  const fileRes = resolveSafeLocalFileFromUrl(req?.fileUrl, endpoint);
  if (!fileRes.ok) return fileRes;

  const { realPath } = fileRes;
  const rawLine = Number(req?.line);
  const line = Number.isInteger(rawLine) && rawLine > 0 && rawLine <= 10000000 ? rawLine : 0;

  let editorArgs;
  if (editor.family === 'jetbrains') {
    editorArgs = line > 0 ? ['--line', String(line), realPath] : [realPath];
  } else if (editor.family === 'zed') {
    editorArgs = [line > 0 ? `${realPath}:${line}:1` : realPath];
  } else if (editor.family === 'sublime') {
    editorArgs = [line > 0 ? `${realPath}:${line}` : realPath];
  } else {
    editorArgs = ['--goto', line > 0 ? `${realPath}:${line}:1` : realPath];
  }

  const cleanEnv = { ...process.env };
  delete cleanEnv.ELECTRON_RUN_AS_NODE;

  if (process.platform === 'darwin' && editor.isMacApp) {
    const child = spawn('/usr/bin/open', ['-a', editor.execPath, '--args', ...editorArgs], {
      env: cleanEnv,
      detached: true,
      stdio: 'ignore'
    });
    child.once('error', (err) => {
      try {
        console.warn('[Daemon] External editor launch failed:', err?.message || err);
      } catch {}
    });
    child.unref();
  } else {
    // Win32 execPaths are validated as .exe by isValidEditorEntryOnDisk() / extractExeFromWinCmdWrapper().
    // Rejecting .cmd/.bat here also prevents Node 20.12+/22+ synchronous spawn EINVAL (CVE-2024-27980).
    if (process.platform === 'win32' && !/\.exe$/i.test(editor.execPath)) {
      return { ok: false, reason: 'invalid_win32_editor_exe' };
    }
    const child = spawn(editor.execPath, editorArgs, {
      env: cleanEnv,
      detached: true,
      stdio: 'ignore',
      windowsHide: false
    });
    child.once('error', (err) => {
      try {
        console.warn('[Daemon] External editor launch failed:', err?.message || err);
      } catch {}
    });
    child.unref();
  }
  return { ok: true, editorId, realPath, line };
}

const DEFAULT_VIBE_I18N_OVERRIDE_TEMPLATE = {
  _comment:
    '船板「自定义汉化优化」个人词库槽（升级永不覆盖，保存后约 2.5 秒自动热生效；亦可在 user/i18n/*.json 放入独立词包）',
  _vibe_prompt:
    '直接将本文件交给 AI（Vibe Coding）即可定制你的界面用词：1. terms 填全局词汇替换（一处修改全站长短句同步生效，支持中英互改）；2. byZh 填你在当前中文界面上看到的任意不满意中文句子（无论是官方原译还是船板默认译文均可直接匹配，标点/省略号自动容错）；3. byEn 填英文原句精确覆盖（顶层直接写 英文:中文 的传统写法也完全兼容）。注意保留原句中的 $变量$ 或 # 占位符。',
  terms: {},
  byZh: {},
  byEn: {}
};

function findTargetEditLineInJson(filePath) {
  try {
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    const idx = lines.findIndex((l) => /"(?:terms|byZh|byEn)"\s*:/.test(l));
    return idx >= 0 ? idx + 1 : 1;
  } catch {
    return 1;
  }
}

function ensureAndOpenUserThemesDir() {
  if (SAFE_MODE || RUN_ONCE) return { ok: false, reason: 'safe_or_once_mode' };
  const themesDir = path.join(USER_DIR, 'themes');
  const assetsDir = path.join(themesDir, 'assets');
  const templatePath = path.join(themesDir, '_template.jsonc');
  try {
    fs.mkdirSync(themesDir, { recursive: true });
    fs.mkdirSync(assetsDir, { recursive: true });
    if (!fs.existsSync(templatePath)) {
      const tmpPath = `${templatePath}.tmp-${process.pid}-init`;
      atomicWriteTextFileSync(tmpPath, templatePath, DEFAULT_VIBE_USER_THEME_TEMPLATE_JSONC);
    }
  } catch (err) {
    return { ok: false, reason: err?.message || 'fs_error' };
  }

  const realDir = fs.existsSync(themesDir) ? fs.realpathSync(themesDir) : themesDir;
  const cleanEnv = { ...process.env };
  delete cleanEnv.ELECTRON_RUN_AS_NODE;

  try {
    if (process.platform === 'darwin') {
      const child = spawn('/usr/bin/open', [realDir], { env: cleanEnv, detached: true, stdio: 'ignore' });
      child.once('error', () => {});
      child.unref();
    } else if (process.platform === 'win32') {
      const child = spawn('explorer.exe', [realDir], {
        env: cleanEnv,
        detached: true,
        stdio: 'ignore',
        windowsHide: false
      });
      child.once('error', () => {});
      child.unref();
    } else {
      const child = spawn('xdg-open', [realDir], { env: cleanEnv, detached: true, stdio: 'ignore' });
      child.once('error', () => {});
      child.unref();
    }
    return { ok: true, realDir };
  } catch (err) {
    return { ok: false, reason: err?.message || 'open_failed' };
  }
}

function ensureAndOpenUserCustomI18nFile() {
  if (SAFE_MODE || RUN_ONCE) return { ok: false, reason: 'safe_or_once_mode' };
  const overridePath = path.join(USER_DIR, 'i18n.override.json');
  const packsDir = path.join(USER_DIR, 'i18n');
  try {
    fs.mkdirSync(USER_DIR, { recursive: true });
    fs.mkdirSync(packsDir, { recursive: true });
    let shouldSeedTemplate = !fs.existsSync(overridePath);
    if (!shouldSeedTemplate) {
      try {
        const raw = fs.readFileSync(overridePath, 'utf8').replace(/^\uFEFF/, '').trim();
        if (!raw) {
          shouldSeedTemplate = true;
        } else {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            const nonCommentKeys = Object.keys(parsed).filter((k) => !k.startsWith('_'));
            if (nonCommentKeys.length === 0) {
              shouldSeedTemplate = true;
            }
          }
        }
      } catch {
        // User may currently have an in-progress syntax error in the file; never overwrite it!
        shouldSeedTemplate = false;
      }
    }
    if (shouldSeedTemplate) {
      const tmpPath = `${overridePath}.tmp-${process.pid}-init`;
      atomicWriteTextFileSync(tmpPath, overridePath, `${JSON.stringify(DEFAULT_VIBE_I18N_OVERRIDE_TEMPLATE, null, 2)}\n`);
    }
  } catch (err) {
    return { ok: false, reason: err?.message || 'fs_error' };
  }

  const realPath = fs.existsSync(overridePath) ? fs.realpathSync(overridePath) : overridePath;
  const targetLine = findTargetEditLineInJson(realPath);
  const editors = detectInstalledExternalEditors();
  const preferredOrder = ['antigravity', 'cursor', 'vscode', 'vscode-insiders', 'windsurf', 'zed', 'trae', 'sublime'];
  let chosen = null;
  for (const id of preferredOrder) {
    const ed = editors.byId.get(id);
    if (ed && ed.execPath && fs.existsSync(ed.execPath)) {
      chosen = ed;
      break;
    }
  }
  if (!chosen) {
    for (const ed of editors.byId.values()) {
      if (ed && ed.execPath && fs.existsSync(ed.execPath)) {
        chosen = ed;
        break;
      }
    }
  }

  const cleanEnv = { ...process.env };
  delete cleanEnv.ELECTRON_RUN_AS_NODE;

  if (chosen) {
    let editorArgs;
    if (chosen.family === 'jetbrains') editorArgs = ['--line', String(targetLine), realPath];
    else if (chosen.family === 'zed') editorArgs = [`${realPath}:${targetLine}:1`];
    else if (chosen.family === 'sublime') editorArgs = [`${realPath}:${targetLine}`];
    else editorArgs = ['--goto', `${realPath}:${targetLine}:1`];

    if (process.platform === 'darwin' && chosen.isMacApp) {
      const child = spawn('/usr/bin/open', ['-a', chosen.execPath, '--args', ...editorArgs], {
        env: cleanEnv,
        detached: true,
        stdio: 'ignore'
      });
      child.once('error', () => {});
      child.unref();
      return { ok: true, editorId: chosen.id, realPath };
    }
    if (process.platform !== 'win32' || /\.exe$/i.test(chosen.execPath)) {
      const child = spawn(chosen.execPath, editorArgs, {
        env: cleanEnv,
        detached: true,
        stdio: 'ignore',
        windowsHide: false
      });
      child.once('error', () => {});
      child.unref();
      return { ok: true, editorId: chosen.id, realPath };
    }
  }

  // Fallback to OS default text editor when no external code IDE is detected
  if (process.platform === 'darwin') {
    const child = spawn('/usr/bin/open', ['-t', realPath], { env: cleanEnv, detached: true, stdio: 'ignore' });
    child.once('error', () => {});
    child.unref();
  } else if (process.platform === 'win32') {
    const child = spawn('notepad.exe', [realPath], {
      env: cleanEnv,
      detached: true,
      stdio: 'ignore',
      windowsHide: false
    });
    child.once('error', () => {});
    child.unref();
  } else {
    const linuxGuiEditors = ['/usr/bin/gedit', '/usr/bin/kate', '/usr/bin/mousepad', '/usr/bin/xed'];
    const foundLinuxEd = linuxGuiEditors.find((p) => fs.existsSync(p));
    if (foundLinuxEd) {
      const child = spawn(foundLinuxEd, [realPath], { env: cleanEnv, detached: true, stdio: 'ignore' });
      child.once('error', () => {});
      child.unref();
    } else {
      execFile('xdg-open', [realPath], () => {});
    }
  }
  return { ok: true, editorId: 'os-default-text', realPath };
}

const PRELOAD_CM_HOOK_REV = 3;
const CM_HOOK_CIRCUIT_BREAKER_TTL_MS = 10 * 60 * 1000;
const cmHookUnsupportedEndpoints = new Map(); // key: `${channel}:${port}` -> { zeroHits, blockedUntil }

function isCmEndpointCircuitOpen(endpointKey) {
  const rec = cmHookUnsupportedEndpoints.get(endpointKey);
  if (!rec) return false;
  if (rec.blockedUntil > 0 && Date.now() < rec.blockedUntil) return true;
  if (rec.blockedUntil > 0) cmHookUnsupportedEndpoints.delete(endpointKey);
  return false;
}

// Runs inside Electron Isolated Context: unwraps ipcRenderer or owner along prototype chain, installs REV=3 CustomEvent wrapper (with reqId nonce) + mergeLabelsOnly + clean unhook
const PRELOAD_CM_INSTALLER_EXPR = `(function(cand) {
  const ipc = cand && typeof cand === 'object'
    ? (typeof cand.invoke === 'function' && typeof cand.send === 'function' && typeof cand.on === 'function'
        ? cand
        : (cand.ipcRenderer && typeof cand.ipcRenderer.invoke === 'function' && typeof cand.ipcRenderer.send === 'function'
            ? cand.ipcRenderer
            : null))
    : null;
  if (!ipc) return 0;
  let owner = ipc;
  while (owner && owner !== Object.prototype && !Object.prototype.hasOwnProperty.call(owner, 'invoke')) {
    owner = Object.getPrototypeOf(owner);
  }
  if (!owner || owner === Object.prototype || typeof owner.invoke !== 'function') return 0;
  const origInvoke = typeof owner.__ag_orig_invoke === 'function' ? owner.__ag_orig_invoke : owner.invoke;
  if (typeof owner.__ag_orig_invoke !== 'function') {
    Object.defineProperty(owner, '__ag_orig_invoke', {
      value: origInvoke,
      configurable: true,
      enumerable: false,
      writable: false
    });
  }
  function mergeLabelsOnly(origArr, transArr) {
    if (!Array.isArray(origArr) || !Array.isArray(transArr) || origArr.length !== transArr.length) {
      return origArr;
    }
    let changed = false;
    const out = new Array(origArr.length);
    for (let i = 0; i < origArr.length; i++) {
      const o = origArr[i];
      const t = transArr[i];
      if (!o || typeof o !== 'object') {
        out[i] = o;
        continue;
      }
      if (!t || typeof t !== 'object' || (o.id ?? '') !== (t.id ?? '') || (o.type ?? '') !== (t.type ?? '')) {
        return origArr;
      }
      const nextLabel = typeof t.label === 'string' && typeof o.label === 'string' ? t.label : o.label;
      let nextSub = o.submenu;
      if (Array.isArray(o.submenu) && o.submenu.length > 0 && Array.isArray(t.submenu)) {
        nextSub = mergeLabelsOnly(o.submenu, t.submenu);
      }
      if (nextLabel !== o.label || nextSub !== o.submenu) {
        changed = true;
        const copy = Object.assign({}, o, { label: nextLabel });
        if (Array.isArray(o.submenu)) copy.submenu = nextSub;
        out[i] = copy;
      } else {
        out[i] = o;
      }
    }
    return changed ? out : origArr;
  }
  let cmReqSeq = 0;
  const wrapper = function(channel, ...args) {
    if (
      channel === 'window:show-context-menu' &&
      Array.isArray(args[0]) &&
      args[0].length > 0 &&
      typeof document !== 'undefined' &&
      document.documentElement
    ) {
      const uiLang = document.documentElement.getAttribute('data-ag-lang');
      if (uiLang && uiLang !== 'en') {
        const reqId = 'cm-' + Date.now() + '-' + (++cmReqSeq) + '-' + Math.random().toString(36).slice(2, 8);
        let resItems = null;
        const onRes = (ev) => {
          if (resItems !== null || !ev || typeof ev.detail !== 'string') return;
          try {
            const parsedRes = JSON.parse(ev.detail);
            if (parsedRes && parsedRes.reqId === reqId && Array.isArray(parsedRes.items)) {
              resItems = parsedRes.items;
            }
          } catch (e0) {}
        };
        document.addEventListener('__ag_cm_res', onRes);
        try {
          document.dispatchEvent(new CustomEvent('__ag_cm_req', { detail: JSON.stringify({ reqId, items: args[0] }) }));
          if (resItems) {
            args[0] = mergeLabelsOnly(args[0], resItems);
          }
        } catch (e) {
        } finally {
          try {
            document.removeEventListener('__ag_cm_res', onRes);
          } catch (e2) {}
        }
      }
    }
    return origInvoke.apply(this, [channel, ...args]);
  };
  try {
    Object.defineProperty(owner, 'invoke', {
      value: wrapper,
      writable: true,
      enumerable: false,
      configurable: true
    });
  } catch (e) {
    return 0;
  }
  if (owner.invoke !== wrapper) return 0;
  const symIpc = Symbol.for('ag.ipcR');
  const symUnhook = Symbol.for('ag.unhookCm');
  Object.defineProperty(globalThis, symIpc, { value: owner, configurable: true, enumerable: false, writable: true });
  Object.defineProperty(globalThis, symUnhook, {
    value: function() {
      try {
        if (typeof owner.__ag_orig_invoke === 'function') {
          Object.defineProperty(owner, 'invoke', {
            value: owner.__ag_orig_invoke,
            writable: true,
            enumerable: false,
            configurable: true
          });
        }
        delete owner.__ag_orig_invoke;
        delete globalThis.__ag_preload_cm_hook_rev;
        delete globalThis[symIpc];
        delete globalThis[symUnhook];
      } catch (e) {}
    },
    configurable: true,
    enumerable: false,
    writable: true
  });
  globalThis.__ag_preload_cm_hook_rev = ${PRELOAD_CM_HOOK_REV};
  return 1;
})`;

function attachTarget(target, endpoint) {
  const wsUrl = target.webSocketDebuggerUrl;
  if (!wsUrl) return Promise.resolve(false);
  if (attachedTargets.has(target.id) || attachingTargetIds.has(target.id)) {
    return Promise.resolve(false);
  }
  attachingTargetIds.add(target.id);
  destroyedWhileAttaching.delete(target.id);

  return new Promise((resolveAttach) => {
    let ws = null;
    let settled = false;
    const finishAttach = (ok) => {
      if (!settled) {
        settled = true;
        clearTimeout(attachTimeout);
        attachingTargetIds.delete(target.id);
        if (destroyedWhileAttaching.delete(target.id)) {
          if (attachedTargets.get(target.id)?.ws === ws) {
            attachedTargets.delete(target.id);
          }
          targetThemeModes.delete(target.id);
          targetDarkPresets.delete(target.id);
          targetLightPresets.delete(target.id);
          targetMetaMap.delete(target.id);
          skippedNonHostTargets.delete(target.id);
          try {
            ws?.close();
          } catch {}
          resolveAttach(false);
          return;
        }
        resolveAttach(ok);
      }
    };
    const attachTimeout = setTimeout(() => finishAttach(false), 2500);

    try {
      ws = new WebSocket(wsUrl);
      let msgId = 1;
      let watchedCascadeIds = [];
      let hasExplicitSubscription = false;
      const perCascadeState = new Map(); // cascadeId -> { lastPushedHash, lastRenderedSig }
      let evalScriptId = null;
      const pendingCallbacks = new Map();
      let currentTargetUrl = String(target.url || '');
      let currentTargetTitle = String(target.title || '');
      let hostConfirmed = false;
      let nonHostSettled = false;
      let pendingProbe = false;
      let probingPending = false;
      let pendingRecheckQueued = false;
      let pendingRetryCount = 0;
      let pendingRetryTimer = null;
      let runtimeEnabled = false;
      let pageEnabled = false;
      let bindingsAdded = false;
      let initialAttachDone = false;
      let navDebounceTimer = null;
      let lastHardReloadAt = 0;
      let preloadIsolatedContextId = null;
      let preloadCmHookedContextId = null;
      let preloadCmHookInFlight = null;
      const cmHookAttemptsByCtx = new Map(); // ctxId -> { count, nextAllowedAt }

      const send = (method, params = {}, timeoutMs = 2500) =>
        new Promise((resolve) => {
          if (ws.readyState !== WebSocket.OPEN) return resolve(null);
          const id = msgId++;
          const timer = setTimeout(() => {
            pendingCallbacks.delete(id);
            resolve(null);
          }, timeoutMs);
          pendingCallbacks.set(id, (msg) => {
            clearTimeout(timer);
            resolve(msg);
          });
          ws.send(JSON.stringify({ id, method, params }));
        });

      const removePreloadContextMenuHook = async () => {
        preloadCmHookedContextId = null;
        const ctxId = preloadIsolatedContextId;
        if (target.type !== 'page' || ctxId === null || ws.readyState !== WebSocket.OPEN) {
          return false;
        }
        try {
          await send('Runtime.evaluate', {
            contextId: ctxId,
            returnByValue: true,
            expression: `(function(){ const fn = globalThis[Symbol.for('ag.unhookCm')]; if (typeof fn === 'function') { fn(); return true; } return false; })()`
          });
          return true;
        } catch {
          return false;
        }
      };

      const ensurePreloadContextMenuHook = () => {
        const endpointKey = `${endpoint.channel}:${endpoint.port}`;
        if (
          target.type !== 'page' ||
          !hostConfirmed ||
          nonHostSettled ||
          !activeConfig.enabled ||
          activeConfig.modules?.i18n === false ||
          activeConfig.installedLocale === 'none' ||
          preloadIsolatedContextId === null ||
          ws.readyState !== WebSocket.OPEN ||
          isCmEndpointCircuitOpen(endpointKey)
        ) {
          return Promise.resolve(false);
        }
        if (preloadCmHookedContextId === preloadIsolatedContextId) {
          return Promise.resolve(true);
        }
        if (preloadCmHookInFlight) {
          return preloadCmHookInFlight;
        }
        const ctxId = preloadIsolatedContextId;
        const attemptRec = cmHookAttemptsByCtx.get(ctxId) || { count: 0, nextAllowedAt: 0 };
        if (Date.now() < attemptRec.nextAllowedAt) {
          return Promise.resolve(false);
        }

        preloadCmHookInFlight = (async () => {
          const objGroup = `ag-preload-cm-${ctxId}`;
          try {
            // Tier 1 (0.3ms, 0 GC): Check existing REV or upgrade in-place via cached Symbol.for('ag.ipcR')
            const fastRes = await send('Runtime.evaluate', {
              contextId: ctxId,
              returnByValue: true,
              expression: `(function() {
                if (globalThis.__ag_preload_cm_hook_rev === ${PRELOAD_CM_HOOK_REV}) return 2;
                const cached = globalThis[Symbol.for('ag.ipcR')];
                if (cached) return ${PRELOAD_CM_INSTALLER_EXPR}(cached);
                return 0;
              })()`
            });
            const fastVal = Number(fastRes?.result?.result?.value) || 0;
            if (fastVal > 0) {
              preloadCmHookedContextId = ctxId;
              cmHookAttemptsByCtx.delete(ctxId);
              cmHookUnsupportedEndpoints.delete(endpointKey);
              return true;
            }
            if (ws.readyState !== WebSocket.OPEN || preloadIsolatedContextId !== ctxId) {
              return false;
            }

            // Tier 2 (~5.9ms, 0 GC): Locate ipcRenderer via preload window event listener [[Scopes]]
            const winRes = await send('Runtime.evaluate', {
              contextId: ctxId,
              objectGroup: objGroup,
              expression: 'window'
            });
            const winObjId = winRes?.result?.result?.objectId;
            if (winObjId) {
              const listenersRes = await send('DOMDebugger.getEventListeners', { objectId: winObjId });
              const listeners = listenersRes?.result?.listeners || [];
              for (const l of listeners) {
                if (!l?.handler?.objectId) continue;
                const propsRes = await send('Runtime.getProperties', {
                  objectId: l.handler.objectId,
                  ownProperties: false
                });
                const scopesProp = (propsRes?.result?.internalProperties || []).find((p) => p.name === '[[Scopes]]');
                if (!scopesProp?.value?.objectId) continue;
                const scopesArrRes = await send('Runtime.getProperties', {
                  objectId: scopesProp.value.objectId,
                  ownProperties: true
                });
                for (const sp of scopesArrRes?.result?.result || []) {
                  if (!sp?.value?.objectId || sp.value.description === 'Global') continue;
                  const varsRes = await send('Runtime.getProperties', {
                    objectId: sp.value.objectId,
                    ownProperties: true
                  });
                  for (const v of varsRes?.result?.result || []) {
                    if (!v?.value?.objectId) continue;
                    const installRes = await send('Runtime.callFunctionOn', {
                      objectId: v.value.objectId,
                      returnByValue: true,
                      functionDeclaration: `function() { return ${PRELOAD_CM_INSTALLER_EXPR}(this); }`
                    });
                    if (Number(installRes?.result?.result?.value) > 0) {
                      preloadCmHookedContextId = ctxId;
                      cmHookAttemptsByCtx.delete(ctxId);
                      cmHookUnsupportedEndpoints.delete(endpointKey);
                      return true;
                    }
                  }
                }
              }
            }

            if (ws.readyState !== WebSocket.OPEN || preloadIsolatedContextId !== ctxId) {
              return false;
            }

            // Tier 3 (Remote SSH window fallback): Runtime.queryObjects with exponential backoff & TTL circuit-breaker
            const protoRes = await send('Runtime.evaluate', {
              contextId: ctxId,
              objectGroup: objGroup,
              expression: 'Object.prototype'
            });
            const protoId = protoRes?.result?.result?.objectId;
            if (!protoId) {
              const idx = Math.min(attemptRec.count, 2);
              attemptRec.count += 1;
              attemptRec.nextAllowedAt = Date.now() + [5000, 30000, 300000][idx];
              cmHookAttemptsByCtx.set(ctxId, attemptRec);
              return false;
            }
            const qoRes = await send(
              'Runtime.queryObjects',
              {
                prototypeObjectId: protoId,
                objectGroup: objGroup
              },
              6000
            );
            const arrId = qoRes?.result?.objects?.objectId;
            if (!arrId) {
              const idx = Math.min(attemptRec.count, 2);
              attemptRec.count += 1;
              attemptRec.nextAllowedAt = Date.now() + [5000, 30000, 300000][idx];
              cmHookAttemptsByCtx.set(ctxId, attemptRec);
              return false;
            }
            const hookRes = await send('Runtime.callFunctionOn', {
              objectId: arrId,
              returnByValue: true,
              functionDeclaration: `function() {
                const installFn = ${PRELOAD_CM_INSTALLER_EXPR};
                for (let i = 0; i < this.length; i++) {
                  const o = this[i];
                  if (!o || typeof o !== 'object') continue;
                  try {
                    if (installFn(o) > 0) return 1;
                  } catch (e) {}
                }
                return 0;
              }`
            });
            const count = Number(hookRes?.result?.result?.value) || 0;
            if (count > 0) {
              preloadCmHookedContextId = ctxId;
              cmHookAttemptsByCtx.delete(ctxId);
              cmHookUnsupportedEndpoints.delete(endpointKey);
              return true;
            }
            const idx = Math.min(attemptRec.count, 2);
            attemptRec.count += 1;
            attemptRec.nextAllowedAt = Date.now() + [5000, 30000, 300000][idx];
            cmHookAttemptsByCtx.set(ctxId, attemptRec);
            const epRec = cmHookUnsupportedEndpoints.get(endpointKey) || { zeroHits: 0, blockedUntil: 0 };
            epRec.zeroHits += 1;
            if (epRec.zeroHits >= 2) {
              epRec.blockedUntil = Date.now() + CM_HOOK_CIRCUIT_BREAKER_TTL_MS;
              console.warn(`[Daemon] Preload IpcRenderer not found on ${endpointKey} (${epRec.zeroHits}x); native context menu i18n paused for 10m.`);
            }
            cmHookUnsupportedEndpoints.set(endpointKey, epRec);
            return false;
          } catch {
            const idx = Math.min(attemptRec.count, 2);
            attemptRec.count += 1;
            attemptRec.nextAllowedAt = Date.now() + [5000, 30000, 300000][idx];
            cmHookAttemptsByCtx.set(ctxId, attemptRec);
            return false;
          } finally {
            try {
              await send('Runtime.releaseObjectGroup', { objectGroup: objGroup });
            } catch {}
            preloadCmHookInFlight = null;
            if (
              preloadIsolatedContextId !== null &&
              preloadIsolatedContextId !== ctxId &&
              preloadCmHookedContextId !== preloadIsolatedContextId
            ) {
              queueMicrotask(() => {
                void ensurePreloadContextMenuHook();
              });
            }
          }
        })();
        return preloadCmHookInFlight;
      };

      let newDocQueue = Promise.resolve();
      let lastNewDocSig = '';

      const buildTargetInjectScript = () => {
        const uiLangVal = activeConfig.modules?.i18n === false ? 'en' : 'target';
        if (target.type !== 'iframe') {
          return {
            script: activeConfig.enabled
              ? `window.__ag_host_ui_lang=${JSON.stringify(uiLangVal)};\n${cachedInjectScript}`
              : cachedInjectScript,
            parentMode: '',
            parentDarkPreset: '',
            parentLightPreset: '',
            uiLangVal
          };
        }
        if (!activeConfig.enabled) {
          return { script: cachedIframeInjectScript, parentMode: '', parentDarkPreset: '', parentLightPreset: '', uiLangVal };
        }
        const parentMode = resolveParentThemeMode(target, endpoint) || '';
        const parentDarkPreset = resolveParentDarkPreset(target, endpoint) || '';
        const parentLightPreset = resolveParentLightPreset(target, endpoint) || '';
        const modeVal = parentMode === 'dark' || parentMode === 'light' ? parentMode : null;
        const darkVal = isValidDarkPresetName(parentDarkPreset) ? parentDarkPreset : null;
        const lightVal = parentLightPreset ? normalizeLightPresetValue(parentLightPreset) : null;
        return {
          script: `window.__ag_host_theme_mode=${modeVal ? JSON.stringify(modeVal) : 'null'};\nwindow.__ag_host_dark_preset=${darkVal ? JSON.stringify(darkVal) : 'null'};\nwindow.__ag_host_light_preset=${lightVal ? JSON.stringify(lightVal) : 'null'};\nwindow.__ag_host_ui_lang=${JSON.stringify(uiLangVal)};\n${cachedIframeInjectScript}`,
          parentMode: modeVal || '',
          parentDarkPreset: darkVal || '',
          parentLightPreset: lightVal || '',
          uiLangVal
        };
      };

      const updateNewDocScript = (force = false) => {
        newDocQueue = newDocQueue
          .then(async () => {
            const { script, parentMode, parentDarkPreset, parentLightPreset, uiLangVal } = buildTargetInjectScript();
            const updSig = target.type === 'page' ? getUpdateStatusPreloadSig() : '';
            const nextSig = `${activeConfig.enabled}|${cachedPatchVersion}|${activeConfig.preset || ''}|${activeConfig.darkPreset || ''}|${uiLangVal || ''}|${parentMode}|${parentDarkPreset || ''}|${parentLightPreset || ''}|${updSig}`;
            if (!force && evalScriptId && nextSig === lastNewDocSig) return;
            if (evalScriptId) {
              await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: evalScriptId });
              evalScriptId = null;
            }
            if (activeConfig.enabled) {
              const addRes = await send('Page.addScriptToEvaluateOnNewDocument', { source: script });
              if (addRes?.result?.identifier) {
                evalScriptId = addRes.result.identifier;
                lastNewDocSig = nextSig;
              }
            } else {
              lastNewDocSig = nextSig;
            }
          })
          .catch(() => {});
        return newDocQueue;
      };

      const inject = async () => {
        if (target.type === 'page') {
          hasExplicitSubscription = false;
        }
        const { script } = buildTargetInjectScript();
        const res = await send('Runtime.evaluate', {
          expression: script,
          returnByValue: true
        });
        if (ws.readyState !== WebSocket.OPEN || destroyedWhileAttaching.has(target.id)) {
          return false;
        }
        if (res?.error) {
          console.error(`[Daemon] Injection error on ${target.id}:`, res.error.message || res.error);
          return false;
        } else if (res?.result?.exceptionDetails) {
          console.error(
            `[Daemon] Injection failed on ${target.id}: Script Exception:`,
            res.result.exceptionDetails.exception?.description || res.result.exceptionDetails.text
          );
          return false;
        } else {
          if (target.type === 'page') {
            if (!activeConfig.enabled) {
              targetThemeModes.delete(target.id);
              targetDarkPresets.delete(target.id);
          targetLightPresets.delete(target.id);
              watchedCascadeIds = [];
              perCascadeState.clear();
              if (RUN_ONCE) {
                await removePreloadContextMenuHook();
              } else {
                void removePreloadContextMenuHook();
              }
            } else {
              const resolvedMode = res?.result?.result?.value;
              if (resolvedMode === 'dark' || resolvedMode === 'light') {
                const prevMode = targetThemeModes.get(target.id);
                targetThemeModes.set(target.id, resolvedMode);
                if (prevMode !== resolvedMode) {
                  syncThemeToChildIframes(target.id, resolvedMode);
                }
              }
              if (activeConfig.modules?.i18n === false || activeConfig.installedLocale === 'none') {
                if (RUN_ONCE) {
                  await removePreloadContextMenuHook();
                } else {
                  void removePreloadContextMenuHook();
                }
              } else if (RUN_ONCE) {
                await ensurePreloadContextMenuHook();
              } else {
                void ensurePreloadContextMenuHook();
              }
            }
          }
          if (target.type === 'iframe') {
            const gate = shouldLogIframeTargetLifecycle(cachedPatchVersion);
            if (gate.log) {
              console.log(
                `[Daemon] Injected (${cachedPatchVersion}) into iframe ${target.id} [${endpoint.channel}]${gate.suffix}`
              );
            }
          } else {
            console.log(`[Daemon] Injected (${cachedPatchVersion}) into target ${target.id} [${endpoint.channel}]`);
          }
          return true;
        }
      };

      let metricsSyncInFlight = null;
      let queuedMetricsSync = null;

      const syncMetricsForSessionInner = async (force = false, skipDomEval = false) => {
        const metricsUiOn = Boolean(activeConfig.modules?.metrics);
        const smartQuotaOn = isQuotaSmartRefreshGateOpen();
        if (target.type === 'iframe' || !DatabaseSync || !activeConfig.enabled || (!metricsUiOn && !smartQuotaOn)) return;

        // 仅在尚未获知前端订阅或强制重同步时向前端发起 Runtime.evaluate，日常靠 __agRequestMetrics 绑定事件实时驱动
        const targetExplicitlyHidden = !metricsUiOn && targetQuotaVisibility.get(target.id)?.visible === false && watchedCascadeIds.length > 0;
        if (!skipDomEval && !targetExplicitlyHidden && (!hasExplicitSubscription || force)) {
          const evalRes = await send('Runtime.evaluate', {
            expression: `(function(){
              if (Array.isArray(window.__ag_watched_cascade_ids) && typeof window.__ag_watched_cascade_sig === 'string') {
                return window.__ag_watched_cascade_ids;
              }
              var out = [];
              var seen = {};
              var add = function(v) {
                var s = String(v || '').trim().toLowerCase();
                if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) && !seen[s]) {
                  seen[s] = true;
                  out.push(s);
                }
              };
              var addTab = function(v) {
                var m = String(v || '').trim().match(/^(?:side_question|subagent_convo)__([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
                if (m) add(m[1]);
              };
              var views = document.querySelectorAll('[data-testid="conversation-view"][data-cascade-id], [data-testid="side-question-tab-conversation"][data-cascade-id], [data-testid="subagent-tab-conversation"][data-cascade-id]');
              for (var i = 0; i < views.length; i++) add(views[i].getAttribute('data-cascade-id'));
              var activeTabs = document.querySelectorAll('[data-active-tab-id^="side_question__"], [data-active-tab-id^="subagent_convo__"]');
              for (var t = 0; t < activeTabs.length; t++) addTab(activeTabs[t].getAttribute('data-active-tab-id'));
              try {
                var dec = decodeURIComponent(window.location.pathname || '');
                var m = dec.match(/\\/c\\/([^/?#]+)/i);
                if (m) {
                  var parts = m[1].split(/[+%]/);
                  for (var j = 0; j < parts.length; j++) add(parts[j]);
                }
                var sp = new URLSearchParams(window.location.search || '');
                add(sp.get('focused'));
                add(sp.get('cascadeId'));
                var tabs = sp.getAll('tab');
                for (var u = 0; u < tabs.length; u++) addTab(tabs[u]);
              } catch (e) {}
              if (out.length === 0) {
                var sel = document.querySelectorAll('[data-testid=conversation-row-sidebar][data-selected=true]');
                for (var k = 0; k < sel.length; k++) add(sel[k].getAttribute('data-cascade-id'));
              }
              return out;
            })()`,
            returnByValue: true
          });
          const rawDetected = evalRes?.result?.result?.value;
          if (Array.isArray(rawDetected)) {
            const detectedIds = normalizeCascadeIdList(rawDetected);
            if (!hasExplicitSubscription || detectedIds.length > 0 || rawDetected.length === 0) {
              watchedCascadeIds = detectedIds;
              const keep = new Set(watchedCascadeIds);
              for (const k of perCascadeState.keys()) {
                if (!keep.has(k)) perCascadeState.delete(k);
              }
            }
          }
        }
        if (watchedCascadeIds.length === 0) {
          setQuotaTargetDrainingState(target.id, false);
          return;
        }

        const currentEndpoint = attachedTargets.get(target.id)?.endpoint || endpoint;
        const pendingUpdates = [];
        let anyTargetDraining = false;

        for (const cid of watchedCascadeIds) {
          let cState = perCascadeState.get(cid);
          if (!cState) {
            cState = { lastPushedHash: '', lastRenderedSig: '' };
            perCascadeState.set(cid, cState);
          }

          // 先在 Node 本地通过 statSync 检查 .db/.db-wal 与子 Agent 复合签名（兼容 Windows WSL 按需懒探测），未变化则 0 WebSocket 通信直接跳过
          const dbState = getDbState(cid, currentEndpoint);
          const conversationsDir = dbState?.dbPath ? path.dirname(dbState.dbPath) : '';
          const childSnap = conversationsDir
            ? getCompositeChildSnapshot(cid, conversationsDir, dbState.rawSig || dbState.sig)
            : null;
          const sig = childSnap?.sig || dbState?.sig || 'empty';
          const sessionKey = `${cid}@${sig}|${metricsConfigEpoch}`;
          const uncCoolingDown = Boolean(
            (dbState?.uncDeferred || childSnap?.uncBackoffActive) && Date.now() < wslUncBackoffUntil
          );
          if (
            !force &&
            ((!childSnap?.isDraining && !childSnap?.partialStale && sessionKey === cState.lastPushedHash) ||
              (uncCoolingDown && cState.lastRenderedSig !== ''))
          ) {
            continue;
          }

          const payload = parseConversationMetrics(cid, currentEndpoint, dbState, childSnap);
          if (!payload || payload.transientError) {
            if (force && payload?.cachedPayload) {
              pendingUpdates.push({ payload: payload.cachedPayload, isTransientFallback: true });
            }
            continue;
          }
          if (payload.isDraining) {
            anyTargetDraining = true;
          }
          if (payload.hasData && payload.quotaUsageTotals) {
            recordQuotaReservoirObservation(cid, payload.quotaUsageTotals, {
              isIncomplete: Boolean(payload.isDraining || payload.partialStale)
            });
          }

          const renderedSig = `${payload.hasData ? '1' : '0'}:${payload.dbFound ? '1' : '0'}\n${payload.inlineHtml || ''}\n${payload.tooltipHtml || ''}`;
          if (force || renderedSig !== cState.lastRenderedSig) {
            pendingUpdates.push({
              payload,
              state: cState,
              renderedSig,
              sessionKey,
              canCommitHash: !payload.isDraining && !payload.partialStale
            });
          } else if (!payload.isDraining && !payload.partialStale) {
            cState.lastPushedHash = sessionKey;
          } else {
            cState.lastPushedHash = '';
          }
        }

        setQuotaTargetDrainingState(target.id, anyTargetDraining);

        if (pendingUpdates.length > 0) {
          if (metricsUiOn) {
            const pushPayloads = pendingUpdates.map((u) => u.payload);
            const pushRes = await send('Runtime.evaluate', {
              expression: `if (typeof window.__ag_render_metrics === 'function') { for (const p of ${JSON.stringify(pushPayloads)}) { window.__ag_render_metrics(p); } }`,
              returnByValue: false
            });
            const pushOk = Boolean(pushRes && !pushRes.error && !pushRes.result?.exceptionDetails);
            if (pushOk) {
              for (const u of pendingUpdates) {
                if (u.isTransientFallback || !u.state) continue;
                u.state.lastRenderedSig = u.renderedSig;
                u.state.lastPushedHash = u.canCommitHash ? u.sessionKey : '';
              }
            }
          } else {
            for (const u of pendingUpdates) {
              if (u.isTransientFallback || !u.state) continue;
              u.state.lastRenderedSig = u.renderedSig;
              u.state.lastPushedHash = u.canCommitHash ? u.sessionKey : '';
            }
          }
        }
      };

      const syncMetricsForSession = async (force = false, skipDomEval = false) => {
        if (metricsSyncInFlight) {
          queuedMetricsSync = {
            force: Boolean(queuedMetricsSync?.force || force),
            skipDomEval: queuedMetricsSync ? Boolean(queuedMetricsSync.skipDomEval && skipDomEval) : Boolean(skipDomEval)
          };
          return metricsSyncInFlight;
        }
        metricsSyncInFlight = (async () => {
          let curForce = force;
          let curSkip = skipDomEval;
          try {
            while (true) {
              await syncMetricsForSessionInner(curForce, curSkip);
              if (!queuedMetricsSync) break;
              curForce = queuedMetricsSync.force;
              curSkip = queuedMetricsSync.skipDomEval;
              queuedMetricsSync = null;
            }
          } finally {
            metricsSyncInFlight = null;
          }
        })();
        return metricsSyncInFlight;
      };

      const checkAndInject = async () => {
        try {
          if (!hostConfirmed || nonHostSettled || ws.readyState !== WebSocket.OPEN) return;
          if (!isAllowedOrigin(currentTargetUrl)) {
            if (attachedTargets.get(target.id)?.ws === ws) {
              attachedTargets.delete(target.id);
              targetThemeModes.delete(target.id);
              targetDarkPresets.delete(target.id);
          targetLightPresets.delete(target.id);
            }
            try {
              ws.close();
            } catch {}
            return;
          }
          if (isExemptInternalTarget({ type: target.type, url: currentTargetUrl })) {
            const checkRes = await send('Runtime.evaluate', {
              expression:
                '({ ok: window.__ag_patch_version === ' +
                JSON.stringify(cachedPatchVersion) +
                ' && (' +
                JSON.stringify(!activeConfig.enabled) +
                ' || (window.__ag_body_ready === true && !!document.getElementById("ag-custom-fonts"))), mode: ' +
                JSON.stringify(target.type === 'iframe' ? 'iframe' : 'page') +
                ' === "iframe" ? (window.__ag_host_theme_mode || null) : (window.__ag_resolved_theme_mode || null), darkPreset: ' +
                JSON.stringify(target.type === 'iframe' ? 'iframe' : 'page') +
                ' === "iframe" ? (window.__ag_host_dark_preset || window.__ag_runtime_dark_preset || (document.documentElement ? document.documentElement.getAttribute("data-ag-dark-preset") : null)) : (document.documentElement ? document.documentElement.getAttribute("data-ag-dark-preset") : null), lightPreset: ' +
                JSON.stringify(target.type === 'iframe' ? 'iframe' : 'page') +
                ' === "iframe" ? (window.__ag_host_light_preset || window.__ag_runtime_light_preset || (document.documentElement ? document.documentElement.getAttribute("data-ag-preset") : null)) : (document.documentElement ? document.documentElement.getAttribute("data-ag-preset") : null) })',
              returnByValue: true
            });
            const checkVal = checkRes?.result?.result?.value;
            if (!checkVal || checkVal.ok !== true) {
              await inject();
              await syncMetricsForSession(true);
            } else if (activeConfig.enabled && target.type === 'page') {
              if (checkVal.mode === 'dark' || checkVal.mode === 'light') {
                const prevMode = targetThemeModes.get(target.id);
                targetThemeModes.set(target.id, checkVal.mode);
                if (prevMode !== checkVal.mode) {
                  syncThemeToChildIframes(target.id, checkVal.mode);
                }
              }
              if (isValidDarkPresetName(checkVal.darkPreset)) {
                const prevDarkPreset = targetDarkPresets.get(target.id);
                targetDarkPresets.set(target.id, checkVal.darkPreset);
                if (prevDarkPreset !== checkVal.darkPreset) {
                  syncDarkPresetToChildIframes(target.id, checkVal.darkPreset);
                }
              }
              if (checkVal.lightPreset) {
                const normLight = normalizeLightPresetValue(checkVal.lightPreset);
                const prevLightPreset = targetLightPresets.get(target.id);
                targetLightPresets.set(target.id, normLight);
                if (prevLightPreset !== normLight) {
                  syncLightPresetToChildIframes(target.id, normLight);
                }
              }
              void ensurePreloadContextMenuHook();
            } else if (activeConfig.enabled && target.type === 'iframe') {
              const parentMode = resolveParentThemeMode(target, endpoint);
              const parentDarkPreset = resolveParentDarkPreset(target, endpoint);
              const parentLightPreset = resolveParentLightPreset(target, endpoint);
              let needNewDocUpdate = !evalScriptId;
              if (parentMode && checkVal.mode !== parentMode) {
                await send('Runtime.evaluate', {
                  expression: `window.__ag_set_host_theme_mode && window.__ag_set_host_theme_mode(${JSON.stringify(parentMode)})`,
                  returnByValue: false
                });
                needNewDocUpdate = true;
              }
              if (parentDarkPreset && checkVal.darkPreset !== parentDarkPreset) {
                await send('Runtime.evaluate', {
                  expression: `window.__ag_set_host_dark_preset && window.__ag_set_host_dark_preset(${JSON.stringify(parentDarkPreset)})`,
                  returnByValue: false
                });
                needNewDocUpdate = true;
              }
              if (parentLightPreset && checkVal.lightPreset !== parentLightPreset) {
                await send('Runtime.evaluate', {
                  expression: `window.__ag_set_host_light_preset && window.__ag_set_host_light_preset(${JSON.stringify(parentLightPreset)})`,
                  returnByValue: false
                });
                needNewDocUpdate = true;
              }
              if (needNewDocUpdate) {
                await updateNewDocScript();
              }
            }
            return;
          }
          const checkRes = await send('Runtime.evaluate', {
            expression: `({
              injected: window.__ag_patch_version === ${JSON.stringify(cachedPatchVersion)} && (${JSON.stringify(!activeConfig.enabled)} || (window.__ag_body_ready === true && !!document.getElementById("ag-custom-fonts"))),
              skipNonHost: window.__ag_skip_non_host === true,
              kind: ${HOST_PROBE_EXPRESSION},
              mode: window.__ag_resolved_theme_mode || null,
              darkPreset: document.documentElement ? document.documentElement.getAttribute("data-ag-dark-preset") : null,
              lightPreset: document.documentElement ? document.documentElement.getAttribute("data-ag-preset") : null
            })`,
            returnByValue: true
          });
          const state = checkRes?.result?.result?.value;
          if (!state || typeof state !== 'object') return;
          if (state.skipNonHost || state.kind === 'non_host') {
            await markNonHostAndDetach(currentTargetUrl);
            return;
          }
          if (state.kind === 'pending') {
            return;
          }
          if (state.injected !== true) {
            await inject();
            await syncMetricsForSession(true);
          } else if (activeConfig.enabled && target.type === 'page') {
            if (!evalScriptId) {
              await updateNewDocScript();
            }
            if (state.mode === 'dark' || state.mode === 'light') {
              const prevMode = targetThemeModes.get(target.id);
              targetThemeModes.set(target.id, state.mode);
              if (prevMode !== state.mode) {
                syncThemeToChildIframes(target.id, state.mode);
              }
            }
            if (isValidDarkPresetName(state.darkPreset)) {
              const prevDarkPreset = targetDarkPresets.get(target.id);
              targetDarkPresets.set(target.id, state.darkPreset);
              if (prevDarkPreset !== state.darkPreset) {
                syncDarkPresetToChildIframes(target.id, state.darkPreset);
              }
            }
            if (state.lightPreset) {
              const normLight = normalizeLightPresetValue(state.lightPreset);
              const prevLightPreset = targetLightPresets.get(target.id);
              targetLightPresets.set(target.id, normLight);
              if (prevLightPreset !== normLight) {
                syncLightPresetToChildIframes(target.id, normLight);
              }
            }
            void ensurePreloadContextMenuHook();
            if (activeConfig.modules?.quotaBar === true && !targetQuotaVisibility.has(target.id)) {
              send('Runtime.evaluate', {
                expression: 'window.__ag_report_quota_visibility_fn && window.__ag_report_quota_visibility_fn()',
                returnByValue: false
              }).catch(() => {});
            }
          }
        } catch {}
      };

      const clearPendingTimer = () => {
        if (pendingRetryTimer) {
          clearTimeout(pendingRetryTimer);
          pendingRetryTimer = null;
        }
      };

      const probeHostKind = async () => {
        const res = await send('Runtime.evaluate', {
          expression: HOST_PROBE_EXPRESSION,
          returnByValue: true
        });
        const val = res?.result?.result?.value;
        return val === 'host' || val === 'non_host' || val === 'pending' ? val : 'pending';
      };

      const markNonHostAndDetach = async (reasonUrl = currentTargetUrl) => {
        if (nonHostSettled) return;
        nonHostSettled = true;
        pendingProbe = false;
        hostConfirmed = false;
        clearPendingTimer();
        if (navDebounceTimer) {
          clearTimeout(navDebounceTimer);
          navDebounceTimer = null;
        }
        const originKey = getTargetOriginKey(reasonUrl || target.url);
        if (originKey) {
          const prevSkipped = skippedNonHostTargets.get(target.id);
          const sameOrigin = prevSkipped && prevSkipped.origin === originKey;
          const attempts = sameOrigin ? (prevSkipped.attempts || 1) + 1 : 1;
          const titleHasAg = String(currentTargetTitle || target.title || '').includes('Antigravity');
          skippedNonHostTargets.set(target.id, {
            origin: originKey,
            skippedAt: Date.now(),
            attempts,
            titleHadAg: Boolean((sameOrigin && prevSkipped.titleHadAg) || titleHasAg)
          });
        }
        if (evalScriptId && ws.readyState === WebSocket.OPEN) {
          const idToRemove = evalScriptId;
          evalScriptId = null;
          try {
            await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: idToRemove });
          } catch {}
        }
        if (attachedTargets.get(target.id)?.ws === ws) {
          attachedTargets.delete(target.id);
          targetThemeModes.delete(target.id);
          targetDarkPresets.delete(target.id);
          targetLightPresets.delete(target.id);
        }
        clearTimeout(attachTimeout);
        try {
          ws.close();
        } catch {}
        finishAttach(false);
      };

      const promoteToHost = async () => {
        if (hostConfirmed || nonHostSettled || ws.readyState !== WebSocket.OPEN) return false;
        hostConfirmed = true;
        pendingProbe = false;
        clearPendingTimer();
        skippedNonHostTargets.delete(target.id);
        const entry = attachedTargets.get(target.id);
        if (entry && entry.ws === ws) {
          entry.hostConfirmed = true;
        }
        if (target.type !== 'iframe') {
          markChannelRelaunchCdpConfirmed(endpoint.channel);
        }
        if (target.type === 'iframe') {
          const gate = shouldLogIframeTargetLifecycle(cachedPatchVersion);
          if (gate.log) {
            console.log(
              `[Daemon] Attached iframe: ${target.id} (${redactTargetLabelForLog(target.title || target.url || 'iframe')}) [${endpoint.channel}]${gate.suffix}`
            );
          }
        } else {
          console.log(
            `[Daemon] Attached target: ${target.id} (${redactTargetLabelForLog(target.title || 'Untitled')}) [${endpoint.channel}]`
          );
        }
        if (!pageEnabled) {
          pageEnabled = true;
          await send('Page.enable');
        }
        if (!runtimeEnabled) {
          runtimeEnabled = true;
          await send('Runtime.enable');
        }
        if (ws.readyState !== WebSocket.OPEN || nonHostSettled) {
          finishAttach(false);
          return false;
        }
        if (!bindingsAdded) {
          bindingsAdded = true;
          if (target.type === 'page') {
            await send('Runtime.addBinding', { name: '__agRequestMetrics' });
            await send('Runtime.addBinding', { name: '__agRequestHardReload' });
            await send('Runtime.addBinding', { name: '__agSetDarkPreset' });
            await send('Runtime.addBinding', { name: '__agSetLightPreset' });
            await send('Runtime.addBinding', { name: '__agSetUiLang' });
            await send('Runtime.addBinding', { name: '__agSetI18nPolish' });
            await send('Runtime.addBinding', { name: '__agOpenCustomI18n' });
            await send('Runtime.addBinding', { name: '__agOpenUserThemesDir' });
            await send('Runtime.addBinding', { name: '__agSetMetricsOfficialBtnEnabled' });
            await send('Runtime.addBinding', { name: '__agSetQuotaBarEnabled' });
            await send('Runtime.addBinding', { name: '__agSetQuotaSmartRefresh' });
            await send('Runtime.addBinding', { name: '__agReportQuotaVisibility' });
            await send('Runtime.addBinding', { name: '__agSetTokenIconStyle' });
            await send('Runtime.addBinding', { name: '__agQueryOfficialQuota' });
            await send('Runtime.addBinding', { name: '__agSyncHostThemeMode' });
            await send('Runtime.addBinding', { name: '__agOpenInBrowser' });
            await send('Runtime.addBinding', { name: '__agOpenInEditor' });
            await send('Runtime.addBinding', { name: '__agOpenInAmark' });
            await send('Runtime.addBinding', { name: '__agUpdateAction' });
          }
        }
        if (ws.readyState !== WebSocket.OPEN || nonHostSettled) {
          finishAttach(false);
          return false;
        }
        await updateNewDocScript(true);
        const ok = await inject();
        if (target.type === 'page') {
          await syncMetricsForSession(true);
        }
        initialAttachDone = true;
        clearTimeout(attachTimeout);
        finishAttach(ok);
        return ok;
      };

      const PENDING_RETRY_DELAYS_MS = [30, 50, 100, 200];
      const schedulePendingRetry = () => {
        clearPendingTimer();
        if (!pendingProbe || hostConfirmed || nonHostSettled || ws.readyState !== WebSocket.OPEN) return;
        if (pendingRetryCount >= 90) {
          pendingProbe = false;
          forceFullHttpScanNextTick = true;
          if (attachedTargets.get(target.id)?.ws === ws) {
            attachedTargets.delete(target.id);
            targetThemeModes.delete(target.id);
            targetDarkPresets.delete(target.id);
            targetLightPresets.delete(target.id);
          }
          clearTimeout(attachTimeout);
          try {
            ws.close();
          } catch {}
          finishAttach(false);
          return;
        }
        const delayMs = PENDING_RETRY_DELAYS_MS[Math.min(pendingRetryCount, PENDING_RETRY_DELAYS_MS.length - 1)];
        pendingRetryCount += 1;
        pendingRetryTimer = setTimeout(() => {
          pendingRetryTimer = null;
          void recheckPendingHost();
        }, delayMs);
      };

      const recheckPendingHost = async () => {
        if (!pendingProbe || hostConfirmed || nonHostSettled || ws.readyState !== WebSocket.OPEN) return;
        if (probingPending) {
          pendingRecheckQueued = true;
          return;
        }
        probingPending = true;
        try {
          if (!isAllowedOrigin(currentTargetUrl)) {
            pendingProbe = false;
            clearPendingTimer();
            if (attachedTargets.get(target.id)?.ws === ws) {
              attachedTargets.delete(target.id);
              targetThemeModes.delete(target.id);
              targetDarkPresets.delete(target.id);
          targetLightPresets.delete(target.id);
            }
            clearTimeout(attachTimeout);
            try {
              ws.close();
            } catch {}
            finishAttach(false);
            return;
          }
          if (isExemptInternalTarget({ type: target.type, url: currentTargetUrl })) {
            await promoteToHost();
            return;
          }
          const kind = await probeHostKind();
          if (ws.readyState !== WebSocket.OPEN || nonHostSettled || hostConfirmed) return;
          if (kind === 'host') {
            await promoteToHost();
          } else if (kind === 'non_host') {
            await markNonHostAndDetach(currentTargetUrl);
          } else if (!pendingRecheckQueued) {
            schedulePendingRetry();
          }
        } finally {
          probingPending = false;
          if (pendingRecheckQueued) {
            pendingRecheckQueued = false;
            if (pendingProbe && !hostConfirmed && !nonHostSettled && ws.readyState === WebSocket.OPEN) {
              void recheckPendingHost();
            }
          }
        }
      };

      ws.addEventListener('open', async () => {
        if (destroyedWhileAttaching.has(target.id) || ws.readyState !== WebSocket.OPEN || nonHostSettled) {
          finishAttach(false);
          return;
        }
        if (isExemptInternalTarget(target)) {
          await promoteToHost();
          return;
        }
        if (!runtimeEnabled) {
          runtimeEnabled = true;
          await send('Runtime.enable');
        }
        if (ws.readyState !== WebSocket.OPEN || nonHostSettled || destroyedWhileAttaching.has(target.id)) {
          finishAttach(false);
          return;
        }
        const kind = await probeHostKind();
        if (ws.readyState !== WebSocket.OPEN || nonHostSettled || destroyedWhileAttaching.has(target.id)) {
          finishAttach(false);
          return;
        }
        if (kind === 'host') {
          await promoteToHost();
          return;
        }
        if (kind === 'non_host') {
          await markNonHostAndDetach(currentTargetUrl);
          return;
        }
        pendingProbe = true;
        if (!pageEnabled) {
          pageEnabled = true;
          await send('Page.enable');
        }
        if (ws.readyState !== WebSocket.OPEN || nonHostSettled || destroyedWhileAttaching.has(target.id)) {
          finishAttach(false);
          return;
        }
        await recheckPendingHost();
      });

      ws.addEventListener('message', (event) => {
        try {
          const msg = JSON.parse(String(event.data));
          if (msg.id && pendingCallbacks.has(msg.id)) {
            const cb = pendingCallbacks.get(msg.id);
            pendingCallbacks.delete(msg.id);
            cb(msg);
            return;
          }
          if (msg.method === 'Runtime.executionContextCreated') {
            const ctx = msg.params?.context;
            if (
              ctx &&
              ctx.name === 'Electron Isolated Context' &&
              ctx.auxData?.isDefault === false &&
              (!ctx.auxData.frameId || ctx.auxData.frameId === target.id)
            ) {
              preloadIsolatedContextId = ctx.id;
              if (hostConfirmed && target.type === 'page' && activeConfig.enabled) {
                void ensurePreloadContextMenuHook();
              }
            }
            return;
          }
          if (msg.method === 'Runtime.executionContextsCleared') {
            preloadIsolatedContextId = null;
            preloadCmHookedContextId = null;
            cmHookAttemptsByCtx.clear();
            return;
          }
          if (msg.method === 'Runtime.executionContextDestroyed') {
            const deadId = msg.params?.executionContextId;
            if (deadId !== undefined) {
              cmHookAttemptsByCtx.delete(deadId);
            }
            if (deadId === preloadIsolatedContextId) {
              preloadIsolatedContextId = null;
              preloadCmHookedContextId = null;
            }
            return;
          }
          if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agRequestMetrics') {
            if (!hostConfirmed) return;
            const parsedSub = parseMetricsSubscriptionPayload(msg.params.payload);
            if (parsedSub.valid) {
              watchedCascadeIds = parsedSub.ids;
              hasExplicitSubscription = true;
              const keep = new Set(watchedCascadeIds);
              for (const k of perCascadeState.keys()) {
                if (!keep.has(k)) perCascadeState.delete(k);
              }
              for (const cid of watchedCascadeIds) {
                const st = perCascadeState.get(cid);
                if (st) {
                  st.lastPushedHash = '';
                  st.lastRenderedSig = '';
                }
              }
              if (watchedCascadeIds.length > 0) {
                syncMetricsForSession(true, true);
              }
            }
            return;
          }
          if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agSyncHostThemeMode') {
            if (hostConfirmed && target.type === 'page' && activeConfig.enabled) {
              const mode = String(msg.params.payload || '').trim();
              if (mode === 'dark' || mode === 'light') {
                const prevMode = targetThemeModes.get(target.id);
                targetThemeModes.set(target.id, mode);
                syncAmarkHostThemeState({ mode });
                if (prevMode !== mode) {
                  syncThemeToChildIframes(target.id, mode);
                }
              }
            }
            return;
          }
          if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agRequestHardReload') {
            if (
              !hostConfirmed ||
              target.type !== 'page' ||
              !activeConfig.enabled ||
              activeConfig.modules.deadlockHealer === false ||
              activeConfig.modules.coldBootHealer === false
            ) {
              return;
            }
            const now = Date.now();
            if (now - lastHardReloadAt < 60000) return;
            lastHardReloadAt = now;
            const reason = String(msg.params.payload || 'coldboot-drift').slice(0, 80);
            console.log(
              `[Daemon] Cold-boot embedded UI drift detected on target ${target.id} (${reason}), triggering ignoreCache reload`
            );
            send('Page.reload', { ignoreCache: true });
            return;
          }
          if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agSetDarkPreset') {
            if (!hostConfirmed || target.type !== 'page' || !activeConfig.enabled) {
              return;
            }
            const normDark = normalizeDarkPresetValue(msg.params.payload);
            syncDarkPresetToChildIframes(target.id, normDark);
            broadcastPresetToTargets('dark', normDark, target.id);
            syncAmarkHostThemeState({ darkPreset: normDark });
            if (!SAFE_MODE) {
              persistDarkPresetToUserConfig(normDark);
            }
            return;
          }
          if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agSetLightPreset') {
            if (!hostConfirmed || target.type !== 'page' || !activeConfig.enabled) {
              return;
            }
            const normLight = normalizeLightPresetValue(msg.params.payload);
            syncLightPresetToChildIframes(target.id, normLight);
            broadcastPresetToTargets('light', normLight, target.id);
            syncAmarkHostThemeState({ lightPreset: normLight });
            if (!SAFE_MODE) {
              persistLightPresetToUserConfig(normLight);
            }
            return;
          }
          if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agSetUiLang') {
            if (!hostConfirmed || target.type !== 'page' || !activeConfig.enabled) {
              return;
            }
            const normLang = normalizeUiLangValue(msg.params.payload);
            const persistedOk = SAFE_MODE ? true : persistUiLangToUserConfig(normLang, true);
            if (persistedOk) {
              broadcastUiLangToTargets(normLang, target.id);
            }
            return;
          }
          if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agSetI18nPolish') {
            if (!hostConfirmed || target.type !== 'page' || !activeConfig.enabled) {
              return;
            }
            const wantPolish = normalizeI18nPolishValue(msg.params.payload);
            const persistedOk = SAFE_MODE ? true : persistI18nPolishToUserConfig(wantPolish, true);
            if (persistedOk) {
              broadcastI18nPolishToTargets(wantPolish, target.id);
            }
            return;
          }
          if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agOpenCustomI18n') {
            if (RUN_ONCE || SAFE_MODE || !hostConfirmed || target.type !== 'page' || !activeConfig.enabled) {
              return;
            }
            const now = Date.now();
            if (now - lastOpenCustomI18nAt < 250) {
              return;
            }
            lastOpenCustomI18nAt = now;
            ensureAndOpenUserCustomI18nFile();
            return;
          }
          if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agOpenUserThemesDir') {
            if (RUN_ONCE || SAFE_MODE || !hostConfirmed || target.type !== 'page' || !activeConfig.enabled) {
              return;
            }
            const now = Date.now();
            if (now - lastOpenUserThemesDirAt < 250) {
              return;
            }
            lastOpenUserThemesDirAt = now;
            ensureAndOpenUserThemesDir();
            return;
          }
          if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agSetMetricsOfficialBtnEnabled') {
            if (!hostConfirmed || target.type !== 'page' || !activeConfig.enabled) {
              return;
            }
            const wantEnabled = normalizeMetricsOfficialBtnEnabledValue(msg.params.payload);
            const persistedOk = SAFE_MODE ? true : persistMetricsOfficialBtnEnabledToUserConfig(wantEnabled, true);
            if (persistedOk) {
              broadcastMetricsOfficialBtnEnabledToTargets(wantEnabled, target.id);
            }
            return;
          }
          if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agSetQuotaBarEnabled') {
            if (!hostConfirmed || target.type !== 'page' || !activeConfig.enabled) {
              return;
            }
            const wantEnabled = normalizeQuotaBarEnabledValue(msg.params.payload);
            const persistedOk = SAFE_MODE ? true : persistQuotaBarEnabledToUserConfig(wantEnabled, true);
            if (persistedOk) {
              broadcastQuotaBarEnabledToTargets(wantEnabled, target.id);
            }
            return;
          }
          if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agSetQuotaSmartRefresh') {
            if (!hostConfirmed || target.type !== 'page' || !activeConfig.enabled) {
              return;
            }
            const wantEnabled = normalizeQuotaSmartRefreshValue(msg.params.payload);
            const persistedOk = SAFE_MODE ? false : persistQuotaSmartRefreshToUserConfig(wantEnabled, true);
            if (persistedOk) {
              broadcastQuotaSmartRefreshToTargets(wantEnabled, target.id);
            } else {
              const actualEnabled = Boolean(activeConfig.quotaBarSmartRefresh);
              const rollbackExpr = `window.__ag_set_host_quota_smart_refresh && window.__ag_set_host_quota_smart_refresh(${JSON.stringify(actualEnabled)}, false)`;
              send('Runtime.evaluate', { expression: rollbackExpr, returnByValue: false }).catch(() => {});
            }
            return;
          }
          if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agReportQuotaVisibility') {
            if (!hostConfirmed || target.type !== 'page' || !activeConfig.enabled) {
              return;
            }
            handleQuotaVisibilityReport(target.id, msg.params.payload);
            return;
          }
          if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agSetTokenIconStyle') {
            if (!hostConfirmed || target.type !== 'page' || !activeConfig.enabled) {
              return;
            }
            const normStyle = normalizeTokenIconStyleValue(msg.params.payload);
            const persistedOk = SAFE_MODE ? true : persistTokenIconStyleToUserConfig(normStyle, true);
            if (persistedOk) {
              broadcastTokenIconStyleToTargets(normStyle, target.id);
            }
            return;
          }
          if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agQueryOfficialQuota') {
            if (!hostConfirmed || target.type !== 'page' || !activeConfig.enabled || activeConfig.modules?.quotaBar !== true) {
              return;
            }
            const reqId = String(msg.params.payload || '');
            void queryOfficialQuotaViaAgyCli().then((res) => {
              const payload = Object.assign({ reqId }, res || { ok: false, errorCode: 'cli_error' });
              const expr = `window.__ag_on_official_quota_result && window.__ag_on_official_quota_result(${JSON.stringify(payload)})`;
              if (res && res.ok) {
                for (const [, entry] of attachedTargets.entries()) {
                  if (entry?.hostConfirmed && entry.send && entry.type !== 'iframe') {
                    entry.send('Runtime.evaluate', { expression: expr, returnByValue: false }).catch(() => {});
                  }
                }
              } else {
                send('Runtime.evaluate', { expression: expr, returnByValue: false }).catch(() => {});
              }
            });
            return;
          }
          if (
            msg.method === 'Runtime.bindingCalled' &&
            (msg.params?.name === '__agOpenInBrowser' ||
              msg.params?.name === '__agOpenInEditor' ||
              msg.params?.name === '__agOpenInAmark')
          ) {
            if (
              RUN_ONCE ||
              !hostConfirmed ||
              target.type !== 'page' ||
              !activeConfig.enabled ||
              activeConfig.modules.contextMenu === false
            ) {
              return;
            }
            const now = Date.now();
            if (now - lastOpenExternalActionAt < 350) {
              return;
            }
            lastOpenExternalActionAt = now;
            if (msg.params.name === '__agOpenInBrowser') {
              const resolved = resolveSafeBrowserPreviewFileUrl(msg.params.payload, endpoint);
              if (resolved.ok) {
                launchSafeFileUrlInDefaultBrowser(resolved.safeFileUrl, resolved.realPath);
              }
            } else if (msg.params.name === '__agOpenInAmark') {
              preloadSafeFileInAmark(msg.params.payload, endpoint);
            } else {
              launchSafeFileInDetectedEditor(msg.params.payload, endpoint);
            }
            return;
          }
          if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agUpdateAction') {
            if (
              RUN_ONCE ||
              SAFE_MODE ||
              !hostConfirmed ||
              target.type !== 'page' ||
              !activeConfig.enabled ||
              activeConfig.modules.updateCheck === false
            ) {
              return;
            }
            let req = {};
            try {
              req = msg.params.payload ? JSON.parse(String(msg.params.payload)) : {};
            } catch {
              return;
            }
            const act = String(req?.action || '').trim();
            if (act === 'check') {
              lastUpgradeError = '';
              void runCombinedUpdateChecksAsync({ force: true });
            } else if (act === 'upgrade') {
              triggerInPlaceHotUpgradeAsync();
            } else if (act === 'dismiss') {
              lastUpgradeError = '';
              const rawVer = String(req?.version || '').trim().replace(/^v/i, '');
              if (/^\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.test(rawVer)) {
                if (!updateCheckState.loaded) readUpdateCacheFromDisk();
                const statusBefore = getPublicUpdateStatus();
                const nextCache = {
                  checkedAt: updateCheckState.checkedAt,
                  source: updateCheckState.source,
                  currentVersion: statusBefore.currentVersion,
                  latestVersion: updateCheckState.latestVersion,
                  updateAvailable: statusBefore.updateAvailable,
                  minAntigravityVersion: updateCheckState.minAntigravityVersion,
                  ...(updateCheckState.minInsidersBuild ? { minInsidersBuild: updateCheckState.minInsidersBuild } : {}),
                  minNodeVersion: updateCheckState.minNodeVersion,
                  hostAppVersion: statusBefore.hostAppVersion,
                  incompatibleHost: statusBefore.incompatibleHost,
                  incompatibleNode: statusBefore.incompatibleNode,
                  dismissedVersion: rawVer,
                  changelog: updateCheckState.changelog,
                  bundleBytes: updateCheckState.bundleBytes,
                  releaseUrl: updateCheckState.releaseUrl || UPDATE_OFFICIAL_GH_LATEST_URL
                };
                updateCheckState = { loaded: true, ...nextCache };
                writeUpdateCacheAtomic(nextCache);
                broadcastUpdateStatusToTargets(getPublicUpdateStatus());
              }
            } else if (act === 'clearDismiss') {
              if (!updateCheckState.loaded) readUpdateCacheFromDisk();
              const statusBefore = getPublicUpdateStatus();
              const nextCache = {
                checkedAt: updateCheckState.checkedAt,
                source: updateCheckState.source,
                currentVersion: statusBefore.currentVersion,
                latestVersion: updateCheckState.latestVersion,
                updateAvailable: statusBefore.updateAvailable,
                minAntigravityVersion: updateCheckState.minAntigravityVersion,
                ...(updateCheckState.minInsidersBuild ? { minInsidersBuild: updateCheckState.minInsidersBuild } : {}),
                minNodeVersion: updateCheckState.minNodeVersion,
                hostAppVersion: statusBefore.hostAppVersion,
                incompatibleHost: statusBefore.incompatibleHost,
                incompatibleNode: statusBefore.incompatibleNode,
                dismissedVersion: null,
                changelog: updateCheckState.changelog,
                bundleBytes: updateCheckState.bundleBytes,
                releaseUrl: updateCheckState.releaseUrl || UPDATE_OFFICIAL_GH_LATEST_URL
              };
              updateCheckState = { loaded: true, ...nextCache };
              writeUpdateCacheAtomic(nextCache);
              broadcastUpdateStatusToTargets(getPublicUpdateStatus());
            } else if (act === 'openRelease') {
              const now = Date.now();
              if (now - lastOpenExternalActionAt < 500) return;
              lastOpenExternalActionAt = now;
              const fallbackUrl = isAllowedOfficialReleasePageUrl(updateCheckState.releaseUrl)
                ? updateCheckState.releaseUrl
                : UPDATE_OFFICIAL_GH_LATEST_URL;
              if (!launchSafeHttpsReleaseUrlInDefaultBrowser(req?.url)) {
                launchSafeHttpsReleaseUrlInDefaultBrowser(fallbackUrl);
              }
            } else if (act === 'dismissPlugin') {
              if (activeConfig.modules.pluginUpdateCheck === false) return;
              const pid = String(req?.id || '').trim();
              const parsedVer = parseStrictPluginSemver(String(req?.version || ''));
              const registered = readRegisteredCommunityPlugins();
              const regEntry = Object.prototype.hasOwnProperty.call(registered.byId, pid) ? registered.byId[pid] : null;
              if (!regEntry || !parsedVer) return;
              if (!pluginUpdateCacheState.loaded) readPluginUpdateCacheFromDisk();
              const prev = Object.prototype.hasOwnProperty.call(pluginUpdateCacheState.items, pid)
                ? pluginUpdateCacheState.items[pid]
                : null;
              if (!prev || !prev.latestVersion) return;
              const nextItems = Object.assign(Object.create(null), pluginUpdateCacheState.items);
              nextItems[pid] = {
                ...prev,
                repo: regEntry.repo,
                dismissedVersion: parsedVer.clean
              };
              const nextCacheObj = {
                checkedAt: pluginUpdateCacheState.checkedAt,
                items: nextItems
              };
              pluginUpdateCacheState = { loaded: true, ...nextCacheObj };
              writePluginUpdateCacheAtomic(nextCacheObj);
              broadcastUpdateStatusToTargets(getPublicUpdateStatus());
            } else if (act === 'clearPluginDismiss') {
              if (activeConfig.modules.pluginUpdateCheck === false) return;
              const pid = String(req?.id || '').trim();
              if (!pluginUpdateCacheState.loaded) readPluginUpdateCacheFromDisk();
              const nextItems = Object.assign(Object.create(null), pluginUpdateCacheState.items);
              let mutated = false;
              if (pid) {
                if (Object.prototype.hasOwnProperty.call(nextItems, pid) && nextItems[pid]?.dismissedVersion) {
                  nextItems[pid] = { ...nextItems[pid], dismissedVersion: null };
                  mutated = true;
                }
              } else {
                for (const k of Object.keys(nextItems)) {
                  if (nextItems[k]?.dismissedVersion) {
                    nextItems[k] = { ...nextItems[k], dismissedVersion: null };
                    mutated = true;
                  }
                }
              }
              if (mutated) {
                const nextCacheObj = {
                  checkedAt: pluginUpdateCacheState.checkedAt,
                  items: nextItems
                };
                pluginUpdateCacheState = { loaded: true, ...nextCacheObj };
                writePluginUpdateCacheAtomic(nextCacheObj);
                broadcastUpdateStatusToTargets(getPublicUpdateStatus());
              }
            } else if (act === 'openPluginRelease') {
              if (activeConfig.modules.pluginUpdateCheck === false) return;
              const now = Date.now();
              if (now - lastOpenExternalActionAt < 500) return;
              const pid = String(req?.id || '').trim();
              const registered = readRegisteredCommunityPlugins();
              const regEntry = Object.prototype.hasOwnProperty.call(registered.byId, pid) ? registered.byId[pid] : null;
              if (!regEntry) return;
              lastOpenExternalActionAt = now;
              const candidateUrl = String(req?.url || '').trim();
              const safeUrl = isPluginReleaseUrlMatchingRepo(candidateUrl, regEntry.owner, regEntry.repoName)
                ? candidateUrl
                : `https://github.com/${regEntry.owner}/${regEntry.repoName}/releases`;
              launchSafeHttpsReleaseUrlInDefaultBrowser(safeUrl);
            }
            return;
          }
          if (
            msg.method === 'Page.frameNavigated' &&
            (!msg.params?.frame?.parentId || msg.params.frame.id === target.id) &&
            msg.params?.frame?.url
          ) {
            currentTargetUrl = String(msg.params.frame.url);
            hasExplicitSubscription = false;
          }
          if (
            msg.method === 'Page.frameNavigated' ||
            msg.method === 'Page.loadEventFired' ||
            msg.method === 'Page.domContentEventFired'
          ) {
            if (!msg.params?.frame || !msg.params.frame.parentId || msg.params.frame.id === target.id) {
              if (pendingProbe && !hostConfirmed && !nonHostSettled) {
                void recheckPendingHost();
                return;
              }
              if (!initialAttachDone) return;
              if (navDebounceTimer) clearTimeout(navDebounceTimer);
              navDebounceTimer = setTimeout(() => {
                navDebounceTimer = null;
                checkAndInject();
              }, 120);
            }
          }
        } catch {}
      });

      const closeHandler = () => {
        clearTimeout(attachTimeout);
        clearPendingTimer();
        pendingProbe = false;
        if (navDebounceTimer) {
          clearTimeout(navDebounceTimer);
          navDebounceTimer = null;
        }
        for (const [, cb] of pendingCallbacks) cb(null);
        pendingCallbacks.clear();
        if (attachedTargets.get(target.id)?.ws === ws) {
          attachedTargets.delete(target.id);
          targetThemeModes.delete(target.id);
          targetDarkPresets.delete(target.id);
          targetLightPresets.delete(target.id);
        }
        finishAttach(false);
        pruneStaleQuotaTargetMaps();
        if (
          isEventDiscoveryEnabled() &&
          browserWatchers.size === 0 &&
          attachingTargetIds.size === 0 &&
          !hasAnyAttachedHostPageTarget()
        ) {
          observeQuotaClientSessionLifecycle({
            reachableChannelCount: 0,
            attachingCount: 0,
            liveBrowserWatcherCount: 0,
            eventDiscoveryEnabled: true
          });
        }
      };
      ws.addEventListener('close', closeHandler);
      ws.addEventListener('error', closeHandler);

      attachedTargets.set(target.id, {
        ws,
        type: target.type,
        parentId: target.parentId || null,
        attachedAt: Date.now(),
        send,
        updateNewDocScript,
        inject,
        checkAndInject,
        syncMetricsForSession,
        ensurePreloadContextMenuHook,
        removePreloadContextMenuHook,
        endpoint,
        get hostConfirmed() {
          return hostConfirmed;
        },
        set hostConfirmed(v) {
          hostConfirmed = Boolean(v);
        },
        updateTargetUrl: (u, nextTitle = '') => {
          let changed = false;
          if (nextTitle) {
            const tStr = String(nextTitle);
            if (tStr !== currentTargetTitle) {
              currentTargetTitle = tStr;
              if (tStr.includes('Antigravity')) changed = true;
            }
          }
          if (u) {
            const nextUrl = String(u);
            if (nextUrl !== currentTargetUrl) {
              currentTargetUrl = nextUrl;
              changed = true;
            }
          }
          if (changed && pendingProbe && !hostConfirmed && !nonHostSettled && ws.readyState === WebSocket.OPEN) {
            void recheckPendingHost();
          }
        },
        setActiveCascade: (cid) => {
          const ids = normalizeCascadeIdList(cid);
          watchedCascadeIds = ids;
          hasExplicitSubscription = ids.length > 0;
          perCascadeState.clear();
        }
      });
    } catch {
      clearTimeout(attachTimeout);
      finishAttach(false);
    }
  });
}

let isSyncing = false;
let syncTickCount = 0;
let lastZhPatchSig = '';
let isZhPatchRunning = false;
let isZhStatusProbing = false;
let hasProbedZhLiveOnce = false;
let cachedWorkingPython = undefined;
let zhPatchFailedSig = '';
let zhPatchFailCount = 0;
let staleZhHubPids = [];

function probeZhTitleLiveState(pyBin, scriptPath) {
  if (SAFE_MODE || process.platform !== 'darwin' || isZhStatusProbing || !pyBin || !scriptPath) return;
  isZhStatusProbing = true;
  const child = execFile(pyBin, [scriptPath, 'status', '--json'], { timeout: 8000 }, (err, stdout) => {
    isZhStatusProbing = false;
    hasProbedZhLiveOnce = true;
    if (err) return;
    try {
      const records = JSON.parse(String(stdout || '').trim());
      if (!Array.isArray(records) || records.length === 0) return;
      const activeRecs = records.filter((r) => r && !r.disabled);
      if (activeRecs.length === 0) {
        staleZhHubPids = [];
        setZhTitleStatus('ok');
        return;
      }
      const isPatchedDisk = (r) => String(r?.diskState || '').startsWith('PATCHED');
      const channelScoped =
        activeConfig.channel === 'stable'
          ? activeRecs.filter((r) => !String(r.app || '').includes('Insiders'))
          : activeConfig.channel === 'insiders'
            ? activeRecs.filter((r) => String(r.app || '').includes('Insiders'))
            : activeRecs;
      const baseRecs = channelScoped.length > 0 ? channelScoped : activeRecs;
      const runningRecs = baseRecs.filter((r) => Array.isArray(r.hubProcs) && r.hubProcs.length > 0);
      const relevantRecs = runningRecs.length > 0 ? runningRecs : baseRecs;

      const staleRecs = relevantRecs.filter((r) => isPatchedDisk(r) && r.liveState === 'STALE_RUNNING_INODE');
      if (staleRecs.length > 0) {
        const nextStalePids = [];
        for (const rec of staleRecs) {
          if (Array.isArray(rec.hubProcs)) {
            for (const hp of rec.hubProcs) {
              const p = Number(hp?.pid) || 0;
              if (p > 0 && hp?.match === false && !nextStalePids.includes(p)) {
                nextStalePids.push(p);
              }
            }
          }
        }
        staleZhHubPids = nextStalePids;
        setZhTitleStatus(
          'stale_inode',
          '中文标题补丁待重载生效',
          '磁盘补丁已自动修补完毕，但运行中服务仍挂载更新前旧镜像。可在对话空闲时重启客户端，或在终端执行下方命令热重载（热重载会刷新窗口）：',
          'python3 ~/.gemini/antigravity/scripts/antigravity-zh-title-patch.py reload-hub'
        );
        return;
      }
      if (relevantRecs.every(isPatchedDisk)) {
        staleZhHubPids = [];
        setZhTitleStatus('ok');
      } else {
        staleZhHubPids = [];
        if (zhTitleStatus.state !== 'tcc_blocked') {
          setZhTitleStatus('unpatched');
        }
      }
    } catch {
      // 旧版脚本尚不支持 status --json 时静默兼容降级
    }
  });
  try {
    child.stdin?.end();
  } catch {}
}

function resolveWorkingPython3() {
  if (cachedWorkingPython !== undefined) return cachedWorkingPython;
  const candidates = [
    '/opt/homebrew/bin/python3',
    '/Library/Frameworks/Python.framework/Versions/Current/bin/python3',
    '/usr/local/bin/python3',
    'python3'
  ];
  for (const bin of candidates) {
    if (bin.startsWith('/') && !fs.existsSync(bin)) continue;
    try {
      const res = spawnSync(bin, ['-c', 'import sys; sys.exit(0)'], {
        timeout: 3000,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true
      });
      if (res.status === 0) {
        cachedWorkingPython = bin;
        return bin;
      }
    } catch {}
  }
  cachedWorkingPython = null;
  return null;
}

function ensureZhTitlePatchIfPresent() {
  if (SAFE_MODE || process.platform !== 'darwin' || isZhPatchRunning) return;
  const scriptPath = path.join(os.homedir(), '.gemini/antigravity/scripts/antigravity-zh-title-patch.py');
  if (!fs.existsSync(scriptPath)) return;
  const disabledMarkerPath = path.join(os.homedir(), '.gemini/antigravity/scripts/backups/zh-title/DISABLED');
  const lsBins = [
    '/Applications/Antigravity.app/Contents/Resources/bin/language_server',
    '/Applications/Antigravity - Insiders.app/Contents/Resources/bin/language_server'
  ];
  const computeZhSig = () => {
    const scriptSig = getFileMtimeSig(scriptPath);
    const disabledSig = getFileMtimeSig(disabledMarkerPath);
    const binSig = lsBins
      .map((p) => {
        const st = fs.statSync(p, { throwIfNoEntry: false });
        return st ? `${p}:${st.mtimeMs}:${st.size}` : '';
      })
      .join('|');
    return binSig ? `script:${scriptSig}|disabled:${disabledSig}|${binSig}` : '';
  };
  const sig = computeZhSig();
  if (!sig) return;
  if (fs.existsSync(disabledMarkerPath)) {
    lastZhPatchSig = sig;
    staleZhHubPids = [];
    setZhTitleStatus('ok');
    return;
  }
  if (sig === lastZhPatchSig) {
    if (!hasProbedZhLiveOnce) {
      const pyProbe = resolveWorkingPython3();
      if (pyProbe) probeZhTitleLiveState(pyProbe, scriptPath);
    } else if (
      zhTitleStatus.state === 'stale_inode' &&
      (staleZhHubPids.length === 0 || !staleZhHubPids.every(isPidAlive))
    ) {
      // 仅在旧镜像 language_server PID 退出或变化时重新探测，避免空闲态每 30s 反复读取 ~390MB 二进制
      const pyProbe = resolveWorkingPython3();
      if (pyProbe) probeZhTitleLiveState(pyProbe, scriptPath);
    }
    return;
  }
  if (sig === zhPatchFailedSig && zhPatchFailCount >= 3) return;

  const pyBin = resolveWorkingPython3();
  if (!pyBin) {
    zhPatchFailedSig = sig;
    zhPatchFailCount = 3;
    console.error('[Daemon] No working python3 interpreter found (Xcode license or PATH issue); skipping zh-title auto-patch.');
    return;
  }

  isZhPatchRunning = true;
  const child = execFile(pyBin, [scriptPath, 'patch', '--auto'], { timeout: 25000 }, (err, stdout, stderr) => {
    isZhPatchRunning = false;
    const outStr = String(stdout || '').trim();
    const errStr = String(stderr || '').trim();
    if (err) {
      if (
        err.code === 3 ||
        outStr.includes('[PERM_DENIED]') ||
        /Operation not permitted|PermissionError/i.test(errStr) ||
        /Operation not permitted|PermissionError/i.test(outStr)
      ) {
        zhPatchFailedSig = sig;
        zhPatchFailCount = 3;
        setZhTitleStatus(
          'tcc_blocked',
          '中文标题补丁待终端授权',
          '客户端更新后，macOS「App 管理」权限拦截了后台自动修补。请在已授权该权限的终端执行下方命令（可在「系统设置 → 隐私与安全性 → App 管理」为终端开启权限）：',
          'python3 ~/.gemini/antigravity/scripts/antigravity-zh-title-patch.py patch --reload-hub'
        );
        console.log(
          '[Daemon] zh-title auto-patch skipped (macOS App Management TCC blocks background LaunchAgent write; run `python3 ~/.gemini/antigravity/scripts/antigravity-zh-title-patch.py patch --reload-hub` in an authorized terminal).'
        );
        return;
      }
      if (zhPatchFailedSig !== sig) {
        zhPatchFailedSig = sig;
        zhPatchFailCount = 1;
      } else {
        zhPatchFailCount += 1;
      }
      console.error(
        `[Daemon] zh-title auto-patch failed (${zhPatchFailCount}/3): ${err.message} ${errStr}`
      );
      return;
    }
    zhPatchFailedSig = '';
    zhPatchFailCount = 0;
    lastZhPatchSig = computeZhSig();
    if (outStr.includes('中文标题补丁写入磁盘成功') || outStr.includes('中文标题补丁注入成功')) {
      console.log('[Daemon] Auto-applied zh-title patch:', outStr.split('\n')[0]);
    } else if (outStr.includes('DISABLED')) {
      console.log('[Daemon] zh-title auto-patch skipped (DISABLED marker present).');
      setZhTitleStatus('ok');
      return;
    }
    probeZhTitleLiveState(pyBin, scriptPath);
  });
  try {
    child.stdin?.end();
  } catch {}
}

const fallbackBackoffUntil = new Map();
let forceFullHttpScanNextTick = false;
const CDP_RELAUNCH_GUARD_FILE = path.join(os.tmpdir(), 'ag-cdp-relaunch-guard.json');
const CDP_RELAUNCH_UNCONFIRMED_COOLDOWN_MS = 20000;
const CDP_RELAUNCH_CONFIRMED_COOLDOWN_MS = 4000;
const CDP_RELAUNCH_POST_CONFIRM_SETTLE_MS = 2000;
const CDP_RELAUNCH_BURST_WINDOW_MS = 300000;
const CDP_RELAUNCH_MAX_UNCONFIRMED_STREAK = 3;
const CDP_RELAUNCH_MAX_PER_BURST_WINDOW = 8;
const ignoredUnflaggedHostPids = new Set();
const exemptedHostPidByChannel = new Map();
const deferredGuardLoggedPids = new Set();
const deferredWalLoggedPids = new Set();
const confirmedGuardRelaunchAtByChannel = new Map();
const knownNonHostPids = new Set();
const walSnapshotByFile = new Map();
const NON_HOST_CMD_RE = /--type=|--crashpad|--utility-sub-type=|--import=|sidecar_sdk|--ms-enable-electron-run-as-node/i;
let isCdpRelaunching = false;

function normalizeChannelGuardState(guard, channel) {
  const byCh = guard && typeof guard.byChannel === 'object' && !Array.isArray(guard.byChannel) ? guard.byChannel : {};
  const entry = byCh[channel] && typeof byCh[channel] === 'object' ? byCh[channel] : {};
  const topChannel = String(guard?.lastChannel || '').trim().toLowerCase();
  const topApplies = !topChannel || topChannel === 'auto' || topChannel === 'both' || topChannel === channel;
  const topLastAt = topApplies ? Number(guard?.lastRelaunchAtMs) || 0 : 0;
  const entryLastAt = Number(entry.lastRelaunchAtMs) || 0;
  const lastRelaunchAtMs = Math.max(entryLastAt, topLastAt);
  const cdpConfirmedAtMs = Number(entry.cdpConfirmedAtMs) || 0;
  const unconfirmedStreak = Math.max(0, Number(entry.unconfirmedStreak) || 0);
  const recentRelaunchTimestamps = Array.isArray(entry.recentRelaunchTimestamps)
    ? entry.recentRelaunchTimestamps.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0)
    : [];
  return {
    lastRelaunchAtMs,
    cdpConfirmedAtMs,
    unconfirmedStreak,
    recentRelaunchTimestamps
  };
}

function markChannelRelaunchCdpConfirmed(channel) {
  if (!channel || RUN_ONCE) return;
  const guard = readJsonSafe(CDP_RELAUNCH_GUARD_FILE, null);
  if (!guard || typeof guard !== 'object') return;
  const chState = normalizeChannelGuardState(guard, channel);
  if (!chState.lastRelaunchAtMs || (chState.cdpConfirmedAtMs > chState.lastRelaunchAtMs && chState.unconfirmedStreak === 0)) {
    confirmedGuardRelaunchAtByChannel.set(channel, chState.lastRelaunchAtMs);
    return;
  }
  if (confirmedGuardRelaunchAtByChannel.get(channel) === chState.lastRelaunchAtMs && chState.unconfirmedStreak === 0) {
    return;
  }
  const nowMs = Date.now();
  const confirmedAtMs = Math.max(nowMs, chState.lastRelaunchAtMs + 1);
  const byChannel =
    guard.byChannel && typeof guard.byChannel === 'object' && !Array.isArray(guard.byChannel)
      ? { ...guard.byChannel }
      : {};
  const prevEntry = byChannel[channel] && typeof byChannel[channel] === 'object' ? byChannel[channel] : {};
  byChannel[channel] = {
    ...prevEntry,
    lastRelaunchAtMs: chState.lastRelaunchAtMs,
    cdpConfirmedAtMs: confirmedAtMs,
    unconfirmedStreak: 0,
    recentRelaunchTimestamps: chState.recentRelaunchTimestamps.filter(
      (ts) => ts <= nowMs + 5000 && nowMs - ts < CDP_RELAUNCH_BURST_WINDOW_MS
    )
  };
  try {
    fs.writeFileSync(CDP_RELAUNCH_GUARD_FILE, `${JSON.stringify({ ...guard, byChannel }, null, 2)}\n`, 'utf8');
    confirmedGuardRelaunchAtByChannel.set(channel, chState.lastRelaunchAtMs);
  } catch {}
}

function evaluateCdpRelaunchGuard(guard, channel, pid, nowMs, remainingWindowMs) {
  const handledPids = Array.isArray(guard?.handledPids)
    ? guard.handledPids.map((n) => Number(n)).filter(Boolean)
    : [];
  if (handledPids.includes(pid)) {
    return {
      action: 'exempt',
      reason: 'handled-pid',
      remainingCooldownMs: 0,
      detail: `handledPids contains PID ${pid}`
    };
  }

  const chState = normalizeChannelGuardState(guard, channel);
  const recentBurst = chState.recentRelaunchTimestamps.filter(
    (ts) => ts <= nowMs + 5000 && nowMs - ts < CDP_RELAUNCH_BURST_WINDOW_MS
  );
  if (
    chState.unconfirmedStreak >= CDP_RELAUNCH_MAX_UNCONFIRMED_STREAK &&
    recentBurst.length >= CDP_RELAUNCH_MAX_UNCONFIRMED_STREAK
  ) {
    return {
      action: 'exempt',
      reason: 'unconfirmed-streak-limit',
      remainingCooldownMs: CDP_RELAUNCH_BURST_WINDOW_MS,
      detail: `unconfirmedStreak=${chState.unconfirmedStreak}/${CDP_RELAUNCH_MAX_UNCONFIRMED_STREAK}`
    };
  }
  if (recentBurst.length >= CDP_RELAUNCH_MAX_PER_BURST_WINDOW) {
    return {
      action: 'exempt',
      reason: 'burst-limit',
      remainingCooldownMs: CDP_RELAUNCH_BURST_WINDOW_MS,
      detail: `recentRelaunchesIn5m=${recentBurst.length}/${CDP_RELAUNCH_MAX_PER_BURST_WINDOW}`
    };
  }

  if (chState.lastRelaunchAtMs > 0) {
    const deltaMs = nowMs - chState.lastRelaunchAtMs;
    const confirmedAfterLast = chState.cdpConfirmedAtMs > chState.lastRelaunchAtMs;
    let remainingCooldownMs = 0;
    if (confirmedAfterLast) {
      const remSinceRelaunch = CDP_RELAUNCH_CONFIRMED_COOLDOWN_MS - deltaMs;
      const remSinceConfirm = CDP_RELAUNCH_POST_CONFIRM_SETTLE_MS - (nowMs - chState.cdpConfirmedAtMs);
      remainingCooldownMs = Math.max(remSinceRelaunch, remSinceConfirm);
    } else {
      remainingCooldownMs = CDP_RELAUNCH_UNCONFIRMED_COOLDOWN_MS - deltaMs;
    }

    if (remainingCooldownMs > 0) {
      // 冷却即将到期且当前接管窗口仍可覆盖时一律暂缓本拍（绝不永久拉黑 PID），待冷却结束即刻无感接管
      if (!Number.isFinite(remainingWindowMs) || remainingCooldownMs < remainingWindowMs + 2500) {
        return {
          action: 'defer',
          reason: confirmedAfterLast ? 'confirmed-cooldown-defer' : 'unconfirmed-cooldown-defer',
          remainingCooldownMs,
          detail: `lastRelaunchDeltaMs=${deltaMs}, confirmed=${confirmedAfterLast}, remainingCooldownMs=${remainingCooldownMs}`
        };
      }
      return {
        action: 'exempt',
        reason: confirmedAfterLast ? 'confirmed-cooldown' : 'unconfirmed-cooldown',
        remainingCooldownMs,
        detail: `lastRelaunchDeltaMs=${deltaMs}, confirmed=${confirmedAfterLast}, remainingCooldownMs=${remainingCooldownMs}`
      };
    }
  }

  return { action: 'allow', reason: 'ok', remainingCooldownMs: 0, detail: '' };
}

function parsePosixEtimeSeconds(raw) {
  const s = String(raw || '').trim();
  if (!s) return Infinity;
  let days = 0;
  let rest = s;
  const dashIdx = s.indexOf('-');
  if (dashIdx !== -1) {
    days = parseInt(s.slice(0, dashIdx), 10);
    if (!Number.isFinite(days)) return Infinity;
    rest = s.slice(dashIdx + 1);
  }
  const parts = rest.split(':').map((p) => parseInt(p, 10));
  if (parts.some((n) => !Number.isFinite(n))) return Infinity;
  if (parts.length === 3) return days * 86400 + parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return days * 86400 + parts[0] * 60 + parts[1];
  if (parts.length === 1) return days * 86400 + parts[0];
  return Infinity;
}

function isPidAlive(pid) {
  if (!pid || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return Boolean(err && err.code === 'EPERM');
  }
}

function pruneIgnoredHostPids() {
  for (const pid of Array.from(ignoredUnflaggedHostPids)) {
    if (!isPidAlive(pid)) {
      ignoredUnflaggedHostPids.delete(pid);
    }
  }
  for (const [ch, pid] of Array.from(exemptedHostPidByChannel.entries())) {
    if (!isPidAlive(pid)) {
      exemptedHostPidByChannel.delete(ch);
    }
  }
  if (deferredGuardLoggedPids.size > 0) {
    for (const pid of Array.from(deferredGuardLoggedPids)) {
      if (!isPidAlive(pid)) {
        deferredGuardLoggedPids.delete(pid);
      }
    }
  }
  if (deferredWalLoggedPids.size > 0) {
    for (const pid of Array.from(deferredWalLoggedPids)) {
      if (!isPidAlive(pid)) {
        deferredWalLoggedPids.delete(pid);
      }
    }
  }
  if (knownNonHostPids.size > 0) {
    for (const pid of Array.from(knownNonHostPids)) {
      if (!isPidAlive(pid)) {
        knownNonHostPids.delete(pid);
      }
    }
  }
}

function readPosixSingletonLockState(portFile) {
  if (!portFile) return { status: 'unknown', pid: 0 };
  const userDataDir = path.dirname(portFile);
  if (!fs.existsSync(userDataDir)) return { status: 'absent', pid: 0 };
  const lockPath = path.join(userDataDir, 'SingletonLock');
  try {
    const lst = fs.lstatSync(lockPath, { throwIfNoEntry: false });
    if (!lst) return { status: 'absent', pid: 0 };
    if (!lst.isSymbolicLink()) return { status: 'unknown', pid: 0 };
    const target = String(fs.readlinkSync(lockPath) || '');
    const m = target.match(/-(\d+)$/);
    if (!m) return { status: 'unknown', pid: 0 };
    const pid = parseInt(m[1], 10);
    if (!pid || pid <= 0) return { status: 'absent', pid: 0 };
    return isPidAlive(pid) ? { status: 'alive', pid } : { status: 'dead', pid };
  } catch {
    return { status: 'unknown', pid: 0 };
  }
}

const staleWinLockfileChannels = new Set();

function probeRunningHostProcesses(channelMode = 'auto', endpoints = [], reachableChannels = null) {
  const allowStable = channelMode !== 'insiders';
  const allowInsiders = channelMode !== 'stable';

  if (process.platform === 'darwin' || process.platform === 'linux') {
    // 零子进程空闲预筛（解决客户端未启动或已豁免时每 2.5s fork `ps` 被 launchd 标记 inefficient 的 CPU 空转缺陷）：
    // Electron 主进程启动首行即调用 app.requestSingleInstanceLock() 在 userDataDir 下创建 SingletonLock -> <host>-<pid> 软链。
    // 仅当通道无活跃可达 CDP、无存活豁免 PID 且 SingletonLock 指向未处理的存活 PID（或罕见非软链残留）时才按需执行 ps。
    const targetPids = [];
    let needFullScan = false;
    const candidateChannels = [];
    if (allowStable) candidateChannels.push('stable');
    if (allowInsiders) candidateChannels.push('insiders');

    for (const ch of candidateChannels) {
      const ep = endpoints.find((e) => e.channel === ch);
      if (ch === 'insiders' && ep && ep.channelInstalled === false) continue;
      if (reachableChannels ? reachableChannels.has(ch) : ep && readPort(ep.portFile)) continue;
      const exemptPid = exemptedHostPidByChannel.get(ch);
      if (exemptPid && isPidAlive(exemptPid)) continue;

      if (ep && ep.portFile) {
        const lockState = readPosixSingletonLockState(ep.portFile);
        if (lockState.status === 'absent' || lockState.status === 'dead') {
          continue;
        }
        if (lockState.status === 'alive') {
          if (!ignoredUnflaggedHostPids.has(lockState.pid) && !targetPids.includes(lockState.pid)) {
            targetPids.push(lockState.pid);
          }
          continue;
        }
      }
      needFullScan = true;
    }

    if (!needFullScan && targetPids.length === 0) return [];

    const psArgs = needFullScan
      ? ['-axo', 'pid=,etime=,command=']
      : ['-p', targetPids.join(','), '-o', 'pid=,etime=,command='];
    const res = spawnSync('ps', psArgs, {
      encoding: 'utf8',
      timeout: 2500
    });
    if (res.status !== 0 || !res.stdout) return [];
    const found = [];
    for (const line of String(res.stdout).split(/\r?\n/)) {
      const m = line.trim().match(/^(\d+)\s+(\S+)\s+(.+)$/);
      if (!m) continue;
      const pid = parseInt(m[1], 10);
      const etimeRaw = m[2];
      const cmd = m[3];
      if (!pid || NON_HOST_CMD_RE.test(cmd)) continue;
      if (process.platform === 'darwin') {
        if (/Helper(?:\s|\.|\/)/i.test(cmd)) continue;
        const appMatch = cmd.match(
          /^(\/[^\r\n]*?\/Antigravity(?:\s-\sInsiders)?\.app)\/Contents\/MacOS\/(Antigravity(?:\s-\sInsiders)?)(?:\s|$)/
        );
        if (!appMatch) continue;
        const appPath = appMatch[1];
        const binName = appMatch[2];
        const ch = /Insiders/i.test(binName) ? 'insiders' : 'stable';
        if ((ch === 'stable' && !allowStable) || (ch === 'insiders' && !allowInsiders)) continue;
        found.push({
          pid,
          channel: ch,
          elapsedSec: parsePosixEtimeSeconds(etimeRaw),
          appPath,
          exePath: `${appPath}/Contents/MacOS/${binName}`,
          cmd,
          hasCdpFlag: /--remote-debugging-port(?:=|\s|$)/.test(cmd),
          hasUpdatedFlag: /--updated(?:\s|$)/.test(cmd)
        });
      } else {
        if (/daemon\.mjs|install\.mjs/.test(cmd)) continue;
        const binMatch = cmd.match(/^(\/\S*\/antigravity(?:-insiders)?)(?:\s|$)/i);
        if (!binMatch) continue;
        const exePath = binMatch[1];
        const ch = /insiders/i.test(exePath) ? 'insiders' : 'stable';
        if ((ch === 'stable' && !allowStable) || (ch === 'insiders' && !allowInsiders)) continue;
        found.push({
          pid,
          channel: ch,
          elapsedSec: parsePosixEtimeSeconds(etimeRaw),
          appPath: '',
          exePath,
          cmd,
          hasCdpFlag: /--remote-debugging-port(?:=|\s|$)/.test(cmd),
          hasUpdatedFlag: /--updated(?:\s|$)/.test(cmd)
        });
      }
    }
    return found;
  }

  if (process.platform === 'win32') {
    // 三层零开销预筛（零文件句柄锁竞态）：
    // 1) 若某通道已存在活跃 DevToolsActivePort，或已豁免无参宿主 PID 仍存活，直接 O(1) 内存级跳过；
    // 2) 只读检查 userDataDir/lockfile 是否存在（GetFileAttributesExW，绝不打开句柄以免与 Electron FILE_SHARE_NONE 抢锁）：正常关闭后 lockfile 被自动删除，实现客户端关闭态 0 次 tasklist、0 次 PowerShell；
    // 3) 若遇崩溃残留未删 lockfile，首次未检出进程后降频为隔拍复检（<=5s，仍完全覆盖 12s 冷启动接力窗）。
    const imageSpecs = [];
    const checkWinChannelCandidate = (ch, ep, img) => {
      if (reachableChannels ? reachableChannels.has(ch) : ep && readPort(ep.portFile)) {
        staleWinLockfileChannels.delete(ch);
        return;
      }
      const exemptPid = exemptedHostPidByChannel.get(ch);
      if (exemptPid && isPidAlive(exemptPid)) return;
      if (ep && ep.portFile) {
        const lockPath = path.join(path.dirname(ep.portFile), 'lockfile');
        const hasLockfile = Boolean(fs.statSync(lockPath, { throwIfNoEntry: false }));
        if (!hasLockfile) {
          staleWinLockfileChannels.delete(ch);
          // 96% 常态空闲拍保持 0 tasklist；仅在守护刚启动前 2 拍或每 24 拍（60s）做一次超轻量低频兜底，彻底免疫自定义 userDataDir 或早期 lockfile 未落盘盲区
          if (syncTickCount > 2 && syncTickCount % 24 !== 0) {
            return;
          }
        } else if (staleWinLockfileChannels.has(ch) && syncTickCount % 2 === 0) {
          return;
        }
      }
      imageSpecs.push({ channel: ch, img });
    };
    const stableEp = endpoints.find((ep) => ep.channel === 'stable');
    const insidersEp = endpoints.find((ep) => ep.channel === 'insiders');
    if (allowStable) {
      checkWinChannelCandidate('stable', stableEp, 'Antigravity.exe');
    }
    if (allowInsiders && insidersEp && insidersEp.channelInstalled) {
      checkWinChannelCandidate('insiders', insidersEp, 'Antigravity - Insiders.exe');
    }
    if (imageSpecs.length === 0) return [];

    const candidatePids = [];
    for (const { channel: ch, img } of imageSpecs) {
      const tl = spawnSync('tasklist', ['/FI', `IMAGENAME eq ${img}`, '/FO', 'CSV', '/NH'], {
        windowsHide: true,
        encoding: 'utf8',
        timeout: 2500
      });
      let anyProcessForImg = false;
      if (tl.status === 0 && tl.stdout) {
        for (const row of String(tl.stdout).split(/\r?\n/)) {
          const cm = row.trim().match(/^"([^"]+)","(\d+)"/);
          if (cm && cm[1].toLowerCase() === img.toLowerCase()) {
            anyProcessForImg = true;
            const p = parseInt(cm[2], 10);
            if (p > 0 && !ignoredUnflaggedHostPids.has(p) && !knownNonHostPids.has(p)) {
              candidatePids.push(p);
            }
          }
        }
      }
      if (anyProcessForImg) {
        staleWinLockfileChannels.delete(ch);
      } else {
        staleWinLockfileChannels.add(ch);
      }
    }
    if (candidatePids.length === 0) return [];

    const psCmd = [
      `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8`,
      `$ErrorActionPreference = 'SilentlyContinue'`,
      `$now = [DateTime]::UtcNow`,
      `$procs = @()`,
      `try { $procs = @(Get-CimInstance Win32_Process -Filter "Name = 'Antigravity.exe' OR Name = 'Antigravity - Insiders.exe'" -ErrorAction Stop) } catch { $procs = @() }`,
      `$hostOut = @(); $nonHostPids = @()`,
      `if ($procs.Count -gt 0) {`,
      `  foreach ($p in $procs) {`,
      `    $pidVal = [int]$p.ProcessId`,
      `    $cmd = [string]$p.CommandLine`,
      `    if ($cmd -match '--type=|--crashpad|--utility-sub-type=|--import=|sidecar_sdk|--ms-enable-electron-run-as-node') { $nonHostPids += $pidVal; continue }`,
      `    $age = if ($p.CreationDate) { [Math]::Max(0, [int][Math]::Round(($now - ([DateTime]$p.CreationDate).ToUniversalTime()).TotalSeconds)) } else { 999999 }`,
      `    $hostOut += @{ pid = $pidVal; name = [string]$p.Name; exe = [string]$p.ExecutablePath; cmd = $cmd; cmdKnown = $true; elapsedSec = $age }`,
      `  }`,
      `} else {`,
      `  $gpList = @(Get-Process -Name 'Antigravity','Antigravity - Insiders' -ErrorAction SilentlyContinue)`,
      `  if ($gpList.Count -gt 0) {`,
      ...buildWin32PebCmdHelperPs(),
      `    foreach ($gp in $gpList) {`,
      `      $pidVal = [int]$gp.Id`,
      `      $cmd = Get-AgProcCmd $pidVal`,
      `      $age = try { [Math]::Max(0, [int][Math]::Round(($now - $gp.StartTime.ToUniversalTime()).TotalSeconds)) } catch { 999999 }`,
      `      $exePath = ''; try { $exePath = [string]$gp.Path } catch {}`,
      `      if ($cmd) {`,
      `        if ($cmd -match '--type=|--crashpad|--utility-sub-type=|--import=|sidecar_sdk|--ms-enable-electron-run-as-node') { $nonHostPids += $pidVal; continue }`,
      `        $hostOut += @{ pid = $pidVal; name = ([string]$gp.ProcessName + '.exe'); exe = $exePath; cmd = $cmd; cmdKnown = $true; elapsedSec = $age }`,
      `      } elseif ($gp.MainWindowHandle -ne 0) {`,
      `        $hostOut += @{ pid = $pidVal; name = ([string]$gp.ProcessName + '.exe'); exe = $exePath; cmd = ''; cmdKnown = $false; elapsedSec = $age }`,
      `      }`,
      `    }`,
      `  }`,
      `}`,
      `@{ hosts = $hostOut; nonHostPids = $nonHostPids } | ConvertTo-Json -Compress -Depth 4`
    ].join('\n');
    const cim = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psCmd], {
      windowsHide: true,
      encoding: 'utf8',
      timeout: 5000
    });
    if (cim.status !== 0 || !cim.stdout || !cim.stdout.trim()) return [];
    let parsedHosts = [];
    try {
      const payload = JSON.parse(cim.stdout.trim());
      const nonHosts = Array.isArray(payload?.nonHostPids)
        ? payload.nonHostPids
        : payload?.nonHostPids
        ? [payload.nonHostPids]
        : [];
      for (const np of nonHosts) {
        const n = Number(np);
        if (n > 0) knownNonHostPids.add(n);
      }
      const rawHosts = payload?.hosts;
      parsedHosts = Array.isArray(rawHosts) ? rawHosts : rawHosts ? [rawHosts] : [];
    } catch {
      return [];
    }
    return parsedHosts
      .map((item) => {
        const ch = /insiders/i.test(item.name || item.exe || '') ? 'insiders' : 'stable';
        const cmd = String(item.cmd || '');
        const cmdKnown = item.cmdKnown !== false;
        // Cross-integrity fallback (cmdKnown === false): never kill an elevated/unreadable host process
        const hasCdpFlag = cmdKnown ? /--remote-debugging-port(?:=|\s|$)/i.test(cmd) : true;
        const pidNum = Number(item.pid) || 0;
        if (hasCdpFlag && pidNum > 0) {
          knownNonHostPids.add(pidNum);
        }
        const exePathStr = String(item.exe || '').trim();
        if (exePathStr) {
          writeWin32HostExeCacheEntry(ROOT_DIR, ch, exePathStr, 'running-process');
        }
        return {
          pid: pidNum,
          channel: ch,
          elapsedSec: Number.isFinite(Number(item.elapsedSec)) ? Number(item.elapsedSec) : Infinity,
          appPath: '',
          exePath: exePathStr,
          cmd,
          hasCdpFlag,
          hasUpdatedFlag: cmdKnown ? /--updated(?:\s|$)/i.test(cmd) : false
        };
      })
      .filter(
        (p) =>
          p.pid > 0 &&
          p.exePath &&
          ((p.channel === 'stable' && allowStable) || (p.channel === 'insiders' && allowInsiders))
      );
  }

  return [];
}

function hasSustainedConversationWalActivity(endpoint, windowSec = 12, procBirthMs = 0, { updateSnapshots = true } = {}) {
  if (!endpoint) return false;
  const dirs = [endpoint.conversationsDir].filter(Boolean);
  if (process.platform === 'win32') {
    const cachedWsl = wslDirsCache.get(path.join(path.dirname(endpoint.portFile || ''), 'wsl_state.json'));
    if (cachedWsl && Array.isArray(cachedWsl.dirs)) {
      dirs.push(...cachedWsl.dirs);
    }
  }
  const now = Date.now();
  const windowMs = windowSec * 1000;
  // 客户端冷启动前 4.5s 内自动恢复上次会话视图 / language_server 初始化会单次触碰 .db-wal；
  // 仅当修改发生在启动 4.5s 之后，或跨两个采样拍发生持续体积/时间戳推进时，才判定为真实流式会话写入。
  const coldBootRestoreGraceEndMs = procBirthMs > 0 ? procBirthMs + 4500 : 0;
  let active = false;

  for (const dir of dirs) {
    try {
      if (!fs.existsSync(dir)) continue;
      for (const name of fs.readdirSync(dir)) {
        if (!name.endsWith('.db-wal')) continue;
        const fullPath = path.join(dir, name);
        const st = fs.statSync(fullPath, { throwIfNoEntry: false });
        if (!st || st.size <= 4096) continue;
        const prev = walSnapshotByFile.get(fullPath);
        let growthCount = prev?.growthCount || 0;
        if (updateSnapshots) {
          if (procBirthMs > 0 && prev && prev.seenAtMs < procBirthMs) {
            growthCount = 0;
          } else if (prev && (st.mtimeMs > prev.mtimeMs || st.size !== prev.size)) {
            growthCount = now - prev.seenAtMs <= 15000 ? growthCount + 1 : 1;
          } else if (!prev) {
            growthCount = 0;
          }
          walSnapshotByFile.set(fullPath, {
            size: st.size,
            mtimeMs: st.mtimeMs,
            seenAtMs: now,
            growthCount
          });
        }
        if (now - st.mtimeMs >= windowMs) continue;
        if (procBirthMs > 0 && st.mtimeMs < procBirthMs) continue;
        if (coldBootRestoreGraceEndMs > 0 && st.mtimeMs < coldBootRestoreGraceEndMs && growthCount < 1) {
          continue;
        }
        active = true;
      }
    } catch {}
  }

  if (updateSnapshots && walSnapshotByFile.size > 256) {
    for (const [k, v] of walSnapshotByFile.entries()) {
      if (now - v.seenAtMs > 120000) walSnapshotByFile.delete(k);
    }
  }
  return active;
}

function isRecentHostBinaryUpdate(exePath, withinSec = 180) {
  if (!exePath) return false;
  try {
    const st = fs.statSync(exePath, { throwIfNoEntry: false });
    if (!st) return false;
    return Date.now() - st.mtimeMs <= withinSec * 1000;
  } catch {
    return false;
  }
}

function computeColdStartTakeoverWindowSec(proc, endpoint) {
  if (proc.hasUpdatedFlag || isRecentHostBinaryUpdate(proc.exePath, 180)) {
    return { maxWindowSec: 90, windowMode: 'post-client-update' };
  }
  try {
    if (os.uptime() < 240) {
      return { maxWindowSec: 120, windowMode: 'early-os-boot' };
    }
  } catch {}
  if (process.uptime() < 25 && !hasSustainedConversationWalActivity(endpoint, 45, 0, { updateSnapshots: false })) {
    return { maxWindowSec: 65, windowMode: 'daemon-resurrection-catchup' };
  }
  return { maxWindowSec: 35, windowMode: 'normal-cold-start' };
}

const WIN32_LNK_SIG_FILE = path.join(os.tmpdir(), 'ag-win32-lnk-sig.json');
const WIN32_LNK_HEAL_BACKOFF_MS = [60000, 300000, 900000, 3600000];
let isWin32LnkHealing = false;
let lastWin32ExeSigMem = null;
let lastWin32HealAttemptSig = '';
let win32LnkHealConsecutiveFailures = 0;
let win32LnkHealNextRetryAt = 0;

function ensureWin32CdpShortcutsIfUpdated(forceHeal = false) {
  if (SAFE_MODE || RUN_ONCE || process.platform !== 'win32' || isWin32LnkHealing) return;
  const exeCandidates = Array.from(
    new Set(
      [
        resolveWin32HostExeFast({
          channel: 'stable',
          targetDir: ROOT_DIR,
          configWin32HostExe: activeConfig.win32HostExe
        }).exePath,
        resolveWin32HostExeFast({
          channel: 'insiders',
          targetDir: ROOT_DIR,
          configWin32HostExe: activeConfig.win32HostExe
        }).exePath,
        ...getWin32DefaultExeCandidates('stable'),
        ...getWin32DefaultExeCandidates('insiders')
      ].filter(Boolean)
    )
  );
  const sigParts = [];
  for (const exe of exeCandidates) {
    try {
      const st = fs.statSync(exe, { throwIfNoEntry: false });
      if (st) sigParts.push(`${exe}:${Math.round(st.mtimeMs)}:${st.size}`);
    } catch {}
  }
  if (sigParts.length === 0) return;
  const currentSig = `${sigParts.join('|')}#m1v2`;

  if (lastWin32ExeSigMem === null) {
    const saved = readJsonSafe(WIN32_LNK_SIG_FILE, null);
    lastWin32ExeSigMem = saved && typeof saved.sig === 'string' ? saved.sig : '';
  }
  if (currentSig !== lastWin32HealAttemptSig) {
    lastWin32HealAttemptSig = currentSig;
    win32LnkHealConsecutiveFailures = 0;
    win32LnkHealNextRetryAt = 0;
  }
  if (!forceHeal && currentSig === lastWin32ExeSigMem) return;
  if (!forceHeal && Date.now() < win32LnkHealNextRetryAt) return;

  const allowStable = activeConfig.channel !== 'insiders';
  const allowInsiders = activeConfig.channel !== 'stable';
  isWin32LnkHealing = true;
  const psHeal = [
    `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8`,
    `$ErrorActionPreference = 'SilentlyContinue'`,
    `$allowStable = $${allowStable ? 'true' : 'false'}`,
    `$allowInsiders = $${allowInsiders ? 'true' : 'false'}`,
    `$specs = @(`,
    `  @{ dir = [Environment]::GetFolderPath('Desktop'); recurse = $false; depth = 0 },`,
    `  @{ dir = [Environment]::GetFolderPath('CommonDesktopDirectory'); recurse = $false; depth = 0 },`,
    `  @{ dir = [Environment]::GetFolderPath('Startup'); recurse = $false; depth = 0 },`,
    `  @{ dir = [Environment]::GetFolderPath('CommonStartup'); recurse = $false; depth = 0 },`,
    `  @{ dir = [Environment]::GetFolderPath('Programs'); recurse = $true; depth = 3 },`,
    `  @{ dir = [Environment]::GetFolderPath('CommonPrograms'); recurse = $true; depth = 3 },`,
    `  @{ dir = (Join-Path $env:APPDATA 'Microsoft\\Internet Explorer\\Quick Launch\\User Pinned\\TaskBar'); recurse = $false; depth = 0 }`,
    `) | Where-Object { $_.dir -and (Test-Path -LiteralPath $_.dir) }`,
    `$seenDirs = @{}`,
    `$wsh = New-Object -ComObject WScript.Shell`,
    `$patched = 0`,
    `foreach ($spec in $specs) {`,
    `  $key = ([string]$spec.dir).ToLowerInvariant()`,
    `  if ($seenDirs.ContainsKey($key)) { continue }`,
    `  $seenDirs[$key] = $true`,
    `  $lnks = if ($spec.recurse) {`,
    `    Get-ChildItem -LiteralPath $spec.dir -Filter '*.lnk' -File -Recurse -Depth $spec.depth -ErrorAction SilentlyContinue`,
    `  } else {`,
    `    Get-ChildItem -LiteralPath $spec.dir -Filter '*.lnk' -File -ErrorAction SilentlyContinue`,
    `  }`,
    `  foreach ($f in $lnks) {`,
    `    $sc = $wsh.CreateShortcut($f.FullName)`,
    `    $leaf = [IO.Path]::GetFileName([string]$sc.TargetPath)`,
    `    if (($leaf -ieq 'Antigravity.exe' -and $allowStable) -or ($leaf -ieq 'Antigravity - Insiders.exe' -and $allowInsiders)) {`,
    `      $argStr = [string]$sc.Arguments`,
    `      if ($argStr -notmatch '--remote-debugging-port') {`,
    `        $sc.Arguments = if ($argStr.Trim()) { "$($argStr.Trim()) --remote-debugging-port=0" } else { '--remote-debugging-port=0' }`,
    `        $sc.Save()`,
    `        $patched++`,
    `      }`,
    `    }`,
    `  }`,
    `}`,
    `$hkcuRoot = [Microsoft.Win32.Registry]::CurrentUser; $hklmRoot = [Microsoft.Win32.Registry]::LocalMachine`,
    `$classesPrefix = 'Software\\Classes'`,
    `$shellContainers = @('Directory\\shell', 'Directory\\Background\\shell', '*\\shell', 'Drive\\shell')`,
    `function Heal-AgVerb([string]$relVerbPath) {`,
    `  $verbSub = "$classesPrefix\\$relVerbPath"; $cmdSub = "$verbSub\\command"`,
    `  $hkcuCmdKey = $null; $hklmCmdKey = $null`,
    `  try {`,
    `    $hkcuCmdKey = $hkcuRoot.OpenSubKey($cmdSub)`,
    `    $srcCmdKey = if ($hkcuCmdKey) { $hkcuCmdKey } else { $hklmCmdKey = $hklmRoot.OpenSubKey($cmdSub); $hklmCmdKey }`,
    `    if (-not $srcCmdKey) { return }`,
    `    $rawCmd = [string]$srcCmdKey.GetValue('')`,
    `    $m = [regex]::Match($rawCmd.Trim(), '^(?:"([^"]+\\.exe)"|([^\\s"]+\\.exe))(?:\\s+(.*))?$', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)`,
    `    if (-not $m.Success) { return }`,
    `    $exe = if ($m.Groups[1].Success) { $m.Groups[1].Value } else { $m.Groups[2].Value }`,
    `    $tail = if ($m.Groups[3].Success) { $m.Groups[3].Value.Trim() } else { '' }`,
    `    $leaf = [IO.Path]::GetFileName($exe)`,
    `    if (-not (($leaf -ieq 'Antigravity.exe' -and $allowStable) -or ($leaf -ieq 'Antigravity - Insiders.exe' -and $allowInsiders))) { return }`,
    `    if ($tail -match '(^|\\s)--remote-debugging-port(=|\\s|$)') { return }`,
    `    $newCmd = if ($tail) { '"' + $exe + '" --remote-debugging-port=0 ' + $tail } else { '"' + $exe + '" --remote-debugging-port=0' }`,
    `    $hkcuVerbCheck = $hkcuRoot.OpenSubKey($verbSub)`,
    `    $createdVerb = ($null -eq $hkcuVerbCheck)`,
    `    if ($hkcuVerbCheck) { $hkcuVerbCheck.Dispose() }`,
    `    $shadowedHklm = ($null -eq $hkcuCmdKey)`,
    `    if ($shadowedHklm) {`,
    `      $hkcuVerbWrite = $hkcuRoot.CreateSubKey($verbSub, $true)`,
    `      if ($hkcuVerbWrite) {`,
    `        try {`,
    `          $hklmVerbKey = $hklmRoot.OpenSubKey($verbSub)`,
    `          if ($hklmVerbKey) {`,
    `            try {`,
    `              $dt = $hklmVerbKey.GetValue(''); if ($null -ne $dt -and [string]$dt -ne '') { $hkcuVerbWrite.SetValue('', [string]$dt) }`,
    `              $ic = $hklmVerbKey.GetValue('Icon'); if ($null -ne $ic -and [string]$ic -ne '') { $hkcuVerbWrite.SetValue('Icon', [string]$ic) }`,
    `            } finally { $hklmVerbKey.Dispose() }`,
    `          }`,
    `          if ($createdVerb) { $hkcuVerbWrite.SetValue('ChuanbanThemeCreatedVerbKey', 1, [Microsoft.Win32.RegistryValueKind]::DWord) }`,
    `        } finally { $hkcuVerbWrite.Dispose() }`,
    `      }`,
    `    }`,
    `    $hkcuCmdWrite = $hkcuRoot.CreateSubKey($cmdSub, $true)`,
    `    if ($hkcuCmdWrite) {`,
    `      try {`,
    `        if ($shadowedHklm) { $hkcuCmdWrite.SetValue('ChuanbanThemeShadowedHklm', 1, [Microsoft.Win32.RegistryValueKind]::DWord) }`,
    `        $hkcuCmdWrite.SetValue('', $newCmd)`,
    `        $script:patched++`,
    `      } finally { $hkcuCmdWrite.Dispose() }`,
    `    }`,
    `  } catch {} finally {`,
    `    if ($hkcuCmdKey) { $hkcuCmdKey.Dispose() }`,
    `    if ($hklmCmdKey) { $hklmCmdKey.Dispose() }`,
    `  }`,
    `}`,
    `foreach ($c in $shellContainers) {`,
    `  $vns = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)`,
    `  foreach ($r in @($hkcuRoot, $hklmRoot)) {`,
    `    $ck = $r.OpenSubKey("$classesPrefix\\$c")`,
    `    if ($ck) { try { foreach ($sn in $ck.GetSubKeyNames()) { [void]$vns.Add($sn) } } finally { $ck.Dispose() } }`,
    `  }`,
    `  foreach ($vn in $vns) { Heal-AgVerb "$c\\$vn" }`,
    `}`,
    `foreach ($ar in @('Applications\\Antigravity.exe\\shell\\open', 'Applications\\Antigravity - Insiders.exe\\shell\\open', 'antigravity\\shell\\open', 'antigravity-insiders\\shell\\open')) { Heal-AgVerb $ar }`,
    `Write-Output "PATCHED=$patched"`
  ].join('\n');

  const child = execFile(
    'powershell',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psHeal],
    { windowsHide: true, timeout: 30000 },
    (err, stdout) => {
      isWin32LnkHealing = false;
      if (err) {
        win32LnkHealConsecutiveFailures++;
        const idx = Math.min(win32LnkHealConsecutiveFailures - 1, WIN32_LNK_HEAL_BACKOFF_MS.length - 1);
        const backoffMs = WIN32_LNK_HEAL_BACKOFF_MS[idx];
        win32LnkHealNextRetryAt = Date.now() + backoffMs;
        const reason = err.killed ? 'timeout' : err.message || String(err);
        logDaemonEvent(
          `[Daemon] Win32 shortcut/registry self-heal failed (${reason}, attempt #${win32LnkHealConsecutiveFailures}); next retry in ${Math.round(backoffMs / 1000)}s.`
        );
        return;
      }
      win32LnkHealConsecutiveFailures = 0;
      win32LnkHealNextRetryAt = 0;
      lastWin32ExeSigMem = currentSig;
      const m = String(stdout || '').match(/PATCHED=(\d+)/);
      const patchedCount = m ? parseInt(m[1], 10) || 0 : 0;
      try {
        fs.writeFileSync(
          WIN32_LNK_SIG_FILE,
          `${JSON.stringify({ sig: currentSig, updatedAt: new Date().toISOString(), patched: patchedCount }, null, 2)}\n`,
          'utf8'
        );
      } catch {}
      if (patchedCount > 0) {
        const msg = `[Daemon] Auto-healed ${patchedCount} Windows shortcut(s) with --remote-debugging-port=0 after client update.`;
        console.log(msg);
        logDaemonEvent(msg);
      }
    }
  );
  try {
    child.stdin?.end();
  } catch {}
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

function maybeAutoRelaunchColdStartWithoutCdp(reachableChannels = null) {
  if (
    SAFE_MODE ||
    RUN_ONCE ||
    isCdpRelaunching ||
    !activeConfig.enabled ||
    activeConfig.modules?.cdpAutoRelaunch === false
  ) {
    return false;
  }

  pruneIgnoredHostPids();
  const hostProcs = probeRunningHostProcesses(activeConfig.channel, activeConfig.endpoints, reachableChannels);
  if (hostProcs.length === 0) return false;

  for (const proc of hostProcs) {
    if (proc.hasCdpFlag) continue;
    if (ignoredUnflaggedHostPids.has(proc.pid)) continue;

    const ep = activeConfig.endpoints.find((e) => e.channel === proc.channel) || activeConfig.endpoints[0];
    if (reachableChannels ? reachableChannels.has(proc.channel) : ep && readPort(ep.portFile)) continue;

    const { maxWindowSec, windowMode } = computeColdStartTakeoverWindowSec(proc, ep);
    if (proc.elapsedSec > maxWindowSec) {
      ignoredUnflaggedHostPids.add(proc.pid);
      exemptedHostPidByChannel.set(proc.channel, proc.pid);
      deferredWalLoggedPids.delete(proc.pid);
      deferredGuardLoggedPids.delete(proc.pid);
      const msg = `[Daemon] Detected running Antigravity (${proc.channel}, PID ${proc.pid}, uptime ${proc.elapsedSec}s > ${maxWindowSec}s ${windowMode}) started without --remote-debugging-port; skipping auto-relaunch to protect active session. Run \`node ${path.join(ROOT_DIR, 'install.mjs')} relaunch\` when idle.`;
      console.log(msg);
      logDaemonEvent(msg);
      continue;
    }

    const procBirthMs = Number.isFinite(proc.elapsedSec) ? Date.now() - proc.elapsedSec * 1000 : 0;
    if (hasSustainedConversationWalActivity(ep, 12, procBirthMs)) {
      if (!deferredWalLoggedPids.has(proc.pid)) {
        deferredWalLoggedPids.add(proc.pid);
        logDaemonEvent(
          `Deferring cold-start auto-relaunch for PID ${proc.pid} (${proc.channel}, age ${proc.elapsedSec}s/${maxWindowSec}s): sustained conversation WAL activity detected; will retry once idle within window.`
        );
      }
      continue;
    }

    const guard = readJsonSafe(CDP_RELAUNCH_GUARD_FILE, {});
    const handledPids = Array.isArray(guard.handledPids) ? guard.handledPids.map((n) => Number(n)).filter(Boolean) : [];
    const nowMs = Date.now();
    const remainingWindowMs = Math.max(0, (maxWindowSec - proc.elapsedSec) * 1000);
    const guardEval = evaluateCdpRelaunchGuard(guard, proc.channel, proc.pid, nowMs, remainingWindowMs);
    if (guardEval.action === 'defer') {
      if (!deferredGuardLoggedPids.has(proc.pid)) {
        deferredGuardLoggedPids.add(proc.pid);
        logDaemonEvent(
          `Deferring cold-start auto-relaunch for Antigravity (${proc.channel}, PID ${proc.pid}): ${guardEval.reason} (${guardEval.detail}).`
        );
      }
      continue;
    }
    if (guardEval.action === 'exempt') {
      ignoredUnflaggedHostPids.add(proc.pid);
      exemptedHostPidByChannel.set(proc.channel, proc.pid);
      deferredGuardLoggedPids.delete(proc.pid);
      deferredWalLoggedPids.delete(proc.pid);
      const msg = `[Daemon] Skipped cold-start auto-relaunch for Antigravity (${proc.channel}, PID ${proc.pid}): guard ${guardEval.reason} (${guardEval.detail}). Run \`node ${path.join(ROOT_DIR, 'install.mjs')} relaunch\` when idle.`;
      console.log(msg);
      logDaemonEvent(msg);
      continue;
    }

    isCdpRelaunching = true;
    try {
      ignoredUnflaggedHostPids.add(proc.pid);
      deferredGuardLoggedPids.delete(proc.pid);
      deferredWalLoggedPids.delete(proc.pid);
      confirmedGuardRelaunchAtByChannel.delete(proc.channel);
      const relaunchNowMs = Date.now();
      const reason = proc.hasUpdatedFlag ? 'cold-start-post-update' : `cold-start-${windowMode}`;
      const prevByChannel =
        guard && typeof guard.byChannel === 'object' && !Array.isArray(guard.byChannel) ? { ...guard.byChannel } : {};
      const prevChState = normalizeChannelGuardState(guard, proc.channel);
      const nextRecent = [
        ...prevChState.recentRelaunchTimestamps.filter(
          (ts) => ts <= relaunchNowMs + 5000 && relaunchNowMs - ts < CDP_RELAUNCH_BURST_WINDOW_MS
        ),
        relaunchNowMs
      ];
      prevByChannel[proc.channel] = {
        lastRelaunchAtMs: relaunchNowMs,
        lastOldPid: proc.pid,
        cdpConfirmedAtMs: 0,
        unconfirmedStreak: (prevChState.unconfirmedStreak || 0) + 1,
        reason,
        recentRelaunchTimestamps: nextRecent
      };
      const nextGuard = {
        lastRelaunchAtMs: relaunchNowMs,
        lastChannel: proc.channel,
        lastOldPid: proc.pid,
        reason,
        handledPids: Array.from(new Set([...handledPids.slice(-15), proc.pid])),
        byChannel: prevByChannel
      };
      try {
        fs.writeFileSync(CDP_RELAUNCH_GUARD_FILE, `${JSON.stringify(nextGuard, null, 2)}\n`, 'utf8');
      } catch {}

      // 在终止旧主进程之前提前构建重启计划（确保 Linux 下 /proc/<pid>/cmdline 存活可读）
      const relaunchPlan = buildRelaunchPlan(proc.cmd, proc);

      // 终止刚冷启动的无标记主进程，并严格等待其优雅刷盘释放 SingletonLock 后再拉起带 --remote-debugging-port=0 的新进程
      if (process.platform === 'win32') {
        const stopPs = [
          `$gp = Get-Process -Id ${proc.pid} -ErrorAction SilentlyContinue`,
          `if ($gp) { [void]$gp.CloseMainWindow(); if (-not $gp.WaitForExit(1800)) { Stop-Process -Id ${proc.pid} -Force -ErrorAction SilentlyContinue } }`
        ].join('; ');
        spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', stopPs], {
          windowsHide: true,
          stdio: 'ignore',
          timeout: 4500
        });
      } else {
        try {
          process.kill(proc.pid, 'SIGTERM');
        } catch {}
      }

      for (let i = 0; i < 55; i++) {
        if (!isPidAlive(proc.pid)) break;
        sleepSync(80);
      }
      if (isPidAlive(proc.pid) && process.platform !== 'win32') {
        try {
          process.kill(proc.pid, 'SIGKILL');
        } catch {}
        for (let i = 0; i < 15 && isPidAlive(proc.pid); i++) {
          sleepSync(60);
        }
      }
      // 预留极短排空窗口确保 Electron SingletonLock 文件句柄完全释放
      sleepSync(180);

      if (process.platform === 'darwin' && proc.appPath) {
        spawnSync('/usr/bin/open', ['-a', proc.appPath, '--args', ...relaunchPlan.args], {
          env: relaunchPlan.env,
          stdio: 'ignore',
          timeout: 5000
        });
      } else if (proc.exePath) {
        const child = spawn(proc.exePath, relaunchPlan.args, {
          cwd: os.homedir(),
          env: relaunchPlan.env,
          detached: true,
          stdio: 'ignore',
          windowsHide: false
        });
        child.unref();
      }

      const safeArgsLog = relaunchPlan.args.map(redactProxyCredentials).join(' ');
      const okMsg = `[Daemon] Cold-start auto-relaunched Antigravity (${proc.channel}, old PID ${proc.pid}, age ${proc.elapsedSec}s) with ${safeArgsLog} (proxy=${relaunchPlan.proxySource}).`;
      console.log(okMsg);
      logDaemonEvent(okMsg);
      if (process.platform === 'win32' && proc.hasUpdatedFlag) {
        ensureWin32CdpShortcutsIfUpdated(true);
      }
      return true;
    } catch (err) {
      logDaemonEvent(`Cold-start auto-relaunch error for PID ${proc.pid}: ${err?.message || err}`);
    } finally {
      isCdpRelaunching = false;
    }
  }
  return false;
}

function trimPosixDaemonLogsIfNeeded() {
  if (process.platform === 'win32') return;
  const maxBytes = 262144; // 256 KB
  const keepBytes = 65536; // 64 KB
  for (const logPath of ['/tmp/antigravity-font-daemon.log', '/tmp/antigravity-font-daemon.err']) {
    try {
      const st = fs.statSync(logPath, { throwIfNoEntry: false });
      if (!st || st.size <= maxBytes) continue;
      const buf = fs.readFileSync(logPath);
      let sliceStart = Math.max(0, buf.length - keepBytes);
      const nlIdx = buf.indexOf(10, sliceStart);
      if (nlIdx !== -1 && nlIdx + 1 < buf.length) {
        sliceStart = nlIdx + 1;
      }
      // 原位截断覆写以保留相同 inode，兼容 LaunchAgent O_APPEND 重定向句柄
      fs.writeFileSync(logPath, buf.subarray(sliceStart));
    } catch {}
  }
}

async function sync() {
  checkPidFileOwnership();
  if (isSyncing) return;
  isSyncing = true;
  const syncStartMs = Date.now();
  syncTickCount = (syncTickCount + 1) % 6000;
  try {
    if (syncTickCount % 12 === 1) ensureZhTitlePatchIfPresent();
    if (syncTickCount % 12 === 2) ensureWin32CdpShortcutsIfUpdated(false);
    if (process.platform === 'win32' && syncTickCount % 12 === 3 && attachedTargets.size > 0) {
      void ensureWin32WslProbesWarmAsync(activeConfig.endpoints);
    }
    if (syncTickCount % 24 === 1) {
      trimPosixDaemonLogsIfNeeded();
      if (wslSqliteStagingCache.size > 0) {
        if (attachedTargets.size === 0) {
          cleanupWslSqliteStagingCache();
        } else {
          const idleNow = Date.now();
          for (const [k, ent] of [...wslSqliteStagingCache.entries()]) {
            if (idleNow - (ent?.lastUsedMs || 0) > 600000) {
              removeWslStagingEntry(k);
            }
          }
        }
      }
    }
    if (cachedExternalEditors.probedAt === 0 || cachedExternalEditors.platform !== process.platform) {
      await refreshInstalledExternalEditorsAsync();
    } else if (
      !RUN_ONCE &&
      syncTickCount % 12 === 4 &&
      attachedTargets.size > 0 &&
      activeConfig?.enabled &&
      activeConfig?.modules?.contextMenu !== false &&
      Date.now() - cachedExternalEditors.probedAt >= EXTERNAL_EDITOR_PROBE_TTL_MS
    ) {
      await refreshInstalledExternalEditorsAsync({ force: true });
    }
    if (!RUN_ONCE && readActiveUpgradeLock().active) {
      return;
    }
    syncUpdateDiskStateIfChanged();
    const bundleChanged = rebuildBundleIfNeeded();
    if (!activeConfig.enabled) {
      targetThemeModes.clear();
      targetDarkPresets.clear();
      targetLightPresets.clear();
    }
    if (!isEventDiscoveryEnabled()) {
      closeAllBrowserWatchers();
    }
    const shouldHeartbeatCheck = bundleChanged || forceFullHttpScanNextTick || syncTickCount % 6 === 1;
    forceFullHttpScanNextTick = false;

    const activeTargetIds = new Set();
    const seenRawTargetIds = new Set();
    const fullScannedChannels = new Set();
    const reachableChannels = new Set();
    const pendingPages = [];
    const pendingIframes = [];
    const fastPathPageEntries = [];

    const probedPorts = new Set();
    const nowMs = Date.now();
    for (const endpoint of activeConfig.endpoints) {
      const portInfo = readPortInfo(endpoint.portFile);
      let activePort = portInfo.port;
      let activeBrowserWsPath = portInfo.browserWsPath;

      // BrowserWatcher 事件流在线时的非心跳拍快路径：跳过每 2.5s 的 HTTP /json/list 全量枚举（削减 83% 轮询 IPC），
      // 目标创建/销毁由 Target.setDiscoverTargets 毫秒级实时推送，每 6 拍（15s）或配置热更新时仍执行完整 HTTP 对账。
      const liveWatcher =
        !RUN_ONCE && !shouldHeartbeatCheck && isEventDiscoveryEnabled() && activePort
          ? browserWatchers.get(`${endpoint.channel}:${activePort}`)
          : null;
      if (liveWatcher && liveWatcher.ws && liveWatcher.ws.readyState === WebSocket.OPEN) {
        probedPorts.add(activePort);
        reachableChannels.add(endpoint.channel);
        liveWatcher.endpoint = endpoint;
        for (const [id, entry] of attachedTargets.entries()) {
          if ((entry.endpoint?.channel || 'stable') !== endpoint.channel) continue;
          const rs = entry.ws?.readyState;
          if (rs === WebSocket.OPEN || rs === WebSocket.CONNECTING) {
            activeTargetIds.add(id);
            if (entry.hostConfirmed && entry.type !== 'iframe' && entry.syncMetricsForSession) {
              fastPathPageEntries.push(entry);
            }
          }
        }
        continue;
      }

      let fromPortFile = false;
      let reachable = false;
      let targets = [];
      if (activePort && !probedPorts.has(activePort)) {
        probedPorts.add(activePort);
        const res = await fetchTargetsResult(activePort);
        reachable = res.reachable;
        targets = res.targets;
        if (reachable) fromPortFile = true;
      }
      if (
        !reachable &&
        endpoint.channelInstalled !== false &&
        endpoint.fallbackPort &&
        !probedPorts.has(endpoint.fallbackPort) &&
        (RUN_ONCE || nowMs >= (fallbackBackoffUntil.get(endpoint.fallbackPort) || 0))
      ) {
        probedPorts.add(endpoint.fallbackPort);
        const res = await fetchTargetsResult(endpoint.fallbackPort);
        if (!res.reachable) {
          fallbackBackoffUntil.set(endpoint.fallbackPort, nowMs + 10000);
        } else {
          const verInfo = await fetchBrowserVersionInfo(endpoint.fallbackPort);
          if (verInfo.externalBrowser) {
            fallbackBackoffUntil.set(endpoint.fallbackPort, nowMs + 10000);
          } else {
            reachable = true;
            targets = res.targets;
            fallbackBackoffUntil.delete(endpoint.fallbackPort);
            activePort = endpoint.fallbackPort;
            activeBrowserWsPath = '';
          }
        }
      }
      if (!reachable) continue;

      fullScannedChannels.add(endpoint.channel);
      if (fromPortFile || targets.length > 0) {
        reachableChannels.add(endpoint.channel);
      }
      if (isEventDiscoveryEnabled() && activePort) {
        await ensureBrowserWatcher(endpoint, activePort, activeBrowserWsPath, !fromPortFile);
      }
      if (targets.length === 0) continue;

      for (const t of targets) {
        if (!t?.id) continue;
        seenRawTargetIds.add(t.id);
        targetMetaMap.set(t.id, {
          type: t.type,
          parentId: t.parentId || null,
          channel: endpoint.channel,
          updatedAt: Date.now()
        });
        const skipped = skippedNonHostTargets.get(t.id);
        if (skipped && (!isAllowedOrigin(t.url) || getTargetOriginKey(t.url) !== skipped.origin)) {
          skippedNonHostTargets.delete(t.id);
        }
      }

      const pages = targets.filter((t) => Boolean(t.webSocketDebuggerUrl) && isCandidateTargetInfo(t, nowMs));

      for (const page of pages) {
        activeTargetIds.add(page.id);
        if (page.type === 'iframe') {
          pendingIframes.push({ page, endpoint });
        } else {
          pendingPages.push({ page, endpoint });
        }
      }
    }

    const syncTargetBatch = async (items) => {
      const attachPromises = [];
      for (const { page, endpoint } of items) {
        if (!attachedTargets.has(page.id)) {
          if (!attachingTargetIds.has(page.id)) {
            attachPromises.push(attachTarget(page, endpoint));
          }
        } else {
          const entry = attachedTargets.get(page.id);
          entry.endpoint = endpoint;
          entry.parentId = page.parentId || entry.parentId || null;
          entry.updateTargetUrl?.(page.url, page.title);
          if (entry.hostConfirmed) {
            if (bundleChanged && entry.updateNewDocScript) {
              await entry.updateNewDocScript();
            }
            if (shouldHeartbeatCheck && entry.checkAndInject) await entry.checkAndInject();
            if (entry.type !== 'iframe' && entry.syncMetricsForSession) {
              await entry.syncMetricsForSession(bundleChanged);
            }
          }
        }
      }
      if (attachPromises.length > 0) {
        await Promise.allSettled(attachPromises);
      }
    };

    // 先同步宿主 page 目标以获取权威深浅色状态，再同步子 Swarm iframe（确保 --once 与冷启动零闪烁）
    await syncTargetBatch(pendingPages);
    await syncTargetBatch(pendingIframes);
    for (const entry of fastPathPageEntries) {
      if (entry.hostConfirmed && entry.ws?.readyState === WebSocket.OPEN && entry.syncMetricsForSession) {
        await entry.syncMetricsForSession(false);
      }
    }

    // 2.33.0+ 冷启动无标记自愈（M2）：按通道独立检测尚未接入 CDP 的通道（即使 stable/insiders 另一通道已连接也不漏检；已连接或空闲通道经 SingletonLock/lockfile 0.01ms 零子进程短路）
    const hasUnreachedConfiguredChannel = activeConfig.endpoints.some(
      (ep) => ep.channelInstalled !== false && !reachableChannels.has(ep.channel)
    );
    if (hasUnreachedConfiguredChannel) {
      maybeAutoRelaunchColdStartWithoutCdp(reachableChannels);
    }

    // 清理已关闭的目标连接（防竞态误杀：跳过本轮快照开始后由 BrowserWS 新附着的目标）
    for (const [id, entry] of attachedTargets.entries()) {
      if (!activeTargetIds.has(id)) {
        if (entry.attachedAt && entry.attachedAt >= syncStartMs) {
          continue;
        }
        try {
          entry.ws.close();
        } catch {}
        attachedTargets.delete(id);
        targetThemeModes.delete(id);
        targetDarkPresets.delete(id);
        targetLightPresets.delete(id);
      }
    }
    if (fullScannedChannels.size > 0) {
      for (const [id, skipped] of skippedNonHostTargets.entries()) {
        const metaCh = targetMetaMap.get(id)?.channel;
        if ((!metaCh || fullScannedChannels.has(metaCh)) && !seenRawTargetIds.has(id) && (skipped?.skippedAt || 0) < syncStartMs) {
          skippedNonHostTargets.delete(id);
        }
      }
      for (const [id, meta] of targetMetaMap.entries()) {
        if (
          (!meta?.channel || fullScannedChannels.has(meta.channel)) &&
          !seenRawTargetIds.has(id) &&
          !attachedTargets.has(id) &&
          !attachingTargetIds.has(id) &&
          (meta?.updatedAt || 0) < syncStartMs
        ) {
          targetMetaMap.delete(id);
        }
      }
    } else if (reachableChannels.size === 0 && attachedTargets.size === 0 && attachingTargetIds.size === 0) {
      for (const [id, skipped] of skippedNonHostTargets.entries()) {
        if ((skipped?.skippedAt || 0) < syncStartMs) {
          skippedNonHostTargets.delete(id);
        }
      }
      for (const [id, meta] of targetMetaMap.entries()) {
        if ((meta?.updatedAt || 0) < syncStartMs) {
          targetMetaMap.delete(id);
        }
      }
    }
    observeQuotaClientSessionLifecycle(
      {
        reachableChannelCount: reachableChannels.size,
        attachingCount: attachingTargetIds.size,
        liveBrowserWatcherCount: browserWatchers.size,
        eventDiscoveryEnabled: isEventDiscoveryEnabled()
      },
      Date.now()
    );
  } finally {
    isSyncing = false;
  }
}

console.log(
  `[Antigravity Daemon] Started (${cachedPatchVersion}) | channel=${activeConfig.channel} | sqlite=${!!DatabaseSync} | safeMode=${SAFE_MODE}`
);

await sync();
if (RUN_ONCE) {
  for (const [, entry] of attachedTargets.entries()) {
    try {
      entry.ws.close();
    } catch {}
  }
  process.exit(0);
} else {
  setInterval(sync, 2500);
  if (!SAFE_MODE) {
    setTimeout(() => {
      void runCombinedUpdateChecksAsync({ force: false });
    }, UPDATE_INITIAL_DELAY_MS).unref();
    setInterval(() => {
      void runCombinedUpdateChecksAsync({ force: false });
    }, 6 * 60 * 60 * 1000).unref();
  }
}
