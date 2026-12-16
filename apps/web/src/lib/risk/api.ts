'use client';
// Risk panel data: /api/risk (one asset) and /api/correlation (a group or the market), refetched
// every RISK.pollMs while the panel is visible, through the shared poll hub (lib/poll.ts).
// Responses are computed and cached on the server.
import type { CorrelationResponse, RiskResponse } from '@tcc/data';
import { API_ROUTES } from '@tcc/config/api_routes';
import { RISK } from '@tcc/config/risk';
import type { TimeframeId } from '@tcc/config/timeframes';
import { usePoll, type ApiPollState } from '../poll';

export type RiskData = RiskResponse;
export type CorrelationData = CorrelationResponse;

export type Polled<T> = ApiPollState<T>;

export function useRiskReport(symbol: string, timeframe: TimeframeId, enabled: boolean) {
  const url = symbol
    ? `${API_ROUTES.risk}?symbol=${encodeURIComponent(symbol)}&timeframe=${timeframe}`
    : null;
  return usePoll<RiskData>(url, RISK.pollMs, enabled);
}

/** `groupId` null = the market's cross-asset basket. */
export function useCorrelation(
  groupId: string | null,
  timeframe: TimeframeId,
  window: number,
  enabled: boolean,
) {
  const group = groupId ? `&group=${encodeURIComponent(groupId)}` : '';
  return usePoll<CorrelationData>(
    `${API_ROUTES.correlation}?timeframe=${timeframe}&window=${window}${group}`,
    RISK.pollMs,
    enabled,
  );
}
