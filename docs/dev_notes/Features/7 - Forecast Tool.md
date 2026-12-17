# 7 - Forecast Tool (level-touch probabilities, four blended models, calibration, journal)

**Status:** Built in Phase 7 (2026-12-15). Design: `Plans/5 - Phase 7 Forecast Tool Design.md`. Phase 8 (2026-12-16): polling moved to the shared poll hub (`refreshPoll` after journal saves and deletes); the calibration report now ends with a fit/holdout **recalibration experiment** (isotonic map; it did not help, so production forecasts are not recalibrated; see `Plans/6` §8.4).

Plan 7 (2026-12-17, forecast accuracy):
- The harness grew to 8 symbols with per-horizon origin spacing: **2,096 questions per question type**.
- New `npm run experiment:forecast` judges model changes with paired, cluster-bootstrapped Brier differences on a time holdout.
- A **range adjustment (κ)** is built but off (`FORECAST.rangeAdjust.enabled`).
- The worker runs the calibration report **daily in a child process**.
- The Journal panel shows a **Backtest history** table.
- No model change passed the decision rule, so forecasts are unchanged. See `Plans/7 - Forecast Accuracy Design.md` §8.

---

## 1. What it is

The Forecast Tool answers four questions about one asset, with a horizon from 15 minutes to 30 days:

| | Question | Headline number |
|---|---|---|
| **Q1** | Which is hit first, X (below) or Y (above)? | P(upper first) |
| **Q2** | Where is price at the horizon: ≤ X, between, ≥ Y? | P(≥ Y at the end) |
| **Q3** | Does price touch a target within the horizon? | P(touch) |
| **Q4** | How long until either level is touched? | P(either within the horizon), plus time quantiles |

Four models answer every question. They are blended, and how much they disagree is shown as a confidence label. A backtest harness scores the models on history (Brier score and reliability), and a journal scores your saved forecasts once they resolve.

Two panels, both in the **Forecasting** workspace (Alt+Shift+5), together with a Price Chart and a Risk / Sizer on the same link color:

- **Forecast**: the question builder and the answer, laid out by panel size.
- **Forecast Journal**: saved forecasts, their outcomes, your calibration next to the model's.

## 2. How it works for the user

### Forecast panel
- **Question** Q1–Q4 and **level mode**: *Price* (absolute), *%* (distance from the price) or *ATR* (multiples of ATR(14) on the forecast interval). In % and ATR mode, Q3's target is signed (−3 = 3% below).
- **Within / horizon**: a number plus h / d. Inputs apply 0.5s after typing stops.
- % and ATR levels convert at the price captured when the inputs change, refreshed each minute. The sentence under the inputs shows the absolute levels (e.g. *Which is hit first within 1d: 43,601.50 (−3.0%) or 46,298.50 (+3.0%)?*).
- Switching the level mode converts the current levels, so they stay the same prices.
- **Pick**: arms a level. The next click on a Price Chart with the same link color and asset sets it (the chart shows a banner and a crosshair cursor). Click *Cancel* to disarm.
- **Save to journal** saves the forecast as shown (toast).
- **Results by size:**
  - *Small*: the headline probabilities (e.g. lower first / upper first / neither), the confidence label (*High / Medium / Low agreement*, hover for the models' spread), and the time-to-hit quantiles (25th/50th/75th/90th, given a hit).
  - *Medium* (≥ 360×300): plus the model table (weight and each model's numbers, then the blend) and the backtest Brier line.
  - *Large* (≥ 620×520, e.g. maximized): plus the **price-path fan** (5–95% and 25–75% bands, median, the levels; hover for percentiles at any time), a **histogram** (when the first hit happens, split lower/upper; for Q2 the terminal price distribution with the levels marked), the **inputs** (interval × steps, σ per bar and over the horizon, GARCH α/β, Student-t ν, time-of-day volatility, bars fitted, compute time) and the **reliability diagram** from the backtest.
- Errors are messages in the panel: levels on the wrong side of the price, horizon out of range, not enough history, an equity forecast outside a session, unknown symbol (with the Alpaca hint for equities).

### Linked panels (same link color and asset)
- **Price Chart**: forecast levels are drawn as dashed price lines (X red, Y green, target in the accent color) with axis labels, and the chart is the click target for *Pick*.
- **Risk / Sizer**: shows *Forecast 5% at horizon: 42,540* (the 95% level for a short) with **Use as stop**, which sets the stop mode to Price at that level.

### Forecast Journal
- **Your forecasts**: Brier of your resolved entries vs the base rate (always forecasting the observed frequency), with resolved/open counts. A reliability diagram appears once 5 entries are resolved.
- **Model backtest**: the blend's Brier vs the base rate, pooled over Q1–Q4 from the latest calibration report.
- The table shows when it was saved, the asset, the question (levels and horizon), the headline forecast and the result: *open · 12m left*, *due*, *happened after 1.3h*, *didn't happen* or *ambiguous* (both levels inside one bar).
- **Click a row** to reopen it in the Forecast panel on the journal's link color (unlinked: the workspace's first Forecast panel; none: a new one), with the saved levels in Price mode.
- **×** deletes, after a second click to confirm.

## 3. How it is computed

### Request flow
`/api/forecast?symbol&q&lower&upper&horizonH` (zod-validated) → `buildForecastResponse` (`packages/data/src/forecast/engine.ts`) → `forecast()` (`packages/core/src/forecast/forecast.ts`). Results are cached for 60s. The seed is a hash of the inputs, so the same request gives the same numbers.

- **Interval by horizon:** ≤ 12h → 5m bars, ≤ 5d → 1h, ≤ 30d → 4h, with at most 400 steps. 1500 bars of history are loaded, and at least 300 are required.
- **Equities:** future steps follow the recent session's time-of-day pattern on weekdays (`sessionPattern`, `futureStepOffsets`). Outside any session, the result is `noSession`.

### Fit (`fit.ts`)
- Log returns are deseasonalized by time-of-day factors (buckets of 60m, or 240m on 4h bars). The factors are shrunk toward 1 and clamped to 0.4–2.5.
- GARCH(1,1) (Phase 5's `fitGarch`) on the deseasonalized returns gives the variance path for every future step. If the fit fails, the variance is constant.
- Student-t ν comes from the excess kurtosis of the standardized residuals: ν = 4 + 6/κ, clamped to 3–50.
- Drift is shrunk to 0 by default (`FORECAST.driftShrink`).

### The four models (each returns per-step first-exit and touch CDFs plus terminal probabilities)
- **Closed-form** (`closed-form.ts`): Brownian motion on the GARCH variance clock. Touch uses the reflection formula; which level is hit first uses the image series for a two-barrier exit.
- **Monte Carlo** (`simulate.ts`): 10,000 GARCH paths with Student-t innovations, seasonality, and a Brownian-bridge correction for crossings between bar closes.
- **Filtered historical simulation (FHS)**: the same simulator, with innovations bootstrapped from the model's own standardized residuals.
- **Analogs** (`analog.ts`): every past bar becomes an origin. The levels are placed at the same distance in ATR units, and the real highs and lows that followed are replayed, with no look-ahead.

### Blend and confidence (`blend.ts`)
- Weights are closed-form 0.15, Monte Carlo 0.35, FHS 0.35, analogs 0.15. The analog weight shrinks when there are few effective samples (it reaches full weight at 25 samples per horizon). Unavailable models drop out and the rest are renormalized.
- **Confidence** is the weighted standard deviation of the models' headline numbers: < 0.04 is *high*, < 0.08 *medium*, otherwise *low*.
- Fan percentiles, hit-time histograms and the terminal histogram come from the Monte Carlo run. Stops are its 5th and 95th terminal percentiles.

### Calibration harness (`calibration.ts`, `apps/worker/src/scripts/forecast-calibration.ts`)
```
npm run report:forecast        # Markdown to stdout, progress to stderr; saves to forecast_calibrations
```
- **Coverage:** 8 symbols (BTC, ETH, SOL, XRP, DOGE, ADA, AVAX, LINK) on 5m (10,000 bars), 1h and 4h, with three horizons each.
  - Each origin steps back by its own horizon, so outcome windows never overlap. That gives about 2,100 questions per question type in about 2.5 minutes.
  - Each fit uses only the 1,000 bars before its origin.
- **Levels:** ±k·σ_h, with k drawn from 0.5, 0.75, 1, 1.5 and 2. Q3 alternates its target between lower and upper.
- **Scoring:** each question is scored by Brier for every model and the blend, against the base rate, by interval, with 10 reliability bins.
  - Records carry the symbol, origin time, variant and the analog's sample sufficiency, so the blend can be re-weighted offline.
  - Reports record the forecast settings they ran with.
- **Schedule (Plan 7):** the worker's `CalibrationScheduler` runs the report in a low-priority **child process**.
  - It runs once a day, on the first check at or after 04:00 UTC once the newest report is over 20h old, and never two at once. It reports in `/health` as `calibration`.
  - Only the newest 60 reports are kept.
- `/api/forecast/calibration` serves the latest report plus the 10 most recent as `history`. The Journal panel shows that history as a *Backtest history* table: blend Brier per question, base rate on hover, red where the model did not beat it.

### Accuracy experiment (`experiment.ts`, `apps/worker/src/scripts/forecast-experiment.ts`, Plan 7)
```
npm run experiment:forecast -- --out records.json   # runs the harness with every variant (~6 min)
npm run experiment:forecast -- --in records.json    # re-analyses saved records in seconds
```
- **Split:** the newest 40% of origin times in each interval is the holdout. Choices such as the touch-weight grid use only the rest.
- **Candidates:**
  - range adjustment;
  - touch weights (analog share 0.15–0.6, re-blended offline);
  - both;
  - isotonic recalibration.
- **Comparison:** each candidate is compared with today's blend on the same questions. Δ Brier gets a 90% cluster-bootstrap interval; clusters are (interval, origin time), because symbols at one moment move together.
- **Decision rule** (`verdict`): Q3 and Q4 both improve, the Q3+Q4 interval lies below 0, and Q1/Q2 are not worse beyond noise.
- **Range adjustment (κ):** κ = Parkinson ÷ close-to-close variance of the fit window, shrunk and clamped to 1–2.5.
  - Monte Carlo and FHS scale the bridge-crossing variance by κ. Bridge draws use their own random stream, so the paths are identical with or without κ.
  - The closed form moves the levels closer by (√κ − 1)·√(π/8)·σ_bar for touches and first exits.
  - Terminal odds are untouched. It is off (`FORECAST.rangeAdjust.enabled`), because it failed the rule: κ is only about 1.0–1.2 on these assets.

### Journal (`packages/data/src/forecast/store.ts`, `apps/worker/src/forecast/journal-service.ts`)
- `forecast_journal` rows hold the request, spot, headline, blend, confidence, times and the panel settings.
- Every 5 minutes the worker resolves open entries. It uses 1m bars for horizons ≤ 24h, otherwise the forecast interval. An entry closes as soon as its answer is known: a touch decides Q3/Q4 early, and so does a first hit for Q1. Otherwise it closes at expiry.
- If both levels are touched inside one bar, the order is unknown and the outcome is 0.5 (*ambiguous*).

## 4. Tests (`packages/core/src/forecast/forecast.test.ts`, 19 tests)
- **Closed form:** touch matches the reflection principle; first exit tends to ln(S/L)/ln(U/L) without drift and to the scale-function formula with drift; the CDFs and terminal probabilities are consistent.
- **Simulation:** matches the closed form with Gaussian constant volatility (bridge-corrected touches); reproducible for a seed.
- **Fitting and time:** ν from kurtosis; a planted time-of-day volatility pattern is recovered; continuous step grids, and session patterns repeated on weekdays only.
- **Analogs:** real windows are replayed without looking past the last bar.
- **Outcomes:** the first touch and its time; entries stay open before the horizon.
- **Blend and calibration:** time-quantile interpolation, agreement as confidence, Brier, base rate and reliability.
- **End to end:** a symmetric Q1 answers near 50/50 quickly; levels are validated per question; backtest questions are scored with outcomes from later bars.

## 5. Live check (2026-12-15)
- **Speed:** Q1–Q4 for BTC and ETH answered in 0.22–0.85s end to end (engine 150–720ms, 30-day horizons slowest). Repeats come from the cache in about 10ms. Invalid levels return 422 *levels*.
- **Calibration:** 1,200 questions (6,000 model forecasts) in 105s. The blend beat the base rate on every question:

| | Blend Brier | Base rate |
|---|---|---|
| Q1 | 0.128 | 0.156 |
| Q2 | 0.084 | 0.093 |
| Q3 | 0.215 | 0.236 |
| Q4 | 0.215 | 0.244 |

  Reliability is good for Q1 and Q2. At low probabilities, Q3 and Q4 *under*-forecast touches: forecasts of 10–20% touched 36–49% of the time. Analogs had the best Q3/Q4 Brier (0.203 and 0.198).
- **Journal:** a Q4 ±0.1% / 15m entry resolved early (lower level touched after 75s, outcome *happened*), and the panel showed *Yes after 1m* and the Brier line. Resolution **at expiry** (a Q2 entry) was not observed live: the dev servers were stopped for low memory before it was due. The unit tests cover it.
- **In Chrome:** the Forecasting workspace was live. Small and maximized layouts, the fan hover, chart levels, Pick from the chart (moved X to −5.3%), *Use as stop*, *Save to journal* and reopening from the journal all worked.
- Fixed after the live run: the fan and histogram SVGs collapsed to 0 height in the panel's scrolling flex column (now `shrink-0`); an unlinked journal opened a new Forecast panel instead of reusing the existing one; the journal's question column wrapped.

## 6. Code map
| Path | Role |
|---|---|
| `config/forecast.ts` | Questions, models, level modes; `FORECAST`, `FORECAST_CALIBRATION`, `FORECAST_JOURNAL` |
| `config/ui_config.ts` (`FORECAST_UI`), `config/ui_text.ts` (`FORECAST_TEXT`, `JOURNAL_TEXT`) | Layout sizes, defaults, text |
| `packages/core/src/forecast/` | `types`, `time`, `fit` (incl. `rangeRatio`), `closed-form`, `simulate`, `analog`, `blend`, `outcome`, `forecast`, `calibration`, `experiment` (Plan 7) |
| `packages/data/src/forecast/` | `engine` (bars + forecast response), `store` (journal, calibration reports) |
| `packages/data/drizzle/0010_groovy_absorbing_man.sql` | Migration: `forecast_journal`, `forecast_calibrations` |
| `apps/worker/src/forecast/journal-service.ts` | Journal resolver (every 5 min; reported in `/health`) |
| `apps/worker/src/scripts/forecast-calibration.ts` | Calibration report (`npm run report:forecast`) |
| `apps/worker/src/forecast/calibration-scheduler.ts` | Daily report in a child process (Plan 7) |
| `apps/worker/src/scripts/forecast-experiment.ts` | Accuracy experiment (`npm run experiment:forecast`) |
| `apps/web/src/app/api/forecast/` | `route` (forecast), `journal/route` (GET/POST/DELETE), `calibration/route` |
| `apps/web/src/lib/forecast/` | `api` (`useForecast`, `useCalibration`, `useJournal`), `links` (published levels/stops, Pick) |
| `apps/web/src/components/forecast/charts.tsx` | Fan chart, histogram, reliability diagram |
| `apps/web/src/components/panels/bodies/` | `ForecastBody`, `ForecastJournalBody`; level lines and Pick in `PriceChartBody`; forecast stop in `RiskSizerBody` |

## 7. Open items
- Q3/Q4 touch calibration. On the Plan 7 sample (2,096 questions per question type), the blend beats the base rate on all four questions.
  - Range adjustment, touch weights and isotonic recalibration all failed the decision rule.
  - Touch weights are the lead to re-test as history grows (Plans/7 §8.3).
- Forecasts compute in the web server (fast enough: < 1s). Move the simulation to a worker thread if load grows.
- Equities are untested live (no Alpaca keys).
- Ideas: snapping Pick to nearby support and resistance; journal Brier per question; forecast alerts.
