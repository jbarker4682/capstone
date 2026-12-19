import { createInMemoryTracing, type InMemoryTracing } from 'tools-observability';
import { disableGlobalTracing, inSpan, registerGlobalTracing } from '../index.ts';

let registered: InMemoryTracing[] = [];

function register(): InMemoryTracing {
  const tracing = createInMemoryTracing();
  registerGlobalTracing(tracing);
  registered.push(tracing);
  return tracing;
}

afterEach(async () => {
  disableGlobalTracing();
  for (const tracing of registered) {await tracing.shutdown();}
  registered = [];
});

const names = (tracing: InMemoryTracing) => tracing.spans().map((span) => span.name);

describe('registerGlobalTracing', () => {
  it('makes inSpan record through the registered provider', async () => {
    const tracing = register();

    await inSpan('work', {}, async () => undefined);

    expect(names(tracing)).toEqual(['work']);
  });

  it('replaces what was registered before', async () => {
    const first = register();
    await inSpan('before', {}, async () => undefined);
    const second = register();
    await inSpan('after', {}, async () => undefined);

    expect(names(first)).toEqual(['before']);
    expect(names(second)).toEqual(['after']);
  });

  it('registers the propagator, so a traceparent is continued', async () => {
    register();

    const span = await inSpan('request', { parent: { traceparent: '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01' } }, async (handle) => handle);

    expect(span.traceId).toBe('0af7651916cd43dd8448eb211c80319c');
  });
});

describe('disableGlobalTracing', () => {
  it('leaves spans as no-ops with all-zero ids', async () => {
    const tracing = register();
    disableGlobalTracing();

    const span = await inSpan('work', {}, async (handle) => handle);

    expect(span.traceId).toBe('0'.repeat(32));
    expect(span.traceparent).toBeUndefined();
    expect(tracing.spans()).toEqual([]);
  });
});
