/// <reference types="vitest/globals" />

declare module 'vitest' {
  interface Matchers<T = unknown> {
    toHaveNoViolations(): T;
  }
}

export {};
