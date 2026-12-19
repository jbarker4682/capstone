// The settings reader every service and adapter shares (core plumbing, AGENTS.md 0.0): each setting names one
// environment variable, its default, how to parse it, and what a valid value looks like for the error message.

export type Env = Readonly<Record<string, string | undefined>>;

export interface Setting<T> {
  name: string;
  /** Used when the variable is unset; a setting without one is required. */
  default?: T;
  /** The value, or undefined when the raw text is invalid. */
  parse: (raw: string) => T | undefined;
  /** What a valid value looks like, for the error message. */
  expected: string;
  /** The raw value never appears in a message (a URL may carry a password by mistake). */
  hideValue?: boolean;
}

export type SettingResult<T> = { value: T } | { error: string };

export function readSetting<T>(env: Env, setting: Setting<T>): SettingResult<T> {
  const raw = env[setting.name];
  if (raw === undefined) {
    return setting.default === undefined
      ? { error: `${setting.name} is required (${setting.expected})` }
      : { value: setting.default };
  }
  const value = setting.parse(raw);
  if (value !== undefined) {return { value };}
  const shown = setting.hideValue === true ? '' : `, got "${raw}"`;
  return { error: `${setting.name} must be ${setting.expected}${shown}` };
}

/** A setting that may be left unset: its value is then undefined, and a set value is checked as `readSetting` does. */
export function readOptionalSetting<T>(env: Env, setting: Setting<T>): SettingResult<T | undefined> {
  return env[setting.name] === undefined ? { value: undefined } : readSetting(env, setting);
}
