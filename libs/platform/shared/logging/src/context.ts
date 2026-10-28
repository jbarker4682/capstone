import { AsyncLocalStorage } from 'node:async_hooks';

const requests = new AsyncLocalStorage<string>();

// Every line logged while fn runs, including after awaits, carries this request ID
export function withRequestContext<T>(id: string, fn: () => T): T {
  return requests.run(id, fn);
}

export function currentRequestId(): string | undefined {
  return requests.getStore();
}
