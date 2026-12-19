import { randomUUID } from 'node:crypto';
import { createMemorySecretSource } from 'platform-shared-secrets';
import type { ProviderAdapter } from 'runtime-agnostic-shared-model-contracts';
import type { SecretSource } from 'runtime-agnostic-shared-secret-contracts';
import { BEDROCK_REGION } from '../bedrock/bedrock-provider.ts';
import { ANTHROPIC_API_KEY_SECRET } from '../claude-api/claude-api-provider.ts';
import { providers } from '../index.ts';
import { OLLAMA_HOST } from '../ollama/ollama-provider.ts';

// Each registered provider with the settings it needs to configure
const cases: { key: string; provider: ProviderAdapter; env: Record<string, string> }[] = [
  { key: 'ollama', provider: providers.ollama, env: { [OLLAMA_HOST.name]: 'http://127.0.0.1:11434' } },
  { key: 'bedrock', provider: providers.bedrock, env: { [BEDROCK_REGION.name]: 'us-east-1' } },
  { key: 'claude-api', provider: providers['claude-api'], env: {} },
];

describe('providers', () => {
  it('lists a case for every registered provider', () => {
    expect(cases.map(({ key }) => key)).toEqual(Object.keys(providers));
  });

  it.each(cases)('$key makes a client for each model it lists', ({ provider, env }) => {
    const setup = provider.configure(env);
    if ('errors' in setup) {throw new Error(setup.errors.join('; '));}
    for (const model of Object.values(provider.models)) {
      const client = setup.createClient({ model, timeoutMs: 1000, secrets: createMemorySecretSource({}) });
      expect(typeof client.chat).toBe('function');
    }
  });

  it('ollama refuses to start without OLLAMA_HOST, naming it', () => {
    expect(providers.ollama.configure({})).toEqual({ errors: [`${OLLAMA_HOST.name} is required (${OLLAMA_HOST.expected})`] });
  });

  it('claude-api reads its key by the name its setting gives, from the secret source', async () => {
    const keyName = `K_${randomUUID().replaceAll('-', '_')}`;
    const setup = providers['claude-api'].configure({ [ANTHROPIC_API_KEY_SECRET.name]: keyName });
    if ('errors' in setup) {throw new Error(setup.errors.join('; '));}
    const asked: string[] = [];
    const secrets: SecretSource = {
      get(name) {
        asked.push(name);
        return Promise.reject(new Error('no key in this test'));
      },
    };
    const [model] = Object.values(providers['claude-api'].models);
    if (model === undefined) {throw new Error('claude-api lists no model');}
    const client = setup.createClient({ model, timeoutMs: 1000, secrets });
    await expect(client.chat({ messages: [{ role: 'user', content: 'hi' }] })).rejects.toThrow();
    expect(asked).toEqual([keyName]);
  });
});
