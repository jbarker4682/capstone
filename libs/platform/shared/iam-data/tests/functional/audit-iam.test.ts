import { randomBytes, randomUUID } from 'node:crypto';
import {
  AUDIT_READER,
  baseOfGroup,
  bootstrapTenant,
  createDatabase,
  DB_MIGRATOR_BASE,
  loginName,
  migrate,
  sql,
  tenantRoleNames,
  withSettings,
  type Database,
  type Queryable,
} from 'platform-shared-postgres';
import { auditEvent, type AuditEvent } from 'runtime-agnostic-shared-data-contracts';
import { createTestTenant, type TestTenant } from 'tools-test-isolated/postgres';
import {
  auditIam,
  iamDomain,
  LOCAL_USER_ID,
  REQUIRED_EXTENSIONS,
  SYSTEM_AUDIT_USER_ID,
  SYSTEM_DB_MIGRATE_USER_ID,
  withDataContext,
} from '../../src/index.ts';

const traceId = () => randomBytes(16).toString('hex');

const MIGRATION = { userId: SYSTEM_DB_MIGRATE_USER_ID, appId: 'platform-db-migrate-app', appVersion: '0.1.0' };
const migrationTrace = traceId();
const LOCAL_APP = 'platform-local-app';

let tenant: TestTenant;
let migrator: Database;
let auditor: Database;

beforeAll(async () => {
  // iam's tables grant only the audit group, so the tenant has it (ADR 0073)
  tenant = await createTestTenant({ groups: iamDomain.groups, bootstrap: bootstrapTenant, names: tenantRoleNames });
  const migratorLogin = tenant.logins[DB_MIGRATOR_BASE];
  const auditorLogin = tenant.logins[baseOfGroup(AUDIT_READER)];
  if (migratorLogin === undefined || auditorLogin === undefined) throw new Error('the test tenant lacks a login');
  migrator = createDatabase(migratorLogin);
  auditor = createDatabase(auditorLogin);
  await migrate(migrator, { folder: iamDomain.migrations, domain: 'iam', identity: { ...MIGRATION, traceId: migrationTrace }, extensions: REQUIRED_EXTENSIONS });
  // A row the local developer creates, so its creator differs from the creator of every profile (the migration job)
  const asLocal = { 'ctx.user_id': LOCAL_USER_ID, 'ctx.app_id': 'platform-chat-app', 'ctx.app_version': '0.1.0', 'ctx.trace_id': traceId() };
  await withSettings(migrator, asLocal, (tx) => tx.execute(sql`INSERT INTO iam.apps (id, description) VALUES (${LOCAL_APP}, 'Added by a person')`));
});

afterAll(async () => {
  await auditor.close();
  await migrator.close();
  await tenant.drop();
});

/** iam's part of a trail, read as the audit export reads it: audit_rdr_grp, in the audit app's context. */
function audit(query: unknown): Promise<AuditEvent[]> {
  const context = { userId: SYSTEM_AUDIT_USER_ID, appId: 'platform-audit-app', appVersion: '0.1.0', traceId: traceId() };
  return withDataContext(auditor, context, (tx: Queryable) => auditIam(tx, query));
}

test("by the migration job's user: the seed rows' events, with the run's trace and the job's identity", async () => {
  const events = await audit({ userId: SYSTEM_DB_MIGRATE_USER_ID });
  expect(new Set(events.map((event) => event.table))).toEqual(new Set(['apps', 'roles', 'titles', 'user_profiles', 'users']));
  // Every seed row is created; the profiles the first seed inserted are also updated, once, by the persona migration
  const backfilled = [SYSTEM_DB_MIGRATE_USER_ID, SYSTEM_AUDIT_USER_ID, LOCAL_USER_ID].map((id) => `user_profiles ${id}`);
  const updated = events.filter((event) => event.action === 'updated').map((event) => `${event.table} ${event.recordId}`);
  expect(updated.sort()).toEqual(backfilled.sort());
  for (const event of events) {
    expect(auditEvent.parse(event)).toEqual(event);
    expect(['created', 'updated']).toContain(event.action);
    expect(event).toMatchObject({
      schema: 'iam',
      traceId: migrationTrace,
      spanId: null,
      // The migrator's sessions stay its login, which owns what its migrations create (ADR 0070)
      identity: { userId: SYSTEM_DB_MIGRATE_USER_ID, userName: 'Migration job', appId: MIGRATION.appId, dbRole: loginName(tenant.name, DB_MIGRATOR_BASE) },
    });
  }
  const times = events.map((event) => Date.parse(event.at));
  expect([...times].sort((a, b) => a - b)).toEqual(times);
});

test("by a record id: that record's events, its values as stored text", async () => {
  const events = await audit({ recordId: LOCAL_USER_ID });
  expect(events.map((event) => event.recordId)).toEqual(events.map(() => LOCAL_USER_ID));
  const user = events.find((event) => event.table === 'users');
  expect(user).toMatchObject({ action: 'created', values: { id: LOCAL_USER_ID, deleted_at: null } });
});

test("each event names the change row's user, not the creator of that user's profile", async () => {
  const [event, ...more] = await audit({ recordId: LOCAL_APP });
  expect(more).toEqual([]);
  expect(event).toMatchObject({ table: 'apps', action: 'created', identity: { userId: LOCAL_USER_ID, userName: 'Local developer' } });
});

test('by the migration trace: the same events as by its user', async () => {
  expect(await audit({ traceId: migrationTrace })).toEqual(await audit({ userId: SYSTEM_DB_MIGRATE_USER_ID }));
});

test('a user with no records has no events', async () => {
  expect(await audit({ userId: randomUUID() })).toEqual([]);
});
