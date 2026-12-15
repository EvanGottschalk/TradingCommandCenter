// Score validation report (plan §5.2): does each timeframe's score predict the forward return
// over its horizon? Prints Markdown to stdout. Run with `npm run report:scores`.
//
// 1. Backtest: point-in-time score series (no look-ahead; see scoring.test.ts) for every universe
//    asset, paired with forward returns. Derivatives are left out (OKX keeps ~100 bars of history).
// 2. Live: stored score history (`scores` table) whose horizon has passed.
import {
  assetScoreSeries,
  forwardReturns,
  signedToScore,
  validateScores,
  type ValidationStats,
} from '@tcc/core';
import {
  SCORE_HORIZON_BARS,
  SCORE_INTERVAL,
  SCORE_LABEL_BANDS,
  TA_COMPONENTS,
  VALIDATION,
} from '@tcc/config/scoring';
import { INTERVAL_SECONDS, TIMEFRAMES, type TimeframeId } from '@tcc/config/timeframes';
import {
  AlpacaProvider,
  CoinbaseProvider,
  createDb,
  ensureLocalUser,
  listGroups,
  MarketDirectory,
  mergeGroups,
  readScoreHistory,
  ScoreEngine,
  scoreUniverse,
} from '@tcc/data';
import { env } from '../env';

const LIVE_LOOKBACK_MS = VALIDATION.liveLookbackDays * INTERVAL_SECONDS['1d'] * 1000;
const fmtPct = (v: number, digits = 1) =>
  Number.isFinite(v) ? `${(v * 100).toFixed(digits)}%` : '—';
const fmtNum = (v: number) => (Number.isFinite(v) ? v.toFixed(3) : '—');

function row(label: string, s: ValidationStats) {
  return `| ${label} | ${s.samples} | ${s.calls} | ${fmtPct(s.hitRate)} | ${fmtNum(s.ic)} |`;
}

const dbHandle = env.DATABASE_URL ? createDb(env.DATABASE_URL) : null;
const db = dbHandle?.db ?? null;
const market = new MarketDirectory([
  new CoinbaseProvider(),
  new AlpacaProvider({ key: env.ALPACA_API_KEY, secret: env.ALPACA_API_SECRET }),
]);
const engine = new ScoreEngine({ market, db, derivatives: null });

let groups = mergeGroups([]);
if (db) {
  try {
    groups = await listGroups(db, await ensureLocalUser(db));
  } catch {
    // Database not reachable: built-in groups
  }
}
const universe = scoreUniverse(groups);
const out: string[] = [];
out.push(`# Score validation report`, '');
out.push(`Generated ${new Date().toISOString()} · universe ${universe.length} symbols`, '');
out.push(
  'Hit rate = share of calls (|score − 50| > ' +
    `${VALIDATION.neutralBand}) whose direction matched the forward return. ` +
    'IC = Spearman rank correlation of score vs forward return (pooled across assets).',
  '',
);

for (const tf of Object.keys(TIMEFRAMES) as TimeframeId[]) {
  const interval = SCORE_INTERVAL[tf];
  const horizon = SCORE_HORIZON_BARS[tf];
  const { assets, unavailable } = await engine.loadAssets(
    universe,
    interval,
    VALIDATION.historyBars,
    false,
  );
  const pooled: Record<string, { scores: number[]; returns: number[] }> = {};
  const add = (key: string, scores: number[], returns: number[]) => {
    const p = (pooled[key] ??= { scores: [], returns: [] });
    p.scores.push(...scores);
    p.returns.push(...returns);
  };
  let bars = 0;
  for (const a of assets) {
    const s = assetScoreSeries(a.bars, { timeframe: tf, interval, assetClass: a.assetClass });
    const fwd = forwardReturns(s.close, horizon);
    const from = VALIDATION.warmupBars;
    // signedToScore maps NaN to neutral; keep NaN so missing scores are skipped.
    const toScores = (x: readonly number[]) =>
      x.slice(from).map((v) => (Number.isFinite(v) ? signedToScore(v) : NaN));
    const returns = fwd.slice(from);
    add('composite', toScores(s.composite), returns);
    add('ta', toScores(s.ta), returns);
    for (const id of TA_COMPONENTS) {
      const c = s.components[id];
      if (c) add(id, toScores(c), returns);
    }
    bars += Math.max(0, s.close.length - from);
  }
  out.push(
    `## ${TIMEFRAMES[tf].label} (${interval} bars, horizon ${horizon} bars)`,
    '',
    `${assets.length} assets scored over ${bars} bars; ${unavailable.length} unavailable` +
      (unavailable.length ? ` (${unavailable.map((u) => u.symbol).join(', ')})` : '') +
      '.',
    '',
    '| Score | Samples | Calls | Hit rate | IC |',
    '|---|---|---|---|---|',
  );
  const stats: Record<string, ValidationStats> = {};
  for (const [key, p] of Object.entries(pooled)) {
    stats[key] = validateScores(p.scores, p.returns, VALIDATION.neutralBand);
    out.push(row(key, stats[key]));
  }
  const composite = stats.composite;
  if (composite) {
    out.push('', 'Mean forward return by composite band:', '');
    out.push('| Band | Samples | Mean forward return |', '|---|---|---|');
    for (const b of SCORE_LABEL_BANDS) {
      const s = composite.byBand[b.id]!;
      out.push(`| ${b.label} | ${s.n} | ${fmtPct(s.meanReturn, 3)} |`);
    }
  }

  // Live history.
  if (db) {
    try {
      const rows = await readScoreHistory(db, tf, 'asset:', Date.now() - LIVE_LOOKBACK_MS);
      const step = INTERVAL_SECONDS[interval] * 1000;
      const bySubject = new Map<string, Map<number, { score: number; price: number | null }>>();
      for (const r of rows) {
        let m = bySubject.get(r.subject);
        if (!m) bySubject.set(r.subject, (m = new Map()));
        m.set(r.ts, { score: r.score, price: r.price });
      }
      const scores: number[] = [];
      const returns: number[] = [];
      for (const m of bySubject.values()) {
        for (const [ts, v] of m) {
          const later = m.get(ts + horizon * step);
          if (later?.price && v.price) {
            scores.push(v.score);
            returns.push(later.price / v.price - 1);
          }
        }
      }
      const live = validateScores(scores, returns, VALIDATION.neutralBand);
      out.push('', `Live score history: ${rows.length} stored rows, ${live.samples} matured.`, '');
      if (live.samples)
        out.push(
          '| Score | Samples | Calls | Hit rate | IC |',
          '|---|---|---|---|---|',
          row('live composite', live),
        );
    } catch (err) {
      out.push('', `Live score history unavailable: ${String(err)}`);
    }
  }
  out.push('');
}

console.log(out.join('\n'));
await dbHandle?.close();
