import 'server-only';

// API route wrapper (Plans/6 §3.4–3.5): per-client rate limit, request timing (debug; slow routes
// at warn), and unexpected errors turned into the standard JSON error with a request id.
import { createLogger } from '@tcc/node-utils/logger';
import { API_ERROR_CODES, API_ERRORS } from '@tcc/config/api_routes';
import { LOGGING, RATE_LIMITS, type RateLimitClass } from '@tcc/config/observability';
import { RateLimiter } from './rate-limit-core';

const log = createLogger('api');

const g = globalThis as unknown as { __tccRateLimiter?: RateLimiter<RateLimitClass> };
const limiter = () =>
  (g.__tccRateLimiter ??= new RateLimiter<RateLimitClass>(
    { compute: RATE_LIMITS.compute, read: RATE_LIMITS.read },
    RATE_LIMITS.maxClients,
  ));

/** Client identity for rate limiting: the forwarding proxy's client IP, else the local user. */
function clientKey(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return fwd || req.headers.get('x-real-ip') || 'local';
}

export function withRoute<Rest extends unknown[]>(
  name: string,
  cls: RateLimitClass,
  handler: (req: Request, ...rest: Rest) => Response | Promise<Response>,
): (req: Request, ...rest: Rest) => Promise<Response> {
  return async (req, ...rest) => {
    const limited = limiter().take(clientKey(req), cls);
    if (!limited.ok) {
      log.warn('rate limited', { route: name, retryAfterSec: limited.retryAfterSec });
      return Response.json(
        { error: API_ERRORS.rateLimited, code: API_ERROR_CODES.rateLimited },
        { status: 429, headers: { 'Retry-After': String(limited.retryAfterSec) } },
      );
    }
    const started = performance.now();
    try {
      const res = await handler(req, ...rest);
      const ms = Math.round(performance.now() - started);
      if (ms >= LOGGING.slowRouteMs)
        log.warn('slow route', { route: name, status: res.status, ms });
      else log.debug('route', { route: name, status: res.status, ms });
      return res;
    } catch (err) {
      const requestId = crypto.randomUUID().slice(0, 8);
      log.error('route failed', err, { route: name, requestId });
      return Response.json(
        { error: API_ERRORS.internal, code: API_ERROR_CODES.internal, requestId },
        { status: 500 },
      );
    }
  };
}
