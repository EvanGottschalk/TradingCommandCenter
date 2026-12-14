// Coinbase Advanced Trade WebSocket: public `market_trades` channel (no key needed).
import { COINBASE } from '@tcc/config/data_providers';
import { SocketFeed, type FeedTrade } from './socket-feed';

interface TradesMessage {
  channel: string;
  events?: {
    type: string; // 'snapshot' | 'update'
    trades?: { product_id: string; price: string; size: string; time: string }[];
  }[];
}

/** Live trades from a Coinbase message. Snapshots (recent history) are skipped: REST covers it. */
export function parseCoinbaseTrades(data: string): FeedTrade[] {
  const msg = JSON.parse(data) as TradesMessage;
  if (msg.channel !== COINBASE.tradesChannel) return [];
  const out: FeedTrade[] = [];
  for (const ev of msg.events ?? []) {
    if (ev.type !== 'update') continue;
    for (const t of ev.trades ?? []) {
      const trade = {
        providerSymbol: t.product_id,
        price: Number(t.price),
        size: Number(t.size),
        ts: Date.parse(t.time),
      };
      if (Number.isFinite(trade.price) && Number.isFinite(trade.ts)) out.push(trade);
    }
  }
  // Coinbase lists a message's trades newest-first.
  return out.sort((a, b) => a.ts - b.ts);
}

export class CoinbaseFeed extends SocketFeed {
  private heartbeats = false;

  protected url() {
    return COINBASE.wsUrl;
  }

  protected override onOpen() {
    this.heartbeats = false;
    this.ready();
  }

  protected sendSubscribe(productIds: string[]) {
    if (!this.heartbeats) {
      // Heartbeats keep the connection alive (and the idle timer quiet) when products are quiet.
      this.send({ type: 'subscribe', channel: COINBASE.heartbeatChannel, product_ids: productIds });
      this.heartbeats = true;
    }
    this.send({ type: 'subscribe', channel: COINBASE.tradesChannel, product_ids: productIds });
  }

  protected sendUnsubscribe(productIds: string[]) {
    this.send({ type: 'unsubscribe', channel: COINBASE.tradesChannel, product_ids: productIds });
  }

  protected handleMessage(data: string) {
    for (const t of parseCoinbaseTrades(data)) this.events.onTrade(t);
  }
}
