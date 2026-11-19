import { ModelConfigError } from 'runtime-agnostic-shared-model-contracts';
import { MODEL_PROVIDERS, type ModelProvider, type ModelSettings } from '../config.ts';
import { createModel } from '../model.ts';

function settingsFor(provider: ModelProvider): ModelSettings {
  return provider === 'bedrock'
    ? { provider, modelId: 'us.anthropic.claude-haiku-5-5', timeoutMs: 1000 }
    : { provider, host: 'http://127.0.0.1:1', name: 'qwen', timeoutMs: 1000 };
}

describe('createModel', () => {
  // The Bedrock adapter needs a Region at construction; Lambda sets AWS_REGION. Nothing here makes a request
  beforeEach(() => vi.stubEnv('AWS_REGION', 'us-east-1'));
  afterEach(() => vi.unstubAllEnvs());

  it.each(MODEL_PROVIDERS)('gives %s a client and records the provider and model its steps name', (provider) => {
    const settings = settingsFor(provider);
    const model = createModel(settings);
    expect(model).toMatchObject({ provider, model: settings.provider === 'bedrock' ? settings.modelId : settings.name });
    expect(typeof model.client.chat).toBe('function');
  });

  it("refuses the adapter's invalid host at start", () => {
    expect(() => createModel({ provider: 'ollama', host: 'not a url', name: 'qwen', timeoutMs: 1000 })).toThrow(ModelConfigError);
  });
});
