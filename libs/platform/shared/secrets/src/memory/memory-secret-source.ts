import { SecretError, type SecretSource } from 'runtime-agnostic-shared-secret-contracts';

/** Secrets held in memory, for tests that generate their own values; never a registry option. */
export function createMemorySecretSource(values: Readonly<Record<string, string>>): SecretSource {
  return {
    get(name) {
      const value = Object.hasOwn(values, name) ? values[name] : undefined;
      return value === undefined ? Promise.reject(new SecretError(name, 'is not held')) : Promise.resolve(value);
    },
  };
}
