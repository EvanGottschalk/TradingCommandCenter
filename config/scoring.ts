// Bullish/bearish score scale (decision 2026-12-09: 0–100, 50 = neutral).
// Used by packages/core/src/score.ts. Component weights per timeframe are added in Phase 4.

export const SCORE_SCALE = {
  min: 0, // Max bearish
  neutral: 50,
  max: 100, // Max bullish
} as const;

// Label bands, checked in order: a score belongs to the first band whose `upTo` it does not exceed.
export const SCORE_LABEL_BANDS = [
  { id: 'strongBear', label: 'Strong Bear', upTo: 20 },
  { id: 'bear', label: 'Bear', upTo: 40 },
  { id: 'neutral', label: 'Neutral', upTo: 60 },
  { id: 'bull', label: 'Bull', upTo: 80 },
  { id: 'strongBull', label: 'Strong Bull', upTo: 100 },
] as const;

export type ScoreBandId = (typeof SCORE_LABEL_BANDS)[number]['id'];
