'use client';
// Latest score snapshots for the whole window. Every score panel reads this one store; a single
// poll of /api/scores runs while at least one visible panel needs scores (refcounted), and pauses
// while the browser tab is hidden.
import { useEffect } from 'react';
import { create } from 'zustand';
import type { AssetScore, GroupScore, ScoreSnapshot } from '@tcc/core';
import { API_ROUTES, SCORES_STATUS, type ScoresStatus } from '@tcc/config/api_routes';
import type { TimeframeId } from '@tcc/config/timeframes';
import { SCORE_UI } from '@tcc/config/ui_config';
import { noteNetwork } from '../poll';

interface ScoreState {
  snapshots: Partial<Record<TimeframeId, ScoreSnapshot>>;
  /** null until the first response. 'error' = the request itself failed. */
  status: ScoresStatus | 'error' | null;
  fetchedAt: number;
}

export const useScoreStore = create<ScoreState>(() => ({
  snapshots: {},
  status: null,
  fetchedAt: 0,
}));

let subscribers = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let inflight = false;

async function poll(): Promise<void> {
  if (inflight) return;
  inflight = true;
  try {
    const res = await fetch(API_ROUTES.scores);
    const body = (await res.json()) as {
      status: ScoresStatus;
      snapshots: Partial<Record<TimeframeId, ScoreSnapshot>>;
    };
    useScoreStore.setState((s) => ({
      // Keep the last good snapshot for a timeframe the response lacks (e.g. Redis blip).
      snapshots: { ...s.snapshots, ...body.snapshots },
      status: body.status,
      fetchedAt: Date.now(),
    }));
    noteNetwork(false);
  } catch {
    noteNetwork(true);
    useScoreStore.setState({ status: 'error', fetchedAt: Date.now() });
  } finally {
    inflight = false;
  }
}

function schedule(): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    if (subscribers > 0 && document.visibilityState === 'visible') void poll();
    if (subscribers > 0) schedule();
  }, SCORE_UI.pollMs);
}

function onVisibility() {
  if (document.visibilityState === 'visible' && subscribers > 0) void poll();
}

/** Keep scores fresh while the calling panel is `active` (e.g. visible). */
export function useScoresFeed(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    subscribers++;
    if (subscribers === 1) {
      document.addEventListener('visibilitychange', onVisibility);
      void poll();
      schedule();
    }
    return () => {
      subscribers--;
      if (subscribers === 0) {
        document.removeEventListener('visibilitychange', onVisibility);
        if (timer) clearTimeout(timer);
        timer = null;
      }
    };
  }, [active]);
}

/** Ask for an immediate refresh (e.g. after editing groups). */
export const refreshScores = () => void poll();

export const useSnapshot = (tf: TimeframeId) => useScoreStore((s) => s.snapshots[tf]);

export function findAsset(snap: ScoreSnapshot | undefined, symbol: string): AssetScore | undefined {
  return snap?.assets.find((a) => a.symbol === symbol);
}

export function findGroup(snap: ScoreSnapshot | undefined, id: string): GroupScore | undefined {
  return snap?.groups.find((g) => g.id === id);
}

export const scoresReady = (status: ScoreState['status']) => status === SCORES_STATUS.ok;
