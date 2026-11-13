import type { RelayedSpanInput } from 'platform-shared-telemetry';
import { z } from 'zod';
import { readJson, sendJson } from './body.ts';
import type { RateLimiter } from './rate-limit.ts';
import type { Route } from './router.ts';

// OTLP times are unsigned 64-bit nanoseconds
const MAX_UNIX_NANO = 2n ** 64n - 1n;

// Decimal strings, not JSON numbers: a nanosecond time is past 2^53, where a JSON number loses digits (critique R2-C28)
const unixNano = z
  .string()
  .regex(/^\d{1,20}$/)
  .transform((text) => BigInt(text))
  .refine((nanos) => nanos <= MAX_UNIX_NANO);

const MAX_ATTRIBUTES = 64;

const attributes = z
  .record(z.string().max(64), z.union([z.string().max(512), z.number(), z.boolean()]))
  .refine((record) => Object.keys(record).length <= MAX_ATTRIBUTES);

const browserSpan = z
  .object({
    traceId: z.string().regex(/^[0-9a-f]{32}$/),
    spanId: z.string().regex(/^[0-9a-f]{16}$/),
    parentSpanId: z.string().regex(/^[0-9a-f]{16}$/).optional(),
    name: z.string().min(1).max(128),
    startTimeUnixNano: unixNano,
    endTimeUnixNano: unixNano,
    attributes: attributes.optional(),
  })
  .refine((span) => span.endTimeUnixNano >= span.startTimeUnixNano);

// Spec 013 contracts/aws-infra-and-cli.md 4.3, with the time change above
export const tracePayload = z.object({ spans: z.array(browserSpan).min(1).max(50) });

type BrowserSpan = z.output<typeof browserSpan>;

const RESERVED_PREFIX = 'capstone.';

// The browser is not trusted: any capstone.* attribute it sent is dropped, and the server's own mark is added
function relayed(span: BrowserSpan): RelayedSpanInput {
  const kept = Object.entries(span.attributes ?? {}).filter(([key]) => !key.startsWith(RESERVED_PREFIX));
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
  readonly limiter: RateLimiter;
}

/**
 * `POST /traces`: the browser's finished spans, relayed to the trace backend through this same-origin service, so
 * the browser holds no AWS credentials (spec 013 FR-017, contracts/aws-infra-and-cli.md 4.3). The
 * `x-amz-content-sha256` header is not checked here: the Function URL's IAM auth checks the signed body hash before
 * the app runs, and locally there is no signature.
 */
export function tracesRoute({ relay, limiter }: TracesRouteOptions): Route {
  return {
    method: 'POST',
    path: '/traces',
    handler: async (request, response) => {
      if (!limiter.take()) {
        sendJson(response, 429, { error: 'rate_limit_exceeded' });
        return;
      }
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
