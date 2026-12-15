// Asset scores for every bar: indicator features → components → composite / TA score.
// See Plans/2 - Phase 4 Scoring & Groups Design.md §2 and config/scoring.ts.

import type { AssetClass } from '@tcc/config/assets';
import {
  INDICATOR_PARAMS as P,
  INTERVAL_ANCHOR,
  OPENING_RANGE_INTERVALS,
  SESSION_TIME_ZONE,
} from '@tcc/config/indicators';
import {
  ASSET_COMPONENTS,
  ASSET_STATS,
  COMPONENT_WEIGHTS,
  FEATURE_PARAMS as F,
  FEATURE_WEIGHTS,
  GROUP_SCORING,
  SCORE_HORIZON_BARS,
  TA_COMPONENTS,
  type ScoreComponentId,
} from '@tcc/config/scoring';
import { INTERVAL_SECONDS, type CandleInterval, type TimeframeId } from '@tcc/config/timeframes';
import * as ind from '../indicators';
import { nans, type Series } from '../indicators/util';
import { expectedMove } from '../risk/garch';
import { newsSeries } from '../news/component';
import type { NewsInput } from '../news/types';
import type { Candle } from '../types';
import {
  bounded,
  combine,
  componentFrom,
  indexAtOrBefore,
  regimeFactor,
  rmsNormalize,
  rollingPercentileRank,
} from './combine';
import type { AssetSeries, ComponentSeries, DerivativesInput, FeatureSeries } from './types';

export interface AssetScoreContext {
  timeframe: TimeframeId;
  interval: CandleInterval;
  assetClass: AssetClass;
}

const finite = Number.isFinite;

/** Swing structure known at each bar: +1 higher highs and lows, −1 lower highs and lows, else 0.
 *  A swing only counts once the `right` bars that confirm it have closed. */
export function swingStructure(
  high: readonly number[],
  low: readonly number[],
  left: number,
  right: number,
): Series {
  const { highs, lows } = ind.swings(high, low, left, right);
  const out = nans(high.length);
  let hi = 0;
  let lo = 0;
  let h1 = NaN;
  let h2 = NaN;
  let l1 = NaN;
  let l2 = NaN;
  for (let i = 0; i < high.length; i++) {
    while (hi < highs.length && highs[hi]!.index + right <= i) {
      h2 = h1;
      h1 = highs[hi++]!.price;
    }
    while (lo < lows.length && lows[lo]!.index + right <= i) {
      l2 = l1;
      l1 = lows[lo++]!.price;
    }
    if (!finite(h2) || !finite(l2)) continue;
    const hh = h1 > h2;
    const hl = l1 > l2;
    out[i] = hh && hl ? 1 : !hh && !hl ? -1 : 0;
  }
  return out;
}

/** Contrarian funding feature: 0 inside the neutral band, ∓1 at the extreme. */
export function fundingFeature(rate: number): number {
  if (!finite(rate)) return NaN;
  const excess = (Math.abs(rate) - F.fundingNeutral) / (F.fundingExtreme - F.fundingNeutral);
  return -Math.sign(rate) * Math.max(0, Math.min(1, excess));
}

function derivativesFeatures(
  ts: readonly number[],
  close: readonly number[],
  input: DerivativesInput,
): { features: FeatureSeries; latest: AssetSeries['derivativesLatest'] } {
  const n = ts.length;
  const fundingTs = input.funding.map((f) => f.ts);
  const oiTs = input.openInterest.map((o) => o.ts);
  const funding = nans(n);
  const fundingRate = nans(n);
  const oi = nans(n);
  for (let i = 0; i < n; i++) {
    const f = indexAtOrBefore(fundingTs, ts[i]!);
    if (f >= 0) {
      fundingRate[i] = input.funding[f]!.rate;
      funding[i] = fundingFeature(fundingRate[i]!);
    }
    const o = indexAtOrBefore(oiTs, ts[i]!);
    if (o >= 0) oi[i] = input.openInterest[o]!.value;
  }
  const k = F.oiChangeBars;
  const confirmation = oi.map((v, i) => {
    const before = oi[i - k];
    if (i < k || !finite(v) || before === undefined || !finite(before) || before <= 0 || v <= 0)
      return NaN;
    return Math.sign(close[i]! - close[i - k]!) * Math.log(v / before);
  });
  // The latest funding (including the current predicted rate, known "now") is for the last bar.
  const last = n - 1;
  const latestFunding = input.funding[input.funding.length - 1]?.rate ?? NaN;
  const oiBefore = oi[last - k];
  return {
    features: { funding, openInterest: rmsNormalize(confirmation) },
    latest: {
      funding: finite(fundingRate[last] ?? NaN) ? latestFunding : NaN,
      oiChange:
        last >= k && oiBefore !== undefined && finite(oiBefore) && oiBefore > 0
          ? oi[last]! / oiBefore - 1
          : NaN,
    },
  };
}

/** Every bar's features, components and scores for one asset. */
export function assetScoreSeries(
  bars: readonly Candle[],
  ctx: AssetScoreContext,
  derivatives?: DerivativesInput | null,
  news?: NewsInput | null,
): AssetSeries {
  const s = ind.toSeries(bars);
  const { ts, high, low, close, volume } = s;
  const n = close.length;
  const timeZone = SESSION_TIME_ZONE[ctx.assetClass] ?? SESSION_TIME_ZONE.default;
  const keys = ind.periodKeys(ts, INTERVAL_ANCHOR[ctx.interval], timeZone);
  const atr = ind.atr(high, low, close, P.atr.period);
  const perAtr = (v: number, i: number) => (finite(atr[i]!) && atr[i]! > 0 ? v / atr[i]! : NaN);

  // ---- Trend ----------------------------------------------------------------------------------
  const emas = P.emaStack.map((period) => ind.ema(close, period));
  const emaStack = close.map((_, i) => {
    const vals = emas.map((e) => e[i]!).filter(finite);
    if (vals.length < 2) return NaN;
    let order = 0;
    for (let k = 0; k + 1 < vals.length; k++) order += Math.sign(vals[k]! - vals[k + 1]!);
    return order / (vals.length - 1);
  });
  const emaRef = ind.ema(close, F.priceVsEma);
  const d = ind.dmi(high, low, close, P.adx.period);
  const st = ind.supertrend(high, low, close, P.supertrend.period, P.supertrend.multiplier);
  const ich = ind.ichimoku(
    high,
    low,
    P.ichimoku.conversion,
    P.ichimoku.base,
    P.ichimoku.spanB,
    P.ichimoku.displacement,
  );
  const slope = ind.linregSlope(close, P.linregSlope.period);
  const trend: FeatureSeries = {
    emaStack,
    priceVsEma: rmsNormalize(close.map((c, i) => perAtr(c - emaRef[i]!, i))),
    adx: close.map((_, i) => {
      const plus = d.plusDi[i]!;
      const minus = d.minusDi[i]!;
      const adx = d.adx[i]!;
      if (!finite(plus) || !finite(minus) || !finite(adx) || plus + minus === 0) return NaN;
      return ((plus - minus) / (plus + minus)) * Math.min(1, adx / F.adxFull);
    }),
    slope: rmsNormalize(slope.map((v, i) => perAtr(v * P.linregSlope.period, i))),
    supertrend: st.trend.map((t, i) => (finite(st.line[i]!) ? t : NaN)),
    ichimoku: close.map((c, i) => {
      const cloud = ind.ichimokuCloudAt(ich, i);
      const top = Math.max(cloud.spanA, cloud.spanB);
      const bottom = Math.min(cloud.spanA, cloud.spanB);
      if (!finite(top) || !finite(bottom)) return NaN;
      return c > top ? 1 : c < bottom ? -1 : 0;
    }),
  };

  // ---- Momentum -------------------------------------------------------------------------------
  const m = ind.macd(close, P.macd.fast, P.macd.slow, P.macd.signal);
  const sr = ind.stochRsi(
    close,
    P.stochRsi.rsiPeriod,
    P.stochRsi.stochPeriod,
    P.stochRsi.smoothK,
    P.stochRsi.smoothD,
  );
  const momentum: FeatureSeries = {
    rsi: rmsNormalize(ind.rsi(close, P.rsi.period).map((v) => v - F.rsiCenter)),
    macd: rmsNormalize(m.histogram),
    roc: rmsNormalize(ind.roc(close, P.roc.period)),
    stochRsi: bounded(
      sr.k.map((v) => v - F.stochCenter),
      F.stochCenter,
    ),
    willr: bounded(
      ind.willr(high, low, close, P.willr.period).map((v) => v - F.willrCenter),
      -F.willrCenter,
    ),
  };

  // ---- Volume / flow --------------------------------------------------------------------------
  const vw = ind.vwap(high, low, close, volume, keys);
  const volumeF: FeatureSeries = {
    vwap: bounded(
      close.map((c, i) => {
        const sd = vw.stdDev[i]!;
        if (!finite(vw.vwap[i]!) || !finite(sd)) return NaN;
        return sd > 0 ? (c - vw.vwap[i]!) / sd : 0;
      }),
      F.vwapDeviationClip,
    ),
    obv: rmsNormalize(ind.linregSlope(ind.obv(close, volume), P.obvSlope.period)),
    cmf: rmsNormalize(ind.cmf(high, low, close, volume, P.cmf.period)),
    mfi: rmsNormalize(ind.mfi(high, low, close, volume, P.mfi.period).map((v) => v - F.mfiCenter)),
  };

  // ---- Structure ------------------------------------------------------------------------------
  const pv = ind.pivots(high, low, close, keys);
  const structure: FeatureSeries = {
    pivot: rmsNormalize(close.map((c, i) => perAtr(c - pv.p[i]!, i))),
    swings: swingStructure(high, low, P.swings.left, P.swings.right),
  };
  if (OPENING_RANGE_INTERVALS.includes(ctx.interval)) {
    const orBars = Math.ceil((P.openingRange.minutes * 60) / INTERVAL_SECONDS[ctx.interval]);
    const or = ind.openingRange(high, low, keys, orBars);
    structure.openingRange = close.map((c, i) =>
      finite(or.high[i]!) ? (c > or.high[i]! ? 1 : c < or.low[i]! ? -1 : 0) : NaN,
    );
  }

  const features: AssetSeries['features'] = {
    trend,
    momentum,
    volume: volumeF,
    structure,
  };
  const isCrypto = ctx.assetClass === 'crypto';
  let derivativesLatest: AssetSeries['derivativesLatest'] = null;
  if (isCrypto && derivatives) {
    const dv = derivativesFeatures(ts, close, derivatives);
    features.derivatives = dv.features;
    derivativesLatest = dv.latest;
  }
  if (news) {
    // A bar's news value uses the stories known when it closed.
    const barMs = INTERVAL_SECONDS[ctx.interval] * 1000;
    features.news = {
      stories: newsSeries(
        ts.map((t) => t + barMs),
        news,
      ),
    };
  }

  const components: ComponentSeries = {};
  for (const [id, feats] of Object.entries(features) as [ScoreComponentId, FeatureSeries][]) {
    const weights = FEATURE_WEIGHTS[id as keyof typeof FEATURE_WEIGHTS] as Record<string, number>;
    components[id] = componentFrom(feats, weights, n);
  }

  // ---- Composite, TA score, confidence --------------------------------------------------------
  const bb = ind.bollinger(close, P.bollinger.period, P.bollinger.stdDev);
  const regime = rollingPercentileRank(bb.bandwidth, P.bandwidthRank.lookback);
  const weights = COMPONENT_WEIGHTS[ctx.timeframe];
  const applicable: ScoreComponentId[] = ASSET_COMPONENTS.filter(
    (id) => id !== 'derivatives' || isCrypto,
  );
  const composite = nans(n);
  const ta = nans(n);
  const confidence = nans(n);
  const coverage = nans(n);
  for (let i = 0; i < n; i++) {
    const values: Partial<Record<ScoreComponentId, number>> = {};
    for (const [id, series] of Object.entries(components) as [ScoreComponentId, Series][])
      values[id] = series[i]!;
    const all = combine(values, weights, applicable);
    composite[i] = all.signed;
    coverage[i] = all.coverage;
    confidence[i] = finite(all.signed)
      ? Math.max(
          0,
          Math.min(1, all.agreement * all.coverage * regimeFactor(regime[i]!, all.signed)),
        )
      : NaN;
    ta[i] = combine(values, weights, TA_COMPONENTS).signed;
  }

  // ---- Stats (Screener, breadth, group weights) -------------------------------------------------
  const changeBars = ASSET_STATS.changeBars[ctx.timeframe];
  const closed = n - 2; // Last fully closed bar
  let dollarVolume = 0;
  let dvCount = 0;
  for (let i = Math.max(0, n - GROUP_SCORING.liquidityBars); i < n; i++) {
    dollarVolume += close[i]! * volume[i]!;
    dvCount++;
  }
  let relVolume = NaN;
  if (closed >= ASSET_STATS.relVolumeBars) {
    let avg = 0;
    for (let i = closed - ASSET_STATS.relVolumeBars; i < closed; i++) avg += volume[i]!;
    avg /= ASSET_STATS.relVolumeBars;
    relVolume = avg > 0 ? volume[closed]! / avg : NaN;
  }
  const breadthEma = F.breadthEma === F.priceVsEma ? emaRef : ind.ema(close, F.breadthEma);

  return {
    ts,
    close,
    features,
    components,
    composite,
    ta,
    confidence,
    coverage,
    regime,
    aboveVwap: close.map((c, i) => (finite(vw.vwap[i]!) ? (c > vw.vwap[i]! ? 1 : 0) : NaN)),
    aboveEma: close.map((c, i) => (finite(breadthEma[i]!) ? (c > breadthEma[i]! ? 1 : 0) : NaN)),
    change: close.map((c, i) => (i >= changeBars ? c / close[i - changeBars]! - 1 : NaN)),
    derivativesLatest,
    dollarVolume: dvCount ? dollarVolume / dvCount : 0,
    relVolume,
    // Same function as the Risk panel (GARCH forecast; realized volatility as the fallback)
    expectedMove: expectedMove(close, SCORE_HORIZON_BARS[ctx.timeframe], ASSET_STATS.volatilityBars)
      .sigma,
  };
}
