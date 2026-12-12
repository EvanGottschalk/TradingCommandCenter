import { createServer } from 'node:http';
import { HEALTH } from '@tcc/config/health';
import { findFreePort } from '@tcc/node-utils';
import { env } from './env';
import { checkDatabase, checkRedis, summarizeHealth, type HealthReport } from './health';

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
  server.close(() => process.exit(0));
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
