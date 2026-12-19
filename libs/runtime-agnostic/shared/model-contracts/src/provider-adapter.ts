import type { LanguageModel } from '@jrb-capstone/ai-models';
import type { Env } from 'runtime-agnostic-shared-config';
import type { SecretSource } from 'runtime-agnostic-shared-secret-contracts';
import type { ModelClient } from './model-client.ts';

// Providers and models (ADR 0088, ADR 0110): a model module in @jrb-capstone/ai-models holds the rules that hold on
// every provider; a provider adapter holds everything about one outside service and lists the models it serves. The
// AI library picks a provider by `AI_PROVIDER`, then one of its models by `AI_MODEL`, and names neither.

/** A model as one provider serves it. */
export interface ServedModel {
  /**
   * The model's rules that hold on every provider.
   * @example CLAUDE_HAIKU_5_5
   */
  readonly model: LanguageModel;
  /**
   * The provider's own id for the model.
   * @example 'us.anthropic.claude-haiku-5-5'
   */
  readonly id: string;
}

/** What the AI library hands a provider for one client. */
export interface ProviderClientContext {
  readonly model: ServedModel;
  /** The longest a call may take, from the caller's own setting. */
  readonly timeoutMs: number;
  /** Where the provider reads its keys, by the names its settings give. */
  readonly secrets: SecretSource;
}

/** A provider's checked settings, ready to make clients. */
export interface ProviderSetup {
  createClient(context: ProviderClientContext): ModelClient;
}

/** One outside model service: its settings, its models, and how a client for one of them is made. */
export interface ProviderAdapter {
  /** The models this provider serves, keyed by the `AI_MODEL` value that picks each. */
  readonly models: Readonly<Record<string, ServedModel>>;
  /** Checks the provider's own settings (endpoint, Region, secret names): the setup, or every error at once. */
  configure(env: Env): ProviderSetup | { errors: string[] };
}
