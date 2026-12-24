import { failureFields } from 'platform-shared-iam-data';
import type { Logger } from 'platform-shared-logging';
import { readLiveSetting, type ParameterSource, type Setting } from 'runtime-agnostic-shared-config';

/**
 * A setting read on each call through the parameter source (ADR 0094). An invalid value or a failed read gives the
 * setting's default and one `setting unreadable` warn line with the setting's name, never the raw value, so a bad
 * parameter never takes the service down and never lifts a limit.
 */
export function liveSetting<T>(source: ParameterSource, setting: Setting<T> & { default: T }, logger: Logger): () => Promise<T> {
  return async () => {
    try {
      const read = await readLiveSetting(source, setting);
      if ('value' in read) {return read.value;}
      logger.warn('setting unreadable', { setting: setting.name, expected: setting.expected });
    } catch (error) {
      logger.warn('setting unreadable', { setting: setting.name, ...failureFields(error) });
    }
    return setting.default;
  };
}
