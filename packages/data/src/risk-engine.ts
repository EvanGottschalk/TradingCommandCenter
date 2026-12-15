// Loads candles for the risk toolkit and builds its reports with @tcc/core: one asset's risk
// report (with benchmarks) and a correlation matrix for a set of symbols. Used by the web's
// /api/risk and /api/correlation routes.
import {
  correlationMatrix,
  meanOffDiagonal,
  riskReport,
  rollingMeanCorrelation,
  type Candle,
  type RiskReport,
} from '@tcc/core';
import type { AssetClass } from '@tcc/config/assets';
import { RISK } from '@tcc/config/risk';
import {
  ASSET_STATS,
  SCORE_HORIZON_BARS,
  SCORE_INTERVAL,
  SCORE_SERVICE,
} from '@tcc/config/scoring';
import type { CandleInterval, TimeframeId } from '@tcc/config/timeframes';
import type { Db } from './client';
import { loadHistory, type MarketDirectory, type SymbolInfo } from './market';
import { mapLimit } from './scoring-engine';

export interface RiskSources {
  market: MarketDirectory;
  db: Db | null;
}

interface Loaded {
  info: SymbolInfo;
  candles: Candle[];
  stale: boolean;
}

/** Candles for one symbol (null when it can't be resolved or has no provider). */
async function load(
  src: RiskSources,
  symbol: string,
  interval: CandleInterval,
): Promise<Loaded | null> {
  const info = await src.market.resolve(symbol);
  const provider = info ? src.market.provider(info.venue) : undefined;
  if (!info || !provider) return null;
  const h = await loadHistory(src.db, provider, info, interval, SCORE_SERVICE.bars);
  return { info, candles: h.candles, stale: h.stale };
}

export interface RiskResponse {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  timeframe: TimeframeId;
  interval: CandleInterval;
  stale: boolean;
  /** Equity benchmarks / assets are unavailable (no Alpaca keys). */
  equitiesUnavailable: boolean;
  report: RiskReport;
  computedAt: number;
}

export type RiskOutcome =
  { ok: true; body: RiskResponse } | { ok: false; reason: 'unknown' | 'insufficientData' };

/** Risk report for one asset on a timeframe's scoring interval and horizon. */
export async function buildRiskResponse(
  src: RiskSources,
  symbol: string,
  timeframe: TimeframeId,
): Promise<RiskOutcome> {
  const interval = SCORE_INTERVAL[timeframe];
  const self = await load(src, symbol, interval);
  if (!self) return { ok: false, reason: 'unknown' };
  if (self.candles.length < SCORE_SERVICE.minBars) return { ok: false, reason: 'insufficientData' };
  const benchmarks = await Promise.all(
    RISK.benchmarks
      .filter((b) => b !== self.info.symbol)
      .map(async (b) => ({
        symbol: b,
        bars: await load(src, b, interval)
          .then((r) => r?.candles ?? null)
          .catch(() => null),
      })),
  );
  const report = riskReport({
    bars: self.candles,
    interval,
    assetClass: self.info.assetClass as AssetClass,
    horizonBars: SCORE_HORIZON_BARS[timeframe],
    realizedBars: ASSET_STATS.volatilityBars,
    benchmarks,
  });
  return {
    ok: true,
    body: {
      symbol: self.info.symbol,
      name: self.info.name,
      assetClass: self.info.assetClass as AssetClass,
      timeframe,
      interval,
      stale: self.stale,
      equitiesUnavailable: src.market.equitiesUnavailable(),
      report,
      computedAt: Date.now(),
    },
  };
}

export interface CorrelationResponse {
  timeframe: TimeframeId;
  interval: CandleInterval;
  window: number;
  /** Members in matrix order (those with data). */
  symbols: string[];
  names: string[];
  matrix: (number | null)[][];
  /** Mean of the off-diagonal cells. */
  average: number | null;
  /** Average pairwise correlation over time (RISK.correlation.rollingWindow bars per point). */
  history: { ts: number[]; value: (number | null)[] };
  unavailable: string[];
  /** Members left out because the subject has more than RISK.correlation.maxMembers. */
  truncated: number;
  equitiesUnavailable: boolean;
  computedAt: number;
}

/** Correlation matrix of `symbols` over the last `window` returns on the timeframe's interval. */
export async function buildCorrelationResponse(
  src: RiskSources,
  symbols: readonly string[],
  timeframe: TimeframeId,
  window: number,
): Promise<CorrelationResponse> {
  const interval = SCORE_INTERVAL[timeframe];
  const unique = [...new Set(symbols.map((s) => s.toUpperCase()))];
  const used = unique.slice(0, RISK.correlation.maxMembers);
  const loaded = await mapLimit(used, RISK.fetchConcurrency, (s) =>
    load(src, s, interval).catch(() => null),
  );
  const present: { symbol: string; name: string; ts: number[]; close: number[] }[] = [];
  const unavailable: string[] = [];
  used.forEach((s, i) => {
    const l = loaded[i];
    if (!l || l.candles.length <= RISK.minOverlap) unavailable.push(s);
    else {
      present.push({
        symbol: l.info.symbol,
        name: l.info.name,
        ts: l.candles.map((c) => c.ts),
        close: l.candles.map((c) => c.close),
      });
    }
  });
  const matrix = correlationMatrix(present, window);
  const rolling = rollingMeanCorrelation(
    present,
    RISK.correlation.rollingWindow,
    RISK.correlation.rollingPoints,
  );
  return {
    timeframe,
    interval,
    window,
    symbols: present.map((p) => p.symbol),
    names: present.map((p) => p.name),
    matrix,
    average: meanOffDiagonal(matrix),
    history: {
      ts: rolling.ts,
      value: rolling.value.map((v) => (Number.isFinite(v) ? v : null)),
    },
    unavailable,
    truncated: unique.length - used.length,
    equitiesUnavailable: src.market.equitiesUnavailable(),
    computedAt: Date.now(),
  };
}
