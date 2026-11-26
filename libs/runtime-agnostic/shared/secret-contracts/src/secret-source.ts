import type { Env } from 'runtime-agnostic-shared-config';

// The one interface every secret is read through (ADR 0089): the process environment locally (filled by
// `bws run`), AWS Secrets Manager on AWS, memory in tests. Consumers name a secret; they never know the store.

/** Reads secrets by name at run time. A value never appears in an error, a log or a span. */
export interface SecretSource {
  /** The secret's value; refuses with `SecretError` when it is missing or cannot be read. */
  get(name: string): Promise<string>;
}

/** One option of a secret-source registry: it checks its own settings, then makes the source. */
export interface SecretSourceAdapter {
  /** The source, or every one of its settings errors at once. */
  create(env: Env): { source: SecretSource } | { errors: string[] };
}
