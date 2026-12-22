#!/usr/bin/env node
/**
 * Regression suite for Issue #106 / PR #107 — Windows external-editor launches:
 *  - Windows GUI editors (e.g. Code.exe with --goto) launch via detached `spawn` with `windowsHide: false`, `stdio: 'ignore'`, `child.once('error', ...)`, and `child.unref()`.
 *  - Windows non-.exe paths (`.cmd` / `.bat`) are rejected defensively before `spawn` (prevents Node 20.12+/22+ synchronous CVE-2024-27980 EINVAL).
 *  - macOS app bundles launch via `/usr/bin/open -a ... --args ...` with `detached: true`, `stdio: 'ignore'`, and `child.unref()`.
 *  - Sanitized child environment drops `ELECTRON_RUN_AS_NODE`.
 *  - Both CN (`chuanban-antigravity-theme-patch`) and EN (`chuanban-antigravity-theme`) `core/daemon.mjs` stay in parity.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cnRoot = path.resolve(__dirname, '..');
const enRoot = path.resolve(cnRoot, '..', 'chuanban-antigravity-theme');

function extractLauncher(daemonPath) {
  const daemonSrc = fs.readFileSync(daemonPath, 'utf8');
  const start = daemonSrc.indexOf('function launchSafeFileInDetectedEditor(');
  assert.notEqual(start, -1, `Missing launchSafeFileInDetectedEditor in ${daemonPath}`);
  const end = daemonSrc.indexOf('\n}\n', start);
  assert.notEqual(end, -1, `Missing closing brace for launchSafeFileInDetectedEditor in ${daemonPath}`);
  return daemonSrc.slice(start, end + 2);
}

function runSuiteForRepo(label, repoRoot) {
  const daemonPath = path.join(repoRoot, 'core', 'daemon.mjs');
  if (!fs.existsSync(daemonPath)) return 0;
  const fnSrc = extractLauncher(daemonPath);

  function invokeLauncher({ platform, editor, realPath = 'C:\\repo\\SKILL.md' }) {
    const calls = [];
    const sandbox = {
      process: {
        platform,
        env: {
          PATH: '/usr/bin',
          ELECTRON_RUN_AS_NODE: '1'
        }
      },
      console: { warn() {} },
      fs: {
        existsSync: () => true
      },
      detectInstalledExternalEditors: () => ({
        byId: new Map([[editor.id, editor]])
      }),
      resolveSafeLocalFileFromUrl: () => ({ ok: true, realPath }),
      execFile: () => {
        throw new Error('launchSafeFileInDetectedEditor must use detached spawn instead of buffered execFile');
      },
      spawn: (file, args, options) => {
        let unrefCalled = false;
        let errorListenerAttached = false;
        const rec = {
          file,
          args: [...args],
          options: { ...options, env: options?.env ? { ...options.env } : undefined },
          get unrefCalled() {
            return unrefCalled;
          },
          get errorListenerAttached() {
            return errorListenerAttached;
          }
        };
        calls.push(rec);
        return {
          once(ev, fn) {
            if (ev === 'error' && typeof fn === 'function') errorListenerAttached = true;
          },
          on(ev, fn) {
            if (ev === 'error' && typeof fn === 'function') errorListenerAttached = true;
          },
          unref() {
            unrefCalled = true;
          }
        };
      }
    };
    const launch = vm.runInNewContext(`(${fnSrc})`, sandbox, {
      filename: `${label}:launchSafeFileInDetectedEditor.js`
    });
    const result = launch(JSON.stringify({ id: editor.id, fileUrl: 'file:///C:/repo/SKILL.md', line: 3 }));
    return { result, calls };
  }

  const vscodeEditor = {
    id: 'vscode',
    execPath: 'C:\\Program Files\\Microsoft VS Code\\Code.exe',
    family: 'vscode',
    isMacApp: false
  };
  const cmdEditor = {
    id: 'vscode',
    execPath: 'C:\\tools\\code.cmd',
    family: 'vscode',
    isMacApp: false
  };
  const batEditor = {
    id: 'vscode',
    execPath: 'C:\\tools\\CODE.BAT',
    family: 'vscode',
    isMacApp: false
  };
  const macEditor = {
    id: 'vscode',
    execPath: '/Applications/Visual Studio Code.app',
    family: 'vscode',
    isMacApp: true
  };

  // 1. Windows GUI editor
  {
    const { result, calls } = invokeLauncher({ platform: 'win32', editor: vscodeEditor });
    assert.equal(result.ok, true);
    assert.equal(calls.length, 1);
    const call = calls[0];
    assert.equal(call.file, vscodeEditor.execPath);
    assert.deepEqual(call.args, ['--goto', 'C:\\repo\\SKILL.md:3:1']);
    assert.equal(call.options.windowsHide, false, `[${label}] Windows GUI editor must launch with windowsHide: false`);
    assert.equal(call.options.detached, true, `[${label}] Windows GUI editor must launch detached`);
    assert.equal(call.options.stdio, 'ignore', `[${label}] Windows GUI editor must ignore stdio pipes`);
    assert.equal(call.unrefCalled, true, `[${label}] Windows GUI editor child must call unref()`);
    assert.equal(call.errorListenerAttached, true, `[${label}] Windows GUI editor child must attach error listener`);
    assert.equal(call.options.env.ELECTRON_RUN_AS_NODE, undefined);
  }

  // 2. Windows .cmd / .BAT shims must be rejected defensively instead of throwing Node 22+ spawn EINVAL
  for (const badEditor of [cmdEditor, batEditor]) {
    const { result, calls } = invokeLauncher({ platform: 'win32', editor: badEditor });
    assert.equal(result.ok, false, `[${label}] Win32 non-.exe (${badEditor.execPath}) must be rejected`);
    assert.equal(result.reason, 'invalid_win32_editor_exe');
    assert.equal(calls.length, 0, `[${label}] spawn must NOT be called for Win32 .cmd/.bat`);
  }

  // 3. macOS app bundle
  {
    const { result, calls } = invokeLauncher({ platform: 'darwin', editor: macEditor });
    assert.equal(result.ok, true);
    assert.equal(calls.length, 1);
    const call = calls[0];
    assert.equal(call.file, '/usr/bin/open');
    assert.deepEqual(call.args, ['-a', macEditor.execPath, '--args', '--goto', 'C:\\repo\\SKILL.md:3:1']);
    assert.notEqual(call.options.windowsHide, true);
    assert.equal(call.options.detached, true);
    assert.equal(call.options.stdio, 'ignore');
    assert.equal(call.unrefCalled, true);
  }

  return 4;
}

let total = 0;
total += runSuiteForRepo('CN', cnRoot);
total += runSuiteForRepo('EN', enRoot);
console.log(`OK: ${total} external editor launch checks passed (Issue #106 / PR #107 + detached spawn + Win32 .exe guard)`);
