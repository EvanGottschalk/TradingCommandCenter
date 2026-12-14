// Session / anchor periods (day, week, month) for VWAP, pivots and opening range, in a given
// time zone. Weeks start on Monday.

import type { AnchorPeriod } from '@tcc/config/indicators';

const DAY_MS = 86_400_000;
const formatters = new Map<string, Intl.DateTimeFormat>();

/** Calendar date of `ts` in `timeZone`. */
function localDate(ts: number, timeZone: string): { y: number; m: number; d: number } {
  if (timeZone === 'UTC') {
    const date = new Date(ts);
    return { y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() };
  }
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    });
    formatters.set(timeZone, f);
  }
  const parts = f.formatToParts(new Date(ts));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { y: get('year'), m: get('month'), d: get('day') };
}

/** A number identifying the anchor period that contains `ts` (equal keys = same period). */
export function periodKey(ts: number, anchor: AnchorPeriod, timeZone: string): number {
  const { y, m, d } = localDate(ts, timeZone);
  if (anchor === 'month') return y * 12 + (m - 1);
  const day = Date.UTC(y, m - 1, d) / DAY_MS; // 1970-01-01 (day 0) was a Thursday
  return anchor === 'day' ? day : Math.floor((day + 3) / 7);
}

/** Period key per bar. */
export function periodKeys(ts: readonly number[], anchor: AnchorPeriod, timeZone: string) {
  return ts.map((t) => periodKey(t, anchor, timeZone));
}
