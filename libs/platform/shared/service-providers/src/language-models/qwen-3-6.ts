import type { LanguageModel } from './types.ts';

/**
 * Qwen 3.6 27B, served locally through Ollama.
 * Thinking is disabled so tool-calling turns stay deterministic and concise.
 */
export const QWEN_3_6: LanguageModel = {
  isThinkingDisabled: true,
  name: 'qwen-3-6',
};
