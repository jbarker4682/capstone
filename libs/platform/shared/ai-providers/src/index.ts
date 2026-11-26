import type { ProviderAdapter } from 'runtime-agnostic-shared-model-contracts';
import { bedrockProvider } from './bedrock/bedrock-provider.ts';
import { claudeApiProvider } from './claude-api/claude-api-provider.ts';
import { ollamaProvider } from './ollama/ollama-provider.ts';

// The composition module of the model providers (AGENTS.md 0.0, ADR 0088): the one place that names them. A process
// hands this registry to platform-shared-ai's createAi, which picks one by AI_PROVIDER
export const providers = {
  ollama: ollamaProvider,
  bedrock: bedrockProvider,
  'claude-api': claudeApiProvider,
} satisfies Record<string, ProviderAdapter>;
