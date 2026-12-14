// Web API routes (apps/web/src/app/api/**) and client settings for calling them.

export const API_ROUTES = {
  health: '/api/health',
  workspaces: '/api/workspaces',
  preferences: '/api/preferences',
} as const;

// Error bodies returned by the API routes.
export const API_ERRORS = {
  databaseUnavailable: 'database unavailable',
  invalidSection: 'invalid section',
} as const;

// Client gives up on an API call after this long and falls back to browser-only storage.
export const API_TIMEOUT_MS = 2500;

// The single local user (single-user mode; schema is multi-user ready). Created on first use.
export const LOCAL_USER = {
  displayName: 'Local Trader',
} as const;
