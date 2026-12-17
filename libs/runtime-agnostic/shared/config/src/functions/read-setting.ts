import type { Env, Setting, SettingResult } from '../types.ts';

/** The setting's value: its default when unset, the parsed value, or a message naming what is expected. */
export function readSetting<T>(env: Env, setting: Setting<T>): SettingResult<T> {
  const raw = env[setting.name];
  if (raw === undefined) {
    return setting.default === undefined
      ? { error: `${setting.name} is required (${setting.expected})` }
      : { value: setting.default };
  }
  const value = setting.parse(raw);
  if (value !== undefined) {
    return { value };
  }
  const shown = setting.hideValue === true ? '' : `, got "${raw}"`;
  return { error: `${setting.name} must be ${setting.expected}${shown}` };
}
