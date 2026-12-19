import { readSetting, type Env, type Setting } from 'runtime-agnostic-shared-config';
import type { ModelClient, ProviderAdapter, ProviderModel, ProviderSetup } from 'runtime-agnostic-shared-model-contracts';
import type { SecretSource } from 'runtime-agnostic-shared-secret-contracts';

// The AI library (ADR 0088): it picks a provider by AI_PROVIDER, then one of the models that provider lists by
// AI_MODEL, and names neither; the registry and the secret source are handed in by the process that starts it

/** The model client a process talks to, and what each agent step records about it. */
export interface Ai {
  readonly client: ModelClient;
  /** The `AI_PROVIDER` key. */
  readonly provider: string;
  /** The provider's own id for the model it calls. */
  readonly model: string;
}

/** A valid provider and model choice, before the process hands in what the client needs at run time. */
export interface AiChoice {
  readonly provider: string;
  readonly model: ProviderModel;
  readonly setup: ProviderSetup;
}

export const AI_PROVIDER = 'AI_PROVIDER';
export const AI_MODEL = 'AI_MODEL';

/** A required setting whose allowed values are the keys of `table`. */
function keyOf(name: string, table: Readonly<Record<string, unknown>>, of: string): Setting<string> {
  return {
    name,
    parse: (raw) => (Object.hasOwn(table, raw) ? raw : undefined),
    expected: `one of ${of}: ${Object.keys(table).join(', ')}`,
  };
}

/**
 * Checks `AI_PROVIDER` against the registry, then `AI_MODEL` and the provider's own settings, reporting every error at
 * once. It needs nothing at run time, so a process can join its errors with its other settings' errors.
 */
export function selectAi(env: Env, providers: Readonly<Record<string, ProviderAdapter>>): { choice: AiChoice } | { errors: string[] } {
  const provider = readSetting(env, keyOf(AI_PROVIDER, providers, 'the providers'));
  if ('error' in provider) {return { errors: [provider.error] };}
  const adapter = providers[provider.value];
  if (adapter === undefined) {return { errors: [`${AI_PROVIDER} names no provider`] };}
  const model = readSetting(env, keyOf(AI_MODEL, adapter.models, `the models ${provider.value} serves`));
  const setup = adapter.configure(env);
  if ('error' in model || 'errors' in setup) {return { errors: [...('error' in model ? [model.error] : []), ...('errors' in setup ? setup.errors : [])] };}
  const chosen = adapter.models[model.value];
  if (chosen === undefined) {return { errors: [`${AI_MODEL} names no model of ${provider.value}`] };}
  return { choice: { provider: provider.value, model: chosen, setup } };
}

/** The chosen provider's client for the chosen model; `secrets` is where the provider reads its key. */
export function createAi({ provider, model, setup }: AiChoice, { secrets, timeoutMs }: { readonly secrets: SecretSource; readonly timeoutMs: number }): Ai {
  return { client: setup.createClient({ model, timeoutMs, secrets }), provider, model: model.id };
}
