import type { Round } from '../types.ts';
import { resolved } from './resolved.ts';

// A round closes its cycle when every finding is kept or backlog: nothing waits for another review.
export function closes(round: Round): boolean {
  return round.findings.every((f) => (f.resolution === 'kept' || f.resolution === 'backlog') && resolved(f.resolution, f.reason));
}
