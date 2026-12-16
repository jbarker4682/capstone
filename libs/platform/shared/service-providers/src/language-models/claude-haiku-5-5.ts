import type { LanguageModel } from './types.ts';

/**
 * Claude Haiku 5.5, shared by the Claude API and Amazon Bedrock providers.
 * Thinking is disabled because a replayed tool turn must carry thinking blocks unchanged and `ClientMessage` cannot hold them.
 */
export const CLAUDE_HAIKU_5_5: LanguageModel = {
  isThinkingDisabled: true,
  name: 'claude-haiku-5-5',
};
