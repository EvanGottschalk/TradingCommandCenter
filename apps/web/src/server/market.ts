import 'server-only';
import { AlpacaProvider, CoinbaseProvider, MarketDirectory } from '@tcc/data';

// One directory per server process (kept on globalThis so hot reloads reuse the symbol cache).
const g = globalThis as unknown as { __tccMarket?: MarketDirectory };

export function getMarket(): MarketDirectory {
  g.__tccMarket ??= new MarketDirectory([
    new CoinbaseProvider(),
    new AlpacaProvider({
      key: process.env.ALPACA_API_KEY || undefined,
      secret: process.env.ALPACA_API_SECRET || undefined,
    }),
  ]);
  return g.__tccMarket;
}
