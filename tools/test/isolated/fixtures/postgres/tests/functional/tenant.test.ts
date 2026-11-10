import { existsSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { Client } from 'pg';
import { createTestTenant, type TenantBootstrap, type TenantLogin } from '../../../../src/postgres/index.ts';

const GROUPS = ['fixture_reader', 'fixture_writer'];

// pg lets a URL's empty password override a separate password option, so the password goes into a copy of the URL
async function run(url: string, text: string, password?: string): Promise<unknown[]> {
  const withPassword = new URL(url);
  if (password !== undefined) withPassword.password = encodeURIComponent(password);
  const client = new Client({ connectionString: withPassword.href });
  await client.connect();
  try {
    return (await client.query<Record<string, unknown>>(text)).rows;
  } finally {
    await client.end();
  }
}

// The smallest bootstrap the helper can call: the real one lives in platform-shared-postgres, which a tool cannot
// import. Names come from the helper and the list above; base64url passwords need no escaping.
const bootstrap: TenantBootstrap = async (admin, { tenant, groups, logins }) => {
  for (const group of groups) {
    await run(
      admin.url,
      `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${group}') THEN CREATE ROLE ${group} NOLOGIN; END IF; END $$`,
    );
  }
  await run(admin.url, `CREATE DATABASE ${tenant}`);
  for (const [suffix, password] of Object.entries(logins)) {
    const member = groups.includes(suffix) ? ` IN ROLE ${suffix}` : '';
    await run(admin.url, `CREATE ROLE ${tenant}_${suffix} LOGIN PASSWORD '${password}'${member}`);
  }
};

function connectAs(login: TenantLogin, text: string): Promise<unknown[]> {
  return run(login.url, text, readFileSync(login.passwordFile, 'utf8'));
}

test('each login connects with its password file and a URL that holds no password; drop removes the tenant', async () => {
  const tenant = await createTestTenant({ groups: GROUPS, bootstrap });
  expect(Object.keys(tenant.logins).sort()).toEqual(['fixture_reader', 'fixture_writer', 'migrator']);
  for (const [suffix, login] of Object.entries(tenant.logins)) {
    expect(new URL(login.url).password).toBe('');
    expect(await connectAs(login, 'SELECT session_user AS login, current_database() AS db')).toEqual([
      { login: `${tenant.name}_${suffix}`, db: tenant.name },
    ]);
  }

  const reader = tenant.logins.fixture_reader;
  if (!reader) throw new Error('the reader login is missing');
  const readerPassword = readFileSync(reader.passwordFile, 'utf8');
  await tenant.drop();
  await expect(run(reader.url, 'SELECT 1', readerPassword)).rejects.toThrow();
  expect(existsSync(dirname(reader.passwordFile))).toBe(false);
});
