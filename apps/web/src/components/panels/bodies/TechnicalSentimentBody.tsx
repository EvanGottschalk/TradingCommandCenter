'use client';

// Technical Sentiment panel (Phase 3: raw readings). For an asset + timeframe it shows every
// indicator reading grouped by component (trend, momentum, volatility, volume/flow, structure,
// statistical), each tagged bullish / bearish / neutral, plus what changed in the last few bars.
// The 0–100 TA score that weighs these readings arrives in Phase 4.
import { useMemo, useRef, useState } from 'react';
import {
  NON_DIRECTIONAL_GROUPS,
  READING_GROUPS,
  signalTally,
  technicalSentiment,
  type Reading,
  type ReadingChange,
  type Signal,
} from '@tcc/core';
import { API_ERROR_CODES } from '@tcc/config/api_routes';
import type { AssetClass } from '@tcc/config/assets';
import { TECHNICAL_INTERVAL, TECHNICAL_READINGS } from '@tcc/config/indicators';
import { THEME } from '@tcc/config/theme';
import { INTERVAL_LABELS } from '@tcc/config/timeframes';
import { TECHNICAL_PANEL } from '@tcc/config/ui_config';
import { PRICE_CHART_TEXT, TECHNICAL_TEXT } from '@tcc/config/ui_text';
import { useCandleFeed } from '@/lib/market/candle-feed';
import { formatDetail, formatReading, priceDecimals } from '@/lib/market/format';
import { useLiveStatus } from '@/lib/market/live';
import { themeColor, themeFont } from '@/lib/theme-vars';
import { useElementSize } from '@/lib/use-element-size';
import type { PanelBodyProps } from '../registry';

const C = THEME.colors;
const SIGNAL_COLOR: Record<Signal, string> = {
  bullish: C.bullish,
  bearish: C.bearish,
  neutral: C.textMuted,
};

const describe = (s: { signal: Signal; state?: string }) =>
  s.state ? (TECHNICAL_TEXT.states[s.state] ?? s.state) : TECHNICAL_TEXT.signals[s.signal];

export function TechnicalSentimentBody({ params }: PanelBodyProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { width, visible } = useElementSize(rootRef);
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

  let body: React.ReactNode;
  if (!isAsset) {
    body = <Message>{TECHNICAL_TEXT.assetsOnly}</Message>;
  } else if (!feed) {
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
          <span style={{ color: themeColor('text') }}>
            {symbol}
            {feed.history.name && (
              <span style={{ color: themeColor('textFaint') }}> · {feed.history.name}</span>
            )}
          </span>
          <span>{TECHNICAL_TEXT.basedOn(snap.bars, INTERVAL_LABELS[interval])}</span>
          <TallyBar totals={totals} />
          <div className="flex-1" />
          <span style={{ color: themeColor('textFaint') }}>{TECHNICAL_TEXT.scorePending}</span>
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
    <div
      ref={rootRef}
      className="flex h-full flex-col text-xs"
      style={{ fontFamily: themeFont('data') }}
    >
      {body}
    </div>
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
