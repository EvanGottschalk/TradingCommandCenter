# 2 - Phase 4: Scoring & Groups (design)

**Status:** Complete (2026-12-14). How it turned out: `Features/4 - Scores & Groups.md`. Implements Phase 4 of `1 - Initial Development Plan.md` (§5.2, §5.3, §10).
**Done when:** the Day Trading and Market Scan workspaces are fully live (every Phase 4 panel in them shows real, updating data).

---

## 1. Decisions

| Topic | Decision | Why |
|---|---|---|
| Where scores are computed | **Worker** (`ScoreService`), every timeframe on its own cadence. The latest snapshot goes to Redis; the web reads it from `/api/scores`. | Plan §8. One computation shared by every panel and browser. |
| Score math | Pure functions in `packages/core/src/scoring/`, computed as **series** (a score for every bar), not just the last bar. | Sparklines, group history and the validation report all come from the same causal code. A test proves no look-ahead: scoring a prefix of the bars gives the same values as scoring all of them. |
| Normalization | Each feature is divided by its trailing root-mean-square (a z-score about **zero**, not about the rolling mean), clipped to ±`clip`, then scaled to −1…+1. | Subtracting the rolling mean (a textbook z-score) would turn a long, steady uptrend into "neutral". |
| Volatility regime | Not directional. It scales **confidence**, with an extra boost for expanding volatility in a falling market (plan §5.2). | |
| Missing components | Their weight is shared among the components that are present. The coverage (share of weight present) lowers confidence. | News (Phase 6), equities (no Alpaca keys yet) and cross-asset data can be missing. |
| Derivatives source | **OKX** public API (funding, open interest history, basis, liquidations). | Binance futures returns HTTP 451 (geo-blocked) from this network, and Bybit returns 403. Decision 6 named Binance; the provider interface lets Binance be added where reachable. |
| Groups storage | Built-ins come from `config/assets.ts`. Edits and custom groups are stored in `asset_groups` with a new `symbols text[]` column. The unused `asset_group_members` table is dropped. | Members must be storable even when their provider isn't configured (e.g. AAPL with no Alpaca keys), which a foreign key to `assets` prevents. |
| Score history | Every run upserts each subject's last *closed* bar into a new `scores` hypertable. | Live track record for the validation report. |
| Score delivery to browsers | Polling `/api/scores` (shared by all panels in a window, paused when none is visible) instead of SSE. | Scores change at most once a minute; a poll is simpler and survives reconnects. |

## 2. Components

| # | Component | Features (each a −1…+1 series) |
|---|---|---|
| 1 | Trend | EMA stack order, close vs EMA 50 (ATR units), ADX-weighted DI spread, regression slope (ATR units), Supertrend, Ichimoku cloud position |
| 2 | Momentum | RSI, MACD histogram, ROC, Stoch RSI, Williams %R |
| 3 | Volume / flow | VWAP deviation (σ), OBV slope, CMF, MFI |
| 4 | Structure | Close vs pivot (ATR units), confirmed swing structure (HH/HL vs LH/LL), opening range (≤ 15m) |
| 5 | Derivatives (crypto) | Funding (contrarian beyond a neutral band), open-interest change confirming the price move |
| 6 | Breadth (group/market) | % of members above VWAP, % above EMA 50, advance/decline |
| 7 | Cross-asset (market) | Dollar (UUP), bonds (IEF), volatility (VIXY vs VIXM): all equities data; needs Alpaca |
| 8 | News | Phase 6 |

- **TA score** (Technical Sentiment) = components 1–4.
- **Asset composite** = 1–5 (+8 later).
- **Group** = liquidity-weighted average of member components, plus breadth.
- **Market** = blend of the *Crypto* and *US Equities* composites, plus cross-asset.

Weights, windows, horizons and bands live in `config/scoring.ts`.

## 3. Validation report

`npm run report:scores` (worker script):
- Recomputes point-in-time score series from history for every universe asset.
- Pairs each score with the forward return over the timeframe's horizon.
- Prints the hit rate, information coefficient (Spearman) and mean forward return per score band, per timeframe and per component.
- Adds the same numbers for stored live history once its horizons have passed.

Results go in the feature doc.

## 4. Build order

1. Config (scoring, derivatives) → core scoring + tests.
2. Data: migration (groups `symbols`, `scores` hypertable), group and score repositories, OKX adapter, `ScoreEngine`.
3. Worker `ScoreService` + validation script.
4. Web APIs: `/api/scores`, `/api/groups`, `/api/derivatives`. Client stores for scores and groups.
5. Panels: Market Pulse, Group Heatmap, Screener, Scorecard, Breadth, Derivatives; Technical Sentiment score header. Group editor.
6. Tests, browser check of Day Trading + Market Scan, docs.
