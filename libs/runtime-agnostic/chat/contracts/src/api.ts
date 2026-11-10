import { z } from 'zod';
import { a2uiAction, a2uiServerMessage } from './a2ui.ts';

// Bodies of platform-chat-app's HTTP API (spec 012 contracts/http-api.md), validated on both sides

const dateTime = z.iso.datetime({ offset: true });

export const conversationSummary = z.strictObject({
  id: z.uuid(),
  title: z.string(),
  createdAt: dateTime,
  lastActivityAt: dateTime,
});
export type ConversationSummary = z.infer<typeof conversationSummary>;

export const turnStatus = z.enum(['answered', 'failed', 'timed_out']);
export type TurnStatus = z.infer<typeof turnStatus>;

export const turnView = z.strictObject({
  /** Also the A2UI surfaceId. */
  id: z.uuid(),
  prompt: z.string(),
  status: turnStatus,
  /** The newest data snapshot's messages; empty unless answered. */
  messages: z.array(a2uiServerMessage),
  asOf: dateTime.nullable(),
  outdated: z.boolean(),
  createdAt: dateTime,
});
export type TurnView = z.infer<typeof turnView>;

/** `POST /turns`; the length limit is the server's PROMPT_MAX_LENGTH setting. */
export const postTurnRequest = z.strictObject({
  conversationId: z.uuid().optional(),
  prompt: z.string().refine((value) => value.trim().length > 0, 'is required'),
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

export const postActionRequest = z.strictObject({ action: a2uiAction });
export type PostActionRequest = z.infer<typeof postActionRequest>;

export const postActionResponse = z.strictObject({ messages: z.array(a2uiServerMessage) });
export type PostActionResponse = z.infer<typeof postActionResponse>;

export const errorBody = z.strictObject({
  error: z.enum(['invalid_prompt', 'invalid_input', 'not_found', 'internal']),
  fieldErrors: z.record(z.string(), z.string()).optional(),
});
export type ErrorBody = z.infer<typeof errorBody>;
