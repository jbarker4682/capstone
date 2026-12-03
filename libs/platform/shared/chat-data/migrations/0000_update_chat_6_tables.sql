CREATE SCHEMA "chat";
--> statement-breakpoint
CREATE TABLE "chat"."agent_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"turn_id" uuid NOT NULL,
	"step_number" integer NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"messages_sent" jsonb NOT NULL,
	"raw_reply" text,
	"tool_calls_requested" jsonb,
	"validation_outcome" text,
	"validation_errors" jsonb,
	"duration_ms" integer NOT NULL,
	"trace_id" text NOT NULL,
	"span_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by_user_id" uuid DEFAULT current_setting('ctx.user_id')::uuid NOT NULL,
	"created_by_app_id" text DEFAULT current_setting('ctx.app_id') NOT NULL,
	"created_by_app_version" text DEFAULT current_setting('ctx.app_version') NOT NULL,
	"created_by_db_role" text DEFAULT current_user NOT NULL,
	"owner_user_id" uuid DEFAULT current_setting('ctx.user_id')::uuid NOT NULL,
	CONSTRAINT "agent_steps_step_number_check" CHECK ("step_number" >= 1),
	CONSTRAINT "agent_steps_provider_check" CHECK (char_length("provider") >= 1),
	CONSTRAINT "agent_steps_validation_outcome_check" CHECK ("validation_outcome" IN ('valid', 'invalid', 'error', 'timeout')),
	CONSTRAINT "agent_steps_duration_ms_check" CHECK ("duration_ms" >= 0),
	CONSTRAINT "agent_steps_trace_id_check" CHECK ("trace_id" ~ '^[0-9a-f]{32}$'),
	CONSTRAINT "agent_steps_span_id_check" CHECK ("span_id" ~ '^[0-9a-f]{16}$')
);
--> statement-breakpoint
ALTER TABLE "chat"."agent_steps" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chat"."conversation_changes" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "chat"."conversation_changes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"conversation_id" uuid NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"before" jsonb,
	"after" jsonb NOT NULL,
	"trace_id" text NOT NULL,
	"span_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by_user_id" uuid DEFAULT current_setting('ctx.user_id')::uuid NOT NULL,
	"created_by_app_id" text DEFAULT current_setting('ctx.app_id') NOT NULL,
	"created_by_app_version" text DEFAULT current_setting('ctx.app_version') NOT NULL,
	"created_by_db_role" text DEFAULT current_user NOT NULL,
	CONSTRAINT "conversation_changes_kind_check" CHECK (kind IN ('created', 'updated', 'soft_deleted')),
	CONSTRAINT "conversation_changes_trace_id_check" CHECK (trace_id ~ '^[0-9a-f]{32}$'),
	CONSTRAINT "conversation_changes_span_id_check" CHECK (span_id ~ '^[0-9a-f]{16}$')
);
--> statement-breakpoint
ALTER TABLE "chat"."conversation_changes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chat"."conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"title_source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by_user_id" uuid DEFAULT current_setting('ctx.user_id')::uuid NOT NULL,
	"created_by_app_id" text DEFAULT current_setting('ctx.app_id') NOT NULL,
	"created_by_app_version" text DEFAULT current_setting('ctx.app_version') NOT NULL,
	"created_by_db_role" text DEFAULT current_user NOT NULL,
	"updated_at" timestamp with time zone,
	"updated_by_user_id" uuid,
	"updated_by_app_id" text,
	"updated_by_app_version" text,
	"updated_by_db_role" text,
	"deleted_at" timestamp with time zone,
	"deleted_by_user_id" uuid,
	"deleted_by_app_id" text,
	"deleted_by_app_version" text,
	"deleted_by_db_role" text,
	"owner_user_id" uuid DEFAULT current_setting('ctx.user_id')::uuid NOT NULL,
	CONSTRAINT "conversations_updated_all_or_none" CHECK ((updated_at IS NULL) = (updated_by_user_id IS NULL) AND (updated_at IS NULL) = (updated_by_app_id IS NULL) AND (updated_at IS NULL) = (updated_by_app_version IS NULL) AND (updated_at IS NULL) = (updated_by_db_role IS NULL)),
	CONSTRAINT "conversations_deleted_all_or_none" CHECK ((deleted_at IS NULL) = (deleted_by_user_id IS NULL) AND (deleted_at IS NULL) = (deleted_by_app_id IS NULL) AND (deleted_at IS NULL) = (deleted_by_app_version IS NULL) AND (deleted_at IS NULL) = (deleted_by_db_role IS NULL)),
	CONSTRAINT "conversations_title_check" CHECK (char_length(btrim("title")) BETWEEN 1 AND 80),
	CONSTRAINT "conversations_title_source_check" CHECK ("title_source" IN ('agent', 'prompt'))
);
--> statement-breakpoint
ALTER TABLE "chat"."conversations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chat"."tool_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_step_id" uuid NOT NULL,
	"turn_id" uuid NOT NULL,
	"tool_name" text NOT NULL,
	"arguments" jsonb NOT NULL,
	"outcome" text NOT NULL,
	"result_id" text,
	"error_code" text,
	"duration_ms" integer NOT NULL,
	"trace_id" text NOT NULL,
	"span_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by_user_id" uuid DEFAULT current_setting('ctx.user_id')::uuid NOT NULL,
	"created_by_app_id" text DEFAULT current_setting('ctx.app_id') NOT NULL,
	"created_by_app_version" text DEFAULT current_setting('ctx.app_version') NOT NULL,
	"created_by_db_role" text DEFAULT current_user NOT NULL,
	"owner_user_id" uuid DEFAULT current_setting('ctx.user_id')::uuid NOT NULL,
	CONSTRAINT "tool_calls_outcome_check" CHECK ("outcome" IN ('ok', 'refused', 'error')),
	CONSTRAINT "tool_calls_duration_ms_check" CHECK ("duration_ms" >= 0),
	CONSTRAINT "tool_calls_trace_id_check" CHECK ("trace_id" ~ '^[0-9a-f]{32}$'),
	CONSTRAINT "tool_calls_span_id_check" CHECK ("span_id" ~ '^[0-9a-f]{16}$')
);
--> statement-breakpoint
ALTER TABLE "chat"."tool_calls" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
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
CREATE TABLE "chat"."turn_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"turn_id" uuid NOT NULL,
	"result_id" text NOT NULL,
	"reason" text NOT NULL,
	"tool_result" jsonb NOT NULL,
	"fingerprint" text NOT NULL,
	"as_of" timestamp with time zone NOT NULL,
	"trace_id" text NOT NULL,
	"span_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by_user_id" uuid DEFAULT current_setting('ctx.user_id')::uuid NOT NULL,
	"created_by_app_id" text DEFAULT current_setting('ctx.app_id') NOT NULL,
	"created_by_app_version" text DEFAULT current_setting('ctx.app_version') NOT NULL,
	"created_by_db_role" text DEFAULT current_user NOT NULL,
	"owner_user_id" uuid DEFAULT current_setting('ctx.user_id')::uuid NOT NULL,
	CONSTRAINT "turn_results_turn_id_result_id_key" UNIQUE("turn_id","result_id"),
	CONSTRAINT "turn_results_reason_check" CHECK ("reason" IN ('answer')),
	CONSTRAINT "turn_results_fingerprint_check" CHECK ("fingerprint" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "turn_results_trace_id_check" CHECK ("trace_id" ~ '^[0-9a-f]{32}$'),
	CONSTRAINT "turn_results_span_id_check" CHECK ("span_id" ~ '^[0-9a-f]{16}$')
);
--> statement-breakpoint
ALTER TABLE "chat"."turn_results" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chat"."turns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"prompt" text NOT NULL,
	"status" text NOT NULL,
	"reason" text,
	"section_title" text,
	"presentation_plan" jsonb,
	"messages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"trace_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by_user_id" uuid DEFAULT current_setting('ctx.user_id')::uuid NOT NULL,
	"created_by_app_id" text DEFAULT current_setting('ctx.app_id') NOT NULL,
	"created_by_app_version" text DEFAULT current_setting('ctx.app_version') NOT NULL,
	"created_by_db_role" text DEFAULT current_user NOT NULL,
	"owner_user_id" uuid DEFAULT current_setting('ctx.user_id')::uuid NOT NULL,
	CONSTRAINT "turns_status_check" CHECK ("status" IN ('answered', 'refused', 'failed', 'timed_out', 'aborted')),
	CONSTRAINT "turns_trace_id_check" CHECK ("trace_id" ~ '^[0-9a-f]{32}$')
);
--> statement-breakpoint
ALTER TABLE "chat"."turns" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "chat"."agent_steps" ADD CONSTRAINT "agent_steps_turn_id_turns_id_fk" FOREIGN KEY ("turn_id") REFERENCES "chat"."turns"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat"."agent_steps" ADD CONSTRAINT "agent_steps_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat"."agent_steps" ADD CONSTRAINT "agent_steps_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat"."conversation_changes" ADD CONSTRAINT "conversation_changes_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "chat"."conversations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat"."conversation_changes" ADD CONSTRAINT "conversation_changes_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat"."conversation_changes" ADD CONSTRAINT "conversation_changes_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat"."conversations" ADD CONSTRAINT "conversations_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat"."conversations" ADD CONSTRAINT "conversations_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat"."conversations" ADD CONSTRAINT "conversations_deleted_by_user_id_users_id_fk" FOREIGN KEY ("deleted_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat"."conversations" ADD CONSTRAINT "conversations_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat"."tool_calls" ADD CONSTRAINT "tool_calls_agent_step_id_agent_steps_id_fk" FOREIGN KEY ("agent_step_id") REFERENCES "chat"."agent_steps"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat"."tool_calls" ADD CONSTRAINT "tool_calls_turn_id_turns_id_fk" FOREIGN KEY ("turn_id") REFERENCES "chat"."turns"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat"."tool_calls" ADD CONSTRAINT "tool_calls_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat"."tool_calls" ADD CONSTRAINT "tool_calls_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat"."turn_events" ADD CONSTRAINT "turn_events_turn_id_turns_id_fk" FOREIGN KEY ("turn_id") REFERENCES "chat"."turns"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat"."turn_events" ADD CONSTRAINT "turn_events_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat"."turn_events" ADD CONSTRAINT "turn_events_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat"."turn_results" ADD CONSTRAINT "turn_results_turn_id_turns_id_fk" FOREIGN KEY ("turn_id") REFERENCES "chat"."turns"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat"."turn_results" ADD CONSTRAINT "turn_results_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat"."turn_results" ADD CONSTRAINT "turn_results_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat"."turns" ADD CONSTRAINT "turns_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "chat"."conversations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat"."turns" ADD CONSTRAINT "turns_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat"."turns" ADD CONSTRAINT "turns_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_steps_created_at_idx" ON "chat"."agent_steps" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "agent_steps_owner_user_id_idx" ON "chat"."agent_steps" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "agent_steps_turn_id_idx" ON "chat"."agent_steps" USING btree ("turn_id");--> statement-breakpoint
CREATE INDEX "agent_steps_trace_id_idx" ON "chat"."agent_steps" USING btree ("trace_id");--> statement-breakpoint
CREATE INDEX "conversation_changes_created_at_idx" ON "chat"."conversation_changes" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "conversation_changes_conversation_id_idx" ON "chat"."conversation_changes" USING btree ("conversation_id");--> statement-breakpoint
CREATE INDEX "conversation_changes_trace_id_idx" ON "chat"."conversation_changes" USING btree ("trace_id");--> statement-breakpoint
CREATE INDEX "conversations_created_at_idx" ON "chat"."conversations" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "conversations_owner_user_id_idx" ON "chat"."conversations" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "tool_calls_created_at_idx" ON "chat"."tool_calls" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "tool_calls_owner_user_id_idx" ON "chat"."tool_calls" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "tool_calls_turn_id_idx" ON "chat"."tool_calls" USING btree ("turn_id");--> statement-breakpoint
CREATE INDEX "tool_calls_agent_step_id_idx" ON "chat"."tool_calls" USING btree ("agent_step_id");--> statement-breakpoint
CREATE INDEX "tool_calls_trace_id_idx" ON "chat"."tool_calls" USING btree ("trace_id");--> statement-breakpoint
CREATE INDEX "turn_events_created_at_idx" ON "chat"."turn_events" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "turn_events_owner_user_id_idx" ON "chat"."turn_events" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "turn_events_trace_id_idx" ON "chat"."turn_events" USING btree ("trace_id");--> statement-breakpoint
CREATE INDEX "turn_results_created_at_idx" ON "chat"."turn_results" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "turn_results_owner_user_id_idx" ON "chat"."turn_results" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "turn_results_trace_id_idx" ON "chat"."turn_results" USING btree ("trace_id");--> statement-breakpoint
CREATE INDEX "turns_created_at_idx" ON "chat"."turns" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "turns_owner_user_id_idx" ON "chat"."turns" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "turns_conversation_id_idx" ON "chat"."turns" USING btree ("conversation_id");--> statement-breakpoint
CREATE INDEX "turns_trace_id_idx" ON "chat"."turns" USING btree ("trace_id");--> statement-breakpoint
CREATE POLICY "read_accessible_non_deleted" ON "chat"."agent_steps" AS PERMISSIVE FOR SELECT TO "chat_wrtr_grp" USING (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "insert_own" ON "chat"."agent_steps" AS PERMISSIVE FOR INSERT TO "chat_wrtr_grp" WITH CHECK (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "audit_read_every_user" ON "chat"."agent_steps" AS PERMISSIVE FOR SELECT TO "audit_rdr_grp" USING (true);--> statement-breakpoint
CREATE POLICY "audit_read_every_user" ON "chat"."conversation_changes" AS PERMISSIVE FOR SELECT TO "audit_rdr_grp" USING (true);--> statement-breakpoint
CREATE POLICY "history_insert" ON "chat"."conversation_changes" AS PERMISSIVE FOR INSERT TO "db_mgrtr_grp" WITH CHECK (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "read_accessible_all" ON "chat"."conversations" AS PERMISSIVE FOR SELECT TO "chat_wrtr_grp" USING (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "insert_own" ON "chat"."conversations" AS PERMISSIVE FOR INSERT TO "chat_wrtr_grp" WITH CHECK (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "update_accessible" ON "chat"."conversations" AS PERMISSIVE FOR UPDATE TO "chat_wrtr_grp" USING (owner_user_id = current_setting('ctx.user_id')::uuid) WITH CHECK (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "audit_read_every_user" ON "chat"."conversations" AS PERMISSIVE FOR SELECT TO "audit_rdr_grp" USING (true);--> statement-breakpoint
CREATE POLICY "read_accessible_non_deleted" ON "chat"."tool_calls" AS PERMISSIVE FOR SELECT TO "chat_wrtr_grp" USING (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "insert_own" ON "chat"."tool_calls" AS PERMISSIVE FOR INSERT TO "chat_wrtr_grp" WITH CHECK (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "audit_read_every_user" ON "chat"."tool_calls" AS PERMISSIVE FOR SELECT TO "audit_rdr_grp" USING (true);--> statement-breakpoint
CREATE POLICY "read_accessible_non_deleted" ON "chat"."turn_events" AS PERMISSIVE FOR SELECT TO "chat_wrtr_grp" USING (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "insert_own" ON "chat"."turn_events" AS PERMISSIVE FOR INSERT TO "chat_wrtr_grp" WITH CHECK (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "audit_read_every_user" ON "chat"."turn_events" AS PERMISSIVE FOR SELECT TO "audit_rdr_grp" USING (true);--> statement-breakpoint
CREATE POLICY "read_accessible_non_deleted" ON "chat"."turn_results" AS PERMISSIVE FOR SELECT TO "chat_wrtr_grp" USING (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "insert_own" ON "chat"."turn_results" AS PERMISSIVE FOR INSERT TO "chat_wrtr_grp" WITH CHECK (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "audit_read_every_user" ON "chat"."turn_results" AS PERMISSIVE FOR SELECT TO "audit_rdr_grp" USING (true);--> statement-breakpoint
CREATE POLICY "read_accessible_non_deleted" ON "chat"."turns" AS PERMISSIVE FOR SELECT TO "chat_wrtr_grp" USING (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "insert_own" ON "chat"."turns" AS PERMISSIVE FOR INSERT TO "chat_wrtr_grp" WITH CHECK (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "audit_read_every_user" ON "chat"."turns" AS PERMISSIVE FOR SELECT TO "audit_rdr_grp" USING (true);

-- Helper objects, added by tools-schema (schema sync)
CREATE OR REPLACE FUNCTION "chat"."agent_steps_set_identity"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  NEW.created_at := now();
  NEW.created_by_user_id := current_setting('ctx.user_id')::uuid;
  NEW.created_by_app_id := current_setting('ctx.app_id');
  NEW.created_by_app_version := current_setting('ctx.app_version');
  NEW.created_by_db_role := current_user;
  RETURN NEW;
END
$$;
CREATE OR REPLACE FUNCTION "chat"."conversations_set_identity"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  NEW.created_at := now();
  NEW.created_by_user_id := current_setting('ctx.user_id')::uuid;
  NEW.created_by_app_id := current_setting('ctx.app_id');
  NEW.created_by_app_version := current_setting('ctx.app_version');
  NEW.created_by_db_role := current_user;
  NEW.updated_at := NULL;
  NEW.updated_by_user_id := NULL;
  NEW.updated_by_app_id := NULL;
  NEW.updated_by_app_version := NULL;
  NEW.updated_by_db_role := NULL;
  NEW.deleted_at := NULL;
  NEW.deleted_by_user_id := NULL;
  NEW.deleted_by_app_id := NULL;
  NEW.deleted_by_app_version := NULL;
  NEW.deleted_by_db_role := NULL;
  RETURN NEW;
END
$$;
CREATE OR REPLACE FUNCTION "chat"."conversations_set_updated"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF (NEW."title", NEW."title_source") IS DISTINCT FROM (OLD."title", OLD."title_source") THEN
    IF OLD.deleted_at IS NOT NULL THEN
      RAISE EXCEPTION 'changing a soft-deleted row of %.% is refused', TG_TABLE_SCHEMA, TG_TABLE_NAME
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    NEW.updated_at := clock_timestamp();
    NEW.updated_by_user_id := current_setting('ctx.user_id')::uuid;
    NEW.updated_by_app_id := current_setting('ctx.app_id');
    NEW.updated_by_app_version := current_setting('ctx.app_version');
    NEW.updated_by_db_role := current_user;
  ELSE
    NEW.updated_at := OLD.updated_at;
    NEW.updated_by_user_id := OLD.updated_by_user_id;
    NEW.updated_by_app_id := OLD.updated_by_app_id;
    NEW.updated_by_app_version := OLD.updated_by_app_version;
    NEW.updated_by_db_role := OLD.updated_by_db_role;
  END IF;
  RETURN NEW;
END
$$;
CREATE OR REPLACE FUNCTION "chat"."conversations_soft_delete"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF OLD.deleted_at IS NOT NULL THEN
    IF (NEW.deleted_at, NEW.deleted_by_user_id, NEW.deleted_by_app_id, NEW.deleted_by_app_version, NEW.deleted_by_db_role) IS DISTINCT FROM (OLD.deleted_at, OLD.deleted_by_user_id, OLD.deleted_by_app_id, OLD.deleted_by_app_version, OLD.deleted_by_db_role) THEN
      RAISE EXCEPTION 'changing a soft-deleted row of %.% is refused', TG_TABLE_SCHEMA, TG_TABLE_NAME
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  ELSIF NEW.deleted_at IS NOT NULL THEN
    NEW.deleted_at := clock_timestamp();
    NEW.deleted_by_user_id := current_setting('ctx.user_id')::uuid;
    NEW.deleted_by_app_id := current_setting('ctx.app_id');
    NEW.deleted_by_app_version := current_setting('ctx.app_version');
    NEW.deleted_by_db_role := current_user;
  ELSIF (NEW.deleted_at, NEW.deleted_by_user_id, NEW.deleted_by_app_id, NEW.deleted_by_app_version, NEW.deleted_by_db_role) IS DISTINCT FROM (OLD.deleted_at, OLD.deleted_by_user_id, OLD.deleted_by_app_id, OLD.deleted_by_app_version, OLD.deleted_by_db_role) THEN
    RAISE EXCEPTION 'setting deleted columns of %.% without deleted_at is refused', TG_TABLE_SCHEMA, TG_TABLE_NAME
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;
CREATE OR REPLACE FUNCTION "chat"."conversation_record_change"() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO "chat"."conversation_changes" ("conversation_id", owner_user_id, kind, before, after, trace_id, span_id, created_at, created_by_user_id, created_by_app_id, created_by_app_version, created_by_db_role)
      VALUES (NEW."id", NEW.owner_user_id, 'created', NULL, jsonb_build_object('id', NEW."id"::text, 'title', NEW."title"::text, 'title_source', NEW."title_source"::text, 'created_at', NEW."created_at"::text, 'created_by_user_id', NEW."created_by_user_id"::text, 'created_by_app_id', NEW."created_by_app_id"::text, 'created_by_app_version', NEW."created_by_app_version"::text, 'created_by_db_role', NEW."created_by_db_role"::text, 'updated_at', NEW."updated_at"::text, 'updated_by_user_id', NEW."updated_by_user_id"::text, 'updated_by_app_id', NEW."updated_by_app_id"::text, 'updated_by_app_version', NEW."updated_by_app_version"::text, 'updated_by_db_role', NEW."updated_by_db_role"::text, 'deleted_at', NEW."deleted_at"::text, 'deleted_by_user_id', NEW."deleted_by_user_id"::text, 'deleted_by_app_id', NEW."deleted_by_app_id"::text, 'deleted_by_app_version', NEW."deleted_by_app_version"::text, 'deleted_by_db_role', NEW."deleted_by_db_role"::text, 'owner_user_id', NEW."owner_user_id"::text), current_setting('ctx.trace_id'), NULLIF(current_setting('ctx.span_id', true), ''), NEW.created_at, NEW.created_by_user_id, NEW.created_by_app_id, NEW.created_by_app_version, coalesce(nullif(current_setting('role'), 'none'), session_user));
  ELSIF (NEW."id", NEW."owner_user_id", NEW."created_at", NEW."created_by_user_id", NEW."created_by_app_id", NEW."created_by_app_version", NEW."created_by_db_role") IS DISTINCT FROM (OLD."id", OLD."owner_user_id", OLD."created_at", OLD."created_by_user_id", OLD."created_by_app_id", OLD."created_by_app_version", OLD."created_by_db_role") THEN
    RAISE EXCEPTION 'changing a key or identity column of %.% is refused', TG_TABLE_SCHEMA, TG_TABLE_NAME
      USING ERRCODE = 'feature_not_supported';
  ELSIF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
    INSERT INTO "chat"."conversation_changes" ("conversation_id", owner_user_id, kind, before, after, trace_id, span_id, created_at, created_by_user_id, created_by_app_id, created_by_app_version, created_by_db_role)
      VALUES (NEW."id", NEW.owner_user_id, 'soft_deleted', jsonb_build_object('id', OLD."id"::text, 'title', OLD."title"::text, 'title_source', OLD."title_source"::text, 'created_at', OLD."created_at"::text, 'created_by_user_id', OLD."created_by_user_id"::text, 'created_by_app_id', OLD."created_by_app_id"::text, 'created_by_app_version', OLD."created_by_app_version"::text, 'created_by_db_role', OLD."created_by_db_role"::text, 'updated_at', OLD."updated_at"::text, 'updated_by_user_id', OLD."updated_by_user_id"::text, 'updated_by_app_id', OLD."updated_by_app_id"::text, 'updated_by_app_version', OLD."updated_by_app_version"::text, 'updated_by_db_role', OLD."updated_by_db_role"::text, 'deleted_at', OLD."deleted_at"::text, 'deleted_by_user_id', OLD."deleted_by_user_id"::text, 'deleted_by_app_id', OLD."deleted_by_app_id"::text, 'deleted_by_app_version', OLD."deleted_by_app_version"::text, 'deleted_by_db_role', OLD."deleted_by_db_role"::text, 'owner_user_id', OLD."owner_user_id"::text), jsonb_build_object('id', NEW."id"::text, 'title', NEW."title"::text, 'title_source', NEW."title_source"::text, 'created_at', NEW."created_at"::text, 'created_by_user_id', NEW."created_by_user_id"::text, 'created_by_app_id', NEW."created_by_app_id"::text, 'created_by_app_version', NEW."created_by_app_version"::text, 'created_by_db_role', NEW."created_by_db_role"::text, 'updated_at', NEW."updated_at"::text, 'updated_by_user_id', NEW."updated_by_user_id"::text, 'updated_by_app_id', NEW."updated_by_app_id"::text, 'updated_by_app_version', NEW."updated_by_app_version"::text, 'updated_by_db_role', NEW."updated_by_db_role"::text, 'deleted_at', NEW."deleted_at"::text, 'deleted_by_user_id', NEW."deleted_by_user_id"::text, 'deleted_by_app_id', NEW."deleted_by_app_id"::text, 'deleted_by_app_version', NEW."deleted_by_app_version"::text, 'deleted_by_db_role', NEW."deleted_by_db_role"::text, 'owner_user_id', NEW."owner_user_id"::text), current_setting('ctx.trace_id'), NULLIF(current_setting('ctx.span_id', true), ''), NEW.deleted_at, NEW.deleted_by_user_id, NEW.deleted_by_app_id, NEW.deleted_by_app_version, coalesce(nullif(current_setting('role'), 'none'), session_user));
  ELSIF (NEW."title", NEW."title_source") IS DISTINCT FROM (OLD."title", OLD."title_source") THEN
    INSERT INTO "chat"."conversation_changes" ("conversation_id", owner_user_id, kind, before, after, trace_id, span_id, created_at, created_by_user_id, created_by_app_id, created_by_app_version, created_by_db_role)
      VALUES (NEW."id", NEW.owner_user_id, 'updated', jsonb_build_object('id', OLD."id"::text, 'title', OLD."title"::text, 'title_source', OLD."title_source"::text, 'created_at', OLD."created_at"::text, 'created_by_user_id', OLD."created_by_user_id"::text, 'created_by_app_id', OLD."created_by_app_id"::text, 'created_by_app_version', OLD."created_by_app_version"::text, 'created_by_db_role', OLD."created_by_db_role"::text, 'updated_at', OLD."updated_at"::text, 'updated_by_user_id', OLD."updated_by_user_id"::text, 'updated_by_app_id', OLD."updated_by_app_id"::text, 'updated_by_app_version', OLD."updated_by_app_version"::text, 'updated_by_db_role', OLD."updated_by_db_role"::text, 'deleted_at', OLD."deleted_at"::text, 'deleted_by_user_id', OLD."deleted_by_user_id"::text, 'deleted_by_app_id', OLD."deleted_by_app_id"::text, 'deleted_by_app_version', OLD."deleted_by_app_version"::text, 'deleted_by_db_role', OLD."deleted_by_db_role"::text, 'owner_user_id', OLD."owner_user_id"::text), jsonb_build_object('id', NEW."id"::text, 'title', NEW."title"::text, 'title_source', NEW."title_source"::text, 'created_at', NEW."created_at"::text, 'created_by_user_id', NEW."created_by_user_id"::text, 'created_by_app_id', NEW."created_by_app_id"::text, 'created_by_app_version', NEW."created_by_app_version"::text, 'created_by_db_role', NEW."created_by_db_role"::text, 'updated_at', NEW."updated_at"::text, 'updated_by_user_id', NEW."updated_by_user_id"::text, 'updated_by_app_id', NEW."updated_by_app_id"::text, 'updated_by_app_version', NEW."updated_by_app_version"::text, 'updated_by_db_role', NEW."updated_by_db_role"::text, 'deleted_at', NEW."deleted_at"::text, 'deleted_by_user_id', NEW."deleted_by_user_id"::text, 'deleted_by_app_id', NEW."deleted_by_app_id"::text, 'deleted_by_app_version', NEW."deleted_by_app_version"::text, 'deleted_by_db_role', NEW."deleted_by_db_role"::text, 'owner_user_id', NEW."owner_user_id"::text), current_setting('ctx.trace_id'), NULLIF(current_setting('ctx.span_id', true), ''), NEW.updated_at, NEW.updated_by_user_id, NEW.updated_by_app_id, NEW.updated_by_app_version, coalesce(nullif(current_setting('role'), 'none'), session_user));
  END IF;
  RETURN NULL;
END
$$;
CREATE OR REPLACE FUNCTION "chat"."tool_calls_set_identity"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  NEW.created_at := now();
  NEW.created_by_user_id := current_setting('ctx.user_id')::uuid;
  NEW.created_by_app_id := current_setting('ctx.app_id');
  NEW.created_by_app_version := current_setting('ctx.app_version');
  NEW.created_by_db_role := current_user;
  RETURN NEW;
END
$$;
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
CREATE OR REPLACE FUNCTION "chat"."turn_results_set_identity"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  NEW.created_at := now();
  NEW.created_by_user_id := current_setting('ctx.user_id')::uuid;
  NEW.created_by_app_id := current_setting('ctx.app_id');
  NEW.created_by_app_version := current_setting('ctx.app_version');
  NEW.created_by_db_role := current_user;
  RETURN NEW;
END
$$;
CREATE OR REPLACE FUNCTION "chat"."turns_set_identity"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  NEW.created_at := now();
  NEW.created_by_user_id := current_setting('ctx.user_id')::uuid;
  NEW.created_by_app_id := current_setting('ctx.app_id');
  NEW.created_by_app_version := current_setting('ctx.app_version');
  NEW.created_by_db_role := current_user;
  RETURN NEW;
END
$$;
CREATE OR REPLACE TRIGGER set_identity BEFORE INSERT ON "chat"."agent_steps" FOR EACH ROW EXECUTE FUNCTION "chat"."agent_steps_set_identity"();
CREATE OR REPLACE TRIGGER refuse_change BEFORE UPDATE OR DELETE ON "chat"."agent_steps" FOR EACH ROW EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER refuse_truncate BEFORE TRUNCATE ON "chat"."agent_steps" FOR EACH STATEMENT EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER refuse_change BEFORE UPDATE OR DELETE ON "chat"."conversation_changes" FOR EACH ROW EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER refuse_truncate BEFORE TRUNCATE ON "chat"."conversation_changes" FOR EACH STATEMENT EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER set_identity BEFORE INSERT ON "chat"."conversations" FOR EACH ROW EXECUTE FUNCTION "chat"."conversations_set_identity"();
CREATE OR REPLACE TRIGGER set_updated BEFORE UPDATE ON "chat"."conversations" FOR EACH ROW EXECUTE FUNCTION "chat"."conversations_set_updated"();
CREATE OR REPLACE TRIGGER soft_delete BEFORE UPDATE ON "chat"."conversations" FOR EACH ROW EXECUTE FUNCTION "chat"."conversations_soft_delete"();
CREATE OR REPLACE TRIGGER refuse_delete BEFORE DELETE ON "chat"."conversations" FOR EACH ROW EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER refuse_truncate BEFORE TRUNCATE ON "chat"."conversations" FOR EACH STATEMENT EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER record_change AFTER INSERT OR UPDATE ON "chat"."conversations" FOR EACH ROW EXECUTE FUNCTION "chat"."conversation_record_change"();
CREATE OR REPLACE TRIGGER set_identity BEFORE INSERT ON "chat"."tool_calls" FOR EACH ROW EXECUTE FUNCTION "chat"."tool_calls_set_identity"();
CREATE OR REPLACE TRIGGER refuse_change BEFORE UPDATE OR DELETE ON "chat"."tool_calls" FOR EACH ROW EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER refuse_truncate BEFORE TRUNCATE ON "chat"."tool_calls" FOR EACH STATEMENT EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER set_identity BEFORE INSERT ON "chat"."turn_events" FOR EACH ROW EXECUTE FUNCTION "chat"."turn_events_set_identity"();
CREATE OR REPLACE TRIGGER refuse_change BEFORE UPDATE OR DELETE ON "chat"."turn_events" FOR EACH ROW EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER refuse_truncate BEFORE TRUNCATE ON "chat"."turn_events" FOR EACH STATEMENT EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER set_identity BEFORE INSERT ON "chat"."turn_results" FOR EACH ROW EXECUTE FUNCTION "chat"."turn_results_set_identity"();
CREATE OR REPLACE TRIGGER refuse_change BEFORE UPDATE OR DELETE ON "chat"."turn_results" FOR EACH ROW EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER refuse_truncate BEFORE TRUNCATE ON "chat"."turn_results" FOR EACH STATEMENT EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER set_identity BEFORE INSERT ON "chat"."turns" FOR EACH ROW EXECUTE FUNCTION "chat"."turns_set_identity"();
CREATE OR REPLACE TRIGGER refuse_change BEFORE UPDATE OR DELETE ON "chat"."turns" FOR EACH ROW EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER refuse_truncate BEFORE TRUNCATE ON "chat"."turns" FOR EACH STATEMENT EXECUTE FUNCTION sys.refuse_change();
ALTER TABLE "chat"."agent_steps" FORCE ROW LEVEL SECURITY;
GRANT SELECT ON "chat"."agent_steps" TO "chat_wrtr_grp";
GRANT INSERT ("id") ON "chat"."agent_steps" TO "chat_wrtr_grp";
GRANT INSERT ("turn_id") ON "chat"."agent_steps" TO "chat_wrtr_grp";
GRANT INSERT ("step_number") ON "chat"."agent_steps" TO "chat_wrtr_grp";
GRANT INSERT ("provider") ON "chat"."agent_steps" TO "chat_wrtr_grp";
GRANT INSERT ("model") ON "chat"."agent_steps" TO "chat_wrtr_grp";
GRANT INSERT ("messages_sent") ON "chat"."agent_steps" TO "chat_wrtr_grp";
GRANT INSERT ("raw_reply") ON "chat"."agent_steps" TO "chat_wrtr_grp";
GRANT INSERT ("tool_calls_requested") ON "chat"."agent_steps" TO "chat_wrtr_grp";
GRANT INSERT ("validation_outcome") ON "chat"."agent_steps" TO "chat_wrtr_grp";
GRANT INSERT ("validation_errors") ON "chat"."agent_steps" TO "chat_wrtr_grp";
GRANT INSERT ("duration_ms") ON "chat"."agent_steps" TO "chat_wrtr_grp";
GRANT INSERT ("trace_id") ON "chat"."agent_steps" TO "chat_wrtr_grp";
GRANT INSERT ("span_id") ON "chat"."agent_steps" TO "chat_wrtr_grp";
GRANT SELECT ON "chat"."agent_steps" TO "audit_rdr_grp";
ALTER TABLE "chat"."conversation_changes" FORCE ROW LEVEL SECURITY;
GRANT SELECT ON "chat"."conversation_changes" TO "audit_rdr_grp";
ALTER TABLE "chat"."conversations" FORCE ROW LEVEL SECURITY;
GRANT SELECT ON "chat"."conversations" TO "chat_wrtr_grp";
GRANT INSERT ("id") ON "chat"."conversations" TO "chat_wrtr_grp";
GRANT INSERT ("title") ON "chat"."conversations" TO "chat_wrtr_grp";
GRANT INSERT ("title_source") ON "chat"."conversations" TO "chat_wrtr_grp";
GRANT UPDATE ("deleted_at") ON "chat"."conversations" TO "chat_wrtr_grp";
GRANT SELECT ON "chat"."conversations" TO "audit_rdr_grp";
ALTER TABLE "chat"."tool_calls" FORCE ROW LEVEL SECURITY;
GRANT SELECT ON "chat"."tool_calls" TO "chat_wrtr_grp";
GRANT INSERT ("id") ON "chat"."tool_calls" TO "chat_wrtr_grp";
GRANT INSERT ("agent_step_id") ON "chat"."tool_calls" TO "chat_wrtr_grp";
GRANT INSERT ("turn_id") ON "chat"."tool_calls" TO "chat_wrtr_grp";
GRANT INSERT ("tool_name") ON "chat"."tool_calls" TO "chat_wrtr_grp";
GRANT INSERT ("arguments") ON "chat"."tool_calls" TO "chat_wrtr_grp";
GRANT INSERT ("outcome") ON "chat"."tool_calls" TO "chat_wrtr_grp";
GRANT INSERT ("result_id") ON "chat"."tool_calls" TO "chat_wrtr_grp";
GRANT INSERT ("error_code") ON "chat"."tool_calls" TO "chat_wrtr_grp";
GRANT INSERT ("duration_ms") ON "chat"."tool_calls" TO "chat_wrtr_grp";
GRANT INSERT ("trace_id") ON "chat"."tool_calls" TO "chat_wrtr_grp";
GRANT INSERT ("span_id") ON "chat"."tool_calls" TO "chat_wrtr_grp";
GRANT SELECT ON "chat"."tool_calls" TO "audit_rdr_grp";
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
ALTER TABLE "chat"."turn_results" FORCE ROW LEVEL SECURITY;
GRANT SELECT ON "chat"."turn_results" TO "chat_wrtr_grp";
GRANT INSERT ("id") ON "chat"."turn_results" TO "chat_wrtr_grp";
GRANT INSERT ("turn_id") ON "chat"."turn_results" TO "chat_wrtr_grp";
GRANT INSERT ("result_id") ON "chat"."turn_results" TO "chat_wrtr_grp";
GRANT INSERT ("reason") ON "chat"."turn_results" TO "chat_wrtr_grp";
GRANT INSERT ("tool_result") ON "chat"."turn_results" TO "chat_wrtr_grp";
GRANT INSERT ("fingerprint") ON "chat"."turn_results" TO "chat_wrtr_grp";
GRANT INSERT ("as_of") ON "chat"."turn_results" TO "chat_wrtr_grp";
GRANT INSERT ("trace_id") ON "chat"."turn_results" TO "chat_wrtr_grp";
GRANT INSERT ("span_id") ON "chat"."turn_results" TO "chat_wrtr_grp";
GRANT SELECT ON "chat"."turn_results" TO "audit_rdr_grp";
ALTER TABLE "chat"."turns" FORCE ROW LEVEL SECURITY;
GRANT SELECT ON "chat"."turns" TO "chat_wrtr_grp";
GRANT INSERT ("id") ON "chat"."turns" TO "chat_wrtr_grp";
GRANT INSERT ("conversation_id") ON "chat"."turns" TO "chat_wrtr_grp";
GRANT INSERT ("prompt") ON "chat"."turns" TO "chat_wrtr_grp";
GRANT INSERT ("status") ON "chat"."turns" TO "chat_wrtr_grp";
GRANT INSERT ("reason") ON "chat"."turns" TO "chat_wrtr_grp";
GRANT INSERT ("section_title") ON "chat"."turns" TO "chat_wrtr_grp";
GRANT INSERT ("presentation_plan") ON "chat"."turns" TO "chat_wrtr_grp";
GRANT INSERT ("messages") ON "chat"."turns" TO "chat_wrtr_grp";
GRANT INSERT ("trace_id") ON "chat"."turns" TO "chat_wrtr_grp";
GRANT SELECT ON "chat"."turns" TO "audit_rdr_grp";
GRANT SELECT ("deleted_at") ON "iam"."apps" TO "chat_wrtr_grp";
GRANT SELECT ("id") ON "iam"."apps" TO "chat_wrtr_grp";
GRANT SELECT ("deleted_at") ON "iam"."users" TO "chat_wrtr_grp";
GRANT SELECT ("id") ON "iam"."users" TO "chat_wrtr_grp";
GRANT SELECT ("kind") ON "iam"."users" TO "chat_wrtr_grp";
GRANT USAGE ON SCHEMA "chat" TO "audit_rdr_grp";
GRANT USAGE ON SCHEMA "chat" TO "chat_wrtr_grp";
GRANT USAGE ON SCHEMA "iam" TO "chat_wrtr_grp";
