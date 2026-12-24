import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { CHAT_WRITER, chatDomain, recordTurn, turnEvents } from 'platform-shared-chat-data';
import { addExpense, FIN_WRITER, finDomain, ROLE_KEYS, softDeleteExpense, updateExpense } from 'platform-shared-fin-data';
import {
  groupsOf,
  iamDomain,
  insertRow,
  LOCAL_USER_ID,
  orderDomains,
  REQUIRED_EXTENSIONS,
  SYSTEM_AUDIT_USER_ID,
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
import { createTestTenant, type TenantLogin, type TestTenant } from 'tools-test-isolated/postgres';
import { runExport } from '../../src/job.ts';

// US4 scenarios 1-4 (T057): the export as an auditor runs it, against an installed tenant, through the audit login.

const traceId = () => randomBytes(16).toString('hex');
const MIGRATION = { userId: SYSTEM_DB_MIGRATE_USER_ID, appId: 'platform-db-migrate-app', appVersion: '0.1.0' };
const APP = { appId: 'platform-chat-app', appVersion: '0.1.0' };
const DESCRIPTION = 'Lunch with Jane Smith';
const options = { timeZone: 'America/New_York', now: new Date('2026-11-04T15:00:00Z') };
const lunch = { spentOn: '2026-11-03', description: DESCRIPTION, categoryId: 'Food', amount: '12.50' };
const traces = { added: traceId(), updated: traceId(), deleted: traceId(), other: traceId(), turn: traceId() };

let tenant: TestTenant;
let migrator: Database;
let writer: Database;
let chatApp: Database;
let conversationId: string;
let auditorLogin: TenantLogin;
let folder: string;
let otherUser: string;
let aId: string;
let bId: string;

function login(base: string): TenantLogin {
  const found = tenant.logins[base];
  if (found === undefined) {throw new Error(`the test tenant has no ${base} login`);}
  return found;
}

const idOf = (ref: string) => Buffer.from(ref, 'base64url').toString('utf8');

function as<T>(userId: string, trace: string, work: (tx: Queryable) => Promise<T>, db: Database = writer): Promise<T> {
  return withDataContext(db, { userId, ...APP, traceId: trace }, work);
}

/** One answered turn that starts a conversation, with one step, tool call, and result, all with `trace`. */
function chatTurn(trace: string) {
  const ids = { conversation: randomUUID(), turn: randomUUID(), step: randomUUID() };
  const span = { traceId: trace, spanId: randomBytes(8).toString('hex') };
  return {
    conversation: { id: ids.conversation, title: 'Spending', titleSource: 'agent' },
    turn: { id: ids.turn, conversationId: ids.conversation, prompt: DESCRIPTION, status: 'answered', reason: null, sectionTitle: null, presentationPlan: null, messages: [], traceId: trace },
    agentSteps: [
      { id: ids.step, turnId: ids.turn, stepNumber: 1, provider: 'fake', model: 'm', messagesSent: [], rawReply: null, toolCallsRequested: null, validationOutcome: null, validationErrors: null, durationMs: 1, ...span },
    ],
    toolCalls: [
      { id: randomUUID(), agentStepId: ids.step, turnId: ids.turn, toolName: 'query_dataset', arguments: {}, outcome: 'ok', resultId: 'r1', errorCode: null, durationMs: 1, ...span },
    ],
    turnResults: [{ id: randomUUID(), turnId: ids.turn, resultId: 'r1', toolResult: {}, fingerprint: 'c'.repeat(64), asOf: '2026-11-04T15:00:00Z', ...span }],
  };
}

beforeAll(async () => {
  const domains = orderDomains([iamDomain, finDomain, chatDomain]);
  tenant = await createTestTenant({ groups: groupsOf(domains), bootstrap: bootstrapTenant, names: tenantRoleNames });
  migrator = createDatabase(login(DB_MIGRATOR_BASE));
  writer = createDatabase(login(baseOfGroup(FIN_WRITER)));
  chatApp = createDatabase(login(baseOfGroup(CHAT_WRITER)));
  auditorLogin = login(baseOfGroup(AUDIT_READER));
  for (const domain of domains) {
    await migrate(migrator, { folder: domain.migrations, domain: domain.name, identity: { ...MIGRATION, traceId: traceId() }, extensions: REQUIRED_EXTENSIONS });
  }
  otherUser = '00000000-0000-4000-8000-0000000000b2';
  // A role with access in fin and any declared title: the profile's role_id and title_id must name a row
  const [role] = ROLE_KEYS;
  const [title] = lookupRows(titles);
  if (role === undefined || title === undefined) {throw new Error('fin gives no role access, or iam declares no title');}
  const asMigration = { 'ctx.user_id': MIGRATION.userId, 'ctx.app_id': MIGRATION.appId, 'ctx.app_version': MIGRATION.appVersion, 'ctx.trace_id': traceId() };
  await withSettings(migrator, asMigration, async (tx) => {
    await tx.execute(sql`INSERT INTO iam.users (id, kind) VALUES (${otherUser}::uuid, 'person')`);
    await tx.execute(
      sql`INSERT INTO iam.user_profiles (user_id, display_name, login, role_id, title_id)
        VALUES (${otherUser}::uuid, 'Second user', 'second.user', ${role}, ${title.key})`,
    );
  });
  const { ref } = await as(LOCAL_USER_ID, traces.added, (tx) => addExpense(tx, lunch, options));
  aId = idOf(ref);
  await as(LOCAL_USER_ID, traces.updated, (tx) => updateExpense(tx, ref, { amount: '20.00' }, options));
  await as(LOCAL_USER_ID, traces.deleted, (tx) => softDeleteExpense(tx, ref));
  bId = idOf((await as(otherUser, traces.other, (tx) => addExpense(tx, lunch, options))).ref);
  const turn = chatTurn(traces.turn);
  ({ conversationId } = await as(LOCAL_USER_ID, traces.turn, (tx) => recordTurn(tx, turn), chatApp));
  // The user's submit of the turn's Form, in the turn's trace, as the action route records it
  const submitted = { turnId: turn.turn.id, componentId: 'c2', kind: 'submitted', actionName: 'addExpense', payload: lunch, traceId: traces.turn, spanId: randomBytes(8).toString('hex') };
  await as(LOCAL_USER_ID, traces.turn, (tx) => insertRow(tx, turnEvents, submitted), chatApp);
  // What sits beside main.js in the build output: the version
  folder = await mkdtemp(join(tmpdir(), 'audit-export-'));
  await writeFile(join(folder, 'package.json'), JSON.stringify({ version: '0.1.0' }));
});

afterAll(async () => {
  await chatApp.close();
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
  // The env secret source reads the password from the variable the secret-name setting names (ADR 0089)
  const env = { AUDIT_DATABASE_URL: auditorLogin.url, AUDIT_DATABASE_PASSWORD_SECRET: 'TEST_AUDIT_READER_PASSWORD', TEST_AUDIT_READER_PASSWORD: auditorLogin.password };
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
  if (typeof found !== 'string') {throw new TypeError(`expected text in ${key}`);}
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
  if (!Array.isArray(events)) {throw new TypeError('the export wrote no events array');}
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
  // Events come from change rows, whose trigger records the group the write ran as: the writer login's default role
  // (ADR 0070)
  for (const event of document.events) {
    expect(event.identity).toMatchObject({ userId: LOCAL_USER_ID, userName: 'Local developer', ...APP, dbRole: FIN_WRITER });
  }
  // The description is in the export for the auditor, never in the log
  expect(document.stdout).toContain(DESCRIPTION);
  expect(document.stderr).not.toContain(DESCRIPTION);
});

describe('2: by user', () => {
  it("a person's fin and chat events in time order, the soft-deleted expense included", async () => {
    const expense = summary(await exported(['export', '--expense', aId]));
    const conversation = summary(await exported(['export', '--conversation', conversationId]));
    expect(summary(await exported(['export', '--user', LOCAL_USER_ID]))).toEqual([...expense, ...conversation]);
  });

  it("the migration job's seed rows in iam and fin", async () => {
    const document = await exported(['export', '--user', SYSTEM_DB_MIGRATE_USER_ID]);
    expect(new Set(document.events.map((event) => event.table))).toEqual(new Set(['apps', 'roles', 'titles', 'user_profiles', 'users', 'categories']));
    // Every seed row is created with its final values: the pre-live baseline has no backfill (ADR 0100)
    expect(new Set(document.events.map((event) => event.action))).toEqual(new Set(['created']));
  });
});

test('3: by trace, the events that trace wrote', async () => {
  expect(summary(await exported(['export', '--trace', traces.updated]))).toEqual([['expenses', aId, 'updated', traces.updated]]);
});

describe('by conversation (spec 012 data-model.md section 3)', () => {
  it('the conversation and every record of its turn, each created with the turn trace', async () => {
    const document = await exported(['export', '--conversation', conversationId]);
    expect(document.query).toEqual({ conversation: conversationId });
    expect(new Set(document.events.map((event) => event.table))).toEqual(new Set(['conversations', 'turns', 'agent_steps', 'tool_calls', 'turn_results', 'turn_events']));
    expect(new Set(document.events.map((event) => `${event.action} ${event.traceId}`))).toEqual(new Set([`created ${traces.turn}`]));
  });

  it('is what the turn trace wrote', async () => {
    expect(summary(await exported(['export', '--trace', traces.turn]))).toEqual(summary(await exported(['export', '--conversation', conversationId])));
  });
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
