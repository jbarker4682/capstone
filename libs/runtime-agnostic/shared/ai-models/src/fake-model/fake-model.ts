import type { ModelSpec } from 'runtime-agnostic-shared-model-contracts';

/**
 * The model `tools-test-e2e`'s fake Ollama server plays from a replies file, so end-to-end tests run the real
 * provider adapter with no model behind it (ADR 0088). Thinking off, as for the models it stands in for.
 */
export const fakeModel: ModelSpec = { name: 'fake-model', disableThinking: true };
