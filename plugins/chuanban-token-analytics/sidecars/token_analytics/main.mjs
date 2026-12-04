/**
 * Antigravity Official UI Plugin (Sidecar) backend for Chuanban Token Analytics.
 *
 * - In Antigravity host runtime: uses official `sidecar_sdk` (`SidecarApp`, `Response`).
 * - In local standalone test mode (`--standalone`): serves the exact same routes on 127.0.0.1.
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeAnalytics, discoverContainers, readHostPatchConfig, resolveEffectiveUiLang } from "./sqlite_reader.mjs";
import { fetchOfficialQuota, getCachedQuotaStatus } from "./quota_cli.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const STATIC_FILES = {
  "/styles.css": { file: "styles.css", type: "text/css; charset=utf-8" },
  "/app.js": { file: "app.js", type: "application/javascript; charset=utf-8" },
};

function readAsset(name) {
  return fs.readFileSync(path.join(__dirname, name), "utf8");
}

function detectEdition() {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(__dirname, "sidecar.json"), "utf8"));
    const name = String(raw?.display_name || raw?.ui_config?.display_name || "");
    return /[\u4e00-\u9fff]/.test(name) ? "zh" : "en";
  } catch {
    return "zh";
  }
}

const DEFAULT_EDITION = detectEdition();

export function handleAnalytics(query, defaultConvId = "") {
  const q = query || {};
  const scopeRaw = String(q.scope || "all").toLowerCase();
  const scope = ["app", "insiders", "stable", "cli"].includes(scopeRaw) ? scopeRaw : "all";
  const range = String(q.range || "").trim().toLowerCase();
  const daysRaw = q.days !== undefined && q.days !== "" ? Number(q.days) : 30;
  const days = Number.isFinite(daysRaw) && daysRaw >= 0 ? daysRaw : 30;
  const date = Array.isArray(q.date) ? q.date.join(",") : String(q.date || "").trim();
  const dates = Array.isArray(q.dates) ? q.dates.join(",") : String(q.dates || "").trim();
  const pool = String(q.pool || "").trim();
  const model = String(q.model || "").trim();
  const project = String(q.project || "").trim();
  const force = q.force === true || q.force === "1" || q.force === "true";
  const currentConversationId = String(q.conversationId || defaultConvId || "").trim();
  return computeAnalytics({
    scope,
    days,
    range,
    date,
    dates,
    pool,
    model,
    project,
    force,
    edition: DEFAULT_EDITION,
    currentConversationId,
  });
}

export async function handleQuota(query) {
  const q = query || {};
  const doRefresh = q.refresh === true || q.refresh === "1" || q.refresh === "true";
  const force = q.force === true || q.force === "1" || q.force === "true";
  if (doRefresh) {
    return await fetchOfficialQuota({ force });
  }
  return getCachedQuotaStatus();
}

export function handleHealth() {
  const hostCfg = readHostPatchConfig();
  return {
    ok: true,
    edition: DEFAULT_EDITION,
    uiLang: resolveEffectiveUiLang(hostCfg, DEFAULT_EDITION),
    nodeVersion: process.version,
    containers: discoverContainers(),
  };
}

const isStandalone = process.argv.includes("--standalone") || !process.env.ANTIGRAVITY_SIDECAR_WEB_PORT;
const isNoListen = process.env.AG_TA_NO_LISTEN === "1";

if (!isNoListen && !isStandalone) {
  // Auto-retire when `install` or zero-restart `upgrade` updates backend ESM files on disk;
  // Antigravity host (`restart_policy: "always"`) immediately respawns the fresh code.
  const watchedFiles = ["main.mjs", "sqlite_reader.mjs", "quota_cli.mjs"].map((f) => path.join(__dirname, f));
  const readCodeSig = () =>
    watchedFiles
      .map((p) => {
        try {
          const st = fs.statSync(p);
          return `${Math.floor(st.mtimeMs)}:${st.size}`;
        } catch {
          return "missing";
        }
      })
      .join("|");
  const bootCodeSig = readCodeSig();
  const watchTimer = setInterval(() => {
    const curSig = readCodeSig();
    if (curSig !== bootCodeSig && !curSig.includes("missing")) {
      const settled = watchedFiles.every((p) => {
        try {
          return Date.now() - fs.statSync(p).mtimeMs >= 250;
        } catch {
          return false;
        }
      });
      if (settled) process.exit(0);
    }
  }, 3000);
  if (typeof watchTimer.unref === "function") watchTimer.unref();

  const { SidecarApp, Response } = await import("sidecar_sdk");
  const app = new SidecarApp();

  app.page("/", () => readAsset("index.html"));
  app.page("/pane", () => readAsset("index.html"));
  app.page("/global", () => readAsset("index.html"));

  for (const [route, meta] of Object.entries(STATIC_FILES)) {
    app.api(route, () => new Response(readAsset(meta.file), { contentType: meta.type }), "GET");
  }

  app.api("/api/health", () => handleHealth(), "GET");
  app.api(
    "/api/analytics",
    (data) => handleAnalytics(data || {}, app.config?.conversationId || ""),
    "GET"
  );
  app.api("/api/quota", (data) => handleQuota(data || {}), "GET");

  await app.run();
} else if (!isNoListen) {
  const portArgIdx = process.argv.indexOf("--port");
  const port = portArgIdx >= 0 ? Number(process.argv[portArgIdx + 1]) || 0 : 0;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    if (
      url.pathname === "/" ||
      url.pathname === "/pane" ||
      url.pathname === "/global" ||
      url.pathname === "/index.html"
    ) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(readAsset("index.html"));
      return;
    }
    if (url.pathname === "/preload.js") {
      res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
      res.end("/* standalone noop preload */");
      return;
    }
    if (STATIC_FILES[url.pathname]) {
      const m = STATIC_FILES[url.pathname];
      res.writeHead(200, { "Content-Type": m.type });
      res.end(readAsset(m.file));
      return;
    }
    if (url.pathname === "/api/health") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(handleHealth()));
      return;
    }
    if (url.pathname === "/api/analytics") {
      const q = Object.fromEntries(url.searchParams.entries());
      const allDate = url.searchParams.getAll("date");
      if (allDate.length > 1) q.date = allDate.join(",");
      const allDates = url.searchParams.getAll("dates");
      if (allDates.length > 1) q.dates = allDates.join(",");
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(handleAnalytics(q)));
      return;
    }
    if (url.pathname === "/api/quota") {
      const hostHdr = String(req.headers.host || "").toLowerCase();
      const hostOk = !hostHdr || /^(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(hostHdr);
      const originHdr = String(req.headers.origin || "").trim();
      const originOk = !originHdr || /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/i.test(originHdr);
      if (!hostOk || !originOk) {
        res.writeHead(403, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: false, error: "Forbidden cross-origin quota request" }));
        return;
      }
      const q = Object.fromEntries(url.searchParams.entries());
      handleQuota(q)
        .then((payload) => {
          res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
          res.end(JSON.stringify(payload));
        })
        .catch((err) => {
          res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
          res.end(JSON.stringify({ ok: false, error: err?.message || "Quota query failed" }));
        });
      return;
    }
    res.writeHead(404);
    res.end("Not found");
  });

  server.listen(port, "127.0.0.1", () => {
    const addr = server.address();
    const url = `http://127.0.0.1:${addr.port}/global`;
    console.log(`[token_analytics standalone] listening on ${url}`);
    if (process.argv.includes("--open")) {
      try {
        const child =
          process.platform === "darwin"
            ? spawn("open", [url], { stdio: "ignore", detached: true })
            : process.platform === "win32"
            ? spawn("cmd.exe", ["/d", "/s", "/c", "start", "", url], { stdio: "ignore", detached: true, windowsHide: true })
            : spawn("xdg-open", [url], { stdio: "ignore", detached: true });
        if (typeof child.unref === "function") child.unref();
      } catch {}
    }
  });
}
