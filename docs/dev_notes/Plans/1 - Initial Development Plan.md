# 1 - Initial Development Plan

**Status:** In progress. Phase 0 complete (2026-12-09); Phase 1 complete (2026-12-12); Phase 2 complete (2026-12-14); Phase 3 complete (2026-12-14); Phase 4 complete (2026-12-14); Phase 5 complete (2026-12-14); Phase 6 complete (2026-12-14); Phase 7 complete (2026-12-15); Phase 8 complete (2026-12-16). **The initial plan is complete.** See §15 for the progress log; follow-ups are in `App Future Features To-do List.md`.
**Date:** 2026-12-08
**Scope:** App foundation, the **Analysis** section (built as an Adobe Premiere Pro–style modular panel system), and the **Forecast Tool**, which is a *panel type* rather than its own section (see `App Initial Description.md`). Trade execution and automation are out of scope for this plan, but the architecture leaves room for them (see §9).

**Revision 2026-12-09:** the Analysis UI is now a dockable panel + saved-workspace system with Premiere Pro shortcuts and link colors (§5.7, §7). The Forecast Tool is now the Forecast + Forecast Journal panel types, and the separate Forecast section is gone (§6). Mobile is a low priority. `react-grid-layout` was replaced by dockview.

---

## 1. Goals

1. A sleek, "alien computer" desktop UI with a thin left rail for choosing sections. Each section is a fully customizable, Adobe Premiere Pro–style system of dockable panels with saved workspaces and Premiere keyboard shortcuts. Mobile is a low priority: a basic one-panel-at-a-time fallback only.
2. **Analysis section** built for day trading (positions opened and closed within 24 hours):
   - Bullish/bearish **scores** for the overall market, for any single asset, and for groups of assets (default sector groups + user-made groups), across several timeframes.
   - **Technical analysis** using the indicators and math professional desks use.
   - **Fundamental analysis**: automated news + social tracking, with a per-story impact number, and a **reactive mode** that searches harder when a bellwether asset moves sharply.
   - **Risk** calculations (volatility, VaR/CVaR, sizing, correlation).
3. **Forecast Tool**, delivered as a panel type, that answers the four price-path questions with probabilities, time estimates and a stated confidence.
4. Respect the project rules from day one: every literal value lives in `config/*.ts`, new env values go in `.env.example`, local testing uses ports 18000–18099.

---

## 2. Proposed Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Language | TypeScript everywhere | One language for UI, workers and math; shared types. |
| Repo layout | npm workspaces monorepo (originally pnpm; see §15) | Web app, background worker and shared math library share code and config. |
| Web app | Next.js (App Router) + React + Tailwind CSS | Matches the existing `config/` conventions (site metadata, viewport, PWA). |
| Charts | TradingView **Lightweight Charts** (candles) + a light chart lib for gauges/sparklines | Fast, open source, built for financial charts. |
| Panel / docking system | **dockview** | Adobe-style docking: tabbed panel stacks, drop-zone highlights, splitters, floating panels, pop-out browser windows (multi-monitor), and the full layout saved as JSON for workspaces. |
| Client state / data | Zustand (UI state) + TanStack Query (server data) | Simple and well-tested. |
| Real-time to browser | Server-Sent Events (upgrade to WebSocket only if needed) | Prices, scores and news push to the UI. |
| Worker service | Node + TypeScript process (`apps/worker`) with BullMQ job queues | Ingestion, indicator calculation, scoring, news processing and Monte Carlo runs happen off the web server. |
| Database | PostgreSQL + **TimescaleDB** extension | Candles and score history are time-series; plain SQL for everything else. |
| ORM | Drizzle | Typed SQL, simple migrations. |
| Cache / pub-sub | Redis | Latest prices/scores, job queues, fan-out to SSE. |
| LLM (news impact scoring) | Claude API — `claude-haiku-5-5` for high-volume story triage, `claude-sonnet-5-5` for move attribution and summaries | Model IDs live in config so they can be swapped. |
| Testing | Vitest (unit, especially math), Playwright (UI smoke tests) | Math correctness is the main risk; it gets the heaviest testing. |
| Local infra | `docker-compose` for Postgres/Timescale + Redis | One command to bring the stack up. |

### Local ports (all within 18000–18099)

| Service | Port |
|---|---|
| Web app (Next.js dev) | 18000 |
| Worker health/admin API | 18001 |
| Postgres (host-mapped) | 18032 |
| Redis (host-mapped) | 18079 |

These go in config (`config/dev_ports.ts`) and `.env.example`, not hardcoded.

---

## 3. Repository Structure

```
TradingCommandCenter_V1/
├─ config/                      # ALL literal values (rule #1). Workspace package, imported as "@tcc/config/<file>"
│  ├─ site_metadata.ts          # title, description, OG, PWA (currently empty; fill from EXAMPLE)
│  ├─ ui_config.ts              # sizes, spacing, fonts, animation timings
│  ├─ theme.ts                  # color tokens for the "alien computer" theme(s)
│  ├─ navigation.ts             # left-rail sections: id, label, icon, route, enabled
│  ├─ panels.ts                 # panel type registry: id, title, icon, default settings, min size, Shift+N slot
│  ├─ workspaces.ts             # built-in default workspaces (layout JSON) per section
│  ├─ shortcuts.ts              # Premiere Pro–style key map (user-remappable)
│  ├─ link_colors.ts            # link color channels: id, label, color
│  ├─ external_links.ts
│  ├─ data_providers.ts         # provider base URLs, rate limits, poll intervals
│  ├─ assets.ts                 # asset registry seed + default sector groups
│  ├─ timeframes.ts             # scored timeframes and their candle intervals/lookbacks
│  ├─ indicators.ts             # indicator periods and parameters
│  ├─ scoring.ts                # component weights, normalisation windows, label bands
│  ├─ risk.ts                   # VaR confidence levels, Kelly cap, default risk per trade
│  ├─ news.ts                   # sources, keywords, decay half-lives, LLM model IDs, prompts
│  ├─ reactive.ts               # bellwether assets, move thresholds, surge-mode settings
│  ├─ forecast.ts               # simulation counts, model choices, horizon limits
│  └─ dev_ports.ts
├─ apps/
│  ├─ web/                      # Next.js UI + API routes (read side, SSE)
│  └─ worker/                   # ingestion, calculation, news pipeline, simulations
├─ packages/
│  ├─ core/                     # pure math: indicators, scores, risk, forecasting (no I/O)
│  ├─ data/                     # provider adapters (market data, news, social), DB schema
│  └─ ui/                       # shared React components (panels, gauges, tables)
├─ docs/dev_notes/
├─ docker-compose.yml
└─ .env.example
```

`packages/core` is pure functions (candles in, numbers out). That makes it testable against reference values, and lets the same code run in the worker, the browser and backtests.

---

## 4. Data Layer

### 4.1 Market data (provider adapters)

Every provider sits behind one interface (`getCandles`, `subscribeTicks`, `searchSymbols`, `getFundingRates`, …) so providers can be swapped or combined.

| Data | Recommended starting source | Notes |
|---|---|---|
| Crypto spot candles + live ticks | Coinbase Advanced Trade WebSocket/REST; Binance/Kraken via CCXT as backup | Free, real-time. |
| Crypto derivatives (funding, open interest, basis, liquidations) | Binance/Bybit/OKX public futures endpoints | Strong short-term signals for crypto. |
| US equities / ETFs / indices | Alpaca Market Data or Polygon.io (paid tier for real-time) | **Budget decision needed** (see §11). |
| Volatility & macro (VIX, DXY, 2Y/10Y yields) | Equity provider for VIX/DXY proxies; FRED for daily macro | |
| Asset metadata / symbol search | CoinGecko (crypto), equity provider reference endpoints | Powers the "type in an asset" box. |

**Storage:** 1-minute candles go in a Timescale hypertable. Higher timeframes (5m, 15m, 1h, 4h, 1D) are continuous aggregates. Backfill on first use of an asset, then keep it live.

### 4.2 News and social sources

| Source | Use |
|---|---|
| Finnhub / Benzinga / Polygon news APIs | Equity and macro headlines tagged with tickers |
| CryptoPanic + major crypto outlet RSS feeds | Crypto headlines |
| Official feeds: Fed, SEC, BLS, Treasury RSS | High-impact macro events |
| Economic calendar (Finnhub/Trading Economics) | Scheduled events (CPI, FOMC, NFP) shown ahead of time |
| Reddit API (selected subreddits) | Retail sentiment and early signals |
| X/Twitter API | **Optional / budget-dependent**: valuable but expensive; the plan works without it |

---

## 5. Analysis Section

### 5.1 Technical analysis engine (`packages/core/indicators`)

Implemented in-house as pure functions and **verified against TA-Lib reference output** in unit tests.

- **Trend:** EMA/SMA stacks (9/21/50/200), MACD, ADX/DMI, Supertrend, Ichimoku, linear-regression slope.
- **Momentum:** RSI, Stochastic RSI, Rate of Change, Williams %R.
- **Volatility:** ATR, Bollinger Bands + bandwidth, Keltner Channels, realized volatility (close-to-close, Parkinson, Garman-Klass, Yang-Zhang).
- **Volume / flow:** VWAP with deviation bands (session- and anchor-based), OBV, MFI, Chaikin Money Flow, cumulative volume delta (crypto, from trade data), volume profile (POC, value area).
- **Structure:** pivot points, swing highs/lows, support/resistance clustering, opening-range levels.
- **Statistical:** rolling z-scores, Hurst exponent (trending vs mean-reverting regime), autocorrelation.

### 5.2 Scoring system

**Output:** a score from **0 (max bearish) to 100 (max bullish), with 50 as neutral**, plus a label band (Strong Bear / Bear / Neutral / Bull / Strong Bull) and a **confidence** value (how much the components agree).

**Timeframes** (day-trading focused, configurable in `config/timeframes.ts`):

| Score | Candle basis | Intended use |
|---|---|---|
| Scalp | 5m / 15m | Next 1–2 hours |
| Intraday | 1h | Rest of the session / day |
| Swing context | 4h / 1D | Backdrop: don't fight the higher-timeframe trend |

**Components** (each normalised to a rolling z-score, clipped, and mapped to 0–100 with 50 as neutral):

1. **Trend:** MA alignment, ADX-weighted direction, regression slope.
2. **Momentum:** RSI/MACD/ROC composite.
3. **Volume / flow:** VWAP position, OBV/CMF trend, CVD (crypto).
4. **Volatility regime:** not directional by itself. It scales confidence (expanding volatility in a downtrend counts more).
5. **Derivatives positioning (crypto):** funding rate, change in open interest vs price, basis. Extreme readings are treated as contrarian.
6. **Breadth (groups/market only):** % of members above VWAP/EMAs, advance/decline, dispersion.
7. **Cross-asset (market score):** DXY, US 10Y yield, VIX term structure.
8. **News sentiment:** time-decayed sum of news impact scores for the asset/group (§5.4).

Weights live in `config/scoring.ts`, one set per timeframe. Each score keeps its **component breakdown**, so the UI can show *why* a score is what it is.

**Score levels:**
- **Asset score:** components 1–5 + 8 for that asset.
- **Group score:** liquidity-weighted average of member scores + group breadth (6) + group news.
- **Overall market score:** weighted blend of a "Crypto Market" composite and a "US Equities" composite, plus cross-asset (7). The two composites are also shown separately.

**Validation:** score history is stored, and an offline report checks whether the score predicts forward returns over its horizon (hit rate, information coefficient). Weights are tuned from that report, not by feel.

### 5.3 Groups

**Default groups** (seeded from `config/assets.ts`, editable per user; users can make their own):

| Group | Members (initial) |
|---|---|
| Crypto Majors | BTC, ETH, SOL, XRP, BNB, DOGE, ADA, AVAX, LINK, DOT |
| Crypto L1/L2 | ETH, SOL, AVAX, SUI, APT, NEAR, ARB, OP, POL |
| DeFi | UNI, AAVE, MKR/SKY, LDO, CRV, JUP, PENDLE |
| Crypto AI / Compute | TAO, RENDER, FET, NEAR |
| US Indices | SPY, QQQ, IWM, DIA |
| Mega-cap Tech | AAPL, MSFT, NVDA, GOOGL, AMZN, META, TSLA |
| Semiconductors | SMH, NVDA, AMD, AVGO, TSM, INTC, MU |
| 11 GICS sectors (one group each, ETF + top holdings) | XLK, XLF, XLE, XLV, XLY, XLP, XLI, XLB, XLU, XLRE, XLC |
| Commodities | GLD, SLV, USO, UNG, CPER |
| Rates & Dollar | TLT, IEF, SHY, UUP (DXY proxy) |
| Volatility | VIX, VVIX, UVXY |
| Crypto-linked Equities | COIN, MSTR, HOOD, MARA, RIOT, IBIT |

The member lists are a starting point and easy to change in config.

### 5.4 Fundamental analysis: news and sentiment pipeline

```
Sources ─► Ingest ─► Normalise ─► Dedupe/cluster ─► Entity tagging ─► Impact scoring ─► Store ─► Push to UI
                                       (hash + embedding similarity)   (tickers, sectors)   (LLM + rules)
```

- **Impact score:** −100…+100 per story, plus *confidence*, *affected assets/groups*, *scope* (single asset / sector / whole market) and an *expected half-life* (how fast the effect fades).
- **Scoring method:** fast rules + source credibility weight → `claude-haiku-5-5` structured JSON output for every new cluster → escalate to `claude-sonnet-5-5` for high-impact or ambiguous stories. Prompts and thresholds live in `config/news.ts`.
- **Clustering** stops 40 copies of the same headline from counting 40 times. A cluster's score is updated as more sources confirm it.
- **Time decay:** a story's contribution to the sentiment component decays by its half-life.
- **Observed reaction:** after publication, the actual price reaction of affected assets is recorded next to the predicted impact. This builds a calibration dataset for improving the scoring.

### 5.5 Reactive mode ("Surge Mode")

1. The worker watches **bellwether assets** (`config/reactive.ts`: BTC, ETH, SPY/ES, QQQ/NQ, VIX, DXY, US10Y).
2. **Trigger:** a move larger than *k* × the rolling volatility-scaled expected move inside a short window (e.g. 15-minute return z-score > 3), or a volume spike.
3. **On trigger:**
   - poll more often (all sources, for a configurable time window);
   - run targeted searches built from the move ("BTC drops 4% in 15 minutes", plus related tickers and keywords);
   - an LLM **attribution pass** ranks the candidate stories by how likely each explains the move;
   - an **Event Card** appears at the top of the news feed ("BTC −4.1% in 15m — likely cause: …, confidence 0.62") and links to the supporting stories.
4. Surge mode cools down automatically.

### 5.6 Risk toolkit (`packages/core/risk`)

- Realized and **GARCH(1,1)** forecast volatility; expected move for any horizon.
- **VaR and CVaR** (historical, parametric, and filtered-historical) at confidence levels set in config.
- Beta and correlation to BTC and SPY; rolling correlation matrix for any group.
- **Position sizing calculator:** account size + risk % + ATR- or level-based stop → size, R-multiple targets, liquidation-distance check for leverage.
- Kelly fraction (capped/fractional), and Sharpe/Sortino/max drawdown for an asset over a chosen lookback.

### 5.7 Analysis section UI: modular panel system (Adobe Premiere Pro model)

The Analysis section is a **dockable panel workspace** modeled on Adobe Premiere Pro. There is no fixed layout. The user opens any number of panels, of any type, docks/tabs/floats them, and saves arrangements as **workspaces**. Premiere Pro is the reference for behavior and keyboard shortcuts. Full details are in `Features/1 - Panel & Workspace System.md`.

#### Panel instance model

A panel is a **type** plus **its own settings**, so several panels of the same type can show different things:

```ts
PanelInstance {
  id: string
  type: PanelTypeId            // from config/panels.ts
  subject: { kind: 'market' } | { kind: 'group', id } | { kind: 'asset', symbol }
  timeframe: 'scalp' | 'intraday' | 'swing'
  linkColor: LinkColorId | null   // null = pinned to its own subject
  settings: Record<string, unknown> // type-specific (indicators shown, sources, levels…)
}
```

Example: three Fundamental Sentiment panels showing *Crypto Majors / Scalp*, *Crypto Majors / Swing* and *SOL / Intraday*, next to two Price Charts on BTC and ETH.

#### Link colors

- Each panel header has a link-color dot: **none, red, blue, green, yellow, purple** (channels set in `config/link_colors.ts`).
- When a panel with a link color selects a subject (clicking a heatmap cell, a screener row, a news-tagged ticker, or changing its subject chip), **every panel on the same color switches to that subject**.
- Unlinked panels keep their own subject.
- Only the subject is linked. Timeframe stays per panel, so one red group can show the same asset on several timeframes. (Linking timeframe as well could be a per-panel option later.)

#### Panel types

| Group | Panel type | Contents |
|---|---|---|
| Overview | **Market Pulse** | Overall market score (0–100) for Scalp/Intraday/Swing; Crypto and US Equities sub-scores; score sparkline |
| Overview | **Group Heatmap** | Groups × timeframes grid colored by score; clicking a cell selects that group on the panel's link color |
| Overview | **Watchlist / Screener** | Sortable/filterable asset table: price, % change, TA/FA/composite score, relative volume, expected move; saved screens |
| Deep dive | **Price Chart** | Candles, indicator overlays, key levels (VWAP, pivots, S/R), optional news-event markers, forecast levels from linked Forecast panels |
| Deep dive | **Technical Sentiment** | TA score for subject + timeframe: trend, momentum, volume/flow, volatility regime and price-structure components, each with its indicator readings; "what changed" notes |
| Deep dive | **Fundamental Sentiment** | FA score for subject + timeframe: the stories driving it, with ± impact, remaining weight after decay, source credibility and how many sources confirm each |
| Deep dive | **Scorecard** | Composite score explained: weighted TA, FA, derivatives, breadth and cross-asset contributions; confidence; score history |
| Deep dive | **Derivatives** (crypto) | Funding, open interest vs price, basis, liquidations |
| Deep dive | **Breadth** (group/market) | % of members above VWAP/EMAs, advance/decline, dispersion |
| News | **News Feed** | Live global stream, filterable; Surge Mode Event Cards pinned on top |
| News | **Economic Calendar** | Scheduled events (CPI, FOMC, earnings) with countdowns and expected impact |
| News | **Alerts / Surge Log** | History of Surge Mode triggers with attributed causes; user alerts |
| Risk | **Risk / Position Sizer** | Expected move, VaR/CVaR, stop distance → position size |
| Risk | **Correlation Matrix** | Rolling correlations for a group or watchlist |
| Forecast | **Forecast** | Q1–Q4 question builder + results (see §6.4) |
| Forecast | **Forecast Journal** | Saved forecasts, their outcomes, and your running calibration |

#### Panel chrome (same on every panel)

`[type icon] [subject chip ▾] [timeframe chip ▾] [● link color] ............ [☰ panel menu] [×]`

- **☰ panel menu:** works like Premiere's panel menu. It holds type-specific settings plus *Undock Panel*, *Pop Out to New Window*, *Close Panel*, *Close Other Panels in Group* and *Panel Group Settings*.
- Several panels can share one **frame** as tabs, as in Premiere.

#### Top bar

`Workspace: [Day Trading ▾] •modified    Window ▾    Ctrl+K search`

- **Workspace menu:** switch workspace, *Save Changes to this Workspace*, *Save as New Workspace*, *Reset to Saved Layout*, *Edit Workspaces…* (rename, reorder, delete, choose which appear in the menu). These mirror Premiere's Window → Workspaces menu.
- **Window menu:** lists every panel type and marks the ones already open. Choosing a type opens a **new instance** docked next to the active frame.
- **Ctrl+K command palette:** jump to an asset (sends it to the active panel's link color), open a panel, or switch workspace.

#### Docking behavior (Premiere-style)

- Drag a panel tab and drop zones light up: **center** adds it as a tab in that frame, and the **edges** split the frame.
- Ctrl-drag, or *Undock Panel* in the panel menu, makes the panel float.
- *Pop Out to New Window* opens the panel in its own browser window for a second monitor. It stays linked through its link color.
- Frames resize with splitters. Each panel type has a minimum size set in `config/panels.ts`.
- Layout changes mark the workspace *modified* until you save it. *Reset to Saved Layout* reverts it.

#### Default workspaces (`config/workspaces.ts`, all editable)

| # | Workspace | Contents |
|---|---|---|
| 1 | **Day Trading** | Market Pulse + Group Heatmap (left); Price Chart above a tab stack of Technical Sentiment / Fundamental Sentiment / Scorecard (center, all red-linked); News Feed above Risk / Sizer (right) |
| 2 | **Market Scan** | Group Heatmap, Screener and Breadth fill the screen; one small linked chart |
| 3 | **News Desk** | News Feed (large), Fundamental Sentiment on Market / Crypto Majors / US Indices, Economic Calendar, Surge Log |
| 4 | **Deep Dive** | One asset on red: Price Charts on 5m / 1h / 4h, Technical Sentiment ×3 timeframes, Scorecard, Derivatives |
| 5 | **Forecasting** | Large Forecast panel, linked Price Chart showing the forecast levels, Risk / Sizer, Forecast Journal |
| 6 | **Risk** | Risk / Sizer, Correlation Matrix, Screener sorted by expected move |

Day Trading layout:

```
┌────┬───────────────────────────────────────────────────────────────────────────┐
│    │ Workspace: [Day Trading ▾] •   Window ▾   Ctrl+K                          │
│ R  ├──────────────────────────┬──────────────────────────────┬─────────────────┤
│ A  │ [Market Pulse]           │ [Price Chart: BTC 15m ●red]  │ [News Feed]     │
│ I  ├──────────────────────────┤                              │ ⚡ Event Card    │
│ L  │ [Group Heatmap ●red]     │                              │ story  +34      │
│    │                          ├──────────────────────────────┤ story  −12      │
│    │                          │ [Tech Sent.|Fund. Sent.|     ├─────────────────┤
│    │                          │  Scorecard]  ●red, tabbed    │ [Risk / Sizer]  │
└────┴──────────────────────────┴──────────────────────────────┴─────────────────┘
```

#### Keyboard shortcuts (Premiere Pro defaults; `config/shortcuts.ts`, remappable)

| Key (Windows; Cmd/Opt on Mac) | Premiere meaning | TCC action |
|---|---|---|
| `` ` `` | Maximize or restore frame under cursor | Maximize/restore the panel under the mouse |
| Shift+`` ` `` | Maximize or restore active frame | Maximize/restore the focused panel |
| Ctrl+`` ` `` | Toggle full screen | Browser full screen |
| Alt+Shift+1…9 | Switch to workspace 1…9 | Switch to workspace 1…9 |
| Alt+Shift+0 | Reset to saved layout | Reset current workspace to its saved layout |
| Shift+1…9 | Focus a specific panel (Project, Source, Timeline…) | Focus a panel type: 1 Price Chart, 2 Technical Sentiment, 3 Fundamental Sentiment, 4 Scorecard, 5 News Feed, 6 Group Heatmap, 7 Screener, 8 Forecast, 9 Risk / Sizer. Pressing it again cycles through open instances of that type |
| `=` / `-` / `\` | Zoom in / out / zoom to fit sequence (Timeline) | Zoom in / out / fit all data in the focused Price Chart |
| Ctrl+Z / Ctrl+Shift+Z | Undo / redo | Undo / redo layout and panel-setting changes |
| Ctrl+Alt+K | Keyboard Shortcuts editor | Keyboard Shortcuts editor |

Rules:
- Shortcuts are ignored while typing in a text field.
- The `` ` `` key is matched by physical key position (`event.code === 'Backquote'`) so it works on non-US keyboards.
- Hover tracking decides which panel is "under the cursor".
- **Browser limits:** a browser tab can't capture some Premiere keys (e.g. Ctrl+W, Ctrl+N, Ctrl+T, Ctrl+Tab). Those actions get panel-menu entries and the closest free key. A future desktop wrapper (Tauri/Electron) would allow an exact match.
- **Verification task (Phase 1):** check every mapping against Premiere Pro's current default key map (Ctrl+Alt+K in Premiere) for both Windows and Mac, and correct the table where it differs.

#### Under the hood

- **dockview** renders the docking layout. A workspace is saved as `{ dockview layout JSON, PanelInstance[] }` in the database per user, with localStorage as a fallback.
- **Shared subscriptions:** panels showing the same subject and timeframe share one data subscription (TanStack Query keys + one SSE channel per subject), so five BTC panels cost the same as one.
- Hidden panels (background tabs, minimized frames) pause rendering and live updates.
- A typed **link bus** (Zustand store) carries subject changes per color.
- Panel types are a registry: adding a new type means adding a config entry and a component, with no changes to the shell. The future Trade and Automation sections reuse the same system.

#### Mobile (low priority)

Desktop is the target. Mobile gets only a basic fallback: one panel at a time, chosen from a list of the workspace's panels. No docking.

---

## 6. Forecast Tool (Forecast + Forecast Journal panel types)

The Forecast Tool is **not a separate section**. It is delivered as two panel types inside the panel system (§5.7). That way forecasts sit next to the chart and sentiment they depend on, and share link colors with them. A built-in **Forecasting** workspace (Alt+Shift+5) gives a dedicated forecasting screen in one keystroke, and `` ` `` maximizes a Forecast panel for full detail.

### 6.1 Questions supported

| # | Question | Output |
|---|---|---|
| Q1 | Which is hit first: lower price X or higher price Y? | P(X first), P(Y first), P(neither within max horizon) |
| Q2 | After T hours, is price more likely at/below X or at/above Y? | P(≤X), P(≥Y), P(between), full price distribution at T |
| Q3 | How long until price reaches X? | P(hit within horizon), time distribution: median, 25/75/90th percentiles |
| Q4 | How long until price reaches either X or Y? | Same as Q3 for the first of either level, plus which one is hit |

All four are **first-passage / terminal-distribution** problems, so one engine answers all of them.

### 6.2 Models (ensemble, all in `packages/core/forecast`)

1. **Closed-form baseline:** Brownian motion barrier formulas, with drift and volatility estimated from recent data. Instant, and used to sanity-check the other models. For example, with zero drift, P(hit upper U before lower L | price S) = ln(S/L) / ln(U/L).
2. **Monte Carlo, GARCH + fat tails:** volatility follows GARCH(1,1), innovations are Student-t, with intraday seasonality (volatility depends on time of day/session). 10k–100k paths, run in the worker.
3. **Filtered historical simulation:** bootstraps the asset's own standardized historical returns, rescaled to current volatility. Keeps real-world tail shapes.
4. **Historical analog check:** "In past situations where the levels were this many ATRs away, what happened?" Gives an empirical frequency.

The results are blended with weights from config, and the UI shows how much the models disagree as a **confidence** indicator.

### 6.3 Calibration (required before we trust it)

A backtest harness runs thousands of past questions with no look-ahead (only data available at the time) and reports the **Brier score** and a **reliability diagram** ("when we said 70%, it happened 68% of the time"). The calibration summary is shown in the UI next to each forecast.

### 6.4 Forecast panels

**Forecast panel**
- **Question builder:** subject (from its link color, or chosen directly) → question type (Q1–Q4) → levels (as price, %, or ATR multiples) → horizon.
- **Linked-panel integration:**
  - the chosen levels are drawn on Price Charts with the same link color;
  - clicking a level on a linked chart (support/resistance, VWAP, pivot) fills it in;
  - the expected move/distribution is offered to a linked Risk / Sizer panel for stop placement.
- **Results that adapt to panel size:**
  - *small:* a compact probability readout and median time-to-hit;
  - *medium:* adds the per-model breakdown;
  - *maximized* (`` ` ``): a fan chart of simulated paths with levels, a time-to-hit histogram, the full model breakdown and calibration notes.
- Several Forecast panels can be open at once (e.g. BTC vs ETH, or one asset with two level pairs).
- *Save to Journal* in the panel menu.

**Forecast Journal panel**
- Saved forecasts, each automatically marked as resolved once its outcome is known (which level hit first, the actual time taken).
- Running calibration of your saved forecasts (Brier score, reliability chart), next to the model's own backtest calibration from §6.3.
- Clicking an entry reopens it in a Forecast panel.

---

## 7. App Shell, Design and Customization

- **Left rail** (from `config/navigation.ts`): Analysis, then *Trade* and *Automation* shown disabled as "coming soon", Settings at the bottom. There is no Forecast section; forecasting lives in panels (§6). Each section's main area is a panel workspace (§5.7).
- **Visual direction ("alien computer"):** near-black background, thin glowing hairline borders, one or two luminous accent colors, monospace data font plus a clean display font, subtle grid/scanline texture, restrained motion (number ticks, gauge sweeps). Up/down colors are colorblind-safe and configurable. All tokens live in `config/theme.ts`.
- **Customization:** Premiere-style dockable panels and saved workspaces (§5.7), link colors, remappable shortcuts, theme choice, default timeframes, custom groups. Saved to the database per user, with localStorage as a fallback.
- **Keyboard-first:** Premiere Pro shortcut set (§5.7), Ctrl+K command palette, sufficient contrast.
- **Desktop-first:** mobile is a low priority, with a basic one-panel-at-a-time fallback only.

---

## 8. Backend Jobs (worker)

| Job | Cadence |
|---|---|
| Live tick ingestion → 1m candles | Streaming |
| Indicator + score recompute | On candle close per timeframe (5m, 15m, 1h, 4h, 1D) |
| Group/market aggregation | After member scores update |
| News polling | Every 30–120s per source (config); faster in Surge Mode |
| News clustering + LLM scoring | On new items (queued, rate-limited, cost-capped) |
| Bellwether move detection | Every tick/minute |
| Forecast simulations | On request (queued; results cached by inputs) |
| Backfill / retention / continuous aggregates | Scheduled |

The worker publishes updates to Redis, and the web app streams them to browsers over SSE.

---

## 9. Future-Proofing for Trading and Automation (not built in this plan)

- A `BrokerAdapter` interface stub in `packages/data` (place/cancel/positions), so the Trade section can plug in later.
- Scores, indicators and forecasts are exposed as typed functions/events. That lets a later **Automation** section build strategies on the same signals, and backtest them with the Forecast calibration harness.
- These items get recorded in `App Future Features To-do List.md`.

---

## 10. Phased Delivery

Each phase ends in a runnable app and updated `docs/dev_notes` (architecture docs + a `Features/` file per major feature).

| Phase | Deliverable | Done when |
|---|---|---|
| **0. Foundation** | Monorepo, TS/ESLint/Prettier, Vitest, docker-compose (Timescale + Redis), Drizzle schema v1, `@config` path alias, `.env.example`, filled `site_metadata.ts` | `pnpm dev` brings up web (18000) + worker (18001); tests run in CI-ready form |
| **1. Shell + panel system** | Theme tokens, left rail, dockview panel system: panel registry, panel chrome (subject/timeframe chips, link dot, ☰ menu), docking/tabs/floating/pop-out, link-color bus, workspace save/switch/reset/edit, Window menu, Premiere shortcut layer (+ verification against Premiere's key map), shortcut editor, placeholder panels for every type, basic mobile fallback | Can build, save, switch and reset workspaces; `` ` `` maximizes the hovered panel; link colors propagate a subject change across panels; layouts survive a reload |
| **2. Market data** | Provider adapters (crypto first, then equities), asset registry + search, candle backfill + live stream, SSE price push with shared per-subject subscriptions, real **Price Chart** panel | Two Price Chart panels on different assets update live; a third linked panel follows a link-color selection |
| **3. TA engine** | Indicator library + TA-Lib parity tests; indicator overlays in Price Chart; **Technical Sentiment** panel (raw readings) | All indicators match reference values within tolerance |
| **4. Scoring + groups** | Asset/group/market scores for all timeframes, default groups, user group CRUD, score history + validation report; **Market Pulse**, **Group Heatmap**, **Screener**, **Scorecard**, **Breadth**, **Derivatives** panels; Technical Sentiment completed | Day Trading and Market Scan workspaces fully live |
| **5. Risk toolkit** | Volatility/GARCH, VaR/CVaR, correlation; **Risk / Position Sizer** and **Correlation Matrix** panels | Risk panels show correct values for their subject (unit-tested) |
| **6. News + Surge Mode** | Ingestion, clustering, LLM impact scoring with cost cap, sentiment component wired into scores, bellwether detector + Event Cards; **News Feed**, **Fundamental Sentiment**, **Economic Calendar**, **Alerts / Surge Log** panels | A simulated sharp BTC move triggers Surge Mode and an attributed Event Card; News Desk workspace live |
| **7. Forecast Tool** | Closed-form + Monte Carlo + FHS + analog models, calibration harness + reliability report; **Forecast** panel (size-adaptive results, levels drawn on linked charts) and **Forecast Journal** panel | Q1–Q4 return answers in under ~3s; calibration report generated; Forecasting workspace live |
| **8. Polish + hardening** | Command palette refinements, error/loading states, rate-limit/backoff, logging, performance pass (many panels open at once), full docs refresh | Perf targets met with 15+ live panels; all `dev_notes` files current |

**Suggested order note:** Phases 5 and 7 depend only on Phases 2–3, so the Forecast Tool can be pulled earlier if you want it sooner.

---

## 11. Decisions (resolved 2026-12-09)

1. **Data budget:** free crypto sources + a low-cost equity tier (Alpaca or Polygon starter). No X API at first.
2. **Users:** single user with simple auth, and a schema that already supports multiple users.
3. **Hosting:** local-first development; later Vercel (web) + Fly.io/Railway (worker) + managed Timescale/Redis.
4. **Score scale:** **0–100**, "fear/greed" style (0 = max bearish, 50 = neutral, 100 = max bullish), with label bands. News *story* impact numbers stay signed (−100…+100), because a story pushes the market down or up.
5. **LLM spend cap:** **$5/day** for news scoring (configurable in `config/news.ts`); rule-based scoring takes over when the cap is reached.
6. **Price of record:** Coinbase spot for crypto prices/candles; Binance perpetual futures for funding, open interest and liquidations data.

---

## 12. Risks and Mitigations

| Risk | Mitigation |
|---|---|
| Scores that look good but don't predict anything | Store score history; validate against forward returns before tuning weights (§5.2) |
| Overconfident forecasts | Fat-tailed models, ensemble disagreement shown as confidence, required calibration reports (§6.3) |
| Look-ahead bias in backtests | Point-in-time data access in the harness; tests that feed it future data must fail |
| API rate limits / outages | Provider abstraction, backoff, fallback providers, cached last-good values with "stale" markers in the UI |
| LLM cost/latency on news floods | Cluster first, cheap model first, daily cost cap, rules fallback |
| Indicator bugs | TA-Lib parity tests for every indicator |
| Many live panels slow the UI | Shared per-subject subscriptions, paused hidden panels, throttled re-renders, perf budget tested with 15+ panels |
| Browser blocks some Premiere shortcuts | Panel-menu entries + nearest free key; optional desktop wrapper later |
| Not financial advice | Visible disclaimer; outputs presented as probabilities with confidence, never as certainties |

---

## 13. New `.env` Values (to be added to `.env.example` in Phase 0)

`DATABASE_URL`, `REDIS_URL`, `ANTHROPIC_API_KEY`, `COINBASE_API_KEY` / `COINBASE_API_SECRET` (optional for public data), `ALPACA_API_KEY` / `ALPACA_API_SECRET` or `POLYGON_API_KEY`, `FINNHUB_API_KEY`, `CRYPTOPANIC_API_KEY`, `FRED_API_KEY`, `REDDIT_CLIENT_ID` / `REDDIT_CLIENT_SECRET`, `X_BEARER_TOKEN` (optional), `AUTH_SECRET`.

---

## 14. Documentation Tasks Alongside Development

- Fill and maintain `App Software Architecture.md`, `App UI Architecture.md`, `App Full Description.md` (removing the `AGENT-EMPTY_` prefix when first filled).
- Create a `Features/` file per major feature as it is built: `1 - Panel & Workspace System.md` (created 2026-12-09), then e.g. *Market & Group Scores*, *Technical Analysis Engine*, *News & Surge Mode*, *Risk Toolkit*, *Forecast Tool*.
- Record trading/automation ideas in `App Future Features To-do List.md`.

---

## 15. Progress Log

### Phase 0: Foundation (complete, 2026-12-09)

**Delivered:**
- npm-workspaces monorepo: `config` (`@tcc/config`), `packages/core`, `packages/data`, `apps/web`, `apps/worker`.
- Tooling: shared `tsconfig.base.json`, ESLint flat config, Prettier, Vitest.
- `docker-compose.yml` (TimescaleDB pg17 + Redis 8) and `.env.example`.
- Drizzle schema v1: users, preferences, assets, groups, workspaces, and a `candles_1m` hypertable via a custom migration.
- Worker health API with DB/Redis checks.
- Next.js 16 web app: config-driven metadata, robots/sitemap/manifest, 404/error/loading pages, `/api/health`, and theme tokens turned into CSS variables.
- Filled `site_metadata.ts`.
- Filled `App Software Architecture.md`, `App UI Architecture.md`, `App Full Description.md` and `App Future Features To-do List.md`.

**Verified:**
- `npm run check` (typecheck + lint + 14 unit tests) passes.
- `next build` passes.
- Web and worker started together; all endpoints responded correctly.

**Changes from the plan:**
- **npm workspaces instead of pnpm.** Corepack on this machine fails with outdated signing keys.
- **TypeScript 6.0 instead of 7.** typescript-eslint and eslint-config-next don't support TS ≥ 6.1 yet.
- **ESLint 9.** ESLint 10 is not yet confirmed to work with eslint-config-next.
- **Config is imported as the `@tcc/config/<file>` workspace package** instead of an `@config/*` path alias. It resolves the same way in Next.js, tsx, Vitest and drizzle-kit.
- **Docker-dependent steps:** done 2026-12-12. `infra:up` brought up healthy containers, and `db:migrate` created all 7 tables plus the `candles_1m` hypertable (TimescaleDB 2.32.3). The worker `/health` reported `ok` for both the database and Redis.
- **Port 18000 conflict.** Another local project already listened on 18000. Resolved 2026-12-10: the web app and worker now add 10 and retry when their port is taken (`DEV_PORT_STEP`, `@tcc/node-utils`).

### Phase 1: App shell + panel system (complete, 2026-12-12)

**Delivered:**
- App shell: left rail (Analysis; Trade/Automation disabled "Coming later"; Settings), `/` → `/analysis` redirect, Settings page (shortcut editor, reset all workspaces).
- dockview panel workspace themed from `config/theme.ts`: all 16 panel types (placeholder bodies), multiple instances per type, tabs with link color + subject, panel header (subject picker, timeframe, link color, ☰ menu: Maximize, Undock, Pop Out, Close Others, Close).
- Workspaces: 6 built-ins from `config/workspaces.ts`; Workspace menu (switch, Save Changes, Save as New, Reset to Saved, Reset to Factory, Edit Workspaces: rename/reorder/hide/delete); unsaved-changes dot; live layouts survive reloads and switching.
- Window menu (open a new instance of any type), Ctrl+K command palette (send asset/group to the active panel, open panel, switch workspace).
- Link-color bus; Premiere-style shortcut layer (`` ` `` under cursor, Shift+`` ` ``, Alt+Shift+N, Shift+N, Ctrl+Z/Ctrl+Shift+Z, Ctrl+Alt+K editor with record/conflict/reserved-key handling); works in pop-out windows.
- Persistence: `/api/workspaces` + `/api/preferences` (zod-validated) over new `packages/data` repositories; localStorage mirror and a "Local only" fallback. Migration `0002` (workspace `hidden` column; `layout`/`saved_at` nullable).
- Mobile fallback: one panel at a time.

**Verified:**
- `npm run check` (typecheck + lint + 33 unit tests), Prettier, and `next build` pass.
- API round-trips (save/list/delete workspaces, save/read preferences) against Postgres.
- In Chrome: Day Trading renders; `` ` `` maximize/restore; Ctrl+K → ETH propagates to all red-linked panels and shows the modified dot; Ctrl+Z / Ctrl+Shift+Z; Alt+Shift+2 / Alt+Shift+1 keep unsaved changes; Workspace menu and shortcut editor open; no console errors.

**Changes from the plan:**
- **`dockview-react`** instead of `dockview` (React bindings moved to their own package).
- **Own undo/redo.** dockview's `layoutHistory` is in the paid `dockview-enterprise`; we snapshot layouts ourselves (`LAYOUT_HISTORY` in `config/ui_config.ts`).
- **No Ctrl-drag-to-float** (dockview doesn't support it); use *Undock Panel*.
- **Panel Group Settings** menu item deferred.
- **Root `.env` is loaded by the web launcher** (`apps/web/scripts/next.ts`). Next resets `process.env` to its own snapshot, so values loaded only in `next.config.ts` never reached API routes.
- **Still to do:** verify the shortcut map against Premiere Pro's current defaults (Windows + Mac).

### Phase 2: Market data (complete, 2026-12-14)

Details: `Features/2 - Market Data & Price Chart.md`.

**Delivered:**
- Provider adapters in `packages/data/src/market`: Coinbase (crypto, public, no key) and Alpaca (US equities, key-gated); `MarketDirectory` for symbol resolution + search; candle history cached in a new `candles` hypertable.
- Pure candle math in `packages/core` (`bucketStart`, `aggregateCandles`, `applyTradeBatch`, `mergeCandles`).
- Worker live service: Coinbase/Alpaca WebSocket feeds (reconnect/backoff/idle), trade batching → Redis pub/sub, closed 1m bars → database; `/health` reports feed status.
- Web: `/api/candles`, `/api/assets/search`, `/api/stream` (SSE) with a shared per-process Redis hub; one browser stream per window shared by all panels (refcounted per symbol).
- **Price Chart** panel (lightweight-charts 5): candles + volume, interval switcher, OHLC legend, live badge, `=`/`-`/`\` zoom, local-time axis, paused when hidden. Subject picker now searches provider symbols.
- Migrations `0003`–`0005`: `candles` table + hypertable; `candles_1m` dropped (it never held data).

**Verified:**
- `npm run check` (typecheck + lint + 58 tests), Prettier, and `next build` pass.
- APIs against live Coinbase: 500 1H BTC bars; 4H ETH bars built from 1H; search ("sol", "doge"); AAPL → `unknown` + `equitiesUnavailable`; invalid input → 400.
- In Chrome with Docker + worker: two Price Charts on different assets (DOGE, BTC) both *Live*; BTC price/volume ticked over 15s (34 batches; DOGE 1 trade at that hour, confirmed in Redis); red-linked panels followed DOGE; interval switch; 5-decimal DOGE prices; worker wrote closed 1m bars; closing a chart let its want key expire so the worker stops streaming it; no console errors.
- Without Docker: charts still load history (provider-only), badge shows *Live feed offline*, "Local only" chip shown.

**Changes from the plan:**
- **No continuous aggregates.** Each interval's history comes from the provider and is cached in one `candles` table keyed by interval (continuous aggregates would need years of 1m backfill). See the feature doc §4.1.
- **TanStack Query not adopted yet** (simple de-duplicated fetch for now).
- **Equities (Alpaca) untested live** — no keys yet. Polygon not implemented.
- Binance perps data (funding/OI) deferred to the Derivatives panel (Phase 4).

### Phase 3: TA engine (complete, 2026-12-14)

Details: `Features/3 - Technical Analysis.md`.

**Delivered:**
- Indicator library in `packages/core/src/indicators`: everything in §5.1 except cumulative volume delta (needs trade sides). Readings engine `packages/core/src/technical.ts` with signal/state tags and "what changed".
- Price Chart *Indicators* menu: 8 overlays (EMA stack, VWAP ±σ, Bollinger, Keltner, Supertrend, Ichimoku, pivots, S/R) and 6 panes (RSI, MACD, Stoch RSI, ADX/DMI, ATR, OBV), saved per panel, updated live.
- **Technical Sentiment** panel: 26 readings in 6 groups, tally bars, changes in the last 3 bars, live refresh.
- Shared candle feed (`lib/market/candle-feed.ts`) used by both panels.

**Verified (done-when: "all indicators match reference values within tolerance"):**
- 44 parity cases at 1e-9 relative tolerance: TA-Lib 0.8.4 for the indicators it has, independent NumPy implementations for the rest (`scripts/reference/`).
- `npm run check` (130 tests), Prettier, `next build` pass.
- In Chrome: overlays/panes on BTC and ETH; levels labelled; Technical Sentiment follows the red link (BTC → ETH); compact layout; with Docker + worker, RSI/MACD panes and the readings update live; no console errors.

**Changes from the plan:**
- Readings are **raw** this phase, as planned; group/market readings wait for Phase 4 scoring.
- Neutral midpoints instead of TA-Lib's 0 for flat windows; bias-corrected Hurst (see the feature doc §4).
- CVD deferred (needs trade sides from the worker).

### Phase 4: Scoring + groups (complete, 2026-12-14)

Details: `Features/4 - Scores & Groups.md`; design: `Plans/2 - Phase 4 Scoring & Groups Design.md`.

**Delivered:**
- Scoring engine (`packages/core/src/scoring`): asset / group / market scores as causal series for all three timeframes, confidence, coverage, breadth. Worker `ScoreService` → Redis snapshots + `scores` hypertable history.
- Groups: built-ins from config + user edits / custom groups (`asset_groups.symbols`), `/api/groups`, group editor (Heatmap and Settings).
- Panels: Market Pulse, Group Heatmap, Watchlist / Screener (saved screens), Scorecard, Breadth, Derivatives; Technical Sentiment TA score + group/market view.
- Derivatives from OKX (funding, OI, basis, liquidations), used in the asset score and the Derivatives panel.
- Validation report `npm run report:scores`.
- Migrations `0006`–`0008` (group symbols, `scores` table + hypertable; `asset_group_members` dropped).

**Verified (done-when: "Day Trading and Market Scan workspaces fully live"):**
- `npm run check` (153 tests, including a no-look-ahead test), Prettier, `next build` pass.
- In Chrome with Docker + worker: both workspaces show live scores on all three timeframes. Heatmap → Screener/Breadth follow DeFi; Screener row → Price Chart follows UNI; Scorecard points sum to the score. Group editor creates a group, which is scored by the worker within seconds (then deleted). Derivatives panel loads BTC from OKX. Technical Sentiment shows DeFi's members. No console errors.

**Changes from the plan:**
- **OKX instead of Binance** for derivatives (Binance futures: HTTP 451 from this network; Bybit: 403).
- Scores reach browsers by **polling** `/api/scores` (15s), not SSE.
- **Validation:** short-horizon IC is negative (crypto mean reversion in this window). Weights left unchanged pending a decision; see the feature doc §4.
- Equities untested live (no Alpaca keys); CVD still deferred.
- Fixed along the way: built-in group members resolve within their group's asset class (META/DIA no longer match Coinbase tokens); the Workspace menu now closes after switching workspace.

### Phase 5: Risk toolkit (complete, 2026-12-14)

Details: `Features/5 - Risk Toolkit.md`; design: `Plans/3 - Phase 5 Risk Toolkit Design.md`.

**Delivered:**
- Risk math (`packages/core/src/risk`): GARCH(1,1) (variance targeting, QMLE, Nelder–Mead), multi-step forecast, `expectedMove()`; VaR/CVaR historical, parametric (exact price-space) and filtered historical (seeded GARCH bootstrap); timestamp-aligned correlation, beta, correlation matrix, rolling average correlation; Sharpe, Sortino, max drawdown, capped half-Kelly; position sizing with R targets and an isolated-margin liquidation check; `riskReport()`.
- `/api/risk` and `/api/correlation` (web server, 60s memo) via `packages/data/src/risk-engine.ts`.
- Panels: **Risk / Position Sizer** and **Correlation Matrix**. The Risk workspace is fully live; the Day Trading and Forecasting workspaces gain a live Risk / Sizer.
- The score snapshot's expected move (Screener) now uses the same GARCH `expectedMove()`; `SCORE_SERVICE.bars` 500 → 1,000.

**Verified (done-when: "Risk panels show correct values for their subject (unit-tested)"):**
- `npm run check`: 177 tests (24 new risk tests against closed-form / hand-computed values, incl. GARCH parameter recovery). Prettier and `next build` pass.
- Live (Docker + worker): BTC risk report consistent (Screener exp move ±2.29% = Risk panel σ 0.0229; FHS VaR between parametric and historical as fat tails predict). Correlation for Crypto Majors / DeFi / market basket, plus the error cases (unknown group, invalid window, AAPL without keys). In Chrome: Risk workspace live; sizer math checked by hand (long and 100× short with the liquidation warning); Screener row → Risk panel follows ARB; matrix window/order/hover work; narrow Day Trading panel fixed (stop controls span two columns). No console errors.

**Changes from the plan:**
- Volatility annualized with Technical Sentiment's `barsPerYear(interval, assetClass)` so both panels agree.
- The market correlation subject is a configured cross-asset basket, not all 74 symbols.
- Equities untested live (no Alpaca keys): SPY benchmark and the basket's ETFs show as unavailable.

### Phase 6: News + Surge Mode (complete, 2026-12-14)

Details: `Features/6 - News & Surge Mode.md`; design: `Plans/4 - Phase 6 News & Surge Mode Design.md`.

**Delivered:**
- Ingestion from 10 keyless RSS/Atom sources, entity tagging, scope, a rule-based impact lexicon, Jaccard/entity clustering with a confirmation boost, Postgres persistence (`news_items`), and a Redis feed with `/api/news`.
- Optional LLM impact scoring and attribution (`ANTHROPIC_API_KEY`): Haiku 5.5, escalating to Sonnet 5.5, with structured outputs and a **$5/day cost cap** tracked in Redis.
- **News (FA) component wired into scores** (`news.stories`). The Screener's FA column is live, and `PENDING_COMPONENTS` is empty.
- Bellwether surge detector (BTC, ETH, SPY, QQQ; z-score + volume), Surge Mode (faster polling + Google News search), and **Event Cards** with rule and LLM attribution and follow-ups. Surges are stored in `surge_events`.
- Panels: News Feed, Fundamental Sentiment, Economic Calendar (Forex Factory, `/api/calendar`), Alerts / Surge Log. The News Desk workspace is live.
- Dev simulation: `npm run surge:simulate -w @tcc/worker -- BTC -0.03` (with a planted, labelled cause, or `--no-cause`).
- Migration `0009`.

**Verified (done-when: "a simulated sharp BTC move triggers Surge Mode and an attributed Event Card; News Desk workspace live"):**
- `npm run check`: 199 tests (22 news tests). Lint and Prettier pass.
- Live (Docker + worker): 108 clusters from 9–10 feeds. A simulated −3% BTC move opened a surge (z −8.0) and Surge Mode, and the Event Card was **attributed** (rules, 82% confidence) to the planted cause. Without a planted cause, the card stays *unexplained* (no real story scored above the minimum), as it should.
- In Chrome, all four News Desk panels were live: the pinned Event Card, the Surge Log, FA scores and the calendar.

**Changes from the plan:**
- The simulation plants a labelled cause story, so attribution is checked against a known answer. Planted stories are never saved or scored.
- Kind weights were added after the live run: search-only stories ×0.35, price recaps ×0.3. Without them, the market FA swung to 28 during a surge.
- LLM untested live (no key); equity bellwethers untested (no Alpaca keys).

### Phase 7: Forecast Tool (complete, 2026-12-15)

Details: `Features/7 - Forecast Tool.md`; design: `Plans/5 - Phase 7 Forecast Tool Design.md`.

**Delivered:**
- One engine for Q1–Q4 (first hit, terminal, touch, time to touch) over 15m–30d horizons. Four models: closed-form (Brownian motion on the GARCH variance clock, with image series), Monte Carlo (GARCH, Student-t, time-of-day seasonality, Brownian-bridge crossings), FHS (bootstrapped residuals) and analogs (ATR-scaled levels, real highs and lows replayed).
- A weighted blend with a model-agreement confidence label.
- `/api/forecast` (60s cache). Calibration harness: `npm run report:forecast` produces Brier, base rate and reliability per question and interval, saved and served at `/api/forecast/calibration`.
- **Forecast** panel: question builder in Price, % or ATR mode; results adapt to the panel size (headline → model table → fan, histogram, inputs, reliability). Levels are drawn on linked Price Charts, *Pick* sets a level from a chart click, and the horizon's 5% / 95% price is offered to a linked Sizer as a stop.
- **Forecast Journal**: entries saved to the DB and resolved by the worker every 5 minutes (early when the answer is known). Shows your Brier vs the model's backtest, and reopens an entry in the Forecast panel.
- Migration `0010` (`forecast_journal`, `forecast_calibrations`). The Forecasting workspace is live.

**Verified (done-when: "Q1–Q4 return answers in under ~3s; calibration report generated; Forecasting workspace live"):**
- `npm run check`: 218 tests (19 forecast tests). Lint and Prettier pass.
- Live (Docker + worker): Q1–Q4 for BTC and ETH answered in **0.22–0.85s**. The calibration report covered 1,200 questions on BTC, ETH and SOL in 105s; the blend beat the base rate on all four questions (Q1 0.128 vs 0.156, Q2 0.084 vs 0.093, Q3 0.215 vs 0.236, Q4 0.215 vs 0.244).
- A journal Q4 entry resolved early on a touch.
- In Chrome, the Forecasting workspace was live: all layouts, chart levels, Pick, *Use as stop*, *Save to journal* and reopening worked.

**Changes from the plan:**
- Forecasts compute in the web server, not a worker queue: they are fast enough.
- Q3 and Q4 under-forecast touches at low probabilities. This is an open item; the weights were not tuned on one report.
- Equities untested live (no Alpaca keys).

### Phase 8: Polish & hardening (complete, 2026-12-16)

Details: `Features/8 - Observability & Performance.md`; design and all measurements: `Plans/6 - Phase 8 Polish & Hardening Design.md` (§8).

**Delivered:**
- **Measurement:** perf overlay (`?perf=1` or the palette), a 16-panel stress workspace (palette action), `npm run perf:probe`, and memory in both health endpoints.
- **Crash isolation:** an error boundary around every panel body with *Reload panel*.
- **One polling hook** (`usePoll` / `PollHub`):
  - one request per URL per window;
  - nothing at all while the tab is hidden;
  - error backoff to 5 minutes, with the last good data kept as *stale*;
  - `refreshPoll` after mutations.
  - Used by forecast, calibration, journal, risk, correlation, derivatives and calendar.
- **Server:**
  - `withRoute` on every API route except health and the SSE stream (rate limit, timing, request ids on 500s);
  - token-bucket rate limits (compute 60/min, read 600/min → 429 + `Retry-After`);
  - the `ttl-cache` fixed (per-entry TTL, LRU, pending kept);
  - at most 4 in-flight requests per provider host.
- **Logging:** `@tcc/node-utils/logger` with `LOG_LEVEL` (new optional env value), JSON in production, used by the worker, `@tcc/data` and the API routes.
- **States:** Retry and failure reasons on panel errors, a *stale* note, and a connection banner.
- **Palette:**
  - ranked matching with highlights;
  - full asset search;
  - recent items;
  - actions with shortcut hints;
  - typed-ticker guesses rank below real matches.
- **Performance:** candle feeds shared per symbol|interval.
- **Forecast:** a fit/holdout recalibration experiment at the end of every calibration report.

**Verified (done-when: "performance targets met with 15+ live panels; all dev_notes current"):**
- `npm run check`: 256 tests (38 new). Lint and Prettier pass; the production build passes.
- 16 live panels, foreground: median **145 fps**, p95 frame 7.6–13.9 ms, long tasks 0–2/min after start-up.
- Heap: 46–53 MB over 15.7 minutes with no upward trend.
- Requests: 5 candle history loads for 5 unique feeds; API p95 within target.
- Limitation: Chrome backgrounded the tab after ~2 minutes in both runs, so the full 15-minute frame-rate run was not possible (Plan 6 §8.3).
- Rate limit live: 21 × 200, then 429 `retry-after: 1`. Production logs are JSON lines.
- **0 requests while the tab is hidden** (166 s); every overdue poll catches up once when the tab is shown.
- A journal entry resolved at expiry, live.
- Palette live: *stress* now ranks the workspace and the action above *Show STRESS*.
- Docs: every `dev_notes` file reviewed and updated; `Features/8` added.

**Changes from the plan:**
- Isotonic recalibration of Q1–Q4 was tried and **rejected**: it made the holdout worse on every question (Plan 6 §8.4).
- No skeleton rows, no Screener / Heatmap memoization, and no unfocused-chart throttling: the measurements showed nothing to gain.
- The calendar stays on its own fetch (30-minute cache), now behind the per-host cap.
- No error-boundary component test: the test environment has no DOM (To-do).
- Found while measuring and fixed:
  - the hidden-tab polling of the old per-panel pollers;
  - a Forecast panel's minute-by-minute URL change fetching while hidden;
  - the palette running *Show STRESS*;
  - the `ttl-cache` eviction bug;
  - tied probabilities in the new isotonic fit (caught by its test).

### Follow-up: Forecast accuracy (Plan 7, 2026-12-17)

Design and all results: `Plans/7 - Forecast Accuracy Design.md`.

**Delivered:**
- The calibration harness grew 7×: 8 symbols and per-horizon origin spacing, for 2,096 questions per question type.
- `npm run experiment:forecast`: a time holdout, offline re-blending, paired cluster-bootstrap Brier intervals, and a decision rule fixed before the run.
- A range adjustment (κ), built behind a config switch.
- The daily calibration report runs in a worker child process, with retention (60 reports).
- Report history in `/api/forecast/calibration` and a *Backtest history* table in the Journal panel.

**Result:**
- The blend beats the base rate on all four questions on the holdout. The "Q3 worse than base" seen in Phase 8 was small-sample noise.
- No candidate passed the rule:
  - κ had no measurable effect (κ is about 1.0–1.2 on these assets);
  - touch weights gave −0.002, which is not significant;
  - isotonic recalibration made the holdout significantly worse.
- Forecasts are unchanged.
