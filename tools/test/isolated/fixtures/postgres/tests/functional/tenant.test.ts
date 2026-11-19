import { existsSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { Client } from 'pg';
import { createTestTenant, type TenantBootstrap, type TenantLogin, type TenantRoleNames } from '../../../../src/postgres/index.ts';

const GROUP_SUFFIX = '_grp';
const READER = 'fxt_rdr';
const GROUPS = [READER, 'fxt_wrtr'].map((base) => `${base}${GROUP_SUFFIX}`);

// The pattern of platform-shared-postgres's tenantRoleNames (ADR 0070): the migrator's base, then one per
// `<base>_grp` group, and logins named `<tenant>_<base>_lgn`. A copy, because a tool project cannot import it.
const names: TenantRoleNames = {
  loginBases: (groups) => ['db_mgrtr', ...groups.map((group) => group.slice(0, -GROUP_SUFFIX.length))],
  loginName: (tenant, base) => `${tenant}_${base}_lgn`,
};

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
// import. Names come from the helper, the list above and `names`; base64url passwords need no escaping.
const bootstrap: TenantBootstrap = async (admin, { tenant, groups, logins }) => {
  for (const group of groups) {
    await run(
      admin.url,
      `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${group}') THEN CREATE ROLE ${group} NOLOGIN; END IF; END $$`,
    );
  }
  await run(admin.url, `CREATE DATABASE ${tenant}`);
  for (const [base, password] of Object.entries(logins)) {
    const group = `${base}${GROUP_SUFFIX}`;
    const member = groups.includes(group) ? ` IN ROLE ${group}` : '';
    await run(admin.url, `CREATE ROLE ${names.loginName(tenant, base)} LOGIN PASSWORD '${password}'${member}`);
  }
};

function connectAs(login: TenantLogin, text: string): Promise<unknown[]> {
  return run(login.url, text, readFileSync(login.passwordFile, 'utf8'));
}

test('each login connects with its password file and a URL that holds no password; drop removes the tenant', async () => {
  const tenant = await createTestTenant({ groups: GROUPS, bootstrap, names });
  expect(Object.keys(tenant.logins).sort()).toEqual([...names.loginBases(GROUPS)].sort());
  for (const [base, login] of Object.entries(tenant.logins)) {
    expect(new URL(login.url).password).toBe('');
    expect(await connectAs(login, 'SELECT session_user AS login, current_database() AS db')).toEqual([
      { login: names.loginName(tenant.name, base), db: tenant.name },
    ]);
  }

  const reader = tenant.logins[READER];
  if (!reader) throw new Error('the reader login is missing');
  const readerPassword = readFileSync(reader.passwordFile, 'utf8');
  await tenant.drop();
  await expect(run(reader.url, 'SELECT 1', readerPassword)).rejects.toThrow();
  expect(existsSync(dirname(reader.passwordFile))).toBe(false);
});
