// Service providers' own SDK errors stay inside them; callers see only these (spec 012 contracts/ollama-lib.md)

/** An invalid client setting or request, detected before any network call is made. */
export class ServiceProviderConfigError extends Error {
  override readonly name = 'ServiceProviderConfigError';

  /**
   * Name of the invalid setting or request field that failed validation.
   * @example 'region'
   */
  readonly setting: string;

  constructor(message: string, setting: string) {
    super(message);
    this.setting = setting;
  }
}
