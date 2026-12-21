import type { RoundRecord, LabeledFinding, LabeledPosition, LabeledResponse } from '../types.ts';
import { collectFromRounds } from './collect-from-rounds.ts';
import { latestPositions } from './latest-positions.ts';
import { latestResponses } from './latest-responses.ts';
import { standing } from './standing.ts';

// The items the next round sees: findings not retracted, each seat's latest positions, and every response.
export function debateItems(rounds: readonly RoundRecord[]): { findings: LabeledFinding[]; positions: LabeledPosition[]; responses: LabeledResponse[] } {
  const responses = collectFromRounds(rounds, (round) => round.responses);
  const latest = latestResponses(responses);
  const findings = collectFromRounds(rounds, (round) => round.findings).filter((finding) => standing(finding.id, finding.label, latest).group !== 'Retracted');
  return { findings, positions: latestPositions(collectFromRounds(rounds, (round) => round.positions)), responses };
}
