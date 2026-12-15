// Story clustering: items about the same news (similar titles, close in time) are grouped, so a
// story told by five outlets counts once, with a confirmation boost (config/news.ts → CLUSTER).

import { CLUSTER, NEWS } from '@tcc/config/news';
import type { AssetClass } from '@tcc/config/assets';
import { SURGE } from '@tcc/config/reactive';
import { storyScoreFactor } from './component';
import { effectiveImpact } from './impact';
import { jaccard, tokenize } from './text';
import type { FeedCluster, LlmView, NewsCluster, NewsItem } from './types';

interface Entry {
  cluster: NewsCluster;
  tokens: Set<string>;
}

const scopeRank = { asset: 0, sector: 1, market: 2 } as const;

/** The item that represents a cluster: most credible, then the oldest. */
const byRepresentative = (a: NewsItem, b: NewsItem) =>
  b.credibility - a.credibility || a.publishedAt - b.publishedAt;

export class NewsClusterer {
  private readonly entries = new Map<string, Entry>();
  private readonly itemCluster = new Map<string, string>();

  /** Add an item (ignored if its id is already in a cluster). Returns its cluster. */
  add(item: NewsItem): { cluster: NewsCluster; isNew: boolean } | null {
    if (this.itemCluster.has(item.id)) return null;
    const tokens = tokenize(item.title);
    let best: Entry | null = null;
    let bestSim = 0;
    for (const e of this.entries.values()) {
      if (
        Math.abs(item.publishedAt - e.cluster.lastSeen) > CLUSTER.windowMs &&
        Math.abs(item.publishedAt - e.cluster.firstSeen) > CLUSTER.windowMs
      )
        continue;
      const sim = jaccard(tokens, e.tokens);
      const shared = item.tags.some((t) => e.cluster.tags.includes(t));
      const needed = shared ? CLUSTER.jaccardWithEntity : CLUSTER.jaccard;
      if (sim >= needed && sim > bestSim) {
        best = e;
        bestSim = sim;
      }
    }
    if (!best) {
      const cluster: NewsCluster = {
        id: item.id,
        items: [],
        firstSeen: item.publishedAt,
        lastSeen: item.publishedAt,
        tags: [],
        scope: item.scope,
        sectors: [],
        category: item.category,
        sources: 0,
        impact: 0,
        confidence: 0,
        halfLifeMs: item.halfLifeMs,
        llm: null,
      };
      best = { cluster, tokens: new Set(tokens) };
      this.entries.set(cluster.id, best);
      this.attach(best, item);
      return { cluster, isNew: true };
    }
    for (const t of tokens) best.tokens.add(t);
    this.attach(best, item);
    return { cluster: best.cluster, isNew: false };
  }

  private attach(entry: Entry, item: NewsItem): void {
    const c = entry.cluster;
    item.clusterId = c.id;
    c.items.push(item);
    c.items.sort(byRepresentative);
    this.itemCluster.set(item.id, c.id);
    this.recompute(c);
  }

  /** Recompute a cluster's summary fields (after an item or LLM view is added). */
  recompute(c: NewsCluster): void {
    const rep = c.items[0]!;
    c.firstSeen = Math.min(...c.items.map((i) => i.publishedAt));
    c.lastSeen = Math.max(...c.items.map((i) => i.publishedAt));
    c.sources = new Set(c.items.map((i) => i.sourceId)).size;
    const tags = new Set(c.items.flatMap((i) => i.tags));
    const sectors = new Set<AssetClass>(c.items.flatMap((i) => i.sectors));
    let scope = rep.scope;
    for (const i of c.items) if (scopeRank[i.scope] > scopeRank[scope]) scope = i.scope;
    if (c.llm) {
      scope = c.llm.scope;
      for (const a of c.llm.assets) tags.add(a);
    }
    c.tags = [...tags].sort();
    c.sectors = [...sectors];
    c.scope = scope;
    c.category = rep.category ?? c.items.find((i) => i.category)?.category ?? null;
    const eff = effectiveImpact(rep, c.llm, c.sources);
    c.impact = eff.impact;
    c.confidence = eff.confidence;
    c.halfLifeMs = eff.halfLifeMs;
  }

  setLlm(clusterId: string, view: LlmView): void {
    const e = this.entries.get(clusterId);
    if (!e) return;
    e.cluster.llm = view;
    this.recompute(e.cluster);
  }

  get(clusterId: string): NewsCluster | undefined {
    return this.entries.get(clusterId)?.cluster;
  }

  has(itemId: string): boolean {
    return this.itemCluster.has(itemId);
  }

  /** Drop clusters whose newest item is older than `cutoff`. */
  prune(cutoff: number): void {
    for (const [id, e] of this.entries) {
      if (e.cluster.lastSeen >= cutoff) continue;
      for (const i of e.cluster.items) this.itemCluster.delete(i.id);
      this.entries.delete(id);
    }
  }

  /** Newest first. */
  clusters(): NewsCluster[] {
    return [...this.entries.values()]
      .map((e) => e.cluster)
      .sort((a, b) => b.firstSeen - a.firstSeen);
  }
}

/** A cluster as sent to browsers. */
export function toFeedCluster(c: NewsCluster): FeedCluster {
  const rep = c.items[0]!;
  const simulated = c.items.every((i) => i.sourceId === SURGE.simulatedSource.id);
  return {
    id: c.id,
    title: rep.title,
    url: rep.url,
    source: rep.sourceName,
    summary: c.llm?.summary || rep.summary,
    firstSeen: c.firstSeen,
    lastSeen: c.lastSeen,
    tags: c.tags,
    scope: c.scope,
    sectors: c.sectors,
    category: c.category,
    sources: c.sources,
    credibility: rep.credibility,
    impact: c.impact,
    confidence: Math.round(c.confidence * 100) / 100,
    halfLifeMs: c.halfLifeMs,
    llm: !!c.llm,
    simulated,
    scoreWeight: simulated ? 0 : Math.round(storyScoreFactor(c) * 100) / 100,
    items: c.items.slice(0, NEWS.feedItemsPerCluster).map((i) => ({
      id: i.id,
      source: i.sourceName,
      title: i.title,
      url: i.url,
      publishedAt: i.publishedAt,
    })),
  };
}
