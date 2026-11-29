import { randomUUID } from 'node:crypto';
import { ParameterError, readLiveSetting, type ParameterSource } from '../parameter-source.ts';
import { readSetting, type Setting } from '../read-setting.ts';

// Generated names and values: a live setting works for any setting and any source that fit the interfaces
const name = (): string => `S_${randomUUID().replaceAll('-', '_')}`;
const word = (): string => randomUUID();

// A setting that accepts only `valid`, so a test knows a value it parses and one it refuses
function textSetting(fallback: string, valid = word()): Setting<string> {
  return { name: name(), default: fallback, parse: (raw) => (raw === valid ? raw : undefined), expected: `exactly ${valid}` };
}

const holding = (values: Readonly<Record<string, string>>): ParameterSource => ({ get: (key) => Promise.resolve(values[key]) });

describe('readLiveSetting', () => {
  it('gives the default when the source holds nothing for the setting', async () => {
    const fallback = word();
    await expect(readLiveSetting(holding({}), textSetting(fallback))).resolves.toEqual({ value: fallback });
  });

  it('gives the value the source holds, parsed as readSetting does', async () => {
    const raw = word();
    const setting = textSetting(word(), raw);
    await expect(readLiveSetting(holding({ [setting.name]: raw }), setting)).resolves.toEqual({ value: raw });
  });

  it("gives readSetting's error for an invalid value", async () => {
    const setting = textSetting(word());
    const raw = word();
    await expect(readLiveSetting(holding({ [setting.name]: raw }), setting)).resolves.toEqual(readSetting({ [setting.name]: raw }, setting));
  });

  it("passes the source's refusal through", async () => {
    const setting = textSetting(word());
    const refusal = new ParameterError(setting.name, 'could not be read');
    const failing: ParameterSource = { get: () => Promise.reject(refusal) };
    await expect(readLiveSetting(failing, setting)).rejects.toBe(refusal);
  });
});

describe('ParameterError', () => {
  it('names the parameter and keeps the name for the caller', () => {
    const parameter = name();
    const reason = word();
    const error = new ParameterError(parameter, reason);
    expect([error.name, error.message, error.parameterName]).toEqual(['ParameterError', `parameter ${parameter} ${reason}`, parameter]);
  });
});
