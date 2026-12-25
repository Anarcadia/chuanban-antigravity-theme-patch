#!/usr/bin/env node
/**
 * Sync & Audit Chuanban `src/i18n/base-zh-CN.json` against Official Antigravity `/i18n/en.json` & `/i18n/zh-CN.json`
 *
 * Principles (established by Chuanban for v6.5+):
 *  1. Preserve 100% of existing Chuanban polished translations (never overwrite existing keys with official MT).
 *  2. Maintain 0 case-insensitive key collisions in `src/i18n/base-zh-CN.json` (required for Windows PowerShell 5.1
 *     `ConvertFrom-Json`; case-only drifts like "Queue Message" -> "Queue message" are bridged at runtime in O(1)).
 *  3. Auto-polish genuinely new static official strings whose official zh-CN violates Chuanban's 6 global terminology
 *     rules (`智能体 -> Agent`, `子智能体 -> 子 Agent`, `产物 -> Artifact` when source contains `artifact`,
 *     `工作树 -> Worktree`, `沙箱 -> 沙盒`, `旁路提问 -> 支线提问`, `您 -> 你`), making per-release syncing a 1-minute step.
 *
 * Usage:
 *   node scripts/sync-official-i18n.mjs            # Dry-run audit report
 *   node scripts/sync-official-i18n.mjs --write    # Write new polished static keys to src/i18n/base-zh-CN.json
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE_I18N_PATH = path.join(ROOT, 'src', 'i18n', 'base-zh-CN.json');
const DELTA_I18N_PATH = path.join(ROOT, 'src', 'i18n', 'insiders-237-delta.json');

function findDevToolsPort() {
  const candidates = [];
  if (process.platform === 'darwin') {
    candidates.push(
      path.join(os.homedir(), 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort'),
      path.join(os.homedir(), 'Library', 'Application Support', 'Antigravity - Insiders', 'DevToolsActivePort')
    );
  } else if (process.platform === 'win32' && process.env.APPDATA) {
    candidates.push(
      path.join(process.env.APPDATA, 'Antigravity', 'DevToolsActivePort'),
      path.join(process.env.APPDATA, 'Antigravity - Insiders', 'DevToolsActivePort')
    );
  } else {
    candidates.push(
      path.join(os.homedir(), '.config', 'Antigravity', 'DevToolsActivePort'),
      path.join(os.homedir(), '.config', 'Antigravity - Insiders', 'DevToolsActivePort')
    );
  }
  for (const p of candidates) {
    try {
      const firstLine = fs.readFileSync(p, 'utf8').trim().split(/\r?\n/)[0];
      const port = Number(firstLine);
      if (Number.isInteger(port) && port > 0) return port;
    } catch {}
  }
  return null;
}

function httpGetJson(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`HTTP ${res.statusCode} for ${url}`));
        }
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          try {
            resolve(JSON.parse(raw));
          } catch (err) {
            reject(err);
          }
        });
      })
      .on('error', reject);
  });
}

async function fetchLiveOfficialCatalogs() {
  const cdpPort = findDevToolsPort();
  if (!cdpPort) {
    throw new Error('Could not find running Antigravity DevToolsActivePort. Please launch Antigravity first.');
  }
  const targets = await httpGetJson(`http://127.0.0.1:${cdpPort}/json/list`);
  const hostPage = targets.find(
    (t) => t.type === 'page' && typeof t.url === 'string' && /^http:\/\/127\.0\.0\.1:\d+\//.test(t.url)
  );
  if (!hostPage) {
    throw new Error('No active Antigravity host page found on loopback HTTP origin.');
  }
  const origin = new URL(hostPage.url).origin;
  const [en, zhCN] = await Promise.all([
    httpGetJson(`${origin}/i18n/en.json`),
    httpGetJson(`${origin}/i18n/zh-CN.json`)
  ]);
  return { origin, en, zhCN };
}

export function applyChuanbanCoreTermRules(zhText, enSource = '') {
  let out = String(zhText || '');
  if (!out) return out;
  out = out
    .replace(/子智能体/g, '子 Agent')
    .replace(/智能体/g, 'Agent')
    .replace(/工作树/g, 'Worktree')
    .replace(/旁路提问|旁路问题/g, '支线提问')
    .replace(/交付工件/g, 'Artifact')
    .replace(/沙箱/g, '沙盒')
    .replace(/您的/g, '你的')
    .replace(/您/g, '你');
  if (/artifact/i.test(enSource)) {
    out = out.replace(/产物/g, 'Artifact');
  }
  // Normalize single space around newly substituted ASCII terms adjacent to CJK characters
  out = out
    .replace(/([\u4e00-\u9fff])(Agent|Artifact|Worktree)\b/g, '$1 $2')
    .replace(/\b(Agent|Artifact|Worktree)([\u4e00-\u9fff])/g, '$1 $2');
  return out;
}

async function main() {
  const writeMode = process.argv.includes('--write');
  const baseDict = JSON.parse(fs.readFileSync(BASE_I18N_PATH, 'utf8'));
  const deltaRaw = fs.existsSync(DELTA_I18N_PATH) ? JSON.parse(fs.readFileSync(DELTA_I18N_PATH, 'utf8')) : {};
  const mergedExisting = Object.assign({}, deltaRaw, baseDict);

  const lowerExisting = new Map();
  for (const [k, v] of Object.entries(mergedExisting)) {
    if (k === '_comment' || typeof v !== 'string') continue;
    lowerExisting.set(k.toLowerCase(), { key: k, val: v });
  }

  const { origin, en, zhCN } = await fetchLiveOfficialCatalogs();

  let exactHits = 0;
  let runtimeCaseBridgedHits = 0;
  let templateOrIcuIds = 0;
  const newPolishedAdditions = {};
  const sampleAdditions = [];

  const STIFF_RE = /智能体|沙箱|旁路提问|旁路问题|工作树|交付工件|产物/;

  for (const [id, enObj] of Object.entries(en)) {
    const enMsg = typeof enObj?.message === 'string' ? enObj.message : '';
    if (!enMsg) continue;
    const offZhMsg = typeof zhCN[id]?.message === 'string' ? zhCN[id].message : '';

    // Skip Chrome $PLACEHOLDER$ templates & ICU `{VAR, plural/select, ...}` messages (handled by runtime catalog overlay)
    if (enMsg.includes('$') || /\{\s*\w+\s*,\s*(?:plural|select|selectordinal)\b/.test(enMsg)) {
      templateOrIcuIds++;
      continue;
    }

    if (Object.prototype.hasOwnProperty.call(mergedExisting, enMsg)) {
      exactHits++;
      continue;
    }

    const low = enMsg.toLowerCase();
    if (lowerExisting.has(low)) {
      runtimeCaseBridgedHits++;
      continue;
    }

    if (offZhMsg && STIFF_RE.test(offZhMsg)) {
      const polished = applyChuanbanCoreTermRules(offZhMsg, enMsg);
      if (polished !== offZhMsg) {
        newPolishedAdditions[enMsg] = polished;
        lowerExisting.set(low, { key: enMsg, val: polished });
        if (sampleAdditions.length < 25) {
          sampleAdditions.push({ en: enMsg, officialZh: offZhMsg, polishedZh: polished });
        }
      }
    }
  }

  const addedCount = Object.keys(newPolishedAdditions).length;
  if (writeMode && addedCount > 0) {
    const nextBase = Object.assign({}, baseDict, newPolishedAdditions);
    fs.writeFileSync(BASE_I18N_PATH, `${JSON.stringify(nextBase, null, 2)}\n`, 'utf8');
  }

  console.log(
    JSON.stringify(
      {
        origin,
        writeMode,
        officialTotalIds: Object.keys(en).length,
        templateOrIcuIds,
        exactHits,
        runtimeCaseBridgedHits,
        newPolishedStaticKeysAdded: addedCount,
        sampleAdditions
      },
      null,
      2
    )
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error('[sync-official-i18n]', err.message || err);
    process.exit(1);
  });
}
