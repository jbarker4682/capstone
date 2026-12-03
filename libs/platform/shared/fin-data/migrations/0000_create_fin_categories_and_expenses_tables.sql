CREATE SCHEMA "fin";
--> statement-breakpoint
CREATE TABLE "fin"."categories" (
	"id" text PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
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
	CONSTRAINT "categories_label_key" UNIQUE("label"),
	CONSTRAINT "categories_updated_all_or_none" CHECK ((updated_at IS NULL) = (updated_by_user_id IS NULL) AND (updated_at IS NULL) = (updated_by_app_id IS NULL) AND (updated_at IS NULL) = (updated_by_app_version IS NULL) AND (updated_at IS NULL) = (updated_by_db_role IS NULL)),
	CONSTRAINT "categories_deleted_all_or_none" CHECK ((deleted_at IS NULL) = (deleted_by_user_id IS NULL) AND (deleted_at IS NULL) = (deleted_by_app_id IS NULL) AND (deleted_at IS NULL) = (deleted_by_app_version IS NULL) AND (deleted_at IS NULL) = (deleted_by_db_role IS NULL))
);
--> statement-breakpoint
CREATE TABLE "fin"."category_changes" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "fin"."category_changes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"category_id" text NOT NULL,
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
	CONSTRAINT "category_changes_kind_check" CHECK (kind IN ('created', 'updated', 'soft_deleted')),
	CONSTRAINT "category_changes_trace_id_check" CHECK (trace_id ~ '^[0-9a-f]{32}$'),
	CONSTRAINT "category_changes_span_id_check" CHECK (span_id ~ '^[0-9a-f]{16}$')
);
--> statement-breakpoint
CREATE TABLE "fin"."expense_changes" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "fin"."expense_changes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"expense_id" bigint NOT NULL,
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
	CONSTRAINT "expense_changes_kind_check" CHECK (kind IN ('created', 'updated', 'soft_deleted')),
	CONSTRAINT "expense_changes_trace_id_check" CHECK (trace_id ~ '^[0-9a-f]{32}$'),
	CONSTRAINT "expense_changes_span_id_check" CHECK (span_id ~ '^[0-9a-f]{16}$')
);
--> statement-breakpoint
ALTER TABLE "fin"."expense_changes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "fin"."expenses" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "fin"."expenses_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"spent_on" date NOT NULL,
	"description" text NOT NULL,
	"category_id" text NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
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
	CONSTRAINT "expenses_updated_all_or_none" CHECK ((updated_at IS NULL) = (updated_by_user_id IS NULL) AND (updated_at IS NULL) = (updated_by_app_id IS NULL) AND (updated_at IS NULL) = (updated_by_app_version IS NULL) AND (updated_at IS NULL) = (updated_by_db_role IS NULL)),
	CONSTRAINT "expenses_deleted_all_or_none" CHECK ((deleted_at IS NULL) = (deleted_by_user_id IS NULL) AND (deleted_at IS NULL) = (deleted_by_app_id IS NULL) AND (deleted_at IS NULL) = (deleted_by_app_version IS NULL) AND (deleted_at IS NULL) = (deleted_by_db_role IS NULL)),
	CONSTRAINT "expenses_description_check" CHECK (char_length(btrim("description")) BETWEEN 1 AND 200),
	CONSTRAINT "expenses_amount_check" CHECK ("amount" > 0)
);
--> statement-breakpoint
ALTER TABLE "fin"."expenses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fin"."categories" ADD CONSTRAINT "categories_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fin"."categories" ADD CONSTRAINT "categories_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fin"."categories" ADD CONSTRAINT "categories_deleted_by_user_id_users_id_fk" FOREIGN KEY ("deleted_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fin"."category_changes" ADD CONSTRAINT "category_changes_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "fin"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fin"."category_changes" ADD CONSTRAINT "category_changes_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fin"."expense_changes" ADD CONSTRAINT "expense_changes_expense_id_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "fin"."expenses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fin"."expense_changes" ADD CONSTRAINT "expense_changes_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fin"."expense_changes" ADD CONSTRAINT "expense_changes_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fin"."expenses" ADD CONSTRAINT "expenses_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "fin"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fin"."expenses" ADD CONSTRAINT "expenses_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fin"."expenses" ADD CONSTRAINT "expenses_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fin"."expenses" ADD CONSTRAINT "expenses_deleted_by_user_id_users_id_fk" FOREIGN KEY ("deleted_by_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fin"."expenses" ADD CONSTRAINT "expenses_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "iam"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "categories_created_at_idx" ON "fin"."categories" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "categories_label_trgm" ON "fin"."categories" USING gin ("label" sys.gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "category_changes_created_at_idx" ON "fin"."category_changes" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "category_changes_category_id_idx" ON "fin"."category_changes" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "category_changes_trace_id_idx" ON "fin"."category_changes" USING btree ("trace_id");--> statement-breakpoint
CREATE INDEX "expense_changes_created_at_idx" ON "fin"."expense_changes" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "expense_changes_expense_id_idx" ON "fin"."expense_changes" USING btree ("expense_id");--> statement-breakpoint
CREATE INDEX "expense_changes_trace_id_idx" ON "fin"."expense_changes" USING btree ("trace_id");--> statement-breakpoint
CREATE INDEX "expenses_created_at_idx" ON "fin"."expenses" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "expenses_owner_user_id_idx" ON "fin"."expenses" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "expenses_owner_user_id_spent_on_idx" ON "fin"."expenses" USING btree ("owner_user_id","spent_on");--> statement-breakpoint
CREATE INDEX "expenses_description_trgm" ON "fin"."expenses" USING gin ("description" sys.gin_trgm_ops);--> statement-breakpoint
CREATE POLICY "audit_read_every_user" ON "fin"."expense_changes" AS PERMISSIVE FOR SELECT TO "audit_rdr_grp" USING (true);--> statement-breakpoint
CREATE POLICY "history_insert" ON "fin"."expense_changes" AS PERMISSIVE FOR INSERT TO "db_mgrtr_grp" WITH CHECK (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "read_accessible_changes" ON "fin"."expense_changes" AS PERMISSIVE FOR SELECT TO "fin_rdr_grp" USING (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "read_accessible_non_deleted" ON "fin"."expenses" AS PERMISSIVE FOR SELECT TO "fin_rdr_grp" USING (owner_user_id = current_setting('ctx.user_id')::uuid AND deleted_at IS NULL);--> statement-breakpoint
CREATE POLICY "read_accessible_all" ON "fin"."expenses" AS PERMISSIVE FOR SELECT TO "fin_wrtr_grp" USING (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "insert_own" ON "fin"."expenses" AS PERMISSIVE FOR INSERT TO "fin_wrtr_grp" WITH CHECK (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "update_accessible" ON "fin"."expenses" AS PERMISSIVE FOR UPDATE TO "fin_wrtr_grp" USING (owner_user_id = current_setting('ctx.user_id')::uuid) WITH CHECK (owner_user_id = current_setting('ctx.user_id')::uuid);--> statement-breakpoint
CREATE POLICY "audit_read_every_user" ON "fin"."expenses" AS PERMISSIVE FOR SELECT TO "audit_rdr_grp" USING (true);

-- Helper objects, added by tools-schema (schema sync)
CREATE OR REPLACE FUNCTION "fin"."categories_set_identity"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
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
CREATE OR REPLACE FUNCTION "fin"."categories_set_updated"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF (NEW."label") IS DISTINCT FROM (OLD."label") THEN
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
CREATE OR REPLACE FUNCTION "fin"."categories_soft_delete"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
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
CREATE OR REPLACE FUNCTION "fin"."category_record_change"() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO "fin"."category_changes" ("category_id", kind, before, after, trace_id, span_id, created_at, created_by_user_id, created_by_app_id, created_by_app_version, created_by_db_role)
      VALUES (NEW."id", 'created', NULL, jsonb_build_object('id', NEW."id"::text, 'label', NEW."label"::text, 'created_at', NEW."created_at"::text, 'created_by_user_id', NEW."created_by_user_id"::text, 'created_by_app_id', NEW."created_by_app_id"::text, 'created_by_app_version', NEW."created_by_app_version"::text, 'created_by_db_role', NEW."created_by_db_role"::text, 'updated_at', NEW."updated_at"::text, 'updated_by_user_id', NEW."updated_by_user_id"::text, 'updated_by_app_id', NEW."updated_by_app_id"::text, 'updated_by_app_version', NEW."updated_by_app_version"::text, 'updated_by_db_role', NEW."updated_by_db_role"::text, 'deleted_at', NEW."deleted_at"::text, 'deleted_by_user_id', NEW."deleted_by_user_id"::text, 'deleted_by_app_id', NEW."deleted_by_app_id"::text, 'deleted_by_app_version', NEW."deleted_by_app_version"::text, 'deleted_by_db_role', NEW."deleted_by_db_role"::text), current_setting('ctx.trace_id'), NULLIF(current_setting('ctx.span_id', true), ''), NEW.created_at, NEW.created_by_user_id, NEW.created_by_app_id, NEW.created_by_app_version, coalesce(nullif(current_setting('role'), 'none'), session_user));
  ELSIF (NEW."id", NEW."created_at", NEW."created_by_user_id", NEW."created_by_app_id", NEW."created_by_app_version", NEW."created_by_db_role") IS DISTINCT FROM (OLD."id", OLD."created_at", OLD."created_by_user_id", OLD."created_by_app_id", OLD."created_by_app_version", OLD."created_by_db_role") THEN
    RAISE EXCEPTION 'changing a key or identity column of %.% is refused', TG_TABLE_SCHEMA, TG_TABLE_NAME
      USING ERRCODE = 'feature_not_supported';
  ELSIF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
    INSERT INTO "fin"."category_changes" ("category_id", kind, before, after, trace_id, span_id, created_at, created_by_user_id, created_by_app_id, created_by_app_version, created_by_db_role)
      VALUES (NEW."id", 'soft_deleted', jsonb_build_object('id', OLD."id"::text, 'label', OLD."label"::text, 'created_at', OLD."created_at"::text, 'created_by_user_id', OLD."created_by_user_id"::text, 'created_by_app_id', OLD."created_by_app_id"::text, 'created_by_app_version', OLD."created_by_app_version"::text, 'created_by_db_role', OLD."created_by_db_role"::text, 'updated_at', OLD."updated_at"::text, 'updated_by_user_id', OLD."updated_by_user_id"::text, 'updated_by_app_id', OLD."updated_by_app_id"::text, 'updated_by_app_version', OLD."updated_by_app_version"::text, 'updated_by_db_role', OLD."updated_by_db_role"::text, 'deleted_at', OLD."deleted_at"::text, 'deleted_by_user_id', OLD."deleted_by_user_id"::text, 'deleted_by_app_id', OLD."deleted_by_app_id"::text, 'deleted_by_app_version', OLD."deleted_by_app_version"::text, 'deleted_by_db_role', OLD."deleted_by_db_role"::text), jsonb_build_object('id', NEW."id"::text, 'label', NEW."label"::text, 'created_at', NEW."created_at"::text, 'created_by_user_id', NEW."created_by_user_id"::text, 'created_by_app_id', NEW."created_by_app_id"::text, 'created_by_app_version', NEW."created_by_app_version"::text, 'created_by_db_role', NEW."created_by_db_role"::text, 'updated_at', NEW."updated_at"::text, 'updated_by_user_id', NEW."updated_by_user_id"::text, 'updated_by_app_id', NEW."updated_by_app_id"::text, 'updated_by_app_version', NEW."updated_by_app_version"::text, 'updated_by_db_role', NEW."updated_by_db_role"::text, 'deleted_at', NEW."deleted_at"::text, 'deleted_by_user_id', NEW."deleted_by_user_id"::text, 'deleted_by_app_id', NEW."deleted_by_app_id"::text, 'deleted_by_app_version', NEW."deleted_by_app_version"::text, 'deleted_by_db_role', NEW."deleted_by_db_role"::text), current_setting('ctx.trace_id'), NULLIF(current_setting('ctx.span_id', true), ''), NEW.deleted_at, NEW.deleted_by_user_id, NEW.deleted_by_app_id, NEW.deleted_by_app_version, coalesce(nullif(current_setting('role'), 'none'), session_user));
  ELSIF (NEW."label") IS DISTINCT FROM (OLD."label") THEN
    INSERT INTO "fin"."category_changes" ("category_id", kind, before, after, trace_id, span_id, created_at, created_by_user_id, created_by_app_id, created_by_app_version, created_by_db_role)
      VALUES (NEW."id", 'updated', jsonb_build_object('id', OLD."id"::text, 'label', OLD."label"::text, 'created_at', OLD."created_at"::text, 'created_by_user_id', OLD."created_by_user_id"::text, 'created_by_app_id', OLD."created_by_app_id"::text, 'created_by_app_version', OLD."created_by_app_version"::text, 'created_by_db_role', OLD."created_by_db_role"::text, 'updated_at', OLD."updated_at"::text, 'updated_by_user_id', OLD."updated_by_user_id"::text, 'updated_by_app_id', OLD."updated_by_app_id"::text, 'updated_by_app_version', OLD."updated_by_app_version"::text, 'updated_by_db_role', OLD."updated_by_db_role"::text, 'deleted_at', OLD."deleted_at"::text, 'deleted_by_user_id', OLD."deleted_by_user_id"::text, 'deleted_by_app_id', OLD."deleted_by_app_id"::text, 'deleted_by_app_version', OLD."deleted_by_app_version"::text, 'deleted_by_db_role', OLD."deleted_by_db_role"::text), jsonb_build_object('id', NEW."id"::text, 'label', NEW."label"::text, 'created_at', NEW."created_at"::text, 'created_by_user_id', NEW."created_by_user_id"::text, 'created_by_app_id', NEW."created_by_app_id"::text, 'created_by_app_version', NEW."created_by_app_version"::text, 'created_by_db_role', NEW."created_by_db_role"::text, 'updated_at', NEW."updated_at"::text, 'updated_by_user_id', NEW."updated_by_user_id"::text, 'updated_by_app_id', NEW."updated_by_app_id"::text, 'updated_by_app_version', NEW."updated_by_app_version"::text, 'updated_by_db_role', NEW."updated_by_db_role"::text, 'deleted_at', NEW."deleted_at"::text, 'deleted_by_user_id', NEW."deleted_by_user_id"::text, 'deleted_by_app_id', NEW."deleted_by_app_id"::text, 'deleted_by_app_version', NEW."deleted_by_app_version"::text, 'deleted_by_db_role', NEW."deleted_by_db_role"::text), current_setting('ctx.trace_id'), NULLIF(current_setting('ctx.span_id', true), ''), NEW.updated_at, NEW.updated_by_user_id, NEW.updated_by_app_id, NEW.updated_by_app_version, coalesce(nullif(current_setting('role'), 'none'), session_user));
  END IF;
  RETURN NULL;
END
$$;
CREATE OR REPLACE FUNCTION "fin"."expenses_set_identity"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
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
CREATE OR REPLACE FUNCTION "fin"."expenses_validate"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF (TG_OP = 'INSERT' OR NEW."spent_on" IS DISTINCT FROM OLD."spent_on") AND NEW."spent_on" > (now() AT TIME ZONE coalesce(nullif(current_setting('ctx.time_zone', true), ''), 'UTC'))::date THEN
    RAISE EXCEPTION 'after-today' USING ERRCODE = 'check_violation', CONSTRAINT = 'expenses_spent_on_max_date';
  END IF;
  RETURN NEW;
END
$$;
CREATE OR REPLACE FUNCTION "fin"."expenses_set_updated"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF (NEW."spent_on", NEW."description", NEW."category_id", NEW."amount") IS DISTINCT FROM (OLD."spent_on", OLD."description", OLD."category_id", OLD."amount") THEN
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
CREATE OR REPLACE FUNCTION "fin"."expenses_soft_delete"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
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
CREATE OR REPLACE FUNCTION "fin"."expense_record_change"() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO "fin"."expense_changes" ("expense_id", owner_user_id, kind, before, after, trace_id, span_id, created_at, created_by_user_id, created_by_app_id, created_by_app_version, created_by_db_role)
      VALUES (NEW."id", NEW.owner_user_id, 'created', NULL, jsonb_build_object('id', NEW."id"::text, 'spent_on', NEW."spent_on"::text, 'description', NEW."description"::text, 'category_id', NEW."category_id"::text, 'amount', NEW."amount"::text, 'created_at', NEW."created_at"::text, 'created_by_user_id', NEW."created_by_user_id"::text, 'created_by_app_id', NEW."created_by_app_id"::text, 'created_by_app_version', NEW."created_by_app_version"::text, 'created_by_db_role', NEW."created_by_db_role"::text, 'updated_at', NEW."updated_at"::text, 'updated_by_user_id', NEW."updated_by_user_id"::text, 'updated_by_app_id', NEW."updated_by_app_id"::text, 'updated_by_app_version', NEW."updated_by_app_version"::text, 'updated_by_db_role', NEW."updated_by_db_role"::text, 'deleted_at', NEW."deleted_at"::text, 'deleted_by_user_id', NEW."deleted_by_user_id"::text, 'deleted_by_app_id', NEW."deleted_by_app_id"::text, 'deleted_by_app_version', NEW."deleted_by_app_version"::text, 'deleted_by_db_role', NEW."deleted_by_db_role"::text, 'owner_user_id', NEW."owner_user_id"::text), current_setting('ctx.trace_id'), NULLIF(current_setting('ctx.span_id', true), ''), NEW.created_at, NEW.created_by_user_id, NEW.created_by_app_id, NEW.created_by_app_version, coalesce(nullif(current_setting('role'), 'none'), session_user));
  ELSIF (NEW."id", NEW."owner_user_id", NEW."created_at", NEW."created_by_user_id", NEW."created_by_app_id", NEW."created_by_app_version", NEW."created_by_db_role") IS DISTINCT FROM (OLD."id", OLD."owner_user_id", OLD."created_at", OLD."created_by_user_id", OLD."created_by_app_id", OLD."created_by_app_version", OLD."created_by_db_role") THEN
    RAISE EXCEPTION 'changing a key or identity column of %.% is refused', TG_TABLE_SCHEMA, TG_TABLE_NAME
      USING ERRCODE = 'feature_not_supported';
  ELSIF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
    INSERT INTO "fin"."expense_changes" ("expense_id", owner_user_id, kind, before, after, trace_id, span_id, created_at, created_by_user_id, created_by_app_id, created_by_app_version, created_by_db_role)
      VALUES (NEW."id", NEW.owner_user_id, 'soft_deleted', jsonb_build_object('id', OLD."id"::text, 'spent_on', OLD."spent_on"::text, 'description', OLD."description"::text, 'category_id', OLD."category_id"::text, 'amount', OLD."amount"::text, 'created_at', OLD."created_at"::text, 'created_by_user_id', OLD."created_by_user_id"::text, 'created_by_app_id', OLD."created_by_app_id"::text, 'created_by_app_version', OLD."created_by_app_version"::text, 'created_by_db_role', OLD."created_by_db_role"::text, 'updated_at', OLD."updated_at"::text, 'updated_by_user_id', OLD."updated_by_user_id"::text, 'updated_by_app_id', OLD."updated_by_app_id"::text, 'updated_by_app_version', OLD."updated_by_app_version"::text, 'updated_by_db_role', OLD."updated_by_db_role"::text, 'deleted_at', OLD."deleted_at"::text, 'deleted_by_user_id', OLD."deleted_by_user_id"::text, 'deleted_by_app_id', OLD."deleted_by_app_id"::text, 'deleted_by_app_version', OLD."deleted_by_app_version"::text, 'deleted_by_db_role', OLD."deleted_by_db_role"::text, 'owner_user_id', OLD."owner_user_id"::text), jsonb_build_object('id', NEW."id"::text, 'spent_on', NEW."spent_on"::text, 'description', NEW."description"::text, 'category_id', NEW."category_id"::text, 'amount', NEW."amount"::text, 'created_at', NEW."created_at"::text, 'created_by_user_id', NEW."created_by_user_id"::text, 'created_by_app_id', NEW."created_by_app_id"::text, 'created_by_app_version', NEW."created_by_app_version"::text, 'created_by_db_role', NEW."created_by_db_role"::text, 'updated_at', NEW."updated_at"::text, 'updated_by_user_id', NEW."updated_by_user_id"::text, 'updated_by_app_id', NEW."updated_by_app_id"::text, 'updated_by_app_version', NEW."updated_by_app_version"::text, 'updated_by_db_role', NEW."updated_by_db_role"::text, 'deleted_at', NEW."deleted_at"::text, 'deleted_by_user_id', NEW."deleted_by_user_id"::text, 'deleted_by_app_id', NEW."deleted_by_app_id"::text, 'deleted_by_app_version', NEW."deleted_by_app_version"::text, 'deleted_by_db_role', NEW."deleted_by_db_role"::text, 'owner_user_id', NEW."owner_user_id"::text), current_setting('ctx.trace_id'), NULLIF(current_setting('ctx.span_id', true), ''), NEW.deleted_at, NEW.deleted_by_user_id, NEW.deleted_by_app_id, NEW.deleted_by_app_version, coalesce(nullif(current_setting('role'), 'none'), session_user));
  ELSIF (NEW."spent_on", NEW."description", NEW."category_id", NEW."amount") IS DISTINCT FROM (OLD."spent_on", OLD."description", OLD."category_id", OLD."amount") THEN
    INSERT INTO "fin"."expense_changes" ("expense_id", owner_user_id, kind, before, after, trace_id, span_id, created_at, created_by_user_id, created_by_app_id, created_by_app_version, created_by_db_role)
      VALUES (NEW."id", NEW.owner_user_id, 'updated', jsonb_build_object('id', OLD."id"::text, 'spent_on', OLD."spent_on"::text, 'description', OLD."description"::text, 'category_id', OLD."category_id"::text, 'amount', OLD."amount"::text, 'created_at', OLD."created_at"::text, 'created_by_user_id', OLD."created_by_user_id"::text, 'created_by_app_id', OLD."created_by_app_id"::text, 'created_by_app_version', OLD."created_by_app_version"::text, 'created_by_db_role', OLD."created_by_db_role"::text, 'updated_at', OLD."updated_at"::text, 'updated_by_user_id', OLD."updated_by_user_id"::text, 'updated_by_app_id', OLD."updated_by_app_id"::text, 'updated_by_app_version', OLD."updated_by_app_version"::text, 'updated_by_db_role', OLD."updated_by_db_role"::text, 'deleted_at', OLD."deleted_at"::text, 'deleted_by_user_id', OLD."deleted_by_user_id"::text, 'deleted_by_app_id', OLD."deleted_by_app_id"::text, 'deleted_by_app_version', OLD."deleted_by_app_version"::text, 'deleted_by_db_role', OLD."deleted_by_db_role"::text, 'owner_user_id', OLD."owner_user_id"::text), jsonb_build_object('id', NEW."id"::text, 'spent_on', NEW."spent_on"::text, 'description', NEW."description"::text, 'category_id', NEW."category_id"::text, 'amount', NEW."amount"::text, 'created_at', NEW."created_at"::text, 'created_by_user_id', NEW."created_by_user_id"::text, 'created_by_app_id', NEW."created_by_app_id"::text, 'created_by_app_version', NEW."created_by_app_version"::text, 'created_by_db_role', NEW."created_by_db_role"::text, 'updated_at', NEW."updated_at"::text, 'updated_by_user_id', NEW."updated_by_user_id"::text, 'updated_by_app_id', NEW."updated_by_app_id"::text, 'updated_by_app_version', NEW."updated_by_app_version"::text, 'updated_by_db_role', NEW."updated_by_db_role"::text, 'deleted_at', NEW."deleted_at"::text, 'deleted_by_user_id', NEW."deleted_by_user_id"::text, 'deleted_by_app_id', NEW."deleted_by_app_id"::text, 'deleted_by_app_version', NEW."deleted_by_app_version"::text, 'deleted_by_db_role', NEW."deleted_by_db_role"::text, 'owner_user_id', NEW."owner_user_id"::text), current_setting('ctx.trace_id'), NULLIF(current_setting('ctx.span_id', true), ''), NEW.updated_at, NEW.updated_by_user_id, NEW.updated_by_app_id, NEW.updated_by_app_version, coalesce(nullif(current_setting('role'), 'none'), session_user));
  END IF;
  RETURN NULL;
END
$$;
CREATE OR REPLACE TRIGGER set_identity BEFORE INSERT ON "fin"."categories" FOR EACH ROW EXECUTE FUNCTION "fin"."categories_set_identity"();
CREATE OR REPLACE TRIGGER set_updated BEFORE UPDATE ON "fin"."categories" FOR EACH ROW EXECUTE FUNCTION "fin"."categories_set_updated"();
CREATE OR REPLACE TRIGGER soft_delete BEFORE UPDATE ON "fin"."categories" FOR EACH ROW EXECUTE FUNCTION "fin"."categories_soft_delete"();
CREATE OR REPLACE TRIGGER refuse_delete BEFORE DELETE ON "fin"."categories" FOR EACH ROW EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER refuse_truncate BEFORE TRUNCATE ON "fin"."categories" FOR EACH STATEMENT EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER record_change AFTER INSERT OR UPDATE ON "fin"."categories" FOR EACH ROW EXECUTE FUNCTION "fin"."category_record_change"();
CREATE OR REPLACE TRIGGER refuse_change BEFORE UPDATE OR DELETE ON "fin"."category_changes" FOR EACH ROW EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER refuse_truncate BEFORE TRUNCATE ON "fin"."category_changes" FOR EACH STATEMENT EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER refuse_change BEFORE UPDATE OR DELETE ON "fin"."expense_changes" FOR EACH ROW EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER refuse_truncate BEFORE TRUNCATE ON "fin"."expense_changes" FOR EACH STATEMENT EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER set_identity BEFORE INSERT ON "fin"."expenses" FOR EACH ROW EXECUTE FUNCTION "fin"."expenses_set_identity"();
CREATE OR REPLACE TRIGGER validate BEFORE INSERT OR UPDATE ON "fin"."expenses" FOR EACH ROW EXECUTE FUNCTION "fin"."expenses_validate"();
CREATE OR REPLACE TRIGGER set_updated BEFORE UPDATE ON "fin"."expenses" FOR EACH ROW EXECUTE FUNCTION "fin"."expenses_set_updated"();
CREATE OR REPLACE TRIGGER soft_delete BEFORE UPDATE ON "fin"."expenses" FOR EACH ROW EXECUTE FUNCTION "fin"."expenses_soft_delete"();
CREATE OR REPLACE TRIGGER refuse_delete BEFORE DELETE ON "fin"."expenses" FOR EACH ROW EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER refuse_truncate BEFORE TRUNCATE ON "fin"."expenses" FOR EACH STATEMENT EXECUTE FUNCTION sys.refuse_change();
CREATE OR REPLACE TRIGGER record_change AFTER INSERT OR UPDATE ON "fin"."expenses" FOR EACH ROW EXECUTE FUNCTION "fin"."expense_record_change"();
GRANT SELECT ON "fin"."categories" TO "fin_rdr_grp";
GRANT SELECT ON "fin"."categories" TO "fin_wrtr_grp";
GRANT SELECT ON "fin"."categories" TO "audit_rdr_grp";
GRANT SELECT ON "fin"."category_changes" TO "audit_rdr_grp";
ALTER TABLE "fin"."expense_changes" FORCE ROW LEVEL SECURITY;
GRANT SELECT ON "fin"."expense_changes" TO "audit_rdr_grp";
GRANT SELECT ON "fin"."expense_changes" TO "fin_rdr_grp";
ALTER TABLE "fin"."expenses" FORCE ROW LEVEL SECURITY;
GRANT SELECT ON "fin"."expenses" TO "fin_rdr_grp";
GRANT SELECT ON "fin"."expenses" TO "fin_wrtr_grp";
GRANT INSERT ("spent_on") ON "fin"."expenses" TO "fin_wrtr_grp";
GRANT INSERT ("description") ON "fin"."expenses" TO "fin_wrtr_grp";
GRANT INSERT ("category_id") ON "fin"."expenses" TO "fin_wrtr_grp";
GRANT INSERT ("amount") ON "fin"."expenses" TO "fin_wrtr_grp";
GRANT UPDATE ("spent_on") ON "fin"."expenses" TO "fin_wrtr_grp";
GRANT UPDATE ("description") ON "fin"."expenses" TO "fin_wrtr_grp";
GRANT UPDATE ("category_id") ON "fin"."expenses" TO "fin_wrtr_grp";
GRANT UPDATE ("amount") ON "fin"."expenses" TO "fin_wrtr_grp";
GRANT UPDATE ("deleted_at") ON "fin"."expenses" TO "fin_wrtr_grp";
GRANT SELECT ON "fin"."expenses" TO "audit_rdr_grp";
GRANT SELECT ("deleted_at") ON "iam"."apps" TO "fin_rdr_grp";
GRANT SELECT ("id") ON "iam"."apps" TO "fin_rdr_grp";
GRANT SELECT ("deleted_at") ON "iam"."apps" TO "fin_wrtr_grp";
GRANT SELECT ("id") ON "iam"."apps" TO "fin_wrtr_grp";
GRANT SELECT ("deleted_at") ON "iam"."titles" TO "fin_rdr_grp";
GRANT SELECT ("id") ON "iam"."titles" TO "fin_rdr_grp";
GRANT SELECT ("label") ON "iam"."titles" TO "fin_rdr_grp";
GRANT SELECT ("deleted_at") ON "iam"."user_profiles" TO "fin_rdr_grp";
GRANT SELECT ("display_name") ON "iam"."user_profiles" TO "fin_rdr_grp";
GRANT SELECT ("first_name") ON "iam"."user_profiles" TO "fin_rdr_grp";
GRANT SELECT ("last_name") ON "iam"."user_profiles" TO "fin_rdr_grp";
GRANT SELECT ("login") ON "iam"."user_profiles" TO "fin_rdr_grp";
GRANT SELECT ("role_id") ON "iam"."user_profiles" TO "fin_rdr_grp";
GRANT SELECT ("title_id") ON "iam"."user_profiles" TO "fin_rdr_grp";
GRANT SELECT ("user_id") ON "iam"."user_profiles" TO "fin_rdr_grp";
GRANT SELECT ("display_name") ON "iam"."user_profiles" TO "fin_wrtr_grp";
GRANT SELECT ("user_id") ON "iam"."user_profiles" TO "fin_wrtr_grp";
GRANT SELECT ("deleted_at") ON "iam"."users" TO "fin_rdr_grp";
GRANT SELECT ("id") ON "iam"."users" TO "fin_rdr_grp";
GRANT SELECT ("kind") ON "iam"."users" TO "fin_rdr_grp";
GRANT SELECT ("deleted_at") ON "iam"."users" TO "fin_wrtr_grp";
GRANT SELECT ("id") ON "iam"."users" TO "fin_wrtr_grp";
GRANT SELECT ("kind") ON "iam"."users" TO "fin_wrtr_grp";
GRANT USAGE ON SCHEMA "fin" TO "audit_rdr_grp";
GRANT USAGE ON SCHEMA "fin" TO "fin_rdr_grp";
GRANT USAGE ON SCHEMA "fin" TO "fin_wrtr_grp";
GRANT USAGE ON SCHEMA "iam" TO "fin_rdr_grp";
GRANT USAGE ON SCHEMA "iam" TO "fin_wrtr_grp";
GRANT USAGE ON SCHEMA "sys" TO "audit_rdr_grp";
GRANT USAGE ON SCHEMA "sys" TO "fin_rdr_grp";
GRANT USAGE ON SCHEMA "sys" TO "fin_wrtr_grp";


-- Lookup rows for fin.categories, added by tools-schema (schema sync)
INSERT INTO "fin"."categories" ("id", "label") VALUES ('food', 'Food'), ('transport', 'Transport'), ('housing', 'Housing'), ('utilities', 'Utilities'), ('entertainment', 'Entertainment'), ('health', 'Health'), ('other', 'Other');
