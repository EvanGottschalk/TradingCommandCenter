// Scheduled calibration (Plans/7 §6): once a day the worker runs the calibration report
// (scripts/forecast-calibration.ts) in a child process at low priority, so minutes of CPU never
// stall the live feeds. One run at a time; the report saves itself and prunes old reports.
import { spawn, type ChildProcess } from 'node:child_process';
import { setPriority } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createLogger } from '@tcc/node-utils/logger';
import { FORECAST_CALIBRATION } from '@tcc/config/forecast';
import { latestCalibrationAt, type Db } from '@tcc/data';

const log = createLogger('calibration');
const SCRIPT = fileURLToPath(new URL('../scripts/forecast-calibration.ts', import.meta.url));
const LOW_PRIORITY = 10; // Nice value (below normal on Windows)

/**
 * Due when it is at or past the hour (UTC) and the newest report (`latestMs`, null = none) is
 * older than minAgeMs. `latestMs` undefined checks the hour only.
 */
export function calibrationDue(
  nowMs: number,
  latestMs: number | null | undefined,
  schedule: { hourUtc: number; minAgeMs: number } = FORECAST_CALIBRATION.schedule,
): boolean {
  if (new Date(nowMs).getUTCHours() < schedule.hourUtc) return false;
  if (latestMs === undefined || latestMs === null) return true;
  return nowMs - latestMs >= schedule.minAgeMs;
}

export class CalibrationScheduler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private child: ChildProcess | null = null;
  private lastStart: number | null = null;
  private lastExit: { at: number; code: number | null; ms: number } | null = null;

  constructor(private readonly opts: { db: Db; now?: () => number }) {}

  start(): void {
    const s = FORECAST_CALIBRATION.schedule;
    if (!s.enabled) return;
    void this.check();
    this.timer = setInterval(() => void this.check(), s.checkEveryMs);
    log.info('scheduled daily', { hourUtc: s.hourUtc });
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.child?.kill();
  }

  report() {
    return { running: this.child !== null, lastStart: this.lastStart, lastExit: this.lastExit };
  }

  async due(): Promise<boolean> {
    const now = (this.opts.now ?? Date.now)();
    if (!calibrationDue(now, undefined)) return false; // Before the hour: skip the query
    return calibrationDue(now, await latestCalibrationAt(this.opts.db));
  }

  private async check(): Promise<void> {
    if (this.child) return;
    try {
      if (await this.due()) this.run();
    } catch (err) {
      log.warn('schedule check failed', err);
    }
  }

  private run(): void {
    const started = Date.now();
    this.lastStart = started;
    // Same runtime flags as this process (the tsx loader), so the TypeScript script runs as is.
    const child = spawn(process.execPath, [...process.execArgv, SCRIPT], {
      env: process.env,
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
    });
    this.child = child;
    if (child.pid !== undefined) {
      try {
        setPriority(child.pid, LOW_PRIORITY);
      } catch {
        // Not permitted on some systems; the run still works at normal priority.
      }
    }
    log.info('report started', { pid: child.pid });
    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (chunk: string) => {
      for (const line of chunk.split('\n')) if (line.trim()) log.debug(line.trim());
    });
    child.on('error', (err) => log.warn('report could not start', err));
    child.on('exit', (code) => {
      const ms = Date.now() - started;
      this.lastExit = { at: Date.now(), code, ms };
      this.child = null;
      if (code === 0) log.info('report finished', { s: Math.round(ms / 1000) });
      else log.warn('report failed', { code, s: Math.round(ms / 1000) });
    });
  }
}
