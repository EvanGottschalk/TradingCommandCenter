// Forecast Tool (Plans/5 - Phase 7 Forecast Tool Design.md): Q1–Q4 price-path questions, the
// model ensemble, calibration harness and the forecast journal. Math: packages/core/src/forecast.
import type { CandleInterval } from './timeframes';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const FORECAST_QUESTIONS = ['q1', 'q2', 'q3', 'q4'] as const;
export type ForecastQuestion = (typeof FORECAST_QUESTIONS)[number];

export const FORECAST_MODELS = ['closedForm', 'monteCarlo', 'fhs', 'analog'] as const;
export type ForecastModelId = (typeof FORECAST_MODELS)[number];

export const LEVEL_MODES = ['price', 'percent', 'atr'] as const;
export type LevelMode = (typeof LEVEL_MODES)[number];

export const FORECAST = {
  /** Forecast interval by horizon: the first entry whose maxHorizonMs covers the horizon. */
  intervals: [
    { maxHorizonMs: 12 * HOUR, interval: '5m' },
    { maxHorizonMs: 5 * DAY, interval: '1h' },
    { maxHorizonMs: 30 * DAY, interval: '4h' },
  ] as readonly { maxHorizonMs: number; interval: CandleInterval }[],
  minHorizonMs: 15 * MINUTE,
  maxHorizonMs: 30 * DAY,
  historyBars: 1500, // Bars loaded for fitting (GARCH, seasonality, ν, analogs)
  minBars: 300, // Fewer bars → insufficientData
  paths: 10_000, // Monte Carlo and FHS paths each
  /** Drift per bar = shrink × mean log return (0 = driftless). Short-horizon drift is mostly noise. */
  driftShrink: 0,
  studentT: {
    minNu: 3, // Lower bound for ν (variance must exist: ν > 2)
    maxNu: 50, // Above this, effectively normal
  },
  seasonality: {
    enabled: true,
    /** Time-of-day bucket length per interval (UTC); intervals not listed have no seasonality. */
    bucketMinutes: { '5m': 60, '15m': 60, '1h': 60, '4h': 240 } as Partial<
      Record<CandleInterval, number>
    >,
    /** Shrinkage: a bucket's factor counts as this many observations at the overall level. */
    shrinkObservations: 30,
    minFactor: 0.4,
    maxFactor: 2.5,
  },
  /**
   * Range adjustment (Plans/7 §4.1): real bars reach further between closes than a Brownian path
   * with the close-to-close variance. κ = Parkinson variance ÷ close-to-close variance of the fit
   * window, shrunk toward 1 and clamped, widens touch / first-exit checks only (never terminal
   * prices). Off until the Plan 7 experiment passes its decision rule.
   */
  rangeAdjust: {
    enabled: false,
    /** A window of n bars gets weight n ÷ (n + shrinkObservations) on its raw κ. */
    shrinkObservations: 100,
    min: 1,
    max: 2.5,
  },
  /** Closed-form first-exit series: image terms on each side, Simpson sub-steps per bar. */
  closedForm: { imageTerms: 8, subSteps: 8 },
  analog: {
    atrPeriod: 14,
    minOrigins: 50, // Fewer usable past windows → the analog model is skipped
    /** Full weight once the effective (non-overlapping) sample n ÷ H reaches this. */
    fullWeightEffective: 25,
  },
  /** Blend weights (renormalized over the models available). */
  weights: { closedForm: 0.15, monteCarlo: 0.35, fhs: 0.35, analog: 0.15 } as Record<
    ForecastModelId,
    number
  >,
  /** Confidence from the weighted standard deviation of the models' headline probabilities. */
  confidence: { highBelow: 0.04, mediumBelow: 0.08, zeroAt: 0.2 },
  fanCheckpoints: 60, // Points along the fan chart
  fanQuantiles: [0.05, 0.25, 0.5, 0.75, 0.95] as const,
  timeQuantiles: [0.25, 0.5, 0.75, 0.9] as const,
  histogramBins: 40,
  /** Price quantiles of the terminal distribution offered to a linked Risk / Sizer as stops. */
  stopQuantiles: { low: 0.05, high: 0.95 },
  cacheMs: 60_000, // /api/forecast responses are reused this long for the same inputs
  maxSteps: 400, // Guard: horizon ÷ interval may not exceed this
} as const;

/** Backtest harness (`npm run report:forecast`). */
export const FORECAST_CALIBRATION = {
  symbols: ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK'] as readonly string[],
  /**
   * Per interval: bars loaded, horizons tried (bars, cycled) and the most origins per symbol.
   * Origins step back by their own horizon, so outcome windows never overlap; history is
   * usually the limit, not `origins`.
   */
  runs: [
    { interval: '5m', historyBars: 10_000, horizons: [12, 48, 144], origins: 400 },
    { interval: '1h', historyBars: 5000, horizons: [12, 48, 120], origins: 400 },
    { interval: '4h', historyBars: 4000, horizons: [12, 42, 90], origins: 400 },
  ] as readonly {
    interval: CandleInterval;
    historyBars: number;
    horizons: readonly number[];
    origins: number;
  }[],
  fitBars: 1000, // Bars before each origin used to fit (same as a live forecast's lookback)
  /** Level distances in horizon sigmas (σ_h), drawn per origin for the lower and upper level. */
  levelSigmas: [0.5, 0.75, 1, 1.5, 2] as readonly number[],
  paths: 2000, // Fewer paths than live, to keep the run to a few minutes
  seed: 20261215,
  reliabilityBins: 10,
  /**
   * The worker runs this report in a child process (Plans/7 §6) once a day: in the first check
   * at or after `hourUtc`, when the newest report is older than `minAgeMs`.
   */
  schedule: {
    enabled: true,
    hourUtc: 4,
    checkEveryMs: 10 * MINUTE,
    minAgeMs: 20 * HOUR,
  },
  keepReports: 60, // Older reports are deleted after each run
  historyRows: 10, // Reports listed by /api/forecast/calibration's history
} as const;

/** Accuracy experiment (`npm run experiment:forecast`, Plans/7 §3–5). */
export const FORECAST_EXPERIMENT = {
  /** The newest share of origins in each interval is the holdout; choices use the rest only. */
  holdoutShare: 0.4,
  /** Analog share of the touch-question weights tried on the fit part (today: 0.15). */
  analogShares: [0.15, 0.3, 0.45, 0.6] as readonly number[],
  bootstrap: { iterations: 2000, seed: 7, interval: 0.9 },
} as const;

/** Forecast journal (saved forecasts, resolved by the worker). */
export const FORECAST_JOURNAL = {
  resolveEveryMs: 5 * MINUTE,
  /** Horizons up to this resolve on 1m candles; longer ones on the forecast interval. */
  fineResolutionMaxMs: 24 * HOUR,
  maxEntries: 500, // Listed in the panel (newest first)
  pollMs: 60_000, // Journal panel refresh while visible
} as const;
