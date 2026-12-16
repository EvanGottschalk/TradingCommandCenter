import { describe, expect, it } from 'vitest';
import { HostGate } from './host-gate';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('HostGate', () => {
  it('caps in-flight tasks per host and runs the rest in order', async () => {
    const gate = new HostGate(2);
    const started: number[] = [];
    const d = [deferred(), deferred(), deferred(), deferred()];
    const runs = d.map((x, i) =>
      gate.run('a.com', async () => {
        started.push(i);
        await x.promise;
        return i;
      }),
    );
    await flush();
    expect(started).toEqual([0, 1]);
    expect(gate.inFlight('a.com')).toBe(2);
    d[1]!.resolve();
    await flush();
    expect(started).toEqual([0, 1, 2]);
    d[0]!.resolve();
    d[2]!.resolve();
    d[3]!.resolve();
    expect(await Promise.all(runs)).toEqual([0, 1, 2, 3]);
    expect(gate.inFlight('a.com')).toBe(0);
  });

  it('keeps hosts independent and frees the slot when a task throws', async () => {
    const gate = new HostGate(1);
    const block = deferred();
    const a = gate.run('a.com', () => block.promise);
    let bRan = false;
    await gate.run('b.com', async () => {
      bRan = true;
    });
    expect(bRan).toBe(true);
    block.resolve();
    await a;
    await expect(
      gate.run('a.com', async () => {
        throw new Error('x');
      }),
    ).rejects.toThrow('x');
    expect(await gate.run('a.com', async () => 'ok')).toBe('ok');
  });
});
