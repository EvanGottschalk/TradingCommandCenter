// Crypto derivatives from OKX's public API (no key): funding, open interest, basis, liquidations.
// Used by the worker (derivatives score component) and the web (Derivatives panel).
import { OKX } from '@tcc/config/data_providers';
import type { CandleInterval } from '@tcc/config/timeframes';
import { getJson } from '../market/http';
import { ProviderError } from '../market/types';

interface OkxResponse<T> {
  code: string;
  msg: string;
  data: T;
}

interface OkxInstrument {
  instId: string;
  ctVal: string; // Contract size, in ctValCcy
  ctValCcy: string;
  state: string;
}

export interface FundingPoint {
  ts: number; // Settlement time (ms)
  rate: number; // Per OKX.fundingBaseHours (normalized)
}

export interface FundingInfo {
  /** Rate for the period now running (predicted), normalized like the history. */
  current: number;
  nextFundingTime: number;
  /** Hours between settlements for this perp. */
  intervalHours: number;
  history: FundingPoint[]; // Ascending
}

export interface OpenInterestPoint {
  ts: number;
  contracts: number;
  coins: number;
  usd: number;
}

export interface BasisPoint {
  ts: number;
  /** Perp mark price vs index, as a fraction (0.001 = 0.1% premium). */
  basis: number;
}

export interface Liquidation {
  ts: number;
  /** Which positions were liquidated. */
  side: 'long' | 'short';
  coins: number;
  price: number;
  usd: number;
}

const HOUR_MS = 3_600_000;

export class OkxDerivatives {
  readonly venue = OKX.venue;
  private instruments: { at: number; map: Map<string, OkxInstrument> } | null = null;
  private loading: Promise<Map<string, OkxInstrument>> | null = null;

  private async get<T>(path: string): Promise<T> {
    const res = await getJson<OkxResponse<T>>(this.venue, `${OKX.restBase}/${path}`);
    if (res.code !== OKX.okCode) throw new ProviderError(this.venue, `${res.code}: ${res.msg}`);
    return res.data;
  }

  static instId(symbol: string) {
    return `${symbol.toUpperCase()}${OKX.swapSuffix}`;
  }

  /** Live USDT perpetuals by instrument id (cached). */
  async perps(): Promise<Map<string, OkxInstrument>> {
    if (this.instruments && Date.now() - this.instruments.at < OKX.instrumentsCacheMs)
      return this.instruments.map;
    this.loading ??= this.get<OkxInstrument[]>(`public/instruments?instType=${OKX.instType}`)
      .then((list) => {
        const map = new Map(
          list.filter((i) => i.state === OKX.liveState).map((i) => [i.instId, i] as const),
        );
        this.instruments = { at: Date.now(), map };
        return map;
      })
      .finally(() => {
        this.loading = null;
      });
    return this.loading;
  }

  /** True when `symbol` (a crypto base like BTC) has a live USDT perpetual. */
  async hasPerp(symbol: string): Promise<boolean> {
    return (await this.perps()).has(OkxDerivatives.instId(symbol));
  }

  async funding(symbol: string): Promise<FundingInfo> {
    const instId = OkxDerivatives.instId(symbol);
    const [current, history] = await Promise.all([
      this.get<{ fundingRate: string; fundingTime: string; nextFundingTime: string }[]>(
        `public/funding-rate?instId=${instId}`,
      ),
      this.get<{ fundingRate: string; realizedRate?: string; fundingTime: string }[]>(
        `public/funding-rate-history?instId=${instId}&limit=${OKX.historyLimit}`,
      ),
    ]);
    const settled = history
      .map((h) => ({ ts: Number(h.fundingTime), rate: Number(h.realizedRate || h.fundingRate) }))
      .filter((p) => Number.isFinite(p.ts) && Number.isFinite(p.rate))
      .sort((a, b) => a.ts - b.ts);
    const cur = current[0];
    const fundingTime = Number(cur?.fundingTime);
    const next = Number(cur?.nextFundingTime);
    // Settlement interval: from the current/next times, else from the history spacing.
    let intervalMs = next - fundingTime;
    if (!(intervalMs > 0) && settled.length > 1)
      intervalMs = settled[settled.length - 1]!.ts - settled[settled.length - 2]!.ts;
    const intervalHours = intervalMs > 0 ? intervalMs / HOUR_MS : OKX.fundingBaseHours;
    const scale = OKX.fundingBaseHours / intervalHours;
    return {
      current: Number(cur?.fundingRate) * scale,
      nextFundingTime: Number.isFinite(fundingTime) ? fundingTime : NaN,
      intervalHours,
      history: settled.map((p) => ({ ts: p.ts, rate: p.rate * scale })),
    };
  }

  async openInterest(symbol: string, interval: CandleInterval): Promise<OpenInterestPoint[]> {
    const period = OKX.oiPeriod[interval];
    if (!period) return [];
    const rows = await this.get<string[][]>(
      `rubik/stat/contracts/open-interest-history?instId=${OkxDerivatives.instId(symbol)}` +
        `&period=${period}&limit=${OKX.historyLimit}`,
    );
    return rows
      .map((r) => ({
        ts: Number(r[0]),
        contracts: Number(r[1]),
        coins: Number(r[2]),
        usd: Number(r[3]),
      }))
      .filter((p) => Number.isFinite(p.ts) && Number.isFinite(p.usd))
      .sort((a, b) => a.ts - b.ts);
  }

  /** Perp mark price vs spot index on each bar (close vs close). */
  async basis(symbol: string, interval: CandleInterval): Promise<BasisPoint[]> {
    const bar = OKX.bar[interval];
    if (!bar) return [];
    const base = symbol.toUpperCase();
    const [mark, index] = await Promise.all([
      this.get<string[][]>(
        `market/mark-price-candles?instId=${OkxDerivatives.instId(base)}&bar=${bar}&limit=${OKX.historyLimit}`,
      ),
      this.get<string[][]>(
        `market/index-candles?instId=${base}${OKX.indexSuffix}&bar=${bar}&limit=${OKX.historyLimit}`,
      ),
    ]);
    const indexClose = new Map(index.map((r) => [Number(r[0]), Number(r[4])]));
    return mark
      .map((r) => {
        const ts = Number(r[0]);
        const idx = indexClose.get(ts);
        return { ts, basis: idx ? Number(r[4]) / idx - 1 : NaN };
      })
      .filter((p) => Number.isFinite(p.basis))
      .sort((a, b) => a.ts - b.ts);
  }

  async liquidations(symbol: string): Promise<Liquidation[]> {
    const instId = OkxDerivatives.instId(symbol);
    const ctVal = Number((await this.perps()).get(instId)?.ctVal ?? NaN);
    const rows = await this.get<
      { details: { side: string; posSide: string; sz: string; bkPx: string; ts: string }[] }[]
    >(
      `public/liquidation-orders?instType=${OKX.instType}&uly=${symbol.toUpperCase()}${OKX.indexSuffix}` +
        `&state=filled&limit=${OKX.liquidationLimit}`,
    );
    const out: Liquidation[] = [];
    for (const r of rows) {
      for (const d of r.details ?? []) {
        const price = Number(d.bkPx);
        const coins = Number(d.sz) * (Number.isFinite(ctVal) ? ctVal : 1);
        const ts = Number(d.ts);
        if (!Number.isFinite(price) || !Number.isFinite(coins) || !Number.isFinite(ts)) continue;
        // A liquidated long is closed by a sell; a liquidated short by a buy.
        const side =
          d.posSide === 'long' || (d.posSide !== 'short' && d.side === 'sell') ? 'long' : 'short';
        out.push({ ts, side, coins, price, usd: coins * price });
      }
    }
    return out.sort((a, b) => b.ts - a.ts);
  }
}
