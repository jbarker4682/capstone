-- Helper objects, added by tools-schema (schema sync)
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
