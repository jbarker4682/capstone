import { randomBytes, randomUUID } from 'node:crypto';
import { PassThrough } from 'node:stream';
import { createLogger } from 'platform-shared-logging';
import { bootstrapTenant, createDatabase, migrate, sql, withSettings, type Database } from 'platform-shared-postgres';
import { createTestTenant, type TestTenant } from 'tools-test-isolated/postgres';
import { z } from 'zod';
import { iamDomain, LOCAL_USER_ID, REQUIRED_EXTENSIONS, RequestContextError, SYSTEM_DB_MIGRATE_USER_ID, withDataContext, type RequestContext } from '../../src/index.ts';

const traceId = () => randomBytes(16).toString('hex');

const MIGRATION = { userId: SYSTEM_DB_MIGRATE_USER_ID, appId: 'platform-db-migrate-app', appVersion: '0.1.0' };
const CONTEXT: Omit<RequestContext, 'traceId'> = { userId: LOCAL_USER_ID, appId: 'platform-chat-app', appVersion: '0.1.0' };
// A user and an app the test adds and then soft-deletes, so neither may name a request context
const GONE_USER = randomUUID();
const GONE_APP = 'platform-gone-app';

let tenant: TestTenant;
let migrator: Database;
let writer: Database;

const settings = z
  .object({ user_id: z.string(), app_id: z.string(), app_version: z.string(), trace_id: z.string(), span_id: z.string() })
  .strict();
const readSettings = sql`SELECT
  current_setting('ctx.user_id', true) AS user_id,
  current_setting('ctx.app_id', true) AS app_id,
  current_setting('ctx.app_version', true) AS app_version,
  current_setting('ctx.trace_id', true) AS trace_id,
  coalesce(current_setting('ctx.span_id', true), '') AS span_id`;

beforeAll(async () => {
  // iam's grants name the fin and audit groups, so the tenant has them
  tenant = await createTestTenant({ groups: iamDomain.groups, bootstrap: bootstrapTenant });
  const { migrator: migratorLogin, fin_writer: writerLogin } = tenant.logins;
  if (migratorLogin === undefined || writerLogin === undefined) throw new Error('the test tenant lacks a login');
  migrator = createDatabase(migratorLogin);
  writer = createDatabase(writerLogin);
  await migrate(migrator, { folder: iamDomain.migrations, domain: 'iam', identity: { ...MIGRATION, traceId: traceId() }, extensions: REQUIRED_EXTENSIONS });
  const asMigration = {
    'ctx.user_id': MIGRATION.userId,
    'ctx.app_id': MIGRATION.appId,
    'ctx.app_version': MIGRATION.appVersion,
    'ctx.trace_id': traceId(),
  };
  await withSettings(migrator, asMigration, async (tx) => {
    await tx.execute(sql`INSERT INTO iam.users (id, kind) VALUES (${GONE_USER}::uuid, 'person')`);
    await tx.execute(sql`INSERT INTO iam.apps (id, description) VALUES (${GONE_APP}, 'Retired')`);
    await tx.execute(sql`UPDATE iam.users SET deleted_at = now() WHERE id = ${GONE_USER}::uuid`);
    await tx.execute(sql`UPDATE iam.apps SET deleted_at = now() WHERE id = ${GONE_APP}`);
  });
});

afterAll(async () => {
  await writer.close();
  await migrator.close();
  await tenant.drop();
});

test('a unit of work sees its whole context, and the next use of the connection does not', async () => {
  const trace = traceId();
  const span = randomBytes(8).toString('hex');
  const seen = await withDataContext(writer, { ...CONTEXT, traceId: trace, spanId: span }, (tx) =>
    tx.query(readSettings, (row) => settings.parse(row)),
  );
  expect(seen).toEqual([{ user_id: LOCAL_USER_ID, app_id: CONTEXT.appId, app_version: CONTEXT.appVersion, trace_id: trace, span_id: span }]);
  const [after] = await writer.query(readSettings, (row) => settings.parse(row));
  expect(after?.trace_id).not.toBe(trace);
});

test('a context without a span id leaves ctx.span_id unset', async () => {
  const [seen] = await withDataContext(writer, { ...CONTEXT, traceId: traceId() }, (tx) => tx.query(readSettings, (row) => settings.parse(row)));
  expect(seen?.span_id).toBe('');
});

test.each<[string, Partial<RequestContext>, string]>([
  ['an unknown user', { userId: randomUUID() }, 'userId'],
  ['a soft-deleted user', { userId: GONE_USER }, 'userId'],
  ['an unknown app', { appId: 'platform-unknown-app' }, 'appId'],
  ['a soft-deleted app', { appId: GONE_APP }, 'appId'],
])('%s is refused and the work never runs', async (_case, change, field) => {
  const work = vi.fn(async () => undefined);
  const refused = withDataContext(writer, { ...CONTEXT, traceId: traceId(), ...change }, work);
  await expect(refused).rejects.toBeInstanceOf(RequestContextError);
  await expect(refused).rejects.toMatchObject({ field });
  expect(work).not.toHaveBeenCalled();
});

test('a line logged inside the unit of work carries the trace id', async () => {
  const stream = new PassThrough();
  const chunks: string[] = [];
  stream.on('data', (chunk: Buffer) => chunks.push(chunk.toString('utf8')));
  const logger = createLogger({ name: 'context-test', level: 'info', stream });
  const trace = traceId();
  await withDataContext(writer, { ...CONTEXT, traceId: trace }, async () => {
    logger.info('inside');
  });
  const line: unknown = JSON.parse(chunks.join('').trim());
  expect(line).toMatchObject({ message: 'inside', requestId: trace });
});
