# App Future Features To-do List

Ideas and features deliberately left out of the current plan (`Plans/1 - Initial Development Plan.md`). Newest additions at the bottom of each list.

## Trade section (executive tools)
- `BrokerAdapter` implementations (exchange/broker APIs): place, cancel and modify orders; positions; balances.
- Order Ticket, Positions, Order Book / Depth and Trade History panel types.
- One-click orders from Price Chart levels and Forecast levels; bracket orders sized by the Risk / Position Sizer.

## Automation section
- Strategy builder on top of TCC signals (scores, indicators, Surge Mode events, forecasts).
- Backtesting with the Forecast calibration harness (point-in-time data, no look-ahead).
- Paper trading before live automation; kill switch and risk limits.

## Panel system
- Per-panel option to link timeframe as well as subject.
- Skeleton rows for tables while loading (Phase 8 kept loading messages; polls no longer flash on refresh).
- A component test environment (jsdom) for the error boundary and palette UI; today only their pure logic is unit-tested.

## Observability & performance
- Move the rate limiter and memo cache to Redis if TCC is ever run as more than one server process.
- Remote error reporting (e.g. Sentry) if TCC is hosted for other users.
- Record perf runs to a file (`window.__tccPerf.samples`) and compare across builds automatically.
- Desktop wrapper (Tauri/Electron) for exact Premiere Pro shortcut parity (Ctrl+W, Ctrl+N, …) and better multi-monitor support.

## Data
- X/Twitter API for social sentiment (deferred for budget, 2026-12-09).
- Premium real-time equity data tier.
- Binance derivatives adapter where reachable (HTTP 451 from the current network; OKX used in Phase 4).
- Cumulative volume delta: carry buy/sell sides in the worker's trade batches.
- Backfill historical derivatives (funding / OI) so the score backtest can include the derivatives component.
- Retention / compression policy for the `scores` and `candles` hypertables.
- Score weight tuning from the validation report once more regimes of live history exist (Phase 4 short-horizon IC was negative).

## Risk toolkit
- VaR backtest (count exceedances vs the confidence level) in the validation report.
- Short-side VaR with the same three methods (today the sizer uses the parametric right tail for shorts).
- Exchange-specific liquidation (tiered maintenance margin, fees, funding) and cross-margin mode.
- Portfolio view: VaR of several open positions using the correlation matrix.
- Clustered ordering (hierarchical) for the Correlation Matrix.

## News & Surge Mode
- More sources: Finnhub, CryptoPanic, X, Reddit (keys or budget needed).
- Calibrate impact numbers against observed price reactions (the surge log is a starting dataset).
- User-defined alerts and notifications (price, score, impact thresholds), e.g. browser push.
- Embedding-based clustering to merge paraphrases that title-token Jaccard misses.
- More bellwethers (VIX, the dollar, yields) once equity data is available; test SPY/QQQ live with Alpaca keys.
- Retention / archive for `news_items` beyond 72h, to backtest the news component.

## Forecast Tool
- Fix low-probability touch under-forecasting in Q3/Q4 (first calibration: forecasts of 10–20% touched 36–49% of the time). Isotonic recalibration was tried in Phase 8 and made every question worse on a time holdout (too little data; Plan 6 §8.4). Next to try: a higher analog weight for touch questions or fatter tails, judged with the same holdout experiment (printed in every calibration report). Q3 on the newer half is slightly worse than its base rate.- Run simulations in a worker thread (or the worker) if forecast load grows; today they run in the web route in under 1s.
- *Pick* snapping to nearby S/R, VWAP and pivot levels.
- Journal Brier per question and per asset; forecast alerts (notify when a level is touched or a probability crosses a threshold).
- Test equities live (sessions, gaps) once Alpaca keys are added.
- Schedule the calibration report (e.g. weekly) and keep a history to watch drift.
