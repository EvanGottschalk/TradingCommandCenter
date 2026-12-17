# Plan 7: Forecast Accuracy

Status: **implemented** (2026-12-17). No model change passed the decision rule; see §8.
Follows Plan 5 (Forecast Tool) and Plan 6 §8.4 (the rejected isotonic recalibration).

## 1. The problem, as measured

The 2026-12-16 calibration report covered BTC, ETH and SOL on 5m, 1h and 4h, with 300 questions per question type. On the full sample, the blend beats the base rate on every question. The touch questions are where it is weakest:

| Question | Blend Brier | Base rate | Best single model |
|---|---|---|---|
| Q3 target touched | 0.213 | 0.223 | **analog 0.202** (the other three models: 0.214–0.215) |
| Q4 either touched | 0.208 | 0.246 | **analog 0.190** (the other three models: 0.212–0.214) |

On the newer half alone, Q3's blend (0.229) is worse than the base rate (0.218).

The reliability table shows **too confident**, not just *too low*:
- Q3: forecasts of 0–10% touched 13% of the time and 10–20% touched 25%, but **50–60% touched only 43%**.
- Q4: forecasts of 10–20% touched 38% and 20–30% touched 70%.

Two observations point at a cause:
1. **The analog model is the best model on both touch questions.** It is also the only model that replays real bar **highs and lows**.
2. The other three models get their volatility from **closing prices only**. Monte Carlo and FHS already check for crossings between closes with a Brownian bridge, and the closed form treats the path as continuous. But a crypto bar's real high–low range is often wider than close-to-close volatility implies (wicks, jumps, mean reversion within the bar). Touches of far levels then come out too rare.

The sample is also too small to judge changes:
- Origins are spaced by the **longest** horizon of each run, so each symbol and interval yields only about 33 questions.
- BTC, ETH and SOL share origin times, so their outcomes move together. The effective sample is smaller than 300.
- On roughly 150 held-out questions, a Brier difference of 0.01 is within noise. The isotonic result in Plan 6 was partly that: it overfit a small fit half.

## 2. Goal and done-when

Make Q3 and Q4 better calibrated without making Q1 or Q2 worse, and prove it on data the change never saw.

**Done when:**
- The harness yields **≥ 1,000 questions per question type**.
- Each candidate change has a **paired, cluster-bootstrapped** Brier difference on a time holdout.
- Changes pass or fail by the rule in §5, decided before the holdout is looked at.
- Calibration runs on a schedule and its history is kept and shown.
- Docs are current.

A result of "nothing passed" is an acceptable outcome; shipping noise is not.

## 3. Harness upgrades (`packages/core/src/forecast/calibration.ts`, `apps/worker/src/scripts/forecast-calibration.ts`)

1. **More questions:**
   - Space origins by **their own horizon**, not the run's longest. Outcome windows still never overlap.
   - Add symbols: XRP, DOGE, ADA, AVAX, LINK, which are liquid on Coinbase. That makes 8 symbols, set in config.
   - Load more history where it is cheap: 5m from 6,000 to 10,000 bars.
   - Target: ≥ 1,000 questions per question type, measured, not assumed.
2. **Records carry everything needed to re-blend offline:**
   - each model's raw weight (the analog's sample-scaled weight included);
   - the symbol;
   - the origin time.

   Any change to the blend weights can then be re-scored from the records alone, with no re-simulation.
3. **Paired comparison with honest uncertainty.**
   - For two variants on the same questions: dᵢ = (p_variant − y)² − (p_base − y)².
   - Report the mean d and a 90% interval from a **cluster bootstrap**. The clusters are (interval, origin time), so the correlated symbols at one moment are resampled together.
   - Implemented in core with a seeded random stream and unit-tested.
4. **Variants run in one pass.** A forecast option `variant` switches the model-side changes (§4.1). The harness runs the baseline and each model-side variant at every origin with the same seed.

## 4. Candidate changes (fixed now, before any result)

1. **Range adjustment (κ):**
   - From the fit window, compute κ = Parkinson variance ÷ close-to-close variance, i.e. mean((ln H/L)²) / (4 ln 2) ÷ mean(r²). It is 1 for a pure Brownian path.
   - Shrink κ toward 1 and clamp it to [1, 2.5].
   - Scale the variance used **only for touches and first exits** by κ: the bridge crossing probability in Monte Carlo and FHS, and the touch and first-exit variance clock in the closed form.
   - Terminal distributions (Q2, fan chart) are unchanged.
   - κ is estimated per forecast from that asset's own past bars, with **no parameter fitted on the calibration sample**. Only "on vs off" is tested.
2. **Touch-question weights:**
   - A separate weight vector for the touch headlines (Q3, Q4 and the time-to-hit quantiles).
   - It is chosen on the **fit half** from a small grid, analog share ∈ {0.15, 0.3, 0.45, 0.6}, with the rest split as today.
   - Re-scored from the records alone.
3. **Both** (1 and 2 together).
4. **Isotonic recalibration**, re-tested on the larger sample with the existing code. This is the control that failed last time.

Not tried: lowering ν (fatter innovations) or inflating overall variance. Both would also move Q2 and the fan chart, and neither has the evidence behind it that (1) has.

## 5. Decision rule (fixed now)

- The newest **40%** of origins in each interval is the **holdout**. Weight grids and any choice between variants use only the older 60%.
- A variant **ships** only if, on the holdout, all three hold:
  - Q3 and Q4 Brier both improve (mean d < 0);
  - the 90% cluster-bootstrap interval for Q3 + Q4 combined lies **entirely below 0**;
  - neither Q1 nor Q2 gets worse by more than its interval's half-width.
- If both (1) and (2) pass, ship the combination only if it beats each alone on the holdout. Otherwise ship the one with the larger gain.
- A shipped change is a config switch (`FORECAST.rangeAdjust.enabled`, `FORECAST.touchWeights`), so turning it off is one line.

## 6. Scheduled calibration and history

- The worker runs the calibration **in a child process**, so minutes of CPU never stall the live feeds.
  - Schedule: `FORECAST_CALIBRATION.schedule`, once a day at a quiet UTC hour by default, and never two runs at once.
  - The manual script stays.
- Each run saves a report row, as now. Reports older than the newest `keepReports` (default 60) are pruned.
- `/api/forecast/calibration` also returns a short history: date plus blend and base-rate Brier per question.
- The Forecast panel's calibration view gets a small history table, so drift is visible.
- Every report records which forecast settings it ran with (κ on or off, weights), so the history stays readable across changes.

## 7. Steps

1. Harness: spacing, symbols, history, richer records, the cluster bootstrap, offline re-blend, and the variant option. Tests.
2. κ in fit + simulate + closed form behind `variant` and config. Tests: κ = 1 reproduces today's numbers exactly; κ > 1 raises touch probabilities and leaves terminal probabilities unchanged.
3. Run the experiment (background; time measured). Record every number in §8, then apply the §5 rule.
4. Ship what passed (config), re-run the normal report, and check the live panel.
5. Scheduler + retention + history API + history table.
6. Docs: Features/7, App Software Architecture, the To-do list, and Plan 1 §15 (a follow-up entry). Then `npm run check`, Prettier, and the build.

## 8. Results (2026-12-17)

### 8.1 The run

`npm run experiment:forecast` covered 8 symbols × 3 intervals with both model variants at every origin. It took 378 s. The records are saved with `--out`, so they can be re-analysed with `--in`.

| Question | Questions | Fit | Holdout | Holdout clusters | Blend Brier (holdout) | Base rate (holdout) |
|---|---|---|---|---|---|---|
| Q1 | 2,096 | 1,256 | 840 | 158 | 0.135 | 0.163 |
| Q2 | 2,096 | 1,256 | 840 | 158 | 0.093 | 0.097 |
| Q3 | 2,096 | 1,256 | 840 | 158 | 0.200 | 0.228 |
| Q4 | 2,096 | 1,256 | 840 | 158 | 0.215 | 0.247 |

The sample is **7× larger** than before (300 → 2,096 per question). On the holdout, **the blend beats the base rate on every question**, including Q3. The Plan 6 finding ("Q3 worse than its base rate on the newer half") came from a 150-question holdout. It does not hold up.

**Range ratio κ** (latest fit window): median 1.08, range 1.00–1.24. 5m bars are about 1.00–1.04; 1h and 4h are 1.03–1.24. Real wicks are only slightly wider than the Brownian bridge already assumes.

### 8.2 Each candidate on the holdout (Δ = variant − base; negative = better; 90% cluster-bootstrap interval)

| Candidate | Q3 Δ | Q4 Δ | Q3+Q4 Δ (interval) | Q1 / Q2 | Verdict |
|---|---|---|---|---|---|
| Range adjustment (κ) | −0.0002 | +0.0002 | −0.0000 (−0.0004 … +0.0004) | no change / identical | **fails** (no effect) |
| Touch weights (analog 0.6, chosen on fit) | −0.0019 | −0.0018 | −0.0019 (−0.0080 … +0.0040) | identical | **fails** (interval spans 0) |
| Range + touch weights | −0.0021 | −0.0017 | −0.0019 (−0.0080 … +0.0040) | no change | **fails** |
| Isotonic recalibration | +0.0061 | +0.0077 | **+0.0069 (+0.0025 … +0.0112)** | +0.0004 / +0.0023 | **fails** (significantly worse) |

Touch-weight grid, Q3+Q4 Brier on the fit part:

| Analog share | Brier |
|---|---|
| 0.15 (today) | 0.1911 |
| 0.3 | 0.1897 |
| 0.45 | 0.1889 |
| 0.6 | 0.1888 |

That is a small, monotone gain that carries over to the holdout in direction (−0.0019) but not with confidence.

Isotonic improved the fit part (−0.0082) and worsened the holdout (+0.0069). That is the signature of overfitting or drift. It is now a significant result, where Plan 6's was not.

### 8.3 Decision

**Nothing ships.**
- `FORECAST.rangeAdjust.enabled` stays `false`.
- The blend weights stay as they are.
- The code stays: κ, the experiment and the variant switch, so a future run can re-test any of them cheaply.

Leads for later, in order:
1. **Touch weights.** The direction is consistent on both halves. With roughly twice the holdout, a −0.002 effect would likely clear the rule. Re-run the experiment as history grows.
2. **Q3 at low probabilities.** On the holdout, Q3 forecasts of 0–10% still touched 13% of the time. That is the one under-forecast left, and it is small.
3. **Q4 at 80–90%:** 85% forecast, 72% observed, a mild over-forecast. Watch it in the history.

### 8.4 Scheduled calibration and history

- `CalibrationScheduler` (worker) was verified by running it once through its real child-process path. The full 8-symbol report took 152 s, exited with code 0, saved itself, and pruned old reports.
- `/api/forecast/calibration` returned the report (with `settings: {rangeAdjust: false}`) plus 3 history rows.
- The Journal panel's *Backtest history* table rendered all 3 rows with base-rate tooltips. I opened it in the stress workspace, checked it, and closed it again.
- The new standing report (2,096 questions per question): Q1 0.160 / 0.195, Q2 0.107 / 0.116, Q3 0.188 / 0.214, Q4 0.206 / 0.241 (blend / base rate).
- The reports before Plan 7 (300 questions, 3 symbols) are not comparable with it. The history shows them without a settings tag.

### 8.5 Checks

- 34 forecast and scheduler tests pass; 12 of them are new. They cover: κ ≈ 1 on a Brownian path and above 1 for wicky bars; κ = 1 changes nothing; κ > 1 adds touches and leaves the paths and terminal odds identical; per-horizon origin spacing; re-blending reproduces the live blend; the time split keeps simultaneous symbols together; the paired bootstrap; the decision rule; and the schedule.
- The full `npm run check` and the web build pass (see the final report).
