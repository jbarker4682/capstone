import { cognitoSignIn } from './cognito/cognito-sign-in.ts';
import { localSignIn } from './local/local-sign-in.ts';
import { noSignIn } from './none/none.ts';
import type { SignInOption } from './sign-in.ts';

/**
 * The host's sign-in options (the composition module, AGENTS.md 0.0): the registry's `auth.kind` is one of these
 * keys. Kept out of main.tsx, which renders on import, so tests can read the table (Phase 4 plan D3).
 */
export const SIGN_IN_OPTIONS = { none: noSignIn, cognito: cognitoSignIn, local: localSignIn } satisfies Record<string, SignInOption>;

/** Used when the registry has no `auth` (the e2e registries): the workspace without sign-in. */
export const DEFAULT_SIGN_IN: keyof typeof SIGN_IN_OPTIONS = 'none';
