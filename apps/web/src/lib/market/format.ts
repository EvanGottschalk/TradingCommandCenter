// Number/time formatting for market data display.
import type { ReadingUnit } from '@tcc/core';
import type { CandleInterval } from '@tcc/config/timeframes';
import { NUMBER_FORMAT } from '@tcc/config/ui_config';
import { NUMBER_TEXT } from '@tcc/config/ui_text';
import { CANDLE_INTERVALS, TIMEFRAMES, type TimeframeId } from '@tcc/config/timeframes';

const MAX_DECIMALS = 8;

/** Decimal places that suit a price: 2 for ≥ 1, more for small prices (≈ 4 significant digits). */
export function priceDecimals(price: number): number {
  if (!Number.isFinite(price) || price <= 0) return 2;
  if (price >= 1) return 2;
  return Math.min(MAX_DECIMALS, Math.ceil(-Math.log10(price)) + 3);
}

export function formatPrice(price: number, decimals = priceDecimals(price)): string {
  return price.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/** Compact volume: 1234 → 1.23K, 5.6e6 → 5.6M. */
export function formatVolume(v: number): string {
  return v.toLocaleString(undefined, { notation: 'compact', maximumFractionDigits: 2 });
}

export function formatPercent(fraction: number): string {
  const sign = fraction > 0 ? '+' : '';
  return `${sign}${(fraction * 100).toFixed(2)}%`;
}

const T = NUMBER_TEXT;

/** Plain number: compact for large magnitudes, otherwise `digits` decimals. */
export function formatNumber(v: number, digits = 2): string {
  if (!Number.isFinite(v)) return T.noValue;
  if (Math.abs(v) >= NUMBER_FORMAT.compactFrom) {
    return v.toLocaleString(undefined, { notation: 'compact', maximumFractionDigits: 2 });
  }
  return v.toFixed(digits);
}

const signed = (v: number, digits: number) => `${v > 0 ? '+' : ''}${v.toFixed(digits)}`;

/** A Technical Sentiment reading's headline value. `decimals` is the asset's price precision. */
export function formatReading(v: number, unit: ReadingUnit, decimals: number): string {
  if (!Number.isFinite(v)) return T.noValue;
  switch (unit) {
    case 'price':
      // Small price differences (e.g. MACD on a sub-cent coin) keep significant digits.
      return v !== 0 && Math.abs(v) < 10 ** (NUMBER_FORMAT.minSignificant - 1 - decimals)
        ? v.toPrecision(NUMBER_FORMAT.minSignificant)
        : formatPrice(v, decimals);
    case 'oscillator':
      return v.toFixed(1);
    case 'percent':
      return `${v.toFixed(2)}${T.percent}`;
    case 'change':
      return `${signed(v, 2)}${T.percent}`;
    case 'count':
      return String(Math.round(v));
    case 'position':
      return ''; // The reading's state label (above / in / below) says it
    default:
      return formatNumber(v);
  }
}

// Detail keys whose numbers need a specific format, whatever the reading's unit.
const DETAIL_FORMAT: Record<string, (v: number) => string> = {
  total: (v) => String(v),
  supportTouches: (v) => `${T.times}${v}`,
  resistanceTouches: (v) => `${T.times}${v}`,
  percent: (v) => `${v.toFixed(2)}${T.percent}`,
  rank: (v) => `${v.toFixed(0)}${T.percent}`,
  percentB: (v) => v.toFixed(2),
  deviation: (v) => `${signed(v, 2)}${T.sigma}`,
  plusDi: (v) => v.toFixed(1),
  minusDi: (v) => v.toFixed(1),
  d: (v) => v.toFixed(1),
  parkinson: (v) => `${v.toFixed(1)}${T.percent}`,
  garmanKlass: (v) => `${v.toFixed(1)}${T.percent}`,
  yangZhang: (v) => `${v.toFixed(1)}${T.percent}`,
};

/** One supporting number of a reading (`key` is the Reading.detail key). */
export function formatDetail(key: string, v: number, unit: ReadingUnit, decimals: number): string {
  if (!Number.isFinite(v)) return T.noValue;
  const special = DETAIL_FORMAT[key];
  if (special) return special(v);
  return formatReading(v, unit === 'count' || unit === 'position' ? 'number' : unit, decimals);
}

/** The chart interval for a panel: its saved choice for this timeframe, else the timeframe's default. */
export function chartInterval(
  timeframe: TimeframeId,
  settings: Record<string, unknown>,
): CandleInterval {
  const saved = settings.interval;
  if (
    settings.intervalFor === timeframe &&
    typeof saved === 'string' &&
    (CANDLE_INTERVALS as readonly string[]).includes(saved)
  ) {
    return saved as CandleInterval;
  }
  return TIMEFRAMES[timeframe].candleIntervals[0];
}
