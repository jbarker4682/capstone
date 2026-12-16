/** The service provider answered with a non-2xx HTTP status or a body that could not be parsed. */
export class ServiceProviderResponseError extends Error {
  override readonly name = 'ServiceProviderResponseError';

  /**
   * HTTP status code returned by the service provider (`200` when the reply body was malformed).
   * @example 503
   */
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
