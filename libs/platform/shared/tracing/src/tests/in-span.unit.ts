import { setTimeout as delay } from 'node:timers/promises';
import { captureSpans, type SpanCapture } from 'tools-observability';
import { activeTraceIds, inSpan, SpanKind, SpanStatusCode } from '../index.ts';

let capture: SpanCapture;

beforeEach(() => {
  capture = captureSpans();
});

afterEach(async () => {
  await capture.stop();
});

const named = (name: string) => capture.spans().find((span) => span.name === name);

describe('inSpan', () => {
  it('makes a child of the active span, of the given kind, with the attributes', async () => {
    await inSpan('outer', {}, () => inSpan('inner', { kind: 'client', attributes: { 'db.system.name': 'postgresql' } }, async () => 'done'));

    const outer = named('outer');
    const inner = named('inner');
    expect(inner?.parentSpanContext?.spanId).toBe(outer?.spanContext().spanId);
    expect(inner?.kind).toBe(SpanKind.CLIENT);
    expect(outer?.kind).toBe(SpanKind.INTERNAL);
    expect(inner?.attributes).toEqual({ 'db.system.name': 'postgresql' });
  });

  it('returns what the work returns and gives it the span ids and traceparent', async () => {
    const handle = await inSpan('work', {}, async (span) => span);

    expect(handle.traceId).toBe(named('work')?.spanContext().traceId);
    expect(handle.spanId).toBe(named('work')?.spanContext().spanId);
    expect(handle.traceparent).toBe(`00-${handle.traceId}-${handle.spanId}-01`);
  });

  it('continues the traceparent in parent headers', async () => {
    await inSpan('request', { kind: 'server', parent: { traceparent: '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01' } }, async () => undefined);

    const request = named('request');
    expect(request?.spanContext().traceId).toBe('0af7651916cd43dd8448eb211c80319c');
    expect(request?.parentSpanContext?.spanId).toBe('b7ad6b7169203331');
    expect(request?.kind).toBe(SpanKind.SERVER);
  });

  it('marks the span failed with the error type and rethrows', async () => {
    const failure = Object.assign(new Error('division by zero'), { code: '22012' });

    await expect(inSpan('query', { errorType: (error) => String(Reflect.get(Object(error), 'code')) }, () => Promise.reject(failure))).rejects.toBe(failure);

    expect(named('query')?.status).toEqual({ code: SpanStatusCode.ERROR });
    expect(named('query')?.attributes).toEqual({ 'error.type': '22012' });
  });

  it("names the failure after the error's name by default, never its message", async () => {
    await expect(inSpan('work', {}, () => Promise.reject(new TypeError('secret detail')))).rejects.toThrow(TypeError);

    expect(named('work')?.attributes).toEqual({ 'error.type': 'TypeError' });
  });

  it('fail marks the span without throwing; setAttributes adds attributes', async () => {
    await inSpan('job', {}, async (span) => {
      span.setAttributes({ 'db-migrate.command': 'seed' });
      span.fail('exit_1');
    });

    expect(named('job')?.status).toEqual({ code: SpanStatusCode.ERROR });
    expect(named('job')?.attributes).toEqual({ 'db-migrate.command': 'seed', 'error.type': 'exit_1' });
  });
});

describe('activeTraceIds', () => {
  it('is undefined outside a span', () => {
    expect(activeTraceIds()).toBeUndefined();
  });

  it("is the active span's ids, including after an await", async () => {
    await inSpan('work', {}, async (span) => {
      await delay(1);
      expect(activeTraceIds()).toEqual({ traceId: span.traceId, spanId: span.spanId });
    });
  });
});
