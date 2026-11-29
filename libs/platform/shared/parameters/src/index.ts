import { readSetting, type Env, type ParameterSource, type ParameterSourceAdapter, type Setting } from 'runtime-agnostic-shared-config';
import { awsSsmParameterStoreSource } from './aws-ssm-parameter-store/aws-ssm-parameter-store-source.ts';
import { envParameterSource } from './env/env-parameter-source.ts';

// The composition module of the parameter sources (AGENTS.md 0.0, ADR 0094): the one place that names them
export const parameterSources = {
  env: envParameterSource,
  'aws-ssm-parameter-store': awsSsmParameterStoreSource,
} satisfies Record<string, ParameterSourceAdapter>;

export type ParameterSourceKey = keyof typeof parameterSources;

function isParameterSourceKey(raw: string): raw is ParameterSourceKey {
  return Object.hasOwn(parameterSources, raw);
}

export const PARAMETER_SOURCE: Setting<ParameterSourceKey> = {
  name: 'PARAMETER_SOURCE',
  default: 'env',
  parse: (raw) => (isParameterSourceKey(raw) ? raw : undefined),
  expected: `one of ${Object.keys(parameterSources).join(', ')}`,
};

/** The parameter source `PARAMETER_SOURCE` picks, or every settings error at once. */
export function readParameterSource(env: Env): { source: ParameterSource } | { errors: string[] } {
  const key = readSetting(env, PARAMETER_SOURCE);
  return 'error' in key ? { errors: [key.error] } : parameterSources[key.value].create(env);
}
