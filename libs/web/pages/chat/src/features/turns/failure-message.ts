import type { TurnStatus } from 'runtime-agnostic-chat-contracts';
import type { RequestFailure } from './turn-client.ts';

type Failure = Exclude<TurnStatus, 'answered'> | RequestFailure;

// Plain words only: no codes, tool names or technical detail reach the user (FR-009)
const MESSAGES: Readonly<Record<Failure, string>> = {
  failed: 'Something went wrong while answering. Try again.',
  timed_out: 'The answer took too long. Try again.',
  refused: "This question can't be answered here.",
  aborted: 'The answer was interrupted.',
  invalid_prompt: "The question couldn't be sent. Check it and try again.",
  invalid_input: "The question couldn't be sent. Check it and try again.",
  not_found: 'This conversation could not be found.',
  rate_limit_exceeded: 'Too many questions at once. Wait a moment and try again.',
  // The demo's daily model-call cap per user (#164); the words move to message descriptors with #239
  daily_limit_reached: "You've reached today's limit for questions in this demo. Try again tomorrow.",
  // Only a Form's action is refused so, and the Form shows the same words (A2UIFormView)
  conflict: 'This form was already completed.',
  internal: 'The chat service could not answer. Try again.',
  unauthorized: 'Your sign-in has ended. Sign in again.',
  // Only an Auditor is refused so: it reads every user's data and changes none (spec 014)
  forbidden: 'You can look at this data but not change it.',
  unavailable: "Sign-in can't be checked right now. Try again in a moment.",
  network: 'The chat service could not be reached. Try again.',
  invalid_response: 'The chat service could not answer. Try again.',
};

/** What the user is told when a turn ends without an answer. */
export function failureMessage(failure: Failure): string {
  return MESSAGES[failure];
}
