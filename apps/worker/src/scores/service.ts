// Score service: recomputes every timeframe's score snapshot on its own cadence
// (config/scoring.ts → SCORE_SERVICE), stores the latest snapshot in Redis for the web's
// /api/scores, and saves closed-bar scores to the `scores` history table.
import { Redis } from 'ioredis';
import { SCORE_SERVICE } from '@tcc/config/scoring';
import { TIMEFRAMES, type TimeframeId } from '@tcc/config/timeframes';
import {
  ensureLocalUser,
  listGroups,
  mergeGroups,
  ScoreEngine,
  upsertScores,
  type Db,
  type GroupRecord,
  type MarketDirectory,
  type NewsProvider,
  type OkxDerivatives,
} from '@tcc/data';

export interface ScoreServiceOptions {
  redisUrl: string;
  db: Db | null;
  market: MarketDirectory;
  derivatives: OkxDerivatives | null;
  news?: NewsProvider | null;
}

export interface TimeframeStatus {
  computedAt: number;
  durationMs: number;
  assets: number;
  unavailable: number;
}

const TIMEFRAME_IDS = Object.keys(TIMEFRAMES) as TimeframeId[];

export class ScoreService {
  private readonly redis: Redis;
  private readonly sub: Redis;
  private readonly engine: ScoreEngine;
  private readonly running = new Set<TimeframeId>();
  private readonly rerun = new Set<TimeframeId>();
  private readonly status = new Map<TimeframeId, TimeframeStatus>();
  private timers: ReturnType<typeof setTimeout>[] = [];
  private stopped = false;

  constructor(private readonly opts: ScoreServiceOptions) {
    this.redis = new Redis(opts.redisUrl, { maxRetriesPerRequest: 2 });
    this.sub = new Redis(opts.redisUrl, { maxRetriesPerRequest: 2 });
    for (const r of [this.redis, this.sub])
      r.on('error', (err) => console.warn('[scores] redis error:', err.message));
    this.engine = new ScoreEngine({
      market: opts.market,
      db: opts.db,
      derivatives: opts.derivatives,
      news: opts.news ?? null,
    });
  }

  start(): void {
    TIMEFRAME_IDS.forEach((tf, k) => {
      this.timers.push(
        setTimeout(() => {
          void this.run(tf);
          this.timers.push(setInterval(() => void this.run(tf), SCORE_SERVICE.refreshMs[tf]));
        }, k * SCORE_SERVICE.startupStaggerMs),
      );
    });
    void this.sub.subscribe(SCORE_SERVICE.groupsChangedChannel).catch(() => {});
    this.sub.on('message', (channel) => {
      if (channel !== SCORE_SERVICE.groupsChangedChannel) return;
      console.log('[scores] groups changed; recomputing');
      TIMEFRAME_IDS.forEach((tf) => void this.run(tf));
    });
    console.log('[scores] score service started');
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.timers.forEach(clearTimeout); // In Node, clearTimeout also clears intervals
    await Promise.allSettled([this.redis.quit(), this.sub.quit()]);
  }

  /** Timeframe → last run, for the health report. */
  report(): Partial<Record<TimeframeId, TimeframeStatus>> {
    return Object.fromEntries(this.status);
  }

  private async groups(): Promise<GroupRecord[]> {
    const { db } = this.opts;
    if (!db) return mergeGroups([]);
    try {
      return await listGroups(db, await ensureLocalUser(db));
    } catch (err) {
      console.warn('[scores] could not read groups; using the built-ins', err);
      return mergeGroups([]);
    }
  }

  private async run(tf: TimeframeId): Promise<void> {
    if (this.stopped) return;
    if (this.running.has(tf)) {
      this.rerun.add(tf); // A run is in flight: go again when it ends
      return;
    }
    this.running.add(tf);
    const started = Date.now();
    try {
      const { snapshot, history } = await this.engine.compute(tf, await this.groups());
      await this.redis.set(
        SCORE_SERVICE.redisKey(tf),
        JSON.stringify(snapshot),
        'EX',
        SCORE_SERVICE.snapshotTtlSec,
      );
      await this.redis.publish(SCORE_SERVICE.redisChannel, tf);
      if (this.opts.db) {
        await upsertScores(this.opts.db, tf, history).catch((err: unknown) =>
          console.warn('[scores] could not save score history', err),
        );
      }
      const status = {
        computedAt: snapshot.computedAt,
        durationMs: Date.now() - started,
        assets: snapshot.assets.length,
        unavailable: snapshot.unavailable.length,
      };
      this.status.set(tf, status);
      console.log(
        `[scores] ${tf}: ${status.assets} assets, ${status.unavailable} unavailable, ` +
          `market ${snapshot.market.score ?? '—'} (${status.durationMs} ms)`,
      );
    } catch (err) {
      console.warn(`[scores] ${tf} run failed`, err);
    } finally {
      this.running.delete(tf);
      if (this.rerun.delete(tf)) void this.run(tf);
    }
  }
}
