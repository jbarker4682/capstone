import { isAbsolute } from 'node:path';
import { is } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { isChangeTable } from 'platform-shared-iam-data/schema';
import { chatDomain } from '../index.ts';
import * as schema from '../schema/index.ts';

// chat's tables as its schema entry declares them: the source the descriptor is derived from
const exported: Record<string, unknown> = schema;
const tables = Object.values(exported).filter((value): value is PgTable => is(value, PgTable));
const qualified = (table: PgTable) => `${getTableConfig(table).schema ?? 'public'}.${getTableConfig(table).name}`;

describe('platform-shared-chat-data', () => {
  it('describes the chat domain, which depends on iam only, with its migration folder', () => {
    expect(chatDomain.name).toBe('chat');
    expect(chatDomain.dependsOn).toEqual(['iam']);
    expect(isAbsolute(chatDomain.migrations)).toBe(true);
  });

  it('marks no column searchable, so the matcher indexes nothing in chat (the owner D3, ADR 0099)', () => {
    expect(chatDomain.matchedColumns.length).toBeGreaterThan(0);
    expect(chatDomain.matchedColumns.filter((entry) => entry.columns.length > 0)).toEqual([]);
  });

  it('puts every exported table in the chat schema', () => {
    expect(tables.every((table) => getTableConfig(table).schema === 'chat')).toBe(true);
  });

  it('forces row-level security on every record table it exports', () => {
    // Each record table is user data, so its descriptor lists it; change tables force it through their own objects
    const recordTables = tables.filter((table) => !isChangeTable(table)).map(qualified);
    expect([...chatDomain.userDataTables].sort()).toEqual(recordTables.sort());
  });
});
