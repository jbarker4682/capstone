import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FIN_WRITER } from 'platform-shared-fin-data';
import { baseOfGroup, DB_MIGRATOR_BASE, loginName } from 'platform-shared-postgres';
import {
  beforeGoLive,
  DOMAINS,
  droppedMessage,
  GO_LIVE_DATE,
  GO_LIVE_REFUSAL,
  loginUrl,
  migratorUrl,
  readAppVersion,
  REGISTERED_DOMAINS,
  runDrop,
  TENANT_LOGINS,
  TENANT_ORCHESTRATIONS,
} from '../commands.ts';

describe('migratorUrl', () => {
  it('keeps the host and port and names the tenant database and its migrator login, with no password', () => {
    expect(migratorUrl('postgres://postgres@db.example:5433/postgres?sslmode=require', 'acme')).toBe(
      `postgres://${loginName('acme', DB_MIGRATOR_BASE)}@db.example:5433/acme?sslmode=require`,
    );
  });
});

describe('loginUrl', () => {
  it('names the tenant database and one of its logins, with no password, keeping the TLS query parameters', () => {
    const writer = baseOfGroup(FIN_WRITER);
    expect(loginUrl('postgres://admin:x@db.example:5432/postgres?sslmode=verify-full&sslrootcert=/var/runtime/ca-cert.pem', 'demo', writer)).toBe(
      `postgres://${loginName('demo', writer)}@db.example:5432/demo?sslmode=verify-full&sslrootcert=/var/runtime/ca-cert.pem`,
    );
  });
});

describe('DOMAINS and TENANT_LOGINS', () => {
  it('orders domains by dependsOn with iam first', () => {
    expect(DOMAINS[0]).toBe('iam');
    for (const domain of REGISTERED_DOMAINS) {
      for (const dependency of domain.dependsOn) expect(DOMAINS.indexOf(dependency)).toBeLessThan(DOMAINS.indexOf(domain.name));
    }
  });

  it("is the migrator's base, the base of every group any registered domain grants, and each orchestrator's, each once", () => {
    expect(new Set(TENANT_LOGINS).size).toBe(TENANT_LOGINS.length);
    expect(new Set(TENANT_LOGINS)).toEqual(
      new Set([
        DB_MIGRATOR_BASE,
        ...REGISTERED_DOMAINS.flatMap((domain) => domain.groups).map(baseOfGroup),
        ...TENANT_ORCHESTRATIONS.map(({ base }) => base),
      ]),
    );
  });
});

describe('go-live', () => {
  const DAY_MS = 86_400_000;
  const goLive = new Date(`${GO_LIVE_DATE}T00:00:00Z`);

  it('is before go-live up to the last millisecond of the day before, and not from go-live on', () => {
    expect(beforeGoLive(new Date(goLive.getTime() - DAY_MS))).toBe(true);
    expect(beforeGoLive(new Date(goLive.getTime() - 1))).toBe(true);
    expect(beforeGoLive(goLive)).toBe(false);
    expect(beforeGoLive(new Date(goLive.getTime() + DAY_MS))).toBe(false);
  });

  it('refuses the drop from go-live, before it reads a password or reaches a database', async () => {
    const unread = () => Promise.reject(new Error('a password was read'));
    const input = { adminUrl: 'postgres://postgres@db.example:5432/postgres', tenant: 'demo', secrets: { admin: unread, login: unread } };
    await expect(runDrop({ ...input, now: goLive })).rejects.toThrow(GO_LIVE_REFUSAL);
  });
});

describe('droppedMessage', () => {
  it('names the database and every login dropped, or that there was no database', () => {
    const logins = [loginName('demo', DB_MIGRATOR_BASE), loginName('demo', baseOfGroup(FIN_WRITER))];
    expect(droppedMessage('demo', { database: true, logins })).toBe(`dropped database demo and 2 logins: ${logins.join(', ')}`);
    expect(droppedMessage('demo', { database: true, logins: [] })).toBe('dropped database demo and 0 logins');
    expect(droppedMessage('demo', { database: false, logins: [] })).toBe('no database demo to drop');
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
