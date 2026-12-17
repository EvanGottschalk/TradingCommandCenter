import { createServer } from 'node:http';
import { HEALTH } from '@tcc/config/health';
import {
  AlpacaProvider,
  CoinbaseProvider,
  createDb,
  MarketDirectory,
  OkxDerivatives,
} from '@tcc/data';
import { findFreePort } from '@tcc/node-utils';
import { env } from './env';
import {
  checkDatabase,
  checkRedis,
  processMemory,
  summarizeHealth,
  type HealthReport,
} from './health';
import { CalibrationScheduler } from './forecast/calibration-scheduler';
import { ForecastJournalService } from './forecast/journal-service';
import { LiveMarketService } from './market/service';
import { NewsService } from './news/service';
import { SurgeService } from './news/surge-service';
import { ScoreService } from './scores/service';
import { BELLWETHERS, SURGE } from '@tcc/config/reactive';
import { createLogger } from '@tcc/node-utils/logger';

const log = createLogger('worker');

// Live market data, news and scores need Redis (to hear what browsers watch, publish trades, and
// hand news feeds and score snapshots to the web app).
const dbHandle = env.DATABASE_URL ? createDb(env.DATABASE_URL) : null;
const db = dbHandle?.db ?? null;
const alpaca = { key: env.ALPACA_API_KEY, secret: env.ALPACA_API_SECRET };
const market = new MarketDirectory([new CoinbaseProvider(), new AlpacaProvider(alpaca)]);
const live = env.REDIS_URL ? new LiveMarketService({ redisUrl: env.REDIS_URL, db, alpaca }) : null;
const news = env.REDIS_URL
  ? new NewsService({ redisUrl: env.REDIS_URL, db, anthropicApiKey: env.ANTHROPIC_API_KEY })
  : null;
const surge = news ? new SurgeService({ db, market, news }) : null;
const scores = env.REDIS_URL
  ? new ScoreService({
      redisUrl: env.REDIS_URL,
      db,
      market,
      derivatives: new OkxDerivatives(),
      news,
    })
  : null;
if (live && scores && news && surge) {
  live.start();
  // News first, so the first score runs already have the restored stories.
  void news
    .start()
    .then(() => surge.start())
    .finally(() => scores.start());
} else log.warn('REDIS_URL not set; live market data, news and scores disabled');

// Saved forecasts are resolved from candles (needs the database, not Redis).
const journal = db ? new ForecastJournalService({ db, market }) : null;
journal?.start();
// The daily calibration report, in a child process (Plans/7 §6).
const calibration = db ? new CalibrationScheduler({ db }) : null;
calibration?.start();

const devEndpoints = SURGE.devEndpoint && env.NODE_ENV !== 'production';

async function buildHealthReport(): Promise<HealthReport> {
  const [database, redis] = await Promise.all([
    checkDatabase(env.DATABASE_URL),
    checkRedis(env.REDIS_URL),
  ]);
  const dependencies = { database, redis };
  return {
    service: HEALTH.services.worker,
    status: summarizeHealth(dependencies),
    time: new Date().toISOString(),
    dependencies,
    feeds: live?.feedStatus() ?? {},
    scores: scores?.report() ?? {},
    surge: surge?.report() ?? {},
    forecastJournal: journal?.report() ?? null,
    calibration: calibration?.report() ?? null,
    memory: processMemory(),
  };
}

/** Dev only: POST SURGE.devPath?symbol=BTC&move=-0.03 → simulated surge through the real flow. */
function handleSimulate(url: URL, res: import('node:http').ServerResponse): void {
  const send = (status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (!surge) return send(503, { ok: false, reason: 'surge service disabled (no Redis)' });
  const symbol = url.searchParams.get('symbol') ?? BELLWETHERS[0]!.symbol;
  const move = Number(url.searchParams.get('move') ?? SURGE.defaultSimulatedMove);
  if (!Number.isFinite(move) || move === 0 || Math.abs(move) > SURGE.maxSimulatedMove)
    return send(400, { ok: false, reason: 'move must be a non-zero fraction, e.g. -0.03' });
  // Planted cause: ?headline=… (custom), ?cause=none (no cause), else the default for the direction.
  const bellwether = BELLWETHERS.find((b) => b.symbol === symbol.toUpperCase());
  const headline = url.searchParams.get('headline')?.trim();
  const cause =
    url.searchParams.get('cause') === 'none'
      ? null
      : headline ||
        (bellwether ? SURGE.simulatedHeadlines[move < 0 ? 'down' : 'up'](bellwether.query) : null);
  surge
    .simulate(symbol, move, cause)
    .then((r) => send(r.ok ? 200 : 422, r))
    .catch((err: unknown) => send(500, { ok: false, reason: String(err) }));
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const path = url.pathname;
  if (devEndpoints && req.method === 'POST' && path === SURGE.devPath) {
    handleSimulate(url, res);
    return;
  }
  if (req.method === 'GET' && path === HEALTH.workerPath) {
    buildHealthReport()
      .then((report) => {
        res.writeHead(report.status === HEALTH.status.down ? 503 : 200, {
          'content-type': 'application/json',
        });
        res.end(JSON.stringify(report));
      })
      .catch((err: unknown) => {
        res.writeHead(500, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ status: HEALTH.status.down, error: String(err) }));
      });
    return;
  }
  res.writeHead(404).end();
});

// Project rule: if the port is taken, add DEV_PORT_STEP (10) and try again.
const port = await findFreePort(env.WORKER_PORT);
if (port !== env.WORKER_PORT) {
  log.warn(`port ${env.WORKER_PORT} is in use; using ${port} instead`);
}

server.listen(port, () => {
  log.info(`listening on http://localhost:${port}${HEALTH.workerPath}`);
});

function shutdown(signal: string) {
  log.info(`${signal} received, shutting down`);
  void Promise.allSettled([
    live?.stop(),
    journal?.stop(),
    calibration?.stop(),
    scores?.stop(),
    surge?.stop(),
    news?.stop(),
    dbHandle?.close(),
  ]).then(() => server.close(() => process.exit(0)));
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
