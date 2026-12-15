# 3 - Technical Analysis (indicators, chart overlays, Technical Sentiment)

**Status:** Built (Phase 3, 2026-12-14). The 0–100 TA score and the group/market view were added in Phase 4 (`Features/4 - Scores & Groups.md`).

---

## 1. What it is

- **Indicator library** (`packages/core/src/indicators`): every indicator in plan §5.1, as pure functions, checked against TA-Lib.
- **Price Chart indicators:** an *Indicators* menu adds overlays on the price and indicator panes below it.
- **Technical Sentiment panel:** for an asset and timeframe, every reading grouped by component, each tagged bullish / bearish / neutral, plus what changed in the last few bars.

## 2. How it works for the user

### Price Chart
*Indicators · N* button in the chart toolbar (the choice is saved per panel, in its workspace):

| On price | Below price (own pane) |
|---|---|
| EMA 9 / 21 / 50 / 200 *(default on)* | RSI 14 (70/30 guides) |
| VWAP ±1σ ±2σ *(default on)*, resets each session | MACD 12/26/9 (histogram + lines) |
| Bollinger Bands 20/2 | Stochastic RSI 14/14/3/3 (80/20) |
| Keltner Channels 20/10/2 | ADX / ±DI 14 (25 guide) |
| Supertrend 10/3 (green up / red down) | ATR 14 |
| Ichimoku (Tenkan, Kijun, leading spans shifted ahead) | On-Balance Volume |
| Pivot points (stepped per period; P/R1/R2/S1/S2 labels) | |
| Support / resistance (nearest 3 each side, labelled with touch count) | |

Indicators update live with the candles (at most twice a second). "Session" = UTC day for crypto, New York day for US stocks; on 4H charts VWAP and pivots use the week, on 1D the month.

### Technical Sentiment
- Reads the timeframe's interval: Scalp → 5m, Intraday → 1H, Swing → 4H (`TECHNICAL_INTERVAL`).
- Header: **TA score** (Phase 4: trend, momentum, volume/flow and structure components, weighted), symbol, bars used, a bullish/bearish/neutral tally bar, live dot. Each scored reading group's heading shows that component's score.
- **Changed in the last 3 bars:** readings whose signal or state flipped (e.g. *RSI 14 Bullish → Bearish*, *Stoch RSI %K Bullish → Oversold*).
- Groups: Trend, Momentum, Volatility regime, Volume/flow, Structure, Statistical. Each row: value, signal (or state, e.g. *Overbought*, *Squeeze*, *Below cloud*), and the supporting numbers. Below 420 px wide, the supporting numbers are hidden.
- Groups and the whole market (Phase 4): the aggregate TA score, its four components, and the members ranked by TA score (click one to send it to the link color).
- Live: refreshes at most once a second while visible; follows its link color like every panel.

## 3. Readings (packages/core/src/technical.ts)

| Group | Reading | Signal rule |
|---|---|---|
| Trend | EMA stack 9/21/50/200 | net ordered pairs ≥ 2 of 3 |
| | Price above EMAs | above all = bullish, none = bearish |
| | MACD | histogram sign; *Crossed up/down* on the bar it flips |
| | ADX / DMI | +DI vs −DI when ADX ≥ 20; states *Trending* (≥ 25) / *Weak trend* |
| | Supertrend | trend direction; *Flipped* |
| | Ichimoku | above / in / below the cloud under the current bar |
| | Regression slope 20 | sign, flat if |slope × 20| < 0.5 ATR |
| Momentum | RSI 14 | > 55 bullish, < 45 bearish; overbought/oversold 70/30 |
| | Stoch RSI | %K vs %D; 80/20 |
| | ROC 10, Williams %R 14 | sign / above −50; −20/−80 |
| Volatility (never directional) | ATR, Bollinger bandwidth (+ percentile → *Expanded*/*Compressed*), Keltner (*Squeeze* when Bollinger is inside Keltner), realized vol (close-to-close, Parkinson, Garman–Klass, Yang–Zhang; annualized) | — |
| Volume / flow | VWAP (σ distance), OBV slope, MFI 14, CMF 20 (±0.05), volume profile POC / value area (last 200 bars) | price vs VWAP, slope sign, MFI vs 50, CMF sign, above/below value area |
| Structure | Pivot, swing structure (higher highs & lows), nearest support/resistance, opening range (first 30 min; ≤ 15m charts) | price vs pivot / OR; HH+HL bullish, LH+LL bearish |
| Statistical (never directional) | Z-score 20 (*Stretched* at ±2), Hurst exponent (≥ 0.55 trending, ≤ 0.45 mean-reverting), lag-1 return autocorrelation (±0.1) | — |

All periods and thresholds: `config/indicators.ts` (`INDICATOR_PARAMS`, `INDICATOR_THRESHOLDS`, `TECHNICAL_READINGS`).

## 4. Verification

`packages/core/src/indicators/indicators.parity.test.ts` checks 44 reference cases at a relative tolerance of 1e-9 on a seeded synthetic OHLCV series (300 hourly bars, including a flat bar and repeated closes):

- **Against TA-Lib 0.8.4:** SMA, EMA (4 periods), MACD, +DI/−DI/ADX (2 periods), linear-regression slope, RSI (2 periods), Stochastic RSI, ROC, Williams %R, true range, ATR, Bollinger Bands, OBV, Chaikin A/D, MFI, z-score (from SMA/STDDEV).
- **Against independent NumPy implementations** (no TA-Lib function exists): Supertrend, Ichimoku, Keltner, the four realized-volatility estimators, VWAP + σ (day and week anchors), CMF, volume profile, pivots, swings, S/R clusters, opening range, Hurst, autocorrelation.

Reference values come from `scripts/reference/generate_indicator_fixtures.py` (pinned `requirements.txt`), stored in `packages/core/src/indicators/__fixtures__/reference.json`. Regenerate only when an indicator's definition intentionally changes.

### Deliberate differences from TA-Lib
- **Flat windows:** where TA-Lib returns 0 (RSI, Stoch RSI, Williams %R, MFI with no range or movement), TCC returns the neutral midpoint (50 / −50), so a dead market doesn't read as "oversold".
- **Warm-up:** TA-Lib trims all MACD and STOCHRSI outputs to where the last output starts; TCC shows each line from its own first bar. Those earlier values are checked separately (MACD with signal 1, STOCHRSI with fastD 1).
- **Hurst** uses the Anis–Lloyd–Peters small-sample correction. Plain R/S reads random walks as ≈0.6 ("trending") at these window sizes.
- **VWAP σ** uses a numerically stable weighted variance (the textbook Σv·tp² − VWAP² form loses precision at BTC prices).

## 5. Code map

| Piece | Where |
|---|---|
| Indicators | `packages/core/src/indicators/` (`moving-averages`, `trend`, `momentum`, `volatility`, `volume`, `structure`, `statistics`, `sessions`, `util`) |
| Readings + changes | `packages/core/src/technical.ts` (`technicalSnapshot`, `technicalSentiment`, `readingChanges`, `signalTally`, `barsPerYear`) |
| Chart plots | `apps/web/src/lib/market/overlays.ts` (pure: candles → lines/guides/levels), `chart-plots.ts` (draws them; panes via lightweight-charts 5) |
| Shared candle feed | `apps/web/src/lib/market/candle-feed.ts` (`openCandleFeed` for the chart, `useCandleFeed` throttled hook for panels) |
| Panels | `apps/web/src/components/panels/bodies/PriceChartBody.tsx`, `TechnicalSentimentBody.tsx` |
| Config | `config/indicators.ts`, `config/theme.ts → INDICATOR_COLORS`, `config/ui_config.ts → PRICE_CHART, TECHNICAL_PANEL, NUMBER_FORMAT`, `config/ui_text.ts → CHART_INDICATOR_TEXT, TECHNICAL_TEXT, NUMBER_TEXT` |

## 6. Open items
- **Cumulative volume delta** (plan §5.1) needs buy/sell sides per trade; the worker's trade batches don't carry them yet (still open after Phase 4).
- Ichimoku is drawn as lines (no cloud fill; lightweight-charts has no fill-between series). A custom series plugin could add it.
- Readings use the bars the chart endpoint returns (500); EMA 200 and Hurst need ≥ 200 / 129 bars and show "—" with less.
