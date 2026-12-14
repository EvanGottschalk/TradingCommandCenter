import { describe, expect, it } from 'vitest';
import { chartInterval, formatPercent, priceDecimals } from './format';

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
