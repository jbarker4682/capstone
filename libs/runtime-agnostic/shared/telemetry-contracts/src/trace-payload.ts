import { z } from 'zod';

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

/** The most spans one `POST /traces` may carry; the browser relay sends larger batches in parts. */
export const MAX_TRACE_SPANS = 50;

/**
 * The body of the chat service's `POST /traces` relay (spec 013 contracts/aws-infra-and-cli.md 4.3, with times as
 * decimal strings): what the browser sends and the service checks.
 */
export const tracePayload = z.object({ spans: z.array(browserSpan).min(1).max(MAX_TRACE_SPANS) });

/** A span as the browser sends it: times as nanosecond decimal strings. */
export type BrowserSpanInput = z.input<typeof browserSpan>;

/** A span as the relay reads it: times as bigint nanoseconds. */
export type BrowserSpan = z.output<typeof browserSpan>;
