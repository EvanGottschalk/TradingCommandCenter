import { describe, expect, it } from 'vitest';
import type { LogLevel } from '@tcc/config/observability';
import { createLogger } from './logger';

function sink() {
  const lines: { level: LogLevel; line: string }[] = [];
  return { lines, write: (level: LogLevel, line: string) => lines.push({ level, line }) };
}

const fixed = () => new Date('2026-12-16T12:00:01.000Z');

describe('logger', () => {
  it('filters by level', () => {
    const s = sink();
    const log = createLogger('news', { level: 'warn', json: false, write: s.write, now: fixed });
    log.debug('a');
    log.info('b');
    log.warn('c');
    log.error('d');
    expect(s.lines.map((l) => l.level)).toEqual(['warn', 'error']);
    expect(log.enabled('info')).toBe(false);
  });

  it('writes JSON lines with fields and a serialized error', () => {
    const s = sink();
    const log = createLogger('api', { level: 'debug', json: true, write: s.write, now: fixed });
    log.info('route', { route: 'risk', ms: 12 });
    log.error('failed', new Error('boom'), { route: 'risk' });
    const [a, b] = s.lines.map((l) => JSON.parse(l.line) as Record<string, unknown>);
    expect(a).toEqual({
      t: '2026-12-16T12:00:01.000Z',
      level: 'info',
      scope: 'api',
      msg: 'route',
      route: 'risk',
      ms: 12,
    });
    expect(b).toMatchObject({
      level: 'error',
      msg: 'failed',
      route: 'risk',
      err: { name: 'Error', message: 'boom' },
    });
    expect((b!.err as { stack?: string }).stack).toContain('boom');
  });

  it('writes readable lines in dev, with child scopes', () => {
    const s = sink();
    const log = createLogger('worker', { level: 'info', json: false, write: s.write, now: fixed });
    log.child('news').info('108 clusters', { sources: 10, note: 'two words' });
    expect(s.lines[0]!.line).toMatch(
      /^\d\d:\d\d:\d\d INFO {2}\[worker:news\] 108 clusters sources=10 note="two words"$/,
    );
  });

  it('accepts plain fields as the error argument', () => {
    const s = sink();
    const log = createLogger('x', { level: 'info', json: true, write: s.write, now: fixed });
    log.error('bad', { code: 7 });
    expect(JSON.parse(s.lines[0]!.line)).toMatchObject({ msg: 'bad', code: 7 });
  });
});
