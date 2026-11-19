import { z } from 'zod';
import { conversationSummary, turnStatus, turnView } from './api.ts';

// The `POST /turns` event stream (spec 012 contracts/http-api.md "SSE Stream"), validated on both sides

/** Friendly statuses only; no tool names or data. */
export const progressEvent = z.strictObject({ phase: z.enum(['thinking', 'querying_data', 'validating_view']) });
export type ProgressEvent = z.infer<typeof progressEvent>;

export const answerEvent = z.strictObject({
  conversation: conversationSummary,
  turn: turnView.extend({ status: z.literal('answered') }),
});
export type AnswerEvent = z.infer<typeof answerEvent>;

/** Every terminal turn but an answer; the conversation is always there, since the turn is recorded in it. */
export const errorEvent = z.strictObject({
  conversation: conversationSummary,
  turn: turnView.extend({ status: turnStatus.exclude(['answered']) }),
});
export type ErrorEvent = z.infer<typeof errorEvent>;
