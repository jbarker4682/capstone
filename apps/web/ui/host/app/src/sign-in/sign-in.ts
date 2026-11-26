/** Who is signed in, as the frame shows them. */
export interface Person {
  readonly firstName: string;
  readonly lastName: string;
  readonly login: string;
  readonly title: string;
}

/**
 * What the host shows: the workspace (`open`: no sign-in; `signed-in`: with the person and Sign out), nothing
 * (`leaving`: the option has left for the sign-in page), the Sign-in prompt (`signed-out`, after a sign-in that did
 * not finish, with why), or a retry notice (`unavailable`, the session kept).
 */
export type Session =
  | { readonly state: 'open' }
  | { readonly state: 'signed-in'; readonly person: Person }
  | { readonly state: 'leaving' }
  | { readonly state: 'signed-out'; readonly problem?: string }
  | { readonly state: 'unavailable' };

/** The host's sign-in interface (contracts/auth-and-api.md section 2); each option implements it. */
export interface SignIn {
  /** Finishes a return from the sign-in page first, then reports the session. Called once per page load. */
  session(): Promise<Session>;
  /** Leaves for the sign-in page. */
  signIn(): Promise<void>;
  /** Ends the session and leaves the page; a call while one runs returns the same promise. */
  signOut(): Promise<void>;
}

/** What an option needs from the page; tests hand in fakes. */
export interface SignInDeps {
  readonly fetch: typeof fetch;
  readonly location: Pick<Location, 'href' | 'assign'>;
  readonly history: Pick<History, 'replaceState'>;
  readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  readonly crypto: Pick<Crypto, 'getRandomValues' | 'subtle'>;
}

/** One sign-in option: it checks its own registry settings and builds the interface. */
export interface SignInOption {
  create(settings: unknown, deps: SignInDeps): SignIn;
}
