'use client';
// Derivatives panel data: /api/derivatives (OKX via the web server), refreshed while visible.
import { useEffect, useState } from 'react';
import { API_ROUTES, type ApiErrorCode } from '@tcc/config/api_routes';
import type { CandleInterval } from '@tcc/config/timeframes';
import { SCORE_UI } from '@tcc/config/ui_config';

export interface DerivativesData {
  symbol: string;
  venue: string;
  instrument: string;
  interval: CandleInterval;
  funding: {
    current: number;
    nextFundingTime: number;
    intervalHours: number;
    history: { ts: number; rate: number }[];
  };
  openInterest: { ts: number; contracts: number; coins: number; usd: number }[];
  basis: { ts: number; basis: number }[];
  liquidations: { ts: number; side: 'long' | 'short'; coins: number; price: number; usd: number }[];
  fetchedAt: number;
}

export type DerivativesState =
  | { key: string; status: 'ready'; data: DerivativesData }
  | { key: string; status: 'error'; code: ApiErrorCode | 'network' };

export function useDerivatives(symbol: string, interval: CandleInterval, enabled: boolean) {
  const key = `${symbol}|${interval}`;
  const [state, setState] = useState<DerivativesState | null>(null);
  useEffect(() => {
    if (!enabled || !symbol) return;
    let stopped = false;
    const load = async () => {
      try {
        const res = await fetch(
          `${API_ROUTES.derivatives}?symbol=${encodeURIComponent(symbol)}&interval=${interval}`,
        );
        const body = (await res.json()) as DerivativesData & { code?: ApiErrorCode };
        if (stopped) return;
        setState(
          res.ok
            ? { key, status: 'ready', data: body }
            : { key, status: 'error', code: body.code ?? 'provider' },
        );
      } catch {
        if (!stopped) setState({ key, status: 'error', code: 'network' });
      }
    };
    void load();
    const id = setInterval(() => void load(), SCORE_UI.derivativesPollMs);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [symbol, interval, key, enabled]);
  return state?.key === key ? state : null;
}
