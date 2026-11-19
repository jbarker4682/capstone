import { loginUrl, testTenantName } from '../test-tenant.ts';

describe('testTenantName', () => {
  it('is t and four base-36 characters: a tenant name (ADR 0070) that needs no quoting', () => {
    expect(testTenantName()).toMatch(/^t[0-9a-z]{4}$/);
  });
});

describe('loginUrl', () => {
  it('sets the login and the tenant database and leaves the password out', () => {
    expect(loginUrl('postgres://test:s3cret@localhost:32768/test', 'tabc1', 'tabc1_fin_rdr_lgn')).toBe(
      'postgres://tabc1_fin_rdr_lgn@localhost:32768/tabc1',
    );
  });
});
