import { isAbsolute } from 'node:path';
import { getTableColumns, is } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { isChangeTable } from '../helpers/history.ts';
import { tableRecord } from '../helpers/records.ts';
import {
  appChanges,
  apps,
  iamDomain,
  LOCAL_USER_ID,
  SYSTEM_AUDIT_USER_ID,
  SYSTEM_DB_MIGRATE_USER_ID,
  userChanges,
  userProfileChanges,
  userProfiles,
  users,
} from '../index.ts';
import * as schema from '../schema/index.ts';

// iam's record tables, as its schema entry declares them: the source the descriptor is derived from
const exported: Record<string, unknown> = schema;
const recordTables = Object.values(exported).filter((value): value is PgTable => is(value, PgTable) && !isChangeTable(value));
const qualified = (table: PgTable) => `${getTableConfig(table).schema ?? 'public'}.${getTableConfig(table).name}`;

// The same rule migrate() and the request context apply to a user id
const LOWERCASE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('platform-shared-iam-data', () => {
  it('exports three distinct lowercase user ids', () => {
    const ids = [LOCAL_USER_ID, SYSTEM_DB_MIGRATE_USER_ID, SYSTEM_AUDIT_USER_ID];
    expect(ids.every((id) => LOWERCASE_UUID.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(3);
  });

  it('exports the iam tables and their change tables', () => {
    expect([users, userProfiles, apps, userChanges, userProfileChanges, appChanges].map((table) => getTableConfig(table).name)).toEqual([
      'users',
      'user_profiles',
      'apps',
      'user_changes',
      'user_profile_changes',
      'app_changes',
    ]);
    expect(getTableConfig(users).schema).toBe('iam');
  });

  it('describes its domain, dependencies, migration folder, groups, user-data tables, and matched columns', () => {
    expect(iamDomain.name).toBe('iam');
    expect(iamDomain.dependsOn).toEqual([]);
    expect(isAbsolute(iamDomain.migrations)).toBe(true);
    // Every role a table's grants name, and no other
    const granted = new Set(recordTables.flatMap((table) => Object.keys(tableRecord(table).grants)));
    expect(iamDomain.groups).toEqual([...granted].sort());
    const userData = recordTables.filter((table) => tableRecord(table).kind === 'user-data').map(qualified);
    expect(iamDomain.userDataTables).toEqual(userData.sort());
    // Which columns the matcher picks is its own tests' business; here every record table is covered, by text columns
    expect(iamDomain.matchedColumns.map((entry) => entry.table).sort()).toEqual(recordTables.map(qualified).sort());
    for (const entry of iamDomain.matchedColumns) {
      const table = recordTables.find((item) => qualified(item) === entry.table);
      const columns = Object.values(table === undefined ? {} : getTableColumns(table));
      for (const name of entry.columns) expect(columns.find((column) => column.name === name)?.getSQLType()).toBe('text');
    }
  });
});
