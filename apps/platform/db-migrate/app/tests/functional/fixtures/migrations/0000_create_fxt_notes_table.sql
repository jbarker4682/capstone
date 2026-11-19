CREATE SCHEMA "fxt";
--> statement-breakpoint
CREATE TABLE "fxt"."note_changes" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "fxt"."note_changes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"note_id" bigint NOT NULL,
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
	CONSTRAINT "note_changes_kind_check" CHECK (kind IN ('created', 'updated', 'soft_deleted')),
	CONSTRAINT "note_changes_trace_id_check" CHECK (trace_id ~ '^[0-9a-f]{32}$'),
	CONSTRAINT "note_changes_span_id_check" CHECK (span_id ~ '^[0-9a-f]{16}$')
);
--> statement-breakpoint
ALTER TABLE "fxt"."note_changes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "fxt"."notes" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "fxt"."notes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"body" text NOT NULL,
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
	CONSTRAINT "notes_updated_all_or_none" CHECK ((updated_at IS NULL) = (updated_by_user_id IS NULL) AND (updated_at IS NULL) = (updated_by_app_id IS NULL) AND (updated_at IS NULL) = (updated_by_app_version IS NULL) AND (updated_at IS NULL) = (updated_by_db_role IS NULL)),
	CONSTRAINT "notes_deleted_all_or_none" CHECK ((deleted_at IS NULL) = (deleted_by_user_id IS NULL) AND (deleted_at IS NULL) = (deleted_by_app_id IS NULL) AND (deleted_at IS NULL) = (deleted_by_app_version IS NULL) AND (deleted_at IS NULL) = (deleted_by_db_role IS NULL))
);
--> statement-breakpoint
ALTER TABLE "fxt"."notes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fxt"."note_changes" ADD CONSTRAINT "note_changes_note_id_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "fxt"."notes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fxt"."note_changes" ADD CONSTRAINT "note_changes_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fxt"."note_changes" ADD CONSTRAINT "note_changes_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fxt"."notes" ADD CONSTRAINT "notes_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fxt"."notes" ADD CONSTRAINT "notes_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fxt"."notes" ADD CONSTRAINT "notes_deleted_by_user_id_users_id_fk" FOREIGN KEY ("deleted_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fxt"."notes" ADD CONSTRAINT "notes_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "note_changes_created_at_idx" ON "fxt"."note_changes" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "note_changes_note_id_idx" ON "fxt"."note_changes" USING btree ("note_id");--> statement-breakpoint
CREATE INDEX "note_changes_trace_id_idx" ON "fxt"."note_changes" USING btree ("trace_id");--> statement-breakpoint
CREATE INDEX "notes_created_at_idx" ON "fxt"."notes" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "notes_owner_user_id_idx" ON "fxt"."notes" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "notes_body_trgm" ON "fxt"."notes" USING gin ("body" sys.gin_trgm_ops);--> statement-breakpoint
CREATE POLICY "audit_read_every_user" ON "fxt"."note_changes" AS PERMISSIVE FOR SELECT TO "audit_rdr_grp" USING (true);--> statement-breakpoint
CREATE POLICY "history_insert" ON "fxt"."note_changes" AS PERMISSIVE FOR INSERT TO "db_mgrtr_grp" WITH CHECK (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "read_accessible_changes" ON "fxt"."note_changes" AS PERMISSIVE FOR SELECT TO "fxt_rdr_grp" USING (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "read_accessible_non_deleted" ON "fxt"."notes" AS PERMISSIVE FOR SELECT TO "fxt_rdr_grp" USING (owner_user_id = current_setting('ctx.user_id')::uuid AND deleted_at IS NULL);--> statement-breakpoint
CREATE POLICY "read_accessible_all" ON "fxt"."notes" AS PERMISSIVE FOR SELECT TO "fxt_wrtr_grp" USING (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "insert_own" ON "fxt"."notes" AS PERMISSIVE FOR INSERT TO "fxt_wrtr_grp" WITH CHECK (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "update_accessible" ON "fxt"."notes" AS PERMISSIVE FOR UPDATE TO "fxt_wrtr_grp" USING (owner_user_id = current_setting('ctx.user_id')::uuid) WITH CHECK (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "audit_read_every_user" ON "fxt"."notes" AS PERMISSIVE FOR SELECT TO "audit_rdr_grp" USING (true);

-- Helper objects, added by tools-schema (schema sync)
CREATE OR REPLACE FUNCTION "fxt"."notes_set_identity"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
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
CREATE OR REPLACE FUNCTION "fxt"."notes_set_updated"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF (NEW."body") IS DISTINCT FROM (OLD."body") THEN
    IF OLD.deleted_at IS NOT NULL THEN
      RAISE EXCEPTION 'changing a soft-deleted row of %.% is refused', TG_TABLE_SCHEMA, TG_TABLE_NAME
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    NEW.updated_at := clock_timestamp();
    NEW.updated_by_user_id := current_setting('ctx.user_id')::uuid;
    NEW.updated_by_app_id := current_setting('ctx.app_id');
    NEW.updated_by_app_version := current_setting('ctx.app_version');
    NEW.updated_by_db_role := session_user;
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
CREATE OR REPLACE FUNCTION "fxt"."notes_soft_delete"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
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
    NEW.deleted_by_db_role := session_user;
  ELSIF (NEW.deleted_at, NEW.deleted_by_user_id, NEW.deleted_by_app_id, NEW.deleted_by_app_version, NEW.deleted_by_db_role) IS DISTINCT FROM (OLD.deleted_at, OLD.deleted_by_user_id, OLD.deleted_by_app_id, OLD.deleted_by_app_version, OLD.deleted_by_db_role) THEN
    RAISE EXCEPTION 'setting deleted columns of %.% without deleted_at is refused', TG_TABLE_SCHEMA, TG_TABLE_NAME
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;
CREATE OR REPLACE FUNCTION "fxt"."note_record_change"() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO "fxt"."note_changes" ("note_id", owner_user_id, kind, before, after, trace_id, span_id, created_at, created_by_user_id, created_by_app_id, created_by_app_version, created_by_db_role)
      VALUES (NEW."id", NEW.owner_user_id, 'created', NULL, jsonb_build_object('id', NEW."id"::text, 'body', NEW."body"::text, 'created_at', NEW."created_at"::text, 'created_by_user_id', NEW."created_by_user_id"::text, 'created_by_app_id', NEW."created_by_app_id"::text, 'created_by_app_version', NEW."created_by_app_version"::text, 'created_by_db_role', NEW."created_by_db_role"::text, 'updated_at', NEW."updated_at"::text, 'updated_by_user_id', NEW."updated_by_user_id"::text, 'updated_by_app_id', NEW."updated_by_app_id"::text, 'updated_by_app_version', NEW."updated_by_app_version"::text, 'updated_by_db_role', NEW."updated_by_db_role"::text, 'deleted_at', NEW."deleted_at"::text, 'deleted_by_user_id', NEW."deleted_by_user_id"::text, 'deleted_by_app_id', NEW."deleted_by_app_id"::text, 'deleted_by_app_version', NEW."deleted_by_app_version"::text, 'deleted_by_db_role', NEW."deleted_by_db_role"::text, 'owner_user_id', NEW."owner_user_id"::text), current_setting('ctx.trace_id'), NULLIF(current_setting('ctx.span_id', true), ''), NEW.created_at, NEW.created_by_user_id, NEW.created_by_app_id, NEW.created_by_app_version, session_user);
  ELSIF (NEW."id", NEW."owner_user_id", NEW."created_at", NEW."created_by_user_id", NEW."created_by_app_id", NEW."created_by_app_version", NEW."created_by_db_role") IS DISTINCT FROM (OLD."id", OLD."owner_user_id", OLD."created_at", OLD."created_by_user_id", OLD."created_by_app_id", OLD."created_by_app_version", OLD."created_by_db_role") THEN
    RAISE EXCEPTION 'changing a key or identity column of %.% is refused', TG_TABLE_SCHEMA, TG_TABLE_NAME
      USING ERRCODE = 'feature_not_supported';
  ELSIF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
    INSERT INTO "fxt"."note_changes" ("note_id", owner_user_id, kind, before, after, trace_id, span_id, created_at, created_by_user_id, created_by_app_id, created_by_app_version, created_by_db_role)
      VALUES (NEW."id", NEW.owner_user_id, 'soft_deleted', jsonb_build_object('id', OLD."id"::text, 'body', OLD."body"::text, 'created_at', OLD."created_at"::text, 'created_by_user_id', OLD."created_by_user_id"::text, 'created_by_app_id', OLD."created_by_app_id"::text, 'created_by_app_version', OLD."created_by_app_version"::text, 'created_by_db_role', OLD."created_by_db_role"::text, 'updated_at', OLD."updated_at"::text, 'updated_by_user_id', OLD."updated_by_user_id"::text, 'updated_by_app_id', OLD."updated_by_app_id"::text, 'updated_by_app_version', OLD."updated_by_app_version"::text, 'updated_by_db_role', OLD."updated_by_db_role"::text, 'deleted_at', OLD."deleted_at"::text, 'deleted_by_user_id', OLD."deleted_by_user_id"::text, 'deleted_by_app_id', OLD."deleted_by_app_id"::text, 'deleted_by_app_version', OLD."deleted_by_app_version"::text, 'deleted_by_db_role', OLD."deleted_by_db_role"::text, 'owner_user_id', OLD."owner_user_id"::text), jsonb_build_object('id', NEW."id"::text, 'body', NEW."body"::text, 'created_at', NEW."created_at"::text, 'created_by_user_id', NEW."created_by_user_id"::text, 'created_by_app_id', NEW."created_by_app_id"::text, 'created_by_app_version', NEW."created_by_app_version"::text, 'created_by_db_role', NEW."created_by_db_role"::text, 'updated_at', NEW."updated_at"::text, 'updated_by_user_id', NEW."updated_by_user_id"::text, 'updated_by_app_id', NEW."updated_by_app_id"::text, 'updated_by_app_version', NEW."updated_by_app_version"::text, 'updated_by_db_role', NEW."updated_by_db_role"::text, 'deleted_at', NEW."deleted_at"::text, 'deleted_by_user_id', NEW."deleted_by_user_id"::text, 'deleted_by_app_id', NEW."deleted_by_app_id"::text, 'deleted_by_app_version', NEW."deleted_by_app_version"::text, 'deleted_by_db_role', NEW."deleted_by_db_role"::text, 'owner_user_id', NEW."owner_user_id"::text), current_setting('ctx.trace_id'), NULLIF(current_setting('ctx.span_id', true), ''), NEW.deleted_at, NEW.deleted_by_user_id, NEW.deleted_by_app_id, NEW.deleted_by_app_version, session_user);
  ELSIF (NEW."body") IS DISTINCT FROM (OLD."body") THEN
    INSERT INTO "fxt"."note_changes" ("note_id", owner_user_id, kind, before, after, trace_id, span_id, created_at, created_by_user_id, created_by_app_id, created_by_app_version, created_by_db_role)
      VALUES (NEW."id", NEW.owner_user_id, 'updated', jsonb_build_object('id', OLD."id"::text, 'body', OLD."body"::text, 'created_at', OLD."created_at"::text, 'created_by_user_id', OLD."created_by_user_id"::text, 'created_by_app_id', OLD."created_by_app_id"::text, 'created_by_app_version', OLD."created_by_app_version"::text, 'created_by_db_role', OLD."created_by_db_role"::text, 'updated_at', OLD."updated_at"::text, 'updated_by_user_id', OLD."updated_by_user_id"::text, 'updated_by_app_id', OLD."updated_by_app_id"::text, 'updated_by_app_version', OLD."updated_by_app_version"::text, 'updated_by_db_role', OLD."updated_by_db_role"::text, 'deleted_at', OLD."deleted_at"::text, 'deleted_by_user_id', OLD."deleted_by_user_id"::text, 'deleted_by_app_id', OLD."deleted_by_app_id"::text, 'deleted_by_app_version', OLD."deleted_by_app_version"::text, 'deleted_by_db_role', OLD."deleted_by_db_role"::text, 'owner_user_id', OLD."owner_user_id"::text), jsonb_build_object('id', NEW."id"::text, 'body', NEW."body"::text, 'created_at', NEW."created_at"::text, 'created_by_user_id', NEW."created_by_user_id"::text, 'created_by_app_id', NEW."created_by_app_id"::text, 'created_by_app_version', NEW."created_by_app_version"::text, 'created_by_db_role', NEW."created_by_db_role"::text, 'updated_at', NEW."updated_at"::text, 'updated_by_user_id', NEW."updated_by_user_id"::text, 'updated_by_app_id', NEW."updated_by_app_id"::text, 'updated_by_app_version', NEW."updated_by_app_version"::text, 'updated_by_db_role', NEW."updated_by_db_role"::text, 'deleted_at', NEW."deleted_at"::text, 'deleted_by_user_id', NEW."deleted_by_user_id"::text, 'deleted_by_app_id', NEW."deleted_by_app_id"::text, 'deleted_by_app_version', NEW."deleted_by_app_version"::text, 'deleted_by_db_role', NEW."deleted_by_db_role"::text, 'owner_user_id', NEW."owner_user_id"::text), current_setting('ctx.trace_id'), NULLIF(current_setting('ctx.span_id', true), ''), NEW.updated_at, NEW.updated_by_user_id, NEW.updated_by_app_id, NEW.updated_by_app_version, session_user);
  END IF;
  RETURN NULL;
END
$$;
CREATE OR REPLACE TRIGGER refuse_change BEFORE UPDATE OR DELETE ON "fxt"."note_changes" FOR EACH ROW EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER refuse_truncate BEFORE TRUNCATE ON "fxt"."note_changes" FOR EACH STATEMENT EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER set_identity BEFORE INSERT ON "fxt"."notes" FOR EACH ROW EXECUTE FUNCTION "fxt"."notes_set_identity"();
CREATE OR REPLACE TRIGGER set_updated BEFORE UPDATE ON "fxt"."notes" FOR EACH ROW EXECUTE FUNCTION "fxt"."notes_set_updated"();
CREATE OR REPLACE TRIGGER soft_delete BEFORE UPDATE ON "fxt"."notes" FOR EACH ROW EXECUTE FUNCTION "fxt"."notes_soft_delete"();
CREATE OR REPLACE TRIGGER refuse_delete BEFORE DELETE ON "fxt"."notes" FOR EACH ROW EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER refuse_truncate BEFORE TRUNCATE ON "fxt"."notes" FOR EACH STATEMENT EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER record_change AFTER INSERT OR UPDATE ON "fxt"."notes" FOR EACH ROW EXECUTE FUNCTION "fxt"."note_record_change"();
ALTER TABLE "fxt"."note_changes" FORCE ROW LEVEL SECURITY;
GRANT SELECT ON "fxt"."note_changes" TO "audit_rdr_grp";
GRANT SELECT ON "fxt"."note_changes" TO "fxt_rdr_grp";
ALTER TABLE "fxt"."notes" FORCE ROW LEVEL SECURITY;
GRANT SELECT ON "fxt"."notes" TO "fxt_rdr_grp";
GRANT SELECT ON "fxt"."notes" TO "fxt_wrtr_grp";
GRANT INSERT ("body") ON "fxt"."notes" TO "fxt_wrtr_grp";
GRANT UPDATE ("body") ON "fxt"."notes" TO "fxt_wrtr_grp";
GRANT UPDATE ("deleted_at") ON "fxt"."notes" TO "fxt_wrtr_grp";
GRANT SELECT ON "fxt"."notes" TO "audit_rdr_grp";
GRANT USAGE ON SCHEMA "fxt" TO "audit_rdr_grp";
GRANT USAGE ON SCHEMA "fxt" TO "fxt_rdr_grp";
GRANT USAGE ON SCHEMA "fxt" TO "fxt_wrtr_grp";
GRANT USAGE ON SCHEMA "sys" TO "audit_rdr_grp";
GRANT USAGE ON SCHEMA "sys" TO "fxt_rdr_grp";
GRANT USAGE ON SCHEMA "sys" TO "fxt_wrtr_grp";
