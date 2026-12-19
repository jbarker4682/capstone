import type { LanguageModel } from '../../../../types.ts';

/** Qwen 3.6, the local model on Ollama. Thinking off, as for every model the agent loop replays turns to. */
export const QWEN_3_6: LanguageModel = { name: 'qwen-3-6', disableThinking: true };
