import type { SignInDeps } from '../sign-in.ts';

export interface SentRequest {
  readonly url: string;
  readonly init: RequestInit | undefined;
}

export type Answer = (request: SentRequest) => Response | Promise<Response>;

/** Page dependencies that record what an option does, in order: every request, navigation, reload and address-bar change. */
export function fakeDeps(href: string, answer: Answer = () => new Response(null, { status: 404 })) {
  const events: string[] = [];
  const requests: SentRequest[] = [];
  const stored = new Map<string, string>();
  const deps: SignInDeps = {
    fetch: async (input, init) => {
      const request = { url: String(input), init };
      requests.push(request);
      events.push(`fetch ${init?.method ?? 'GET'} ${request.url}`);
      return answer(request);
    },
    location: {
      href,
      assign: (url: string | URL) => {
        events.push(`assign ${String(url)}`);
      },
      reload: () => {
        events.push('reload');
      },
    },
    history: {
      replaceState: (_data: unknown, _unused: string, url?: string | URL | null) => {
        events.push(`replaceState ${String(url)}`);
      },
    },
    storage: {
      getItem: (key) => stored.get(key) ?? null,
      setItem: (key, value) => {
        stored.set(key, value);
      },
      removeItem: (key) => {
        stored.delete(key);
      },
    },
    crypto: globalThis.crypto,
  };
  return { deps, events, requests, stored };
}
