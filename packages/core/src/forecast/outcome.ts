// What actually happened to a pair of levels: scanning real bars (highs and lows) after a start.
// Used by the historical-analog model, the calibration harness and journal resolution.
import type { Candle } from '../types';
import type { ForecastOutcome } from './types';

export interface WindowScan {
  /** 0-based step of the first touch (or -1); 'both' when the first bar touched both. */
  first: 'lower' | 'upper' | 'both' | null;
  firstStep: number;
  touchLowerStep: number;
  touchUpperStep: number;
}

/**
 * Scan bars[from + 1 … from + steps] for touches of `lower` (low ≤ lower) and `upper`
 * (high ≥ upper). Either level may be null.
 */
export function scanWindow(
  bars: readonly Candle[],
  from: number,
  steps: number,
  lower: number | null,
  upper: number | null,
): WindowScan {
  let first: WindowScan['first'] = null;
  let firstStep = -1;
  let touchLowerStep = -1;
  let touchUpperStep = -1;
  for (let k = 0; k < steps; k++) {
    const bar = bars[from + 1 + k];
    if (!bar) break;
    const hitL = lower !== null && touchLowerStep < 0 && bar.low <= lower;
    const hitU = upper !== null && touchUpperStep < 0 && bar.high >= upper;
    if (hitL) touchLowerStep = k;
    if (hitU) touchUpperStep = k;
    if (first === null && (hitL || hitU)) {
      first = hitL && hitU ? 'both' : hitL ? 'lower' : 'upper';
      firstStep = k;
    }
    if ((lower === null || touchLowerStep >= 0) && (upper === null || touchUpperStep >= 0)) break;
  }
  return { first, firstStep, touchLowerStep, touchUpperStep };
}

/**
 * The outcome of a forecast started at `startMs` with a horizon of `horizonMs`, from candles of
 * `intervalMs` (bar start times; any range around the window). Bars that close after the start
 * and start before the horizon count. Hit times are bar close times minus the start.
 */
export function resolveOutcome(
  bars: readonly Candle[],
  intervalMs: number,
  startMs: number,
  horizonMs: number,
  lower: number | null,
  upper: number | null,
  nowMs: number,
): ForecastOutcome {
  const end = startMs + horizonMs;
  const window = bars.filter((b) => b.ts + intervalMs > startMs && b.ts < end);
  const scan = scanWindow(window, -1, window.length, lower, upper);
  const at = (step: number) =>
    step < 0 ? null : Math.min(horizonMs, window[step]!.ts + intervalMs - startMs);
  const final = nowMs >= end;
  let terminal: number | null = null;
  if (final) {
    const closed = window.filter((b) => b.ts + intervalMs <= end);
    terminal = (closed[closed.length - 1] ?? window[window.length - 1])?.close ?? null;
  }
  return {
    first: scan.first,
    firstMs: at(scan.firstStep),
    touchedLower: scan.touchLowerStep >= 0,
    touchedUpper: scan.touchUpperStep >= 0,
    touchLowerMs: at(scan.touchLowerStep),
    touchUpperMs: at(scan.touchUpperStep),
    terminal,
    final,
  };
}
