'use client';
// Risk panel data: /api/risk (one asset) and /api/correlation (a group or the market), refetched
// every RISK.pollMs while the panel is visible. Responses are computed and cached on the server.
import { useEffect, useState } from 'react';
import type { CorrelationResponse, RiskResponse } from '@tcc/data';
import { API_ROUTES, type ApiErrorCode } from '@tcc/config/api_routes';
import { RISK } from '@tcc/config/risk';
import type { TimeframeId } from '@tcc/config/timeframes';

export type RiskData = RiskResponse;
export type CorrelationData = CorrelationResponse;

export type Polled<T> =
  | { key: string; status: 'ready'; data: T }
  | { key: string; status: 'error'; code: ApiErrorCode | 'network'; equitiesUnavailable: boolean };

function usePolled<T>(url: string | null, enabled: boolean): Polled<T> | null {
  const key = url ?? '';
  const [state, setState] = useState<Polled<T> | null>(null);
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
    const id = setInterval(() => void load(), RISK.pollMs);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [url, enabled]);
  return state?.key === key ? state : null;
}

export function useRiskReport(symbol: string, timeframe: TimeframeId, enabled: boolean) {
  const url = symbol
    ? `${API_ROUTES.risk}?symbol=${encodeURIComponent(symbol)}&timeframe=${timeframe}`
    : null;
  return usePolled<RiskData>(url, enabled);
}

/** `groupId` null = the market's cross-asset basket. */
export function useCorrelation(
  groupId: string | null,
  timeframe: TimeframeId,
  window: number,
  enabled: boolean,
) {
  const group = groupId ? `&group=${encodeURIComponent(groupId)}` : '';
  return usePolled<CorrelationData>(
    `${API_ROUTES.correlation}?timeframe=${timeframe}&window=${window}${group}`,
    enabled,
  );
}
