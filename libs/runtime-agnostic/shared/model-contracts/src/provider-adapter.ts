import type { Env } from 'runtime-agnostic-shared-config';
import type { SecretSource } from 'runtime-agnostic-shared-secret-contracts';
import type { ModelClient } from './model-client.ts';

// Providers and models (ADR 0088): a model module holds the rules that hold on every provider; a provider adapter
// holds everything about one outside service and lists the models it serves. The AI library picks a provider by
// `AI_PROVIDER`, then one of its models by `AI_MODEL`, and names neither.

/** One model's rules that hold on every provider that serves it. */
export interface ModelSpec {
  /** The model's name in this repo, e.g. `claude-haiku-5-5`. */
  readonly name: string;
  /**
   * The provider turns off the model's own reasoning step: `ChatMessage` cannot carry reasoning blocks, and a model
   * may refuse a replayed turn whose blocks are missing.
   */
  readonly disableThinking: boolean;
}

/** A model as one provider serves it. */
export interface ProviderModel {
  readonly spec: ModelSpec;
  /** The provider's own id for the model, e.g. `us.anthropic.claude-haiku-5-5` on Bedrock. */
  readonly id: string;
}

/** What the AI library hands a provider for one client. */
export interface ProviderClientContext {
  readonly model: ProviderModel;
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
  readonly models: Readonly<Record<string, ProviderModel>>;
  /** Checks the provider's own settings (endpoint, Region, secret names): the setup, or every error at once. */
  configure(env: Env): ProviderSetup | { errors: string[] };
}
