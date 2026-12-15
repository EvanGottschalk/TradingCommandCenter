// Rule-based surge attribution (config/reactive.ts → ATTRIBUTION): which recent story best
// explains a bellwether's move.

import type { AssetClass } from '@tcc/config/assets';
import { ATTRIBUTION } from '@tcc/config/reactive';
import { storyWeight } from './component';
import type { AttributionCandidate, EventCard, NewsCluster } from './types';

export interface SurgeContext {
  symbol: string;
  assetClass: AssetClass;
  startedAt: number;
  direction: 1 | -1;
}

/** Recency of a story relative to the surge start (1 = right at it). */
function recency(publishedAt: number, startedAt: number): number {
  const dt = startedAt - publishedAt;
  if (dt <= 0) {
    // Reported after the start: full weight within the grace period, then decays.
    const late = -dt - ATTRIBUTION.postStartGraceMs;
    return late <= 0 ? 1 : 0.5 ** (late / ATTRIBUTION.recencyHalfLifeMs);
  }
  return 0.5 ** (dt / ATTRIBUTION.recencyHalfLifeMs);
}

export function attributionScore(c: NewsCluster, s: SurgeContext): number {
  const tag =
    storyWeight(c, s.symbol, s.assetClass) &&
    (c.tags.includes(s.symbol)
      ? 1
      : c.scope === 'market'
        ? ATTRIBUTION.marketMatch
        : ATTRIBUTION.sectorMatch);
  if (!tag) return 0;
  const sign = Math.sign(c.impact);
  const agreement =
    sign === 0 ? ATTRIBUTION.neutralSign : sign === s.direction ? 1 : ATTRIBUTION.oppositeSign;
  const magnitude = Math.max(Math.abs(c.impact) / 100, sign === 0 ? 0.1 : 0);
  const kind = c.category === ATTRIBUTION.priceActionCategory ? ATTRIBUTION.priceActionFactor : 1;
  return Math.min(
    1,
    magnitude * c.confidence * tag * recency(c.firstSeen, s.startedAt) * agreement * kind,
  );
}

/** Candidate clusters in the attribution window, best first. */
export function rankCandidates(
  clusters: readonly NewsCluster[],
  s: SurgeContext,
  now: number,
  limit: number,
): AttributionCandidate[] {
  const from = s.startedAt - ATTRIBUTION.lookbackMs;
  return clusters
    .filter((c) => c.firstSeen >= from && c.firstSeen <= now)
    .map((c) => ({ c, score: attributionScore(c, s) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ c, score }) => ({
      clusterId: c.id,
      title: c.items[0]!.title,
      source: c.items[0]!.sourceName,
      url: c.items[0]!.url,
      impact: c.impact,
      confidence: c.confidence,
      publishedAt: c.firstSeen,
      score: Math.round(score * 1000) / 1000,
    }));
}

/** An Event Card from the rule ranking. */
export function ruleEventCard(
  clusters: readonly NewsCluster[],
  s: SurgeContext,
  now: number,
): EventCard {
  const candidates = rankCandidates(clusters, s, now, ATTRIBUTION.candidates);
  const best = candidates[0];
  const attributed = !!best && best.score >= ATTRIBUTION.minScore;
  return {
    status: attributed ? 'attributed' : 'unexplained',
    method: 'rules',
    candidates,
    causeId: attributed ? best.clusterId : null,
    explanation: null,
    confidence: attributed ? Math.min(1, best.score / (ATTRIBUTION.minScore * 4)) : 0,
    at: now,
  };
}
