// Market data providers and live-data plumbing (Plans/1 - Initial Development Plan.md §4.1, Phase 2).
// API keys are secrets and live in .env (ALPACA_API_KEY / ALPACA_API_SECRET); everything else is here.

import type { CandleInterval } from './timeframes';

/** Crypto price of record: Coinbase Advanced Trade public market data (no key needed). */
export const COINBASE = {
  venue: 'coinbase',
  restBase: 'https://api.coinbase.com/api/v3/brokerage/market',
  wsUrl: 'wss://advanced-trade-ws.coinbase.com',
  quoteCurrency: 'USD', // Products are BASE-USD
  productType: 'SPOT',
  maxCandlesPerRequest: 350, // Coinbase's per-request candle cap
  /** Coinbase granularities for intervals it serves natively; others are built from a finer one. */
  granularity: {
    '1m': 'ONE_MINUTE',
    '5m': 'FIVE_MINUTE',
    '15m': 'FIFTEEN_MINUTE',
    '1h': 'ONE_HOUR',
    '1d': 'ONE_DAY',
  } as Partial<Record<CandleInterval, string>>,
  /** Intervals Coinbase lacks → the interval they are aggregated from. */
  derivedFrom: { '4h': '1h' } as Partial<Record<CandleInterval, CandleInterval>>,
  tradesChannel: 'market_trades',
  heartbeatChannel: 'heartbeats',
  onlineStatus: 'online',
} as const;

/** US equities/ETFs: Alpaca Market Data (needs ALPACA_API_KEY / ALPACA_API_SECRET). */
export const ALPACA = {
  venue: 'alpaca',
  dataBase: 'https://data.alpaca.markets/v2',
  assetsUrl: 'https://paper-api.alpaca.markets/v2/assets', // Reference data (same keys work)
  wsBase: 'wss://stream.data.alpaca.markets/v2',
  feed: 'iex', // Free plan feed; 'sip' needs a paid plan
  quoteCurrency: 'USD',
  maxBarsPerRequest: 10000,
  timeframe: {
    '1m': '1Min',
    '5m': '5Min',
    '15m': '15Min',
    '1h': '1Hour',
    '4h': '4Hour',
    '1d': '1Day',
  } as Record<CandleInterval, string>,
  keyHeader: 'APCA-API-KEY-ID',
  secretHeader: 'APCA-API-SECRET-KEY',
  tradableStatus: 'active',
  assetClass: 'us_equity',
} as const;

/** Shared settings for history, the live feed, and the browser stream. */
export const MARKET_DATA = {
  requestTimeoutMs: 10_000, // Provider REST calls
  historyBars: 500, // Bars a Price Chart loads
  maxHistoryBars: 1500, // Upper bound a client may request
  cacheRetryAfterMs: 30_000, // After a candle-cache (DB) failure, go provider-only this long
  symbolListCacheMs: 60 * 60 * 1000, // Provider product/asset lists are refetched hourly
  searchMaxResults: 20,
  // Redis keys/channels (worker ↔ web).
  redisPrefix: 'tcc:md:',
  wantKeyTtlSec: 60, // Web marks a symbol as wanted; the worker streams it while the key lives
  wantRefreshMs: 20_000, // Web refreshes wanted keys this often while a browser listens
  workerSyncMs: 3_000, // Worker re-reads the wanted set this often
  publishThrottleMs: 250, // Worker batches trades per symbol before publishing
  // Live socket reconnect backoff.
  reconnectMinMs: 1_000,
  reconnectMaxMs: 30_000,
  socketIdleTimeoutMs: 30_000, // No message for this long → reconnect
  // Browser stream.
  sseHeartbeatMs: 15_000,
  streamMaxSymbols: 100, // Symbols one browser stream may carry
  sseReconnectMs: 3_000,
  streamResubscribeDebounceMs: 300, // Coalesce symbol-set changes before reopening the stream
} as const;

/** Order in which asset classes are tried when resolving a bare symbol like "BTC" or "AAPL". */
export const SYMBOL_RESOLUTION_ORDER = ['crypto', 'equity'] as const;
