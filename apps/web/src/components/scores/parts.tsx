'use client';
// Building blocks shared by the score panels: score colors (a diverging bearish ↔ gray ↔ bullish
// scale; numbers always shown beside the color), bars, sparklines with hover, status messages.
import { useRef, useState, type ReactNode } from 'react';
import type { ScoreBandId } from '@tcc/config/scoring';
import { SCORE_SCALE } from '@tcc/config/scoring';
import { THEME } from '@tcc/config/theme';
import { SCORE_UI } from '@tcc/config/ui_config';
import { FETCH_STATE_TEXT, NUMBER_TEXT, SCORE_TEXT } from '@tcc/config/ui_text';
import { API_ERROR_CODES, SCORES_STATUS } from '@tcc/config/api_routes';
import { refreshPoll } from '@/lib/poll';
import { useScoreStore } from '@/lib/scores/store';
import { themeColor, themeFont } from '@/lib/theme-vars';
import { useNow } from '@/lib/use-now';

const C = THEME.colors;

/** Cell/fill color for a score: gray at neutral, full bullish/bearish color at ±heatmapFullAt. */
export function scoreColor(score: number | null | undefined): string {
  if (score === null || score === undefined || !Number.isFinite(score)) return C.surfaceRaised;
  const offset = score - SCORE_SCALE.neutral;
  const t = Math.min(1, Math.abs(offset) / SCORE_UI.heatmapFullAt);
  if (t === 0) return C.scoreNeutral;
  const pct = Math.round(SCORE_UI.heatmapMinAlphaPct + (100 - SCORE_UI.heatmapMinAlphaPct) * t);
  const pole = offset > 0 ? C.bullish : C.bearish;
  return `color-mix(in oklab, ${pole} ${pct}%, ${C.scoreNeutral})`;
}

/** Line/dot color: plain bullish / bearish / muted by band. */
export function bandAccent(band: ScoreBandId | null | undefined): string {
  if (band === 'bull' || band === 'strongBull') return C.bullish;
  if (band === 'bear' || band === 'strongBear') return C.bearish;
  return C.textMuted;
}

export const fmtScore = (v: number | null | undefined) =>
  v === null || v === undefined || !Number.isFinite(v) ? NUMBER_TEXT.noValue : v.toFixed(0);

export const fmtPct0 = (v: number | null | undefined) =>
  v === null || v === undefined || !Number.isFinite(v)
    ? NUMBER_TEXT.noValue
    : `${Math.round(v * 100)}${NUMBER_TEXT.percent}`;

/** Score number + band label with a colored dot. */
export function ScoreValue({
  score,
  band,
  size = 'md',
}: {
  score: number | null;
  band: ScoreBandId | null;
  size?: 'sm' | 'md' | 'lg';
}) {
  const fontSize = size === 'lg' ? 28 : size === 'md' ? 16 : 12;
  return (
    <span className="inline-flex items-baseline gap-1.5 whitespace-nowrap">
      <span
        className="tabular-nums"
        style={{
          fontSize,
          lineHeight: 1,
          color: themeColor('text'),
          fontFamily: themeFont('data'),
        }}
      >
        {fmtScore(score)}
      </span>
      {band && (
        <span
          className="inline-flex items-center gap-1 text-[11px]"
          style={{ color: themeColor('textMuted') }}
        >
          <span
            className="inline-block h-1.5 w-1.5 rounded-full"
            style={{ background: bandAccent(band) }}
          />
          {SCORE_TEXT.bands[band]}
        </span>
      )}
    </span>
  );
}

/** 0–100 track; the fill runs from the neutral midpoint to the score. */
export function ScoreBar({ score, width }: { score: number | null; width?: number | string }) {
  const h = SCORE_UI.scoreBarHeight;
  const mid = SCORE_SCALE.neutral;
  const has = score !== null && Number.isFinite(score);
  const lo = has ? Math.min(score, mid) : mid;
  const hi = has ? Math.max(score, mid) : mid;
  return (
    <span
      className="relative inline-block overflow-hidden rounded-full align-middle"
      style={{ width: width ?? '100%', height: h, background: themeColor('border') }}
    >
      {has && (
        <span
          className="absolute top-0 bottom-0 rounded-full"
          style={{
            left: `${lo}%`,
            width: `${Math.max(1, hi - lo)}%`,
            background: score >= mid ? C.bullish : C.bearish,
          }}
        />
      )}
      <span
        className="absolute top-0 bottom-0"
        style={{ left: `${mid}%`, width: 1, background: themeColor('textFaint') }}
      />
    </span>
  );
}

export interface SparkSeries {
  values: readonly (number | null)[];
  color: string;
  label?: string;
}

/**
 * Line chart with a hover crosshair + tooltip. `times` (epoch ms) label the tooltip. One y-axis
 * only: every series shares `domain`.
 */
export function LineChart({
  series,
  times,
  domain,
  baseline,
  height = SCORE_UI.sparkHeight,
  format = (v) => v.toFixed(1),
  bars = false,
}: {
  series: readonly SparkSeries[];
  times?: readonly number[];
  domain?: [number, number];
  baseline?: number;
  height?: number;
  format?: (v: number) => string;
  /** Draw the first series as bars from the baseline (e.g. funding). */
  bars?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const n = Math.max(0, ...series.map((s) => s.values.length));
  const all = series
    .flatMap((s) => s.values)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  if (n < 2 || all.length === 0) {
    return <div style={{ height }} />;
  }
  let [min, max] = domain ?? [Math.min(...all), Math.max(...all)];
  if (baseline !== undefined && !domain) {
    min = Math.min(min, baseline);
    max = Math.max(max, baseline);
  }
  if (max === min) {
    max += 1;
    min -= 1;
  }
  const W = 1000;
  const x = (i: number) => (i / (n - 1)) * W;
  const y = (v: number) => height - 1 - ((v - min) / (max - min)) * (height - 2);
  const path = (values: readonly (number | null)[]) => {
    let d = '';
    let pen = false;
    values.forEach((v, i) => {
      if (v === null || !Number.isFinite(v)) {
        pen = false;
        return;
      }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const onMove = (e: React.MouseEvent) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const i = Math.round(((e.clientX - rect.left) / rect.width) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };
  const barW = W / n;
  return (
    <div
      ref={ref}
      className="relative w-full"
      style={{ height }}
      onMouseMove={onMove}
      onMouseLeave={() => setHover(null)}
    >
      <svg
        viewBox={`0 0 ${W} ${height}`}
        preserveAspectRatio="none"
        className="block h-full w-full"
      >
        {baseline !== undefined && (
          <line
            x1={0}
            x2={W}
            y1={y(baseline)}
            y2={y(baseline)}
            stroke={C.textFaint}
            strokeDasharray="4 4"
            vectorEffect="non-scaling-stroke"
            strokeWidth={1}
          />
        )}
        {bars && series[0]
          ? series[0].values.map((v, i) => {
              if (v === null || !Number.isFinite(v)) return null;
              const b = baseline ?? 0;
              const top = Math.min(y(v), y(b));
              return (
                <rect
                  key={i}
                  x={i * barW + barW * 0.15}
                  width={barW * 0.7}
                  y={top}
                  height={Math.max(1, Math.abs(y(v) - y(b)))}
                  fill={v >= b ? C.bullish : C.bearish}
                />
              );
            })
          : series.map((s, k) => (
              <path
                key={k}
                d={path(s.values)}
                fill="none"
                stroke={s.color}
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
              />
            ))}
        {hover !== null && (
          <line
            x1={x(hover)}
            x2={x(hover)}
            y1={0}
            y2={height}
            stroke={C.textMuted}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
      {hover !== null && (
        <div
          className="pointer-events-none absolute z-10 rounded border px-1.5 py-1 text-[10px] whitespace-nowrap"
          style={{
            top: 0,
            [hover > n / 2 ? 'right' : 'left']:
              `${hover > n / 2 ? ((n - 1 - hover) / (n - 1)) * 100 : (hover / (n - 1)) * 100}%`,
            background: themeColor('surfaceRaised'),
            borderColor: themeColor('borderStrong'),
            color: themeColor('text'),
            fontFamily: themeFont('data'),
          }}
        >
          {times?.[hover] !== undefined && (
            <div style={{ color: themeColor('textMuted') }}>
              {new Date(times[hover]!).toLocaleString(undefined, {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </div>
          )}
          {series.map((s, k) => {
            const v = s.values[hover];
            return (
              <div key={k} className="flex items-center gap-1">
                <span
                  className="inline-block h-1.5 w-1.5 rounded-full"
                  style={{ background: s.color }}
                />
                {s.label && <span style={{ color: themeColor('textMuted') }}>{s.label}</span>}
                <span>
                  {v === null || v === undefined || !Number.isFinite(v)
                    ? NUMBER_TEXT.noValue
                    : format(v)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Times for a spark history ending at `lastTs`, one bar apart. */
export function sparkTimes(lastTs: number, count: number, stepMs: number): number[] {
  return Array.from({ length: count }, (_, k) => lastTs - (count - 1 - k) * stepMs);
}

/**
 * A centered panel message. Pass `retry` (a failed poll state) to add the failure reason and a
 * Retry action that refetches that URL for every panel sharing it.
 */
export function Message({
  children,
  retry,
}: {
  children: ReactNode;
  retry?: { key: string; code: string };
}) {
  const reason =
    retry?.code === API_ERROR_CODES.rateLimited
      ? FETCH_STATE_TEXT.rateLimited
      : retry?.code === 'network'
        ? FETCH_STATE_TEXT.network
        : null;
  return (
    <div
      className="flex h-full flex-col items-center justify-center p-4 text-center text-xs leading-relaxed"
      style={{ color: themeColor('textMuted') }}
    >
      <div className="max-w-sm">{children}</div>
      {reason && (
        <div className="mt-1 max-w-sm" style={{ color: themeColor('textFaint') }}>
          {reason}
        </div>
      )}
      {retry && (
        <button
          type="button"
          className="tcc-button mt-2 rounded px-3 py-1"
          onClick={() => refreshPoll(retry.key)}
        >
          {FETCH_STATE_TEXT.retry}
        </button>
      )}
    </div>
  );
}

/** A thin note while a poll is failing but last-good data is still shown. */
export function StaleNote({ state }: { state: { status: string; stale?: boolean } | null }) {
  if (state?.status !== 'ready' || !state.stale) return null;
  return (
    <div
      className="shrink-0 py-1 text-[10px]"
      role="status"
      style={{ color: themeColor('warning') }}
    >
      {FETCH_STATE_TEXT.stale}
    </div>
  );
}

/** Shows the right message until scores exist; then renders children. */
export function ScoresGate({ ready, children }: { ready: boolean; children: ReactNode }) {
  const status = useScoreStore((s) => s.status);
  if (ready) return <>{children}</>;
  if (status === null) return <Message>{SCORE_TEXT.loading}</Message>;
  if (status === SCORES_STATUS.noRedis) return <Message>{SCORE_TEXT.noRedis}</Message>;
  if (status === 'error') return <Message>{SCORE_TEXT.failed}</Message>;
  return <Message>{SCORE_TEXT.waiting}</Message>;
}

/** "Updated 12s ago" (marked stale when old). */
export function UpdatedAgo({ at }: { at: number }) {
  const now = useNow();
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  const stale = now - at > SCORE_UI.staleAfterMs;
  return (
    <span style={{ color: stale ? themeColor('warning') : themeColor('textFaint') }}>
      {SCORE_TEXT.updated(SCORE_TEXT.ago(seconds))}
      {stale && ` · ${SCORE_TEXT.stale}`}
    </span>
  );
}

/** Segmented choice (one of a few options), e.g. Long / Short or a window length. */
export function Seg<T extends string | number>({
  options,
  value,
  label,
  title,
  onChange,
}: {
  options: readonly T[];
  value: T;
  label: (v: T) => string;
  title?: (v: T) => string;
  onChange: (v: T) => void;
}) {
  return (
    <div
      className="flex shrink-0 overflow-hidden rounded border"
      style={{ borderColor: themeColor('border') }}
    >
      {options.map((o) => (
        <button
          key={String(o)}
          type="button"
          onClick={() => onChange(o)}
          title={title?.(o)}
          className="tcc-seg px-2 py-0.5 whitespace-nowrap"
          data-active={o === value ? '' : undefined}
        >
          {label(o)}
        </button>
      ))}
    </div>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div
      className="flex items-center gap-2 pt-3 pb-1 text-[10px] tracking-[0.15em] uppercase"
      style={{ color: themeColor('textFaint') }}
    >
      <span>{children}</span>
      <span className="flex-1" />
      {right}
    </div>
  );
}
