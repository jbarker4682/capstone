-- Seed rows for iam, written by hand (schema add-sql). The ids match src/ids.ts. Identity columns and change rows
-- are filled by the triggers from the migration job's context (SYSTEM_DB_MIGRATE_USER_ID and the run's trace id).
INSERT INTO "iam"."users" ("id", "kind", "system_name") VALUES
  ('00000000-0000-4000-8000-000000000001', 'system', 'db-migrate'),
  ('00000000-0000-4000-8000-000000000002', 'system', 'audit'),
  ('00000000-0000-4000-8000-000000000100', 'person', NULL);
--> statement-breakpoint
-- The names references to these users show (data-model.md "iam.user_profiles")
INSERT INTO "iam"."user_profiles" ("user_id", "display_name") VALUES
  ('00000000-0000-4000-8000-000000000001', 'Migration job'),
  ('00000000-0000-4000-8000-000000000002', 'Audit export'),
  ('00000000-0000-4000-8000-000000000100', 'Local developer');
--> statement-breakpoint
INSERT INTO "iam"."apps" ("id", "description") VALUES
  ('platform-db-migrate-app', 'Bootstraps tenants and applies every domain''s migrations'),
  ('platform-chat-app', 'The agent chat service'),
  ('platform-audit-app', 'Exports audit trails');
--> statement-breakpoint
-- sys is created by the bootstrap and sys.schema_migrations by migrate(), so no schema module defines them; the
-- auditor reads the migration history too (contracts/roles.md)
GRANT USAGE ON SCHEMA "sys" TO "audit_reader";
--> statement-breakpoint
GRANT SELECT ON "sys"."schema_migrations" TO "audit_reader";
