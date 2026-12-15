# 5 - Risk Toolkit (volatility, VaR/CVaR, correlation, position sizing)

**Status:** Built in Phase 5 (2026-12-14). Design: `Plans/3 - Phase 5 Risk Toolkit Design.md`.

---

## 1. What it is

Two panels that answer "how much can this move, how much could I lose, and how big should the position be?":

- **Risk / Position Sizer** (one asset): expected move, a position sizer, GARCH volatility, VaR/CVaR three ways, beta/correlation to benchmarks, performance statistics.
- **Correlation Matrix** (a group, or the market): how the members' returns move together, and whether that has been rising.

Both use the panel's timeframe: its scoring interval (Scalp 5m, Intraday 1h, Swing 4h) and its horizon (`SCORE_HORIZON_BARS`: 18 × 5m = 1.5h, 8 × 1h, 6 × 4h = 1 day).

## 2. How it works for the user

### Risk / Position Sizer

- **Header tiles:** expected move (±1σ over the horizon, as a % and as a price range), GARCH forecast volatility, realized volatility (20 bars) and the long-run level, all annualized the same way Technical Sentiment annualizes volatility. Persistence (α + β) and the half-life of a volatility shock appear under the long-run tile.
- **Position sizer:** account, risk %, Long/Short, entry (follows the live price until you type one; *Use live price* switches back), stop as *ATR ×*, a price or a %, leverage. It shows:
  - size in units and notional value;
  - the amount at risk and where the stop sits;
  - margin and the trade's exposure as a multiple of the account;
  - position VaR at 95%;
  - 1R/2R/3R targets with their gains;
  - with leverage above 1×, the estimated liquidation price.

  Warnings appear when the stop is on the wrong side, when you'd be liquidated before the stop, or when the margin exceeds the account. Inputs are saved in the panel's settings, and a typed entry or stop price is cleared when the asset changes.
- **Volatility history:** GARCH conditional volatility vs realized, annualized, last 120 bars (hover for values).
- **Value at Risk:** the loss not exceeded with 95% / 99% confidence over the horizon (VaR), and the average loss beyond it (CVaR), for a long position, three ways:
  - *Historical:* past overlapping h-bar moves.
  - *Parametric:* normal, with GARCH volatility.
  - *Filtered historical:* past shocks rescaled to today's volatility and simulated through the GARCH model.
- **Benchmarks:** correlation and beta against BTC and SPY. The asset itself is skipped (BTC has no BTC row). SPY shows *no data* until Alpaca keys are set.
- **Performance** over the loaded bars: total return, Sharpe, Sortino, max drawdown, and Kelly fraction (half-Kelly, capped at 25%, 0 when there's no edge). A *not advice* line closes the panel.
- The report refreshes every minute while the panel is visible. The panel follows its link color (e.g. a Screener row click).

### Correlation Matrix

- Toolbar: **window** (100 / 250 / 500 / 1000 returns) and **order** (*Group order* or *Most correlated first*), both saved per panel.
- **Average correlation** of all pairs, then the matrix. The scale is diverging: blue (−1) ↔ gray (0) ↔ orange (+1), deliberately not red/green, since correlation isn't bullish or bearish. The value is printed when cells are at least 34px. Hovering a cell outlines it, highlights its row and column labels, and names the pair under the matrix. Clicking a row label sends that asset to the panel's link color.
- **Average correlation over time:** the mean pairwise correlation over rolling 50-bar windows (60 points), drawn on a 0…+1 scale (lower if it goes negative).
- Members without data are listed, with the Alpaca note when equities are the reason. Groups over 30 members are cut to their first 30, and the panel says how many were left out.
- The **market** subject uses a cross-asset basket (`RISK.correlation.marketBasket`): crypto majors plus SPY, QQQ, IWM, GLD, TLT, UUP.

## 3. How it is computed (`packages/core/src/risk/`)

| Piece | Method |
|---|---|
| GARCH(1,1) | `e_t = r_t − μ`, `σ²_t = ω + α e²_{t−1} + β σ²_{t−1}`, with variance targeting `ω = (1 − α − β)·v`. Fitted by Gaussian quasi-maximum likelihood (Nelder–Mead on logistic-transformed persistence and α share, persistence capped at 0.9995). Null when there are fewer than 100 returns, a flat series, or a degenerate (integrated) fit. |
| Forecast | `σ²_{T+k} = v + (α+β)^{k−1}(σ²_{T+1} − v)`; the horizon variance is the sum over k = 1…h. |
| Expected move | `expectedMove()`: √(GARCH horizon variance), else realized 20-bar volatility × √h. **The score snapshot (Screener's *Exp move* column) uses the same function**, so the two panels agree; they can differ slightly when the snapshot is a few minutes older than the Risk report. |
| Historical VaR | Empirical quantile (type 7) of overlapping h-bar simple returns; CVaR = mean of the returns at or below it. |
| Parametric VaR | h-bar log return ~ N(0, σ_h²): `VaR = 1 − e^{−zσ}`, `CVaR = 1 − e^{σ²/2} Φ(q/σ − σ)/(1 − c)`. This is exact in price space; a test checks it against a numerical integral. |
| Filtered historical VaR | 5,000 paths of h bars: each step draws a standardized GARCH residual from history, scales it by the current σ, and updates σ² by the GARCH recursion. The seed is fixed, so it is reproducible. |
| Correlation / beta | Log returns on the **timestamps both series share** (crypto vs equities compares the same spans, overnight gaps included); Pearson; beta = cov/var(benchmark); at least 30 shared returns, else null. |
| Rolling average correlation | On timestamps every member shares; mean pairwise Pearson over each 50-return window. |
| Sharpe / Sortino | Annualized from per-bar log returns (risk-free 0); Sortino uses downside deviation √(mean(min(r,0)²)). |
| Kelly | f* = mean / variance of per-bar simple returns; suggested = clamp(f* × 0.5, 0, 0.25). |
| Sizing | quantity = account × risk% ÷ \|entry − stop\|; liquidation (isolated, linear perp) ≈ entry × (1 ∓ 1/L ± mmr) with mmr 0.5%. Fees, funding and tiered margin are ignored, so a real exchange liquidates slightly sooner. |

All settings are in `config/risk.ts` (`VAR_CONFIDENCE_LEVELS`, `GARCH`, `RISK`, `SIZER`); panel sizes in `RISK_UI` (`config/ui_config.ts`), colors `corrPositive` / `corrNegative` (`config/theme.ts`), text `RISK_TEXT` / `CORRELATION_TEXT`.

### Runtime

- `GET /api/risk?symbol=&timeframe=` → `buildRiskResponse` (`packages/data/src/risk-engine.ts`): loads `SCORE_SERVICE.bars` (now **1,000**, raised from 500) candles of the asset and its benchmarks through the candle store, then `riskReport()`.
- `GET /api/correlation?group=&timeframe=&window=` → `buildCorrelationResponse`: loads every member (4 at a time), `correlationMatrix()` + `rollingMeanCorrelation()`. Without `group` it uses the market basket.
- Both responses are memoized for 60s per key (`apps/web/src/server/ttl-cache.ts`); concurrent requests share one computation. Errors: `unknown` (404, with `equitiesUnavailable`), `insufficientData` (422), `groupNotFound` (404), `invalid` (400), `provider` (502).
- Live check (2026-12-14, Coinbase data): a BTC report takes ~2.8s cold. The worker's scalp run on 1,000 bars took 14.6s on the first (backfilling) pass.

## 4. Tests (`packages/core/src/risk/risk.test.ts`, 24 tests)

- **Normal distribution:** inverse CDF and CDF against reference values, and a round trip. The empirical quantile matches NumPy type 7.
- **GARCH:** recovers α and β of a simulated 6,000-bar process (α 0.10 ± 0.03, β 0.85 ± 0.05). The forecast decays geometrically to the long-run variance. Standardized residuals have unit variance. Short or flat samples are refused.
- **VaR:** hand-computed empirical VaR/CVaR. Overlapping horizon returns. Exact parametric VaR, with CVaR checked against a numerical integral. Filtered-historical VaR is reproducible and lands within ±15% of parametric on normal data.
- **Statistics:** timestamp alignment across gaps; beta 2 / correlation 1 for an exact multiple; matrix symmetry, unit diagonal and nulls for short series; rolling correlation of identical series is 1; hand-computed Sharpe, Sortino and max drawdown; Kelly with its cap and no-edge cases.
- **Sizing:** long size, notional and targets; wrong-side and invalid input; liquidation prices and the stop-beyond-liquidation warning; ATR and percent stops.
- **Report:** consistency, its expected move equal to `expectedMove()`, and no NaN/Infinity anywhere, so it survives JSON.

## 5. Code map

| Path | Role |
|---|---|
| `packages/core/src/risk/` | `distributions`, `garch`, `var`, `stats`, `sizing`, `report` |
| `packages/data/src/risk-engine.ts` | Candle loading + `buildRiskResponse`, `buildCorrelationResponse` |
| `apps/web/src/app/api/risk/route.ts`, `…/api/correlation/route.ts` | API routes |
| `apps/web/src/server/ttl-cache.ts` | 60s memo shared by both routes |
| `apps/web/src/lib/risk/api.ts` | `useRiskReport`, `useCorrelation` (polling while visible) |
| `apps/web/src/components/panels/bodies/RiskSizerBody.tsx`, `CorrelationMatrixBody.tsx` | Panels |
| `apps/web/src/components/scores/parts.tsx` | Shared `Seg` (segmented choice) added |

## 6. Open items

- Equities untested live (no Alpaca keys): SPY benchmark, the market basket's ETFs and equity assets in either panel.
- VaR is for a long position; the sizer's short-side position VaR uses the parametric right tail.
- Student-t innovations and intraday seasonality for GARCH are planned with the Forecast Tool (Phase 7, plan §6), which can reuse `fitGarch` / `garchForecast`.
- Risk and correlation are computed on demand and not stored. A VaR backtest (exceedance counts) could be added to the validation report.
