import type { Writable } from 'node:stream';
import { activeTraceIds } from 'platform-shared-tracing';
import { currentRequestId } from './context.ts';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

// Lowest first: a logger drops lines whose level comes before its own
export const LOG_LEVELS: readonly LogLevel[] = ['debug', 'info', 'warn', 'error'];

export type LogFields = Record<string, unknown>;

export type LogMethod = (message: string, fields?: LogFields) => void;

export interface Logger {
  debug: LogMethod;
  info: LogMethod;
  warn: LogMethod;
  error: LogMethod;
  /** A logger that adds these fields to every line it writes. */
  child: (fields: LogFields) => Logger;
}

export interface LoggerOptions {
  name: string;
  level: LogLevel;
  /** Where lines go; default stdout. */
  stream?: Writable;
}

export function isLogLevel(value: string): value is LogLevel {
  return LOG_LEVELS.some((level) => level === value);
}

function logger(options: Required<LoggerOptions>, bound: LogFields): Logger {
  const threshold = LOG_LEVELS.indexOf(options.level);
  const method =
    (level: LogLevel): LogMethod =>
    (message, fields) => {
      if (LOG_LEVELS.indexOf(level) < threshold) {return;}
      const requestId = currentRequestId();
      const line = {
        time: new Date().toISOString(),
        level,
        name: options.name,
        message,
        ...(requestId !== undefined && { requestId }),
        // The active span's ids, so the line joins its trace (spec 013 FR-016, Principle VI); none without one
        ...activeTraceIds(),
        ...bound,
        ...fields,
      };
      options.stream.write(`${JSON.stringify(line)}\n`);
    };
  return {
    debug: method('debug'),
    info: method('info'),
    warn: method('warn'),
    error: method('error'),
    child: (fields) => logger(options, { ...bound, ...fields }),
  };
}

// One JSON object per line (spec 009 data model "Log line"); no vendor behind it yet (#50)
export function createLogger({ name, level, stream = process.stdout }: LoggerOptions): Logger {
  return logger({ name, level, stream }, {});
}
