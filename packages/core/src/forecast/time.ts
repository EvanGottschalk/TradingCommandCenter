// The forecast's time grid (Plans/5 §1): which candle interval a horizon uses, and the wall-clock
// time of each future bar. Crypto trades around the clock; equities only in their sessions, so
// their future bars repeat the recent sessions' time-of-day pattern on weekdays.
import { FORECAST } from '@tcc/config/forecast';
import type { CandleInterval } from '@tcc/config/timeframes';

const DAY_MS = 86_400_000;

/** The forecast interval for a horizon (null when the horizon is out of range). */
export function forecastInterval(horizonMs: number): CandleInterval | null {
  if (!(horizonMs >= FORECAST.minHorizonMs) || horizonMs > FORECAST.maxHorizonMs) return null;
  return FORECAST.intervals.find((i) => horizonMs <= i.maxHorizonMs)?.interval ?? null;
}

/**
 * Times of day (ms after UTC midnight) at which bars start, when the series has session gaps;
 * null when bars are continuous (24/7 markets).
 */
export function sessionPattern(ts: readonly number[], intervalMs: number): number[] | null {
  const recent = ts.slice(-200);
  if (recent.length < 3) return null;
  let gaps = 0;
  for (let i = 1; i < recent.length; i++)
    if (recent[i]! - recent[i - 1]! > intervalMs * 1.5) gaps++;
  if (gaps / (recent.length - 1) < 0.02) return null;
  const since = ts[ts.length - 1]! - 10 * DAY_MS;
  const tods = new Set<number>();
  for (const t of ts) if (t >= since) tods.add(((t % DAY_MS) + DAY_MS) % DAY_MS);
  return [...tods].sort((a, b) => a - b);
}

/**
 * Offsets from `nowMs` (ms) of the close of each future bar within the horizon. Continuous
 * markets: k × interval. Session markets: bar closes on weekdays (UTC) at the pattern's times.
 */
export function futureStepOffsets(
  nowMs: number,
  intervalMs: number,
  horizonMs: number,
  pattern: readonly number[] | null,
): number[] {
  const out: number[] = [];
  if (!pattern) {
    const steps = Math.max(1, Math.round(horizonMs / intervalMs));
    for (let k = 1; k <= steps; k++) out.push(k * intervalMs);
    return out;
  }
  const end = nowMs + horizonMs;
  for (let day = Math.floor(nowMs / DAY_MS) * DAY_MS; day <= end; day += DAY_MS) {
    const weekday = new Date(day).getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    for (const tod of pattern) {
      const close = day + tod + intervalMs;
      if (close > nowMs && close <= end) out.push(close - nowMs);
    }
  }
  return out;
}
