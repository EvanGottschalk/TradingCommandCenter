import { afterEach, describe, expect, it, vi } from 'vitest';
import { OKX } from '@tcc/config/data_providers';
import { OkxDerivatives } from './okx';

const HOUR = 3_600_000;

/** Stub fetch: the first route whose key appears in the URL answers with OKX's envelope. */
function stubOkx(routes: Record<string, unknown>) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const hit = Object.entries(routes).find(([k]) => url.includes(k));
      if (!hit) return new Response('{}', { status: 404 });
      return new Response(JSON.stringify({ code: OKX.okCode, msg: '', data: hit[1] }), {
        status: 200,
      });
    }),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('OKX derivatives parsing', () => {
  it('builds instrument ids', () => {
    expect(OkxDerivatives.instId('btc')).toBe(`BTC${OKX.swapSuffix}`);
  });

  it('normalizes 4h funding to the 8h base and sorts history ascending', async () => {
    const t0 = 1_700_000_000_000;
    stubOkx({
      'funding-rate-history': [
        { fundingRate: '0.0002', realizedRate: '0.0001', fundingTime: String(t0) },
        { fundingRate: '0.0001', realizedRate: '0.0003', fundingTime: String(t0 - 4 * HOUR) },
      ],
      'public/funding-rate': [
        {
          fundingRate: '0.0002',
          fundingTime: String(t0 + 4 * HOUR),
          nextFundingTime: String(t0 + 8 * HOUR),
        },
      ],
    });
    const f = await new OkxDerivatives().funding('BTC');
    const scale = OKX.fundingBaseHours / 4;
    expect(f.intervalHours).toBe(4);
    expect(f.current).toBeCloseTo(0.0002 * scale);
    expect(f.nextFundingTime).toBe(t0 + 4 * HOUR);
    expect(f.history.map((p) => p.ts)).toEqual([t0 - 4 * HOUR, t0]);
    expect(f.history[0]!.rate).toBeCloseTo(0.0003 * scale); // Realized rate preferred
  });

  it('pairs mark and index closes into basis', async () => {
    stubOkx({
      'mark-price-candles': [
        ['2000', '0', '0', '0', '101'],
        ['1000', '0', '0', '0', '99'],
        ['3000', '0', '0', '0', '50'], // No index bar: dropped
      ],
      'index-candles': [
        ['1000', '0', '0', '0', '100'],
        ['2000', '0', '0', '0', '100'],
      ],
    });
    const b = await new OkxDerivatives().basis('ETH', '1h');
    expect(b.map((p) => p.ts)).toEqual([1000, 2000]);
    expect(b[0]!.basis).toBeCloseTo(-0.01);
    expect(b[1]!.basis).toBeCloseTo(0.01);
  });

  it('sizes liquidations with the contract value and names the liquidated side', async () => {
    stubOkx({
      'public/instruments': [
        { instId: `SOL${OKX.swapSuffix}`, ctVal: '1', ctValCcy: 'SOL', state: OKX.liveState },
      ],
      'liquidation-orders': [
        {
          details: [
            { side: 'sell', posSide: 'long', sz: '10', bkPx: '100', ts: '1000' },
            { side: 'buy', posSide: 'net', sz: '2', bkPx: '110', ts: '2000' },
          ],
        },
      ],
    });
    const l = await new OkxDerivatives().liquidations('SOL');
    expect(l).toEqual([
      { ts: 2000, side: 'short', coins: 2, price: 110, usd: 220 },
      { ts: 1000, side: 'long', coins: 10, price: 100, usd: 1000 },
    ]);
  });
});
