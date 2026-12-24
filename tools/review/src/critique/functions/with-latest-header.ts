import type { ParsedRecord, Round } from '../types.ts';
import { field } from './field.ts';

// Reviewer comes last: withLatestHeader recognizes a one-line header by its leading Model field.
function oneLineHeader(record: ParsedRecord): string {
  const parts = ['Model', 'Date', 'Reviewed commit', 'Verdict', 'Reviewer'].map((key) => `**${key}**: ${field(record, key) ?? '?'}`);
  return `- ${parts.join(' ')}`;
}

// Before the file header is replaced (new round or skip), the latest round gains the one-line header the file
// header described until now; earlier rounds keep their text and tables.
export function withLatestHeader(record: ParsedRecord | undefined): Round[] {
  if (record === undefined) {
    return [];
  }
  return record.rounds.map((previous, index) => {
    const [heading = '', ...rest] = previous.text.split('\n');
    if (index > 0 || rest.find((line) => line.trim() !== '')?.startsWith('- **Model**:') === true) {return previous;}
    return { ...previous, text: [heading, '', oneLineHeader(record), ...rest].join('\n') };
  });
}
