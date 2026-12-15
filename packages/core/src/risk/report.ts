// Everything the Risk / Position Sizer panel shows for one asset, as JSON (null = not available).
// Built on the web server by /api/risk from the asset's candles and its benchmarks' candles.

import type { AssetClass } from '@tcc/config/assets';
import { RISK, VAR_CONFIDENCE_LEVELS } from '@tcc/config/risk';
import type { CandleInterval } from '@tcc/config/timeframes';
import { atr as atrSeries, closeToCloseVol } from '../indicators/volatility';
import { barsPerYear } from '../technical';
import type { Candle } from '../types';
import { fitGarch, garchForecast, garchState, logReturnSeries } from './garch';
import { kellyFraction, maxDrawdown, pairStats, sharpe, sortino } from './stats';
import { filteredHistoricalVaR, historicalVaR, parametricVaR, type VarResult } from './var';

const num = (v: number): number | null => (Number.isFinite(v) ? v : null);
const varJson = (r: VarResult | null) =>
  r && Number.isFinite(r.var) && Number.isFinite(r.cvar) ? { var: r.var, cvar: r.cvar } : null;

export interface RiskVarRow {
  confidence: number;
  historical: VarResult | null;
  parametric: VarResult | null;
  filtered: VarResult | null;
}

export interface RiskBenchmark {
  symbol: string;
  correlation: number | null;
  beta: number | null;
  n: number;
  /** No candles for the benchmark (e.g. SPY without Alpaca keys). */
  missing: boolean;
}

export interface RiskReport {
  price: number;
  lastTs: number;
  bars: number;
  horizonBars: number;
  barsPerYear: number | null;
  volatility: {
    method: 'garch' | 'realized';
    realizedBars: number;
    /** Per bar. */
    realized: number | null;
    /** Next-bar forecast, per bar (GARCH; realized when GARCH can't be fitted). */
    forecast: number | null;
    longRun: number | null;
    garch: { alpha: number; beta: number; persistence: number; halfLifeBars: number } | null;
  };
  /** One-sigma log move over the horizon (≈ fraction of price) and the ±1σ price range. */
  expectedMove: { sigma: number | null; low: number | null; high: number | null };
  var: RiskVarRow[];
  atr: number | null;
  atrPeriod: number;
  benchmarks: RiskBenchmark[];
  performance: {
    lookbackBars: number;
    sharpe: number | null;
    sortino: number | null;
    maxDrawdown: number | null;
    totalReturn: number | null;
    kelly: { full: number | null; suggested: number | null };
  };
  /** Annualized volatility through time (oldest first): GARCH conditional and realized. */
  history: { ts: number[]; conditional: (number | null)[]; realized: (number | null)[] };
}

export interface RiskReportInput {
  bars: readonly Candle[];
  /** Interval and asset class annualize volatility the same way Technical Sentiment does. */
  interval: CandleInterval;
  assetClass: AssetClass;
  horizonBars: number;
  realizedBars: number;
  benchmarks: readonly { symbol: string; bars: readonly Candle[] | null }[];
  confidences?: readonly number[];
}

export function riskReport(input: RiskReportInput): RiskReport {
  const { bars, horizonBars: h, realizedBars } = input;
  const confidences = input.confidences ?? VAR_CONFIDENCE_LEVELS;
  const close = bars.map((b) => b.close);
  const ts = bars.map((b) => b.ts);
  const n = close.length;
  const price = close[n - 1] ?? NaN;
  const perYear = barsPerYear(input.interval, input.assetClass);
  const annual = (perBar: number) => (Number.isFinite(perYear) ? perBar * Math.sqrt(perYear) : NaN);

  const returns = logReturnSeries(close);
  const realizedSeries = closeToCloseVol(close, realizedBars);
  const realized = realizedSeries[n - 1] ?? NaN;
  const fit = fitGarch(returns);
  const state = fit ? garchState(returns, fit) : null;

  let sigmaH = realized * Math.sqrt(h);
  let forecast = realized;
  if (fit && state) {
    sigmaH = Math.sqrt(garchForecast(fit, state.nextVariance, h).cumulative);
    forecast = Math.sqrt(state.nextVariance);
  }

  const fhs = state ? filteredHistoricalVaR(state, h, confidences) : confidences.map(() => null);
  const varRows: RiskVarRow[] = confidences.map((c, k) => ({
    confidence: c,
    historical: varJson(historicalVaR(close, h, c)),
    parametric: varJson(parametricVaR(sigmaH, c)),
    filtered: varJson(fhs[k] ?? null),
  }));

  const atrNow = atrSeries(
    bars.map((b) => b.high),
    bars.map((b) => b.low),
    close,
    RISK.atrPeriod,
  )[n - 1];

  const self = { ts, close };
  const benchmarks: RiskBenchmark[] = input.benchmarks.map((b) => {
    if (!b.bars?.length) {
      return { symbol: b.symbol, correlation: null, beta: null, n: 0, missing: true };
    }
    const s = pairStats(
      self,
      { ts: b.bars.map((x) => x.ts), close: b.bars.map((x) => x.close) },
      n,
    );
    return {
      symbol: b.symbol,
      correlation: s ? num(s.correlation) : null,
      beta: s ? num(s.beta) : null,
      n: s?.n ?? 0,
      missing: false,
    };
  });

  const simple = returns.map((r) => Math.exp(r) - 1);
  const kelly = kellyFraction(simple);

  const points = Math.min(RISK.historyPoints, returns.length);
  const from = n - points;
  const history = {
    ts: ts.slice(from),
    conditional: Array.from({ length: points }, (_, k) => {
      // variances[t] belongs to returns[t], which ends at bar t + 1
      const v = state?.variances[from + k - 1];
      return v === undefined ? null : num(annual(Math.sqrt(v)));
    }),
    realized: realizedSeries.slice(from).map((v) => num(annual(v))),
  };

  return {
    price,
    lastTs: ts[n - 1] ?? 0,
    bars: n,
    horizonBars: h,
    barsPerYear: num(perYear),
    volatility: {
      method: fit ? 'garch' : 'realized',
      realizedBars,
      realized: num(realized),
      forecast: num(forecast),
      longRun: fit ? num(Math.sqrt(fit.longRunVariance)) : null,
      garch: fit
        ? {
            alpha: fit.alpha,
            beta: fit.beta,
            persistence: fit.persistence,
            halfLifeBars: Math.log(0.5) / Math.log(fit.persistence),
          }
        : null,
    },
    expectedMove: {
      sigma: num(sigmaH),
      low: num(price * Math.exp(-sigmaH)),
      high: num(price * Math.exp(sigmaH)),
    },
    var: varRows,
    atr: num(atrNow ?? NaN),
    atrPeriod: RISK.atrPeriod,
    benchmarks,
    performance: {
      lookbackBars: n,
      sharpe: num(sharpe(returns, perYear)),
      sortino: num(sortino(returns, perYear)),
      maxDrawdown: num(maxDrawdown(close)),
      totalReturn: n > 1 ? num(price / close[0]! - 1) : null,
      kelly: { full: num(kelly.full), suggested: num(kelly.suggested) },
    },
    history,
  };
}
