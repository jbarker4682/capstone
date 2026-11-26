import { randomUUID } from 'node:crypto';
import { readOptionalSetting, readSetting, type Setting } from '../read-setting.ts';

// Generated names and values: the reader works for any setting that fits the interface
const name = (): string => `S_${randomUUID().replaceAll('-', '_')}`;
const word = (): string => randomUUID();

function textSetting(overrides: Partial<Setting<string>> = {}): Setting<string> {
  const valid = word();
  return { name: name(), parse: (raw) => (raw === valid ? raw : undefined), expected: `exactly ${valid}`, ...overrides };
}

describe('readSetting', () => {
  it('returns the default when the variable is unset', () => {
    const fallback = word();
    const setting = textSetting({ default: fallback });
    expect(readSetting({}, setting)).toEqual({ value: fallback });
  });

  it('refuses an unset setting that has no default, saying what is expected', () => {
    const setting = textSetting();
    expect(readSetting({}, setting)).toEqual({ error: `${setting.name} is required (${setting.expected})` });
  });

  it('returns the parsed value of a set variable', () => {
    const value = word();
    const setting: Setting<string> = { name: name(), parse: (raw) => raw, expected: 'any text' };
    expect(readSetting({ [setting.name]: value }, setting)).toEqual({ value });
  });

  it('refuses an invalid value and shows it', () => {
    const setting = textSetting();
    const raw = word();
    expect(readSetting({ [setting.name]: raw }, setting)).toEqual({ error: `${setting.name} must be ${setting.expected}, got "${raw}"` });
  });

  it('never shows the value of a setting that hides it', () => {
    const setting = textSetting({ hideValue: true });
    const raw = word();
    const result = readSetting({ [setting.name]: raw }, setting);
    expect(result).toEqual({ error: `${setting.name} must be ${setting.expected}` });
  });
});

describe('readOptionalSetting', () => {
  it('returns undefined for an unset variable, even without a default', () => {
    expect(readOptionalSetting({}, textSetting())).toEqual({ value: undefined });
  });

  it('checks a set variable as readSetting does', () => {
    const setting = textSetting();
    const raw = word();
    expect(readOptionalSetting({ [setting.name]: raw }, setting)).toEqual(readSetting({ [setting.name]: raw }, setting));
  });
});
