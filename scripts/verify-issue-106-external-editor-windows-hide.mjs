#!/usr/bin/env node
/**
 * Regression suite for Issue #106 — Windows external-editor launches must not hide GUI window:
 *  - Windows GUI editors (e.g. Code.exe with --goto) are launched with `windowsHide: false`.
 *  - Windows console shims (`.cmd` / `.bat`) keep `windowsHide: true` to avoid a console flash.
 *  - macOS app bundles still launch through `/usr/bin/open -a ... --args ...`.
 *  - The sanitized child environment still drops `ELECTRON_RUN_AS_NODE`.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..')
const daemonSrc = fs.readFileSync(path.join(repoRoot, 'core', 'daemon.mjs'), 'utf8')

const start = daemonSrc.indexOf('function launchSafeFileInDetectedEditor(')
assert.notEqual(start, -1, 'Missing launchSafeFileInDetectedEditor in core/daemon.mjs')
const end = daemonSrc.indexOf('\n}\n', start)
assert.notEqual(end, -1, 'Missing closing brace for launchSafeFileInDetectedEditor')
const fnSrc = daemonSrc.slice(start, end + 2)

function loadLauncher({ platform, editor, realPath = 'C:\\repo\\SKILL.md' }) {
  const calls = []
  const sandbox = {
    process: {
      platform,
      env: {
        PATH: '/usr/bin',
        ELECTRON_RUN_AS_NODE: '1'
      }
    },
    fs: {
      existsSync: () => true
    },
    detectInstalledExternalEditors: () => ({
      byId: new Map([[editor.id, editor]])
    }),
    resolveSafeLocalFileFromUrl: () => ({ ok: true, realPath }),
    execFile: (file, args, options, cb) => {
      calls.push({ file, args: [...args], options: { ...options, env: options?.env ? { ...options.env } : undefined } })
      if (typeof cb === 'function') cb(null)
    }
  }
  const launch = vm.runInNewContext(`(${fnSrc})`, sandbox, {
    filename: 'launchSafeFileInDetectedEditor.js'
  })
  const result = launch(JSON.stringify({ id: editor.id, fileUrl: 'file:///C:/repo/SKILL.md', line: 3 }))
  assert.equal(result.ok, true)
  assert.equal(calls.length, 1)
  return calls[0]
}

const vscodeEditor = {
  id: 'vscode',
  execPath: 'C:\\Program Files\\Microsoft VS Code\\Code.exe',
  family: 'vscode',
  isMacApp: false
}
const cmdEditor = {
  id: 'vscode',
  execPath: 'C:\\tools\\code.cmd',
  family: 'vscode',
  isMacApp: false
}
const batEditor = {
  id: 'vscode',
  execPath: 'C:\\tools\\CODE.BAT',
  family: 'vscode',
  isMacApp: false
}
const macEditor = {
  id: 'vscode',
  execPath: '/Applications/Visual Studio Code.app',
  family: 'vscode',
  isMacApp: true
}

const checks = []

// 1. Windows GUI editor: must not set SW_HIDE on the first Electron window.
{
  const call = loadLauncher({ platform: 'win32', editor: vscodeEditor })
  assert.equal(call.file, vscodeEditor.execPath)
  assert.deepEqual(call.args, ['--goto', 'C:\\repo\\SKILL.md:3:1'])
  assert.equal(call.options.windowsHide, false, 'Windows GUI editor must launch with windowsHide: false')
  assert.equal(call.options.env.ELECTRON_RUN_AS_NODE, undefined)
  checks.push('windows GUI editor keeps its window visible')
}

// 2. Windows .cmd shim: keep the console hidden.
{
  const call = loadLauncher({ platform: 'win32', editor: cmdEditor })
  assert.equal(call.options.windowsHide, true, 'Windows .cmd shim must keep windowsHide: true')
  checks.push('windows .cmd shim stays hidden')
}

// 3. Windows .bat shim with uppercase extension: keep the console hidden.
{
  const call = loadLauncher({ platform: 'win32', editor: batEditor })
  assert.equal(call.options.windowsHide, true, 'Windows .BAT shim must keep windowsHide: true')
  checks.push('windows .BAT shim stays hidden')
}

// 4. macOS app bundle keeps the /usr/bin/open path.
{
  const call = loadLauncher({ platform: 'darwin', editor: macEditor })
  assert.equal(call.file, '/usr/bin/open')
  assert.deepEqual(call.args, ['-a', macEditor.execPath, '--args', '--goto', 'C:\\repo\\SKILL.md:3:1'])
  assert.notEqual(call.options.windowsHide, true)
  checks.push('macOS app bundle uses open -a')
}

console.log(`OK: ${checks.length} external editor launch checks passed`)
for (const check of checks) console.log(`  - ${check}`)
