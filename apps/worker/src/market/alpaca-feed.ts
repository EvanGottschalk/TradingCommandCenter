// Alpaca market data WebSocket (US equities, IEX feed). Requires ALPACA_API_KEY / ALPACA_API_SECRET.
// NOTE: not yet exercised against the live service (no keys configured as of 2026-12-13).
import { ALPACA } from '@tcc/config/data_providers';
import { createLogger } from '@tcc/node-utils/logger';
import { SocketFeed, type FeedEvents, type FeedTrade } from './socket-feed';

const log = createLogger('feed');

interface AlpacaMessage {
  T: string; // 'success' | 'error' | 't' (trade) | 'subscription' | …
  msg?: string;
  S?: string;
  p?: number;
  s?: number;
  t?: string;
}

export function parseAlpacaMessages(data: string): {
  trades: FeedTrade[];
  authenticated: boolean;
  error?: string;
} {
  const list = JSON.parse(data) as AlpacaMessage[];
  const trades: FeedTrade[] = [];
  let authenticated = false;
  let error: string | undefined;
  for (const m of Array.isArray(list) ? list : []) {
    if (m.T === 't' && m.S && m.p !== undefined && m.t) {
      const ts = Date.parse(m.t);
      if (Number.isFinite(ts)) trades.push({ providerSymbol: m.S, price: m.p, size: m.s ?? 0, ts });
    } else if (m.T === 'success' && m.msg === 'authenticated') {
      authenticated = true;
    } else if (m.T === 'error') {
      error = m.msg;
    }
  }
  return { trades, authenticated, error };
}

export class AlpacaFeed extends SocketFeed {
  constructor(
    events: FeedEvents,
    private readonly key: string,
    private readonly secret: string,
  ) {
    super(ALPACA.venue, events);
  }

  protected url() {
    return `${ALPACA.wsBase}/${ALPACA.feed}`;
  }

  protected override onOpen() {
    this.send({ action: 'auth', key: this.key, secret: this.secret });
  }

  protected sendSubscribe(symbols: string[]) {
    this.send({ action: 'subscribe', trades: symbols });
  }

  protected sendUnsubscribe(symbols: string[]) {
    this.send({ action: 'unsubscribe', trades: symbols });
  }

  protected handleMessage(data: string) {
    const { trades, authenticated, error } = parseAlpacaMessages(data);
    if (error) log.warn(String(error), undefined, { venue: this.venue });
    if (authenticated) this.ready();
    for (const t of trades) this.events.onTrade(t);
  }
}
