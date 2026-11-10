import { loginUrl, testTenantName } from '../test-tenant.ts';

describe('testTenantName', () => {
  it('is a lowercase identifier that needs no quoting', () => {
    expect(testTenantName()).toMatch(/^t_[0-9a-f]{10}$/);
  });

  it('differs between calls', () => {
    expect(testTenantName()).not.toBe(testTenantName());
  });
});

describe('loginUrl', () => {
  it('sets the login and the tenant database and leaves the password out', () => {
    expect(loginUrl('postgres://test:s3cret@localhost:32768/test', 't_abc', 't_abc_fin_reader')).toBe(
      'postgres://t_abc_fin_reader@localhost:32768/t_abc',
    );
  });
});
