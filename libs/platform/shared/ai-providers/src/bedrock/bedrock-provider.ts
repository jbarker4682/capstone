import { claudeHaiku55 } from 'runtime-agnostic-shared-ai-models';
import { nonEmpty, readSetting, type Setting } from 'runtime-agnostic-shared-config';
import type { ProviderAdapter } from 'runtime-agnostic-shared-model-contracts';
import { createBedrockModelClient } from './create-bedrock-model-client.ts';

// Lambda sets AWS_REGION; reading it here makes a missing Region a start-up error rather than a failure at first call
export const BEDROCK_REGION: Setting<string> = { name: 'AWS_REGION', parse: nonEmpty, expected: 'an AWS Region, e.g. us-east-1' };

/** Amazon Bedrock's Converse API. Claude Haiku 5.5 runs on the US cross-Region inference profile. */
export const bedrockProvider: ProviderAdapter = {
  models: {
    'claude-haiku-5-5': { spec: claudeHaiku55, id: 'us.anthropic.claude-haiku-5-5' },
  },
  configure(env) {
    const region = readSetting(env, BEDROCK_REGION);
    if ('error' in region) {return { errors: [region.error] };}
    return {
      createClient: ({ model, timeoutMs }) =>
        createBedrockModelClient({ model: model.id, timeoutMs, region: region.value, disableThinking: model.spec.disableThinking }),
    };
  },
};
