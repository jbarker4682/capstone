import { setTimeout as delay } from 'node:timers/promises';
import { inSpan } from 'platform-shared-tracing';
import { captureLogLines, captureSpans, type SpanCapture } from 'tools-observability';
import { createLogger, isLogLevel, withRequestContext, type LogLevel } from '../index.ts';

const make = (level: LogLevel = 'debug') => {
  const { stream, lines } = captureLogLines();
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

describe('trace fields', () => {
  let spans: SpanCapture;

  beforeAll(() => {
    spans = captureSpans();
  });

  afterAll(async () => {
    await spans.stop();
  });

  it('adds the active span’s traceId and spanId, including after an await', async () => {
    const { log, lines } = make();
    const ids = await inSpan('work', {}, async (span) => {
      log.info('start');
      await delay(1);
      log.info('end');
      return span;
    });
    log.info('outside');

    const [start, end, outside] = lines();
    expect(start).toMatchObject({ traceId: ids.traceId, spanId: ids.spanId });
    expect(end).toMatchObject({ traceId: ids.traceId, spanId: ids.spanId });
    expect(String(start?.['traceId'])).toMatch(/^[0-9a-f]{32}$/);
    expect(String(start?.['spanId'])).toMatch(/^[0-9a-f]{16}$/);
    expect(outside).not.toHaveProperty('traceId');
    expect(outside).not.toHaveProperty('spanId');
  });

  it('adds neither field when no tracer provider is registered (the span is a no-op)', async () => {
    await spans.stop();
    const { log, lines } = make();
    await inSpan('noop', {}, async () => log.info('noop'));
    spans = captureSpans();

    expect(lines()[0]).not.toHaveProperty('traceId');
    expect(lines()[0]).not.toHaveProperty('spanId');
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
