import type { Person, SignIn, SignInDeps, SignInOption } from '../sign-in.ts';
import { cognitoSettings, type CognitoSettings } from './cognito-settings.ts';
import { sha256Hex } from '../body-hash.ts';
import { challengeOf, randomText } from './pkce.ts';

// The chat service owns the session (BFF, research.md R1); one deployment, one path (Phase 4 plan D5)
const SESSION_API = '/api/chat';
const VERIFIER_KEY = 'capstone.sign-in.cognito.verifier';
const STATE_KEY = 'capstone.sign-in.cognito.state';
const RETURN_PARAMS = ['code', 'state', 'error', 'error_description'] as const;

const PROBLEM = 'Sign-in did not finish. Please try again.';

const SAME_ORIGIN: RequestInit = { credentials: 'same-origin' };

function personOf(body: unknown): Person {
  const field = (name: keyof Person): string => {
    const value: unknown = typeof body === 'object' && body !== null ? Reflect.get(body, name) : undefined;
    if (typeof value !== 'string' || value.trim() === '') {throw new Error(`sign-in cognito: GET /me has no ${name}`);}
    return value;
  };
  return { firstName: field('firstName'), lastName: field('lastName'), login: field('login'), title: field('title') };
}

function createCognitoSignIn(settings: CognitoSettings, deps: SignInDeps): SignIn {
  const forget = () => {
    deps.storage.removeItem(VERIFIER_KEY);
    deps.storage.removeItem(STATE_KEY);
  };

  // A return from Managed Login: the code leaves the address bar before any request (contract section 2). Returns
  // the problem to show, or undefined once the chat service has set the session cookie.
  const finishReturn = async (url: URL): Promise<string | undefined> => {
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    const error = url.searchParams.get('error');
    for (const param of RETURN_PARAMS) {url.searchParams.delete(param);}
    deps.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    const verifier = deps.storage.getItem(VERIFIER_KEY);
    const expected = deps.storage.getItem(STATE_KEY);
    forget();
    if (error !== null || code === null || verifier === null || state === null || state !== expected) {return PROBLEM;}
    const body = JSON.stringify({ code, codeVerifier: verifier, redirectUri: settings.redirectUri });
    try {
      const response = await deps.fetch(`${SESSION_API}/session`, {
        ...SAME_ORIGIN,
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-amz-content-sha256': await sha256Hex(body, deps.crypto) },
        body,
      });
      // Never a sign-out here: a failed exchange shows the prompt's error, not a trip through /logout
      return response.status === 204 ? undefined : PROBLEM;
    } catch {
      return PROBLEM;
    }
  };

  const signIn = async (): Promise<void> => {
    const verifier = randomText(deps.crypto);
    const state = randomText(deps.crypto);
    deps.storage.setItem(VERIFIER_KEY, verifier);
    deps.storage.setItem(STATE_KEY, state);
    const query = new URLSearchParams({
      response_type: 'code',
      client_id: settings.clientId,
      redirect_uri: settings.redirectUri,
      scope: 'openid',
      code_challenge_method: 'S256',
      code_challenge: await challengeOf(verifier, deps.crypto),
      state,
    });
    deps.location.assign(`${settings.domain}/oauth2/authorize?${query}`);
  };

  let leaving: Promise<void> | undefined;

  // The page leaves at the end, so the promise is never reset: a second 401 (React StrictMode runs the chat page's
  // effects twice) or a double click joins the first sign-out
  const signOut = (): Promise<void> => {
    leaving ??= (async () => {
      try {
        await deps.fetch(`${SESSION_API}/session`, { ...SAME_ORIGIN, method: 'DELETE' });
      } catch (error) {
        // Leave anyway: a page whose session is gone helps no one (Phase 4 plan D7)
        console.error('sign-in cognito: DELETE /session failed', error);
      }
      const query = new URLSearchParams({ client_id: settings.clientId, logout_uri: settings.logoutUri });
      deps.location.assign(`${settings.domain}/logout?${query}`);
    })();
    return leaving;
  };

  return {
    // No session: straight to Managed Login, with no host UI (Phase 4 plan D8). The loop guard: a page load that was a
    // sign-in return never redirects again, since Managed Login's own session would send the browser straight back
    async session() {
      const url = new URL(deps.location.href);
      const wasReturn = RETURN_PARAMS.some((param) => url.searchParams.has(param));
      if (wasReturn) {
        const problem = await finishReturn(url);
        if (problem !== undefined) {return { state: 'signed-out', problem };}
      }
      let response: Response;
      try {
        response = await deps.fetch(`${SESSION_API}/me`, SAME_ORIGIN);
      } catch {
        return { state: 'unavailable' };
      }
      if (response.status === 401) {
        if (wasReturn) {return { state: 'signed-out', problem: PROBLEM };}
        await signIn();
        return { state: 'leaving' };
      }
      if (response.status !== 200) {return { state: 'unavailable' };}
      return { state: 'signed-in', person: personOf(await response.json()) };
    },
    signIn,
    signOut,
    accountMenu: (person) => ({
      heading: `Signed in as ${person.login}`,
      items: [{ id: 'sign-out', label: 'Sign out', onAction: () => void signOut() }],
    }),
  };
}

/** Cognito Managed Login with PKCE; the chat service trades the code and holds the token in an HttpOnly cookie. */
export const cognitoSignIn: SignInOption = {
  create: (settings, deps) => createCognitoSignIn(cognitoSettings(settings), deps),
};
