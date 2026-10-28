import { Writable } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';
import { createLogger, isLogLevel, withRequestContext, type LogLevel } from '../index.ts';

function capture(): { stream: Writable; lines: () => Record<string, unknown>[] } {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      chunks.push(String(chunk));
      done();
    },
  });
  const lines = () =>
    chunks
      .join('')
      .split('\n')
      .filter((line) => line !== '')
      .map((line): Record<string, unknown> => JSON.parse(line));
  return { stream, lines };
}

const make = (level: LogLevel = 'debug') => {
  const { stream, lines } = capture();
  return { log: createLogger({ name: 'orders', level, stream }), lines };
};

describe('createLogger', () => {
  it('writes one JSON object per line with time, level, name, message, and caller fields', () => {
    const { log, lines } = make();
    log.info('order placed', { orderId: 7 });
    log.error('payment failed');
    const [placed, failed] = lines();
    expect(Object.keys(placed ?? {})).toEqual(['time', 'level', 'name', 'message', 'orderId']);
    expect(placed).toMatchObject({ level: 'info', name: 'orders', message: 'order placed', orderId: 7 });
    expect(new Date(String(placed?.['time'])).toISOString()).toBe(placed?.['time']);
    expect(failed).toMatchObject({ level: 'error', message: 'payment failed' });
  });

  it('drops lines below its level', () => {
    const { log, lines } = make('warn');
    log.debug('a');
    log.info('b');
    log.warn('c');
    log.error('d');
    expect(lines().map((line) => line['message'])).toEqual(['c', 'd']);
  });

  it('adds a child logger’s fields to every line it writes', () => {
    const { log, lines } = make();
    const child = log.child({ component: 'cart' }).child({ region: 'eu' });
    child.info('added', { sku: 'x' });
    log.info('plain');
    expect(lines()).toEqual([
      expect.objectContaining({ component: 'cart', region: 'eu', sku: 'x' }),
      expect.not.objectContaining({ component: 'cart' }),
    ]);
  });
});

describe('withRequestContext', () => {
  it('adds requestId to lines written inside it, including after an await', async () => {
    const { log, lines } = make();
    await withRequestContext('req-1', async () => {
      log.info('start');
      await delay(1);
      log.info('end');
    });
    log.info('outside');
    expect(lines().map((line) => line['requestId'])).toEqual(['req-1', 'req-1', undefined]);
  });

  it('returns what the function returns', () => {
    expect(withRequestContext('req-2', () => 42)).toBe(42);
  });
});

describe('isLogLevel', () => {
  it.each(['debug', 'info', 'warn', 'error'])('accepts %s', (level) => {
    expect(isLogLevel(level)).toBe(true);
  });

  it.each(['trace', 'INFO', ''])('refuses %j', (level) => {
    expect(isLogLevel(level)).toBe(false);
  });
});
