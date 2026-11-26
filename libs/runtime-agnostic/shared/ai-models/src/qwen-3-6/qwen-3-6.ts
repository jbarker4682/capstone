import type { ModelSpec } from 'runtime-agnostic-shared-model-contracts';

/** Qwen 3.6, the local model on Ollama. Thinking off, as for every model the agent loop replays turns to. */
export const qwen36: ModelSpec = { name: 'qwen-3-6', disableThinking: true };
