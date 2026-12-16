import { z } from 'zod';
import { API_ERROR_CODES, API_ERRORS } from '@tcc/config/api_routes';
import { FORECAST, FORECAST_JOURNAL, FORECAST_QUESTIONS } from '@tcc/config/forecast';
import { ASSET_SYMBOL_PATTERN } from '@tcc/config/subjects';
import { CANDLE_INTERVALS } from '@tcc/config/timeframes';
import { addJournalEntry, deleteJournalEntry, listJournal, type JournalData } from '@tcc/data';
import { getDb, getLocalUserId } from '@/server/db';

export const dynamic = 'force-dynamic';

const prob = z.number().min(0).max(1);
const level = z.number().positive().finite().nullable();
const times = z.object({
  probability: prob,
  quantiles: z.array(z.object({ q: prob, ms: z.number().nullable() })),
});
const SaveBody = z.object({
  symbol: z.string().trim().toUpperCase().regex(ASSET_SYMBOL_PATTERN),
  data: z.object({
    request: z.object({
      question: z.enum(FORECAST_QUESTIONS),
      lower: level,
      upper: level,
      horizonMs: z.number().min(FORECAST.minHorizonMs).max(FORECAST.maxHorizonMs),
    }),
    interval: z.enum(CANDLE_INTERVALS),
    spot: z.number().positive().finite(),
    headline: prob,
    blend: z.record(z.string(), z.number()),
    confidence: z.enum(['high', 'medium', 'low']),
    times: z.object({ lower: times, upper: times, either: times }),
    settings: z.record(z.string(), z.unknown()),
  }),
});

const fail = (status: number, error: string, code: string) =>
  Response.json({ error, code }, { status });
const noDatabase = () => fail(503, API_ERRORS.databaseUnavailable, API_ERROR_CODES.database);

/** Saved forecasts, newest first. */
export async function GET() {
  const handle = getDb();
  if (!handle) return noDatabase();
  try {
    const userId = await getLocalUserId(handle);
    return Response.json({
      entries: await listJournal(handle.db, userId, FORECAST_JOURNAL.maxEntries),
    });
  } catch (err) {
    console.error('[api/forecast/journal] GET failed', err);
    return noDatabase();
  }
}

/** Save a forecast as it was shown; the worker resolves it later. */
export async function POST(request: Request) {
  const body = SaveBody.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, API_ERRORS.invalidRequest, API_ERROR_CODES.invalid);
  const handle = getDb();
  if (!handle) return noDatabase();
  try {
    const userId = await getLocalUserId(handle);
    const entry = await addJournalEntry(handle.db, userId, {
      symbol: body.data.symbol,
      question: body.data.data.request.question,
      createdAt: Date.now(),
      data: body.data.data as unknown as JournalData,
    });
    return Response.json({ entry }, { status: 201 });
  } catch (err) {
    console.error('[api/forecast/journal] POST failed', err);
    return noDatabase();
  }
}

export async function DELETE(request: Request) {
  const id = z.uuid().safeParse(new URL(request.url).searchParams.get('id'));
  if (!id.success) return fail(400, API_ERRORS.invalidRequest, API_ERROR_CODES.invalid);
  const handle = getDb();
  if (!handle) return noDatabase();
  try {
    const userId = await getLocalUserId(handle);
    const ok = await deleteJournalEntry(handle.db, userId, id.data);
    return ok
      ? Response.json({ ok: true })
      : fail(404, API_ERRORS.notFound, API_ERROR_CODES.notFound);
  } catch (err) {
    console.error('[api/forecast/journal] DELETE failed', err);
    return noDatabase();
  }
}
