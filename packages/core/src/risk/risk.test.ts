import { describe, expect, it } from 'vitest';
import { GARCH, SIZER } from '@tcc/config/risk';
import type { Candle } from '../types';
import { normalCdf, normalInv, quantileSorted, seededNormal, variance } from './distributions';
import { expectedMove, fitGarch, garchForecast, garchState, logReturnSeries } from './garch';
import { riskReport } from './report';
import { liquidationPrice, positionSize, stopFromAtr, stopFromPercent } from './sizing';
import {
  alignedReturns,
  correlationMatrix,
  kellyFraction,
  maxDrawdown,
  meanOffDiagonal,
  pairStats,
  rollingMeanCorrelation,
  sharpe,
  sortino,
} from './stats';
import {
  empiricalVaR,
  filteredHistoricalVaR,
  historicalVaR,
  horizonReturns,
  normalCvarApprox,
  parametricVaR,
} from './var';

const HOUR = 3_600_000;

/** Closes from log returns, starting at `start`. */
function closesFrom(returns: readonly number[], start = 100): number[] {
  const out = [start];
  for (const r of returns) out.push(out[out.length - 1]! * Math.exp(r));
  return out;
}

/** Simulated GARCH(1,1) log returns with normal innovations. */
function simulateGarch(n: number, omega: number, alpha: number, beta: number, seed: number) {
  const z = seededNormal(seed);
  const out: number[] = [];
  let s2 = omega / (1 - alpha - beta);
  let e = 0;
  for (let t = 0; t < n; t++) {
    s2 = omega + alpha * e * e + beta * s2;
    e = Math.sqrt(s2) * z();
    out.push(e);
  }
  return out;
}

const series = (close: readonly number[], t0 = 0) => ({
  ts: close.map((_, i) => t0 + i * HOUR),
  close,
});

describe('distributions', () => {
  it('normal CDF and its inverse match reference values', () => {
    expect(normalInv(0.975)).toBeCloseTo(1.959964, 5);
    expect(normalInv(0.99)).toBeCloseTo(2.326348, 5);
    expect(normalInv(0.05)).toBeCloseTo(-1.644854, 5);
    expect(normalInv(1e-4)).toBeCloseTo(-3.719016, 4);
    expect(normalCdf(1.959964)).toBeCloseTo(0.975, 6);
    expect(normalCdf(0)).toBeCloseTo(0.5, 7);
    for (const x of [-3, -1.2, 0.3, 2.5]) expect(normalInv(normalCdf(x))).toBeCloseTo(x, 5);
  });

  it('empirical quantile interpolates like NumPy (type 7)', () => {
    expect(quantileSorted([1, 2, 3, 4], 0.25)).toBeCloseTo(1.75, 12);
    expect(quantileSorted([1, 2, 3, 4], 0.5)).toBeCloseTo(2.5, 12);
    expect(quantileSorted([10], 0.9)).toBe(10);
    expect(quantileSorted([], 0.5)).toBeNaN();
  });

  it('seeded samplers are reproducible and standard normal', () => {
    const a = seededNormal(1);
    const b = seededNormal(1);
    const xs = Array.from({ length: 20_000 }, () => a());
    expect(Array.from({ length: 5 }, () => b())).toEqual(xs.slice(0, 5));
    expect(variance(xs)).toBeCloseTo(1, 1);
  });
});

describe('GARCH(1,1)', () => {
  const omega = 2e-6;
  const alpha = 0.1;
  const beta = 0.85;
  const returns = simulateGarch(6000, omega, alpha, beta, 42);

  it('recovers the parameters of a simulated process', () => {
    const fit = fitGarch(returns)!;
    expect(fit).not.toBeNull();
    expect(fit.alpha).toBeGreaterThan(alpha - 0.03);
    expect(fit.alpha).toBeLessThan(alpha + 0.03);
    expect(fit.beta).toBeGreaterThan(beta - 0.05);
    expect(fit.beta).toBeLessThan(beta + 0.05);
    // Variance targeting: ω = (1 − α − β) × sample variance
    expect(fit.omega).toBeCloseTo((1 - fit.persistence) * variance(returns), 15);
  });

  it('forecasts decay geometrically toward the long-run variance', () => {
    const fit = fitGarch(returns)!;
    const state = garchState(returns, fit);
    const f = garchForecast(fit, state.nextVariance, 500);
    expect(f.perBar[0]).toBeCloseTo(state.nextVariance, 15);
    const gap0 = state.nextVariance - fit.longRunVariance;
    expect(f.perBar[3]! - fit.longRunVariance).toBeCloseTo(gap0 * fit.persistence ** 3, 15);
    expect(f.perBar[499]).toBeCloseTo(fit.longRunVariance, 9);
    expect(f.cumulative).toBeCloseTo(
      f.perBar.reduce((a, b) => a + b, 0),
      15,
    );
  });

  it('standardized residuals have unit variance', () => {
    const fit = fitGarch(returns)!;
    expect(variance(garchState(returns, fit).residuals)).toBeCloseTo(1, 1);
  });

  it('refuses short or flat samples', () => {
    expect(fitGarch(returns.slice(0, GARCH.minReturns - 1))).toBeNull();
    expect(fitGarch(new Array(500).fill(0.001))).toBeNull();
  });

  it('expected move uses GARCH, or realized volatility × √h when GARCH is unavailable', () => {
    const close = closesFrom(returns);
    const em = expectedMove(close, 8, 20);
    expect(em.method).toBe('garch');
    const fit = fitGarch(logReturnSeries(close))!;
    const st = garchState(logReturnSeries(close), fit);
    expect(em.sigma).toBeCloseTo(Math.sqrt(garchForecast(fit, st.nextVariance, 8).cumulative), 12);

    const short = closesFrom(returns.slice(0, 50));
    const r = logReturnSeries(short).slice(-20);
    const sd = Math.sqrt(variance(r));
    const fallback = expectedMove(short, 4, 20);
    expect(fallback.method).toBe('realized');
    expect(fallback.sigma).toBeCloseTo(sd * 2, 12);
  });
});

describe('VaR and CVaR', () => {
  it('empirical VaR / CVaR match a hand computation', () => {
    // p = 0.2 → h = 0.8 → −0.10 + 0.8 × 0.05 = −0.06; the tail at or below it is {−0.10}
    const r = empiricalVaR([0.1, -0.05, 0, 0.05, -0.1], 0.8)!;
    expect(r.var).toBeCloseTo(0.06, 12);
    expect(r.cvar).toBeCloseTo(0.1, 12);
  });

  it('historical VaR uses overlapping h-bar returns', () => {
    const close = [100, 110, 99, 99, 108.9];
    expect(horizonReturns(close, 2).map((x) => +x.toFixed(6))).toEqual([-0.01, -0.1, 0.1]);
    const r = historicalVaR(close, 2, 0.5)!;
    expect(r.var).toBeCloseTo(0.01, 9);
  });

  it('parametric VaR / CVaR are exact for a normal log return', () => {
    const sigma = 0.02;
    const r = parametricVaR(sigma, 0.95)!;
    expect(r.var).toBeCloseTo(1 - Math.exp(-1.6448536 * sigma), 7);
    // Closed form vs a numerical integral of E[1 − e^X | X ≤ q]
    const q = -1.6448536 * sigma;
    const steps = 200_000;
    const lo = -12 * sigma;
    const dx = (q - lo) / steps;
    let integral = 0;
    for (let k = 0; k < steps; k++) {
      const x = lo + (k + 0.5) * dx;
      integral +=
        ((1 - Math.exp(x)) * Math.exp(-0.5 * (x / sigma) ** 2)) / (sigma * Math.sqrt(2 * Math.PI));
    }
    expect(r.cvar).toBeCloseTo((integral * dx) / 0.05, 6);
    // …and close to the log-return CVaR σ φ(z) / (1 − c) for small σ
    expect(r.cvar).toBeCloseTo(normalCvarApprox(sigma, 0.95), 2);
    expect(r.cvar).toBeGreaterThan(r.var);
    expect(parametricVaR(0, 0.95)).toBeNull();
  });

  it('filtered historical VaR is reproducible and close to parametric on normal data', () => {
    const returns = simulateGarch(4000, 2e-6, 0.05, 0.9, 7);
    const fit = fitGarch(returns)!;
    const state = garchState(returns, fit);
    const a = filteredHistoricalVaR(state, 1, [0.95, 0.99]);
    const b = filteredHistoricalVaR(state, 1, [0.95, 0.99]);
    expect(a).toEqual(b);
    const sigma = Math.sqrt(state.nextVariance);
    const p = parametricVaR(sigma, 0.95)!;
    expect(a[0]!.var).toBeGreaterThan(p.var * 0.85);
    expect(a[0]!.var).toBeLessThan(p.var * 1.15);
    expect(a[1]!.var).toBeGreaterThan(a[0]!.var);
    expect(a[0]!.cvar).toBeGreaterThan(a[0]!.var);
  });
});

describe('correlation, beta and performance statistics', () => {
  const z = seededNormal(3);
  const bench = Array.from({ length: 400 }, () => 0.01 * z());
  const noise = Array.from({ length: 400 }, () => 0.01 * z());

  it('aligns two series on shared timestamps (returns span gaps)', () => {
    const a = { ts: [0, 1, 2, 3], close: [100, 110, 121, 133.1] };
    const b = { ts: [0, 2, 3], close: [50, 60, 66] };
    const r = alignedReturns(a, b);
    expect(r.ts).toEqual([2, 3]);
    expect(r.a[0]).toBeCloseTo(Math.log(1.21), 12); // 0 → 2 spans two of a's bars
    expect(r.b[0]).toBeCloseTo(Math.log(1.2), 12);
  });

  it('beta and correlation of an exact multiple', () => {
    const s = pairStats(
      series(closesFrom(bench.map((x) => 2 * x))),
      series(closesFrom(bench)),
      1000,
    )!;
    expect(s.correlation).toBeCloseTo(1, 12);
    expect(s.beta).toBeCloseTo(2, 12);
    expect(s.n).toBe(400);
  });

  it('beta of a mix equals its loading', () => {
    const mix = bench.map((x, i) => 0.5 * x + noise[i]!);
    const s = pairStats(series(closesFrom(mix)), series(closesFrom(bench)), 1000)!;
    expect(s.beta).toBeGreaterThan(0.3);
    expect(s.beta).toBeLessThan(0.7);
    expect(s.correlation).toBeGreaterThan(0.2);
    expect(s.correlation).toBeLessThan(0.7);
  });

  it('correlation matrix is symmetric with a unit diagonal and nulls for short series', () => {
    const m = correlationMatrix(
      [
        series(closesFrom(bench)),
        series(closesFrom(bench.map((x) => -x))),
        series(closesFrom(noise)),
        series(closesFrom(noise.slice(0, 10))),
      ],
      250,
    );
    expect(m[0]![0]).toBe(1);
    expect(m[0]![1]).toBeCloseTo(-1, 12);
    expect(m[1]![0]).toBe(m[0]![1]);
    expect(Math.abs(m[0]![2]!)).toBeLessThan(0.2);
    expect(m[3]![3]).toBeNull();
    expect(m[0]![3]).toBeNull();
    expect(
      meanOffDiagonal([
        [1, 0.5],
        [0.5, 1],
      ]),
    ).toBe(0.5);
  });

  it('rolling mean correlation of identical series is 1', () => {
    const s = series(closesFrom(bench));
    const r = rollingMeanCorrelation([s, s, s], 50, 10);
    expect(r.value).toHaveLength(10);
    r.value.forEach((v) => expect(v).toBeCloseTo(1, 12));
    expect(r.ts[9]).toBe(s.ts[s.ts.length - 1]);
  });

  it('Sharpe, Sortino and max drawdown match hand computations', () => {
    const r = [0.02, -0.01, 0.03, -0.02];
    const m = 0.005;
    const sd = Math.sqrt(variance(r));
    expect(sharpe(r, 100)).toBeCloseTo((m / sd) * 10, 12);
    expect(sortino(r, 100)).toBeCloseTo((m / Math.sqrt((0.0001 + 0.0004) / 4)) * 10, 12);
    expect(maxDrawdown([100, 120, 90, 130, 65, 80])).toBeCloseTo(0.5, 12);
    expect(maxDrawdown([1, 2, 3])).toBe(0);
  });

  it('Kelly fraction: μ / σ², halved and capped; zero without an edge', () => {
    const r = [0.03, -0.01, 0.03, -0.01]; // mean 0.01, sample variance 0.000533…
    const k = kellyFraction(r, 0.5, 0.25);
    expect(k.full).toBeCloseTo(0.01 / (0.0016 / 3), 9);
    expect(k.suggested).toBe(0.25);
    expect(kellyFraction(r.map((x) => -x)).suggested).toBe(0);
  });
});

describe('position sizing', () => {
  it('sizes a long so the stop loses the chosen share of the account', () => {
    const r = positionSize({
      account: 10_000,
      riskPct: 1,
      entry: 100,
      stop: 95,
      side: 'long',
      leverage: 1,
    });
    if (!r.ok) throw new Error(r.reason);
    expect(r.riskAmount).toBe(100);
    expect(r.quantity).toBe(20);
    expect(r.notional).toBe(2000);
    expect(r.stopDistancePct).toBe(5);
    expect(r.targets.map((t) => t.price)).toEqual(SIZER.rTargets.map((k) => 100 + 5 * k));
    expect(r.liquidation).toBeNull();
    expect(r.exceedsAccount).toBe(false);
  });

  it('flags stops on the wrong side and invalid input', () => {
    const base = { account: 1000, riskPct: 1, entry: 100, leverage: 1 };
    expect(positionSize({ ...base, stop: 95, side: 'short' })).toEqual({
      ok: false,
      reason: 'stopWrongSide',
    });
    expect(positionSize({ ...base, stop: 95, side: 'long', account: 0 })).toEqual({
      ok: false,
      reason: 'invalidInput',
    });
  });

  it('estimates liquidation and warns when the stop lies beyond it', () => {
    expect(liquidationPrice(100, 10, 'long', 0.005)).toBeCloseTo(90.5, 12);
    expect(liquidationPrice(100, 10, 'short', 0.005)).toBeCloseTo(109.5, 12);
    const r = positionSize({
      account: 1000,
      riskPct: 2,
      entry: 100,
      stop: 90,
      side: 'long',
      leverage: 10,
      maintenanceMargin: 0.005,
    });
    if (!r.ok) throw new Error(r.reason);
    expect(r.stopBeyondLiquidation).toBe(true);
    expect(r.margin).toBeCloseTo(r.notional / 10, 12);
  });

  it('places ATR and percent stops on the losing side', () => {
    expect(stopFromAtr(100, 2, 1.5, 'long')).toBe(97);
    expect(stopFromAtr(100, 2, 1.5, 'short')).toBe(103);
    expect(stopFromPercent(200, 2, 'long')).toBe(196);
    expect(stopFromPercent(200, 2, 'short')).toBe(204);
  });
});

describe('risk report', () => {
  const returns = simulateGarch(1000, 2e-6, 0.08, 0.88, 11);
  const close = closesFrom(returns);
  const bars: Candle[] = close.map((c, i) => ({
    ts: i * HOUR,
    open: c,
    high: c * 1.002,
    low: c * 0.998,
    close: c,
    volume: 1,
  }));

  it('builds a consistent report', () => {
    const r = riskReport({
      bars,
      interval: '1h',
      assetClass: 'crypto',
      horizonBars: 8,
      realizedBars: 20,
      benchmarks: [
        { symbol: 'BTC', bars },
        { symbol: 'SPY', bars: null },
      ],
    });
    expect(r.volatility.method).toBe('garch');
    expect(r.barsPerYear).toBe(365 * 24);
    expect(r.expectedMove.sigma).toBeCloseTo(expectedMove(close, 8, 20).sigma, 12);
    expect(r.expectedMove.low!).toBeLessThan(r.price);
    expect(r.expectedMove.high!).toBeGreaterThan(r.price);
    for (const row of r.var) {
      for (const m of [row.historical, row.parametric, row.filtered]) {
        expect(m).not.toBeNull();
        expect(m!.cvar).toBeGreaterThanOrEqual(m!.var);
      }
    }
    expect(r.var[1]!.parametric!.var).toBeGreaterThan(r.var[0]!.parametric!.var);
    expect(r.benchmarks[0]!.correlation).toBeCloseTo(1, 12);
    expect(r.benchmarks[1]!.missing).toBe(true);
    expect(r.history.ts).toHaveLength(r.history.conditional.length);
    expect(r.atr).toBeGreaterThan(0);
    // No NaN or Infinity anywhere: missing values are null, so the report survives JSON
    const bad: string[] = [];
    const walk = (v: unknown, path: string) => {
      if (typeof v === 'number' && !Number.isFinite(v)) bad.push(path);
      else if (v && typeof v === 'object')
        Object.entries(v).forEach(([k, x]) => walk(x, `${path}.${k}`));
    };
    walk(r, 'report');
    expect(bad).toEqual([]);
  });
});
