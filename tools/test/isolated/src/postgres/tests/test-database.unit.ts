import { databaseUrl, testDatabaseName } from '../test-database.ts';

describe('testDatabaseName', () => {
  it('is a lowercase identifier that needs no quoting', () => {
    expect(testDatabaseName()).toMatch(/^test_[0-9a-f]{12}$/);
  });

  it('differs between calls', () => {
    expect(testDatabaseName()).not.toBe(testDatabaseName());
  });
});

describe('databaseUrl', () => {
  it('replaces only the database in the admin URL', () => {
    expect(databaseUrl('postgres://test:test@localhost:32768/test', 'test_abc')).toBe(
      'postgres://test:test@localhost:32768/test_abc',
    );
  });
});
