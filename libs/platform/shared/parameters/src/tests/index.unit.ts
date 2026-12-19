import { randomUUID } from 'node:crypto';
import { PARAMETER_SOURCE, parameterSources, readParameterSource } from '../index.ts';

describe('readParameterSource', () => {
  it('uses the env source when PARAMETER_SOURCE is unset', async () => {
    const key = `S_${randomUUID().replaceAll('-', '_')}`;
    const value = randomUUID();
    const read = readParameterSource({ [key]: value });
    if (!('source' in read)) {throw new Error('expected a source');}
    await expect(read.source.get(key)).resolves.toBe(value);
  });

  it('refuses a key the registry does not hold, listing the ones it does', () => {
    const raw = randomUUID();
    expect(readParameterSource({ [PARAMETER_SOURCE.name]: raw })).toEqual({
      errors: [`${PARAMETER_SOURCE.name} must be one of ${Object.keys(parameterSources).join(', ')}, got "${raw}"`],
    });
  });

  it('hands the environment to the chosen option: its own errors, or its source', () => {
    for (const [key, option] of Object.entries(parameterSources)) {
      const env = { [PARAMETER_SOURCE.name]: key };
      const expected = option.create(env);
      const read = readParameterSource(env);
      if ('errors' in expected) {expect(read).toEqual(expected);}
      else {expect(read).toHaveProperty('source');}
    }
  });
});
