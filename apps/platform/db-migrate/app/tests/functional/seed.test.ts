import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addExpense, FIN_WRITER, listDataset, softDeleteExpense } from 'platform-shared-fin-data';
import { withDataContext } from 'platform-shared-iam-data';
import { baseOfGroup, DB_MIGRATOR_BASE, sql, type Database, type Queryable } from 'platform-shared-postgres';
import { captureLogLines } from 'tools-observability';
import { PERSONA_REFUSAL } from '../../src/job-commands/reset-command.ts';
import { APP_ID } from '../../src/commands.ts';
import { runJob } from '../../src/job.ts';
import { PERSONA_LOGINS, personaOf, type PersonaLogin } from '../../src/personas.ts';
import { alreadySeededMessage, resetMessage, SAMPLE_APP_VERSION, seededMessage } from '../../src/seed.ts';
import { APP_VERSION, AUDITOR, cleanUp, login, migrateTenant, newTenant, newTraceId, open, type Installed } from './installed-tenant.ts';

// Spec 013 FR-015, SC-004, R1-C42, R1-C9 and spec 014 T007 (FR-012, US4): seed and reset per persona through the job,
// repeatable, soft-deleting only, and every row, change row, and log line of a run carrying the run's trace id. The
// personas each case acts on are picked by what the registry says of them, so no login is restated here.

function field(line: unknown, key: string): unknown {
  return typeof line === 'object' && line !== null ? Reflect.get(line, key) : undefined;
}

function text(row: unknown, key: string): string {
  const value = field(row, key);
  if (typeof value !== 'string') {throw new TypeError(`expected text in column ${key}`);}
  return value;
}

function flag(row: unknown, key: string): boolean {
  const value = field(row, key);
  if (typeof value !== 'boolean') {throw new TypeError(`expected a boolean in column ${key}`);}
  return value;
}

interface Subject {
  readonly login: PersonaLogin;
  readonly userId: string;
  /** The persona's sample set's row count; 0 without a set. */
  readonly count: number;
  readonly resetByDefault: boolean;
}

const subjects: readonly Subject[] = PERSONA_LOGINS.map((personaLogin) => {
  const { userId, samples, resetByDefault } = personaOf(personaLogin);
  return { login: personaLogin, userId, count: samples?.count ?? 0, resetByDefault };
});

function pick(found: Subject | undefined, what: string): Subject {
  if (found === undefined) {throw new Error(`the persona registry has no ${what}`);}
  return found;
}

const seeded = subjects.filter((subject) => subject.count > 0);
const resetOnes = seeded.filter((subject) => subject.resetByDefault);
// A persona with samples that reset leaves alone (the local developer), one without samples (the Auditor), and two
// that reset by default: one whose set is left partial, one who adds a row of their own
const kept = pick(
  seeded.find((subject) => !subject.resetByDefault),
  'persona with samples not reset by default',
);
const empty = pick(
  subjects.find((subject) => subject.count === 0),
  'persona without samples',
);
const partial = pick(resetOnes[0], 'persona reset by default');
const adder = pick(resetOnes[1], 'second persona reset by default');

interface Run {
  readonly code: number;
  readonly stdout: string;
  readonly traceId: unknown;
  readonly lines: Record<string, unknown>[];
}

interface Expense {
  readonly id: string;
  readonly deleted: boolean;
  readonly sample: boolean;
}

let installed: Installed;
let auditor: Database;
let writer: Database;
let folder: string;

beforeAll(async () => {
  installed = await newTenant();
  await migrateTenant(installed);
  auditor = open(login(installed.tenant, AUDITOR));
  writer = open(login(installed.tenant, baseOfGroup(FIN_WRITER)));
  folder = await mkdtemp(join(tmpdir(), 'db-migrate-seed-'));
});

afterAll(async () => {
  await cleanUp();
  await rm(folder, { recursive: true, force: true });
});

function jobEnv() {
  // The routine function's settings (ADR 0098): the job puts the writer login in a base URL with no login, and there is
  // no admin URL or admin password (secretEnv names none); the migrator's URL names the same server
  const base = new URL(login(installed.tenant, DB_MIGRATOR_BASE).url);
  base.username = '';
  return { DATABASE_URL: base.href, TENANT: installed.tenant.name, ...installed.secretEnv };
}

async function run(...argv: string[]): Promise<Run> {
  const out = captureLogLines();
  const err = captureLogLines();
  const result = await runJob(argv, jobEnv(), { folder, stdout: out.stream, stderr: err.stream });
  const lines = err.lines();
  const traceId = field(
    lines.find((line) => field(line, 'message') === 'run'),
    'traceId',
  );
  // The run returns the same trace id its log lines carry, which the Lambda handler reports (spec 013 P7)
  expect(result.traceId).toBe(traceId);
  return { code: result.exitCode, stdout: out.text().trim(), traceId, lines };
}

async function expensesOf(userId: string): Promise<Expense[]> {
  return auditor.query(
    sql`SELECT id::text AS id, deleted_at IS NOT NULL AS deleted, created_by_app_version = ${SAMPLE_APP_VERSION} AS sample FROM fin.expenses WHERE owner_user_id = ${userId}::uuid ORDER BY id`,
    (row) => ({ id: text(row, 'id'), deleted: flag(row, 'deleted'), sample: flag(row, 'sample') }),
  );
}

async function expensesByLogin(): Promise<Map<string, Expense[]>> {
  return new Map(await Promise.all(subjects.map(async (subject): Promise<[string, Expense[]]> => [subject.login, await expensesOf(subject.userId)])));
}

const liveSamples = (rows: readonly Expense[]) => rows.filter((row) => !row.deleted && row.sample);
const live = (rows: readonly Expense[]) => rows.filter((row) => !row.deleted);

interface Change {
  readonly id: string;
  readonly kind: string;
  readonly traceId: string;
  readonly actor: string;
}

async function changesOf(userId: string): Promise<Change[]> {
  return auditor.query(
    sql`SELECT expense_id::text AS id, kind, trace_id, created_by_user_id::text AS actor FROM fin.expense_changes WHERE owner_user_id = ${userId}::uuid`,
    (row) => ({ id: text(row, 'id'), kind: text(row, 'kind'), traceId: text(row, 'trace_id'), actor: text(row, 'actor') }),
  );
}

async function changes(kind: string, traceId: unknown): Promise<Change[]> {
  const all = await Promise.all(subjects.map((subject) => changesOf(subject.userId)));
  return all.flat().filter((change) => change.kind === kind && change.traceId === traceId);
}

/** Work as the persona, through the writer login, as the chat app writes: a release's version, not the sample marker. */
function asPersona<T>(subject: Subject, appVersion: string, work: (tx: Queryable) => Promise<T>): Promise<T> {
  return withDataContext(writer, { userId: subject.userId, appId: APP_ID, appVersion, traceId: newTraceId() }, work);
}

function addOwnRow(subject: Subject, appVersion: string): Promise<unknown> {
  return asPersona(subject, appVersion, (tx) =>
    addExpense(tx, { spentOn: '2026-11-01', description: 'Extra', categoryId: 'Food', amount: '1.00' }, { timeZone: 'UTC' }),
  );
}

let firstSeed: Run;
let ownRowId: string;

test('seed adds each persona’s sample set, leaves rows a persona added, and records each with the run trace id', async () => {
  await addOwnRow(adder, APP_VERSION);
  const [own] = await expensesOf(adder.userId);
  if (own === undefined) {throw new Error('the row was not added');}
  ownRowId = own.id;

  firstSeed = await run('seed');

  expect(firstSeed).toMatchObject({ code: 0, stdout: seeded.map((subject) => seededMessage(subject.login, subject.count)).join('\n') });
  expect(firstSeed.traceId).toEqual(expect.stringMatching(/^[0-9a-f]{32}$/));
  for (const subject of subjects) {expect(liveSamples(await expensesOf(subject.userId))).toHaveLength(subject.count);}
  expect(live(await expensesOf(adder.userId)).map((row) => row.id)).toContain(ownRowId);
  // One created change row per sample row, each by the persona that owns it (the audit standard's actor)
  const created = await changes('created', firstSeed.traceId);
  expect(created).toHaveLength(seeded.reduce((sum, subject) => sum + subject.count, 0));
  for (const subject of subjects) {
    expect(created.filter((change) => change.actor === subject.userId)).toHaveLength(subject.count);
  }
});

test("every log line of the run carries the run's trace id", () => {
  expect(firstSeed.lines.length).toBeGreaterThan(0);
  expect(firstSeed.lines.map((line) => field(line, 'traceId'))).toEqual(firstSeed.lines.map(() => firstSeed.traceId));
  expect(firstSeed.lines.map((line) => field(line, 'requestId'))).toEqual(firstSeed.lines.map(() => firstSeed.traceId));
});

test('seed again adds nothing', async () => {
  const again = await run('seed');

  expect(again).toMatchObject({ code: 0, stdout: seeded.map((subject) => alreadySeededMessage(subject.login, subject.count)).join('\n') });
  for (const subject of subjects) {expect(liveSamples(await expensesOf(subject.userId))).toHaveLength(subject.count);}
});

test('seed leaves a partial set partial and says how many sample rows are live', async () => {
  await asPersona(partial, SAMPLE_APP_VERSION, async (tx) => {
    const [first] = (await listDataset(tx, { dataset: 'expenses', filters: [], sort: [], page: { size: 1, after: null } })).rows;
    if (first === undefined) {throw new Error('the persona has no expenses');}
    await softDeleteExpense(tx, first.ref);
  });

  const again = await run('seed');

  const expected = seeded.map((subject) => alreadySeededMessage(subject.login, subject === partial ? subject.count - 1 : subject.count));
  expect(again).toMatchObject({ code: 0, stdout: expected.join('\n') });
  expect(liveSamples(await expensesOf(partial.userId))).toHaveLength(partial.count - 1);
});

let beforeReset: Map<string, Expense[]>;

test('reset soft-deletes every live expense of each default persona, across pages, then adds its set', async () => {
  // One more live row, so a count taken from the set's size, not the rows, would be caught
  await addOwnRow(partial, SAMPLE_APP_VERSION);
  beforeReset = await expensesByLogin();
  const liveBefore = (subject: Subject) => live(beforeReset.get(subject.login) ?? []);

  const reset = await run('reset');

  const expected = resetOnes.map((subject) => resetMessage(subject.login, subject.count, liveBefore(subject).length));
  expect(reset).toMatchObject({ code: 0, stdout: expected.join('\n') });
  for (const subject of resetOnes) {
    const after = await expensesOf(subject.userId);
    const earlier = new Set(liveBefore(subject).map((row) => row.id));
    // Only fresh sample rows are live
    expect(live(after)).toEqual(liveSamples(after));
    expect(live(after)).toHaveLength(subject.count);
    expect(live(after).filter((row) => earlier.has(row.id))).toEqual([]);
    // Every earlier live row is still there, soft-deleted by this run as the persona
    expect(after.filter((row) => earlier.has(row.id) && row.deleted)).toHaveLength(earlier.size);
    const deleted = (await changesOf(subject.userId)).filter((change) => change.kind === 'soft_deleted' && change.traceId === reset.traceId);
    expect(new Set(deleted.map((change) => change.id))).toEqual(earlier);
    expect(new Set(deleted.map((change) => change.actor))).toEqual(new Set([subject.userId]));
  }
  // The persona reset leaves alone keeps the same rows, all live
  expect(await expensesOf(kept.userId)).toEqual(beforeReset.get(kept.login));
  expect(live(await expensesOf(kept.userId))).toHaveLength(kept.count);
  // The row the persona added themselves is soft-deleted and keeps its history
  const ownHistory = (await changesOf(adder.userId)).filter((change) => change.id === ownRowId);
  expect(ownHistory.map((change) => change.kind).sort()).toEqual(['created', 'soft_deleted']);
  expect(ownHistory.find((change) => change.kind === 'soft_deleted')?.traceId).toBe(reset.traceId);
});

test('reset --persona resets only that persona, and a persona without samples gets none', async () => {
  const before = await Promise.all(subjects.map((subject) => expensesOf(subject.userId)));

  const reset = await run('reset', '--persona', empty.login);

  expect(reset).toMatchObject({ code: 0, stdout: resetMessage(empty.login, 0, 0) });
  expect(await expensesOf(empty.userId)).toEqual([]);
  expect(await Promise.all(subjects.map((subject) => expensesOf(subject.userId)))).toEqual(before);
});

test('reset --persona with an unknown login is refused, without echoing it, and changes nothing', async () => {
  const before = await Promise.all(subjects.map((subject) => expensesOf(subject.userId)));
  const unknown = `x${randomBytes(4).toString('hex')}.nobody`;
  const out = captureLogLines();
  const err = captureLogLines();

  const result = await runJob(['reset', '--persona', unknown], jobEnv(), { folder, stdout: out.stream, stderr: err.stream });

  expect(result.exitCode).toBe(1);
  // Every option refusal starts with the command's name (args.ts)
  expect(err.text().split('\n')[0]).toBe(`reset ${PERSONA_REFUSAL}`);
  expect(err.text()).not.toContain(unknown);
  expect(out.text()).toBe('');
  expect(await Promise.all(subjects.map((subject) => expensesOf(subject.userId)))).toEqual(before);
});

test('a second reset keeps every earlier row, soft-deleted with its history, and no id collides (#267)', async () => {
  const before = await expensesByLogin();

  const reset = await run('reset');

  expect(reset.code).toBe(0);
  for (const subject of resetOnes) {
    const earlier = before.get(subject.login) ?? [];
    const after = await expensesOf(subject.userId);
    const ids = new Set(after.map((row) => row.id));
    expect(ids.size).toBe(after.length);
    expect(after).toHaveLength(earlier.length + subject.count);
    for (const row of earlier) {expect(ids.has(row.id)).toBe(true);}
    const earlierIds = new Set(earlier.map((row) => row.id));
    expect(after.filter((row) => earlierIds.has(row.id)).every((row) => row.deleted)).toBe(true);
    // Each earlier row still has its created change row
    const created = new Set((await changesOf(subject.userId)).filter((change) => change.kind === 'created').map((change) => change.id));
    for (const row of earlier) {expect(created.has(row.id)).toBe(true);}
  }
});
