import type { ParsedRecord } from '../types.ts';
import { field } from './field.ts';

const ONE_LINE_REVIEWER = /\*\*Reviewer\*\*: (.*)$/;

// Who reviewed each round, newest first: the file header for the latest round, the one-line header for
// earlier ones (empty when that header predates the Reviewer field).
export function roundReviewers(record: ParsedRecord): string[] {
  return record.rounds.map((round, index) => {
    if (index === 0 && field(record, 'Status') !== 'skipped') {return field(record, 'Reviewer') ?? '';}
    const header = round.text.split('\n').find((line) => line.startsWith('- **Model**:')) ?? '';
    return ONE_LINE_REVIEWER.exec(header)?.[1] ?? '';
  });
}
