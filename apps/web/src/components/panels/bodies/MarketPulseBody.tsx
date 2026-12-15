'use client';

// Market Pulse: the overall market score for the panel's timeframe (big number + history), the
// three timeframes side by side, and the Crypto / US Equities sub-scores.
import { useRef } from 'react';
import type { CompositeScore, ScoreSnapshot } from '@tcc/core';
import { SCORE_SCALE } from '@tcc/config/scoring';
import { THEME } from '@tcc/config/theme';
import {
  INTERVAL_LABELS,
  INTERVAL_SECONDS,
  TIMEFRAMES,
  type TimeframeId,
} from '@tcc/config/timeframes';
import { SCORE_UI } from '@tcc/config/ui_config';
import { MARKET_PULSE_TEXT, SCORE_TEXT } from '@tcc/config/ui_text';
import { useScoreStore, useScoresFeed } from '@/lib/scores/store';
import { themeColor, themeFont } from '@/lib/theme-vars';
import { useElementSize } from '@/lib/use-element-size';
import { setPanelTimeframe } from '@/lib/workspace/link-bus';
import { useWorkspaceStore } from '@/lib/workspace/store';
import {
  bandAccent,
  fmtPct0,
  LineChart,
  ScoreBar,
  ScoresGate,
  ScoreValue,
  SectionTitle,
  sparkTimes,
  UpdatedAgo,
} from '../../scores/parts';
import type { PanelBodyProps } from '../registry';

const TIMEFRAME_IDS = Object.keys(TIMEFRAMES) as TimeframeId[];
const SCORE_DOMAIN: [number, number] = [SCORE_SCALE.min, SCORE_SCALE.max];

export function MarketPulseBody({ panelId, params }: PanelBodyProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { visible } = useElementSize(rootRef);
  useScoresFeed(visible);
  const snapshots = useScoreStore((s) => s.snapshots);
  const api = useWorkspaceStore((s) => s.api);
  const tf = params.timeframe;
  const snap = snapshots[tf];

  const pickTimeframe = (id: TimeframeId) => {
    const panel = api?.getPanel(panelId);
    if (panel) setPanelTimeframe(panel, id);
  };

  return (
    <div
      ref={rootRef}
      className="flex h-full flex-col overflow-y-auto px-3 pb-3 text-xs"
      style={{ fontFamily: themeFont('data') }}
    >
      <ScoresGate ready={!!snap}>
        {snap && <Pulse snap={snap} snapshots={snapshots} onPick={pickTimeframe} />}
      </ScoresGate>
    </div>
  );
}

function Pulse({
  snap,
  snapshots,
  onPick,
}: {
  snap: ScoreSnapshot;
  snapshots: Partial<Record<TimeframeId, ScoreSnapshot>>;
  onPick: (tf: TimeframeId) => void;
}) {
  const m = snap.market;
  const step = INTERVAL_SECONDS[snap.interval] * 1000;
  return (
    <>
      <SectionTitle right={<UpdatedAgo at={snap.computedAt} />}>
        {MARKET_PULSE_TEXT.overall} · {TIMEFRAMES[snap.timeframe].label}
      </SectionTitle>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
        <ScoreValue score={m.score} band={m.band} size="lg" />
        <span style={{ color: themeColor('textMuted') }} title={SCORE_TEXT.confidenceTitle}>
          {SCORE_TEXT.confidence} {fmtPct0(m.confidence)}
        </span>
        <span style={{ color: themeColor('textFaint') }} title={SCORE_TEXT.coverageTitle}>
          {SCORE_TEXT.coverage(Math.round(m.coverage * 100))}
        </span>
      </div>
      <div
        className="mt-2"
        title={SCORE_TEXT.historyTitle(m.spark.length, INTERVAL_LABELS[snap.interval])}
      >
        <LineChart
          series={[{ values: m.spark, color: bandAccent(m.band), label: SCORE_TEXT.market }]}
          times={sparkTimes(m.ts, m.spark.length, step)}
          domain={SCORE_DOMAIN}
          baseline={SCORE_SCALE.neutral}
          height={SCORE_UI.chartHeight / 2}
          format={(v) => v.toFixed(1)}
        />
      </div>

      <div className="mt-3 grid grid-cols-3 gap-1.5">
        {TIMEFRAME_IDS.map((id) => {
          const s = snapshots[id]?.market;
          const active = id === snap.timeframe;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onPick(id)}
              className="rounded border px-2 py-1.5 text-left"
              style={{
                borderColor: active ? themeColor('accent') : themeColor('border'),
                background: active ? themeColor('accentSoft') : 'transparent',
              }}
            >
              <div
                className="mb-1 text-[10px] tracking-[0.12em] uppercase"
                style={{ color: themeColor('textMuted') }}
              >
                {TIMEFRAMES[id].label}
              </div>
              <ScoreValue score={s?.score ?? null} band={s?.band ?? null} size="sm" />
              <div className="mt-1">
                <ScoreBar score={s?.score ?? null} />
              </div>
            </button>
          );
        })}
      </div>

      <SectionTitle
        right={
          <span style={{ color: themeColor('textFaint') }}>
            {MARKET_PULSE_TEXT.advDec(m.breadth.advancers, m.breadth.decliners)}
          </span>
        }
      >
        {MARKET_PULSE_TEXT.subScores}
      </SectionTitle>
      {m.composites.map((c) => (
        <CompositeRow key={c.id} c={c} snap={snap} />
      ))}
    </>
  );
}

function CompositeRow({ c, snap }: { c: CompositeScore; snap: ScoreSnapshot }) {
  const step = INTERVAL_SECONDS[snap.interval] * 1000;
  const missing = c.score === null;
  return (
    <div
      className="flex items-center gap-3 border-b py-1.5"
      style={{ borderColor: themeColor('border') }}
    >
      <span className="w-24 shrink-0" style={{ color: themeColor('textMuted') }}>
        {SCORE_TEXT.composites[c.id]}
      </span>
      {missing ? (
        <span className="text-[11px]" style={{ color: themeColor('textFaint') }}>
          {snap.equitiesUnavailable && c.id === 'equities'
            ? SCORE_TEXT.needsEquities
            : SCORE_TEXT.noScore}
        </span>
      ) : (
        <>
          <span className="w-28 shrink-0">
            <ScoreValue score={c.score} band={c.band} size="sm" />
          </span>
          <span className="min-w-0 flex-1">
            <LineChart
              series={[
                { values: c.spark, color: bandAccent(c.band), label: SCORE_TEXT.composites[c.id] },
              ]}
              times={sparkTimes(c.ts, c.spark.length, step)}
              domain={SCORE_DOMAIN}
              baseline={SCORE_SCALE.neutral}
            />
          </span>
          <span
            className="w-10 shrink-0 text-right"
            style={{ color: THEME.colors.textFaint }}
            title={SCORE_TEXT.confidenceTitle}
          >
            {fmtPct0(c.confidence)}
          </span>
        </>
      )}
    </div>
  );
}
