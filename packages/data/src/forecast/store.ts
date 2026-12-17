// Forecast journal and calibration reports in Postgres (Plans/5 §3–4).
import { and, desc, eq, notInArray } from 'drizzle-orm';
import {
  historyRow,
  type CalibrationHistoryRow,
  type CalibrationReport,
  type ForecastOutcome,
  type ForecastRequest,
  type ModelSummary,
  type TimeQuantiles,
} from '@tcc/core';
import type { ForecastQuestion } from '@tcc/config/forecast';
import type { CandleInterval } from '@tcc/config/timeframes';
import type { Db } from '../client';
import { forecastCalibrations, forecastJournal } from '../schema';

/** What a journal entry stores about the forecast (enough to show it and reopen it). */
export interface JournalData {
  request: ForecastRequest;
  interval: CandleInterval;
  spot: number;
  headline: number;
  blend: ModelSummary;
  confidence: 'high' | 'medium' | 'low';
  times: { lower: TimeQuantiles; upper: TimeQuantiles; either: TimeQuantiles };
  /** The Forecast panel's settings when it was saved (to reopen it the same way). */
  settings: Record<string, unknown>;
}

export interface JournalOutcome extends ForecastOutcome {
  /** The headline event: 1 happened, 0 didn't, 0.5 ambiguous (both levels in one bar). */
  headline: number;
}

export interface JournalEntry {
  id: string;
  symbol: string;
  question: ForecastQuestion;
  status: 'open' | 'resolved';
  createdAt: number;
  expiresAt: number;
  data: JournalData;
  outcome: JournalOutcome | null;
  resolvedAt: number | null;
}

type Row = typeof forecastJournal.$inferSelect;

function toEntry(r: Row): JournalEntry {
  return {
    id: r.id,
    symbol: r.symbol,
    question: r.question as ForecastQuestion,
    status: r.status === 'resolved' ? 'resolved' : 'open',
    createdAt: r.createdAt.getTime(),
    expiresAt: r.expiresAt.getTime(),
    data: r.data as unknown as JournalData,
    outcome: (r.outcome as unknown as JournalOutcome | null) ?? null,
    resolvedAt: r.resolvedAt?.getTime() ?? null,
  };
}

export async function listJournal(db: Db, userId: string, limit: number): Promise<JournalEntry[]> {
  const rows = await db
    .select()
    .from(forecastJournal)
    .where(eq(forecastJournal.userId, userId))
    .orderBy(desc(forecastJournal.createdAt))
    .limit(limit);
  return rows.map(toEntry);
}

export async function addJournalEntry(
  db: Db,
  userId: string,
  entry: { symbol: string; question: ForecastQuestion; createdAt: number; data: JournalData },
): Promise<JournalEntry> {
  const [row] = await db
    .insert(forecastJournal)
    .values({
      userId,
      symbol: entry.symbol,
      question: entry.question,
      createdAt: new Date(entry.createdAt),
      expiresAt: new Date(entry.createdAt + entry.data.request.horizonMs),
      data: entry.data as unknown as Record<string, unknown>,
    })
    .returning();
  return toEntry(row!);
}

export async function deleteJournalEntry(db: Db, userId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(forecastJournal)
    .where(and(eq(forecastJournal.userId, userId), eq(forecastJournal.id, id)))
    .returning({ id: forecastJournal.id });
  return rows.length > 0;
}

/** Every user's open entries (the worker resolves them). */
export async function openJournalEntries(db: Db): Promise<JournalEntry[]> {
  const rows = await db.select().from(forecastJournal).where(eq(forecastJournal.status, 'open'));
  return rows.map(toEntry);
}

/** Record the outcome so far; `final` closes the entry. */
export async function updateJournalOutcome(
  db: Db,
  id: string,
  outcome: JournalOutcome | null,
  final: boolean,
): Promise<void> {
  await db
    .update(forecastJournal)
    .set({
      outcome: outcome as unknown as Record<string, unknown> | null,
      ...(final ? { status: 'resolved', resolvedAt: new Date() } : {}),
    })
    .where(eq(forecastJournal.id, id));
}

export async function saveCalibrationReport(db: Db, report: CalibrationReport): Promise<void> {
  await db
    .insert(forecastCalibrations)
    .values({ data: report as unknown as Record<string, unknown> });
}

/** Keep only the newest `keep` reports (Plans/7 §6). Returns how many were deleted. */
export async function pruneCalibrationReports(db: Db, keep: number): Promise<number> {
  const kept = db
    .select({ id: forecastCalibrations.id })
    .from(forecastCalibrations)
    .orderBy(desc(forecastCalibrations.id))
    .limit(keep);
  const deleted = await db
    .delete(forecastCalibrations)
    .where(notInArray(forecastCalibrations.id, kept))
    .returning({ id: forecastCalibrations.id });
  return deleted.length;
}

/** Newest first: date, settings and blend / base-rate Brier per question of recent reports. */
export async function calibrationHistory(db: Db, limit: number): Promise<CalibrationHistoryRow[]> {
  const rows = await db
    .select({ data: forecastCalibrations.data })
    .from(forecastCalibrations)
    .orderBy(desc(forecastCalibrations.id))
    .limit(limit);
  return rows.map((r) => historyRow(r.data as unknown as CalibrationReport));
}

/** When the newest report was saved (ms), or null if there is none. */
export async function latestCalibrationAt(db: Db): Promise<number | null> {
  const [row] = await db
    .select({ createdAt: forecastCalibrations.createdAt })
    .from(forecastCalibrations)
    .orderBy(desc(forecastCalibrations.id))
    .limit(1);
  return row ? row.createdAt.getTime() : null;
}

export async function latestCalibrationReport(db: Db): Promise<CalibrationReport | null> {
  const [row] = await db
    .select({ data: forecastCalibrations.data })
    .from(forecastCalibrations)
    .orderBy(desc(forecastCalibrations.id))
    .limit(1);
  return (row?.data as unknown as CalibrationReport | undefined) ?? null;
}
