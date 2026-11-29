import { randomInt, randomUUID } from 'node:crypto';
import type { Logger, LogFields } from 'platform-shared-logging';
import { ParameterError, type ParameterSource, type Setting } from 'runtime-agnostic-shared-config';
import { MODEL_CALLS_PER_DAY } from '../config.ts';
import { liveSetting } from '../live-setting.ts';

// A generated whole-number setting, so the reader is shown to work for any setting with a default
function numberSetting(): Setting<number> & { default: number } {
  return {
    name: `S_${randomUUID().replaceAll('-', '_')}`,
    default: randomInt(1, 1000),
    parse: (raw) => (/^\d+$/.test(raw) ? Number(raw) : undefined),
    expected: 'digits',
  };
}

/** A logger that keeps its warn lines for the test to read. */
function recording(): { logger: Logger; warnings: { message: string; fields: LogFields | undefined }[] } {
  const warnings: { message: string; fields: LogFields | undefined }[] = [];
  const ignore = () => undefined;
  const logger: Logger = { debug: ignore, info: ignore, error: ignore, warn: (message, fields) => warnings.push({ message, fields }), child: () => logger };
  return { logger, warnings };
}

const holding = (values: Readonly<Record<string, string>>): ParameterSource => ({ get: (key) => Promise.resolve(values[key]) });

describe('liveSetting', () => {
  it('gives the value the source holds now, on every call', async () => {
    const setting = numberSetting();
    const values: Record<string, string> = { [setting.name]: '7' };
    const { logger, warnings } = recording();
    const read = liveSetting(holding(values), setting, logger);
    const first = await read();
    values[setting.name] = '9';
    expect([first, await read(), warnings]).toEqual([7, 9, []]);
  });

  it('gives the default when the source holds nothing', async () => {
    const setting = numberSetting();
    const { logger, warnings } = recording();
    expect([await liveSetting(holding({}), setting, logger)(), warnings]).toEqual([setting.default, []]);
  });

  it('gives the default and one warn line naming the setting, not the value, for an invalid value', async () => {
    const setting = numberSetting();
    const raw = randomUUID();
    const { logger, warnings } = recording();
    expect(await liveSetting(holding({ [setting.name]: raw }), setting, logger)()).toBe(setting.default);
    expect(warnings).toEqual([{ message: 'setting unreadable', fields: { setting: setting.name, expected: setting.expected } }]);
    expect(JSON.stringify(warnings)).not.toContain(raw);
  });

  it('gives the default and one warn line with the failure for a failed read', async () => {
    const setting = numberSetting();
    const failing: ParameterSource = { get: () => Promise.reject(new ParameterError(setting.name, 'could not be read')) };
    const { logger, warnings } = recording();
    expect(await liveSetting(failing, setting, logger)()).toBe(setting.default);
    expect(warnings).toEqual([{ message: 'setting unreadable', fields: { setting: setting.name, errorName: 'ParameterError', errorCode: null, constraintName: null } }]);
  });
});

describe('MODEL_CALLS_PER_DAY, read live', () => {
  it('takes a positive whole number and falls back to its default for anything else', async () => {
    const { logger } = recording();
    const read = (raw: string) => liveSetting(holding({ [MODEL_CALLS_PER_DAY.name]: raw }), MODEL_CALLS_PER_DAY, logger)();
    const fallback = MODEL_CALLS_PER_DAY.default;
    await expect(Promise.all(['1', '250', '0', '-1', '2.5', 'many'].map(read))).resolves.toEqual([1, 250, fallback, fallback, fallback, fallback]);
  });
});
