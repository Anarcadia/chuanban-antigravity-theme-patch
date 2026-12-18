/**
 * Pure read-only local SQLite + Protobuf Token Analytics engine for Antigravity Sidecar.
 *
 * - Zero external dependencies (Node >= 22.13 `node:sqlite`).
 * - Strictly read-only: never writes to conversation DBs, never reads credentials,
 *   never makes network calls.
 * - Supports Insiders (`~/.gemini/antigravity-insiders`), Stable (`~/.gemini/antigravity`),
 *   CLI (`~/.gemini/antigravity-cli`), and combined multi-container views with
 *   mtime/size incremental caching.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let DatabaseSync = null;
try {
  const mod = await import("node:sqlite");
  DatabaseSync = mod.DatabaseSync;
} catch {
  DatabaseSync = null;
}

const textDecoder = new TextDecoder("utf-8", { fatal: false });

const SLUG_LABELS = {
  "gemini-pro-orchestrator": "Orchestrator (Carbon)",
  "gemini-pro-orchestrator-neon": "Orchestrator (Neon)",
  "gemini-pro-orchestrator-g1-pro": "Orchestrator (Argon)",
  "gemini-pro-orchestrator-argon": "Orchestrator (Argon)",
  "gemini-pro-orchestrator-carbon": "Orchestrator (Carbon)",
  "gemini-flash-worker-agy": "Gemini 4 Hydrogen (Orchestrator)",
  "gemini-4-hydrogen": "Gemini 4 Hydrogen",
  "gemini-4-hydrogen-low": "Gemini 4 Hydrogen (Low)",
  "gemini-4-hydrogen-medium": "Gemini 4 Hydrogen (Medium)",
  "gemini-4-hydrogen-high": "Gemini 4 Hydrogen (High)",
  "gemini-4-hydrogen-xhigh": "Gemini 4 Hydrogen (Extra High)",
  "gemini-4-hydrogen-sonar": "Gemini 4 Hydrogen (Sonar)",
  "gemini-4-hydrogen-tiered-high": "Gemini 4 Hydrogen (High)",
  "gemini-4-hydrogen-tiered-xhigh": "Gemini 4 Hydrogen (Extra High)",
  "gemini-4-argon": "Gemini 4 Argon",
  "gemini-4-argon-b": "Gemini 4 Argon (High)",
  "gemini-4-argon-low": "Gemini 4 Argon (Low)",
  "gemini-4-argon-medium": "Gemini 4 Argon (Medium)",
  "gemini-4-argon-high": "Gemini 4 Argon (High)",
  "gemini-4-argon-trial": "Gemini 4 Argon",
  "gemini-4-carbon": "Gemini 4 Carbon",
  "gemini-4-carbon-low": "Gemini 4 Carbon (Low)",
  "gemini-4-carbon-medium": "Gemini 4 Carbon (Medium)",
  "gemini-4-carbon-high": "Gemini 4 Carbon (High)",
  "gemini-4-neon": "Gemini 4 Neon",
  "gemini-4-neon-low": "Gemini 4 Neon (Low)",
  "gemini-4-neon-medium": "Gemini 4 Neon (Medium)",
  "gemini-4-neon-high": "Gemini 4 Neon (High)",
  "gemini-4-neon-control": "Gemini 4 Neon (High)",
  "gemini-4-neon-xhigh": "Gemini 4 Neon (XHigh)",
  "gemini-4-helium": "Gemini Helium",
  "gemini-4-helium-low": "Gemini Helium (Low)",
  "gemini-4-helium-medium": "Gemini Helium (Medium)",
  "gemini-4-helium-high": "Gemini Helium (High)",
  "gemini-4-helium-xhigh": "Gemini Helium (Extra High)",
  "gemini-helium": "Gemini Helium",
  "gemini-helium-low": "Gemini Helium (Low)",
  "gemini-helium-medium": "Gemini Helium (Medium)",
  "gemini-helium-high": "Gemini Helium (High)",
  "gemini-helium-xhigh": "Gemini Helium (Extra High)",
  "gemini-helium-tiered-high": "Gemini Helium (High)",
  "gemini-helium-tiered-xhigh": "Gemini Helium (Extra High)",
  "gemini-3.8-flash": "Gemini 3.8 Flash",
  "gemini-3.8-flash-n": "Gemini 3.8 Flash",
  "gemini-3.8-flash-low": "Gemini 3.8 Flash (Low)",
  "gemini-3.8-flash-medium": "Gemini 3.8 Flash (Medium)",
  "gemini-3.8-flash-high": "Gemini 3.8 Flash (High)",
  "gemini-3.8-flash-tiered": "Gemini 3.8 Flash",
  "gemini-3.7-flash": "Gemini 3.7 Flash",
  "gemini-3.5-flash": "Gemini 3.5 Flash",
  "gemini-3.5-flash-lite": "Gemini 3.5 Flash Lite",
  "gemini-3-pro": "Gemini 3 Pro",
  "gemini-2.5-pro": "Gemini 2.5 Pro",
  "claude-sonnet-4-6": "Claude Sonnet 4.6",
  "claude-sonnet-5-5": "Claude Sonnet 5.5",
  "claude-sonnet-5-5-low": "Claude Sonnet 5.5 (Low)",
  "claude-sonnet-5-5-medium": "Claude Sonnet 5.5 (Medium)",
  "claude-sonnet-5-5-high": "Claude Sonnet 5.5 (High)",
  "claude-opus-4-6": "Claude Opus 4.6",
  "claude-opus-4-6-thinking": "Claude Opus 4.6 (Thinking)",
  "claude-opus-5-5": "Claude Opus 5.5",
  "claude-opus-5-5-low": "Claude Opus 5.5 (Low)",
  "claude-opus-5-5-medium": "Claude Opus 5.5 (Medium)",
  "claude-opus-5-5-high": "Claude Opus 5.5 (High)",
  "claude-opus-5-5-max": "Claude Opus 5.5 (Max)",
  "gpt-oss-120b-medium": "GPT-OSS 120B (Medium)",
  "gpt-oss-120b-maas": "GPT-OSS 120B",
  "gpt-oss-20b-maas": "GPT-OSS 20B",
};

const ENUM_ID_INFO = {
  342: { slug: "gpt-oss-120b-medium", label: "GPT-OSS 120B (Medium)" },
  1198: { slug: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash Lite" },
  1319: { slug: "gemini-3.8-flash", label: "Gemini 3.8 Flash (Medium)" },
  1322: { slug: "gemini-3.8-flash-tiered", label: "Gemini 3.8 Flash" },
  1401: { slug: "claude-opus-5-5-medium", label: "Claude Opus 5.5 (Medium)" },
  1402: { slug: "claude-opus-5-5-high", label: "Claude Opus 5.5 (High)" },
  1403: { slug: "claude-sonnet-5-5-low", label: "Claude Sonnet 5.5 (Low)" },
  1404: { slug: "claude-sonnet-5-5-medium", label: "Claude Sonnet 5.5 (Medium)" },
  1405: { slug: "claude-sonnet-5-5-high", label: "Claude Sonnet 5.5 (High)" },
  1417: { slug: "gemini-4-argon", label: "Gemini 4 Argon (High)" },
  1418: { slug: "gemini-4-argon", label: "Gemini 4 Argon (Medium)" },
  1419: { slug: "gemini-4-argon", label: "Gemini 4 Argon (Low)" },
  1427: { slug: "gemini-4-carbon", label: "Gemini 4 Carbon (High)" },
  1437: { slug: "gemini-4-carbon", label: "Gemini 4 Carbon (Medium)" },
  1438: { slug: "gemini-4-carbon", label: "Gemini 4 Carbon (Low)" },
  1525: { slug: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen (High)" },
  1526: { slug: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen (Medium)" },
  1528: { slug: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen (Extra High)" },
  1530: { slug: "gemini-4-hydrogen-tiered-high", label: "Gemini 4 Hydrogen (High)" },
  1531: { slug: "gemini-4-hydrogen-tiered-xhigh", label: "Gemini 4 Hydrogen (Extra High)" },
  1532: { slug: "gemini-4-neon", label: "Gemini 4 Neon (High)" },
  1533: { slug: "gemini-4-neon", label: "Gemini 4 Neon (Medium)" },
  1535: { slug: "gemini-4-neon", label: "Gemini 4 Neon (XHigh)" },
  1537: { slug: "gemini-pro-orchestrator-neon", label: "Orchestrator (Neon)" },
  1556: { slug: "gemini-4-helium", label: "Gemini Helium (High)" },
  1557: { slug: "gemini-4-helium", label: "Gemini Helium (Medium)" },
  1667: { slug: "gemini-pro-orchestrator", label: "Orchestrator (Carbon)" },
  1669: { slug: "gemini-flash-worker-agy", label: "Gemini 4 Hydrogen (Orchestrator)" },
};

const MEM_FILE_RE = /(?:^|[\\/])MEMORY\.md$|[\\/]\.gemini[\\/]antigravity(?:-insiders|-cli)?[\\/]knowledge[\\/]|[\\/]memories[\\/]/i;

// --- Minimal zero-copy Protobuf wire reader ---
function readVarint(buf, pos) {
  let lo = 0;
  let hi = 0;
  let shift = 0;
  let i = pos;
  while (i < buf.length && shift < 64) {
    const b = buf[i++];
    if (shift < 28) {
      lo |= (b & 0x7f) << shift;
    } else if (shift === 28) {
      lo |= (b & 0x0f) << 28;
      hi |= (b & 0x70) >>> 4;
    } else {
      hi |= (b & 0x7f) << (shift - 32);
    }
    if ((b & 0x80) === 0) {
      const val = hi === 0 ? lo >>> 0 : (hi >>> 0) * 4294967296 + (lo >>> 0);
      return { val, next: i };
    }
    shift += 7;
  }
  return null;
}

function parseProtoAll(buf, allowPartial = false) {
  const out = [];
  if (!buf || !buf.length) return out;
  const view = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let i = 0;
  while (i < view.length) {
    const tag = readVarint(view, i);
    if (!tag) break;
    i = tag.next;
    const f = tag.val >>> 3;
    const w = tag.val & 7;
    if (f === 0) break;
    if (w === 0) {
      const v = readVarint(view, i);
      if (!v) break;
      out.push({ f, w, v: v.val });
      i = v.next;
    } else if (w === 1) {
      if (i + 8 > view.length) break;
      out.push({ f, w, buf: view.subarray(i, i + 8) });
      i += 8;
    } else if (w === 2) {
      const len = readVarint(view, i);
      if (!len) break;
      i = len.next;
      const end = i + len.val;
      if (end > view.length) {
        if (allowPartial && i < view.length) {
          out.push({ f, w, buf: view.subarray(i), partial: true });
        }
        break;
      }
      out.push({ f, w, buf: view.subarray(i, end) });
      i = end;
    } else if (w === 5) {
      if (i + 4 > view.length) break;
      out.push({ f, w, buf: view.subarray(i, i + 4) });
      i += 4;
    } else {
      break;
    }
  }
  return out;
}

function parsePackedVarints(buf) {
  const out = [];
  if (!buf || !buf.length) return out;
  let i = 0;
  while (i < buf.length) {
    const r = readVarint(buf, i);
    if (!r) break;
    out.push(r.val);
    i = r.next;
  }
  return out;
}

const getField = (fields, n) => fields.find((x) => x.f === n);
const getAllFields = (fields, n) => fields.filter((x) => x.f === n);
const fieldToStr = (fld) => (fld?.buf ? textDecoder.decode(fld.buf) : "");

// --- Offline API Pricing (aligned with v6.1.7, supports user/config.json tokenPricing override) ---
function canonicalizeGemini4ElementName(str) {
  return String(str || "").replace(/\bGemini\s+(Carbon|Neon|Hydrogen|Argon)\b/gi, (_, elem) => `Gemini 4 ${elem}`);
}

export function parseCustomPricingRules(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
  const out = [];
  for (const [k, v] of Object.entries(raw)) {
    const keyNorm = canonicalizeGemini4ElementName(String(k || "").trim()).toLowerCase();
    if (!keyNorm || !v) continue;
    const inR = Number(Array.isArray(v) ? v[0] : v.in ?? v.input);
    const cacheR = Number(Array.isArray(v) ? v[1] : v.cache ?? v.cacheRead);
    const outR = Number(Array.isArray(v) ? v[2] : v.out ?? v.output);
    if (Number.isFinite(inR) && Number.isFinite(outR)) {
      out.push({
        keyNorm,
        rate: {
          in: Math.max(0, inR),
          cache: Number.isFinite(cacheR) ? Math.max(0, cacheR) : Math.max(0, inR * 0.1),
          out: Math.max(0, outR),
          approx: Boolean(v.approx),
          custom: true,
        },
      });
    }
  }
  return out;
}

export function resolveEffectiveUiLang(hostCfg, edition = "zh") {
  const explicit = hostCfg?.uiLang === "en" || hostCfg?.uiLang === "zh-CN" ? hostCfg.uiLang : "";
  // Appearance [ EN | 中文 ] toggle persists `modules.i18n: false` (EN) / `true` (中文) via daemon.mjs
  if (hostCfg?.i18nEnabled === false) {
    return "en";
  }
  if (explicit) {
    return explicit;
  }
  if (edition === "en") {
    return "en";
  }
  return "zh-CN";
}

export function readHostPatchConfig(customConfigPath = "") {
  const candidates = customConfigPath
    ? [customConfigPath]
    : [
        path.join(os.homedir(), ".gemini", "antigravity", "theme-patch", "user", "config.json"),
        path.join(os.homedir(), ".gemini", "antigravity-insiders", "theme-patch", "user", "config.json"),
      ];
  for (const cfgPath of candidates) {
    try {
      if (!fs.existsSync(cfgPath)) continue;
      const rawText = fs.readFileSync(cfgPath, "utf8").replace(/^\uFEFF/, "");
      const raw = JSON.parse(rawText);
      if (raw && typeof raw === "object" && !Array.isArray(raw)) {
        const uiLang = raw.uiLang === "en" || raw.uiLang === "zh-CN" ? raw.uiLang : "";
        const i18nEnabled =
          raw.modules && typeof raw.modules === "object" && typeof raw.modules.i18n === "boolean"
            ? raw.modules.i18n
            : null;
        const customRules = parseCustomPricingRules(raw.tokenPricing);
        return {
          found: true,
          path: cfgPath,
          uiLang,
          i18nEnabled,
          customRules,
          rawTokenPricing: raw.tokenPricing && typeof raw.tokenPricing === "object" ? raw.tokenPricing : null,
        };
      }
    } catch {}
  }
  return { found: false, path: "", uiLang: "", i18nEnabled: null, customRules: [], rawTokenPricing: null };
}

export function resolveModelPricing(modelName, poolName, customRules = []) {
  const s = canonicalizeGemini4ElementName(String(modelName || "").trim()).toLowerCase();
  const p = String(poolName || "").trim();
  if (Array.isArray(customRules) && customRules.length > 0) {
    for (const entry of customRules) {
      if (s === entry.keyNorm || s.includes(entry.keyNorm)) {
        return entry.rate;
      }
    }
  }
  if (s.includes("opus 5") || s.includes("opus-5")) return { in: 4.0, cache: 0.2, out: 20.0, approx: false, custom: false };
  if (s.includes("opus")) return { in: 5.0, cache: 0.5, out: 25.0, approx: false, custom: false };
  if (s.includes("sonnet 5") || s.includes("sonnet-5")) return { in: 2.0, cache: 0.1, out: 10.0, approx: false, custom: false };
  if (s.includes("sonnet")) return { in: 3.0, cache: 0.3, out: 15.0, approx: false, custom: false };
  if (s.includes("haiku 5") || s.includes("haiku-5")) return { in: 0.1, cache: 0.01, out: 0.5, approx: false, custom: false };
  if (s.includes("haiku")) return { in: 1.0, cache: 0.1, out: 5.0, approx: false, custom: false };
  if (s.includes("gpt-oss 120b") || s.includes("gpt-oss-120b")) return { in: 0.15, cache: 0.04, out: 0.6, approx: false, custom: false };
  if (s.includes("gpt-oss 20b") || s.includes("gpt-oss-20b") || s.includes("gpt-oss")) return { in: 0.075, cache: 0.02, out: 0.3, approx: false, custom: false };
  // Gemini 4 published standard rates (USD per 1M tokens, effective 2026-12-01).
  const orchestrated = s.includes("orchestrator");
  if (s.includes("hydrogen") || s.includes("helium")) return { in: 1.5, cache: 0.075, out: 7.5, approx: orchestrated, custom: false };
  if (s.includes("carbon") || s.includes("argon")) return { in: 4.0, cache: 0.2, out: 20.0, approx: orchestrated, custom: false };
  if (s.includes("neon")) return { in: 3.0, cache: 0.15, out: 15.0, approx: orchestrated, custom: false };
  if (s.includes("3.8 flash") || s.includes("3.8-flash")) return { in: 0.75, cache: 0.075, out: 3.75, approx: false, custom: false };
  if (s.includes("3.7 flash") || s.includes("3.7-flash") || s.includes("3.6 flash")) return { in: 0.75, cache: 0.075, out: 3.75, approx: true, custom: false };
  if (s.includes("flash lite") || s.includes("flash-lite")) return { in: 0.3, cache: 0.03, out: 2.5, approx: false, custom: false };
  if (s.includes("flash")) return { in: 0.3, cache: 0.03, out: 2.5, approx: false, custom: false };
  if (s.includes("2.5 pro") || s.includes("2.5-pro")) return { in: 1.25, cache: 0.125, out: 10.0, approx: false, custom: false };
  if (s.includes("3 pro") || s.includes("3.1 pro") || s.includes("3-pro") || s.includes("3.1-pro")) return { in: 2.0, cache: 0.2, out: 12.0, approx: false, custom: false };
  if (orchestrated || s.includes("gemini 4") || s.includes("gemini-4")) {
    return { in: 2.0, cache: 0.2, out: 12.0, approx: true, custom: false };
  }
  if (p === "Claude") return { in: 2.0, cache: 0.1, out: 10.0, approx: true, custom: false };
  return { in: 2.0, cache: 0.2, out: 12.0, approx: true, custom: false };
}

function estimateCallCost(call, rateOverride = null) {
  const r = rateOverride || resolveModelPricing(call.model, call.pool);
  return (call.inTok / 1e6) * r.in + (call.cacheRead / 1e6) * r.cache + (call.outTok / 1e6) * r.out;
}

function classifyPool({ label = "", slug = "", modelEnum = "", usedClaude = "", apiProvider = 0 }) {
  const combined = `${label} ${slug} ${modelEnum}`.toLowerCase();
  if (combined.includes("argon")) return "Argon";
  if (combined.includes("claude") || combined.includes("gpt")) return "Claude";
  if (combined.includes("gemini") || combined.includes("orchestrator")) return "Gemini";
  if (apiProvider === 26 || apiProvider === 31 || apiProvider === 32) return "Claude";
  if (String(usedClaude).toLowerCase() === "true") return "Claude";
  return "Gemini";
}

export function normalizeModelLabel({ label = "", slug = "", modelEnum = "", enumId = 0 }) {
  const tl = String(label || "").trim();
  if (tl) return canonicalizeGemini4ElementName(tl);
  const ts = String(slug || "").trim();
  if (ts && SLUG_LABELS[ts]) return SLUG_LABELS[ts];
  if (ts) return ts;
  if (modelEnum) return String(modelEnum).trim();
  if (enumId > 0 && ENUM_ID_INFO[enumId]) {
    const info = ENUM_ID_INFO[enumId];
    return info.label || SLUG_LABELS[info.slug] || info.slug;
  }
  return `model-${enumId || "unknown"}`;
}

function formatOrchestratorLabel(label) {
  const tl = String(label || "").trim();
  if (!tl || /orchestrator/i.test(tl)) return tl;
  let core = tl.replace(/^Gemini\s+(?:4\s+|(?=(?:Carbon|Neon|Hydrogen|Argon|Helium)\b))/i, "");
  const m = core.match(/^(.+?)\s*\(([^()]+)\)$/);
  if (m) core = `${m[1].trim()} · ${m[2].trim()}`;
  return `Orchestrator (${core})`;
}

function normalizeSlashPath(raw) {
  let s = String(raw || "").trim();
  if (!s) return "";
  if (s.startsWith("file://")) {
    s = s.slice(7);
    try { s = decodeURIComponent(s); } catch {}
  }
  s = s.replace(/\\/g, "/");
  if (/^\/[A-Za-z]:\//.test(s)) s = s.slice(1);
  if (!s.startsWith("//")) s = s.replace(/\/{2,}/g, "/");
  if (s.length > 1 && !/^[A-Za-z]:\/$/.test(s)) s = s.replace(/\/+$/, "");
  return s || "/";
}

const NORM_TMP = normalizeSlashPath(os.tmpdir()).toLowerCase();
function isTempPath(p) {
  if (!p) return false;
  const low = p.toLowerCase();
  if (NORM_TMP.length > 1 && (low === NORM_TMP || low.startsWith(`${NORM_TMP}/`))) return true;
  return /^(?:\/private)?\/tmp(?:\/|$)|^\/var\/folders(?:\/|$)|^[a-z]:\/users\/[^/]+\/appdata\/local\/temp(?:\/|$)/i.test(low);
}

function normalizeProject(workspaceUris, projectId = "") {
  let paths = [];
  if (Array.isArray(workspaceUris)) {
    paths = workspaceUris.map(normalizeSlashPath).filter(Boolean);
  } else {
    const str = String(workspaceUris || "").trim();
    if (str.startsWith("[")) {
      try {
        const arr = JSON.parse(str);
        if (Array.isArray(arr)) paths = arr.map(normalizeSlashPath).filter(Boolean);
      } catch {}
    } else if (str) {
      const p = normalizeSlashPath(str);
      if (p) paths = [p];
    }
  }
  const nonTemp = paths.find((p) => !isTempPath(p));
  const chosen = nonTemp || paths[0] || "";
  if (!chosen || (projectId === "outside-of-project" && !nonTemp)) {
    return { key: "__none__", name: "未绑定项目", path: "" };
  }
  if (isTempPath(chosen)) {
    return { key: "__tmp__", name: "临时目录 (/tmp)", path: "/tmp" };
  }
  const parts = chosen.split("/").filter(Boolean);
  const name = parts[parts.length - 1] || chosen;
  return { key: chosen.toLowerCase(), name, path: chosen };
}

function toLocalDateStr(tsSec) {
  const d = new Date(tsSec * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function inspectStepMeta(metaBuf, isToolStep, isCompactionStep = false) {
  let ts = 0;
  let isExitPlan = false;
  let hasMemoryPath = false;
  let compUsageBuf = null;
  if (!metaBuf || !metaBuf.length) return { ts, isExitPlan, hasMemoryPath, compUsageBuf };
  let toolChecked = !isToolStep;
  for (const fld of parseProtoAll(metaBuf, true)) {
    if (ts === 0 && fld.w === 2 && fld.buf.length >= 2 && fld.buf.length <= 24) {
      const sub = parseProtoAll(fld.buf);
      const sec = getField(sub, 1)?.v;
      if (sec && sec > 1700000000 && sec < 1950000000) ts = sec;
    } else if (!toolChecked && fld.f === 4 && fld.w === 2 && fld.buf.length >= 8) {
      toolChecked = true;
      let tName = "";
      let tArgs = null;
      for (const tc of parseProtoAll(fld.buf, true)) {
        if (tc.f === 2 && tc.w === 2 && !tc.partial) tName = textDecoder.decode(tc.buf);
        else if (tc.f === 3 && tc.w === 2) tArgs = tc.buf;
      }
      if (tName === "exit_plan_mode") isExitPlan = true;
      if (/^memory_/i.test(tName)) {
        hasMemoryPath = true;
      } else if (tArgs && tArgs.length > 0) {
        const sample = textDecoder.decode(tArgs.length > 2048 ? tArgs.subarray(0, 2048) : tArgs);
        if (/memory|memories|knowledge/i.test(sample) && MEM_FILE_RE.test(sample)) {
          hasMemoryPath = true;
        }
      }
    } else if (isCompactionStep && !compUsageBuf && fld.f === 9 && fld.w === 2 && !fld.partial && fld.buf.length >= 4) {
      compUsageBuf = fld.buf;
    }
    if (ts > 0 && toolChecked && (!isCompactionStep || compUsageBuf !== null)) break;
  }
  return { ts, isExitPlan, hasMemoryPath, compUsageBuf };
}

function getFileSig(filePath) {
  try {
    const st = fs.statSync(filePath);
    let walSig = "";
    try {
      const wst = fs.statSync(`${filePath}-wal`);
      walSig = `|${Math.trunc(wst.mtimeMs)}:${wst.size}`;
    } catch {}
    return { sig: `${Math.trunc(st.mtimeMs)}:${st.size}${walSig}`, mtimeSec: Math.floor(st.mtimeMs / 1000) };
  } catch {
    return null;
  }
}

function openRoDb(dbPath) {
  return new DatabaseSync(dbPath, { readOnly: true, timeout: 150 });
}

// --- Incremental Caches (Memory + Compact Disk Index) ---
const SIDECAR_TA_CACHE_REV = 3;
const SCENARIO_CODES = ["chat", "tools", "planning", "memory", "internal"];
const POOL_CODES = ["Gemini", "Claude", "Argon"];
const dbCache = new Map();        // dbPath -> { sig, parsed }
const summariesCache = new Map(); // summariesDbPath -> { sig, map }
let diskCacheLoaded = false;

function resolveDiskCachePath() {
  if (process.env.AG_TA_DISK_CACHE_PATH) return process.env.AG_TA_DISK_CACHE_PATH;
  const geminiRoot = path.join(os.homedir(), ".gemini");
  for (const sub of ["antigravity", "antigravity-insiders"]) {
    const patchDir = path.join(geminiRoot, sub, "theme-patch");
    if (fs.existsSync(patchDir)) {
      return path.join(patchDir, ".cache", "sidecar-token-analytics-index.json");
    }
  }
  return path.join(os.tmpdir(), "chuanban-sidecar-ta-index.json");
}

function loadDiskCacheOnce() {
  if (diskCacheLoaded) return;
  diskCacheLoaded = true;
  const cachePath = resolveDiskCachePath();
  try {
    if (!fs.existsSync(cachePath)) return;
    const raw = JSON.parse(fs.readFileSync(cachePath, "utf8"));
    if (!raw || raw.rev !== SIDECAR_TA_CACHE_REV || !Array.isArray(raw.models) || typeof raw.entries !== "object") return;
    const models = raw.models;
    for (const [dbPath, rec] of Object.entries(raw.entries)) {
      if (!rec || typeof rec.s !== "string" || !Array.isArray(rec.m) || !Array.isArray(rec.c)) continue;
      const m = rec.m;
      const calls = new Array(rec.c.length);
      for (let i = 0; i < rec.c.length; i++) {
        const t = rec.c[i];
        const inTok = Number(t[4]) || 0;
        const cacheRead = Number(t[5]) || 0;
        const outTok = Number(t[6]) || 0;
        const thinkTok = Number(t[7]) || 0;
        const respTok = Number(t[8]) || 0;
        const model = models[t[2]] || "model-unknown";
        const pool = POOL_CODES[t[3]] || "Gemini";
        const call = {
          reqId: String(t[0] || ""),
          ts: Number(t[1]) || 0,
          model,
          pool,
          inTok,
          cacheRead,
          outTok,
          thinkTok,
          respTok,
          total: inTok + cacheRead + outTok,
          billable: inTok + outTok,
          weighted: Math.round(inTok + cacheRead * 0.1 + outTok * 6),
          baseScenario: SCENARIO_CODES[t[9]] || "internal",
          subagentType: String(t[10] || ""),
          costUsd: 0,
        };
        call.costUsd = estimateCallCost(call);
        calls[i] = call;
      }
      dbCache.set(dbPath, {
        sig: rec.s,
        parsed: {
          dbId: String(m[0] || path.basename(dbPath, ".db")),
          mtimeSec: Number(m[1]) || 0,
          trajMeta: {
            trajectoryType: Number(m[2]) || 0,
            forkParentId: String(m[3] || ""),
            firstForeignCascadeId: String(m[4] || ""),
            sideQuestionTitle: String(m[5] || ""),
            parentId: String(m[6] || ""),
            rootId: String(m[7] || ""),
            subagentType: String(m[8] || ""),
            workspaceUri: String(m[9] || ""),
            projectId: String(m[10] || ""),
          },
          calls,
        },
      });
    }
  } catch {}
}

function saveDiskCache() {
  const cachePath = resolveDiskCachePath();
  if (!cachePath) return;
  try {
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    const models = [];
    const modelIdxMap = new Map();
    const getModelIdx = (m) => {
      let idx = modelIdxMap.get(m);
      if (idx === undefined) {
        idx = models.length;
        models.push(m);
        modelIdxMap.set(m, idx);
      }
      return idx;
    };
    const entries = {};
    for (const [dbPath, { sig, parsed }] of dbCache.entries()) {
      if (!parsed) continue;
      const tm = parsed.trajMeta || {};
      const cArr = new Array(parsed.calls.length);
      for (let i = 0; i < parsed.calls.length; i++) {
        const c = parsed.calls[i];
        const pIdx = POOL_CODES.indexOf(c.pool);
        const sIdx = SCENARIO_CODES.indexOf(c.baseScenario);
        cArr[i] = [
          c.reqId || "",
          c.ts || 0,
          getModelIdx(c.model || "model-unknown"),
          pIdx >= 0 ? pIdx : 0,
          c.inTok || 0,
          c.cacheRead || 0,
          c.outTok || 0,
          c.thinkTok || 0,
          c.respTok || 0,
          sIdx >= 0 ? sIdx : 4,
          c.subagentType || "",
        ];
      }
      entries[dbPath] = {
        s: sig,
        m: [
          parsed.dbId || "",
          parsed.mtimeSec || 0,
          tm.trajectoryType || 0,
          tm.forkParentId || "",
          tm.firstForeignCascadeId || "",
          tm.sideQuestionTitle || "",
          tm.parentId || "",
          tm.rootId || "",
          tm.subagentType || "",
          tm.workspaceUri || "",
          tm.projectId || "",
        ],
        c: cArr,
      };
    }
    const payload = JSON.stringify({ rev: SIDECAR_TA_CACHE_REV, models, entries });
    const tmpPath = `${cachePath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpPath, payload, "utf8");
    let renamed = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        fs.renameSync(tmpPath, cachePath);
        renamed = true;
        break;
      } catch {}
    }
    if (!renamed) {
      try { fs.writeFileSync(cachePath, payload, "utf8"); } catch {}
      try { fs.unlinkSync(tmpPath); } catch {}
    }
  } catch {}
}

function readSummaries(appDataDir) {
  const summariesPath = path.join(appDataDir, "conversation_summaries.db");
  const sigInfo = getFileSig(summariesPath);
  if (!sigInfo) return new Map();
  const cached = summariesCache.get(summariesPath);
  if (cached && cached.sig === sigInfo.sig) return cached.map;

  const map = new Map();
  let db = null;
  try {
    db = openRoDb(summariesPath);
    const rows = db
      .prepare(
        `SELECT conversation_id, title, workspace_uris, project_id, source,
                parent_conversation_id, agent_name, last_modified_time
         FROM conversation_summaries`
      )
      .all();
    for (const r of rows) {
      map.set(r.conversation_id, {
        title: String(r.title || "").trim(),
        workspaceUris: r.workspace_uris || "",
        projectId: String(r.project_id || "").trim(),
        source: String(r.source || "").trim(),
        parentId: String(r.parent_conversation_id || "").trim(),
        agentName: String(r.agent_name || "").trim(),
        lastModified: r.last_modified_time ? Math.floor(Date.parse(String(r.last_modified_time).replace(" ", "T")) / 1000) || 0 : 0,
      });
    }
  } catch {} finally {
    try { db?.close(); } catch {}
  }
  summariesCache.set(summariesPath, { sig: sigInfo.sig, map });
  return map;
}

function extractUserPromptSnippet(payloadBuf, maxChars = 40) {
  if (!payloadBuf) return "";
  try {
    const top = parseProtoAll(payloadBuf);
    for (const f19 of getAllFields(top, 19)) {
      if (!f19?.buf) continue;
      const sub = parseProtoAll(f19.buf);
      const txt = fieldToStr(getField(sub, 2)).replace(/\s+/g, " ").trim();
      if (txt) {
        return txt.length > maxChars ? `${txt.slice(0, maxChars - 1)}…` : txt;
      }
    }
  } catch {}
  return "";
}

function parseConversationDb(dbPath, sigInfo) {
  const dbId = path.basename(dbPath, ".db");
  let db = null;
  try {
    db = openRoDb(dbPath);
    let trajParentId = "";
    let trajRootId = "";
    let trajWorkspaceUri = "";
    let trajProjectId = "";
    let trajectoryType = 0;
    let forkParentId = "";
    let forkStepIdx = -1;

    try {
      const tmRow = db.prepare("SELECT trajectory_type FROM trajectory_meta LIMIT 1").get();
      if (tmRow && tmRow.trajectory_type != null) {
        trajectoryType = Number(tmRow.trajectory_type) || 0;
      }
    } catch {}

    try {
      const prefRows = db.prepare("SELECT idx, data FROM parent_references ORDER BY idx DESC").all();
      for (const pr of prefRows) {
        if (!pr?.data) continue;
        const pf = parseProtoAll(pr.data);
        const pCid = fieldToStr(getField(pf, 6)).trim();
        if (pCid && pCid !== dbId) {
          forkParentId = pCid;
          forkStepIdx = Number(getField(pf, 2)?.v ?? -1);
          break;
        }
      }
    } catch {}

    const isSideQuestion = trajectoryType === 22;

    try {
      const mrow = db.prepare("SELECT data FROM trajectory_metadata_blob LIMIT 1").get();
      if (mrow?.data) {
        const mf = parseProtoAll(mrow.data);
        trajParentId = fieldToStr(getField(mf, 5)).trim();
        trajRootId = fieldToStr(getField(mf, 6)).trim();
        trajWorkspaceUri = fieldToStr(getField(mf, 7)).trim();
        trajProjectId = fieldToStr(getField(mf, 18)).trim();
        if (!trajWorkspaceUri) {
          const wsField = getField(mf, 1);
          if (wsField?.buf) {
            const wsSub = parseProtoAll(wsField.buf);
            trajWorkspaceUri = fieldToStr(getField(wsSub, 1)).trim() || fieldToStr(getField(wsSub, 2)).trim();
          }
        }
      }
    } catch {}

    const gmCnt = db.prepare("SELECT COUNT(*) AS cnt FROM gen_metadata").get();
    const hasGm = Boolean(gmCnt && Number(gmCnt.cnt) > 0);
    if (!hasGm) {
      const s23Cnt = db.prepare("SELECT COUNT(*) AS cnt FROM steps WHERE step_type = 23").get();
      if (!s23Cnt || Number(s23Cnt.cnt) === 0) {
        return {
          dbId,
          mtimeSec: sigInfo.mtimeSec,
          trajMeta: {
            trajectoryType,
            forkParentId,
            firstForeignCascadeId: "",
            sideQuestionTitle: "",
            parentId: trajParentId,
            rootId: trajRootId,
            subagentType: "",
            workspaceUri: trajWorkspaceUri,
            projectId: trajProjectId,
          },
          calls: [],
        };
      }
    }

    const stepTs = new Map();
    const stepByIdx = new Map();
    const compactionSteps = new Set();
    const rawCompactions = [];
    let sideQuestionTitle = "";
    try {
      const stepRows = isSideQuestion
        ? db
            .prepare(
              "SELECT idx, step_type, metadata, CASE WHEN step_type = 14 THEN step_payload ELSE NULL END AS step_payload FROM steps ORDER BY idx ASC"
            )
            .all()
        : db.prepare("SELECT idx, step_type, metadata FROM steps").all();
      for (const sr of stepRows) {
        const isComp = sr.step_type === 23;
        const info = inspectStepMeta(sr.metadata, sr.step_type === 132, isComp);
        if (info.ts > 0) stepTs.set(sr.idx, info.ts);
        if (isComp) {
          compactionSteps.add(sr.idx);
          if (!(isSideQuestion && forkStepIdx >= 0 && sr.idx <= forkStepIdx) && info.compUsageBuf) {
            const cu = parseProtoAll(info.compUsageBuf);
            const inTok = getField(cu, 2)?.v || 0;
            const outTok = getField(cu, 3)?.v || 0;
            const cacheRead = getField(cu, 5)?.v || 0;
            if (inTok + cacheRead + outTok > 0) {
              rawCompactions.push({
                stepIdx: sr.idx,
                ts: info.ts,
                enumId: getField(cu, 1)?.v || 0,
                apiProvider: getField(cu, 6)?.v || 0,
                reqId: fieldToStr(getField(cu, 7)).trim(),
                inTok,
                outTok,
                cacheRead,
                thinkTok: getField(cu, 9)?.v || 0,
                respTok: getField(cu, 10)?.v || 0,
              });
            }
          }
        }
        stepByIdx.set(sr.idx, { stepType: sr.step_type, hasMemoryPath: info.hasMemoryPath, isExitPlan: info.isExitPlan });
        if (isSideQuestion && !sideQuestionTitle && sr.step_type === 14 && sr.idx > forkStepIdx && sr.step_payload) {
          sideQuestionTitle = extractUserPromptSnippet(sr.step_payload);
        }
      }
    } catch {}

    const sortedStepIdxs = [...stepTs.keys()].sort((a, b) => a - b);
    const lookupTs = (idx) => {
      if (stepTs.has(idx)) return stepTs.get(idx);
      let lo = 0;
      let hi = sortedStepIdxs.length - 1;
      let best = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >>> 1;
        if (sortedStepIdxs[mid] <= idx) { best = mid; lo = mid + 1; }
        else hi = mid - 1;
      }
      if (best >= 0) return stepTs.get(sortedStepIdxs[best]);
      return sortedStepIdxs.length > 0 ? stepTs.get(sortedStepIdxs[0]) : sigInfo.mtimeSec;
    };

    const gmRows = hasGm ? db.prepare("SELECT idx, data FROM gen_metadata ORDER BY idx ASC").all() : [];
    const state = { firstParentCascadeId: "", firstRootCascadeId: "", firstSubagentType: "", firstForeignCascadeId: "" };
    const localEnumMap = new Map();
    let lastMainModel = "";
    let lastMainPool = "";
    const calls = [];

    for (const row of gmRows) {
      if (!row?.data) continue;
      const top = parseProtoAll(row.data);
      const chatField = getField(top, 1);
      if (!chatField?.buf) continue;
      const chat = parseProtoAll(chatField.buf);
      const usageField = getField(chat, 4);
      if (!usageField?.buf) continue;
      const usage = parseProtoAll(usageField.buf);

      const kv = {};
      for (const entry of getAllFields(chat, 20)) {
        const pair = parseProtoAll(entry.buf);
        const k = fieldToStr(getField(pair, 1));
        if (k) kv[k] = fieldToStr(getField(pair, 2));
      }

      const cascadeId = String(kv.cascade_id || "").trim();
      const reqId = String(kv.request_id || "").trim();
      if (cascadeId && dbId && cascadeId !== dbId) {
        if (!state.firstForeignCascadeId) state.firstForeignCascadeId = cascadeId;
        continue;
      }

      const inTok = getField(usage, 2)?.v || 0;
      const outTok = getField(usage, 3)?.v || 0;
      const cacheRead = getField(usage, 5)?.v || 0;
      const thinkTok = getField(usage, 9)?.v || 0;
      const respTok = getField(usage, 10)?.v || 0;
      if (inTok === 0 && cacheRead === 0 && outTok === 0) continue;

      const stepIndicesField = getField(top, 2);
      const stepIndices = stepIndicesField?.buf ? parsePackedVarints(stepIndicesField.buf) : [];
      const refStep = stepIndices.length > 0 ? stepIndices[0] : Number(kv.last_step_index) || 0;
      const ts = lookupTs(refStep);

      let hasStep132 = false;
      let hasStep15 = false;
      let hasLinked = false;
      let hasMemory = false;
      let hasExitPlan = false;
      let hasCompaction = false;
      for (const sIdx of stepIndices) {
        const info = stepByIdx.get(sIdx);
        if (info) {
          hasLinked = true;
          if (info.stepType === 132) hasStep132 = true;
          else if (info.stepType === 15) hasStep15 = true;
          if (info.hasMemoryPath) hasMemory = true;
          if (info.isExitPlan) hasExitPlan = true;
        }
        if (compactionSteps.has(sIdx) || compactionSteps.has(sIdx - 1) || compactionSteps.has(sIdx + 1)) {
          hasCompaction = true;
        }
      }

      const slug = fieldToStr(getField(chat, 19));
      const rawLabel = fieldToStr(getField(chat, 21));
      const enumId = getField(usage, 1)?.v || getField(chat, 3)?.v || 0;
      const apiProvider = getField(usage, 6)?.v || 0;
      const baseLabel = normalizeModelLabel({ label: rawLabel, slug, modelEnum: kv.model_enum || "", enumId });
      const pool = classifyPool({ label: baseLabel, slug, modelEnum: kv.model_enum || "", usedClaude: kv.used_claude || "", apiProvider });
      if (enumId > 0 && !baseLabel.startsWith("model-") && !localEnumMap.has(enumId)) {
        localEnumMap.set(enumId, { model: baseLabel, pool });
      }

      const slugLower = String(slug || "").toLowerCase();
      const isPlanning = !slugLower.includes("worker") && (slugLower.includes("orchestrator") || /^orchestrator\b/i.test(baseLabel) || hasExitPlan);

      let baseScenario = "internal";
      if (isPlanning) baseScenario = "planning";
      else if (hasCompaction || hasMemory) baseScenario = "memory";
      else if (hasLinked) baseScenario = hasStep132 ? "tools" : hasStep15 ? "chat" : "internal";

      const subagentType = String(kv.subagent_type || "").trim();
      const parentCascadeId = String(kv.parent_cascade_id || "").trim();
      const rootCascadeId = String(kv.root_cascade_id || "").trim();
      if (!state.firstParentCascadeId && parentCascadeId) state.firstParentCascadeId = parentCascadeId;
      if (!state.firstRootCascadeId && rootCascadeId) state.firstRootCascadeId = rootCascadeId;
      if (!state.firstSubagentType && subagentType) state.firstSubagentType = subagentType;

      const isSubagent = !isSideQuestion && Boolean(trajParentId || state.firstParentCascadeId || subagentType);
      const model = isPlanning && !isSubagent ? formatOrchestratorLabel(baseLabel) : baseLabel;
      if (!subagentType && !baseLabel.startsWith("model-")) {
        lastMainModel = baseLabel;
        lastMainPool = pool;
      }

      const call = {
        reqId,
        ts,
        model,
        pool,
        inTok,
        cacheRead,
        outTok,
        thinkTok,
        respTok,
        total: inTok + cacheRead + outTok,
        billable: inTok + outTok,
        weighted: Math.round(inTok + cacheRead * 0.1 + outTok * 6),
        baseScenario,
        subagentType,
      };
      call.costUsd = estimateCallCost(call);
      calls.push(call);
    }

    if (rawCompactions.length > 0) {
      const localReqIds = new Set(calls.map((c) => c.reqId).filter(Boolean));
      for (const rc of rawCompactions) {
        if (rc.reqId && localReqIds.has(rc.reqId)) continue;
        if (rc.reqId) localReqIds.add(rc.reqId);
        const localHit = rc.enumId > 0 ? localEnumMap.get(rc.enumId) : null;
        const staticHit = rc.enumId > 0 ? ENUM_ID_INFO[rc.enumId] : null;
        const model =
          localHit?.model ||
          (staticHit ? normalizeModelLabel({ label: staticHit.label, slug: staticHit.slug, enumId: rc.enumId }) : "") ||
          lastMainModel ||
          normalizeModelLabel({ enumId: rc.enumId });
        const pool =
          localHit?.pool ||
          (lastMainPool && model === lastMainModel
            ? lastMainPool
            : classifyPool({ label: model, slug: staticHit?.slug || "", apiProvider: rc.apiProvider }));
        const ts = rc.ts > 0 ? rc.ts : lookupTs(rc.stepIdx);
        const call = {
          reqId: rc.reqId,
          ts,
          model,
          pool,
          inTok: rc.inTok,
          cacheRead: rc.cacheRead,
          outTok: rc.outTok,
          thinkTok: rc.thinkTok,
          respTok: rc.respTok,
          total: rc.inTok + rc.cacheRead + rc.outTok,
          billable: rc.inTok + rc.outTok,
          weighted: Math.round(rc.inTok + rc.cacheRead * 0.1 + rc.outTok * 6),
          baseScenario: "memory",
          subagentType: state.firstSubagentType || "",
        };
        call.costUsd = estimateCallCost(call);
        calls.push(call);
      }
      calls.sort((a, b) => (a.ts || 0) - (b.ts || 0));
    }

    return {
      dbId,
      mtimeSec: sigInfo.mtimeSec,
      trajMeta: {
        trajectoryType,
        forkParentId,
        firstForeignCascadeId: state.firstForeignCascadeId,
        sideQuestionTitle,
        parentId: trajParentId || state.firstParentCascadeId,
        rootId: trajRootId || state.firstRootCascadeId,
        subagentType: state.firstSubagentType,
        workspaceUri: trajWorkspaceUri,
        projectId: trajProjectId,
      },
      calls,
    };
  } catch {
    return null;
  } finally {
    try { db?.close(); } catch {}
  }
}

export function discoverContainers() {
  const geminiRoot = path.join(os.homedir(), ".gemini");
  const candidates = [
    { id: "insiders", label: "Insiders", dir: path.join(geminiRoot, "antigravity-insiders") },
    { id: "stable", label: "Stable", dir: path.join(geminiRoot, "antigravity") },
    { id: "cli", label: "CLI", dir: path.join(geminiRoot, "antigravity-cli") },
  ];
  const out = [];
  for (const c of candidates) {
    const convDir = path.join(c.dir, "conversations");
    let count = 0;
    try {
      count = fs.readdirSync(convDir).filter((f) => f.endsWith(".db")).length;
    } catch {}
    if (fs.existsSync(c.dir)) {
      out.push({ id: c.id, label: c.label, dir: c.dir, dbCount: count });
    }
  }
  return out;
}

function normalizeRangeSpec(rangeRaw, daysRaw) {
  const r = String(rangeRaw || "").trim().toLowerCase();
  if (r === "today" || r === "1d") return { range: "today", days: 1 };
  if (r === "7d" || r === "7") return { range: "7d", days: 7 };
  if (r === "30d" || r === "30") return { range: "30d", days: 30 };
  if (r === "90d" || r === "90") return { range: "90d", days: 90 };
  if (r === "all" || r === "0") return { range: "all", days: 0 };
  const n = Number(daysRaw);
  if (n === 1) return { range: "today", days: 1 };
  if (n === 7) return { range: "7d", days: 7 };
  if (n === 90) return { range: "90d", days: 90 };
  if (n === 0) return { range: "all", days: 0 };
  return { range: "30d", days: 30 };
}

function cmpCodeUnit(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function parseSelectedDates(...inputs) {
  const seen = new Set();
  const pushRaw = (val) => {
    if (!val) return;
    if (Array.isArray(val) || val instanceof Set) {
      for (const item of val) pushRaw(item);
      return;
    }
    for (const part of String(val).split(",")) {
      const s = part.trim();
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
      if (!m) continue;
      const y = Number(m[1]);
      const mo = Number(m[2]);
      const dd = Number(m[3]);
      if (mo < 1 || mo > 12 || dd < 1 || dd > 31) continue;
      const dt = new Date(Date.UTC(y, mo - 1, dd));
      if (dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === dd) {
        seen.add(s);
      }
    }
  };
  for (const inp of inputs) pushRaw(inp);
  return [...seen].sort(cmpCodeUnit);
}

export function computeAnalytics({
  scope = "all",
  days = 30,
  range = "",
  date = "",
  dates = null,
  pool = "",
  model = "",
  project = "",
  force = false,
  edition = "zh",
  currentConversationId = "",
  customPricing = null,
} = {}) {
  const t0 = Date.now();
  if (!DatabaseSync) {
    return {
      ok: false,
      error: "Current Node.js runtime does not support built-in node:sqlite (requires Node >= 22.13).",
      nodeVersion: process.version,
    };
  }

  loadDiskCacheOnce();
  if (force) {
    summariesCache.clear();
  }

  const hostCfg = readHostPatchConfig();
  const customRules = customPricing ? parseCustomPricingRules(customPricing) : hostCfg.customRules;
  const effectiveLang = resolveEffectiveUiLang(hostCfg, edition);

  const containers = discoverContainers();
  const activeContainers =
    scope === "all"
      ? containers
      : scope === "app"
        ? containers.filter((c) => c.id === "stable" || c.id === "insiders")
        : containers.filter((c) => c.id === scope);

  const rangeSpec = normalizeRangeSpec(range, days);
  const nowDate = new Date();
  const todayStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  const todayStartSec = Math.floor(todayStart.getTime() / 1000);
  const todayStr = toLocalDateStr(todayStartSec);
  const nowSec = Math.floor(Date.now() / 1000);

  const selectedDates = parseSelectedDates(date, dates);
  const selectedDateSet = new Set(selectedDates);
  const hasDateFilter = selectedDateSet.size > 0;
  const filterPool = String(pool || "").trim();
  const filterModel = String(model || "").trim();
  const filterProject = String(project || "").trim();

  let rangeStartSec = 0;
  let rangeStartDateStr = "";
  if (rangeSpec.range === "today") {
    rangeStartSec = todayStartSec;
    rangeStartDateStr = todayStr;
  } else if (rangeSpec.days > 0) {
    const startD = new Date(todayStart);
    startD.setDate(startD.getDate() - (rangeSpec.days - 1));
    rangeStartSec = Math.floor(startD.getTime() / 1000);
    rangeStartDateStr = toLocalDateStr(rangeStartSec);
  }
  const heatmapStartDate = new Date(todayStart);
  heatmapStartDate.setDate(heatmapStartDate.getDate() - 181 - heatmapStartDate.getDay());
  const heatmapCutoffSec = Math.floor(heatmapStartDate.getTime() / 1000);

  const pricingMemo = new Map();
  const getPricing = (modelName, poolName) => {
    const k = `${modelName}\t${poolName}`;
    let hit = pricingMemo.get(k);
    if (!hit) {
      hit = resolveModelPricing(modelName, poolName, customRules);
      pricingMemo.set(k, hit);
    }
    return hit;
  };

  const kpi = {
    totalTokens: 0,
    weightedTokens: 0,
    inputTokens: 0,
    cacheReadTokens: 0,
    outputTokens: 0,
    thinkingTokens: 0,
    billableTokens: 0,
    costUsd: 0,
    calls: 0,
    conversations: 0,
    subagentConversations: 0,
    activeDays: 0,
    windowDays: rangeSpec.days > 0 ? rangeSpec.days : 1,
    streakDays: 0,
    peakDay: null,
    projectCount: 0,
    hasApproxPricing: false,
    customPricingActive: customRules.length > 0,
    customPricingCount: customRules.length,
  };

  const dailyMap = new Map();       // YYYY-MM-DD -> full day bucket + projectTotals
  const dailyAllMap = new Map();    // for streak / all-range span
  const windowDailyMap = new Map(); // YYYY-MM-DD -> filtered window day bucket for peakDay
  const modelMap = new Map();
  const poolMap = new Map();
  const scenarioMap = new Map();
  const projectMap = new Map();
  const convMap = new Map();
  const allConvUnfilteredMap = new Map(); // so currentConversation always resolves even under narrow filter

  let scannedDbs = 0;
  let cacheHits = 0;
  let dirtyDbs = 0;
  let earliestTsInAll = Infinity;
  const seenAllDbPaths = scope === "all" ? new Set() : null;

  const rawItems = [];

  for (const cont of activeContainers) {
    const convDir = path.join(cont.dir, "conversations");
    if (!fs.existsSync(convDir)) continue;
    const summaries = readSummaries(cont.dir);
    let files = [];
    try {
      files = fs.readdirSync(convDir).filter((f) => f.endsWith(".db"));
    } catch {
      continue;
    }

    for (const f of files) {
      const dbPath = path.join(convDir, f);
      const sigInfo = getFileSig(dbPath);
      if (!sigInfo) continue;
      if (seenAllDbPaths) seenAllDbPaths.add(dbPath);

      let parsed;
      const hit = force ? null : dbCache.get(dbPath);
      if (hit && hit.sig === sigInfo.sig) {
        parsed = hit.parsed;
        cacheHits++;
      } else {
        parsed = parseConversationDb(dbPath, sigInfo);
        if (parsed) {
          dbCache.set(dbPath, { sig: sigInfo.sig, parsed });
          dirtyDbs++;
        }
      }
      scannedDbs++;
      if (!parsed) continue;

      const convId = parsed.dbId;
      const sum = summaries.get(convId) || {};
      const isSideQuestion = Number(parsed.trajMeta.trajectoryType || 0) === 22;
      const forkParentId = parsed.trajMeta.forkParentId || parsed.trajMeta.firstForeignCascadeId || "";
      const baseParentId = sum.parentId || parsed.trajMeta.parentId || "";
      const parentId = baseParentId || (isSideQuestion ? forkParentId : "");
      const isSubagent = !isSideQuestion && Boolean(baseParentId || parsed.trajMeta.subagentType);
      const proj = normalizeProject(sum.workspaceUris || parsed.trajMeta.workspaceUri, sum.projectId || parsed.trajMeta.projectId);
      rawItems.push({
        convId,
        cont,
        parsed,
        sum,
        parentId,
        rawRoot: parsed.trajMeta.rootId || "",
        isSubagent,
        isSideQuestion,
        proj,
      });
    }
  }

  let prunedDbs = 0;
  if (seenAllDbPaths) {
    for (const cachedPath of dbCache.keys()) {
      if (!seenAllDbPaths.has(cachedPath)) {
        dbCache.delete(cachedPath);
        prunedDbs++;
      }
    }
  }
  if (dirtyDbs > 0 || prunedDbs > 0 || force) {
    saveDiskCache();
  }

  const rawById = new Map();
  for (const it of rawItems) {
    if (!rawById.has(it.convId)) rawById.set(it.convId, it);
  }
  const resolveRootId = (id) => {
    const seen = new Set();
    let cur = id;
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      const m = rawById.get(cur);
      if (!m) break;
      if (m.parentId && rawById.has(m.parentId) && m.parentId !== cur) {
        cur = m.parentId;
        continue;
      }
      if (m.rawRoot && rawById.has(m.rawRoot) && m.rawRoot !== cur) {
        cur = m.rawRoot;
        continue;
      }
      return cur;
    }
    const m = rawById.get(id);
    return m?.parentId || m?.rawRoot || id;
  };

  const itemPriority = (it) => (it.isSideQuestion ? 2 : it.isSubagent ? 1 : 0);
  rawItems.sort((a, b) => itemPriority(a) - itemPriority(b) || cmpCodeUnit(a.convId, b.convId));
  const seenRequestIds = new Set();
  const kpiRootIds = new Set();
  const kpiProjectKeys = new Set();
  const projRootSets = new Map();
  const activeDaySet = new Set();

  for (const it of rawItems) {
    const { convId, cont, parsed, sum, isSubagent, isSideQuestion } = it;
    if (parsed.calls.length === 0) continue;

    const rootId = resolveRootId(convId);
    const parentId = it.parentId || ((isSubagent || isSideQuestion) && rootId !== convId ? rootId : "");
    let proj = it.proj;
    if (proj.key === "__none__" && rootId !== convId && rawById.has(rootId)) {
      proj = rawById.get(rootId).proj;
    }
    let fallbackTitle = convId.slice(0, 8);
    if (isSideQuestion) {
      const sqText = parsed.trajMeta.sideQuestionTitle || (effectiveLang === "en" ? `Side Question (${convId.slice(0, 8)})` : `支线提问 (${convId.slice(0, 8)})`);
      fallbackTitle = rootId === convId ? `[/btw] ${sqText}` : sqText;
    } else if (parsed.trajMeta.subagentType) {
      fallbackTitle = `[Subagent: ${parsed.trajMeta.subagentType}]`;
    }
    const title = sum.title || fallbackTitle;

    const matchProject = !filterProject || proj.key === filterProject || proj.name === filterProject;

    let convInRange = false;
    const convRec = {
      id: convId,
      container: cont.id,
      title,
      project: proj.name,
      projectKey: proj.key,
      parentId: rootId !== convId ? rootId : parentId,
      isSubagent,
      isSideQuestion,
      subagentType: isSideQuestion ? "/btw" : parsed.trajMeta.subagentType || sum.agentName || "",
      lastTs: 0,
      calls: 0,
      total: 0,
      weighted: 0,
      billable: 0,
      input: 0,
      cacheRead: 0,
      output: 0,
      thinking: 0,
      costUsd: 0,
      topModel: "",
      modelCounts: new Map(),
    };

    const isCurrentTrack = Boolean(currentConversationId && (convId === currentConversationId || rootId === currentConversationId));
    const currentTrackRec = isCurrentTrack
      ? {
          ...convRec,
          modelCounts: new Map(),
        }
      : null;

    for (const c of parsed.calls) {
      if (c.reqId) {
        if (seenRequestIds.has(c.reqId)) continue;
        seenRequestIds.add(c.reqId);
      }
      const ts = c.ts || parsed.mtimeSec;
      const dayKey = toLocalDateStr(ts);
      const rate = getPricing(c.model, c.pool);
      const callCost = estimateCallCost(c, rate);
      const callWeighted = c.weighted ?? Math.round(c.inTok + c.cacheRead * 0.1 + c.outTok * 6);

      if (currentTrackRec) {
        currentTrackRec.calls += 1;
        currentTrackRec.total += c.total;
        currentTrackRec.weighted += callWeighted;
        currentTrackRec.billable += c.billable;
        currentTrackRec.input += c.inTok;
        currentTrackRec.cacheRead += c.cacheRead;
        currentTrackRec.output += c.outTok;
        currentTrackRec.thinking += c.thinkTok;
        currentTrackRec.costUsd += callCost;
        if (ts > currentTrackRec.lastTs) currentTrackRec.lastTs = ts;
        currentTrackRec.modelCounts.set(c.model, (currentTrackRec.modelCounts.get(c.model) || 0) + c.total);
      }

      const matchPool = !filterPool || c.pool === filterPool;
      const matchModel = !filterModel || c.model === filterModel;
      const matchNonDate = matchPool && matchModel && matchProject;

      // 26-week heatmap accumulates regardless of short range/selectedDates, respecting pool/model/project filters
      if (matchNonDate && ts >= heatmapCutoffSec) {
        let d = dailyMap.get(dayKey);
        if (!d) {
          d = {
            date: dayKey,
            total: 0,
            weighted: 0,
            billable: 0,
            input: 0,
            cacheRead: 0,
            output: 0,
            thinking: 0,
            calls: 0,
            costUsd: 0,
            inRange: hasDateFilter
              ? selectedDateSet.has(dayKey)
              : !rangeStartDateStr || dayKey >= rangeStartDateStr,
            _projTotals: new Map(),
          };
          dailyMap.set(dayKey, d);
        }
        d.total += c.total;
        d.weighted += callWeighted;
        d.billable += c.billable;
        d.input += c.inTok;
        d.cacheRead += c.cacheRead;
        d.output += c.outTok;
        d.thinking += c.thinkTok;
        d.calls += 1;
        d.costUsd += callCost;
        if (proj.key !== "__none__") {
          d._projTotals.set(proj.name, (d._projTotals.get(proj.name) || 0) + callWeighted);
        }
      }
      if (matchNonDate) {
        dailyAllMap.set(dayKey, true);
      }

      const inDateWindow = hasDateFilter
        ? selectedDateSet.has(dayKey)
        : rangeStartSec <= 0 || ts >= rangeStartSec;
      if (!inDateWindow) continue;

      if (ts < earliestTsInAll && ts > 0) earliestTsInAll = ts;

      // Pools selector stays populated when only pool filter is active
      if (matchProject) {
        let pl = poolMap.get(c.pool);
        if (!pl) {
          pl = {
            pool: c.pool,
            total: 0,
            weighted: 0,
            billable: 0,
            input: 0,
            cacheRead: 0,
            output: 0,
            thinking: 0,
            costUsd: 0,
            calls: 0,
          };
          poolMap.set(c.pool, pl);
        }
        pl.total += c.total;
        pl.weighted += callWeighted;
        pl.billable += c.billable;
        pl.input += c.inTok;
        pl.cacheRead += c.cacheRead;
        pl.output += c.outTok;
        pl.thinking += c.thinkTok;
        pl.costUsd += callCost;
        pl.calls += 1;
      }

      // Models list stays populated across models within active pool/project
      if (matchPool && matchProject) {
        let m = modelMap.get(c.model);
        if (!m) {
          m = {
            model: c.model,
            pool: c.pool,
            total: 0,
            weighted: 0,
            billable: 0,
            input: 0,
            cacheRead: 0,
            output: 0,
            thinking: 0,
            calls: 0,
            costUsd: 0,
            pricing: rate,
          };
          modelMap.set(c.model, m);
        }
        m.total += c.total;
        m.weighted += callWeighted;
        m.billable += c.billable;
        m.input += c.inTok;
        m.cacheRead += c.cacheRead;
        m.output += c.outTok;
        m.thinking += c.thinkTok;
        m.calls += 1;
        m.costUsd += callCost;
      }

      // Projects list stays populated across projects within active pool/model
      if (matchPool && matchModel) {
        let pr = projectMap.get(proj.key);
        if (!pr) {
          pr = {
            key: proj.key,
            name: proj.name,
            path: proj.path,
            total: 0,
            weighted: 0,
            billable: 0,
            input: 0,
            cacheRead: 0,
            output: 0,
            thinking: 0,
            costUsd: 0,
            calls: 0,
            conversations: 0,
          };
          projectMap.set(proj.key, pr);
          projRootSets.set(proj.key, new Set());
        }
        pr.total += c.total;
        pr.weighted += callWeighted;
        pr.billable += c.billable;
        pr.input += c.inTok;
        pr.cacheRead += c.cacheRead;
        pr.output += c.outTok;
        pr.thinking += c.thinkTok;
        pr.costUsd += callCost;
        pr.calls += 1;
        projRootSets.get(proj.key).add(rootId);
      }

      if (!matchNonDate) continue;
      convInRange = true;
      activeDaySet.add(dayKey);
      if (rate.approx && !rate.custom) kpi.hasApproxPricing = true;

      let wd = windowDailyMap.get(dayKey);
      if (!wd) {
        wd = { date: dayKey, total: 0, weighted: 0, billable: 0, calls: 0, costUsd: 0 };
        windowDailyMap.set(dayKey, wd);
      }
      wd.total += c.total;
      wd.weighted += callWeighted;
      wd.billable += c.billable;
      wd.calls += 1;
      wd.costUsd += callCost;

      kpi.totalTokens += c.total;
      kpi.weightedTokens += callWeighted;
      kpi.inputTokens += c.inTok;
      kpi.cacheReadTokens += c.cacheRead;
      kpi.outputTokens += c.outTok;
      kpi.thinkingTokens += c.thinkTok;
      kpi.billableTokens += c.billable;
      kpi.costUsd += callCost;
      kpi.calls += 1;

      const scenKey = isSubagent ? "subagent" : (c.baseScenario || "internal");
      let sc = scenarioMap.get(scenKey);
      if (!sc) {
        sc = {
          scenario: scenKey,
          total: 0,
          weighted: 0,
          billable: 0,
          input: 0,
          cacheRead: 0,
          output: 0,
          thinking: 0,
          costUsd: 0,
          calls: 0,
        };
        scenarioMap.set(scenKey, sc);
      }
      sc.total += c.total;
      sc.weighted += callWeighted;
      sc.billable += c.billable;
      sc.input += c.inTok;
      sc.cacheRead += c.cacheRead;
      sc.output += c.outTok;
      sc.thinking += c.thinkTok;
      sc.costUsd += callCost;
      sc.calls += 1;

      convRec.calls += 1;
      convRec.total += c.total;
      convRec.weighted += callWeighted;
      convRec.billable += c.billable;
      convRec.input += c.inTok;
      convRec.cacheRead += c.cacheRead;
      convRec.output += c.outTok;
      convRec.thinking += c.thinkTok;
      convRec.costUsd += callCost;
      if (ts > convRec.lastTs) convRec.lastTs = ts;
      convRec.modelCounts.set(c.model, (convRec.modelCounts.get(c.model) || 0) + c.total);
    }

    if (currentTrackRec && currentTrackRec.calls > 0) {
      let bestM = "";
      let bestV = -1;
      for (const [mk, mv] of currentTrackRec.modelCounts.entries()) {
        if (mv > bestV) { bestV = mv; bestM = mk; }
      }
      currentTrackRec.topModel = bestM;
      delete currentTrackRec.modelCounts;
      const prevCur = allConvUnfilteredMap.get(convId);
      if (!prevCur || currentTrackRec.total > prevCur.total) {
        allConvUnfilteredMap.set(convId, currentTrackRec);
      }
    }

    if (convInRange) {
      kpiRootIds.add(rootId);
      if (proj.key !== "__none__") kpiProjectKeys.add(proj.key);
      if (isSubagent) kpi.subagentConversations += 1;

      let bestM = "";
      let bestV = -1;
      for (const [mk, mv] of convRec.modelCounts.entries()) {
        if (mv > bestV) { bestV = mv; bestM = mk; }
      }
      convRec.topModel = bestM;
      delete convRec.modelCounts;

      const existing = convMap.get(convId);
      if (!existing || convRec.total > existing.total) {
        convMap.set(convId, convRec);
      }
    }
  }

  for (const [pk, pr] of projectMap.entries()) {
    pr.conversations = projRootSets.get(pk)?.size || 0;
  }

  kpi.conversations = kpiRootIds.size;
  kpi.projectCount = kpiProjectKeys.size;
  kpi.activeDays = activeDaySet.size;
  if (hasDateFilter) {
    kpi.windowDays = selectedDateSet.size;
  } else if (rangeSpec.days > 0) {
    kpi.windowDays = rangeSpec.days;
  } else if (Number.isFinite(earliestTsInAll)) {
    kpi.windowDays = Math.max(1, Math.ceil((nowSec - earliestTsInAll) / 86400));
  } else {
    kpi.windowDays = 1;
  }

  // Compute current active streak (consecutive days ending today or yesterday)
  let streak = 0;
  const cursorD = new Date(todayStart);
  const key0 = toLocalDateStr(Math.floor(cursorD.getTime() / 1000));
  if (!dailyAllMap.has(key0)) {
    cursorD.setDate(cursorD.getDate() - 1);
  }
  while (streak < 365) {
    const dk = toLocalDateStr(Math.floor(cursorD.getTime() / 1000));
    if (!dailyAllMap.has(dk)) break;
    streak += 1;
    cursorD.setDate(cursorD.getDate() - 1);
  }
  kpi.streakDays = streak;

  // Finalize heatmap records with topProject
  const heatmapOut = [];
  for (const d of dailyMap.values()) {
    let topProj = "";
    let topProjVal = -1;
    for (const [pn, pv] of d._projTotals.entries()) {
      if (pv > topProjVal) {
        topProjVal = pv;
        topProj = pn;
      }
    }
    heatmapOut.push({
      date: d.date,
      total: d.total,
      weighted: d.weighted,
      billable: d.billable,
      input: d.input,
      cacheRead: d.cacheRead,
      output: d.output,
      thinking: d.thinking,
      calls: d.calls,
      costUsd: d.costUsd,
      topProject: topProj,
      inRange: d.inRange,
    });
  }
  heatmapOut.sort((a, b) => cmpCodeUnit(a.date, b.date));

  // Determine peakDay across the active date/range union
  let peakDay = null;
  const sortedWindowDays = [...windowDailyMap.values()].sort((a, b) => cmpCodeUnit(a.date, b.date));
  for (const wd of sortedWindowDays) {
    if (!peakDay || wd.weighted > peakDay.weighted) {
      peakDay = { ...wd };
    }
  }
  kpi.peakDay = peakDay;

  // Build parent -> children subagent links
  const childrenByParent = new Map();
  for (const rec of convMap.values()) {
    if (rec.parentId && convMap.has(rec.parentId)) {
      let arr = childrenByParent.get(rec.parentId);
      if (!arr) { arr = []; childrenByParent.set(rec.parentId, arr); }
      arr.push(rec);
    }
  }

  const rootConversations = [];
  for (const rec of convMap.values()) {
    if (rec.parentId && convMap.has(rec.parentId)) continue;
    const kids = (childrenByParent.get(rec.id) || []).sort((a, b) => b.weighted - a.weighted || b.total - a.total);
    const subTotal = kids.reduce((s, k) => s + k.total, 0);
    const subWeighted = kids.reduce((s, k) => s + k.weighted, 0);
    const subBillable = kids.reduce((s, k) => s + k.billable, 0);
    const subInput = kids.reduce((s, k) => s + k.input, 0);
    const subCache = kids.reduce((s, k) => s + k.cacheRead, 0);
    const subOutput = kids.reduce((s, k) => s + k.output, 0);
    const subThinking = kids.reduce((s, k) => s + k.thinking, 0);
    const subCalls = kids.reduce((s, k) => s + k.calls, 0);
    const subCost = kids.reduce((s, k) => s + k.costUsd, 0);
    rootConversations.push({
      ...rec,
      totalWithSubagents: rec.total + subTotal,
      weightedWithSubagents: rec.weighted + subWeighted,
      billableWithSubagents: rec.billable + subBillable,
      inputWithSubagents: rec.input + subInput,
      cacheReadWithSubagents: rec.cacheRead + subCache,
      outputWithSubagents: rec.output + subOutput,
      thinkingWithSubagents: rec.thinking + subThinking,
      callsWithSubagents: rec.calls + subCalls,
      costWithSubagents: rec.costUsd + subCost,
      subagents: kids.slice(0, 25),
    });
  }
  rootConversations.sort((a, b) => b.weightedWithSubagents - a.weightedWithSubagents || b.totalWithSubagents - a.totalWithSubagents);

  const currentConv = currentConversationId
    ? allConvUnfilteredMap.get(currentConversationId) || convMap.get(currentConversationId) || null
    : null;
  let currentConvSubagents = [];
  if (currentConv) {
    for (const rec of allConvUnfilteredMap.values()) {
      if (rec.id !== currentConv.id && rec.parentId === currentConv.id) {
        currentConvSubagents.push(rec);
      }
    }
    currentConvSubagents.sort((a, b) => b.weighted - a.weighted);
  }

  const cacheHitRate =
    kpi.inputTokens + kpi.cacheReadTokens > 0
      ? kpi.cacheReadTokens / (kpi.inputTokens + kpi.cacheReadTokens)
      : 0;

  return {
    ok: true,
    edition,
    uiLang: effectiveLang,
    scope,
    range: rangeSpec.range,
    days: rangeSpec.days,
    filters: {
      date: selectedDates.length > 0 ? selectedDates.join(",") : null,
      dates: selectedDates,
      pool: filterPool || null,
      model: filterModel || null,
      project: filterProject || null,
    },
    generatedAt: new Date().toISOString(),
    elapsedMs: Date.now() - t0,
    scannedDbs,
    cacheHits,
    containers,
    currentConversation: currentConv
      ? {
          ...currentConv,
          subagents: currentConvSubagents,
        }
      : null,
    kpi: {
      ...kpi,
      cacheHitRate,
    },
    heatmap: heatmapOut,
    models: [...modelMap.values()].sort((a, b) => b.weighted - a.weighted || b.total - a.total).slice(0, 40),
    pools: [...poolMap.values()].sort((a, b) => b.weighted - a.weighted || b.total - a.total),
    scenarios: [...scenarioMap.values()].sort((a, b) => b.weighted - a.weighted || b.total - a.total),
    projects: [...projectMap.values()].sort((a, b) => b.weighted - a.weighted || b.total - a.total).slice(0, 50),
    topConversations: rootConversations.slice(0, 80),
  };
}
