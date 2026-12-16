import { z } from 'zod';
import { createLogger } from '@tcc/node-utils/logger';
import { withRoute } from '@/server/route';
import { API_ERROR_CODES, API_ERRORS } from '@tcc/config/api_routes';
import { RISK } from '@tcc/config/risk';
import { TIMEFRAMES, type TimeframeId } from '@tcc/config/timeframes';
import { buildCorrelationResponse, listGroups, mergeGroups, type GroupRecord } from '@tcc/data';
import { getDb, getLocalUserId } from '@/server/db';
import { getMarket } from '@/server/market';
import { cached } from '@/server/ttl-cache';

export const dynamic = 'force-dynamic';

const log = createLogger('api:correlation');

export const GET = withRoute('correlation', 'compute', handleGet);

const TIMEFRAME_IDS = Object.keys(TIMEFRAMES) as [TimeframeId, ...TimeframeId[]];
const WINDOWS = RISK.correlation.windows as readonly number[];
const Query = z.object({
  group: z.string().trim().min(1).optional(), // Omitted: the market basket
  timeframe: z.enum(TIMEFRAME_IDS),
  window: z.coerce
    .number()
    .int()
    .refine((w) => WINDOWS.includes(w))
    .default(RISK.correlation.defaultWindow),
});

const error = (status: number, error: string, code: string) =>
  Response.json({ error, code }, { status });

async function groups(): Promise<GroupRecord[]> {
  const handle = getDb();
  if (!handle) return mergeGroups([]);
  try {
    return await listGroups(handle.db, await getLocalUserId(handle));
  } catch {
    return mergeGroups([]);
  }
}

/** Correlation matrix for a group's members, or for the market's cross-asset basket. */
async function handleGet(request: Request) {
  const q = Query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!q.success) return error(400, API_ERRORS.invalidRequest, API_ERROR_CODES.invalid);
  const { group, timeframe, window } = q.data;
  let symbols: readonly string[] = RISK.correlation.marketBasket;
  if (group) {
    const g = (await groups()).find((x) => x.id === group);
    if (!g) return error(404, API_ERRORS.groupNotFound, API_ERROR_CODES.groupNotFound);
    symbols = g.symbols;
  }
  try {
    const body = await cached(
      `corr|${timeframe}|${window}|${symbols.join(',')}`,
      RISK.cacheMs,
      () =>
        buildCorrelationResponse(
          { market: getMarket(), db: getDb()?.db ?? null },
          symbols,
          timeframe,
          window,
        ),
    );
    return Response.json(body);
  } catch (err) {
    log.error('failed', err);
    return error(502, API_ERRORS.providerFailed, API_ERROR_CODES.provider);
  }
}
