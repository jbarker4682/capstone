import { randomUUID } from 'node:crypto';
import { ServiceProviderRegistry, type ServiceProvider } from '../index.ts';

function fakeProvider(id: string): ServiceProvider {
  return {
    id,
    client: {
      languageModel: { name: `m-${randomUUID()}`, isThinkingDisabled: true },
      providerModelKey: `wire-${randomUUID()}`,
      chat: () => Promise.resolve({ content: '', toolCalls: [] }),
    },
  };
}

describe('ServiceProviderRegistry', () => {
  it('returns undefined for an unregistered id and finds a registered provider by id', () => {
    const id = `provider-${randomUUID()}`;
    expect(ServiceProviderRegistry.findById(id)).toBeUndefined();

    const provider = fakeProvider(id);
    ServiceProviderRegistry.register(provider);

    expect(ServiceProviderRegistry.findById(id)).toBe(provider);
  });

  it('replaces an existing registration when registered again under the same id', () => {
    const id = `provider-${randomUUID()}`;
    const first = fakeProvider(id);
    const second = fakeProvider(id);

    ServiceProviderRegistry.register(first);
    ServiceProviderRegistry.register(second);

    expect(ServiceProviderRegistry.findById(id)).toBe(second);
  });
});
