import { createLogger } from '@tcc/node-utils/logger';
import { API_ERROR_CODES, API_ERRORS } from '@tcc/config/api_routes';
import { withRoute } from '@/server/route';
import { latestCalibrationReport } from '@tcc/data';
import { getDb } from '@/server/db';

export const dynamic = 'force-dynamic';

const log = createLogger('api:calibration');

export const GET = withRoute('forecast/calibration', 'read', handleGet);

/** The newest backtest calibration report (`npm run report:forecast`); null if none yet. */
async function handleGet() {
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
    log.error('failed', err);
    return Response.json(
      { error: API_ERRORS.databaseUnavailable, code: API_ERROR_CODES.database },
      { status: 503 },
    );
  }
}
