// Surge Mode: bellwether move detection, news acceleration, attribution and Event Cards
// (Plans/4 - Phase 6 News & Surge Mode Design.md §4; Plan 1 §5.5).
// Used by packages/core/src/news/surge.ts and attribution.ts, the worker's surge service and
// the Alerts / Surge Log panel.

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

export interface Bellwether {
  symbol: string;
  /** Google News query used while it surges. */
  query: string;
  assetClass: 'crypto' | 'equity';
}

/** Crypto bellwethers need no key; equity ones are skipped without the equities provider. */
export const BELLWETHERS: readonly Bellwether[] = [
  { symbol: 'BTC', query: 'bitcoin', assetClass: 'crypto' },
  { symbol: 'ETH', query: 'ethereum', assetClass: 'crypto' },
  { symbol: 'SPY', query: 'stock market', assetClass: 'equity' },
  { symbol: 'QQQ', query: 'nasdaq', assetClass: 'equity' },
];

export const SURGE = {
  /** Candle checks: normal and during a surge. */
  pollMs: 30 * SECOND,
  surgePollMs: 10 * SECOND,
  /** 1m candles loaded per check (the lookback plus the move window). */
  candles: 300,
  /** Minutes in the move window (z-score of this many 1m returns). */
  windowMinutes: 15,
  /** 1m returns before the move window used for the volatility (σ) estimate. */
  lookbackMinutes: 240,
  minLookbackMinutes: 60,
  zTrigger: 3,
  volumeTrigger: 5,
  /** A volume spike also needs at least this much of a move. */
  volumeMinZ: 1.5,
  /** A surge ends after this many checks in a row below endZ, or after maxDurationMs. */
  endZ: 1,
  endPolls: 6,
  maxDurationMs: 2 * HOUR,
  /** After a surge ends, the same symbol can't trigger again for this long. */
  cooldownMs: 30 * MINUTE,
  /** News stays in Surge Mode (faster polling + targeted search) for this long after a trigger. */
  surgeWindowMs: 30 * MINUTE,
  /** Source poll intervals are multiplied by this in Surge Mode. */
  surgeIntervalFactor: 0.25,
  minSurgePollMs: 15 * SECOND,
  /** First attribution waits for the faster fetches, then is redone at these offsets. */
  attributionDelayMs: 45 * SECOND,
  reattributeAtMs: [3 * MINUTE, 10 * MINUTE],
  /** Simulated moves (dev endpoint): volume multiple of the synthetic bars. */
  simulatedVolumeMultiple: 8,
  /** A simulated surge isn't updated by real candles; it ends after this long. */
  simulatedDurationMs: 10 * MINUTE,
  defaultSimulatedMove: -0.03,
  /**
   * A simulated move can come with a planted cause (a clearly labelled "Simulation" story published
   * just before it) so attribution is tested against a known answer. Planted stories show in the
   * feed but never count in scores and are never saved.
   */
  simulatedSource: { id: 'simulation', name: 'Simulation', credibility: 0.9 },
  simulatedCauseLeadMs: 2 * MINUTE,
  /** Link of planted stories (a reserved example domain: there is no real article). */
  simulatedStoryUrl: 'https://example.com/tcc-simulated-story',
  simulatedHeadlines: {
    down: (name: string) =>
      `Major crypto exchange hacked as $400M in ${name} drained from hot wallets`,
    up: (name: string) => `SEC approves new spot ${name} ETFs as record inflows expected`,
  },
  maxSimulatedMove: 0.5,
  /** Dev-only worker endpoint that injects a simulated move (never on in production). */
  devEndpoint: true,
  devPath: '/dev/surge',
  redisKeyHistory: 'tcc:surge:events',
} as const;

export const ATTRIBUTION = {
  /** Clusters published this long before the surge start (or after it) are candidates. */
  lookbackMs: 3 * HOUR,
  /** Recency half-life relative to the surge start. */
  recencyHalfLifeMs: 45 * MINUTE,
  /** Stories published after the start count fully for this long (fast reporting of the cause). */
  postStartGraceMs: 30 * MINUTE,
  sectorMatch: 0.5,
  marketMatch: 0.6,
  oppositeSign: 0.25,
  neutralSign: 0.5,
  /** Stories that only describe the move ("bitcoin plunges") explain it less than causes do. */
  priceActionFactor: 0.4,
  priceActionCategory: 'price',
  /** Below this best score the card says "unexplained". */
  minScore: 0.08,
  candidates: 3,
  /** Candidates sent to the LLM attribution call. */
  llmCandidates: 12,
} as const;
