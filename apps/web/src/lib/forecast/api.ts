'use client';
// Forecast data: /api/forecast (one question, refreshed while visible), the newest backtest
// calibration report, and the journal (list, save, delete). Simulations run on the server.
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import type { CalibrationReport } from '@tcc/core';
import type { ForecastResponse, JournalData, JournalEntry } from '@tcc/data';
import { API_ROUTES, type ApiErrorCode } from '@tcc/config/api_routes';
import { FORECAST, FORECAST_JOURNAL, type ForecastQuestion } from '@tcc/config/forecast';
import { FORECAST_UI } from '@tcc/config/ui_config';

export type ForecastData = ForecastResponse;

export interface ForecastQuery {
  symbol: string;
  question: ForecastQuestion;
  lower: number | null;
  upper: number | null;
  horizonMs: number;
}

export type Fetched<T> =
  | { key: string; status: 'ready'; data: T }
  | { key: string; status: 'error'; code: ApiErrorCode | 'network'; equitiesUnavailable: boolean };

function usePolled<T>(url: string | null, enabled: boolean, everyMs: number, version = 0) {
  const key = url ?? '';
  const [state, setState] = useState<Fetched<T> | null>(null);
  useEffect(() => {
    if (!enabled || !url) return;
    let stopped = false;
    const load = async () => {
      try {
        const res = await fetch(url);
        const body = (await res.json()) as T & {
          code?: ApiErrorCode;
          equitiesUnavailable?: boolean;
        };
        if (stopped) return;
        setState(
          res.ok
            ? { key: url, status: 'ready', data: body }
            : {
                key: url,
                status: 'error',
                code: body.code ?? 'provider',
                equitiesUnavailable: !!body.equitiesUnavailable,
              },
        );
      } catch {
        if (!stopped)
          setState({ key: url, status: 'error', code: 'network', equitiesUnavailable: false });
      }
    };
    void load();
    const id = setInterval(() => void load(), everyMs);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [url, enabled, everyMs, version]);
  return state?.key === key ? state : null;
}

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
  return usePolled<ForecastData>(query ? forecastUrl(query) : null, enabled, FORECAST.cacheMs);
}

/** The newest backtest calibration report (shared by every Forecast / Journal panel). */
export function useCalibration(enabled: boolean): CalibrationReport | null {
  const state = usePolled<{ report: CalibrationReport | null }>(
    API_ROUTES.forecastCalibration,
    enabled,
    FORECAST_UI.calibrationPollMs,
  );
  return state?.status === 'ready' ? state.data.report : null;
}

/** Bumped after a save or delete so every journal panel refetches. */
const useJournalVersion = create<{ version: number; bump: () => void }>((set) => ({
  version: 0,
  bump: () => set((s) => ({ version: s.version + 1 })),
}));

export function useJournal(enabled: boolean) {
  const version = useJournalVersion((s) => s.version);
  return usePolled<{ entries: JournalEntry[] }>(
    API_ROUTES.forecastJournal,
    enabled,
    FORECAST_JOURNAL.pollMs,
    version,
  );
}

export async function saveToJournal(symbol: string, data: JournalData): Promise<boolean> {
  try {
    const res = await fetch(API_ROUTES.forecastJournal, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ symbol, data }),
    });
    if (res.ok) useJournalVersion.getState().bump();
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
    if (res.ok) useJournalVersion.getState().bump();
    return res.ok;
  } catch {
    return false;
  }
}
