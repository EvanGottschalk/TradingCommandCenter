import { HEALTH } from '@tcc/config/health';

export const dynamic = 'force-dynamic';

const MB = 1048576;

export function GET() {
  const m = process.memoryUsage();
  return Response.json({
    service: HEALTH.services.web,
    status: HEALTH.status.ok,
    time: new Date().toISOString(),
    // Process memory (Phase 8 perf probe)
    memory: { rssMb: Math.round(m.rss / MB), heapUsedMb: Math.round(m.heapUsed / MB) },
  });
}
