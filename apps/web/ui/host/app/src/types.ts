import type { ModuleFederation } from '@module-federation/runtime';
import type { AppliedOverrides, MicroFrontendModule, RegistryEntry } from 'federation-core';

import type { Session, SignIn } from './sign-in/sign-in.ts';

/**
 * Subset of the Module Federation runtime used by the host loader.
 */
export type Federation = Pick<ModuleFederation, 'registerRemotes' | 'loadRemote'>;

/**
 * Runtime loader that fetches, validates, and caches micro-frontend modules by registry entry.
 */
export interface Loader {
  /**
   * Loads the micro-frontend module for a registry entry, reusing an in-flight or resolved promise.
   *
   * @example
   * const module = await loader.load(entry);
   */
  load(entry: RegistryEntry): Promise<MicroFrontendModule>;

  /**
   * Evicts a cached entry promise so the next `load` call fetches the remote again (e.g. "Try again").
   *
   * @example
   * loader.invalidate('chat');
   */
  invalidate(id: string): void;
}

/**
 * Shared startup resources passed into the host router once per page load.
 */
export interface HostContext {
  /**
   * Runtime micro-frontend loader backed by the host's Module Federation instance.
   *
   * @example
   * createLoader(createFederation())
   */
  loader: Loader;

  /**
   * Validated registry plus any applied developer overrides; started once at page load so every
   * navigation reads the same resolved document.
   *
   * @example
   * startRegistry()
   */
  registry: Promise<AppliedOverrides>;

  /**
   * Session state reported by the selected sign-in option once per page load.
   *
   * @example
   * signIn.then((option) => option.session())
   */
  session: Promise<Session>;

  /**
   * Active sign-in strategy selected from the registry's `auth.kind` once per page load.
   *
   * @example
   * selectSignIn(SIGN_IN_OPTIONS, DEFAULT_SIGN_IN, auth, createPageDeps())
   */
  signIn: Promise<SignIn>;
}
