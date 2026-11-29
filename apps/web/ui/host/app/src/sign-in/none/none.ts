import type { SignIn, SignInOption } from '../sign-in.ts';

const OPEN: SignIn = {
  session: () => Promise.resolve({ state: 'open' }),
  signIn: () => Promise.resolve(),
  signOut: () => Promise.resolve(),
  // Never shown: the session is never signed in
  accountMenu: () => ({ heading: '', items: [] }),
};

/** No sign-in: the workspace is shown to everyone, as in local and e2e runs. Its settings are not read. */
export const noSignIn: SignInOption = {
  create: () => OPEN,
};
