import { describe, expect, it } from 'vitest';
import { SCORE_LABEL_BANDS, SCORE_SCALE } from '@tcc/config/scoring';
import { clampScore, scoreBand, signedToScore } from './score';

describe('clampScore', () => {
  it('keeps in-range values', () => {
    expect(clampScore(42)).toBe(42);
  });
  it('clamps to the configured bounds', () => {
    expect(clampScore(-10)).toBe(SCORE_SCALE.min);
    expect(clampScore(250)).toBe(SCORE_SCALE.max);
  });
  it('maps NaN to neutral', () => {
    expect(clampScore(Number.NaN)).toBe(SCORE_SCALE.neutral);
  });
});

describe('scoreBand', () => {
  it('assigns band boundaries to the lower band', () => {
    expect(scoreBand(20).id).toBe('strongBear');
    expect(scoreBand(20.01).id).toBe('bear');
  });
  it('treats 50 as neutral', () => {
    expect(scoreBand(SCORE_SCALE.neutral).id).toBe('neutral');
  });
  it('covers the extremes', () => {
    expect(scoreBand(SCORE_SCALE.min).id).toBe(SCORE_LABEL_BANDS[0].id);
    expect(scoreBand(SCORE_SCALE.max).id).toBe('strongBull');
    expect(scoreBand(500).id).toBe('strongBull');
  });
  it('rejects an empty band list', () => {
    expect(() => scoreBand(50, [])).toThrow();
  });
});

describe('signedToScore', () => {
  it('maps -1, 0, 1 to min, neutral, max', () => {
    expect(signedToScore(-1)).toBe(SCORE_SCALE.min);
    expect(signedToScore(0)).toBe(SCORE_SCALE.neutral);
    expect(signedToScore(1)).toBe(SCORE_SCALE.max);
  });
  it('is linear in between and clamps outside', () => {
    expect(signedToScore(0.5)).toBe(75);
    expect(signedToScore(-0.5)).toBe(25);
    expect(signedToScore(3)).toBe(SCORE_SCALE.max);
    expect(signedToScore(Number.NaN)).toBe(SCORE_SCALE.neutral);
  });
});
