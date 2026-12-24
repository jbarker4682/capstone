import type { AttemptSummary } from '../types.ts';

export function okSummary(attempt: number, folder: string, seconds: number): AttemptSummary {
  return { attempt, folder, seconds, outcome: 'ok', billed: 'yes' };
}
