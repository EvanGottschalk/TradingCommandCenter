import { MARKET_DATA } from '@tcc/config/data_providers';
import { ProviderError } from './types';

/** GET a JSON document with a timeout; non-2xx responses become ProviderError. */
export async function getJson<T>(
  venue: string,
  url: string,
  headers: Record<string, string> = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { accept: 'application/json', ...headers },
      signal: AbortSignal.timeout(MARKET_DATA.requestTimeoutMs),
    });
  } catch (err) {
    throw new ProviderError(venue, `request failed: ${String(err)}`);
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new ProviderError(venue, `HTTP ${res.status}: ${body.slice(0, 200)}`, res.status);
  }
  return (await res.json()) as T;
}
