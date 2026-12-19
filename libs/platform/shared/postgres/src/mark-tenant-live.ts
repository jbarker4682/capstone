import type { Database, Queryable } from './database.ts';
import { identitySettings, parseExists, type MigrationIdentity } from './migrate.ts';
import { withSettings } from './settings.ts';
import { sql } from './sql.ts';

/** A tenant's go-live record (ADR 0095): when it went live, and the run that marked it. */
export interface GoLive {
  /** When the record was written, as an ISO 8601 string. */
  readonly since: string;
  /** The W3C trace id of the run that wrote it. */
  readonly traceId: string;
}

/** What `markTenantLive` found: the record it wrote, or the one already there (`already`). */
export interface MarkedLive extends GoLive {
  readonly already: boolean;
}

/** The refusal when the database has no go-live record table: migrate() creates it, so install or migrate runs first. */
export const NO_GO_LIVE_TABLE = 'sys.go_live does not exist: run install or migrate first';

// pg returns a timestamptz as a Date (no type parser is set in this library)
function parseGoLive(row: unknown): GoLive {
  if (
    typeof row === 'object' &&
    row !== null &&
    'created_at' in row &&
    row.created_at instanceof Date &&
    'trace_id' in row &&
    typeof row.trace_id === 'string'
  ) {
    return { since: row.created_at.toISOString(), traceId: row.trace_id };
  }
  throw new TypeError('go_live row has an unexpected shape');
}

async function requireGoLiveTable(tx: Queryable): Promise<void> {
  const [exists] = await tx.query(sql`SELECT to_regclass('sys.go_live') IS NOT NULL AS exists`, parseExists);
  if (!exists) {throw new Error(NO_GO_LIVE_TABLE);}
}

/**
 * The tenant's go-live record, or `undefined` when it has not gone live. Reads `sys`, so the session runs as the
 * migrator or a role that may read it; refuses (`NO_GO_LIVE_TABLE`) when the table is missing.
 */
export async function readGoLive(tx: Queryable): Promise<GoLive | undefined> {
  await requireGoLiveTable(tx);
  const [record] = await tx.query(sql`SELECT created_at, trace_id FROM sys.go_live`, parseGoLive);
  return record;
}

/**
 * Marks the tenant live, once (ADR 0095): writes its go-live record with `identity` as the request context, as the
 * migrator. A second call writes nothing and returns the first record with `already`. The insert decides which, so
 * two calls at once cannot both report writing it.
 */
export async function markTenantLive(database: Database, identity: MigrationIdentity): Promise<MarkedLive> {
  const settings = identitySettings(identity);
  return withSettings(database, settings, async (tx) => {
    await requireGoLiveTable(tx);
    const [written] = await tx.query(
      sql`INSERT INTO sys.go_live (trace_id) VALUES (${identity.traceId}) ON CONFLICT (singleton) DO NOTHING RETURNING created_at, trace_id`,
      parseGoLive,
    );
    if (written !== undefined) {return { ...written, already: false };}
    const record = await readGoLive(tx);
    // The insert met the record, and the table refuses deletes
    if (record === undefined) {throw new Error('sys.go_live refused the record but holds none');}
    return { ...record, already: true };
  });
}
