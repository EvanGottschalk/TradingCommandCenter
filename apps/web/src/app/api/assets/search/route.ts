import { createLogger } from '@tcc/node-utils/logger';
import { API_ERRORS } from '@tcc/config/api_routes';
import { withRoute } from '@/server/route';
import { getMarket } from '@/server/market';

export const dynamic = 'force-dynamic';

const log = createLogger('api:assets');

export const GET = withRoute('assets/search', 'read', handleGet);

async function handleGet(request: Request) {
  const q = new URL(request.url).searchParams.get('q') ?? '';
  const market = getMarket();
  try {
    const results = await market.search(q);
    return Response.json({
      results: results.map(({ symbol, name, assetClass, venue }) => ({
        symbol,
        name,
        assetClass,
        venue,
      })),
      equitiesUnavailable: market.equitiesUnavailable(),
    });
  } catch (err) {
    log.error('search failed', err);
    return Response.json({ error: API_ERRORS.providerFailed }, { status: 502 });
  }
}
