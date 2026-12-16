# App UI Architecture

**Last updated:** 2026-12-16 (end of Phase 8)

How each part of the TCC interface connects to the others. Built parts are marked **[built]**; everything else is **[planned]** with its phase. Full panel-system details: `Features/1 - Panel & Workspace System.md`.

---

## 1. Current state [built, Phase 1]

The structure in §2 is built: `/` redirects to `/analysis`; the shell, top bar, Workspace/Window menus, Ctrl+K palette, Keyboard Shortcuts editor, dockview workspace, link colors and the six built-in workspaces all work. The **Price Chart** panel is live (Phase 2: candles, volume, interval switcher, live badge; Phase 3: *Indicators* menu with overlays and panes). The **Technical Sentiment** panel shows indicator readings (Phase 3) plus the TA score and a group/market view (Phase 4). The Phase 4 score panels are live: **Market Pulse, Group Heatmap, Watchlist / Screener, Scorecard, Breadth, Derivatives**, plus the **group editor** dialog (see `Features/4 - Scores & Groups.md`). Score colors use a diverging scale (bearish ↔ gray `scoreNeutral` ↔ bullish) with the number always shown; charts have hover tooltips and never two y-axes. The Phase 5 risk panels are live: **Risk / Position Sizer** and **Correlation Matrix** (see `Features/5 - Risk Toolkit.md`). The Correlation Matrix uses its own diverging scale (blue `corrNegative` ↔ gray ↔ orange `corrPositive`), not the bullish/bearish colors. The Phase 6 news panels are live: **News Feed** (with pinned Event Cards), **Fundamental Sentiment**, **Economic Calendar** and **Alerts / Surge Log**, so the News Desk workspace is fully live (see `Features/6 - News & Surge Mode.md`). Impact chips use the same bearish/bullish colors as scores; simulated surges carry a *Simulated* tag. The Phase 7 forecast panels are live: **Forecast** (Q1–Q4 builder; results adapt to panel size, up to a price-path fan, hit-time histogram and reliability diagram when large) and **Forecast Journal**, so the Forecasting workspace is fully live (see `Features/7 - Forecast Tool.md`). Forecast levels are dashed price lines on linked charts (X bearish red, Y bullish green, a single target in the accent color). Every panel type now has a real body. `/settings` holds the shortcut editor, *Asset groups* (opens the group editor) and "Reset all workspaces". 404 and error pages are unchanged from Phase 0. Phase 8 added:
- per-panel crash isolation (*This panel hit an error* + *Reload panel*);
- **Retry** on failed panel requests and a *Showing the last good data* note when a refresh fails;
- a connection banner at the top when the server is unreachable;
- a perf overlay (`?perf=1` or the palette) and a 16-panel stress workspace;
- the reworked palette (see `Features/8 - Observability & Performance.md`).

## 2. Structure [built, Phase 1]

```
App shell
├── Left rail (thin, always visible)
│   ├── Analysis            → Analysis section (panel workspace)
│   ├── Trade               → disabled, "coming soon"
│   ├── Automation          → disabled, "coming soon"
│   └── Settings (bottom)   → preferences, keyboard shortcuts editor (Ctrl+Alt+K)
│
├── Top bar (per section)
│   ├── Workspace menu      → switch / save / save as new / reset to saved layout / edit workspaces
│   ├── Window menu         → open a new panel of any type
│   └── Ctrl+K palette      → jump to any asset or group (to the active panel and its link color) /
│                             open panel / run an action (forecast asset, settings, shortcuts,
│                             reset, maximize, full screen, undo/redo, perf tools) / switch
│                             workspace; ranked with highlights, recent items on an empty query
│
└── Section body = dockview workspace
    └── Frames (split by splitters) → tab stacks → panels
        Panels can also float, or pop out into separate browser windows.
```

There is **no Forecast section**. Forecasting is done in the **Forecast** and **Forecast Journal** panels (decision 2026-12-09).

## 3. How panels connect to each other [link colors built in Phase 1; data flows Phase 2+]

### 3.1 Link colors (subject sync)

```
 [Group Heatmap ●red] ──click "Crypto Majors"──► link bus: red = group:crypto-majors
                                                     │
          ┌──────────────────────────────────────────┼──────────────────────────────┐
          ▼                                          ▼                              ▼
 [Fundamental Sentiment ●red]              [Breadth ●red]                [Scorecard ●red]
 now shows Crypto Majors                   now shows Crypto Majors       now shows Crypto Majors

 [Price Chart BTC, no link] → unaffected
```

- **Panels that publish a subject:** Group Heatmap (cell), Screener (row), News Feed (tagged ticker), Market Pulse (sub-score), Correlation Matrix (cell), Forecast Journal (entry), each panel's subject chip, and the Ctrl+K palette (to the active panel's color).
- **Panels that follow a subject:** all panels whose type has a subject.
- Only the subject is linked. Each panel keeps its own timeframe.

### 3.2 Panel-to-panel data flows (beyond subject)

| From | To | What flows |
|---|---|---|
| Forecast | Price Chart (same color) | Forecast levels X/Y drawn on the chart |
| Price Chart | Forecast (same color) | After *Pick* in the Forecast panel, clicking a price on the chart fills that forecast level *(snapping to S/R, VWAP or pivots: future)* |
| Forecast | Risk / Sizer (same color) | The horizon's 5% / 95% price, with *Use as stop* |
| News Feed (Event Card) | Alerts / Surge Log | Surge events are logged |
| Forecast | Forecast Journal | *Save to Journal* |
| Forecast Journal | Forecast | Reopen a saved forecast |

### 3.3 Keyboard map (Premiere Pro–based)

| Keys | Target |
|---|---|
| `` ` `` / Shift+`` ` `` | Panel under cursor / focused panel: maximize ↔ restore |
| Alt+Shift+1…9, Alt+Shift+0 | Workspaces 1–9 / reset to saved layout |
| Shift+1…9 | Focus (and cycle) panel types |
| `=` `-` `\` | Focused Price Chart zoom |
| Ctrl+K, Ctrl+Alt+K | Command palette, shortcut editor |

## 4. Default workspaces (Analysis) [planned, Phase 1 layouts; content filled through Phase 7]

| Alt+Shift+ | Workspace | Panels |
|---|---|---|
| 1 | Day Trading | Market Pulse, Group Heatmap●, Price Chart●, [Technical Sentiment● / Fundamental Sentiment● / Scorecard●] tabs, News Feed, Risk / Sizer |
| 2 | Market Scan | Group Heatmap●, Screener●, Breadth●, small Price Chart● |
| 3 | News Desk | News Feed, Fundamental Sentiment ×3 (Market / Crypto Majors / US Indices), Economic Calendar, Alerts / Surge Log |
| 4 | Deep Dive | Price Chart● ×3 (5m/1h/4h), Technical Sentiment● ×3, Scorecard●, Derivatives● |
| 5 | Forecasting | Forecast● (large), Price Chart●, Risk / Sizer●, Forecast Journal |
| 6 | Risk | Risk / Sizer●, Correlation Matrix, Screener● (by expected move) |

● = red link color by default.

## 5. Mobile [planned, low priority]

One panel at a time, picked from a list of the current workspace's panels. No docking. The left rail collapses.
