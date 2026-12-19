import { randomBytes, randomUUID } from 'node:crypto';
import {
  groupsOf,
  iamDomain,
  orderDomains,
  REQUIRED_EXTENSIONS,
  SYSTEM_DB_MIGRATE_USER_ID,
  titles,
  withDataContext,
} from 'platform-shared-iam-data';
import { lookupRows } from 'platform-shared-iam-data/schema';
import {
  AUDIT_READER,
  baseOfGroup,
  bootstrapTenant,
  createDatabase,
  DB_MIGRATOR_BASE,
  migrate,
  sql,
  tenantRoleNames,
  withSettings,
  type Database,
  type Queryable,
} from 'platform-shared-postgres';
import { createTestTenant, type TestTenant } from 'tools-test-isolated/postgres';
import { FIN_READER, FIN_WRITER, finDomain, ROLE_KEYS } from '../../src/index.ts';

export const traceId = (): string => randomBytes(16).toString('hex');

const MIGRATION = { userId: SYSTEM_DB_MIGRATE_USER_ID, appId: 'platform-db-migrate-app', appVersion: '0.1.0' };

/** A migrated test tenant with a database per login and a second person beside the seeded local developer. */
export interface FinTestTenant {
  readonly tenant: TestTenant;
  readonly migrator: Database;
  readonly writer: Database;
  readonly reader: Database;
  readonly auditor: Database;
  /** The second user's id; their display name is `Second user`. */
  readonly otherUser: string;
  /** Closes every database, then drops the tenant. */
  close(): Promise<void>;
}

/**
 * Each login of the tenant's groups, created once per test file in `beforeAll`. `finMigrations` replaces fin's own
 * folder, for the candidate a schema add-sql run applies (migration-candidate.test.ts).
 */
export async function finTestTenant(finMigrations = finDomain.migrations): Promise<FinTestTenant> {
  const domains = orderDomains([iamDomain, { ...finDomain, migrations: finMigrations }]);
  const tenant = await createTestTenant({ groups: groupsOf(domains), bootstrap: bootstrapTenant, names: tenantRoleNames });
  const migratorLogin = tenant.logins[DB_MIGRATOR_BASE];
  const writerLogin = tenant.logins[baseOfGroup(FIN_WRITER)];
  const readerLogin = tenant.logins[baseOfGroup(FIN_READER)];
  const auditorLogin = tenant.logins[baseOfGroup(AUDIT_READER)];
  if (migratorLogin === undefined || writerLogin === undefined || readerLogin === undefined || auditorLogin === undefined) {
    throw new Error('the test tenant lacks a login');
  }
  const migrator = createDatabase(migratorLogin);
  const writer = createDatabase(writerLogin);
  const reader = createDatabase(readerLogin);
  const auditor = createDatabase(auditorLogin);
  for (const domain of domains) {
    await migrate(migrator, { folder: domain.migrations, domain: domain.name, identity: { ...MIGRATION, traceId: traceId() }, extensions: REQUIRED_EXTENSIONS });
  }
  const otherUser = randomUUID();
  // A role with access in fin and any declared title: the profile's role_id and title_id must name a row
  const [role] = ROLE_KEYS;
  const [title] = lookupRows(titles);
  if (role === undefined || title === undefined) {throw new Error('fin gives no role access, or iam declares no title');}
  const context = { 'ctx.user_id': MIGRATION.userId, 'ctx.app_id': MIGRATION.appId, 'ctx.app_version': MIGRATION.appVersion, 'ctx.trace_id': traceId() };
  await withSettings(migrator, context, async (tx) => {
    await tx.execute(sql`INSERT INTO iam.users (id, kind) VALUES (${otherUser}::uuid, 'person')`);
    await tx.execute(
      sql`INSERT INTO iam.user_profiles (user_id, display_name, login, role_id, title_id)
        VALUES (${otherUser}::uuid, 'Second user', 'second.user', ${role}, ${title.key})`,
    );
  });
  return {
    tenant,
    migrator,
    writer,
    reader,
    auditor,
    otherUser,
    async close() {
      for (const db of [auditor, reader, writer, migrator]) {await db.close();}
      await tenant.drop();
    },
  };
}

/** Runs `work` on `db` in a request context for `userId`, as the chat service would. */
export function as<T>(db: Database, userId: string, work: (tx: Queryable) => Promise<T>): Promise<T> {
  return withDataContext(db, { userId, appId: 'platform-chat-app', appVersion: '0.1.0', traceId: traceId() }, work);
}
