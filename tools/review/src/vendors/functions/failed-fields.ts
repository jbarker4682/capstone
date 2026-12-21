import type { Failure, RetryDecision } from '../types.ts';

export function failedFields(failure: Failure, decision: RetryDecision): Record<string, unknown> {
  return { ok: false, problem: failure.problem, outcome: failure.outcome, code: failure.code ?? null, billed: failure.billed, retry: decision.retry, wait_ms: decision.willRetry ? (decision.waitMs ?? null) : null };
}
