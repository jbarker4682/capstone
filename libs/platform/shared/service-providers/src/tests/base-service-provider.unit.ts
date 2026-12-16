import { randomUUID } from 'node:crypto';
import { createMemorySecretSource } from 'platform-shared-secrets';
import { BaseServiceProvider, type BaseClientOptions, type ServiceProviderClient } from '../index.ts';

class TestServiceProvider extends BaseServiceProvider<BaseClientOptions> {
  createCount = 0;

  protected createClient(): ServiceProviderClient {
    this.createCount += 1;
    return {
      languageModel: this.languageModel,
      providerModelKey: this.providerModelKey,
      chat: () => Promise.resolve({ content: '', toolCalls: [] }),
    };
  }
}

describe('BaseServiceProvider', () => {
  it('lazily constructs and caches its client on first access', () => {
    const id = `provider-${randomUUID()}`;
    const providerModelKey = `wire-${randomUUID()}`;
    const languageModel = { name: `model-${randomUUID()}`, isThinkingDisabled: true };
    const provider = new TestServiceProvider({
      id,
      languageModel,
      providerModelKey,
      clientOptions: { secrets: createMemorySecretSource({}) },
    });

    expect(provider.id).toBe(id);
    expect(provider.createCount).toBe(0);

    const first = provider.client;
    const second = provider.client;

    expect(provider.createCount).toBe(1);
    expect(second).toBe(first);
    expect(first.providerModelKey).toBe(providerModelKey);
    expect(first.languageModel).toEqual(languageModel);
  });
});
