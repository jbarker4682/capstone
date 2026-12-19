import { DatabaseError, Pool, type PoolClient } from 'pg';
import { inSpan, type SpanOptions } from 'platform-shared-tracing';
import { checkConfig, type CheckedConfig, type DatabaseConfig } from './config.ts';
import { DatabaseConnectionError, DatabaseQueryError } from './errors.ts';
import { isSqlStatement, sql, toJsonParameter, type SqlStatement } from './sql.ts';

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

// Node's codes for a host that can't be reached or a socket that broke
const CONNECTION_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
]);

// pg's own messages for a connect timeout, a dropped connection, and a query that got no answer
const CONNECTION_MESSAGES = ['timeout expired', 'Connection terminated', 'Query read timeout'];

function isConnectionFailure(error: Error): boolean {
  const code = 'code' in error ? error.code : undefined;
  if (typeof code === 'string' && CONNECTION_CODES.has(code)) {return true;}
  return CONNECTION_MESSAGES.some((message) => error.message.startsWith(message));
}

/** Maps a driver error to the library's errors, with the password redacted (FR-009, FR-010). */
export function toDatabaseError(error: unknown, url: string): DatabaseQueryError | DatabaseConnectionError {
  if (error instanceof DatabaseError) {
    const reason: { code?: string; constraint?: string } = {};
    if (error.code !== undefined) {reason.code = error.code;}
    if (error.constraint !== undefined) {reason.constraint = error.constraint;}
    return new DatabaseQueryError(error.message, url, reason);
  }
  if (error instanceof Error) {
    return isConnectionFailure(error)
      ? new DatabaseConnectionError(error.message, url)
      : new DatabaseQueryError(error.message, url);
  }
  return new DatabaseQueryError(String(error), url);
}

type Executor = Pick<Pool, 'query'> | Pick<PoolClient, 'query'>;

// The database's code says why without values; the message may quote them
function errorType(error: unknown): string {
  if (error instanceof DatabaseQueryError && error.code !== undefined) {return error.code;}
  return error instanceof Error ? error.name : 'unknown';
}

// A client span, a child of whatever span is active (FR-017). The attribute is the current stable database semantic
// convention; no statement text, since bootstrap statements hold password literals (spec 013 phase 2 plan P4)
const SPAN: SpanOptions = { kind: 'client', attributes: { 'db.system.name': 'postgresql' }, errorType };

function bind(executor: () => Executor, url: string): Queryable {
  const run = (statement: SqlStatement) =>
    inSpan('db.query', SPAN, async () => {
      if (!isSqlStatement(statement)) {throw new TypeError('query and execute accept only statements made by sql');}
      try {
        return await executor().query<Record<string, unknown>>(statement.text, statement.values.map(toJsonParameter));
      } catch (error) {
        throw toDatabaseError(error, url);
      }
    });
  return {
    query: async (statement, parse) => (await run(statement)).rows.map(parse),
    execute: async (statement) => (await run(statement)).rowCount ?? 0,
  };
}

function createPool(config: CheckedConfig): Pool {
  const pool = new Pool({
    connectionString: config.url,
    max: config.maxConnections,
    connectionTimeoutMillis: config.connectTimeoutMs,
    // Session defaults for every connection; a transaction may still say otherwise, which no code here does
    options: `-c statement_timeout=${config.statementTimeoutMs}${config.readOnly ? ' -c default_transaction_read_only=on' : ''}`,
    // A second past the server's timeout, so the server's error (with its code) normally comes first; this one
    // only ends a wait on a connection that stopped answering (critique R1-C2)
    query_timeout: config.statementTimeoutMs + 1000,
  });
  // pg-pool already discards an idle client that fails; without a listener Node would crash the process.
  // The library writes no logs (clarification 4).
  pool.on('error', () => undefined);
  return pool;
}

/** Checks the config, then creates the pool lazily; throws DatabaseConfigError before any query (FR-003). */
export function createDatabase(config: DatabaseConfig): Database {
  const checked = checkConfig(config);
  let pool: Pool | undefined;
  const getPool = () => (pool ??= createPool(checked));

  const inTransaction = async <T>(work: (tx: Queryable) => Promise<T>): Promise<T> => {
    let client: PoolClient;
    try {
      client = await getPool().connect();
    } catch (error) {
      throw toDatabaseError(error, checked.url);
    }
    // pg-pool only listens for errors on idle clients; without this, a connection lost while `work` awaits
    // something other than a query would emit an unhandled 'error' and crash the process (PR #82 review)
    let lost: Error | undefined;
    const onError = (error: Error) => {
      lost = error;
    };
    client.on('error', onError);
    const release = (error?: Error) => {
      client.off('error', onError);
      // A broken client is destroyed rather than returned to the pool (critique R1-C2)
      client.release(error ?? lost);
    };

    const tx = bind(() => client, checked.url);
    try {
      await tx.execute(sql`BEGIN`);
      const result = await work(tx);
      if (lost) {throw toDatabaseError(lost, checked.url);}
      // PostgreSQL answers COMMIT on an aborted transaction (a statement failed and `work` caught it) with a
      // successful ROLLBACK, so the command tag is the only sign nothing was saved (PR #82 review)
      const commit = await client.query('COMMIT').catch((error: unknown) => {
        throw toDatabaseError(error, checked.url);
      });
      if (commit.command === 'ROLLBACK') {
        throw new DatabaseQueryError(
          'the transaction was rolled back because a statement in it failed',
          checked.url,
        );
      }
      release();
      return result;
    } catch (error) {
      if (lost) {
        release();
        throw error;
      }
      try {
        await tx.execute(sql`ROLLBACK`);
        release();
      } catch (rollbackError) {
        release(rollbackError instanceof Error ? rollbackError : new Error(String(rollbackError)));
      }
      throw error;
    }
  };

  const transaction = <T>(work: (tx: Queryable) => Promise<T>): Promise<T> => inSpan('db.transaction', SPAN, () => inTransaction(work));

  return {
    ...bind(getPool, checked.url),
    transaction,
    close: async () => {
      await pool?.end();
    },
  };
}
