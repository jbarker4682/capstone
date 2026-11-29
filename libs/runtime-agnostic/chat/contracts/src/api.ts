import { historyEvent, messageDescriptor } from 'runtime-agnostic-shared-data-contracts';
import { z } from 'zod';
import { a2uiServerMessage, formAction } from './a2ui.ts';
import { storableText } from './storable-text.ts';

// Bodies of platform-chat-app's HTTP API (spec 012 contracts/http-api.md), validated on both sides

const dateTime = z.iso.datetime({ offset: true });

export const conversationSummary = z.strictObject({
  id: z.uuid(),
  title: z.string(),
  createdAt: dateTime,
  lastActivityAt: dateTime,
});
export type ConversationSummary = z.infer<typeof conversationSummary>;

export const turnStatus = z.enum(['answered', 'failed', 'timed_out', 'refused', 'aborted']);
export type TurnStatus = z.infer<typeof turnStatus>;

export const turnView = z.strictObject({
  /** Also the A2UI surfaceId. */
  id: z.uuid(),
  prompt: z.string(),
  status: turnStatus,
  /** The newest data snapshot's messages; empty unless answered. */
  messages: z.array(a2uiServerMessage),
  asOf: dateTime.nullable(),
  /** True when the data changed after `asOf`. */
  stale: z.boolean(),
  createdAt: dateTime,
});
export type TurnView = z.infer<typeof turnView>;

/**
 * The longest prompt, unless the service's `PROMPT_MAX_LENGTH` setting says otherwise; the page checks it before
 * submitting, and the service refuses a longer one with `400 invalid_prompt` (spec 012 FR-019).
 */
export const DEFAULT_PROMPT_MAX_LENGTH = 2000;

/**
 * `POST /turns`; the length limit is the server's PROMPT_MAX_LENGTH setting. The prompt is stored as sent, so one the
 * database cannot store is refused before any model call (ADR 0093).
 */
export const postTurnRequest = z.strictObject({
  conversationId: z.uuid().optional(),
  prompt: z
    .string()
    .refine((value) => value.trim().length > 0, 'is required')
    .refine((value) => storableText(value) === value, 'holds a character that cannot be stored'),
});
export type PostTurnRequest = z.infer<typeof postTurnRequest>;

export const postTurnResponse = z.strictObject({ conversation: conversationSummary, turn: turnView });
export type PostTurnResponse = z.infer<typeof postTurnResponse>;

export const listConversationsResponse = z.strictObject({ conversations: z.array(conversationSummary) });
export type ListConversationsResponse = z.infer<typeof listConversationsResponse>;

export const getConversationResponse = z.strictObject({ conversation: conversationSummary, turns: z.array(turnView) });
export type GetConversationResponse = z.infer<typeof getConversationResponse>;

export const refreshTurnResponse = z.strictObject({ turn: turnView });
export type RefreshTurnResponse = z.infer<typeof refreshTurnResponse>;

/**
 * `GET /datasets/{historySource}/rows/{ref}/history`: one row's change events, oldest first, for a table whose dataset
 * keeps a history (its `historySource`).
 */
export const rowHistoryResponse = z.strictObject({ events: z.array(historyEvent) });
export type RowHistoryResponse = z.infer<typeof rowHistoryResponse>;

export const postActionRequest = z.strictObject({ action: formAction });
export type PostActionRequest = z.infer<typeof postActionRequest>;

export const postActionResponse = z.strictObject({ messages: z.array(a2uiServerMessage) });
export type PostActionResponse = z.infer<typeof postActionResponse>;

/** `GET /me`: the signed-in user, resolved from the verified session (spec 014). */
export const meResponse = z.strictObject({
  userId: z.uuid(),
  login: z.string().min(1),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  /**
   * A role key with access in fin, checked by the chat service. Text, not a list of role names: the roles are declared
   * in the database schema (ADR 0090), which this runtime-agnostic library cannot import.
   */
  role: z.string().min(1),
  title: z.string().min(1),
});
export type MeResponse = z.infer<typeof meResponse>;

/**
 * `POST /session`: the PKCE callback the host forwards, which the chat service trades at Cognito's token endpoint for
 * the session cookie (spec 014 Option 2b; the AAAA check on #265 chose it), so no token reaches page script.
 */
export const sessionRequest = z.strictObject({
  code: z.string().min(1),
  codeVerifier: z.string().min(1),
  redirectUri: z.url(),
});
export type SessionRequest = z.infer<typeof sessionRequest>;

/**
 * `POST /session` on a local run (the chat service's `local` auth option, never deployed): the persona to act as from
 * now on. The service checks the login against the profile's login rule and the active-person lookup, which this
 * runtime-agnostic library cannot import.
 */
export const localSessionRequest = z.strictObject({ login: z.string().min(1) });
export type LocalSessionRequest = z.infer<typeof localSessionRequest>;

/** `GET /people` on a local run: the active personas the name menu offers, ordered by login. */
export const peopleResponse = z.strictObject({
  people: z.array(
    z.strictObject({
      login: z.string().min(1),
      firstName: z.string().min(1),
      lastName: z.string().min(1),
      title: z.string().min(1),
    }),
  ),
});
export type PeopleResponse = z.infer<typeof peopleResponse>;

export const errorBody = z.strictObject({
  // conflict: the component's action was already taken, so its state is recorded (409)
  // unauthorized: no valid session (401); forbidden: an Auditor's finance write (403);
  // unavailable: the sign-in checks cannot run, such as Cognito's keys out of reach (503)
  // daily_limit_reached: the user's model calls today reached the daily cap (429, #164)
  error: z.enum([
    'invalid_prompt',
    'invalid_input',
    'not_found',
    'conflict',
    'rate_limit_exceeded',
    'daily_limit_reached',
    'internal',
    'unauthorized',
    'forbidden',
    'unavailable',
  ]),
  /** Each refused field's refusal, as user-facing text the page formats (#239). */
  fieldErrors: z.record(z.string(), messageDescriptor).optional(),
});
export type ErrorBody = z.infer<typeof errorBody>;
