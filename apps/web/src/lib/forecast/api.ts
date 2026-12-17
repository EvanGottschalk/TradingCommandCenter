'use client';
// Forecast data: /api/forecast (one question, refreshed while visible), the newest backtest
// calibration report, and the journal (list, save, delete). Simulations run on the server.
// Polling goes through the shared hub (lib/poll.ts).
import type { CalibrationHistoryRow, CalibrationReport } from '@tcc/core';
import type { ForecastResponse, JournalData, JournalEntry } from '@tcc/data';
import { API_ROUTES } from '@tcc/config/api_routes';
import { FORECAST, FORECAST_JOURNAL, type ForecastQuestion } from '@tcc/config/forecast';
import { FORECAST_UI } from '@tcc/config/ui_config';
import { refreshPoll, usePoll, type ApiPollState } from '../poll';

export type ForecastData = ForecastResponse;

export interface ForecastQuery {
  symbol: string;
  question: ForecastQuestion;
  lower: number | null;
  upper: number | null;
  horizonMs: number;
}

export type Fetched<T> = ApiPollState<T>;

export function forecastUrl(q: ForecastQuery): string {
  const p = new URLSearchParams({
    symbol: q.symbol,
    q: q.question,
    horizonH: String(q.horizonMs / 3_600_000),
  });
  if (q.lower !== null) p.set('lower', String(q.lower));
  if (q.upper !== null) p.set('upper', String(q.upper));
  return `${API_ROUTES.forecast}?${p.toString()}`;
}

export function useForecast(query: ForecastQuery | null, enabled: boolean) {
  return usePoll<ForecastData>(query ? forecastUrl(query) : null, FORECAST.cacheMs, enabled);
}

/** The newest backtest calibration report (shared by every Forecast / Journal panel). */
export function useCalibration(enabled: boolean): CalibrationReport | null {
  return useCalibrationData(enabled)?.report ?? null;
}

/** Recent reports, newest first (Plans/7 §6); same request as useCalibration. */
export function useCalibrationHistory(enabled: boolean): CalibrationHistoryRow[] {
  return useCalibrationData(enabled)?.history ?? NO_HISTORY;
}

const NO_HISTORY: CalibrationHistoryRow[] = [];

function useCalibrationData(enabled: boolean) {
  const state = usePoll<{ report: CalibrationReport | null; history?: CalibrationHistoryRow[] }>(
    API_ROUTES.forecastCalibration,
    FORECAST_UI.calibrationPollMs,
    enabled,
  );
  return state?.status === 'ready' ? state.data : null;
}

export function useJournal(enabled: boolean) {
  return usePoll<{ entries: JournalEntry[] }>(
    API_ROUTES.forecastJournal,
    FORECAST_JOURNAL.pollMs,
    enabled,
  );
}

export async function saveToJournal(symbol: string, data: JournalData): Promise<boolean> {
  try {
    const res = await fetch(API_ROUTES.forecastJournal, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ symbol, data }),
    });
    if (res.ok) refreshPoll(API_ROUTES.forecastJournal);
    return res.ok;
  } catch {
    return false;
  }
}

export async function deleteFromJournal(id: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_ROUTES.forecastJournal}?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) refreshPoll(API_ROUTES.forecastJournal);
    return res.ok;
  } catch {
    return false;
  }
}
