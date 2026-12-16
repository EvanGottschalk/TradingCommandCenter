// Which provider serves which symbol, and symbol search for the subject picker.
import { ALPACA, MARKET_DATA, SYMBOL_RESOLUTION_ORDER } from '@tcc/config/data_providers';
import { DEFAULT_GROUPS } from '@tcc/config/assets';
import type { MarketDataProvider, SymbolInfo } from './types';
import { createLogger } from '@tcc/node-utils/logger';

const log = createLogger('market');

/** Built-in group members → the provider class they belong to. */
const HOME_CLASS = new Map<string, string>(
  DEFAULT_GROUPS.flatMap((g) => g.members.map((m) => [m.toUpperCase(), g.memberClass] as const)),
);

/** Rank symbols for a query: exact symbol, then symbol prefix, then name/symbol substring. */
export function rankSymbols(list: readonly SymbolInfo[], query: string, max: number): SymbolInfo[] {
  const q = query.trim().toUpperCase();
  if (!q) return [];
  const scored: { s: SymbolInfo; rank: number }[] = [];
  for (const s of list) {
    const sym = s.symbol.toUpperCase();
    const name = s.name.toUpperCase();
    let rank = -1;
    if (sym === q) rank = 0;
    else if (sym.startsWith(q)) rank = 1;
    else if (name.startsWith(q)) rank = 2;
    else if (sym.includes(q) || name.includes(q)) rank = 3;
    if (rank >= 0) scored.push({ s, rank });
  }
  const classOrder = (s: SymbolInfo) =>
    (SYMBOL_RESOLUTION_ORDER as readonly string[]).indexOf(s.assetClass);
  scored.sort(
    (a, b) =>
      a.rank - b.rank ||
      a.s.symbol.length - b.s.symbol.length ||
      classOrder(a.s) - classOrder(b.s) ||
      a.s.symbol.localeCompare(b.s.symbol),
  );
  return scored.slice(0, max).map((x) => x.s);
}

export class MarketDirectory {
  private cache: { at: number; list: SymbolInfo[] } | null = null;
  private loading: Promise<SymbolInfo[]> | null = null;

  constructor(private readonly providers: readonly MarketDataProvider[]) {}

  provider(venue: string): MarketDataProvider | undefined {
    return this.providers.find((p) => p.venue === venue && p.available());
  }

  /** True when no configured provider serves equities (so the UI can explain why). */
  equitiesUnavailable(): boolean {
    return !this.providers.some((p) => p.available() && p.venue === ALPACA.venue);
  }

  /** All symbols from configured providers (cached; a failing provider is skipped). */
  async symbols(): Promise<SymbolInfo[]> {
    if (this.cache && Date.now() - this.cache.at < MARKET_DATA.symbolListCacheMs)
      return this.cache.list;
    this.loading ??= (async () => {
      const usable = this.providers.filter((p) => p.available());
      const results = await Promise.allSettled(usable.map((p) => p.listSymbols()));
      const list = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
      results.forEach((r, i) => {
        if (r.status === 'rejected') log.warn(`${usable[i]!.venue} symbols failed`, r.reason);
      });
      // Only cache a complete answer, so a transient failure is retried on the next call.
      if (results.every((r) => r.status === 'fulfilled')) this.cache = { at: Date.now(), list };
      return list;
    })().finally(() => {
      this.loading = null;
    });
    return this.loading;
  }

  /**
   * Resolve a bare symbol ("BTC", "AAPL") in SYMBOL_RESOLUTION_ORDER. A member of a built-in
   * group resolves only within that group's class (META is Meta Platforms, never a crypto token).
   */
  async resolve(symbol: string): Promise<SymbolInfo | null> {
    const upper = symbol.trim().toUpperCase();
    const list = await this.symbols();
    const home = HOME_CLASS.get(upper);
    if (home) {
      return list.find((s) => s.symbol.toUpperCase() === upper && s.assetClass === home) ?? null;
    }
    for (const assetClass of SYMBOL_RESOLUTION_ORDER) {
      const hit = list.find((s) => s.symbol.toUpperCase() === upper && s.assetClass === assetClass);
      if (hit) return hit;
    }
    return list.find((s) => s.symbol.toUpperCase() === upper) ?? null;
  }

  async search(query: string, max: number = MARKET_DATA.searchMaxResults): Promise<SymbolInfo[]> {
    return rankSymbols(await this.symbols(), query, max);
  }
}
