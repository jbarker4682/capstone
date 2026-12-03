-- The iam users, written by hand (schema add-sql). The ids match src/ids.ts and the personas data-model.md (spec 014)
-- "Predefined Users & Persona Seeds". They come before the migration that creates the lookups, whose rows the
-- migration job writes as SYSTEM_DB_MIGRATE_USER_ID, a reference to this table. Identity columns and change rows are
-- filled by the triggers from the migration job's context (SYSTEM_DB_MIGRATE_USER_ID and the run's trace id).
INSERT INTO "iam"."users" ("id", "kind", "system_name") VALUES
  ('00000000-0000-4000-8000-000000000001', 'system', 'db-migrate'),
  ('00000000-0000-4000-8000-000000000002', 'system', 'audit'),
  ('00000000-0000-4000-8000-000000000100', 'person', NULL),
  ('00000000-0000-4000-8000-000000000101', 'person', NULL),
  ('00000000-0000-4000-8000-000000000102', 'person', NULL),
  ('00000000-0000-4000-8000-000000000103', 'person', NULL);
