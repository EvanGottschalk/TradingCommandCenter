import { SCORE_LABEL_BANDS, SCORE_SCALE } from '@tcc/config/scoring';

export interface ScoreBand {
  id: string;
  label: string;
  upTo: number;
}

/** Clamp any number onto the score scale (0–100 by default). NaN maps to neutral. */
export function clampScore(value: number, scale = SCORE_SCALE): number {
  if (Number.isNaN(value)) return scale.neutral;
  return Math.min(scale.max, Math.max(scale.min, value));
}

/** Return the label band a score falls into (bands are checked in order of `upTo`). */
export function scoreBand(
  value: number,
  bands: readonly ScoreBand[] = SCORE_LABEL_BANDS,
  scale = SCORE_SCALE,
): ScoreBand {
  if (bands.length === 0) throw new Error('scoreBand: at least one band is required');
  const clamped = clampScore(value, scale);
  for (const band of bands) {
    if (clamped <= band.upTo) return band;
  }
  return bands[bands.length - 1]!;
}

/**
 * Map a signed value in [-1, 1] (e.g. a normalised indicator reading, -1 = max bearish)
 * onto the score scale. Values outside [-1, 1] are clamped.
 */
export function signedToScore(signed: number, scale = SCORE_SCALE): number {
  const s = Math.min(1, Math.max(-1, Number.isNaN(signed) ? 0 : signed));
  const halfRange = s >= 0 ? scale.max - scale.neutral : scale.neutral - scale.min;
  return scale.neutral + s * halfRange;
}
