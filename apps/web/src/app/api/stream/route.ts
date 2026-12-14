// Server-sent events: live trade batches for the requested symbols, plus feed status.
// One stream per browser window carries every symbol that window's panels watch.
import { STREAM_EVENTS } from '@tcc/config/api_routes';
import { MARKET_DATA } from '@tcc/config/data_providers';
import { ASSET_SYMBOL_PATTERN } from '@tcc/config/subjects';
import { LIVE_KEYS, type SymbolInfo } from '@tcc/data';
import { getLiveHub } from '@/server/live-hub';
import { getMarket } from '@/server/market';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const requested = (new URL(request.url).searchParams.get('symbols') ?? '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((s) => ASSET_SYMBOL_PATTERN.test(s))
    .slice(0, MARKET_DATA.streamMaxSymbols);

  const market = getMarket();
  const resolved = (
    await Promise.all(requested.map((s) => market.resolve(s).catch(() => null)))
  ).filter((x): x is SymbolInfo => x !== null);
  const hub = getLiveHub();
  const encoder = new TextEncoder();
  const cleanups: (() => void)[] = [];

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (text: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          closed = true;
        }
      };
      const event = (name: string, data: unknown) =>
        send(`event: ${name}\ndata: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`);

      send(`retry: ${MARKET_DATA.sseReconnectMs}\n\n`);
      event(
        STREAM_EVENTS.symbols,
        resolved.map(({ symbol, venue }) => ({ symbol, venue })),
      );

      const venues = [...new Set(resolved.map((r) => r.venue))];
      if (!hub) {
        venues.forEach((venue) => event(STREAM_EVENTS.status, { venue, connected: false }));
      } else {
        for (const info of resolved) {
          cleanups.push(hub.want(info));
          cleanups.push(
            hub.listen(LIVE_KEYS.trades(info.symbol), (m) => event(STREAM_EVENTS.trades, m)),
          );
        }
        cleanups.push(
          hub.listen(LIVE_KEYS.status, (m) => {
            const s = JSON.parse(m) as { venue: string };
            if (venues.includes(s.venue)) event(STREAM_EVENTS.status, m);
          }),
        );
        for (const venue of venues) {
          const s = await hub.status(venue);
          event(STREAM_EVENTS.status, s ?? { venue, connected: false });
        }
      }

      const heartbeat = setInterval(() => send(`: ping\n\n`), MARKET_DATA.sseHeartbeatMs);
      cleanups.push(() => clearInterval(heartbeat));
      request.signal.addEventListener('abort', () => {
        closed = true;
        cleanups.forEach((c) => c());
        cleanups.length = 0;
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
    cancel() {
      cleanups.forEach((c) => c());
      cleanups.length = 0;
    },
  });

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
    },
  });
}
