import 'server-only';
// One Redis subscriber per server process, shared by every open browser stream:
// - fans trade batches / feed status out to stream listeners (refcounted channel subscriptions);
// - keeps a "want" key alive for each watched symbol so the worker streams it.
import { Redis } from 'ioredis';
import { MARKET_DATA } from '@tcc/config/data_providers';
import { REDIS } from '@tcc/config/database';
import { LIVE_KEYS, type SymbolInfo } from '@tcc/data';
import { createLogger } from '@tcc/node-utils/logger';

const log = createLogger('live-hub');

type Listener = (message: string) => void;

class LiveHub {
  private readonly sub: Redis;
  private readonly cmd: Redis;
  private readonly listeners = new Map<string, Set<Listener>>();
  private readonly wanted = new Map<string, { info: SymbolInfo; refs: number }>();
  private readonly timer: ReturnType<typeof setInterval>;

  constructor(url: string) {
    const opts = { connectTimeout: REDIS.connectTimeoutMs, maxRetriesPerRequest: 1 };
    this.sub = new Redis(url, opts);
    this.cmd = new Redis(url, opts);
    for (const c of [this.sub, this.cmd]) {
      c.on('error', (err) => log.warn('redis error', err));
    }
    this.sub.on('message', (channel: string, message: string) => {
      this.listeners.get(channel)?.forEach((fn) => fn(message));
    });
    this.timer = setInterval(() => this.refreshWanted(), MARKET_DATA.wantRefreshMs);
  }

  get ready(): boolean {
    return this.cmd.status === 'ready';
  }

  /** Listen on a pub/sub channel; returns the unsubscribe function. */
  listen(channel: string, fn: Listener): () => void {
    let set = this.listeners.get(channel);
    if (!set) {
      set = new Set();
      this.listeners.set(channel, set);
      void this.sub.subscribe(channel).catch(() => {});
    }
    set.add(fn);
    return () => {
      set.delete(fn);
      if (set.size === 0) {
        this.listeners.delete(channel);
        void this.sub.unsubscribe(channel).catch(() => {});
      }
    };
  }

  /** Ask the worker to stream `info.symbol` while at least one browser watches it. */
  want(info: SymbolInfo): () => void {
    const entry = this.wanted.get(info.symbol);
    if (entry) entry.refs += 1;
    else {
      this.wanted.set(info.symbol, { info, refs: 1 });
      this.setWantKey(info);
    }
    return () => {
      const e = this.wanted.get(info.symbol);
      if (!e) return;
      e.refs -= 1;
      // The key simply expires; the worker drops the symbol within wantKeyTtlSec.
      if (e.refs <= 0) this.wanted.delete(info.symbol);
    };
  }

  /** Last status the worker reported for a venue (null if never). */
  async status(venue: string): Promise<{ venue: string; connected: boolean } | null> {
    try {
      const raw = await this.cmd.get(LIVE_KEYS.statusKey(venue));
      return raw ? (JSON.parse(raw) as { venue: string; connected: boolean }) : null;
    } catch {
      return null;
    }
  }

  /** Read a string key (null when missing or Redis is down). */
  async read(key: string): Promise<string | null> {
    try {
      return await this.cmd.get(key);
    } catch {
      return null;
    }
  }

  /** Read several keys at once (nulls where missing or Redis is down). */
  async readMany(keys: readonly string[]): Promise<(string | null)[]> {
    try {
      return await this.cmd.mget(...keys);
    } catch {
      return keys.map(() => null);
    }
  }

  publish(channel: string, message: string): void {
    void this.cmd.publish(channel, message).catch(() => {});
  }

  private setWantKey(info: SymbolInfo): void {
    void this.cmd
      .set(LIVE_KEYS.want(info.symbol), JSON.stringify(info), 'EX', MARKET_DATA.wantKeyTtlSec)
      .catch(() => {});
  }

  private refreshWanted(): void {
    for (const { info } of this.wanted.values()) this.setWantKey(info);
  }

  close(): void {
    clearInterval(this.timer);
    this.sub.disconnect();
    this.cmd.disconnect();
  }
}

const g = globalThis as unknown as { __tccLiveHub?: LiveHub };

/** null when REDIS_URL isn't configured (streams then report the live feed as offline). */
export function getLiveHub(): LiveHub | null {
  const url = process.env.REDIS_URL;
  if (!url) return null;
  g.__tccLiveHub ??= new LiveHub(url);
  return g.__tccLiveHub;
}
