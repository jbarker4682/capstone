import { SpanKind, SpanStatusCode, TraceFlags, type Attributes, type HrTime } from 'platform-shared-tracing';
import { resourceFromAttributes, type Resource } from '@opentelemetry/resources';
import type { ReadableSpan } from '@opentelemetry/sdk-trace';

/** A finished span made outside this process (e.g. in the browser), already validated by the caller. */
export interface RelayedSpanInput {
  readonly traceId: string;
  readonly spanId: string;
  readonly parentSpanId?: string;
  readonly name: string;
  /** Nanoseconds since the Unix epoch. */
  readonly startTimeUnixNano: bigint;
  readonly endTimeUnixNano: bigint;
  readonly attributes: Attributes;
}

const NANOS_PER_SECOND = 1_000_000_000n;

function hrTime(nanos: bigint): HrTime {
  return [Number(nanos / NANOS_PER_SECOND), Number(nanos % NANOS_PER_SECOND)];
}

const RELAY_SCOPE = { name: 'platform-shared-telemetry/relay' };

/** A resource naming the service that made relayed spans (e.g. the browser app), not the service relaying them. */
export function relayResource(serviceName: string): Resource {
  return resourceFromAttributes({ 'service.name': serviceName });
}

/** The span as the exporter takes it, under `resource` (`relayResource`, or the relaying service's `Tracing.resource`). */
export function relayedSpan(input: RelayedSpanInput, resource: Resource): ReadableSpan {
  const spanContext = { traceId: input.traceId, spanId: input.spanId, traceFlags: TraceFlags.SAMPLED };
  return {
    name: input.name,
    kind: SpanKind.INTERNAL,
    spanContext: () => spanContext,
    ...(input.parentSpanId === undefined
      ? {}
      : { parentSpanContext: { traceId: input.traceId, spanId: input.parentSpanId, traceFlags: TraceFlags.SAMPLED } }),
    startTime: hrTime(input.startTimeUnixNano),
    endTime: hrTime(input.endTimeUnixNano),
    duration: hrTime(input.endTimeUnixNano - input.startTimeUnixNano),
    status: { code: SpanStatusCode.UNSET },
    attributes: input.attributes,
    links: [],
    events: [],
    ended: true,
    resource,
    instrumentationScope: RELAY_SCOPE,
    droppedAttributesCount: 0,
    droppedEventsCount: 0,
    droppedLinksCount: 0,
  };
}
