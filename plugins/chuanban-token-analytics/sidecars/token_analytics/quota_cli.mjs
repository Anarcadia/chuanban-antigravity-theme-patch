/**
 * Official Antigravity CLI (`agy usage --json`) on-demand quota reader.
 *
 * Compliance & Safety Guarantees:
 * - Zero background polling: NEVER spawns on startup or on a timer.
 * - Only invokes the official first-party `agy` binary (`agy usage --json`) when
 *   explicitly requested by the user clicking Query / Refresh in the UI.
 * - Zero CDP, zero React Fiber inspection, zero OAuth/Keychain access, zero shell
 *   interpolation (`execFile` with fixed argv only).
 * - Built-in cooldown cache (`CACHE_TTL_MS = 60s`, hard minimum debounce `15s`)
 *   and in-flight deduplication to avoid redundant requests.
 */

import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const CACHE_TTL_MS = 60_000;
const MIN_FORCE_INTERVAL_MS = 15_000;
const EXEC_TIMEOUT_MS = 12_000;

let cachedSnapshot = null;
let cachedAtMs = 0;
let lastAttemptAtMs = 0;
let inFlightPromise = null;
let resolvedBinaryCache = null;

function isExecutableFile(p) {
  try {
    const st = fs.statSync(p);
    if (!st.isFile()) return false;
    if (process.platform === "win32") return true;
    fs.accessSync(p, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function resolveAgyBinary() {
  if (resolvedBinaryCache && (resolvedBinaryCache.bare || isExecutableFile(resolvedBinaryCache.cmd))) {
    return resolvedBinaryCache;
  }
  const home = os.homedir();
  const candidates = [];

  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA || path.join(home, "AppData", "Local");
    const appData = process.env.APPDATA || path.join(home, "AppData", "Roaming");
    candidates.push(
      path.join(localAppData, "Programs", "Antigravity", "bin", "agy.exe"),
      path.join(localAppData, "Programs", "Antigravity", "resources", "bin", "agy.exe"),
      path.join(home, ".local", "bin", "agy.exe"),
      path.join(appData, "npm", "agy.cmd")
    );
  } else {
    candidates.push(
      path.join(home, ".local", "bin", "agy"),
      "/opt/homebrew/bin/agy",
      "/usr/local/bin/agy",
      "/usr/bin/agy"
    );
  }

  // Also search PATH explicitly so we prefer a verified absolute path over bare resolution
  const pathEnv = String(process.env.PATH || "");
  const sep = process.platform === "win32" ? ";" : ":";
  const names = process.platform === "win32" ? ["agy.exe", "agy.cmd", "agy"] : ["agy"];
  for (const dir of pathEnv.split(sep)) {
    const d = dir.trim();
    if (!d) continue;
    for (const n of names) {
      candidates.push(path.join(d, n));
    }
  }

  for (const cand of candidates) {
    if (isExecutableFile(cand)) {
      resolvedBinaryCache = { cmd: cand, bare: false };
      return resolvedBinaryCache;
    }
  }

  // Final fallback: let OS PATH lookup attempt bare `agy`
  resolvedBinaryCache = { cmd: process.platform === "win32" ? "agy.exe" : "agy", bare: true };
  return resolvedBinaryCache;
}

function classifyPoolKey(groupName = "", description = "", buckets = []) {
  const bucketIds = Array.isArray(buckets) ? buckets.map((b) => String(b?.id || "")).join(" ") : "";
  const combined = `${groupName} ${description} ${bucketIds}`.toLowerCase();
  if (combined.includes("claude") || combined.includes("3p-") || combined.includes("gpt")) return "Claude";
  if (combined.includes("argon") && !combined.includes("gemini")) return "Argon";
  if (combined.includes("gemini") || combined.includes("orchestrator")) return "Gemini";
  return String(groupName || "Other").trim() || "Other";
}

function parseResetEpochSec(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const ms = Date.parse(s);
  if (!Number.isFinite(ms)) return null;
  const sec = Math.floor(ms / 1000);
  // Antigravity returns 1970-01-01T00:00:00Z when a full bucket has not started its timer yet
  if (sec <= 86400) return null;
  return sec;
}

function normalizeWindow(rawWindow, rawId, rawName) {
  const s = `${rawWindow || ""} ${rawId || ""} ${rawName || ""}`.toLowerCase();
  if (s.includes("5h") || s.includes("five hour") || s.includes("5-hour") || s.includes("5 hour")) return "5h";
  if (s.includes("week")) return "weekly";
  return String(rawWindow || "other").trim().toLowerCase() || "other";
}

function parseUsageJsonPayload(stdoutText) {
  const trimmed = String(stdoutText || "").trim();
  if (!trimmed) {
    throw Object.assign(new Error("Empty response from agy usage"), { code: "cli_empty" });
  }
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    // Some CLI versions may emit leading info lines before the JSON object
    const firstBrace = trimmed.indexOf("{");
    const lastBrace = trimmed.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      parsed = JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    } else {
      throw Object.assign(new Error("Invalid JSON output from agy usage"), { code: "cli_parse_error" });
    }
  }

  if (parsed?.status && String(parsed.status).toUpperCase() !== "SUCCESS") {
    const msg = parsed?.error || parsed?.response || `agy usage returned status ${parsed.status}`;
    throw Object.assign(new Error(String(msg)), { code: "cli_status_error" });
  }

  const data = parsed?.command?.data || parsed?.data || parsed;
  const rawGroups = Array.isArray(data?.groups) ? data.groups : [];
  const groups = rawGroups.map((g) => {
    const rawBuckets = Array.isArray(g?.buckets) ? g.buckets : [];
    const poolKey = classifyPoolKey(g?.name || g?.displayName, g?.description, rawBuckets);
    const buckets = rawBuckets.map((b) => {
      const remRaw =
        b?.remaining_fraction !== undefined
          ? b.remaining_fraction
          : b?.remainingFraction !== undefined
            ? b.remainingFraction
            : null;
      const remainingFraction =
        typeof remRaw === "number" && Number.isFinite(remRaw) ? Math.max(0, Math.min(1, remRaw)) : null;
      const win = normalizeWindow(b?.window, b?.id || b?.bucketId, b?.name || b?.displayName);
      return {
        id: String(b?.id || b?.bucketId || ""),
        name: String(b?.name || b?.displayName || ""),
        description: String(b?.description || ""),
        window: win,
        windowSec: win === "5h" ? 5 * 3600 : win === "weekly" ? 7 * 86400 : 0,
        remainingFraction,
        resetSec: parseResetEpochSec(b?.reset_time || b?.resetTime),
      };
    });
    return {
      name: String(g?.name || g?.displayName || poolKey),
      poolKey,
      description: String(g?.description || ""),
      buckets,
    };
  });

  const rawBanked = data?.banked_resets || data?.bankedResets || [];
  const bankedResets = Array.isArray(rawBanked)
    ? rawBanked.map((r) => ({
        resetId: String(r?.reset_id || r?.resetId || ""),
        remainingCount: Number(r?.remaining_count ?? r?.remainingCount ?? 1) || 0,
        expiresSec: parseResetEpochSec(r?.expires_at || r?.expiresAt || r?.expiration_time || r?.expirationTime),
      }))
    : [];

  return {
    description: String(data?.description || ""),
    groups,
    bankedResets,
  };
}

function runAgyUsageSubprocess() {
  const bin = resolveAgyBinary();
  return new Promise((resolve, reject) => {
    const isWinBatch = process.platform === "win32" && /\.(cmd|bat)$/i.test(bin.cmd);
    const execCmd = isWinBatch ? process.env.ComSpec || "cmd.exe" : bin.cmd;
    const execArgs = isWinBatch ? ["/d", "/s", "/c", bin.cmd, "usage", "--json"] : ["usage", "--json"];

    const env = { ...process.env, NO_COLOR: "1" };
    if (process.platform === "darwin" || process.platform === "linux") {
      const home = os.homedir();
      const extraPaths = [path.join(home, ".local", "bin"), "/opt/homebrew/bin", "/usr/local/bin"];
      const existing = String(env.PATH || "");
      const missing = extraPaths.filter((p) => !existing.split(":").includes(p));
      if (missing.length > 0) {
        env.PATH = [...missing, existing].filter(Boolean).join(":");
      }
    }

    execFile(
      execCmd,
      execArgs,
      {
        timeout: EXEC_TIMEOUT_MS,
        maxBuffer: 1024 * 1024,
        windowsHide: true,
        env,
      },
      (err, stdout, stderr) => {
        if (err) {
          const stderrStr = String(stderr || "").trim();
          const stdoutStr = String(stdout || "").trim();
          const combined = `${err.message || ""} ${stderrStr} ${stdoutStr}`.toLowerCase();

          if (err.code === "ENOENT") {
            resolvedBinaryCache = null;
            return reject(Object.assign(new Error("agy CLI not found"), { code: "cli_not_found" }));
          }
          if (err.killed || err.signal === "SIGTERM" || combined.includes("timed out")) {
            return reject(Object.assign(new Error("agy usage timed out"), { code: "cli_timeout" }));
          }
          if (combined.includes("unknown command") || combined.includes("unknown subcommand") || combined.includes("flag provided but not defined")) {
            return reject(Object.assign(new Error("agy CLI version does not support `agy usage --json` (requires >= 1.5.22)"), { code: "cli_outdated" }));
          }
          if (combined.includes("not logged in") || combined.includes("sign in") || combined.includes("unauthenticated") || combined.includes("login")) {
            return reject(Object.assign(new Error("agy CLI is not signed in"), { code: "cli_not_logged_in" }));
          }
          return reject(
            Object.assign(new Error(stderrStr || err.message || "agy usage failed"), { code: "cli_error" })
          );
        }
        try {
          const parsed = parseUsageJsonPayload(stdout);
          resolve({
            ...parsed,
            binaryPath: bin.cmd,
          });
        } catch (parseErr) {
          reject(parseErr);
        }
      }
    );
  });
}

/**
 * Pure read-only inspection of the in-memory manual snapshot.
 * NEVER spawns a subprocess or makes any network request.
 */
export function getCachedQuotaStatus() {
  const now = Date.now();
  if (!cachedSnapshot) {
    return {
      ok: true,
      hasData: false,
      source: "agy-cli-manual",
      fetchedAtMs: 0,
      cooldownRemainingSec: 0,
      quota: null,
    };
  }
  const ageMs = now - cachedAtMs;
  const cooldownRemainingSec = Math.max(0, Math.ceil((MIN_FORCE_INTERVAL_MS - (now - lastAttemptAtMs)) / 1000));
  return {
    ok: true,
    hasData: true,
    fromCache: true,
    stale: ageMs > CACHE_TTL_MS,
    source: "agy-cli-manual",
    fetchedAtMs: cachedAtMs,
    cooldownRemainingSec,
    quota: cachedSnapshot,
  };
}

/**
 * Manually invokes `agy usage --json` on explicit user action.
 */
export async function fetchOfficialQuota({ force = false } = {}) {
  const now = Date.now();

  // Within normal cache TTL: serve cache unless user explicitly forces refresh
  if (cachedSnapshot && !force && now - cachedAtMs < CACHE_TTL_MS) {
    return {
      ok: true,
      hasData: true,
      fromCache: true,
      source: "agy-cli-manual",
      fetchedAtMs: cachedAtMs,
      cooldownRemainingSec: Math.max(0, Math.ceil((MIN_FORCE_INTERVAL_MS - (now - lastAttemptAtMs)) / 1000)),
      quota: cachedSnapshot,
    };
  }

  // Hard minimum debounce (15s) even on force refresh to protect against accidental double-clicks
  if (cachedSnapshot && now - lastAttemptAtMs < MIN_FORCE_INTERVAL_MS) {
    return {
      ok: true,
      hasData: true,
      fromCache: true,
      throttled: true,
      source: "agy-cli-manual",
      fetchedAtMs: cachedAtMs,
      cooldownRemainingSec: Math.max(1, Math.ceil((MIN_FORCE_INTERVAL_MS - (now - lastAttemptAtMs)) / 1000)),
      quota: cachedSnapshot,
    };
  }

  if (inFlightPromise) {
    return inFlightPromise;
  }

  lastAttemptAtMs = now;
  inFlightPromise = (async () => {
    try {
      const data = await runAgyUsageSubprocess();
      cachedSnapshot = data;
      cachedAtMs = Date.now();
      return {
        ok: true,
        hasData: true,
        fromCache: false,
        source: "agy-cli-manual",
        fetchedAtMs: cachedAtMs,
        cooldownRemainingSec: Math.ceil(MIN_FORCE_INTERVAL_MS / 1000),
        quota: cachedSnapshot,
      };
    } catch (err) {
      return {
        ok: false,
        hasData: Boolean(cachedSnapshot),
        errorCode: err?.code || "cli_error",
        error: err?.message || "Failed to query official quota via agy CLI",
        source: "agy-cli-manual",
        fetchedAtMs: cachedAtMs,
        cooldownRemainingSec: 0,
        quota: cachedSnapshot,
      };
    } finally {
      inFlightPromise = null;
    }
  })();

  return inFlightPromise;
}
