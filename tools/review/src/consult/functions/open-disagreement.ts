import type { RoundRecord } from '../types.ts';
import { collectFromRounds } from './collect-from-rounds.ts';
import { latestPositions } from './latest-positions.ts';
import { latestResponses } from './latest-responses.ts';
import { standing } from './standing.ts';

// A third round runs only when a fact is still disputed after the second.
export function openDisagreement(rounds: readonly RoundRecord[]): boolean {
  const latest = latestResponses(collectFromRounds(rounds, (round) => round.responses));
  const items = [...collectFromRounds(rounds, (round) => round.findings), ...latestPositions(collectFromRounds(rounds, (round) => round.positions))];
  return items.some((item) => standing(item.id, item.label, latest).group === 'Open disagreement');
}
