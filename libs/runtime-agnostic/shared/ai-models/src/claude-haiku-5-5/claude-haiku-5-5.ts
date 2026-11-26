import type { ModelSpec } from 'runtime-agnostic-shared-model-contracts';

/**
 * Claude Haiku 5.5, the same model on the Claude API and on Amazon Bedrock. Thinking off: a replayed tool turn must
 * carry its thinking blocks unchanged, and `ChatMessage` cannot hold them.
 */
export const claudeHaiku55: ModelSpec = { name: 'claude-haiku-5-5', disableThinking: true };
