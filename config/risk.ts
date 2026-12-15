// Risk toolkit (Plans/3 - Phase 5 Risk Toolkit Design.md): volatility model, VaR/CVaR,
// benchmarks, correlation and position-sizing defaults. Math: packages/core/src/risk.

/** Confidence levels VaR and CVaR are reported at (fractions). */
export const VAR_CONFIDENCE_LEVELS = [0.95, 0.99] as const;

/** GARCH(1,1) fit (variance targeting, Gaussian quasi-maximum likelihood, Nelder–Mead). */
export const GARCH = {
  minReturns: 100, // Fewer returns → realized volatility instead of GARCH
  maxIterations: 400, // Nelder–Mead iteration cap
  tolerance: 1e-9, // Stop when the simplex's log-likelihood spread is below this
  start: { alpha: 0.08, beta: 0.9 }, // Starting point of the search
  minVariance: 1e-16, // Per-bar return variance below this (σ < 0.000001%) counts as a flat series
  maxPersistence: 0.9995, // α + β above this is treated as a degenerate (integrated) fit
  fhsPaths: 5000, // Simulated paths for filtered-historical VaR over multi-bar horizons
  fhsSeed: 20261214, // Fixed seed: the same inputs always give the same VaR
} as const;

export const RISK = {
  /** Benchmarks for beta and correlation (SPY needs Alpaca keys). */
  benchmarks: ['BTC', 'SPY'] as const,
  /** Minimum overlapping returns for a correlation, beta or matrix cell. */
  minOverlap: 30,
  /** Bars of conditional volatility history sent to the panel's chart. */
  historyPoints: 120,
  atrPeriod: 14, // ATR used for ATR-based stops
  kellyFraction: 0.5, // Half-Kelly
  kellyCap: 0.25, // Never suggest more than 25% of the account
  cacheMs: 60_000, // /api/risk and /api/correlation responses are reused this long
  pollMs: 60_000, // Risk panels refresh this often while visible
  fetchConcurrency: 4, // Parallel candle loads for a correlation matrix
  correlation: {
    windows: [100, 250, 500, 1000] as const, // Window choices (bars) in the panel menu
    defaultWindow: 250,
    rollingWindow: 50, // Bars per point of the average-correlation history
    rollingPoints: 60, // Points in that history
    maxMembers: 30, // Larger groups are cut to their first N members
    /** The market subject: a cross-asset basket (equities/ETFs need Alpaca keys). */
    marketBasket: [
      'BTC',
      'ETH',
      'SOL',
      'XRP',
      'BNB',
      'DOGE',
      'LINK',
      'AVAX',
      'SPY',
      'QQQ',
      'IWM',
      'GLD',
      'TLT',
      'UUP',
    ],
  },
} as const;

/** Position sizer: defaults for a new Risk / Position Sizer panel, and input limits. */
export const SIZER = {
  defaults: {
    account: 10_000,
    riskPct: 1, // % of the account lost if the stop is hit
    side: 'long' as 'long' | 'short',
    stopMode: 'atr' as 'atr' | 'price' | 'percent',
    atrMultiple: 1.5,
    stopPercent: 2,
    leverage: 1,
  },
  rTargets: [1, 2, 3] as const, // R-multiple take-profit levels shown
  maintenanceMargin: 0.005, // Maintenance margin rate for the liquidation estimate (0.5%)
  maxLeverage: 125,
  maxRiskPct: 100,
} as const;

export type StopMode = (typeof SIZER.defaults)['stopMode'];
export type TradeSide = (typeof SIZER.defaults)['side'];
