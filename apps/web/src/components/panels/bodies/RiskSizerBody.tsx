'use client';

// Risk / Position Sizer: for one asset on the panel's timeframe (scoring interval + horizon):
// the expected move, a position sizer (account × risk % ÷ stop distance), GARCH volatility,
// VaR/CVaR three ways, beta/correlation to benchmarks and performance statistics.
// The report comes from /api/risk; sizing runs here on every keystroke.
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  normalInv,
  positionSize,
  stopFromAtr,
  stopFromPercent,
  type SizingResult,
} from '@tcc/core';
import { API_ERROR_CODES } from '@tcc/config/api_routes';
import { SIZER, type StopMode, type TradeSide } from '@tcc/config/risk';
import { THEME } from '@tcc/config/theme';
import { INTERVAL_LABELS, INTERVAL_SECONDS } from '@tcc/config/timeframes';
import { RISK_UI, SCORE_UI, TECHNICAL_PANEL } from '@tcc/config/ui_config';
import { FORECAST_TEXT, NUMBER_TEXT, RISK_TEXT } from '@tcc/config/ui_text';
import type { LinkColorId } from '@tcc/config/link_colors';
import { forecastsFor, useForecastLinks } from '@/lib/forecast/links';
import { useCandleFeed } from '@/lib/market/candle-feed';
import { formatNumber, formatPrice, formatVolume, priceDecimals } from '@/lib/market/format';
import { useRiskReport, type RiskData } from '@/lib/risk/api';
import { themeColor, themeFont } from '@/lib/theme-vars';
import { useElementSize } from '@/lib/use-element-size';
import { setPanelSettings } from '@/lib/workspace/link-bus';
import { useWorkspaceStore } from '@/lib/workspace/store';
import { LineChart, Message, SectionTitle, Seg, StaleNote, UpdatedAgo } from '../../scores/parts';
import type { PanelBodyProps } from '../registry';

const C = THEME.colors;
const SIDES: TradeSide[] = ['long', 'short'];
const STOP_MODES: StopMode[] = ['atr', 'price', 'percent'];

const pct = (v: number | null | undefined, digits = 2) =>
  v === null || v === undefined || !Number.isFinite(v)
    ? NUMBER_TEXT.noValue
    : `${(v * 100).toFixed(digits)}${NUMBER_TEXT.percent}`;
const num = (v: number | null | undefined, digits = 2) =>
  v === null || v === undefined || !Number.isFinite(v) ? NUMBER_TEXT.noValue : v.toFixed(digits);
const money = (v: number) => (Number.isFinite(v) ? `$${formatNumber(v, 2)}` : NUMBER_TEXT.noValue);
const qty = (v: number) =>
  Number.isFinite(v)
    ? v.toLocaleString(undefined, { maximumSignificantDigits: 6 })
    : NUMBER_TEXT.noValue;

export function RiskSizerBody({ panelId, params }: PanelBodyProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { width, visible } = useElementSize(rootRef);
  const symbol = params.subject.kind === 'asset' ? params.subject.symbol : '';
  const state = useRiskReport(symbol, params.timeframe, visible);
  const interval = state?.status === 'ready' ? state.data.interval : null;
  const feed = useCandleFeed(
    symbol,
    interval ?? '1h',
    visible && !!interval,
    TECHNICAL_PANEL.recomputeThrottleMs,
  );
  const live = feed?.status === 'ready' ? feed.bars[feed.bars.length - 1]?.close : undefined;

  let body: React.ReactNode;
  if (!symbol) body = <Message>{RISK_TEXT.assetOnly}</Message>;
  else if (!state) body = <Message>{RISK_TEXT.loading}</Message>;
  else if (state.status === 'error') {
    body = (
      <Message retry={state}>
        {state.code === API_ERROR_CODES.unknownSymbol
          ? state.equitiesUnavailable
            ? RISK_TEXT.needsEquities
            : RISK_TEXT.unknown
          : state.code === API_ERROR_CODES.insufficientData
            ? RISK_TEXT.insufficientData
            : RISK_TEXT.failed}
      </Message>
    );
  } else {
    body = (
      <Report
        data={state.data}
        livePrice={live ?? state.data.report.price}
        wide={width >= SCORE_UI.compactWidth}
        panelId={panelId}
        settings={params.settings}
        linkColor={params.linkColor}
      />
    );
  }
  return (
    <div
      ref={rootRef}
      className="flex h-full flex-col overflow-y-auto px-3 pb-3 text-xs"
      style={{ fontFamily: themeFont('data') }}
    >
      <StaleNote state={state} />
      {body}
    </div>
  );
}

function Report({
  data,
  livePrice,
  wide,
  panelId,
  settings,
  linkColor,
}: {
  data: RiskData;
  livePrice: number;
  wide: boolean;
  panelId: string;
  settings: Record<string, unknown>;
  linkColor: LinkColorId | null;
}) {
  const r = data.report;
  const iv = INTERVAL_LABELS[data.interval];
  const span = RISK_TEXT.span(r.horizonBars * INTERVAL_SECONDS[data.interval]);
  const v = r.volatility;
  const annual = (x: number | null) =>
    x === null || r.barsPerYear === null ? null : x * Math.sqrt(r.barsPerYear);
  const cols = wide ? 'grid-cols-4' : 'grid-cols-2';

  return (
    <>
      <SectionTitle right={<UpdatedAgo at={data.computedAt} />}>
        <span style={{ color: themeColor('text') }}>{data.symbol}</span>{' '}
        {RISK_TEXT.horizon(r.horizonBars, iv, span)}
      </SectionTitle>
      <div className={`grid ${cols} gap-3`}>
        <Stat
          label={RISK_TEXT.expectedMove}
          title={RISK_TEXT.expectedMoveTitle}
          value={
            r.expectedMove.sigma === null ? NUMBER_TEXT.noValue : `±${pct(r.expectedMove.sigma)}`
          }
          sub={
            r.expectedMove.low !== null && r.expectedMove.high !== null
              ? RISK_TEXT.range(formatPrice(r.expectedMove.low), formatPrice(r.expectedMove.high))
              : undefined
          }
        />
        <Stat
          label={v.method === 'garch' ? RISK_TEXT.forecast : RISK_TEXT.forecastFallback}
          title={RISK_TEXT.forecastTitle}
          value={pct(annual(v.forecast), 1)}
          sub={RISK_TEXT.volatility}
        />
        <Stat
          label={RISK_TEXT.realized(v.realizedBars)}
          title={RISK_TEXT.realizedTitle}
          value={pct(annual(v.realized), 1)}
        />
        <Stat
          label={RISK_TEXT.longRun}
          title={`${RISK_TEXT.longRunTitle}. ${RISK_TEXT.persistenceTitle}`}
          value={pct(annual(v.longRun), 1)}
          sub={
            v.garch
              ? RISK_TEXT.persistence(num(v.garch.persistence, 3), num(v.garch.halfLifeBars, 0))
              : undefined
          }
        />
      </div>

      <Sizer
        data={data}
        livePrice={livePrice}
        wide={wide}
        panelId={panelId}
        settings={settings}
        linkColor={linkColor}
      />

      <SectionTitle
        right={
          <span className="flex gap-3 normal-case tracking-normal">
            <Legend color={C.accent} label={RISK_TEXT.conditional} />
            <Legend color={C.textMuted} label={RISK_TEXT.realizedShort} />
          </span>
        }
      >
        {RISK_TEXT.history}
      </SectionTitle>
      <LineChart
        series={[
          { values: r.history.conditional, color: C.accent, label: RISK_TEXT.conditional },
          { values: r.history.realized, color: C.textMuted, label: RISK_TEXT.realizedShort },
        ]}
        times={r.history.ts}
        height={SCORE_UI.chartHeight / 1.5}
        format={(x) => pct(x, 1)}
      />

      <SectionTitle>
        <span title={RISK_TEXT.varTitle}>{RISK_TEXT.varHeading}</span>
      </SectionTitle>
      <VarTable data={data} />

      <SectionTitle>{RISK_TEXT.benchmarks}</SectionTitle>
      <table className="w-full border-collapse">
        <thead>
          <tr style={{ color: themeColor('textFaint') }}>
            <th className="py-0.5 text-left font-normal" />
            <th className="py-0.5 text-right font-normal">{RISK_TEXT.correlation}</th>
            <th className="py-0.5 text-right font-normal">{RISK_TEXT.beta}</th>
          </tr>
        </thead>
        <tbody>
          {r.benchmarks.map((b) => (
            <tr
              key={b.symbol}
              className="border-t"
              style={{ borderColor: themeColor('border') }}
              title={b.missing ? RISK_TEXT.needsEquities : RISK_TEXT.benchmarkTitle(b.n)}
            >
              <td className="py-0.5" style={{ color: themeColor('textMuted') }}>
                {b.symbol}
              </td>
              {b.missing ? (
                <td
                  colSpan={2}
                  className="py-0.5 text-right"
                  style={{ color: themeColor('textFaint') }}
                >
                  {RISK_TEXT.benchmarkMissing}
                </td>
              ) : (
                <>
                  <td className="py-0.5 text-right tabular-nums">{num(b.correlation)}</td>
                  <td className="py-0.5 text-right tabular-nums">{num(b.beta)}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>

      <SectionTitle>{RISK_TEXT.performance(r.performance.lookbackBars, iv)}</SectionTitle>
      <div className={`grid ${wide ? 'grid-cols-5' : 'grid-cols-3'} gap-3`}>
        <Stat label={RISK_TEXT.totalReturn} value={pct(r.performance.totalReturn, 1)} />
        <Stat label={RISK_TEXT.sharpe} value={num(r.performance.sharpe)} />
        <Stat label={RISK_TEXT.sortino} value={num(r.performance.sortino)} />
        <Stat label={RISK_TEXT.maxDrawdown} value={pct(r.performance.maxDrawdown, 1)} />
        <Stat
          label={RISK_TEXT.kelly}
          title={RISK_TEXT.kellyTitle}
          value={pct(r.performance.kelly.suggested, 1)}
        />
      </div>
      <div className="pt-3 text-[10px]" style={{ color: themeColor('textFaint') }}>
        {RISK_TEXT.notAdvice}
      </div>
    </>
  );
}

function VarTable({ data }: { data: RiskData }) {
  const rows = data.report.var;
  const methods = ['historical', 'parametric', 'filtered'] as const;
  return (
    <table className="w-full border-collapse">
      <thead>
        <tr style={{ color: themeColor('textFaint') }}>
          <th className="py-0.5 text-left font-normal" />
          {rows.map((row) => (
            <th
              key={row.confidence}
              colSpan={2}
              className="py-0.5 text-right font-normal"
              style={{ color: themeColor('textMuted') }}
            >
              {RISK_TEXT.confidence(Math.round(row.confidence * 100))}
            </th>
          ))}
        </tr>
        <tr style={{ color: themeColor('textFaint') }}>
          <th className="pb-0.5 text-left font-normal" />
          {rows.map((row) => (
            <FragmentCells key={row.confidence} a={RISK_TEXT.var} b={RISK_TEXT.cvar} header />
          ))}
        </tr>
      </thead>
      <tbody>
        {methods.map((m) => (
          <tr key={m} className="border-t" style={{ borderColor: themeColor('border') }}>
            <td
              className="py-0.5"
              style={{ color: themeColor('textMuted') }}
              title={RISK_TEXT.methodTitles[m]}
            >
              {RISK_TEXT.methods[m]}
            </td>
            {rows.map((row) => (
              <FragmentCells key={row.confidence} a={pct(row[m]?.var)} b={pct(row[m]?.cvar)} />
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function FragmentCells({ a, b, header }: { a: string; b: string; header?: boolean }) {
  const Cell = header ? 'th' : 'td';
  return (
    <>
      <Cell className={`py-0.5 pl-2 text-right tabular-nums ${header ? 'font-normal' : ''}`}>
        {a}
      </Cell>
      <Cell
        className={`py-0.5 pl-2 text-right tabular-nums ${header ? 'font-normal' : ''}`}
        style={header ? undefined : { color: themeColor('textMuted') }}
      >
        {b}
      </Cell>
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Position sizer
// ---------------------------------------------------------------------------------------------

interface SizerForm {
  account: string;
  riskPct: string;
  side: TradeSide;
  entry: string; // Empty: follow the live price
  stopMode: StopMode;
  atrMultiple: string;
  stopPrice: string;
  stopPercent: string;
  leverage: string;
}

const str = (v: unknown, fallback: number | string) =>
  typeof v === 'number' && Number.isFinite(v)
    ? String(v)
    : typeof v === 'string'
      ? v
      : String(fallback);

function formFrom(s: Record<string, unknown>): SizerForm {
  const d = SIZER.defaults;
  return {
    account: str(s.account, d.account),
    riskPct: str(s.riskPct, d.riskPct),
    side: SIDES.includes(s.side as TradeSide) ? (s.side as TradeSide) : d.side,
    entry: str(s.entry, ''),
    stopMode: STOP_MODES.includes(s.stopMode as StopMode) ? (s.stopMode as StopMode) : d.stopMode,
    atrMultiple: str(s.atrMultiple, d.atrMultiple),
    stopPrice: str(s.stopPrice, ''),
    stopPercent: str(s.stopPercent, d.stopPercent),
    leverage: str(s.leverage, d.leverage),
  };
}

const parse = (s: string) => (s.trim() === '' ? NaN : Number(s));

function Sizer({
  data,
  livePrice,
  wide,
  panelId,
  settings,
  linkColor,
}: {
  data: RiskData;
  livePrice: number;
  wide: boolean;
  panelId: string;
  settings: Record<string, unknown>;
  linkColor: LinkColorId | null;
}) {
  const api = useWorkspaceStore((s) => s.api);
  // A linked Forecast panel's price range at its horizon, offered as a stop.
  const published = useForecastLinks((s) => s.published);
  const forecastStops = forecastsFor(published, linkColor, data.symbol).find((f) => f.stops)?.stops;
  const [form, setForm] = useState<SizerForm>(() => formFrom(settings));
  const [formFor, setFormFor] = useState(data.symbol);
  if (formFor !== data.symbol) {
    // New asset: a typed entry or stop price belonged to the old one
    setFormFor(data.symbol);
    setForm((f) => ({ ...f, entry: '', stopPrice: '' }));
  }
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const update = (patch: Partial<SizerForm>) => {
    const next = { ...form, ...patch };
    setForm(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (api) setPanelSettings(api, panelId, { ...next });
    }, RISK_UI.inputDebounceMs);
  };

  const r = data.report;
  const typedEntry = parse(form.entry);
  const entry = Number.isFinite(typedEntry) ? typedEntry : livePrice;
  const atr = r.atr ?? NaN;
  const stop =
    form.stopMode === 'atr'
      ? stopFromAtr(entry, atr, parse(form.atrMultiple), form.side)
      : form.stopMode === 'percent'
        ? stopFromPercent(entry, parse(form.stopPercent), form.side)
        : parse(form.stopPrice);
  const leverage = Math.min(SIZER.maxLeverage, parse(form.leverage));
  const riskPct = Math.min(SIZER.maxRiskPct, parse(form.riskPct));
  const result: SizingResult = useMemo(
    () =>
      positionSize({
        account: parse(form.account),
        riskPct,
        entry,
        stop,
        side: form.side,
        leverage,
      }),
    [form.account, form.side, riskPct, entry, stop, leverage],
  );

  // Position VaR at the first confidence level: filtered historical for a long (its loss is the
  // left tail); for a short, the right tail of the parametric model: e^{zσ} − 1.
  const row = r.var[0];
  const sigma = r.expectedMove.sigma;
  const varFrac =
    form.side === 'long'
      ? (row?.filtered?.var ?? row?.parametric?.var ?? null)
      : row && sigma !== null
        ? Math.exp(normalInv(row.confidence) * sigma) - 1
        : null;

  const warnings: string[] = [];
  if (!result.ok) warnings.push(RISK_TEXT.warnings[result.reason]);
  else {
    if (result.stopBeyondLiquidation) warnings.push(RISK_TEXT.warnings.stopBeyondLiquidation);
    if (result.exceedsAccount) warnings.push(RISK_TEXT.warnings.exceedsAccount);
  }

  // Forecast stop for this side: the horizon's low percentile for a long, high for a short.
  const forecastStop = forecastStops
    ? (() => {
        const long = form.side === 'long';
        const price = long ? forecastStops.low : forecastStops.high;
        return {
          price,
          text: price.toFixed(priceDecimals(price)),
          q: Math.round((long ? forecastStops.lowQ : forecastStops.highQ) * 100),
        };
      })()
    : null;

  return (
    <>
      <SectionTitle>{RISK_TEXT.sizer}</SectionTitle>
      <div className={`grid ${wide ? 'grid-cols-3' : 'grid-cols-2'} gap-x-3 gap-y-2`}>
        <Field label={RISK_TEXT.account}>
          <NumInput value={form.account} onChange={(account) => update({ account })} />
        </Field>
        <Field label={RISK_TEXT.riskPct}>
          <NumInput value={form.riskPct} onChange={(riskPct) => update({ riskPct })} />
        </Field>
        <Field label={RISK_TEXT.side}>
          <Seg
            options={SIDES}
            value={form.side}
            label={(s) => RISK_TEXT.sides[s]!}
            onChange={(side) => update({ side })}
          />
        </Field>
        <Field
          label={RISK_TEXT.entry}
          right={
            form.entry !== '' ? (
              <button
                type="button"
                className="underline"
                style={{ color: themeColor('textMuted') }}
                onClick={() => update({ entry: '' })}
              >
                {RISK_TEXT.useLive}
              </button>
            ) : (
              <span style={{ color: themeColor('accent') }} title={RISK_TEXT.entryLiveTitle}>
                {RISK_TEXT.entryLive}
              </span>
            )
          }
        >
          <NumInput
            value={form.entry}
            placeholder={livePrice.toFixed(priceDecimals(livePrice))}
            onChange={(entry) => update({ entry })}
          />
        </Field>
        <Field
          label={RISK_TEXT.stop}
          className="col-span-2"
          right={
            form.stopMode === 'atr' ? (
              <span style={{ color: themeColor('textFaint') }}>
                {RISK_TEXT.atrValue(
                  r.atr === null ? NUMBER_TEXT.noValue : formatPrice(r.atr),
                  r.atrPeriod,
                )}
              </span>
            ) : undefined
          }
        >
          <div className="flex gap-1">
            <Seg
              options={STOP_MODES}
              value={form.stopMode}
              label={(m) => RISK_TEXT.stopModes[m]!}
              onChange={(stopMode) => update({ stopMode })}
            />
            {form.stopMode === 'atr' && (
              <NumInput
                value={form.atrMultiple}
                onChange={(atrMultiple) => update({ atrMultiple })}
              />
            )}
            {form.stopMode === 'price' && (
              <NumInput value={form.stopPrice} onChange={(stopPrice) => update({ stopPrice })} />
            )}
            {form.stopMode === 'percent' && (
              <NumInput
                value={form.stopPercent}
                onChange={(stopPercent) => update({ stopPercent })}
              />
            )}
          </div>
        </Field>
        <Field label={RISK_TEXT.leverage}>
          <NumInput value={form.leverage} onChange={(lev) => update({ leverage: lev })} />
        </Field>
      </div>
      {forecastStop && (
        <div
          className="mt-2 flex flex-wrap items-center gap-2"
          style={{ color: themeColor('textMuted') }}
          title={FORECAST_TEXT.sizerStopTitle}
        >
          <span>{FORECAST_TEXT.sizerStop(formatPrice(forecastStop.price), forecastStop.q)}</span>
          <button
            type="button"
            className="tcc-button rounded px-2 py-0.5"
            onClick={() => update({ stopMode: 'price', stopPrice: forecastStop.text })}
          >
            {FORECAST_TEXT.useAsStop}
          </button>
        </div>
      )}

      {result.ok && (
        <div
          className={`mt-3 grid ${wide ? 'grid-cols-4' : 'grid-cols-2'} gap-3 rounded border p-2`}
          style={{ borderColor: themeColor('borderStrong') }}
        >
          <Stat
            label={RISK_TEXT.size}
            value={qty(result.quantity)}
            sub={`${RISK_TEXT.units} · ${RISK_TEXT.notional} $${formatVolume(result.notional)}`}
            strong
          />
          <Stat
            label={RISK_TEXT.riskAmount}
            value={money(result.riskAmount)}
            sub={RISK_TEXT.stopAt(formatPrice(stop), pct(result.stopDistancePct / 100))}
          />
          <Stat
            label={RISK_TEXT.margin}
            value={money(result.margin)}
            sub={RISK_TEXT.effectiveLeverage(num(result.effectiveLeverage, 2))}
          />
          <Stat
            label={RISK_TEXT.positionVar(Math.round((row?.confidence ?? 0) * 100))}
            title={RISK_TEXT.positionVarTitle}
            value={varFrac === null ? NUMBER_TEXT.noValue : money(varFrac * result.notional)}
            sub={pct(varFrac)}
          />
          <div className={wide ? 'col-span-3' : 'col-span-2'}>
            <Label>{RISK_TEXT.targets}</Label>
            <div className="mt-1 flex flex-wrap gap-x-3 tabular-nums">
              {result.targets.map((t) => (
                <span key={t.r}>
                  <span style={{ color: themeColor('textFaint') }}>{RISK_TEXT.target(t.r)}</span>{' '}
                  <span style={{ color: C.bullish }}>{formatPrice(t.price)}</span>{' '}
                  <span style={{ color: themeColor('textMuted') }}>+{money(t.gain)}</span>
                </span>
              ))}
            </div>
          </div>
          {result.liquidation !== null && (
            <Stat
              label={RISK_TEXT.liquidation}
              title={RISK_TEXT.liquidationTitle}
              value={formatPrice(result.liquidation)}
            />
          )}
        </div>
      )}
      {warnings.map((w) => (
        <div key={w} className="mt-2" style={{ color: themeColor('warning') }}>
          {w}
        </div>
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Small parts
// ---------------------------------------------------------------------------------------------

function Label({ children, title }: { children: React.ReactNode; title?: string }) {
  return (
    <div
      className="text-[10px] tracking-[0.1em] uppercase"
      style={{ color: themeColor('textFaint') }}
      title={title}
    >
      {children}
    </div>
  );
}

function Stat({
  label,
  value,
  sub,
  title,
  strong,
}: {
  label: string;
  value: string;
  sub?: string;
  title?: string;
  strong?: boolean;
}) {
  return (
    <div title={title} className="min-w-0">
      <Label>{label}</Label>
      <div
        className="mt-1 truncate tabular-nums"
        style={{ color: strong ? themeColor('accent') : themeColor('text'), fontSize: 15 }}
      >
        {value}
      </div>
      {sub && (
        <div className="mt-0.5 truncate text-[10px]" style={{ color: themeColor('textMuted') }}>
          {sub}
        </div>
      )}
    </div>
  );
}

function Field({
  label,
  right,
  className,
  children,
}: {
  label: string;
  right?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={`block min-w-0 ${className ?? ''}`}>
      <div className="flex items-baseline gap-2 text-[10px]">
        <span className="tracking-[0.1em] uppercase" style={{ color: themeColor('textFaint') }}>
          {label}
        </span>
        <span className="flex-1" />
        {right}
      </div>
      <div className="mt-1">{children}</div>
    </label>
  );
}

function NumInput({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <input
      inputMode="decimal"
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ''))}
      className="tcc-input w-full min-w-0 rounded px-2 py-0.5 tabular-nums"
    />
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
