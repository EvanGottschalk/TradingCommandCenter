'use client';

// Forecast Journal (Plans/5 §5): saved forecasts with their outcomes (resolved by the worker),
// your running calibration next to the model's backtest calibration, and a click to reopen an
// entry in a Forecast panel.
import { useRef, useState } from 'react';
import { baseRateBrier, brier, reliability, type CalibrationHistoryRow } from '@tcc/core';
import type { JournalEntry } from '@tcc/data';
import { API_ERROR_CODES } from '@tcc/config/api_routes';
import { FORECAST_QUESTIONS } from '@tcc/config/forecast';
import { THEME } from '@tcc/config/theme';
import { FORECAST_UI } from '@tcc/config/ui_config';
import { FORECAST_TEXT, JOURNAL_TEXT, NUMBER_TEXT } from '@tcc/config/ui_text';
import {
  deleteFromJournal,
  useCalibration,
  useCalibrationHistory,
  useJournal,
} from '@/lib/forecast/api';
import { formatPrice } from '@/lib/market/format';
import { themeColor, themeFont } from '@/lib/theme-vars';
import { useElementSize } from '@/lib/use-element-size';
import { useNow } from '@/lib/use-now';
import { openPanel, panelParams } from '@/lib/workspace/dock';
import { setPanelSettings, setPanelSubject } from '@/lib/workspace/link-bus';
import { useWorkspaceStore } from '@/lib/workspace/store';
import { ReliabilityChart } from '../../forecast/charts';
import { Message, SectionTitle, StaleNote } from '../../scores/parts';
import type { PanelBodyProps } from '../registry';

const C = THEME.colors;
const J = JOURNAL_TEXT;
const pct = (p: number | null | undefined) =>
  p === null || p === undefined
    ? NUMBER_TEXT.noValue
    : `${Math.round(p * 100)}${NUMBER_TEXT.percent}`;
const num = (v: number | null) => (v === null ? NUMBER_TEXT.noValue : v.toFixed(3));

/** A fresh token per reopen click, so the Forecast panel reloads even the same entry. */
let reopenCount = 0;
function reopenStamp(): string {
  reopenCount += 1;
  return `${Date.now()}-${reopenCount}`;
}

function questionLabel(e: JournalEntry): string {
  const r = e.data.request;
  const lv = [r.lower, r.upper].filter((x): x is number => x !== null).map((x) => formatPrice(x));
  return `${FORECAST_TEXT.questions[e.question]} · ${lv.join(' / ')} · ${FORECAST_TEXT.duration(r.horizonMs)}`;
}

function headlineLabel(e: JournalEntry): string {
  const r = e.data.request;
  const lo = r.lower !== null ? formatPrice(r.lower) : '';
  const up = r.upper !== null ? formatPrice(r.upper) : '';
  switch (e.question) {
    case 'q1':
      return J.headline.q1(up);
    case 'q2':
      return J.headline.q2(up);
    case 'q3':
      return J.headline.q3(lo || up);
    case 'q4':
      return J.headline.q4(lo, up);
  }
}

export function ForecastJournalBody({ params }: PanelBodyProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { visible } = useElementSize(rootRef);
  const state = useJournal(visible);
  const calibration = useCalibration(visible);
  const history = useCalibrationHistory(visible);
  const api = useWorkspaceStore((s) => s.api);
  const now = useNow();
  const [confirm, setConfirm] = useState<string | null>(null);

  /** Open the entry in the Forecast panel on this panel's color, or in a new Forecast panel. */
  const reopen = (e: JournalEntry) => {
    if (!api) return;
    const r = e.data.request;
    const hours = r.horizonMs / 3_600_000;
    const settings = {
      ...e.data.settings,
      question: e.question,
      levelMode: 'price',
      lower: r.lower !== null ? String(r.lower) : '',
      upper: r.upper !== null ? String(r.upper) : '',
      target: String(r.lower ?? r.upper ?? ''),
      horizonValue:
        hours >= 48 && hours % 24 === 0 ? String(hours / 24) : String(+hours.toFixed(2)),
      horizonUnit: hours >= 48 && hours % 24 === 0 ? 'd' : 'h',
      reopenSeq: reopenStamp(),
    };
    const subject = { kind: 'asset' as const, symbol: e.symbol };
    // Linked journal → the Forecast panel on its color; unlinked → the workspace's first one.
    const target = api.panels.find((p) => {
      const pp = panelParams(p);
      return pp?.type === 'forecast' && (!params.linkColor || pp.linkColor === params.linkColor);
    });
    if (target) {
      setPanelSubject(api, target, subject);
      setPanelSettings(api, target.id, settings);
      target.api.setActive();
    } else {
      openPanel(api, 'forecast', { subject, linkColor: params.linkColor, settings });
    }
  };

  let body: React.ReactNode;
  if (!state) body = <Message>{J.loading}</Message>;
  else if (state.status === 'error')
    body = (
      <Message retry={state}>
        {state.code === API_ERROR_CODES.database ? J.noDatabase : J.failed}
      </Message>
    );
  else if (!state.data.entries.length) body = <Message>{J.empty}</Message>;
  else {
    const entries = state.data.entries.slice(0, FORECAST_UI.journalRowsShown);
    const resolved = state.data.entries.filter((e) => e.status === 'resolved' && e.outcome);
    const open = state.data.entries.length - resolved.length;
    const pairs = resolved.map((e) => ({ p: e.data.headline, y: e.outcome!.headline }));
    // Model backtest: blend Brier and base rate pooled over the four questions.
    let n = 0;
    let modelBrier = 0;
    let modelBase = 0;
    for (const q of FORECAST_QUESTIONS) {
      const c = calibration?.questions[q];
      if (c && c.n && c.brier.blend !== null && c.baseBrier !== null) {
        n += c.n;
        modelBrier += c.brier.blend * c.n;
        modelBase += c.baseBrier * c.n;
      }
    }
    body = (
      <>
        <div className="flex flex-wrap gap-6">
          <div className="min-w-[160px] flex-1">
            <SectionTitle>{J.yours}</SectionTitle>
            <div className="tabular-nums" style={{ fontSize: 15 }}>
              {J.brier} {num(brier(pairs))}{' '}
              <span className="text-xs" style={{ color: themeColor('textMuted') }}>
                · {J.baseRate} {num(baseRateBrier(pairs))}
              </span>
            </div>
            <div className="mt-0.5 text-[10px]" style={{ color: themeColor('textMuted') }}>
              {resolved.length ? J.resolved(resolved.length, open) : J.noneResolved}
            </div>
            <SectionTitle>{J.model}</SectionTitle>
            <div className="tabular-nums" style={{ fontSize: 15 }}>
              {n ? (
                <>
                  {J.brier} {num(modelBrier / n)}{' '}
                  <span className="text-xs" style={{ color: themeColor('textMuted') }}>
                    · {J.baseRate} {num(modelBase / n)}
                  </span>
                </>
              ) : (
                <span className="text-xs" style={{ color: themeColor('textMuted') }}>
                  {FORECAST_TEXT.noCalibration}
                </span>
              )}
            </div>
          </div>
          {pairs.length >= FORECAST_UI.journalReliabilityFrom && (
            <div>
              <SectionTitle>{FORECAST_TEXT.reliability}</SectionTitle>
              <ReliabilityChart bins={reliability(pairs)} size={FORECAST_UI.reliabilitySize} />
            </div>
          )}
        </div>
        <table className="mt-3 w-full border-collapse">
          <thead>
            <tr style={{ color: themeColor('textFaint') }}>
              <th className="py-0.5 text-left font-normal">{J.columns.when}</th>
              <th className="py-0.5 pr-2 text-left font-normal">{J.columns.asset}</th>
              <th className="py-0.5 text-left font-normal">{J.columns.question}</th>
              <th className="py-0.5 text-right font-normal">{J.columns.forecast}</th>
              <th className="py-0.5 pl-2 text-left font-normal">{J.columns.result}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr
                key={e.id}
                className="tcc-row cursor-pointer border-t"
                style={{ borderColor: themeColor('border') }}
                title={J.reopenTitle}
                onClick={() => reopen(e)}
              >
                <td className="py-1 whitespace-nowrap" style={{ color: themeColor('textMuted') }}>
                  {new Date(e.createdAt).toLocaleString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </td>
                <td className="py-1 pr-2">{e.symbol}</td>
                <td className="py-1 whitespace-nowrap" style={{ color: themeColor('textMuted') }}>
                  {questionLabel(e)}
                </td>
                <td className="py-1 text-right whitespace-nowrap tabular-nums">
                  <span style={{ color: themeColor('textFaint') }}>{headlineLabel(e)}</span>{' '}
                  {pct(e.data.headline)}
                </td>
                <td className="py-1 pl-2 whitespace-nowrap">
                  <Result entry={e} now={now} />
                </td>
                <td className="py-1 text-right">
                  <button
                    type="button"
                    className="px-1"
                    style={{
                      color: confirm === e.id ? themeColor('danger') : themeColor('textFaint'),
                    }}
                    title={confirm === e.id ? J.confirmDelete : J.delete}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      if (confirm === e.id) {
                        setConfirm(null);
                        void deleteFromJournal(e.id);
                      } else setConfirm(e.id);
                    }}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </>
    );
  }

  return (
    <div
      ref={rootRef}
      className="flex h-full flex-col overflow-y-auto px-3 pb-3 text-xs"
      style={{ fontFamily: themeFont('data') }}
      onMouseLeave={() => setConfirm(null)}
    >
      <StaleNote state={state} />
      {body}
      <BacktestHistory rows={history} />
    </div>
  );
}

/** Recent backtest reports (Plans/7 §6): blend Brier per question, so drift is visible. */
function BacktestHistory({ rows }: { rows: CalibrationHistoryRow[] }) {
  if (!rows.length) return null;
  const H = J.history;
  return (
    <div className="mt-4">
      <SectionTitle>{H.title}</SectionTitle>
      <div className="mb-1 text-[10px]" style={{ color: themeColor('textMuted') }}>
        {H.note}
      </div>
      <table className="w-full border-collapse">
        <thead>
          <tr style={{ color: themeColor('textFaint') }}>
            <th className="py-0.5 text-left font-normal">{H.report}</th>
            {FORECAST_QUESTIONS.map((q) => (
              <th key={q} className="py-0.5 text-right font-normal">
                {H.question(q)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.createdAt}
              className="border-t"
              style={{ borderColor: themeColor('border') }}
            >
              <td className="py-1 whitespace-nowrap" style={{ color: themeColor('textMuted') }}>
                {new Date(r.createdAt).toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                })}
                {r.settings?.rangeAdjust && (
                  <span
                    className="ml-1"
                    title={H.rangeTitle}
                    style={{ color: themeColor('textFaint') }}
                  >
                    {H.rangeTag}
                  </span>
                )}
              </td>
              {FORECAST_QUESTIONS.map((q) => {
                const c = r.questions[q];
                const worse = c.blend !== null && c.base !== null && c.blend >= c.base;
                return (
                  <td
                    key={q}
                    className="py-1 text-right tabular-nums"
                    title={H.cellTitle(num(c.base), worse)}
                    style={worse ? { color: themeColor('danger') } : undefined}
                  >
                    {num(c.blend)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Result({ entry: e, now }: { entry: JournalEntry; now: number }) {
  if (e.status !== 'resolved' || !e.outcome) {
    const left = e.expiresAt - now;
    return (
      <span style={{ color: themeColor('textMuted') }}>
        {left > 0 ? J.open(FORECAST_TEXT.duration(left)) : J.due}
      </span>
    );
  }
  const o = e.outcome;
  const label = o.headline === 1 ? J.happened : o.headline === 0 ? J.didNot : J.ambiguous;
  const color = o.headline === 1 ? C.bullish : o.headline === 0 ? C.bearish : C.warning;
  const at =
    e.question === 'q3'
      ? e.data.request.lower !== null
        ? o.touchLowerMs
        : o.touchUpperMs
      : e.question === 'q2'
        ? null
        : o.firstMs;
  return (
    <span>
      <span style={{ color }}>{label}</span>
      {at !== null && o.headline !== 0 && (
        <span style={{ color: themeColor('textMuted') }}>
          {' '}
          {J.after(FORECAST_TEXT.duration(at))}
        </span>
      )}
    </span>
  );
}
