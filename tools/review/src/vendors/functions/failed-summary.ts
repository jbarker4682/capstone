import type { Failure, RetryDecision, AttemptSummary } from '../types.ts';

export function failedSummary(attempt: number, folder: string, failure: Failure, decision: RetryDecision): AttemptSummary {
  return {
    attempt,
    folder,
    seconds: failure.seconds,
    outcome: failure.outcome,
    ...(failure.code === undefined ? {} : { code: failure.code }),
    billed: failure.billed,
    problem: failure.problem,
    retry: decision.retry,
    ...(decision.willRetry && decision.waitMs !== undefined ? { wait_ms: decision.waitMs } : {}),
  };
}
