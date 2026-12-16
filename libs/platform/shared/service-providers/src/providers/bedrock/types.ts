import type { LanguageModel } from '../../language-models/types.ts';
import type { BaseClientOptions } from '../../types.ts';

/**
 * Runtime options passed to `BedrockServiceProvider` when creating its Bedrock client.
 */
export interface BedrockClientOptions extends BaseClientOptions {
  /**
   * AWS Region serving Bedrock's Converse API (for example `'us-east-1'`).
   * @example 'us-east-1'
   */
  readonly region: string;

  /**
   * Alternate Bedrock runtime endpoint URL (for example a local HTTP/2 stand-in in tests).
   * Uses the Region's default Bedrock endpoint when omitted.
   * @example 'http://127.0.0.1:8080'
   */
  readonly endpoint?: string;

  /**
   * Maximum SDK attempts per call; tests of an unreachable server pass `1`.
   * Uses the AWS SDK default when omitted.
   * @example 1
   */
  readonly maxAttempts?: number;

  /**
   * Reply token limit; defaults to `4096`.
   * Bedrock stops a longer reply with stop reason `'max_tokens'`.
   * @example 4096
   */
  readonly maxTokens?: number;
}

/**
 * Low-level configuration passed directly to `createBedrockClient`.
 */
export interface BedrockClientConfig {
  /**
   * Provider-agnostic language model traits used by this client.
   * @example CLAUDE_HAIKU_5_5
   */
  readonly languageModel: LanguageModel;

  /**
   * Bedrock wire model or cross-Region inference profile identifier.
   * @example 'us.anthropic.claude-haiku-5-5'
   */
  readonly providerModelKey: string;

  /**
   * Alternate Bedrock runtime endpoint URL (for example a local HTTP/2 stand-in in tests).
   * @example 'http://127.0.0.1:8080'
   */
  readonly endpoint?: string;

  /**
   * Maximum SDK attempts per call; tests of an unreachable server pass `1`.
   * @example 1
   */
  readonly maxAttempts?: number;

  /**
   * Reply token limit; defaults to `4096`.
   * @example 4096
   */
  readonly maxTokens?: number;

  /**
   * AWS Region to call; falls back to `AWS_REGION` when omitted.
   * @example 'us-east-1'
   */
  readonly region?: string;

  /**
   * Maximum time in milliseconds a single request may run before timing out; defaults to `DEFAULT_TIMEOUT_IN_MS`.
   * @example 120_000
   */
  readonly timeoutInMs?: number;
}
