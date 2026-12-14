import type { Candle } from '@tcc/core';
import type { AssetClass } from '@tcc/config/assets';
import type { CandleInterval } from '@tcc/config/timeframes';

/** A tradable symbol a provider can serve. */
export interface SymbolInfo {
  /** TCC symbol as users type it, e.g. "BTC", "AAPL". */
  symbol: string;
  name: string;
  assetClass: AssetClass;
  /** Provider that serves it (price of record), e.g. "coinbase". */
  venue: string;
  /** The provider's own id, e.g. "BTC-USD". */
  providerSymbol: string;
  quoteCurrency: string;
}

export interface CandleRequest {
  /** Number of most recent bars wanted. */
  limit: number;
  /** Fetch bars up to this time (epoch ms). Default: now. */
  endMs?: number;
}

/** REST side of a market data provider (history + reference data). */
export interface MarketDataProvider {
  readonly venue: string;
  /** False when the provider needs credentials that aren't configured. */
  available(): boolean;
  listSymbols(): Promise<SymbolInfo[]>;
  /** Most recent `limit` bars ending at `endMs`, ascending by time. */
  getCandles(
    providerSymbol: string,
    interval: CandleInterval,
    req: CandleRequest,
  ): Promise<Candle[]>;
}

export class ProviderError extends Error {
  constructor(
    readonly venue: string,
    message: string,
    readonly status?: number,
  ) {
    super(`[${venue}] ${message}`);
    this.name = 'ProviderError';
  }
}
