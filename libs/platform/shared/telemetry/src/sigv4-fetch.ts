import { defaultProvider } from '@aws-sdk/credential-provider-node';
import { HttpRequest } from '@smithy/core/protocols';
import { Hash } from '@smithy/core/serde';
import { SignatureV4 } from '@smithy/signature-v4';

type Credentials = ConstructorParameters<typeof SignatureV4>[0]['credentials'];

/** A fetch taking a URL and options, as the MCP client and Node's fetch call it. */
export type SignedFetch = (input: string | URL, init?: RequestInit) => Promise<Response>;

export interface Sigv4FetchOptions {
  /** The signing name, e.g. `lambda` for a Lambda Function URL with `AWS_IAM` auth. */
  readonly service: string;
  readonly region: string;
  /** The identity requests are signed with; the default credential chain (the Lambda role on AWS) when unset. */
  readonly credentials?: Credentials;
  /** The fetch the signed request goes through; Node's own by default. Tests pass a fake. */
  readonly fetch?: SignedFetch;
}

// Only a text body is signed: the MCP client sends JSON-RPC as text, and any other body could not be hashed as sent
function bodyOf(init: RequestInit | undefined): string | undefined {
  const body = init?.body;
  if (body === undefined || body === null) {return undefined;}
  if (typeof body !== 'string') {throw new TypeError('sigv4Fetch signs only a text body');}
  return body;
}

/**
 * A fetch that signs each request with SigV4 (method, host, path, query, every header already set, and the body), for
 * a caller that must reach an IAM-authorized endpoint such as a Lambda Function URL (Phase 7 plan P5 step 6, Q11).
 * The signing setup is the X-Ray exporter's (`SigV4OtlpTraceExporter`).
 */
export function sigv4Fetch({ service, region, credentials = defaultProvider(), fetch: send = fetch }: Sigv4FetchOptions): SignedFetch {
  const signer = new SignatureV4({ service, region, credentials, sha256: Hash.bind(null, 'sha256') });
  return async (input, init) => {
    const url = new URL(input);
    const body = bodyOf(init);
    const headers: Record<string, string> = { host: url.host };
    new Headers(init?.headers).forEach((value, name) => {
      headers[name] = value;
    });
    const request = new HttpRequest({
      method: init?.method ?? 'GET',
      protocol: url.protocol,
      hostname: url.hostname,
      ...(url.port === '' ? {} : { port: Number(url.port) }),
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      headers,
      ...(body === undefined ? {} : { body }),
    });
    const signed = await signer.sign(request);
    return send(url, { ...init, headers: signed.headers });
  };
}
