'use client';
// Candle history + live updates for one symbol and interval, shared by the Price Chart (which
// draws every update) and panels that only need the bars now and then (Technical Sentiment).

import { useEffect, useState } from 'react';
import { applyTradeBatch, type Candle } from '@tcc/core';
import { INTERVAL_SECONDS, type CandleInterval } from '@tcc/config/timeframes';
import { PRICE_CHART } from '@tcc/config/ui_config';
import { fetchCandles, HistoryError, type CandleHistory } from './history';
import { subscribeTrades } from './live';

export interface CandleFeedHandlers {
  /** History loaded; `bars` is the feed's live array (oldest first). */
  onHistory: (history: CandleHistory, bars: Candle[]) => void;
  /** The forming bar changed (`isNew`: a new bar opened). */
  onBar?: (bar: Candle, isNew: boolean, bars: Candle[]) => void;
  onError: (error: HistoryError) => void;
}

/** Load history, then apply live trades to it. Returns a function that stops the feed. */
export function openCandleFeed(
  symbol: string,
  interval: CandleInterval,
  handlers: CandleFeedHandlers,
): () => void {
  let stopped = false;
  let unsubscribe: (() => void) | null = null;
  const intervalSec = INTERVAL_SECONDS[interval];

  fetchCandles(symbol, interval)
    .then((history) => {
      if (stopped) return;
      const bars = [...history.candles];
      handlers.onHistory(history, bars);
      unsubscribe = subscribeTrades(symbol, (batch) => {
        const r = applyTradeBatch(bars[bars.length - 1], batch, intervalSec);
        if (!r) return;
        if (r.isNew) {
          bars.push(r.bar);
          if (bars.length > PRICE_CHART.maxLiveBars) bars.shift();
        } else {
          bars[bars.length - 1] = r.bar;
        }
        handlers.onBar?.(r.bar, r.isNew, bars);
      });
    })
    .catch((err: unknown) => {
      if (!stopped)
        handlers.onError(err instanceof HistoryError ? err : new HistoryError('network'));
    });

  return () => {
    stopped = true;
    unsubscribe?.();
  };
}

export type CandleFeedState =
  | { key: string; status: 'ready'; history: CandleHistory; bars: Candle[]; revision: number }
  | { key: string; status: 'error'; error: HistoryError };

/**
 * React view of a candle feed that re-renders at most every `throttleMs` while live trades
 * arrive. `bars` is a fresh array on each revision. Null while loading (or when not enabled).
 */
export function useCandleFeed(
  symbol: string,
  interval: CandleInterval,
  enabled: boolean,
  throttleMs: number,
  retry = 0,
): CandleFeedState | null {
  const key = `${symbol}|${interval}`;
  const [state, setState] = useState<CandleFeedState | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let history: CandleHistory | null = null;
    let revision = 0;
    const publish = (bars: Candle[]) => {
      if (history)
        setState({ key, status: 'ready', history, bars: [...bars], revision: ++revision });
    };
    const stop = openCandleFeed(symbol, interval, {
      onHistory: (h, bars) => {
        history = h;
        publish(bars);
      },
      onBar: (_bar, _isNew, bars) => {
        if (timer) return;
        timer = setTimeout(() => {
          timer = null;
          publish(bars);
        }, throttleMs);
      },
      onError: (error) => setState({ key, status: 'error', error }),
    });
    return () => {
      stop();
      if (timer) clearTimeout(timer);
    };
  }, [symbol, interval, key, enabled, throttleMs, retry]);

  return state?.key === key ? state : null;
}
