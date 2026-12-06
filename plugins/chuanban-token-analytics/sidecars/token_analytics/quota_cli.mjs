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

import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const CACHE_TTL_MS = 60_000;
const MIN_FORCE_INTERVAL_MS = 15_000;
const MIN_FAIL_INTERVAL_MS = 5_000;
const EXEC_TIMEOUT_MS = 12_000;

let cachedSnapshot = null;
let cachedAtMs = 0;
let lastSuccessAttemptAtMs = 0;
let lastFailAtMs = 0;
let lastFailErrorCode = "cli_error";
let lastFailError = "";
let inFlightPromise = null;
let resolvedBinaryCache = null;

function isExecutableFile(p) {
  try {
    const st = fs.statSync(p);
    if (!st.isFile()) return false;
    if (process.platform === "win32") {
      if (!/\.(exe|cmd|bat)$/i.test(p)) return false;
      // Reject `%` / `"` in .cmd/.bat paths so cmd.exe /d /s /c never expands %VAR% or breaks quoting
      if (/\.(cmd|bat)$/i.test(p) && /[%"]/.test(p)) return false;
      return true;
    }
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
      path.join(localAppData, "agy", "bin", "agy.exe"),
      path.join(localAppData, "agy", "bin", "agy.cmd"),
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
      "/usr/bin/agy",
      path.join(home, ".npm-global", "bin", "agy"),
      path.join(home, ".bun", "bin", "agy"),
      path.join(home, ".volta", "bin", "agy"),
      path.join(home, ".asdf", "shims", "agy")
    );
  }

  // Also search PATH explicitly so we prefer a verified absolute path over bare resolution
  // (Host-directory discovery via resolveWin32HostExeFast is intentionally daemon-only.)
  const pathEnv = String(process.env.PATH || process.env.Path || "");
  const sep = process.platform === "win32" ? ";" : ":";
  const names = process.platform === "win32" ? ["agy.exe", "agy.cmd", "agy.bat"] : ["agy"];
  for (const dir of pathEnv.split(sep)) {
    const d = dir.trim().replace(/^"+|"+$/g, "");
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

function tryParseJsonFromOutput(trimmed) {
  try {
    return JSON.parse(trimmed);
  } catch {}
  const lastBrace = trimmed.lastIndexOf("}");
  if (lastBrace < 0) return null;
  for (let idx = trimmed.indexOf("{"); idx >= 0 && idx < lastBrace; idx = trimmed.indexOf("{", idx + 1)) {
    try {
      return JSON.parse(trimmed.slice(idx, lastBrace + 1));
    } catch {}
  }
  return null;
}

function parseUsageJsonPayload(stdoutText) {
  const trimmed = String(stdoutText || "").trim();
  if (!trimmed) {
    throw Object.assign(new Error("Empty response from agy usage"), { code: "cli_empty" });
  }
  const parsed = tryParseJsonFromOutput(trimmed);
  if (!parsed || typeof parsed !== "object") {
    throw Object.assign(new Error("Invalid JSON output from agy usage"), { code: "cli_parse_error" });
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
      const remNum =
        typeof remRaw === "number"
          ? remRaw
          : typeof remRaw === "string" && remRaw.trim() !== ""
            ? Number(remRaw)
            : NaN;
      const remainingFraction = Number.isFinite(remNum) ? Math.max(0, Math.min(1, remNum)) : null;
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
    // With cmd /d /s /c + windowsVerbatimArguments, outer quotes are stripped leaving `"<path>" usage --json` intact even with spaces
    const execArgs = isWinBatch
      ? ["/d", "/s", "/c", `""${bin.cmd}" usage --json"`]
      : ["usage", "--json"];

    const env = { ...process.env, NO_COLOR: "1" };
    if (process.platform === "darwin" || process.platform === "linux") {
      const home = os.homedir();
      const extraPaths = [
        path.join(home, ".local", "bin"),
        "/opt/homebrew/bin",
        "/usr/local/bin",
        path.join(home, ".npm-global", "bin"),
        path.join(home, ".bun", "bin"),
      ];
      const existing = String(env.PATH || "");
      const missing = extraPaths.filter((p) => !existing.split(":").includes(p));
      if (missing.length > 0) {
        env.PATH = [...missing, existing].filter(Boolean).join(":");
      }
    }

    let timedOut = false;
    const child = execFile(
      execCmd,
      execArgs,
      {
        maxBuffer: 1024 * 1024,
        windowsHide: true,
        ...(isWinBatch ? { windowsVerbatimArguments: true } : {}),
        env,
      },
      (err, stdout, stderr) => {
        clearTimeout(killTimer);
        if (err) {
          const stderrStr = String(stderr || "").trim();
          const stdoutStr = String(stdout || "").trim();
          let stdoutIsJson = false;
          if (stdoutStr.startsWith("{") && stdoutStr.endsWith("}")) {
            try {
              const p = JSON.parse(stdoutStr);
              if (p && typeof p === "object") stdoutIsJson = true;
            } catch {}
          }
          const outputLower = (stdoutIsJson ? stderrStr : `${stderrStr} ${stdoutStr}`).toLowerCase();
          const combinedLower = `${err.message || ""} ${outputLower}`.toLowerCase();

          if (err.code === "ENOENT") {
            resolvedBinaryCache = null;
            return reject(Object.assign(new Error("agy CLI not found"), { code: "cli_not_found" }));
          }
          if (timedOut || err.killed || err.signal === "SIGTERM" || combinedLower.includes("timed out")) {
            return reject(Object.assign(new Error("agy usage timed out"), { code: "cli_timeout" }));
          }
          if (
            outputLower.includes("unknown command") ||
            outputLower.includes("unknown subcommand") ||
            outputLower.includes("unrecognized subcommand") ||
            outputLower.includes("unrecognized option") ||
            outputLower.includes("unknown flag") ||
            outputLower.includes("unexpected argument") ||
            outputLower.includes("flag provided but not defined")
          ) {
            return reject(
              Object.assign(new Error("agy CLI version does not support `agy usage --json` (requires >= 1.5.22)"), {
                code: "cli_outdated",
              })
            );
          }
          if (
            /not logged in|please (?:log ?in|sign in)|unauthenticated|not signed in|authentication required/i.test(
              outputLower
            )
          ) {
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

    const killTimer = setTimeout(() => {
      timedOut = true;
      if (process.platform === "win32" && child?.pid) {
        try {
          const killer = spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
            windowsHide: true,
            stdio: "ignore",
          });
          killer.unref();
        } catch {}
      }
      try {
        child.kill("SIGTERM");
      } catch {}
    }, EXEC_TIMEOUT_MS);
    if (typeof killTimer.unref === "function") killTimer.unref();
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
  const cooldownRemainingSec = Math.max(0, Math.ceil((MIN_FORCE_INTERVAL_MS - (now - lastSuccessAttemptAtMs)) / 1000));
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
  if (inFlightPromise) {
    return inFlightPromise;
  }

  const now = Date.now();

  // Within normal cache TTL: serve cache unless user explicitly forces refresh
  if (cachedSnapshot && !force && now - cachedAtMs < CACHE_TTL_MS) {
    return {
      ok: true,
      hasData: true,
      fromCache: true,
      source: "agy-cli-manual",
      fetchedAtMs: cachedAtMs,
      cooldownRemainingSec: Math.max(0, Math.ceil((MIN_FORCE_INTERVAL_MS - (now - lastSuccessAttemptAtMs)) / 1000)),
      quota: cachedSnapshot,
    };
  }

  // Hard minimum debounce (15s) after a successful query to protect against accidental double-clicks
  if (cachedSnapshot && lastSuccessAttemptAtMs > 0 && now - lastSuccessAttemptAtMs < MIN_FORCE_INTERVAL_MS) {
    return {
      ok: true,
      hasData: true,
      fromCache: true,
      throttled: true,
      source: "agy-cli-manual",
      fetchedAtMs: cachedAtMs,
      cooldownRemainingSec: Math.max(1, Math.ceil((MIN_FORCE_INTERVAL_MS - (now - lastSuccessAttemptAtMs)) / 1000)),
      quota: cachedSnapshot,
    };
  }

  // Short debounce (5s) after a failed attempt without masking the error behind ok:true
  if (lastFailAtMs > 0 && now - lastFailAtMs < MIN_FAIL_INTERVAL_MS) {
    return {
      ok: false,
      hasData: Boolean(cachedSnapshot),
      throttled: true,
      errorCode: lastFailErrorCode,
      error: lastFailError || "Failed to query official quota via agy CLI",
      source: "agy-cli-manual",
      fetchedAtMs: cachedAtMs,
      cooldownRemainingSec: Math.max(1, Math.ceil((MIN_FAIL_INTERVAL_MS - (now - lastFailAtMs)) / 1000)),
      quota: cachedSnapshot,
    };
  }

  inFlightPromise = (async () => {
    try {
      const data = await runAgyUsageSubprocess();
      const finishedAt = Date.now();
      cachedSnapshot = data;
      cachedAtMs = finishedAt;
      lastSuccessAttemptAtMs = finishedAt;
      lastFailAtMs = 0;
      lastFailError = "";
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
      lastFailAtMs = Date.now();
      lastFailErrorCode = err?.code || "cli_error";
      lastFailError = err?.message || "Failed to query official quota via agy CLI";
      return {
        ok: false,
        hasData: Boolean(cachedSnapshot),
        errorCode: lastFailErrorCode,
        error: lastFailError,
        source: "agy-cli-manual",
        fetchedAtMs: cachedAtMs,
        cooldownRemainingSec: Math.ceil(MIN_FAIL_INTERVAL_MS / 1000),
        quota: cachedSnapshot,
      };
    } finally {
      inFlightPromise = null;
    }
  })();

  return inFlightPromise;
}
