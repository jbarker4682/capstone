import { fakeModel, qwen36 } from 'runtime-agnostic-shared-ai-models';
import { readSetting, urlWith, type Setting } from 'runtime-agnostic-shared-config';
import type { ProviderAdapter } from 'runtime-agnostic-shared-model-contracts';
import { createModelClient } from './client.ts';

export const OLLAMA_HOST: Setting<string> = {
  name: 'OLLAMA_HOST',
  parse: (raw) => urlWith(raw, ['http:', 'https:']),
  expected: 'an http: or https: URL',
};

/**
 * Ollama, locally and in tests. `fake-model` is `tools-test-e2e`'s fake Ollama server, so end-to-end runs use this
 * adapter with no test double in the service. Ollama's request always turns thinking off, as every model listed here
 * declares.
 */
export const ollamaProvider: ProviderAdapter = {
  models: {
    'qwen3.6:27b': { spec: qwen36, id: 'qwen3.6:27b' },
    'fake-model': { spec: fakeModel, id: 'fake-model' },
  },
  configure(env) {
    const host = readSetting(env, OLLAMA_HOST);
    if ('error' in host) {return { errors: [host.error] };}
    return { createClient: ({ model, timeoutMs }) => createModelClient({ host: host.value, model: model.id, timeoutMs }) };
  },
};
