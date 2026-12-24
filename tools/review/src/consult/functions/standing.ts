import type { LabeledResponse, Standing } from '../types.ts';

// Where an item stands: retracted by its author, or by the other seats' latest stances.
export function standing(itemId: string, author: string, latest: ReadonlyMap<string, ReadonlyMap<string, LabeledResponse>>): Standing {
  const bySeat = latest.get(itemId) ?? new Map<string, LabeledResponse>();
  const others = [...bySeat.values()].filter((response) => response.label !== author);
  const seats = (stance: string) => others.filter((response) => response.stance === stance).map((response) => response.label).sort((a, b) => a.localeCompare(b));
  const result = { agree: seats('agree'), disagree: seats('disagree'), tradeoff: seats('tradeoff') };
  if (bySeat.get(author)?.stance === 'retract') {return { group: 'Retracted', ...result };}
  if (result.disagree.length > 0) {return { group: 'Open disagreement', ...result };}
  if (result.tradeoff.length > 0) {return { group: 'Tradeoff', ...result };}
  if (result.agree.length > 0) {return { group: 'Consensus', ...result };}
  return { group: 'Single-model catch', ...result };
}
