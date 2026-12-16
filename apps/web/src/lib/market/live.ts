'use client';
// One live stream (SSE) per browser window, shared by every panel: panels subscribe per symbol,
// the stream carries the union of watched symbols and is reopened (debounced) when that set changes.
// Popped-out panels render from the main window's React tree, so they share it too.
import type { TradeBatch } from '@tcc/core';
import { create } from 'zustand';
import { API_ROUTES, STREAM_EVENTS } from '@tcc/config/api_routes';
import { MARKET_DATA } from '@tcc/config/data_providers';
import { perfCount } from '../perf';

type BatchListener = (batch: TradeBatch) => void;

interface LiveState {
  /** Stream connected (EventSource open). */
  open: boolean;
  /** symbol → venue, as resolved by the server. */
  venues: Record<string, string>;
  /** venue → worker feed connected. */
  feeds: Record<string, boolean>;
}

export const useLiveStore = create<LiveState>(() => ({ open: false, venues: {}, feeds: {} }));

export type LiveStatus = 'live' | 'connecting' | 'offline';

/** Live status for one symbol's chart badge. */
export function useLiveStatus(symbol: string): LiveStatus {
  return useLiveStore((s) => {
    const venue = s.venues[symbol];
    if (!s.open || !venue) return 'connecting';
    if (s.feeds[venue] === undefined) return 'connecting';
    return s.feeds[venue] ? 'live' : 'offline';
  });
}

const listeners = new Map<string, Set<BatchListener>>();
let source: EventSource | null = null;
let streamedKey = '';
let reopenTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleReopen() {
  if (reopenTimer) clearTimeout(reopenTimer);
  reopenTimer = setTimeout(reopen, MARKET_DATA.streamResubscribeDebounceMs);
}

function reopen() {
  reopenTimer = null;
  const symbols = [...listeners.keys()].sort();
  const key = symbols.join(',');
  if (key === streamedKey && source) return;
  source?.close();
  source = null;
  streamedKey = key;
  useLiveStore.setState({ open: false });
  if (!symbols.length) return;

  const es = new EventSource(`${API_ROUTES.stream}?symbols=${encodeURIComponent(key)}`);
  source = es;
  es.onopen = () => useLiveStore.setState({ open: true });
  es.onerror = () => useLiveStore.setState({ open: false }); // EventSource retries by itself
  es.addEventListener(STREAM_EVENTS.symbols, (e) => {
    const list = JSON.parse((e as MessageEvent<string>).data) as {
      symbol: string;
      venue: string;
    }[];
    useLiveStore.setState((s) => ({
      venues: { ...s.venues, ...Object.fromEntries(list.map((x) => [x.symbol, x.venue])) },
    }));
  });
  es.addEventListener(STREAM_EVENTS.status, (e) => {
    const st = JSON.parse((e as MessageEvent<string>).data) as {
      venue: string;
      connected: boolean;
    };
    useLiveStore.setState((s) => ({ feeds: { ...s.feeds, [st.venue]: st.connected } }));
  });
  es.addEventListener(STREAM_EVENTS.trades, (e) => {
    const batch = JSON.parse((e as MessageEvent<string>).data) as TradeBatch;
    perfCount('sse');
    listeners.get(batch.symbol)?.forEach((fn) => fn(batch));
  });
}

/** Symbols with at least one live subscriber (perf overlay). */
export const liveSymbolCount = () => listeners.size;

/** Receive live trade batches for `symbol`; returns the unsubscribe function. */
export function subscribeTrades(symbol: string, fn: BatchListener): () => void {
  let set = listeners.get(symbol);
  if (!set) {
    set = new Set();
    listeners.set(symbol, set);
    scheduleReopen();
  }
  set.add(fn);
  return () => {
    const s = listeners.get(symbol);
    if (!s) return;
    s.delete(fn);
    if (s.size === 0) {
      listeners.delete(symbol);
      scheduleReopen();
    }
  };
}
