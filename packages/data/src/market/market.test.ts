import { describe, expect, it } from 'vitest';
import { parseAlpacaAssets, parseAlpacaBars } from './alpaca';
import { barsToFetch } from './candle-store';
import { coinbaseProductId, parseCoinbaseCandles, parseCoinbaseProducts } from './coinbase';
import { MarketDirectory, rankSymbols } from './directory';
import type { MarketDataProvider, SymbolInfo } from './types';

describe('MarketDirectory.resolve', () => {
  const info = (symbol: string, assetClass: 'crypto' | 'equity'): SymbolInfo => ({
    symbol,
    name: symbol,
    assetClass,
    venue: assetClass === 'crypto' ? 'coinbase' : 'alpaca',
    providerSymbol: symbol,
    quoteCurrency: 'USD',
  });
  const provider = (venue: string, list: SymbolInfo[]): MarketDataProvider => ({
    venue,
    available: () => true,
    listSymbols: async () => list,
    getCandles: async () => [],
  });

  it('keeps built-in group members in their group’s class', async () => {
    // META is in Mega-cap Tech (equity); a same-named crypto token must not match it.
    const cryptoOnly = new MarketDirectory([provider('coinbase', [info('META', 'crypto')])]);
    expect(await cryptoOnly.resolve('META')).toBeNull();
    const both = new MarketDirectory([
      provider('coinbase', [info('META', 'crypto'), info('BTC', 'crypto')]),
      provider('alpaca', [info('META', 'equity')]),
    ]);
    expect((await both.resolve('meta'))?.assetClass).toBe('equity');
    expect((await both.resolve('BTC'))?.assetClass).toBe('crypto');
  });

  it('uses the resolution order for symbols outside the built-in groups', async () => {
    const dir = new MarketDirectory([
      provider('alpaca', [info('ZZZ', 'equity')]),
      provider('coinbase', [info('ZZZ', 'crypto')]),
    ]);
    expect((await dir.resolve('ZZZ'))?.assetClass).toBe('crypto');
  });
});

describe('coinbase parsing', () => {
  it('converts newest-first string candles to ascending numbers', () => {
    const out = parseCoinbaseCandles([
      { start: '120', open: '2', high: '3', low: '1', close: '2.5', volume: '10' },
      { start: '60', open: '1', high: '2', low: '0.5', close: '2', volume: '5' },
    ]);
    expect(out).toEqual([
      { ts: 60_000, open: 1, high: 2, low: 0.5, close: 2, volume: 5 },
      { ts: 120_000, open: 2, high: 3, low: 1, close: 2.5, volume: 10 },
    ]);
  });

  it('keeps only online, tradable USD spot products', () => {
    const base = {
      quote_currency_id: 'USD',
      status: 'online',
      is_disabled: false,
      trading_disabled: false,
      product_type: 'SPOT',
    };
    const out = parseCoinbaseProducts([
      { ...base, product_id: 'BTC-USD', base_display_symbol: 'BTC', base_name: 'Bitcoin' },
      {
        ...base,
        product_id: 'BTC-USDC',
        base_display_symbol: 'BTC',
        base_name: 'Bitcoin',
        quote_currency_id: 'USDC',
      },
      {
        ...base,
        product_id: 'OLD-USD',
        base_display_symbol: 'OLD',
        base_name: 'Old',
        status: 'delisted',
      },
    ]);
    expect(out).toEqual([
      {
        symbol: 'BTC',
        name: 'Bitcoin',
        assetClass: 'crypto',
        venue: 'coinbase',
        providerSymbol: 'BTC-USD',
        quoteCurrency: 'USD',
      },
    ]);
    expect(coinbaseProductId('ETH')).toBe('ETH-USD');
  });
});

describe('alpaca parsing', () => {
  it('parses bars ascending', () => {
    const out = parseAlpacaBars([
      { t: '2026-01-02T15:00:00Z', o: 2, h: 3, l: 1, c: 2, v: 9 },
      { t: '2026-01-02T14:00:00Z', o: 1, h: 2, l: 1, c: 2, v: 8 },
    ]);
    expect(out.map((c) => c.ts)).toEqual([Date.UTC(2026, 0, 2, 14), Date.UTC(2026, 0, 2, 15)]);
  });
  it('keeps active tradable US equities', () => {
    const out = parseAlpacaAssets([
      { symbol: 'AAPL', name: 'Apple', status: 'active', tradable: true, class: 'us_equity' },
      { symbol: 'X', name: 'X', status: 'inactive', tradable: true, class: 'us_equity' },
      { symbol: 'BTC/USD', name: 'BTC', status: 'active', tradable: true, class: 'crypto' },
    ]);
    expect(out.map((s) => s.symbol)).toEqual(['AAPL']);
  });
});

describe('rankSymbols', () => {
  const s = (
    symbol: string,
    name: string,
    assetClass: SymbolInfo['assetClass'] = 'crypto',
  ): SymbolInfo => ({
    symbol,
    name,
    assetClass,
    venue: 'v',
    providerSymbol: symbol,
    quoteCurrency: 'USD',
  });
  const list = [
    s('BTC', 'Bitcoin'),
    s('BCH', 'Bitcoin Cash'),
    s('WBTC', 'Wrapped Bitcoin'),
    s('ETH', 'Ethereum'),
  ];

  it('ranks exact, prefix, name, then substring matches', () => {
    expect(rankSymbols(list, 'btc', 10).map((x) => x.symbol)).toEqual(['BTC', 'WBTC']);
    expect(rankSymbols(list, 'bitcoin', 10).map((x) => x.symbol)).toEqual(['BCH', 'BTC', 'WBTC']);
    expect(rankSymbols(list, 'b', 2).map((x) => x.symbol)).toEqual(['BCH', 'BTC']);
  });
  it('returns nothing for an empty query', () => {
    expect(rankSymbols(list, '  ', 10)).toEqual([]);
  });
});

describe('barsToFetch', () => {
  const H = 3_600_000;
  const bars = (n: number, lastTs: number) =>
    Array.from({ length: n }, (_, i) => ({
      ts: lastTs - (n - 1 - i) * H,
      open: 1,
      high: 1,
      low: 1,
      close: 1,
      volume: 1,
    }));
  const now = 100 * H + 123;

  it('fetches everything when too little is stored', () => {
    expect(barsToFetch(bars(10, 100 * H), '1h', 500, now)).toBe(500);
  });
  it('fetches just the tail when up to date', () => {
    expect(barsToFetch(bars(500, 100 * H), '1h', 500, now)).toBe(2);
  });
  it('fetches the gap plus the tail when behind', () => {
    expect(barsToFetch(bars(500, 95 * H), '1h', 500, now)).toBe(7);
  });
});
