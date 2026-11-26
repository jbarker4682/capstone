import { readSetting, type Env, type Setting } from 'runtime-agnostic-shared-config';
import type { SecretSource, SecretSourceAdapter } from 'runtime-agnostic-shared-secret-contracts';
import { awsSecretsManagerSecretSource } from './aws-secrets-manager/aws-secrets-manager-source.ts';
import { envSecretSource } from './env/env-secret-source.ts';

export { createMemorySecretSource } from './memory/memory-secret-source.ts';

// The composition module of the secret sources (AGENTS.md 0.0, ADR 0089): the one place that names them
export const secretSources = {
  env: envSecretSource,
  'aws-secrets-manager': awsSecretsManagerSecretSource,
} satisfies Record<string, SecretSourceAdapter>;

export type SecretSourceKey = keyof typeof secretSources;

function isSecretSourceKey(raw: string): raw is SecretSourceKey {
  return Object.hasOwn(secretSources, raw);
}

export const SECRET_SOURCE: Setting<SecretSourceKey> = {
  name: 'SECRET_SOURCE',
  default: 'env',
  parse: (raw) => (isSecretSourceKey(raw) ? raw : undefined),
  expected: `one of ${Object.keys(secretSources).join(', ')}`,
};

/** The secret source `SECRET_SOURCE` picks, or every settings error at once. */
export function readSecretSource(env: Env): { source: SecretSource } | { errors: string[] } {
  const key = readSetting(env, SECRET_SOURCE);
  return 'error' in key ? { errors: [key.error] } : secretSources[key.value].create(env);
}
