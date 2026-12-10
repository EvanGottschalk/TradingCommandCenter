import { HEALTH } from '@tcc/config/health';

export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json({
    service: HEALTH.services.web,
    status: HEALTH.status.ok,
    time: new Date().toISOString(),
  });
}
