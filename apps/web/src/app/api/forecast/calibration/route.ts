import { createLogger } from '@tcc/node-utils/logger';
import { API_ERROR_CODES, API_ERRORS } from '@tcc/config/api_routes';
import { withRoute } from '@/server/route';
import { FORECAST_CALIBRATION } from '@tcc/config/forecast';
import { calibrationHistory, latestCalibrationReport } from '@tcc/data';
import { getDb } from '@/server/db';

export const dynamic = 'force-dynamic';

const log = createLogger('api:calibration');

export const GET = withRoute('forecast/calibration', 'read', handleGet);

/**
 * The newest backtest calibration report (null if none yet) and a short history of recent
 * reports, newest first (Plans/7 §6).
 */
async function handleGet() {
  const handle = getDb();
  if (!handle) {
    return Response.json(
      { error: API_ERRORS.databaseUnavailable, code: API_ERROR_CODES.database },
      { status: 503 },
    );
  }
  try {
    const [report, history] = await Promise.all([
      latestCalibrationReport(handle.db),
      calibrationHistory(handle.db, FORECAST_CALIBRATION.historyRows),
    ]);
    return Response.json({ report, history });
  } catch (err) {
    log.error('failed', err);
    return Response.json(
      { error: API_ERRORS.databaseUnavailable, code: API_ERROR_CODES.database },
      { status: 503 },
    );
  }
}
