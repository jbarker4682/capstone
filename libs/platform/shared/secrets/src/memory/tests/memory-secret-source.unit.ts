import { randomUUID } from 'node:crypto';
import { SecretError } from 'runtime-agnostic-shared-secret-contracts';
import { createMemorySecretSource } from '../memory-secret-source.ts';

describe('createMemorySecretSource', () => {
  it('returns each held value by its name', async () => {
    const values = Object.fromEntries(Array.from({ length: 3 }, () => [`S_${randomUUID()}`, randomUUID()]));
    const source = createMemorySecretSource(values);
    const read = await Promise.all(Object.keys(values).map(async (key) => [key, await source.get(key)]));
    expect(Object.fromEntries(read)).toEqual(values);
  });

  it('refuses a name it does not hold, including inherited object keys', async () => {
    const source = createMemorySecretSource({});
    await expect(source.get('toString')).rejects.toEqual(new SecretError('toString', 'is not held'));
  });
});
