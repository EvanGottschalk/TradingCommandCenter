import { describe, expect, it } from 'vitest';
import {
  applyIsotonic,
  fitIsotonic,
  holdoutExperiment,
  type CalibrationRecord,
} from './calibration';

describe('isotonic recalibration', () => {
  it('pools adjacent violators into a monotone map', () => {
    const map = fitIsotonic([
      { p: 0.1, y: 0 },
      { p: 0.2, y: 1 },
      { p: 0.3, y: 0 },
      { p: 0.9, y: 1 },
    ]);
    expect(map.x).toEqual([0.1, 0.2, 0.9]);
    expect(map.y).toEqual([0, 0.5, 1]);
    for (let i = 1; i < map.y.length; i++) expect(map.y[i]).toBeGreaterThanOrEqual(map.y[i - 1]!);
  });

  it('applies the map as a step function, clamping below the first point', () => {
    const map = { x: [0.1, 0.2, 0.9], y: [0, 0.5, 1] };
    expect(applyIsotonic(map, 0.05)).toBe(0);
    expect(applyIsotonic(map, 0.2)).toBe(0.5);
    expect(applyIsotonic(map, 0.5)).toBe(0.5);
    expect(applyIsotonic(map, 0.95)).toBe(1);
    expect(applyIsotonic({ x: [], y: [] }, 0.3)).toBe(0.3);
  });

  it('fits on the older half and fixes a systematic under-forecast on the newer half', () => {
    // The blend says 10%, but the event happens half the time, in both halves.
    const records: CalibrationRecord[] = Array.from({ length: 200 }, (_, i) => ({
      question: 'q3',
      model: 'blend',
      interval: '1h',
      p: 0.1,
      y: i % 2,
      originTs: i,
    }));
    const [r] = holdoutExperiment(records, ['q3']);
    expect(r).toMatchObject({ question: 'q3', nFit: 100, nHoldout: 100 });
    expect(r!.rawBrier).toBeCloseTo(0.41, 5); // (0.1² + 0.9²) / 2
    expect(r!.recalibratedBrier).toBeCloseTo(0.25, 5);
    expect(r!.baseBrier).toBeCloseTo(0.25, 5);
  });
});
