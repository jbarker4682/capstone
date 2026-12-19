import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, isAbsolute, join, relative, resolve } from 'node:path';
import type { Io } from './cli.ts';
import type { LabeledFinding, LabeledPosition, LabeledResponse, RoundRecord, SeatRecord } from './consult-record.ts';
import { consultPrompt, type ConsultQuestion } from './consult-prompt.ts';
import { CONSULT_SCHEMA, parseConsultAnswer, schemaProblem, type ConsultAnswer } from './consult-schema.ts';
import { CONSULT_SEATS, type Seat, type SeatAnswer } from './consult-seats.ts';
import { consultFolder, git } from './governance-root.ts';
import type { Prompt, PromptFile } from './prompt.ts';
import { checkAnswer, manifestOf, type Manifest } from './quote-check.ts';
import { debateItems, openDisagreement, renderSynthesis } from './synthesize.ts';
import { bundleSizes, sha256, withRunFolder } from './with-run-folder.ts';

// consult-run (#130, ADR 0051): Grok, Gemini and a blind Claude answer a design question in a consult folder;
// round 1 is blind, later rounds are anonymous cross-examination; every citation is checked; the record and a
// synthesis computed by code are written beside the question.

const CONSULT_FILE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'questions', 'scope'],
  properties: {
    title: { type: 'string' },
    questions: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['id', 'text'], properties: { id: { type: 'string' }, text: { type: 'string' } } },
    },
    scope: { type: 'array', items: { type: 'string' } },
  },
} as const;

type ConsultFile = { title: string; questions: ConsultQuestion[]; scope: string[] };

function isConsultFile(value: unknown): value is ConsultFile {
  return schemaProblem(value, CONSULT_FILE_SCHEMA, 'consult.json') === undefined;
}

const REPORTS = 'dist/reports/tools/review/consult';
const LABELS = ['A', 'B', 'C'];
const ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];

export const MAX_ROUNDS = [2, 3];

// The seats in label order (A, B, C). The order comes from the folder's name, so it is not always the same seat
// first, and a test can know it.
export function labelledSeats(folderName: string): { label: string; seat: Seat }[] {
  const byte = createHash('sha256').update(folderName).digest()[0] ?? 0;
  const order = ORDERS[byte % ORDERS.length] ?? [0, 1, 2];
  return order.flatMap((index, position) => {
    const seat = CONSULT_SEATS[index];
    const label = LABELS[position];
    return seat === undefined || label === undefined ? [] : [{ label, seat }];
  });
}

// The paths preflight checks are committed, in the repository that owns them: consult.json and brief.md in the
// governance root, the scope files in capstone.
type PathGroup = { cwd: string; paths: string[] };

// One repository's paths: each file by its path there and, for a link, the file it points to. git status on a link
// reports the link, not that file, which can be changed or uncommitted.
function pathGroup(cwd: string, realRoot: string, sources: readonly { name: string; full: string }[]): PathGroup {
  const targets = sources
    .map((source) => ({ name: source.name, real: relative(realRoot, realpathSync(source.full)) }))
    .filter((source) => source.real !== source.name)
    .map((source) => source.real);
  return { cwd, paths: [...new Set([...sources.map((source) => source.name), ...targets])] };
}

type Loaded = { ok: true; consult: ConsultFile; files: PromptFile[]; checks: PathGroup[] } | { ok: false; problems: string[] };

// The consult folder's question and the bundle: brief.md first, by its path in the governance root, then every scope
// file, by its path in capstone.
function load(dir: string, governanceRoot: string, capstoneRoot: string): Loaded {
  const consultFile = join(dir, 'consult.json');
  const briefFile = join(dir, 'brief.md');
  const missing = [consultFile, briefFile].filter((file) => !existsSync(file)).map((file) => `${relative(governanceRoot, file)} is missing`);
  if (missing.length > 0) {return { ok: false, problems: missing };}
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(consultFile, 'utf8'));
  } catch (error) {
    return { ok: false, problems: [`consult.json is not JSON (${error instanceof Error ? error.message : String(error)})`] };
  }
  if (!isConsultFile(value)) {return { ok: false, problems: [schemaProblem(value, CONSULT_FILE_SCHEMA, 'consult.json') ?? 'consult.json does not match its schema'] };}
  const problems: string[] = [];
  const ids = value.questions.map((question) => question.id);
  if (ids.length === 0) {problems.push('consult.json has no questions');}
  ids.filter((id, index) => ids.indexOf(id) !== index).forEach((id) => problems.push(`question id ${id} appears more than once`));
  const realCapstoneRoot = realpathSync(capstoneRoot);
  const listed = new Set<string>();
  for (const path of value.scope) {
    const full = resolve(capstoneRoot, path);
    const inside = relative(capstoneRoot, full);
    if (isAbsolute(path) || !within(inside)) {problems.push(`scope path ${path} is outside the repository`);}
    else if (!existsSync(full) || !statSync(full).isFile()) {problems.push(`scope path ${path} is not a file`);}
    else if (listed.has(inside)) {problems.push(`scope path ${path} is listed more than once`);}
    // A symlink inside the repository can point at a file outside it (failure seam 33).
    else if (!within(relative(realCapstoneRoot, realpathSync(full)))) {problems.push(`scope path ${path} links outside the repository`);}
    listed.add(inside);
  }
  // brief.md and the questions in consult.json go to the seats as well, so a link from either is held to the same
  // rule in the governance root (ADR 0053 Decision 3; PR #139).
  const realGovernanceRoot = realpathSync(governanceRoot);
  for (const file of [briefFile, consultFile]) {
    if (!within(relative(realGovernanceRoot, realpathSync(file)))) {problems.push(`${relative(governanceRoot, file)} links outside the governance root`);}
  }
  if (problems.length > 0) {return { ok: false, problems };}
  const briefName = relative(governanceRoot, briefFile);
  const brief = { name: briefName, full: briefFile, shown: briefName };
  const scope = value.scope.map((path) => ({ name: relative(capstoneRoot, resolve(capstoneRoot, path)), full: resolve(capstoneRoot, path), shown: `scope path ${path}` }));
  const files: PromptFile[] = [];
  for (const source of [brief, ...scope]) {
    const read = bundleText(source.full, source.shown);
    if (read.ok) {files.push({ name: source.name, text: read.text });}
    else {problems.push(read.problem);}
  }
  const checks = [
    pathGroup(governanceRoot, realGovernanceRoot, [{ name: relative(governanceRoot, consultFile), full: consultFile }, brief]),
    pathGroup(capstoneRoot, realCapstoneRoot, scope),
  ];
  return problems.length > 0 ? { ok: false, problems } : { ok: true, consult: value, files, checks };
}

// A path relative to a repository root that stays inside it.
function within(inside: string): boolean {
  return !inside.startsWith('..') && !isAbsolute(inside);
}

// Strict UTF-8 that keeps a byte-order mark, so the text is exactly what reading the file as UTF-8 gave before.
const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

// A bundle file's text as it is sent, or why it cannot be sent unchanged: a NUL byte marks a binary file, and
// invalid UTF-8 would become U+FFFD, so no quote of those lines could ever match (failure seam 33).
function bundleText(full: string, shown: string): { ok: true; text: string } | { ok: false; problem: string } {
  const bytes = readFileSync(full);
  if (bytes.includes(0)) {return { ok: false, problem: `${shown} is binary (it has a NUL byte)` };}
  try {
    return { ok: true, text: UTF8.decode(bytes) };
  } catch {
    return { ok: false, problem: `${shown} is not valid UTF-8` };
  }
}

type Checked = { ok: true; claudeVersion: string | undefined } | { ok: false; problems: string[] };

// Before the lock, the run folder or any call (#134, failure seams 4, 19, 31): every file the record names by its
// commit is committed, every asked API seat's key can be read, and the claude the Claude seat would run starts. A
// seat not asked (a calibration's) is not checked.
async function preflight(io: Io, checks: readonly PathGroup[], seats: readonly Seat[]): Promise<Checked> {
  const problems: string[] = [];
  for (const { cwd, paths } of checks) {
    for (const path of paths) {
      // --ignored, so an ignored file, which no commit holds, is refused too.
      if ((await git(io, ['status', '--porcelain', '--ignored', '--', path], cwd)) !== '') {problems.push(`commit the bundle first: ${path}`);}
    }
  }
  let claudeVersion: string | undefined;
  for (const seat of seats) {
    const check = await seat.preflight(io);
    if (!check.ok) {problems.push(check.problem);}
    else if (check.claudeVersion !== undefined) {claudeVersion = check.claudeVersion;}
  }
  return problems.length > 0 ? { ok: false, problems } : { ok: true, claudeVersion };
}

type Asked = { label: string; seat: Seat; seconds: number; answer: SeatAnswer<ConsultAnswer> };

// `folder` is the seat's folder for the round, raw/round-<n>/<seat>/ in the run folder; `cacheKey` is the same for
// every round of one seat in one run (owner decision D2).
async function ask(io: Io, root: string, label: string, seat: Seat, prompt: Prompt, folder: string, cacheKey: string): Promise<Asked> {
  const started = io.now().getTime();
  try {
    const answer = await seat.ask(io, root, { prompt, format: { name: 'consult', schema: CONSULT_SCHEMA }, parse: parseConsultAnswer, folder, cacheKey });
    return { label, seat, seconds: Math.round((io.now().getTime() - started) / 1000), answer };
  } catch (error) {
    // A seat that throws (a key file that cannot be read) fails alone: the others' answers are kept.
    const problem = error instanceof Error ? error.message : String(error);
    io.err(`${seat.name}: ${problem}`);
    return { label, seat, seconds: Math.round((io.now().getTime() - started) / 1000), answer: { attempts: [], ok: false, problem } };
  }
}

function seatRecord(asked: Asked): SeatRecord {
  const base = { label: asked.label, seat: asked.seat.name, requested_model: asked.seat.model, model: asked.answer.ok ? asked.answer.model : asked.seat.model, effort: asked.seat.effort ?? 'default', attempts: asked.answer.attempts, seconds: asked.seconds };
  return asked.answer.ok ? { ...base, ok: true, usage: asked.answer.usage } : { ...base, ok: false, problem: asked.answer.problem };
}

type Mode = RoundRecord['mode'];

// Check each answer and give its items ids: findings A1, A2 … across rounds, positions A:Q1.
function roundRecord(input: { title: string; mode: Mode; round: number; commit: string; started: string; finished: string; files: Record<string, string>; manifest: Manifest; questions: ConsultQuestion[]; asked: Asked[]; earlier: RoundRecord[] }): RoundRecord {
  const earlierFindings = input.earlier.flatMap((round) => round.findings);
  const earlierPositions = input.earlier.flatMap((round) => round.positions);
  const knownIds = new Set([...earlierFindings.map((finding) => finding.id), ...earlierPositions.map((position) => position.id)]);
  const record: RoundRecord = {
    consult: input.title,
    mode: input.mode,
    round: input.round,
    commit: input.commit,
    started: input.started,
    finished: input.finished,
    files: input.files,
    labels: Object.fromEntries(input.asked.map((one) => [one.label, one.seat.name])),
    seats: input.asked.map(seatRecord),
    summaries: [],
    findings: [],
    positions: [],
    responses: [],
    missing_context: [],
    needs_experiment: [],
    rejected: [],
    notes: [],
  };
  for (const one of input.asked) {
    if (!one.answer.ok) {continue;}
    const { label } = one;
    const answer = one.answer.result;
    const ownIds = new Set([...earlierFindings, ...earlierPositions].filter((item) => item.label === label).map((item) => item.id));
    const checked = checkAnswer({ manifest: input.manifest, questionIds: new Set(input.questions.map((question) => question.id)), knownIds, ownIds }, answer);
    let next = earlierFindings.filter((finding) => finding.label === label).length;
    const findings: LabeledFinding[] = checked.findings.map((finding) => {
      next += 1;
      return { ...finding, id: `${label}${next}`, label, round: input.round };
    });
    const positions: LabeledPosition[] = checked.positions.map((position) => ({ ...position, id: `${label}:${position.question_id}`, label, round: input.round }));
    const responses: LabeledResponse[] = checked.responses.map((response) => ({ ...response, label, round: input.round }));
    record.summaries.push({ label, summary: answer.summary });
    record.findings.push(...findings);
    record.positions.push(...positions);
    record.responses.push(...responses);
    record.missing_context.push(...answer.missing_context.map((item) => ({ label, ...item })));
    record.needs_experiment.push(...answer.needs_experiment.map((item) => ({ label, ...item })));
    record.rejected.push(...checked.rejected.map((item) => ({ label, ...item })));
    record.notes.push(...checked.notes.map((note) => ({ label, ...note })));
  }
  return record;
}

// `seats` (lower-case seat names) makes the run a calibration (#134): only those seats answer round 1 alone, and
// the record goes under dist/reports, so the consult folder's own record is never touched. Round 1 is blind, so
// each seat gets the exact request a full run sends it.
export async function consultRun(dirArg: string, io: Io, options: { maxRounds: number; seats?: readonly string[] | undefined }): Promise<number> {
  const folder = await consultFolder(io, dirArg);
  if (!folder.ok) {
    io.err(folder.problem);
    return 1;
  }
  const { capstoneRoot, governanceRoot, dir } = folder;
  const loaded = load(dir, governanceRoot, capstoneRoot);
  if (!loaded.ok) {
    loaded.problems.forEach((line) => io.err(line));
    return 1;
  }
  const chosen = options.seats;
  const out = chosen === undefined ? dir : join(capstoneRoot, REPORTS, basename(dir), io.now().toISOString().replace(/[:.]/g, '-'));
  const shown = chosen === undefined ? dirArg : relative(capstoneRoot, out);
  // Attempt folders are named from the checkout that holds them: the governance root, or capstone for a calibration.
  const outRoot = chosen === undefined ? governanceRoot : capstoneRoot;
  const maxRounds = chosen === undefined ? options.maxRounds : 1;
  // run.json without round-1.json is a run that was killed in round 1: its data stays, and a new run starts in a new
  // folder (failure seam 35). A calibration writes to a new folder of its own.
  const usedFolder = (): boolean => {
    const earlier = chosen === undefined ? ['round-1.json', 'run.json'].find((name) => existsSync(join(dir, name))) : undefined;
    if (earlier !== undefined) {io.err(`${dirArg} already holds a consult (${earlier}); a new question goes in a new folder`);}
    return earlier !== undefined;
  };
  if (usedFolder()) {return 1;}
  const { consult, files, checks } = loaded;
  const seats = labelledSeats(basename(dir)).filter(({ seat }) => chosen === undefined || chosen.includes(seat.name.toLowerCase()));
  const checked = await preflight(io, checks, seats.map(({ seat }) => seat));
  if (!checked.ok) {
    checked.problems.forEach((line) => io.err(line));
    return 1;
  }
  // The commit the record names is capstone's, where the scope files are; the governance repository's is not read.
  const commit = await git(io, ['rev-parse', 'HEAD'], capstoneRoot);
  const mode: Mode = chosen === undefined ? 'consult' : 'calibration';
  const runRecord = {
    command: 'consult-run',
    mode,
    arguments: { consult_dir: dirArg, max_rounds: maxRounds, seats: chosen ?? null },
    seats: seats.map(({ label, seat }) => ({ label, seat: seat.name, model: seat.model, effort: seat.effort ?? 'default' })),
    commit,
    ...(checked.claudeVersion === undefined ? {} : { claude_version: checked.claudeVersion }),
    bundle: bundleSizes(files),
  };

  // Checked again with no await before withRunFolder takes the lock: another run of this folder can end during the
  // preflight above, release the lock and leave its record, which this run would then overwrite (PR #139).
  if (usedFolder()) {return 1;}
  return withRunFolder(io, { root: governanceRoot, folder: out, lock: join(dir, 'consult.lock'), name: 'consult', shown: dirArg, record: runRecord }, async (run) => {
    const manifest = manifestOf(files);
    const fileHashes = Object.fromEntries(files.map((file) => [file.name, sha256(file.text)]));
    // Cross-examination needs two answers; a calibration of one seat needs its one.
    const needed = Math.min(2, seats.length);
    const rounds: RoundRecord[] = [];
    for (let round = 1; round <= maxRounds; round += 1) {
      if (round === 3 && !openDisagreement(rounds)) {
        run.io.out('no open disagreement after round 2; no round 3');
        break;
      }
      const started = run.io.now();
      const debate = debateItems(rounds);
      const raw = join(out, 'raw', `round-${round}`);
      const asked = await Promise.all(
        seats.map(({ label, seat }) => ask(run.io, outRoot, label, seat, consultPrompt(files, consult.questions, round === 1 ? undefined : { round, label, ...debate }), join(raw, seat.name.toLowerCase()), sha256(`${out}:${seat.name}`))),
      );
      const record = roundRecord({ title: consult.title, mode, round, commit, started: started.toISOString(), finished: run.io.now().toISOString(), files: fileHashes, manifest, questions: consult.questions, asked, earlier: rounds });
      rounds.push(record);
      writeFileSync(join(out, `round-${round}.json`), `${JSON.stringify(record, null, 2)}\n`);
      const answered = record.seats.filter((seat) => seat.ok).length;
      run.io.out(`round ${round}: ${answered} of ${seats.length} seats answered; ${record.findings.length} findings, ${record.positions.length} positions and ${record.responses.length} responses checked; ${record.rejected.length} rejected`);
      if (answered < needed) {
        writeFileSync(join(out, 'synthesis.md'), renderSynthesis(consult.title, consult.questions, rounds));
        run.io.err(`only ${answered} seat${answered === 1 ? '' : 's'} answered round ${round}: no cross-examination is possible; the record so far is in ${shown}`);
        return 1;
      }
    }
    writeFileSync(join(out, 'synthesis.md'), renderSynthesis(consult.title, consult.questions, rounds));
    run.io.out(`synthesis written to ${join(shown, 'synthesis.md')} (untrusted reviewer text)`);
    return 0;
  });
}
