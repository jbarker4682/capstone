import type { RoundRecord } from '../types.ts';

export function collectFromRounds<T>(rounds: readonly RoundRecord[], pick: (round: RoundRecord) => T[]): T[] {
  return rounds.flatMap(pick);
}
