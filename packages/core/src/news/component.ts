// The news component of an asset's score (Plans/4 §3.4): a causal, time-decayed sum of the
// stories that concern the asset, squashed to −1…+1.

import type { AssetClass } from '@tcc/config/assets';
import { NEWS_COMPONENT, NEWS_SEARCH } from '@tcc/config/news';
import type { Series } from '../indicators/util';
import type { FeedCluster, NewsCluster, NewsInput } from './types';

type StoryLike = Pick<
  NewsCluster | FeedCluster,
  'tags' | 'scope' | 'sectors' | 'impact' | 'confidence' | 'halfLifeMs' | 'firstSeen'
>;

const EQUITY_LIKE: readonly AssetClass[] = ['equity', 'etf', 'index'];

/** Sector a class belongs to for matching sector-wide stories. */
function sectorMatches(sectors: readonly AssetClass[], assetClass: AssetClass): boolean {
  if (sectors.includes(assetClass)) return true;
  return EQUITY_LIKE.includes(assetClass) && sectors.some((s) => EQUITY_LIKE.includes(s));
}

/** How much a story concerns an asset: 1 if it names it, less for sector/market-wide stories. */
export function storyWeight(story: StoryLike, symbol: string, assetClass: AssetClass): number {
  if (story.tags.includes(symbol)) return 1;
  if (story.scope === 'market') return NEWS_COMPONENT.marketWeight;
  if (story.scope === 'sector' && sectorMatches(story.sectors, assetClass))
    return NEWS_COMPONENT.sectorWeight;
  return 0;
}

/** A story as the score sees it: the clustered story, its category and (optionally) its items. */
type ScoredStory = StoryLike & {
  category?: string | null;
  items?: readonly { sourceId: string }[];
};

/** How much a kind of story counts in the score (search-only bursts, price-action recaps). */
export function storyScoreFactor(s: ScoredStory): number {
  const searchOnly = !!s.items?.length && s.items.every((i) => i.sourceId === NEWS_SEARCH.id);
  const category = s.category ? (NEWS_COMPONENT.categoryWeights[s.category] ?? 1) : 1;
  return (searchOnly ? NEWS_COMPONENT.searchOnlyWeight : 1) * category;
}

/** The asset's signed story contributions (impact/100 × confidence × weight × kind). */
export function newsInputFor(
  symbol: string,
  assetClass: AssetClass,
  stories: readonly ScoredStory[],
  since: number,
): NewsInput {
  const events: NewsInput['events'] = [];
  for (const s of stories) {
    if (!s.impact) continue;
    const w = storyWeight(s, symbol, assetClass) * storyScoreFactor(s);
    if (!w) continue;
    events.push({
      ts: s.firstSeen,
      value: (s.impact / 100) * s.confidence * w,
      halfLifeMs: s.halfLifeMs,
    });
  }
  events.sort((a, b) => a.ts - b.ts);
  return { since, events };
}

/** Decayed raw sum at time `t` (stories published after `t` are not known yet). */
export function newsRaw(input: NewsInput, t: number): number {
  let raw = 0;
  for (const e of input.events) {
    if (e.ts > t) break;
    const age = t - e.ts;
    if (age > NEWS_COMPONENT.maxHalfLives * e.halfLifeMs) continue;
    raw += e.value * 0.5 ** (age / e.halfLifeMs);
  }
  return raw;
}

/** Component value −1…+1 at each bar close; NaN before the pipeline's coverage start. */
export function newsSeries(barCloses: readonly number[], input: NewsInput): Series {
  return barCloses.map((t) =>
    t < input.since ? NaN : Math.tanh(newsRaw(input, t) / NEWS_COMPONENT.saturation),
  );
}

/** A story's current weight (0–1) after decay, for listing stories by relevance. */
export function decayedWeight(story: StoryLike, now: number): number {
  const age = Math.max(0, now - story.firstSeen);
  return 0.5 ** (age / story.halfLifeMs);
}
