import { createHash } from 'node:crypto';
import { ExportResultCode, type ExportResult } from '@opentelemetry/core';
import { ProtobufTraceSerializer } from '@opentelemetry/otlp-transformer';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { relayedSpan } from '../relayed-span.ts';
import { SigV4OtlpTraceExporter } from '../sigv4-otlp-trace-exporter.ts';

const ENDPOINT = 'https://xray.us-east-1.amazonaws.com/v1/traces';
const credentials = { accessKeyId: 'AKIDEXAMPLE', secretAccessKey: 'not-a-real-secret' };

const spans = [
  relayedSpan(
    {
      traceId: '0af7651916cd43dd8448eb211c80319c',
      spanId: 'b7ad6b7169203331',
      name: 'load page',
      startTimeUnixNano: 1_762_800_000_000_000_000n,
      endTimeUnixNano: 1_762_800_000_500_000_000n,
      attributes: {},
    },
    resourceFromAttributes({ 'service.name': 'test' }),
  ),
];

function exportOnce(exporter: SigV4OtlpTraceExporter): Promise<ExportResult> {
  return new Promise((resolve) => exporter.export(spans, resolve));
}

function fakeFetch(response: () => Promise<Response>) {
  return vi.fn<typeof fetch>(response);
}

function sentRequest(send: ReturnType<typeof fakeFetch>): { url: string; init: RequestInit; headers: Headers } {
  const [url, init] = send.mock.calls[0] ?? [];
  if (init === undefined) {throw new Error('fetch was not called');}
  return { url: String(url), init, headers: new Headers(init.headers) };
}

describe('SigV4OtlpTraceExporter', () => {
  it('posts the spans as OTLP protobuf to the endpoint, signed for xray in the region', async () => {
    const send = fakeFetch(async () => new Response(null, { status: 200 }));
    const result = await exportOnce(new SigV4OtlpTraceExporter({ endpoint: ENDPOINT, region: 'us-east-1', credentials, fetch: send }));

    expect(result.code).toBe(ExportResultCode.SUCCESS);
    const { url, init, headers } = sentRequest(send);
    expect(url).toBe(ENDPOINT);
    expect(init.method).toBe('POST');
    expect(headers.get('content-type')).toBe('application/x-protobuf');
    expect(headers.get('authorization')).toMatch(/^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\/\d{8}\/us-east-1\/xray\/aws4_request, /);
    const body = ProtobufTraceSerializer.serializeRequest(spans);
    expect(init.body).toEqual(body);
    expect(headers.get('x-amz-content-sha256')).toBe(createHash('sha256').update(body ?? new Uint8Array()).digest('hex'));
  });

  it('reports a non-2xx answer as a failure naming the status only', async () => {
    const send = fakeFetch(async () => new Response('{"message":"echo of the request"}', { status: 500 }));
    const result = await exportOnce(new SigV4OtlpTraceExporter({ endpoint: ENDPOINT, region: 'us-east-1', credentials, fetch: send }));

    expect(result.code).toBe(ExportResultCode.FAILED);
    expect(result.error?.message).toBe('the OTLP endpoint answered HTTP 500');
  });

  it('reports a network error as a failure', async () => {
    const send = fakeFetch(async () => {
      throw new TypeError('fetch failed');
    });
    const result = await exportOnce(new SigV4OtlpTraceExporter({ endpoint: ENDPOINT, region: 'us-east-1', credentials, fetch: send }));

    expect(result.code).toBe(ExportResultCode.FAILED);
    expect(result.error?.message).toBe('fetch failed');
  });

  it('forceFlush waits for an export still in flight', async () => {
    let answer: (response: Response) => void = () => undefined;
    const send = fakeFetch(() => new Promise<Response>((resolve) => (answer = resolve)));
    const exporter = new SigV4OtlpTraceExporter({ endpoint: ENDPOINT, region: 'us-east-1', credentials, fetch: send });
    const results: ExportResult[] = [];
    exporter.export(spans, (result) => results.push(result));

    const flushed = exporter.forceFlush();
    await vi.waitFor(() => expect(send).toHaveBeenCalled());
    expect(results).toEqual([]);
    answer(new Response(null, { status: 200 }));
    await flushed;
    expect(results).toEqual([{ code: ExportResultCode.SUCCESS }]);
  });
});
