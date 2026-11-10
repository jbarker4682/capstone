import { isAbsolute } from 'node:path';
import { getTableConfig } from 'drizzle-orm/pg-core';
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
    expect(iamDomain.groups).toEqual(['audit_reader', 'fin_reader', 'fin_writer']);
    expect(iamDomain.userDataTables).toEqual([]);
    expect(iamDomain.matchedColumns).toEqual([
      { table: 'iam.apps', columns: ['description'] },
      { table: 'iam.user_profiles', columns: ['display_name'] },
      { table: 'iam.users', columns: ['kind', 'system_name'] },
    ]);
  });
});
