// Phase 8 perf probe (Plans/6 §3.1): times the web API routes and reads web + worker memory from
// their health endpoints. Prints a Markdown table to stdout.
//
//   npm run perf:probe                       # web on 18000, worker on 18001
//   npm run perf:probe -- 18010 18011        # other ports
import { API_ROUTES } from '@tcc/config/api_routes';
import { DEV_PORTS } from '@tcc/config/dev_ports';

const [webPort = String(DEV_PORTS.web), workerPort = String(DEV_PORTS.worker)] =
  process.argv.slice(2);
const WEB = `http://localhost:${webPort}`;
const WORKER = `http://localhost:${workerPort}`;
const WARM_CALLS = 20;
const COMPUTE_CALLS = 8;
const CONCURRENT = 16;

interface Row {
  route: string;
  first: number;
  p50: number;
  p95: number;
  max: number;
  status: string;
  note: string;
}

async function time(url: string): Promise<{ ms: number; status: number }> {
  const t0 = performance.now();
  const res = await fetch(url);
  await res.arrayBuffer();
  return { ms: performance.now() - t0, status: res.status };
}

const q = (sorted: number[], p: number) =>
  sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]!;

async function measure(route: string, urls: string[], note = ''): Promise<Row> {
  const first = await time(urls[0]!);
  const times: number[] = [];
  const statuses = new Set<number>([first.status]);
  for (const u of urls.slice(1)) {
    const r = await time(u);
    times.push(r.ms);
    statuses.add(r.status);
  }
  times.sort((a, b) => a - b);
  return {
    route,
    first: first.ms,
    p50: times.length ? q(times, 0.5) : first.ms,
    p95: times.length ? q(times, 0.95) : first.ms,
    max: times.length ? times[times.length - 1]! : first.ms,
    status: [...statuses].join(','),
    note,
  };
}

async function concurrent(route: string, url: string): Promise<Row> {
  const t0 = performance.now();
  const results = await Promise.all(Array.from({ length: CONCURRENT }, () => time(url)));
  const all = results.map((r) => r.ms).sort((a, b) => a - b);
  return {
    route,
    first: performance.now() - t0,
    p50: q(all, 0.5),
    p95: q(all, 0.95),
    max: all[all.length - 1]!,
    status: [...new Set(results.map((r) => r.status))].join(','),
    note: `${CONCURRENT} at once; "first" = wall time`,
  };
}

const repeat = (url: string, n = WARM_CALLS) => Array.from({ length: n + 1 }, () => url);

async function memory(url: string): Promise<string> {
  try {
    const body = (await (await fetch(url)).json()) as {
      memory?: { rssMb: number; heapUsedMb: number };
    };
    return body.memory ? `RSS ${body.memory.rssMb} MB · heap ${body.memory.heapUsedMb} MB` : 'n/a';
  } catch {
    return 'unreachable';
  }
}

async function spot(): Promise<number> {
  const r = await fetch(
    `${WEB}${API_ROUTES.forecast}?symbol=BTC&q=q1&lower=0.000001&upper=100000000&horizonH=1`,
  );
  const j = (await r.json()) as { result?: { inputs: { spot: number } } };
  if (!j.result) throw new Error(`forecast spot failed (${r.status})`);
  return j.result.inputs.spot;
}

async function main() {
  const rows: Row[] = [];
  rows.push(await measure('scores', repeat(`${WEB}${API_ROUTES.scores}`)));
  rows.push(await measure('news', repeat(`${WEB}${API_ROUTES.news}`)));
  rows.push(
    await measure('candles BTC 1h', repeat(`${WEB}${API_ROUTES.candles}?symbol=BTC&interval=1h`)),
  );
  rows.push(
    await measure('candles ETH 5m', repeat(`${WEB}${API_ROUTES.candles}?symbol=ETH&interval=5m`)),
  );
  rows.push(
    await measure(
      'risk BTC',
      repeat(`${WEB}${API_ROUTES.risk}?symbol=BTC&timeframe=intraday`),
      'cached after first',
    ),
  );
  rows.push(
    await measure(
      'correlation majors',
      repeat(`${WEB}${API_ROUTES.correlation}?group=crypto-majors&timeframe=intraday`),
      'cached after first',
    ),
  );
  rows.push(
    await measure(
      'derivatives BTC',
      repeat(`${WEB}${API_ROUTES.derivatives}?symbol=BTC&interval=1h`),
    ),
  );
  // Forecast: distinct levels per call so every call computes (no cache hits).
  const s = await spot();
  const runOffset = (Date.now() % 997) / 1e6; // unique levels per run, so nothing is cached
  const forecastUrls = Array.from({ length: COMPUTE_CALLS + 1 }, (_, i) => {
    const d = 0.02 + i * 0.001 + runOffset;
    return `${WEB}${API_ROUTES.forecast}?symbol=BTC&q=q1&lower=${(s * (1 - d)).toFixed(2)}&upper=${(s * (1 + d)).toFixed(2)}&horizonH=24`;
  });
  rows.push(await measure('forecast BTC q1 24h', forecastUrls, 'every call computes'));
  rows.push(await concurrent('scores ×16', `${WEB}${API_ROUTES.scores}`));

  const ms = (v: number) => v.toFixed(0);
  console.log(`# Perf probe · ${new Date().toISOString()}\n`);
  console.log(`- Web: ${await memory(`${WEB}${API_ROUTES.health}`)}`);
  console.log(`- Worker: ${await memory(`${WORKER}/health`)}\n`);
  console.log('| Route | First (ms) | p50 | p95 | Max | Status | Note |');
  console.log('|---|---|---|---|---|---|---|');
  for (const r of rows)
    console.log(
      `| ${r.route} | ${ms(r.first)} | ${ms(r.p50)} | ${ms(r.p95)} | ${ms(r.max)} | ${r.status} | ${r.note} |`,
    );
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
