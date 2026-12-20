import type { Seen, Billed, Reply } from '../types.ts';

// A failed reply, with what the reply showed besides its answer.
type FailedReplyInput = {
  /**
   * What the reply showed besides its answer.
   * @example nothingSeen(undefined)
   */
  readonly seen: Seen;
  /**
   * What went wrong.
   * @example 'the reply has no answer'
   */
  readonly problem: string;
  /**
   * How the attempt ended.
   * @example 'no-answer'
   */
  readonly outcome: string;
  /**
   * How many retries the outcome allows.
   * @example 0
   */
  readonly allowance: number;
  /**
   * Whether the attempt was billed.
   * @example 'yes'
   */
  readonly billed: Billed;
  /**
   * The provider's error code or end reason, when there is one.
   * @example 'incomplete'
   */
  readonly code?: string | undefined;
};

export function failedReply(input: FailedReplyInput): Reply {
  const { seen, problem, outcome, allowance, billed, code } = input;
  return { ok: false, problem, outcome, ...(code === undefined ? {} : { code }), allowance, billed, ...seen };
}
