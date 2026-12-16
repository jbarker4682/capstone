import type { LanguageModel } from '../../language-models/types.ts';
import type { BaseClientOptions } from '../../types.ts';

/**
 * Runtime options passed to `ClaudeApiServiceProvider` when creating its Anthropic Messages API client.
 */
export interface ClaudeApiClientOptions extends BaseClientOptions {
  /**
   * Secret name passed to `secrets.get(apiKeySecretName)` before each request (ADR 0089).
   * @example 'ANTHROPIC_API_KEY'
   */
  readonly apiKeySecretName: string;

  /**
   * Anthropic Messages API base URL; defaults to `https://api.anthropic.com` when omitted.
   * @example 'https://api.anthropic.com'
   */
  readonly baseURL?: string;

  /**
   * Maximum SDK retries per call (429, 5xx, connection errors); tests of an unreachable server pass `0`.
   * @example 0
   */
  readonly maxRetries?: number;

  /**
   * Reply token limit (`max_tokens`); defaults to `4096`.
   * @example 4096
   */
  readonly maxTokens?: number;
}

/**
 * Low-level configuration passed directly to `createAnthropicClient`.
 */
export interface AnthropicClientConfig {
  /**
   * Messages API base URL (`https://api.anthropic.com` or a local stand-in in tests).
   * Required so `ANTHROPIC_BASE_URL` in the environment can never redirect the API key (#272).
   * @example 'https://api.anthropic.com'
   */
  readonly baseURL: string;

  /**
   * Provider-agnostic language model traits used by this client.
   * @example CLAUDE_HAIKU_5_5
   */
  readonly languageModel: LanguageModel;

  /**
   * Anthropic wire model identifier sent in `messages.create`.
   * @example 'claude-haiku-5-5'
   */
  readonly providerModelKey: string;

  /**
   * Returns the API key before each request so the caller reads it through `SecretSource` (ADR 0089).
   * @example () => secrets.get('ANTHROPIC_API_KEY')
   */
  readonly apiKey: () => Promise<string>;

  /**
   * Maximum SDK retries per call (429, 5xx, connection errors); tests of an unreachable server pass `0`.
   * @example 0
   */
  readonly maxRetries?: number;

  /**
   * Reply token limit (`max_tokens`); defaults to `4096`.
   * @example 4096
   */
  readonly maxTokens?: number;

  /**
   * Maximum time in milliseconds a single request may run before timing out; defaults to `DEFAULT_TIMEOUT_IN_MS`.
   * @example 120_000
   */
  readonly timeoutInMs?: number;
}
