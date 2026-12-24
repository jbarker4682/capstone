import { randomUUID } from 'node:crypto';
import { readSecretSource, SECRET_SOURCE, secretSources } from '../index.ts';

describe('readSecretSource', () => {
  it('uses the env source when SECRET_SOURCE is unset', async () => {
    const key = `S_${randomUUID().replaceAll('-', '_')}`;
    const value = randomUUID();
    const read = readSecretSource({ [key]: value });
    if (!('source' in read)) {throw new Error('expected a source');}
    await expect(read.source.get(key)).resolves.toBe(value);
  });

  it('refuses a key the registry does not hold, listing the ones it does', () => {
    const raw = randomUUID();
    expect(readSecretSource({ [SECRET_SOURCE.name]: raw })).toEqual({
      errors: [`${SECRET_SOURCE.name} must be one of ${Object.keys(secretSources).join(', ')}, got "${raw}"`],
    });
  });

  it('hands the environment to the chosen option: its own errors, or its source', () => {
    for (const [key, option] of Object.entries(secretSources)) {
      const env = { [SECRET_SOURCE.name]: key };
      const expected = option.create(env);
      const read = readSecretSource(env);
      if ('errors' in expected) {expect(read).toEqual(expected);}
      else {expect(read).toHaveProperty('source');}
    }
  });
});
