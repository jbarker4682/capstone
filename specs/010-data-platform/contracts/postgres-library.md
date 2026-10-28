# Contract: platform-shared-postgres public interface

Exported from `libs/platform/shared/postgres/src/index.ts` only (Principle IV). Signatures are the contract; bodies
are implementation.

```ts
export interface DatabaseConfig {
  url: string;
  maxConnections?: number;      // default 10
  connectTimeoutMs?: number;    // default 5000
  statementTimeoutMs?: number;  // default 30000
}

/** A parameterized statement. Only `sql` creates one, so caller input can never become SQL text (FR-005). */
export interface SqlStatement { readonly text: string; readonly values: readonly unknown[] }

/** Tagged template: each `${value}` becomes a `$n` parameter. */
export function sql(strings: TemplateStringsArray, ...values: unknown[]): SqlStatement;

/** Marks a value to be sent as JSON (for `jsonb` columns), so arrays and objects are not turned into SQL arrays. */
export function json(value: unknown): unknown;

export interface Queryable {
  /** Rows, each passed through `parse` (e.g. a zod schema's parse) before the caller sees it (FR-008). */
  query<T>(statement: SqlStatement, parse: (row: unknown) => T): Promise<T[]>;
  /** Statements without rows to read; returns the affected row count. */
  execute(statement: SqlStatement): Promise<number>;
}

export interface Database extends Queryable {
  /** Commits when `work` resolves; rolls back and rethrows when it rejects (FR-006). */
  transaction<T>(work: (tx: Queryable) => Promise<T>): Promise<T>;
  /** Closes every pooled connection (FR-004). */
  close(): Promise<void>;
}

/** Checks the config, then creates the pool lazily; throws DatabaseConfigError before any query (FR-003). */
export function createDatabase(config: DatabaseConfig): Database;

/** File names applied by this run, in order; empty means nothing was pending (FR-013). */
export interface MigrationReport { readonly applied: readonly string[] }
/** Applies pending `<version>_<name>.sql` files from `folder` in order (FR-012 to FR-017). */
export function migrate(database: Database, options: { folder: string }): Promise<MigrationReport>;

export class DatabaseConfigError extends Error { readonly setting: string }
/** A failed query; `code` and `constraint` keep the database's reason (FR-009). */
export class DatabaseQueryError extends Error { readonly code?: string; readonly constraint?: string }
/** Unreachable database or connect timeout (FR-010). */
export class DatabaseConnectionError extends Error {}
/** Failed or mismatched migration; names the migration file (FR-014, FR-015). */
export class MigrationError extends Error { readonly migration: string }
```

Rules:

- `SqlStatement` objects are created only by `sql`; `query`/`execute` reject anything else at the type level and
  at run time (FR-005).
- Every error message is passed through password redaction (FR-009, SC-005).
- The library writes no log lines (clarification 4).
- `pg` types never appear in this interface, so the driver can change without breaking consumers.
