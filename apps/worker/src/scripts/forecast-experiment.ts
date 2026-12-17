// Forecast accuracy experiment (Plans/7 §3–5): `npm run experiment:forecast [-- --out f | --in f]`.
// Runs the backtest harness with every model variant at the same origins, levels and seeds, then
// judges each candidate change on a time holdout with paired, cluster-bootstrapped Brier
// differences. --out saves the records (JSON) and --in re-analyses saved records without the
// slow part. Prints Markdown to stdout, progress to stderr. Saves nothing to the database.
import { readFileSync, writeFileSync } from 'node:fs';
import {
  brier,
  calibrationRecords,
  isotonicByQuestion,
  pairedComparison,
  rangeRatio,
  reblend,
  reliability,
  splitByTime,
  verdict,
  weightsWithAnalogShare,
  type CalibrationRecord,
  type ForecastVariant,
  type PairedComparison,
} from '@tcc/core';
import {
  FORECAST,
  FORECAST_CALIBRATION,
  FORECAST_EXPERIMENT,
  FORECAST_QUESTIONS,
  type ForecastQuestion,
} from '@tcc/config/forecast';
import {
  AlpacaProvider,
  CoinbaseProvider,
  createDb,
  loadForecastBars,
  MarketDirectory,
} from '@tcc/data';
import { env } from '../env';

interface Saved {
  createdAt: number;
  kappas: { symbol: string; interval: string; kappa: number }[];
  records: CalibrationRecord[];
}

const args = process.argv.slice(2);
const argValue = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const fmt = (v: number | null | undefined, digits = 3) =>
  v === null || v === undefined || !Number.isFinite(v) ? '—' : v.toFixed(digits);
const signed = (v: number | null | undefined) =>
  v === null || v === undefined ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(4)}`;
const pct = (v: number | null | undefined) =>
  v === null || v === undefined ? '—' : `${(v * 100).toFixed(0)}%`;

async function compute(): Promise<Saved> {
  const dbHandle = env.DATABASE_URL ? createDb(env.DATABASE_URL) : null;
  const market = new MarketDirectory([
    new CoinbaseProvider(),
    new AlpacaProvider({ key: env.ALPACA_API_KEY, secret: env.ALPACA_API_SECRET }),
  ]);
  const records: CalibrationRecord[] = [];
  const kappas: Saved['kappas'] = [];
  for (const symbol of FORECAST_CALIBRATION.symbols) {
    for (const run of FORECAST_CALIBRATION.runs) {
      const loaded = await loadForecastBars(
        { market, db: dbHandle?.db ?? null },
        symbol,
        run.interval,
        run.historyBars,
      );
      if (!loaded || loaded.candles.length < FORECAST_CALIBRATION.fitBars + 200) {
        console.error(`[experiment] ${symbol} ${run.interval}: not enough history, skipped`);
        continue;
      }
      const t = Date.now();
      const recs = calibrationRecords({
        bars: loaded.candles,
        interval: run.interval,
        horizons: run.horizons,
        origins: run.origins,
        fitBars: FORECAST_CALIBRATION.fitBars,
        paths: FORECAST_CALIBRATION.paths,
        seed: FORECAST_CALIBRATION.seed,
        symbol,
        variants: ['base', 'range'],
      });
      records.push(...recs);
      kappas.push({
        symbol,
        interval: run.interval,
        kappa: rangeRatio(loaded.candles.slice(-FORECAST_CALIBRATION.fitBars)),
      });
      const n = recs.filter((r) => r.model === 'blend' && r.variant === 'base').length;
      console.error(
        `[experiment] ${symbol} ${run.interval}: ${loaded.candles.length} bars, ` +
          `${n} scored questions (${((Date.now() - t) / 1000).toFixed(0)} s)`,
      );
    }
  }
  await dbHandle?.close();
  return { createdAt: Date.now(), kappas, records };
}

const started = Date.now();
const inPath = argValue('--in');
const saved: Saved = inPath ? (JSON.parse(readFileSync(inPath, 'utf8')) as Saved) : await compute();
const outPath = argValue('--out');
if (outPath && !inPath) writeFileSync(outPath, JSON.stringify(saved));

// --- Analysis --------------------------------------------------------------------------------
const TOUCH: readonly ForecastQuestion[] = ['q3', 'q4'];
const ofVariant = (rs: readonly CalibrationRecord[], v: ForecastVariant) =>
  rs.filter((r) => (r.variant ?? 'base') === v);
const blendOnly = (rs: readonly CalibrationRecord[]) => rs.filter((r) => r.model === 'blend');
const forQ = (rs: readonly CalibrationRecord[], qs: readonly ForecastQuestion[]) =>
  rs.filter((r) => qs.includes(r.question));

const { fit, holdout } = splitByTime(saved.records);

/** The analog share with the lowest Q3 + Q4 Brier on the fit part, for one variant. */
function chooseShare(v: ForecastVariant): { share: number; brier: number | null }[] {
  return FORECAST_EXPERIMENT.analogShares.map((share) => ({
    share,
    brier: brier(forQ(reblend(ofVariant(fit, v), weightsWithAnalogShare(share), TOUCH), TOUCH)),
  }));
}
const pick = (rows: { share: number; brier: number | null }[]) =>
  rows.reduce((best, r) => ((r.brier ?? Infinity) < (best.brier ?? Infinity) ? r : best));
const sharesBase = chooseShare('base');
const sharesRange = chooseShare('range');
const sBase = pick(sharesBase).share;
const sRange = pick(sharesRange).share;

interface Candidate {
  name: string;
  /** Blend records on a part of the data (fit or holdout). */
  on: (part: readonly CalibrationRecord[]) => CalibrationRecord[];
}
const candidates: Candidate[] = [
  { name: 'Range adjustment (κ)', on: (part) => blendOnly(ofVariant(part, 'range')) },
  {
    name: `Touch weights (analog ${sBase})`,
    on: (part) => reblend(ofVariant(part, 'base'), weightsWithAnalogShare(sBase), TOUCH),
  },
  {
    name: `Range + touch weights (analog ${sRange})`,
    on: (part) => reblend(ofVariant(part, 'range'), weightsWithAnalogShare(sRange), TOUCH),
  },
  {
    name: 'Isotonic recalibration',
    on: (part) =>
      isotonicByQuestion(blendOnly(ofVariant(fit, 'base')), blendOnly(ofVariant(part, 'base'))),
  },
];

function compare(baseRecs: CalibrationRecord[], candRecs: CalibrationRecord[]) {
  const byQuestion = {} as Record<ForecastQuestion, PairedComparison>;
  for (const q of FORECAST_QUESTIONS)
    byQuestion[q] = pairedComparison(forQ(baseRecs, [q]), forQ(candRecs, [q]));
  const touch = pairedComparison(forQ(baseRecs, TOUCH), forQ(candRecs, TOUCH));
  return { byQuestion, touch, verdict: verdict(byQuestion, touch) };
}

const baseFit = blendOnly(ofVariant(fit, 'base'));
const baseHold = blendOnly(ofVariant(holdout, 'base'));
const out: string[] = [];
const allBase = blendOnly(ofVariant(saved.records, 'base'));
const symbols = [...new Set(allBase.map((r) => r.symbol))].filter(Boolean);
out.push('# Forecast accuracy experiment', '');
out.push(
  `Generated ${new Date(saved.createdAt).toISOString()} · ${symbols.join(', ')} · ` +
    `holdout = newest ${pct(FORECAST_EXPERIMENT.holdoutShare)} of origins per interval · ` +
    `${FORECAST_EXPERIMENT.bootstrap.iterations} cluster-bootstrap draws, ` +
    `${pct(FORECAST_EXPERIMENT.bootstrap.interval)} intervals`,
  '',
);

out.push(
  '## Sample',
  '',
  '| Question | All | Fit | Holdout | Holdout clusters | Base Brier (holdout) | Base-rate Brier (holdout) |',
  '|---|---|---|---|---|---|---|',
);
for (const q of FORECAST_QUESTIONS) {
  const h = forQ(baseHold, [q]);
  const rate = h.length ? h.reduce((s, r) => s + r.y, 0) / h.length : null;
  out.push(
    `| ${q.toUpperCase()} | ${forQ(allBase, [q]).length} | ${forQ(baseFit, [q]).length} | ${h.length} | ` +
      `${new Set(h.map((r) => `${r.interval}|${r.originTs}`)).size} | ${fmt(brier(h))} | ` +
      `${fmt(rate === null ? null : brier(h.map((r) => ({ p: rate, y: r.y }))))} |`,
  );
}
out.push('');

const ks = saved.kappas.map((k) => k.kappa).sort((a, b) => a - b);
out.push(
  `Range ratio κ of the latest fit window: median ${fmt(ks[Math.floor(ks.length / 2)], 2)}, ` +
    `range ${fmt(ks[0], 2)}–${fmt(ks[ks.length - 1], 2)} (clamp ${FORECAST.rangeAdjust.min}–${FORECAST.rangeAdjust.max}).`,
  '',
  '| Symbol | ' + FORECAST_CALIBRATION.runs.map((r) => r.interval).join(' | ') + ' |',
  '|---|' + FORECAST_CALIBRATION.runs.map(() => '---|').join(''),
);
for (const s of FORECAST_CALIBRATION.symbols) {
  const row = FORECAST_CALIBRATION.runs.map((r) =>
    fmt(saved.kappas.find((k) => k.symbol === s && k.interval === r.interval)?.kappa, 2),
  );
  out.push(`| ${s} | ${row.join(' | ')} |`);
}
out.push('');

out.push(
  '## Touch-weight choice (fit part only)',
  '',
  '| Analog share | Base Q3+Q4 Brier | Range Q3+Q4 Brier |',
  '|---|---|---|',
);
FORECAST_EXPERIMENT.analogShares.forEach((s, i) =>
  out.push(`| ${s} | ${fmt(sharesBase[i]!.brier, 4)} | ${fmt(sharesRange[i]!.brier, 4)} |`),
);
out.push('', `Chosen: ${sBase} (base), ${sRange} (with range adjustment).`, '');

const row = (label: string, c: PairedComparison) =>
  `| ${label} | ${c.n} | ${fmt(c.baseBrier, 4)} | ${fmt(c.variantBrier, 4)} | ${signed(c.meanDiff)} | ${signed(c.lo)} … ${signed(c.hi)} |`;
const holdResults = new Map<string, CalibrationRecord[]>();
for (const cand of candidates) {
  const fitRes = compare(baseFit, cand.on(fit));
  const holdRecs = cand.on(holdout);
  holdResults.set(cand.name, holdRecs);
  const hold = compare(baseHold, holdRecs);
  out.push(`## ${cand.name}`, '');
  out.push(
    '| Holdout | n | Base Brier | Variant Brier | Δ (variant − base) | 90% interval |',
    '|---|---|---|---|---|---|',
  );
  for (const q of FORECAST_QUESTIONS) out.push(row(q.toUpperCase(), hold.byQuestion[q]));
  out.push(row('Q3+Q4', hold.touch));
  out.push(
    '',
    `Fit part, for reference: Q3+Q4 Δ ${signed(fitRes.touch.meanDiff)} (${signed(fitRes.touch.lo)} … ${signed(fitRes.touch.hi)}).`,
    '',
    hold.verdict.ships
      ? '**Verdict: passes the decision rule.**'
      : `**Verdict: does not pass** (${hold.verdict.reasons.join('; ')}).`,
    '',
  );
}

// Combination rule (Plans/7 §5): if both single changes pass, the combination must beat each.
const combo = holdResults.get(candidates[2]!.name)!;
out.push(
  '## Combination vs each single change (holdout, Q3+Q4)',
  '',
  '| Comparison | n | Single Brier | Combined Brier | Δ | 90% interval |',
  '|---|---|---|---|---|---|',
);
for (const single of [candidates[0]!, candidates[1]!]) {
  out.push(
    row(
      `vs ${single.name}`,
      pairedComparison(forQ(holdResults.get(single.name)!, TOUCH), forQ(combo, TOUCH)),
    ),
  );
}
out.push('');

out.push('## Holdout reliability, Q3 and Q4 (base vs combination)', '');
for (const q of TOUCH) {
  const b = reliability(forQ(baseHold, [q]));
  const c = reliability(forQ(combo, [q]));
  out.push(
    `### ${q.toUpperCase()}`,
    '',
    '| Forecast | n base | Base: mean → observed | n combined | Combined: mean → observed |',
    '|---|---|---|---|---|',
  );
  b.forEach((bin, i) => {
    const cb = c[i]!;
    if (!bin.n && !cb.n) return;
    out.push(
      `| ${pct(bin.from)}–${pct(bin.to)} | ${bin.n} | ${pct(bin.meanP)} → ${pct(bin.observed)} | ${cb.n} | ${pct(cb.meanP)} → ${pct(cb.observed)} |`,
    );
  });
  out.push('');
}

out.push(`_${((Date.now() - started) / 1000).toFixed(0)} s._`);
console.log(out.join('\n'));
process.exit(0);
