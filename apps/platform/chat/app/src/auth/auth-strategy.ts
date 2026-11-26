import type { IncomingMessage } from 'node:http';
import type { Logger } from 'platform-shared-logging';
import type { Queryable } from 'platform-shared-postgres';
import type { ErrorBody } from 'runtime-agnostic-chat-contracts';
import type { Env } from 'runtime-agnostic-shared-config';
import type { PublicRoute } from '../api/router.ts';

// The chat service's sign-in interface (spec 014, ADR 0081): each option (its settings, its library calls and its
// session routes) lives in its own folder under src/auth/, and only cli.ts, the composition module, names them

/** The signed-in person a protected request acts as, resolved by the server, never sent by the client. */
export interface Caller {
  readonly userId: string;
  readonly login: string;
  readonly firstName: string;
  readonly lastName: string;
  /** The profile's role key, one with access in fin; signed into each data service call. */
  readonly role: string;
  /** The profile's title, as its label. */
  readonly title: string;
}

/** The two refusals of the fixed `errorBody` contract a sign-in check can give. */
export type RefusalError = Extract<ErrorBody['error'], 'unauthorized' | 'unavailable'>;

export interface Refusal {
  readonly error: RefusalError;
  /** A short fixed word for the log (`no_session`, `expired`, `keys_unreachable`, ...), never a token or claim value. */
  readonly reason: string;
  /** The login the refused request named, once a token verified or a setting named it. */
  readonly login?: string;
}

/** Each refusal's HTTP status: data, so no code picks a status by the kind. */
export const REFUSAL_STATUS: Readonly<Record<RefusalError, number>> = { unauthorized: 401, unavailable: 503 };

export type Resolution = { readonly ok: true; readonly caller: Caller } | { readonly ok: false; readonly refusal: Refusal };

export interface AuthStrategy {
  /** Who is calling; an expected refusal is returned, never thrown, so only a programming error answers 500. */
  readonly resolve: (request: IncomingMessage) => Promise<Resolution>;
  /** The option's own public routes (the session routes), which need no caller. */
  readonly routes: readonly PublicRoute[];
}

/** What the composition module hands an option at start. */
export interface AuthInputs {
  /** The fin reader's pool, shared with the routes, through which the active-person lookup reads `LOGIN_READS`. */
  readonly people: () => Promise<Queryable>;
  readonly logger: Logger;
}

/** An option's settings read at start: a strategy to build, or every settings error at once (FR-012a). */
export type AuthSettings =
  | { readonly ok: true; readonly build: (inputs: AuthInputs) => AuthStrategy }
  | { readonly ok: false; readonly errors: string[] };

/** One sign-in option, as the composition module registers it. */
export interface AuthOption {
  readonly read: (env: Env) => AuthSettings;
}
