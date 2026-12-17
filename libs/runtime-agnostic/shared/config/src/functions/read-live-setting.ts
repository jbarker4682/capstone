import type { ParameterSource, Setting, SettingResult } from '../types.ts';
import { readSetting } from './read-setting.ts';

/**
 * The setting as the source holds it now, with a start-up setting's rules: the default when unset, the parsed value,
 * or `readSetting`'s error. A failed read rejects with the source's `ParameterError`.
 */
export async function readLiveSetting<T>(source: ParameterSource, setting: Setting<T>): Promise<SettingResult<T>> {
  return readSetting({ [setting.name]: await source.get(setting.name) }, setting);
}
