import type { LanguageModel } from './language-models/types.ts';
import type { BaseClientOptions, BaseServiceProviderOptions, ServiceProvider, ServiceProviderClient } from './types.ts';

/**
 * Abstract base class for concrete service providers.
 * Holds shared identity and model metadata and lazily constructs and caches `ServiceProviderClient` on first use.
 */
export abstract class BaseServiceProvider<
  TClientOptions extends BaseClientOptions = BaseClientOptions,
> implements ServiceProvider {
  readonly id: string;

  protected readonly clientOptions: TClientOptions;

  protected readonly languageModel: LanguageModel;

  protected readonly providerModelKey: string;

  private cachedClient: ServiceProviderClient | undefined;

  constructor(options: BaseServiceProviderOptions<TClientOptions>) {
    this.id = options.id;
    this.clientOptions = options.clientOptions;
    this.languageModel = options.languageModel;
    this.providerModelKey = options.providerModelKey;
  }

  get client(): ServiceProviderClient {
    this.cachedClient ??= this.createClient(this.clientOptions);
    return this.cachedClient;
  }

  protected abstract createClient(options: TClientOptions): ServiceProviderClient;
}
