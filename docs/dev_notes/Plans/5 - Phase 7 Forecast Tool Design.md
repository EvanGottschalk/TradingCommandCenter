# 5 - Phase 7: Forecast Tool Design

Status: **implemented** (2026-12-15). See `Features/7 - Forecast Tool.md`; changes during the build are in §8. This doc turns Plan 1 §6 (Forecast Tool) and the Phase 7 row of §11 into a buildable design.

**Done when (Plan 1):** Q1–Q4 return answers in under ~3s, a calibration report is generated, and the Forecasting workspace is live.

---

## 1. Questions and one engine

| # | Question | Inputs | Headline event (for calibration) |
|---|---|---|---|
| Q1 | Which is hit first: lower X or upper Y? | X < spot < Y, max horizon | Y hit first |
| Q2 | After T, is price ≤ X or ≥ Y? | X < Y, T | price ≥ Y at T |
| Q3 | How long until price reaches X? | X ≠ spot, max horizon | X touched within the horizon |
| Q4 | How long until price reaches X or Y? | X < spot < Y, max horizon | either touched within the horizon |

Every model returns the same **model result**, so one result answers all four questions:

- **First exit:** per-step CDFs of *lower hit first* and *upper hit first*. These give P(X first), P(Y first), P(neither) and the Q4 time distribution.
- **Touch:** per-step CDFs of *lower touched* and *upper touched*, each ignoring the other level. These give Q3 and its time distribution.
- **Terminal:** P(≤X), P(≥Y), P(between) at the horizon.

Blending is a weighted mixture of these CDFs and probabilities. Time percentiles (25/50/75/90) come from the blended CDF, conditional on a hit within the horizon.

**Time grid.** The horizon is converted to steps of the forecast interval:
- **Interval by horizon:** ≤ 12h → 5m; ≤ 5 days → 1h; ≤ 30 days → 4h.
- **Bar times:** crypto runs 24/7, so step k is `last + k·interval`. For equities, the future bar times repeat the recent session's time-of-day pattern on weekdays (`futureBarTimes`). Hit times are reported in wall-clock time.

## 2. Models (`packages/core/src/forecast`)

All models share the inputs: per-bar log returns, a GARCH(1,1) fit on **deseasonalized** returns (Phase 5's `fitGarch`), and the forecast per-bar variances.

1. **Closed-form (Brownian motion in variance time).** Log price is Brownian motion run on the GARCH variance clock V(t) = Σ σ²_k. This is exact for a deterministic volatility path. Drift is shrunk toward 0 (`FORECAST.driftShrink`).
   - Touch: `P(touch b by v) = Φ((−b+mv)/√v) + e^{2mb} Φ((−b−mv)/√v)`.
   - First exit from (−a, b): the image-series flux density `f_b(v) = e^{mb − m²v/2} Σ_k (b+2kw)/√(2πv³) · e^{−(b+2kw)²/2v}` (w = a+b), integrated numerically over each step.
   - Terminal: normal log return.
   - With zero drift and a long horizon, P(upper first) → ln(S/L)/ln(U/L), the formula in Plan 1 §6.2. A test checks this.
2. **Monte Carlo: GARCH + Student-t + intraday seasonality.**
   - σ²_{k+1} = ω + α e²_k + β σ²_k, with e_k = σ_k z_k and z standardized Student-t. ν comes from the residuals' excess kurtosis, ν = 4 + 6/κ, clamped.
   - Return r_k = μ + s(k)·e_k, where s(k) is the time-of-day volatility factor: UTC buckets, shrunk toward 1.
   - **Brownian-bridge crossing correction** between bar closes (P = e^{−2(b−x₀)(b−x₁)/v}), so hits inside a bar aren't missed.
   - 10,000 paths, seeded from the inputs, so results are reproducible.
3. **Filtered historical simulation.** Same simulator, but z is bootstrapped from the asset's own standardized residuals. This keeps real tail shapes.
4. **Historical analogs.**
   - At every past bar with enough bars after it, put the levels at the same distance **in ATR units** (ATR 14 as a % of price), then replay the real highs and lows over the next H bars. A bar that touches both levels counts half to each.
   - Only bars whose whole window is in the past are used (no look-ahead).
   - Its weight shrinks when the effective sample (n ÷ H, since windows overlap) is small.

**Blend weights** (`FORECAST.weights`): closed-form 0.15, Monte Carlo 0.35, FHS 0.35, analogs 0.15. They are renormalized over the models available.

**Confidence:** the weighted standard deviation of the models' headline probabilities, mapped to high / medium / low (`FORECAST.confidence`). The UI shows the spread itself.

**Outputs also include:**
- a **fan** (5/25/50/75/95% price percentiles at up to 60 checkpoints, pooled from MC + FHS);
- a terminal-price histogram;
- a first-hit time histogram;
- the inputs used (σ per bar, GARCH parameters, ν, seasonality on/off, drift).

## 3. Calibration (§6.3)

`npm run report:forecast` (worker script) runs the backtest harness:
- **Data:** BTC, ETH, SOL (`FORECAST_CALIBRATION.symbols`) on 5m, 1h and 4h, loading `historyBars` of each.
- **Origins:** spaced at least one horizon apart. At each origin, every model is refit on the bars before it only (no look-ahead).
- **Levels and horizon:** levels at ±k·σ_h (k drawn from a configured set); the horizon comes from a per-interval list. Fewer paths are used (2,000) to keep runtime down.
- **Outcomes:** read from the real future highs and lows. One forecast run scores all four headline events.
- **Report:** per question and model, the **Brier score**, the base-rate Brier (always forecasting the sample frequency) and **reliability bins** (10). There's also a per-interval breakdown.
- **Output:** Markdown to stdout, and the report is saved to `forecast_calibrations` (jsonb). `/api/forecast/calibration` serves the latest. The Forecast panel shows it next to each forecast: Brier vs base rate, n and date; when maximized, the reliability chart.

## 4. Runtime

- **`GET /api/forecast?symbol=&q=&lower=&upper=&target=&horizonH=`** (web server, like the Phase 5 risk routes):
  - Loads `FORECAST.historyBars` of the chosen interval through the candle cache and runs `forecast()`.
  - Responses are memoized for 60s by their inputs.
  - Levels are absolute prices; the panel converts % and ATR inputs using the live price and the ATR the response reports.
  - Errors: `invalid` (levels on the wrong side), `unknown`, `insufficientData`, `provider`.
  - *Change from Plan 1 §8:* simulations run in the web server process rather than a worker queue. One user and ~1s per forecast don't need a queue. Moving them to a worker thread is noted as a to-do.
- **Journal:** table `forecast_journal`:
  - Columns: id, user, created, symbol, question, status open/resolved, expires_at, result jsonb, outcome jsonb, resolved_at.
  - **`/api/forecast/journal`:** GET list + calibration of the resolved entries, POST save, DELETE `?id=`. Needs the database.
  - **Worker `ForecastJournalService`:** every 5 minutes, it resolves open entries from candles after their creation time (1m bars when the horizon is ≤ 24h, else the forecast interval) and writes the outcome. Q1/Q3/Q4 resolve on the first hit or at expiry; Q2 resolves at expiry from the close at T. If both levels are touched in one bar, the result is *ambiguous* and scored as 0.5.

## 5. Panels

**Forecast** (asset subject, link color). Settings are saved per panel.
- **Question builder:**
  - question Q1–Q4;
  - level mode Price / % / ATR, with values (lower and upper, or a signed target for Q3);
  - horizon in hours or days (15 minutes to 30 days).
- **Size-adaptive results:**
  - *small:* headline probabilities and the median time;
  - *medium:* adds the model breakdown, the confidence and a calibration line;
  - *large* (maximized): adds the fan chart with levels, the time-to-hit histogram (or the terminal distribution for Q2), the inputs and the reliability chart.
- **Linked panels:**
  - **Price Chart:** levels are drawn as price lines on Price Charts with the same link color and asset. *Pick on chart* arms a level; the next click on a linked chart fills it with the clicked price.
  - **Risk / Sizer:** a linked sizer offers the forecast's 5% / 95% price at the horizon as a stop: *Use forecast stop*.
- **Save to Journal** (toolbar button).

**Forecast Journal** (market subject, link color):
- **Entries:** symbol, question, headline probability, status, outcome and the time taken. Delete works.
- **Running calibration:** your Brier score vs the base rate, plus a reliability chart, next to the model's backtest calibration.
- **Reopen:** clicking an entry reopens it in the Forecast panel on the Journal's link color, or opens a new Forecast panel.

## 6. Config

`config/forecast.ts` holds:
- `FORECAST`: intervals by horizon, history bars, paths, seasonality, Student-t limits, drift shrink, weights, analog settings, confidence bands, fan/histogram sizes, cache and limits;
- `FORECAST_CALIBRATION`;
- `FORECAST_JOURNAL`.

UI sizes go in `FORECAST_UI`, text in `FORECAST_TEXT` / `JOURNAL_TEXT`, and level colors in the theme.

## 7. Tests (`packages/core/src/forecast/forecast.test.ts`)

- **Closed-form:** single-barrier touch against the reflection formula; zero-drift first exit → ln(S/L)/ln(U/L); P(lower first) + P(upper first) + P(neither) = 1; terminal probabilities.
- **Monte Carlo:** with Gaussian constant volatility it matches the closed form within sampling error. The bridge correction raises the touch probability to the continuous value. Seeded runs are reproducible.
- **Fitting:** the Student-t ν estimate on simulated t data; seasonality recovers a planted time-of-day pattern.
- **Analogs:** a hand-built series with known outcomes; no look-ahead.
- **Blend and confidence:** weights renormalize; time percentiles.
- **Calibration:** Brier and reliability on hand-computed cases; outcome resolution (first hit, both hit in one bar, expiry, Q2 terminal).

## 8. Changes during the build

- **Forecasts compute in the web route** (60s cache), not in a worker queue as Plan 1 §8 had it. End-to-end answers take 0.2–0.85s, so a queue would only add latency. If load grows, move the simulation to a worker thread.
- **Reopening from the journal:** the entry loads into the Forecast panel on the journal's link color. An unlinked journal uses the workspace's first Forecast panel; if there is none, a new one opens. Settings carry a `reopenSeq` token, so reopening the same entry twice still reloads it.
- **Sizer stop:** the Sizer offers the 5th terminal percentile for a long and the 95th for a short, each with a *Use as stop* button.
- The migration kept its generated name, `0010_groovy_absorbing_man`.
- **First calibration result:** the blend beats the base rate on every question. Q3 and Q4 under-forecast touches at low probabilities. This is logged as an open item in the feature doc rather than tuned now, to avoid fitting the weights to a single report.
