// Fixed ids, inserted by the iam seed migration (migrations/0001_seed_users_profiles_and_apps.sql); the install functional
// test checks that the rows exist with these ids
/** The local developer's user, the owner of the sample expenses. */
export const LOCAL_USER_ID = '00000000-0000-4000-8000-000000000100';
/** The system user the migration job acts as (`system_name` `db-migrate`). */
export const SYSTEM_DB_MIGRATE_USER_ID = '00000000-0000-4000-8000-000000000001';
/** The system user the audit export acts as (`system_name` `audit`). */
export const SYSTEM_AUDIT_USER_ID = '00000000-0000-4000-8000-000000000002';
