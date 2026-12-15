// Group, market-composite and market scores from member asset series, plus the JSON summaries
// sent to browsers. Members are aligned on a common timeline (the last `points` bar times); a
// member without a bar at a time uses its latest earlier value (e.g. equities overnight).

import {
  ASSET_COMPONENTS,
  COMPONENT_WEIGHTS,
  CONFIDENCE,
  CROSS_ASSET,
  FEATURE_WEIGHTS,
  GROUP_SCORING,
  MARKET_COMPOSITES,
  SCORE_COMPONENTS,
  TA_COMPONENTS,
  type MarketCompositeId,
  type ScoreComponentId,
} from '@tcc/config/scoring';
import { INTERVAL_SECONDS, type CandleInterval, type TimeframeId } from '@tcc/config/timeframes';
import { nans, type Series } from '../indicators/util';
import { scoreBand, signedToScore } from '../score';
import { combine, indexAtOrBefore, rmsNormalize, round1, toScore, weightedSeries } from './combine';
import type { AssetScore, AssetSeries, BreadthStats, ComponentSeries, SubjectScore } from './types';

const finite = Number.isFinite;

/** Everything aggregated for a group / composite / the market, on its timeline. */
export interface AggregateSeries {
  ts: number[];
  components: ComponentSeries;
  composite: Series;
  ta: Series;
  confidence: Series;
  coverage: Series;
  breadth: BreadthStats;
  /** Member composites at the last time (for dispersion and tables). */
  members: string[];
  scored: string[];
}

export interface MemberSeries {
  symbol: string;
  series: AssetSeries;
}

/** Last `points` bar open times ending at the latest member bar. */
export function timeline(
  members: readonly MemberSeries[],
  interval: CandleInterval,
  points: number,
): number[] {
  let latest = -Infinity;
  for (const m of members) latest = Math.max(latest, m.series.ts[m.series.ts.length - 1] ?? -1);
  if (!finite(latest)) return [];
  const step = INTERVAL_SECONDS[interval] * 1000;
  return Array.from({ length: points }, (_, k) => latest - (points - 1 - k) * step);
}

/** A member's value of `series` at each timeline time (latest earlier bar). */
function align(member: AssetSeries, series: readonly number[], times: readonly number[]): Series {
  return times.map((t) => {
    const i = indexAtOrBefore(member.ts, t);
    return i >= 0 ? series[i]! : NaN;
  });
}

const liquidityWeight = (s: AssetSeries) =>
  s.dollarVolume > 0 ? s.dollarVolume ** GROUP_SCORING.liquidityWeightPower : 0;

function std(values: readonly number[]): number {
  if (values.length < 2) return NaN;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((a, v) => a + (v - mean) ** 2, 0) / values.length);
}

const pct = (v: number) => (finite(v) ? round1(v * 100) : null);

function finalize(
  times: number[],
  components: ComponentSeries,
  timeframe: TimeframeId,
  applicable: readonly ScoreComponentId[],
  memberAgreement: Series,
  memberCoverage: Series,
) {
  const n = times.length;
  const weights = COMPONENT_WEIGHTS[timeframe];
  const composite = nans(n);
  const ta = nans(n);
  const confidence = nans(n);
  const coverage = nans(n);
  for (let i = 0; i < n; i++) {
    const values: Partial<Record<ScoreComponentId, number>> = {};
    for (const [id, s] of Object.entries(components) as [ScoreComponentId, Series][])
      values[id] = s[i]!;
    const all = combine(values, weights, applicable);
    composite[i] = all.signed;
    coverage[i] = all.coverage;
    const agree = finite(memberAgreement[i]!)
      ? (all.agreement + memberAgreement[i]!) / 2
      : all.agreement;
    const memberCov = finite(memberCoverage[i]!) ? memberCoverage[i]! : 1;
    confidence[i] = finite(all.signed)
      ? Math.max(0, Math.min(1, agree * all.coverage * memberCov))
      : NaN;
    ta[i] = combine(values, weights, TA_COMPONENTS).signed;
  }
  return { composite, ta, confidence, coverage };
}

/** Group (or market composite) series from its members' series. */
export function aggregateMembers(
  members: readonly MemberSeries[],
  allMembers: readonly string[],
  timeframe: TimeframeId,
  interval: CandleInterval,
  points: number,
): AggregateSeries {
  const times = timeline(members, interval, points);
  const n = times.length;
  const weights = members.map((m) => liquidityWeight(m.series));
  const aligned = members.map((m) => ({
    composite: align(m.series, m.series.composite, times),
    aboveVwap: align(m.series, m.series.aboveVwap, times),
    aboveEma: align(m.series, m.series.aboveEma, times),
    change: align(m.series, m.series.change, times),
  }));

  // Member-weighted components.
  const components: ComponentSeries = {};
  for (const id of ASSET_COMPONENTS) {
    const parts = members.flatMap((m, k) => {
      const s = m.series.components[id];
      return s ? [{ series: align(m.series, s, times), weight: weights[k]! }] : [];
    });
    if (parts.length) components[id] = weightedSeries(parts, n);
  }

  // Breadth.
  const aboveVwapPct = nans(n);
  const aboveEmaPct = nans(n);
  const adLine = nans(n);
  const memberAgreement = nans(n);
  const memberCoverage = nans(n);
  for (let i = 0; i < n; i++) {
    let vw = 0;
    let vwN = 0;
    let em = 0;
    let emN = 0;
    let adv = 0;
    let dec = 0;
    let chN = 0;
    let sum = 0;
    let absSum = 0;
    let scored = 0;
    aligned.forEach((a, k) => {
      if (finite(a.aboveVwap[i]!)) {
        vw += a.aboveVwap[i]!;
        vwN++;
      }
      if (finite(a.aboveEma[i]!)) {
        em += a.aboveEma[i]!;
        emN++;
      }
      if (finite(a.change[i]!)) {
        chN++;
        if (a.change[i]! > 0) adv++;
        else if (a.change[i]! < 0) dec++;
      }
      const c = a.composite[i]!;
      if (finite(c)) {
        scored++;
        sum += weights[k]! * c;
        absSum += weights[k]! * Math.abs(c);
      }
    });
    const min = CONFIDENCE.minMembersForGroup;
    if (vwN >= min) aboveVwapPct[i] = vw / vwN;
    if (emN >= min) aboveEmaPct[i] = em / emN;
    if (chN >= min) adLine[i] = (adv - dec) / chN;
    if (absSum > 0) memberAgreement[i] = Math.abs(sum) / absSum;
    memberCoverage[i] = allMembers.length ? scored / allMembers.length : 0;
  }
  const bw = FEATURE_WEIGHTS.breadth;
  components.breadth = weightedSeries(
    [
      { series: aboveVwapPct.map((p) => 2 * p - 1), weight: bw.aboveVwap },
      { series: aboveEmaPct.map((p) => 2 * p - 1), weight: bw.aboveEma },
      { series: adLine, weight: bw.advanceDecline },
    ],
    n,
  );

  const applicable: ScoreComponentId[] = [
    ...ASSET_COMPONENTS.filter((id) => id !== 'derivatives' || components.derivatives),
    'breadth',
  ];
  const fin = finalize(times, components, timeframe, applicable, memberAgreement, memberCoverage);

  // Latest breadth details.
  const last = n - 1;
  let advancers = 0;
  let decliners = 0;
  let unchanged = 0;
  const latestScores: number[] = [];
  const scored: string[] = [];
  aligned.forEach((a, k) => {
    const ch = a.change[last];
    if (ch !== undefined && finite(ch)) {
      if (ch > 0) advancers++;
      else if (ch < 0) decliners++;
      else unchanged++;
    }
    const c = a.composite[last];
    if (c !== undefined && finite(c)) {
      latestScores.push(signedToScore(c));
      scored.push(members[k]!.symbol);
    }
  });
  const breadth: BreadthStats = {
    members: members.length,
    aboveVwapPct: pct(aboveVwapPct[last] ?? NaN),
    aboveEmaPct: pct(aboveEmaPct[last] ?? NaN),
    advancers,
    decliners,
    unchanged,
    dispersion: finite(std(latestScores)) ? round1(std(latestScores)) : null,
    history: times.map((t, i) => ({
      ts: t,
      aboveVwapPct: pct(aboveVwapPct[i]!),
      aboveEmaPct: pct(aboveEmaPct[i]!),
    })),
  };

  return { ts: times, components, ...fin, breadth, members: [...allMembers], scored };
}

export interface CrossAssetInput {
  dollar?: AssetSeries;
  bonds?: AssetSeries;
  volatilityFront?: AssetSeries;
  volatilityBack?: AssetSeries;
}

/** Cross-asset component on the market timeline (needs the ETF series; missing → NaN). */
export function crossAssetSeries(input: CrossAssetInput, times: readonly number[]): Series {
  const k = CROSS_ASSET.changeBars;
  const ret = (s: AssetSeries) =>
    s.close.map((c, i) => (i >= k ? Math.log(c / s.close[i - k]!) : NaN));
  const parts: { series: Series; weight: number }[] = [];
  const w = FEATURE_WEIGHTS.crossAsset;
  if (input.dollar) {
    const r = rmsNormalize(ret(input.dollar)).map((v) => v * CROSS_ASSET.dollar.sign);
    parts.push({ series: align(input.dollar, r, times), weight: w.dollar });
  }
  if (input.bonds) {
    const r = rmsNormalize(ret(input.bonds)).map((v) => v * CROSS_ASSET.bonds.sign);
    parts.push({ series: align(input.bonds, r, times), weight: w.bonds });
  }
  if (input.volatilityFront && input.volatilityBack) {
    const front = input.volatilityFront;
    const back = align(input.volatilityBack, ret(input.volatilityBack), front.ts);
    const spread = ret(front).map((v, i) => v - back[i]!);
    const r = rmsNormalize(spread).map((v) => v * CROSS_ASSET.volatility.sign);
    parts.push({ series: align(front, r, times), weight: w.volatility });
  }
  return weightedSeries(parts, times.length);
}

/** Market series: composites blended by their weights, plus cross-asset. */
export function aggregateMarket(
  composites: readonly { id: MarketCompositeId; series: AggregateSeries }[],
  crossAsset: CrossAssetInput,
  timeframe: TimeframeId,
  interval: CandleInterval,
  points: number,
): AggregateSeries {
  const usable = composites.filter((c) => c.series.ts.length);
  let latest = -Infinity;
  for (const c of usable) latest = Math.max(latest, c.series.ts[c.series.ts.length - 1]!);
  const step = INTERVAL_SECONDS[interval] * 1000;
  const times = finite(latest)
    ? Array.from({ length: points }, (_, k) => latest - (points - 1 - k) * step)
    : [];
  const n = times.length;
  const weightOf = (id: MarketCompositeId) =>
    MARKET_COMPOSITES.find((c) => c.id === id)?.weight ?? 0;
  const alignAgg = (agg: AggregateSeries, s: Series) =>
    times.map((t) => {
      const i = indexAtOrBefore(agg.ts, t);
      return i >= 0 ? s[i]! : NaN;
    });

  const components: ComponentSeries = {};
  for (const id of SCORE_COMPONENTS) {
    const parts = usable.flatMap((c) => {
      const s = c.series.components[id];
      return s ? [{ series: alignAgg(c.series, s), weight: weightOf(c.id) }] : [];
    });
    if (parts.length) components[id] = weightedSeries(parts, n);
  }
  const cross = crossAssetSeries(crossAsset, times);
  if (cross.some(finite)) components.crossAsset = cross;

  const agreement = weightedSeries(
    usable.map((c) => ({
      series: alignAgg(
        c.series,
        c.series.composite.map((v) => Math.sign(v)),
      ),
      weight: weightOf(c.id),
    })),
    n,
  ).map((v) => (finite(v) ? Math.abs(v) : NaN));
  const coverage = times.map(() => {
    const total = MARKET_COMPOSITES.reduce((a, c) => a + c.weight, 0);
    const have = usable.reduce((a, c) => a + weightOf(c.id), 0);
    return total ? have / total : 0;
  });
  const applicable: ScoreComponentId[] = [
    ...ASSET_COMPONENTS.filter((id) => id !== 'derivatives' || components.derivatives),
    'breadth',
    'crossAsset',
  ];
  const fin = finalize(times, components, timeframe, applicable, agreement, coverage);

  // Market breadth = composites' breadth, member-weighted.
  const total = usable.reduce((a, c) => a + c.series.breadth.members, 0);
  const blendPct = (get: (b: BreadthStats) => number | null) => {
    let sum = 0;
    let w = 0;
    for (const c of usable) {
      const v = get(c.series.breadth);
      if (v === null) continue;
      sum += v * c.series.breadth.members;
      w += c.series.breadth.members;
    }
    return w ? round1(sum / w) : null;
  };
  const breadth: BreadthStats = {
    members: total,
    aboveVwapPct: blendPct((b) => b.aboveVwapPct),
    aboveEmaPct: blendPct((b) => b.aboveEmaPct),
    advancers: usable.reduce((a, c) => a + c.series.breadth.advancers, 0),
    decliners: usable.reduce((a, c) => a + c.series.breadth.decliners, 0),
    unchanged: usable.reduce((a, c) => a + c.series.breadth.unchanged, 0),
    dispersion: blendPct((b) => b.dispersion),
    history: times.map((t) => {
      const at = (get: (h: BreadthStats['history'][number]) => number | null) => {
        let sum = 0;
        let w = 0;
        for (const c of usable) {
          const i = indexAtOrBefore(c.series.ts, t);
          const h = i >= 0 ? c.series.breadth.history[i] : undefined;
          const v = h ? get(h) : null;
          if (v === null) continue;
          sum += v * c.series.breadth.members;
          w += c.series.breadth.members;
        }
        return w ? round1(sum / w) : null;
      };
      return {
        ts: t,
        aboveVwapPct: at((h) => h.aboveVwapPct),
        aboveEmaPct: at((h) => h.aboveEmaPct),
      };
    }),
  };

  return {
    ts: times,
    components,
    ...fin,
    breadth,
    members: usable.flatMap((c) => c.series.members),
    scored: usable.flatMap((c) => c.series.scored),
  };
}

// ---------------------------------------------------------------------------------------------
// JSON summaries
// ---------------------------------------------------------------------------------------------

function summarizeSeries(
  s: {
    ts: readonly number[];
    composite: Series;
    confidence: Series;
    coverage: Series;
    components: ComponentSeries;
  },
  sparkPoints: number,
): SubjectScore {
  const i = s.ts.length - 1;
  const score = toScore(s.composite[i] ?? NaN);
  const components: SubjectScore['components'] = {};
  for (const [id, series] of Object.entries(s.components) as [ScoreComponentId, Series][])
    components[id] = toScore(series[i] ?? NaN);
  return {
    score,
    band: score === null ? null : (scoreBand(score).id as SubjectScore['band']),
    confidence: round2(s.confidence[i] ?? 0) || 0,
    coverage: round2(s.coverage[i] ?? 0) || 0,
    components,
    spark: s.composite.slice(-sparkPoints).map(toScore),
    ts: s.ts[i] ?? 0,
  };
}

const round2 = (v: number) => (finite(v) ? Math.round(v * 100) / 100 : 0);

export function summarizeAsset(
  series: AssetSeries,
  meta: Pick<AssetScore, 'symbol' | 'name' | 'assetClass'>,
  sparkPoints: number,
): AssetScore {
  const i = series.ts.length - 1;
  const deriv = series.derivativesLatest;
  return {
    ...summarizeSeries(series, sparkPoints),
    ...meta,
    taScore: toScore(series.ta[i] ?? NaN),
    price: series.close[i] ?? NaN,
    changePct: pct(series.change[i] ?? NaN),
    relVolume: finite(series.relVolume) ? round2(series.relVolume) : null,
    expectedMovePct: finite(series.expectedMove) ? round2(series.expectedMove * 100) : null,
    regime: pct(series.regime[i] ?? NaN),
    derivatives: deriv
      ? {
          funding: finite(deriv.funding) ? deriv.funding : null,
          oiChangePct: pct(deriv.oiChange),
        }
      : null,
  };
}

export function summarizeAggregate(agg: AggregateSeries, sparkPoints: number) {
  const i = agg.ts.length - 1;
  return {
    ...summarizeSeries(agg, sparkPoints),
    taScore: toScore(agg.ta[i] ?? NaN),
    members: agg.members,
    scored: agg.scored,
    breadth: { ...agg.breadth, history: agg.breadth.history.slice(-sparkPoints) },
  };
}
