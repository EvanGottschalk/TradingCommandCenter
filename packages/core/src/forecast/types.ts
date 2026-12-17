// Forecast Tool types (Plans/5 - Phase 7 Forecast Tool Design.md §1).
import type { ForecastModelId, ForecastQuestion } from '@tcc/config/forecast';
import type { CandleInterval } from '@tcc/config/timeframes';

/**
 * What every model returns. Levels are optional: without a lower (upper) level its fields are 0.
 * CDF arrays have one entry per step k = 1…H: the probability that the event happened by step k.
 */
export interface ModelResult {
  /** Lower level reached first (before the upper), by step k. */
  firstLowerCdf: number[];
  /** Upper level reached first (before the lower), by step k. */
  firstUpperCdf: number[];
  /** Lower level touched by step k, ignoring the upper level. */
  touchLowerCdf: number[];
  /** Upper level touched by step k, ignoring the lower level. */
  touchUpperCdf: number[];
  /** Terminal (at the horizon): price ≤ lower, price ≥ upper. */
  pBelow: number;
  pAbove: number;
}

/** Summary of one model's answer (or the blend's). */
export interface ModelSummary {
  pLowerFirst: number;
  pUpperFirst: number;
  pNeither: number;
  pTouchLower: number;
  pTouchUpper: number;
  /** Either level touched within the horizon (= 1 − pNeither). */
  pEither: number;
  pBelow: number;
  pAbove: number;
  pBetween: number;
}

export interface TimeQuantiles {
  /** Probability the event happens within the horizon. */
  probability: number;
  /** Quantiles of the time to the event (ms from now), conditional on it happening; null if p≈0. */
  quantiles: { q: number; ms: number | null }[];
}

export interface ForecastModelEntry {
  id: ForecastModelId;
  /** Normalized blend weight actually used (0 when the model is unavailable). */
  weight: number;
  summary: ModelSummary | null;
  /** Why the model is missing, if it is. */
  note: string | null;
  /** Analogs: number of past windows used. */
  samples?: number;
}

export interface ForecastRequest {
  question: ForecastQuestion;
  /** Absolute prices; null when the question doesn't use that level. */
  lower: number | null;
  upper: number | null;
  horizonMs: number;
}

export interface ForecastInputsUsed {
  spot: number;
  interval: CandleInterval;
  steps: number;
  barsUsed: number;
  sigmaBar: number; // Forecast σ of the next bar (log)
  sigmaHorizon: number; // √ of the summed forecast variance over the horizon
  drift: number; // Per-bar drift used
  garch: { alpha: number; beta: number; persistence: number } | null;
  nu: number | null; // Student-t degrees of freedom (null = normal)
  seasonality: boolean;
  atr: number | null; // ATR in price units (for % / ATR level modes)
  /** Range ratio κ applied to touches (Plans/7 §4.1); null when the adjustment is off. */
  rangeRatio: number | null;
}

export interface ForecastResult {
  request: ForecastRequest;
  inputs: ForecastInputsUsed;
  blend: ModelSummary;
  models: ForecastModelEntry[];
  /** The question's headline probability per model and its spread → confidence. */
  confidence: { label: 'high' | 'medium' | 'low'; score: number; spread: number; sd: number };
  headline: number;
  /** Time to lower/upper touch (Q3) and to the first of either (Q4). */
  times: { lower: TimeQuantiles; upper: TimeQuantiles; either: TimeQuantiles };
  /** Price percentiles over time (pooled Monte Carlo + FHS paths). */
  fan: { t: number[]; quantiles: number[]; bands: number[][] };
  /** Terminal price histogram (pooled simulation): bin edges (n+1) and probabilities (n). */
  terminal: { edges: number[]; probs: number[] };
  /** First-hit time histogram from the blended first-exit CDFs: bin edges in ms and probs. */
  hitTimes: { edges: number[]; lower: number[]; upper: number[] };
  /** Price at the stop quantiles of the terminal distribution (for a linked Risk / Sizer). */
  stops: { low: number; high: number };
  /** Wall-clock offsets (ms) of each step (length H). */
  stepMs: number[];
  computedMs: number;
}

/** What actually happened for a forecast's levels (journal resolution and the harness). */
export interface ForecastOutcome {
  /** Which level was touched first; 'both' = in the same bar (ambiguous). */
  first: 'lower' | 'upper' | 'both' | null;
  firstMs: number | null;
  touchedLower: boolean;
  touchedUpper: boolean;
  touchLowerMs: number | null;
  touchUpperMs: number | null;
  /** Price at the horizon (null if the horizon hasn't passed yet). */
  terminal: number | null;
  /** True once the outcome can't change any more. */
  final: boolean;
}
