// Web API routes (apps/web/src/app/api/**) and client settings for calling them.

export const API_ROUTES = {
  health: '/api/health',
  workspaces: '/api/workspaces',
  preferences: '/api/preferences',
  candles: '/api/candles', // GET ?symbol=&interval=&limit=
  assetSearch: '/api/assets/search', // GET ?q=
  stream: '/api/stream', // SSE, GET ?symbols=BTC,ETH
  scores: '/api/scores', // GET → latest snapshot per timeframe (from the worker via Redis)
  groups: '/api/groups', // GET list · POST create · PUT update · DELETE ?id= (custom: delete; built-in: reset)
  derivatives: '/api/derivatives', // GET ?symbol=&interval= (crypto perps, OKX)
  risk: '/api/risk', // GET ?symbol=&timeframe= → volatility, VaR/CVaR, benchmarks, performance
  correlation: '/api/correlation', // GET ?group=<id> (or none for the market)&timeframe=&window=
  news: '/api/news', // GET → news feed (clusters, surges, sources) from the worker via Redis
  calendar: '/api/calendar', // GET → this week's economic calendar
  forecast: '/api/forecast', // GET ?symbol=&q=&lower=&upper=&horizonH= → Q1–Q4 forecast
  forecastJournal: '/api/forecast/journal', // GET list · POST save · DELETE ?id=
  forecastCalibration: '/api/forecast/calibration', // GET → newest backtest calibration report
} as const;

// Error bodies returned by the API routes. `code` lets the client pick UI text.
export const API_ERRORS = {
  databaseUnavailable: 'database unavailable',
  invalidSection: 'invalid section',
  invalidRequest: 'invalid request',
  unknownSymbol: 'unknown symbol',
  providerFailed: 'market data provider unavailable',
  groupLimit: 'too many groups',
  groupNotFound: 'group not found',
  notCrypto: 'derivatives data is only available for crypto assets',
  noPerp: 'no perpetual futures market for this asset',
  insufficientData: 'not enough price history',
  forecastLevels: 'levels are on the wrong side of the price for this question',
  forecastHorizon: 'horizon out of range',
  forecastNoSession: 'the market has no trading session within the horizon',
  notFound: 'not found',
  rateLimited: 'too many requests; slow down',
  internal: 'internal error',
} as const;

// Machine-readable error codes in API error bodies.
export const API_ERROR_CODES = {
  invalid: 'invalid',
  unknownSymbol: 'unknown',
  provider: 'provider',
  notCrypto: 'notCrypto',
  noPerp: 'noPerp',
  database: 'database',
  insufficientData: 'insufficientData',
  groupNotFound: 'groupNotFound',
  levels: 'levels',
  horizon: 'horizon',
  noSession: 'noSession',
  notFound: 'notFound',
  rateLimited: 'rateLimited',
  internal: 'internal',
} as const;

/** /api/scores status: why there is no snapshot for a timeframe. */
export const SCORES_STATUS = {
  ok: 'ok',
  noRedis: 'noRedis', // REDIS_URL not set or Redis down
  waiting: 'waiting', // Redis up, no snapshot yet (worker not running or still computing)
} as const;
export type ScoresStatus = (typeof SCORES_STATUS)[keyof typeof SCORES_STATUS];
export type ApiErrorCode = (typeof API_ERROR_CODES)[keyof typeof API_ERROR_CODES];

// Server-sent event names on the live stream (API_ROUTES.stream).
export const STREAM_EVENTS = {
  symbols: 'symbols', // { symbol, venue }[] the stream resolved
  trades: 'trades', // TradeBatch
  status: 'status', // { venue, connected }
} as const;

// Client gives up on an API call after this long and falls back to browser-only storage.
export const API_TIMEOUT_MS = 2500;

// The single local user (single-user mode; schema is multi-user ready). Created on first use.
export const LOCAL_USER = {
  displayName: 'Local Trader',
} as const;
