// Loads what scores need (candles for every group member and cross-asset ETF, derivatives for
// crypto perps) and builds a snapshot with @tcc/core. Run by the worker's score service and the
// validation report.
import {
  buildScoreSnapshot,
  type DerivativesInput,
  type NewsInput,
  type ScoreHistoryRow,
  type ScoreSnapshot,
  type SnapshotAsset,
  type UnavailableAsset,
} from '@tcc/core';
import type { AssetClass } from '@tcc/config/assets';
import { CROSS_ASSET, SCORE_INTERVAL, SCORE_SERVICE } from '@tcc/config/scoring';
import type { CandleInterval, TimeframeId } from '@tcc/config/timeframes';
import type { Db } from './client';
import type { OkxDerivatives } from './derivatives/okx';
import type { GroupRecord } from './groups';
import { loadHistory, type MarketDirectory } from './market';
import { createLogger } from '@tcc/node-utils/logger';

const log = createLogger('scores');

/** Run `fn` over `items` with at most `limit` in flight; results keep the input order. */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** Every symbol a snapshot needs: group members plus the cross-asset ETFs. */
export function scoreUniverse(groups: readonly GroupRecord[]): string[] {
  const set = new Set<string>();
  for (const g of groups) for (const s of g.symbols) set.add(s.toUpperCase());
  set.add(CROSS_ASSET.dollar.symbol);
  set.add(CROSS_ASSET.bonds.symbol);
  set.add(CROSS_ASSET.volatility.front);
  set.add(CROSS_ASSET.volatility.back);
  return [...set];
}

export interface EngineOptions {
  market: MarketDirectory;
  db: Db | null;
  derivatives: OkxDerivatives | null;
  /** The news pipeline (worker): story contributions per asset for the news component. */
  news?: NewsProvider | null;
}

export interface NewsProvider {
  inputFor(symbol: string, assetClass: AssetClass): NewsInput | null;
}

type Loaded = { ok: true; asset: SnapshotAsset } | { ok: false; missing: UnavailableAsset };

export class ScoreEngine {
  private readonly derivCache = new Map<string, { at: number; input: DerivativesInput | null }>();

  constructor(private readonly opts: EngineOptions) {}

  /** Candles (and derivatives for crypto) for every symbol; unavailable ones are listed. */
  async loadAssets(
    symbols: readonly string[],
    interval: CandleInterval,
    bars: number,
    withDerivatives: boolean,
  ): Promise<{ assets: SnapshotAsset[]; unavailable: UnavailableAsset[] }> {
    const { market, db } = this.opts;
    const noEquities = market.equitiesUnavailable();
    const results = await mapLimit(symbols, SCORE_SERVICE.fetchConcurrency, async (symbol) => {
      let loaded: Loaded;
      try {
        const info = await market.resolve(symbol);
        const provider = info ? market.provider(info.venue) : undefined;
        if (!info || !provider) {
          return {
            ok: false,
            missing: { symbol, reason: noEquities ? 'noProvider' : 'unknown' },
          } satisfies Loaded;
        }
        const history = await loadHistory(db, provider, info, interval, bars);
        if (history.candles.length < SCORE_SERVICE.minBars) {
          return { ok: false, missing: { symbol, reason: 'insufficientData' } } satisfies Loaded;
        }
        const derivatives =
          withDerivatives && info.assetClass === 'crypto'
            ? await this.derivativesFor(symbol, interval)
            : null;
        loaded = {
          ok: true,
          asset: {
            symbol,
            name: info.name,
            assetClass: info.assetClass as AssetClass,
            bars: history.candles,
            derivatives,
            news: this.opts.news?.inputFor(symbol, info.assetClass as AssetClass) ?? null,
          },
        };
      } catch (err) {
        log.warn(`${symbol} ${interval} failed`, err);
        loaded = { ok: false, missing: { symbol, reason: 'error' } };
      }
      return loaded;
    });
    return {
      assets: results.flatMap((r) => (r.ok ? [r.asset] : [])),
      unavailable: results.flatMap((r) => (r.ok ? [] : [r.missing])),
    };
  }

  /** Funding + open interest for a crypto perp (cached; null when there's no perp or it fails). */
  async derivativesFor(symbol: string, interval: CandleInterval): Promise<DerivativesInput | null> {
    const okx = this.opts.derivatives;
    if (!okx) return null;
    const key = `${symbol}|${interval}`;
    const cached = this.derivCache.get(key);
    if (cached && Date.now() - cached.at < SCORE_SERVICE.derivativesRefreshMs) return cached.input;
    let input: DerivativesInput | null = null;
    try {
      if (await okx.hasPerp(symbol)) {
        const [funding, oi] = await Promise.all([
          okx.funding(symbol),
          okx.openInterest(symbol, interval),
        ]);
        input = {
          funding: [
            ...funding.history,
            ...(Number.isFinite(funding.current)
              ? [{ ts: Date.now(), rate: funding.current }]
              : []),
          ],
          openInterest: oi.map((p) => ({ ts: p.ts, value: p.coins })),
        };
      }
    } catch (err) {
      log.warn(`derivatives for ${symbol} failed`, err);
    }
    this.derivCache.set(key, { at: Date.now(), input });
    return input;
  }

  async compute(
    timeframe: TimeframeId,
    groups: readonly GroupRecord[],
    now: number = Date.now(),
  ): Promise<{ snapshot: ScoreSnapshot; history: ScoreHistoryRow[] }> {
    const interval = SCORE_INTERVAL[timeframe];
    const { assets, unavailable } = await this.loadAssets(
      scoreUniverse(groups),
      interval,
      SCORE_SERVICE.bars,
      true,
    );
    return buildScoreSnapshot({
      timeframe,
      assets,
      groups: groups.map((g) => ({ id: g.id, name: g.name, members: g.symbols })),
      unavailable,
      equitiesUnavailable: this.opts.market.equitiesUnavailable(),
      sparkPoints: SCORE_SERVICE.sparkPoints,
      now,
    });
  }
}
