import type { SignInDeps } from '../sign-in/sign-in.ts';

/**
 * Collects the browser globals injected into the active sign-in option.
 */
export function createPageDeps(): SignInDeps {
  return {
    crypto: window.crypto,
    fetch: window.fetch.bind(window),
    history: window.history,
    location: window.location,
    storage: window.sessionStorage,
  };
}
