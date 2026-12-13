import type { SpanAttributes } from 'web-shared-telemetry';
import type { SpanOutcomeKey } from '../types.ts';

/**
 * Builds span attributes for a finished turn or action request.
 * Uses the span's own outcome key so turn metrics never mix with form action metrics,
 * and records the HTTP status code when a response arrived.
 */
export function outcomeAttributes(
  key: SpanOutcomeKey,
  outcome: string,
  status: number | undefined,
): SpanAttributes {
  const attributes: SpanAttributes = status === undefined ? {} : { 'http.response.status_code': status };

  attributes[key] = outcome;

  return attributes;
}
