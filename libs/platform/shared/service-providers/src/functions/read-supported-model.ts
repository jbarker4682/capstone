import { readSetting, type Env, type Setting } from 'runtime-agnostic-shared-config';
import { AI_MODEL } from '../constants.ts';
import type { ServiceProviderClient } from '../types.ts';

export type SupportedModelEntry = Pick<ServiceProviderClient, 'languageModel' | 'providerModelKey'>;

/** Builds a required `Setting<string>` whose allowed values are the keys of `table`. */
function keyOf(name: string, table: Readonly<Record<string, unknown>>, label: string): Setting<string> {
  return {
    name,
    parse: (raw) => (Object.hasOwn(table, raw) ? raw : undefined),
    expected: `one of ${label}: ${Object.keys(table).join(', ')}`,
  };
}

/** Validates `AI_MODEL` against one provider's supported models table. */
export function readSupportedModel(
  env: Env,
  providerId: string,
  models: Readonly<Record<string, SupportedModelEntry>>,
): { readonly entry: SupportedModelEntry } | { readonly error: string } {
  const setting = readSetting(env, keyOf(AI_MODEL, models, `the models ${providerId} serves`));
  if ('error' in setting) {
    return { error: setting.error };
  }
  const entry = models[setting.value];
  if (entry === undefined) {
    return { error: `${AI_MODEL} names no model of ${providerId}` };
  }
  return { entry };
}
