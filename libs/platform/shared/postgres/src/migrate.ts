import type { Database, Queryable } from './database.ts';
import { MigrationError } from './errors.ts';
import { compareHistory, readMigrations, type AppliedMigration } from './migration-files.ts';
import { quoteIdent } from './quote.ts';
import { DB_MIGRATOR_BASE, groupName, roleBase } from './role-names.ts';
import { withSettings, type Settings } from './settings.ts';
import { compiledStatement, fileStatement, sql } from './sql.ts';

/** File names applied by this run, in order; empty means nothing was pending (FR-013). */
export interface MigrationReport {
  readonly applied: readonly string[];
}

/** Who runs the migrations; every step, seed rows included, records it (spec 011 FR-048). */
export interface MigrationIdentity {
  /** A seeded `iam.users` id, e.g. the migration job's system user. */
  readonly userId: string;
  readonly appId: string;
  readonly appVersion: string;
  /** W3C trace id of this run. */
  readonly traceId: string;
}

export interface MigrateOptions {
  readonly folder: string;
  /** The domain whose history this folder is, e.g. `iam` or `fin`. */
  readonly domain: string;
  readonly identity: MigrationIdentity;
  /**
   * Extensions the migrations need, installed into `sys` before any file runs, on every run, so an upgrade gets one
   * added later (e.g. `['pg_trgm']` for the matcher's indexes). Required, so no caller forgets them; pass `[]` for
   * none. The migrator can install only trusted extensions (bootstrap grants it CREATE on the database, issue #140).
   */
  readonly extensions: readonly string[];
}

/** The group role every tenant's migrator login belongs to (spec 011 contracts/roles.md, ADR 0070). */
export const DB_MIGRATOR_GROUP = groupName(DB_MIGRATOR_BASE);

/**
 * The platform group that reads every user's rows, every history table and the migration history (ADR 0038,
 * ADR 0073). No domain owns it: every bootstrap creates it, and `migrate()` grants it its `sys` reads.
 */
export const AUDIT_READER = groupName(roleBase('audit', 'reader'));

const DOMAIN = /^[a-z]{3,4}$/;
// An extension name is part of the statement text (CREATE EXTENSION takes no parameters), so only plain names pass
const EXTENSION = /^[a-z][a-z0-9_]*$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const APP_ID = /^[a-z][a-z0-9-]*$/;
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
// W3C trace context: 32 lowercase hex characters, not all zero
const TRACE_ID = /^(?!0{32})[0-9a-f]{32}$/;

/**
 * The request context a `sys` write records, under the same rules as the request context (spec 011 data-model.md
 * "Validation rules"), checked before any SQL so a bad value never reaches a column default (critique R5-C1).
 */
export function identitySettings(identity: MigrationIdentity): Settings {
  if (!UUID.test(identity.userId)) {throw new TypeError('identity.userId must be a lowercase uuid');}
  if (!APP_ID.test(identity.appId)) {throw new TypeError('identity.appId must match ^[a-z][a-z0-9-]*$');}
  if (!SEMVER.test(identity.appVersion)) {throw new TypeError('identity.appVersion must be a semver version');}
  if (!TRACE_ID.test(identity.traceId)) {throw new TypeError('identity.traceId must be 32 lowercase hex characters');}
  return {
    'ctx.user_id': identity.userId,
    'ctx.app_id': identity.appId,
    'ctx.app_version': identity.appVersion,
    'ctx.trace_id': identity.traceId,
  };
}

function checkOptions(options: MigrateOptions): Settings {
  if (!DOMAIN.test(options.domain)) {throw new TypeError('domain must match ^[a-z]{3,4}$');}
  const settings = identitySettings(options.identity);
  for (const extension of options.extensions) {
    if (!EXTENSION.test(extension)) {throw new TypeError(`extension ${extension} must match ^[a-z][a-z0-9_]*$`);}
  }
  return settings;
}

function parseApplied(row: unknown): AppliedMigration {
  if (
    typeof row === 'object' &&
    row !== null &&
    'version' in row &&
    typeof row.version === 'number' &&
    'name' in row &&
    typeof row.name === 'string' &&
    'checksum' in row &&
    typeof row.checksum === 'string'
  ) {
    return { version: row.version, name: row.name, checksum: row.checksum };
  }
  throw new TypeError('schema_migrations row has an unexpected shape');
}

export function parseExists(row: unknown): boolean {
  if (typeof row === 'object' && row !== null && 'exists' in row && typeof row.exists === 'boolean') {return row.exists;}
  throw new TypeError('to_regclass row has an unexpected shape');
}

/** Serializes every migration run on one database; the value is arbitrary but must never change (spec 011 FR-029). */
const MIGRATION_LOCK_KEY = 2_011_029;

// A transaction-scoped advisory lock is released at commit or rollback, so it needs no dedicated connection
function locked<T>(database: Database, settings: Settings, work: (tx: Queryable) => Promise<T>): Promise<T> {
  return withSettings(database, settings, async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${MIGRATION_LOCK_KEY})`);
    return work(tx);
  });
}

// One history for every domain, in the bootstrap-created sys schema. Created here, and only here, so its shape has
// one owner (critique R4-C8). Append-only even for its owner: the trigger refuses UPDATE, DELETE, and TRUNCATE
// (critique R5-C7); sys.refuse_change() is the shared refuse function.
async function createHistory(tx: Queryable): Promise<void> {
  await tx.execute(sql`
    CREATE TABLE sys.schema_migrations (
      domain text NOT NULL CHECK (domain ~ '^[a-z]{3,4}$'),
      version integer NOT NULL,
      name text NOT NULL,
      checksum text NOT NULL,
      trace_id text NOT NULL CHECK (trace_id ~ '^[0-9a-f]{32}$'),
      created_at timestamptz NOT NULL DEFAULT now(),
      created_by_user_id uuid NOT NULL DEFAULT current_setting('ctx.user_id')::uuid,
      created_by_app_id text NOT NULL DEFAULT current_setting('ctx.app_id'),
      created_by_app_version text NOT NULL DEFAULT current_setting('ctx.app_version'),
      created_by_db_role text NOT NULL DEFAULT current_user,
      PRIMARY KEY (domain, version)
    )
  `);
  await tx.execute(sql`CREATE INDEX schema_migrations_created_at_idx ON sys.schema_migrations (created_at)`);
  await tx.execute(sql`
    CREATE OR REPLACE FUNCTION sys.refuse_change() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
    BEGIN
      RAISE EXCEPTION '% on %.% is refused: rows are append-only', TG_OP, TG_TABLE_SCHEMA, TG_TABLE_NAME
        USING ERRCODE = 'insufficient_privilege';
    END
    $$
  `);
  await tx.execute(sql`
    CREATE TRIGGER schema_migrations_refuse_change BEFORE UPDATE OR DELETE ON sys.schema_migrations
      FOR EACH ROW EXECUTE FUNCTION sys.refuse_change()
  `);
  await tx.execute(sql`
    CREATE TRIGGER schema_migrations_refuse_truncate BEFORE TRUNCATE ON sys.schema_migrations
      FOR EACH STATEMENT EXECUTE FUNCTION sys.refuse_change()
  `);
  // The migrator owns sys, so the audit group's reads are granted here, once, when the history is created; the RDS
  // admin that runs the bootstrap does not own sys and cannot grant on it
  const auditReader = quoteIdent(AUDIT_READER);
  await tx.execute(compiledStatement(`GRANT USAGE ON SCHEMA sys TO ${auditReader}`, []));
  await tx.execute(compiledStatement(`GRANT SELECT ON sys.schema_migrations TO ${auditReader}`, []));
}

// The tenant's go-live record (ADR 0095): one row at most, written once by the go-live command and never changed, so
// dropTenant refuses a live tenant. Created beside the history, by the migrator that owns sys, on its own check: a
// database migrated before the record existed (the demo's) gets it on its next run. Append-only through the shared
// refuse function, which the history's creation made.
async function createGoLive(tx: Queryable): Promise<void> {
  await tx.execute(sql`
    CREATE TABLE sys.go_live (
      singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
      trace_id text NOT NULL CHECK (trace_id ~ '^[0-9a-f]{32}$'),
      created_at timestamptz NOT NULL DEFAULT now(),
      created_by_user_id uuid NOT NULL DEFAULT current_setting('ctx.user_id')::uuid,
      created_by_app_id text NOT NULL DEFAULT current_setting('ctx.app_id'),
      created_by_app_version text NOT NULL DEFAULT current_setting('ctx.app_version'),
      created_by_db_role text NOT NULL DEFAULT current_user
    )
  `);
  await tx.execute(sql`CREATE INDEX go_live_created_at_idx ON sys.go_live (created_at)`);
  await tx.execute(sql`
    CREATE TRIGGER go_live_refuse_change BEFORE UPDATE OR DELETE ON sys.go_live
      FOR EACH ROW EXECUTE FUNCTION sys.refuse_change()
  `);
  await tx.execute(sql`
    CREATE TRIGGER go_live_refuse_truncate BEFORE TRUNCATE ON sys.go_live
      FOR EACH STATEMENT EXECUTE FUNCTION sys.refuse_change()
  `);
  await tx.execute(compiledStatement(`GRANT SELECT ON sys.go_live TO ${quoteIdent(AUDIT_READER)}`, []));
}

/**
 * Applies pending `<version>_<name>.sql` files from `folder` in order, recording them under `domain` in
 * `sys.schema_migrations` (FR-012 to FR-017; spec 011 FR-026). Each file runs with `identity` as its request context.
 */
export async function migrate(database: Database, options: MigrateOptions): Promise<MigrationReport> {
  const settings = checkOptions(options);
  const { domain } = options;
  const files = await readMigrations(options.folder);
  // Two concurrent creations can still collide on the catalog, so this step takes the lock too
  await locked(database, settings, async (tx) => {
    const [exists] = await tx.query(sql`SELECT to_regclass('sys.schema_migrations') IS NOT NULL AS exists`, parseExists);
    if (!exists) {await createHistory(tx);}
    const [goLive] = await tx.query(sql`SELECT to_regclass('sys.go_live') IS NOT NULL AS exists`, parseExists);
    if (!goLive) {await createGoLive(tx);}
    for (const extension of options.extensions) {
      await tx.execute(compiledStatement(`CREATE EXTENSION IF NOT EXISTS ${quoteIdent(extension)} SCHEMA sys`, []));
    }
  });
  const history = await database.query(
    sql`SELECT version, name, checksum FROM sys.schema_migrations WHERE domain = ${domain}`,
    parseApplied,
  );
  const pending = compareHistory(files, history);

  const applied: string[] = [];
  for (const file of pending) {
    let ran: boolean;
    try {
      // The file and its history row commit together, or neither does (FR-014)
      ran = await locked(database, settings, async (tx) => {
        // Another run may have applied this version after the history above was read; it waited on the same lock.
        // Skip it only if that run applied the same file, or a build with different SQL would report success
        const [recorded] = await tx.query(
          sql`SELECT version, name, checksum FROM sys.schema_migrations WHERE domain = ${domain} AND version = ${file.version}`,
          parseApplied,
        );
        if (recorded) {
          if (recorded.checksum !== file.checksum) {
            throw new MigrationError(`${file.fileName} changed after it was applied`, '', file.fileName);
          }
          return false;
        }
        await tx.execute(fileStatement(file.content));
        await tx.execute(sql`
          INSERT INTO sys.schema_migrations (domain, version, name, checksum, trace_id)
          VALUES (${domain}, ${file.version}, ${file.name}, ${file.checksum}, ${options.identity.traceId})
        `);
        return true;
      });
    } catch (error) {
      if (error instanceof MigrationError) {throw error;}
      // The database reason is already redacted by the library's own errors
      const reason = error instanceof Error ? error.message : String(error);
      throw new MigrationError(`${file.fileName} failed: ${reason}`, '', file.fileName);
    }
    if (ran) {applied.push(file.fileName);}
  }
  return { applied };
}
