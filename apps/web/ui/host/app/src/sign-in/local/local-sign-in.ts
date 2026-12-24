import { sha256Hex } from '../body-hash.ts';
import type { AccountMenu, Person, Session, SignIn, SignInDeps, SignInOption } from '../sign-in.ts';

// The chat service's local auth option decides who a request is (the persona cookie, else its OWNER_ID); this option
// only lists the personas and switches the cookie. Never deployed: the live release writes the stack's auth
const API = '/api/chat';
const SAME_ORIGIN: RequestInit = { credentials: 'same-origin' };
const HEADING = 'Test as (local runs only)';

// The host is scope:host and the chat contracts are scope:chat, which the boundary rules keep apart, so the bodies
// are checked here, field by field, as the cognito option checks GET /me
function personOf(body: unknown, route: string): Person {
  const field = (name: keyof Person): string => {
    const value: unknown = typeof body === 'object' && body !== null ? Reflect.get(body, name) : undefined;
    if (typeof value !== 'string' || value.trim() === '') {throw new Error(`sign-in local: ${route} has no ${name}`);}
    return value;
  };
  return { firstName: field('firstName'), lastName: field('lastName'), login: field('login'), title: field('title') };
}

function peopleOf(body: unknown): readonly Person[] {
  const people: unknown = typeof body === 'object' && body !== null ? Reflect.get(body, 'people') : undefined;
  if (!Array.isArray(people)) {throw new Error('sign-in local: GET /people has no people');}
  const entries: readonly unknown[] = people;
  return entries.map((entry) => personOf(entry, 'GET /people'));
}

function createLocalSignIn(deps: SignInDeps): SignIn {
  let people: readonly Person[] = [];
  let leaving: Promise<void> | undefined;

  const read = async (path: string): Promise<unknown> => {
    const response = await deps.fetch(`${API}${path}`, SAME_ORIGIN);
    if (response.status !== 200) {throw new Error(`sign-in local: GET ${path} answered ${response.status}`);}
    const body: unknown = await response.json();
    return body;
  };

  // The service sets the persona cookie; the reload makes every request from then on act as that person
  const actAs = async (login: string): Promise<void> => {
    const body = JSON.stringify({ login });
    let response: Response;
    try {
      response = await deps.fetch(`${API}/session`, {
        ...SAME_ORIGIN,
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-amz-content-sha256': await sha256Hex(body, deps.crypto) },
        body,
      });
    } catch (error) {
      console.error('sign-in local: POST /session failed', error);
      return;
    }
    if (response.status !== 204) {
      console.error(`sign-in local: POST /session answered ${response.status}`);
      return;
    }
    deps.location.reload();
  };

  return {
    // No chat service (the host run on its own) or one that refuses: the workspace with no name menu
    async session(): Promise<Session> {
      try {
        const [me, list] = await Promise.all([read('/me'), read('/people')]);
        const person = personOf(me, 'GET /me');
        people = peopleOf(list);
        return { state: 'signed-in', person };
      } catch (error) {
        console.warn('sign-in local: no persona menu', error);
        return { state: 'open' };
      }
    },
    signIn() {
      deps.location.reload();
      return Promise.resolve();
    },
    // A refused request (the persona is gone): back to the service's OWNER_ID. A second call joins the first, as a
    // second 401 (React StrictMode runs the chat page's effects twice) would otherwise reload twice
    signOut() {
      leaving ??= (async () => {
        try {
          await deps.fetch(`${API}/session`, { ...SAME_ORIGIN, method: 'DELETE' });
        } catch (error) {
          console.error('sign-in local: DELETE /session failed', error);
        }
        deps.location.reload();
      })();
      return leaving;
    },
    accountMenu(person): AccountMenu {
      return {
        heading: HEADING,
        selected: person.login,
        items: people.map(({ login, firstName, lastName, title }) => ({
          id: login,
          label: `${firstName} ${lastName} · ${title}`,
          onAction: () => void actAs(login),
        })),
      };
    },
  };
}

/** Local runs only: the name menu lists the personas the chat service offers, and picking one acts as that person. */
export const localSignIn: SignInOption = {
  create: (_settings, deps) => createLocalSignIn(deps),
};
