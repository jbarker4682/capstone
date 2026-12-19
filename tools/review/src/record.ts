import { createHash } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// Format: specs/008-ai-review-agents/contracts/critique-record.md

export const ARTIFACTS = ['spec.md', 'plan.md', 'tasks.md'] as const;
// Plan-phase outputs that decide data shapes and interfaces; reviewed when a spec has them (ADR 0044).
export const DESIGN_DOCUMENTS = ['data-model.md', 'research.md', 'quickstart.md'];
// Keyed by path relative to the spec folder.
export type Hashes = Record<string, string>;

export type Finding = {
  id: string;
  // Which reviewer raised it; '' in rounds from before there were two reviewers (ADR 0047).
  reviewer: string;
  severity: string;
  title: string;
  location: string;
  resolution: string;
  reason: string;
};

export type Round = { number: number; text: string; findings: Finding[] };

export type ParsedRecord = {
  title: string;
  // Header fields in file order; 'Artifact hashes' holds '' and its values live in `hashes`.
  header: Array<[key: string, value: string]>;
  hashes: Hashes;
  preamble: string;
  rounds: Round[];
};

export type NewRound = {
  reviewer: string;
  model: string;
  date: string;
  reviewedCommit: string;
  inputs: string;
  hashes: Hashes;
  verdict: string;
  summary: string;
  findings: Array<{ reviewer: string; severity: string; title: string; location: string }>;
  // A seat's points below the triage bar (#56): written under ### Notes, never read back as findings.
  notes?: Array<{ reviewer: string; text: string }>;
};

const HASHES_KEY = 'Artifact hashes';
const TABLE_HEAD = '| ID | Reviewer | Severity | Title | Location | Resolution | Reason |\n|---|---|---|---|---|---|---|';
const FIELD = /^- \*\*(.+?)\*\*:(?: (.*))?$/;
// Any path specArtifacts can return, as long as it has no spaces.
const HASH_LINE = /^ {2}- (\S+\.md): ([0-9a-f]+)$/;
const ROUND_HEADING = /^## Round (\d+)$/;
// N rows are the next-step items of plugin-era rounds.
const FINDING_ID = /^R\d+-[CN]\d+$/;

// The same id `git hash-object` gives a file, without needing git.
export function gitBlobHash(content: string | Buffer): string {
  const body = typeof content === 'string' ? Buffer.from(content) : content;
  return createHash('sha1').update(`blob ${body.length}\0`).update(body).digest('hex');
}

// The files a critique covers, relative to the spec folder: the three required artifacts, then the design
// documents present, contracts in name order. checklists/, critique.md and handoff.md are not covered.
export function specArtifacts(dir: string): string[] {
  const contracts = join(dir, 'contracts');
  const contractFiles = existsSync(contracts)
    ? readdirSync(contracts, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
        .map((entry) => `contracts/${entry.name}`)
        .sort()
    : [];
  return [...ARTIFACTS, ...DESIGN_DOCUMENTS.filter((name) => existsSync(join(dir, name))), ...contractFiles];
}

// Phases tick tasks as they finish them; a tick is progress, not a plan change, so it must not
// make a critique stale. tasks.md is hashed with every checkbox cleared.
export function artifactHash(name: string, content: string): string {
  return gitBlobHash(name === 'tasks.md' ? content.replace(/^(\s*- )\[[xX]\]/gm, '$1[ ]') : content);
}

export function escapeCell(text: string): string {
  return text.replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
}

export function unescapeCell(text: string): string {
  return text.replace(/\\\|/g, '|');
}

export function splitRow(line: string): string[] {
  const inner = line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '');
  return inner.split(/(?<!\\)\|/).map((cell) => unescapeCell(cell.trim()));
}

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

export function field(record: ParsedRecord, key: string): string | undefined {
  return record.header.find(([name]) => name === key)?.[1];
}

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

export function setStatus(record: ParsedRecord, status: string): ParsedRecord {
  return { ...record, header: record.header.map(([key, value]) => [key, key === 'Status' ? status : value]) };
}

// Reviewer comes last: withLatestHeader recognizes a one-line header by its leading Model field.
function oneLineHeader(record: ParsedRecord): string {
  const parts = ['Model', 'Date', 'Reviewed commit', 'Verdict', 'Reviewer'].map((key) => `**${key}**: ${field(record, key) ?? '?'}`);
  return `- ${parts.join(' ')}`;
}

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

// Before the file header is replaced (new round or skip), the latest round gains the one-line header the file
// header described until now; earlier rounds keep their text and tables.
function withLatestHeader(record: ParsedRecord | undefined): Round[] {
  if (record === undefined) {
    return [];
  }
  return record.rounds.map((previous, index) => {
    const [heading = '', ...rest] = previous.text.split('\n');
    if (index > 0 || rest.find((line) => line.trim() !== '')?.startsWith('- **Model**:') === true) {return previous;}
    return { ...previous, text: [heading, '', oneLineHeader(record), ...rest].join('\n') };
  });
}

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

export function skipRecord(record: ParsedRecord | undefined, title: string, skip: { reason: string; date: string; hashes: Hashes }): ParsedRecord {
  return {
    title: record?.title ?? title,
    header: [
      ['Status', 'skipped'],
      ['Reason', escapeCell(skip.reason)],
      ['Date', skip.date],
      [HASHES_KEY, ''],
    ],
    hashes: skip.hashes,
    preamble: record?.preamble ?? '',
    rounds: withLatestHeader(record),
  };
}
