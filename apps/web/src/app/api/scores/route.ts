import { z } from 'zod';
import type { ScoreSnapshot } from '@tcc/core';
import { API_ERROR_CODES, API_ERRORS, SCORES_STATUS } from '@tcc/config/api_routes';
import { SCORE_SERVICE } from '@tcc/config/scoring';
import { TIMEFRAMES, type TimeframeId } from '@tcc/config/timeframes';
import { getLiveHub } from '@/server/live-hub';

export const dynamic = 'force-dynamic';

const TIMEFRAME_IDS = Object.keys(TIMEFRAMES) as [TimeframeId, ...TimeframeId[]];
const Query = z.object({
  timeframes: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(',') : TIMEFRAME_IDS))
    .pipe(z.array(z.enum(TIMEFRAME_IDS)).min(1)),
});

/** Latest score snapshot per timeframe, as the worker's score service left it in Redis. */
export async function GET(request: Request) {
  const q = Query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!q.success) {
    return Response.json(
      { error: API_ERRORS.invalidRequest, code: API_ERROR_CODES.invalid },
      { status: 400 },
    );
  }
  const hub = getLiveHub();
  const snapshots: Partial<Record<TimeframeId, ScoreSnapshot>> = {};
  if (!hub) return Response.json({ status: SCORES_STATUS.noRedis, snapshots });
  const raw = await hub.readMany(q.data.timeframes.map((tf) => SCORE_SERVICE.redisKey(tf)));
  q.data.timeframes.forEach((tf, i) => {
    const text = raw[i];
    if (!text) return;
    try {
      snapshots[tf] = JSON.parse(text) as ScoreSnapshot;
    } catch {
      // Ignore a corrupt snapshot; the worker rewrites it on its next run.
    }
  });
  const status = Object.keys(snapshots).length
    ? SCORES_STATUS.ok
    : hub.ready
      ? SCORES_STATUS.waiting
      : SCORES_STATUS.noRedis;
  return Response.json({ status, snapshots });
}
