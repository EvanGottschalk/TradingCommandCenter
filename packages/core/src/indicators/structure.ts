// Price structure: floor pivots, swing highs/lows, support/resistance clusters, opening range.
// Period keys come from sessions.ts (one key per bar).

import { nans, type Series } from './util';

export interface Pivots {
  p: Series;
  r1: Series;
  r2: Series;
  r3: Series;
  s1: Series;
  s2: Series;
  s3: Series;
}

/** Classic floor pivots for each bar, from the previous period's high, low and close. */
export function pivots(
  high: readonly number[],
  low: readonly number[],
  close: readonly number[],
  keys: readonly number[],
): Pivots {
  const n = close.length;
  const out: Pivots = {
    p: nans(n),
    r1: nans(n),
    r2: nans(n),
    r3: nans(n),
    s1: nans(n),
    s2: nans(n),
    s3: nans(n),
  };
  let basis: { h: number; l: number; c: number } | null = null;
  let h = -Infinity;
  let l = Infinity;
  for (let i = 0; i < n; i++) {
    if (i > 0 && keys[i] !== keys[i - 1]) {
      basis = { h, l, c: close[i - 1]! };
      h = -Infinity;
      l = Infinity;
    }
    h = Math.max(h, high[i]!);
    l = Math.min(l, low[i]!);
    if (!basis) continue;
    const p = (basis.h + basis.l + basis.c) / 3;
    const range = basis.h - basis.l;
    out.p[i] = p;
    out.r1[i] = 2 * p - basis.l;
    out.s1[i] = 2 * p - basis.h;
    out.r2[i] = p + range;
    out.s2[i] = p - range;
    out.r3[i] = basis.h + 2 * (p - basis.l);
    out.s3[i] = basis.l - 2 * (basis.h - p);
  }
  return out;
}

export interface SwingPoint {
  index: number;
  price: number;
}

/**
 * Confirmed swing highs/lows (fractals): a bar whose high is above the `left` bars before it
 * and not below the `right` bars after it (mirrored for lows). The last `right` bars cannot be
 * confirmed yet.
 */
export function swings(
  high: readonly number[],
  low: readonly number[],
  left: number,
  right: number,
): { highs: SwingPoint[]; lows: SwingPoint[] } {
  const highs: SwingPoint[] = [];
  const lows: SwingPoint[] = [];
  for (let i = left; i + right < high.length; i++) {
    let isHigh = true;
    let isLow = true;
    for (let j = i - left; j <= i + right && (isHigh || isLow); j++) {
      if (j === i) continue;
      if (j < i ? high[j]! >= high[i]! : high[j]! > high[i]!) isHigh = false;
      if (j < i ? low[j]! <= low[i]! : low[j]! < low[i]!) isLow = false;
    }
    if (isHigh) highs.push({ index: i, price: high[i]! });
    if (isLow) lows.push({ index: i, price: low[i]! });
  }
  return { highs, lows };
}

export interface PriceLevel {
  price: number;
  touches: number;
  lastIndex: number;
}

/**
 * Support/resistance levels: swing points clustered by price (a point joins the cluster while
 * it is within `tolerance` of the cluster's mean). Clusters with fewer than `minTouches`
 * points are dropped. Sorted by price.
 */
export function clusterLevels(
  points: readonly SwingPoint[],
  tolerance: number,
  minTouches: number,
): PriceLevel[] {
  const sorted = [...points].sort((a, b) => a.price - b.price || a.index - b.index);
  const levels: PriceLevel[] = [];
  let group: SwingPoint[] = [];
  const flush = () => {
    if (group.length >= minTouches) {
      levels.push({
        price: group.reduce((s, p) => s + p.price, 0) / group.length,
        touches: group.length,
        lastIndex: Math.max(...group.map((p) => p.index)),
      });
    }
    group = [];
  };
  for (const pt of sorted) {
    const mean = group.length ? group.reduce((s, p) => s + p.price, 0) / group.length : pt.price;
    if (group.length && pt.price - mean > tolerance) flush();
    group.push(pt);
  }
  flush();
  return levels;
}

/**
 * Opening range: high and low of each period's first `bars` bars, shown from the bar that
 * completes the range until the period ends. The first period in the data is skipped, since
 * history usually starts partway through it.
 */
export function openingRange(
  high: readonly number[],
  low: readonly number[],
  keys: readonly number[],
  bars: number,
): { high: Series; low: Series } {
  const n = high.length;
  const outHigh = nans(n);
  const outLow = nans(n);
  let count = 0;
  let h = -Infinity;
  let l = Infinity;
  let started = false;
  for (let i = 0; i < n; i++) {
    if (i > 0 && keys[i] !== keys[i - 1]) {
      started = true;
      count = 0;
      h = -Infinity;
      l = Infinity;
    }
    if (!started) continue;
    count++;
    if (count <= bars) {
      h = Math.max(h, high[i]!);
      l = Math.min(l, low[i]!);
    }
    if (count >= bars) {
      outHigh[i] = h;
      outLow[i] = l;
    }
  }
  return { high: outHigh, low: outLow };
}
