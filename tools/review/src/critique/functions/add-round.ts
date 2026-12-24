import { HASHES_KEY } from '../constants.ts';
import type { ParsedRecord, NewRound, Finding } from '../types.ts';
import { escapeCell } from './escape-cell.ts';
import { withLatestHeader } from './with-latest-header.ts';

const TABLE_HEAD = '| ID | Reviewer | Severity | Title | Location | Resolution | Reason |\n|---|---|---|---|---|---|---|';

export function addRound(record: ParsedRecord | undefined, title: string, round: NewRound): ParsedRecord {
  const number = (record?.rounds[0]?.number ?? 0) + 1;
  const findings: Finding[] = round.findings.map((finding, index) => ({
    id: `R${number}-C${index + 1}`,
    reviewer: finding.reviewer,
    severity: finding.severity,
    title: finding.title,
    location: finding.location,
    resolution: '?',
    reason: '?',
  }));
  const table =
    findings.length === 0
      ? 'No findings.'
      : [TABLE_HEAD, ...findings.map((f) => `| ${[f.id, f.reviewer, f.severity, f.title, f.location, f.resolution, f.reason].map(escapeCell).join(' | ')} |`)].join('\n');

  const earlier = withLatestHeader(record);
  // Note lines start with "- (", never "|", so parseFindings never reads them and they need no resolution.
  const notes = (round.notes ?? []).map((note) => `- (${note.reviewer}) ${note.text.replace(/\r?\n/g, ' ').trim()}`);
  const notesBlock = notes.length === 0 ? '' : `\n\n### Notes\n\n${notes.join('\n')}`;

  return {
    title: record?.title ?? title,
    header: [
      ['Status', 'open'],
      ['Reviewer', round.reviewer],
      ['Model', round.model],
      ['Date', round.date],
      ['Reviewed commit', round.reviewedCommit],
      ['Inputs', round.inputs],
      [HASHES_KEY, ''],
      ['Verdict', round.verdict],
    ],
    hashes: round.hashes,
    preamble: record?.preamble ?? '',
    rounds: [{ number, text: `## Round ${number}\n\n${escapeCell(round.summary)}\n\n${table}${notesBlock}`, findings }, ...earlier],
  };
}
