import { z } from 'zod';
import { createLogger } from '@tcc/node-utils/logger';
import { withRoute } from '@/server/route';
import { API_ERROR_CODES, API_ERRORS } from '@tcc/config/api_routes';
import { MARKET_DATA } from '@tcc/config/data_providers';
import { CANDLE_INTERVALS } from '@tcc/config/timeframes';
import { ASSET_SYMBOL_PATTERN } from '@tcc/config/subjects';
import { loadHistory, type SymbolInfo } from '@tcc/data';
import { getDb } from '@/server/db';
import { getMarket } from '@/server/market';

export const dynamic = 'force-dynamic';

const log = createLogger('api:candles');

export const GET = withRoute('candles', 'read', handleGet);

const Query = z.object({
  symbol: z.string().trim().toUpperCase().regex(ASSET_SYMBOL_PATTERN),
  interval: z.enum(CANDLE_INTERVALS),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .max(MARKET_DATA.maxHistoryBars)
    .default(MARKET_DATA.historyBars),
});

const providerFailed = () =>
  Response.json(
    { error: API_ERRORS.providerFailed, code: API_ERROR_CODES.provider },
    { status: 502 },
  );

async function handleGet(request: Request) {
  const q = Query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!q.success) {
    return Response.json(
      { error: API_ERRORS.invalidRequest, code: API_ERROR_CODES.invalid },
      { status: 400 },
    );
  }
  const market = getMarket();
  let info: SymbolInfo | null;
  try {
    info = await market.resolve(q.data.symbol);
  } catch (err) {
    log.error('symbol lookup failed', err);
    return providerFailed();
  }
  if (!info) {
    return Response.json(
      {
        error: API_ERRORS.unknownSymbol,
        code: API_ERROR_CODES.unknownSymbol,
        equitiesUnavailable: market.equitiesUnavailable(),
      },
      { status: 404 },
    );
  }
  const provider = market.provider(info.venue);
  if (!provider) return providerFailed();
  try {
    const result = await loadHistory(
      getDb()?.db ?? null,
      provider,
      info,
      q.data.interval,
      q.data.limit,
    );
    return Response.json({
      symbol: info.symbol,
      name: info.name,
      assetClass: info.assetClass,
      venue: info.venue,
      interval: q.data.interval,
      candles: result.candles,
      stale: result.stale,
    });
  } catch (err) {
    log.error('history failed', err);
    return providerFailed();
  }
}
