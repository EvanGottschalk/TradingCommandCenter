import { MARKET_DATA } from '@tcc/config/data_providers';
import { withHostSlot } from '../host-gate';
import { ProviderError } from './types';

// Requests to one venue are spaced at least MARKET_DATA.minRequestGapMs apart (a simple pacer
// shared by everything in this process), and rate-limit / server errors are retried with backoff.
const nextSlot = new Map<string, number>();

async function pace(venue: string): Promise<void> {
  const gap = MARKET_DATA.minRequestGapMs[venue] ?? 0;
  if (!gap) return;
  const now = Date.now();
  const at = Math.max(now, nextSlot.get(venue) ?? 0);
  nextSlot.set(venue, at + gap);
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function backoffMs(attempt: number, retryAfter: string | null): number {
  const seconds = Number(retryAfter);
  if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000;
  const base = MARKET_DATA.retryBaseMs * 2 ** attempt;
  return base + Math.random() * base;
}

const retryable = (status: number) => status === 429 || status >= 500;

/** GET a JSON document with a timeout; non-2xx responses become ProviderError. */
export async function getJson<T>(
  venue: string,
  url: string,
  headers: Record<string, string> = {},
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    await pace(venue);
    const last = attempt >= MARKET_DATA.retryAttempts;
    let res: Response;
    try {
      res = await withHostSlot(url, () =>
        fetch(url, {
          headers: { accept: 'application/json', ...headers },
          signal: AbortSignal.timeout(MARKET_DATA.requestTimeoutMs),
        }),
      );
    } catch (err) {
      if (!last) {
        await sleep(backoffMs(attempt, null));
        continue;
      }
      throw new ProviderError(venue, `request failed: ${String(err)}`);
    }
    if (res.ok) return (await res.json()) as T;
    if (!last && retryable(res.status)) {
      await res.body?.cancel().catch(() => {});
      await sleep(backoffMs(attempt, res.headers.get('retry-after')));
      continue;
    }
    const body = await res.text().catch(() => '');
    throw new ProviderError(venue, `HTTP ${res.status}: ${body.slice(0, 200)}`, res.status);
  }
}
