import type { LanguageModel } from '../../language-models/types.ts';
import type { BaseClientOptions } from '../../types.ts';

/**
 * Runtime options passed to `OllamaServiceProvider` when creating its Ollama client.
 */
export interface OllamaClientOptions extends BaseClientOptions {
  /**
   * Ollama server base URL (`http:` or `https:`).
   * @example 'http://127.0.0.1:11434'
   */
  readonly host: string;
}

/**
 * Low-level configuration passed directly to `createOllamaClient`.
 */
export interface OllamaClientConfig {
  /**
   * Ollama server base URL (`http:` or `https:`).
   * @example 'http://127.0.0.1:11434'
   */
  readonly host: string;

  /**
   * Provider-agnostic language model traits used by this client.
   * @example QWEN_3_6
   */
  readonly languageModel: LanguageModel;

  /**
   * Ollama wire model tag sent to `/api/chat`.
   * @example 'qwen3.6:27b'
   */
  readonly providerModelKey: string;

  /**
   * Maximum time in milliseconds a single request may run before timing out; defaults to `DEFAULT_TIMEOUT_IN_MS`.
   * @example 120_000
   */
  readonly timeoutInMs?: number;
}
