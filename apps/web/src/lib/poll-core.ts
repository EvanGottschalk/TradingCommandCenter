// Shared polling (Plans/6 §3.3), free of React and the DOM so it can be unit-tested.
//
// - One entry per URL, shared by every subscriber (panel) in the window; it polls at the shortest
//   period any subscriber asked for.
// - Pauses while the page is hidden; on becoming visible it refreshes at once if the data is due.
// - Errors back off (period × 2^failures, capped) and keep the last good data, flagged `stale`.
// - When the last subscriber leaves, the data is kept for `keepMs` so a panel that comes back (e.g.
//   switching workspaces) shows it immediately and refreshes only if due.
// - Consecutive network failures (fetch threw) are counted across all URLs for the offline banner.

export type FetchOutcome<T> =
  | { ok: true; data: T }
  | { ok: false; code: string; equitiesUnavailable: boolean; network: boolean };

export type PollState<T> =
  | { key: string; status: 'ready'; data: T; at: number; stale: boolean }
  | { key: string; status: 'error'; code: string; equitiesUnavailable: boolean; at: number };

export interface PollEnv {
  fetch: <T>(url: string) => Promise<FetchOutcome<T>>;
  now: () => number;
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
  isVisible: () => boolean;
}

export interface PollOptions {
  maxBackoffMs: number;
  keepMs: number;
}

interface Subscriber {
  everyMs: number;
  listener: () => void;
}

interface Entry {
  url: string;
  subs: Set<Subscriber>;
  state: PollState<unknown> | null;
  /** When the last successful or failed load finished (0 = never). */
  loadedAt: number;
  failures: number;
  inflight: boolean;
  timer: unknown;
  /** Pending deletion after the last subscriber left. */
  dropTimer: unknown;
}

export class PollHub {
  private readonly entries = new Map<string, Entry>();
  private networkFailures = 0;
  private readonly connectivityListeners = new Set<() => void>();

  constructor(
    private readonly env: PollEnv,
    private readonly opts: PollOptions,
  ) {}

  /** Current state for a URL (stable reference until it changes), or null. */
  peek<T>(url: string): PollState<T> | null {
    return (this.entries.get(url)?.state as PollState<T> | undefined) ?? null;
  }

  /** Start (or join) polling `url`; returns the unsubscribe function. */
  subscribe(url: string, everyMs: number, listener: () => void): () => void {
    let e = this.entries.get(url);
    if (!e) {
      e = {
        url,
        subs: new Set(),
        state: null,
        loadedAt: 0,
        failures: 0,
        inflight: false,
        timer: null,
        dropTimer: null,
      };
      this.entries.set(url, e);
    }
    if (e.dropTimer !== null) {
      this.env.clearTimeout(e.dropTimer);
      e.dropTimer = null;
    }
    const sub: Subscriber = { everyMs, listener };
    const wasIdle = e.subs.size === 0;
    e.subs.add(sub);
    if (wasIdle) this.resume(e);
    else this.reschedule(e); // the period may have shortened

    let done = false;
    return () => {
      if (done) return;
      done = true;
      const entry = this.entries.get(url);
      if (!entry) return;
      entry.subs.delete(sub);
      if (entry.subs.size > 0) return;
      this.stop(entry);
      entry.dropTimer = this.env.setTimeout(() => {
        if (entry.subs.size === 0) this.entries.delete(url);
      }, this.opts.keepMs);
    };
  }

  /** Refetch now if anyone is subscribed; otherwise forget the cached data. */
  refresh(url: string): void {
    const e = this.entries.get(url);
    if (!e) return;
    if (e.subs.size > 0) void this.load(e);
    else {
      if (e.dropTimer !== null) this.env.clearTimeout(e.dropTimer);
      this.entries.delete(url);
    }
  }

  /** Call when page visibility changes. */
  visibilityChanged(): void {
    const visible = this.env.isVisible();
    for (const e of this.entries.values()) {
      if (e.subs.size === 0) continue;
      // No timers while hidden.
      if (!visible) this.stop(e);
      else if (this.due(e)) void this.load(e);
      else this.reschedule(e);
    }
  }

  /** True after several consecutive network failures (offline banner). */
  offline(threshold: number): boolean {
    return this.networkFailures >= threshold;
  }

  onConnectivity(fn: () => void): () => void {
    this.connectivityListeners.add(fn);
    return () => this.connectivityListeners.delete(fn);
  }

  // -------------------------------------------------------------------------------------------

  private period(e: Entry): number {
    let min = Infinity;
    for (const s of e.subs) min = Math.min(min, s.everyMs);
    return Math.min(this.opts.maxBackoffMs, min * 2 ** e.failures);
  }

  private due(e: Entry): boolean {
    return e.loadedAt === 0 || this.env.now() - e.loadedAt >= this.period(e);
  }

  /** Start polling an entry. While hidden nothing runs; visibilityChanged() starts it later. */
  private resume(e: Entry): void {
    if (!this.env.isVisible()) return;
    if (this.due(e)) void this.load(e);
    else this.reschedule(e);
  }

  private stop(e: Entry): void {
    if (e.timer !== null) this.env.clearTimeout(e.timer);
    e.timer = null;
  }

  private reschedule(e: Entry): void {
    this.stop(e);
    if (e.subs.size === 0 || e.inflight || !this.env.isVisible()) return;
    const wait = Math.max(0, e.loadedAt + this.period(e) - this.env.now());
    e.timer = this.env.setTimeout(() => {
      e.timer = null;
      // Hidden: stop here; visibilityChanged() loads or reschedules when the tab is shown.
      if (e.subs.size > 0 && this.env.isVisible()) void this.load(e);
    }, wait);
  }

  private async load(e: Entry): Promise<void> {
    if (e.inflight) return;
    e.inflight = true;
    this.stop(e);
    let outcome: FetchOutcome<unknown>;
    try {
      outcome = await this.env.fetch(e.url);
    } catch {
      outcome = { ok: false, code: 'network', equitiesUnavailable: false, network: true };
    }
    e.inflight = false;
    e.loadedAt = this.env.now();
    const prev = e.state;
    if (outcome.ok) {
      e.failures = 0;
      e.state = { key: e.url, status: 'ready', data: outcome.data, at: e.loadedAt, stale: false };
    } else {
      e.failures++;
      e.state =
        prev?.status === 'ready'
          ? { ...prev, stale: true } // keep the last good data
          : {
              key: e.url,
              status: 'error',
              code: outcome.code,
              equitiesUnavailable: outcome.equitiesUnavailable,
              at: e.loadedAt,
            };
    }
    this.noteNetwork(!outcome.ok && outcome.network);
    for (const s of e.subs) s.listener();
    this.reschedule(e);
  }

  /** Record whether a request reached the server (also used by polls outside the hub). */
  noteNetwork(failed: boolean): void {
    const was = this.networkFailures;
    this.networkFailures = failed ? this.networkFailures + 1 : 0;
    if (was !== this.networkFailures) for (const fn of this.connectivityListeners) fn();
  }
}
