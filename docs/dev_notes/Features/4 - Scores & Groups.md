# 4 - Scores & Groups (scoring engine, groups, score panels, derivatives)

**Status:** Built (Phase 4, 2026-12-14). Design and decisions: `Plans/2 - Phase 4 Scoring & Groups Design.md`.

---

## 1. What it is

- **Scores (0–100)** for every asset, group and the whole market, on all three timeframes (Scalp 5m, Intraday 1H, Swing 4H). Each has a band (Strong Bear … Strong Bull), a **confidence** and a **coverage**.
- **Groups:** 23 built-in groups (`config/assets.ts`). Users can rename them, change their members or hide them (and restore the default), and create up to 50 custom groups.
- **Panels:** Market Pulse, Group Heatmap, Watchlist / Screener, Scorecard, Breadth and Derivatives, plus Technical Sentiment's TA score and group/market view.
- **Score history** stored in the database, and a **validation report** (`npm run report:scores`).

## 2. How it works for the user

### Market Pulse
- The overall market score for the panel's timeframe, with confidence, coverage and a history line (hover for values).
- Three timeframe tiles. Clicking one switches the panel's timeframe.
- Sub-scores: **Crypto** (Crypto Majors) and **US Equities** (US Indices + Mega-cap Tech). Without Alpaca keys, US Equities says so instead of showing a number.

### Group Heatmap
- Groups × Scalp / Intraday / Swing. Each cell's color runs from gray (50) to full bullish/bearish at ±30 points, and the number is always shown. Hover a cell for its band and confidence.
- `scored/total` after each group name.
- Click a column header to sort by it (click *Group* for the default order).
- Groups with no data (e.g. equity groups without Alpaca keys) are hidden. A footer link shows them.
- Clicking a group sends it to the panel's link color. *Edit groups…* opens the group editor.

### Watchlist / Screener
- Every scored asset in the subject (Market or a group) for the timeframe. Columns: price, Δ (1h on Scalp, 24h otherwise), score, TA, FA (the news component, live since Phase 6; see `Features/6 - News & Surge Mode.md`), relative volume, expected move (since Phase 5: the GARCH forecast from `expectedMove()`, the same number as the Risk panel; see `Features/5 - Risk Toolkit.md`), confidence. Narrow panels hide TA/FA/Rel vol/Conf.
- Sort by any column, filter by text, *All / Bullish / Bearish*. Saved **Screens** (per panel, in the workspace).
- Clicking a row sends the asset to the link color.

### Scorecard
- The composite explained: each component's score, its weight after missing components' weight is shared out, and the **points** it adds to or takes from 50. The points sum to the score minus 50.
- Lists the components not included, with the reason (*Phase 6*, *No data*, *Needs US equities data*).
- For assets: price, TA score, expected move, volatility regime (Bollinger bandwidth percentile).
- An asset in no group is scored in the browser from its candles (no derivatives), with a note saying so.

### Breadth (group or market)
- % of members above VWAP and above EMA 50, advance/decline, dispersion (standard deviation of member scores).
- A participation chart: % above EMA 50 and % above VWAP over time, with a 50% guide.
- Members ranked by score. Click one to send it. For the market, the members are those of its composites.

### Derivatives (crypto assets)
- From the asset's OKX USDT perpetual: funding (normalized to 8h, annualized, countdown to the next settlement), open interest (USD, change over 4 bars), basis (perp mark vs spot index).
- Open interest and price are **two charts on one time axis**, not one dual-axis chart. Below them: funding history bars, basis line, and recent liquidations with long/short totals.
- Refreshes every 30s while visible. Non-crypto assets and assets without a perpetual say so.

### Technical Sentiment
- Asset: the header shows the **TA score**, and each scored reading group (trend, momentum, volume/flow, structure) shows its component score.
- Group / market: the aggregate TA score, its four components, and the members ranked by TA score with each component (click a row to send it).

### Group editor (Heatmap → *Edit groups…*, or Settings → *Asset groups*)
- Built-in groups: rename them, add or remove members (type a symbol and press Enter, or pick a search result), hide them. *Restore default* undoes the edit.
- Custom groups: *New group*, the same fields, *Delete group* (click twice).
- The worker recomputes scores as soon as a group changes. The change shows on the heatmap within a few seconds.
- Needs the database. Without it the editor says so.

## 3. How scores are computed

All the math is in `packages/core/src/scoring/` (pure functions, causal series). Weights and parameters are in `config/scoring.ts`.

1. **Features** per asset bar, each normalized to −1…+1: the feature is divided by its trailing root-mean-square over 100 bars, clipped at ±2, then halved. Component features are in Plan 2 §2.
2. **Components** = weighted mean of their features, mapped to 0–100.
3. **Composite** = timeframe-weighted mean of the components present. Missing components' weight is shared among the rest. *Pending* components don't lower coverage. None are pending since Phase 6, when news became a live component (`news.stories`, see `Features/6 - News & Surge Mode.md`). Assets with no story have no news value, and their weight is shared out.
4. **Confidence** = agreement (how much components point the same way) × coverage × volatility-regime factor. Expanding volatility in a falling market gets a boost.
5. **Group** = liquidity-weighted average (dollar volume^0.5) of member components, plus breadth. Member series are aligned on the last N bar times, with forward-fill.
6. **Market** = blend of the Crypto and US Equities composites, plus cross-asset (UUP, IEF, VIXY vs VIXM; needs Alpaca).

A test proves there's no look-ahead: scoring a prefix of the bars gives exactly the same values as scoring all of them.

### Runtime
- **Worker `ScoreService`** (`apps/worker/src/scores/service.ts`): recomputes Scalp every 60s, Intraday every 5m, Swing every 15m.
  - Each run writes the snapshot to Redis (`tcc:scores:<tf>`, 1h TTL), publishes `tcc:scores:updated`, and upserts each subject's last *closed* bar into the `scores` hypertable.
  - A group change (`tcc:groups:changed`, published by `/api/groups`) triggers an immediate rerun.
- **Data:** each run loads `SCORE_SERVICE.bars` per asset (1,000 since Phase 5, up from 500, so the GARCH expected move has enough history). Candles come through the same cache as the charts (`candles` table + provider). Derivatives come from OKX, cached 5 minutes. Requests are paced per venue, with retries and backoff on 429/5xx.
- **Web:** `/api/scores` reads the Redis snapshots. Every score panel in a window shares one 15s poll (`lib/scores/store.ts`), paused when none is visible.
- **Symbol resolution:** members of a built-in group resolve only within the group's `memberClass` (`crypto`/`equity`), so META and DIA are never mistaken for same-named Coinbase tokens.

## 4. Validation (`npm run report:scores`)

This recomputes point-in-time score series over 1,500 bars of history (300 warm-up) for every universe asset. It pairs each score with the forward return over the timeframe's horizon (Scalp 18 bars, Intraday 8, Swing 6).

First run, 2026-12-14, crypto only (equities need Alpaca keys), about 32,000 scored bars per timeframe. Note: this run still included META and DIA as crypto tokens, before the resolution fix above. They are 2 of 27 assets.

| Timeframe | Hit rate (calls with \|score−50\| > 5) | IC (Spearman) | Strong Bull mean fwd return | Strong Bear mean fwd return |
|---|---|---|---|---|
| Scalp | 46.1% | −0.106 | −0.241% | +0.105% |
| Intraday | 48.0% | −0.080 | −1.054% | −0.102% |
| Swing | 49.2% | −0.035 | +0.554% | −0.119% |

**Reading it:**
- On short horizons, the technical score has been a **contrarian** indicator for crypto in this window (mean reversion). Every TA component's IC is negative on Scalp and Intraday.
- Swing is close to neutral, and its Strong Bull band did go on to rise.
- The composite equals TA in this backtest because historical derivatives aren't backfilled and news (Phase 6) has no history before the worker started collecting it: the news series is NaN before then.
- One regime (a falling market) over about 4–6 months of bars is not enough to re-tune the weights. **The weights were not changed to fit this result. Whether to flip, re-weight or keep them is an open decision.**
- The live `scores` history accumulates from now on. The report scores it once each row's horizon has passed.

## 5. Code map

| Piece | Where |
|---|---|
| Score math | `packages/core/src/scoring/` (`asset`, `combine`, `aggregate`, `snapshot`, `validation`, `types`) |
| Engine (load candles + derivatives, compute) | `packages/data/src/scoring-engine.ts` |
| Groups (merge built-ins + edits, CRUD) | `packages/data/src/groups.ts` |
| Score history | `packages/data/src/score-store.ts`; migrations `0006`–`0008` |
| OKX derivatives | `packages/data/src/derivatives/okx.ts` |
| Worker service + report | `apps/worker/src/scores/service.ts`, `apps/worker/src/scripts/validate-scores.ts` |
| APIs | `apps/web/src/app/api/{scores,groups,derivatives}/route.ts` |
| Client stores | `apps/web/src/lib/scores/{store,subject}.ts`, `lib/groups/store.ts`, `lib/market/derivatives.ts`, `lib/workspace/send.ts` |
| Panels | `components/panels/bodies/{MarketPulse,GroupHeatmap,Screener,Scorecard,Breadth,Derivatives,TechnicalSentiment}Body.tsx`; shared parts `components/scores/parts.tsx`; `components/shell/GroupEditor.tsx` |
| Config | `config/scoring.ts`, `config/assets.ts` (groups, `GROUP_LIMITS`), `config/data_providers.ts → OKX, MARKET_DATA`, `config/ui_config.ts → SCORE_UI`, `config/ui_text.ts → SCORE_TEXT …`, `config/theme.ts → scoreNeutral` |

## 6. Open items
- **Equities:** 47 of the 74 universe symbols (all equities/ETFs, plus the cross-asset inputs) need `ALPACA_API_KEY` / `ALPACA_API_SECRET`. JUP isn't listed on Coinbase.
- **Binance** derivatives (decision 6) are unreachable from this network (HTTP 451). OKX is used instead.
- **Historical derivatives** aren't in the backtest (OKX keeps about 100 periods of OI history).
- **CVD** still needs trade sides from the worker.
- **Retention:** the `scores` hypertable has no retention/compression policy yet.
- Weights: see §4.
