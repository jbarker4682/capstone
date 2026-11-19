import { createModelClient } from 'ollama-lib';
import { createBedrockModelClient } from 'platform-shared-bedrock';
import type { ModelClient } from 'runtime-agnostic-shared-model-contracts';
import type { ModelProvider, ModelSettings } from './config.ts';

/** The model the agent loop talks to, and what each agent step records about it (`agent_steps.provider`, `model`). */
export interface Model {
  readonly client: ModelClient;
  readonly provider: ModelProvider;
  readonly model: string;
}

/**
 * The configured model. `fake` is the ollama adapter pointed at tools-test-e2e's fake-ollama server, so no test
 * double ships in the app (AGENTS.md section 1); only the provider it records differs.
 */
export function createModel(settings: ModelSettings): Model {
  if (settings.provider === 'bedrock') {
    // Thinking is a Claude field, so the adapter leaves it to the caller; this service runs Claude Haiku 5.5, and a
    // replayed tool turn cannot carry a thinking block (platform-shared-bedrock README, "Thinking off")
    const client = createBedrockModelClient({ model: settings.modelId, timeoutMs: settings.timeoutMs, disableThinking: true });
    return { client, provider: settings.provider, model: settings.modelId };
  }
  const client = createModelClient({ host: settings.host, model: settings.name, timeoutMs: settings.timeoutMs });
  return { client, provider: settings.provider, model: settings.name };
}
