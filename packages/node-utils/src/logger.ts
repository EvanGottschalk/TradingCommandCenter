// Leveled logger for server code (Plans/6 §3.5): the worker, the data package and API routes.
// Level from LOG_LEVEL (default info). Readable lines in dev; JSON lines in production.
// CLI scripts keep plain console output (it is their product).
import { LOG_LEVELS, LOGGING, type LogLevel } from '@tcc/config/observability';

export type LogFields = Record<string, unknown>;

export interface Logger {
  debug: (msg: string, fields?: LogFields) => void;
  info: (msg: string, fields?: LogFields) => void;
  /** `err` may be an Error (or any thrown value) or plain fields. */
  warn: (msg: string, err?: unknown, fields?: LogFields) => void;
  /** `err` may be an Error (serialized with its stack) or plain fields. */
  error: (msg: string, err?: unknown, fields?: LogFields) => void;
  child: (scope: string) => Logger;
  enabled: (level: LogLevel) => boolean;
}

export interface LoggerOptions {
  level?: LogLevel;
  json?: boolean;
  /** Output sink (tests); defaults to console (warn/error → stderr). */
  write?: (level: LogLevel, line: string) => void;
  now?: () => Date;
}

const rank = (l: LogLevel) => LOG_LEVELS.indexOf(l);

function envLevel(): LogLevel {
  const raw = process.env[LOGGING.envVar]?.trim().toLowerCase();
  return (LOG_LEVELS as readonly string[]).includes(raw ?? '')
    ? (raw as LogLevel)
    : LOGGING.defaultLevel;
}

const defaultWrite = (level: LogLevel, line: string) => {
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
};

export function serializeError(err: unknown): LogFields {
  if (err instanceof Error) {
    const out: LogFields = { name: err.name, message: err.message };
    if (err.stack) out.stack = err.stack;
    if (err.cause !== undefined) out.cause = serializeError(err.cause);
    return out;
  }
  return { message: String(err) };
}

function fmtValue(v: unknown): string {
  if (typeof v === 'string') return /\s/.test(v) ? JSON.stringify(v) : v;
  if (v instanceof Error) return JSON.stringify(v.message);
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

export function createLogger(scope: string, opts: LoggerOptions = {}): Logger {
  const level = () => opts.level ?? envLevel();
  const json = opts.json ?? (LOGGING.jsonInProduction && process.env.NODE_ENV === 'production');
  const write = opts.write ?? defaultWrite;
  const now = opts.now ?? (() => new Date());
  const enabled = (l: LogLevel) => rank(l) >= rank(level());

  const emit = (l: LogLevel, msg: string, fields?: LogFields) => {
    if (!enabled(l)) return;
    const t = now();
    if (json) {
      write(l, JSON.stringify({ t: t.toISOString(), level: l, scope, msg, ...fields }));
      return;
    }
    const time = t.toTimeString().slice(0, 8);
    const extra = fields
      ? Object.entries(fields)
          .filter(([k]) => k !== 'err')
          .map(([k, v]) => `${k}=${fmtValue(v)}`)
          .join(' ')
      : '';
    const err = fields?.err as LogFields | undefined;
    // Stacks only at error level; a warning shows the message inline.
    const tail = !err
      ? ''
      : l === 'error'
        ? `\n${String(err.stack ?? err.message)}`
        : ` (${String(err.message)})`;
    write(
      l,
      `${time} ${l.toUpperCase().padEnd(5)} [${scope}] ${msg}${extra ? ` ${extra}` : ''}${tail}`,
    );
  };

  /** Merge an error-or-fields argument into the line's fields. */
  const withErr = (err: unknown, fields?: LogFields): LogFields | undefined => {
    if (err === undefined) return fields;
    if (err !== null && typeof err === 'object' && !(err instanceof Error))
      return { ...(err as LogFields), ...fields };
    return { ...fields, err: serializeError(err) };
  };

  return {
    debug: (msg, fields) => emit('debug', msg, fields),
    info: (msg, fields) => emit('info', msg, fields),
    warn: (msg, err, fields) => emit('warn', msg, withErr(err, fields)),
    error: (msg, err, fields) => emit('error', msg, withErr(err, fields)),
    child: (sub) => createLogger(`${scope}:${sub}`, opts),
    enabled,
  };
}
