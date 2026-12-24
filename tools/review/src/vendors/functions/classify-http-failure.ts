import { isRecord } from '../../functions/is-record.ts';
import type { ErrorDecision, Billed, ApiReviewAdapter } from '../types.ts';

// A non-200 reply: its outcome, the provider's error code, and how many retries that outcome allows (#134).
type HttpFailure = ErrorDecision & {
  /**
   * What went wrong, for the run's output and meta.json.
   * @example 'the API answered 429 (rate_limit_exceeded)'
   */
  readonly problem: string;
  /**
   * The provider's error code, when the body names one.
   * @example 'rate_limit_exceeded'
   */
  readonly code: string | undefined;
  /**
   * Whether the attempt was billed.
   * @example 'no'
   */
  readonly billed: Billed;
};

// The error code in an HTTP error body: the Interactions API sends a string `error.code`; Google's other APIs send
// a numeric `code` beside a `status` such as RESOURCE_EXHAUSTED, which is used lower-cased.
function errorCode(body: string): string | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return undefined;
  }
  const error = isRecord(parsed) && isRecord(parsed['error']) ? parsed['error'] : undefined;
  if (error === undefined) {return undefined;}
  const code = error['code'];
  if (typeof code === 'string') {return code;}
  const status = error['status'];
  return typeof code === 'number' && typeof status === 'string' ? status.toLowerCase() : undefined;
}

// A reply other than 200, before any stream: nothing was generated, so nothing was billed.
export function classifyHttpFailure(adapter: ApiReviewAdapter, status: number | undefined, body: string): HttpFailure {
  const code = errorCode(body);
  const problem = code === undefined ? `the API answered ${status ?? '?'}` : `the API answered ${status ?? '?'} (${code})`;
  return { problem, ...adapter.errorDecision(code, status, false), code, billed: 'no' };
}
