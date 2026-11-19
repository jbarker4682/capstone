import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addExpense, FIN_WRITER } from 'platform-shared-fin-data';
import { LOCAL_USER_ID, withDataContext } from 'platform-shared-iam-data';
import { baseOfGroup, DB_MIGRATOR_BASE, sql, type Database } from 'platform-shared-postgres';
import { captureLogLines } from 'tools-observability';
import { APP_ID } from '../../src/commands.ts';
import { runJob } from '../../src/job.ts';
import { AUDITOR, cleanUp, login, migrateTenant, newTenant, newTraceId, open, type Installed } from './installed-tenant.ts';

// Spec 013 FR-015, SC-004, R1-C42, R1-C9: seed and reset through the job, repeatable, soft-deleting only, and every
// row, change row, and log line of a run carrying the run's trace id.

function field(line: unknown, key: string): unknown {
  return typeof line === 'object' && line !== null ? Reflect.get(line, key) : undefined;
}

interface Run {
  readonly code: number;
  readonly stdout: string;
  readonly traceId: unknown;
  readonly lines: Record<string, unknown>[];
}

let installed: Installed;
let auditor: Database;
let folder: string;

beforeAll(async () => {
  installed = await newTenant();
  await migrateTenant(installed);
  auditor = open(login(installed.tenant, AUDITOR));
  folder = await mkdtemp(join(tmpdir(), 'db-migrate-seed-'));
});

afterAll(async () => {
  await cleanUp();
  await rm(folder, { recursive: true, force: true });
});

async function run(command: 'seed' | 'reset'): Promise<Run> {
  const out = captureLogLines();
  const err = captureLogLines();
  // The job finds the writer login from the admin URL; the migrator's URL names the same server
  const env = { ADMIN_DATABASE_URL: login(installed.tenant, DB_MIGRATOR_BASE).url, TENANT: installed.tenant.name, SECRETS_DIR: installed.secretsDir };
  const result = await runJob([command], env, { folder, stdout: out.stream, stderr: err.stream });
  const lines = err.lines();
  const traceId = field(lines.find((line) => field(line, 'message') === 'run'), 'traceId');
  // The run returns the same trace id its log lines carry, which the Lambda handler reports (spec 013 P7)
  expect(result.traceId).toBe(traceId);
  return { code: result.exitCode, stdout: out.text().trim(), traceId, lines };
}

function count(row: unknown): number {
  const value = field(row, 'n');
  if (typeof value !== 'number') throw new TypeError('expected a count');
  return value;
}

async function expenses(deleted: boolean): Promise<number> {
  const [n] = await auditor.query(
    deleted
      ? sql`SELECT count(*)::integer AS n FROM fin.expenses WHERE owner_user_id = ${LOCAL_USER_ID}::uuid AND deleted_at IS NOT NULL`
      : sql`SELECT count(*)::integer AS n FROM fin.expenses WHERE owner_user_id = ${LOCAL_USER_ID}::uuid AND deleted_at IS NULL`,
    count,
  );
  return n ?? -1;
}

async function changes(kind: 'created' | 'soft_deleted', traceId: unknown): Promise<number> {
  const [n] = await auditor.query(
    sql`SELECT count(*)::integer AS n FROM fin.expense_changes WHERE kind = ${kind} AND trace_id = ${String(traceId)}`,
    count,
  );
  return n ?? -1;
}

let seeded: Run;

test('seed adds 60 expenses, each with a change row carrying the run trace id', async () => {
  seeded = await run('seed');

  expect(seeded).toMatchObject({ code: 0, stdout: 'seeded 60' });
  expect(seeded.traceId).toEqual(expect.stringMatching(/^[0-9a-f]{32}$/));
  expect(await expenses(false)).toBe(60);
  expect(await changes('created', seeded.traceId)).toBe(60);
});

test("every log line of the run carries the run's trace id", () => {
  expect(seeded.lines.length).toBeGreaterThan(0);
  expect(seeded.lines.map((line) => field(line, 'traceId'))).toEqual(seeded.lines.map(() => seeded.traceId));
  expect(seeded.lines.map((line) => field(line, 'requestId'))).toEqual(seeded.lines.map(() => seeded.traceId));
});

test('seed again adds nothing', async () => {
  expect(await run('seed')).toMatchObject({ code: 0, stdout: 'already seeded (60 active rows)' });
  expect(await expenses(false)).toBe(60);
});

test('reset soft-deletes every live expense, across pages, then adds 60', async () => {
  // A 61st live row, so a count taken from one page of 60 would be caught
  const writer = open(login(installed.tenant, baseOfGroup(FIN_WRITER)));
  const context = { userId: LOCAL_USER_ID, appId: APP_ID, appVersion: '0.0.0-sample', traceId: newTraceId() };
  await withDataContext(writer, context, (tx) =>
    addExpense(tx, { spentOn: '2026-11-01', description: 'Extra', categoryId: 'Food', amount: '1.00' }, { timeZone: 'UTC' }),
  );

  const reset = await run('reset');

  expect(reset).toMatchObject({ code: 0, stdout: 'reset 60 (soft-deleted 61)' });
  expect(await expenses(false)).toBe(60);
  expect(await expenses(true)).toBe(61);
  expect(await changes('soft_deleted', reset.traceId)).toBe(61);
  expect(await changes('created', reset.traceId)).toBe(60);
});
