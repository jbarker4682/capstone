/** The service provider reply took longer than `timeoutInMs`, or the caller's signal aborted the request. */
export class ServiceProviderTimeoutError extends Error {
  override readonly name = 'ServiceProviderTimeoutError';
}
