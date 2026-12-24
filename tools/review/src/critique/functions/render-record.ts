import { HASHES_KEY } from '../constants.ts';
import type { ParsedRecord } from '../types.ts';

// Hashes keep the order they were recorded in: specArtifacts order, or the file's order when parsed.
export function renderRecord(record: ParsedRecord): string {
  const header = record.header.flatMap(([key, value]) =>
    key === HASHES_KEY
      ? [`- **${key}**:`, ...Object.entries(record.hashes).map(([name, hash]) => `  - ${name}: ${hash}`)]
      : [`- **${key}**: ${value}`],
  );
  const blocks = [`# Critique: ${record.title}`, header.join('\n')];
  if (record.preamble !== '') {blocks.push(record.preamble);}
  blocks.push(...record.rounds.map((round) => round.text));
  return `${blocks.join('\n\n')}\n`;
}
