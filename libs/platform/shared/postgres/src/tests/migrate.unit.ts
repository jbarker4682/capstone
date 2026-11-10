import { createDatabase } from '../database.ts';
import { migrate, type MigrateOptions } from '../migrate.ts';

const VALID: MigrateOptions = {
  folder: '/no/such/folder',
  domain: 'fin',
  identity: {
    userId: '00000000-0000-4000-8000-000000000001',
    appId: 'platform-db-migrate-app',
    appVersion: '0.1.0',
    traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
  },
  extensions: [],
};

describe('migrate', () => {
  // Nothing listens on port 1, and the folder does not exist: a refusal here comes before either is touched
  const db = createDatabase({ url: 'postgres://app@127.0.0.1:1/app', connectTimeoutMs: 1000 });

  afterAll(async () => {
    await db.close();
  });

  it.each([
    ['domain', { ...VALID, domain: 'finance' }],
    ['domain', { ...VALID, domain: 'Fin' }],
    ['identity.userId', { ...VALID, identity: { ...VALID.identity, userId: 'system:db-migrate' } }],
    ['identity.appId', { ...VALID, identity: { ...VALID.identity, appId: 'Platform App' } }],
    ['identity.appVersion', { ...VALID, identity: { ...VALID.identity, appVersion: 'v1' } }],
    ['identity.traceId', { ...VALID, identity: { ...VALID.identity, traceId: '4bf92f35-77b3-4da6-a3ce-929d0e0e4736' } }],
    ['identity.traceId', { ...VALID, identity: { ...VALID.identity, traceId: '0'.repeat(32) } }],
    ['extension', { ...VALID, extensions: ['pg_trgm; DROP SCHEMA sys'] }],
  ])('refuses a bad %s before reading files or connecting', async (field, options) => {
    const result = migrate(db, options);
    await expect(result).rejects.toThrow(TypeError);
    await expect(result).rejects.toThrow(field);
  });
});
