// News and Surge Mode types shared by the worker (which builds them), /api/news and the panels.
// Impact is −100…+100 (sign = bullish/bearish for the story's subject); confidence is 0–1.

import type { AssetClass } from '@tcc/config/assets';
import type { NewsScope } from '@tcc/config/news';

/** A raw entry from a feed, before tagging and scoring. */
export interface RawNewsEntry {
  title: string;
  url: string;
  publishedAt: number | null;
  summary: string | null;
}

/** The LLM's reading of a story (optional; see config/news.ts → LLM). */
export interface LlmView {
  impact: number;
  confidence: number;
  scope: NewsScope;
  assets: string[];
  halfLifeMs: number;
  summary: string;
  model: string;
  at: number;
}

export interface NewsItem {
  id: string; // Hash of the normalized URL
  sourceId: string;
  sourceName: string;
  credibility: number;
  title: string;
  url: string;
  summary: string | null;
  publishedAt: number;
  fetchedAt: number;
  tags: string[]; // Asset symbols the story names
  scope: NewsScope;
  sectors: AssetClass[];
  impact: number; // Rule-based
  confidence: number;
  halfLifeMs: number;
  category: string | null;
  clusterId?: string;
}

/** A story told by one or more items (the same news from several sources). */
export interface NewsCluster {
  id: string;
  /** Most credible first, then oldest. */
  items: NewsItem[];
  firstSeen: number; // Earliest publishedAt
  lastSeen: number;
  tags: string[];
  scope: NewsScope;
  sectors: AssetClass[];
  category: string | null;
  sources: number; // Distinct sources
  /** Effective values: rules blended with the LLM view (when present), plus confirmations. */
  impact: number;
  confidence: number;
  halfLifeMs: number;
  llm: LlmView | null;
}

/** Inputs for one asset's news component: signed contributions with their decay. */
export interface NewsInput {
  /** Bars that closed before this had no news coverage (NaN). */
  since: number;
  events: { ts: number; value: number; halfLifeMs: number }[];
}

// ---------------------------------------------------------------------------------------------
// Surge Mode
// ---------------------------------------------------------------------------------------------
export interface SurgeReading {
  z: number;
  returnPct: number; // Over the move window, %
  volumeRatio: number;
  sigma: number; // Per-minute log-return stdev
  triggered: boolean;
  direction: 1 | -1;
  at: number; // Last candle time
}

export interface AttributionCandidate {
  clusterId: string;
  title: string;
  source: string;
  url: string;
  impact: number;
  confidence: number;
  publishedAt: number;
  score: number; // 0–1
}

export interface EventCard {
  status: 'pending' | 'attributed' | 'unexplained';
  method: 'rules' | 'llm';
  candidates: AttributionCandidate[];
  /** The candidate the card names as the cause (null = unexplained / pending). */
  causeId: string | null;
  explanation: string | null;
  confidence: number;
  at: number;
}

export interface SurgeEvent {
  id: string;
  symbol: string;
  startedAt: number;
  endedAt: number | null;
  direction: 1 | -1;
  z: number;
  peakZ: number;
  returnPct: number;
  volumeRatio: number;
  simulated: boolean;
  status: 'active' | 'ended';
  card: EventCard | null;
}

// ---------------------------------------------------------------------------------------------
// Feed (Redis → /api/news)
// ---------------------------------------------------------------------------------------------
export interface FeedItem {
  id: string;
  source: string;
  title: string;
  url: string;
  publishedAt: number;
}

export interface FeedCluster {
  id: string;
  title: string;
  url: string;
  source: string;
  summary: string | null;
  firstSeen: number;
  lastSeen: number;
  tags: string[];
  scope: NewsScope;
  sectors: AssetClass[];
  category: string | null;
  sources: number;
  credibility: number;
  impact: number;
  confidence: number;
  halfLifeMs: number;
  llm: boolean;
  /** Only planted (Surge Mode simulation) items: shown in the feed, never in scores. */
  simulated: boolean;
  /** How much the story counts in scores (core storyScoreFactor; 0 for planted stories). */
  scoreWeight: number;
  items: FeedItem[];
}

export interface SourceStatus {
  id: string;
  name: string;
  ok: boolean;
  lastFetch: number | null;
  items: number;
  error: string | null;
}

export interface NewsFeed {
  computedAt: number;
  since: number;
  clusters: FeedCluster[];
  surges: SurgeEvent[];
  sources: SourceStatus[];
  surgeMode: { active: boolean; symbols: string[]; until: number | null };
  llm: { enabled: boolean; spentUsd: number; capUsd: number; capped: boolean; scored: number };
}
