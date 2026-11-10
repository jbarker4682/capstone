import { finTestTenant } from './fin-test-tenant.ts';

// Run by schema add-sql (tools-schema, issue #140), which sets the folder: fin's migrations with the candidate as the
// last one. A tool cannot bootstrap or migrate itself, so it asks the library's own test to; skipped otherwise.
const folder = process.env['SCHEMA_CANDIDATE_MIGRATIONS'] ?? '';

describe.runIf(folder !== '')('a schema add-sql candidate', () => {
  it('applies after every earlier migration of iam and fin', async () => {
    const tenant = await finTestTenant(folder);
    await tenant.close();
  });
});
