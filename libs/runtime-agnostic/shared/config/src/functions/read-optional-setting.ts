import type { Env, Setting, SettingResult } from '../types.ts';
import { readSetting } from './read-setting.ts';

/** A setting that may be left unset: its value is then undefined, and a set value is checked as `readSetting` does. */
export function readOptionalSetting<T>(env: Env, setting: Setting<T>): SettingResult<T | undefined> {
  return env[setting.name] === undefined ? { value: undefined } : readSetting(env, setting);
}
