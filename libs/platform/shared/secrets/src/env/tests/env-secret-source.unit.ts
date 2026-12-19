import { randomUUID } from 'node:crypto';
import { SecretError } from 'runtime-agnostic-shared-secret-contracts';
import { createEnvSecretSource, envSecretSource } from '../env-secret-source.ts';

const name = (): string => `S_${randomUUID().replaceAll('-', '_')}`;

describe('createEnvSecretSource', () => {
  it('reads a secret from the environment by its name', async () => {
    const key = name();
    const value = randomUUID();
    await expect(createEnvSecretSource({ [key]: value }).get(key)).resolves.toBe(value);
  });

  it('refuses a secret that is unset or empty, naming it and no value', async () => {
    const unset = name();
    const empty = name();
    const source = createEnvSecretSource({ [empty]: '' });
    await expect(source.get(unset)).rejects.toEqual(new SecretError(unset, 'is not set in the environment'));
    await expect(source.get(empty)).rejects.toEqual(new SecretError(empty, 'is not set in the environment'));
  });
});

describe('envSecretSource', () => {
  it('makes a source over the given environment, with no settings of its own', async () => {
    const key = name();
    const value = randomUUID();
    const created = envSecretSource.create({ [key]: value });
    if (!('source' in created)) {throw new Error('expected a source');}
    await expect(created.source.get(key)).resolves.toBe(value);
  });
});
