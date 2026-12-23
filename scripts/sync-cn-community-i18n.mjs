#!/usr/bin/env node
/**
 * 同步 antigravity-cn-community/Antigravity-Chinese-Localization 的增量汉化词库
 *
 * 设计原则（最小改动 · 只补缺不覆盖）：
 *   1. 下载上游 `src/dictionary.js`（MIT License）。
 *   2. 与船板现有词库 `src/i18n/base-zh-CN.json` + `src/i18n/insiders-237-delta.json`
 *      按大小写不敏感比对，仅保留船板尚未覆盖的词条。
 *   3. 写入 `src/i18n/cn-community-delta.json`；构建时作为最低优先级兜底合并，
 *      船板既有译文始终优先，避免破坏现有术语风格。
 *
 * Usage:
 *   node scripts/sync-cn-community-i18n.mjs          # 拉取上游并写入增量词库
 *   node scripts/sync-cn-community-i18n.mjs --check  # 校验增量词库是否为最新（不写入）
 *
 * Env:
 *   CN_LOCALIZATION_DICT_URL  可选，覆盖上游 dictionary.js 地址（也支持本地文件路径，便于离线测试）
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const BASE_PATH = path.join(REPO_ROOT, "src", "i18n", "base-zh-CN.json");
const DELTA_PATH = path.join(REPO_ROOT, "src", "i18n", "insiders-237-delta.json");
const OUT_PATH = path.join(REPO_ROOT, "src", "i18n", "cn-community-delta.json");
const DEFAULT_URL =
  "https://raw.githubusercontent.com/antigravity-cn-community/Antigravity-Chinese-Localization/master/src/dictionary.js";
const SOURCE_URL = process.env.CN_LOCALIZATION_DICT_URL || DEFAULT_URL;
const CHECK_ONLY = process.argv.includes("--check");

function readJsonSafe(filePath, fallback = {}) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

function cleanDict(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw)) {
    if (typeof k !== "string" || !k || k.startsWith("_")) continue;
    if (typeof v !== "string" || !v) continue;
    out[k] = v;
  }
  return out;
}

async function loadUpstreamSource() {
  const isLocal = /^[a-zA-Z]:[\\/]/.test(SOURCE_URL) || SOURCE_URL.startsWith("/") || SOURCE_URL.startsWith("file://");
  if (isLocal) {
    const filePath = SOURCE_URL.startsWith("file://") ? fileURLToPath(SOURCE_URL) : SOURCE_URL;
    return fs.readFileSync(filePath, "utf8");
  }

  // 优先用 Node 原生 fetch（GitHub Actions / 直连网络）
  try {
    const res = await fetch(SOURCE_URL, {
      headers: { "User-Agent": "chuanban-cn-i18n-sync/1.0" },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    if (text.length > 100000) return text;
    throw new Error("unexpectedly small response");
  } catch (fetchErr) {
    // 兜底走系统 curl（自动继承 HTTP(S)_PROXY，兼容本机代理环境）
    const curl = process.platform === "win32" ? "curl.exe" : "curl";
    const result = spawnSync(curl, ["-fsSL", "--max-time", "60", "-A", "chuanban-cn-i18n-sync/1.0", SOURCE_URL], {
      encoding: "utf8",
      timeout: 70000,
      maxBuffer: 16 * 1024 * 1024,
    });
    if (result.status === 0 && typeof result.stdout === "string" && result.stdout.length > 100000) {
      return result.stdout;
    }
    const detail = (result.stderr || result.error?.message || "").trim().slice(0, 160);
    throw new Error(`无法拉取上游词典：fetch=${fetchErr.message}; curl=${detail}`);
  }
}

function parseUpstreamDictionary(code) {
  const sandbox = {
    module: { exports: {} },
    exports: {},
    console: { log() {}, warn() {}, error() {} },
  };
  sandbox.exports = sandbox.module.exports;
  vm.runInNewContext(code, sandbox, { timeout: 8000, filename: "cn-community-dictionary.js" });
  const dict = sandbox.module.exports?.dictionary;
  if (!dict || typeof dict !== "object") {
    throw new Error("上游 dictionary.js 未导出 dictionary 对象");
  }
  const cleaned = cleanDict(dict);
  if (Object.keys(cleaned).length < 1000) {
    throw new Error(`上游词典条目数异常：${Object.keys(cleaned).length}`);
  }
  return cleaned;
}

function buildDelta(cnDict) {
  const base = cleanDict(readJsonSafe(BASE_PATH, {}));
  const delta = cleanDict(readJsonSafe(DELTA_PATH, {}));
  const existing = { ...delta, ...base };
  const seenLower = new Set(Object.keys(existing).map((k) => k.toLowerCase()));

  const additions = {};
  for (const [k, v] of Object.entries(cnDict).sort(([a], [b]) => a.localeCompare(b, "en"))) {
    const lower = k.toLowerCase();
    if (seenLower.has(lower)) continue; // 船板已有译文，保持原有风格优先
    if (v === k) continue; // 纯专名/无需翻译条目
    additions[k] = v;
    seenLower.add(lower);
  }

  const output = {
    _comment:
      "自动生成：由 scripts/sync-cn-community-i18n.mjs 从 antigravity-cn-community/Antigravity-Chinese-Localization（MIT License）同步；仅收录船板现有词库尚未覆盖的词条，请勿手工编辑。",
    ...additions,
  };
  const jsonText = JSON.stringify(output, null, 2) + "\n";
  return {
    jsonText,
    stats: {
      upstream: Object.keys(cnDict).length,
      existing: Object.keys(existing).length,
      additions: Object.keys(additions).length,
      totalAfter: Object.keys(existing).length + Object.keys(additions).length,
    },
  };
}

async function main() {
  console.log(`[sync-cn-i18n] 上游：${SOURCE_URL}`);
  const source = await loadUpstreamSource();
  const cnDict = parseUpstreamDictionary(source);
  const { jsonText, stats } = buildDelta(cnDict);

  console.log(
    `[sync-cn-i18n] 上游 ${stats.upstream} 条 | 船板现有 ${stats.existing} 条 | 本次补缺 ${stats.additions} 条 -> 合计 ${stats.totalAfter} 条`
  );

  const prevText = fs.existsSync(OUT_PATH) ? fs.readFileSync(OUT_PATH, "utf8") : "";
  const changed = prevText !== jsonText;

  if (CHECK_ONLY) {
    if (changed) {
      console.error("[sync-cn-i18n] 增量词库不是最新，请运行 node scripts/sync-cn-community-i18n.mjs");
      process.exit(1);
    }
    console.log("[sync-cn-i18n] 增量词库已是最新");
    return;
  }

  if (changed) {
    fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
    fs.writeFileSync(OUT_PATH, jsonText, "utf8");
    console.log(`[sync-cn-i18n] 已写入 ${path.relative(REPO_ROOT, OUT_PATH)}`);
  } else {
    console.log("[sync-cn-i18n] 无变化");
  }
}

main().catch((err) => {
  console.error("[sync-cn-i18n] 同步失败：", err?.message || err);
  process.exit(1);
});