import type { LanguageModel } from './types.ts';

/**
 * Stand-in model served by `tools-test-e2e`'s fake Ollama server.
 * Lets end-to-end runs exercise the real Ollama provider with no test double in the chat service.
 */
export const FAKE_MODEL: LanguageModel = {
  isThinkingDisabled: true,
  name: 'fake-model',
};
