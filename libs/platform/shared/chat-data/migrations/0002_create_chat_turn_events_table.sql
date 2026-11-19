CREATE TABLE "chat"."turn_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"turn_id" uuid NOT NULL,
	"component_id" text NOT NULL,
	"kind" text NOT NULL,
	"action_name" text NOT NULL,
	"payload" jsonb,
	"trace_id" text NOT NULL,
	"span_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by_user_id" uuid DEFAULT current_setting('ctx.user_id')::uuid NOT NULL,
	"created_by_app_id" text DEFAULT current_setting('ctx.app_id') NOT NULL,
	"created_by_app_version" text DEFAULT current_setting('ctx.app_version') NOT NULL,
	"created_by_db_role" text DEFAULT current_user NOT NULL,
	"owner_user_id" uuid DEFAULT current_setting('ctx.user_id')::uuid NOT NULL,
	CONSTRAINT "turn_events_turn_id_component_id_key" UNIQUE("turn_id","component_id"),
	CONSTRAINT "turn_events_kind_check" CHECK ("kind" IN ('submitted', 'cancelled')),
	CONSTRAINT "turn_events_trace_id_check" CHECK ("trace_id" ~ '^[0-9a-f]{32}$'),
	CONSTRAINT "turn_events_span_id_check" CHECK ("span_id" ~ '^[0-9a-f]{16}$')
);
--> statement-breakpoint
ALTER TABLE "chat"."turn_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "chat"."turn_events" ADD CONSTRAINT "turn_events_turn_id_turns_id_fk" FOREIGN KEY ("turn_id") REFERENCES "chat"."turns"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat"."turn_events" ADD CONSTRAINT "turn_events_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat"."turn_events" ADD CONSTRAINT "turn_events_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "turn_events_created_at_idx" ON "chat"."turn_events" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "turn_events_owner_user_id_idx" ON "chat"."turn_events" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "turn_events_trace_id_idx" ON "chat"."turn_events" USING btree ("trace_id");--> statement-breakpoint
CREATE INDEX "turn_events_component_id_trgm" ON "chat"."turn_events" USING gin ("component_id" sys.gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "turn_events_kind_trgm" ON "chat"."turn_events" USING gin ("kind" sys.gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "turn_events_action_name_trgm" ON "chat"."turn_events" USING gin ("action_name" sys.gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "turn_events_trace_id_trgm" ON "chat"."turn_events" USING gin ("trace_id" sys.gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "turn_events_span_id_trgm" ON "chat"."turn_events" USING gin ("span_id" sys.gin_trgm_ops);--> statement-breakpoint
CREATE POLICY "read_accessible_non_deleted" ON "chat"."turn_events" AS PERMISSIVE FOR SELECT TO "chat_wrtr_grp" USING (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "insert_own" ON "chat"."turn_events" AS PERMISSIVE FOR INSERT TO "chat_wrtr_grp" WITH CHECK (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "audit_read_every_user" ON "chat"."turn_events" AS PERMISSIVE FOR SELECT TO "audit_rdr_grp" USING (true);

-- Helper objects, added by tools-schema (schema sync)
CREATE OR REPLACE FUNCTION "chat"."turn_events_set_identity"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  NEW.created_at := now();
  NEW.created_by_user_id := current_setting('ctx.user_id')::uuid;
  NEW.created_by_app_id := current_setting('ctx.app_id');
  NEW.created_by_app_version := current_setting('ctx.app_version');
  NEW.created_by_db_role := current_user;
  RETURN NEW;
END
$$;
CREATE OR REPLACE TRIGGER set_identity BEFORE INSERT ON "chat"."turn_events" FOR EACH ROW EXECUTE FUNCTION "chat"."turn_events_set_identity"();
CREATE OR REPLACE TRIGGER refuse_change BEFORE UPDATE OR DELETE ON "chat"."turn_events" FOR EACH ROW EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER refuse_truncate BEFORE TRUNCATE ON "chat"."turn_events" FOR EACH STATEMENT EXECUTE FUNCTION sys.refuse_change();
ALTER TABLE "chat"."turn_events" FORCE ROW LEVEL SECURITY;
GRANT SELECT ON "chat"."turn_events" TO "chat_wrtr_grp";
GRANT INSERT ("id") ON "chat"."turn_events" TO "chat_wrtr_grp";
GRANT INSERT ("turn_id") ON "chat"."turn_events" TO "chat_wrtr_grp";
GRANT INSERT ("component_id") ON "chat"."turn_events" TO "chat_wrtr_grp";
GRANT INSERT ("kind") ON "chat"."turn_events" TO "chat_wrtr_grp";
GRANT INSERT ("action_name") ON "chat"."turn_events" TO "chat_wrtr_grp";
GRANT INSERT ("payload") ON "chat"."turn_events" TO "chat_wrtr_grp";
GRANT INSERT ("trace_id") ON "chat"."turn_events" TO "chat_wrtr_grp";
GRANT INSERT ("span_id") ON "chat"."turn_events" TO "chat_wrtr_grp";
GRANT SELECT ON "chat"."turn_events" TO "audit_rdr_grp";
