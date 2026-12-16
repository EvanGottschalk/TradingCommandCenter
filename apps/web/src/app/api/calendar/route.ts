import { createLogger } from '@tcc/node-utils/logger';
import { API_ERROR_CODES, API_ERRORS } from '@tcc/config/api_routes';
import { withRoute } from '@/server/route';
import { CALENDAR } from '@tcc/config/news';
import { fetchCalendar } from '@tcc/data';
import { cached } from '@/server/ttl-cache';

export const dynamic = 'force-dynamic';

const log = createLogger('api:calendar');

export const GET = withRoute('calendar', 'read', handleGet);

/** This week's economic calendar (Forex Factory JSON, normalized; cached CALENDAR.cacheMs). */
async function handleGet() {
  try {
    const events = await cached('calendar', CALENDAR.cacheMs, fetchCalendar);
    return Response.json({ events, fetchedAt: Date.now() });
  } catch (err) {
    log.warn('fetch failed', err);
    return Response.json(
      { error: API_ERRORS.providerFailed, code: API_ERROR_CODES.provider },
      { status: 502 },
    );
  }
}
