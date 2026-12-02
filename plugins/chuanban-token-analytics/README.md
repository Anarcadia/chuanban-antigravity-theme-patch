# Chuanban Token Analytics (Official Native UI Plugin / Sidecar)

Zero-CDP, strictly read-only local SQLite Token Analytics dashboard running natively inside Antigravity's Auxiliary Side Pane.

## Features
- **100% Native Host Theme Sync**: Automatically inherits Antigravity's injected `:root` CSS theme tokens (`--background`, `--foreground`, `--primary`, `--card`, `--border`, etc.) via `sidecar_sdk/preload.js`, switching live with Light/Dark/Plugin Themes.
- **Zero-CDP & Privacy First**: Uses Node.js built-in `node:sqlite` in read-only mode (`{ readOnly: true }`), zero external dependencies, zero network calls, zero credential access.
- **Multi-Container Support**: Switch between combined (`All`), Antigravity App (`Stable` + `Insiders`), and CLI (`~/.gemini/antigravity-cli`) local conversation databases, with `Stable` / `Insiders` sub-filters shown only when both App stores exist, plus real-time spotlight for the active conversation (`window.sidecar.conversationId`).
- **Full Attribution**: 26-week activity heatmap, KPI cards, offline API cost estimates (aligned with v6.1.4), model & quota pool breakdown, scenario attribution, project attribution, and expandable subagent trees.

## Local Registration
Symlink this directory into `~/.gemini/config/plugins/chuanban-token-analytics` and enable it on Antigravity's Customizations page.
