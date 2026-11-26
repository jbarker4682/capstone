import type { Env } from 'runtime-agnostic-shared-config';
import { SecretError, type SecretSource, type SecretSourceAdapter } from 'runtime-agnostic-shared-secret-contracts';

/** Secrets from the process environment, as `bws run` sets them locally and tests set them for the services they start. */
export function createEnvSecretSource(env: Env): SecretSource {
  return {
    get(name) {
      const value = env[name];
      return value === undefined || value === ''
        ? Promise.reject(new SecretError(name, 'is not set in the environment'))
        : Promise.resolve(value);
    },
  };
}

/** The `env` option of the secret-source registry; it has no settings of its own. */
export const envSecretSource: SecretSourceAdapter = {
  create: (env) => ({ source: createEnvSecretSource(env) }),
};
