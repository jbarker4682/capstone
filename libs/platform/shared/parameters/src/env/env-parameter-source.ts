import type { Env, ParameterSource, ParameterSourceAdapter } from 'runtime-agnostic-shared-config';

/** Live settings from the process environment, as local runs and tests set them; an empty value is unset. */
export function createEnvParameterSource(env: Env): ParameterSource {
  return {
    get(name) {
      const value = env[name];
      return Promise.resolve(value === '' ? undefined : value);
    },
  };
}

/** The `env` option of the parameter-source registry; it has no settings of its own. */
export const envParameterSource: ParameterSourceAdapter = {
  create: (env) => ({ source: createEnvParameterSource(env) }),
};
