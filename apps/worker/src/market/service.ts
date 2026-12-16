// Live market data: streams every symbol a browser is watching (Redis "want" keys set by the web
// app), publishes batched trades to Redis for the web's SSE stream, and stores closed 1m bars.
import { Redis } from 'ioredis';
import { ALPACA, COINBASE, MARKET_DATA } from '@tcc/config/data_providers';
import { ensureAsset, LIVE_KEYS, upsertCandles, type Db, type SymbolInfo } from '@tcc/data';
import type { Candle } from '@tcc/core';
import { TradeBatcher, MinuteBarBuilder } from './aggregation';
import { AlpacaFeed } from './alpaca-feed';
import { CoinbaseFeed } from './coinbase-feed';
import { createLogger } from '@tcc/node-utils/logger';
import type { FeedTrade, SocketFeed } from './socket-feed';

const log = createLogger('market');

export interface LiveServiceOptions {
  redisUrl: string;
  db: Db | null;
  alpaca: { key?: string; secret?: string };
}

export class LiveMarketService {
  private readonly redis: Redis;
  private readonly feeds = new Map<string, SocketFeed>();
  private readonly status = new Map<string, boolean>();
  /** `${venue}:${providerSymbol}` → symbol info, for the symbols being streamed. */
  private watched = new Map<string, SymbolInfo>();
  private readonly batcher = new TradeBatcher();
  private readonly minutes = new MinuteBarBuilder();
  private readonly assetIds = new Map<string, number>();
  private timers: ReturnType<typeof setInterval>[] = [];

  constructor(private readonly opts: LiveServiceOptions) {
    this.redis = new Redis(opts.redisUrl, { lazyConnect: false, maxRetriesPerRequest: 2 });
    this.redis.on('error', (err) => log.warn('redis error', err));
  }

  start(): void {
    this.timers.push(setInterval(() => void this.sync(), MARKET_DATA.workerSyncMs));
    this.timers.push(setInterval(() => this.publish(), MARKET_DATA.publishThrottleMs));
    void this.sync();
    log.info('live service started');
  }

  async stop(): Promise<void> {
    this.timers.forEach(clearInterval);
    this.feeds.forEach((f) => f.stop());
    await this.redis.quit().catch(() => {});
  }

  /** Venue → connected, for the health report. */
  feedStatus(): Record<string, boolean> {
    return Object.fromEntries(this.status);
  }

  private feed(venue: string): SocketFeed | null {
    const existing = this.feeds.get(venue);
    if (existing) return existing;
    const events = {
      onTrade: (t: FeedTrade) => this.onTrade(venue, t),
      onStatus: (connected: boolean) => this.onStatus(venue, connected),
    };
    let feed: SocketFeed | null = null;
    if (venue === COINBASE.venue) feed = new CoinbaseFeed(venue, events);
    else if (venue === ALPACA.venue && this.opts.alpaca.key && this.opts.alpaca.secret)
      feed = new AlpacaFeed(events, this.opts.alpaca.key, this.opts.alpaca.secret);
    if (feed) this.feeds.set(venue, feed);
    return feed;
  }

  /** Read the wanted symbols from Redis and point each venue's feed at them. */
  private async sync(): Promise<void> {
    let infos: SymbolInfo[];
    try {
      infos = await this.readWanted();
    } catch (err) {
      log.warn('could not read wanted symbols', err);
      return;
    }
    const byVenue = new Map<string, string[]>();
    const watched = new Map<string, SymbolInfo>();
    for (const info of infos) {
      watched.set(`${info.venue}:${info.providerSymbol}`, info);
      byVenue.set(info.venue, [...(byVenue.get(info.venue) ?? []), info.providerSymbol]);
    }
    this.watched = watched;
    this.minutes.retain(new Set(infos.map((i) => i.symbol)));
    for (const venue of new Set([...byVenue.keys(), ...this.feeds.keys()])) {
      this.feed(venue)?.setSymbols(byVenue.get(venue) ?? []);
    }
  }

  private async readWanted(): Promise<SymbolInfo[]> {
    const keys: string[] = [];
    let cursor = '0';
    do {
      const [next, batch] = await this.redis.scan(
        cursor,
        'MATCH',
        LIVE_KEYS.wantPattern,
        'COUNT',
        200,
      );
      cursor = next;
      keys.push(...batch);
    } while (cursor !== '0');
    if (keys.length === 0) return [];
    const values = await this.redis.mget(keys);
    return values.flatMap((v) => {
      if (!v) return [];
      try {
        return [JSON.parse(v) as SymbolInfo];
      } catch {
        return [];
      }
    });
  }

  private onTrade(venue: string, t: FeedTrade): void {
    const info = this.watched.get(`${venue}:${t.providerSymbol}`);
    if (!info) return;
    this.batcher.add(info.symbol, t.price, t.size, t.ts);
    const closed = this.minutes.add(info.symbol, t.price, t.size, t.ts);
    if (closed) void this.saveMinute(info, closed);
  }

  private publish(): void {
    for (const batch of this.batcher.flush()) {
      void this.redis
        .publish(LIVE_KEYS.trades(batch.symbol), JSON.stringify(batch))
        .catch(() => {});
    }
  }

  private onStatus(venue: string, connected: boolean): void {
    this.status.set(venue, connected);
    log.info(`${venue} feed ${connected ? 'connected' : 'disconnected'}`);
    const payload = JSON.stringify({ venue, connected });
    void this.redis.set(LIVE_KEYS.statusKey(venue), payload).catch(() => {});
    void this.redis.publish(LIVE_KEYS.status, payload).catch(() => {});
  }

  private async saveMinute(info: SymbolInfo, bar: Candle): Promise<void> {
    const { db } = this.opts;
    if (!db) return;
    try {
      let assetId = this.assetIds.get(info.symbol);
      if (assetId === undefined) {
        assetId = await ensureAsset(db, info);
        this.assetIds.set(info.symbol, assetId);
      }
      await upsertCandles(db, assetId, info.venue, '1m', [bar]);
    } catch (err) {
      log.warn(`could not save ${info.symbol} 1m bar`, err);
    }
  }
}
