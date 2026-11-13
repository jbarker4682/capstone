import { context, propagation, trace } from '@opentelemetry/api';
import { setTimeout as delay } from 'node:timers/promises';
import { captureSpans, createMemoryExporter, type SpanCapture } from '../index.ts';

let capture: SpanCapture | undefined;

afterEach(async () => {
  await capture?.stop();
  capture = undefined;
});

describe('captureSpans', () => {
  it('collects ended spans with valid ids until reset', () => {
    capture = captureSpans();
    trace.getTracer('test').startSpan('work').end();

    const [span] = capture.spans();
    expect(span?.name).toBe('work');
    expect(span?.spanContext().traceId).toMatch(/^(?!0{32})[0-9a-f]{32}$/);

    capture.reset();
    expect(capture.spans()).toEqual([]);
  });

  it('keeps the active span across an await', async () => {
    capture = captureSpans();
    await trace.getTracer('test').startActiveSpan('outer', async (span) => {
      await delay(1);
      expect(trace.getActiveSpan()?.spanContext().spanId).toBe(span.spanContext().spanId);
      span.end();
    });
  });

  it('reads a W3C traceparent', () => {
    capture = captureSpans();
    const parent = propagation.extract(context.active(), { traceparent: '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01' });

    trace.getTracer('test').startSpan('child', {}, parent).end();

    expect(capture.spans()[0]?.parentSpanContext?.spanId).toBe('b7ad6b7169203331');
  });

  it('a second capture takes effect after the first stops', async () => {
    const first = captureSpans();
    await first.stop();
    capture = captureSpans();

    trace.getTracer('test').startSpan('second').end();

    expect(first.spans()).toEqual([]);
    expect(capture.spans().map((span) => span.name)).toEqual(['second']);
  });
});

describe('createMemoryExporter', () => {
  it('starts empty', () => {
    expect(createMemoryExporter().getFinishedSpans()).toEqual([]);
  });
});
