// Web API routes (apps/web/src/app/api/**) and client settings for calling them.

export const API_ROUTES = {
  health: '/api/health',
  workspaces: '/api/workspaces',
  preferences: '/api/preferences',
  candles: '/api/candles', // GET ?symbol=&interval=&limit=
  assetSearch: '/api/assets/search', // GET ?q=
  stream: '/api/stream', // SSE, GET ?symbols=BTC,ETH
} as const;

// Error bodies returned by the API routes. `code` lets the client pick UI text.
export const API_ERRORS = {
  databaseUnavailable: 'database unavailable',
  invalidSection: 'invalid section',
  invalidRequest: 'invalid request',
  unknownSymbol: 'unknown symbol',
  providerFailed: 'market data provider unavailable',
} as const;

// Machine-readable error codes in API error bodies.
export const API_ERROR_CODES = {
  invalid: 'invalid',
  unknownSymbol: 'unknown',
  provider: 'provider',
} as const;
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
