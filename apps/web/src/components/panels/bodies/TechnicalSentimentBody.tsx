'use client';

// Technical Sentiment panel. For an asset + timeframe: the 0–100 TA score, every indicator
// reading grouped by component (trend, momentum, volatility, volume/flow, structure, statistical)
// with each scored component's score, each reading tagged bullish / bearish / neutral, and what
// changed in the last few bars. For a group or the market: the aggregate TA score, its components
// and the members ranked by TA score (click one to send it to the link color).
import { Fragment, useMemo, useRef, useState } from 'react';
import {
  NON_DIRECTIONAL_GROUPS,
  READING_GROUPS,
  scoreBand,
  signalTally,
  technicalSentiment,
  type AssetScore,
  type Reading,
  type ReadingChange,
  type ScoreSnapshot,
  type Signal,
} from '@tcc/core';
import { API_ERROR_CODES } from '@tcc/config/api_routes';
import type { AssetClass } from '@tcc/config/assets';
import { TECHNICAL_INTERVAL, TECHNICAL_READINGS } from '@tcc/config/indicators';
import { TA_COMPONENTS, type ScoreBandId } from '@tcc/config/scoring';
import { THEME } from '@tcc/config/theme';
import { INTERVAL_LABELS } from '@tcc/config/timeframes';
import { SCORE_UI, TECHNICAL_PANEL } from '@tcc/config/ui_config';
import { PRICE_CHART_TEXT, SCORE_TEXT, TECHNICAL_TEXT } from '@tcc/config/ui_text';
import { useCandleFeed } from '@/lib/market/candle-feed';
import { formatDetail, formatReading, priceDecimals } from '@/lib/market/format';
import { useLiveStatus } from '@/lib/market/live';
import { useScoresFeed } from '@/lib/scores/store';
import { scoredMembers, useSubjectScore, type SubjectScoreResult } from '@/lib/scores/subject';
import { themeColor, themeFont } from '@/lib/theme-vars';
import { useElementSize } from '@/lib/use-element-size';
import { useSendSubject } from '@/lib/workspace/send';
import type { Subject } from '@/lib/workspace/types';
import {
  fmtScore,
  ScoreBar,
  ScoresGate,
  scoreColor,
  ScoreValue,
  UpdatedAgo,
} from '../../scores/parts';
import type { PanelBodyProps } from '../registry';

const isTaComponent = (id: string): id is (typeof TA_COMPONENTS)[number] =>
  (TA_COMPONENTS as readonly string[]).includes(id);

const C = THEME.colors;
const SIGNAL_COLOR: Record<Signal, string> = {
  bullish: C.bullish,
  bearish: C.bearish,
  neutral: C.textMuted,
};

const describe = (s: { signal: Signal; state?: string }) =>
  s.state ? (TECHNICAL_TEXT.states[s.state] ?? s.state) : TECHNICAL_TEXT.signals[s.signal];

const bandOf = (score: number | null): ScoreBandId | null =>
  score === null ? null : (scoreBand(score).id as ScoreBandId);

export function TechnicalSentimentBody(props: PanelBodyProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { visible } = useElementSize(rootRef);
  useScoresFeed(visible);
  const scored = useSubjectScore(props.params.subject, props.params.timeframe, visible);
  return (
    <div
      ref={rootRef}
      className="flex h-full flex-col text-xs"
      style={{ fontFamily: themeFont('data') }}
    >
      {props.params.subject.kind === 'asset' ? (
        <AssetReadings {...props} visible={visible} score={scored.result} />
      ) : (
        <ScoresGate ready={!!scored.snapshot}>
          {scored.result && scored.snapshot ? (
            <AggregateTa {...props} r={scored.result} snapshot={scored.snapshot} />
          ) : (
            <Message>{SCORE_TEXT.noScore}</Message>
          )}
        </ScoresGate>
      )}
    </div>
  );
}

function AssetReadings({
  params,
  visible,
  score,
}: PanelBodyProps & { visible: boolean; score: SubjectScoreResult | null }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { width } = useElementSize(rootRef);
  const [retry, setRetry] = useState(0);
  const isAsset = params.subject.kind === 'asset';
  const symbol = params.subject.kind === 'asset' ? params.subject.symbol : '';
  const interval = TECHNICAL_INTERVAL[params.timeframe];
  const status = useLiveStatus(symbol);
  const feed = useCandleFeed(
    symbol,
    interval,
    isAsset && visible,
    TECHNICAL_PANEL.recomputeThrottleMs,
    retry,
  );

  const result = useMemo(() => {
    if (feed?.status !== 'ready') return null;
    return technicalSentiment(feed.bars, {
      interval,
      assetClass: feed.history.assetClass as AssetClass,
    });
  }, [feed, interval]);

  const compact = width > 0 && width < TECHNICAL_PANEL.compactWidth;

  const asset = score?.kind === 'asset' ? score.score : null;
  const ta = asset?.taScore ?? null;

  let body: React.ReactNode;
  if (!feed) {
    body = <Message>{TECHNICAL_TEXT.loading}</Message>;
  } else if (feed.status === 'error') {
    body =
      feed.error.code === API_ERROR_CODES.unknownSymbol ? (
        <Message>
          {PRICE_CHART_TEXT.unknownSymbol} {symbol}
          {feed.error.equitiesUnavailable && (
            <span className="mt-1 block">{PRICE_CHART_TEXT.equityKeysHint}</span>
          )}
        </Message>
      ) : (
        <Message>
          <span style={{ color: themeColor('danger') }}>{PRICE_CHART_TEXT.loadFailed}</span>
          <button
            type="button"
            className="tcc-button mt-2 block rounded px-3 py-1 text-xs"
            onClick={() => setRetry((n) => n + 1)}
          >
            {PRICE_CHART_TEXT.retry}
          </button>
        </Message>
      );
  } else if (!result?.snapshot) {
    body = <Message>{TECHNICAL_TEXT.notEnoughBars}</Message>;
  } else {
    const snap = result.snapshot;
    const decimals = priceDecimals(snap.close);
    const tally = signalTally(snap.readings);
    const totals = Object.values(tally).reduce(
      (acc, t) => ({
        bullish: acc.bullish + t.bullish,
        bearish: acc.bearish + t.bearish,
        neutral: acc.neutral + t.neutral,
      }),
      { bullish: 0, bearish: 0, neutral: 0 },
    );
    body = (
      <>
        <div
          className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-2 text-[11px]"
          style={{ borderColor: themeColor('border'), color: themeColor('textMuted') }}
        >
          <span className="inline-flex items-center gap-1.5" title={TECHNICAL_TEXT.taScoreTitle}>
            <span style={{ color: themeColor('textFaint') }}>{TECHNICAL_TEXT.taScore}</span>
            <ScoreValue score={ta} band={bandOf(ta)} size="md" />
          </span>
          <span style={{ color: themeColor('text') }}>
            {symbol}
            {feed.history.name && (
              <span style={{ color: themeColor('textFaint') }}> · {feed.history.name}</span>
            )}
          </span>
          <span>{TECHNICAL_TEXT.basedOn(snap.bars, INTERVAL_LABELS[interval])}</span>
          <TallyBar totals={totals} />
          <div className="flex-1" />
          <span
            className="inline-block h-1.5 w-1.5 rounded-full"
            title={status === 'live' ? PRICE_CHART_TEXT.live : PRICE_CHART_TEXT.offlineHint}
            style={{ background: status === 'live' ? C.bullish : C.textFaint }}
          />
        </div>
        <Changes changes={result.changes} />
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          {/* One table for all groups so the columns line up. */}
          <table className="w-full border-collapse">
            {READING_GROUPS.map((group) => {
              const rows = snap.readings.filter((r) => r.group === group);
              if (!rows.length) return null;
              return (
                <tbody key={group}>
                  <tr>
                    <th colSpan={compact ? 3 : 4} className="pt-3 pb-1 text-left font-normal">
                      <span
                        className="flex items-center gap-2 text-[10px] tracking-[0.15em] uppercase"
                        style={{ color: themeColor('textFaint') }}
                      >
                        {TECHNICAL_TEXT.groups[group]}
                        {!NON_DIRECTIONAL_GROUPS.includes(group) && (
                          <TallyBar totals={tally[group]} small />
                        )}
                        {isTaComponent(group) && asset && (
                          <ComponentChip score={asset.components[group] ?? null} />
                        )}
                      </span>
                    </th>
                  </tr>
                  {rows.map((r) => (
                    <ReadingRow key={r.id} reading={r} decimals={decimals} compact={compact} />
                  ))}
                </tbody>
              );
            })}
          </table>
        </div>
      </>
    );
  }

  return (
    <div ref={rootRef} className="flex min-h-0 flex-1 flex-col">
      {body}
    </div>
  );
}

/** A component's score next to its reading-group heading. */
function ComponentChip({ score }: { score: number | null }) {
  return (
    <span
      className="inline-block min-w-7 rounded-sm px-1 text-center tracking-normal tabular-nums"
      style={{ background: scoreColor(score), color: themeColor('text') }}
      title={TECHNICAL_TEXT.componentScoreTitle}
    >
      {fmtScore(score)}
    </span>
  );
}

/** Group / market: aggregate TA score, its components, members ranked by TA score. */
function AggregateTa({
  params,
  r,
  snapshot,
}: PanelBodyProps & { r: SubjectScoreResult; snapshot: ScoreSnapshot }) {
  const send = useSendSubject(params);
  const s = r.score;
  const ta = s.taScore;
  const members = useMemo(
    () =>
      scoredMembers(r, snapshot)
        .sort((a, b) => (b.taScore ?? -1) - (a.taScore ?? -1))
        .slice(0, SCORE_UI.groupMembersShown),
    [r, snapshot],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-2 text-[11px]"
        style={{ borderColor: themeColor('border'), color: themeColor('textMuted') }}
      >
        <span className="inline-flex items-center gap-1.5" title={TECHNICAL_TEXT.taScoreTitle}>
          <span style={{ color: themeColor('textFaint') }}>{TECHNICAL_TEXT.taScore}</span>
          <ScoreValue score={ta} band={bandOf(ta)} size="md" />
        </span>
        <span style={{ color: themeColor('textFaint') }}>{TECHNICAL_TEXT.aggregateNote}</span>
        <div className="flex-1" />
        <UpdatedAgo at={snapshot.computedAt} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        <div className="grid grid-cols-[auto_2.5rem_1fr] items-center gap-x-3 gap-y-1.5 pt-3">
          {TA_COMPONENTS.map((id) => {
            const v = s.components[id] ?? null;
            return (
              <Fragment key={id}>
                <span style={{ color: themeColor('textMuted') }}>{SCORE_TEXT.components[id]}</span>
                <span className="text-right tabular-nums" style={{ color: themeColor('text') }}>
                  {fmtScore(v)}
                </span>
                <ScoreBar score={v} />
              </Fragment>
            );
          })}
        </div>
        <div
          className="pt-4 pb-1 text-[10px] tracking-[0.15em] uppercase"
          style={{ color: themeColor('textFaint') }}
        >
          {TECHNICAL_TEXT.membersHeading}
        </div>
        <table className="w-full border-collapse">
          <thead>
            <tr
              className="text-[10px] tracking-[0.1em] uppercase"
              style={{ color: themeColor('textFaint') }}
            >
              <th className="py-1 text-left font-normal">{TECHNICAL_TEXT.memberColumns.symbol}</th>
              <th className="py-1 pl-3 text-right font-normal">
                {TECHNICAL_TEXT.memberColumns.ta}
              </th>
              {TA_COMPONENTS.map((id) => (
                <th
                  key={id}
                  className="py-1 pl-3 text-right font-normal"
                  title={SCORE_TEXT.components[id]}
                >
                  {TECHNICAL_TEXT.componentShort[id]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {members.map((a) => (
              <MemberRow key={a.symbol} a={a} send={send} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function MemberRow({ a, send }: { a: AssetScore; send: ((s: Subject) => void) | null }) {
  return (
    <tr
      onClick={() => send?.({ kind: 'asset', symbol: a.symbol })}
      title={send ? SCORE_TEXT.sendHint : SCORE_TEXT.linkFirst}
      className="cursor-pointer border-b hover:bg-[var(--tcc-color-surface-hover)]"
      style={{ borderColor: themeColor('border'), height: SCORE_UI.tableRowHeight }}
    >
      <td style={{ color: themeColor('text') }}>{a.symbol}</td>
      <td className="pl-3 text-right">
        <span
          className="inline-block min-w-7 rounded-sm px-1 text-center tabular-nums"
          style={{ background: scoreColor(a.taScore), color: themeColor('text') }}
        >
          {fmtScore(a.taScore)}
        </span>
      </td>
      {TA_COMPONENTS.map((id) => (
        <td
          key={id}
          className="pl-3 text-right tabular-nums"
          style={{ color: themeColor('textMuted') }}
          title={SCORE_TEXT.components[id]}
        >
          {fmtScore(a.components[id] ?? null)}
        </td>
      ))}
    </tr>
  );
}

function ReadingRow({
  reading,
  decimals,
  compact,
}: {
  reading: Reading;
  decimals: number;
  compact: boolean;
}) {
  const detail = Object.entries(reading.detail ?? {});
  return (
    <tr className="border-b align-top" style={{ borderColor: themeColor('border') }}>
      <td className="py-1 pr-2" style={{ color: themeColor('textMuted') }}>
        {TECHNICAL_TEXT.readings[reading.id] ?? reading.id}
      </td>
      <td className="py-1 pr-2 text-right whitespace-nowrap" style={{ color: themeColor('text') }}>
        {formatReading(reading.value, reading.unit, decimals)}
      </td>
      <td className="py-1 pr-2 whitespace-nowrap" style={{ color: SIGNAL_COLOR[reading.signal] }}>
        <span
          className="mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle"
          style={{ background: SIGNAL_COLOR[reading.signal] }}
        />
        {describe(reading)}
      </td>
      {!compact && (
        <td className="py-1 text-[11px]" style={{ color: themeColor('textFaint') }}>
          {detail.map(([k, v]) => (
            <span key={k} className="mr-2 inline-block whitespace-nowrap">
              {TECHNICAL_TEXT.details[k] ?? k}{' '}
              {formatDetail(k, v, reading.detailUnit ?? reading.unit, decimals)}
            </span>
          ))}
        </td>
      )}
    </tr>
  );
}

function TallyBar({ totals, small }: { totals: Record<Signal, number>; small?: boolean }) {
  const sum = totals.bullish + totals.bearish + totals.neutral || 1;
  const size = small ? TECHNICAL_PANEL.groupTallyBar : TECHNICAL_PANEL.tallyBar;
  const sep = <span style={{ color: C.textFaint }}>{TECHNICAL_TEXT.tallySeparator}</span>;
  return (
    <span
      className="inline-flex items-center gap-1.5 tracking-normal normal-case"
      title={TECHNICAL_TEXT.tallyTitle}
    >
      <span
        className="inline-flex overflow-hidden rounded-full"
        style={{ width: size.width, height: size.height, background: themeColor('border') }}
      >
        {(['bullish', 'neutral', 'bearish'] as const).map((s) => (
          <span
            key={s}
            style={{
              width: `${(totals[s] / sum) * 100}%`,
              background: s === 'neutral' ? C.textFaint : SIGNAL_COLOR[s],
            }}
          />
        ))}
      </span>
      <span style={{ color: C.bullish }}>{totals.bullish}</span>
      {sep}
      <span style={{ color: C.bearish }}>{totals.bearish}</span>
      {sep}
      <span style={{ color: C.textMuted }}>{totals.neutral}</span>
    </span>
  );
}

function Changes({ changes }: { changes: ReadingChange[] }) {
  return (
    <div
      className="shrink-0 overflow-y-auto border-b px-3 py-1.5 text-[11px]"
      style={{ borderColor: themeColor('border'), maxHeight: TECHNICAL_PANEL.changesMaxHeight }}
    >
      <span style={{ color: themeColor('textFaint') }}>
        {TECHNICAL_TEXT.changesHeading(TECHNICAL_READINGS.changeLookbackBars)}{' '}
      </span>
      {changes.length === 0 ? (
        <span style={{ color: themeColor('textMuted') }}>{TECHNICAL_TEXT.noChanges}</span>
      ) : (
        changes.map((c) => (
          <span key={c.id} className="mr-3 inline-block whitespace-nowrap">
            <span style={{ color: themeColor('textMuted') }}>
              {TECHNICAL_TEXT.readings[c.id] ?? c.id}
            </span>{' '}
            <span style={{ color: SIGNAL_COLOR[c.from.signal] }}>{describe(c.from)}</span>
            <span style={{ color: themeColor('textFaint') }}> {TECHNICAL_TEXT.changeArrow} </span>
            <span style={{ color: SIGNAL_COLOR[c.to.signal] }}>{describe(c.to)}</span>
          </span>
        ))
      )}
    </div>
  );
}

function Message({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="flex h-full flex-col items-center justify-center p-4 text-center leading-relaxed"
      style={{ color: themeColor('textMuted') }}
    >
      <div className="max-w-sm">{children}</div>
    </div>
  );
}
