'use client';
// Derivatives panel data: /api/derivatives (OKX via the web server), refreshed while visible
// through the shared poll hub (lib/poll.ts).
import { API_ROUTES } from '@tcc/config/api_routes';
import { usePoll, type ApiPollState } from '../poll';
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

export type DerivativesState = ApiPollState<DerivativesData>;

export function useDerivatives(symbol: string, interval: CandleInterval, enabled: boolean) {
  const url = symbol
    ? `${API_ROUTES.derivatives}?symbol=${encodeURIComponent(symbol)}&interval=${interval}`
    : null;
  return usePoll<DerivativesData>(url, SCORE_UI.derivativesPollMs, enabled);
}
