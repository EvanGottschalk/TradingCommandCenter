import { createServer } from 'node:net';
import { DEV_PORT_RANGE, DEV_PORT_STEP } from '@tcc/config/dev_ports';

/** Ports to try, in order: start, start+step, … while still inside the range. */
export function portCandidates(
  start: number,
  step: number = DEV_PORT_STEP,
  range: { min: number; max: number } = DEV_PORT_RANGE,
): number[] {
  if (step <= 0) throw new Error('portCandidates: step must be positive');
  const ports: number[] = [];
  for (let p = start; p <= range.max; p += step) {
    if (p >= range.min) ports.push(p);
  }
  return ports;
}

/**
 * True if nothing is listening on the port. Binds without a host, which on most systems means
 * dual-stack (IPv4 + IPv6), so a listener on either family counts as "taken".
 */
export function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => server.close(() => resolve(true)));
    server.listen(port);
  });
}

/**
 * Project rule: if a port is taken, add DEV_PORT_STEP (10) and try again, staying in 18000–18099.
 * Returns the first free port, or throws if the whole range is exhausted.
 */
export async function findFreePort(
  start: number,
  step: number = DEV_PORT_STEP,
  range: { min: number; max: number } = DEV_PORT_RANGE,
): Promise<number> {
  for (const port of portCandidates(start, step, range)) {
    if (await isPortFree(port)) return port;
  }
  throw new Error(
    `No free port found starting at ${start} (step ${step}, range ${range.min}–${range.max})`,
  );
}
