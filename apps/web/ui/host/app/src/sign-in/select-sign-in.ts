import type { RegistryAuth } from 'federation-core';
import type { SignIn, SignInDeps, SignInOption } from './sign-in.ts';

/**
 * The sign-in option the registry's `auth.kind` names, or `fallback` when the registry has no `auth`. The allowed
 * kinds are the table's keys; a kind outside them fails the page load (shown as the site error).
 */
export function selectSignIn<K extends string>(
  options: Readonly<Record<K, SignInOption>>,
  fallback: K,
  auth: RegistryAuth | undefined,
  deps: SignInDeps,
): SignIn {
  const kind = auth?.kind ?? fallback;
  const option: SignInOption | undefined = Object.hasOwn(options, kind) ? Reflect.get(options, kind) : undefined;
  if (option === undefined) {
    throw new Error(`sign-in: registry auth.kind '${kind}' is not one of ${Object.keys(options).join(', ')}`);
  }
  return option.create(auth?.settings, deps);
}
