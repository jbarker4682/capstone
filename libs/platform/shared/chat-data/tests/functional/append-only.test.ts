import { sql, type SQL } from 'drizzle-orm';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { LOCAL_USER_ID, SYSTEM_DB_MIGRATE_USER_ID } from 'platform-shared-iam-data';
import { run, withSettings, type Queryable } from 'platform-shared-postgres';
import { z } from 'zod';
import { recordTurn, toolCalls, turnEvents, turns } from '../../src/index.ts';
import { as, chatTestTenant, newTurn, recordEvent, traceId, turnEvent, type ChatTestTenant } from './chat-test-tenant.ts';

let chat: ChatTestTenant;
let recorded: ReturnType<typeof newTurn>;
let event: ReturnType<typeof turnEvent>;

/** Runs `work` as the migrator, the tables' owner, with the migration job's context. */
function asMigrator<T>(work: (tx: Queryable) => Promise<T>): Promise<T> {
  const context = { 'ctx.user_id': SYSTEM_DB_MIGRATE_USER_ID, 'ctx.app_id': 'platform-db-migrate-app', 'ctx.app_version': '0.1.0', 'ctx.trace_id': traceId() };
  return withSettings(chat.migrator, context, work);
}

const promptRow = z.object({ prompt: z.string() });
const countRow = z.object({ n: z.number() });

/** The stored prompt, read through audit_rdr_grp, which sees every user's rows. */
async function storedPrompt(): Promise<string | undefined> {
  const [row] = await run(chat.auditor, sql`SELECT ${turns.prompt} AS prompt FROM ${turns} WHERE ${turns.id} = ${recorded.turn.id}::uuid`, (raw) =>
    promptRow.parse(raw),
  );
  return row?.prompt;
}

const kindRow = z.object({ kind: z.string() });

/** The stored event's kind, read through audit_rdr_grp. */
async function storedKind(): Promise<string | undefined> {
  const [row] = await run(chat.auditor, sql`SELECT ${turnEvents.kind} AS kind FROM ${turnEvents} WHERE ${turnEvents.id} = ${event.id}::uuid`, (raw) =>
    kindRow.parse(raw),
  );
  return row?.kind;
}

/** What sys.refuse_change() raises for `op` on `target`: the message names the table, which no other refusal does (#148). */
function refusedBy(op: string, target: PgTable): { code: string; message: string } {
  const { schema = 'public', name } = getTableConfig(target);
  return { code: '42501', message: `${op} on ${schema}.${name} is refused: rows are append-only` };
}

const forceRow = z.object({ force: z.boolean() });

/** Whether `target` forces row-level security, read from the catalog. */
async function forcesRowSecurity(target: PgTable): Promise<boolean | undefined> {
  const { schema = 'public', name } = getTableConfig(target);
  const [row] = await run(
    chat.auditor,
    sql`SELECT c.relforcerowsecurity AS force FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = ${schema} AND c.relname = ${name}`,
    (raw) => forceRow.parse(raw),
  );
  return row?.force;
}

/**
 * Runs `refused` as the migrator with forced row-level security lifted in its transaction, so the owner sees the rows
 * and the row trigger runs on them; the refusal rolls the lift back with it.
 */
function liftedAsMigrator(target: PgTable, refused: SQL): Promise<unknown> {
  return asMigrator(async (tx) => {
    await run(tx, sql`ALTER TABLE ${target} NO FORCE ROW LEVEL SECURITY`, (row) => row);
    return run(tx, refused, (row) => row);
  });
}

beforeAll(async () => {
  chat = await chatTestTenant();
  recorded = newTurn();
  event = turnEvent(recorded.turn.id);
  await as(chat.chatApp, LOCAL_USER_ID, (tx) => recordTurn(tx, recorded));
  await as(chat.chatApp, LOCAL_USER_ID, recordEvent(event));
});

afterAll(() => chat.close());

describe('the migrator, which owns the tables, cannot change an append-only record either', () => {
  // On a table no foreign key references, so only the refusal trigger can refuse it (TRUNCATE of a referenced table
  // fails first on the reference); row-level security does not filter TRUNCATE
  it('is refused TRUNCATE by the refusal trigger (#148)', async () => {
    await expect(asMigrator((tx) => run(tx, sql`TRUNCATE ${toolCalls}`, (row) => row))).rejects.toMatchObject(refusedBy('TRUNCATE', toolCalls));
    const [row] = await run(chat.auditor, sql`SELECT count(*)::integer AS n FROM ${toolCalls} WHERE ${toolCalls.turnId} = ${recorded.turn.id}::uuid`, (raw) =>
      countRow.parse(raw),
    );
    expect(row?.n).toBe(recorded.toolCalls.length);
  });

  // Forced row-level security gives the owner no policy on chat tables, so its UPDATE and DELETE match no row: a silent
  // no-op, which PostgreSQL decides before any row trigger runs
  it.each([
    ['UPDATE', sql`UPDATE ${turns} SET prompt = 'changed'`],
    ['DELETE', sql`DELETE FROM ${turns}`],
  ])('%s matches no row, and the record stays', async (_what, statement) => {
    await asMigrator((tx) => run(tx, statement, (row) => row));
    expect(await storedPrompt()).toBe(recorded.turn.prompt);
  });

  it.each([
    ['UPDATE', sql`UPDATE ${turnEvents} SET kind = 'cancelled'`],
    ['DELETE', sql`DELETE FROM ${turnEvents}`],
  ])('%s on a turn event matches no row, and what the user did stays', async (_what, statement) => {
    await asMigrator((tx) => run(tx, statement, (row) => row));
    expect(await storedKind()).toBe(event.kind);
  });

  // Seeing the rows, the owner is refused by the refuse_change trigger itself (#148)
  it.each([
    ['UPDATE', sql`UPDATE ${turns} SET prompt = 'changed'`],
    ['DELETE', sql`DELETE FROM ${turns}`],
  ])('%s, seeing the rows, is refused by the refusal trigger, and the record and FORCE stay', async (op, statement) => {
    await expect(liftedAsMigrator(turns, statement)).rejects.toMatchObject(refusedBy(op, turns));
    expect(await storedPrompt()).toBe(recorded.turn.prompt);
    expect(await forcesRowSecurity(turns)).toBe(true);
  });

  it.each([
    ['UPDATE', sql`UPDATE ${turnEvents} SET kind = 'cancelled'`],
    ['DELETE', sql`DELETE FROM ${turnEvents}`],
  ])('%s on a turn event, seeing the rows, is refused by the refusal trigger, and the event and FORCE stay', async (op, statement) => {
    await expect(liftedAsMigrator(turnEvents, statement)).rejects.toMatchObject(refusedBy(op, turnEvents));
    expect(await storedKind()).toBe(event.kind);
    expect(await forcesRowSecurity(turnEvents)).toBe(true);
  });
});
