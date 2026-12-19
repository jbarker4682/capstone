import { randomBytes } from 'node:crypto';
import { bootstrapTenant, createDatabase, DB_MIGRATOR_BASE, migrate, tenantRoleNames } from 'platform-shared-postgres';
import { createTestTenant } from 'tools-test-isolated/postgres';
import { iamDomain, REQUIRED_EXTENSIONS, SYSTEM_DB_MIGRATE_USER_ID } from '../../src/index.ts';

// Run by schema add-sql (tools-schema, issue #140), which sets the folder: iam's migrations with the candidate as the
// last one. A tool cannot bootstrap or migrate itself, so it asks the library's own test to; skipped otherwise.
const folder = process.env['SCHEMA_CANDIDATE_MIGRATIONS'] ?? '';

describe.runIf(folder !== '')('a schema add-sql candidate', () => {
  it('applies after every earlier migration of iam', async () => {
    // iam's tables grant only the audit group, so the tenant has it (ADR 0073)
    const tenant = await createTestTenant({ groups: iamDomain.groups, bootstrap: bootstrapTenant, names: tenantRoleNames });
    const login = tenant.logins[DB_MIGRATOR_BASE];
    if (login === undefined) {throw new Error('the test tenant lacks a migrator login');}
    const migrator = createDatabase(login);
    try {
      const identity = { userId: SYSTEM_DB_MIGRATE_USER_ID, appId: 'platform-db-migrate-app', appVersion: '0.1.0', traceId: randomBytes(16).toString('hex') };
      await migrate(migrator, { folder, domain: 'iam', identity, extensions: REQUIRED_EXTENSIONS });
    } finally {
      await migrator.close();
      await tenant.drop();
    }
  });
});
