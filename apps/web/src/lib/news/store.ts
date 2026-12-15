'use client';
// The news feed for the whole window (stories, surges, source and LLM status). Every news panel
// reads this one store; a single poll of /api/news runs while at least one visible panel needs it
// (refcounted) and pauses while the browser tab is hidden. Same pattern as lib/scores/store.ts.
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import type { NewsFeed } from '@tcc/core';
import type { CalendarEvent } from '@tcc/data';
import { API_ROUTES, SCORES_STATUS, type ScoresStatus } from '@tcc/config/api_routes';
import { NEWS_UI } from '@tcc/config/ui_config';

interface NewsState {
  feed: NewsFeed | null;
  status: ScoresStatus | 'error' | null;
  fetchedAt: number;
}

export const useNewsStore = create<NewsState>(() => ({ feed: null, status: null, fetchedAt: 0 }));

let subscribers = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let inflight = false;

async function poll(): Promise<void> {
  if (inflight) return;
  inflight = true;
  try {
    const res = await fetch(API_ROUTES.news);
    const body = (await res.json()) as { status: ScoresStatus; feed: NewsFeed | null };
    useNewsStore.setState((s) => ({
      feed: body.feed ?? s.feed, // Keep the last good feed through a Redis blip
      status: body.status,
      fetchedAt: Date.now(),
    }));
  } catch {
    useNewsStore.setState({ status: 'error', fetchedAt: Date.now() });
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
  }, NEWS_UI.pollMs);
}

function onVisibility() {
  if (document.visibilityState === 'visible' && subscribers > 0) void poll();
}

/** Keep the news feed fresh while the calling panel is `active` (e.g. visible). */
export function useNewsFeed(active: boolean): void {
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

export const newsReady = (status: NewsState['status']) => status === SCORES_STATUS.ok;

// ---------------------------------------------------------------------------------------------
// Economic calendar
// ---------------------------------------------------------------------------------------------
export type CalendarState =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; events: CalendarEvent[] };

export function useCalendar(active: boolean): CalendarState {
  const [state, setState] = useState<CalendarState>({ status: 'loading' });
  useEffect(() => {
    if (!active) return;
    let stopped = false;
    const load = async () => {
      try {
        const res = await fetch(API_ROUTES.calendar);
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { events: CalendarEvent[] };
        if (!stopped) setState({ status: 'ready', events: body.events });
      } catch {
        if (!stopped) setState((s) => (s.status === 'ready' ? s : { status: 'error' }));
      }
    };
    void load();
    const id = setInterval(() => void load(), NEWS_UI.calendarPollMs);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [active]);
  return state;
}
