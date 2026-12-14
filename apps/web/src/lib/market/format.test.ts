import { describe, expect, it } from 'vitest';
import {
  chartInterval,
  formatDetail,
  formatNumber,
  formatPercent,
  formatReading,
  priceDecimals,
} from './format';

describe('reading formats', () => {
  it('formats each unit', () => {
    expect(formatReading(NaN, 'price', 2)).toBe('—');
    expect(formatReading(63.456, 'oscillator', 2)).toBe('63.5');
    expect(formatReading(1.234, 'change', 2)).toBe('+1.23%');
    expect(formatReading(45.6, 'percent', 2)).toBe('45.60%');
    expect(formatReading(3, 'count', 2)).toBe('3');
    expect(formatReading(0.0000123, 'price', 5)).toBe('0.0000123');
    expect(formatReading(0.5, 'price', 2)).toBe('0.500');
    expect(formatReading(-225.511, 'price', 2)).toBe('-225.51');
    expect(formatNumber(0.5512)).toBe('0.55');
  });
  it('formats detail keys', () => {
    expect(formatDetail('deviation', -1.5, 'price', 2)).toBe('-1.50σ');
    expect(formatDetail('supportTouches', 3, 'price', 2)).toBe('×3');
    expect(formatDetail('plusDi', 22.44, 'oscillator', 2)).toBe('22.4');
  });
});

describe('priceDecimals', () => {
  it('uses 2 decimals at or above 1, more for small prices', () => {
    expect(priceDecimals(47170.04)).toBe(2);
    expect(priceDecimals(1)).toBe(2);
    expect(priceDecimals(0.0812)).toBe(5);
    expect(priceDecimals(0.00001234)).toBe(8);
    expect(priceDecimals(0)).toBe(2);
  });
});

describe('formatPercent', () => {
  it('signs positive changes', () => {
    expect(formatPercent(0.01234)).toBe('+1.23%');
    expect(formatPercent(-0.5)).toBe('-50.00%');
  });
});

describe('chartInterval', () => {
  it("defaults to the timeframe's first interval", () => {
    expect(chartInterval('scalp', {})).toBe('5m');
    expect(chartInterval('swing', {})).toBe('4h');
  });
  it('uses the saved interval only for the timeframe it was chosen on', () => {
    expect(chartInterval('scalp', { interval: '1m', intervalFor: 'scalp' })).toBe('1m');
    expect(chartInterval('intraday', { interval: '1m', intervalFor: 'scalp' })).toBe('1h');
    expect(chartInterval('scalp', { interval: '7m', intervalFor: 'scalp' })).toBe('5m');
  });
});
