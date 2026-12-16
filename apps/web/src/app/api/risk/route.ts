import { z } from 'zod';
import { createLogger } from '@tcc/node-utils/logger';
import { withRoute } from '@/server/route';
import { API_ERROR_CODES, API_ERRORS } from '@tcc/config/api_routes';
import { RISK } from '@tcc/config/risk';
import { ASSET_SYMBOL_PATTERN } from '@tcc/config/subjects';
import { TIMEFRAMES, type TimeframeId } from '@tcc/config/timeframes';
import { buildRiskResponse } from '@tcc/data';
import { getDb } from '@/server/db';
import { getMarket } from '@/server/market';
import { cached } from '@/server/ttl-cache';

export const dynamic = 'force-dynamic';

const log = createLogger('api:risk');

export const GET = withRoute('risk', 'compute', handleGet);

const TIMEFRAME_IDS = Object.keys(TIMEFRAMES) as [TimeframeId, ...TimeframeId[]];
const Query = z.object({
  symbol: z.string().trim().toUpperCase().regex(ASSET_SYMBOL_PATTERN),
  timeframe: z.enum(TIMEFRAME_IDS),
});

const error = (status: number, error: string, code: string, extra?: object) =>
  Response.json({ error, code, ...extra }, { status });

/** One asset's risk report: volatility (GARCH), expected move, VaR/CVaR, benchmarks, stats. */
async function handleGet(request: Request) {
  const q = Query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!q.success) return error(400, API_ERRORS.invalidRequest, API_ERROR_CODES.invalid);
  const { symbol, timeframe } = q.data;
  const market = getMarket();
  try {
    const outcome = await cached(`risk|${symbol}|${timeframe}`, RISK.cacheMs, () =>
      buildRiskResponse({ market, db: getDb()?.db ?? null }, symbol, timeframe),
    );
    if (outcome.ok) return Response.json(outcome.body);
    return outcome.reason === 'unknown'
      ? error(404, API_ERRORS.unknownSymbol, API_ERROR_CODES.unknownSymbol, {
          equitiesUnavailable: market.equitiesUnavailable(),
        })
      : error(422, API_ERRORS.insufficientData, API_ERROR_CODES.insufficientData);
  } catch (err) {
    log.error('failed', err);
    return error(502, API_ERRORS.providerFailed, API_ERROR_CODES.provider);
  }
}
