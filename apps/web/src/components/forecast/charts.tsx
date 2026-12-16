'use client';

// Forecast panel charts (Plans/5 §5): the fan of simulated price paths with the levels, histograms
// of hit times / terminal prices, and the reliability diagram. Plain SVG with hover read-outs.
import { useState } from 'react';
import type { ReliabilityBin } from '@tcc/core';
import { THEME } from '@tcc/config/theme';
import { FORECAST_TEXT } from '@tcc/config/ui_text';
import { formatPrice } from '@/lib/market/format';
import { themeColor } from '@/lib/theme-vars';

const C = THEME.colors;
const PAD = { left: 8, right: 64, top: 8, bottom: 18 };
const pct = (p: number) => `${(p * 100).toFixed(p < 0.1 ? 1 : 0)}%`;

export interface ChartLevel {
  tag: string;
  price: number;
  color: string;
}

function Tip({ x, y, width, children }: { x: number; y: number; width: number; children: string }) {
  const w = Math.min(width - 4, children.length * 6.2 + 12);
  const left = Math.max(2, Math.min(width - w - 2, x - w / 2));
  return (
    <g pointerEvents="none">
      <rect x={left} y={y} width={w} height={16} rx={3} fill={C.surfaceRaised} stroke={C.border} />
      <text x={left + 6} y={y + 11.5} fontSize={10} fill={C.text}>
        {children}
      </text>
    </g>
  );
}

/** Price percentiles over time (bands[i] for quantiles[i]) with the levels and the spot price. */
export function FanChart({
  t,
  quantiles,
  bands,
  spot,
  levels,
  width,
  height,
}: {
  t: number[];
  quantiles: number[];
  bands: number[][];
  spot: number;
  levels: ChartLevel[];
  width: number;
  height: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  if (!t.length || width <= PAD.left + PAD.right) return null;
  const all = [spot, ...levels.map((l) => l.price), ...bands.flat()];
  const min = Math.min(...all);
  const max = Math.max(...all);
  const pad = (max - min) * 0.05 || spot * 0.01;
  const y0 = min - pad;
  const y1 = max + pad;
  const tMax = t[t.length - 1]!;
  const iw = width - PAD.left - PAD.right;
  const ih = height - PAD.top - PAD.bottom;
  const X = (ms: number) => PAD.left + (ms / tMax) * iw;
  const Y = (p: number) => PAD.top + (1 - (p - y0) / (y1 - y0)) * ih;
  const pts = (arr: number[]) => arr.map((v, i) => `${X(t[i]!)},${Y(v)}`);
  const area = (lo: number[], hi: number[]) =>
    `M${X(0)},${Y(spot)} L${pts(hi).join(' L')} L${pts(lo).reverse().join(' L')} Z`;
  const mid = Math.floor(quantiles.length / 2);
  const outer = [bands[0]!, bands[bands.length - 1]!] as const;
  const inner = bands.length >= 4 ? ([bands[1]!, bands[bands.length - 2]!] as const) : null;

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ms = ((e.clientX - rect.left - PAD.left) / iw) * tMax;
    let best = 0;
    for (let i = 0; i < t.length; i++) if (Math.abs(t[i]! - ms) < Math.abs(t[best]! - ms)) best = i;
    setHover(best);
  };
  return (
    <svg
      width={width}
      height={height}
      className="block shrink-0"
      onMouseMove={onMove}
      onMouseLeave={() => setHover(null)}
    >
      <path d={area(outer[0], outer[1])} fill={C.accentAlt} opacity={0.14} />
      {inner && <path d={area(inner[0], inner[1])} fill={C.accentAlt} opacity={0.26} />}
      <polyline
        points={`${X(0)},${Y(spot)} ${pts(bands[mid]!).join(' ')}`}
        fill="none"
        stroke={C.accentAlt}
        strokeWidth={2}
      />
      <line
        x1={PAD.left}
        x2={PAD.left + iw}
        y1={Y(spot)}
        y2={Y(spot)}
        stroke={C.textFaint}
        strokeDasharray="2 3"
      />
      <text x={PAD.left + iw + 4} y={Y(spot) + 3} fontSize={10} fill={C.textMuted}>
        {formatPrice(spot)}
      </text>
      {levels.map((l) => (
        <g key={l.tag}>
          <line
            x1={PAD.left}
            x2={PAD.left + iw}
            y1={Y(l.price)}
            y2={Y(l.price)}
            stroke={l.color}
            strokeDasharray="5 3"
            strokeWidth={1.5}
          />
          <text x={PAD.left + iw + 4} y={Y(l.price) + 3} fontSize={10} fill={l.color}>
            {`${l.tag} ${formatPrice(l.price)}`}
          </text>
        </g>
      ))}
      <text x={PAD.left} y={height - 4} fontSize={10} fill={C.textFaint}>
        0
      </text>
      <text x={PAD.left + iw} y={height - 4} fontSize={10} fill={C.textFaint} textAnchor="end">
        {FORECAST_TEXT.duration(tMax)}
      </text>
      {hover !== null && (
        <>
          <line
            x1={X(t[hover]!)}
            x2={X(t[hover]!)}
            y1={PAD.top}
            y2={PAD.top + ih}
            stroke={C.borderStrong}
          />
          <circle
            cx={X(t[hover]!)}
            cy={Y(bands[mid]![hover]!)}
            r={4}
            fill={C.accentAlt}
            stroke={C.surface}
            strokeWidth={2}
          />
          <Tip x={X(t[hover]!)} y={PAD.top} width={width}>
            {`${FORECAST_TEXT.hover(FORECAST_TEXT.duration(t[hover]!))} · ${bands
              .filter((_, i) => i === 0 || i === mid || i === bands.length - 1)
              .map(
                (b, i) =>
                  `${[quantiles[0], quantiles[mid], quantiles[quantiles.length - 1]][i]! * 100}% ${formatPrice(b[hover]!)}`,
              )
              .join(' · ')}`}
          </Tip>
        </>
      )}
    </svg>
  );
}

/** Bars over bins: one series, or two stacked (lower / upper). */
export function Histogram({
  edges,
  series,
  label,
  width,
  height,
  markers = [],
}: {
  edges: number[];
  series: { values: number[]; color: string; name: string }[];
  /** Bin range label for the tooltip. */
  label: (from: number, to: number) => string;
  width: number;
  height: number;
  /** Vertical marker lines (e.g. levels on a price histogram), in edge units. */
  markers?: { at: number; color: string }[];
}) {
  const [hover, setHover] = useState<number | null>(null);
  const n = edges.length - 1;
  if (n <= 0 || width <= 20) return null;
  const pad = { left: 4, right: 4, top: 20, bottom: 14 };
  const iw = width - pad.left - pad.right;
  const ih = height - pad.top - pad.bottom;
  const totals = Array.from({ length: n }, (_, i) => series.reduce((s, x) => s + x.values[i]!, 0));
  const peak = Math.max(...totals) || 1;
  const bw = iw / n;
  const e0 = edges[0]!;
  const eN = edges[n]!;
  const X = (v: number) => pad.left + ((v - e0) / (eN - e0)) * iw;
  return (
    <svg
      width={width}
      height={height}
      className="block shrink-0"
      onMouseLeave={() => setHover(null)}
    >
      {Array.from({ length: n }, (_, i) => {
        let yTop = pad.top + ih;
        return (
          <g key={i} onMouseEnter={() => setHover(i)}>
            <rect x={pad.left + i * bw} y={pad.top} width={bw} height={ih} fill="transparent" />
            {series.map((s) => {
              const h = (s.values[i]! / peak) * ih;
              yTop -= h;
              return h > 0 ? (
                <rect
                  key={s.name}
                  x={pad.left + i * bw + 1}
                  y={yTop}
                  width={Math.max(1, bw - 2)}
                  height={h}
                  rx={Math.min(2, h / 2)}
                  fill={s.color}
                  opacity={hover === null || hover === i ? 0.9 : 0.55}
                />
              ) : null;
            })}
          </g>
        );
      })}
      {markers.map((m) =>
        m.at >= e0 && m.at <= eN ? (
          <line
            key={m.at}
            x1={X(m.at)}
            x2={X(m.at)}
            y1={pad.top}
            y2={pad.top + ih}
            stroke={m.color}
            strokeDasharray="4 3"
          />
        ) : null,
      )}
      <line
        x1={pad.left}
        x2={pad.left + iw}
        y1={pad.top + ih}
        y2={pad.top + ih}
        stroke={C.border}
      />
      {hover !== null && (
        <Tip x={pad.left + (hover + 0.5) * bw} y={0} width={width}>
          {`${label(edges[hover]!, edges[hover + 1]!)} · ${series
            .map((s) =>
              series.length > 1 ? `${s.name} ${pct(s.values[hover]!)}` : pct(s.values[hover]!),
            )
            .join(' · ')}`}
        </Tip>
      )}
    </svg>
  );
}

/** Reliability diagram: mean forecast vs observed frequency per bin (dot area ~ count). */
export function ReliabilityChart({ bins, size }: { bins: ReliabilityBin[]; size: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const pad = 18;
  const s = size - pad * 2;
  const X = (p: number) => pad + p * s;
  const Y = (p: number) => pad + (1 - p) * s;
  const maxN = Math.max(1, ...bins.map((b) => b.n));
  return (
    <svg width={size} height={size} className="block shrink-0" onMouseLeave={() => setHover(null)}>
      <rect x={pad} y={pad} width={s} height={s} fill="none" stroke={C.border} />
      <line x1={X(0)} y1={Y(0)} x2={X(1)} y2={Y(1)} stroke={C.textFaint} strokeDasharray="3 3" />
      <text x={pad} y={size - 4} fontSize={9} fill={C.textFaint}>
        0
      </text>
      <text x={X(1)} y={size - 4} fontSize={9} fill={C.textFaint} textAnchor="end">
        100%
      </text>
      {bins.map((b, i) =>
        b.n > 0 && b.meanP !== null && b.observed !== null ? (
          <circle
            key={i}
            cx={X(b.meanP)}
            cy={Y(b.observed)}
            r={3 + 5 * Math.sqrt(b.n / maxN)}
            fill={C.accent}
            fillOpacity={hover === i ? 0.9 : 0.6}
            stroke={C.surface}
            strokeWidth={2}
            onMouseEnter={() => setHover(i)}
          />
        ) : null,
      )}
      {hover !== null && bins[hover] && (
        <Tip x={size / 2} y={0} width={size}>
          {`${pct(bins[hover].meanP ?? 0)} → ${pct(bins[hover].observed ?? 0)} · n ${bins[hover].n}`}
        </Tip>
      )}
    </svg>
  );
}

/** Small colored swatch + label for legends. */
export function Swatch({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1" style={{ color: themeColor('textMuted') }}>
      <span className="inline-block h-2 w-2 rounded-sm" style={{ background: color }} />
      {label}
    </span>
  );
}
