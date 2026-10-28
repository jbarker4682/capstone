// The key global setup provides the container's admin URL under, typed for provide() and inject()
export const ADMIN_URL_KEY = 'tools-test-isolated:postgres-admin-url';

declare module 'vitest' {
  export interface ProvidedContext {
    'tools-test-isolated:postgres-admin-url': string;
  }
}
