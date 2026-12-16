import { z } from 'zod';
import { createLogger } from '@tcc/node-utils/logger';
import { withRoute } from '@/server/route';
import { API_ERROR_CODES, API_ERRORS } from '@tcc/config/api_routes';
import { FORECAST, FORECAST_QUESTIONS } from '@tcc/config/forecast';
import { ASSET_SYMBOL_PATTERN } from '@tcc/config/subjects';
import { buildForecastResponse } from '@tcc/data';
import { getDb } from '@/server/db';
import { getMarket } from '@/server/market';
import { cached } from '@/server/ttl-cache';

export const dynamic = 'force-dynamic';

const log = createLogger('api:forecast');

export const GET = withRoute('forecast', 'compute', handleGet);

const HOUR_MS = 3_600_000;
const price = z.coerce.number().positive().finite().optional();
const Query = z.object({
  symbol: z.string().trim().toUpperCase().regex(ASSET_SYMBOL_PATTERN),
  q: z.enum(FORECAST_QUESTIONS),
  lower: price,
  upper: price,
  horizonH: z.coerce
    .number()
    .min(FORECAST.minHorizonMs / HOUR_MS)
    .max(FORECAST.maxHorizonMs / HOUR_MS),
});

const error = (status: number, error: string, code: string, extra?: object) =>
  Response.json({ error, code, ...extra }, { status });

/** One Q1–Q4 forecast (levels as absolute prices). Memoized per inputs for FORECAST.cacheMs. */
async function handleGet(request: Request) {
  const q = Query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!q.success) return error(400, API_ERRORS.invalidRequest, API_ERROR_CODES.invalid);
  const { symbol, q: question, lower, upper, horizonH } = q.data;
  const req = {
    question,
    lower: lower ?? null,
    upper: upper ?? null,
    horizonMs: Math.round(horizonH * HOUR_MS),
  };
  const market = getMarket();
  try {
    const outcome = await cached(
      `forecast|${symbol}|${question}|${req.lower}|${req.upper}|${req.horizonMs}`,
      FORECAST.cacheMs,
      () => buildForecastResponse({ market, db: getDb()?.db ?? null }, symbol, req),
    );
    if (outcome.ok) return Response.json(outcome.body);
    switch (outcome.reason) {
      case 'unknown':
        return error(404, API_ERRORS.unknownSymbol, API_ERROR_CODES.unknownSymbol, {
          equitiesUnavailable: market.equitiesUnavailable(),
        });
      case 'insufficientData':
        return error(422, API_ERRORS.insufficientData, API_ERROR_CODES.insufficientData);
      case 'levels':
        return error(422, API_ERRORS.forecastLevels, API_ERROR_CODES.levels);
      case 'horizon':
        return error(422, API_ERRORS.forecastHorizon, API_ERROR_CODES.horizon);
      case 'noSession':
        return error(422, API_ERRORS.forecastNoSession, API_ERROR_CODES.noSession);
    }
  } catch (err) {
    log.error('failed', err);
    return error(502, API_ERRORS.providerFailed, API_ERROR_CODES.provider);
  }
}
