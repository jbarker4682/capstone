/** The service provider endpoint could not be reached (connection refused, DNS failure, reset). */
export class ServiceProviderUnavailableError extends Error {
  override readonly name = 'ServiceProviderUnavailableError';
}
