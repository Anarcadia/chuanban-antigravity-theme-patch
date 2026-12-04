# Chuanban Token Analytics (Official Native UI Plugin / Sidecar)

Zero-CDP, strictly read-only local SQLite Token Analytics dashboard running natively inside Antigravity's Auxiliary Side Pane.

## Features
- **100% Native Host Theme Sync**: Automatically inherits Antigravity's injected `:root` CSS theme tokens (`--background`, `--foreground`, `--primary`, `--card`, `--border`, etc.) via `sidecar_sdk/preload.js`, switching live with Light/Dark/Plugin Themes.
- **Zero-CDP & Privacy First**: Uses Node.js built-in `node:sqlite` in read-only mode (`{ readOnly: true }`), zero external dependencies, zero network calls, zero credential access.
- **Multi-Container Support**: Switch between combined (`All`), Antigravity App (`Stable` + `Insiders`), and CLI (`~/.gemini/antigravity-cli`) local conversation databases, with `Stable` / `Insiders` sub-filters shown only when both App stores exist, plus real-time spotlight for the active conversation (`window.sidecar.conversationId`).
- **Full Attribution**: 26-week activity heatmap, KPI cards with offline API and quota estimates, model & quota pool breakdown, scenario attribution, project attribution, and expandable subagent trees.

## Quota estimates

Weighted usage (WTU) is uncached input + 0.1 × cache reads + 6 × output (including thinking). The quota equivalent uses **$6 per million WTU**, rounded from the [SemiAnalysis Neon benchmark](https://x.com/SemiAnalysis_/status/2128294227326926985) ($10,436 per month ÷ 4.33 weeks ÷ 400M WTU). The default weekly pool of **400M WTU** comes from a [community Ultra 20x measurement](https://linux.do/t/topic/3186844).

To use a different pool, add `quotaPricing.weeklyPoolWeightedTokens` to the host theme patch's `user/config.json` and refresh the dashboard. Supply a positive integer in WTU. For example, a rough Pro reference is 18M WTU, using the midpoint of a [Pro usage report](https://www.v2ex.com/t/1261917) ($105–$111 per week at API prices) and the $6/M conversion above.

```json
{
  "quotaPricing": {
    "weeklyPoolWeightedTokens": 18000000
  }
}
```

The percentage compares the selected dates, models and sources with one reference weekly pool, so multi-week or mixed-model selections can exceed 100%. For account-specific balances and reset times, use Live Quota. The API estimate uses the published [Gemini API rates](https://ai.google.dev/gemini-api/docs/pricing), with existing `tokenPricing` overrides applied where configured.

## Local Registration
Symlink this directory into `~/.gemini/config/plugins/chuanban-token-analytics` and enable it on Antigravity's Customizations page.
