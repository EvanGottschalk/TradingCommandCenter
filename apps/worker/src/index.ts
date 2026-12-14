import { createServer } from 'node:http';
import { HEALTH } from '@tcc/config/health';
import { createDb } from '@tcc/data';
import { findFreePort } from '@tcc/node-utils';
import { env } from './env';
import { checkDatabase, checkRedis, summarizeHealth, type HealthReport } from './health';
import { LiveMarketService } from './market/service';

// Live market data needs Redis (to hear what browsers watch and to publish trades).
const dbHandle = env.DATABASE_URL ? createDb(env.DATABASE_URL) : null;
const live = env.REDIS_URL
  ? new LiveMarketService({
      redisUrl: env.REDIS_URL,
      db: dbHandle?.db ?? null,
      alpaca: { key: env.ALPACA_API_KEY, secret: env.ALPACA_API_SECRET },
    })
  : null;
if (live) live.start();
else console.log('[worker] REDIS_URL not set; live market data disabled');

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
  void Promise.allSettled([live?.stop(), dbHandle?.close()]).then(() =>
    server.close(() => process.exit(0)),
  );
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
