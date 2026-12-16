import type { ServiceProvider } from './types.ts';

/**
 * Static singleton registry holding manually registered `ServiceProvider` instances keyed by `provider.id`.
 * Each public method ensures the singleton instance exists before proceeding.
 */
export class ServiceProviderRegistry {
  private static instance: ServiceProviderRegistry | undefined;

  private readonly providers = new Map<string, ServiceProvider>();

  private constructor() {}

  private static ensureInstance(): ServiceProviderRegistry {
    ServiceProviderRegistry.instance ??= new ServiceProviderRegistry();
    return ServiceProviderRegistry.instance;
  }

  /** Registers a configured `ServiceProvider` by its `id` (replacing any previous registration with the same `id`). */
  static register(provider: ServiceProvider): void {
    ServiceProviderRegistry.ensureInstance().providers.set(provider.id, provider);
  }

  /** Returns the registered `ServiceProvider` for `id`, or `undefined` if none is registered. */
  static findById(id: string): ServiceProvider | undefined {
    return ServiceProviderRegistry.ensureInstance().providers.get(id);
  }
}
