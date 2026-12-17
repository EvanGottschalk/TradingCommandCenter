// Forecast calibration report (Plans/5 §3): backtests Q1–Q4 at past origins with no look-ahead and
// reports Brier scores and reliability. Prints Markdown to stdout and saves the report to the
// database (the Forecast panel shows the newest). Run with `npm run report:forecast`.
import {
  calibrationRecords,
  holdoutExperiment,
  summarizeCalibration,
  type CalibrationRecord,
  type ReliabilityBin,
} from '@tcc/core';
import { FORECAST_CALIBRATION, FORECAST_MODELS, FORECAST_QUESTIONS } from '@tcc/config/forecast';
import {
  AlpacaProvider,
  CoinbaseProvider,
  createDb,
  loadForecastBars,
  MarketDirectory,
  pruneCalibrationReports,
  saveCalibrationReport,
} from '@tcc/data';
import { env } from '../env';

const QUESTION_LABEL = {
  q1: 'Q1 · upper level hit first',
  q2: 'Q2 · at/above the upper level at the horizon',
  q3: 'Q3 · target touched within the horizon',
  q4: 'Q4 · either level touched within the horizon',
} as const;

const fmt = (v: number | null | undefined, digits = 3) =>
  v === null || v === undefined || !Number.isFinite(v) ? '—' : v.toFixed(digits);
const pct = (v: number | null | undefined) =>
  v === null || v === undefined ? '—' : `${(v * 100).toFixed(0)}%`;

const dbHandle = env.DATABASE_URL ? createDb(env.DATABASE_URL) : null;
const db = dbHandle?.db ?? null;
const market = new MarketDirectory([
  new CoinbaseProvider(),
  new AlpacaProvider({ key: env.ALPACA_API_KEY, secret: env.ALPACA_API_SECRET }),
]);

const started = Date.now();
const records: CalibrationRecord[] = [];
const used: string[] = [];
for (const symbol of FORECAST_CALIBRATION.symbols) {
  let any = false;
  for (const run of FORECAST_CALIBRATION.runs) {
    const loaded = await loadForecastBars({ market, db }, symbol, run.interval, run.historyBars);
    if (!loaded || loaded.candles.length < FORECAST_CALIBRATION.fitBars + 200) {
      console.error(`[calibration] ${symbol} ${run.interval}: not enough history, skipped`);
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
    });
    records.push(...recs);
    any = true;
    console.error(
      `[calibration] ${symbol} ${run.interval}: ${loaded.candles.length} bars, ` +
        `${recs.filter((r) => r.model === 'blend').length} scored questions (${Date.now() - t} ms)`,
    );
  }
  if (any) used.push(symbol);
}

const report = summarizeCalibration(records, used, Date.now());
const out: string[] = [];
out.push('# Forecast calibration report', '');
out.push(
  `Generated ${new Date(report.createdAt).toISOString()} · ${used.join(', ')} · ` +
    `${report.records} scored model forecasts · ${((Date.now() - started) / 1000).toFixed(0)}s`,
  '',
  'Brier score: mean squared error of the probability (lower is better). Base rate: always ' +
    'forecasting the sample frequency of the event (no skill). Every forecast used only bars ' +
    'before its origin.',
  '',
);

const reliabilityTable = (bins: ReliabilityBin[]) => [
  '| Forecast | n | Mean forecast | Observed |',
  '|---|---|---|---|',
  ...bins
    .filter((b) => b.n > 0)
    .map((b) => `| ${pct(b.from)}–${pct(b.to)} | ${b.n} | ${pct(b.meanP)} | ${pct(b.observed)} |`),
];

for (const q of FORECAST_QUESTIONS) {
  const c = report.questions[q];
  out.push(`## ${QUESTION_LABEL[q]}`, '');
  out.push(
    `${c.n} questions · event rate ${pct(c.baseRate)} · base-rate Brier ${fmt(c.baseBrier)}`,
    '',
  );
  out.push('| Model | Brier |', '|---|---|');
  for (const m of [...FORECAST_MODELS, 'blend'] as const) out.push(`| ${m} | ${fmt(c.brier[m])} |`);
  out.push('', 'Blend by interval:', '', '| Interval | n | Brier |', '|---|---|---|');
  for (const [iv, s] of Object.entries(c.byInterval))
    out.push(`| ${iv} | ${s.n} | ${fmt(s.brier)} |`);
  out.push('', 'Blend reliability:', '', ...reliabilityTable(c.reliability), '');
}

// Recalibration experiment (Plans/6 §3.9): isotonic map fitted on the older half of the origins,
// scored on the newer half. Informational; production forecasts are not recalibrated.
out.push(
  '## Recalibration experiment (fit: older half, holdout: newer half)',
  '',
  '| Question | n fit | n holdout | Blend Brier | Recalibrated Brier | Base rate (fit) Brier |',
  '|---|---|---|---|---|---|',
);
for (const h of holdoutExperiment(records)) {
  out.push(
    `| ${h.question.toUpperCase()} | ${h.nFit} | ${h.nHoldout} | ${fmt(h.rawBrier)} | ` +
      `${fmt(h.recalibratedBrier)} | ${fmt(h.baseBrier)} |`,
  );
}
out.push('');
console.log(out.join('\n'));

if (db) {
  try {
    await saveCalibrationReport(db, report);
    const pruned = await pruneCalibrationReports(db, FORECAST_CALIBRATION.keepReports);
    console.error(`[calibration] report saved${pruned ? ` (${pruned} old reports deleted)` : ''}`);
  } catch (err) {
    console.error('[calibration] could not save the report', err);
  }
}
await dbHandle?.close();
process.exit(0);
