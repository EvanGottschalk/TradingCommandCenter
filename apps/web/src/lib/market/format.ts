// Number/time formatting for market data display.
import type { CandleInterval } from '@tcc/config/timeframes';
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
