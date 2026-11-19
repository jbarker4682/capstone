-- Helper objects, added by tools-schema (schema sync)
CREATE OR REPLACE FUNCTION "fin"."expenses_validate"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF (TG_OP = 'INSERT' OR NEW."spent_on" IS DISTINCT FROM OLD."spent_on") AND NEW."spent_on" > (now() AT TIME ZONE coalesce(nullif(current_setting('ctx.time_zone', true), ''), 'UTC'))::date THEN
    RAISE EXCEPTION 'after-today' USING ERRCODE = 'check_violation', CONSTRAINT = 'expenses_spent_on_max_date';
  END IF;
  RETURN NEW;
END
$$;
CREATE OR REPLACE TRIGGER validate BEFORE INSERT OR UPDATE ON "fin"."expenses" FOR EACH ROW EXECUTE FUNCTION "fin"."expenses_validate"();
