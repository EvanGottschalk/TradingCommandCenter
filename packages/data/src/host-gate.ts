// Per-host concurrency cap for outbound provider requests (Plans/6 §3.4): at most
// OUTBOUND.maxConcurrentPerHost requests to one host are in flight per process; the rest wait in
// FIFO order. Complements the per-venue pacer and retry/backoff in market/http.ts.
import { OUTBOUND } from '@tcc/config/observability';

export class HostGate {
  private readonly active = new Map<string, number>();
  private readonly waiting = new Map<string, (() => void)[]>();

  constructor(private readonly max: number) {}

  async run<T>(host: string, task: () => Promise<T>): Promise<T> {
    if ((this.active.get(host) ?? 0) >= this.max) {
      await new Promise<void>((resolve) => {
        const q = this.waiting.get(host) ?? [];
        q.push(resolve);
        this.waiting.set(host, q);
      });
    } else {
      this.active.set(host, (this.active.get(host) ?? 0) + 1);
    }
    try {
      return await task();
    } finally {
      // Hand the slot straight to the next waiter, if any.
      const next = this.waiting.get(host)?.shift();
      if (next) {
        next();
      } else {
        const n = (this.active.get(host) ?? 1) - 1;
        if (n > 0) this.active.set(host, n);
        else this.active.delete(host);
        this.waiting.delete(host);
      }
    }
  }

  inFlight(host: string): number {
    return this.active.get(host) ?? 0;
  }
}

const gate = new HostGate(OUTBOUND.maxConcurrentPerHost);

/** Run `task` holding one of the URL host's slots. */
export function withHostSlot<T>(url: string, task: () => Promise<T>): Promise<T> {
  let host: string;
  try {
    host = new URL(url).host;
  } catch {
    return task();
  }
  return gate.run(host, task);
}
