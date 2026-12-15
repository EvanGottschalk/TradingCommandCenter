// Bullish/bearish scores (decision 2026-12-09: 0–100, 50 = neutral). Plans/1 §5.2 and
// Plans/2 - Phase 4 Scoring & Groups Design.md. Used by packages/core/src/score.ts and
// packages/core/src/scoring/*, the worker's score service and the score panels.

import type { CandleInterval, TimeframeId } from './timeframes';

export const SCORE_SCALE = {
  min: 0, // Max bearish
  neutral: 50,
  max: 100, // Max bullish
} as const;

// Label bands, checked in order: a score belongs to the first band whose `upTo` it does not exceed.
export const SCORE_LABEL_BANDS = [
  { id: 'strongBear', label: 'Strong Bear', upTo: 20 },
  { id: 'bear', label: 'Bear', upTo: 40 },
  { id: 'neutral', label: 'Neutral', upTo: 60 },
  { id: 'bull', label: 'Bull', upTo: 80 },
  { id: 'strongBull', label: 'Strong Bull', upTo: 100 },
] as const;

export type ScoreBandId = (typeof SCORE_LABEL_BANDS)[number]['id'];

// ---------------------------------------------------------------------------------------------
// Components
// ---------------------------------------------------------------------------------------------
export const SCORE_COMPONENTS = [
  'trend',
  'momentum',
  'volume',
  'structure',
  'derivatives',
  'breadth',
  'crossAsset',
  'news',
] as const;
export type ScoreComponentId = (typeof SCORE_COMPONENTS)[number];

/** Components that make up the TA score shown in Technical Sentiment. */
export const TA_COMPONENTS = ['trend', 'momentum', 'volume', 'structure'] as const;

/** Components an asset score can have (breadth/cross-asset are group/market only). */
export const ASSET_COMPONENTS = [...TA_COMPONENTS, 'derivatives', 'news'] as const;

/**
 * Component weights per timeframe. A missing component (no data, or not built yet: news until
 * Phase 6) gives its weight to the others in proportion, and lowers confidence by the share missing.
 */
export const COMPONENT_WEIGHTS: Record<TimeframeId, Record<ScoreComponentId, number>> = {
  scalp: {
    trend: 0.2,
    momentum: 0.25,
    volume: 0.2,
    structure: 0.1,
    derivatives: 0.1,
    breadth: 0.15,
    crossAsset: 0.05,
    news: 0.1,
  },
  intraday: {
    trend: 0.25,
    momentum: 0.2,
    volume: 0.15,
    structure: 0.1,
    derivatives: 0.1,
    breadth: 0.15,
    crossAsset: 0.1,
    news: 0.15,
  },
  swing: {
    trend: 0.3,
    momentum: 0.15,
    volume: 0.1,
    structure: 0.1,
    derivatives: 0.1,
    breadth: 0.15,
    crossAsset: 0.15,
    news: 0.15,
  },
};

/** Components that are not built yet (shown as "coming in Phase N" in the Scorecard). None since
 *  Phase 6 (news): kept so a future component can be staged the same way. */
export const PENDING_COMPONENTS: Partial<Record<ScoreComponentId, number>> = {};

/** Candle interval each timeframe is scored on (the first of TIMEFRAMES[tf].candleIntervals). */
export const SCORE_INTERVAL: Record<TimeframeId, CandleInterval> = {
  scalp: '5m',
  intraday: '1h',
  swing: '4h',
};

// ---------------------------------------------------------------------------------------------
// Feature normalization (packages/core/src/scoring/normalize.ts)
// ---------------------------------------------------------------------------------------------
export const NORMALIZATION = {
  window: 100, // Trailing bars for each feature's root-mean-square scale
  minSamples: 20, // A feature is missing until it has this many values in the window
  clip: 2, // |value / RMS| is clipped here, then divided by it → −1…+1
} as const;

/** Inputs to features that are not plain indicator periods (those live in config/indicators.ts). */
export const FEATURE_PARAMS = {
  priceVsEma: 50, // Trend: close vs this EMA, in ATRs
  breadthEma: 50, // Breadth: % of members above this EMA
  vwapDeviationClip: 2, // Volume: VWAP deviation in σ, clipped here → −1…+1
  rsiCenter: 50,
  stochCenter: 50,
  willrCenter: -50,
  mfiCenter: 50,
  adxFull: 25, // DI spread counts fully once ADX reaches this (scaled down below it)
  oiChangeBars: 4, // Derivatives: open-interest change over this many bars
  fundingNeutral: 0.0001, // |funding| per 8h below this is ignored (0.01%, the usual baseline)
  fundingExtreme: 0.0006, // ...and counts fully (contrarian) at this level
} as const;

/** Weight of each feature inside its component (missing features are skipped). */
export const FEATURE_WEIGHTS = {
  trend: { emaStack: 1, priceVsEma: 1, adx: 1, slope: 1, supertrend: 0.75, ichimoku: 0.75 },
  momentum: { rsi: 1, macd: 1, roc: 1, stochRsi: 0.5, willr: 0.5 },
  volume: { vwap: 1, obv: 1, cmf: 1, mfi: 0.75 },
  structure: { pivot: 1, swings: 1, openingRange: 0.75 },
  derivatives: { funding: 1, openInterest: 1 },
  breadth: { aboveVwap: 1, aboveEma: 1, advanceDecline: 1 },
  crossAsset: { dollar: 1, bonds: 1, volatility: 1 },
  news: { stories: 1 }, // Decayed story sum (config/news.ts → NEWS_COMPONENT)
} as const;
export type FeatureId<C extends keyof typeof FEATURE_WEIGHTS> = keyof (typeof FEATURE_WEIGHTS)[C];

// ---------------------------------------------------------------------------------------------
// Confidence
// ---------------------------------------------------------------------------------------------
export const CONFIDENCE = {
  regimeBase: 0.7, // Volatility-regime factor at the lowest bandwidth percentile...
  regimeExpansion: 0.3, // ...rising by this much at the highest
  bearishExpansionBonus: 0.15, // Extra when volatility expands while the score is bearish
  minMembersForGroup: 2, // A group needs this many scored members for a score
} as const;

// ---------------------------------------------------------------------------------------------
// Groups and market
// ---------------------------------------------------------------------------------------------
export const GROUP_SCORING = {
  liquidityWeightPower: 0.5, // Member weight = (average dollar volume) ^ power; 0 = equal weights
  liquidityBars: 50, // Bars averaged for dollar volume
  breadthWeight: 0.25, // Share of a group's score that comes from its breadth
} as const;

/** Sub-composites of the overall market score (Market Pulse shows them separately). */
export const MARKET_COMPOSITES = [
  { id: 'crypto', groups: ['crypto-majors'], weight: 0.5 },
  { id: 'equities', groups: ['us-indices', 'mega-cap-tech'], weight: 0.5 },
] as const;
export type MarketCompositeId = (typeof MARKET_COMPOSITES)[number]['id'];

/** Cross-asset inputs for the market score (all US-listed ETFs; need the equities provider). */
export const CROSS_ASSET = {
  dollar: { symbol: 'UUP', sign: -1 }, // Stronger dollar → risk-off
  bonds: { symbol: 'IEF', sign: 1 }, // Bonds up (yields down) → easier conditions
  volatility: { front: 'VIXY', back: 'VIXM', sign: -1 }, // Front vol rising vs back → stress
  changeBars: 6, // Feature = return over this many bars, normalized
} as const;

// ---------------------------------------------------------------------------------------------
// Score service (worker) and validation
// ---------------------------------------------------------------------------------------------
export const SCORE_SERVICE = {
  /** How often each timeframe is recomputed (ms). */
  refreshMs: { scalp: 60_000, intraday: 5 * 60_000, swing: 15 * 60_000 } as Record<
    TimeframeId,
    number
  >,
  derivativesRefreshMs: 5 * 60_000, // Derivatives inputs are re-fetched at most this often
  bars: 1000, // Bars loaded per asset and timeframe (also the Risk panel's lookback)
  fetchConcurrency: 4, // Parallel provider requests while loading
  sparkPoints: 48, // History points sent with each subject for sparklines
  minBars: 120, // Assets with fewer bars are reported as unavailable
  startupStaggerMs: 5_000, // Delay between the first run of each timeframe
  redisKey: (tf: TimeframeId) => `tcc:scores:${tf}`, // Latest snapshot JSON
  redisChannel: 'tcc:scores:updated', // Published (timeframe id) after each run
  groupsChangedChannel: 'tcc:groups:changed', // Web publishes after a group edit → recompute now
  snapshotTtlSec: 3600, // A snapshot older than this is treated as missing
} as const;

/** Bars ahead each timeframe's score is about (plan §5.2): 18 × 5m = 1.5h, 8 × 1h, 6 × 4h = 1 day.
 *  Used for the expected move and the validation report's forward returns. */
export const SCORE_HORIZON_BARS: Record<TimeframeId, number> = { scalp: 18, intraday: 8, swing: 6 };

/** Per-asset statistics shown in the Screener and used for breadth. */
export const ASSET_STATS = {
  /** % change and advance/decline over this many bars: 1h on 5m, 24h on 1h and 4h. */
  changeBars: { scalp: 12, intraday: 24, swing: 6 } as Record<TimeframeId, number>,
  relVolumeBars: 20, // Last closed bar's volume vs the average of this many before it
  volatilityBars: 20, // Realized volatility for the expected move when GARCH can't be fitted
} as const;

/** Validation report (npm run report:scores). */
export const VALIDATION = {
  historyBars: 1500, // Bars per asset the report scores
  warmupBars: 300, // Scores before this bar are skipped (indicators still warming up)
  neutralBand: 5, // |score − 50| ≤ this counts as no call for the hit rate
  liveLookbackDays: 90, // Stored score history the report reads
} as const;
