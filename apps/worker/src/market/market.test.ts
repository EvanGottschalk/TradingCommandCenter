import { describe, expect, it } from 'vitest';
import { MinuteBarBuilder, TradeBatcher } from './aggregation';
import { parseAlpacaMessages } from './alpaca-feed';
import { parseCoinbaseTrades } from './coinbase-feed';

const MIN = 60_000;

describe('parseCoinbaseTrades', () => {
  it('reads update events oldest-first and skips snapshots', () => {
    const msg = {
      channel: 'market_trades',
      events: [
        {
          type: 'snapshot',
          trades: [{ product_id: 'BTC-USD', price: '1', size: '1', time: '2026-01-01T00:00:00Z' }],
        },
        {
          type: 'update',
          trades: [
            { product_id: 'BTC-USD', price: '101.5', size: '0.2', time: '2026-01-01T00:00:02Z' },
            { product_id: 'BTC-USD', price: '101', size: '0.1', time: '2026-01-01T00:00:01Z' },
          ],
        },
      ],
    };
    expect(parseCoinbaseTrades(JSON.stringify(msg))).toEqual([
      { providerSymbol: 'BTC-USD', price: 101, size: 0.1, ts: Date.UTC(2026, 0, 1, 0, 0, 1) },
      { providerSymbol: 'BTC-USD', price: 101.5, size: 0.2, ts: Date.UTC(2026, 0, 1, 0, 0, 2) },
    ]);
  });
  it('ignores other channels', () => {
    expect(parseCoinbaseTrades(JSON.stringify({ channel: 'heartbeats', events: [] }))).toEqual([]);
  });
});

describe('parseAlpacaMessages', () => {
  it('reads trades, auth success and errors', () => {
    const r = parseAlpacaMessages(
      JSON.stringify([
        { T: 'success', msg: 'authenticated' },
        { T: 't', S: 'AAPL', p: 190.5, s: 10, t: '2026-01-02T15:00:00Z' },
        { T: 'error', msg: 'auth failed' },
      ]),
    );
    expect(r.authenticated).toBe(true);
    expect(r.error).toBe('auth failed');
    expect(r.trades).toEqual([
      { providerSymbol: 'AAPL', price: 190.5, size: 10, ts: Date.UTC(2026, 0, 2, 15) },
    ]);
  });
});

describe('TradeBatcher', () => {
  it('summarizes trades per symbol and clears on flush', () => {
    const b = new TradeBatcher();
    b.add('BTC', 10, 1, 1000);
    b.add('BTC', 12, 2, 1200);
    b.add('BTC', 9, 1, 1100); // late trade: counts toward range/volume, not the last price
    b.add('ETH', 5, 1, 1000);
    expect(b.flush()).toEqual([
      { symbol: 'BTC', ts: 1200, price: 12, high: 12, low: 9, volume: 4, count: 3 },
      { symbol: 'ETH', ts: 1000, price: 5, high: 5, low: 5, volume: 1, count: 1 },
    ]);
    expect(b.flush()).toEqual([]);
  });
});

describe('MinuteBarBuilder', () => {
  it('never emits the first (partial) minute, then emits each closed minute', () => {
    const m = new MinuteBarBuilder();
    expect(m.add('BTC', 10, 1, 30_000)).toBeNull(); // joined mid-minute 0
    expect(m.add('BTC', 11, 1, MIN + 1)).toBeNull(); // minute 0 closes but was partial
    expect(m.add('BTC', 13, 1, MIN + 20_000)).toBeNull();
    expect(m.add('BTC', 12, 2, 2 * MIN)).toEqual({
      ts: MIN,
      open: 10,
      high: 13,
      low: 10,
      close: 13,
      volume: 2,
    });
  });
});
