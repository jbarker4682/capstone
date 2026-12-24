import { QWEN_3_6, type LanguageModel } from '@jrb-capstone/ai-models';
import { readSetting, urlWith, type Setting } from 'runtime-agnostic-shared-config';
import type { ProviderAdapter } from 'runtime-agnostic-shared-model-contracts';
import { createModelClient } from './client.ts';

export const OLLAMA_HOST: Setting<string> = {
  name: 'OLLAMA_HOST',
  parse: (raw) => urlWith(raw, ['http:', 'https:']),
  expected: 'an http: or https: URL',
};

/**
 * The model `tools-test-e2e`'s fake Ollama server plays from a replies file. A test double, so it lives with its one
 * provider rather than in the published @jrb-capstone/ai-models (ADR 0110). Thinking off, as for the models it stands
 * in for.
 */
const FAKE_MODEL: LanguageModel = { name: 'fake-model', disableThinking: true };

/**
 * Ollama, locally and in tests. `fake-model` is `tools-test-e2e`'s fake Ollama server, so end-to-end runs use this
 * adapter with no test double in the service. Ollama's request always turns thinking off, as every model listed here
 * declares.
 */
export const ollamaProvider: ProviderAdapter = {
  models: {
    'qwen3.6:27b': { model: QWEN_3_6, id: 'qwen3.6:27b' },
    'fake-model': { model: FAKE_MODEL, id: 'fake-model' },
  },
  configure(env) {
    const host = readSetting(env, OLLAMA_HOST);
    if ('error' in host) {return { errors: [host.error] };}
    return { createClient: ({ model, timeoutMs }) => createModelClient({ host: host.value, model: model.id, timeoutMs }) };
  },
};
