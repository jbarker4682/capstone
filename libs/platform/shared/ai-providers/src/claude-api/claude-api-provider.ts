import { claudeHaiku55 } from 'runtime-agnostic-shared-ai-models';
import { nonEmpty, readSetting, type Setting } from 'runtime-agnostic-shared-config';
import type { ProviderAdapter } from 'runtime-agnostic-shared-model-contracts';
import { createAnthropicModelClient } from './create-anthropic-model-client.ts';

// The name of the secret holding the API key, never the key (ADR 0089): locally `bws run` sets ANTHROPIC_API_KEY; on
// AWS the setting names the Secrets Manager secret
export const ANTHROPIC_API_KEY_SECRET: Setting<string> = {
  name: 'ANTHROPIC_API_KEY_SECRET',
  default: 'ANTHROPIC_API_KEY',
  parse: nonEmpty,
  expected: 'a secret name',
};

/** Anthropic's Messages API, always passed, so no `ANTHROPIC_BASE_URL` in the environment redirects the key. */
const CLAUDE_API_URL = 'https://api.anthropic.com';

/** The Claude API (Anthropic's Messages API), the demo's model provider while Bedrock's quotas are zero (#272). */
export const claudeApiProvider: ProviderAdapter = {
  models: {
    'claude-haiku-5-5': { spec: claudeHaiku55, id: 'claude-haiku-5-5' },
  },
  configure(env) {
    const keyName = readSetting(env, ANTHROPIC_API_KEY_SECRET);
    if ('error' in keyName) {return { errors: [keyName.error] };}
    return {
      // The SDK asks for the key before each request, so a rotated key is used without a restart
      createClient: ({ model, timeoutMs, secrets }) =>
        createAnthropicModelClient({
          model: model.id,
          baseURL: CLAUDE_API_URL,
          timeoutMs,
          disableThinking: model.spec.disableThinking,
          apiKey: () => secrets.get(keyName.value),
        }),
    };
  },
};
