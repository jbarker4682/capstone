import { bootstrapTenant, isTenantName, tenantDatabaseUrl, type BootstrapOptions } from '../bootstrap.ts';

// Nothing listens on port 1: a refusal here comes before any connection
const ADMIN = { url: 'postgres://admin@127.0.0.1:1/postgres', connectTimeoutMs: 1000 };
const VALID: BootstrapOptions = {
  tenant: 'acme',
  groups: ['fin_reader'],
  logins: { migrator: 'm-password', fin_reader: 'r-password' },
};

describe('bootstrapTenant', () => {
  it.each<[string, BootstrapOptions]>([
    ['a tenant with capitals', { ...VALID, tenant: 'Acme' }],
    ['a tenant that is too short', { ...VALID, tenant: 'a' }],
    ['a tenant starting with pg_', { ...VALID, tenant: 'pg_acme' }],
    ['a tenant with a quote', { ...VALID, tenant: 'acme"; DROP DATABASE postgres; --' }],
    ['a bad group name', { ...VALID, groups: ['fin-reader'], logins: { migrator: 'm', 'fin-reader': 'r' } }],
    ['a group named migrator', { ...VALID, groups: ['migrator'], logins: { migrator: 'm' } }],
    ['a missing migrator login', { ...VALID, logins: { fin_reader: 'r' } }],
    ['a login for no group', { ...VALID, logins: { ...VALID.logins, fin_writer: 'w' } }],
    ['an empty password', { ...VALID, logins: { migrator: '', fin_reader: 'r' } }],
    ['a password with a NUL character', { ...VALID, logins: { migrator: 'a\0b', fin_reader: 'r' } }],
    ['a login name over 63 characters', { ...VALID, groups: ['g'.repeat(60)], logins: { migrator: 'm', ['g'.repeat(60)]: 'g' } }],
  ])('refuses %s before connecting', async (_label, options) => {
    await expect(bootstrapTenant(ADMIN, options)).rejects.toThrow(TypeError);
  });

  it('never names a password when it refuses', async () => {
    const options = { ...VALID, logins: { migrator: 'secret-one\0', fin_reader: 'secret-two' } };
    await expect(bootstrapTenant(ADMIN, options)).rejects.not.toThrow(/secret-/);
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

// The same rule bootstrapTenant applies, for callers that check a tenant before writing files (the migration job)
describe('isTenantName', () => {
  it.each([['acme'], ['local'], ['t_0a1b2c3d4e']])('accepts %j', (name) => {
    expect(isTenantName(name)).toBe(true);
  });

  it.each([['Acme'], ['a'], ['pg_acme'], ['../acme'], ['acme/x'], ['a'.repeat(32)]])('refuses %j', (name) => {
    expect(isTenantName(name)).toBe(false);
  });
});
