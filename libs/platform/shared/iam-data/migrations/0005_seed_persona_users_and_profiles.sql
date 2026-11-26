-- The demo personas and the profile backfill for spec 014, written by hand (schema add-sql). The ids match src/ids.ts
-- and the values data-model.md "Predefined Users & Persona Seeds". The role and title rows come from the migration
-- before this one, so the role_id and title_id references find them. Identity columns and change rows are filled by
-- the triggers from the migration job's context (SYSTEM_DB_MIGRATE_USER_ID and the run's trace id).
INSERT INTO "iam"."users" ("id", "kind") VALUES
  ('00000000-0000-4000-8000-000000000101', 'person'),
  ('00000000-0000-4000-8000-000000000102', 'person'),
  ('00000000-0000-4000-8000-000000000103', 'person');
--> statement-breakpoint
-- The profiles 0001 inserted gain a login, a role and a title; the next migration makes them required, so a profile
-- left without one stops it
UPDATE "iam"."user_profiles" SET "login" = 'system.db-migrate', "role_id" = 'system', "title_id" = 'service_account'
  WHERE "user_id" = '00000000-0000-4000-8000-000000000001';
--> statement-breakpoint
UPDATE "iam"."user_profiles" SET "login" = 'system.audit', "role_id" = 'system', "title_id" = 'service_account'
  WHERE "user_id" = '00000000-0000-4000-8000-000000000002';
--> statement-breakpoint
UPDATE "iam"."user_profiles"
  SET "login" = 'local.developer', "role_id" = 'member', "title_id" = 'developer', "first_name" = 'Local', "last_name" = 'Developer'
  WHERE "user_id" = '00000000-0000-4000-8000-000000000100';
--> statement-breakpoint
INSERT INTO "iam"."user_profiles" ("user_id", "display_name", "login", "role_id", "title_id", "first_name", "last_name") VALUES
  ('00000000-0000-4000-8000-000000000101', 'Avery Collins', 'avery.collins', 'member', 'ceo', 'Avery', 'Collins'),
  ('00000000-0000-4000-8000-000000000102', 'Jordan Patel', 'jordan.patel', 'member', 'business_manager', 'Jordan', 'Patel'),
  ('00000000-0000-4000-8000-000000000103', 'Riley Morgan', 'riley.morgan', 'auditor', 'auditor', 'Riley', 'Morgan');
