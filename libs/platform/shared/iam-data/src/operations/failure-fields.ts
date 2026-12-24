import { DatabaseQueryError } from 'platform-shared-postgres';
import { QueryRefusedError } from './errors.ts';

/** What a log line may say about a failed data command (spec 012 FR-020): never the message, which may quote a value. */
export interface FailureFields {
  /** The error's class, e.g. `DatabaseQueryError`; `unknown` for a thrown value that is not an Error. */
  readonly errorName: string;
  /** PostgreSQL's SQLSTATE for a failed query, or the fixed reason a query was refused; null for the others. */
  readonly errorCode: string | null;
  /** The constraint a failed query broke, when the database names one. */
  readonly constraintName: string | null;
}

/**
 * The fields a service logs for a caught data error: `DatabaseQueryError`, `QueryRefusedError`, `NotFoundError`,
 * `RequestContextError`, or anything else thrown. Read from each class's own typed fields, so every service logs
 * them the same way. Here because this library defines three of the classes and depends on the fourth's
 * (`platform-shared-postgres`), and every service that reads or writes a domain uses it.
 */
export function failureFields(error: unknown): FailureFields {
  if (error instanceof DatabaseQueryError) {return { errorName: error.name, errorCode: error.code ?? null, constraintName: error.constraint ?? null };}
  if (error instanceof QueryRefusedError) {return { errorName: error.name, errorCode: error.reason, constraintName: null };}
  // RequestContextError names only a field and NotFoundError only its dataset, so for them, as for any other Error,
  // the class says why
  if (error instanceof Error) {return { errorName: error.name, errorCode: null, constraintName: null };}
  return { errorName: 'unknown', errorCode: null, constraintName: null };
}
