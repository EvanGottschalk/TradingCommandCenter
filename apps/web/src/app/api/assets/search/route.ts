import { API_ERRORS } from '@tcc/config/api_routes';
import { getMarket } from '@/server/market';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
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
    console.error('[api/assets/search] failed', err);
    return Response.json({ error: API_ERRORS.providerFailed }, { status: 502 });
  }
}
