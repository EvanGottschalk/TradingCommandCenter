import { describe, expect, it } from 'vitest';
import { calibrationDue } from './calibration-scheduler';

const HOUR = 3_600_000;
const day = Date.UTC(2026, 11, 16);
const schedule = { hourUtc: 4, minAgeMs: 20 * HOUR };

describe('calibration schedule', () => {
  it('waits for the hour (UTC)', () => {
    expect(calibrationDue(day + 3 * HOUR, null, schedule)).toBe(false);
    expect(calibrationDue(day + 4 * HOUR, null, schedule)).toBe(true);
  });
  it('runs once a day, catching up later in the day if the worker was off at the hour', () => {
    const lastRun = day + 4 * HOUR;
    expect(calibrationDue(day + 10 * HOUR, lastRun, schedule)).toBe(false);
    expect(calibrationDue(day + 24 * HOUR + 4 * HOUR, lastRun, schedule)).toBe(true);
    // Worker off at 04:00 the next day, started at 15:00: runs then.
    expect(calibrationDue(day + 24 * HOUR + 15 * HOUR, lastRun, schedule)).toBe(true);
    // A late run (15:00) does not move the next one before the hour.
    expect(calibrationDue(day + 48 * HOUR + 2 * HOUR, day + 24 * HOUR + 15 * HOUR, schedule)).toBe(
      false,
    );
  });
});
