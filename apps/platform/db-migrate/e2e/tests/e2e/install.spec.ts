import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'tools-test-e2e';

// US1 scenario 6 and FR-031: the build output, copied outside the repository so no source migration folder or
// node_modules is reachable, installs a tenant on its own. ADMIN_DATABASE_URL and SECRETS_DIR come from with-postgres.
const BUILD = fileURLToPath(new URL('../../../../../../dist/apps/platform/db-migrate/app', import.meta.url));
const TENANT = 'e2e';

let copy: string;

test.describe.configure({ mode: 'serial' });

test.beforeAll(() => {
  copy = mkdtempSync(join(tmpdir(), 'db-migrate-e2e-'));
  cpSync(BUILD, copy, { recursive: true });
});

test.afterAll(() => {
  rmSync(copy, { recursive: true, force: true });
});

function adminUrl(): string {
  const url = process.env['ADMIN_DATABASE_URL'];
  if (url === undefined) throw new Error('ADMIN_DATABASE_URL is not set; run the e2e target, which starts with-postgres');
  return url;
}

function job(args: string[], env: Record<string, string> = {}) {
  return spawnSync(process.execPath, [join(copy, 'main.js'), ...args], {
    cwd: copy,
    env: { ...process.env, TENANT, ...env },
    encoding: 'utf8',
  });
}

test('the output holds the job and every domain migration, and no installed packages', () => {
  expect(existsSync(join(copy, 'main.js'))).toBe(true);
  expect(existsSync(join(copy, 'node_modules'))).toBe(false);
  expect(existsSync(join(copy, 'migrations', 'iam'))).toBe(true);
  expect(existsSync(join(copy, 'migrations', 'fin'))).toBe(true);
});

test('installs a tenant from the output alone', () => {
  const secrets = job(['secrets-init', '--tenant', TENANT]);
  expect(secrets.status, secrets.stderr).toBe(0);
  const install = job(['install']);
  expect(install.status, install.stderr).toBe(0);
  const [created, ...applied] = install.stdout.trim().split('\n');
  expect(created).toBe('created');
  // Sorted: the folders list by name, the job applies them in dependency order, which its functional tests check
  expect(applied.sort()).toEqual(shippedMigrations().sort());
});

// What the output ships, every domain folder in it, so the expectation follows new domains and regenerated
// migrations (ADR 0046) instead of a list of names
function shippedMigrations(): string[] {
  const root = join(copy, 'migrations');
  return readdirSync(root).flatMap((domain) =>
    readdirSync(join(root, domain))
      .filter((file) => file.endsWith('.sql'))
      .map((file) => `${domain}/${file}`),
  );
}

test('a second migrate applies nothing', () => {
  const migrator = new URL(adminUrl());
  // The tenant's migrator login (ADR 0070), typed out: an e2e project cannot import platform-shared-postgres's loginName
  migrator.username = `${TENANT}_db_mgrtr_lgn`;
  migrator.pathname = `/${TENANT}`;
  const migrate = job(['migrate'], { MIGRATOR_DATABASE_URL: migrator.href });
  expect(migrate.status, migrate.stderr).toBe(0);
  expect(migrate.stdout.trim()).toBe('nothing to apply');
});
