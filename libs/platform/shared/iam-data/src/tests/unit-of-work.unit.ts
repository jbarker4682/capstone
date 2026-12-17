import type { PgColumnBuilderBase } from 'drizzle-orm/pg-core';
import type { Database, Queryable, SqlStatement } from 'platform-shared-postgres';
import { FIELD_MESSAGE_KEYS, formatDefault, RULE_MESSAGE_KEYS, RULE_MESSAGES, todayIn } from 'runtime-agnostic-shared-data-contracts';
import { generate } from 'tools-test-isolated/generate';
import { z } from 'zod';
import { buildersOf, columnSpec, generatedNames, groupOf, SEEDS, validValue } from '../../tests/functional/support/generated-domain.ts';
import { bigint, date, domain, jsonb, table, text, uuid, type ColumnRules } from '../helpers/index.ts';
import { QueryRefusedError, UnknownActionError, withUnitOfWork, type RequestContext } from '../index.ts';
import { encodeRowRef } from '../operations/row-ref.ts';
import { users } from '../schema/index.ts';

interface Recorded {
  readonly text: string;
  readonly values: readonly unknown[];
}

/**
 * A database that records every statement and transaction boundary, answering the user and app check as passed and
 * every other read with one key, so the statements a unit of work sends can be read back in order without PostgreSQL.
 */
function recordingDatabase(fails: (text: string) => boolean = () => false): { readonly db: Database; readonly recorded: Recorded[] } {
  const recorded: Recorded[] = [];
  const mark = (text: string) => recorded.push({ text, values: [] });
  const tx: Queryable = {
    query<T>(statement: SqlStatement, parse: (row: unknown) => T): Promise<T[]> {
      recorded.push({ text: statement.text, values: statement.values });
      if (fails(statement.text)) return Promise.reject(new Error('the statement failed'));
      const rows: unknown[] = statement.text.includes('AS user_ok') ? [{ user_ok: true, app_ok: true }] : [{ k: '1' }];
      return Promise.resolve(rows.map(parse));
    },
    execute(statement: SqlStatement): Promise<number> {
      recorded.push({ text: statement.text, values: statement.values });
      return Promise.resolve(1);
    },
  };
  const db: Database = {
    ...tx,
    async transaction<T>(work: (inner: Queryable) => Promise<T>): Promise<T> {
      mark('BEGIN');
      try {
        const result = await work(tx);
        mark('COMMIT');
        return result;
      } catch (error) {
        mark('ROLLBACK');
        throw error;
      }
    },
    close: () => Promise.resolve(),
  };
  return { db, recorded };
}

const MARKERS = new Set(['BEGIN', 'COMMIT', 'ROLLBACK']);

/** Role switches, inserts by target table, and transaction boundaries as sent; every other statement as `other`. */
function trace(recorded: readonly Recorded[]): string[] {
  return recorded.map(({ text }) => {
    if (MARKERS.has(text) || text.startsWith('SET LOCAL ROLE')) return text;
    if (text.startsWith('INSERT INTO')) return text.slice(0, text.indexOf(' ('));
    return 'other';
  });
}

const asGroup = (group: string) => `SET LOCAL ROLE "${group}"`;
const AS_LOGIN = 'SET LOCAL ROLE NONE';

/** The synchronous refusal a call throws before any transaction. */
function thrownBy(run: () => unknown): unknown {
  try {
    void run();
  } catch (error) {
    return error;
  }
  throw new Error('expected a refusal');
}

describe.each(SEEDS)('withUnitOfWork, seed %i', (seed) => {
  const names = generatedNames(seed);
  const { random } = names;
  const hex = (length: number) => Array.from({ length }, () => random.pick([...'0123456789abcdef'])).join('');

  // Two generated domains beside iam, as a real pair would be: one with a user's records, one with append-only system rows
  const records = domain(names.domain(), { dependsOn: ['iam'] });
  const events = domain(names.domain(), { dependsOn: ['iam'] });
  const [recordsWriter, eventsWriter] = [groupOf(records, 'writer'), groupOf(events, 'writer')];

  const rules: ColumnRules = { minLength: random.int(1, 3), maxLength: random.int(4, 30) };
  const body = { ...columnSpec(names, { type: 'text', notNull: true, ruled: false }), rules };
  const [addRecord, addDated, logEvent] = [names.action(), names.action(), names.action()];
  const recordsName = names.table();
  const recordColumns: Record<string, PgColumnBuilderBase> = { id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(), ...buildersOf([body]) };
  table(records, recordsName, {
    kind: 'user-data',
    owner: () => users.id,
    softDelete: true,
    grants: { [recordsWriter]: ['select', 'insert', 'update', 'soft-delete'] },
    columns: recordColumns,
    actions: [{ name: addRecord, kind: 'create' }],
  });

  // A create action with a rule: no date after today
  const day = columnSpec(names, { type: 'date', notNull: true, ruled: false });
  const datedName = names.table();
  const datedColumns: Record<string, PgColumnBuilderBase> = { id: uuid('id').primaryKey().defaultRandom(), [day.key]: date(day.name).notNull() };
  table(records, datedName, {
    kind: 'user-data',
    owner: () => users.id,
    grants: { [recordsWriter]: ['select', 'insert'] },
    columns: datedColumns,
    actions: [{ name: addDated, kind: 'create', rules: [{ field: day.key, kind: 'maxDate', bound: 'today' }] }],
  });

  const blob = names.column();
  const eventsName = names.table();
  const eventColumns: Record<string, PgColumnBuilderBase> = {
    id: uuid('id').primaryKey().defaultRandom(),
    [blob.key]: jsonb(blob.name).notNull(),
    // An append-only table's trace columns: the helpers' contract
    traceId: text('trace_id').notNull(),
    spanId: text('span_id'),
  };
  table(events, eventsName, {
    kind: 'user-data',
    owner: () => users.id,
    appendOnly: true,
    grants: { [eventsWriter]: ['insert'] },
    columns: eventColumns,
    actions: [{ name: logEvent, kind: 'system-create' }],
  });

  // 23:30 UTC is already the next day in Paris, so the context's zone and the UTC fallback disagree
  const TIME_ZONE = 'Europe/Paris';
  const CONTEXT: RequestContext = {
    userId: z.uuid().parse(generate(z.uuid(), { seed })).toLowerCase(),
    appId: `${names.word()}-${names.word()}`,
    appVersion: `${random.int(0, 9)}.${random.int(0, 9)}.${random.int(0, 9)}`,
    traceId: hex(32),
    spanId: hex(16),
    timeZone: TIME_ZONE,
  };
  const payload = { [names.word()]: [names.word(), names.word()] };
  const operations = [
    { action: addRecord, values: { [body.key]: validValue(body, random) } },
    { action: logEvent, values: { [blob.key]: payload } },
  ];
  const recordsTable = `INSERT INTO "${records.name}"."${recordsName}"`;
  const eventsTable = `INSERT INTO "${events.name}"."${eventsName}"`;

  it('runs the check under the first group, then each item under its own group, back to the login after each', async () => {
    const { db, recorded } = recordingDatabase();
    const rows = await withUnitOfWork(db, CONTEXT, operations);
    expect(trace(recorded)).toEqual([
      'BEGIN',
      asGroup(recordsWriter),
      'other', // the user and app check
      'other', // the context settings
      AS_LOGIN,
      asGroup(recordsWriter),
      recordsTable,
      'other', // the stored row
      AS_LOGIN,
      asGroup(eventsWriter),
      eventsTable,
      AS_LOGIN,
      'COMMIT',
    ]);
    expect(rows).toHaveLength(operations.length);
    expect(rows[0]?.ref).toBe(encodeRowRef('1'));
    expect(rows[1]).toBeUndefined();
  });

  it('sets the time zone with the context, and gives a system row the trace from the context', async () => {
    const { db, recorded } = recordingDatabase();
    await withUnitOfWork(db, CONTEXT, operations);
    const settings = recorded.find((statement) => statement.values.includes('ctx.time_zone'));
    expect(settings?.values).toEqual(expect.arrayContaining(['ctx.time_zone', CONTEXT.timeZone]));
    const inserted = recorded.find((statement) => statement.text.startsWith(eventsTable));
    expect(inserted?.values).toEqual([JSON.stringify(payload), CONTEXT.traceId, CONTEXT.spanId]);
  });

  it('refuses an unknown action, refused values of either kind, and an empty list before any transaction', () => {
    const { db, recorded } = recordingDatabase();
    expect(() => withUnitOfWork(db, CONTEXT, [{ action: names.action(), values: {} }])).toThrow(UnknownActionError);
    expect(() => withUnitOfWork(db, CONTEXT, [{ action: addRecord, values: { [body.key]: '' } }])).toThrow(QueryRefusedError);
    // The trace comes from the context, so a caller cannot supply one
    const refused = thrownBy(() => withUnitOfWork(db, CONTEXT, [{ action: logEvent, values: { [blob.key]: payload, traceId: hex(32) } }]));
    expect(refused).toBeInstanceOf(QueryRefusedError);
    expect(refused).toMatchObject({ reason: 'unknown-column', field: 'values.traceId', descriptor: { id: FIELD_MESSAGE_KEYS.Contracts.Data.Fields.Unknown } });
    expect(() => withUnitOfWork(db, CONTEXT, [])).toThrow(TypeError);
    expect(recorded).toEqual([]);
  });

  describe("an action's rules", () => {
    const NOW = new Date('2026-11-18T23:30:00Z');
    const dayAfter = (value: string) => new Date(Date.parse(`${value}T00:00:00Z`) + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const dated = (value: string) => [{ action: addDated, values: { [day.key]: value } }];
    const afterToday = { id: RULE_MESSAGE_KEYS.Contracts.Data.Rules.MaxDate.AfterToday };

    beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: NOW }));
    afterEach(() => vi.useRealTimers());

    it("accepts today in the context's time zone and refuses the day after, before any statement, with the rule's message", async () => {
      const today = todayIn(TIME_ZONE, NOW);
      const { db, recorded } = recordingDatabase();
      await withUnitOfWork(db, CONTEXT, dated(today));
      expect(trace(recorded)).toContain(`INSERT INTO "${records.name}"."${datedName}"`);
      const refused = recordingDatabase();
      const thrown = thrownBy(() => withUnitOfWork(refused.db, CONTEXT, dated(dayAfter(today))));
      expect(thrown).toBeInstanceOf(QueryRefusedError);
      expect(thrown).toMatchObject({ field: `values.${day.key}`, reason: 'action-rule', descriptor: afterToday });
      expect(String(thrown)).toContain(`${day.key} ${formatDefault(afterToday, RULE_MESSAGES)}`);
      expect(refused.recorded).toEqual([]);
    });

    it('takes today in UTC when the context names no time zone, as the trigger does', () => {
      const { timeZone: _zone, ...withoutZone } = CONTEXT;
      const zoned = todayIn(TIME_ZONE, NOW);
      expect(zoned > todayIn('UTC', NOW)).toBe(true);
      expect(() => withUnitOfWork(recordingDatabase().db, withoutZone, dated(zoned))).toThrow(QueryRefusedError);
    });
  });

  it('rethrows a failing item and rolls back, with no statement after the failure to hide it', async () => {
    const { db, recorded } = recordingDatabase((text) => text.startsWith(eventsTable));
    await expect(withUnitOfWork(db, CONTEXT, operations)).rejects.toThrow('the statement failed');
    expect(trace(recorded).slice(-3)).toEqual([asGroup(eventsWriter), eventsTable, 'ROLLBACK']);
  });
});
