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
import { checkDatabase, checkRedis, summarizeHealth, type HealthReport } from './health';
import { LiveMarketService } from './market/service';
import { ScoreService } from './scores/service';

// Live market data and scores need Redis (to hear what browsers watch, publish trades, and hand
// score snapshots to the web app).
const dbHandle = env.DATABASE_URL ? createDb(env.DATABASE_URL) : null;
const alpaca = { key: env.ALPACA_API_KEY, secret: env.ALPACA_API_SECRET };
const live = env.REDIS_URL
  ? new LiveMarketService({ redisUrl: env.REDIS_URL, db: dbHandle?.db ?? null, alpaca })
  : null;
const scores = env.REDIS_URL
  ? new ScoreService({
      redisUrl: env.REDIS_URL,
      db: dbHandle?.db ?? null,
      market: new MarketDirectory([new CoinbaseProvider(), new AlpacaProvider(alpaca)]),
      derivatives: new OkxDerivatives(),
    })
  : null;
if (live && scores) {
  live.start();
  scores.start();
} else console.log('[worker] REDIS_URL not set; live market data and scores disabled');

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
  };
}

const server = createServer((req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname;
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
  console.log(`[worker] port ${env.WORKER_PORT} is in use; using ${port} instead`);
}

server.listen(port, () => {
  console.log(`[worker] listening on http://localhost:${port}${HEALTH.workerPath}`);
});

function shutdown(signal: string) {
  console.log(`[worker] ${signal} received, shutting down`);
  void Promise.allSettled([live?.stop(), scores?.stop(), dbHandle?.close()]).then(() =>
    server.close(() => process.exit(0)),
  );
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
