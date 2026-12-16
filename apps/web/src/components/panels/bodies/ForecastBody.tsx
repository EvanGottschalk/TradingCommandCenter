'use client';

// Forecast panel (Plans/5 §5): a Q1–Q4 question builder for one asset and the blended answer of
// four models, laid out by panel size (headline → model breakdown → charts). Levels are drawn on
// linked Price Charts, can be picked from them, and the horizon's price range is offered to a
// linked Risk / Sizer as a stop.
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  atr,
  forecastInterval,
  levelsValid,
  type ForecastRequest,
  type ForecastResult,
  type ModelSummary,
} from '@tcc/core';
import { API_ERROR_CODES } from '@tcc/config/api_routes';
import {
  FORECAST,
  FORECAST_QUESTIONS,
  LEVEL_MODES,
  type ForecastQuestion,
  type LevelMode,
} from '@tcc/config/forecast';
import { THEME } from '@tcc/config/theme';
import { INTERVAL_LABELS } from '@tcc/config/timeframes';
import { FORECAST_UI, TECHNICAL_PANEL } from '@tcc/config/ui_config';
import { FORECAST_TEXT, NUMBER_TEXT } from '@tcc/config/ui_text';
import { saveToJournal, useCalibration, useForecast, type ForecastData } from '@/lib/forecast/api';
import { useForecastLinks, type LevelSlot } from '@/lib/forecast/links';
import { useCandleFeed } from '@/lib/market/candle-feed';
import { formatPrice, priceDecimals } from '@/lib/market/format';
import { themeColor, themeFont } from '@/lib/theme-vars';
import { useUiStore } from '@/lib/ui-store';
import { useElementSize } from '@/lib/use-element-size';
import { setPanelSettings } from '@/lib/workspace/link-bus';
import { useWorkspaceStore } from '@/lib/workspace/store';
import {
  FanChart,
  Histogram,
  ReliabilityChart,
  Swatch,
  type ChartLevel,
} from '../../forecast/charts';
import { Message, SectionTitle, Seg, StaleNote, UpdatedAgo } from '../../scores/parts';
import type { PanelBodyProps } from '../registry';

const C = THEME.colors;
const T = FORECAST_TEXT;
const HOUR = 3_600_000;
const UNITS = ['h', 'd'] as const;
type Unit = (typeof UNITS)[number];
const UNIT_MS: Record<Unit, number> = { h: HOUR, d: 24 * HOUR };
const SLOT_COLOR: Record<LevelSlot, string> = {
  lower: C.bearish,
  upper: C.bullish,
  target: C.accent,
};

const pct = (p: number | null | undefined) =>
  p === null || p === undefined || !Number.isFinite(p)
    ? NUMBER_TEXT.noValue
    : `${(p * 100).toFixed(p > 0 && p < 0.01 ? 1 : 0)}${NUMBER_TEXT.percent}`;
const parse = (s: string) => (s.trim() === '' ? NaN : Number(s));

interface Form {
  question: ForecastQuestion;
  levelMode: LevelMode;
  lower: string;
  upper: string;
  target: string;
  horizonValue: string;
  horizonUnit: Unit;
}

function formFrom(s: Record<string, unknown>): Form {
  const d = FORECAST_UI.defaults;
  const str = (v: unknown, f: string) =>
    typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : f;
  return {
    question: FORECAST_QUESTIONS.includes(s.question as ForecastQuestion)
      ? (s.question as ForecastQuestion)
      : d.question,
    levelMode: LEVEL_MODES.includes(s.levelMode as LevelMode)
      ? (s.levelMode as LevelMode)
      : d.levelMode,
    lower: str(s.lower, d.lower),
    upper: str(s.upper, d.upper),
    target: str(s.target, d.target),
    horizonValue: str(s.horizonValue, d.horizonValue),
    horizonUnit: UNITS.includes(s.horizonUnit as Unit) ? (s.horizonUnit as Unit) : d.horizonUnit,
  };
}

/** Absolute levels from the form at an anchor price (and ATR for the ATR mode). */
function levelsFrom(
  f: Form,
  price: number,
  atrValue: number | null,
): { lower: number | null; upper: number | null } {
  const dp = priceDecimals(price);
  const round = (x: number) => (Number.isFinite(x) && x > 0 ? +x.toFixed(dp) : NaN);
  const below = (d: number) =>
    f.levelMode === 'price'
      ? d
      : f.levelMode === 'percent'
        ? price * (1 - d / 100)
        : price - d * (atrValue ?? NaN);
  const above = (d: number) =>
    f.levelMode === 'price'
      ? d
      : f.levelMode === 'percent'
        ? price * (1 + d / 100)
        : price + d * (atrValue ?? NaN);
  if (f.question === 'q3') {
    const t = parse(f.target);
    const p =
      f.levelMode === 'price'
        ? t
        : f.levelMode === 'percent'
          ? price * (1 + t / 100)
          : price + t * (atrValue ?? NaN);
    const r = round(p);
    if (!Number.isFinite(r) || r === price) return { lower: NaN, upper: null };
    return r < price ? { lower: r, upper: null } : { lower: null, upper: r };
  }
  return { lower: round(below(parse(f.lower))), upper: round(above(parse(f.upper))) };
}

/** A picked chart price written back into the form's units. */
function pickedValue(f: Form, slot: LevelSlot, p: number, price: number, atrValue: number | null) {
  const dp = priceDecimals(price);
  if (f.levelMode === 'price') return p.toFixed(dp);
  const signed =
    f.levelMode === 'percent' ? ((p - price) / price) * 100 : (p - price) / (atrValue ?? NaN);
  const v = slot === 'target' ? signed : Math.abs(signed);
  return Number.isFinite(v) ? String(+v.toFixed(2)) : '';
}

export function ForecastBody({ panelId, params }: PanelBodyProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { width, height, visible } = useElementSize(rootRef);
  const api = useWorkspaceStore((s) => s.api);
  const showToast = useUiStore((s) => s.showToast);
  const symbol = params.subject.kind === 'asset' ? params.subject.symbol : '';
  const color = params.linkColor;

  // --- Form (typed now, applied after a pause) ----------------------------------------------
  const [form, setForm] = useState<Form>(() => formFrom(params.settings));
  const [applied, setApplied] = useState<Form>(form);
  // The journal reopens an entry by writing new settings with a new reopenSeq.
  const reopenSeq = params.settings.reopenSeq;
  const [seenSeq, setSeenSeq] = useState(reopenSeq);
  if (reopenSeq !== seenSeq) {
    setSeenSeq(reopenSeq);
    const f = formFrom(params.settings);
    setForm(f);
    setApplied(f);
  }
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const update = (patch: Partial<Form>, immediate = false) => {
    const next = { ...form, ...patch };
    setForm(next);
    if (timer.current) clearTimeout(timer.current);
    const apply = () => {
      setApplied(next);
      if (api) setPanelSettings(api, panelId, { ...next });
    };
    if (immediate) apply();
    else timer.current = setTimeout(apply, FORECAST_UI.inputDebounceMs);
  };

  const horizonMs = parse(applied.horizonValue) * UNIT_MS[applied.horizonUnit];
  const interval = Number.isFinite(horizonMs) ? forecastInterval(horizonMs) : null;
  const feed = useCandleFeed(
    symbol,
    interval ?? '1h',
    visible && !!symbol && !!interval,
    TECHNICAL_PANEL.recomputeThrottleMs,
  );
  const bars = feed?.status === 'ready' ? feed.bars : null;
  const live = bars?.[bars.length - 1]?.close;
  const liveAtr = useMemo(() => {
    if (!bars || bars.length < FORECAST.analog.atrPeriod + 1) return null;
    const a = atr(
      bars.map((b) => b.high),
      bars.map((b) => b.low),
      bars.map((b) => b.close),
      FORECAST.analog.atrPeriod,
    );
    const v = a[a.length - 1];
    return v !== undefined && Number.isFinite(v) ? v : null;
  }, [bars]);

  // --- Anchor: % / ATR levels convert at the price captured when inputs change (and each minute)
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), FORECAST_UI.anchorRefreshMs);
    return () => clearInterval(id);
  }, []);
  const anchorWant = `${symbol}|${JSON.stringify(applied)}|${tick}`;
  const [anchor, setAnchor] = useState<{ key: string; price: number; atr: number | null } | null>(
    null,
  );
  if (live !== undefined && anchor?.key !== anchorWant) {
    setAnchor({ key: anchorWant, price: live, atr: liveAtr });
  }

  const levels = anchor ? levelsFrom(applied, anchor.price, anchor.atr) : null;
  const request: ForecastRequest | null =
    levels && interval
      ? { question: applied.question, lower: levels.lower, upper: levels.upper, horizonMs }
      : null;
  const valid = !!request && !!anchor && levelsValid(request, anchor.price);
  const state = useForecast(
    valid && request ? { symbol, ...request } : null,
    visible && valid && !!symbol,
  );
  const data = state?.status === 'ready' ? state.data : null;
  const calibration = useCalibration(visible);

  // --- Links: publish levels / stops; receive picked prices ----------------------------------
  const publish = useForecastLinks((s) => s.publish);
  const pick = useForecastLinks((s) => s.pick);
  const setPick = useForecastLinks((s) => s.setPick);
  const stops = data?.result.stops;
  const pubLower = valid ? (request?.lower ?? null) : null;
  const pubUpper = valid ? (request?.upper ?? null) : null;
  const question = applied.question;
  useEffect(() => {
    if (!color || !symbol || (pubLower === null && pubUpper === null)) {
      publish(panelId, null);
      return;
    }
    const lv: { slot: LevelSlot; price: number }[] = [];
    if (question === 'q3') {
      const p = pubLower ?? pubUpper;
      if (p !== null) lv.push({ slot: 'target', price: p });
    } else {
      if (pubLower !== null) lv.push({ slot: 'lower', price: pubLower });
      if (pubUpper !== null) lv.push({ slot: 'upper', price: pubUpper });
    }
    publish(panelId, {
      color,
      symbol,
      levels: lv,
      stops: stops
        ? {
            low: stops.low,
            high: stops.high,
            lowQ: FORECAST.stopQuantiles.low,
            highQ: FORECAST.stopQuantiles.high,
          }
        : null,
    });
  }, [color, symbol, pubLower, pubUpper, question, stops, panelId, publish]);
  useEffect(() => () => publish(panelId, null), [panelId, publish]);

  const latest = useRef({ form, anchor, live, liveAtr, update });
  useEffect(() => {
    latest.current = { form, anchor, live, liveAtr, update };
  });
  useEffect(
    () =>
      useForecastLinks.subscribe((s, prev) => {
        const p = s.picked;
        if (!p || p === prev.picked || p.panelId !== panelId) return;
        const { form: f, anchor: a, live: l, liveAtr: la, update: up } = latest.current;
        const price = a?.price ?? l;
        if (price === undefined) return;
        const v = pickedValue(f, p.slot, p.price, price, a?.atr ?? la);
        up(
          p.slot === 'target' ? { target: v } : p.slot === 'lower' ? { lower: v } : { upper: v },
          true,
        );
      }),
    [panelId],
  );
  const armed = pick?.panelId === panelId ? pick.slot : null;
  const arm = (slot: LevelSlot) =>
    setPick(armed === slot || !color ? null : { panelId, color, symbol, slot });

  // --- Layout ---------------------------------------------------------------------------------
  const medium = width >= FORECAST_UI.medium.width && height >= FORECAST_UI.medium.height;
  const large = width >= FORECAST_UI.large.width && height >= FORECAST_UI.large.height;

  const save = async () => {
    if (!data) return;
    const r = data.result;
    const ok = await saveToJournal(data.symbol, {
      request: r.request,
      interval: r.inputs.interval,
      spot: r.inputs.spot,
      headline: r.headline,
      blend: r.blend,
      confidence: r.confidence.label,
      times: r.times,
      settings: { ...form },
    });
    showToast(ok ? T.saved : T.saveFailed);
  };

  let body: React.ReactNode = null;
  if (!symbol) body = <Message>{T.assetOnly}</Message>;
  else if (!interval) body = <Message>{T.horizonRange}</Message>;
  else if (!anchor) body = <Message>{T.waitingPrice}</Message>;
  else if (!valid) body = <Message>{T.invalidLevels[applied.question]}</Message>;
  else if (!state) body = <Message>{T.loading}</Message>;
  else if (state.status === 'error') {
    body = (
      <Message retry={state}>
        {state.code === API_ERROR_CODES.unknownSymbol
          ? state.equitiesUnavailable
            ? T.needsEquities
            : T.unknown
          : state.code === API_ERROR_CODES.insufficientData
            ? T.insufficientData
            : state.code === API_ERROR_CODES.noSession
              ? T.noSession
              : state.code === API_ERROR_CODES.levels
                ? T.invalidLevels[applied.question]
                : T.failed}
      </Message>
    );
  } else {
    body = (
      <Results
        data={state.data}
        medium={medium}
        large={large}
        width={width}
        calibration={calibration?.questions[applied.question] ?? null}
        calibratedAt={calibration?.createdAt ?? null}
      />
    );
  }

  const levelInput = (
    slot: LevelSlot,
    label: string,
    key: 'lower' | 'upper' | 'target',
    title?: string,
  ) => (
    <label className="block min-w-0" title={title}>
      <div className="flex items-baseline gap-2 text-[10px]">
        <span className="tracking-[0.1em] uppercase" style={{ color: SLOT_COLOR[slot] }}>
          {label}
        </span>
        <span className="flex-1" />
        <button
          type="button"
          className="underline"
          style={{ color: armed === slot ? themeColor('accent') : themeColor('textMuted') }}
          title={color ? T.pickTitle : T.pickNeedsLink}
          disabled={!color}
          onClick={(e) => {
            e.preventDefault();
            arm(slot);
          }}
        >
          {armed === slot ? T.cancel : T.pick}
        </button>
      </div>
      <input
        inputMode="decimal"
        value={form[key]}
        onChange={(e) =>
          update({
            [key]: e.target.value.replace(slot === 'target' ? /[^0-9.-]/g : /[^0-9.]/g, ''),
          })
        }
        className="tcc-input mt-1 w-full min-w-0 rounded px-2 py-0.5 tabular-nums"
      />
    </label>
  );

  return (
    <div
      ref={rootRef}
      className="flex h-full flex-col overflow-y-auto px-3 pb-3 text-xs"
      style={{ fontFamily: themeFont('data') }}
    >
      <div className="flex flex-wrap items-center gap-2 pt-2">
        <Seg
          options={FORECAST_QUESTIONS}
          value={form.question}
          label={(q) => T.questions[q]!}
          title={(q) => T.questionTitles[q]!}
          onChange={(question) => update({ question }, true)}
        />
        <Seg
          options={LEVEL_MODES}
          value={form.levelMode}
          label={(m) => T.levelModes[m]!}
          title={(m) => T.levelModeTitles[m]!}
          onChange={(levelMode) => {
            // Keep the same levels: convert the current values into the new mode.
            const a = anchor ?? (live !== undefined ? { price: live, atr: liveAtr } : null);
            if (!a) return update({ levelMode }, true);
            const lv = levelsFrom(form, a.price, a.atr);
            const next = { ...form, levelMode };
            const conv = (slot: LevelSlot, p: number | null) =>
              p !== null && Number.isFinite(p) ? pickedValue(next, slot, p, a.price, a.atr) : '';
            update(
              form.question === 'q3'
                ? { levelMode, target: conv('target', lv.lower ?? lv.upper) }
                : { levelMode, lower: conv('lower', lv.lower), upper: conv('upper', lv.upper) },
              true,
            );
          }}
        />
        <span className="flex-1" />
        <button
          type="button"
          className="tcc-button rounded px-2 py-0.5"
          disabled={!data}
          onClick={() => void save()}
        >
          {T.save}
        </button>
      </div>

      <div
        className={`mt-2 grid gap-x-3 gap-y-2 ${form.question === 'q3' ? 'grid-cols-2' : 'grid-cols-3'}`}
      >
        {form.question === 'q3' ? (
          levelInput('target', T.target, 'target', T.targetSignedTitle)
        ) : (
          <>
            {levelInput('lower', form.question === 'q2' ? T.atOrBelow : T.lower, 'lower')}
            {levelInput('upper', form.question === 'q2' ? T.atOrAbove : T.upper, 'upper')}
          </>
        )}
        <label className="block min-w-0">
          <div
            className="text-[10px] tracking-[0.1em] uppercase"
            style={{ color: themeColor('textFaint') }}
          >
            {form.question === 'q2' ? T.horizon : T.maxWait}
          </div>
          <div className="mt-1 flex gap-1">
            <input
              inputMode="decimal"
              value={form.horizonValue}
              onChange={(e) => update({ horizonValue: e.target.value.replace(/[^0-9.]/g, '') })}
              className="tcc-input w-full min-w-0 rounded px-2 py-0.5 tabular-nums"
            />
            <Seg
              options={UNITS}
              value={form.horizonUnit}
              label={(u) => T.units[u]!}
              onChange={(horizonUnit) => update({ horizonUnit }, true)}
            />
          </div>
        </label>
      </div>
      {armed && (
        <div className="mt-1" style={{ color: themeColor('accent') }}>
          {T.picking}
        </div>
      )}
      {request && valid && anchor && (
        <div className="mt-2" style={{ color: themeColor('textMuted') }}>
          {sentence(applied.question, request, anchor.price, horizonMs)}
        </div>
      )}
      <StaleNote state={state} />
      {body}
    </div>
  );
}

function levelLabel(p: number, spot: number): string {
  const d = ((p - spot) / spot) * 100;
  return `${formatPrice(p)} (${d >= 0 ? '+' : ''}${d.toFixed(1)}%)`;
}

function sentence(q: ForecastQuestion, r: ForecastRequest, spot: number, horizonMs: number) {
  const h = T.duration(horizonMs);
  const lo = r.lower !== null ? levelLabel(r.lower, spot) : '';
  const up = r.upper !== null ? levelLabel(r.upper, spot) : '';
  if (q === 'q3') return T.sentence.q3(lo || up, h);
  return T.sentence[q](lo, up, h);
}

// ---------------------------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------------------------

type QuestionCalibration = NonNullable<ReturnType<typeof useCalibration>>['questions']['q1'];

function columns(q: ForecastQuestion, r: ForecastRequest) {
  const cols: { label: string; color: string; get: (s: ModelSummary) => number }[] = [];
  if (q === 'q1') {
    cols.push({ label: T.lowerFirst, color: C.bearish, get: (s) => s.pLowerFirst });
    cols.push({ label: T.upperFirst, color: C.bullish, get: (s) => s.pUpperFirst });
    cols.push({ label: T.neither, color: C.textMuted, get: (s) => s.pNeither });
  } else if (q === 'q2') {
    cols.push({ label: T.below, color: C.bearish, get: (s) => s.pBelow });
    cols.push({ label: T.between, color: C.textMuted, get: (s) => s.pBetween });
    cols.push({ label: T.above, color: C.bullish, get: (s) => s.pAbove });
  } else if (q === 'q3') {
    const lower = r.lower !== null;
    cols.push({
      label: T.hitWithin(T.duration(r.horizonMs)),
      color: lower ? C.bearish : C.bullish,
      get: (s) => (lower ? s.pTouchLower : s.pTouchUpper),
    });
  } else {
    cols.push({
      label: T.eitherWithin(T.duration(r.horizonMs)),
      color: C.accent,
      get: (s) => s.pEither,
    });
    cols.push({ label: T.lowerFirst, color: C.bearish, get: (s) => s.pLowerFirst });
    cols.push({ label: T.upperFirst, color: C.bullish, get: (s) => s.pUpperFirst });
  }
  return cols;
}

function Results({
  data,
  medium,
  large,
  width,
  calibration,
  calibratedAt,
}: {
  data: ForecastData;
  medium: boolean;
  large: boolean;
  width: number;
  calibration: QuestionCalibration | null;
  calibratedAt: number | null;
}) {
  const r = data.result;
  const q = r.request.question;
  const cols = columns(q, r.request);
  const times =
    q === 'q3' ? (r.request.lower !== null ? r.times.lower : r.times.upper) : r.times.either;
  const showTimes = q !== 'q2';

  return (
    <>
      <SectionTitle right={<UpdatedAgo at={data.computedAt} />}>
        <span
          title={T.confidenceTitle(
            (r.confidence.sd * 100).toFixed(1),
            (r.confidence.spread * 100).toFixed(1),
          )}
          style={{
            color:
              r.confidence.label === 'high'
                ? themeColor('accent')
                : r.confidence.label === 'medium'
                  ? themeColor('textMuted')
                  : themeColor('warning'),
          }}
        >
          {T.confidence[r.confidence.label]}
        </span>
      </SectionTitle>
      <div className={`grid gap-3 ${cols.length === 1 ? 'grid-cols-1' : 'grid-cols-3'}`}>
        {cols.map((c) => (
          <div key={c.label} className="min-w-0">
            <div
              className="truncate text-[10px] tracking-[0.1em] uppercase"
              style={{ color: c.color }}
            >
              {c.label}
            </div>
            <div className="mt-1 tabular-nums" style={{ color: themeColor('text'), fontSize: 22 }}>
              {pct(c.get(r.blend))}
            </div>
          </div>
        ))}
      </div>
      {showTimes && (
        <div
          className="mt-2 flex flex-wrap gap-x-3 tabular-nums"
          style={{ color: themeColor('textMuted') }}
        >
          <span style={{ color: themeColor('textFaint') }}>{T.timeIfHit}</span>
          {times.quantiles.map((t) => (
            <span key={t.q}>
              <span style={{ color: themeColor('textFaint') }}>{T.quantile(t.q)}</span>{' '}
              <span style={{ color: t.q === 0.5 ? themeColor('text') : undefined }}>
                {t.ms === null ? T.never : T.duration(t.ms)}
              </span>
            </span>
          ))}
        </div>
      )}

      {medium && (
        <>
          <SectionTitle>{T.model}</SectionTitle>
          <table className="w-full border-collapse">
            <thead>
              <tr style={{ color: themeColor('textFaint') }}>
                <th className="py-0.5 text-left font-normal" />
                <th className="py-0.5 text-right font-normal">{T.weight}</th>
                {cols.map((c) => (
                  <th key={c.label} className="truncate py-0.5 pl-2 text-right font-normal">
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.models.map((m) => (
                <tr key={m.id} className="border-t" style={{ borderColor: themeColor('border') }}>
                  <td
                    className="py-0.5"
                    style={{ color: themeColor('textMuted') }}
                    title={`${T.modelTitles[m.id]}${m.samples ? ` · ${T.analogSamples(m.samples)}` : ''}`}
                  >
                    {T.models[m.id]}
                  </td>
                  <td
                    className="py-0.5 text-right tabular-nums"
                    style={{ color: themeColor('textFaint') }}
                  >
                    {m.summary ? pct(m.weight) : T.unavailable}
                  </td>
                  {cols.map((c) => (
                    <td key={c.label} className="py-0.5 pl-2 text-right tabular-nums">
                      {m.summary ? pct(c.get(m.summary)) : NUMBER_TEXT.noValue}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="border-t" style={{ borderColor: themeColor('borderStrong') }}>
                <td className="py-0.5" style={{ color: themeColor('text') }}>
                  {T.models.blend}
                </td>
                <td />
                {cols.map((c) => (
                  <td
                    key={c.label}
                    className="py-0.5 pl-2 text-right tabular-nums"
                    style={{ color: themeColor('accent') }}
                  >
                    {pct(c.get(r.blend))}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
          <div
            className="mt-2 text-[10px]"
            style={{ color: themeColor('textMuted') }}
            title={T.calibrationTitle}
          >
            <span style={{ color: themeColor('textFaint') }}>{T.calibration}: </span>
            {calibration && calibration.n > 0 && calibratedAt
              ? T.calibrationLine(
                  calibration.brier.blend?.toFixed(3) ?? NUMBER_TEXT.noValue,
                  calibration.baseBrier?.toFixed(3) ?? NUMBER_TEXT.noValue,
                  calibration.n,
                  new Date(calibratedAt).toLocaleDateString(),
                )
              : T.noCalibration}
          </div>
        </>
      )}

      {large && <LargeViews result={r} width={width} calibration={calibration} />}
      <div className="pt-3 text-[10px]" style={{ color: themeColor('textFaint') }}>
        {T.notAdvice}
      </div>
    </>
  );
}

function LargeViews({
  result: r,
  width,
  calibration,
}: {
  result: ForecastResult;
  width: number;
  calibration: QuestionCalibration | null;
}) {
  const q = r.request.question;
  const chartWidth = Math.max(0, width - 24);
  const levels: ChartLevel[] = [];
  if (r.request.lower !== null)
    levels.push({ tag: T.levelTag.lower!, price: r.request.lower, color: C.bearish });
  if (r.request.upper !== null)
    levels.push({ tag: T.levelTag.upper!, price: r.request.upper, color: C.bullish });
  const iv = INTERVAL_LABELS[r.inputs.interval];
  const pctOf = (x: number) => `${(x * 100).toFixed(2)}%`;
  const rows: [string, string][] = [
    [T.inputRows.interval, T.inputRows.steps(r.inputs.steps, iv)],
    [T.inputRows.sigmaBar, pctOf(r.inputs.sigmaBar)],
    [T.inputRows.sigmaHorizon, pctOf(r.inputs.sigmaHorizon)],
    [
      T.inputRows.garch,
      r.inputs.garch
        ? `${r.inputs.garch.alpha.toFixed(3)} / ${r.inputs.garch.beta.toFixed(3)}`
        : NUMBER_TEXT.noValue,
    ],
    [T.inputRows.nu, r.inputs.nu === null ? T.inputRows.normal : r.inputs.nu.toFixed(1)],
    [T.inputRows.seasonality, r.inputs.seasonality ? T.inputRows.on : T.inputRows.off],
    [T.inputRows.bars, String(r.inputs.barsUsed)],
    [T.inputRows.computed, `${r.computedMs} ms`],
  ];

  return (
    <>
      <SectionTitle right={<span className="normal-case tracking-normal">{T.fanLegend}</span>}>
        {T.fan}
      </SectionTitle>
      <FanChart
        t={r.fan.t}
        quantiles={r.fan.quantiles}
        bands={r.fan.bands}
        spot={r.inputs.spot}
        levels={levels}
        width={chartWidth}
        height={FORECAST_UI.fanHeight}
      />
      {q === 'q2' ? (
        <>
          <SectionTitle>{T.terminalHistogram}</SectionTitle>
          <Histogram
            edges={r.terminal.edges}
            series={[{ values: r.terminal.probs, color: C.accentAlt, name: T.terminalHistogram }]}
            label={(a, b) => `${formatPrice(a)}–${formatPrice(b)}`}
            width={chartWidth}
            height={FORECAST_UI.histogramHeight}
            markers={levels.map((l) => ({ at: l.price, color: l.color }))}
          />
        </>
      ) : (
        <>
          <SectionTitle
            right={
              q === 'q3' ? undefined : (
                <span className="flex gap-3 normal-case tracking-normal">
                  <Swatch color={C.bearish} label={T.lowerFirst} />
                  <Swatch color={C.bullish} label={T.upperFirst} />
                </span>
              )
            }
          >
            {q === 'q3' ? T.targetHistogram : T.hitHistogram}
          </SectionTitle>
          <Histogram
            edges={r.hitTimes.edges}
            series={
              q === 'q3'
                ? [
                    r.request.lower !== null
                      ? { values: r.hitTimes.lower, color: C.bearish, name: T.target }
                      : { values: r.hitTimes.upper, color: C.bullish, name: T.target },
                  ]
                : [
                    { values: r.hitTimes.lower, color: C.bearish, name: T.lowerFirst },
                    { values: r.hitTimes.upper, color: C.bullish, name: T.upperFirst },
                  ]
            }
            label={(a, b) => `${T.duration(a)}–${T.duration(b)}`}
            width={chartWidth}
            height={FORECAST_UI.histogramHeight}
          />
        </>
      )}
      <div className="mt-1 flex flex-wrap gap-6">
        <div className="min-w-[200px] flex-1">
          <SectionTitle>{T.inputs}</SectionTitle>
          <table className="w-full border-collapse">
            <tbody>
              {rows.map(([k, v]) => (
                <tr key={k}>
                  <td className="py-0.5" style={{ color: themeColor('textMuted') }}>
                    {k}
                  </td>
                  <td className="py-0.5 text-right tabular-nums">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {calibration && calibration.n > 0 && (
          <div>
            <SectionTitle>
              <span title={T.reliabilityTitle}>{T.reliability}</span>
            </SectionTitle>
            <ReliabilityChart bins={calibration.reliability} size={FORECAST_UI.reliabilitySize} />
          </div>
        )}
      </div>
    </>
  );
}
