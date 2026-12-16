'use client';

// Derivatives (crypto): funding, open interest next to price (two charts, one shared time axis),
// basis, and recent liquidations, from the asset's OKX USDT perpetual.
import { useMemo, useRef } from 'react';
import { API_ERROR_CODES } from '@tcc/config/api_routes';
import { OKX } from '@tcc/config/data_providers';
import { FEATURE_PARAMS, SCORE_INTERVAL } from '@tcc/config/scoring';
import { THEME } from '@tcc/config/theme';
import { SCORE_UI, TECHNICAL_PANEL } from '@tcc/config/ui_config';
import { DERIVATIVES_TEXT, NUMBER_TEXT } from '@tcc/config/ui_text';
import { useCandleFeed } from '@/lib/market/candle-feed';
import { useDerivatives, type DerivativesData } from '@/lib/market/derivatives';
import { formatPrice, formatVolume } from '@/lib/market/format';
import { themeColor, themeFont } from '@/lib/theme-vars';
import { useElementSize } from '@/lib/use-element-size';
import { useNow } from '@/lib/use-now';
import { LineChart, Message, SectionTitle, StaleNote } from '../../scores/parts';
import type { PanelBodyProps } from '../registry';

const C = THEME.colors;
const HOURS_PER_YEAR = 24 * 365;
const pct = (v: number, digits = 4) =>
  Number.isFinite(v)
    ? `${v > 0 ? '+' : ''}${(v * 100).toFixed(digits)}${NUMBER_TEXT.percent}`
    : NUMBER_TEXT.noValue;

function countdown(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return NUMBER_TEXT.noValue;
  const m = Math.floor(ms / 60_000);
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

export function DerivativesBody({ params }: PanelBodyProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { visible } = useElementSize(rootRef);
  const symbol = params.subject.kind === 'asset' ? params.subject.symbol : '';
  const interval = SCORE_INTERVAL[params.timeframe];
  const state = useDerivatives(symbol, interval, visible);
  const feed = useCandleFeed(
    symbol,
    interval,
    visible && state?.status === 'ready',
    TECHNICAL_PANEL.recomputeThrottleMs,
  );

  let body: React.ReactNode;
  if (!state) body = <Message>{DERIVATIVES_TEXT.loading}</Message>;
  else if (state.status === 'error') {
    body = (
      <Message retry={state}>
        {state.code === API_ERROR_CODES.notCrypto || state.code === API_ERROR_CODES.unknownSymbol
          ? DERIVATIVES_TEXT.cryptoOnly
          : state.code === API_ERROR_CODES.noPerp
            ? DERIVATIVES_TEXT.noPerp
            : DERIVATIVES_TEXT.failed}
      </Message>
    );
  } else {
    body = <Derivs data={state.data} closes={feed?.status === 'ready' ? feed.bars : []} />;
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

function Derivs({
  data,
  closes,
}: {
  data: DerivativesData;
  closes: { ts: number; close: number }[];
}) {
  const now = useNow();
  const oi = data.openInterest;
  const times = oi.map((p) => p.ts);
  const price = useMemo(() => {
    const byTs = new Map(closes.map((c) => [c.ts, c.close]));
    return times.map((t) => byTs.get(t) ?? null);
  }, [closes, times]);
  const k = FEATURE_PARAMS.oiChangeBars;
  const oiNow = oi[oi.length - 1];
  const oiBefore = oi[oi.length - 1 - k];
  const oiChange = oiNow && oiBefore && oiBefore.usd > 0 ? oiNow.usd / oiBefore.usd - 1 : NaN;
  const basisNow = data.basis[data.basis.length - 1]?.basis ?? NaN;
  const annual = data.funding.current * (HOURS_PER_YEAR / OKX.fundingBaseHours);
  const longs = data.liquidations.filter((l) => l.side === 'long').reduce((a, l) => a + l.usd, 0);
  const shorts = data.liquidations.filter((l) => l.side === 'short').reduce((a, l) => a + l.usd, 0);

  return (
    <>
      <SectionTitle
        right={
          <span style={{ color: themeColor('textFaint') }}>
            {DERIVATIVES_TEXT.source(data.venue, data.instrument)}
          </span>
        }
      >
        {data.symbol}
      </SectionTitle>
      <div className="grid grid-cols-3 gap-3">
        <Stat
          label={DERIVATIVES_TEXT.funding}
          value={pct(data.funding.current)}
          sub={`${DERIVATIVES_TEXT.fundingAnnual(pct(annual, 1))} · ${DERIVATIVES_TEXT.nextFunding(countdown(data.funding.nextFundingTime - now))}`}
        />
        <Stat
          label={DERIVATIVES_TEXT.openInterest}
          value={oiNow ? `$${formatVolume(oiNow.usd)}` : NUMBER_TEXT.noValue}
          sub={DERIVATIVES_TEXT.oiChange(pct(oiChange, 2), k)}
        />
        <Stat
          label={DERIVATIVES_TEXT.basis}
          value={pct(basisNow, 3)}
          title={DERIVATIVES_TEXT.basisTitle}
        />
      </div>

      <SectionTitle>{DERIVATIVES_TEXT.openInterest}</SectionTitle>
      <LineChart
        series={[
          { values: oi.map((p) => p.usd), color: C.accent, label: DERIVATIVES_TEXT.openInterest },
        ]}
        times={times}
        height={SCORE_UI.chartHeight / 1.5}
        format={(v) => `$${formatVolume(v)}`}
      />
      <SectionTitle>{DERIVATIVES_TEXT.price}</SectionTitle>
      <LineChart
        series={[{ values: price, color: C.textMuted, label: DERIVATIVES_TEXT.price }]}
        times={times}
        height={SCORE_UI.chartHeight / 1.5}
        format={(v) => formatPrice(v)}
      />

      <SectionTitle>{DERIVATIVES_TEXT.fundingHistory}</SectionTitle>
      <LineChart
        series={[
          {
            values: data.funding.history.map((f) => f.rate * 100),
            color: C.accent,
            label: DERIVATIVES_TEXT.funding,
          },
        ]}
        times={data.funding.history.map((f) => f.ts)}
        baseline={0}
        bars
        height={SCORE_UI.chartHeight / 1.5}
        format={(v) => `${v.toFixed(4)}${NUMBER_TEXT.percent}`}
      />
      <SectionTitle>{DERIVATIVES_TEXT.basis}</SectionTitle>
      <LineChart
        series={[
          {
            values: data.basis.map((b) => b.basis * 100),
            color: C.accentAlt,
            label: DERIVATIVES_TEXT.basis,
          },
        ]}
        times={data.basis.map((b) => b.ts)}
        baseline={0}
        height={SCORE_UI.chartHeight / 1.5}
        format={(v) => `${v.toFixed(3)}${NUMBER_TEXT.percent}`}
      />

      <SectionTitle
        right={
          <span
            className="flex gap-3 normal-case tracking-normal"
            style={{ color: themeColor('textMuted') }}
          >
            <span>
              {DERIVATIVES_TEXT.longsLiquidated}{' '}
              <span style={{ color: themeColor('text') }}>${formatVolume(longs)}</span>
            </span>
            <span>
              {DERIVATIVES_TEXT.shortsLiquidated}{' '}
              <span style={{ color: themeColor('text') }}>${formatVolume(shorts)}</span>
            </span>
          </span>
        }
      >
        {DERIVATIVES_TEXT.liquidations}
      </SectionTitle>
      {data.liquidations.length === 0 ? (
        <div style={{ color: themeColor('textMuted') }}>{DERIVATIVES_TEXT.noLiquidations}</div>
      ) : (
        <table className="w-full border-collapse">
          <tbody>
            {data.liquidations.slice(0, SCORE_UI.liquidationRows).map((l, i) => (
              <tr
                key={`${l.ts}-${i}`}
                className="border-b"
                style={{ borderColor: themeColor('border') }}
              >
                <td className="py-0.5" style={{ color: themeColor('textFaint') }}>
                  {new Date(l.ts).toLocaleTimeString(undefined, {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </td>
                <td className="py-0.5">
                  <span
                    className="mr-1 inline-block h-1.5 w-1.5 rounded-full"
                    style={{ background: l.side === 'long' ? C.bearish : C.bullish }}
                  />
                  <span style={{ color: themeColor('textMuted') }}>
                    {l.side === 'long'
                      ? DERIVATIVES_TEXT.longsLiquidated
                      : DERIVATIVES_TEXT.shortsLiquidated}
                  </span>
                </td>
                <td
                  className="py-0.5 text-right tabular-nums"
                  style={{ color: themeColor('text') }}
                >
                  ${formatVolume(l.usd)}
                </td>
                <td
                  className="py-0.5 text-right tabular-nums"
                  style={{ color: themeColor('textMuted') }}
                >
                  {formatPrice(l.price)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function Stat({
  label,
  value,
  sub,
  title,
}: {
  label: string;
  value: string;
  sub?: string;
  title?: string;
}) {
  return (
    <div title={title}>
      <div
        className="text-[10px] tracking-[0.1em] uppercase"
        style={{ color: themeColor('textFaint') }}
      >
        {label}
      </div>
      <div className="mt-1 tabular-nums" style={{ color: themeColor('text'), fontSize: 15 }}>
        {value}
      </div>
      {sub && (
        <div className="mt-0.5 text-[10px]" style={{ color: themeColor('textMuted') }}>
          {sub}
        </div>
      )}
    </div>
  );
}
