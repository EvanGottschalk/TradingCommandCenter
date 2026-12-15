'use client';

// Scorecard: the composite score explained. Each component's score, its share of the weight
// (missing components' weight is shared out), and the points it adds to or takes from 50, plus
// confidence, coverage and the score's history.
import { useRef } from 'react';
import {
  COMPONENT_WEIGHTS,
  PENDING_COMPONENTS,
  SCORE_SCALE,
  type ScoreComponentId,
} from '@tcc/config/scoring';
import { INTERVAL_LABELS, INTERVAL_SECONDS } from '@tcc/config/timeframes';
import { SCORE_UI } from '@tcc/config/ui_config';
import { NUMBER_TEXT, SCORE_TEXT, SCORECARD_TEXT } from '@tcc/config/ui_text';
import { formatPrice } from '@/lib/market/format';
import { useScoresFeed } from '@/lib/scores/store';
import {
  applicableComponents,
  useSubjectScore,
  type SubjectScoreResult,
} from '@/lib/scores/subject';
import { themeColor, themeFont } from '@/lib/theme-vars';
import { useElementSize } from '@/lib/use-element-size';
import { subjectLabel } from '@/lib/workspace/subject';
import {
  bandAccent,
  fmtPct0,
  LineChart,
  Message,
  ScoreBar,
  ScoresGate,
  ScoreValue,
  SectionTitle,
  sparkTimes,
  UpdatedAgo,
} from '../../scores/parts';
import type { PanelBodyProps } from '../registry';

const SCORE_DOMAIN: [number, number] = [SCORE_SCALE.min, SCORE_SCALE.max];

export function ScorecardBody({ params }: PanelBodyProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { visible } = useElementSize(rootRef);
  useScoresFeed(visible);
  const { result, snapshot, loading } = useSubjectScore(params.subject, params.timeframe, visible);

  let body: React.ReactNode;
  if (result)
    body = (
      <Card
        r={result}
        equitiesUnavailable={snapshot?.equitiesUnavailable ?? false}
        computedAt={snapshot?.computedAt}
      />
    );
  else if (params.subject.kind === 'asset')
    body = <Message>{loading ? SCORE_TEXT.loading : SCORE_TEXT.noScore}</Message>;
  else
    body = (
      <ScoresGate ready={!!snapshot}>
        <Message>{SCORE_TEXT.noScore}</Message>
      </ScoresGate>
    );

  return (
    <div
      ref={rootRef}
      className="flex h-full flex-col overflow-y-auto px-3 pb-3 text-xs"
      style={{ fontFamily: themeFont('data') }}
    >
      {body}
    </div>
  );
}

function Card({
  r,
  equitiesUnavailable,
  computedAt,
}: {
  r: SubjectScoreResult;
  equitiesUnavailable: boolean;
  computedAt?: number;
}) {
  const s = r.score;
  const applicable = applicableComponents(r);
  const weights = COMPONENT_WEIGHTS[r.timeframe];
  const present = applicable.filter(
    (id) => s.components[id] !== null && s.components[id] !== undefined,
  );
  const totalW = present.reduce((a, id) => a + weights[id], 0) || 1;
  const missing = applicable.filter((id) => !present.includes(id));
  const step = INTERVAL_SECONDS[r.interval] * 1000;
  const missingReason = (id: ScoreComponentId) => {
    const phase = PENDING_COMPONENTS[id];
    if (phase !== undefined) return SCORE_TEXT.pendingPhase(phase);
    if (id === 'crossAsset' && equitiesUnavailable) return SCORE_TEXT.needsEquities;
    return SCORE_TEXT.noData;
  };
  const subject =
    r.kind === 'asset'
      ? { kind: 'asset' as const, symbol: r.score.symbol }
      : r.kind === 'group'
        ? { kind: 'group' as const, id: r.score.id }
        : { kind: 'market' as const };

  return (
    <>
      <SectionTitle
        right={r.source === 'snapshot' && computedAt ? <UpdatedAgo at={computedAt} /> : undefined}
      >
        {subjectLabel(subject)}
        {r.kind === 'asset' && r.score.name ? ` · ${r.score.name}` : ''}
      </SectionTitle>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
        <ScoreValue score={s.score} band={s.band} size="lg" />
        <span style={{ color: themeColor('textMuted') }} title={SCORE_TEXT.confidenceTitle}>
          {SCORE_TEXT.confidence} {fmtPct0(s.confidence)}
        </span>
        <span style={{ color: themeColor('textFaint') }} title={SCORE_TEXT.coverageTitle}>
          {SCORE_TEXT.coverage(Math.round(s.coverage * 100))}
        </span>
      </div>
      {r.kind === 'asset' && (
        <div
          className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px]"
          style={{ color: themeColor('textMuted') }}
        >
          <span>{formatPrice(r.score.price)}</span>
          <span>
            {SCORECARD_TEXT.taScore}{' '}
            <span style={{ color: themeColor('text') }}>
              {r.score.taScore?.toFixed(0) ?? NUMBER_TEXT.noValue}
            </span>
          </span>
          <span>
            {SCORECARD_TEXT.expectedMove}{' '}
            <span style={{ color: themeColor('text') }}>
              {r.score.expectedMovePct === null
                ? NUMBER_TEXT.noValue
                : `±${r.score.expectedMovePct.toFixed(2)}${NUMBER_TEXT.percent}`}
            </span>
          </span>
          <span title={SCORECARD_TEXT.regimeTitle}>
            {SCORECARD_TEXT.regime}{' '}
            <span style={{ color: themeColor('text') }}>
              {r.score.regime === null
                ? NUMBER_TEXT.noValue
                : `${r.score.regime.toFixed(0)}${NUMBER_TEXT.percent}`}
            </span>
          </span>
        </div>
      )}
      {r.source === 'browser' && (
        <div className="mt-1 text-[11px]" style={{ color: themeColor('textFaint') }}>
          {SCORE_TEXT.notInUniverse}
        </div>
      )}

      <SectionTitle>{SCORECARD_TEXT.contributions}</SectionTitle>
      <table className="w-full border-collapse">
        <thead>
          <tr
            className="text-[10px] tracking-[0.1em] uppercase"
            style={{ color: themeColor('textFaint') }}
          >
            <th className="py-1 text-left font-normal">{SCORECARD_TEXT.columns.component}</th>
            <th className="py-1 text-right font-normal">{SCORECARD_TEXT.columns.score}</th>
            <th className="w-1/3 px-2 py-1 font-normal" />
            <th className="py-1 text-right font-normal">{SCORECARD_TEXT.columns.weight}</th>
            <th className="py-1 text-right font-normal" title={SCORECARD_TEXT.pointsTitle}>
              {SCORECARD_TEXT.columns.points}
            </th>
          </tr>
        </thead>
        <tbody>
          {present.map((id) => {
            const v = s.components[id]!;
            const w = weights[id] / totalW;
            const pts = w * (v - SCORE_SCALE.neutral);
            return (
              <tr key={id} className="border-b" style={{ borderColor: themeColor('border') }}>
                <td className="py-1" style={{ color: themeColor('textMuted') }}>
                  {SCORE_TEXT.components[id]}
                </td>
                <td className="py-1 text-right tabular-nums" style={{ color: themeColor('text') }}>
                  {v.toFixed(0)}
                </td>
                <td className="px-2 py-1">
                  <ScoreBar score={v} />
                </td>
                <td
                  className="py-1 text-right tabular-nums"
                  style={{ color: themeColor('textMuted') }}
                >
                  {Math.round(w * 100)}
                  {NUMBER_TEXT.percent}
                </td>
                <td className="py-1 text-right tabular-nums" style={{ color: themeColor('text') }}>
                  {pts > 0 ? '+' : ''}
                  {pts.toFixed(1)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {missing.length > 0 && (
        <div className="mt-2 text-[11px]" style={{ color: themeColor('textFaint') }}>
          {SCORECARD_TEXT.missing}:{' '}
          {missing.map((id) => (
            <span key={id} className="mr-3 inline-block">
              {SCORE_TEXT.components[id]}{' '}
              <span style={{ color: themeColor('textMuted') }}>({missingReason(id)})</span>
            </span>
          ))}
        </div>
      )}

      <SectionTitle>{SCORECARD_TEXT.history}</SectionTitle>
      <div title={SCORE_TEXT.historyTitle(s.spark.length, INTERVAL_LABELS[r.interval])}>
        <LineChart
          series={[{ values: s.spark, color: bandAccent(s.band), label: subjectLabel(subject) }]}
          times={sparkTimes(s.ts, s.spark.length, step)}
          domain={SCORE_DOMAIN}
          baseline={SCORE_SCALE.neutral}
          height={SCORE_UI.chartHeight}
        />
      </div>
    </>
  );
}
