'use client';

// Correlation Matrix: correlations of returns between a group's members (or the market's
// cross-asset basket) on the panel's timeframe interval. A symmetric heatmap on a diverging
// scale (−1 blue ↔ gray ↔ +1 orange) with the value printed when the cell is big enough;
// hovering a cell highlights its row and column and names the pair. Clicking a row label sends
// that asset to the panel's link color.
import { useMemo, useRef, useState } from 'react';
import { API_ERROR_CODES } from '@tcc/config/api_routes';
import { RISK } from '@tcc/config/risk';
import { THEME } from '@tcc/config/theme';
import { INTERVAL_LABELS } from '@tcc/config/timeframes';
import { RISK_UI, SCORE_UI } from '@tcc/config/ui_config';
import { CORRELATION_TEXT, NUMBER_TEXT, SCORE_TEXT } from '@tcc/config/ui_text';
import { useCorrelation, type CorrelationData } from '@/lib/risk/api';
import { themeColor, themeFont } from '@/lib/theme-vars';
import { useElementSize } from '@/lib/use-element-size';
import { setPanelSettings } from '@/lib/workspace/link-bus';
import { useSendSubject } from '@/lib/workspace/send';
import { useWorkspaceStore } from '@/lib/workspace/store';
import { LineChart, Message, SectionTitle, Seg, StaleNote, UpdatedAgo } from '../../scores/parts';
import type { PanelBodyProps } from '../registry';

const C = THEME.colors;
const WINDOWS = RISK.correlation.windows as readonly number[];
const ORDERS = ['group', 'average'] as const;
type Order = (typeof ORDERS)[number];
const CORR_MAX = 1;

/** Chart range for average correlation: 0 (or the lowest value, if negative) to +1, so typical
 *  swings (0.6 ↔ 0.9) stay visible while the zero line keeps the scale honest. */
function historyDomain(values: readonly (number | null)[]): [number, number] {
  const finite = values.filter((v): v is number => v !== null && Number.isFinite(v));
  return [Math.min(0, ...finite), CORR_MAX];
}

/** Cell color on the diverging scale; gray at 0. */
export function corrColor(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return C.surfaceRaised;
  const t = Math.min(1, Math.abs(v) / RISK_UI.matrixFullAt);
  const mix = Math.round(RISK_UI.matrixMinMixPct + (100 - RISK_UI.matrixMinMixPct) * t);
  const pole = v > 0 ? C.corrPositive : C.corrNegative;
  return `color-mix(in oklab, ${pole} ${mix}%, ${C.scoreNeutral})`;
}

const fmt = (v: number | null) =>
  v === null || !Number.isFinite(v) ? NUMBER_TEXT.noValue : v.toFixed(2);

export function CorrelationMatrixBody({ panelId, params }: PanelBodyProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { width, visible } = useElementSize(rootRef);
  const api = useWorkspaceStore((s) => s.api);
  const s = params.settings;
  const window = WINDOWS.includes(Number(s.window))
    ? Number(s.window)
    : RISK.correlation.defaultWindow;
  const order: Order = ORDERS.includes(s.order as Order) ? (s.order as Order) : 'group';
  const save = (patch: Record<string, unknown>) => api && setPanelSettings(api, panelId, patch);
  const groupId = params.subject.kind === 'group' ? params.subject.id : null;
  const state = useCorrelation(groupId, params.timeframe, window, visible);

  let body: React.ReactNode;
  if (!state) body = <Message>{CORRELATION_TEXT.loading}</Message>;
  else if (state.status === 'error') {
    body = (
      <Message retry={state}>
        {state.code === API_ERROR_CODES.groupNotFound
          ? CORRELATION_TEXT.groupNotFound
          : CORRELATION_TEXT.failed}
      </Message>
    );
  } else if (state.data.symbols.length < 2) {
    body = (
      <Message>
        {CORRELATION_TEXT.tooFew}
        {state.data.equitiesUnavailable && state.data.unavailable.length > 0 && (
          <>
            <br />
            {SCORE_TEXT.needsEquities}
          </>
        )}
      </Message>
    );
  } else {
    body = <Matrix data={state.data} order={order} width={width} params={params} />;
  }

  return (
    <div
      ref={rootRef}
      className="flex h-full flex-col text-xs"
      style={{ fontFamily: themeFont('data') }}
    >
      <div
        className="flex flex-wrap items-center gap-2 border-b px-2 py-1.5"
        style={{ borderColor: themeColor('border') }}
      >
        <span
          className="text-[10px] tracking-[0.1em] uppercase"
          style={{ color: themeColor('textFaint') }}
        >
          {CORRELATION_TEXT.window}
        </span>
        <Seg
          options={WINDOWS}
          value={window}
          label={(w) => String(w)}
          title={(w) => CORRELATION_TEXT.windowOption(w)}
          onChange={(w) => save({ window: w })}
        />
        <span
          className="text-[10px] tracking-[0.1em] uppercase"
          style={{ color: themeColor('textFaint') }}
        >
          {CORRELATION_TEXT.order}
        </span>
        <Seg
          options={ORDERS}
          value={order}
          label={(o) => CORRELATION_TEXT.orders[o]!}
          onChange={(o) => save({ order: o })}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-3 pb-3">
        <StaleNote state={state} />
        {body}
      </div>
    </div>
  );
}

function Matrix({
  data,
  order,
  width,
  params,
}: {
  data: CorrelationData;
  order: Order;
  width: number;
  params: PanelBodyProps['params'];
}) {
  const send = useSendSubject(params);
  const [hover, setHover] = useState<[number, number] | null>(null);
  const n = data.symbols.length;

  const idx = useMemo(() => {
    const base = data.symbols.map((_, i) => i);
    if (order === 'group') return base;
    const avg = base.map((i) => {
      let s = 0;
      let k = 0;
      data.matrix[i]!.forEach((v, j) => {
        if (j !== i && v !== null) {
          s += v;
          k++;
        }
      });
      return k ? s / k : -Infinity;
    });
    return base.sort((a, b) => avg[b]! - avg[a]!);
  }, [data, order]);

  const avail = Math.max(0, width - RISK_UI.matrixGutter - RISK_UI.matrixLabelWidth);
  const cell = Math.max(
    RISK_UI.matrixCellMin,
    Math.min(RISK_UI.matrixCellMax, Math.floor(avail / Math.max(1, n))),
  );
  const showNumbers = cell >= RISK_UI.matrixNumbersFrom;
  const iv = INTERVAL_LABELS[data.interval];
  const hovered =
    hover && hover[0] !== hover[1]
      ? CORRELATION_TEXT.cellTitle(
          data.symbols[hover[0]]!,
          data.symbols[hover[1]]!,
          fmt(data.matrix[hover[0]]![hover[1]]!),
          data.window,
          iv,
        )
      : null;

  const labelColor = (i: number) =>
    hover && (hover[0] === i || hover[1] === i) ? themeColor('accent') : themeColor('textMuted');

  return (
    <>
      <SectionTitle right={<UpdatedAgo at={data.computedAt} />}>
        <span title={CORRELATION_TEXT.averageTitle}>
          {CORRELATION_TEXT.average}{' '}
          <span className="tabular-nums" style={{ color: themeColor('text'), fontSize: 13 }}>
            {fmt(data.average)}
          </span>
        </span>
        {params.subject.kind === 'market' && (
          <span className="ml-2 normal-case tracking-normal">{CORRELATION_TEXT.marketBasket}</span>
        )}
      </SectionTitle>

      <div className="inline-block" onMouseLeave={() => setHover(null)}>
        <div className="flex" style={{ paddingLeft: RISK_UI.matrixLabelWidth }}>
          {idx.map((j) => (
            <div
              key={j}
              className="truncate text-center text-[10px]"
              style={{ width: cell, color: labelColor(j) }}
              title={data.names[j]}
            >
              {data.symbols[j]}
            </div>
          ))}
        </div>
        {idx.map((i) => (
          <div key={i} className="flex items-center">
            <button
              type="button"
              className="truncate pr-1 text-left text-[10px] hover:underline"
              style={{ width: RISK_UI.matrixLabelWidth, color: labelColor(i) }}
              onClick={() => send?.({ kind: 'asset', symbol: data.symbols[i]! })}
              title={`${data.names[i]} · ${send ? SCORE_TEXT.sendHint : SCORE_TEXT.linkFirst}`}
            >
              {data.symbols[i]}
            </button>
            {idx.map((j) => {
              const v = data.matrix[i]![j] ?? null;
              const diag = i === j;
              const strong = v !== null && Math.abs(v) >= RISK_UI.matrixDarkTextFrom;
              return (
                <div
                  key={j}
                  onMouseEnter={() => setHover([i, j])}
                  className="flex items-center justify-center tabular-nums"
                  style={{
                    width: cell,
                    height: cell,
                    background: diag ? C.surfaceRaised : corrColor(v),
                    boxShadow: `inset 0 0 0 1px ${C.surface}`,
                    color: strong ? C.background : themeColor('text'),
                    fontSize: 10,
                    outline:
                      hover && hover[0] === i && hover[1] === j ? `1px solid ${C.text}` : undefined,
                  }}
                  title={
                    diag
                      ? data.symbols[i]
                      : v === null
                        ? `${data.symbols[i]} × ${data.symbols[j]}: ${CORRELATION_TEXT.noOverlap}`
                        : CORRELATION_TEXT.cellTitle(
                            data.symbols[i]!,
                            data.symbols[j]!,
                            fmt(v),
                            data.window,
                            iv,
                          )
                  }
                >
                  {showNumbers && !diag ? fmt(v) : ''}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <div
        className="mt-2 flex flex-wrap items-center gap-3 text-[10px]"
        style={{ color: themeColor('textMuted') }}
      >
        <span className="inline-flex items-center gap-1">
          {CORRELATION_TEXT.legendNegative}
          <span
            className="inline-block h-2 w-24 rounded-sm"
            style={{
              background: `linear-gradient(to right, ${corrColor(-1)}, ${corrColor(0)}, ${corrColor(1)})`,
            }}
          />
          {CORRELATION_TEXT.legendPositive}
        </span>
        <span className="flex-1" />
        <span style={{ color: hovered ? themeColor('text') : themeColor('textFaint') }}>
          {hovered ?? ''}
        </span>
      </div>

      {data.history.ts.length > 1 && (
        <>
          <SectionTitle>
            <span title={CORRELATION_TEXT.historyTitle(RISK.correlation.rollingWindow)}>
              {CORRELATION_TEXT.history}
            </span>
          </SectionTitle>
          <LineChart
            series={[
              {
                values: data.history.value,
                color: C.corrPositive,
                label: CORRELATION_TEXT.average,
              },
            ]}
            times={data.history.ts}
            domain={historyDomain(data.history.value)}
            baseline={0}
            height={SCORE_UI.chartHeight / 1.5}
            format={(x) => x.toFixed(2)}
          />
        </>
      )}

      {(data.unavailable.length > 0 || data.truncated > 0) && (
        <div
          className="mt-2 text-[10px] leading-relaxed"
          style={{ color: themeColor('textFaint') }}
        >
          {data.unavailable.length > 0 && (
            <div>
              {CORRELATION_TEXT.unavailable(data.unavailable.join(', '))}
              {data.equitiesUnavailable && ` · ${SCORE_TEXT.needsEquities}`}
            </div>
          )}
          {data.truncated > 0 && <div>{CORRELATION_TEXT.truncated(data.truncated)}</div>}
        </div>
      )}
    </>
  );
}
