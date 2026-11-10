import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DOMAINS, migratorUrl, newTraceId, readAppVersion, TENANT_LOGINS } from '../commands.ts';

describe('migratorUrl', () => {
  it('keeps the host and port and names the tenant database and its migrator login, with no password', () => {
    expect(migratorUrl('postgres://postgres@db.example:5433/postgres?sslmode=require', 'acme')).toBe(
      'postgres://acme_migrator@db.example:5433/acme?sslmode=require',
    );
  });
});

describe('newTraceId', () => {
  it('is a W3C trace id, new on every call', () => {
    const id = newTraceId();
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    expect(newTraceId()).not.toBe(id);
  });
});

describe('DOMAINS and TENANT_LOGINS', () => {
  it('orders domains by dependsOn with iam first', () => {
    expect(DOMAINS).toEqual(['iam', 'fin']);
  });

  it('is the migrator and every iam and fin group', () => {
    expect([...TENANT_LOGINS].sort()).toEqual(['audit_reader', 'fin_reader', 'fin_writer', 'migrator']);
  });
});

describe('readAppVersion', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'db-migrate-version-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('reads the version of the package.json beside main.js', async () => {
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'platform-db-migrate-app', version: '2026.11.3+abc1234' }));
    await expect(readAppVersion(dir)).resolves.toBe('2026.11.3+abc1234');
  });

  it('refuses a package.json without a version', async () => {
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'platform-db-migrate-app' }));
    await expect(readAppVersion(dir)).rejects.toThrow('has no version');
  });
});
