# 3 - Phase 5: Risk Toolkit (design)

**Status:** Complete (2026-12-14). How it turned out: `Features/5 - Risk Toolkit.md`. One change from this design: volatility is annualized with the existing `barsPerYear(interval, assetClass)` from Technical Sentiment, so both panels show the same annualized numbers. Implements Phase 5 of `1 - Initial Development Plan.md` (§5.6, §10).
**Done when:** the Risk / Position Sizer and Correlation Matrix panels show correct values for their subject, and the math behind them is unit-tested against closed-form or hand-computed reference values.

---

## 1. Decisions

| Topic | Decision | Why |
|---|---|---|
| Where the math lives | Pure functions in `packages/core/src/risk/` (no I/O). | Same pattern as indicators and scoring: everything is unit-testable without a database or network. |
| Where risk reports are computed | On the **web server**, on demand: `/api/risk` (one asset) and `/api/correlation` (a group or the market). Responses are cached briefly in memory (`RISK.cacheMs`), so several panels share one computation. | Risk is only needed for the subjects someone is looking at, unlike scores (needed for every asset all the time). The correlation matrix needs the candles of every member: one server request instead of 20+ browser fetches. |
| Position sizing | Computed **in the browser** from the risk report plus the panel's inputs. | It must react instantly to every keystroke; it is a cheap pure function. |
| Volatility model | **GARCH(1,1)** with variance targeting (ω = (1 − α − β) × sample variance), fitted by Gaussian quasi-maximum likelihood with Nelder–Mead on unconstrained parameters. Falls back to realized volatility when the fit fails or is degenerate. | Variance targeting leaves two parameters, which makes the fit fast and robust on 1,000 bars. QMLE is consistent even when returns are fat-tailed. |
| One expected move everywhere | The Screener's expected-move column (score snapshot) and the Risk panel use the **same function** (`expectedMove()`: GARCH forecast over the timeframe's horizon), on the same number of bars (`SCORE_SERVICE.bars`, raised from 500 to 1,000). | Two different "expected move" numbers for the same asset next to each other in the Risk workspace would be confusing. More bars also make VaR at 99% meaningful (≥ 10 tail observations). |
| VaR / CVaR | Three methods at each confidence level in `config/risk.ts`, over the timeframe's horizon (`SCORE_HORIZON_BARS`), reported as positive loss fractions: **historical** (overlapping h-bar returns), **parametric** (normal, σ from GARCH cumulative variance), **filtered historical** (GARCH-standardized residuals rescaled by the forecast σ). | Plan §5.6. Filtered historical combines today's volatility with the empirical (fat) tail shape. |
| Correlation alignment | Returns are computed on the **intersection of bar timestamps** of the two series (close-to-close between shared timestamps). | Crypto trades 24/7 and equities don't: aligning first means an equity's overnight move is compared with crypto's move over the same span. |
| Market correlation subject | A configured cross-asset basket (`RISK.correlation.marketBasket`: crypto majors + SPY, QQQ, GLD, TLT, UUP), not every asset. | 74 assets make an unreadable matrix. |
| Benchmarks | Beta and correlation against **BTC** and **SPY** (`RISK.benchmarks`). SPY is missing until Alpaca keys are set; the panel says so. | Plan §5.6. |
| Kelly | Continuous Kelly f* = μ / σ² from per-bar log returns over the lookback, then × `kellyFraction` (half-Kelly) and capped at `kellyCap`. Shown with a "not advice" note. | Full Kelly on noisy estimates oversizes. |
| Leverage check | Linear USDT-margined perp, isolated margin: liquidation ≈ entry × (1 ∓ 1/L ± mmr). Warn when the stop lies beyond the liquidation price. | Plan §5.6 "liquidation-distance check". Exchange-specific tiers are out of scope. |

## 2. Core module (`packages/core/src/risk/`)

| File | Contents |
|---|---|
| `distributions.ts` | Normal pdf/cdf/inverse cdf, empirical quantile, seeded RNG (tests and later the Forecast Tool). |
| `garch.ts` | `fitGarch`, `garchVariances`, `garchForecast` (per-step and cumulative variance), `expectedMove`. |
| `var.ts` | `historicalVaR`, `parametricVaR`, `filteredHistoricalVaR` (each with CVaR), `horizonReturns`. |
| `stats.ts` | `alignCloses`, `pearson`, `beta`, `correlationMatrix`, `rollingMeanCorrelation`, `sharpe`, `sortino`, `maxDrawdown`, `kellyFraction`. |
| `sizing.ts` | `stopFromAtr`, `positionSize` (size, notional, risk, R targets, leverage, liquidation check). |
| `report.ts` | `riskReport(bars, benchmarks, opts)`: everything the Risk panel shows, as JSON. |

## 3. API

- `GET /api/risk?symbol=&timeframe=` → `RiskReport` (price, interval, horizon, realized + GARCH vol, expected move, VaR/CVaR table, ATR, benchmarks, Sharpe/Sortino/max drawdown, Kelly, conditional-volatility history).
- `GET /api/correlation?subject=group:<id>|market&timeframe=&window=` → symbols, names, matrix (null where too little overlap), average pairwise correlation, its rolling history, members unavailable.

## 4. Panels

- **Risk / Position Sizer** (asset): volatility block (realized, GARCH forecast, long-run, persistence), expected move as % and as a price range, conditional-volatility chart, VaR/CVaR table (3 methods × confidence levels), benchmark beta/correlation, performance stats (Sharpe, Sortino, max drawdown, Kelly). Sizer: account size, risk %, side, entry (live price unless typed), stop by ATR multiple / price / %, leverage → size, notional, risk in $, R-multiple targets, liquidation price and a warning, position VaR. Inputs are saved in the panel's settings.
- **Correlation Matrix** (group / market): a symmetric heatmap on a diverging scale (negative ↔ gray ↔ positive, the number in every cell when there is room, tooltip always), ordered by group order or by average correlation, window setting, average pairwise correlation and its history. Clicking a row label sends that asset to the panel's link color.

## 5. Build order

1. `config/risk.ts` + text/UI config → core risk module + tests.
2. Expected move in the scores switched to `expectedMove()`; `SCORE_SERVICE.bars` → 1,000.
3. `@tcc/data` loaders (`loadRiskInputs`, `loadCorrelationInputs`) → web API routes.
4. Panels, registry, Risk workspace check in Chrome.
5. Docs: `Features/5 - Risk Toolkit.md`, architecture docs, plan log.
