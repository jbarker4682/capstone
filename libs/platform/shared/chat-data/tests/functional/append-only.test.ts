import { sql } from 'drizzle-orm';
import { LOCAL_USER_ID, SYSTEM_DB_MIGRATE_USER_ID } from 'platform-shared-iam-data';
import { run, withSettings, type Queryable } from 'platform-shared-postgres';
import { z } from 'zod';
import { recordTurn, toolCalls, turnEvents, turns } from '../../src/index.ts';
import { as, chatTestTenant, newTurn, recordEvent, traceId, turnEvent, type ChatTestTenant } from './chat-test-tenant.ts';
import { refusalCode } from './refusal.ts';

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
  it('is refused TRUNCATE by the refusal trigger', async () => {
    expect(await refusalCode(asMigrator((tx) => run(tx, sql`TRUNCATE ${toolCalls}`, (row) => row)))).toBe('42501');
    const [row] = await run(chat.auditor, sql`SELECT count(*)::integer AS n FROM ${toolCalls} WHERE ${toolCalls.turnId} = ${recorded.turn.id}::uuid`, (raw) =>
      countRow.parse(raw),
    );
    expect(row?.n).toBe(recorded.toolCalls.length);
  });

  // Forced row-level security gives the owner no policy on chat tables, so its UPDATE and DELETE match no row; the
  // refuse_change trigger guards a role that bypasses row-level security, which no service or test login is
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
});
