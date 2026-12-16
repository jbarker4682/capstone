import type { Env } from 'runtime-agnostic-shared-config';

// The one interface every secret is read through (ADR 0089): the process environment locally (filled by
// `bws run`), AWS Secrets Manager on AWS, memory in tests. Consumers name a secret; they never know the store.

/**
 * Reads secrets by name at run time.
 * A secret value never appears in an error, a log, or a span.
 */
export interface SecretSource {
  /**
   * Returns the secret's current value for the given secret name.
   * Rejects with `SecretError` when the secret is missing or cannot be read.
   * @example await secrets.get('ANTHROPIC_API_KEY')
   */
  get(name: string): Promise<string>;
}

type SecretSourceResult = { readonly source: SecretSource } | { readonly errors: string[] };

/**
 * One option of a secret-source registry that validates its own settings and constructs a `SecretSource`.
 */
export interface SecretSourceAdapter {
  /**
   * Validates the adapter's required environment variables and builds its secret source.
   * Returns either the constructed source or all setting validation errors at once.
   * @example adapter.create(process.env)
   */
  create(env: Env): SecretSourceResult;
}
