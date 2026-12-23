#!/usr/bin/env node
/**
 * 校验 cn-community 增量词库与构建产物的一致性（零网络依赖，可在 CI 运行）
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(REPO_ROOT, rel), "utf8"));

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

const base = readJson("src/i18n/base-zh-CN.json");
const insiders = readJson("src/i18n/insiders-237-delta.json");
const overlay = readJson("src/i18n/cn-community-delta.json");
const core = readJson("core/i18n.json");
const manifest = readJson("core/manifest.json");

const overlayClean = Object.fromEntries(Object.entries(overlay).filter(([k, v]) => !k.startsWith("_") && typeof v === "string"));
const overlayCount = Object.keys(overlayClean).length;
assert(overlayCount >= 1000, `增量词库条目数异常：${overlayCount}`);

const existingLower = new Map();
for (const k of [...Object.keys(insiders).filter((k) => !k.startsWith("_")), ...Object.keys(base)]) {
  existingLower.set(k.toLowerCase(), k);
}

const overlayLower = new Map();
for (const [k, v] of Object.entries(overlayClean)) {
  const lk = k.toLowerCase();
  assert(!existingLower.has(lk), `增量词库不应覆盖既有词条：${JSON.stringify(k)} 与 ${JSON.stringify(existingLower.get(lk))} 冲突`);
  assert(!overlayLower.has(lk), `增量词库存在大小写冲突：${JSON.stringify(overlayLower.get(lk))} vs ${JSON.stringify(k)}`);
  assert(typeof v === "string" && v.length > 0, `增量词库译文为空：${JSON.stringify(k)}`);
  overlayLower.set(lk, k);
}

for (const [k, v] of Object.entries(base)) {
  assert(core[k] === v, `core/i18n.json 未保留船板优先译文：${JSON.stringify(k)}`);
}
for (const [k, v] of Object.entries(overlayClean)) {
  assert(core[k] === v, `core/i18n.json 缺少增量词条：${JSON.stringify(k)}`);
}

const coreKeys = Object.keys(core);
const coreLower = new Map();
for (const k of coreKeys) {
  const lk = k.toLowerCase();
  assert(!coreLower.has(lk), `core/i18n.json 存在大小写冲突：${JSON.stringify(coreLower.get(lk))} vs ${JSON.stringify(k)}`);
  coreLower.set(lk, k);
}

const coreBuf = fs.readFileSync(path.join(REPO_ROOT, "core/i18n.json"));
const actualSha = crypto.createHash("sha256").update(coreBuf).digest("hex");
assert(manifest.files?.["i18n.json"]?.sha256 === actualSha, "core/manifest.json 中 i18n.json SHA-256 不一致");
assert(manifest.files?.["i18n.json"]?.bytes === coreBuf.length, "core/manifest.json 中 i18n.json 字节数不一致");

console.log(
  `✓ cn-community 增量词库校验通过：base=${Object.keys(base).length} + delta=${Object.keys(insiders).filter((k) => !k.startsWith("_")).length} + cn=${overlayCount} -> core=${coreKeys.length} 条`
);