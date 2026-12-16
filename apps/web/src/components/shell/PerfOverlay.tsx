'use client';

// Performance overlay (Plans/6 §3.1): fps, long tasks, heap, panels, live symbols, requests and
// live batches, refreshed once per sample. Opened from the palette or with ?perf=1.
import { useEffect, useState } from 'react';
import { PERF_OVERLAY, PERF_TARGETS } from '@tcc/config/observability';
import { PERF_TEXT } from '@tcc/config/ui_text';
import { candleFeedCount } from '@/lib/market/candle-feed';
import { liveSymbolCount } from '@/lib/market/live';
import { perfLatest, startPerf, type PerfSnapshot } from '@/lib/perf';
import { themeColor, themeFont } from '@/lib/theme-vars';
import { useUiStore } from '@/lib/ui-store';
import { useWorkspaceStore } from '@/lib/workspace/store';

const TOP_ROUTES = 5;

export function PerfOverlay() {
  const open = useUiStore((s) => s.perfOpen);
  const setOpen = useUiStore((s) => s.setPerfOpen);

  // ?perf=1 opens it on load.
  useEffect(() => {
    if (new URLSearchParams(location.search).get(PERF_OVERLAY.queryParam)) setOpen(true);
  }, [setOpen]);

  if (!open) return null;
  return <PerfBody onClose={() => setOpen(false)} />;
}

function PerfBody({ onClose }: { onClose: () => void }) {
  const api = useWorkspaceStore((s) => s.api);
  const [snap, setSnap] = useState<{
    perf: PerfSnapshot | null;
    open: number;
    visible: number;
    live: number;
    feeds: number;
  }>({ perf: null, open: 0, visible: 0, live: 0, feeds: 0 });

  useEffect(() => {
    const stop = startPerf();
    const id = setInterval(() => {
      const panels = api?.panels ?? [];
      setSnap({
        perf: perfLatest(),
        open: panels.length,
        visible: panels.filter((p) => p.api.isVisible).length,
        live: liveSymbolCount(),
        feeds: candleFeedCount(),
      });
    }, PERF_OVERLAY.sampleMs);
    return () => {
      clearInterval(id);
      stop();
    };
  }, [api]);

  const p = snap.perf;
  const na = PERF_TEXT.unsupported;
  const rows: { label: string; value: string; bad?: boolean }[] = p
    ? [
        {
          label: PERF_TEXT.fps,
          value: p.medianFps === null ? na : String(p.medianFps),
          bad: p.medianFps !== null && p.medianFps < PERF_TARGETS.medianFps,
        },
        {
          label: PERF_TEXT.p95Frame,
          value: p.p95FrameMs === null ? na : PERF_TEXT.ms(p.p95FrameMs),
          bad: p.p95FrameMs !== null && p.p95FrameMs > PERF_TARGETS.p95FrameMs,
        },
        {
          label: PERF_TEXT.longTasks,
          value: String(p.longTasksPerMin),
          bad: p.longTasksPerMin > PERF_TARGETS.longTasksPerMin,
        },
        {
          label: PERF_TEXT.heap,
          value: p.heapMb === null ? na : PERF_TEXT.mb(p.heapMb),
          bad: p.heapMb !== null && p.heapMb > PERF_TARGETS.heapMb,
        },
        { label: PERF_TEXT.panels, value: `${snap.visible} / ${snap.open}` },
        { label: PERF_TEXT.liveSymbols, value: String(snap.live) },
        { label: PERF_TEXT.candleFeeds, value: String(snap.feeds) },
        { label: PERF_TEXT.requests, value: String(p.requestsPerMin) },
        { label: PERF_TEXT.sse, value: String(p.ssePerSec) },
      ]
    : [];

  return (
    <div
      role="status"
      className="fixed right-3 bottom-3 z-[3500] rounded-md border p-2 text-[11px]"
      style={{
        width: PERF_OVERLAY.width,
        background: themeColor('surfaceRaised'),
        borderColor: themeColor('borderStrong'),
        color: themeColor('text'),
        fontFamily: themeFont('data'),
        boxShadow: `0 12px 32px ${themeColor('shadow')}`,
      }}
    >
      <div className="mb-1 flex items-center">
        <span className="tracking-[0.1em] uppercase" style={{ color: themeColor('textFaint') }}>
          {PERF_TEXT.title}
        </span>
        <span className="flex-1" />
        <button
          type="button"
          className="px-1"
          style={{ color: themeColor('textMuted') }}
          title={PERF_TEXT.close}
          onClick={onClose}
        >
          ×
        </button>
      </div>
      {!p ? (
        <div style={{ color: themeColor('textMuted') }}>{PERF_TEXT.waiting}</div>
      ) : (
        <>
          {rows.map((r) => (
            <div key={r.label} className="flex justify-between tabular-nums">
              <span style={{ color: themeColor('textMuted') }}>{r.label}</span>
              <span style={{ color: r.bad ? themeColor('danger') : themeColor('text') }}>
                {r.value}
              </span>
            </div>
          ))}
          {p.routes.length > 0 && (
            <>
              <div className="mt-1" style={{ color: themeColor('textFaint') }}>
                {PERF_TEXT.topRoutes}
              </div>
              {p.routes.slice(0, TOP_ROUTES).map((r) => (
                <div key={r.path} className="flex justify-between tabular-nums">
                  <span className="truncate" style={{ color: themeColor('textMuted') }}>
                    {r.path}
                  </span>
                  <span>{r.count}</span>
                </div>
              ))}
            </>
          )}
        </>
      )}
    </div>
  );
}
