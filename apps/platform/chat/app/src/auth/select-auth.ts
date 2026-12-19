import { readSetting, type Env } from 'runtime-agnostic-shared-config';
import type { AuthOption, AuthSettings } from './auth-strategy.ts';

/** The setting that picks the sign-in option; its allowed values are the registry's keys. */
export const AUTH_MODE = 'AUTH_MODE';

/**
 * Picks the sign-in option `AUTH_MODE` names from the registry the composition module hands in, and reads that
 * option's own settings. `AUTH_MODE` is required, with no default, so a deployment always says how it signs people in.
 * Every error is returned, never thrown, so the process can report them with its other settings' errors (FR-012a).
 */
export function selectAuth(env: Env, options: Readonly<Record<string, AuthOption>>): AuthSettings {
  const mode = readSetting(env, {
    name: AUTH_MODE,
    parse: (raw) => (Object.hasOwn(options, raw) ? raw : undefined),
    expected: `one of the sign-in options: ${Object.keys(options).join(', ')}`,
  });
  if ('error' in mode) {return { ok: false, errors: [mode.error] };}
  const option = options[mode.value];
  if (option === undefined) {return { ok: false, errors: [`${AUTH_MODE} names no sign-in option`] };}
  return option.read(env);
}
