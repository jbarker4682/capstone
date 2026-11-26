import type { RelayedSpanInput } from 'platform-shared-telemetry';
import { BROWSER_SPAN_ATTRIBUTES, tracePayload, type BrowserSpan } from 'runtime-agnostic-shared-telemetry-contracts';
import { readJson, sendJson } from './body.ts';
import type { PublicRoute } from './router.ts';

const ALLOWED_ATTRIBUTES: ReadonlySet<string> = new Set(BROWSER_SPAN_ATTRIBUTES);

// The browser is not trusted: any attribute outside the allowlist is dropped, as the browser library drops it, so a
// hand-built client cannot carry free text or a capstone.* mark; the server's own mark is added
function relayed(span: BrowserSpan): RelayedSpanInput {
  const kept = Object.entries(span.attributes ?? {}).filter(([key]) => ALLOWED_ATTRIBUTES.has(key));
  return {
    traceId: span.traceId,
    spanId: span.spanId,
    ...(span.parentSpanId === undefined ? {} : { parentSpanId: span.parentSpanId }),
    name: span.name,
    startTimeUnixNano: span.startTimeUnixNano,
    endTimeUnixNano: span.endTimeUnixNano,
    attributes: { ...Object.fromEntries(kept), 'capstone.source': 'browser-untrusted' },
  };
}

export interface TracesRouteOptions {
  /** Sends the checked spans on, e.g. through the service's span exporter. */
  readonly relay: (spans: readonly RelayedSpanInput[]) => Promise<void>;
}

/**
 * `POST /traces`: the browser's finished spans, relayed to the trace backend through this same-origin service, so
 * the browser holds no AWS credentials (spec 013 FR-017, contracts/aws-infra-and-cli.md 4.3). The
 * `x-amz-content-sha256` header is not checked here: the Function URL's IAM auth checks the signed body hash before
 * the app runs, and locally there is no signature. Its rate limit is `rateLimited`'s, applied where the routes are
 * wired (cli.ts). Public: the page relays its spans before anyone signs in.
 */
export function tracesRoute({ relay }: TracesRouteOptions): PublicRoute {
  return {
    method: 'POST',
    path: '/traces',
    public: true,
    handler: async (request, response) => {
      const body = await readJson(request, tracePayload);
      if (!body.ok) {
        sendJson(response, body.status, { error: body.status === 413 ? 'payload_too_large' : 'invalid_trace_payload' });
        return;
      }
      const spans = body.value.spans.map(relayed);
      await relay(spans);
      sendJson(response, 202, { status: 'accepted', relayed: spans.length });
    },
  };
}
