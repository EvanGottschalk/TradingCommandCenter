import { API_ERROR_CODES, API_ERRORS } from '@tcc/config/api_routes';
import { latestCalibrationReport } from '@tcc/data';
import { getDb } from '@/server/db';

export const dynamic = 'force-dynamic';

/** The newest backtest calibration report (`npm run report:forecast`); null if none yet. */
export async function GET() {
  const handle = getDb();
  if (!handle) {
    return Response.json(
      { error: API_ERRORS.databaseUnavailable, code: API_ERROR_CODES.database },
      { status: 503 },
    );
  }
  try {
    return Response.json({ report: await latestCalibrationReport(handle.db) });
  } catch (err) {
    console.error('[api/forecast/calibration] failed', err);
    return Response.json(
      { error: API_ERRORS.databaseUnavailable, code: API_ERROR_CODES.database },
      { status: 503 },
    );
  }
}
