import { is } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { auditDefaultMessages } from 'platform-shared-iam-data';
import { datasetMetadata, isChangeTable } from 'platform-shared-iam-data/schema';
import { finDefaultMessages, finMessageKeys } from '../index.ts';
import * as schema from '../schema/index.ts';

// Every table fin's schema entry exports but the change tables: its datasets, and the lookups their references show
const isShownTable = (value: unknown): value is PgTable => is(value, PgTable) && !isChangeTable(value);
const visible = Object.values(schema).flatMap((value) => (isShownTable(value) ? datasetMetadata(value).columns : []));

// What a consuming app registers for fin's datasets: the audit columns' shared messages and fin's own
const registered = { ...auditDefaultMessages, ...finDefaultMessages };

type KeyTree = string | { readonly [name: string]: KeyTree };

const leaves = (tree: KeyTree): string[] => (typeof tree === 'string' ? [tree] : Object.values(tree).flatMap(leaves));

describe('fin messages', () => {
  it('has the en-US text of every visible column of every fin table, read from its metadata', () => {
    expect(visible.length).toBeGreaterThan(0);
    for (const column of visible) {expect(registered[column.messageKey], `${column.key} (${column.messageKey})`).toEqual(expect.any(String));}
  });

  it('has no message for a column no fin table shows', () => {
    const keys = new Set(visible.map((column) => column.messageKey));
    for (const key of Object.keys(finDefaultMessages)) {expect(keys.has(key), key).toBe(true);}
  });

  it('keys its messages by the keys finMessageKeys lists, each once', () => {
    const listed = leaves(finMessageKeys);
    expect(new Set(listed).size).toBe(listed.length);
    expect(Object.keys(finDefaultMessages).sort()).toEqual([...listed].sort());
  });
});
