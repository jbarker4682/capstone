// Fixed ids, inserted by the iam seed migrations (migrations/0001_seed_users_profiles_and_apps.sql, and the persona
// migration migrations/0005_seed_persona_users_and_profiles.sql for the demo personas); the install functional test
// checks that the rows exist with these ids
/** The local developer's user, the owner of the sample expenses. */
export const LOCAL_USER_ID = '00000000-0000-4000-8000-000000000100';
/** The system user the migration job acts as (`system_name` `db-migrate`). */
export const SYSTEM_DB_MIGRATE_USER_ID = '00000000-0000-4000-8000-000000000001';
/** The system user the audit export acts as (`system_name` `audit`). */
export const SYSTEM_AUDIT_USER_ID = '00000000-0000-4000-8000-000000000002';
/** The demo persona `avery.collins`, CEO (spec 014). */
export const DEMO_CEO_USER_ID = '00000000-0000-4000-8000-000000000101';
/** The demo persona `jordan.patel`, Business Manager (spec 014). */
export const DEMO_MANAGER_USER_ID = '00000000-0000-4000-8000-000000000102';
/** The demo persona `riley.morgan`, Auditor (spec 014). */
export const DEMO_AUDITOR_USER_ID = '00000000-0000-4000-8000-000000000103';
