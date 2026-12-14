// Turns individual trades into (a) short TradeBatches for publishing and (b) closed 1m bars.
import { applyTradeBatch, type Candle, type TradeBatch } from '@tcc/core';
import { INTERVAL_SECONDS } from '@tcc/config/timeframes';

const MINUTE_SEC = INTERVAL_SECONDS['1m'];

/** Accumulates trades per symbol between publishes. */
export class TradeBatcher {
  private pending = new Map<string, TradeBatch>();

  add(symbol: string, price: number, size: number, ts: number): void {
    const b = this.pending.get(symbol);
    if (!b) {
      this.pending.set(symbol, {
        symbol,
        ts,
        price,
        high: price,
        low: price,
        volume: size,
        count: 1,
      });
      return;
    }
    b.high = Math.max(b.high, price);
    b.low = Math.min(b.low, price);
    b.volume += size;
    b.count += 1;
    if (ts >= b.ts) {
      b.ts = ts;
      b.price = price;
    }
  }

  /** Everything accumulated since the last flush. */
  flush(): TradeBatch[] {
    const out = [...this.pending.values()];
    this.pending.clear();
    return out;
  }
}

/**
 * Builds 1-minute bars from trades. `add` returns a bar when a minute closes. The first minute a
 * symbol is seen is never returned: the feed started mid-minute, so that bar would be incomplete.
 */
export class MinuteBarBuilder {
  private bars = new Map<string, { bar: Candle; complete: boolean }>();

  add(symbol: string, price: number, size: number, ts: number): Candle | null {
    const cur = this.bars.get(symbol);
    const r = applyTradeBatch(
      cur?.bar,
      { symbol, ts, price, high: price, low: price, volume: size, count: 1 },
      MINUTE_SEC,
    );
    if (!r) return null; // Late trade for an already-closed minute
    if (!r.isNew) {
      cur!.bar = r.bar;
      return null;
    }
    // A new minute: it's complete if we already had a bar (we saw its whole minute).
    this.bars.set(symbol, { bar: r.bar, complete: cur !== undefined });
    return cur?.complete ? cur.bar : null;
  }

  /** Drop symbols no longer streamed (so a later restart doesn't save a gap-spanning bar). */
  retain(symbols: Set<string>): void {
    for (const s of this.bars.keys()) if (!symbols.has(s)) this.bars.delete(s);
  }
}
