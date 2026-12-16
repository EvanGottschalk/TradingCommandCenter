// Resolves saved forecasts (Plans/5 §4): every FORECAST_JOURNAL.resolveEveryMs, each open entry's
// outcome is read from candles after its creation (1m bars for short horizons, else the forecast
// interval). Q1/Q3/Q4 close on the first decisive touch, Q2 at the horizon.
import { headlineOutcome, resolveOutcome } from '@tcc/core';
import { createLogger } from '@tcc/node-utils/logger';
import { FORECAST_JOURNAL } from '@tcc/config/forecast';
import { INTERVAL_SECONDS, type CandleInterval } from '@tcc/config/timeframes';
import {
  loadForecastBars,
  openJournalEntries,
  updateJournalOutcome,
  type Db,
  type JournalEntry,
  type MarketDirectory,
} from '@tcc/data';

const MAX_BARS = 3000;
const log = createLogger('forecast');

export class ForecastJournalService {
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private resolved = 0;
  private lastRun: number | null = null;

  constructor(private readonly opts: { db: Db; market: MarketDirectory }) {}

  start(): void {
    void this.run();
    this.timer = setInterval(() => void this.run(), FORECAST_JOURNAL.resolveEveryMs);
    log.info('journal resolver started');
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  report() {
    return { lastRun: this.lastRun, resolved: this.resolved };
  }

  private async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const entries = await openJournalEntries(this.opts.db);
      for (const e of entries) {
        await this.resolve(e).catch((err: unknown) =>
          log.warn('could not resolve journal entry', err, { id: e.id }),
        );
      }
      this.lastRun = Date.now();
    } catch (err) {
      log.warn('journal resolution failed', err);
    } finally {
      this.running = false;
    }
  }

  private async resolve(e: JournalEntry): Promise<void> {
    const now = Date.now();
    const { request, interval } = e.data;
    const fine: CandleInterval = '1m';
    const barsFor = (iv: CandleInterval) =>
      Math.ceil((now - e.createdAt) / (INTERVAL_SECONDS[iv] * 1000)) + 2;
    let iv: CandleInterval =
      request.horizonMs <= FORECAST_JOURNAL.fineResolutionMaxMs ? fine : interval;
    if (barsFor(iv) > MAX_BARS) iv = interval; // Long offline: coarser bars still cover the window
    const loaded = await loadForecastBars(this.opts, e.symbol, iv, Math.min(MAX_BARS, barsFor(iv)));
    if (!loaded) return;
    const outcome = resolveOutcome(
      loaded.candles,
      INTERVAL_SECONDS[iv] * 1000,
      e.createdAt,
      request.horizonMs,
      request.lower,
      request.upper,
      now,
    );
    const headline = headlineOutcome(e.question, request, outcome);
    if (headline === null) return; // Still undecided
    await updateJournalOutcome(this.opts.db, e.id, { ...outcome, headline }, true);
    this.resolved++;
    log.info(`resolved ${e.symbol} ${e.question} → ${headline}`);
  }
}
