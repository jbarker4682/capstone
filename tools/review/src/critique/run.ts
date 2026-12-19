import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import type { Parsed } from '../vendors/api-attempt.ts';
import type { Io } from '../types.ts';
import { CONSULT_SEATS, seatsWith, type Seat, type SeatAnswer, type SeatChoice } from '../consult/seats.ts';
import { git, notRepository, recordFolder, uncommittedRecord, type RecordFolder } from '../governance-root.ts';
import { buildPrompt, MAX_HIGH_FINDINGS_PER_SEAT, OUTPUT_SCHEMA } from './prompt.ts';
import type { Prompt } from '../prompt-files.ts';
import { manifestOf, type Manifest } from '../quote-check.ts';
import { addRound, artifactHash, ARTIFACTS, DESIGN_DOCUMENTS, field, parseRecord, renderRecord, roundReviewers, setStatus, skipRecord, specArtifacts, type Hashes, type ParsedRecord, type Round } from './record.ts';
import { bundleSizes, sha256, withRunFolder } from '../run-folder.ts';

// Checks and messages: specs/008-ai-review-agents/contracts/review-cli.md

const SEVERITIES = ['critical', 'high', 'medium', 'low'];
// Sent with every round as citable context, never hashed into the record: a round must not run on uncommitted copies
// of them (spec 016 FR-008).
const CONSTITUTION = '.specify/memory/constitution.md';
const STANDING_RULES = 'docs/ai-workflow/standing-rules.md';
const BASELINE_FILES = [CONSTITUTION, STANDING_RULES] as const;
// "Note (rule 4): …", "Note (rule 4 and rule 3): …", "Contention (reviews/round-3-contentions-grok.md, R3-C5): …",
// "Contention (reviews/round-3-contentions-grok.md, R3-C10), partly: …". The four rules are numbered 1 to 4.
const KEPT_REASON = /^(Note \(rule [1-4](?: and rule [1-4])*\): |Contention \([^,()]+\.md, R\d+-C\d+\)[,:] )/;

type GrokFinding = {
  severity: string;
  title: string;
  body: string;
  file: string;
  line_start: number;
  line_end: number;
  recommendation: string;
};
type GrokResult = { verdict: string; summary: string; findings: GrokFinding[]; notes: string[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isLine(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1;
}

const FINDING_FIELDS: [string, (value: unknown) => boolean][] = [
  ['severity', (value) => typeof value === 'string' && SEVERITIES.includes(value)],
  ['title', isText],
  ['body', isText],
  ['file', isText],
  ['line_start', isLine],
  ['line_end', isLine],
  ['confidence', (value) => typeof value === 'number' && value >= 0 && value <= 1],
  ['recommendation', (value) => typeof value === 'string'],
];

function findingProblem(value: unknown): string | undefined {
  if (!isRecord(value)) {return 'is not an object';}
  const bad = FINDING_FIELDS.find(([name, check]) => !check(value[name]));
  return bad === undefined ? undefined : `has a missing or invalid ${bad[0]}`;
}

function isFinding(value: unknown): value is GrokFinding {
  return findingProblem(value) === undefined;
}

// How many top-level JSON objects or arrays follow one another in the text, to name why it does not parse.
function topLevelValues(text: string): number {
  let depth = 0;
  let count = 0;
  let inString = false;
  let escaped = false;
  for (const char of text) {
    if (inString) {
      if (escaped) {escaped = false;}
      else if (char === '\\') {escaped = true;}
      else if (char === '"') {inString = false;}
    } else if (char === '"') {
      inString = true;
    } else if (char === '{' || char === '[') {
      depth += 1;
    } else if ((char === '}' || char === ']') && depth > 0) {
      depth -= 1;
      if (depth === 0) {count += 1;}
    }
  }
  return count;
}

// A seat's notes: points below the triage bar, recorded without needing a resolution (#56). Blank entries are
// dropped, so a stray "" does not cost a paid round.
function parseNotes(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || !value.every((note) => typeof note === 'string')) {return undefined;}
  return value.map((note: string) => note.trim()).filter((note) => note !== '');
}

// The answer the model wrote: one JSON object in the output schema's shape.
function parseAnswer(content: string): Parsed<GrokResult> {
  let result: unknown;
  try {
    result = JSON.parse(content);
  } catch (error) {
    const values = topLevelValues(content);
    const problem = values > 1 ? `${values} JSON objects in the answer, expected 1` : `the answer is not JSON (${error instanceof Error ? error.message : String(error)})`;
    return { ok: false, problem };
  }
  if (!isRecord(result)) {return { ok: false, problem: 'the answer is not a JSON object' };}
  const verdict = result['verdict'];
  if (verdict !== 'approve' && verdict !== 'needs-attention') {return { ok: false, problem: 'verdict is not approve or needs-attention' };}
  const summary = result['summary'];
  if (!isText(summary)) {return { ok: false, problem: 'summary is missing' };}
  const findings: unknown = result['findings'];
  if (!Array.isArray(findings)) {return { ok: false, problem: 'findings is not a list' };}
  const index = findings.findIndex((finding) => !isFinding(finding));
  if (index >= 0) {return { ok: false, problem: `findings[${index}] ${findingProblem(findings[index]) ?? ''}` };}
  const notes = parseNotes(result['notes']);
  if (notes === undefined) {return { ok: false, problem: 'notes is not a list of strings' };}
  return { ok: true, result: { verdict, summary, findings: findings.filter(isFinding), notes } };
}

// A finding left out of the round, kept in rejected.json in the run folder.
type RejectedCritiqueFinding = {
  reviewer: string;
  title: string;
  reason: string;
  finding: GrokFinding;
};

// Every finding's file must be in the bundle and its line range within 1..lines.length (#134, failure seam 29).
function locationProblem(manifest: Manifest, finding: GrokFinding): string | undefined {
  const lines = manifest.get(finding.file);
  if (lines === undefined) {return `cites ${finding.file}, which is not in the bundle`;}
  if (finding.line_start < 1 || finding.line_end < finding.line_start || finding.line_end > lines.length) {
    return `cites ${finding.file}:${finding.line_start}-${finding.line_end}, but the file has ${lines.length} lines`;
  }
  return undefined;
}

async function uncommitted(io: Io, dir: string, capstoneRoot?: string): Promise<string[]> {
  // A design document deleted from the working folder is no longer on disk, so git names it too: the index
  // holds an unstaged deletion, HEAD a staged one. -z keeps names unquoted (core.quotePath).
  const names = (output: string) => output.split('\0').filter((name) => name.endsWith('.md'));
  const indexed = names(await git(io, ['ls-files', '-z', '--', ...DESIGN_DOCUMENTS, 'contracts/*.md'], dir));
  const committed = names(await git(io, ['ls-tree', '-r', '-z', '--name-only', 'HEAD', '--', ...DESIGN_DOCUMENTS, 'contracts'], dir));
  const problems: string[] = [];
  for (const name of new Set([...specArtifacts(dir), ...indexed, ...committed])) {
    const missing = !existsSync(join(dir, name));
    if (missing || (await git(io, ['status', '--porcelain', '--', name], dir)) !== '') {
      problems.push(`commit the artifacts first: ${name}`);
    }
  }
  if (capstoneRoot !== undefined) {
    for (const baseline of BASELINE_FILES) {
      const missing = !existsSync(join(capstoneRoot, baseline));
      if (missing || (await git(io, ['status', '--porcelain', '--', baseline], capstoneRoot)) !== '') {
        problems.push(`commit the artifacts first: ${baseline}`);
      }
    }
  }
  return problems;
}

function workingHashes(dir: string, names = specArtifacts(dir)): Hashes {
  return Object.fromEntries(names.map((name) => [name, artifactHash(name, readFileSync(join(dir, name), 'utf8'))]));
}

function specTitle(dir: string): string {
  const heading = readFileSync(join(dir, 'spec.md'), 'utf8').split('\n')[0] ?? '';
  return heading.replace(/^# /, '').replace(/^Feature Specification: /, '');
}

function specNumber(dir: string): number | undefined {
  const match = /^(\d{3})-/.exec(basename(dir));
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

// The constitution version a spec is checked against: the nearest .specify/memory/constitution.md above it.
function currentConstitutionVersion(dir: string): string | undefined {
  for (let folder = dir; ; folder = dirname(folder)) {
    const file = join(folder, CONSTITUTION);
    if (existsSync(file)) {return /\*\*Version\*\*: (\S+)/.exec(readFileSync(file, 'utf8'))?.[1];}
    if (dirname(folder) === folder) {return undefined;}
  }
}

function today(io: Io): string {
  return io.now().toISOString().slice(0, 10);
}

// A model per seat (by name) and one reasoning effort for all three; anything left out keeps the defaults.
export type ReviewChoice = SeatChoice;

// Rounds per review cycle; findings still valid after the last one go to the backlog.
export const ROUND_CAP = 3;

type Asked = { seat: Seat; answer: SeatAnswer<GrokResult> };
type Answered = { seat: Seat; answer: Extract<SeatAnswer<GrokResult>, { ok: true }> };

// One seat's answer, tried again on failures that can pass; its attempts are kept in raw/<seat>/ in the run
// folder.
async function askSeat(io: Io, root: string, seat: Seat, prompt: Prompt, runFolder: string): Promise<Asked> {
  try {
    const answer = await seat.ask(io, root, {
      prompt,
      format: { name: 'critique', schema: OUTPUT_SCHEMA },
      parse: parseAnswer,
      folder: join(runFolder, 'raw', seat.name.toLowerCase()),
      cacheKey: sha256(`${runFolder}:${seat.name}`),
    });
    return { seat, answer };
  } catch (error) {
    const problem = error instanceof Error ? error.message : String(error);
    io.err(`${seat.name}: ${problem}`);
    return { seat, answer: { attempts: [], ok: false, problem } };
  }
}

// A round closes its cycle when every finding is kept or backlog: nothing waits for another review.
function closes(round: Round): boolean {
  return round.findings.every((f) => (f.resolution === 'kept' || f.resolution === 'backlog') && resolved(f.resolution, f.reason));
}

// The rounds in the latest review cycle. A round continues the cycle when the round before it left findings
// changed or open; after a round that closed its cycle, a new round reviews a later approved change and starts
// at 1, so the cap bounds the fix-and-review loop, not the spec's life (#116). Rounds from before ADR 0047 do
// not count.
function cycleRounds(record: ParsedRecord | undefined): number {
  if (record === undefined) {return 0;}
  const reviewers = roundReviewers(record);
  let rounds = 0;
  for (const [index, reviewer] of reviewers.entries()) {
    // Rounds recorded before #134 name the chat-endpoint Gemini as Gemini (Google API).
    if (!CONSULT_SEATS.some((known) => reviewer.includes(known.label)) && !reviewer.includes('Gemini (Google API)')) {break;}
    rounds += 1;
    const older = record.rounds[index + 1];
    if (older === undefined || closes(older)) {break;}
  }
  return rounds;
}

function described(one: Answered): string {
  const attempts = one.answer.attempts.length;
  const tried = `${attempts} attempt${attempts === 1 ? '' : 's'}`;
  const effort = one.seat.effort;
  return `${one.seat.name}: ${one.answer.model}${effort === undefined ? '' : ` (effort ${effort})`}, ${tried}`;
}

// Earlier rounds' findings and resolutions, oldest first, sent after the files as context the seats may not cite;
// empty when no earlier round has findings (#56, constitution Principle V).
type PriorRounds = { text: string; numbers: number[] };

function priorRounds(record: ParsedRecord | undefined): PriorRounds {
  const rounds = (record?.rounds ?? []).filter((round) => round.findings.length > 0).reverse();
  const text = rounds
    .map((round) => [`Round ${round.number}:`, ...round.findings.map((f) => [f.id, f.severity, f.title, f.location, f.resolution, f.reason].join(' | '))].join('\n'))
    .join('\n\n');
  return { text, numbers: rounds.map((round) => round.number) };
}

// The run data names the earlier rounds sent, when there were any.
function priorRunData(prior: PriorRounds): { prior_rounds?: number[] } {
  return prior.numbers.length === 0 ? {} : { prior_rounds: prior.numbers };
}

// The round's Inputs line; constitution <version> stays last, where critique-verify reads it.
function inputsLine(names: string[], prior: PriorRounds, constitutionVersion: string): string {
  const sent = prior.numbers.length === 0 ? '' : `, prior resolutions (rounds ${prior.numbers.join(', ')})`;
  return `${[...names, STANDING_RULES].join(', ')} (full text inline)${sent}, constitution ${constitutionVersion}`;
}

// At most MAX_HIGH_FINDINGS_PER_SEAT critical or high findings from one seat: critical first, then high, each in
// the seat's order; medium and low pass through. Cutting instead of failing the answer keeps a paid round (#56).
function capSeat(findings: GrokFinding[]): { kept: GrokFinding[]; over: GrokFinding[] } {
  const ranked = [...findings.filter((f) => f.severity === 'critical'), ...findings.filter((f) => f.severity === 'high')];
  const over = ranked.slice(MAX_HIGH_FINDINGS_PER_SEAT);
  return { kept: findings.filter((f) => !over.includes(f)), over };
}

const CAP_REASON = `exceeds per-seat cap of ${MAX_HIGH_FINDINGS_PER_SEAT} critical/high findings`;

// One seat's findings for the round. A finding that cites a file not sent, or lines the file does not have, is left
// out (owner decision D4), then any past the seat's cap; each one left out is kept for rejected.json and named.
function seatFindings(io: Io, manifest: Manifest, one: Answered): { kept: Array<GrokFinding & { reviewer: string }>; rejected: RejectedCritiqueFinding[] } {
  const located: GrokFinding[] = [];
  const rejected: RejectedCritiqueFinding[] = [];
  for (const finding of one.answer.result.findings) {
    const problem = locationProblem(manifest, finding);
    if (problem === undefined) {located.push(finding);}
    else {rejected.push({ reviewer: one.seat.name, title: finding.title, reason: problem, finding });}
  }
  const { kept, over } = capSeat(located);
  rejected.push(...over.map((finding) => ({ reviewer: one.seat.name, title: finding.title, reason: CAP_REASON, finding })));
  rejected.forEach((left) => io.err(`${one.seat.name} finding "${left.title}" rejected: ${left.reason}`));
  return { kept: kept.map((finding) => ({ ...finding, reviewer: one.seat.name })), rejected };
}

type Opened = { ok: true; place: RecordFolder } | { ok: false; problems: string[] };

// Before critique-run or critique-skip reads or writes anything: where the record lives, which fails fast without a
// governance root, then the artifacts, which must be committed in capstone; a round also sends the baseline files,
// so critique-run checks those too, while critique-skip sends nothing and does not.
async function openRecord(io: Io, dir: string, checkBaselines = false): Promise<Opened> {
  const place = await recordFolder(io, dir);
  if (!place.ok) {return { ok: false, problems: [place.problem] };}
  const problems = await uncommitted(io, dir, checkBaselines ? place.capstoneRoot : undefined);
  return problems.length > 0 ? { ok: false, problems } : { ok: true, place };
}

// critique-run adds a round to the record its repository holds, so the record must be committed there too.
async function openRecordForRound(io: Io, dir: string): Promise<Opened> {
  const opened = await openRecord(io, dir, true);
  if (!opened.ok) {return opened;}
  const problem = await uncommittedRecord(io, opened.place);
  return problem === undefined ? opened : { ok: false, problems: [problem] };
}

export async function critiqueRun(dirArg: string, io: Io, choice: ReviewChoice = {}): Promise<number> {
  const dir = resolve(io.cwd, dirArg);
  const opened = await openRecordForRound(io, dir);
  if (!opened.ok) {
    opened.problems.forEach((line) => io.err(line));
    return 1;
  }
  // The artifacts, their hashes, the constitution and HEAD are capstone's; the record, its lock and the run folder
  // are in the record folder.
  const { capstoneRoot, dir: recordDir, root: recordRoot } = opened.place;

  const recordFile = join(recordDir, 'critique.md');
  const existing = existsSync(recordFile) ? parseRecord(readFileSync(recordFile, 'utf8')) : undefined;
  const latest = existing?.rounds[0];
  if (latest !== undefined && !closes(latest) && cycleRounds(existing) >= ROUND_CAP) {
    io.err(`${dirArg} has had ${ROUND_CAP} review rounds for this change: resolve round ${latest.number}'s findings kept or backlog (with an issue); no round run`);
    return 1;
  }

  // Before the lock, the run folder or any call, every seat checks it can run: a round needs all three (#134,
  // owner decision D5).
  const seats = seatsWith(choice);
  const preflightProblems: string[] = [];
  let claudeVersion: string | undefined;
  for (const seat of seats) {
    const check = await seat.preflight(io);
    if (!check.ok) {preflightProblems.push(check.problem);}
    else if (check.claudeVersion !== undefined) {claudeVersion = check.claudeVersion;}
  }
  if (preflightProblems.length > 0) {
    preflightProblems.forEach((line) => io.err(line));
    return 1;
  }

  const names = specArtifacts(dir);
  const files = [
    ...names.map((name) => ({ name, text: readFileSync(join(dir, name), 'utf8') })),
    { name: 'constitution.md', text: readFileSync(join(capstoneRoot, CONSTITUTION), 'utf8') },
    { name: STANDING_RULES, text: readFileSync(join(capstoneRoot, STANDING_RULES), 'utf8') },
  ];
  const sent: Hashes = Object.fromEntries(files.filter((file) => names.includes(file.name)).map((file) => [file.name, artifactHash(file.name, file.text)]));
  const head = await git(io, ['rev-parse', 'HEAD'], dir);
  // Earlier rounds go after the files, never among them: not citable, not hashed (#56).
  const prior = priorRounds(existing);
  const prompt = buildPrompt(files, prior.text);
  // The round starts now: its run folder's name. Every run's data is committed beside critique.md, so it outlives
  // dist/ (#134).
  const started = io.now();
  const runFolder = join(recordDir, 'critique-runs', started.toISOString().replace(/[:.]/g, '-'));
  const runRecord = {
    command: 'critique-run',
    mode: 'critique',
    arguments: { spec_dir: dirArg, models: choice.models ?? {}, effort: choice.effort ?? null },
    seats: seats.map((seat) => ({ seat: seat.name, model: seat.model, effort: seat.effort ?? 'default' })),
    commit: head,
    ...(claudeVersion === undefined ? {} : { claude_version: claudeVersion }),
    bundle: bundleSizes(files),
    ...priorRunData(prior),
  };

  // A spec's first run makes its folder under the governance root, for the lock that is taken next.
  mkdirSync(recordDir, { recursive: true });
  return withRunFolder(io, { root: recordRoot, folder: runFolder, lock: join(recordDir, 'critique.md.lock'), name: 'critique', shown: dirArg, record: runRecord }, async (run) => {
    // The seats run at once, each with its own retries; a round is recorded only when all three answered (D5).
    const asked = await Promise.all(seats.map((seat) => askSeat(run.io, recordRoot, seat, prompt, runFolder)));
    const answered: Answered[] = asked.flatMap((one) => (one.answer.ok ? [{ seat: one.seat, answer: one.answer }] : []));
    if (answered.length < seats.length) {
      const failed = asked.filter((one) => !one.answer.ok).map((one) => one.seat.name);
      run.io.err(`the critique run failed: ${failed.join(', ')} gave no valid answer; no round recorded`);
      return 1;
    }

    // A design document added or removed during the run changes the list, and counts as a change too.
    const now = workingHashes(dir);
    const changed = [
      ...((await git(run.io, ['rev-parse', 'HEAD'], dir)) === head ? [] : ['HEAD']),
      ...[...new Set([...Object.keys(sent), ...Object.keys(now)])].filter((name) => now[name] !== sent[name]),
    ];
    if (changed.length > 0) {
      changed.forEach((name) => run.io.err(`${name} changed during the run; no round recorded`));
      return 1;
    }

    // A finding that cites a file not sent, or lines the file does not have, is left out and kept (owner decision
    // D4), as is one past its seat's cap (#56).
    const manifest = manifestOf(files);
    const perSeat = answered.map((one) => seatFindings(run.io, manifest, one));
    const findings = perSeat.flatMap((seat) => seat.kept);
    const rejected = perSeat.flatMap((seat) => seat.rejected);
    const notes = answered.flatMap((one) => one.answer.result.notes.map((text) => ({ reviewer: one.seat.name, text })));
    if (rejected.length > 0) {
      writeFileSync(join(runFolder, 'rejected.json'), `${JSON.stringify(rejected, null, 2)}\n`);
    }

    const constitution = files.find((file) => file.name === 'constitution.md')?.text ?? '';
    const constitutionVersion = /\*\*Version\*\*: (\S+)/.exec(constitution)?.[1] ?? 'unknown';
    const record = addRound(existing, specTitle(dir), {
      reviewer: `${answered.map((one) => one.seat.label).join(', ')}, via tools-review`,
      model: answered.map((one) => described(one)).join('; '),
      date: today(run.io),
      reviewedCommit: head,
      inputs: inputsLine(names, prior, constitutionVersion),
      hashes: sent,
      verdict: answered.some((one) => one.answer.result.verdict === 'needs-attention') ? 'needs-attention' : 'approve',
      summary: answered.map((one) => `${one.seat.name}: ${one.answer.result.summary}`).join(' '),
      findings: findings.map((finding) => ({
        reviewer: finding.reviewer,
        severity: finding.severity,
        title: finding.title,
        location: `${finding.file}:${finding.line_start}-${finding.line_end}`,
      })),
      notes,
    });
    writeFileSync(recordFile, renderRecord(record));

    const round = record.rounds[0];
    run.io.out(`round ${round?.number} (review round ${cycleRounds(record)} of ${ROUND_CAP}): ${findings.length} findings from Grok, Gemini and Claude, verdict ${field(record, 'Verdict') ?? '?'}`);
    run.io.out('untrusted reviewer text follows');
    findings.forEach((finding, index) => {
      run.io.out(`${round?.findings[index]?.id} [${finding.severity}] (${finding.reviewer}) ${finding.title}`);
      run.io.out(`  body: ${finding.body}`);
      run.io.out(`  recommendation: ${finding.recommendation}`);
    });
    if (notes.length > 0) {run.io.out('notes:');}
    notes.forEach((note) => run.io.out(`(${note.reviewer}) ${note.text}`));
    return 0;
  });
}

// After the round cap, a finding that is still valid goes to a Backlog issue: resolution backlog, and a
// reason that names the issue (#116).
function resolved(resolution: string, reason: string): boolean {
  if (reason.trim() === '' || reason === '?') {return false;}
  if (resolution === 'backlog') {return /#\d+/.test(reason);}
  return resolution === 'changed' || resolution === 'kept';
}

function verifyRecord(dir: string, recordDir: string, dirArg: string): { lines: string[]; pass: boolean; skipped: boolean } {
  const recordFile = join(recordDir, 'critique.md');
  const number = specNumber(dir);
  if (!existsSync(recordFile)) {
    if (number !== undefined && number < 8) {return { lines: [`no critique required for ${dirArg}`], pass: true, skipped: false };}
    return { lines: [`No critique for ${dirArg}; run /review-critique ${dirArg} first`], pass: false, skipped: false };
  }

  const record = parseRecord(readFileSync(recordFile, 'utf8'));
  const now = workingHashes(dir);
  const stale = [
    ...Object.keys(now).flatMap((name) => {
      const recorded = record.hashes[name];
      // Records from before ADR 0044 hold only the three required hashes, so their design documents are not covered.
      if (recorded === undefined && !ARTIFACTS.some((artifact) => artifact === name)) {return [`${name} is not covered by the critique; run a new round`];}
      return recorded === now[name] ? [] : [`${name} changed since the critique; run a new round`];
    }),
    ...Object.keys(record.hashes)
      .filter((name) => now[name] === undefined)
      .map((name) => `${name} was removed since the critique; run a new round`),
  ];
  if (stale.length > 0) {return { lines: stale, pass: false, skipped: false };}

  const reviewedVersion = /constitution (\S+)/.exec(field(record, 'Inputs') ?? '')?.[1];
  if (reviewedVersion !== undefined && reviewedVersion !== currentConstitutionVersion(dir)) {
    return { lines: ['constitution changed since the critique; run a new round'], pass: false, skipped: false };
  }

  if (field(record, 'Status') === 'skipped') {
    return { lines: [`critique skipped by owner: ${field(record, 'Reason') ?? ''}`], pass: true, skipped: true };
  }
  if (record.rounds.length === 0) {
    return { lines: [`critique.md has no rounds; run /review-critique ${dirArg}`], pass: false, skipped: false };
  }

  const latest = record.rounds[0];
  if (number !== undefined && number >= 8 && !(field(record, 'Reviewer') ?? '').endsWith('via tools-review')) {
    return { lines: [`round ${latest?.number ?? '?'} was not run by tools-review; run /review-critique ${dirArg}`], pass: false, skipped: false };
  }

  // A resolution counts only with its reason (data-model.md: Reason is required); a backlog resolution only
  // with the issue that holds it.
  const unresolved = record.rounds.flatMap((round) => round.findings).filter((f) => !resolved(f.resolution, f.reason));
  if (unresolved.length > 0) {
    return { lines: [`unresolved findings: ${unresolved.map((f) => f.id).join(', ')}`], pass: false, skipped: false };
  }

  // A kept finding is a note naming the triage test it fails, or a contention naming its record
  // (docs/ai-workflow/owner-communication.md, ADR 0066). Rounds triaged before the rule are not checked.
  const unformatted = (latest?.findings ?? []).filter((f) => f.resolution === 'kept' && !KEPT_REASON.test(f.reason));
  if (unformatted.length > 0) {
    return {
      lines: [`kept reasons in round ${latest?.number ?? '?'} must start with "Note (rule N): " or "Contention (<record file>, <finding id>): ": ${unformatted.map((f) => f.id).join(', ')}`],
      pass: false,
      skipped: false,
    };
  }

  if (latest?.findings.some((f) => f.resolution === 'changed') === true) {
    if (cycleRounds(record) >= ROUND_CAP) {
      return { lines: [`round ${latest.number} is review round ${ROUND_CAP} of ${ROUND_CAP}: resolve its findings kept or backlog (with an issue), not changed`], pass: false, skipped: false };
    }
    return { lines: [`Critique round ${latest.number} changed the artifacts; run the next round`], pass: false, skipped: false };
  }

  return { lines: [`critique complete for ${dirArg} (round ${latest?.number ?? '?'})`], pass: true, skipped: false };
}

export async function critiqueVerify(dirArg: string, updateStatus: boolean, io: Io): Promise<number> {
  const dir = resolve(io.cwd, dirArg);
  const place = await recordFolder(io, dir);
  if (!place.ok) {
    io.err(place.problem);
    return 1;
  }
  // --update-status writes the status the review-critique skill commits next, so it needs a repository to commit to
  // and no clean record; every other verify reads the record as a gate, so it must be what its repository holds.
  const refused = updateStatus ? await notRepository(io, place.root) : await uncommittedRecord(io, place);
  if (refused !== undefined) {
    io.err(refused);
    return 1;
  }
  const { lines, pass, skipped } = verifyRecord(dir, place.dir, dirArg);
  lines.forEach((line) => (pass ? io.out(line) : io.err(line)));

  const recordFile = join(place.dir, 'critique.md');
  if (updateStatus && !skipped && existsSync(recordFile)) {
    const record = parseRecord(readFileSync(recordFile, 'utf8'));
    if (field(record, 'Status') !== 'skipped') {
      writeFileSync(recordFile, renderRecord(setStatus(record, pass ? 'complete' : 'open')));
    }
  }
  return pass ? 0 : 1;
}

export async function critiqueSkip(dirArg: string, reason: string, io: Io): Promise<number> {
  const dir = resolve(io.cwd, dirArg);
  const opened = await openRecord(io, dir);
  if (!opened.ok) {
    opened.problems.forEach((line) => io.err(line));
    return 1;
  }
  const recordFile = join(opened.place.dir, 'critique.md');
  const existing = existsSync(recordFile) ? parseRecord(readFileSync(recordFile, 'utf8')) : undefined;
  mkdirSync(opened.place.dir, { recursive: true });
  writeFileSync(recordFile, renderRecord(skipRecord(existing, specTitle(dir), { reason, date: today(io), hashes: workingHashes(dir) })));
  io.out(`critique skipped for ${dirArg}: ${reason}`);
  return 0;
}
