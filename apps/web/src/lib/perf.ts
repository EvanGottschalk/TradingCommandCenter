'use client';

// Browser performance sampler behind the perf overlay (Plans/6 §3.1). Active only while the overlay
// is open (reference-counted): a requestAnimationFrame loop for frame times, a long-task observer,
// a fetch wrapper counting requests by route, and counters other modules bump (`perfCount`).
// Samples are kept on window.__tccPerf so a run can be read back exactly.
import { PERF_OVERLAY } from '@tcc/config/observability';

export interface PerfSample {
  t: number;
  medianFps: number | null;
  p95FrameMs: number | null;
  longTasksPerMin: number;
  heapMb: number | null;
  requestsPerMin: number;
  ssePerSec: number;
}

export interface PerfSnapshot extends PerfSample {
  /** Requests in the window by pathname, most first. */
  routes: { path: string; count: number }[];
}

interface PerfGlobal {
  samples: PerfSample[];
  latest: () => PerfSnapshot | null;
}

declare global {
  interface Window {
    __tccPerf?: PerfGlobal;
  }
}

let active = 0;
let raf = 0;
let lastFrame = 0;
let sampler: ReturnType<typeof setInterval> | null = null;
let observer: PerformanceObserver | null = null;
let originalFetch: typeof fetch | null = null;

const frames: { t: number; dt: number }[] = [];
const longTasks: number[] = [];
const requests: { t: number; path: string }[] = [];
const counters = new Map<string, number[]>();
let latest: PerfSnapshot | null = null;
const samples: PerfSample[] = [];

/** Count one event (e.g. an SSE batch) while sampling is active. Cheap no-op otherwise. */
export function perfCount(name: string): void {
  if (!active) return;
  let list = counters.get(name);
  if (!list) counters.set(name, (list = []));
  list.push(performance.now());
}

const quantile = (sorted: number[], q: number) =>
  sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]! : null;

function prune<T>(list: T[], cutoff: number, time: (x: T) => number) {
  let i = 0;
  while (i < list.length && time(list[i]!) < cutoff) i++;
  if (i) list.splice(0, i);
}

function frame(now: number) {
  if (lastFrame) frames.push({ t: now, dt: now - lastFrame });
  lastFrame = now;
  raf = requestAnimationFrame(frame);
}

function sample() {
  const now = performance.now();
  const cutoff = now - PERF_OVERLAY.windowMs;
  prune(frames, cutoff, (f) => f.t);
  prune(longTasks, cutoff, (t) => t);
  prune(requests, cutoff, (r) => r.t);
  for (const list of counters.values()) prune(list, cutoff, (t) => t);

  const windowMin = PERF_OVERLAY.windowMs / 60_000;
  const dts = frames.map((f) => f.dt).sort((a, b) => a - b);
  const medianDt = quantile(dts, 0.5);
  const byPath = new Map<string, number>();
  for (const r of requests) byPath.set(r.path, (byPath.get(r.path) ?? 0) + 1);
  const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
  const sse = (counters.get('sse') ?? []).filter((t) => t >= now - 1000).length;

  const s: PerfSample = {
    t: Date.now(),
    medianFps: medianDt ? Math.round(1000 / medianDt) : null,
    p95FrameMs: quantile(dts, 0.95),
    longTasksPerMin: Math.round(longTasks.length / windowMin),
    heapMb: memory ? Math.round(memory.usedJSHeapSize / 1048576) : null,
    requestsPerMin: Math.round(requests.length / windowMin),
    ssePerSec: sse,
  };
  samples.push(s);
  if (samples.length > PERF_OVERLAY.historySamples) samples.shift();
  latest = {
    ...s,
    routes: [...byPath].map(([path, count]) => ({ path, count })).sort((a, b) => b.count - a.count),
  };
}

function wrapFetch() {
  originalFetch = window.fetch;
  const inner = originalFetch;
  window.fetch = (input, init) => {
    try {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      requests.push({ t: performance.now(), path: new URL(url, location.href).pathname });
    } catch {
      // Never let counting break a request
    }
    return inner(input, init);
  };
}

/** Start sampling (reference-counted). Returns the stop function. */
export function startPerf(): () => void {
  active++;
  if (active === 1) {
    lastFrame = 0;
    raf = requestAnimationFrame(frame);
    sampler = setInterval(sample, PERF_OVERLAY.sampleMs);
    try {
      observer = new PerformanceObserver((list) => {
        for (const e of list.getEntries()) longTasks.push(e.startTime);
      });
      observer.observe({ type: 'longtask', buffered: false });
    } catch {
      observer = null; // Long-task timing unsupported (non-Chromium)
    }
    wrapFetch();
    window.__tccPerf = { samples, latest: () => latest };
  }
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    active--;
    if (active > 0) return;
    cancelAnimationFrame(raf);
    if (sampler) clearInterval(sampler);
    observer?.disconnect();
    if (originalFetch) window.fetch = originalFetch;
    originalFetch = null;
    frames.length = longTasks.length = requests.length = 0;
    counters.clear();
  };
}

export const perfLatest = () => latest;
