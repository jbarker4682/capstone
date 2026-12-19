import { ExportResultCode, type ExportResult } from '@opentelemetry/core';
import { ProtobufTraceSerializer } from '@opentelemetry/otlp-transformer';
import type { ReadableSpan, SpanExporter } from '@opentelemetry/sdk-trace';
import { HttpRequest } from '@smithy/core/protocols';
import { Hash } from '@smithy/core/serde';
import { SignatureV4 } from '@smithy/signature-v4';

type Credentials = ConstructorParameters<typeof SignatureV4>[0]['credentials'];

export interface SigV4OtlpTraceExporterOptions {
  /** The OTLP traces URL, e.g. `https://xray.us-east-1.amazonaws.com/v1/traces`. */
  readonly endpoint: string;
  readonly region: string;
  /** The identity the requests are signed with, e.g. `defaultProvider()` for the Lambda role. */
  readonly credentials: Credentials;
  /** The fetch implementation; Node's own by default. Tests pass a fake. */
  readonly fetch?: typeof fetch;
}

// X-Ray's OTLP endpoint takes SigV4 signed for the service name xray (CloudWatch "OpenTelemetry Collector":
// `sigv4auth/traces: service: "xray"`); spec 013 research D2
const SIGNING_SERVICE = 'xray';

/**
 * Sends spans to an OTLP/HTTP traces endpoint as protobuf, signed with SigV4. A hand-written exporter because the
 * OpenTelemetry OTLP exporters have no request-signing hook and ADOT's signing exporter is not exported from its
 * package (spec 013 research D2).
 */
export class SigV4OtlpTraceExporter implements SpanExporter {
  private readonly url: URL;
  private readonly signer: SignatureV4;
  private readonly send: typeof fetch;
  private readonly pending = new Set<Promise<unknown>>();

  constructor(options: SigV4OtlpTraceExporterOptions) {
    this.url = new URL(options.endpoint);
    this.signer = new SignatureV4({
      service: SIGNING_SERVICE,
      region: options.region,
      credentials: options.credentials,
      sha256: Hash.bind(null, 'sha256'),
    });
    this.send = options.fetch ?? fetch;
  }

  export(spans: ReadableSpan[], resultCallback: (result: ExportResult) => void): void {
    const sent = this.post(spans).then(resultCallback, (error: unknown) =>
      resultCallback({ code: ExportResultCode.FAILED, error: error instanceof Error ? error : new Error(String(error)) }),
    );
    this.pending.add(sent);
    void sent.finally(() => this.pending.delete(sent));
  }

  async forceFlush(): Promise<void> {
    await Promise.all(this.pending);
  }

  async shutdown(): Promise<void> {
    await this.forceFlush();
  }

  private async post(spans: ReadableSpan[]): Promise<ExportResult> {
    const serialized = ProtobufTraceSerializer.serializeRequest(spans);
    if (serialized === undefined) {return { code: ExportResultCode.FAILED, error: new Error('the spans could not be serialized') };}
    // A copy over a plain ArrayBuffer: fetch's body type refuses views that may sit on a SharedArrayBuffer
    const body = new Uint8Array(serialized);
    const { url } = this;
    const request = new HttpRequest({
      method: 'POST',
      protocol: url.protocol,
      hostname: url.hostname,
      ...(url.port === '' ? {} : { port: Number(url.port) }),
      path: url.pathname,
      headers: { host: url.host, 'content-type': 'application/x-protobuf' },
      body,
    });
    const signed = await this.signer.sign(request);
    const response = await this.send(url, { method: 'POST', headers: signed.headers, body });
    // The status only: the body may echo the request
    if (response.ok) {return { code: ExportResultCode.SUCCESS };}
    return { code: ExportResultCode.FAILED, error: new Error(`the OTLP endpoint answered HTTP ${response.status}`) };
  }
}
