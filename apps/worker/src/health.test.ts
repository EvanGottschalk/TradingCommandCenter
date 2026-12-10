import { describe, expect, it } from 'vitest';
import { HEALTH } from '@tcc/config/health';
import { checkDatabase, checkRedis, summarizeHealth } from './health';

const { ok, down, notConfigured, degraded } = HEALTH.status;

describe('summarizeHealth', () => {
  it('is ok when every dependency is ok', () => {
    expect(summarizeHealth({ db: { status: ok }, redis: { status: ok } })).toBe(ok);
  });
  it('is down when any dependency is down', () => {
    expect(summarizeHealth({ db: { status: ok }, redis: { status: down } })).toBe(down);
  });
  it('is degraded when something is not configured', () => {
    expect(summarizeHealth({ db: { status: ok }, redis: { status: notConfigured } })).toBe(
      degraded,
    );
  });
  it('is ok with no dependencies', () => {
    expect(summarizeHealth({})).toBe(ok);
  });
});

describe('dependency checks without URLs', () => {
  it('report not_configured instead of failing', async () => {
    await expect(checkDatabase(undefined)).resolves.toEqual({ status: notConfigured });
    await expect(checkRedis(undefined)).resolves.toEqual({ status: notConfigured });
  });
});
