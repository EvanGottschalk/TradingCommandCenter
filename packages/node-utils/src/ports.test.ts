import { createServer, type Server } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { DEV_PORT_RANGE, DEV_PORT_STEP } from '@tcc/config/dev_ports';
import { findFreePort, isPortFree, portCandidates } from './ports';

describe('portCandidates', () => {
  it('steps by 10 within the 18000–18099 range', () => {
    expect(DEV_PORT_STEP).toBe(10);
    expect(portCandidates(18000)).toEqual([
      18000, 18010, 18020, 18030, 18040, 18050, 18060, 18070, 18080, 18090,
    ]);
    expect(portCandidates(18001)).toContain(18091);
    expect(portCandidates(18001).at(-1)).toBeLessThanOrEqual(DEV_PORT_RANGE.max);
  });
  it('returns nothing when the start is past the range', () => {
    expect(portCandidates(18100)).toEqual([]);
  });
  it('rejects a non-positive step', () => {
    expect(() => portCandidates(18000, 0)).toThrow();
  });
});

describe('findFreePort', () => {
  let blocker: Server | undefined;
  afterEach(async () => {
    await new Promise<void>((r) => (blocker ? blocker.close(() => r()) : r()));
    blocker = undefined;
  });

  it('skips a taken port and moves up by the step', async () => {
    // Use a high, test-only window so we never collide with real dev servers.
    const range = { min: 18093, max: 18099 };
    const start = 18093;
    if (!(await isPortFree(start))) return; // environment already uses it; nothing to assert
    blocker = createServer();
    await new Promise<void>((r) => blocker!.listen(start, () => r()));
    expect(await isPortFree(start)).toBe(false);
    const found = await findFreePort(start, 3, range);
    expect(found).toBeGreaterThan(start);
    expect((found - start) % 3).toBe(0);
  });

  it('throws when the range is exhausted', async () => {
    await expect(findFreePort(18200)).rejects.toThrow();
  });
});
