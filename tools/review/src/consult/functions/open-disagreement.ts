import type { RoundRecord } from '../types.ts';
import { latestPositions } from './latest-positions.ts';
import { latestResponses } from './latest-responses.ts';
import { standing } from './standing.ts';

// A third round runs only when a fact is still disputed after the second.
export function openDisagreement(rounds: readonly RoundRecord[]): boolean {
  const latest = latestResponses(rounds.flatMap((round) => round.responses));
  const items = [...rounds.flatMap((round) => round.findings), ...latestPositions(rounds.flatMap((round) => round.positions))];
  return items.some((item) => standing(item.id, item.label, latest).group === 'Open disagreement');
}
