'use client';
// The score of a panel's subject on its timeframe: from the worker's snapshot, or (for an asset
// that is in no group, or when the worker isn't running) computed in the browser from its candles.
import { useMemo } from 'react';
import {
  assetScoreSeries,
  summarizeAsset,
  type AssetScore,
  type GroupScore,
  type MarketScore,
  type ScoreSnapshot,
  type Subject,
} from '@tcc/core';
import type { AssetClass } from '@tcc/config/assets';
import {
  ASSET_COMPONENTS,
  SCORE_INTERVAL,
  SCORE_SERVICE,
  type ScoreComponentId,
} from '@tcc/config/scoring';
import type { CandleInterval, TimeframeId } from '@tcc/config/timeframes';
import { TECHNICAL_PANEL } from '@tcc/config/ui_config';
import { useCandleFeed } from '../market/candle-feed';
import { findAsset, findGroup, useSnapshot } from './store';

interface Where {
  timeframe: TimeframeId;
  interval: CandleInterval;
}
export type SubjectScoreResult = Where &
  (
    | { kind: 'asset'; score: AssetScore; source: 'snapshot' | 'browser' }
    | { kind: 'group'; score: GroupScore; source: 'snapshot' }
    | { kind: 'market'; score: MarketScore; source: 'snapshot' }
  );

export interface SubjectScoreState {
  result: SubjectScoreResult | null;
  snapshot: ScoreSnapshot | undefined;
  /** Browser fallback is loading candles. */
  loading: boolean;
}

export function useSubjectScore(
  subject: Subject,
  tf: TimeframeId,
  active: boolean,
): SubjectScoreState {
  const snapshot = useSnapshot(tf);
  const interval = SCORE_INTERVAL[tf];
  const symbol = subject.kind === 'asset' ? subject.symbol : '';
  const fromSnapshot = subject.kind === 'asset' ? findAsset(snapshot, symbol) : undefined;
  const fallback = subject.kind === 'asset' && !fromSnapshot && active;
  const feed = useCandleFeed(symbol, interval, fallback, TECHNICAL_PANEL.recomputeThrottleMs);

  const browser = useMemo(() => {
    if (!fallback || feed?.status !== 'ready') return null;
    const assetClass = feed.history.assetClass as AssetClass;
    const series = assetScoreSeries(feed.bars, { timeframe: tf, interval, assetClass });
    return summarizeAsset(
      series,
      { symbol, name: feed.history.name, assetClass },
      SCORE_SERVICE.sparkPoints,
    );
  }, [fallback, feed, tf, interval, symbol]);

  const where: Where = { timeframe: tf, interval };
  let result: SubjectScoreResult | null = null;
  if (subject.kind === 'asset') {
    if (fromSnapshot) result = { ...where, kind: 'asset', score: fromSnapshot, source: 'snapshot' };
    else if (browser) result = { ...where, kind: 'asset', score: browser, source: 'browser' };
  } else if (subject.kind === 'group') {
    const g = findGroup(snapshot, subject.id);
    if (g) result = { ...where, kind: 'group', score: g, source: 'snapshot' };
  } else if (snapshot) {
    result = { ...where, kind: 'market', score: snapshot.market, source: 'snapshot' };
  }
  return { result, snapshot, loading: fallback && !feed };
}

/** Scored member assets of a group, or for the market those of its composites (crypto, equities). */
export function scoredMembers(r: SubjectScoreResult, snapshot: ScoreSnapshot): AssetScore[] {
  if (r.kind === 'asset') return [];
  const set = new Set(
    r.kind === 'market' ? r.score.composites.flatMap((c) => c.scored) : r.score.scored,
  );
  return snapshot.assets.filter((a) => set.has(a.symbol));
}

/** Components a subject's score can include (others are not applicable to it). */
export function applicableComponents(r: SubjectScoreResult): ScoreComponentId[] {
  if (r.kind === 'asset') {
    return ASSET_COMPONENTS.filter((id) => id !== 'derivatives' || r.score.assetClass === 'crypto');
  }
  const base: ScoreComponentId[] = [...ASSET_COMPONENTS, 'breadth'];
  return r.kind === 'market' ? [...base, 'crossAsset'] : base;
}
