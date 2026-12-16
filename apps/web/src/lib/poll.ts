'use client';

// React side of the shared poll hub (Plans/6 §3.3; logic in ./poll-core.ts). Every panel that
// polls an API route uses `usePoll`: one request per URL per window, paused while the tab is
// hidden, with error backoff and last-good data kept as stale.
import { useCallback, useSyncExternalStore } from 'react';
import type { ApiErrorCode } from '@tcc/config/api_routes';
import { POLLING } from '@tcc/config/observability';
import { PollHub, type FetchOutcome, type PollState } from './poll-core';

export type { PollState } from './poll-core';

/** A poll state whose error code is one of the API's codes (or 'network'). */
export type ApiPollState<T> =
  | Extract<PollState<T>, { status: 'ready' }>
  | (Omit<Extract<PollState<T>, { status: 'error' }>, 'code'> & {
      code: ApiErrorCode | 'network';
    });

async function fetchJson<T>(url: string): Promise<FetchOutcome<T>> {
  let res: Response;
  try {
    res = await fetch(url);
  } catch {
    return { ok: false, code: 'network', equitiesUnavailable: false, network: true };
  }
  const body = (await res.json().catch(() => ({}))) as T & {
    code?: ApiErrorCode;
    equitiesUnavailable?: boolean;
  };
  if (res.ok) return { ok: true, data: body };
  return {
    ok: false,
    code: body.code ?? 'provider',
    equitiesUnavailable: !!body.equitiesUnavailable,
    network: false,
  };
}

let hub: PollHub | null = null;

function getHub(): PollHub {
  if (hub) return hub;
  const h = new PollHub(
    {
      fetch: fetchJson,
      now: Date.now,
      setTimeout: (fn, ms) => window.setTimeout(fn, ms),
      clearTimeout: (id) => window.clearTimeout(id as number),
      isVisible: () => document.visibilityState === 'visible',
    },
    POLLING,
  );
  document.addEventListener('visibilitychange', () => h.visibilityChanged());
  hub = h;
  return h;
}

/**
 * Poll `url` every `everyMs` while `enabled` (e.g. the panel is visible). Returns the latest state
 * for this URL (kept while disabled), or null before the first response.
 */
export function usePoll<T>(
  url: string | null,
  everyMs: number,
  enabled: boolean,
): ApiPollState<T> | null {
  const subscribe = useCallback(
    (onChange: () => void) =>
      enabled && url ? getHub().subscribe(url, everyMs, onChange) : () => {},
    [url, everyMs, enabled],
  );
  const snapshot = useCallback(() => (url ? getHub().peek<T>(url) : null), [url]);
  return useSyncExternalStore(subscribe, snapshot, () => null) as ApiPollState<T> | null;
}

/** Refetch a URL now (after a mutation); every subscriber sees the result. */
export function refreshPoll(url: string): void {
  getHub().refresh(url);
}

/** For polls outside the hub (scores, news): did the request reach the server? */
export function noteNetwork(failed: boolean): void {
  getHub().noteNetwork(failed);
}

/** True after several consecutive network failures (connection banner). */
export function useOffline(): boolean {
  const subscribe = useCallback((fn: () => void) => getHub().onConnectivity(fn), []);
  return useSyncExternalStore(
    subscribe,
    () => getHub().offline(POLLING.offlineAfterFailures),
    () => false,
  );
}
