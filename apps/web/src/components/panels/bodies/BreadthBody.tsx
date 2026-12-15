'use client';

// Breadth: how many members of a group (or the whole market) take part in the move: % above
// VWAP and EMA 50, advancers vs decliners, how much members' scores disagree, and members ranked.
import { useRef } from 'react';
import type { AssetScore, BreadthStats } from '@tcc/core';
import { FEATURE_PARAMS } from '@tcc/config/scoring';
import { THEME } from '@tcc/config/theme';
import { SCORE_UI } from '@tcc/config/ui_config';
import { BREADTH_TEXT, NUMBER_TEXT, SCORE_TEXT } from '@tcc/config/ui_text';
import { useScoresFeed } from '@/lib/scores/store';
import { scoredMembers, useSubjectScore } from '@/lib/scores/subject';
import { themeColor, themeFont } from '@/lib/theme-vars';
import { useElementSize } from '@/lib/use-element-size';
import { useSendSubject } from '@/lib/workspace/send';
import { subjectLabel } from '@/lib/workspace/subject';
import {
  fmtScore,
  LineChart,
  Message,
  ScoreBar,
  ScoresGate,
  scoreColor,
  SectionTitle,
  UpdatedAgo,
} from '../../scores/parts';
import type { PanelBodyProps } from '../registry';

const C = THEME.colors;
const PCT_DOMAIN: [number, number] = [0, 100];
const HALF = 50;
const EMA_LABEL = BREADTH_TEXT.aboveEma(FEATURE_PARAMS.breadthEma);

const pct = (v: number | null) =>
  v === null ? NUMBER_TEXT.noValue : `${v.toFixed(0)}${NUMBER_TEXT.percent}`;

export function BreadthBody({ params }: PanelBodyProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { visible } = useElementSize(rootRef);
  useScoresFeed(visible);
  const send = useSendSubject(params);
  const { result, snapshot } = useSubjectScore(params.subject, params.timeframe, visible);
  const breadth: BreadthStats | null =
    result && result.kind !== 'asset' ? result.score.breadth : null;
  const members: AssetScore[] = (() => {
    if (!snapshot || !result) return [];
    return scoredMembers(result, snapshot)
      .sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
      .slice(0, SCORE_UI.groupMembersShown);
  })();

  return (
    <div
      ref={rootRef}
      className="flex h-full flex-col overflow-y-auto px-3 pb-3 text-xs"
      style={{ fontFamily: themeFont('data') }}
    >
      <ScoresGate ready={!!snapshot}>
        {!breadth || breadth.members === 0 ? (
          <Message>{SCORE_TEXT.noScore}</Message>
        ) : (
          <>
            <SectionTitle right={snapshot && <UpdatedAgo at={snapshot.computedAt} />}>
              {subjectLabel(params.subject)}
            </SectionTitle>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2">
              <Stat
                label={BREADTH_TEXT.aboveVwap}
                value={pct(breadth.aboveVwapPct)}
                score={breadth.aboveVwapPct}
              />
              <Stat
                label={EMA_LABEL}
                value={pct(breadth.aboveEmaPct)}
                score={breadth.aboveEmaPct}
              />
              <div>
                <div
                  className="text-[10px] tracking-[0.1em] uppercase"
                  style={{ color: themeColor('textFaint') }}
                >
                  {BREADTH_TEXT.advanceDecline}
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span style={{ color: themeColor('text'), fontSize: 16 }}>
                    {breadth.advancers}
                  </span>
                  <span style={{ color: themeColor('textFaint') }}>/</span>
                  <span style={{ color: themeColor('text'), fontSize: 16 }}>
                    {breadth.decliners}
                  </span>
                  <span style={{ color: themeColor('textFaint') }}>
                    {BREADTH_TEXT.unchanged(breadth.unchanged)}
                  </span>
                </div>
                <AdBar adv={breadth.advancers} dec={breadth.decliners} unch={breadth.unchanged} />
              </div>
              <div title={BREADTH_TEXT.dispersionTitle}>
                <div
                  className="text-[10px] tracking-[0.1em] uppercase"
                  style={{ color: themeColor('textFaint') }}
                >
                  {BREADTH_TEXT.dispersion}
                </div>
                <div className="mt-1" style={{ color: themeColor('text'), fontSize: 16 }}>
                  {breadth.dispersion === null
                    ? NUMBER_TEXT.noValue
                    : breadth.dispersion.toFixed(1)}
                </div>
              </div>
            </div>

            <SectionTitle
              right={
                <span className="flex gap-3 normal-case tracking-normal">
                  <Legend color={C.accent} label={EMA_LABEL} />
                  <Legend color={C.accentAlt} label={BREADTH_TEXT.aboveVwap} />
                </span>
              }
            >
              {BREADTH_TEXT.history}
            </SectionTitle>
            <LineChart
              series={[
                {
                  values: breadth.history.map((h) => h.aboveEmaPct),
                  color: C.accent,
                  label: EMA_LABEL,
                },
                {
                  values: breadth.history.map((h) => h.aboveVwapPct),
                  color: C.accentAlt,
                  label: BREADTH_TEXT.aboveVwap,
                },
              ]}
              times={breadth.history.map((h) => h.ts)}
              domain={PCT_DOMAIN}
              baseline={HALF}
              height={SCORE_UI.chartHeight}
              format={(v) => `${v.toFixed(0)}${NUMBER_TEXT.percent}`}
            />

            <SectionTitle>{BREADTH_TEXT.members}</SectionTitle>
            <div className="flex flex-col">
              {members.map((a) => (
                <button
                  key={a.symbol}
                  type="button"
                  onClick={() => send?.({ kind: 'asset', symbol: a.symbol })}
                  title={send ? SCORE_TEXT.sendHint : SCORE_TEXT.linkFirst}
                  className="flex items-center gap-2 border-b py-0.5 text-left hover:bg-[var(--tcc-color-surface-hover)]"
                  style={{ borderColor: themeColor('border') }}
                >
                  <span className="w-14 shrink-0" style={{ color: themeColor('text') }}>
                    {a.symbol}
                  </span>
                  <span
                    className="w-8 shrink-0 rounded-sm text-center tabular-nums"
                    style={{ background: scoreColor(a.score), color: themeColor('text') }}
                  >
                    {fmtScore(a.score)}
                  </span>
                  <span className="flex-1">
                    <ScoreBar score={a.score} />
                  </span>
                  <span
                    className="w-16 shrink-0 text-right tabular-nums"
                    style={{ color: (a.changePct ?? 0) >= 0 ? C.bullish : C.bearish }}
                  >
                    {a.changePct === null
                      ? NUMBER_TEXT.noValue
                      : `${a.changePct > 0 ? '+' : ''}${a.changePct.toFixed(2)}${NUMBER_TEXT.percent}`}
                  </span>
                </button>
              ))}
            </div>
          </>
        )}
      </ScoresGate>
    </div>
  );
}

function Stat({ label, value, score }: { label: string; value: string; score: number | null }) {
  return (
    <div>
      <div
        className="text-[10px] tracking-[0.1em] uppercase"
        style={{ color: themeColor('textFaint') }}
      >
        {label}
      </div>
      <div className="mt-1" style={{ color: themeColor('text'), fontSize: 16 }}>
        {value}
      </div>
      <div className="mt-1">
        <ScoreBar score={score} />
      </div>
    </div>
  );
}

function AdBar({ adv, dec, unch }: { adv: number; dec: number; unch: number }) {
  const total = adv + dec + unch || 1;
  return (
    <div className="mt-1 flex h-1.5 gap-[2px] overflow-hidden rounded-full">
      {adv > 0 && <span style={{ width: `${(adv / total) * 100}%`, background: C.bullish }} />}
      {unch > 0 && <span style={{ width: `${(unch / total) * 100}%`, background: C.textFaint }} />}
      {dec > 0 && <span style={{ width: `${(dec / total) * 100}%`, background: C.bearish }} />}
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1" style={{ color: themeColor('textMuted') }}>
      <span className="inline-block h-0.5 w-3" style={{ background: color }} />
      {label}
    </span>
  );
}
