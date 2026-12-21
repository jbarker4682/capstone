import type { ErrorDecision } from '../../types.ts';

// xAI: "Retry `429` and `5xx` responses with exponential backoff" (https://docs.x.ai/developers/model-capabilities/
// text/best-practices.md L277); a 408 is a timeout. Another 4xx would fail again. xAI's errors are decided by the
// HTTP status alone, so the error code is not read.
export function httpDecision(_code: string | undefined, status: number | undefined): ErrorDecision {
  if (status === 429) {return { outcome: 'rate-limited', allowance: 4 };}
  if (status === 408) {return { outcome: 'timeout', allowance: 4 };}
  if (status !== undefined && status >= 500) {return { outcome: 'server-error', allowance: 4 };}
  return { outcome: 'client-error', allowance: 0 };
}
