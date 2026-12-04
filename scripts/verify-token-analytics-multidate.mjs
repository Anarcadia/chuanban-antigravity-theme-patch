#!/usr/bin/env node
/**
 * Multi-Date Cross-Filter Verification (`scripts/verify-token-analytics-multidate.mjs`)
 *
 * Verifies:
 *   1. `parseSelectedDates`: single/multiple dates, arrays/Sets, deduplication, sorting & invalid calendar rejection
 *   2. `computeAnalytics` & `handleAnalytics`: union filtering across selected dates for all 4 KPI cards,
 *      API and quota estimates, models, pools, scenarios, projects, parent+subagent conversations, and heatmap flags
 *   3. `app.js` interactive state machine & DOM rendering:
 *      - Modifier-free direct click toggle (select / unselect) on both 26-week heatmap cells and 14-day bars
 *      - Contiguous date interval merging (`12/1–12/3、12/5` in zh-CN / `12/1–12/3, 12/5` in en)
 *      - Top active filters bar (`当前联动筛选`) + `清除` button + range switch reset
 */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const SIDECAR_DIR = path.join(REPO_ROOT, "plugins", "chuanban-token-analytics", "sidecars", "token_analytics");

function encodeVarint(n) {
  const bytes = [];
  let v = Math.floor(Number(n) || 0);
  while (v >= 0x80) {
    bytes.push((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  bytes.push(v);
  return Buffer.from(bytes);
}

function pbVarint(fieldNo, val) {
  return Buffer.concat([encodeVarint((fieldNo << 3) | 0), encodeVarint(val)]);
}

function pbBytes(fieldNo, buf) {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(String(buf), "utf8");
  return Buffer.concat([encodeVarint((fieldNo << 3) | 2), encodeVarint(b.length), b]);
}

function buildStepMeta(tsSec) {
  return pbBytes(1, pbVarint(1, tsSec));
}

function buildCompactionStepMeta({ tsSec, enumId, inTok, outTok, cacheRead, thinkTok = 0, apiProvider = 24, reqId }) {
  const usage = Buffer.concat([
    pbVarint(1, enumId),
    pbVarint(2, inTok),
    pbVarint(3, outTok),
    pbVarint(5, cacheRead),
    pbVarint(6, apiProvider),
    pbBytes(7, reqId),
    ...(thinkTok > 0 ? [pbVarint(9, thinkTok)] : []),
  ]);
  return Buffer.concat([pbBytes(1, pbVarint(1, tsSec)), pbBytes(9, usage)]);
}

function buildGenMetadataRow({
  reqId,
  cascadeId,
  stepIdx,
  slug,
  label,
  enumId = 1402,
  apiProvider = 26,
  inTok,
  cacheRead,
  outTok,
  thinkTok = 0,
  parentCascadeId = "",
  subagentType = "",
}) {
  const usage = Buffer.concat([
    pbVarint(1, enumId),
    pbVarint(2, inTok),
    pbVarint(3, outTok),
    pbVarint(5, cacheRead),
    pbVarint(6, apiProvider),
    ...(thinkTok > 0 ? [pbVarint(9, thinkTok)] : []),
  ]);
  const kvPairs = [
    ["request_id", reqId],
    ["cascade_id", cascadeId],
    ...(parentCascadeId ? [["parent_cascade_id", parentCascadeId]] : []),
    ...(subagentType ? [["subagent_type", subagentType]] : []),
  ].map(([k, v]) => pbBytes(20, Buffer.concat([pbBytes(1, k), pbBytes(2, v)])));

  const chat = Buffer.concat([
    pbBytes(4, usage),
    pbBytes(19, slug),
    pbBytes(21, label),
    ...kvPairs,
  ]);
  return Buffer.concat([pbBytes(1, chat), pbBytes(2, encodeVarint(stepIdx))]);
}

function toLocalYmd(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

function fmtMd(ymd) {
  const [, , m, d] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  return `${Number(m)}/${Number(d)}`;
}

// 1. Unit tests for `parseSelectedDates`
{
  const { parseSelectedDates } = await import(pathToFileURL(path.join(SIDECAR_DIR, "sqlite_reader.mjs")).href);
  assert.deepEqual(parseSelectedDates(), []);
  assert.deepEqual(parseSelectedDates("", null, undefined), []);
  assert.deepEqual(parseSelectedDates("2026-12-03"), ["2026-12-03"]);
  assert.deepEqual(
    parseSelectedDates("2026-12-05, 2026-12-01,2026-12-03,2026-12-01"),
    ["2026-12-01", "2026-12-03", "2026-12-05"]
  );
  assert.deepEqual(
    parseSelectedDates(["2026-12-02"], new Set(["2026-12-01", "2026-02-30", "2026-13-01", "invalid"])),
    ["2026-12-01", "2026-12-02"]
  );
  assert.deepEqual(parseSelectedDates("2024-02-29,2025-02-29"), ["2024-02-29"], "Only valid leap day should pass");
  console.log("✓ Multidate Test 1 passed: parseSelectedDates sorting, deduplication & calendar validation verified.");
}

// Standard Gemini 4 rates and the existing custom override.
{
  const { resolveModelPricing, parseCustomPricingRules } = await import(pathToFileURL(path.join(SIDECAR_DIR, "sqlite_reader.mjs")).href);
  for (const [model, input, cache, output] of [
    ["Gemini 4 Carbon (High)", 4, 0.20, 20],
    ["gemini-4-argon", 4, 0.20, 20],
    ["Gemini 4 Neon (Medium)", 3, 0.15, 15],
    ["gemini-4-hydrogen-high", 1.50, 0.075, 7.50],
  ]) {
    assert.deepEqual(resolveModelPricing(model, "Gemini"), {
      in: input, cache, out: output, approx: false, custom: false,
    });
  }
  assert.equal(resolveModelPricing("Orchestrator (Neon)", "Gemini").in, 3);
  assert.equal(resolveModelPricing("Orchestrator", "Gemini").approx, true);
  const customRules = parseCustomPricingRules({ "Gemini 4 Carbon": [9, 0.7, 30] });
  assert.deepEqual(resolveModelPricing("Gemini 4 Carbon (Medium)", "Gemini", customRules), {
    in: 9, cache: 0.7, out: 30, approx: false, custom: true,
  });
}

// 2. End-to-end SQLite union filtering + UI interaction in isolated child environment
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-ta-multidate-test-"));
try {
  const fakeHome = path.join(tmpDir, "home");
  const stableDir = path.join(fakeHome, ".gemini", "antigravity");
  const stableConvDir = path.join(stableDir, "conversations");
  const cliDir = path.join(fakeHome, ".gemini", "antigravity-cli");
  const cliConvDir = path.join(cliDir, "conversations");
  const diskCacheFile = path.join(tmpDir, "sidecar-ta-index.json");
  fs.mkdirSync(stableConvDir, { recursive: true });
  fs.mkdirSync(cliConvDir, { recursive: true });

  const now = new Date();
  const makeLocalNoon = (daysAgo) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, 12, 0, 0, 0);
    return { date: toLocalYmd(d), ts: Math.floor(d.getTime() / 1000) };
  };

  // Pick 4 active days + 1 empty day within the last 14 days (so both 26w heatmap and 14d bars contain all of them!)
  const dayA = makeLocalNoon(5); // contiguous 1
  const dayB = makeLocalNoon(4); // contiguous 2 (excluded in union test to verify filtering!)
  const dayC = makeLocalNoon(3); // contiguous 3
  const emptyDay = makeLocalNoon(2); // gap day with 0 calls
  const dayD = makeLocalNoon(1); // non-contiguous active day

  const { DatabaseSync } = await import("node:sqlite");

  // Summaries DB for Stable
  {
    const sdb = new DatabaseSync(path.join(stableDir, "conversation_summaries.db"));
    sdb.exec(`
      CREATE TABLE conversation_summaries (
        conversation_id TEXT PRIMARY KEY,
        title TEXT,
        workspace_uris TEXT,
        project_id TEXT,
        source TEXT,
        parent_conversation_id TEXT,
        agent_name TEXT,
        last_modified_time TEXT
      );
    `);
    const ins = sdb.prepare(
      "INSERT INTO conversation_summaries VALUES (?, ?, ?, ?, 'app', ?, ?, '2026-12-03 12:00:00')"
    );
    ins.run("conv-alpha-root", "Alpha Feature Task", "file:///workspace/proj-alpha", "proj-alpha", "", "");
    ins.run("conv-alpha-sub", "Alpha Subagent Worker", "file:///workspace/proj-alpha", "proj-alpha", "conv-alpha-root", "explorer");
    ins.run("conv-beta-root", "Beta Unselected Task", "file:///workspace/proj-beta", "proj-beta", "", "");
    sdb.close();
  }

  // Summaries DB for CLI
  {
    const cdb = new DatabaseSync(path.join(cliDir, "conversation_summaries.db"));
    cdb.exec(`
      CREATE TABLE conversation_summaries (
        conversation_id TEXT PRIMARY KEY,
        title TEXT,
        workspace_uris TEXT,
        project_id TEXT,
        source TEXT,
        parent_conversation_id TEXT,
        agent_name TEXT,
        last_modified_time TEXT
      );
    `);
    cdb
      .prepare("INSERT INTO conversation_summaries VALUES (?, ?, ?, ?, 'cli', '', '', '2026-12-03 12:00:00')")
      .run("conv-gamma-cli", "Gamma CLI Session", "file:///workspace/proj-gamma", "proj-gamma");
    cdb.close();
  }

  const initConvDb = (dbPath) => {
    const db = new DatabaseSync(dbPath);
    db.exec("CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);");
    db.exec("CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, metadata BLOB, step_payload BLOB);");
    return db;
  };

  // conv-alpha-root on dayA: tools step (step_type=132), Claude Opus 5.5 (High), in=10000, cache=40000, out=2000, think=500
  // weighted = 10000 + 4000 + 12000 = 26000
  {
    const db = initConvDb(path.join(stableConvDir, "conv-alpha-root.db"));
    db.prepare("INSERT INTO steps VALUES (?, ?, ?, NULL)").run(1, 132, buildStepMeta(dayA.ts));
    db.prepare("INSERT INTO gen_metadata VALUES (?, ?)").run(
      1,
      buildGenMetadataRow({
        reqId: "req-dayA-1",
        cascadeId: "conv-alpha-root",
        stepIdx: 1,
        slug: "claude-opus-5-5-high",
        label: "Claude Opus 5.5 (High)",
        enumId: 1402,
        apiProvider: 26,
        inTok: 10000,
        cacheRead: 40000,
        outTok: 2000,
        thinkTok: 500,
      })
    );
    db.close();
  }

  // conv-beta-root on dayB: chat step (step_type=15), Gemini 3.8 Flash, in=90000, cache=10000, out=8000, think=0
  // weighted = 90000 + 1000 + 48000 = 139000 (highest overall, so excluding dayB must shift peakDay!)
  {
    const db = initConvDb(path.join(stableConvDir, "conv-beta-root.db"));
    db.prepare("INSERT INTO steps VALUES (?, ?, ?, NULL)").run(1, 15, buildStepMeta(dayB.ts));
    db.prepare("INSERT INTO gen_metadata VALUES (?, ?)").run(
      1,
      buildGenMetadataRow({
        reqId: "req-dayB-1",
        cascadeId: "conv-beta-root",
        stepIdx: 1,
        slug: "gemini-3.8-flash",
        label: "Gemini 3.8 Flash",
        enumId: 1322,
        apiProvider: 24,
        inTok: 90000,
        cacheRead: 10000,
        outTok: 8000,
        thinkTok: 0,
      })
    );
    db.close();
  }

  // conv-alpha-sub on dayC: subagent of conv-alpha-root, Gemini 4 Carbon (Medium), in=20000, cache=60000, out=3000, think=1000
  // weighted = 20000 + 6000 + 18000 = 44000
  {
    const db = initConvDb(path.join(stableConvDir, "conv-alpha-sub.db"));
    db.prepare("INSERT INTO steps VALUES (?, ?, ?, NULL)").run(1, 15, buildStepMeta(dayC.ts));
    db.prepare("INSERT INTO gen_metadata VALUES (?, ?)").run(
      1,
      buildGenMetadataRow({
        reqId: "req-dayC-1",
        cascadeId: "conv-alpha-sub",
        stepIdx: 1,
        slug: "gemini-4-carbon-medium",
        label: "Gemini 4 Carbon (Medium)",
        enumId: 1437,
        apiProvider: 24,
        inTok: 20000,
        cacheRead: 60000,
        outTok: 3000,
        thinkTok: 1000,
        parentCascadeId: "conv-alpha-root",
        subagentType: "explorer",
      })
    );
    db.close();
  }

  // conv-gamma-cli on dayD: CLI compaction step (step_type=23 -> memory), GPT-OSS 120B (Medium), in=5000, cache=15000, out=1000, think=200
  // weighted = 5000 + 1500 + 6000 = 12500
  {
    const db = initConvDb(path.join(cliConvDir, "conv-gamma-cli.db"));
    db.prepare("INSERT INTO steps VALUES (?, ?, ?, NULL)").run(
      2,
      23,
      buildCompactionStepMeta({
        tsSec: dayD.ts,
        enumId: 342,
        inTok: 5000,
        outTok: 1000,
        cacheRead: 15000,
        thinkTok: 200,
        apiProvider: 31,
        reqId: "req-dayD-comp",
      })
    );
    db.close();
  }

  // Run backend + frontend verification inside isolated child process with HOME=fakeHome and AG_TA_NO_LISTEN=1
  const childScript = `
    import assert from "node:assert/strict";
    import fs from "node:fs";
    import path from "node:path";
    import vm from "node:vm";
    import { pathToFileURL } from "node:url";

    const sidecarDir = process.env.TEST_SIDECAR_DIR;
    const { dayA, dayB, dayC, emptyDay, dayD } = JSON.parse(process.env.TEST_DAYS_JSON);
    const { handleAnalytics } = await import(pathToFileURL(path.join(sidecarDir, "main.mjs")).href);

    // A. Baseline 30d (all 4 active days included)
    const all30 = handleAnalytics({ scope: "all", range: "30d" });
    assert.equal(all30.ok, true);
    assert.equal(all30.kpi.calls, 4);
    assert.equal(all30.kpi.peakDay?.date, dayB.date);

    // B. Single-date backward compatibility (\`date\` param)
    const singleA = handleAnalytics({ scope: "all", range: "30d", date: dayA.date });
    assert.equal(singleA.filters.date, dayA.date);
    assert.deepEqual(singleA.filters.dates, [dayA.date]);
    assert.equal(singleA.kpi.calls, 1);
    assert.equal(singleA.kpi.activeDays, 1);
    assert.equal(singleA.kpi.windowDays, 1);
    assert.equal(singleA.kpi.weightedTokens, 26000);

    // C. Multi-date union (\`dates\`: dayA + dayC + emptyDay + dayD, excluding dayB!)
    const unionRes = handleAnalytics({
      scope: "all",
      range: "30d",
      dates: [dayD.date, dayA.date, emptyDay.date, dayC.date].join(","),
    });
    assert.deepEqual(unionRes.filters.dates, [dayA.date, dayC.date, emptyDay.date, dayD.date]);
    assert.equal(unionRes.kpi.calls, 3, "Must include calls on dayA, dayC, dayD and exclude dayB");
    assert.equal(unionRes.kpi.inputTokens, 35000);
    assert.equal(unionRes.kpi.cacheReadTokens, 115000);
    assert.equal(unionRes.kpi.outputTokens, 6000);
    assert.equal(unionRes.kpi.thinkingTokens, 1700);
    assert.equal(unionRes.kpi.totalTokens, 156000);
    assert.equal(unionRes.kpi.billableTokens, 41000);
    assert.equal(unionRes.kpi.weightedTokens, 82500);
    assert.equal(unionRes.kpi.quotaUsd, 0.495);
    assert.equal(unionRes.kpi.weeklyPoolWeightedTokens, 400_000_000);
    assert.equal(unionRes.kpi.weeklyPoolShare, 82500 / 400_000_000);
    assert.ok(Math.abs(unionRes.kpi.cacheHitRate - 115000 / 150000) < 1e-9);
    assert.equal(unionRes.kpi.activeDays, 3, "3 of the 4 selected days had usage");
    assert.equal(unionRes.kpi.windowDays, 4, "windowDays must reflect total selected dates count");
    assert.equal(unionRes.kpi.peakDay?.date, dayC.date, "peakDay must be dayC (44k) once dayB (139k) is excluded");
    assert.equal(unionRes.kpi.peakDay?.weighted, 44000);
    assert.equal(unionRes.kpi.conversations, 2, "Only conv-alpha-root and conv-gamma-cli roots active in union");
    assert.equal(unionRes.kpi.subagentConversations, 1);
    assert.equal(unionRes.kpi.projectCount, 2);

    assert.deepEqual(
      unionRes.models.map((m) => m.model),
      ["Gemini 4 Carbon (Medium)", "Claude Opus 5.5 (High)", "GPT-OSS 120B (Medium)"]
    );
    assert.deepEqual(unionRes.pools.map((p) => p.pool), ["Gemini", "Claude"]);
    assert.deepEqual(unionRes.scenarios.map((s) => s.scenario), ["subagent", "tools", "memory"]);
    assert.deepEqual(unionRes.projects.map((p) => p.name), ["proj-alpha", "proj-gamma"]);
    assert.equal(unionRes.topConversations.length, 2);
    assert.equal(unionRes.topConversations[0].id, "conv-alpha-root");
    assert.equal(unionRes.topConversations[0].totalWithSubagents, 135000);
    assert.equal(unionRes.topConversations[0].subagents.length, 1);
    assert.equal(unionRes.topConversations[1].id, "conv-gamma-cli");

    // Heatmap must still expose all 4 active days so users can click unselected days, with inRange marking selected dates
    const hmByDate = new Map(unionRes.heatmap.map((h) => [h.date, h]));
    assert.equal(hmByDate.get(dayA.date)?.inRange, true);
    assert.equal(hmByDate.get(dayB.date)?.inRange, false, "Unselected dayB must remain in heatmap with inRange=false");
    assert.equal(hmByDate.get(dayC.date)?.inRange, true);
    assert.equal(hmByDate.get(dayD.date)?.inRange, true);

    // Reuse the host config on the next request and keep API prices independent of the WTU estimate.
    const cfgDir = path.join(process.env.HOME, ".gemini", "antigravity", "theme-patch", "user");
    fs.mkdirSync(cfgDir, { recursive: true });
    const cfgPath = path.join(cfgDir, "config.json");
    const carbonOnly = { date: dayC.date };
    const carbonDefault = handleAnalytics(carbonOnly).kpi;
    assert.ok(Math.abs(carbonDefault.costUsd - 0.152) < 1e-9);
    for (const invalid of [0, -1, 1.5, "20000", null]) {
      fs.writeFileSync(cfgPath, JSON.stringify({ quotaPricing: { weeklyPoolWeightedTokens: invalid } }));
      assert.equal(handleAnalytics(carbonOnly).kpi.weeklyPoolWeightedTokens, 400_000_000);
    }
    fs.writeFileSync(cfgPath, JSON.stringify({
      quotaPricing: { weeklyPoolWeightedTokens: 20_000 },
      tokenPricing: { "gemini 4 carbon": [9, 0.7, 30] },
    }));
    const carbonCustom = handleAnalytics(carbonOnly).kpi;
    assert.ok(Math.abs(carbonCustom.costUsd - 0.312) < 1e-9);
    assert.equal(carbonCustom.quotaUsd, carbonDefault.quotaUsd);
    assert.equal(carbonCustom.weeklyPoolShare, 2.2);
    const emptyKpi = handleAnalytics({ date: emptyDay.date }).kpi;
    assert.equal(emptyKpi.quotaUsd, 0);
    assert.equal(emptyKpi.weeklyPoolShare, 0);

    // D. Frontend \`app.js\` interactive DOM test (direct click toggle, interval merging, clear button, 14d bars sync)
    class MockClassList {
      constructor(el, initial = "") {
        this.el = el;
        this.set = new Set(initial.split(/\\s+/).filter(Boolean));
      }
      add(...names) { for (const n of names) if (n) this.set.add(n); }
      remove(...names) { for (const n of names) this.set.delete(n); }
      toggle(name, force) {
        const shouldAdd = force === undefined ? !this.set.has(name) : Boolean(force);
        if (shouldAdd) this.set.add(name);
        else this.set.delete(name);
        return shouldAdd;
      }
      contains(name) { return this.set.has(name); }
      toString() { return [...this.set].join(" "); }
    }

    function parseTagAttrs(attrStr) {
      const attrs = {};
      const dataset = {};
      const re = /([a-zA-Z0-9_-]+)(?:="([^"]*)")?/g;
      let m;
      while ((m = re.exec(attrStr))) {
        const k = m[1];
        const v = m[2] ?? "";
        attrs[k] = v;
        if (k.startsWith("data-")) {
          const camel = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
          dataset[camel] = v;
        }
      }
      return { attrs, dataset };
    }

    function decodeHtml(s) {
      return String(s || "")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'");
    }

    class MockEl {
      constructor(tag = "div", id = "", cls = "", dataset = {}, attrs = {}) {
        this.tagName = tag.toUpperCase();
        this.id = id;
        this.classList = new MockClassList(this, cls);
        this.dataset = { ...dataset };
        this.attrs = { ...attrs };
        this.style = {};
        this.listeners = new Map();
        this.children = [];
        this._innerHTML = "";
        this.textContent = "";
        this.value = "";
      }
      set innerHTML(val) {
        this._innerHTML = String(val ?? "");
        this.textContent = decodeHtml(this._innerHTML.replace(/<[^>]+>/g, ""));
        // Parse interactive elements with data-* attributes so click delegation via closest() works realistically
        this.children = [];
        const tagRe = /<(button|i|div|span)\\b([^>]*)>([\\s\\S]*?)<\\/\\1>/g;
        let m;
        while ((m = tagRe.exec(this._innerHTML))) {
          const [, tName, rawAttrs, inner] = m;
          const { attrs, dataset } = parseTagAttrs(rawAttrs);
          const child = new MockEl(tName, attrs.id || "", attrs.class || "", dataset, attrs);
          child._innerHTML = inner;
          child.textContent = decodeHtml(inner.replace(/<[^>]+>/g, ""));
          child.parentElement = this;
          this.children.push(child);
        }
      }
      get innerHTML() { return this._innerHTML; }
      addEventListener(type, fn) {
        if (!this.listeners.has(type)) this.listeners.set(type, []);
        this.listeners.get(type).push(fn);
      }
      setAttribute(k, v) { this.attrs[k] = String(v); }
      getAttribute(k) { return this.attrs[k] ?? null; }
      appendChild(child) {
        if (child) child.parentElement = this;
        this.children.push(child);
        return child;
      }
      remove() {}
      closest(sel) {
        const attrMatch = /^\\[([a-zA-Z0-9_-]+)\\]$/.exec(sel);
        let cur = this;
        while (cur) {
          if (attrMatch) {
            const attrName = attrMatch[1];
            if (attrName in (cur.attrs || {})) return cur;
            if (attrName.startsWith("data-")) {
              const camel = attrName.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
              if (camel in (cur.dataset || {})) return cur;
            }
          }
          cur = cur.parentElement || null;
        }
        return null;
      }
      async dispatchClickOnAttr(attrName, attrVal) {
        const camel = attrName.startsWith("data-")
          ? attrName.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase())
          : "";
        // Also search nested HTML tags (e.g. <i data-hm-date="..."> inside <div class="hm-col">)
        let target = this.children.find((c) => c.attrs[attrName] === attrVal || (camel && c.dataset[camel] === attrVal));
        if (!target) {
          const re = new RegExp(\`<([a-z0-9]+)\\\\b([^>]*\${attrName}="\${attrVal}"[^>]*)>\`, "i");
          const m = re.exec(this._innerHTML);
          assert.ok(m, \`Expected element [\${attrName}="\${attrVal}"] inside #\${this.id}\`);
          const { attrs, dataset } = parseTagAttrs(m[2]);
          target = new MockEl(m[1], attrs.id || "", attrs.class || "", dataset, attrs);
          target.parentElement = this;
        }
        // Notice: zero modifier keys (metaKey/ctrlKey/shiftKey all false)!
        const ev = { target, metaKey: false, ctrlKey: false, shiftKey: false };
        for (const fn of this.listeners.get("click") || []) {
          fn(ev);
        }
        await new Promise((r) => setTimeout(r, 15));
      }
    }

    const ids = [
      "brand-title", "pricing-badge", "brand-sub", "single-scope-tag", "refresh-btn",
      "range-group", "metric-group", "scope-group", "active-filters-bar", "status-banner",
      "current-conv-section", "kpi-grid", "trend-title", "heatmap-sub", "daily-mode-group",
      "heatmap-wrap", "heatmap-months", "heatmap-weekdays", "heatmap-grid", "heatmap-streak",
      "legend-less", "legend-more", "bars-wrap", "bars-chart", "tab-toolbar", "tab-panel",
      "leg-in", "leg-cache", "leg-out", "footer-disclaimer", "perf-meta", "ag-ta-cursor-tip",
    ];
    const byId = new Map(ids.map((id) => [id, new MockEl("div", id, id === "active-filters-bar" || id === "bars-wrap" ? "hidden" : "")]));

    const rangeBtns = ["today", "7d", "30d", "90d", "all"].map((r) => {
      const b = new MockEl("button", "", r === "30d" ? "seg-btn active" : "seg-btn", { range: r }, { "data-range": r });
      b.parentElement = byId.get("range-group");
      return b;
    });
    byId.get("range-group").children = rangeBtns;

    const metricBtns = ["weighted", "total", "billable", "calls"].map((m) => {
      const b = new MockEl("button", "", m === "weighted" ? "seg-btn active" : "seg-btn", { metric: m }, { "data-metric": m });
      b.parentElement = byId.get("metric-group");
      return b;
    });
    byId.get("metric-group").children = metricBtns;

    const scopeBtns = ["all", "stable", "insiders", "cli"].map((sc) => {
      const b = new MockEl("button", "", sc === "all" ? "seg-btn active" : "seg-btn", { scope: sc }, { "data-scope": sc });
      b.parentElement = byId.get("scope-group");
      return b;
    });
    byId.get("scope-group").children = scopeBtns;
    byId.get("scope-group").querySelectorAll = () => scopeBtns;

    const dmodeBtns = ["heatmap", "bars"].map((dm) => {
      const b = new MockEl("button", "", dm === "heatmap" ? "seg-btn active" : "seg-btn", { dmode: dm }, { "data-dmode": dm });
      b.parentElement = byId.get("daily-mode-group");
      return b;
    });
    byId.get("daily-mode-group").children = dmodeBtns;

    const tabsContainer = new MockEl("div", "", "tabs");
    const tabBtns = ["models", "scenarios", "projects", "conversations"].map((tb) => {
      const b = new MockEl("button", "", tb === "models" ? "tab-btn active" : "tab-btn", { tab: tb }, { "data-tab": tb });
      b.parentElement = tabsContainer;
      return b;
    });
    tabsContainer.children = tabBtns;

    const docElem = new MockEl("html");
    const requestedUrls = [];
    let forcedUiLang = null;

    const mockDocument = {
      title: "",
      hidden: false,
      documentElement: docElem,
      getElementById: (id) => byId.get(id) || null,
      createElement: (tag) => new MockEl(tag),
      addEventListener: () => {},
      querySelector: (sel) => (sel === ".tabs" ? tabsContainer : null),
      querySelectorAll: (sel) => {
        if (sel === "#range-group .seg-btn") return rangeBtns;
        if (sel === "#metric-group .seg-btn") return metricBtns;
        if (sel === "#daily-mode-group .seg-btn") return dmodeBtns;
        if (sel === ".tabs .tab-btn") return tabBtns;
        return [];
      },
    };

    const mockWindow = {
      innerWidth: 420,
      innerHeight: 800,
      location: { search: "" },
      addEventListener: () => {},
      getComputedStyle: () => ({ color: "rgb(250, 250, 250)" }),
      MutationObserver: class { observe() {} },
      URLSearchParams,
      sidecar: {
        fetch: async (urlPath) => {
          requestedUrls.push(urlPath);
          const u = new URL(urlPath, "http://sidecar.local");
          if (u.pathname === "/api/analytics") {
            const payload = handleAnalytics(Object.fromEntries(u.searchParams.entries()));
            if (forcedUiLang) payload.uiLang = forcedUiLang;
            return { ok: true, status: 200, json: async () => payload };
          }
          return { ok: true, status: 200, json: async () => ({ ok: true, uiLang: forcedUiLang || "zh-CN" }) };
        },
      },
    };

    const sandbox = {
      window: mockWindow,
      document: mockDocument,
      location: mockWindow.location,
      getComputedStyle: mockWindow.getComputedStyle,
      MutationObserver: mockWindow.MutationObserver,
      URLSearchParams,
      setTimeout,
      clearTimeout,
      console,
    };

    const appJsCode = fs.readFileSync(path.join(sidecarDir, "app.js"), "utf8");
    vm.runInNewContext(appJsCode, sandbox, { filename: "app.js" });
    await new Promise((r) => setTimeout(r, 20));

    const filterBar = byId.get("active-filters-bar");
    const hmGrid = byId.get("heatmap-grid");
    const barsChart = byId.get("bars-chart");
    assert.equal(filterBar.classList.contains("hidden"), true, "Filter bar hidden initially");

    // 1) Click 3 contiguous days (dayA, dayB, dayC) + 1 non-contiguous day (dayD) WITHOUT any modifier keys
    await hmGrid.dispatchClickOnAttr("data-hm-date", dayA.date);
    const kpiGrid = byId.get("kpi-grid");
    assert.ok(kpiGrid.textContent.includes("API 参考价"));
    assert.ok(kpiGrid.textContent.includes("额度当量（估算） ≈ $0.16"));
    assert.ok(kpiGrid.textContent.includes("130.0%"), "Weekly pool shares can exceed 100%");
    assert.ok(kpiGrid.textContent.includes("占参考周池 (20.0K WTU)"));
    assert.equal(filterBar.classList.contains("hidden"), false);
    assert.ok(filterBar.innerHTML.includes("当前联动筛选"), "Must display 当前联动筛选 label");
    assert.ok(filterBar.innerHTML.includes(\`data-clear-filter="all"\`), "Clear button must appear even with 1 filter chip");

    await hmGrid.dispatchClickOnAttr("data-hm-date", dayB.date);
    await hmGrid.dispatchClickOnAttr("data-hm-date", dayC.date);
    await hmGrid.dispatchClickOnAttr("data-hm-date", dayD.date);

    const fmtMd = (ymd) => {
      const [, , m, d] = /^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(ymd);
      return \`\${Number(m)}/\${Number(d)}\`;
    };
    const expectedMergedZh = \`日期：\${fmtMd(dayA.date)}–\${fmtMd(dayC.date)}、\${fmtMd(dayD.date)}\`;
    assert.ok(
      filterBar.textContent.includes(expectedMergedZh),
      \`Expected merged range "\${expectedMergedZh}", got "\${filterBar.textContent}"\`
    );
    assert.ok(
      requestedUrls[requestedUrls.length - 1].includes(
        encodeURIComponent(\`\${dayA.date},\${dayB.date},\${dayC.date},\${dayD.date}\`)
      ) || requestedUrls[requestedUrls.length - 1].includes(\`dates=\${dayA.date}%2C\${dayB.date}%2C\${dayC.date}%2C\${dayD.date}\`)
    );

    // Check selected classes on heatmap cells
    for (const selDate of [dayA.date, dayB.date, dayC.date, dayD.date]) {
      assert.match(
        hmGrid.innerHTML,
        new RegExp(\`class="[^"]*\\\\bselected\\\\b[^"]*"[^>]*data-hm-date="\${selDate}"\`),
        \`Expected .selected on heatmap cell \${selDate}\`
      );
    }
    assert.match(
      hmGrid.innerHTML,
      new RegExp(\`class="[^"]*\\\\bunselected-dim\\\\b[^"]*"[^>]*data-hm-date="\${emptyDay.date}"\`),
      "Expected .unselected-dim on unselected heatmap cell"
    );

    // 2) Click already-selected dayB again -> toggles dayB OFF (leaving dayA, dayC, dayD disjoint!)
    await hmGrid.dispatchClickOnAttr("data-hm-date", dayB.date);
    const expectedDisjointZh = \`日期：\${fmtMd(dayA.date)}、\${fmtMd(dayC.date)}、\${fmtMd(dayD.date)}\`;
    assert.ok(
      filterBar.textContent.includes(expectedDisjointZh),
      \`Expected disjoint label "\${expectedDisjointZh}", got "\${filterBar.textContent}"\`
    );
    assert.doesNotMatch(
      hmGrid.innerHTML,
      new RegExp(\`class="[^"]*\\\\bselected\\\\b[^"]*"[^>]*data-hm-date="\${dayB.date}"\`),
      "Unselected dayB must lose .selected class"
    );

    // 3) Switch to 14-day bars view -> selected bars match dayA, dayC, dayD, and clicking dayD bar unselects it!
    await byId.get("daily-mode-group").dispatchClickOnAttr("data-dmode", "bars");
    assert.equal(byId.get("bars-wrap").classList.contains("hidden"), false);
    for (const selDate of [dayA.date, dayC.date, dayD.date]) {
      assert.match(
        barsChart.innerHTML,
        new RegExp(\`class="[^"]*\\\\bselected\\\\b[^"]*"[^>]*data-hm-date="\${selDate}"\`),
        \`Expected .selected on 14d bar \${selDate}\`
      );
    }
    await barsChart.dispatchClickOnAttr("data-hm-date", dayD.date);
    assert.doesNotMatch(
      barsChart.innerHTML,
      new RegExp(\`class="[^"]*\\\\bselected\\\\b[^"]*"[^>]*data-hm-date="\${dayD.date}"\`),
      "Clicking selected 14d bar must toggle it off"
    );

    // 4) Switch to English UI and verify interval formatting ("Dates: M/D–M/D, M/D" + "Clear")
    await barsChart.dispatchClickOnAttr("data-hm-date", dayB.date);
    await barsChart.dispatchClickOnAttr("data-hm-date", dayD.date);
    forcedUiLang = "en";
    await barsChart.dispatchClickOnAttr("data-hm-date", emptyDay.date); // now dayA..dayD (5 consecutive days!)
    const expected5dEn = \`Dates: \${fmtMd(dayA.date)}–\${fmtMd(dayD.date)}\`;
    assert.ok(
      filterBar.textContent.includes(expected5dEn),
      \`Expected 5-day EN merged range "\${expected5dEn}", got "\${filterBar.textContent}"\`
    );
    assert.ok(filterBar.textContent.includes("Clear"));
    assert.ok(kpiGrid.textContent.includes("API Estimate"));
    assert.ok(kpiGrid.textContent.includes("Est. Quota Equivalent"));
    assert.ok(kpiGrid.textContent.includes("of Reference Weekly Pool"));
    forcedUiLang = null;

    // 5) Click Clear button in top filter bar -> clears all selected dates and hides filter bar
    await filterBar.dispatchClickOnAttr("data-clear-filter", "all");
    assert.equal(filterBar.classList.contains("hidden"), true, "Clear button must clear multi-date filter and hide bar");
    assert.doesNotMatch(barsChart.innerHTML, /\\bselected\\b/);

    // 6) Selecting dates then clicking a range preset ("7d") clears manual date selection
    await hmGrid.dispatchClickOnAttr("data-hm-date", dayA.date);
    await hmGrid.dispatchClickOnAttr("data-hm-date", dayC.date);
    assert.equal(filterBar.classList.contains("hidden"), false);
    await byId.get("range-group").dispatchClickOnAttr("data-range", "7d");
    assert.equal(filterBar.classList.contains("hidden"), true, "Preset range click must reset manual multi-date filter");
  `;

  execFileSync(process.execPath, ["--disable-warning=ExperimentalWarning", "--input-type=module", "-e", childScript], {
    env: {
      ...process.env,
      HOME: fakeHome,
      USERPROFILE: fakeHome,
      AG_TA_DISK_CACHE_PATH: diskCacheFile,
      AG_TA_NO_LISTEN: "1",
      TEST_SIDECAR_DIR: SIDECAR_DIR,
      TEST_DAYS_JSON: JSON.stringify({ dayA, dayB, dayC, emptyDay, dayD }),
    },
    stdio: "inherit",
  });

  console.log(
    `✓ Multidate Test 2 & 3 passed: SQLite union filtering (4 KPI cards, models, scenarios, projects, subagent rollups) + modifier-free heatmap/14d-bars multi-select UI (${fmtMd(dayA.date)}–${fmtMd(dayC.date)}、${fmtMd(dayD.date)}) + clear button verified.`
  );
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log("=== All Token Analytics Multi-Date Checks PASSED ===");
