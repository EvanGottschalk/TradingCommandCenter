// Score types shared by the worker (which computes them), the web API and the panels.
// Series hold one value per bar (NaN = missing); snapshot objects are JSON (null = missing).

import type { AssetClass } from '@tcc/config/assets';
import type { MarketCompositeId, ScoreBandId, ScoreComponentId } from '@tcc/config/scoring';
import type { CandleInterval, TimeframeId } from '@tcc/config/timeframes';
import type { Series } from '../indicators/util';

export type ComponentSeries = Partial<Record<ScoreComponentId, Series>>;
export type FeatureSeries = Record<string, Series>;

/** Derivatives inputs for one crypto asset (ascending by time). */
export interface DerivativesInput {
  /** Funding rate per 8h; `ts` is when the rate became known (settlement, or fetch time for the
   *  current predicted rate). */
  funding: { ts: number; rate: number }[];
  /** Open interest (in coins or USD; only its changes are used). */
  openInterest: { ts: number; value: number }[];
}

/** Every bar's scores for one asset on one timeframe. Signed values are −1…+1. */
export interface AssetSeries {
  ts: number[];
  close: number[];
  features: Partial<Record<ScoreComponentId, FeatureSeries>>;
  components: ComponentSeries;
  composite: Series;
  ta: Series;
  confidence: Series;
  coverage: Series;
  /** Bollinger bandwidth percentile (0–1): the volatility regime. */
  regime: Series;
  aboveVwap: Series; // 1 / 0
  aboveEma: Series; // 1 / 0
  change: Series; // Fractional change over ASSET_STATS.changeBars
  /** Latest raw derivatives numbers: funding per 8h (fraction) and OI change over
   *  FEATURE_PARAMS.oiChangeBars (fraction). Null for assets without derivatives data. */
  derivativesLatest: { funding: number; oiChange: number } | null;
  /** Average dollar volume (liquidity weight for groups). */
  dollarVolume: number;
  relVolume: number;
  /** One-sigma move over the timeframe's horizon, as a fraction of price. */
  expectedMove: number;
}

/** The latest score of a subject, as sent to browsers. Scores are 0–100. */
export interface SubjectScore {
  score: number | null;
  band: ScoreBandId | null;
  confidence: number; // 0–1
  coverage: number; // 0–1: share of the applicable component weight that had data
  components: Partial<Record<ScoreComponentId, number | null>>;
  /** Composite score history, oldest first (SCORE_SERVICE.sparkPoints). */
  spark: (number | null)[];
  /** Time of the bar the score is for (epoch ms). */
  ts: number;
}

export interface AssetScore extends SubjectScore {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  taScore: number | null;
  price: number;
  changePct: number | null;
  relVolume: number | null;
  expectedMovePct: number | null;
  /** Volatility regime: bandwidth percentile 0–100. */
  regime: number | null;
  derivatives: { funding: number | null; oiChangePct: number | null } | null;
}

export interface BreadthStats {
  members: number; // Members with data
  aboveVwapPct: number | null; // 0–100
  aboveEmaPct: number | null;
  advancers: number;
  decliners: number;
  unchanged: number;
  /** Standard deviation of member composite scores (0–100 points). */
  dispersion: number | null;
  /** Oldest first, on the spark timeline. */
  history: { ts: number; aboveVwapPct: number | null; aboveEmaPct: number | null }[];
}

export interface GroupScore extends SubjectScore {
  id: string;
  name: string;
  taScore: number | null;
  members: string[]; // Every configured member
  scored: string[]; // Members with a score
  breadth: BreadthStats;
}

export interface CompositeScore extends SubjectScore {
  id: MarketCompositeId;
  taScore: number | null;
  members: string[];
  scored: string[];
  breadth: BreadthStats;
}

export interface MarketScore extends SubjectScore {
  taScore: number | null;
  composites: CompositeScore[];
  breadth: BreadthStats;
}

export interface UnavailableAsset {
  symbol: string;
  reason: 'unknown' | 'noProvider' | 'insufficientData' | 'error';
}

export interface ScoreSnapshot {
  timeframe: TimeframeId;
  interval: CandleInterval;
  computedAt: number;
  market: MarketScore;
  groups: GroupScore[];
  assets: AssetScore[];
  unavailable: UnavailableAsset[];
  /** True when no equities provider is configured (equity members are all unavailable). */
  equitiesUnavailable: boolean;
}
