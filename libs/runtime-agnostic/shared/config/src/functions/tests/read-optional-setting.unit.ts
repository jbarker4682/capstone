import { randomUUID } from 'node:crypto';
import { readOptionalSetting, readSetting, type Setting } from '../../index.ts';

// Generated names and values: the reader works for any setting that fits the interface
const name = (): string => `S_${randomUUID().replaceAll('-', '_')}`;
const word = (): string => randomUUID();

function textSetting(): Setting<string> {
  const valid = word();
  return {
    name: name(),
    parse: (raw) => (raw === valid ? raw : undefined),
    expected: `exactly ${valid}`,
  };
}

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
