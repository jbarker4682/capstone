/**
 * One language model's rules that hold wherever it is reached, on every provider and harness that serves it
 * (ADR 0110). Provider ids and harness settings stay with the provider or harness.
 */
export interface LanguageModel {
  /**
   * The model's name in this repository, which is also its id on the vendor's own API.
   * @example 'claude-haiku-5-5'
   */
  readonly name: string;
  /**
   * Whether a chat loop turns off the model's own reasoning step: `ChatMessage` cannot carry reasoning blocks, and a
   * model may refuse a replayed turn whose blocks are missing.
   * @example true
   */
  readonly disableThinking: boolean;
  /**
   * The reasoning effort levels the vendor's model documentation lists for this model, for callers that send one;
   * left out when no model-level list is cited.
   * @example ['low', 'medium', 'high']
   */
  readonly efforts?: readonly string[];
}
