import { z } from 'zod';
import { createLogger } from '@tcc/node-utils/logger';
import { withRoute } from '@/server/route';
import { API_ERROR_CODES, API_ERRORS } from '@tcc/config/api_routes';
import { OKX } from '@tcc/config/data_providers';
import { CANDLE_INTERVALS } from '@tcc/config/timeframes';
import { ASSET_SYMBOL_PATTERN } from '@tcc/config/subjects';
import { OkxDerivatives } from '@tcc/data';
import { getMarket } from '@/server/market';

export const dynamic = 'force-dynamic';

const log = createLogger('api:derivatives');

export const GET = withRoute('derivatives', 'read', handleGet);

const Query = z.object({
  symbol: z.string().trim().toUpperCase().regex(ASSET_SYMBOL_PATTERN),
  interval: z.enum(CANDLE_INTERVALS),
});

// One OKX client per server process; responses cached briefly so several panels share them.
const g = globalThis as unknown as {
  __tccOkx?: OkxDerivatives;
  __tccDerivCache?: Map<string, { at: number; body: unknown }>;
};
const okx = () => (g.__tccOkx ??= new OkxDerivatives());
const cache = () => (g.__tccDerivCache ??= new Map());

const error = (status: number, error: string, code: string) =>
  Response.json({ error, code }, { status });

/** Funding, open interest, basis and recent liquidations for a crypto asset's USDT perpetual. */
async function handleGet(request: Request) {
  const q = Query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!q.success) return error(400, API_ERRORS.invalidRequest, API_ERROR_CODES.invalid);
  const { symbol, interval } = q.data;
  const key = `${symbol}|${interval}`;
  const hit = cache().get(key);
  if (hit && Date.now() - hit.at < OKX.cacheMs) return Response.json(hit.body);

  try {
    const info = await getMarket().resolve(symbol);
    if (!info) return error(404, API_ERRORS.unknownSymbol, API_ERROR_CODES.unknownSymbol);
    if (info.assetClass !== 'crypto')
      return error(404, API_ERRORS.notCrypto, API_ERROR_CODES.notCrypto);
    const client = okx();
    if (!(await client.hasPerp(symbol)))
      return error(404, API_ERRORS.noPerp, API_ERROR_CODES.noPerp);
    const [funding, openInterest, basis, liquidations] = await Promise.all([
      client.funding(symbol),
      client.openInterest(symbol, interval),
      client.basis(symbol, interval),
      client.liquidations(symbol),
    ]);
    const body = {
      symbol,
      venue: client.venue,
      instrument: OkxDerivatives.instId(symbol),
      interval,
      funding,
      openInterest,
      basis,
      liquidations,
      fetchedAt: Date.now(),
    };
    cache().set(key, { at: Date.now(), body });
    return Response.json(body);
  } catch (err) {
    log.error('failed', err);
    return error(502, API_ERRORS.providerFailed, API_ERROR_CODES.provider);
  }
}
