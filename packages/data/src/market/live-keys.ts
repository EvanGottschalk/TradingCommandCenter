// Redis names shared by the worker (publisher) and the web stream (subscriber).
import { MARKET_DATA } from '@tcc/config/data_providers';

const p = MARKET_DATA.redisPrefix;

export const LIVE_KEYS = {
  /** Set by the web while a browser watches `symbol`; value = JSON SymbolInfo. Expires on its own. */
  want: (symbol: string) => `${p}want:${symbol}`,
  wantPattern: `${p}want:*`,
  /** Pub/sub channel carrying TradeBatch JSON for `symbol`. */
  trades: (symbol: string) => `${p}trades:${symbol}`,
  /** Channel carrying feed status JSON ({ venue, connected }). */
  status: `${p}status`,
  /** Last known status per venue (so new streams don't wait for the next change). */
  statusKey: (venue: string) => `${p}status:${venue}`,
} as const;

export const symbolFromWantKey = (key: string) => key.slice(`${p}want:`.length);
