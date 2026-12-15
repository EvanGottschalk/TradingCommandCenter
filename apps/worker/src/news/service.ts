// News service (Plans/4 §3): polls the keyless feeds, tags and scores items, clusters stories,
// optionally refines them with the LLM, and publishes the feed to Redis for /api/news. The score
// service reads story contributions per asset from it (NewsProvider), and the surge service
// switches it into Surge Mode (faster polling plus a targeted search).
import { Redis } from 'ioredis';
import {
  classifyScope,
  cleanTitle,
  createEntityTagger,
  newsInputFor,
  newsItemId,
  NewsClusterer,
  ruleImpact,
  toFeedCluster,
  type NewsCluster,
  type NewsFeed,
  type NewsInput,
  type NewsItem,
  type RawNewsEntry,
  type SourceStatus,
  type SurgeEvent,
} from '@tcc/core';
import { DEFAULT_GROUPS, type AssetClass } from '@tcc/config/assets';
import {
  ENTITY_ALIASES,
  LLM,
  NEWS,
  NEWS_SEARCH,
  NEWS_SOURCES,
  type NewsSource,
} from '@tcc/config/news';
import { SURGE } from '@tcc/config/reactive';
import {
  fetchFeed,
  loadNewsItems,
  saveClusterLlm,
  saveNewsItems,
  type Db,
  type NewsProvider,
} from '@tcc/data';
import { LlmScorer } from './llm';

const TICK_MS = 2_000;

interface SourceState {
  source: NewsSource;
  nextAt: number;
  failures: number;
  inFlight: boolean;
  status: SourceStatus;
}

interface SearchState {
  symbol: string;
  query: string;
  sectors: AssetClass[];
  until: number;
  nextAt: number;
  inFlight: boolean;
}

/** Symbols the tagger recognizes, and the class each belongs to. */
function buildRegistry(): { symbols: string[]; classOf: (s: string) => AssetClass } {
  const cls = new Map<string, AssetClass>();
  for (const g of DEFAULT_GROUPS)
    for (const m of g.members) if (!cls.has(m)) cls.set(m, g.memberClass);
  for (const s of Object.keys(ENTITY_ALIASES)) if (!cls.has(s)) cls.set(s, 'equity');
  return { symbols: [...cls.keys()].sort(), classOf: (s) => cls.get(s) ?? 'equity' };
}

export interface NewsServiceOptions {
  redisUrl: string;
  db: Db | null;
  anthropicApiKey?: string;
}

export class NewsService implements NewsProvider {
  private readonly redis: Redis;
  private readonly clusterer = new NewsClusterer();
  private readonly registry = buildRegistry();
  private readonly tagger = createEntityTagger(this.registry.symbols);
  private readonly sources: SourceState[];
  private readonly searches = new Map<string, SearchState>();
  private readonly seenTitles = new Set<string>();
  private readonly llmTried = new Set<string>();
  private readonly llm: LlmScorer | null;
  private surgeSource: () => SurgeEvent[] = () => [];
  private timers: ReturnType<typeof setInterval>[] = [];
  private dirty = false;
  private llmRunning = false;
  private llmSpent = 0;
  private stopped = false;

  constructor(private readonly opts: NewsServiceOptions) {
    this.redis = new Redis(opts.redisUrl, { maxRetriesPerRequest: 2 });
    this.redis.on('error', (err) => console.warn('[news] redis error:', err.message));
    const now = Date.now();
    this.sources = NEWS_SOURCES.map((source, k) => ({
      source,
      nextAt: now + k * NEWS.startupStaggerMs,
      failures: 0,
      inFlight: false,
      status: {
        id: source.id,
        name: source.name,
        ok: false,
        lastFetch: null,
        items: 0,
        error: null,
      },
    }));
    this.llm = opts.anthropicApiKey
      ? new LlmScorer(opts.anthropicApiKey, this.redis, () => this.registry.symbols)
      : null;
  }

  async start(): Promise<void> {
    await this.restore();
    this.timers.push(setInterval(() => this.tick(), TICK_MS));
    this.timers.push(setInterval(() => void this.publish(), NEWS.publishMs));
    if (this.llm) this.timers.push(setInterval(() => void this.runLlm(), LLM.intervalMs));
    console.log(
      `[news] news service started (${this.sources.length} sources, LLM ${this.llm ? 'on' : 'off'})`,
    );
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.timers.forEach(clearInterval);
    await this.redis.quit().catch(() => {});
  }

  /** The surge service hands its events to the feed through this. */
  setSurgeSource(fn: () => SurgeEvent[]): void {
    this.surgeSource = fn;
  }

  classOf(symbol: string): AssetClass {
    return this.registry.classOf(symbol);
  }

  clusters(): NewsCluster[] {
    return this.clusterer.clusters();
  }

  get llmScorer(): LlmScorer | null {
    return this.llm;
  }

  /** Start of honest coverage: bars that closed earlier get no news value. */
  since(): number {
    let oldestPublished = Infinity;
    let oldestFetched = Infinity;
    for (const c of this.clusterer.clusters()) {
      for (const i of c.items) {
        oldestPublished = Math.min(oldestPublished, i.publishedAt);
        oldestFetched = Math.min(oldestFetched, i.fetchedAt);
      }
    }
    if (!Number.isFinite(oldestFetched)) return Infinity;
    return Math.max(oldestPublished, oldestFetched - NEWS.maxBackfillMs);
  }

  /** NewsProvider (score engine). */
  inputFor(symbol: string, assetClass: AssetClass): NewsInput | null {
    const since = this.since();
    if (!Number.isFinite(since)) return null;
    // Planted (simulated) stories never count in scores.
    const real = this.clusterer
      .clusters()
      .filter((c) => c.items.some((i) => i.sourceId !== SURGE.simulatedSource.id));
    return newsInputFor(symbol, assetClass, real, since);
  }

  /** Dev only: plant a labelled "Simulation" story (not saved, not scored) about `symbol`. */
  plantStory(title: string, symbol: string, publishedAt: number): string {
    const src = SURGE.simulatedSource;
    const tags = [...new Set([...this.tagger.tag(title), symbol])].sort();
    const source: NewsSource = {
      id: src.id,
      name: src.name,
      url: '',
      kind: 'search',
      credibility: src.credibility,
      pollMs: 0,
      sectors: [this.classOf(symbol) === 'crypto' ? 'crypto' : 'equity'],
    };
    const { scope, sectors } = classifyScope(title, tags, source, this.registry.classOf);
    const rule = ruleImpact(title, src.credibility, scope);
    const item: NewsItem = {
      id: newsItemId(`${src.id}:${publishedAt}:${title}`),
      sourceId: src.id,
      sourceName: src.name,
      credibility: src.credibility,
      title,
      url: SURGE.simulatedStoryUrl,
      summary: null,
      publishedAt,
      fetchedAt: Date.now(),
      tags,
      scope,
      sectors,
      impact: rule.impact,
      confidence: rule.confidence,
      halfLifeMs: rule.halfLifeMs,
      category: rule.category,
    };
    const added = this.clusterer.add(item);
    this.dirty = true;
    return added?.cluster.id ?? item.id;
  }

  /** Surge Mode for a symbol: faster source polling and a targeted search until `until`. */
  enterSurge(symbol: string, query: string, until: number): void {
    const existing = this.searches.get(symbol);
    this.searches.set(symbol, {
      symbol,
      query,
      sectors: [this.classOf(symbol) === 'crypto' ? 'crypto' : 'equity'],
      until: Math.max(until, existing?.until ?? 0),
      nextAt: Date.now(),
      inFlight: existing?.inFlight ?? false,
    });
    // Pull every source forward so the cause is found quickly.
    const now = Date.now();
    for (const s of this.sources) s.nextAt = Math.min(s.nextAt, now);
    console.log(`[news] Surge Mode on for ${symbol} until ${new Date(until).toISOString()}`);
  }

  private surgeActive(now: number): boolean {
    for (const s of this.searches.values()) if (s.until > now) return true;
    return false;
  }

  /** Publish soon (after new items or a surge update). */
  markDirty(): void {
    this.dirty = true;
  }

  private tick(): void {
    if (this.stopped) return;
    const now = Date.now();
    const surge = this.surgeActive(now);
    for (const s of this.sources) {
      if (s.inFlight || now < s.nextAt) continue;
      s.inFlight = true;
      void this.poll(s, surge).finally(() => {
        s.inFlight = false;
      });
    }
    for (const [symbol, q] of this.searches) {
      if (q.until <= now) {
        this.searches.delete(symbol);
        continue;
      }
      if (q.inFlight || now < q.nextAt) continue;
      q.inFlight = true;
      q.nextAt = now + NEWS_SEARCH.pollMs;
      void this.search(q).finally(() => {
        q.inFlight = false;
      });
    }
    if (this.dirty) void this.publish();
  }

  private async poll(s: SourceState, surge: boolean): Promise<void> {
    const started = Date.now();
    try {
      const entries = await fetchFeed(s.source.url);
      const added = await this.ingest(entries, s.source);
      s.failures = 0;
      s.status = { ...s.status, ok: true, lastFetch: started, error: null, items: entries.length };
      if (added) console.log(`[news] ${s.source.id}: +${added}`);
    } catch (err) {
      s.failures++;
      s.status = {
        ...s.status,
        ok: false,
        lastFetch: started,
        error: err instanceof Error ? err.message : String(err),
      };
    }
    const interval = surge
      ? Math.max(SURGE.minSurgePollMs, s.source.pollMs * SURGE.surgeIntervalFactor)
      : s.source.pollMs;
    const backoff = s.failures
      ? Math.min(NEWS.failureBackoffMaxMs, NEWS.failureBackoffMs * 2 ** (s.failures - 1))
      : 0;
    s.nextAt = Date.now() + Math.max(interval, backoff);
  }

  private async search(q: SearchState): Promise<void> {
    try {
      const entries = await fetchFeed(NEWS_SEARCH.url(q.query + NEWS_SEARCH.recencySuffix));
      const source: NewsSource = {
        id: NEWS_SEARCH.id,
        name: NEWS_SEARCH.name,
        url: '',
        kind: 'search',
        credibility: NEWS_SEARCH.credibility,
        pollMs: NEWS_SEARCH.pollMs,
        sectors: q.sectors,
      };
      const added = await this.ingest(entries, source);
      if (added) console.log(`[news] search "${q.query}": +${added}`);
    } catch (err) {
      console.warn(`[news] search "${q.query}" failed:`, err instanceof Error ? err.message : err);
    }
  }

  /** Tag, score and cluster new entries; returns how many were new. */
  private async ingest(entries: readonly RawNewsEntry[], source: NewsSource): Promise<number> {
    const now = Date.now();
    const fresh: NewsItem[] = [];
    for (const e of entries) {
      const title = cleanTitle(e.title, NEWS.titleMaxLength);
      const id = newsItemId(e.url);
      const titleKey = `${source.id}|${title.toLowerCase()}`;
      if (this.clusterer.has(id) || this.seenTitles.has(titleKey)) continue;
      let publishedAt = e.publishedAt ?? now;
      if (publishedAt > now + NEWS.maxFutureSkewMs) publishedAt = now;
      publishedAt = Math.min(publishedAt, now);
      if (now - publishedAt > NEWS.retentionMs) continue;
      const tags = this.tagger.tag(title);
      const { scope, sectors } = classifyScope(title, tags, source, this.registry.classOf);
      const rule = ruleImpact(title, source.credibility, scope);
      const item: NewsItem = {
        id,
        sourceId: source.id,
        sourceName: source.name,
        credibility: source.credibility,
        title,
        url: e.url,
        summary: e.summary ? e.summary.slice(0, NEWS.summaryMaxLength) : null,
        publishedAt,
        fetchedAt: now,
        tags,
        scope,
        sectors,
        impact: rule.impact,
        confidence: rule.confidence,
        halfLifeMs: rule.halfLifeMs,
        category: rule.category,
      };
      if (this.clusterer.add(item)) {
        this.seenTitles.add(titleKey);
        fresh.push(item);
      }
    }
    if (fresh.length) {
      this.dirty = true;
      if (this.opts.db) {
        await saveNewsItems(this.opts.db, fresh).catch((err: unknown) =>
          console.warn('[news] could not save items', err),
        );
      }
    }
    return fresh.length;
  }

  /** Reload recent items (and their LLM views) from the database. */
  private async restore(): Promise<void> {
    if (!this.opts.db) return;
    try {
      const { items, llm } = await loadNewsItems(this.opts.db, Date.now() - NEWS.retentionMs);
      for (const item of items) {
        if (!this.clusterer.add(item)) continue;
        this.seenTitles.add(`${item.sourceId}|${item.title.toLowerCase()}`);
      }
      for (const [clusterId, view] of llm) {
        if (!this.clusterer.get(clusterId)) continue;
        this.clusterer.setLlm(clusterId, view);
        this.llmTried.add(clusterId);
      }
      console.log(`[news] restored ${items.length} items (${llm.size} LLM-scored stories)`);
      this.dirty = true;
    } catch (err) {
      console.warn('[news] could not restore items', err);
    }
  }

  private async runLlm(): Promise<void> {
    if (!this.llm || this.llmRunning || this.stopped) return;
    this.llmRunning = true;
    try {
      const now = Date.now();
      const pending = this.clusterer
        .clusters()
        .filter((c) => !c.llm && !this.llmTried.has(c.id) && now - c.firstSeen <= LLM.maxAgeMs)
        .slice(0, LLM.batchSize);
      if (!pending.length) return;
      pending.forEach((c) => this.llmTried.add(c.id));
      const views = await this.llm.scoreClusters(pending);
      for (const [id, view] of views) {
        this.clusterer.setLlm(id, view);
        if (this.opts.db)
          await saveClusterLlm(this.opts.db, id, view).catch((err: unknown) =>
            console.warn('[news] could not save LLM view', err),
          );
      }
      if (views.size) {
        this.dirty = true;
        console.log(`[news] LLM scored ${views.size} stories`);
      }
    } catch (err) {
      console.warn(
        '[news] LLM scoring failed; rule scores stay',
        err instanceof Error ? err.message : err,
      );
    } finally {
      this.llmRunning = false;
    }
  }

  private async publish(): Promise<void> {
    if (this.stopped) return;
    this.dirty = false;
    const now = Date.now();
    this.clusterer.prune(now - NEWS.retentionMs);
    if (this.llm) this.llmSpent = await this.llm.spentToday();
    const surges = this.surgeSource().slice(0, NEWS.feedSurges);
    const searching = [...this.searches.values()].filter((s) => s.until > now);
    const feed: NewsFeed = {
      computedAt: now,
      since: Number.isFinite(this.since()) ? this.since() : now,
      clusters: this.clusterer.clusters().slice(0, NEWS.feedClusters).map(toFeedCluster),
      surges,
      sources: this.sources.map((s) => s.status),
      surgeMode: {
        active: searching.length > 0,
        symbols: searching.map((s) => s.symbol),
        until: searching.length ? Math.max(...searching.map((s) => s.until)) : null,
      },
      llm: {
        enabled: !!this.llm,
        spentUsd: Math.round(this.llmSpent * 10000) / 10000,
        capUsd: LLM.dailyCapUsd,
        capped: !!this.llm && this.llmSpent + LLM.estimateUsd.fast > LLM.dailyCapUsd,
        scored: this.llm?.scored ?? 0,
      },
    };
    try {
      await this.redis.set(NEWS.redisFeedKey, JSON.stringify(feed), 'EX', NEWS.feedTtlSec);
      await this.redis.publish(NEWS.redisChannel, String(now));
    } catch (err) {
      console.warn('[news] could not publish feed', err instanceof Error ? err.message : err);
    }
  }
}
