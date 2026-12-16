// Base for a provider WebSocket that streams trades for a changing set of symbols.
// Handles connect, resubscribe-on-reconnect, exponential backoff and idle detection.
import { MARKET_DATA } from '@tcc/config/data_providers';
import { createLogger } from '@tcc/node-utils/logger';

const log = createLogger('feed');

export interface FeedTrade {
  /** Provider symbol, e.g. "BTC-USD" or "AAPL". */
  providerSymbol: string;
  price: number;
  size: number;
  /** Trade time, epoch ms. */
  ts: number;
}

export interface FeedEvents {
  onTrade: (trade: FeedTrade) => void;
  onStatus: (connected: boolean) => void;
}

export abstract class SocketFeed {
  protected ws: WebSocket | null = null;
  protected subscribed = new Set<string>();
  private wanted = new Set<string>();
  private backoffMs: number = MARKET_DATA.reconnectMinMs;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  private connected = false;

  constructor(
    readonly venue: string,
    protected readonly events: FeedEvents,
  ) {}

  protected abstract url(): string;
  /** Called once the socket is open (and authenticated, for feeds that need it). */
  protected abstract sendSubscribe(symbols: string[]): void;
  protected abstract sendUnsubscribe(symbols: string[]): void;
  /** Handle one raw message; call `this.ready()` when the feed can accept subscriptions. */
  protected abstract handleMessage(data: string): void;
  /** Feeds that need a login first override this to send it; default is ready on open. */
  protected onOpen(): void {
    this.ready();
  }

  /** Make the feed stream exactly `symbols` (connects/disconnects as needed). */
  setSymbols(symbols: Iterable<string>): void {
    this.wanted = new Set(symbols);
    if (this.wanted.size === 0) {
      this.close();
      return;
    }
    if (!this.ws && !this.reconnectTimer) this.connect();
    else if (this.connected) this.syncSubscriptions();
  }

  stop(): void {
    this.stopped = true;
    this.close();
  }

  protected ready(): void {
    this.setConnected(true);
    this.backoffMs = MARKET_DATA.reconnectMinMs;
    this.subscribed.clear();
    this.syncSubscriptions();
  }

  private syncSubscriptions(): void {
    const add = [...this.wanted].filter((s) => !this.subscribed.has(s));
    const remove = [...this.subscribed].filter((s) => !this.wanted.has(s));
    if (add.length) this.sendSubscribe(add);
    if (remove.length) this.sendUnsubscribe(remove);
    add.forEach((s) => this.subscribed.add(s));
    remove.forEach((s) => this.subscribed.delete(s));
  }

  protected send(msg: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  private connect(): void {
    this.reconnectTimer = null;
    if (this.stopped || this.wanted.size === 0) return;
    const ws = new WebSocket(this.url());
    this.ws = ws;
    ws.onopen = () => {
      this.touch();
      this.onOpen();
    };
    ws.onmessage = (m) => {
      this.touch();
      try {
        this.handleMessage(String(m.data));
      } catch (err) {
        log.warn('bad message', err, { venue: this.venue });
      }
    };
    ws.onerror = () => {
      // onclose follows and schedules the reconnect.
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.setConnected(false);
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect(): void {
    this.clearIdle();
    if (this.stopped || this.wanted.size === 0 || this.reconnectTimer) return;
    const delay = this.backoffMs;
    this.backoffMs = Math.min(this.backoffMs * 2, MARKET_DATA.reconnectMaxMs);
    log.info(`disconnected; reconnecting in ${delay}ms`, { venue: this.venue });
    this.reconnectTimer = setTimeout(() => this.connect(), delay);
  }

  /** Reset the idle timer: a silent socket is presumed dead and replaced. */
  private touch(): void {
    this.clearIdle();
    this.idleTimer = setTimeout(() => {
      log.info('idle; reconnecting', { venue: this.venue });
      this.ws?.close();
    }, MARKET_DATA.socketIdleTimeoutMs);
  }

  private clearIdle(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
  }

  private close(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.clearIdle();
    const ws = this.ws;
    this.ws = null;
    this.subscribed.clear();
    ws?.close();
    this.setConnected(false);
  }

  private setConnected(connected: boolean): void {
    if (connected === this.connected) return;
    this.connected = connected;
    this.events.onStatus(connected);
  }
}
