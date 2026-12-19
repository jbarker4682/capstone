import { bootstrapTenant, createGroupRoles, tenantDatabaseUrl, type BootstrapOptions } from '../bootstrap.ts';
import type { DatabaseConfig } from '../config.ts';
import type * as DatabaseModule from '../database.ts';
import { DatabaseQueryError } from '../errors.ts';
import { AUDIT_READER, DB_MIGRATOR_GROUP } from '../migrate.ts';
import { quoteIdent, quoteLiteral } from '../quote.ts';
import { DB_MIGRATOR_BASE, groupName, loginBases, loginName, orchestratorBase, roleBase } from '../role-names.ts';

// The database is the boundary: each pool bootstrapTenant opens records its URL and statements instead of connecting,
// and every lookup finds nothing, so a run creates everything
const recorded = vi.hoisted(() => {
  const urls: string[] = [];
  const statements: string[] = [];
  return { urls, statements };
});
vi.mock('../database.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof DatabaseModule>()),
  createDatabase(config: DatabaseConfig): DatabaseModule.Database {
    recorded.urls.push(config.url);
    const database: DatabaseModule.Database = {
      query: async () => [],
      async execute(statement) {
        recorded.statements.push(statement.text);
        return 0;
      },
      async transaction(work) {
        return work(database);
      },
      close: async () => undefined,
    };
    return database;
  },
}));

const ADMIN = { url: 'postgres://admin@127.0.0.1:1/postgres', connectTimeoutMs: 1000 };
const READER = roleBase('fin', 'reader');
const WRITER = roleBase('fin', 'writer');
const VALID: BootstrapOptions = {
  tenant: 'acme',
  groups: [groupName(READER)],
  logins: { [DB_MIGRATOR_BASE]: 'm-password', [READER]: 'r-password' },
};
// A base whose group fits in 63 bytes but whose login, with the tenant in front, does not
const LONG = Array.from({ length: 10 }, () => 'abcde').join('_');
// Any two domains do: bootstrapTenant creates whatever orchestrators it is given
const ORCHESTRATOR = orchestratorBase(['audit', 'fin']);
const WITH_ORCHESTRATOR = { ...VALID.logins, [ORCHESTRATOR]: 'o-password' };

beforeEach(() => {
  recorded.urls.length = 0;
  recorded.statements.length = 0;
});

describe('bootstrapTenant', () => {
  it.each<[string, BootstrapOptions]>([
    ['a tenant with capitals', { ...VALID, tenant: 'Acme' }],
    ['a tenant that is too short', { ...VALID, tenant: 'a' }],
    ['a tenant that is too long', { ...VALID, tenant: 'acmeco' }],
    ['the tenant pg', { ...VALID, tenant: 'pg' }],
    ['a tenant with an underscore', { ...VALID, tenant: 'ac_me' }],
    ['a tenant with a quote', { ...VALID, tenant: 'acme"; DROP DATABASE postgres; --' }],
    ['a group without its suffix', { ...VALID, groups: [READER] }],
    ['a group with a hyphen', { ...VALID, groups: ['fin-rdr_grp'], logins: { [DB_MIGRATOR_BASE]: 'm', 'fin-rdr': 'r' } }],
    ['the migrator group', { ...VALID, groups: [groupName(DB_MIGRATOR_BASE)], logins: { [DB_MIGRATOR_BASE]: 'm' } }],
    ['a missing migrator login', { ...VALID, logins: { [READER]: 'r' } }],
    ['a login for no group', { ...VALID, logins: { ...VALID.logins, [WRITER]: 'w' } }],
    ['an empty password', { ...VALID, logins: { [DB_MIGRATOR_BASE]: '', [READER]: 'r' } }],
    ['a password with a NUL character', { ...VALID, logins: { [DB_MIGRATOR_BASE]: 'a\0b', [READER]: 'r' } }],
    ['a password with a non-ASCII character', { ...VALID, logins: { [DB_MIGRATOR_BASE]: 'pässword', [READER]: 'r' } }],
    ['a login name over 63 bytes', { ...VALID, groups: [groupName(LONG)], logins: { [DB_MIGRATOR_BASE]: 'm', [LONG]: 'g' } }],
    ['an orchestrator with no members', { ...VALID, orchestrations: [{ base: ORCHESTRATOR, members: [] }], logins: WITH_ORCHESTRATOR }],
    [
      'an orchestrator member that is not one of the groups',
      { ...VALID, orchestrations: [{ base: ORCHESTRATOR, members: [groupName(WRITER)] }], logins: WITH_ORCHESTRATOR },
    ],
    [
      'an orchestrator base with a hyphen',
      { ...VALID, orchestrations: [{ base: 'audit-fin_orc', members: VALID.groups }], logins: { ...VALID.logins, 'audit-fin_orc': 'o' } },
    ],
    ['a missing orchestrator login', { ...VALID, orchestrations: [{ base: ORCHESTRATOR, members: VALID.groups }] }],
  ])('refuses %s before connecting', async (_label, options) => {
    await expect(bootstrapTenant(ADMIN, options)).rejects.toThrow(TypeError);
    expect(recorded.urls).toEqual([]);
  });

  it('never names a password when it refuses', async () => {
    const options = { ...VALID, logins: { [DB_MIGRATOR_BASE]: 'secret-one\0', [READER]: 'secret-two' } };
    await expect(bootstrapTenant(ADMIN, options)).rejects.not.toThrow(/secret-/);
  });

  it('sends each login a SCRAM-SHA-256 verifier, never its password (#146)', async () => {
    await bootstrapTenant(ADMIN, VALID);
    const passwords = Object.values(VALID.logins);
    const created = recorded.statements.filter((text) => text.startsWith('CREATE ROLE ') && text.includes(' LOGIN '));
    expect(created).toHaveLength(passwords.length);
    for (const text of created) {
      expect(text).toMatch(/ PASSWORD 'SCRAM-SHA-256\$4096:[^']+'$/);
      for (const password of passwords) {expect(text).not.toContain(password);}
    }
  });

  // migrate() grants the audit group its sys reads, so every tenant has it, with or without a login for it
  it.each<[string, readonly string[]]>([
    ['lack the audit group', [groupName(READER)]],
    ['already hold the audit group', [groupName(READER), AUDIT_READER]],
  ])('creates the migrator, audit and caller groups once each, in name order, when the groups %s', async (_label, groups) => {
    const logins = Object.fromEntries(loginBases(groups).map((base) => [base, `${base}-password`]));

    await bootstrapTenant(ADMIN, { tenant: VALID.tenant, groups, logins });

    const createdGroups = recorded.statements.filter((text) => text.endsWith(' NOLOGIN'));
    expect(createdGroups).toEqual(
      [DB_MIGRATOR_GROUP, AUDIT_READER, groupName(READER)].sort().map((group) => `CREATE ROLE ${quoteIdent(group)} NOLOGIN`),
    );
  });

  it('starts each service login as its group in the tenant database, and leaves the migrator as itself (ADR 0070)', async () => {
    const services = [READER, WRITER];
    const options: BootstrapOptions = {
      tenant: VALID.tenant,
      groups: services.map(groupName),
      logins: { [DB_MIGRATOR_BASE]: 'm-password', [READER]: 'r-password', [WRITER]: 'w-password' },
    };

    expect(await bootstrapTenant(ADMIN, options)).toEqual({ created: true });

    const defaults = recorded.statements.filter((text) => text.startsWith('ALTER ROLE '));
    expect(defaults).toEqual(
      services.map((base) =>
        expect.stringContaining(
          `${quoteIdent(loginName(options.tenant, base))} IN DATABASE ${quoteIdent(options.tenant)} SET role = ${quoteLiteral(groupName(base))}`,
        ),
      ),
    );
  });

  it('creates an orchestrator group with the others, grants it each member switch-only, then its login the same way, with no default role (ADR 0070)', async () => {
    const services = [WRITER, READER];
    const groups = services.map(groupName);
    const group = groupName(ORCHESTRATOR);
    const options: BootstrapOptions = {
      tenant: VALID.tenant,
      groups,
      orchestrations: [{ base: ORCHESTRATOR, members: groups }],
      logins: Object.fromEntries(loginBases([...groups, group]).map((base) => [base, `${base}-password`])),
    };
    const login = loginName(options.tenant, ORCHESTRATOR);

    expect(await bootstrapTenant(ADMIN, options)).toEqual({ created: true });

    const statements = recorded.statements;
    const created = statements.filter((text) => text.endsWith(' NOLOGIN'));
    expect(created).toEqual([DB_MIGRATOR_GROUP, AUDIT_READER, ...groups, group].sort().map((role) => `CREATE ROLE ${quoteIdent(role)} NOLOGIN`));
    // Each member in name order, then the login: every grant naming the orchestrator group
    const grants = statements.filter((text) => text.startsWith('GRANT ') && text.includes(quoteIdent(group)));
    expect(grants).toEqual([
      ...[...groups].sort().map((member) => `GRANT ${quoteIdent(member)} TO ${quoteIdent(group)} WITH INHERIT FALSE, SET TRUE`),
      `GRANT ${quoteIdent(group)} TO ${quoteIdent(login)} WITH INHERIT FALSE, SET TRUE`,
    ]);
    const lastGroup = statements.lastIndexOf(created.at(-1) ?? '');
    const createLogin = statements.findIndex((text) => text.startsWith(`CREATE ROLE ${quoteIdent(login)} LOGIN`));
    expect(statements.indexOf(grants[0] ?? '')).toBeGreaterThan(lastGroup);
    expect(statements.indexOf(grants.at(-1) ?? '')).toBe(createLogin + 1);
    expect(statements[createLogin]).not.toContain(' IN ROLE ');
    expect(statements.filter((text) => text.startsWith('ALTER ROLE ') && text.includes(quoteIdent(login)))).toEqual([]);
  });
});

/** A transaction whose `CREATE ROLE` for `failing` throws a DatabaseQueryError with `code`; it finds no role and records every statement. */
function failingTransaction(failing: string, code: string): { tx: DatabaseModule.Queryable; statements: string[] } {
  const statements: string[] = [];
  const tx: DatabaseModule.Queryable = {
    query: async () => [],
    async execute(statement) {
      statements.push(statement.text);
      if (statement.text === `CREATE ROLE ${quoteIdent(failing)} NOLOGIN`) {throw new DatabaseQueryError('failed', '', { code });}
      return 0;
    },
  };
  return { tx, statements };
}

describe('createGroupRoles', () => {
  // fin_rdr_grp sorts before fin_wrtr_grp; each case passes them the other way round
  const first = groupName(READER);
  const second = groupName(WRITER);

  // Another transaction, in any database, created the role while this one waited (23505) or before it (42710) (#231)
  it.each(['23505', '42710'])('counts a group another transaction created (%s) as existing, and still creates the next', async (code) => {
    const { tx, statements } = failingTransaction(first, code);

    expect(await createGroupRoles(tx, [second, first])).toBe(true);

    expect(statements.filter((text) => !text.startsWith('SELECT'))).toEqual([
      'SAVEPOINT create_group',
      `CREATE ROLE ${quoteIdent(first)} NOLOGIN`,
      'ROLLBACK TO SAVEPOINT create_group',
      'RELEASE SAVEPOINT create_group',
      'SAVEPOINT create_group',
      `CREATE ROLE ${quoteIdent(second)} NOLOGIN`,
      'RELEASE SAVEPOINT create_group',
    ]);
  });

  it('rethrows any other failure', async () => {
    const { tx } = failingTransaction(first, '42501');

    await expect(createGroupRoles(tx, [first])).rejects.toMatchObject({ code: '42501' });
  });
});

describe('tenantDatabaseUrl', () => {
  it('points the admin url at the tenant database and keeps its TLS query parameters', () => {
    const url = new URL(tenantDatabaseUrl('postgres://admin@db.example:5432/postgres?sslmode=verify-full&sslrootcert=/ca.pem', 'acme'));
    expect(url.pathname).toBe('/acme');
    expect(url.username).toBe('admin');
    expect(url.searchParams.get('sslmode')).toBe('verify-full');
    expect(url.searchParams.get('sslrootcert')).toBe('/ca.pem');
  });
});
