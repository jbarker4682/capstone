import { randomUUID } from 'node:crypto';
import { createMemorySecretSource } from 'platform-shared-secrets';
import type { SecretSource } from 'runtime-agnostic-shared-secret-contracts';
import { AI_MODEL } from '../../../constants.ts';
import {
  ANTHROPIC_API_KEY_SECRET,
  CLAUDE_API_SUPPORTED_MODELS,
  ClaudeApiServiceProvider,
  createClaudeApiServiceProviderFactory,
} from '../claude-api-service-provider.ts';

describe('ClaudeApiServiceProvider', () => {
  it('builds a provider and client for every supported Claude API model', () => {
    const secrets = createMemorySecretSource({});
    for (const [modelName, expected] of Object.entries(CLAUDE_API_SUPPORTED_MODELS)) {
      const result = createClaudeApiServiceProviderFactory({ [AI_MODEL]: modelName });
      if ('errors' in result) {
        throw new Error(result.errors.join('; '));
      }
      const provider = result.build({ secrets, timeoutInMs: 1000 });
      expect(provider).toBeInstanceOf(ClaudeApiServiceProvider);
      expect(provider.id).toBe('claude-api');
      expect(provider.client.languageModel).toBe(expected.languageModel);
      expect(provider.client.providerModelKey).toBe(expected.providerModelKey);
      expect(typeof provider.client.chat).toBe('function');
    }
  });

  it('reads its API key by the secret name its setting gives, from the secret source', async () => {
    const keyName = `K_${randomUUID().replaceAll('-', '_')}`;
    const [modelName] = Object.keys(CLAUDE_API_SUPPORTED_MODELS);
    if (modelName === undefined) {
      throw new Error('claude-api lists no model');
    }
    const result = createClaudeApiServiceProviderFactory({
      [AI_MODEL]: modelName,
      [ANTHROPIC_API_KEY_SECRET.name]: keyName,
    });
    if ('errors' in result) {
      throw new Error(result.errors.join('; '));
    }
    const asked: string[] = [];
    const secrets: SecretSource = {
      get(name) {
        asked.push(name);
        return Promise.reject(new Error('no key in this test'));
      },
    };
    const provider = result.build({ secrets, timeoutInMs: 1000 });
    await expect(provider.client.chat({ messages: [{ role: 'user', content: 'hi' }] })).rejects.toThrow();
    expect(asked).toEqual([keyName]);
  });
});
