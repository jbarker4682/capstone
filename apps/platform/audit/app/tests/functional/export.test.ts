import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { addExpense, finDomain, softDeleteExpense, updateExpense } from 'platform-shared-fin-data';
import { groupsOf, iamDomain, LOCAL_USER_ID, orderDomains, REQUIRED_EXTENSIONS, SYSTEM_AUDIT_USER_ID, SYSTEM_DB_MIGRATE_USER_ID, withDataContext } from 'platform-shared-iam-data';
import { bootstrapTenant, createDatabase, migrate, sql, withSettings, type Database, type Queryable } from 'platform-shared-postgres';
import { createTestTenant, type TenantLogin, type TestTenant } from 'tools-test-isolated/postgres';
import { runExport } from '../../src/job.ts';

// US4 scenarios 1-4 (T057): the export as an auditor runs it, against an installed tenant, through the audit login.

const traceId = () => randomBytes(16).toString('hex');
const MIGRATION = { userId: SYSTEM_DB_MIGRATE_USER_ID, appId: 'platform-db-migrate-app', appVersion: '0.1.0' };
const APP = { appId: 'platform-chat-app', appVersion: '0.1.0' };
const DESCRIPTION = 'Lunch with Jane Smith';
const options = { timeZone: 'America/New_York', now: new Date('2026-11-04T15:00:00Z') };
const lunch = { spentOn: '2026-11-03', description: DESCRIPTION, categoryId: 'Food', amount: '12.50' };
const traces = { added: traceId(), updated: traceId(), deleted: traceId(), other: traceId() };

let tenant: TestTenant;
let migrator: Database;
let writer: Database;
let auditorLogin: TenantLogin;
let folder: string;
let otherUser: string;
let aId: string;
let bId: string;

function login(suffix: string): TenantLogin {
  const found = tenant.logins[suffix];
  if (found === undefined) throw new Error(`the test tenant has no ${suffix} login`);
  return found;
}

const idOf = (ref: string) => Buffer.from(ref, 'base64url').toString('utf8');

function as<T>(userId: string, trace: string, work: (tx: Queryable) => Promise<T>): Promise<T> {
  return withDataContext(writer, { userId, ...APP, traceId: trace }, work);
}

beforeAll(async () => {
  const domains = orderDomains([iamDomain, finDomain]);
  tenant = await createTestTenant({ groups: groupsOf(domains), bootstrap: bootstrapTenant });
  migrator = createDatabase(login('migrator'));
  writer = createDatabase(login('fin_writer'));
  auditorLogin = login('audit_reader');
  for (const domain of domains) {
    await migrate(migrator, { folder: domain.migrations, domain: domain.name, identity: { ...MIGRATION, traceId: traceId() }, extensions: REQUIRED_EXTENSIONS });
  }
  otherUser = '00000000-0000-4000-8000-0000000000b2';
  const asMigration = { 'ctx.user_id': MIGRATION.userId, 'ctx.app_id': MIGRATION.appId, 'ctx.app_version': MIGRATION.appVersion, 'ctx.trace_id': traceId() };
  await withSettings(migrator, asMigration, async (tx) => {
    await tx.execute(sql`INSERT INTO iam.users (id, kind) VALUES (${otherUser}::uuid, 'person')`);
    await tx.execute(sql`INSERT INTO iam.user_profiles (user_id, display_name) VALUES (${otherUser}::uuid, 'Second user')`);
  });
  const { ref } = await as(LOCAL_USER_ID, traces.added, (tx) => addExpense(tx, lunch, options));
  aId = idOf(ref);
  await as(LOCAL_USER_ID, traces.updated, (tx) => updateExpense(tx, ref, { amount: '20.00' }, options));
  await as(LOCAL_USER_ID, traces.deleted, (tx) => softDeleteExpense(tx, ref));
  bId = idOf((await as(otherUser, traces.other, (tx) => addExpense(tx, lunch, options))).ref);
  // What sits beside main.js in the build output: the version
  folder = await mkdtemp(join(tmpdir(), 'audit-export-'));
  await writeFile(join(folder, 'package.json'), JSON.stringify({ version: '0.1.0' }));
});

afterAll(async () => {
  await writer.close();
  await migrator.close();
  await tenant.drop();
  await rm(folder, { recursive: true, force: true });
});

interface Exported {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

function captured(): { stream: Writable; text: () => string } {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk: unknown, _encoding, done) {
      chunks.push(String(chunk));
      done();
    },
  });
  return { stream, text: () => chunks.join('') };
}

async function run(argv: string[]): Promise<Exported> {
  const out = captured();
  const err = captured();
  const env = { AUDIT_DATABASE_URL: auditorLogin.url, AUDIT_DATABASE_PASSWORD_FILE: auditorLogin.passwordFile };
  const code = await runExport(argv, env, { folder, stdout: out.stream, stderr: err.stream });
  return { code, stdout: out.text(), stderr: err.text() };
}

interface Event {
  readonly table: string;
  readonly recordId: string;
  readonly action: string;
  readonly traceId: string;
  readonly identity: unknown;
}

interface Document {
  readonly query: unknown;
  readonly events: Event[];
  readonly stdout: string;
  readonly stderr: string;
}

// The app has no schema library, so the document is checked by hand, as db-migrate's tests do
function field(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined;
}

function text(value: unknown, key: string): string {
  const found = field(value, key);
  if (typeof found !== 'string') throw new TypeError(`expected text in ${key}`);
  return found;
}

function eventOf(raw: unknown): Event {
  return {
    table: text(raw, 'table'),
    recordId: text(raw, 'recordId'),
    action: text(raw, 'action'),
    traceId: text(raw, 'traceId'),
    identity: field(raw, 'identity'),
  };
}

/** The command's one JSON document; fails unless the run succeeded and wrote exactly one. */
async function exported(argv: string[]): Promise<Document> {
  const { code, stdout, stderr } = await run(argv);
  expect(code).toBe(0);
  expect(stdout.endsWith('\n') && !stdout.slice(0, -1).includes('\n')).toBe(true);
  const document: unknown = JSON.parse(stdout);
  const events = field(document, 'events');
  if (!Array.isArray(events)) throw new TypeError('the export wrote no events array');
  return { query: field(document, 'query'), events: events.map(eventOf), stdout, stderr };
}

const summary = (document: Document) => document.events.map((event) => [event.table, event.recordId, event.action, event.traceId]);

test('1: by expense, its created, updated, and soft_deleted events in time order, with traces and identity', async () => {
  const document = await exported(['export', '--expense', aId]);
  expect(document.query).toEqual({ expense: aId });
  expect(summary(document)).toEqual([
    ['expenses', aId, 'created', traces.added],
    ['expenses', aId, 'updated', traces.updated],
    ['expenses', aId, 'soft_deleted', traces.deleted],
  ]);
  for (const event of document.events) {
    expect(event.identity).toMatchObject({ userId: LOCAL_USER_ID, userName: 'Local developer', ...APP, dbRole: `${tenant.name}_fin_writer` });
  }
  // The description is in the export for the auditor, never in the log
  expect(document.stdout).toContain(DESCRIPTION);
  expect(document.stderr).not.toContain(DESCRIPTION);
});

describe('2: by user', () => {
  it("a person's fin events, the soft-deleted expense included", async () => {
    expect(summary(await exported(['export', '--user', LOCAL_USER_ID]))).toEqual(summary(await exported(['export', '--expense', aId])));
  });

  it("the migration job's seed rows in iam and fin", async () => {
    const document = await exported(['export', '--user', SYSTEM_DB_MIGRATE_USER_ID]);
    expect(new Set(document.events.map((event) => event.table))).toEqual(new Set(['apps', 'user_profiles', 'users', 'categories']));
    expect(new Set(document.events.map((event) => event.action))).toEqual(new Set(['created']));
  });
});

test('3: by trace, the events that trace wrote', async () => {
  expect(summary(await exported(['export', '--trace', traces.updated]))).toEqual([['expenses', aId, 'updated', traces.updated]]);
});

describe('4: the audit login reads every user and changes nothing', () => {
  it("reads another user's expense", async () => {
    expect(summary(await exported(['export', '--user', otherUser]))).toEqual([['expenses', bId, 'created', traces.other]]);
  });

  it('is refused a write', async () => {
    const auditor = createDatabase(auditorLogin);
    try {
      const context = { userId: SYSTEM_AUDIT_USER_ID, appId: 'platform-audit-app', appVersion: '0.1.0', traceId: traceId() };
      const insert = sql`INSERT INTO fin.expenses (spent_on, description, category_id, amount) VALUES ('2026-11-03', 'x', 'food', '1.00')`;
      await expect(withDataContext(auditor, context, (tx) => tx.execute(insert))).rejects.toMatchObject({ code: '42501' });
    } finally {
      await auditor.close();
    }
  });
});

test('bad arguments exit 1 with the usage line and connect to nothing', async () => {
  const { code, stdout, stderr } = await run(['export', '--user', 'Jane Smith']);
  expect(code).toBe(1);
  expect(stdout).toBe('');
  expect(stderr).toContain('usage: node main.js export');
  expect(stderr).not.toContain('Jane Smith');
});
