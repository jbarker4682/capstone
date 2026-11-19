-- Seed row for iam, written by hand (schema add-sql). withDataContext refuses an app that isn't here, and
-- platform-data-mcp-app reads fin for the signed user (spec 012 T012). Identity columns and the change row are filled
-- by the triggers from the migration job's context.
INSERT INTO "iam"."apps" ("id", "description") VALUES
  ('platform-data-mcp-app', 'Read-only data tools for the chat agent');
