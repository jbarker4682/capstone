import { randomUUID } from 'node:crypto';
import { createEnvParameterSource, envParameterSource } from '../env-parameter-source.ts';

const name = (): string => `S_${randomUUID().replaceAll('-', '_')}`;

describe('createEnvParameterSource', () => {
  it('reads a setting from the environment', async () => {
    const key = name();
    const value = randomUUID();
    await expect(createEnvParameterSource({ [key]: value }).get(key)).resolves.toBe(value);
  });

  it('gives unset for a missing or empty variable', async () => {
    const key = name();
    const source = createEnvParameterSource({ [key]: '' });
    await expect(Promise.all([source.get(key), source.get(name())])).resolves.toEqual([undefined, undefined]);
  });
});

describe('envParameterSource', () => {
  it('makes a source from any environment', () => {
    expect(envParameterSource.create({})).toHaveProperty('source');
  });
});
