import { readSetting, type Env, type Setting, type SettingResult } from './read-setting.ts';

// The one interface live settings are read through (ADR 0094), beside the secret source (ADR 0089): the process
// environment locally and in tests, Parameter Store on AWS. Consumers name a setting; they never know the store.

/** Reads settings by name at run time, so a new value takes effect without a restart or a deploy. */
export interface ParameterSource {
  /** The setting's raw text, or `undefined` when it is unset; refuses with `ParameterError` when it cannot be read. */
  get(name: string): Promise<string | undefined>;
}

/** One option of a parameter-source registry: it checks its own settings, then makes the source. */
export interface ParameterSourceAdapter {
  /** The source, or every one of its settings errors at once. */
  create(env: Env): { source: ParameterSource } | { errors: string[] };
}

/** A parameter that could not be read. The message names the parameter, never its value. */
export class ParameterError extends Error {
  /** The name the caller asked for. */
  readonly parameterName: string;

  constructor(parameterName: string, reason: string, options?: ErrorOptions) {
    super(`parameter ${parameterName} ${reason}`, options);
    this.name = 'ParameterError';
    this.parameterName = parameterName;
  }
}

/**
 * The setting as the source holds it now, with a start-up setting's rules: the default when unset, the parsed value,
 * or `readSetting`'s error. A failed read rejects with the source's `ParameterError`.
 */
export async function readLiveSetting<T>(source: ParameterSource, setting: Setting<T>): Promise<SettingResult<T>> {
  return readSetting({ [setting.name]: await source.get(setting.name) }, setting);
}
