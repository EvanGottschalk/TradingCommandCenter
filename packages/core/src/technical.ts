// Technical Sentiment readings: every indicator's latest value for one asset + interval, each
// tagged bullish / bearish / neutral and, where useful, with a state (overbought, squeeze…).
// These are raw readings; Phase 4 turns them into the 0–100 TA score (config/scoring.ts).

import type { AssetClass } from '@tcc/config/assets';
import {
  ANNUALIZATION,
  INDICATOR_PARAMS as P,
  INDICATOR_THRESHOLDS as T,
  INTERVAL_ANCHOR,
  OPENING_RANGE_INTERVALS,
  SESSION_TIME_ZONE,
  TECHNICAL_READINGS,
} from '@tcc/config/indicators';
import { INTERVAL_SECONDS, type CandleInterval } from '@tcc/config/timeframes';
import * as ind from './indicators';
import type { Candle } from './types';

export type Signal = 'bullish' | 'bearish' | 'neutral';

export const READING_GROUPS = [
  'trend',
  'momentum',
  'volatility',
  'volume',
  'structure',
  'statistics',
] as const;
export type ReadingGroupId = (typeof READING_GROUPS)[number];

/** Groups whose readings describe conditions rather than direction (always neutral). */
export const NON_DIRECTIONAL_GROUPS: readonly ReadingGroupId[] = ['volatility', 'statistics'];

export type ReadingState =
  | 'overbought'
  | 'oversold'
  | 'crossUp'
  | 'crossDown'
  | 'flipped'
  | 'trending'
  | 'weakTrend'
  | 'aboveCloud'
  | 'belowCloud'
  | 'inCloud'
  | 'expanded'
  | 'compressed'
  | 'squeeze'
  | 'aboveValue'
  | 'belowValue'
  | 'inValue'
  | 'higherHighs'
  | 'lowerLows'
  | 'mixed'
  | 'stretchedUp'
  | 'stretchedDown'
  | 'meanReverting'
  | 'random'
  | 'momentum';

/** 'position' = above (+1) / inside (0) / below (−1) a band; shown through its state label. */
export type ReadingUnit =
  'price' | 'oscillator' | 'percent' | 'change' | 'number' | 'count' | 'position';

export interface Reading {
  id: string;
  group: ReadingGroupId;
  /** Headline number (NaN when there isn't enough history). */
  value: number;
  /** How `value` is shown: a price, a 0–100 oscillator, a percent level, a signed percent
   *  change, a plain number or a count. */
  unit: ReadingUnit;
  signal: Signal;
  state?: ReadingState;
  /** Supporting numbers, e.g. MACD signal and histogram. Same units as `value` unless noted. */
  detail?: Record<string, number>;
  /** Unit of the detail numbers when it differs from `unit` (e.g. EMA prices beside a count). */
  detailUnit?: ReadingUnit;
}

export interface KeyLevel {
  id: string; // e.g. 'vwap', 'pivotR1', 'support', 'poc'
  price: number;
}

export interface TechnicalSnapshot {
  ts: number;
  close: number;
  interval: CandleInterval;
  bars: number;
  readings: Reading[];
  levels: KeyLevel[];
}

export interface TechnicalContext {
  interval: CandleInterval;
  assetClass: AssetClass;
}

const finite = Number.isFinite;
const sign = (v: number, neutral = 0): Signal =>
  !finite(v) || Math.abs(v) <= neutral ? 'neutral' : v > 0 ? 'bullish' : 'bearish';

/** Bars per year for an interval, for annualizing volatility. */
export function barsPerYear(interval: CandleInterval, assetClass: AssetClass): number {
  const a = ANNUALIZATION[assetClass] ?? ANNUALIZATION.default;
  const sec = INTERVAL_SECONDS[interval];
  const daySec = 86_400;
  return sec >= daySec ? (a.days * daySec) / sec : (a.days * a.hoursPerDay * 3600) / sec;
}

/** Latest readings for the bars (oldest first; the last bar may still be forming). */
export function technicalSnapshot(
  bars: readonly Candle[],
  ctx: TechnicalContext,
): TechnicalSnapshot | null {
  if (bars.length < TECHNICAL_READINGS.minBars) return null;
  const s = ind.toSeries(bars);
  const { high, low, close, open, volume } = s;
  const i = close.length - 1;
  const c = close[i]!;
  const readings: Reading[] = [];
  const levels: KeyLevel[] = [];
  const add = (r: Reading) => readings.push(r);
  const level = (id: string, price: number) => {
    if (finite(price)) levels.push({ id, price });
  };
  const timeZone = SESSION_TIME_ZONE[ctx.assetClass] ?? SESSION_TIME_ZONE.default;
  const keys = ind.periodKeys(s.ts, INTERVAL_ANCHOR[ctx.interval], timeZone);
  const atr = ind.atr(high, low, close, P.atr.period);
  const atrNow = atr[i]!;

  // ---- Trend --------------------------------------------------------------------------------
  const emas = P.emaStack.map((period) => ind.ema(close, period)[i]!);
  const available = emas.filter(finite);
  let order = 0;
  for (let k = 0; k + 1 < available.length; k++)
    order += Math.sign(available[k]! - available[k + 1]!);
  add({
    id: 'emaStack',
    group: 'trend',
    value: available.length > 1 ? order : NaN,
    unit: 'count',
    detailUnit: 'price',
    signal: available.length > 1 ? sign(order, T.emaStack.aligned - 1) : 'neutral',
    detail: Object.fromEntries(P.emaStack.map((period, k) => [`ema${period}`, emas[k]!])),
  });
  const above = available.filter((e) => c > e).length;
  add({
    id: 'priceVsEmas',
    group: 'trend',
    value: available.length ? above : NaN,
    unit: 'count',
    signal: !available.length
      ? 'neutral'
      : above === available.length
        ? 'bullish'
        : above === 0
          ? 'bearish'
          : 'neutral',
    detail: { total: available.length },
  });

  const m = ind.macd(close, P.macd.fast, P.macd.slow, P.macd.signal);
  const hist = m.histogram[i]!;
  const prevHist = m.histogram[i - 1]!;
  add({
    id: 'macd',
    group: 'trend',
    value: m.macd[i]!,
    unit: 'price',
    signal: sign(hist),
    state:
      finite(prevHist) && prevHist <= 0 && hist > 0
        ? 'crossUp'
        : finite(prevHist) && prevHist >= 0 && hist < 0
          ? 'crossDown'
          : undefined,
    detail: { signal: m.signal[i]!, histogram: hist },
  });

  const d = ind.dmi(high, low, close, P.adx.period);
  const adx = d.adx[i]!;
  add({
    id: 'adx',
    group: 'trend',
    value: adx,
    unit: 'oscillator',
    signal: finite(adx) && adx >= T.adx.weak ? sign(d.plusDi[i]! - d.minusDi[i]!) : 'neutral',
    state: !finite(adx)
      ? undefined
      : adx >= T.adx.trending
        ? 'trending'
        : adx < T.adx.weak
          ? 'weakTrend'
          : undefined,
    detail: { plusDi: d.plusDi[i]!, minusDi: d.minusDi[i]! },
  });

  const st = ind.supertrend(high, low, close, P.supertrend.period, P.supertrend.multiplier);
  const trendNow = st.trend[i]!;
  add({
    id: 'supertrend',
    group: 'trend',
    value: st.line[i]!,
    unit: 'price',
    signal: sign(trendNow),
    state: finite(st.trend[i - 1]!) && st.trend[i - 1] !== trendNow ? 'flipped' : undefined,
  });
  level('supertrend', st.line[i]!);

  const ich = ind.ichimoku(
    high,
    low,
    P.ichimoku.conversion,
    P.ichimoku.base,
    P.ichimoku.spanB,
    P.ichimoku.displacement,
  );
  const cloud = ind.ichimokuCloudAt(ich, i);
  const top = Math.max(cloud.spanA, cloud.spanB);
  const bottom = Math.min(cloud.spanA, cloud.spanB);
  const cloudKnown = finite(top) && finite(bottom);
  add({
    id: 'ichimoku',
    group: 'trend',
    value: cloudKnown ? (c > top ? 1 : c < bottom ? -1 : 0) : NaN,
    unit: 'position',
    detailUnit: 'price',
    signal: !cloudKnown ? 'neutral' : c > top ? 'bullish' : c < bottom ? 'bearish' : 'neutral',
    state: !cloudKnown ? undefined : c > top ? 'aboveCloud' : c < bottom ? 'belowCloud' : 'inCloud',
    detail: {
      tenkan: ich.tenkan[i]!,
      kijun: ich.kijun[i]!,
      spanA: cloud.spanA,
      spanB: cloud.spanB,
    },
  });

  const slope = ind.linregSlope(close, P.linregSlope.period)[i]!;
  add({
    id: 'linregSlope',
    group: 'trend',
    value: (slope / c) * 100,
    unit: 'change',
    signal: sign(slope * P.linregSlope.period, T.linregSlope.flatAtr * atrNow),
  });

  // ---- Momentum -----------------------------------------------------------------------------
  const obState = (v: number, ob: number, os: number): ReadingState | undefined =>
    !finite(v) ? undefined : v >= ob ? 'overbought' : v <= os ? 'oversold' : undefined;

  const rsi = ind.rsi(close, P.rsi.period)[i]!;
  add({
    id: 'rsi',
    group: 'momentum',
    value: rsi,
    unit: 'oscillator',
    signal: sign(rsi - 50, T.rsi.neutralBand),
    state: obState(rsi, T.rsi.overbought, T.rsi.oversold),
  });
  const sr = ind.stochRsi(
    close,
    P.stochRsi.rsiPeriod,
    P.stochRsi.stochPeriod,
    P.stochRsi.smoothK,
    P.stochRsi.smoothD,
  );
  add({
    id: 'stochRsi',
    group: 'momentum',
    value: sr.k[i]!,
    unit: 'oscillator',
    signal: sign(sr.k[i]! - sr.d[i]!),
    state: obState(sr.k[i]!, T.stochRsi.overbought, T.stochRsi.oversold),
    detail: { d: sr.d[i]! },
  });
  const roc = ind.roc(close, P.roc.period)[i]!;
  add({ id: 'roc', group: 'momentum', value: roc, unit: 'change', signal: sign(roc) });
  const wr = ind.willr(high, low, close, P.willr.period)[i]!;
  add({
    id: 'willr',
    group: 'momentum',
    value: wr,
    unit: 'number',
    signal: sign(wr + 50),
    state: obState(wr, T.willr.overbought, T.willr.oversold),
  });

  // ---- Volatility (not directional) ---------------------------------------------------------
  add({
    id: 'atr',
    group: 'volatility',
    value: atrNow,
    unit: 'price',
    signal: 'neutral',
    detail: { percent: (atrNow / c) * 100 },
  });
  const bb = ind.bollinger(close, P.bollinger.period, P.bollinger.stdDev);
  const rank = ind.percentileRank(bb.bandwidth, P.bandwidthRank.lookback);
  add({
    id: 'bollinger',
    group: 'volatility',
    value: bb.bandwidth[i]! * 100,
    unit: 'percent',
    signal: 'neutral',
    state: !finite(rank)
      ? undefined
      : rank >= T.bandwidthRank.expanded
        ? 'expanded'
        : rank <= T.bandwidthRank.compressed
          ? 'compressed'
          : undefined,
    detail: { percentB: bb.percentB[i]!, rank: rank * 100 },
  });
  const kc = ind.keltner(
    high,
    low,
    close,
    P.keltner.emaPeriod,
    P.keltner.atrPeriod,
    P.keltner.multiplier,
  );
  const squeeze = bb.upper[i]! < kc.upper[i]! && bb.lower[i]! > kc.lower[i]!;
  add({
    id: 'keltner',
    group: 'volatility',
    value: kc.middle[i]!,
    unit: 'price',
    signal: 'neutral',
    state: squeeze ? 'squeeze' : undefined,
    detail: { upper: kc.upper[i]!, lower: kc.lower[i]! },
  });
  const perYear = barsPerYear(ctx.interval, ctx.assetClass);
  const annual = (v: number) => ind.annualizeVolatility(v, perYear) * 100;
  const rv = P.realizedVol.period;
  add({
    id: 'realizedVol',
    group: 'volatility',
    value: annual(ind.closeToCloseVol(close, rv)[i]!),
    unit: 'percent',
    signal: 'neutral',
    detail: {
      parkinson: annual(ind.parkinsonVol(high, low, rv)[i]!),
      garmanKlass: annual(ind.garmanKlassVol(open, high, low, close, rv)[i]!),
      yangZhang: annual(ind.yangZhangVol(open, high, low, close, rv)[i]!),
    },
  });

  // ---- Volume / flow ------------------------------------------------------------------------
  const vw = ind.vwap(high, low, close, volume, keys);
  const vwapNow = vw.vwap[i]!;
  const sd = vw.stdDev[i]!;
  add({
    id: 'vwap',
    group: 'volume',
    value: vwapNow,
    unit: 'price',
    signal: sign(c - vwapNow),
    detail: { deviation: sd ? (c - vwapNow) / sd : 0 },
  });
  level('vwap', vwapNow);
  const obvSlope = ind.linregSlope(ind.obv(close, volume), P.obvSlope.period)[i]!;
  add({ id: 'obv', group: 'volume', value: obvSlope, unit: 'number', signal: sign(obvSlope) });
  const mfi = ind.mfi(high, low, close, volume, P.mfi.period)[i]!;
  add({
    id: 'mfi',
    group: 'volume',
    value: mfi,
    unit: 'oscillator',
    signal: sign(mfi - 50),
    state: obState(mfi, T.mfi.overbought, T.mfi.oversold),
  });
  const cmf = ind.cmf(high, low, close, volume, P.cmf.period)[i]!;
  add({ id: 'cmf', group: 'volume', value: cmf, unit: 'number', signal: sign(cmf, T.cmf.flow) });
  const vp = ind.volumeProfile(
    high,
    low,
    volume,
    P.volumeProfile.lookbackBars,
    P.volumeProfile.bins,
    P.volumeProfile.valueAreaPct,
  );
  if (vp) {
    const pos = c > vp.valueAreaHigh ? 1 : c < vp.valueAreaLow ? -1 : 0;
    add({
      id: 'volumeProfile',
      group: 'volume',
      value: vp.poc,
      unit: 'price',
      signal: sign(pos),
      state: pos > 0 ? 'aboveValue' : pos < 0 ? 'belowValue' : 'inValue',
      detail: { valueAreaHigh: vp.valueAreaHigh, valueAreaLow: vp.valueAreaLow },
    });
    level('poc', vp.poc);
  }

  // ---- Structure ----------------------------------------------------------------------------
  const pv = ind.pivots(high, low, close, keys);
  if (finite(pv.p[i]!)) {
    add({
      id: 'pivots',
      group: 'structure',
      value: pv.p[i]!,
      unit: 'price',
      signal: sign(c - pv.p[i]!),
      detail: { r1: pv.r1[i]!, r2: pv.r2[i]!, s1: pv.s1[i]!, s2: pv.s2[i]! },
    });
    level('pivot', pv.p[i]!);
    level('pivotR1', pv.r1[i]!);
    level('pivotS1', pv.s1[i]!);
  }
  const sw = ind.swings(high, low, P.swings.left, P.swings.right);
  const [h1, h2] = sw.highs.slice(-2).reverse();
  const [l1, l2] = sw.lows.slice(-2).reverse();
  if (h1 && h2 && l1 && l2) {
    const hh = h1.price > h2.price;
    const hl = l1.price > l2.price;
    add({
      id: 'swings',
      group: 'structure',
      value: hh && hl ? 1 : !hh && !hl ? -1 : 0,
      unit: 'position',
      detailUnit: 'price',
      signal: hh && hl ? 'bullish' : !hh && !hl ? 'bearish' : 'neutral',
      state: hh && hl ? 'higherHighs' : !hh && !hl ? 'lowerLows' : 'mixed',
      detail: { lastHigh: h1.price, lastLow: l1.price },
    });
  }
  const sr2 = finite(atrNow)
    ? ind.clusterLevels(
        [...sw.highs, ...sw.lows],
        P.supportResistance.clusterAtr * atrNow,
        P.supportResistance.minTouches,
      )
    : [];
  const supports = sr2.filter((l) => l.price < c).slice(-P.supportResistance.maxLevels);
  const resistances = sr2.filter((l) => l.price >= c).slice(0, P.supportResistance.maxLevels);
  const support = supports[supports.length - 1];
  const resistance = resistances[0];
  if (support || resistance) {
    add({
      id: 'supportResistance',
      group: 'structure',
      value: NaN,
      unit: 'price',
      signal: 'neutral',
      detail: {
        ...(support ? { support: support.price, supportTouches: support.touches } : {}),
        ...(resistance
          ? { resistance: resistance.price, resistanceTouches: resistance.touches }
          : {}),
      },
    });
  }
  supports.forEach((l) => level('support', l.price));
  resistances.forEach((l) => level('resistance', l.price));
  if (OPENING_RANGE_INTERVALS.includes(ctx.interval)) {
    const orBars = Math.ceil((P.openingRange.minutes * 60) / INTERVAL_SECONDS[ctx.interval]);
    const or = ind.openingRange(high, low, keys, orBars);
    if (finite(or.high[i]!)) {
      add({
        id: 'openingRange',
        group: 'structure',
        value: c > or.high[i]! ? 1 : c < or.low[i]! ? -1 : 0,
        unit: 'position',
        detailUnit: 'price',
        signal: c > or.high[i]! ? 'bullish' : c < or.low[i]! ? 'bearish' : 'neutral',
        detail: { high: or.high[i]!, low: or.low[i]! },
      });
      level('openingRangeHigh', or.high[i]!);
      level('openingRangeLow', or.low[i]!);
    }
  }

  // ---- Statistics ---------------------------------------------------------------------------
  const z = ind.zscore(close, P.zscore.period)[i]!;
  add({
    id: 'zscore',
    group: 'statistics',
    value: z,
    unit: 'number',
    signal: 'neutral',
    state: !finite(z)
      ? undefined
      : z >= T.zscore.stretched
        ? 'stretchedUp'
        : z <= -T.zscore.stretched
          ? 'stretchedDown'
          : undefined,
  });
  const hurst = ind.hurstExponent(close, P.hurst.window, P.hurst.minChunk);
  add({
    id: 'hurst',
    group: 'statistics',
    value: hurst,
    unit: 'number',
    signal: 'neutral',
    state: !finite(hurst)
      ? undefined
      : hurst >= T.hurst.trending
        ? 'trending'
        : hurst <= T.hurst.meanReverting
          ? 'meanReverting'
          : 'random',
  });
  const ac = ind.autocorrelation(close, P.autocorrelation.lag, P.autocorrelation.window);
  add({
    id: 'autocorrelation',
    group: 'statistics',
    value: ac,
    unit: 'number',
    signal: 'neutral',
    state: !finite(ac)
      ? undefined
      : ac >= T.autocorrelation.meaningful
        ? 'momentum'
        : ac <= -T.autocorrelation.meaningful
          ? 'meanReverting'
          : undefined,
  });

  return { ts: s.ts[i]!, close: c, interval: ctx.interval, bars: bars.length, readings, levels };
}

export interface ReadingChange {
  id: string;
  from: { signal: Signal; state?: ReadingState };
  to: { signal: Signal; state?: ReadingState };
}

/** Readings whose signal or state differs between two snapshots. */
export function readingChanges(
  before: TechnicalSnapshot | null,
  after: TechnicalSnapshot | null,
): ReadingChange[] {
  if (!before || !after) return [];
  const prev = new Map(before.readings.map((r) => [r.id, r]));
  const changes: ReadingChange[] = [];
  for (const r of after.readings) {
    const p = prev.get(r.id);
    if (!p || (p.signal === r.signal && p.state === r.state)) continue;
    changes.push({
      id: r.id,
      from: { signal: p.signal, state: p.state },
      to: { signal: r.signal, state: r.state },
    });
  }
  return changes;
}

/** Snapshot now plus what changed since `changeLookbackBars` bars ago. */
export function technicalSentiment(bars: readonly Candle[], ctx: TechnicalContext) {
  const now = technicalSnapshot(bars, ctx);
  const back = TECHNICAL_READINGS.changeLookbackBars;
  const before = bars.length > back ? technicalSnapshot(bars.slice(0, -back), ctx) : null;
  return { snapshot: now, changes: readingChanges(before, now) };
}

/** Count of bullish / bearish / neutral readings per group (a preview of the Phase 4 score). */
export function signalTally(readings: readonly Reading[]) {
  const tally = Object.fromEntries(
    READING_GROUPS.map((g) => [g, { bullish: 0, bearish: 0, neutral: 0 }]),
  ) as Record<ReadingGroupId, Record<Signal, number>>;
  for (const r of readings) tally[r.group][r.signal]++;
  return tally;
}
