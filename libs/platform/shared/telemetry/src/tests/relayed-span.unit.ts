import { ProtobufTraceSerializer } from '@opentelemetry/otlp-transformer';
import { relayedSpan, relayResource } from '../relayed-span.ts';

const resource = relayResource('capstone-browser');
const input = {
  traceId: '0af7651916cd43dd8448eb211c80319c',
  spanId: 'b7ad6b7169203331',
  parentSpanId: '00f067aa0ba902b7',
  name: 'load page',
  startTimeUnixNano: 1_762_800_000_123_456_789n,
  endTimeUnixNano: 1_762_800_001_000_000_000n,
  attributes: { 'capstone.source': 'browser-untrusted' },
};

describe('relayResource', () => {
  it('names the service that made the spans', () => {
    expect(resource.attributes).toEqual({ 'service.name': 'capstone-browser' });
  });
});

describe('relayedSpan', () => {
  it('keeps the given ids, parent, name, attributes and nanosecond times', () => {
    const span = relayedSpan(input, resource);

    expect(span.spanContext()).toMatchObject({ traceId: input.traceId, spanId: input.spanId });
    expect(span.parentSpanContext).toMatchObject({ traceId: input.traceId, spanId: input.parentSpanId });
    expect(span.name).toBe('load page');
    expect(span.attributes).toEqual({ 'capstone.source': 'browser-untrusted' });
    expect(span.startTime).toEqual([1_762_800_000, 123_456_789]);
    expect(span.endTime).toEqual([1_762_800_001, 0]);
    expect(span.duration).toEqual([0, 876_543_211]);
    expect(span.resource).toBe(resource);
  });

  it('is a root span when no parent is given', () => {
    const { parentSpanId: _ignored, ...root } = input;

    expect(relayedSpan(root, resource).parentSpanContext).toBeUndefined();
  });

  it('serializes to OTLP protobuf', () => {
    expect(ProtobufTraceSerializer.serializeRequest([relayedSpan(input, resource)])?.length).toBeGreaterThan(0);
  });
});
