-- About 60 sample expenses over the last three months for the local user, across every category (FR-030, US1
-- scenario 5). Inserted as in real use: through the writer login, inside a request context, naming only the business
-- columns, so the identity columns, the row owner, and the change rows (with this run's trace) fill as they would for
-- the chat app (critique R6-C5). Run by `pnpm nx run platform-db-migrate-app:db-seed`; it adds nothing when the local
-- user already has expenses (soft-deleted ones count), so running it again never duplicates them.
BEGIN;

-- Transaction-local settings (true), so they end with this transaction
SELECT
  set_config('ctx.user_id', '00000000-0000-4000-8000-000000000100', true),
  set_config('ctx.app_id', 'platform-db-migrate-app', true),
  -- Marks these rows as sample data, not a release of the job
  set_config('ctx.app_version', '0.0.0-sample', true),
  set_config('ctx.trace_id', md5(random()::text), true);

-- Spread over the last 90 days, never in the future; one category in turn; amounts between 1 and 201
INSERT INTO fin.expenses (spent_on, description, category_id, amount)
SELECT
  current_date - ((n * 37) % 90),
  (ARRAY['Groceries', 'Bus pass', 'Rent share', 'Electricity bill', 'Cinema tickets', 'Pharmacy', 'Gift'])[1 + n % 7],
  (ARRAY['food', 'transport', 'housing', 'utilities', 'entertainment', 'health', 'other'])[1 + n % 7],
  round(1 + ((n * 7919) % 19900) / 100.0, 2)
FROM generate_series(1, 60) AS n
-- Row-level security shows the writer only the local user's rows, so this asks whether that user has any
WHERE NOT EXISTS (SELECT 1 FROM fin.expenses);

COMMIT;
