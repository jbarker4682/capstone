import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { LOCAL_USER_ID, withDataContext } from 'platform-shared-iam-data';
import { createLogger, withRequestContext } from 'platform-shared-logging';
import { baseOfGroup, createDatabase, sql, withSettings } from 'platform-shared-postgres';
import type { TenantLogin } from 'tools-test-isolated/postgres';
import { addExpense, FIN_WRITER } from '../../src/index.ts';
import { finTestTenant, traceId, type FinTestTenant } from './fin-test-tenant.ts';

// SC-008 and FR-052 (T055): the data libraries write no logs, so each case logs its failure the way a service
// would, with everything the error holds; no line may carry the description, a password, or the database URL.

const PERSONAL = 'lunch with Jane Smith';
const APP = { appId: 'platform-chat-app', appVersion: '0.1.0' };
const options = { timeZone: 'America/New_York', now: new Date('2026-11-04T15:00:00Z') };
const expense = { spentOn: '2026-11-03', description: PERSONAL, categoryId: 'Food', amount: '12.50' };
const WRONG_PASSWORD = 'wrong-password-for-the-logging-test';

let fin: FinTestTenant;
let writerLogin: TenantLogin;
let writerPassword: string;
let wrongPasswordDir: string;

beforeAll(async () => {
  fin = await finTestTenant();
  const found = fin.tenant.logins[baseOfGroup(FIN_WRITER)];
  if (found === undefined) throw new Error(`the test tenant lacks a ${FIN_WRITER} login`);
  writerLogin = found;
  writerPassword = await readFile(found.passwordFile, 'utf8');
  wrongPasswordDir = await mkdtemp(join(tmpdir(), 'fin-logging-'));
});

afterAll(async () => {
  await fin.close();
  await rm(wrongPasswordDir, { recursive: true, force: true });
});

/** Every own property of an error, its stack and message included, so a value anywhere in it reaches the line. */
function everything(error: unknown): Record<string, unknown> {
  if (!(error instanceof Error)) return { thrown: String(error) };
  return { name: error.name, ...Object.fromEntries(Object.getOwnPropertyNames(error).map((key) => [key, Reflect.get(error, key)])) };
}

interface Logged {
  /** The captured log, as written. */
  readonly text: string;
  /** Each line, parsed. */
  readonly lines: Record<string, unknown>[];
  /** The error the work failed with. */
  readonly error: Record<string, unknown>;
}

function lineOf(text: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== 'object' || parsed === null) throw new TypeError('a log line is not an object');
  return Object.fromEntries(Object.entries(parsed));
}

/** Runs `work` in a logging context for `trace`, as a service would, and logs its failure; fails if it succeeds. */
async function logFailure(trace: string, work: () => Promise<unknown>): Promise<Logged> {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk: unknown, _encoding, done) {
      chunks.push(String(chunk));
      done();
    },
  });
  const logger = createLogger({ name: 'fin-logging-test', level: 'debug', stream });
  const error = await withRequestContext(trace, async () => {
    try {
      await work();
    } catch (thrown) {
      const held = everything(thrown);
      logger.error('failed', { error: held });
      return held;
    }
    throw new Error('expected the work to fail');
  });
  const text = chunks.join('');
  return { text, lines: text.split('\n').filter((line) => line !== '').map(lineOf), error };
}

const inContext = (trace: string, work: Parameters<typeof withDataContext>[2]) =>
  withDataContext(fin.writer, { userId: LOCAL_USER_ID, ...APP, traceId: trace }, work);

function expectClean(logged: Logged, trace: string): void {
  expect(logged.lines.map((line) => [line['level'], line['message'], line['requestId']])).toEqual([['error', 'failed', trace]]);
  expect(logged.text).not.toContain('Jane Smith');
  expect(logged.text).not.toContain(writerPassword);
  expect(logged.text).not.toContain(writerLogin.url);
}

test('a refused add names the field, never the description', async () => {
  const trace = traceId();
  const logged = await logFailure(trace, () => inContext(trace, (tx) => addExpense(tx, { ...expense, spentOn: '2026-11-10' }, options)));
  expect(logged.error).toMatchObject({ name: 'QueryRefusedError', field: 'values.spentOn', reason: 'action-rule' });
  expectClean(logged, trace);
});

test('a validation error names the field, never the description', async () => {
  const trace = traceId();
  const tooLong = `${PERSONAL} `.repeat(12);
  const logged = await logFailure(trace, () => inContext(trace, (tx) => addExpense(tx, { ...expense, description: tooLong }, options)));
  expect(logged.error).toMatchObject({ name: 'QueryRefusedError', field: 'values.description', reason: 'malformed-value' });
  expectClean(logged, trace);
});

test('a database error in the middle of a transaction keeps its code and constraint, never the row', async () => {
  const trace = traceId();
  // A span id the change table's check refuses, set past withDataContext's own checks: the insert's change row fails
  const settings = { 'ctx.user_id': LOCAL_USER_ID, 'ctx.app_id': APP.appId, 'ctx.app_version': APP.appVersion, 'ctx.trace_id': trace, 'ctx.span_id': 'not-a-span' };
  const logged = await logFailure(trace, () => withSettings(fin.writer, settings, (tx) => addExpense(tx, expense, options)));
  expect(logged.error).toMatchObject({ name: 'DatabaseQueryError', code: '23514', constraint: 'expense_changes_span_id_check' });
  expectClean(logged, trace);
});

test('a refused connection holds neither the wrong nor the real password (SC-008 test reports)', async () => {
  const passwordFile = join(wrongPasswordDir, baseOfGroup(FIN_WRITER));
  await writeFile(passwordFile, WRONG_PASSWORD, { mode: 0o600 });
  const refused = createDatabase({ url: writerLogin.url, passwordFile });
  const trace = traceId();
  try {
    const logged = await logFailure(trace, () => refused.execute(sql`SELECT 1`));
    expect(logged.error).toMatchObject({ code: '28P01' });
    expect(logged.text).not.toContain(WRONG_PASSWORD);
    expectClean(logged, trace);
  } finally {
    await refused.close();
  }
});
