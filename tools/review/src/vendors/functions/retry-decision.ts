import type { Io } from '../../types.ts';
import type { RetryDecision } from '../types.ts';
import { retryWaitMs } from './retry-wait-ms.ts';

// `retry`: the outcome is one that is sent again. `willRetry`: this attempt is, because the outcome allows another
// retry.
export function retryDecision(io: Io, attemptNumber: number, allowance: number): RetryDecision {
  const willRetry = attemptNumber <= allowance;
  const waitMs = willRetry ? retryWaitMs(attemptNumber, io.random) : undefined;
  return { retry: allowance > 0, willRetry, waitMs };
}
