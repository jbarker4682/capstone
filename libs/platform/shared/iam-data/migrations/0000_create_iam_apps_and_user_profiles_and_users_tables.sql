CREATE SCHEMA "iam";
--> statement-breakpoint
CREATE TABLE "iam"."app_changes" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "iam"."app_changes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"app_id" text NOT NULL,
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
	CONSTRAINT "app_changes_kind_check" CHECK (kind IN ('created', 'updated', 'soft_deleted')),
	CONSTRAINT "app_changes_trace_id_check" CHECK (trace_id ~ '^[0-9a-f]{32}$'),
	CONSTRAINT "app_changes_span_id_check" CHECK (span_id ~ '^[0-9a-f]{16}$')
);
--> statement-breakpoint
CREATE TABLE "iam"."apps" (
	"id" text PRIMARY KEY NOT NULL,
	"description" text NOT NULL,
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
	CONSTRAINT "apps_updated_all_or_none" CHECK ((updated_at IS NULL) = (updated_by_user_id IS NULL) AND (updated_at IS NULL) = (updated_by_app_id IS NULL) AND (updated_at IS NULL) = (updated_by_app_version IS NULL) AND (updated_at IS NULL) = (updated_by_db_role IS NULL)),
	CONSTRAINT "apps_deleted_all_or_none" CHECK ((deleted_at IS NULL) = (deleted_by_user_id IS NULL) AND (deleted_at IS NULL) = (deleted_by_app_id IS NULL) AND (deleted_at IS NULL) = (deleted_by_app_version IS NULL) AND (deleted_at IS NULL) = (deleted_by_db_role IS NULL))
);
--> statement-breakpoint
CREATE TABLE "iam"."user_changes" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "iam"."user_changes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"user_id" uuid NOT NULL,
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
	CONSTRAINT "user_changes_kind_check" CHECK (kind IN ('created', 'updated', 'soft_deleted')),
	CONSTRAINT "user_changes_trace_id_check" CHECK (trace_id ~ '^[0-9a-f]{32}$'),
	CONSTRAINT "user_changes_span_id_check" CHECK (span_id ~ '^[0-9a-f]{16}$')
);
--> statement-breakpoint
CREATE TABLE "iam"."user_profile_changes" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "iam"."user_profile_changes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"user_profile_id" uuid NOT NULL,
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
	CONSTRAINT "user_profile_changes_kind_check" CHECK (kind IN ('created', 'updated', 'soft_deleted')),
	CONSTRAINT "user_profile_changes_trace_id_check" CHECK (trace_id ~ '^[0-9a-f]{32}$'),
	CONSTRAINT "user_profile_changes_span_id_check" CHECK (span_id ~ '^[0-9a-f]{16}$')
);
--> statement-breakpoint
CREATE TABLE "iam"."user_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"display_name" text NOT NULL,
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
	CONSTRAINT "user_profiles_updated_all_or_none" CHECK ((updated_at IS NULL) = (updated_by_user_id IS NULL) AND (updated_at IS NULL) = (updated_by_app_id IS NULL) AND (updated_at IS NULL) = (updated_by_app_version IS NULL) AND (updated_at IS NULL) = (updated_by_db_role IS NULL)),
	CONSTRAINT "user_profiles_deleted_all_or_none" CHECK ((deleted_at IS NULL) = (deleted_by_user_id IS NULL) AND (deleted_at IS NULL) = (deleted_by_app_id IS NULL) AND (deleted_at IS NULL) = (deleted_by_app_version IS NULL) AND (deleted_at IS NULL) = (deleted_by_db_role IS NULL))
);
--> statement-breakpoint
CREATE TABLE "iam"."users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"system_name" text,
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
	CONSTRAINT "users_system_name_unique" UNIQUE("system_name"),
	CONSTRAINT "users_updated_all_or_none" CHECK ((updated_at IS NULL) = (updated_by_user_id IS NULL) AND (updated_at IS NULL) = (updated_by_app_id IS NULL) AND (updated_at IS NULL) = (updated_by_app_version IS NULL) AND (updated_at IS NULL) = (updated_by_db_role IS NULL)),
	CONSTRAINT "users_deleted_all_or_none" CHECK ((deleted_at IS NULL) = (deleted_by_user_id IS NULL) AND (deleted_at IS NULL) = (deleted_by_app_id IS NULL) AND (deleted_at IS NULL) = (deleted_by_app_version IS NULL) AND (deleted_at IS NULL) = (deleted_by_db_role IS NULL)),
	CONSTRAINT "users_kind_check" CHECK ("kind" IN ('person', 'system'))
);
--> statement-breakpoint
ALTER TABLE "iam"."app_changes" ADD CONSTRAINT "app_changes_app_id_apps_id_fk" FOREIGN KEY ("app_id") REFERENCES "iam"."apps"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iam"."app_changes" ADD CONSTRAINT "app_changes_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iam"."apps" ADD CONSTRAINT "apps_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iam"."apps" ADD CONSTRAINT "apps_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iam"."apps" ADD CONSTRAINT "apps_deleted_by_user_id_users_id_fk" FOREIGN KEY ("deleted_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iam"."user_changes" ADD CONSTRAINT "user_changes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iam"."user_changes" ADD CONSTRAINT "user_changes_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iam"."user_profile_changes" ADD CONSTRAINT "user_profile_changes_user_profile_id_user_profiles_user_id_fk" FOREIGN KEY ("user_profile_id") REFERENCES "iam"."user_profiles"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iam"."user_profile_changes" ADD CONSTRAINT "user_profile_changes_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iam"."user_profiles" ADD CONSTRAINT "user_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iam"."user_profiles" ADD CONSTRAINT "user_profiles_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iam"."user_profiles" ADD CONSTRAINT "user_profiles_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iam"."user_profiles" ADD CONSTRAINT "user_profiles_deleted_by_user_id_users_id_fk" FOREIGN KEY ("deleted_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iam"."users" ADD CONSTRAINT "users_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iam"."users" ADD CONSTRAINT "users_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "iam"."users" ADD CONSTRAINT "users_deleted_by_user_id_users_id_fk" FOREIGN KEY ("deleted_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "app_changes_created_at_idx" ON "iam"."app_changes" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "app_changes_app_id_idx" ON "iam"."app_changes" USING btree ("app_id");--> statement-breakpoint
CREATE INDEX "app_changes_trace_id_idx" ON "iam"."app_changes" USING btree ("trace_id");--> statement-breakpoint
CREATE INDEX "apps_created_at_idx" ON "iam"."apps" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "apps_description_trgm" ON "iam"."apps" USING gin ("description" sys.gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "user_changes_created_at_idx" ON "iam"."user_changes" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "user_changes_user_id_idx" ON "iam"."user_changes" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "user_changes_trace_id_idx" ON "iam"."user_changes" USING btree ("trace_id");--> statement-breakpoint
CREATE INDEX "user_profile_changes_created_at_idx" ON "iam"."user_profile_changes" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "user_profile_changes_user_profile_id_idx" ON "iam"."user_profile_changes" USING btree ("user_profile_id");--> statement-breakpoint
CREATE INDEX "user_profile_changes_trace_id_idx" ON "iam"."user_profile_changes" USING btree ("trace_id");--> statement-breakpoint
CREATE INDEX "user_profiles_created_at_idx" ON "iam"."user_profiles" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "user_profiles_display_name_trgm" ON "iam"."user_profiles" USING gin ("display_name" sys.gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "users_created_at_idx" ON "iam"."users" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "users_kind_trgm" ON "iam"."users" USING gin ("kind" sys.gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "users_system_name_trgm" ON "iam"."users" USING gin ("system_name" sys.gin_trgm_ops);

-- Helper objects, added by tools-schema (schema sync)
CREATE OR REPLACE FUNCTION "iam"."apps_set_identity"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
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
CREATE OR REPLACE FUNCTION "iam"."apps_set_updated"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF (NEW."description") IS DISTINCT FROM (OLD."description") THEN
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
CREATE OR REPLACE FUNCTION "iam"."apps_soft_delete"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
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
CREATE OR REPLACE FUNCTION "iam"."app_record_change"() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO "iam"."app_changes" ("app_id", kind, before, after, trace_id, span_id, created_at, created_by_user_id, created_by_app_id, created_by_app_version, created_by_db_role)
      VALUES (NEW."id", 'created', NULL, jsonb_build_object('id', NEW."id"::text, 'description', NEW."description"::text, 'created_at', NEW."created_at"::text, 'created_by_user_id', NEW."created_by_user_id"::text, 'created_by_app_id', NEW."created_by_app_id"::text, 'created_by_app_version', NEW."created_by_app_version"::text, 'created_by_db_role', NEW."created_by_db_role"::text, 'updated_at', NEW."updated_at"::text, 'updated_by_user_id', NEW."updated_by_user_id"::text, 'updated_by_app_id', NEW."updated_by_app_id"::text, 'updated_by_app_version', NEW."updated_by_app_version"::text, 'updated_by_db_role', NEW."updated_by_db_role"::text, 'deleted_at', NEW."deleted_at"::text, 'deleted_by_user_id', NEW."deleted_by_user_id"::text, 'deleted_by_app_id', NEW."deleted_by_app_id"::text, 'deleted_by_app_version', NEW."deleted_by_app_version"::text, 'deleted_by_db_role', NEW."deleted_by_db_role"::text), current_setting('ctx.trace_id'), NULLIF(current_setting('ctx.span_id', true), ''), NEW.created_at, NEW.created_by_user_id, NEW.created_by_app_id, NEW.created_by_app_version, session_user);
  ELSIF (NEW."id", NEW."created_at", NEW."created_by_user_id", NEW."created_by_app_id", NEW."created_by_app_version", NEW."created_by_db_role") IS DISTINCT FROM (OLD."id", OLD."created_at", OLD."created_by_user_id", OLD."created_by_app_id", OLD."created_by_app_version", OLD."created_by_db_role") THEN
    RAISE EXCEPTION 'changing a key or identity column of %.% is refused', TG_TABLE_SCHEMA, TG_TABLE_NAME
      USING ERRCODE = 'feature_not_supported';
  ELSIF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
    INSERT INTO "iam"."app_changes" ("app_id", kind, before, after, trace_id, span_id, created_at, created_by_user_id, created_by_app_id, created_by_app_version, created_by_db_role)
      VALUES (NEW."id", 'soft_deleted', jsonb_build_object('id', OLD."id"::text, 'description', OLD."description"::text, 'created_at', OLD."created_at"::text, 'created_by_user_id', OLD."created_by_user_id"::text, 'created_by_app_id', OLD."created_by_app_id"::text, 'created_by_app_version', OLD."created_by_app_version"::text, 'created_by_db_role', OLD."created_by_db_role"::text, 'updated_at', OLD."updated_at"::text, 'updated_by_user_id', OLD."updated_by_user_id"::text, 'updated_by_app_id', OLD."updated_by_app_id"::text, 'updated_by_app_version', OLD."updated_by_app_version"::text, 'updated_by_db_role', OLD."updated_by_db_role"::text, 'deleted_at', OLD."deleted_at"::text, 'deleted_by_user_id', OLD."deleted_by_user_id"::text, 'deleted_by_app_id', OLD."deleted_by_app_id"::text, 'deleted_by_app_version', OLD."deleted_by_app_version"::text, 'deleted_by_db_role', OLD."deleted_by_db_role"::text), jsonb_build_object('id', NEW."id"::text, 'description', NEW."description"::text, 'created_at', NEW."created_at"::text, 'created_by_user_id', NEW."created_by_user_id"::text, 'created_by_app_id', NEW."created_by_app_id"::text, 'created_by_app_version', NEW."created_by_app_version"::text, 'created_by_db_role', NEW."created_by_db_role"::text, 'updated_at', NEW."updated_at"::text, 'updated_by_user_id', NEW."updated_by_user_id"::text, 'updated_by_app_id', NEW."updated_by_app_id"::text, 'updated_by_app_version', NEW."updated_by_app_version"::text, 'updated_by_db_role', NEW."updated_by_db_role"::text, 'deleted_at', NEW."deleted_at"::text, 'deleted_by_user_id', NEW."deleted_by_user_id"::text, 'deleted_by_app_id', NEW."deleted_by_app_id"::text, 'deleted_by_app_version', NEW."deleted_by_app_version"::text, 'deleted_by_db_role', NEW."deleted_by_db_role"::text), current_setting('ctx.trace_id'), NULLIF(current_setting('ctx.span_id', true), ''), NEW.deleted_at, NEW.deleted_by_user_id, NEW.deleted_by_app_id, NEW.deleted_by_app_version, session_user);
  ELSIF (NEW."description") IS DISTINCT FROM (OLD."description") THEN
    INSERT INTO "iam"."app_changes" ("app_id", kind, before, after, trace_id, span_id, created_at, created_by_user_id, created_by_app_id, created_by_app_version, created_by_db_role)
      VALUES (NEW."id", 'updated', jsonb_build_object('id', OLD."id"::text, 'description', OLD."description"::text, 'created_at', OLD."created_at"::text, 'created_by_user_id', OLD."created_by_user_id"::text, 'created_by_app_id', OLD."created_by_app_id"::text, 'created_by_app_version', OLD."created_by_app_version"::text, 'created_by_db_role', OLD."created_by_db_role"::text, 'updated_at', OLD."updated_at"::text, 'updated_by_user_id', OLD."updated_by_user_id"::text, 'updated_by_app_id', OLD."updated_by_app_id"::text, 'updated_by_app_version', OLD."updated_by_app_version"::text, 'updated_by_db_role', OLD."updated_by_db_role"::text, 'deleted_at', OLD."deleted_at"::text, 'deleted_by_user_id', OLD."deleted_by_user_id"::text, 'deleted_by_app_id', OLD."deleted_by_app_id"::text, 'deleted_by_app_version', OLD."deleted_by_app_version"::text, 'deleted_by_db_role', OLD."deleted_by_db_role"::text), jsonb_build_object('id', NEW."id"::text, 'description', NEW."description"::text, 'created_at', NEW."created_at"::text, 'created_by_user_id', NEW."created_by_user_id"::text, 'created_by_app_id', NEW."created_by_app_id"::text, 'created_by_app_version', NEW."created_by_app_version"::text, 'created_by_db_role', NEW."created_by_db_role"::text, 'updated_at', NEW."updated_at"::text, 'updated_by_user_id', NEW."updated_by_user_id"::text, 'updated_by_app_id', NEW."updated_by_app_id"::text, 'updated_by_app_version', NEW."updated_by_app_version"::text, 'updated_by_db_role', NEW."updated_by_db_role"::text, 'deleted_at', NEW."deleted_at"::text, 'deleted_by_user_id', NEW."deleted_by_user_id"::text, 'deleted_by_app_id', NEW."deleted_by_app_id"::text, 'deleted_by_app_version', NEW."deleted_by_app_version"::text, 'deleted_by_db_role', NEW."deleted_by_db_role"::text), current_setting('ctx.trace_id'), NULLIF(current_setting('ctx.span_id', true), ''), NEW.updated_at, NEW.updated_by_user_id, NEW.updated_by_app_id, NEW.updated_by_app_version, session_user);
  END IF;
  RETURN NULL;
END
$$;
CREATE OR REPLACE FUNCTION "iam"."user_profiles_set_identity"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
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
CREATE OR REPLACE FUNCTION "iam"."user_profiles_set_updated"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF (NEW."display_name") IS DISTINCT FROM (OLD."display_name") THEN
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
CREATE OR REPLACE FUNCTION "iam"."user_profiles_soft_delete"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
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
CREATE OR REPLACE FUNCTION "iam"."user_profile_record_change"() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO "iam"."user_profile_changes" ("user_profile_id", kind, before, after, trace_id, span_id, created_at, created_by_user_id, created_by_app_id, created_by_app_version, created_by_db_role)
      VALUES (NEW."user_id", 'created', NULL, jsonb_build_object('user_id', NEW."user_id"::text, 'display_name', NEW."display_name"::text, 'created_at', NEW."created_at"::text, 'created_by_user_id', NEW."created_by_user_id"::text, 'created_by_app_id', NEW."created_by_app_id"::text, 'created_by_app_version', NEW."created_by_app_version"::text, 'created_by_db_role', NEW."created_by_db_role"::text, 'updated_at', NEW."updated_at"::text, 'updated_by_user_id', NEW."updated_by_user_id"::text, 'updated_by_app_id', NEW."updated_by_app_id"::text, 'updated_by_app_version', NEW."updated_by_app_version"::text, 'updated_by_db_role', NEW."updated_by_db_role"::text, 'deleted_at', NEW."deleted_at"::text, 'deleted_by_user_id', NEW."deleted_by_user_id"::text, 'deleted_by_app_id', NEW."deleted_by_app_id"::text, 'deleted_by_app_version', NEW."deleted_by_app_version"::text, 'deleted_by_db_role', NEW."deleted_by_db_role"::text), current_setting('ctx.trace_id'), NULLIF(current_setting('ctx.span_id', true), ''), NEW.created_at, NEW.created_by_user_id, NEW.created_by_app_id, NEW.created_by_app_version, session_user);
  ELSIF (NEW."user_id", NEW."created_at", NEW."created_by_user_id", NEW."created_by_app_id", NEW."created_by_app_version", NEW."created_by_db_role") IS DISTINCT FROM (OLD."user_id", OLD."created_at", OLD."created_by_user_id", OLD."created_by_app_id", OLD."created_by_app_version", OLD."created_by_db_role") THEN
    RAISE EXCEPTION 'changing a key or identity column of %.% is refused', TG_TABLE_SCHEMA, TG_TABLE_NAME
      USING ERRCODE = 'feature_not_supported';
  ELSIF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
    INSERT INTO "iam"."user_profile_changes" ("user_profile_id", kind, before, after, trace_id, span_id, created_at, created_by_user_id, created_by_app_id, created_by_app_version, created_by_db_role)
      VALUES (NEW."user_id", 'soft_deleted', jsonb_build_object('user_id', OLD."user_id"::text, 'display_name', OLD."display_name"::text, 'created_at', OLD."created_at"::text, 'created_by_user_id', OLD."created_by_user_id"::text, 'created_by_app_id', OLD."created_by_app_id"::text, 'created_by_app_version', OLD."created_by_app_version"::text, 'created_by_db_role', OLD."created_by_db_role"::text, 'updated_at', OLD."updated_at"::text, 'updated_by_user_id', OLD."updated_by_user_id"::text, 'updated_by_app_id', OLD."updated_by_app_id"::text, 'updated_by_app_version', OLD."updated_by_app_version"::text, 'updated_by_db_role', OLD."updated_by_db_role"::text, 'deleted_at', OLD."deleted_at"::text, 'deleted_by_user_id', OLD."deleted_by_user_id"::text, 'deleted_by_app_id', OLD."deleted_by_app_id"::text, 'deleted_by_app_version', OLD."deleted_by_app_version"::text, 'deleted_by_db_role', OLD."deleted_by_db_role"::text), jsonb_build_object('user_id', NEW."user_id"::text, 'display_name', NEW."display_name"::text, 'created_at', NEW."created_at"::text, 'created_by_user_id', NEW."created_by_user_id"::text, 'created_by_app_id', NEW."created_by_app_id"::text, 'created_by_app_version', NEW."created_by_app_version"::text, 'created_by_db_role', NEW."created_by_db_role"::text, 'updated_at', NEW."updated_at"::text, 'updated_by_user_id', NEW."updated_by_user_id"::text, 'updated_by_app_id', NEW."updated_by_app_id"::text, 'updated_by_app_version', NEW."updated_by_app_version"::text, 'updated_by_db_role', NEW."updated_by_db_role"::text, 'deleted_at', NEW."deleted_at"::text, 'deleted_by_user_id', NEW."deleted_by_user_id"::text, 'deleted_by_app_id', NEW."deleted_by_app_id"::text, 'deleted_by_app_version', NEW."deleted_by_app_version"::text, 'deleted_by_db_role', NEW."deleted_by_db_role"::text), current_setting('ctx.trace_id'), NULLIF(current_setting('ctx.span_id', true), ''), NEW.deleted_at, NEW.deleted_by_user_id, NEW.deleted_by_app_id, NEW.deleted_by_app_version, session_user);
  ELSIF (NEW."display_name") IS DISTINCT FROM (OLD."display_name") THEN
    INSERT INTO "iam"."user_profile_changes" ("user_profile_id", kind, before, after, trace_id, span_id, created_at, created_by_user_id, created_by_app_id, created_by_app_version, created_by_db_role)
      VALUES (NEW."user_id", 'updated', jsonb_build_object('user_id', OLD."user_id"::text, 'display_name', OLD."display_name"::text, 'created_at', OLD."created_at"::text, 'created_by_user_id', OLD."created_by_user_id"::text, 'created_by_app_id', OLD."created_by_app_id"::text, 'created_by_app_version', OLD."created_by_app_version"::text, 'created_by_db_role', OLD."created_by_db_role"::text, 'updated_at', OLD."updated_at"::text, 'updated_by_user_id', OLD."updated_by_user_id"::text, 'updated_by_app_id', OLD."updated_by_app_id"::text, 'updated_by_app_version', OLD."updated_by_app_version"::text, 'updated_by_db_role', OLD."updated_by_db_role"::text, 'deleted_at', OLD."deleted_at"::text, 'deleted_by_user_id', OLD."deleted_by_user_id"::text, 'deleted_by_app_id', OLD."deleted_by_app_id"::text, 'deleted_by_app_version', OLD."deleted_by_app_version"::text, 'deleted_by_db_role', OLD."deleted_by_db_role"::text), jsonb_build_object('user_id', NEW."user_id"::text, 'display_name', NEW."display_name"::text, 'created_at', NEW."created_at"::text, 'created_by_user_id', NEW."created_by_user_id"::text, 'created_by_app_id', NEW."created_by_app_id"::text, 'created_by_app_version', NEW."created_by_app_version"::text, 'created_by_db_role', NEW."created_by_db_role"::text, 'updated_at', NEW."updated_at"::text, 'updated_by_user_id', NEW."updated_by_user_id"::text, 'updated_by_app_id', NEW."updated_by_app_id"::text, 'updated_by_app_version', NEW."updated_by_app_version"::text, 'updated_by_db_role', NEW."updated_by_db_role"::text, 'deleted_at', NEW."deleted_at"::text, 'deleted_by_user_id', NEW."deleted_by_user_id"::text, 'deleted_by_app_id', NEW."deleted_by_app_id"::text, 'deleted_by_app_version', NEW."deleted_by_app_version"::text, 'deleted_by_db_role', NEW."deleted_by_db_role"::text), current_setting('ctx.trace_id'), NULLIF(current_setting('ctx.span_id', true), ''), NEW.updated_at, NEW.updated_by_user_id, NEW.updated_by_app_id, NEW.updated_by_app_version, session_user);
  END IF;
  RETURN NULL;
END
$$;
CREATE OR REPLACE FUNCTION "iam"."users_set_identity"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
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
CREATE OR REPLACE FUNCTION "iam"."users_set_updated"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF (NEW."kind", NEW."system_name") IS DISTINCT FROM (OLD."kind", OLD."system_name") THEN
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
CREATE OR REPLACE FUNCTION "iam"."users_soft_delete"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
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
CREATE OR REPLACE FUNCTION "iam"."user_record_change"() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO "iam"."user_changes" ("user_id", kind, before, after, trace_id, span_id, created_at, created_by_user_id, created_by_app_id, created_by_app_version, created_by_db_role)
      VALUES (NEW."id", 'created', NULL, jsonb_build_object('id', NEW."id"::text, 'kind', NEW."kind"::text, 'system_name', NEW."system_name"::text, 'created_at', NEW."created_at"::text, 'created_by_user_id', NEW."created_by_user_id"::text, 'created_by_app_id', NEW."created_by_app_id"::text, 'created_by_app_version', NEW."created_by_app_version"::text, 'created_by_db_role', NEW."created_by_db_role"::text, 'updated_at', NEW."updated_at"::text, 'updated_by_user_id', NEW."updated_by_user_id"::text, 'updated_by_app_id', NEW."updated_by_app_id"::text, 'updated_by_app_version', NEW."updated_by_app_version"::text, 'updated_by_db_role', NEW."updated_by_db_role"::text, 'deleted_at', NEW."deleted_at"::text, 'deleted_by_user_id', NEW."deleted_by_user_id"::text, 'deleted_by_app_id', NEW."deleted_by_app_id"::text, 'deleted_by_app_version', NEW."deleted_by_app_version"::text, 'deleted_by_db_role', NEW."deleted_by_db_role"::text), current_setting('ctx.trace_id'), NULLIF(current_setting('ctx.span_id', true), ''), NEW.created_at, NEW.created_by_user_id, NEW.created_by_app_id, NEW.created_by_app_version, session_user);
  ELSIF (NEW."id", NEW."created_at", NEW."created_by_user_id", NEW."created_by_app_id", NEW."created_by_app_version", NEW."created_by_db_role") IS DISTINCT FROM (OLD."id", OLD."created_at", OLD."created_by_user_id", OLD."created_by_app_id", OLD."created_by_app_version", OLD."created_by_db_role") THEN
    RAISE EXCEPTION 'changing a key or identity column of %.% is refused', TG_TABLE_SCHEMA, TG_TABLE_NAME
      USING ERRCODE = 'feature_not_supported';
  ELSIF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
    INSERT INTO "iam"."user_changes" ("user_id", kind, before, after, trace_id, span_id, created_at, created_by_user_id, created_by_app_id, created_by_app_version, created_by_db_role)
      VALUES (NEW."id", 'soft_deleted', jsonb_build_object('id', OLD."id"::text, 'kind', OLD."kind"::text, 'system_name', OLD."system_name"::text, 'created_at', OLD."created_at"::text, 'created_by_user_id', OLD."created_by_user_id"::text, 'created_by_app_id', OLD."created_by_app_id"::text, 'created_by_app_version', OLD."created_by_app_version"::text, 'created_by_db_role', OLD."created_by_db_role"::text, 'updated_at', OLD."updated_at"::text, 'updated_by_user_id', OLD."updated_by_user_id"::text, 'updated_by_app_id', OLD."updated_by_app_id"::text, 'updated_by_app_version', OLD."updated_by_app_version"::text, 'updated_by_db_role', OLD."updated_by_db_role"::text, 'deleted_at', OLD."deleted_at"::text, 'deleted_by_user_id', OLD."deleted_by_user_id"::text, 'deleted_by_app_id', OLD."deleted_by_app_id"::text, 'deleted_by_app_version', OLD."deleted_by_app_version"::text, 'deleted_by_db_role', OLD."deleted_by_db_role"::text), jsonb_build_object('id', NEW."id"::text, 'kind', NEW."kind"::text, 'system_name', NEW."system_name"::text, 'created_at', NEW."created_at"::text, 'created_by_user_id', NEW."created_by_user_id"::text, 'created_by_app_id', NEW."created_by_app_id"::text, 'created_by_app_version', NEW."created_by_app_version"::text, 'created_by_db_role', NEW."created_by_db_role"::text, 'updated_at', NEW."updated_at"::text, 'updated_by_user_id', NEW."updated_by_user_id"::text, 'updated_by_app_id', NEW."updated_by_app_id"::text, 'updated_by_app_version', NEW."updated_by_app_version"::text, 'updated_by_db_role', NEW."updated_by_db_role"::text, 'deleted_at', NEW."deleted_at"::text, 'deleted_by_user_id', NEW."deleted_by_user_id"::text, 'deleted_by_app_id', NEW."deleted_by_app_id"::text, 'deleted_by_app_version', NEW."deleted_by_app_version"::text, 'deleted_by_db_role', NEW."deleted_by_db_role"::text), current_setting('ctx.trace_id'), NULLIF(current_setting('ctx.span_id', true), ''), NEW.deleted_at, NEW.deleted_by_user_id, NEW.deleted_by_app_id, NEW.deleted_by_app_version, session_user);
  ELSIF (NEW."kind", NEW."system_name") IS DISTINCT FROM (OLD."kind", OLD."system_name") THEN
    INSERT INTO "iam"."user_changes" ("user_id", kind, before, after, trace_id, span_id, created_at, created_by_user_id, created_by_app_id, created_by_app_version, created_by_db_role)
      VALUES (NEW."id", 'updated', jsonb_build_object('id', OLD."id"::text, 'kind', OLD."kind"::text, 'system_name', OLD."system_name"::text, 'created_at', OLD."created_at"::text, 'created_by_user_id', OLD."created_by_user_id"::text, 'created_by_app_id', OLD."created_by_app_id"::text, 'created_by_app_version', OLD."created_by_app_version"::text, 'created_by_db_role', OLD."created_by_db_role"::text, 'updated_at', OLD."updated_at"::text, 'updated_by_user_id', OLD."updated_by_user_id"::text, 'updated_by_app_id', OLD."updated_by_app_id"::text, 'updated_by_app_version', OLD."updated_by_app_version"::text, 'updated_by_db_role', OLD."updated_by_db_role"::text, 'deleted_at', OLD."deleted_at"::text, 'deleted_by_user_id', OLD."deleted_by_user_id"::text, 'deleted_by_app_id', OLD."deleted_by_app_id"::text, 'deleted_by_app_version', OLD."deleted_by_app_version"::text, 'deleted_by_db_role', OLD."deleted_by_db_role"::text), jsonb_build_object('id', NEW."id"::text, 'kind', NEW."kind"::text, 'system_name', NEW."system_name"::text, 'created_at', NEW."created_at"::text, 'created_by_user_id', NEW."created_by_user_id"::text, 'created_by_app_id', NEW."created_by_app_id"::text, 'created_by_app_version', NEW."created_by_app_version"::text, 'created_by_db_role', NEW."created_by_db_role"::text, 'updated_at', NEW."updated_at"::text, 'updated_by_user_id', NEW."updated_by_user_id"::text, 'updated_by_app_id', NEW."updated_by_app_id"::text, 'updated_by_app_version', NEW."updated_by_app_version"::text, 'updated_by_db_role', NEW."updated_by_db_role"::text, 'deleted_at', NEW."deleted_at"::text, 'deleted_by_user_id', NEW."deleted_by_user_id"::text, 'deleted_by_app_id', NEW."deleted_by_app_id"::text, 'deleted_by_app_version', NEW."deleted_by_app_version"::text, 'deleted_by_db_role', NEW."deleted_by_db_role"::text), current_setting('ctx.trace_id'), NULLIF(current_setting('ctx.span_id', true), ''), NEW.updated_at, NEW.updated_by_user_id, NEW.updated_by_app_id, NEW.updated_by_app_version, session_user);
  END IF;
  RETURN NULL;
END
$$;
CREATE OR REPLACE TRIGGER refuse_change BEFORE UPDATE OR DELETE ON "iam"."app_changes" FOR EACH ROW EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER refuse_truncate BEFORE TRUNCATE ON "iam"."app_changes" FOR EACH STATEMENT EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER set_identity BEFORE INSERT ON "iam"."apps" FOR EACH ROW EXECUTE FUNCTION "iam"."apps_set_identity"();
CREATE OR REPLACE TRIGGER set_updated BEFORE UPDATE ON "iam"."apps" FOR EACH ROW EXECUTE FUNCTION "iam"."apps_set_updated"();
CREATE OR REPLACE TRIGGER soft_delete BEFORE UPDATE ON "iam"."apps" FOR EACH ROW EXECUTE FUNCTION "iam"."apps_soft_delete"();
CREATE OR REPLACE TRIGGER refuse_delete BEFORE DELETE ON "iam"."apps" FOR EACH ROW EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER refuse_truncate BEFORE TRUNCATE ON "iam"."apps" FOR EACH STATEMENT EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER record_change AFTER INSERT OR UPDATE ON "iam"."apps" FOR EACH ROW EXECUTE FUNCTION "iam"."app_record_change"();
CREATE OR REPLACE TRIGGER refuse_change BEFORE UPDATE OR DELETE ON "iam"."user_changes" FOR EACH ROW EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER refuse_truncate BEFORE TRUNCATE ON "iam"."user_changes" FOR EACH STATEMENT EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER refuse_change BEFORE UPDATE OR DELETE ON "iam"."user_profile_changes" FOR EACH ROW EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER refuse_truncate BEFORE TRUNCATE ON "iam"."user_profile_changes" FOR EACH STATEMENT EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER set_identity BEFORE INSERT ON "iam"."user_profiles" FOR EACH ROW EXECUTE FUNCTION "iam"."user_profiles_set_identity"();
CREATE OR REPLACE TRIGGER set_updated BEFORE UPDATE ON "iam"."user_profiles" FOR EACH ROW EXECUTE FUNCTION "iam"."user_profiles_set_updated"();
CREATE OR REPLACE TRIGGER soft_delete BEFORE UPDATE ON "iam"."user_profiles" FOR EACH ROW EXECUTE FUNCTION "iam"."user_profiles_soft_delete"();
CREATE OR REPLACE TRIGGER refuse_delete BEFORE DELETE ON "iam"."user_profiles" FOR EACH ROW EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER refuse_truncate BEFORE TRUNCATE ON "iam"."user_profiles" FOR EACH STATEMENT EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER record_change AFTER INSERT OR UPDATE ON "iam"."user_profiles" FOR EACH ROW EXECUTE FUNCTION "iam"."user_profile_record_change"();
CREATE OR REPLACE TRIGGER set_identity BEFORE INSERT ON "iam"."users" FOR EACH ROW EXECUTE FUNCTION "iam"."users_set_identity"();
CREATE OR REPLACE TRIGGER set_updated BEFORE UPDATE ON "iam"."users" FOR EACH ROW EXECUTE FUNCTION "iam"."users_set_updated"();
CREATE OR REPLACE TRIGGER soft_delete BEFORE UPDATE ON "iam"."users" FOR EACH ROW EXECUTE FUNCTION "iam"."users_soft_delete"();
CREATE OR REPLACE TRIGGER refuse_delete BEFORE DELETE ON "iam"."users" FOR EACH ROW EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER refuse_truncate BEFORE TRUNCATE ON "iam"."users" FOR EACH STATEMENT EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER record_change AFTER INSERT OR UPDATE ON "iam"."users" FOR EACH ROW EXECUTE FUNCTION "iam"."user_record_change"();
GRANT SELECT ON "iam"."app_changes" TO "audit_reader";
GRANT SELECT ("id") ON "iam"."apps" TO "fin_reader";
GRANT SELECT ("deleted_at") ON "iam"."apps" TO "fin_reader";
GRANT SELECT ("id") ON "iam"."apps" TO "fin_writer";
GRANT SELECT ("deleted_at") ON "iam"."apps" TO "fin_writer";
GRANT SELECT ON "iam"."apps" TO "audit_reader";
GRANT SELECT ON "iam"."user_changes" TO "audit_reader";
GRANT SELECT ON "iam"."user_profile_changes" TO "audit_reader";
GRANT SELECT ("user_id") ON "iam"."user_profiles" TO "fin_reader";
GRANT SELECT ("display_name") ON "iam"."user_profiles" TO "fin_reader";
GRANT SELECT ("user_id") ON "iam"."user_profiles" TO "fin_writer";
GRANT SELECT ("display_name") ON "iam"."user_profiles" TO "fin_writer";
GRANT SELECT ON "iam"."user_profiles" TO "audit_reader";
GRANT SELECT ("id") ON "iam"."users" TO "fin_reader";
GRANT SELECT ("kind") ON "iam"."users" TO "fin_reader";
GRANT SELECT ("deleted_at") ON "iam"."users" TO "fin_reader";
GRANT SELECT ("id") ON "iam"."users" TO "fin_writer";
GRANT SELECT ("kind") ON "iam"."users" TO "fin_writer";
GRANT SELECT ("deleted_at") ON "iam"."users" TO "fin_writer";
GRANT SELECT ON "iam"."users" TO "audit_reader";
GRANT USAGE ON SCHEMA "iam" TO "audit_reader";
GRANT USAGE ON SCHEMA "iam" TO "fin_reader";
GRANT USAGE ON SCHEMA "iam" TO "fin_writer";
GRANT USAGE ON SCHEMA "sys" TO "audit_reader";
GRANT USAGE ON SCHEMA "sys" TO "fin_reader";
GRANT USAGE ON SCHEMA "sys" TO "fin_writer";
