import type { Finding, ParsedRecord, Hashes, Round } from '../types.ts';
import { splitRow } from './split-row.ts';

const FIELD = /^- \*\*(.+?)\*\*:(?: (.*))?$/;
// Any path specArtifacts can return, as long as it has no spaces.
const HASH_LINE = /^ {2}- (\S+\.md): ([0-9a-f]+)$/;
const ROUND_HEADING = /^## Round (\d+)$/;
// N rows are the next-step items of plugin-era rounds.
const FINDING_ID = /^R\d+-[CN]\d+$/;

// Owners and agents edit this table by hand, so a row that does not parse is an error, not a skipped line.
function parseFindings(lines: string[]): Finding[] {
  return lines
    .filter((line) => line.trimStart().startsWith('|') && !line.startsWith('| ID |') && !line.startsWith('|---'))
    .map((line) => {
      const cells = splitRow(line);
      // Rounds from before ADR 0047 have no Reviewer column.
      const [id = '', reviewer = '', severity = '', title = '', location = '', resolution = '', reason = ''] = cells.length === 6 ? [cells[0], '', ...cells.slice(1)] : cells;
      if (!line.startsWith('|') || (cells.length !== 6 && cells.length !== 7) || !FINDING_ID.test(id)) {throw new Error(`unrecognized finding row: ${line}`);}
      return { id, reviewer, severity, title, location, resolution, reason };
    });
}

function trimBlank(lines: string[]): string[] {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start]?.trim() === '') {start++;}
  while (end > start && lines[end - 1]?.trim() === '') {end--;}
  return lines.slice(start, end);
}

export function parseRecord(text: string): ParsedRecord {
  const lines = text.split('\n');
  const titleLine = lines[0] ?? '';
  if (!titleLine.startsWith('# Critique: ')) {throw new Error('critique.md does not start with "# Critique: "');}

  const header: Array<[string, string]> = [];
  const hashes: Hashes = {};
  let i = 1;
  while (i < lines.length && lines[i]?.trim() === '') {i++;}
  for (; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const hash = HASH_LINE.exec(line);
    if (hash?.[1] !== undefined && hash[2] !== undefined) {
      hashes[hash[1]] = hash[2];
      continue;
    }
    const field = FIELD.exec(line);
    if (field?.[1] === undefined) {break;}
    header.push([field[1], field[2] ?? '']);
  }

  const firstRound = lines.findIndex((line, index) => index >= i && ROUND_HEADING.test(line));
  const end = firstRound === -1 ? lines.length : firstRound;
  const preamble = trimBlank(lines.slice(i, end)).join('\n');

  const rounds: Round[] = [];
  if (firstRound !== -1) {
    const starts = lines.flatMap((line, index) => (index >= firstRound && ROUND_HEADING.test(line) ? [index] : []));
    starts.forEach((start, n) => {
      const body = trimBlank(lines.slice(start, starts[n + 1] ?? lines.length));
      const number = Number(ROUND_HEADING.exec(lines[start] ?? '')?.[1]);
      rounds.push({ number, text: body.join('\n'), findings: parseFindings(body) });
    });
  }

  return { title: titleLine.slice('# Critique: '.length), header, hashes, preamble, rounds };
}
