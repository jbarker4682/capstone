import { randomBytes } from 'node:crypto';
import type { DatabaseConfig } from '../config.ts';
import { lazyDatabase } from '../lazy-database.ts';

// No server is reached: a pool connects only when a query runs, so these tests check when the config is read and
// which pool is handed out. A generated URL, so nothing depends on a particular host or name
const configOf = (): DatabaseConfig => ({
  url: `postgres://app@db-${randomBytes(4).toString('hex')}.invalid:5432/app`,
  password: randomBytes(12).toString('base64url'),
});

describe('lazyDatabase', () => {
  it('reads the config only on the first get, and hands every caller the same pool', async () => {
    let reads = 0;
    const lazy = lazyDatabase(() => {
      reads += 1;
      return Promise.resolve(configOf());
    });
    expect(reads).toBe(0);
    const [first, second] = await Promise.all([lazy.get(), lazy.get()]);
    expect(first).toBe(second);
    expect(await lazy.get()).toBe(first);
    expect(reads).toBe(1);
    await lazy.close();
  });

  it('does not keep a failed read, so the next get tries again', async () => {
    let reads = 0;
    const lazy = lazyDatabase(() => {
      reads += 1;
      return reads === 1 ? Promise.reject(new Error('secret not reachable yet')) : Promise.resolve(configOf());
    });
    await expect(lazy.get()).rejects.toThrow('secret not reachable yet');
    await expect(lazy.get()).resolves.toBeDefined();
    expect(reads).toBe(2);
    await lazy.close();
  });

  it('does not keep a refused config', async () => {
    let reads = 0;
    const lazy = lazyDatabase(() => {
      reads += 1;
      return Promise.resolve(reads === 1 ? { ...configOf(), password: '' } : configOf());
    });
    await expect(lazy.get()).rejects.toThrow('password');
    await expect(lazy.get()).resolves.toBeDefined();
    await lazy.close();
  });

  it('closes nothing when no pool was made, and makes a new pool after a close', async () => {
    const lazy = lazyDatabase(() => Promise.resolve(configOf()));
    await expect(lazy.close()).resolves.toBeUndefined();
    const first = await lazy.get();
    await lazy.close();
    expect(await lazy.get()).not.toBe(first);
    await lazy.close();
  });
});
