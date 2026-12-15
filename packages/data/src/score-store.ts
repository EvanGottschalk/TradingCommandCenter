// Score history (the `scores` hypertable): written by the worker each run, read by the
// validation report.
import { and, asc, eq, gte, like, sql } from 'drizzle-orm';
import type { ScoreHistoryRow } from '@tcc/core';
import type { TimeframeId } from '@tcc/config/timeframes';
import type { Db } from './client';
import { scores } from './schema';

const UPSERT_BATCH = 500;

export async function upsertScores(
  db: Db,
  timeframe: TimeframeId,
  rows: readonly ScoreHistoryRow[],
): Promise<void> {
  for (let i = 0; i < rows.length; i += UPSERT_BATCH) {
    const chunk = rows.slice(i, i + UPSERT_BATCH).map((r) => ({
      subject: r.subject,
      timeframe,
      ts: new Date(r.ts),
      score: r.score,
      confidence: r.confidence,
      components: r.components as Record<string, number | null>,
      price: r.price,
    }));
    await db
      .insert(scores)
      .values(chunk)
      .onConflictDoUpdate({
        target: [scores.subject, scores.timeframe, scores.ts],
        set: {
          score: sql`excluded.score`,
          confidence: sql`excluded.confidence`,
          components: sql`excluded.components`,
          price: sql`excluded.price`,
        },
      });
  }
}

export interface StoredScore {
  subject: string;
  ts: number;
  score: number;
  price: number | null;
}

/** Stored scores for subjects starting with `subjectPrefix` (e.g. 'asset:'), oldest first. */
export async function readScoreHistory(
  db: Db,
  timeframe: TimeframeId,
  subjectPrefix: string,
  sinceMs: number,
): Promise<StoredScore[]> {
  const rows = await db
    .select({ subject: scores.subject, ts: scores.ts, score: scores.score, price: scores.price })
    .from(scores)
    .where(
      and(
        eq(scores.timeframe, timeframe),
        like(scores.subject, `${subjectPrefix}%`),
        gte(scores.ts, new Date(sinceMs)),
      ),
    )
    .orderBy(asc(scores.subject), asc(scores.ts));
  return rows.map((r) => ({ ...r, ts: r.ts.getTime() }));
}
