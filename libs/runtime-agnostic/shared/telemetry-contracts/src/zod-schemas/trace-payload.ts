import { z } from 'zod';
import { MAX_ATTRIBUTES, MAX_TRACE_SPANS, MAX_UNIX_NANO } from '../constants.ts';

// Decimal strings, not JSON numbers: a nanosecond time is past 2^53, where a JSON number loses digits (critique R2-C28)
const unixNano = z
  .string()
  .regex(/^\d{1,20}$/)
  .transform((text) => BigInt(text))
  .refine((nanos) => nanos <= MAX_UNIX_NANO);

const attributes = z
  .record(z.string().max(64), z.union([z.string().max(512), z.number(), z.boolean()]))
  .refine((record) => Object.keys(record).length <= MAX_ATTRIBUTES);

export const browserSpan = z
  .object({
    traceId: z.string().regex(/^[0-9a-f]{32}$/),
    spanId: z.string().regex(/^[0-9a-f]{16}$/),
    parentSpanId: z
      .string()
      .regex(/^[0-9a-f]{16}$/)
      .optional(),
    name: z
      .string()
      .min(1)
      .max(128),
    startTimeUnixNano: unixNano,
    endTimeUnixNano: unixNano,
    attributes: attributes.optional(),
  })
  .refine((span) => span.endTimeUnixNano >= span.startTimeUnixNano);

/**
 * The body of the chat service's `POST /traces` relay (spec 013 contracts/aws-infra-and-cli.md 4.3, with times as
 * decimal strings): what the browser sends and the service checks.
 */
export const tracePayload = z.object({
  spans: z
    .array(browserSpan)
    .min(1)
    .max(MAX_TRACE_SPANS),
});
