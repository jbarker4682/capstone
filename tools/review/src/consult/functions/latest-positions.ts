import type { LabeledPosition } from '../types.ts';

// Each seat's latest position on each question, by position id (A:Q1).
export function latestPositions(positions: readonly LabeledPosition[]): LabeledPosition[] {
  const latest = new Map<string, LabeledPosition>();
  for (const position of [...positions].sort((a, b) => a.round - b.round)) {latest.set(position.id, position);}
  return [...latest.values()];
}
