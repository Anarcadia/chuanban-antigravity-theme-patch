(() => {
  const state = {
    scope: "all",
    range: "30d",
    metric: "weighted", // weighted | total | billable | calls
    dailyMode: "heatmap", // heatmap | bars
    tab: "models", // models | scenarios | projects | conversations
    modelGroup: "models", // models | pools
    dates: new Set(),
    pool: "",
    model: "",
    project: "",
    projectName: "",
    searchQuery: "",
    projectSort: "metric", // metric | cost | lowCache | convs
    convSort: "metric", // metric | recent | cost | lowCache
    lang: "zh-CN",
    data: null,
    expandedConvs: new Set(),
    quotaOpen: false,
    quotaBarDismissed: false,
    quotaLoading: false,
    quotaResp: null,
  };

  let searchDebounceTimer = 0;
  let loadSeq = 0;
  let lastMouseX = 0;
  let lastMouseY = 0;
  let dayRecordByDate = new Map();
  let modelRecordByName = new Map();

  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const isEn = () => state.lang === "en";

  const I18N = {
    zh: {
      title: "Token 统计",
      sub: "默认纯本地离线解析会话数据库；实时配额仅在手动点击时按需调用官方 CLI（绝不后台轮询）",
      subTip: "数据源：只读扫描本机 ~/.gemini/antigravity、antigravity-insiders、antigravity-cli 的 conversations/*.db 与 conversation_summaries.db；默认零网络请求，仅在点击「实时配额」时执行一次官方 agy usage --json",
      customPricingBadge: "自定义单价生效",
      rangeLabels: { today: "今天", "7d": "7天", "30d": "30天", "90d": "90天", all: "全部" },
      metricLabels: { weighted: "等效成本", total: "总 Token", billable: "净增消耗", calls: "调用次数" },
      metricKpiTitles: {
        weighted: "等效成本（默认）",
        total: "总 Token 数",
        billable: "净增消耗",
        calls: "总调用次数",
      },
      metricTips: {
        weighted: [
          "等效成本（默认主指标）",
          "新输入 × 1 + 缓存读取 × 0.1 + 输出(含思考) × 6",
          "综合折算缓存省钱（0.1 倍）与生成昂贵（6 倍），最贴近真实额度压力。",
        ],
        total: [
          "总 Token 数",
          "新输入 + 缓存读取 + 输出(含思考)",
          "模型单轮吞吐的全部上下文与回复账面总字数（含历史缓存重读）。",
        ],
        billable: [
          "净增消耗",
          "新输入 + 输出(含思考)",
          "剔除缓存命中复用后，真正新喂给模型与新生成的内容净增量。",
        ],
        calls: [
          "调用次数",
          "大模型实际推理请求轮数",
          "每次工具调用往返或子 Agent 思考均计为独立推理调用。",
        ],
      },
      scopeLabels: { all: "全部", app: "App", stable: "正式版", insiders: "预览版", cli: "CLI" },
      trendTitle: "每日消耗趋势",
      dmodeHeatmap: "贡献网格",
      dmodeBars: "近 14 天",
      legendLess: "少",
      legendMore: "多",
      weekdays: ["", "一", "", "三", "", "五", ""],
      tabs: {
        models: "模型与配额池",
        scenarios: "场景分布",
        projects: "项目归属",
        conversations: "会话与子 Agent",
      },
      legIn: "新输入",
      legCache: "缓存命中",
      legOut: "输出(含思考)",
      modelGroupModels: "按模型",
      modelGroupPools: "按配额池",
      claudePoolTitle: "Claude 与 GPT-OSS 共享同一配额池",
      claudePoolDisplay: "Claude & GPT",
      scenarios: {
        tools: "工具调用 (Tools)",
        chat: "对话生成 (Chat)",
        planning: "规划调度 (Planning)",
        subagent: "子 Agent 协作 (Subagent)",
        memory: "记忆与压缩 (Memory)",
        internal: "内部系统 / CLI (Internal)",
      },
      footerDisclaimer: "按公开 API 标价离线估算，仅供量级参考，非实际账单扣费 · 0 网络 · 0 凭证",
      refreshTipTitle: "刷新统计数据",
      refreshTipFormula: "普通点击：增量刷新 · Shift+点击：强制清空缓存全量重扫",
      refreshTipDesc: "仅本地只读扫描 SQLite 会话库，不联网、不读取凭证。",
      kpiCostPillLbl: "API 参考价",
      kpiCacheTitle: "平均缓存命中率",
      kpiActiveTitle: "活跃天数 & 单日峰值",
      kpiScopeTitle: "归因覆盖范围",
      cacheFormulaTitle: "提示词缓存命中率",
      cacheFormula: "缓存读取 ÷ (新输入 + 缓存读取)",
      cacheFormulaDesc: "命中率越高，上下文复用越充分，实际计费压力与响应延迟越低。",
      costDisclaimerTitle: "离线参考 API 估价说明",
      costDisclaimerFormula: "新输入 × 输入价 + 缓读 × 缓存价 + 输出(含思考) × 输出价",
      costDisclaimerDefault: "基于公开 API 标价离线估算，仅供量级参考，不代表订阅或真实账单扣费。可在 user/config.json 配置 tokenPricing 覆盖单价。",
      costDisclaimerCustom: "当前已启用 user/config.json 中的自定义 tokenPricing 单价覆盖（仍仅供离线参考，非实际扣费）。",
      searchProjPlaceholder: "搜索项目名或路径…",
      searchConvPlaceholder: "搜索会话标题、项目或模型…",
      sortMetric: "按主指标排序",
      sortCost: "按参考估价排序",
      sortLowCache: "低缓存命中优先",
      sortConvs: "按会话数排序",
      sortRecent: "按最近活跃排序",
      activeFiltersLabel: "当前联动筛选",
      clearFilter: "清除",
      clearFilters: "清除全部筛选",
      empty: "当前筛选条件下暂无记录",
      spotlightTag: "当前会话实时统计",
      loadFailed: "加载失败：",
      quotaBtnLabel: "实时配额",
      quotaTipTitle: "官方实时配额（手动按需）",
      quotaTipFormula: "调用本机官方公开 CLI：agy usage --json（零后台轮询 · 60s 缓存防抖）",
      quotaTipDesc: "默认完全离线不请求；仅在您手动点击查询或刷新时运行一次官方 CLI 获取实时剩余额度。",
    },
    en: {
      title: "Token Analytics",
      sub: "Offline local database analytics by default; live quota only queries official CLI on manual click (zero polling)",
      subTip: "Read-only scan of local ~/.gemini/antigravity, antigravity-insiders & antigravity-cli conversations/*.db and conversation_summaries.db; offline by default, runs official agy usage --json only when you click Live Quota",
      customPricingBadge: "Custom Pricing",
      rangeLabels: { today: "Today", "7d": "7d", "30d": "30d", "90d": "90d", all: "All" },
      metricLabels: { weighted: "Equiv. Cost", total: "Total Tokens", billable: "Net New", calls: "API Calls" },
      metricKpiTitles: {
        weighted: "Equiv. Cost (Default)",
        total: "Total Tokens",
        billable: "Net New Usage",
        calls: "Total API Calls",
      },
      metricTips: {
        weighted: [
          "Equiv. Cost (Default)",
          "Uncached In × 1 + Cache Read × 0.1 + Output (+Think) × 6",
          "Weights cache savings (0.1×) and expensive generation (6×) to reflect true compute pressure.",
        ],
        total: [
          "Total Tokens",
          "Uncached In + Cache Read + Output (+Think)",
          "Gross token throughput across all turns including cached context.",
        ],
        billable: [
          "Net New Usage",
          "Uncached In + Output (+Think)",
          "Excludes reused prompt cache hits, showing newly sent & generated tokens.",
        ],
        calls: [
          "API Calls",
          "Total LLM inference requests",
          "Includes multi-step tool loops and background subagent turns.",
        ],
      },
      scopeLabels: { all: "All", app: "App", stable: "Stable", insiders: "Insiders", cli: "CLI" },
      trendTitle: "Daily Usage Trend",
      dmodeHeatmap: "Heatmap",
      dmodeBars: "Last 14d",
      legendLess: "Less",
      legendMore: "More",
      weekdays: ["", "Mon", "", "Wed", "", "Fri", ""],
      tabs: {
        models: "Models & Pools",
        scenarios: "Scenarios",
        projects: "Projects",
        conversations: "Conversations & Subagents",
      },
      legIn: "Uncached In",
      legCache: "Cache Hit",
      legOut: "Output (+Think)",
      modelGroupModels: "By Model",
      modelGroupPools: "By Pool",
      claudePoolTitle: "Shared quota pool for Claude & GPT-OSS",
      claudePoolDisplay: "Claude & GPT",
      scenarios: {
        tools: "Tools",
        chat: "Chat",
        planning: "Planning",
        subagent: "Subagents",
        memory: "Memory & Compaction",
        internal: "Internal / CLI",
      },
      footerDisclaimer: "Offline public API reference estimate only, not actual billing · 0 network · 0 credentials",
      refreshTipTitle: "Refresh Analytics",
      refreshTipFormula: "Click: incremental refresh · Shift+Click: bypass cache & full rescan",
      refreshTipDesc: "Strictly read-only local SQLite scan with zero network calls.",
      kpiCostPillLbl: "API Estimate",
      kpiCacheTitle: "Avg Cache Hit Rate",
      kpiActiveTitle: "Active Days & Peak",
      kpiScopeTitle: "Attribution Scope",
      cacheFormulaTitle: "Prompt Cache Hit Rate",
      cacheFormula: "Cache Read ÷ (Uncached In + Cache Read)",
      cacheFormulaDesc: "Higher hit rate means stronger context reuse and lower compute cost.",
      costDisclaimerTitle: "Offline API Reference Estimate",
      costDisclaimerFormula: "Uncached In × InRate + Cache Read × CacheRate + Output (+Think) × OutRate",
      costDisclaimerDefault: "Estimated offline using public API list rates for reference only; does not represent subscription billing. Override via user/config.json tokenPricing.",
      costDisclaimerCustom: "Custom tokenPricing overrides from user/config.json are active (offline reference only, not actual billing).",
      searchProjPlaceholder: "Search project name or path…",
      searchConvPlaceholder: "Search conversation title, project, or model…",
      sortMetric: "Sort: Primary Metric",
      sortCost: "Sort: Est. API $",
      sortLowCache: "Sort: Low Cache Hit",
      sortConvs: "Sort: Conversations",
      sortRecent: "Sort: Most Recent",
      activeFiltersLabel: "Filtered by",
      clearFilter: "Clear",
      clearFilters: "Clear all filters",
      empty: "No matching records in current filter",
      spotlightTag: "Current Conversation",
      loadFailed: "Failed to load: ",
      quotaBtnLabel: "Live Quota",
      quotaTipTitle: "Official Live Quota (Manual On-Demand)",
      quotaTipFormula: "Runs official public CLI: agy usage --json (0 auto-polling · 60s cache)",
      quotaTipDesc: "100% offline by default; invokes the official CLI only when you explicitly click Query or Refresh.",
    },
  };

  const t = () => (isEn() ? I18N.en : I18N.zh);

  // Sync light/dark data-theme & CSS variables from Antigravity host (preload style + postMessage)
  const HOST_THEME_VAR_KEYS = [
    "--background",
    "--foreground",
    "--card",
    "--card-border",
    "--border",
    "--muted",
    "--muted-foreground",
    "--secondary",
    "--secondary-foreground",
    "--primary",
    "--primary-foreground",
    "--success",
    "--warning",
    "--error",
    "--editor-font-family",
    "--font-family",
  ];

  let colorProbeCtx = undefined;
  let isApplyingTheme = false;
  let lastExplicitThemeMode = null;

  function srgbTransfer(lin) {
    const c = Math.max(0, Math.min(1, lin));
    return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  }

  function parseCssColorLuminance(rawColor) {
    const s = String(rawColor || "").trim();
    if (!s || s === "transparent" || s.includes("var(")) return null;

    if (/^#[0-9a-fA-F]{3,8}$/.test(s)) {
      let r, g, b, a = 1;
      if (s.length === 4 || s.length === 5) {
        r = parseInt(s[1] + s[1], 16) / 255;
        g = parseInt(s[2] + s[2], 16) / 255;
        b = parseInt(s[3] + s[3], 16) / 255;
        if (s.length === 5) a = parseInt(s[4] + s[4], 16) / 255;
      } else if (s.length === 7 || s.length === 9) {
        r = parseInt(s.slice(1, 3), 16) / 255;
        g = parseInt(s.slice(3, 5), 16) / 255;
        b = parseInt(s.slice(5, 7), 16) / 255;
        if (s.length === 9) a = parseInt(s.slice(7, 9), 16) / 255;
      } else {
        return null;
      }
      if (a <= 0) return null;
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }

    const slashAlpha = /\/\s*([\d.]+%?)\s*\)$/.exec(s);
    if (slashAlpha) {
      const av = slashAlpha[1].endsWith("%") ? parseFloat(slashAlpha[1]) / 100 : Number(slashAlpha[1]);
      if (Number.isFinite(av) && av <= 0) return null;
    }

    const mRgb = /^rgba?\(\s*([\d.]+%?)\s*[,\s]\s*([\d.]+%?)\s*[,\s]\s*([\d.]+%?)(?:\s*[,/]\s*([\d.]+%?))?/i.exec(s);
    if (mRgb) {
      if (mRgb[4] !== undefined) {
        const av = mRgb[4].endsWith("%") ? parseFloat(mRgb[4]) / 100 : Number(mRgb[4]);
        if (Number.isFinite(av) && av <= 0) return null;
      }
      const to01 = (v) => Math.max(0, Math.min(1, v.endsWith("%") ? parseFloat(v) / 100 : Number(v) / 255));
      const lum = 0.2126 * to01(mRgb[1]) + 0.7152 * to01(mRgb[2]) + 0.0722 * to01(mRgb[3]);
      return Number.isFinite(lum) ? lum : null;
    }

    const mColor = /^color\(\s*[a-z0-9-]+\s+([\d.]+%?)\s+([\d.]+%?)\s+([\d.]+%?)/i.exec(s);
    if (mColor) {
      const to01 = (v) => Math.max(0, Math.min(1, v.endsWith("%") ? parseFloat(v) / 100 : Number(v)));
      const lum = 0.2126 * to01(mColor[1]) + 0.7152 * to01(mColor[2]) + 0.0722 * to01(mColor[3]);
      return Number.isFinite(lum) ? lum : null;
    }

    const mOklch = /^oklch\(\s*([\d.]+%?)\s+([\d.]+%?)\s+([-\d.]+)(deg|rad|turn|grad)?/i.exec(s);
    if (mOklch) {
      const L = mOklch[1].endsWith("%") ? parseFloat(mOklch[1]) / 100 : Number(mOklch[1]);
      const C = mOklch[2].endsWith("%") ? (parseFloat(mOklch[2]) / 100) * 0.4 : Number(mOklch[2]);
      let hRad = (Number(mOklch[3]) * Math.PI) / 180;
      const unit = (mOklch[4] || "deg").toLowerCase();
      if (unit === "rad") hRad = Number(mOklch[3]);
      else if (unit === "turn") hRad = Number(mOklch[3]) * Math.PI * 2;
      else if (unit === "grad") hRad = (Number(mOklch[3]) * Math.PI) / 200;
      const a = C * Math.cos(hRad);
      const b = C * Math.sin(hRad);
      const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
      const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
      const s_ = L - 0.0894841775 * a - 1.291485548 * b;
      const l = l_ * l_ * l_;
      const m = m_ * m_ * m_;
      const sv = s_ * s_ * s_;
      const r = srgbTransfer(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * sv);
      const g = srgbTransfer(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * sv);
      const bl = srgbTransfer(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * sv);
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
      return Number.isFinite(lum) ? lum : null;
    }

    const mOklab = /^oklab\(\s*([\d.]+%?)\s+([-\d.]+%?)\s+([-\d.]+%?)/i.exec(s);
    if (mOklab) {
      const L = mOklab[1].endsWith("%") ? parseFloat(mOklab[1]) / 100 : Number(mOklab[1]);
      return Number.isFinite(L) ? Math.max(0, Math.min(1, L)) : null;
    }

    const mLab = /^(?:lab|lch)\(\s*([\d.]+%?)/i.exec(s);
    if (mLab) {
      const L = parseFloat(mLab[1]);
      return Number.isFinite(L) ? Math.max(0, Math.min(1, L / 100)) : null;
    }

    try {
      if (colorProbeCtx === undefined) {
        const canvas = document.createElement("canvas");
        canvas.width = 1;
        canvas.height = 1;
        colorProbeCtx = canvas.getContext ? canvas.getContext("2d", { willReadFrequently: true }) : null;
      }
      if (colorProbeCtx) {
        colorProbeCtx.clearRect(0, 0, 1, 1);
        colorProbeCtx.fillStyle = "rgba(0,0,0,0)";
        colorProbeCtx.fillStyle = s;
        colorProbeCtx.fillRect(0, 0, 1, 1);
        const px = colorProbeCtx.getImageData(0, 0, 1, 1)?.data;
        if (px && px[3] > 0) {
          return (0.2126 * px[0] + 0.7152 * px[1] + 0.0722 * px[2]) / 255;
        }
      }
    } catch {}

    return null;
  }

  function inferThemePolarityFromPayload(msg) {
    if (!msg || typeof msg !== "object") return null;
    for (const field of [msg.themeType, msg.mode, msg.colorScheme]) {
      const v = String(field || "").trim().toLowerCase();
      if (!v) continue;
      if (v === "dark" || v.includes("dark") || v.includes("night") || v.includes("black")) return "dark";
      if (v === "light" || v.includes("light") || v.includes("day") || v.includes("white")) return "light";
    }
    const name = String(msg.theme || "").trim().toLowerCase();
    if (name) {
      if (/(?:^|[\s_-])(dark|night|onyx|mocha|macchiato|frappe|dracula|nord|abyss|monokai)(?:$|[\s_-])/i.test(name) || name === "claude-warm") {
        return "dark";
      }
      if (/(?:^|[\s_-])(light|day|white|latte|dawn|morandi|meadow|absolutely)(?:$|[\s_-])/i.test(name) || name === "vintage-deep" || name.includes("purewhite")) {
        return "light";
      }
    }
    return null;
  }

  function clearPreloadBodyInlineFallback() {
    const bStyle = document.body?.style;
    if (!bStyle || typeof bStyle.removeProperty !== "function") return;
    for (const p of ["background", "background-color", "color"]) {
      if (bStyle.getPropertyValue?.(p)) bStyle.removeProperty(p);
    }
  }

  function clearInlineHostThemeVars(keepSet = null) {
    const rootStyle = document.documentElement?.style;
    if (!rootStyle || typeof rootStyle.removeProperty !== "function") return;
    for (const k of HOST_THEME_VAR_KEYS) {
      if (!keepSet || !keepSet.has(k)) {
        rootStyle.removeProperty(k);
      }
    }
  }

  function applyThemeMode(mode) {
    if (mode !== "dark" && mode !== "light") return;
    const prevGuard = isApplyingTheme;
    isApplyingTheme = true;
    try {
      clearPreloadBodyInlineFallback();
      const root = document.documentElement;
      if (root.dataset.theme !== mode) {
        root.dataset.theme = mode;
      }
      if (root.style && root.style.colorScheme !== mode) {
        root.style.colorScheme = mode;
      }
    } finally {
      isApplyingTheme = prevGuard;
    }
  }

  function probeBackgroundLuminance(withFallback) {
    const probe = document.createElement("span");
    probe.style.cssText = withFallback
      ? "position:absolute;visibility:hidden;pointer-events:none;color:var(--background, #fafafa)"
      : "position:absolute;visibility:hidden;pointer-events:none;color:var(--background)";
    document.documentElement.appendChild(probe);
    let c = "";
    try {
      c = getComputedStyle(probe)?.color || "";
    } finally {
      probe.remove();
    }
    return parseCssColorLuminance(c);
  }

  function syncHostScheme(explicitMode = null, preserveKeys = null) {
    if (isApplyingTheme) return;
    const forced = explicitMode === "dark" || explicitMode === "light" ? explicitMode : null;
    if (forced) lastExplicitThemeMode = forced;

    const root = document.documentElement;
    const rootCs = typeof getComputedStyle === "function" ? getComputedStyle(root) : null;
    const hasGetProp = typeof rootCs?.getPropertyValue === "function";

    if (!hasGetProp) {
      if (forced) {
        applyThemeMode(forced);
        return;
      }
      const lum = probeBackgroundLuminance(true);
      if (lum !== null) applyThemeMode(lum < 0.5 ? "dark" : "light");
      return;
    }

    const rawBg = (
      rootCs.getPropertyValue("--background") ||
      root.style?.getPropertyValue?.("--background") ||
      ""
    ).trim();

    if (rawBg) {
      const lum = probeBackgroundLuminance(false) ?? parseCssColorLuminance(rawBg);
      if (forced) {
        if (lum !== null && ((forced === "dark" && lum >= 0.5) || (forced === "light" && lum < 0.5))) {
          isApplyingTheme = true;
          try {
            clearInlineHostThemeVars(preserveKeys);
          } finally {
            isApplyingTheme = false;
          }
        }
        applyThemeMode(forced);
        return;
      }
      if (lum !== null) {
        lastExplicitThemeMode = null;
        applyThemeMode(lum < 0.5 ? "dark" : "light");
        return;
      }
    }

    if (forced || lastExplicitThemeMode) {
      applyThemeMode(forced || lastExplicitThemeMode);
      return;
    }

    const cls = `${root.classList?.toString?.() || ""} ${document.body?.classList?.toString?.() || ""}`;
    if (/\b(dark|theme-dark|dark-theme)\b/.test(cls)) {
      applyThemeMode("dark");
      return;
    }
    if (/\b(light|theme-light|light-theme)\b/.test(cls)) {
      applyThemeMode("light");
      return;
    }

    const sysDark = Boolean(window.matchMedia?.("(prefers-color-scheme: dark)")?.matches);
    applyThemeMode(sysDark ? "dark" : "light");
  }

  function handleHostThemeMessage(event) {
    if (window.parent && window.parent !== window && event?.source && event.source !== window.parent) return;
    const msg = event?.data;
    if (!msg || typeof msg !== "object") return;
    // Support both official Sidecar SDK `theme-change` (payload envelope `{ payload: { cssVariables } }`)
    // and Chuanban private `ag-sidecar-theme` (`{ payload: { cssVariables, themeType, theme } }`).
    // Note: official `theme-change` may omit `themeType`, falling back to luminance until the host's
    // rAF/80ms `ag-sidecar-theme` settle push reconciles any transient polarity mismatch.
    const body = msg.payload && typeof msg.payload === "object" ? msg.payload : msg;
    const isThemeMsg =
      msg.type === "ag-sidecar-theme" ||
      msg.type === "theme-change" ||
      ("cssVariables" in body && ("themeType" in body || "theme" in body));
    if (!isThemeMsg) return;

    const explicitMode = inferThemePolarityFromPayload(body) || inferThemePolarityFromPayload(msg);
    const rawVars = body.cssVariables && typeof body.cssVariables === "object" ? body.cssVariables : null;
    const varEntries = rawVars
      ? Object.entries(rawVars).filter(([k, v]) => {
          if (!k.startsWith("--") || v == null) return false;
          const s = String(v).trim();
          return s !== "" && !/url\s*\(|expression\s*\(|;/i.test(s);
        })
      : [];

    let preserveKeys = null;
    if (varEntries.length > 0 && document.documentElement?.style?.setProperty) {
      const incomingKeys = new Set(varEntries.map(([k]) => k));
      const isFullReplace = incomingKeys.has("--background");
      if (!isFullReplace) preserveKeys = incomingKeys;
      isApplyingTheme = true;
      try {
        if (isFullReplace) {
          clearInlineHostThemeVars(incomingKeys);
        }
        for (const [k, v] of varEntries) {
          document.documentElement.style.setProperty(k, String(v).trim());
        }
      } finally {
        isApplyingTheme = false;
      }
    } else if (rawVars && document.documentElement?.style?.removeProperty) {
      // Explicit empty cssVariables (e.g. switching from custom preset back to Native Light/Dark or patch teardown)
      isApplyingTheme = true;
      try {
        clearInlineHostThemeVars();
      } finally {
        isApplyingTheme = false;
      }
    } else if (explicitMode) {
      syncHostScheme(explicitMode);
      return;
    }

    syncHostScheme(explicitMode, preserveKeys);
  }

  window.addEventListener("message", handleHostThemeMessage);
  syncHostScheme();
  // Request current theme snapshot from host in case panel was opened or reopened after host boot
  try {
    if (window.parent && window.parent !== window && typeof window.parent.postMessage === "function") {
      window.parent.postMessage({ type: "ag-sidecar-theme-request" }, "*");
    }
  } catch {}
  new MutationObserver(() => syncHostScheme()).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["style", "class"],
  });

  function fmtTok(n) {
    const v = Number(n) || 0;
    if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
    if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
    if (v >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
    return String(Math.round(v));
  }

  function fmtUsd(v) {
    const n = Number(v) || 0;
    if (n === 0) return "$0.00";
    if (n < 0.01) return "<$0.01";
    if (n >= 1000) return `$${n.toLocaleString(undefined, { maximumFractionDigits: 1 })}`;
    if (n >= 100) return `$${n.toFixed(1)}`;
    return `$${n.toFixed(2)}`;
  }

  function fmtPct(r) {
    return `${(Math.max(0, Math.min(1, Number(r) || 0)) * 100).toFixed(1)}%`;
  }

  function fmtRelTime(tsSec) {
    if (!tsSec) return "";
    const d = new Date(tsSec * 1000);
    const now = new Date();
    const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    const sameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    if (sameDay) return isEn() ? `Today ${hm}` : `今天 ${hm}`;
    return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${hm}`;
  }

  function calcCacheRate(obj) {
    const inT = Number(obj?.input ?? obj?.inputTokens ?? obj?.inputWithSubagents ?? 0);
    const cT = Number(obj?.cacheRead ?? obj?.cacheReadTokens ?? obj?.cacheReadWithSubagents ?? 0);
    return inT + cT > 0 ? cT / (inT + cT) : null;
  }

  function getMetricVal(obj, isConvWithSub = false) {
    if (!obj) return 0;
    if (isConvWithSub) {
      if (state.metric === "weighted") return obj.weightedWithSubagents ?? obj.weighted ?? 0;
      if (state.metric === "total") return obj.totalWithSubagents ?? obj.total ?? 0;
      if (state.metric === "billable") return obj.billableWithSubagents ?? obj.billable ?? 0;
      if (state.metric === "calls") return obj.callsWithSubagents ?? obj.calls ?? 0;
    }
    if (state.metric === "weighted") return obj.weighted ?? obj.weightedTokens ?? 0;
    if (state.metric === "total") return obj.total ?? obj.totalTokens ?? 0;
    if (state.metric === "billable") return obj.billable ?? obj.billableTokens ?? 0;
    if (state.metric === "calls") return obj.calls ?? 0;
    return obj.weighted ?? 0;
  }

  function fmtMetricVal(val) {
    if (state.metric === "calls") {
      return isEn() ? `${Math.round(val).toLocaleString()} calls` : `${Math.round(val).toLocaleString()} 次`;
    }
    return fmtTok(val);
  }

  function displayPoolName(pool) {
    if (pool === "Claude") return t().claudePoolDisplay;
    return pool;
  }

  function applyStaticI18n() {
    const s = t();
    document.documentElement.lang = isEn() ? "en" : "zh-CN";
    document.title = s.title;
    $("brand-title").textContent = s.title;
    const brandSub = $("brand-sub");
    brandSub.textContent = s.sub;
    if (s.subTip) brandSub.title = s.subTip;
    $("trend-title").textContent = s.trendTitle;
    $("legend-less").textContent = s.legendLess;
    $("legend-more").textContent = s.legendMore;
    $("leg-in").textContent = s.legIn;
    $("leg-cache").textContent = s.legCache;
    $("leg-out").textContent = s.legOut;
    $("footer-disclaimer").textContent = s.footerDisclaimer;
    $("refresh-btn").setAttribute("aria-label", s.refreshTipTitle);
    const qLbl = $("quota-toggle-label");
    if (qLbl) qLbl.textContent = s.quotaBtnLabel;

    document.querySelectorAll("#range-group .seg-btn").forEach((b) => {
      const k = b.dataset.range;
      if (s.rangeLabels[k]) b.textContent = s.rangeLabels[k];
    });
    document.querySelectorAll("#metric-group .seg-btn").forEach((b) => {
      const k = b.dataset.metric;
      if (s.metricLabels[k]) b.textContent = s.metricLabels[k];
    });
    document.querySelectorAll("#daily-mode-group .seg-btn").forEach((b) => {
      b.textContent = b.dataset.dmode === "heatmap" ? s.dmodeHeatmap : s.dmodeBars;
    });
    document.querySelectorAll(".tabs .tab-btn").forEach((b) => {
      const k = b.dataset.tab;
      if (s.tabs[k]) b.textContent = s.tabs[k];
    });
    $("heatmap-weekdays").innerHTML = s.weekdays.map((w) => `<span class="hm-wday">${w}</span>`).join("");
  }

  async function apiGet(urlPath) {
    const f = window.sidecar?.fetch ? window.sidecar.fetch.bind(window.sidecar) : fetch;
    const res = await f(urlPath, { method: "GET" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  function renderScopeControls(containers) {
    const s = t();
    const list = (containers || []).filter((c) => (c.dbCount || 0) > 0);
    const scopeGroup = $("scope-group");
    const singleTag = $("single-scope-tag");
    if (list.length <= 1) {
      scopeGroup.classList.add("hidden");
      if (list.length === 1) {
        const only = list[0];
        const lbl = s.scopeLabels[only.id] || only.label;
        singleTag.textContent = isEn() ? `${lbl} · ${only.dbCount} DBs` : `${lbl} · ${only.dbCount} 库`;
        singleTag.classList.remove("hidden");
      } else {
        singleTag.classList.add("hidden");
      }
      return;
    }
    singleTag.classList.add("hidden");
    scopeGroup.classList.remove("hidden");
    const map = new Map(list.map((c) => [c.id, c.dbCount]));
    const stb = map.get("stable") || 0;
    const ins = map.get("insiders") || 0;
    const cli = map.get("cli") || 0;
    const counts = { all: stb + ins + cli, stable: stb, insiders: ins, cli };
    scopeGroup.querySelectorAll(".seg-btn").forEach((btn) => {
      const sc = btn.dataset.scope;
      const n = counts[sc] ?? 0;
      const visible = sc === "all" || (sc !== "app" && n > 0);
      btn.textContent = `${s.scopeLabels[sc] || sc} (${n})`;
      btn.classList.toggle("hidden", !visible);
      btn.classList.toggle("active", sc === state.scope);
    });
  }

  function getSortedDates() {
    return [...state.dates].sort();
  }

  function toUtcDayIndex(ymd) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
    if (!m) return NaN;
    return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000);
  }

  function fmtMonthDay(ymd) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
    if (!m) return ymd;
    return `${Number(m[2])}/${Number(m[3])}`;
  }

  function formatSelectedDatesSummary(sortedDates, en = false) {
    if (!sortedDates.length) return "";
    const ranges = [];
    let start = sortedDates[0];
    let prev = sortedDates[0];
    let prevIdx = toUtcDayIndex(prev);

    for (let i = 1; i < sortedDates.length; i++) {
      const cur = sortedDates[i];
      const curIdx = toUtcDayIndex(cur);
      if (curIdx === prevIdx + 1) {
        prev = cur;
        prevIdx = curIdx;
      } else {
        ranges.push(start === prev ? fmtMonthDay(start) : `${fmtMonthDay(start)}–${fmtMonthDay(prev)}`);
        start = cur;
        prev = cur;
        prevIdx = curIdx;
      }
    }
    ranges.push(start === prev ? fmtMonthDay(start) : `${fmtMonthDay(start)}–${fmtMonthDay(prev)}`);
    return ranges.join(en ? ", " : "、");
  }

  function renderActiveFilters() {
    const bar = $("active-filters-bar");
    const s = t();
    const en = isEn();
    const chips = [];
    const sortedDates = getSortedDates();
    if (sortedDates.length > 0) {
      const summary = formatSelectedDatesSummary(sortedDates, en);
      const prefix = en ? (sortedDates.length > 1 ? "Dates: " : "Date: ") : "日期：";
      const fullTip = en
        ? `${sortedDates.length} day(s) selected: ${sortedDates.join(", ")}`
        : `已选 ${sortedDates.length} 天：${sortedDates.join("、")}`;
      chips.push({ kind: "date", label: `${prefix}${summary}`, title: fullTip });
    }
    if (state.pool) {
      chips.push({ kind: "pool", label: en ? `Pool: ${displayPoolName(state.pool)}` : `配额池：${displayPoolName(state.pool)}` });
    }
    if (state.model) {
      chips.push({ kind: "model", label: en ? `Model: ${state.model}` : `模型：${state.model}` });
    }
    if (state.project) {
      chips.push({ kind: "project", label: en ? `Project: ${state.projectName || state.project}` : `项目：${state.projectName || state.project}` });
    }
    if (chips.length === 0) {
      bar.classList.add("hidden");
      bar.innerHTML = "";
      return;
    }
    bar.classList.remove("hidden");
    const clearLbl = chips.length > 1 ? s.clearFilters : s.clearFilter;
    bar.innerHTML =
      `<span class="filters-bar-label">${esc(s.activeFiltersLabel)}</span>` +
      chips
        .map(
          (c) =>
            `<button type="button" class="filter-chip" data-clear-filter="${c.kind}"${c.title ? ` title="${esc(c.title)}"` : ""}><span>${esc(c.label)}</span><span aria-hidden="true">×</span></button>`
        )
        .join("") +
      `<button type="button" class="filter-chip-clear" data-clear-filter="all">${esc(clearLbl)}</button>`;
  }

  function renderSpotlight(cur) {
    const el = $("current-conv-section");
    if (!cur) {
      el.classList.add("hidden");
      return;
    }
    el.classList.remove("hidden");
    const hitRate = calcCacheRate(cur);
    const subCnt = cur.subagents?.length || 0;
    const en = isEn();
    el.innerHTML = `
      <div class="spotlight-head">
        <span class="spotlight-tag">${esc(t().spotlightTag)}</span>
        <span class="spotlight-model mono">${esc(cur.topModel || "—")}</span>
      </div>
      <div class="spotlight-title" title="${esc(cur.title)}">${esc(cur.title)}</div>
      <div class="spotlight-metrics mono">
        <span>${en ? "Equiv." : "等效"} <strong>${fmtTok(cur.weighted)}</strong></span>
        <span>${en ? "Total" : "总计"} <strong>${fmtTok(cur.total)}</strong></span>
        <span>${en ? "Cache" : "缓存命中"} <strong>${hitRate !== null ? fmtPct(hitRate) : "--"}</strong></span>
        <span>${en ? "Out" : "输出"} <strong>${fmtTok(cur.output)}</strong></span>
        <span>${en ? "≈ API" : "参考估价"} <strong>≈${fmtUsd(cur.costUsd)}</strong></span>
        ${subCnt > 0 ? `<span>${en ? "Subagents" : "子 Agent"} <strong>${subCnt}</strong></span>` : ""}
      </div>
    `;
  }

  function renderKpis(kpi) {
    const s = t();
    const en = isEn();
    const primaryVal = getMetricVal(kpi);
    const primaryStr = state.metric === "calls" ? Math.round(primaryVal).toLocaleString() : fmtTok(primaryVal);
    const rate = kpi.cacheHitRate || 0;
    const rateTone = kpi.inputTokens + kpi.cacheReadTokens === 0 ? "" : rate >= 0.7 ? "good" : rate >= 0.4 ? "warn" : "low";
    const peak = kpi.peakDay;
    const peakValStr = peak ? fmtMetricVal(getMetricVal(peak)) : "--";
    const peakLine = peak
      ? en
        ? `Peak <strong>${esc(peakValStr)}</strong> (${esc(peak.date)})`
        : `峰值 <strong>${esc(peakValStr)}</strong>（${esc(peak.date)}）`
      : en
        ? "No peak recorded"
        : "暂无单日峰值";

    const badge = $("pricing-badge");
    if (kpi.customPricingActive) {
      badge.textContent = s.customPricingBadge;
      badge.classList.remove("hidden");
    } else {
      badge.classList.add("hidden");
    }

    $("kpi-grid").innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">
          <span>${esc(s.metricKpiTitles[state.metric] || s.metricKpiTitles.weighted)}</span>
          <span class="kpi-help-dot" data-tip-kind="metric" data-metric="${state.metric}">?</span>
        </div>
        <div class="kpi-main-row">
          <div class="kpi-value mono">
            <span>${esc(primaryStr)}</span>
            ${state.metric === "calls" ? `<span class="kpi-value-unit">${en ? "calls" : "次"}</span>` : ""}
          </div>
          <div class="kpi-cost-pill" data-tip-kind="kpi-cost">
            <span class="kpi-cost-pill-lbl">${esc(s.kpiCostPillLbl)}</span>
            <span class="kpi-cost-pill-val mono">≈ ${fmtUsd(kpi.costUsd)}</span>
          </div>
        </div>
        <div class="kpi-meta mono">${
          en
            ? `In <strong>${fmtTok(kpi.inputTokens)}</strong> · Cache <strong>${fmtTok(kpi.cacheReadTokens)}</strong> · Out <strong>${fmtTok(kpi.outputTokens)}</strong>`
            : `新入 <strong>${fmtTok(kpi.inputTokens)}</strong> · 缓读 <strong>${fmtTok(kpi.cacheReadTokens)}</strong> · 输出 <strong>${fmtTok(kpi.outputTokens)}</strong>`
        }</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">
          <span>${esc(s.kpiCacheTitle)}</span>
          <span class="kpi-help-dot" data-tip-kind="kpi-cache">?</span>
        </div>
        <div class="kpi-value mono" data-tone="${rateTone}">${
          kpi.inputTokens + kpi.cacheReadTokens > 0 ? fmtPct(rate) : "--"
        }</div>
        <div class="kpi-meta mono">${
          en
            ? `Total In <strong>${fmtTok(kpi.inputTokens + kpi.cacheReadTokens)}</strong> · Think <strong>${fmtTok(kpi.thinkingTokens)}</strong>`
            : `总输入 <strong>${fmtTok(kpi.inputTokens + kpi.cacheReadTokens)}</strong> · 思考 <strong>${fmtTok(kpi.thinkingTokens)}</strong>`
        }</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label"><span>${esc(s.kpiActiveTitle)}</span></div>
        <div class="kpi-value mono">
          <span>${kpi.activeDays}</span>
          <span class="kpi-value-unit">/ ${en ? `${kpi.windowDays}d` : `${kpi.windowDays} 天`}</span>
        </div>
        <div class="kpi-meta mono">${peakLine}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label"><span>${esc(s.kpiScopeTitle)}</span></div>
        <div class="kpi-value mono">
          <span>${kpi.conversations.toLocaleString()}</span>
          <span class="kpi-value-unit">${en ? "sessions" : "主会话"}</span>
        </div>
        <div class="kpi-meta mono">${
          en
            ? `<strong>${kpi.projectCount}</strong> projects · <strong>${kpi.subagentConversations}</strong> subagents · <strong>${kpi.calls.toLocaleString()}</strong> calls`
            : `覆盖 <strong>${kpi.projectCount}</strong> 项目 · <strong>${kpi.subagentConversations}</strong> 子 Agent · <strong>${kpi.calls.toLocaleString()}</strong> 次调用`
        }</div>
      </div>
    `;
  }

  function renderDailyTrend(items, kpi) {
    const en = isEn();
    const hasSelectedDates = state.dates.size > 0;
    const byDate = new Map((items || []).map((d) => [d.date, d]));
    dayRecordByDate = new Map();

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const start = new Date(today);
    start.setDate(start.getDate() - 181 - start.getDay());

    const weeks = [];
    const allDays = [];
    let maxVal = 0;
    const cur = new Date(start);
    let currentWeek = new Array(7).fill(null);

    while (cur <= today) {
      const y = cur.getFullYear();
      const m = cur.getMonth() + 1;
      const dd = cur.getDate();
      const dow = cur.getDay();
      const key = `${y}-${String(m).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
      const rec = byDate.get(key) || {
        date: key,
        total: 0,
        weighted: 0,
        billable: 0,
        input: 0,
        cacheRead: 0,
        output: 0,
        thinking: 0,
        calls: 0,
        costUsd: 0,
        topProject: "",
        inRange: hasSelectedDates ? state.dates.has(key) : state.range === "all",
      };
      const val = getMetricVal(rec);
      if (val > maxVal) maxVal = val;
      const cellRec = { ...rec, month: m, dayOfMonth: dd, metricVal: val };
      dayRecordByDate.set(key, cellRec);
      allDays.push(cellRec);
      currentWeek[dow] = cellRec;
      if (dow === 6) {
        weeks.push(currentWeek);
        currentWeek = new Array(7).fill(null);
      }
      cur.setDate(cur.getDate() + 1);
    }
    if (currentWeek.some(Boolean)) weeks.push(currentWeek);

    const active26w = allDays.filter((d) => d.calls > 0).length;
    $("heatmap-sub").textContent =
      state.dailyMode === "heatmap"
        ? en
          ? `Last 26 weeks (${active26w} active days · click cells to toggle multi-date filter)`
          : `近 26 周共活跃 ${active26w} 天（高亮当前时间窗 · 点击方格可多选日期筛选）`
        : en
          ? "Last 14 local days (click bars to toggle multi-date filter)"
          : "最近 14 个自然日明细（点击柱条可多选日期筛选）";

    $("heatmap-streak").textContent = en
      ? `Streak: ${kpi.streakDays || 0}d · Peak (26w): ${fmtMetricVal(maxVal)}`
      : `连续活跃 ${kpi.streakDays || 0} 天 · 26 周峰值 ${fmtMetricVal(maxVal)}`;

    const monthsShort = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    let lastMonth = -1;
    const monthsHtml = [];
    const colsHtml = [];

    for (const wk of weeks) {
      const firstDay = wk.find(Boolean);
      let mLbl = "";
      if (firstDay && firstDay.month !== lastMonth) {
        mLbl = en ? monthsShort[(firstDay.month - 1) % 12] : `${firstDay.month}月`;
        lastMonth = firstDay.month;
      }
      monthsHtml.push(`<span class="hm-month-lbl">${mLbl}</span>`);

      const cellsHtml = wk
        .map((d) => {
          if (!d) return `<i class="hm-pad"></i>`;
          let lv = 0;
          if (d.metricVal > 0 && maxVal > 0) {
            const r = d.metricVal / maxVal;
            lv = r > 0.72 ? 4 : r > 0.42 ? 3 : r > 0.16 ? 2 : 1;
          }
          const isSelected = state.dates.has(d.date);
          const cls = [
            "hm-cell",
            `lv-${lv}`,
            isSelected ? "selected" : "",
            hasSelectedDates ? (!isSelected ? "unselected-dim" : "") : !d.inRange ? "out-range" : "",
          ]
            .filter(Boolean)
            .join(" ");
          return `<i class="${cls}" data-hm-date="${d.date}" data-tip-kind="day" aria-pressed="${isSelected}"></i>`;
        })
        .join("");
      colsHtml.push(`<div class="hm-col">${cellsHtml}</div>`);
    }

    $("heatmap-months").innerHTML = monthsHtml.join("");
    $("heatmap-grid").innerHTML = colsHtml.join("");

    // Last 14 days bar chart
    const last14 = allDays.slice(-14);
    const max14 = Math.max(1, ...last14.map((d) => d.metricVal));
    $("bars-chart").innerHTML = last14
      .map((d) => {
        const pct = d.metricVal > 0 ? Math.max(5, Math.round((d.metricVal / max14) * 100)) : 2;
        const isSelected = state.dates.has(d.date);
        const cls = [
          "day-bar-col",
          isSelected ? "selected" : "",
          hasSelectedDates && !isSelected ? "unselected-dim" : "",
        ]
          .filter(Boolean)
          .join(" ");
        return `
          <div class="${cls}" data-hm-date="${d.date}" data-tip-kind="day" aria-pressed="${isSelected}">
            <div class="day-bar-track">
              <div class="day-bar-fill" style="height:${pct}%"></div>
            </div>
            <span class="day-bar-lbl mono">${String(d.dayOfMonth).padStart(2, "0")}</span>
          </div>
        `;
      })
      .join("");

    $("heatmap-wrap").classList.toggle("hidden", state.dailyMode !== "heatmap");
    $("bars-wrap").classList.toggle("hidden", state.dailyMode !== "bars");
  }

  function renderStackedBarHtml(row, maxMetric) {
    const val = getMetricVal(row);
    const outerPct = maxMetric > 0 ? Math.max(2, (val / maxMetric) * 100) : 0;
    const sumTok = Math.max(1, (row.input || 0) + (row.cacheRead || 0) + (row.output || 0));
    const inPct = ((row.input || 0) / sumTok) * outerPct;
    const cachePct = ((row.cacheRead || 0) / sumTok) * outerPct;
    const outPct = Math.max(0, outerPct - inPct - cachePct);
    return `
      <div class="bar-track">
        <div class="bar-seg-in" style="width:${inPct.toFixed(2)}%"></div>
        <div class="bar-seg-cache" style="width:${cachePct.toFixed(2)}%"></div>
        <div class="bar-seg-out" style="width:${outPct.toFixed(2)}%"></div>
      </div>
    `;
  }

  function renderTabToolbar() {
    const tb = $("tab-toolbar");
    const s = t();
    const en = isEn();

    if (state.tab === "models") {
      tb.classList.remove("hidden");
      tb.innerHTML = `
        <div id="model-group-toggle" class="segmented compact" role="group">
          <button type="button" class="seg-btn${state.modelGroup === "models" ? " active" : ""}" data-mgroup="models">${esc(s.modelGroupModels)}</button>
          <button type="button" class="seg-btn${state.modelGroup === "pools" ? " active" : ""}" data-mgroup="pools">${esc(s.modelGroupPools)}</button>
        </div>
        <span class="col-hint">${en ? "Click a row to cross-filter · hover for API rates" : "点击行可联动筛选 · 悬停查看单价与构成"}</span>
      `;
      return;
    }

    if (state.tab === "scenarios") {
      tb.classList.add("hidden");
      tb.innerHTML = "";
      return;
    }

    if (state.tab === "projects" || state.tab === "conversations") {
      const isProj = state.tab === "projects";
      const curSort = isProj ? state.projectSort : state.convSort;
      const sortOpts = isProj
        ? [
            ["metric", s.sortMetric],
            ["cost", s.sortCost],
            ["lowCache", s.sortLowCache],
            ["convs", s.sortConvs],
          ]
        : [
            ["metric", s.sortMetric],
            ["recent", s.sortRecent],
            ["cost", s.sortCost],
            ["lowCache", s.sortLowCache],
          ];
      tb.classList.remove("hidden");
      tb.innerHTML = `
        <div class="search-box">
          <input
            id="ag-ta-search-input"
            class="search-input"
            type="text"
            value="${esc(state.searchQuery)}"
            placeholder="${esc(isProj ? s.searchProjPlaceholder : s.searchConvPlaceholder)}"
            autocomplete="off"
          />
          <button
            type="button"
            id="ag-ta-search-clear"
            class="search-clear-btn${state.searchQuery ? "" : " hidden"}"
            aria-label="Clear"
          >×</button>
        </div>
        <select id="ag-ta-sort-select" class="sort-select">
          ${sortOpts.map(([v, lbl]) => `<option value="${v}"${curSort === v ? " selected" : ""}>${esc(lbl)}</option>`).join("")}
        </select>
      `;
      const input = $("ag-ta-search-input");
      const clearBtn = $("ag-ta-search-clear");
      input?.addEventListener("input", (e) => {
        const val = e.target.value;
        clearBtn?.classList.toggle("hidden", !val);
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(() => {
          state.searchQuery = val;
          renderTabPanelOnly();
        }, 80);
      });
      clearBtn?.addEventListener("click", () => {
        state.searchQuery = "";
        if (input) {
          input.value = "";
          input.focus();
        }
        clearBtn.classList.add("hidden");
        renderTabPanelOnly();
      });
      $("ag-ta-sort-select")?.addEventListener("change", (e) => {
        if (isProj) state.projectSort = e.target.value;
        else state.convSort = e.target.value;
        renderTabPanelOnly();
      });
    }
  }

  function renderTabPanelOnly() {
    const d = state.data;
    const panel = $("tab-panel");
    const s = t();
    const en = isEn();
    if (!d) return;

    modelRecordByName = new Map();
    for (const m of d.models || []) modelRecordByName.set(m.model, m);

    if (state.tab === "models") {
      const pools = [...(d.pools || [])].sort((a, b) => getMetricVal(b) - getMetricVal(a));
      const poolsHtml =
        pools.length > 0
          ? `<div class="pool-pills">${pools
              .map((p) => {
                const isClaude = p.pool === "Claude";
                const active = state.pool === p.pool ? " active" : "";
                return `<button type="button" class="pool-pill${active}" data-filter-pool="${esc(p.pool)}"${
                  isClaude ? ' data-tip-kind="claude-pool"' : ""
                }><span>${esc(displayPoolName(p.pool))}</span><strong class="mono">${fmtMetricVal(
                  getMetricVal(p)
                )}</strong><span class="pool-pill-cost mono">≈${fmtUsd(p.costUsd)}</span></button>`;
              })
              .join("")}</div>`
          : "";

      const rows =
        state.modelGroup === "pools"
          ? pools
          : [...(d.models || [])].sort((a, b) => getMetricVal(b) - getMetricVal(a));

      if (rows.length === 0) {
        panel.innerHTML = poolsHtml + `<div class="empty">${esc(s.empty)}</div>`;
        return;
      }

      const sumVal = Math.max(1, rows.reduce((acc, r) => acc + getMetricVal(r), 0));
      const maxVal = Math.max(1, ...rows.map((r) => getMetricVal(r)));

      const listHtml = `<div class="bar-list">${rows
        .map((r) => {
          const isPoolRow = state.modelGroup === "pools";
          const name = isPoolRow ? displayPoolName(r.pool) : r.model;
          const val = getMetricVal(r);
          const share = fmtPct(val / sumVal);
          const hit = calcCacheRate(r);
          const isSelected = isPoolRow ? state.pool === r.pool : state.model === r.model;
          const isClaudePool = r.pool === "Claude";
          const poolBadge = !isPoolRow
            ? `<span class="pool-tag${isClaudePool ? " shared-pool" : ""}"${
                isClaudePool ? ' data-tip-kind="claude-pool"' : ""
              }>${esc(displayPoolName(r.pool))}</span>`
            : "";
          const dataAttr = isPoolRow
            ? `data-filter-pool="${esc(r.pool)}"${isClaudePool ? ' data-tip-kind="claude-pool"' : ""}`
            : `data-filter-model="${esc(r.model)}" data-tip-kind="model" data-model-name="${esc(r.model)}"`;
          return `
            <div class="bar-item clickable${isSelected ? " selected" : ""}" ${dataAttr}>
              <div class="bar-head">
                <div class="bar-name-wrap">
                  <span class="bar-name" title="${esc(name)}">${esc(name)}</span>
                  ${poolBadge}
                </div>
                <div class="bar-stats mono">
                  <strong>${fmtMetricVal(val)}</strong>
                  <span class="cost-val">≈${fmtUsd(r.costUsd)}</span>
                  <span>${share}</span>
                </div>
              </div>
              ${renderStackedBarHtml(r, maxVal)}
              <div class="bar-sub mono">
                <span>${en ? `${r.calls.toLocaleString()} calls` : `${r.calls.toLocaleString()} 次调用`} · ${
                  en ? "Cache" : "命中"
                } ${hit !== null ? fmtPct(hit) : "--"}</span>
                <span>${en ? "In" : "入"} ${fmtTok(r.input)} / ${en ? "Cache" : "缓"} ${fmtTok(r.cacheRead)} / ${
                  en ? "Out" : "出"
                } ${fmtTok(r.output)}</span>
              </div>
            </div>
          `;
        })
        .join("")}</div>`;

      panel.innerHTML = poolsHtml + listHtml;
      return;
    }

    if (state.tab === "scenarios") {
      const rows = [...(d.scenarios || [])].sort((a, b) => getMetricVal(b) - getMetricVal(a));
      if (rows.length === 0) {
        panel.innerHTML = `<div class="empty">${esc(s.empty)}</div>`;
        return;
      }
      const sumVal = Math.max(1, rows.reduce((acc, r) => acc + getMetricVal(r), 0));
      const maxVal = Math.max(1, ...rows.map((r) => getMetricVal(r)));
      panel.innerHTML = `<div class="bar-list">${rows
        .map((r) => {
          const val = getMetricVal(r);
          const hit = calcCacheRate(r);
          return `
            <div class="bar-item">
              <div class="bar-head">
                <div class="bar-name-wrap">
                  <span class="bar-name">${esc(s.scenarios[r.scenario] || r.scenario)}</span>
                </div>
                <div class="bar-stats mono">
                  <strong>${fmtMetricVal(val)}</strong>
                  <span class="cost-val">≈${fmtUsd(r.costUsd)}</span>
                  <span>${fmtPct(val / sumVal)}</span>
                </div>
              </div>
              ${renderStackedBarHtml(r, maxVal)}
              <div class="bar-sub mono">
                <span>${en ? `${r.calls.toLocaleString()} calls` : `${r.calls.toLocaleString()} 次调用`} · ${
                  en ? "Cache" : "命中"
                } ${hit !== null ? fmtPct(hit) : "--"}</span>
                <span>${en ? "In" : "入"} ${fmtTok(r.input)} / ${en ? "Cache" : "缓"} ${fmtTok(r.cacheRead)} / ${
                  en ? "Out" : "出"
                } ${fmtTok(r.output)}</span>
              </div>
            </div>
          `;
        })
        .join("")}</div>`;
      return;
    }

    if (state.tab === "projects") {
      const q = state.searchQuery.trim().toLowerCase();
      let rows = [...(d.projects || [])];
      if (q) {
        rows = rows.filter(
          (p) =>
            String(p.name || "").toLowerCase().includes(q) ||
            String(p.path || "").toLowerCase().includes(q)
        );
      }
      rows.sort((a, b) => {
        if (state.projectSort === "cost") return b.costUsd - a.costUsd;
        if (state.projectSort === "convs") return b.conversations - a.conversations;
        if (state.projectSort === "lowCache") {
          return (calcCacheRate(a) ?? 2) - (calcCacheRate(b) ?? 2);
        }
        return getMetricVal(b) - getMetricVal(a);
      });
      if (rows.length === 0) {
        panel.innerHTML = `<div class="empty">${esc(s.empty)}</div>`;
        return;
      }
      const sumVal = Math.max(1, rows.reduce((acc, r) => acc + getMetricVal(r), 0));
      const maxVal = Math.max(1, ...rows.map((r) => getMetricVal(r)));
      panel.innerHTML = `<div class="bar-list">${rows
        .map((p) => {
          const val = getMetricVal(p);
          const hit = calcCacheRate(p);
          const isSel = state.project === p.key;
          return `
            <div class="bar-item clickable${isSel ? " selected" : ""}" data-filter-project="${esc(p.key)}" data-project-name="${esc(p.name)}">
              <div class="bar-head">
                <div class="bar-name-wrap">
                  <span class="bar-name" title="${esc(p.path || p.name)}">${esc(p.name)}</span>
                </div>
                <div class="bar-stats mono">
                  <strong>${fmtMetricVal(val)}</strong>
                  <span class="cost-val">≈${fmtUsd(p.costUsd)}</span>
                  <span>${fmtPct(val / sumVal)}</span>
                </div>
              </div>
              ${renderStackedBarHtml(p, maxVal)}
              <div class="bar-sub mono">
                <span>${en ? `${p.conversations} sessions · ${p.calls} calls` : `${p.conversations} 会话 · ${p.calls} 次调用`} · ${
                  en ? "Cache" : "命中"
                } ${hit !== null ? fmtPct(hit) : "--"}</span>
                ${p.path ? `<span class="bar-sub-path" title="${esc(p.path)}">${esc(p.path)}</span>` : ""}
              </div>
            </div>
          `;
        })
        .join("")}</div>`;
      return;
    }

    if (state.tab === "conversations") {
      const q = state.searchQuery.trim().toLowerCase();
      let list = [...(d.topConversations || [])];
      if (q) {
        list = list.filter(
          (c) =>
            String(c.title || "").toLowerCase().includes(q) ||
            String(c.project || "").toLowerCase().includes(q) ||
            String(c.topModel || "").toLowerCase().includes(q) ||
            String(c.container || "").toLowerCase().includes(q)
        );
      }
      list.sort((a, b) => {
        if (state.convSort === "recent") return (b.lastTs || 0) - (a.lastTs || 0);
        if (state.convSort === "cost") return (b.costWithSubagents || 0) - (a.costWithSubagents || 0);
        if (state.convSort === "lowCache") {
          return (calcCacheRate(a) ?? 2) - (calcCacheRate(b) ?? 2);
        }
        return getMetricVal(b, true) - getMetricVal(a, true);
      });
      if (list.length === 0) {
        panel.innerHTML = `<div class="empty">${esc(s.empty)}</div>`;
        return;
      }
      const curId = d.currentConversation?.id || "";
      const multiScope = (d.containers || []).filter((x) => (x.dbCount || 0) > 0).length > 1;
      panel.innerHTML = `<div class="conv-list">${list
        .map((c) => {
          const hasKids = c.subagents && c.subagents.length > 0;
          const expanded = state.expandedConvs.has(c.id);
          const subCnt = hasKids ? c.subagents.filter((x) => !x.isSideQuestion).length : 0;
          const btwCnt = hasKids ? c.subagents.filter((x) => x.isSideQuestion).length : 0;
          const kidsLabel = en
            ? [subCnt > 0 ? `${subCnt} subagent(s)` : "", btwCnt > 0 ? `${btwCnt} /btw` : ""].filter(Boolean).join(" · ")
            : [subCnt > 0 ? `${subCnt} 个子 Agent` : "", btwCnt > 0 ? `${btwCnt} 条支线 (/btw)` : ""].filter(Boolean).join(" · ");
          const hit = calcCacheRate(c);
          const relTime = fmtRelTime(c.lastTs);
          const srcBadge =
            c.container === "cli"
              ? `<span class="conv-src-badge is-cli">CLI</span>`
              : multiScope && state.scope === "all" && c.container === "insiders"
                ? `<span class="conv-src-badge">${en ? "Insiders" : "预览版"}</span>`
                : "";
          const subHtml =
            hasKids && expanded
              ? `<div class="sub-list">${c.subagents
                  .map(
                    (sub) => `
                  <div class="sub-item">
                    <span class="sub-item-name" title="${esc(sub.title)}">↳ ${esc(
                      sub.subagentType ? `[${sub.subagentType}] ` : ""
                    )}${esc(sub.title)}</span>
                    <span class="mono">${fmtMetricVal(getMetricVal(sub))} · ≈${fmtUsd(sub.costUsd)}</span>
                  </div>`
                  )
                  .join("")}</div>`
              : "";
          return `
            <div class="conv-row${curId && curId === c.id ? " is-current" : ""}">
              <div class="conv-main">
                <div class="conv-title-wrap">
                  <div class="conv-title" title="${esc(c.title)}">${esc(c.title)}</div>
                  <div class="conv-sub">
                    ${srcBadge}
                    <span>${esc(c.project)}</span>
                    <span>·</span>
                    <span class="mono">${esc(c.topModel)}</span>
                    ${hit !== null ? `<span>·</span><span class="mono">${en ? "Cache" : "命中"} ${fmtPct(hit)}</span>` : ""}
                    ${relTime ? `<span>·</span><span class="mono">${esc(relTime)}</span>` : ""}
                  </div>
                </div>
                <div class="conv-nums mono">
                  <strong>${fmtMetricVal(getMetricVal(c, true))}</strong>
                  <span class="cost-val">≈${fmtUsd(c.costWithSubagents)}</span>
                </div>
              </div>
              ${
                hasKids
                  ? `<button type="button" class="sub-toggle" data-toggle-conv="${esc(c.id)}">${
                      expanded ? (en ? "▾ Hide" : "▾ 收起") : (en ? "▸ Show" : "▸ 展开")
                    } ${esc(kidsLabel)}</button>${subHtml}`
                  : ""
              }
            </div>
          `;
        })
        .join("")}</div>`;
    }
  }

  // --- Official On-Demand Quota Zone (`agy usage --json`) ---
  function fmtQuotaCountdown(resetSec, en, remainingFraction = null) {
    if (!resetSec) {
      if (typeof remainingFraction === "number" && remainingFraction >= 0.999) {
        return en ? "Full · Standby" : "满额未计时";
      }
      return "--";
    }
    const diff = Math.max(0, Math.floor(resetSec - Date.now() / 1000));
    if (diff <= 0) return en ? "Resetting" : "待刷新";
    const d = Math.floor(diff / 86400);
    const h = Math.floor((diff % 86400) / 3600);
    const m = Math.floor((diff % 3600) / 60);
    if (d > 0) return en ? `resets in ${d}d ${h}h` : `${d}天${h}小时 后重置`;
    if (h > 0) return en ? `resets in ${h}h ${m}m` : `${h}小时${m}分 后重置`;
    return en ? `resets in ${Math.max(1, m)}m` : `${Math.max(1, m)}分钟 后重置`;
  }

  function computeQuotaPace({ remainingFraction, resetSec, windowSec, nowSec, blockedByWeekly, en }) {
    if (blockedByWeekly) {
      return {
        markerPct: null,
        level: "muted",
        badge: en ? "Paused" : "暂不可用",
        text: en ? "Weekly quota depleted; resumes on weekly reset" : "周额度已用完，需等待周限额重置后恢复",
      };
    }
    if (remainingFraction === null || remainingFraction === undefined) return null;
    const pct = Math.round(remainingFraction * 100);
    if (pct <= 0) {
      return {
        markerPct: null,
        level: "crit",
        badge: en ? "Depleted" : "已用完",
        text: en ? "Waiting for cycle reset" : "本周期额度已耗尽，等待重置",
      };
    }
    if (!resetSec || !windowSec) {
      if (remainingFraction >= 0.999) {
        return {
          markerPct: null,
          level: "ok",
          badge: en ? "Standby" : "满额待命",
          text: en ? "Cycle timer starts on first use" : "尚未使用，首次调用后开始计时",
        };
      }
      return null;
    }
    const remTimeSec = Math.max(0, resetSec - nowSec);
    const timeRemFrac = Math.max(0, Math.min(1, remTimeSec / windowSec));
    const markerPct = Math.round(timeRemFrac * 100);
    const margin = remainingFraction - timeRemFrac;

    if (pct <= 10) {
      return {
        markerPct,
        level: "crit",
        badge: en ? "Low" : "余量紧张",
        text: en ? `Only ${pct}% left before reset` : `仅剩 ${pct}%，建议关注重置倒计时`,
      };
    }
    if (margin >= -0.05) {
      const relZh =
        pct > markerPct
          ? `余量 ${pct}% 领先剩余时间 ${markerPct}%，按当前节奏够用`
          : pct === markerPct
            ? `余量 ${pct}% 与剩余时间 ${markerPct}% 持平，按当前节奏够用`
            : `余量 ${pct}% 接近剩余时间 ${markerPct}%，按当前节奏基本够用`;
      return {
        markerPct,
        level: "ok",
        badge: en ? "On track" : "进度充裕",
        text: en ? `${pct}% quota left vs ${markerPct}% time left` : relZh,
      };
    }
    return {
      markerPct,
      level: pct <= 25 || margin < -0.22 ? "warn" : "ok",
      badge: pct <= 25 || margin < -0.22 ? (en ? "Burning fast" : "消耗偏快") : en ? "Slightly fast" : "略快于时间",
      text: en
        ? `${pct}% quota left vs ${markerPct}% time left`
        : `余量 ${pct}% 低于剩余时间 ${markerPct}%，可结合下方明细排查高耗会话`,
    };
  }

  function updateQuotaTopbarButton() {
    const btn = $("quota-toggle-btn");
    if (!btn) return;
    btn.setAttribute("data-active", state.quotaOpen ? "1" : "0");
    btn.setAttribute("aria-expanded", state.quotaOpen ? "true" : "false");

    const groups = state.quotaResp?.quota?.groups || [];
    let minPct = null;
    for (const g of groups) {
      for (const b of g.buckets || []) {
        if (typeof b.remainingFraction === "number") {
          const p = Math.round(b.remainingFraction * 100);
          if (minPct === null || p < minPct) minPct = p;
        }
      }
    }
    if (minPct === null) {
      btn.removeAttribute("data-lvl");
    } else if (minPct <= 10) {
      btn.setAttribute("data-lvl", "crit");
    } else if (minPct <= 25) {
      btn.setAttribute("data-lvl", "warn");
    } else {
      btn.setAttribute("data-lvl", "ok");
    }
  }

  function formatQuotaErrorMsg(resp, en) {
    const code = resp?.errorCode || "";
    if (code === "cli_not_found") {
      return en
        ? "Official `agy` CLI not found on PATH. Install Antigravity CLI (>= 1.5.22), or enable the built-in bottom-right indicator in Settings -> Appearance -> Advanced Settings -> Context and quota indicator."
        : "未检测到本机官方 `agy` CLI。请安装 Antigravity CLI（>= 1.5.22），或直接在「设置 → 外观 → 高级设置」开启客户端原生「上下文与配额指示器」圆环。";
    }
    if (code === "cli_outdated") {
      return en
        ? "Installed `agy` CLI is older than 1.5.22 and does not support `agy usage --json`. Run `agy update` to upgrade."
        : "当前 `agy` CLI 版本低于 1.5.22，暂不支持 `agy usage --json`，请在终端执行 `agy update` 升级。";
    }
    if (code === "cli_not_logged_in") {
      return en
        ? "Official `agy` CLI is not signed in yet. Sign in via `agy` or check the built-in bottom-right quota ring."
        : "本机 `agy` CLI 尚未登录账号，请先完成登录，或通过客户端右下角原生圆环查看。";
    }
    if (code === "cli_timeout") {
      return en
        ? "Official `agy usage --json` timed out. Check your network proxy and try again."
        : "调用官方 `agy usage --json` 超时，请检查网络代理后重试。";
    }
    return (en ? "Official CLI query failed: " : "官方 CLI 查询失败：") + (resp?.error || "unknown error");
  }

  function renderQuotaZone() {
    const sec = $("quota-section");
    if (!sec) return;
    const en = isEn();
    updateQuotaTopbarButton();

    // Collapsed & dismissed rest bar -> keep completely hidden until topbar pill is clicked
    if (!state.quotaOpen && state.quotaBarDismissed) {
      sec.classList.add("hidden");
      sec.innerHTML = "";
      return;
    }
    sec.classList.remove("hidden");

    const resp = state.quotaResp;
    const groups = resp?.quota?.groups || [];
    const hasData = Boolean(resp?.hasData && groups.length > 0);

    // Compact 1-line rest bar when collapsed (zero auto-fetching!)
    if (!state.quotaOpen) {
      const stamp = resp?.fetchedAtMs
        ? new Date(resp.fetchedAtMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        : "";
      const summaryPieces = hasData
        ? groups
            .map((g) => {
              const wk = g.buckets.find((b) => b.window === "weekly") || g.buckets[0];
              const pct = wk && typeof wk.remainingFraction === "number" ? `${Math.round(wk.remainingFraction * 100)}%` : "--";
              return `${displayPoolName(g.poolKey)} ${en ? "Wk" : "周"} ${pct}`;
            })
            .join(" · ")
        : "";
      sec.innerHTML =
        `<div class="ta-q-rest-bar">` +
        `  <div class="ta-q-rest-left">` +
        `    <span class="ta-q-rest-title">${en ? "Official Live Quota" : "官方实时配额"}</span>` +
        `    <span class="ta-q-rest-sub">${
          hasData
            ? esc(en ? `${summaryPieces} (snapshot ${stamp})` : `${summaryPieces}（${stamp} 手动快照）`)
            : esc(
                en
                  ? "Optional · Runs official `agy usage --json` only when clicked (0 auto-polling)"
                  : "可选按需 · 仅手动点击时调用官方 agy usage --json（默认纯离线零请求）"
              )
        }</span>` +
        `  </div>` +
        `  <div class="ta-q-rest-actions">` +
        `    <button type="button" class="ta-q-action-btn" data-quota-action="${hasData ? "expand" : "query"}">${
          hasData ? (en ? "Expand" : "展开详情") : en ? "Query Quota" : "查询实时配额"
        }</button>` +
        `    <button type="button" class="ta-q-ghost-btn" data-quota-action="dismiss" aria-label="${en ? "Hide" : "收起"}">${
          en ? "Hide" : "隐藏"
        }</button>` +
        `  </div>` +
        `</div>`;
      return;
    }

    const stamp = resp?.fetchedAtMs
      ? new Date(resp.fetchedAtMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
      : "";
    const bankedTotal = (resp?.quota?.bankedResets || []).reduce((acc, r) => acc + (Number(r.remainingCount) || 0), 0);
    const throttledNote = resp?.throttled && resp?.cooldownRemainingSec
      ? en
        ? ` · cooldown ${resp.cooldownRemainingSec}s`
        : ` · 冷却 ${resp.cooldownRemainingSec}s`
      : "";

    const headerHtml =
      `<div class="ta-q-sec-bar">` +
      `  <div class="ta-q-sec-left">` +
      `    <h2 class="ta-q-sec-title">${en ? "Official Model Pool Quotas" : "官方实时模型池额度"}</h2>` +
      `    <span class="ta-q-sec-sub">${
        en
          ? "Tick = cycle time remaining (bar past tick = on track) · via official agy usage"
          : "竖线 = 周期剩余时间比例（彩条过线即够用）· 数据源：官方 agy usage"
      }</span>` +
      `  </div>` +
      `  <div class="ta-q-sec-right">` +
      (bankedTotal > 0
        ? `<span class="ta-q-banked-pill">${en ? `${bankedTotal} banked resets` : `储备重置券 ${bankedTotal} 次`}</span>`
        : "") +
      (stamp ? `<span class="ta-q-stamp mono">${esc(stamp)}${esc(throttledNote)}</span>` : "") +
      `    <button type="button" class="ta-q-action-btn" data-quota-action="refresh" ${state.quotaLoading ? "disabled" : ""}>${
        state.quotaLoading ? (en ? "Querying…" : "查询中…") : en ? "Refresh" : "刷新配额"
      }</button>` +
      `    <button type="button" class="ta-q-ghost-btn" data-quota-action="collapse">${en ? "Collapse" : "收起"}</button>` +
      `  </div>` +
      `</div>`;

    if (state.quotaLoading && !hasData) {
      sec.innerHTML =
        headerHtml +
        `<div class="ta-q-note"><span>${
          en
            ? "Running official `agy usage --json` once…"
            : "正在按需调用官方 `agy usage --json` 获取实时额度…"
        }</span></div>`;
      return;
    }

    if (!hasData) {
      const isErr = Boolean(resp && resp.ok === false);
      const msg = isErr
        ? formatQuotaErrorMsg(resp, en)
        : en
          ? "Click Refresh to query official account quota once via `agy usage --json`."
          : "点击右上角「刷新配额」按需执行一次官方 `agy usage --json` 查询。";
      sec.innerHTML =
        headerHtml +
        `<div class="ta-q-note ${isErr ? "is-error" : ""}"><span>${esc(msg)}</span></div>`;
      return;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const cardsHtml = groups
      .map((g) => {
        const poolTitle = displayPoolName(g.poolKey);
        const canFilterPool = g.poolKey === "Gemini" || g.poolKey === "Claude" || g.poolKey === "Argon";
        const isPoolActive = canFilterPool && state.pool === g.poolKey;
        const bWk = g.buckets.find((b) => b.window === "weekly");
        const b5h = g.buckets.find((b) => b.window === "5h");
        const extraBuckets = g.buckets.filter((b) => b !== bWk && b !== b5h);
        const isWeeklyExhausted = Boolean(bWk && bWk.remainingFraction !== null && bWk.remainingFraction <= 0);

        const renderBar = (b, label, isWeekly) => {
          if (!b) return "";
          const hasFrac = typeof b.remainingFraction === "number" && Number.isFinite(b.remainingFraction);
          if (!hasFrac && !b.resetSec) return "";
          const pct = hasFrac ? Math.round(b.remainingFraction * 100) : null;
          const locked = !isWeekly && isWeeklyExhausted;
          const lvl = locked ? "locked" : pct === null ? "ok" : pct <= 10 ? "crit" : pct <= 25 ? "warn" : "ok";
          const pctText = locked || pct === null ? "--" : `${pct}%`;
          const resetRight = locked
            ? en
              ? "Weekly 0%"
              : "周额度已用完"
            : fmtQuotaCountdown(b.resetSec, en, b.remainingFraction);
          const pace = hasFrac
            ? computeQuotaPace({
                remainingFraction: b.remainingFraction,
                resetSec: b.resetSec,
                windowSec: b.windowSec,
                nowSec,
                blockedByWeekly: locked,
                en,
              })
            : null;
          const fillW = locked || pct === null ? 0 : Math.max(0, Math.min(100, pct));
          const showMarker = !locked && pace?.markerPct !== null && pace?.markerPct !== undefined && pct !== null && pct > 0;
          const rowTip = b.description || (pace ? pace.text : "");

          return (
            `<div class="ta-q-row ${locked ? "ta-q-row--locked" : ""}" title="${esc(rowTip)}">` +
            `  <div class="ta-q-top">` +
            `    <span class="ta-q-lbl">${esc(label)}</span>` +
            `    <span class="ta-q-right mono">` +
            `      <strong class="ta-q-pct" data-lvl="${lvl}">${pctText}</strong>` +
            `      <span class="ta-q-cd">${esc(resetRight)}</span>` +
            `    </span>` +
            `  </div>` +
            `  <div class="ta-q-track" data-locked="${locked ? "1" : "0"}">` +
            `    <div class="ta-q-track-clip"><div class="ta-q-fill" data-lvl="${lvl}" style="width:${fillW}%"></div></div>` +
            (showMarker ? `<span class="ta-q-marker" style="left:${pace.markerPct}%"></span>` : "") +
            `  </div>` +
            (pace
              ? `<div class="ta-q-forecast">` +
                `  <span class="ta-q-fbadge" data-lvl="${esc(pace.level)}">${esc(pace.badge)}</span>` +
                `  <span class="ta-q-ftext" data-lvl="${esc(pace.level)}">${esc(pace.text)}</span>` +
                `</div>`
              : "") +
            `</div>`
          );
        };

        const rows = [];
        if (bWk) rows.push(renderBar(bWk, en ? "Weekly Limit" : "周限额", true));
        if (b5h) rows.push(renderBar(b5h, en ? "5-Hour Limit" : "5h 限额", false));
        for (const eb of extraBuckets) {
          rows.push(renderBar(eb, eb.name || eb.window, false));
        }

        const modelsShort = g.description
          ? g.description.replace(/^Models within this group:\s*/i, "")
          : "";

        return (
          `<article class="ta-q-card ${isPoolActive ? "active" : ""}">` +
          `  <div class="ta-q-head">` +
          `    <div class="ta-q-title-wrap">` +
          `      <span class="ta-pool-dot" data-pool="${esc(g.poolKey)}"></span>` +
          `      <span class="ta-q-name">${esc(poolTitle)}</span>` +
          `    </div>` +
          (canFilterPool
            ? `<button type="button" class="ta-q-filter-btn" data-quota-pool="${esc(g.poolKey)}">${
                isPoolActive ? (en ? "Filtered ×" : "已筛选 ×") : en ? "Filter Pool" : "筛选此池"
              }</button>`
            : "") +
          `  </div>` +
          (modelsShort ? `<div class="ta-q-models" title="${esc(modelsShort)}">${esc(modelsShort)}</div>` : "") +
          `  <div class="ta-q-sep"></div>` +
          rows.filter(Boolean).join(`<div class="ta-q-sep"></div>`) +
          `</article>`
        );
      })
      .join("");

    const errWarnHtml =
      resp && resp.ok === false
        ? `<div class="ta-q-note is-error"><span>${esc(formatQuotaErrorMsg(resp, en))}</span></div>`
        : "";

    sec.innerHTML = headerHtml + errWarnHtml + `<div class="ta-q-grid">${cardsHtml}</div>`;
  }

  async function syncCachedQuotaSilently() {
    // Pure memory check on sidecar — NEVER spawns CLI or touches network
    try {
      const resp = await apiGet("/api/quota");
      if (resp && resp.hasData) {
        state.quotaResp = resp;
      }
    } catch {}
    renderQuotaZone();
  }

  async function requestOfficialQuota({ force = false } = {}) {
    if (state.quotaLoading) return;
    state.quotaOpen = true;
    state.quotaBarDismissed = false;
    state.quotaLoading = true;
    renderQuotaZone();
    try {
      const qs = new URLSearchParams({ refresh: "1", ...(force ? { force: "1" } : {}) });
      const resp = await apiGet(`/api/quota?${qs.toString()}`);
      state.quotaResp = resp;
    } catch (err) {
      state.quotaResp = {
        ok: false,
        hasData: Boolean(state.quotaResp?.hasData),
        quota: state.quotaResp?.quota || null,
        fetchedAtMs: state.quotaResp?.fetchedAtMs || 0,
        errorCode: "cli_error",
        error: err?.message || "Request failed",
      };
    } finally {
      state.quotaLoading = false;
      renderQuotaZone();
    }
  }

  function renderAllFromData() {
    const data = state.data;
    if (!data) return;
    applyStaticI18n();
    renderScopeControls(data.containers);
    renderActiveFilters();
    renderQuotaZone();
    renderSpotlight(data.currentConversation);
    renderKpis(data.kpi);
    renderDailyTrend(data.heatmap, data.kpi);
    renderTabToolbar();
    renderTabPanelOnly();
    $("perf-meta").textContent = isEn()
      ? `${data.elapsedMs}ms · ${data.cacheHits}/${data.scannedDbs} cached`
      : `${data.elapsedMs}ms · ${data.cacheHits}/${data.scannedDbs} 缓存命中`;
  }

  async function load({ force = false } = {}) {
    const seq = ++loadSeq;
    const btn = $("refresh-btn");
    const banner = $("status-banner");
    btn.classList.add("spinning");
    banner.classList.add("hidden");
    banner.classList.remove("error");

    try {
      const convId = window.sidecar?.conversationId || new URLSearchParams(location.search).get("conversationId") || "";
      const sortedDates = getSortedDates();
      const qs = new URLSearchParams({
        scope: state.scope,
        range: state.range,
        ...(sortedDates.length > 0 ? { dates: sortedDates.join(",") } : {}),
        ...(state.pool ? { pool: state.pool } : {}),
        ...(state.model ? { model: state.model } : {}),
        ...(state.project ? { project: state.project } : {}),
        ...(force ? { force: "1" } : {}),
        ...(convId ? { conversationId: convId } : {}),
      });
      const data = await apiGet(`/api/analytics?${qs.toString()}`);
      if (seq !== loadSeq) return;
      if (!data.ok) throw new Error(data.error || "Failed to load analytics");
      state.data = data;
      state.lang = data.uiLang === "en" ? "en" : "zh-CN";
      renderAllFromData();
    } catch (err) {
      if (seq !== loadSeq) return;
      banner.textContent = `${t().loadFailed}${err.message}`;
      banner.classList.remove("hidden");
      banner.classList.add("error");
    } finally {
      if (seq === loadSeq) {
        btn.classList.remove("spinning");
      }
    }
  }

  // --- Controls Events ---
  $("range-group").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-range]");
    if (!btn) return;
    state.range = btn.dataset.range;
    state.dates.clear();
    document.querySelectorAll("#range-group .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
    load();
  });

  $("metric-group").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-metric]");
    if (!btn) return;
    state.metric = btn.dataset.metric;
    document.querySelectorAll("#metric-group .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
    renderAllFromData();
  });

  $("scope-group").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-scope]");
    if (!btn) return;
    state.scope = btn.dataset.scope;
    document.querySelectorAll("#scope-group .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
    load();
  });

  $("daily-mode-group").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-dmode]");
    if (!btn) return;
    state.dailyMode = btn.dataset.dmode;
    document.querySelectorAll("#daily-mode-group .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
    if (state.data) renderDailyTrend(state.data.heatmap, state.data.kpi);
  });

  $("active-filters-bar").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-clear-filter]");
    if (!btn) return;
    const k = btn.dataset.clearFilter;
    if (k === "all") {
      state.dates.clear();
      state.pool = "";
      state.model = "";
      state.project = "";
      state.projectName = "";
    } else if (k === "date") {
      state.dates.clear();
    } else if (k === "pool") {
      state.pool = "";
    } else if (k === "model") {
      state.model = "";
    } else if (k === "project") {
      state.project = "";
      state.projectName = "";
    }
    load();
  });

  const onDailyClick = (e) => {
    const cell = e.target.closest("[data-hm-date]");
    if (!cell) return;
    const dt = cell.dataset.hmDate;
    if (!dt) return;
    if (state.dates.has(dt)) state.dates.delete(dt);
    else state.dates.add(dt);
    load();
  };
  $("heatmap-grid").addEventListener("click", onDailyClick);
  $("bars-chart").addEventListener("click", onDailyClick);

  document.querySelector(".tabs").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-tab]");
    if (!btn) return;
    state.tab = btn.dataset.tab;
    state.searchQuery = "";
    document.querySelectorAll(".tabs .tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
    renderTabToolbar();
    renderTabPanelOnly();
  });

  $("tab-toolbar").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-mgroup]");
    if (!btn) return;
    state.modelGroup = btn.dataset.mgroup;
    renderTabToolbar();
    renderTabPanelOnly();
  });

  $("tab-panel").addEventListener("click", (e) => {
    const toggleBtn = e.target.closest("[data-toggle-conv]");
    if (toggleBtn) {
      const id = toggleBtn.dataset.toggleConv;
      if (state.expandedConvs.has(id)) state.expandedConvs.delete(id);
      else state.expandedConvs.add(id);
      renderTabPanelOnly();
      return;
    }
    const poolBtn = e.target.closest("[data-filter-pool]");
    if (poolBtn) {
      const p = poolBtn.dataset.filterPool;
      state.pool = state.pool === p ? "" : p;
      state.model = "";
      load();
      return;
    }
    const modelBtn = e.target.closest("[data-filter-model]");
    if (modelBtn) {
      const m = modelBtn.dataset.filterModel;
      state.model = state.model === m ? "" : m;
      load();
      return;
    }
    const projBtn = e.target.closest("[data-filter-project]");
    if (projBtn) {
      const pk = projBtn.dataset.filterProject;
      if (state.project === pk) {
        state.project = "";
        state.projectName = "";
      } else {
        state.project = pk;
        state.projectName = projBtn.dataset.projectName || pk;
      }
      load();
    }
  });

  $("refresh-btn").addEventListener("click", (e) => {
    load({ force: Boolean(e.shiftKey) });
  });

  $("quota-toggle-btn")?.addEventListener("click", () => {
    if (state.quotaOpen) {
      state.quotaOpen = false;
      renderQuotaZone();
    } else if (state.quotaResp?.hasData) {
      state.quotaOpen = true;
      state.quotaBarDismissed = false;
      renderQuotaZone();
    } else {
      requestOfficialQuota({ force: false });
    }
  });

  $("quota-section")?.addEventListener("click", (e) => {
    const actionBtn = e.target.closest("[data-quota-action]");
    if (actionBtn) {
      const act = actionBtn.dataset.quotaAction;
      if (act === "query") {
        requestOfficialQuota({ force: false });
      } else if (act === "refresh") {
        requestOfficialQuota({ force: true });
      } else if (act === "expand") {
        state.quotaOpen = true;
        state.quotaBarDismissed = false;
        renderQuotaZone();
      } else if (act === "collapse") {
        state.quotaOpen = false;
        renderQuotaZone();
      } else if (act === "dismiss") {
        state.quotaOpen = false;
        state.quotaBarDismissed = true;
        renderQuotaZone();
      }
      return;
    }
    const poolBtn = e.target.closest("[data-quota-pool]");
    if (poolBtn) {
      const p = poolBtn.dataset.quotaPool || "";
      if (p) {
        state.pool = state.pool === p ? "" : p;
        state.model = "";
        load();
      }
    }
  });

  // --- Zero-Latency Cursor-Following Tooltip (#ag-ta-cursor-tip) ---
  const tip = $("ag-ta-cursor-tip");

  function placeTip(x, y) {
    if (tip.classList.contains("hidden")) return;
    const w = tip.offsetWidth || 240;
    const h = tip.offsetHeight || 80;
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, x + 12));
    const top = y - h - 12 >= 8 ? y - h - 12 : Math.min(window.innerHeight - h - 8, y + 14);
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }

  function buildTipHtml(anchor) {
    const kind = anchor.dataset.tipKind;
    const s = t();
    const en = isEn();

    if (kind === "metric") {
      const mKey = anchor.dataset.metric || state.metric;
      const [hdr, formula, desc] = s.metricTips[mKey] || s.metricTips.weighted;
      return `<div class="tt-title">${esc(hdr)}</div><div class="tt-formula mono">${esc(formula)}</div><div class="tt-desc">${esc(desc)}</div>`;
    }

    if (kind === "kpi-cost") {
      const isCustom = Boolean(state.data?.kpi?.customPricingActive);
      return `<div class="tt-title">${esc(s.costDisclaimerTitle)}</div><div class="tt-formula mono">${esc(s.costDisclaimerFormula)}</div><div class="tt-desc">${esc(isCustom ? s.costDisclaimerCustom : s.costDisclaimerDefault)}</div>`;
    }

    if (kind === "kpi-cache") {
      return `<div class="tt-title">${esc(s.cacheFormulaTitle)}</div><div class="tt-formula mono">${esc(s.cacheFormula)}</div><div class="tt-desc">${esc(s.cacheFormulaDesc)}</div>`;
    }

    if (kind === "refresh") {
      return `<div class="tt-title">${esc(s.refreshTipTitle)}</div><div class="tt-formula">${esc(s.refreshTipFormula)}</div><div class="tt-desc">${esc(s.refreshTipDesc)}</div>`;
    }

    if (kind === "quota-btn") {
      return `<div class="tt-title">${esc(s.quotaTipTitle)}</div><div class="tt-formula mono">${esc(s.quotaTipFormula)}</div><div class="tt-desc">${esc(s.quotaTipDesc)}</div>`;
    }

    if (kind === "claude-pool") {
      return `<div class="tt-title">${esc(s.claudePoolDisplay)}</div><div class="tt-desc">${esc(s.claudePoolTitle)}</div>`;
    }

    if (kind === "day") {
      const dt = anchor.dataset.hmDate || "";
      const d = dayRecordByDate.get(dt);
      if (!d) return "";
      const cRate = calcCacheRate(d);
      const cRateStr = cRate !== null ? fmtPct(cRate) : "--";
      if (!d.calls) {
        return `<div class="tt-hdr mono"><span>${esc(d.date)}</span></div><div class="tt-desc">${en ? "No local usage recorded on this day" : "当日无本地调用记录"}</div>`;
      }
      return (
        `<div class="tt-hdr mono"><span>${esc(d.date)}</span><span class="tt-accent">${esc(fmtMetricVal(d.metricVal))}</span></div>` +
        `<div class="tt-row"><span>${en ? "Equiv. Cost" : "等效成本"}</span><strong class="mono">${fmtTok(d.weighted)}</strong></div>` +
        `<div class="tt-row"><span>${en ? "Total Tokens" : "总 Token 数"}</span><strong class="mono">${fmtTok(d.total)}</strong></div>` +
        `<div class="tt-row"><span>${en ? "Est. API Cost" : "参考 API 估价"}</span><strong class="mono tt-accent">≈ ${fmtUsd(d.costUsd)}</strong></div>` +
        `<div class="tt-row"><span>${en ? "In / Cache / Out" : "新入 / 缓读 / 输出"}</span><strong class="mono">${fmtTok(d.input)} / ${fmtTok(d.cacheRead)} / ${fmtTok(d.output)}</strong></div>` +
        (d.thinking > 0
          ? `<div class="tt-row"><span>${en ? "Thinking" : "思考 Token"}</span><strong class="mono">${fmtTok(d.thinking)}</strong></div>`
          : "") +
        `<div class="tt-row"><span>${en ? "Calls / Cache Hit" : "调用 / 缓存命中"}</span><strong class="mono">${
          en ? d.calls : `${d.calls} 次`
        } · ${cRateStr}</strong></div>` +
        (d.topProject
          ? `<div class="tt-row tt-divider"><span>${en ? "Top Project" : "主力项目"}</span><strong>${esc(d.topProject)}</strong></div>`
          : "")
      );
    }

    if (kind === "model") {
      const m = modelRecordByName.get(anchor.dataset.modelName || "");
      if (!m) return "";
      const r = m.pricing || { in: 0, cache: 0, out: 0, approx: true, custom: false };
      const rateTag = r.custom
        ? en
          ? "Custom user override"
          : "用户自定义单价"
        : r.approx
          ? en
            ? "Estimated tier rate"
            : "近似参考档位价"
          : en
            ? "Public API list rate"
            : "公开 API 标价";
      return (
        `<div class="tt-hdr"><span>${esc(m.model)}</span><span class="mono tt-accent">≈ ${fmtUsd(m.costUsd)}</span></div>` +
        `<div class="tt-row"><span>${en ? "Rate ($/1M)" : "单价 ($/百万)"}</span><strong class="mono">${Number(r.in) || 0} / ${Number(r.cache) || 0} / ${Number(r.out) || 0}</strong></div>` +
        `<div class="tt-row"><span>${en ? "Rate Source" : "定价口径"}</span><strong>${esc(rateTag)}</strong></div>` +
        `<div class="tt-row tt-divider"><span>${en ? "Uncached In" : "新输入"}</span><strong class="mono">${fmtTok(m.input)}</strong></div>` +
        `<div class="tt-row"><span>${en ? "Cache Read" : "缓存命中"}</span><strong class="mono">${fmtTok(m.cacheRead)}</strong></div>` +
        `<div class="tt-row"><span>${en ? "Output (+Think)" : "输出 (含思考)"}</span><strong class="mono">${fmtTok(m.output)} (${fmtTok(m.thinking)})</strong></div>` +
        `<div class="tt-row"><span>${en ? "Equiv. / Net New" : "等效 / 净增"}</span><strong class="mono">${fmtTok(m.weighted)} / ${fmtTok(m.billable)}</strong></div>`
      );
    }

    return "";
  }

  document.addEventListener("mouseover", (e) => {
    const anchor = e.target.closest("[data-tip-kind]");
    if (!anchor) return;
    const html = buildTipHtml(anchor);
    if (!html) return;
    tip.innerHTML = html;
    tip.classList.remove("hidden");
    placeTip(e.clientX || lastMouseX, e.clientY || lastMouseY);
  });

  document.addEventListener("mousemove", (e) => {
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    if (!tip.classList.contains("hidden")) {
      placeTip(e.clientX, e.clientY);
    }
  });

  document.addEventListener("mouseout", (e) => {
    const anchor = e.target.closest("[data-tip-kind]");
    if (!anchor) return;
    const rel = e.relatedTarget?.closest?.("[data-tip-kind]");
    if (rel && rel === anchor) return;
    tip.classList.add("hidden");
  });

  // Lightweight zero-SQLite host language sync when user toggles Appearance [ EN | 中文 ]
  let lastLangProbeAt = 0;
  async function syncHostUiLangIfChanged() {
    const now = Date.now();
    if (!state.data || now - lastLangProbeAt < 700) return;
    lastLangProbeAt = now;
    try {
      const h = await apiGet("/api/health");
      if (h && h.ok && (h.uiLang === "en" || h.uiLang === "zh-CN")) {
        const nextLang = h.uiLang === "en" ? "en" : "zh-CN";
        if (nextLang !== state.lang) {
          state.lang = nextLang;
          state.data.uiLang = nextLang;
          renderAllFromData();
        }
      }
    } catch {}
  }
  window.addEventListener("focus", syncHostUiLangIfChanged);
  document.addEventListener("pointerenter", syncHostUiLangIfChanged);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) syncHostUiLangIfChanged();
  });

  // Subscribe to host conversation changes if provided by sidecar preload
  if (window.sidecar?.onContextChange) {
    try {
      window.sidecar.onContextChange(() => load());
    } catch {}
  }

  applyStaticI18n();
  syncCachedQuotaSilently();
  load();
})();
