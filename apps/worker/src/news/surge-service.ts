// Surge Mode (Plans/4 §4): watches the bellwethers' 1m candles for sharp moves, opens a surge
// event, switches the news service into Surge Mode, attributes the move to a story (rules, or the
// LLM when it is on) and keeps the Event Card up to date until the surge ends.
import {
  rankCandidates,
  ruleEventCard,
  surgeReading,
  withSimulatedMove,
  type Candle,
  type EventCard,
  type SurgeEvent,
  type SurgeReading,
} from '@tcc/core';
import { NEWS } from '@tcc/config/news';
import { ATTRIBUTION, BELLWETHERS, SURGE, type Bellwether } from '@tcc/config/reactive';
import { loadSurgeEvents, saveSurgeEvent, type Db, type MarketDirectory } from '@tcc/data';
import type { NewsService } from './service';

interface SymbolState {
  active: SurgeEvent | null;
  below: number;
  cooldownUntil: number;
  last: SurgeReading | null;
}

export interface SurgeServiceOptions {
  db: Db | null;
  market: MarketDirectory;
  news: NewsService;
}

export type SimulateResult =
  { ok: true; event: SurgeEvent; reading: SurgeReading } | { ok: false; reason: string };

export class SurgeService {
  private readonly state = new Map<string, SymbolState>();
  private events: SurgeEvent[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly followUps = new Set<ReturnType<typeof setTimeout>>();
  private stopped = false;

  constructor(private readonly opts: SurgeServiceOptions) {
    opts.news.setSurgeSource(() => this.events);
  }

  async start(): Promise<void> {
    if (this.opts.db) {
      try {
        this.events = await loadSurgeEvents(this.opts.db, NEWS.feedSurges);
        // Surges left open by a previous run are closed (their candles are gone).
        for (const e of this.events) {
          if (e.status !== 'active') continue;
          e.status = 'ended';
          e.endedAt = e.endedAt ?? Date.now();
          void saveSurgeEvent(this.opts.db, e).catch(() => {});
        }
      } catch (err) {
        console.warn('[surge] could not load surge history', err);
      }
    }
    this.schedule(0);
    console.log(`[surge] watching ${BELLWETHERS.map((b) => b.symbol).join(', ')}`);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.followUps.forEach(clearTimeout);
  }

  /** For the health report. */
  report(): Record<string, { z: number | null; active: boolean }> {
    return Object.fromEntries(
      BELLWETHERS.map((b) => {
        const s = this.state.get(b.symbol);
        return [
          b.symbol,
          { z: s?.last ? Math.round(s.last.z * 100) / 100 : null, active: !!s?.active },
        ];
      }),
    );
  }

  private st(symbol: string): SymbolState {
    let s = this.state.get(symbol);
    if (!s) {
      s = { active: null, below: 0, cooldownUntil: 0, last: null };
      this.state.set(symbol, s);
    }
    return s;
  }

  private schedule(ms: number): void {
    if (this.stopped) return;
    this.timer = setTimeout(
      () => void this.poll().finally(() => this.schedule(this.nextDelay())),
      ms,
    );
  }

  private nextDelay(): number {
    for (const s of this.state.values()) if (s.active) return SURGE.surgePollMs;
    return SURGE.pollMs;
  }

  private watchable(b: Bellwether): boolean {
    return b.assetClass === 'crypto' || !this.opts.market.equitiesUnavailable();
  }

  private async candles(symbol: string): Promise<Candle[] | null> {
    const { market } = this.opts;
    const info = await market.resolve(symbol);
    const provider = info ? market.provider(info.venue) : undefined;
    if (!info || !provider) return null;
    return provider.getCandles(info.providerSymbol, '1m', { limit: SURGE.candles });
  }

  private async poll(): Promise<void> {
    for (const b of BELLWETHERS) {
      if (this.stopped || !this.watchable(b)) continue;
      try {
        const candles = await this.candles(b.symbol);
        const reading = candles ? surgeReading(candles) : null;
        if (reading) this.handle(b, reading, false);
      } catch (err) {
        console.warn(`[surge] ${b.symbol} check failed:`, err instanceof Error ? err.message : err);
      }
    }
  }

  private handle(b: Bellwether, reading: SurgeReading, simulated: boolean): SurgeEvent | null {
    const s = this.st(b.symbol);
    const now = Date.now();
    if (!simulated) s.last = reading;
    const active = s.active;
    if (active) {
      if (active.simulated && !simulated) {
        // A simulated surge isn't driven by real candles; it times out instead.
        if (now - active.startedAt >= SURGE.simulatedDurationMs) this.end(b, s, now);
        return null;
      }
      active.z = reading.z;
      if (Math.abs(reading.z) > Math.abs(active.peakZ)) {
        active.peakZ = reading.z;
        active.returnPct = reading.returnPct;
        active.volumeRatio = Math.max(active.volumeRatio, reading.volumeRatio);
      }
      s.below = Math.abs(reading.z) < SURGE.endZ ? s.below + 1 : 0;
      if (s.below >= SURGE.endPolls || now - active.startedAt >= SURGE.maxDurationMs)
        this.end(b, s, now);
      return null;
    }
    if (!reading.triggered || (!simulated && now < s.cooldownUntil)) return null;
    return this.open(b, s, reading, simulated, now);
  }

  private open(
    b: Bellwether,
    s: SymbolState,
    reading: SurgeReading,
    simulated: boolean,
    now: number,
  ): SurgeEvent {
    const event: SurgeEvent = {
      id: `${b.symbol}-${now}`,
      symbol: b.symbol,
      startedAt: now,
      endedAt: null,
      direction: reading.direction,
      z: reading.z,
      peakZ: reading.z,
      returnPct: reading.returnPct,
      volumeRatio: reading.volumeRatio,
      simulated,
      status: 'active',
      card: {
        status: 'pending',
        method: 'rules',
        candidates: [],
        causeId: null,
        explanation: null,
        confidence: 0,
        at: now,
      },
    };
    s.active = event;
    s.below = 0;
    this.events = [event, ...this.events].slice(0, NEWS.feedSurges);
    console.log(
      `[surge] ${simulated ? 'SIMULATED ' : ''}${b.symbol} surge: ${reading.returnPct.toFixed(2)}% ` +
        `in ${SURGE.windowMinutes}m (z ${reading.z.toFixed(1)}, volume ×${reading.volumeRatio.toFixed(1)})`,
    );
    this.opts.news.enterSurge(b.symbol, b.query, now + SURGE.surgeWindowMs);
    // A first rule card right away (from what is already known), then the real attributions.
    void this.attribute(event, false);
    for (const at of [SURGE.attributionDelayMs, ...SURGE.reattributeAtMs]) {
      const t = setTimeout(() => {
        this.followUps.delete(t);
        void this.attribute(event, true);
      }, at);
      this.followUps.add(t);
    }
    return event;
  }

  private end(b: Bellwether, s: SymbolState, now: number): void {
    const e = s.active;
    if (!e) return;
    e.status = 'ended';
    e.endedAt = now;
    s.active = null;
    s.below = 0;
    s.cooldownUntil = now + SURGE.cooldownMs;
    console.log(`[surge] ${b.symbol} surge ended`);
    this.save(e);
  }

  private save(e: SurgeEvent): void {
    this.opts.news.markDirty();
    if (this.opts.db)
      void saveSurgeEvent(this.opts.db, e).catch((err: unknown) =>
        console.warn('[surge] could not save event', err),
      );
  }

  /** Build (or rebuild) the event's card: rules first, then the LLM when it's on. */
  private async attribute(e: SurgeEvent, useLlm: boolean): Promise<void> {
    const news = this.opts.news;
    const ctx = {
      symbol: e.symbol,
      assetClass: news.classOf(e.symbol),
      startedAt: e.startedAt,
      direction: e.direction,
    };
    const clusters = news.clusters();
    const now = Date.now();
    let card: EventCard = ruleEventCard(clusters, ctx, now);
    const llm = news.llmScorer;
    if (useLlm && llm) {
      const candidates = rankCandidates(clusters, ctx, now, ATTRIBUTION.llmCandidates);
      try {
        const result = candidates.length
          ? await llm.attribute(
              {
                symbol: e.symbol,
                direction: e.direction,
                returnPct: e.returnPct,
                z: e.peakZ,
                startedAt: e.startedAt,
              },
              candidates,
            )
          : null;
        if (result) {
          const cause = candidates.find((c) => c.clusterId === result.causeId);
          const rest = card.candidates.filter((c) => c.clusterId !== result.causeId);
          card = {
            status: cause ? 'attributed' : 'unexplained',
            method: 'llm',
            candidates: (cause ? [cause, ...rest] : rest).slice(0, ATTRIBUTION.candidates),
            causeId: cause?.clusterId ?? null,
            explanation: result.explanation,
            confidence: result.confidence,
            at: now,
          };
        }
      } catch (err) {
        console.warn(
          '[surge] LLM attribution failed; using rules',
          err instanceof Error ? err.message : err,
        );
      }
    }
    // Keep a better earlier answer if the new pass found nothing (e.g. a story aged out).
    if (card.status === 'unexplained' && e.card?.status === 'attributed') return;
    e.card = card;
    this.save(e);
  }

  /** Dev only: append a synthetic move to the real candles and run the same flow. */
  async simulate(symbol: string, move: number, cause: string | null): Promise<SimulateResult> {
    const b = BELLWETHERS.find((x) => x.symbol === symbol.toUpperCase());
    if (!b) return { ok: false, reason: `not a bellwether: ${symbol}` };
    if (!this.watchable(b)) return { ok: false, reason: `${b.symbol} needs the equities provider` };
    const candles = await this.candles(b.symbol);
    if (!candles) return { ok: false, reason: `no candles for ${b.symbol}` };
    const reading = surgeReading(withSimulatedMove(candles, move, SURGE.simulatedVolumeMultiple));
    if (!reading) return { ok: false, reason: 'not enough candle history' };
    if (!reading.triggered)
      return { ok: false, reason: `move too small to trigger (z ${reading.z.toFixed(2)})` };
    const s = this.st(b.symbol);
    if (s.active) this.end(b, s, Date.now());
    if (cause) this.opts.news.plantStory(cause, b.symbol, Date.now() - SURGE.simulatedCauseLeadMs);
    const event = this.handle(b, reading, true);
    return event ? { ok: true, event, reading } : { ok: false, reason: 'did not open a surge' };
  }
}
