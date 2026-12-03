-- The iam profiles and apps, written by hand (schema add-sql). The ids match src/ids.ts and the values data-model.md
-- (spec 014) "Predefined Users & Persona Seeds". The role and title rows come from the migration before this one, so
-- the role_id and title_id references find them. Identity columns and change rows are filled by the triggers from the
-- migration job's context (SYSTEM_DB_MIGRATE_USER_ID and the run's trace id).
INSERT INTO "iam"."user_profiles" ("user_id", "display_name", "login", "role_id", "title_id", "first_name", "last_name") VALUES
  ('00000000-0000-4000-8000-000000000001', 'Migration job', 'system.db-migrate', 'system', 'service_account', NULL, NULL),
  ('00000000-0000-4000-8000-000000000002', 'Audit export', 'system.audit', 'system', 'service_account', NULL, NULL),
  ('00000000-0000-4000-8000-000000000100', 'Local developer', 'local.developer', 'member', 'developer', 'Local', 'Developer'),
  ('00000000-0000-4000-8000-000000000101', 'Avery Collins', 'avery.collins', 'member', 'ceo', 'Avery', 'Collins'),
  ('00000000-0000-4000-8000-000000000102', 'Jordan Patel', 'jordan.patel', 'member', 'business_manager', 'Jordan', 'Patel'),
  ('00000000-0000-4000-8000-000000000103', 'Riley Morgan', 'riley.morgan', 'auditor', 'auditor', 'Riley', 'Morgan');
--> statement-breakpoint
-- withDataContext refuses an app that isn't here; platform-data-mcp-app reads fin for the signed user (spec 012 T012)
INSERT INTO "iam"."apps" ("id", "description") VALUES
  ('platform-db-migrate-app', 'Bootstraps tenants and applies every domain''s migrations'),
  ('platform-chat-app', 'The agent chat service'),
  ('platform-audit-app', 'Exports audit trails'),
  ('platform-data-mcp-app', 'Read-only data tools for the chat agent');
