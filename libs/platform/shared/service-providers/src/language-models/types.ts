/**
 * Provider-agnostic language model traits shared across every service provider that hosts the model.
 * Kept separate from each provider's own wire model identifier (`providerModelKey`).
 */
export interface LanguageModel {
  /**
   * Turns off the model's reasoning step when the provider supports it.
   * `ClientMessage` does not carry reasoning blocks, and providers refuse replayed tool turns missing them.
   * @example true
   */
  readonly isThinkingDisabled: boolean;

  /**
   * The vendor-agnostic model name selected via `AI_MODEL`.
   * @example 'claude-haiku-5-5'
   */
  readonly name: string;
}
