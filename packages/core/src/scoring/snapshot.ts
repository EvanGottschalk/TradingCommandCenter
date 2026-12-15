// One timeframe's full score snapshot (market, composites, groups, assets) from loaded candles,
// plus the closed-bar rows stored as score history. Pure: the worker does the I/O.

import type { AssetClass } from '@tcc/config/assets';
import {
  CROSS_ASSET,
  MARKET_COMPOSITES,
  SCORE_INTERVAL,
  type ScoreComponentId,
} from '@tcc/config/scoring';
import type { TimeframeId } from '@tcc/config/timeframes';
import type { Series } from '../indicators/util';
import type { NewsInput } from '../news/types';
import type { Candle } from '../types';
import {
  aggregateMarket,
  aggregateMembers,
  summarizeAggregate,
  summarizeAsset,
  type AggregateSeries,
  type CrossAssetInput,
  type MemberSeries,
} from './aggregate';
import { assetScoreSeries } from './asset';
import { toScore } from './combine';
import type {
  AssetSeries,
  ComponentSeries,
  DerivativesInput,
  GroupScore,
  ScoreSnapshot,
  UnavailableAsset,
} from './types';

export interface SnapshotAsset {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  bars: readonly Candle[];
  derivatives?: DerivativesInput | null;
  /** Story contributions for the news component (null/undefined: no news pipeline). */
  news?: NewsInput | null;
}

export interface SnapshotGroup {
  id: string;
  name: string;
  members: readonly string[];
}

export interface SnapshotInput {
  timeframe: TimeframeId;
  assets: readonly SnapshotAsset[];
  groups: readonly SnapshotGroup[];
  unavailable: readonly UnavailableAsset[];
  equitiesUnavailable: boolean;
  sparkPoints: number;
  now: number;
}

/** One stored score-history row: a subject's score on its last closed bar. */
export interface ScoreHistoryRow {
  subject: string; // 'market' | 'composite:<id>' | 'group:<id>' | 'asset:<symbol>'
  ts: number;
  score: number;
  confidence: number;
  components: Partial<Record<ScoreComponentId, number | null>>;
  /** Asset close on that bar (for the validation report's forward returns). */
  price: number | null;
}

export const SUBJECT_KEYS = {
  market: 'market',
  composite: (id: string) => `composite:${id}`,
  group: (id: string) => `group:${id}`,
  asset: (symbol: string) => `asset:${symbol}`,
} as const;

function closedRow(
  subject: string,
  s: { ts: readonly number[]; composite: Series; confidence: Series; components: ComponentSeries },
  price: number | null,
): ScoreHistoryRow | null {
  const i = s.ts.length - 2; // The last bar may still be forming
  const score = toScore(s.composite[i] ?? NaN);
  if (i < 0 || score === null) return null;
  const components: ScoreHistoryRow['components'] = {};
  for (const [id, series] of Object.entries(s.components) as [ScoreComponentId, Series][])
    components[id] = toScore(series[i] ?? NaN);
  return { subject, ts: s.ts[i]!, score, confidence: s.confidence[i] ?? 0, components, price };
}

export function buildScoreSnapshot(input: SnapshotInput): {
  snapshot: ScoreSnapshot;
  history: ScoreHistoryRow[];
} {
  const { timeframe, sparkPoints } = input;
  const interval = SCORE_INTERVAL[timeframe];
  const series = new Map<string, { meta: SnapshotAsset; series: AssetSeries }>();
  for (const a of input.assets) {
    series.set(a.symbol, {
      meta: a,
      series: assetScoreSeries(
        a.bars,
        { timeframe, interval, assetClass: a.assetClass },
        a.derivatives,
        a.news,
      ),
    });
  }
  const membersOf = (symbols: readonly string[]): MemberSeries[] =>
    symbols.flatMap((symbol) => {
      const s = series.get(symbol);
      return s ? [{ symbol, series: s.series }] : [];
    });
  const history: ScoreHistoryRow[] = [];
  const push = (row: ScoreHistoryRow | null) => row && history.push(row);

  // Groups.
  const groups: GroupScore[] = input.groups.map((g) => {
    const agg = aggregateMembers(membersOf(g.members), g.members, timeframe, interval, sparkPoints);
    push(closedRow(SUBJECT_KEYS.group(g.id), agg, null));
    return { id: g.id, name: g.name, ...summarizeAggregate(agg, sparkPoints) };
  });

  // Market composites (union of their groups' members) and the market.
  const composites = MARKET_COMPOSITES.map((c) => {
    const symbols = [
      ...new Set(c.groups.flatMap((id) => input.groups.find((g) => g.id === id)?.members ?? [])),
    ];
    const agg = aggregateMembers(membersOf(symbols), symbols, timeframe, interval, sparkPoints);
    push(closedRow(SUBJECT_KEYS.composite(c.id), agg, null));
    return { id: c.id, series: agg };
  });
  const etf = (symbol: string) => series.get(symbol)?.series;
  const crossAsset: CrossAssetInput = {
    dollar: etf(CROSS_ASSET.dollar.symbol),
    bonds: etf(CROSS_ASSET.bonds.symbol),
    volatilityFront: etf(CROSS_ASSET.volatility.front),
    volatilityBack: etf(CROSS_ASSET.volatility.back),
  };
  const market: AggregateSeries = aggregateMarket(
    composites,
    crossAsset,
    timeframe,
    interval,
    sparkPoints,
  );
  push(closedRow(SUBJECT_KEYS.market, market, null));

  // Assets.
  const assets = [...series.values()].map(({ meta, series: s }) => {
    push(closedRow(SUBJECT_KEYS.asset(meta.symbol), s, s.close[s.close.length - 2] ?? null));
    return summarizeAsset(
      s,
      { symbol: meta.symbol, name: meta.name, assetClass: meta.assetClass },
      sparkPoints,
    );
  });

  return {
    snapshot: {
      timeframe,
      interval,
      computedAt: input.now,
      market: {
        ...summarizeAggregate(market, sparkPoints),
        composites: composites.map((c) => ({
          id: c.id,
          ...summarizeAggregate(c.series, sparkPoints),
        })),
      },
      groups,
      assets,
      unavailable: [...input.unavailable],
      equitiesUnavailable: input.equitiesUnavailable,
    },
    history,
  };
}
