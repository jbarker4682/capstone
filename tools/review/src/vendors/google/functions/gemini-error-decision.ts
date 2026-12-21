import type { ErrorDecision } from '../../types.ts';

const GEMINI_SERVER_CODES = new Set(['api_error', 'internal_server_error', 'service_unavailable', 'unavailable', 'bad_gateway']);
const GEMINI_BLOCKED_CODES = new Set(['safety', 'recitation', 'blocklist', 'prohibited_content', 'spii', 'language', 'language_unsupported', 'image_safety', 'jailbreak', 'content_filter', 'content_blocked']);

// Google's action for each error code, the same for an HTTP reply and a stream's error event, which carries "the
// same `code` and `message` structure" (https://aistudio.google.com/docs/api-errors.md L111). A code it does not
// list "falls back to the `snake_case` version of the HTTP status" (L39). The owner settled `deadline_exceeded`
// (one retry, D2) and `aborted` (four, D3) (#134, commit-3-plan.md).
export function geminiErrorDecision(code: string | undefined, status: number | undefined, midStream: boolean): ErrorDecision {
  if (code === 'rate_limit_exceeded' || code === 'too_many_requests' || code === 'resource_exhausted') {return { outcome: 'rate-limited', allowance: 4 };}
  // "Wait until the quota resets": no retry inside a run can pass.
  if (code === 'quota_exceeded' || code === 'payment_required' || status === 402) {return { outcome: 'quota', allowance: 0 };}
  if (code === 'aborted') {return { outcome: 'aborted', allowance: 4 };}
  if (code === 'deadline_exceeded' || code === 'gateway_timeout' || (code === undefined && status === 504)) {return { outcome: 'timeout', allowance: 1 };}
  if (code === 'request_timeout' || (code === undefined && status === 408)) {return { outcome: 'timeout', allowance: 4 };}
  if (code !== undefined && GEMINI_SERVER_CODES.has(code)) {return { outcome: 'server-error', allowance: 4 };}
  // A model that is not found in the middle of a stream (L117).
  if (midStream && code === 'not_found') {return { outcome: 'server-error', allowance: 1 };}
  if (code === 'unimplemented' || code === 'not_implemented' || status === 501) {return { outcome: 'client-error', allowance: 0 };}
  if (code === 'cancelled' || status === 499) {return { outcome: 'cancelled', allowance: 0 };}
  // "Modify your input and retry": the same request would be blocked again.
  if (code !== undefined && GEMINI_BLOCKED_CODES.has(code)) {return { outcome: 'blocked', allowance: 0 };}
  if (code === undefined) {
    if (status === 429) {return { outcome: 'rate-limited', allowance: 4 };}
    if (status !== undefined && status >= 500) {return { outcome: 'server-error', allowance: 4 };}
    return { outcome: midStream ? 'stream-error' : 'client-error', allowance: 0 };
  }
  return { outcome: 'client-error', allowance: 0 };
}
