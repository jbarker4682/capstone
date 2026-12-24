import { setTimeout as delay } from 'node:timers/promises';
import { activeTraceIds, inSpan } from 'platform-shared-tracing';
import { createMemoryExporter } from 'tools-observability';
import { relayedSpan } from '../relayed-span.ts';
import { startTracing, type Tracing } from '../start-tracing.ts';

const base = { serviceName: 'orders', serviceVersion: '1.2.3' };
let started: Tracing[] = [];

function start(options: Partial<Parameters<typeof startTracing>[0]> = {}): Tracing {
  const tracing = startTracing({ ...base, env: {}, ...options });
  started.push(tracing);
  return tracing;
}

afterEach(async () => {
  for (const tracing of started) {await tracing.shutdown();}
  started = [];
  vi.unstubAllGlobals();
});

describe('startTracing', () => {
  it('makes spans with valid W3C ids and sends nothing when no endpoint is set', async () => {
    const send = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', send);
    start();

    const { traceId, spanId } = await inSpan('work', {}, async (span) => span);

    expect(traceId).toMatch(/^(?!0{32})[0-9a-f]{32}$/);
    expect(spanId).toMatch(/^(?!0{16})[0-9a-f]{16}$/);
    expect(send).not.toHaveBeenCalled();
  });

  it('hands each ended span, with the service resource, to the exporter', async () => {
    const exporter = createMemoryExporter();
    start({ exporter });

    await inSpan('work', {}, async () => undefined);

    const [span] = exporter.getFinishedSpans();
    expect(span?.name).toBe('work');
    expect(span?.resource.attributes).toMatchObject({ 'service.name': 'orders', 'service.version': '1.2.3' });
  });

  it('keeps the active span across an await', async () => {
    start();

    await inSpan('outer', {}, async (span) => {
      await delay(1);
      expect(activeTraceIds()?.spanId).toBe(span.spanId);
    });
  });

  it('continues a W3C traceparent', async () => {
    start();

    const span = await inSpan('child', { parent: { traceparent: '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01' } }, async (handle) => handle);

    expect(span.traceId).toBe('0af7651916cd43dd8448eb211c80319c');
  });

  it('takes effect again after a shutdown in the same process', async () => {
    const first = createMemoryExporter();
    const tracingA = startTracing({ ...base, env: {}, exporter: first });
    await inSpan('first', {}, async () => undefined);
    expect(first.getFinishedSpans().map((span) => span.name)).toEqual(['first']);
    await tracingA.shutdown();

    const second = createMemoryExporter();
    start({ exporter: second });
    await inSpan('second', {}, async () => undefined);

    expect(second.getFinishedSpans().map((span) => span.name)).toEqual(['second']);
  });

  it('takes effect when started twice without a shutdown', async () => {
    start({ exporter: createMemoryExporter() });
    const second = createMemoryExporter();
    start({ exporter: second });

    await inSpan('work', {}, async () => undefined);

    expect(second.getFinishedSpans().map((span) => span.name)).toEqual(['work']);
  });

  it('refuses an endpoint without a region', () => {
    expect(() => start({ env: { OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: 'https://xray.us-east-1.amazonaws.com/v1/traces' } })).toThrow(
      'OTEL_EXPORTER_OTLP_TRACES_ENDPOINT is set but AWS_REGION is not',
    );
  });

  it('exports relayed spans through the same exporter', async () => {
    const exporter = createMemoryExporter();
    const tracing = start({ exporter });
    const span = relayedSpan(
      {
        traceId: '0af7651916cd43dd8448eb211c80319c',
        spanId: 'b7ad6b7169203331',
        name: 'load page',
        startTimeUnixNano: 1n,
        endTimeUnixNano: 2n,
        attributes: {},
      },
      tracing.resource,
    );

    await tracing.exportSpans([span]);

    expect(exporter.getFinishedSpans()).toEqual([span]);
  });
});
