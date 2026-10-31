import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import type { Io } from './cli.ts';
import type { RunResult } from './exec.ts';
import { buildPrompt, lineCount, OUTPUT_SCHEMA } from './prompt.ts';
import { addRound, artifactHash, ARTIFACTS, DESIGN_DOCUMENTS, field, parseRecord, renderRecord, setStatus, skipRecord, specArtifacts, type Hashes } from './record.ts';

// Checks and messages: specs/008-ai-review-agents/contracts/review-cli.md

const SEVERITIES = ['critical', 'high', 'medium', 'low'];
// The only variables grok receives (spec 008 research R1); HOME and GROK_HOME are set separately.
const PASSED_VARIABLES = ['PATH', 'USER', 'LANG', 'TERM', 'TMPDIR', 'SHELL'];

type GrokFinding = {
  severity: string;
  title: string;
  body: string;
  file: string;
  line_start: number;
  line_end: number;
  recommendation: string;
};
type GrokResult = { verdict: string; summary: string; findings: GrokFinding[] };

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
  if (!isRecord(value)) return 'is not an object';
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
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
    } else if (char === '"') {
      inString = true;
    } else if (char === '{' || char === '[') {
      depth += 1;
    } else if ((char === '}' || char === ']') && depth > 0) {
      depth -= 1;
      if (depth === 0) count += 1;
    }
  }
  return count;
}

type Parsed = { ok: true; result: GrokResult; models: string[]; sessionId: string | undefined } | { ok: false; problem: string };

function parseOutput(stdout: string): Parsed {
  let output: unknown;
  try {
    output = JSON.parse(stdout);
  } catch (error) {
    const values = topLevelValues(stdout);
    const problem = values > 1 ? `${values} JSON objects in the output, expected 1` : `not JSON (${error instanceof Error ? error.message : String(error)})`;
    return { ok: false, problem };
  }
  if (!isRecord(output)) return { ok: false, problem: 'the output is not a JSON object' };
  const result = output['structuredOutput'];
  if (!isRecord(result)) return { ok: false, problem: 'structuredOutput is missing' };
  const verdict = result['verdict'];
  if (verdict !== 'approve' && verdict !== 'needs-attention') return { ok: false, problem: 'structuredOutput.verdict is not approve or needs-attention' };
  const summary = result['summary'];
  if (!isText(summary)) return { ok: false, problem: 'structuredOutput.summary is missing' };
  const findings: unknown = result['findings'];
  if (!Array.isArray(findings)) return { ok: false, problem: 'structuredOutput.findings is not a list' };
  const index = findings.findIndex((finding) => !isFinding(finding));
  if (index >= 0) return { ok: false, problem: `structuredOutput.findings[${index}] ${findingProblem(findings[index]) ?? ''}` };
  const usage = output['modelUsage'];
  const sessionId = output['sessionId'];
  return {
    ok: true,
    result: { verdict, summary, findings: findings.filter(isFinding) },
    models: isRecord(usage) ? Object.keys(usage) : [],
    sessionId: typeof sessionId === 'string' ? sessionId : undefined,
  };
}

// Output that cannot be recorded is kept for the owner instead of being thrown away (#53).
function saveRawOutput(root: string, io: Io, run: RunResult): string {
  const folder = join(root, 'dist/reports/tools/review/critique');
  mkdirSync(folder, { recursive: true });
  const file = join(folder, `${io.now().toISOString().replace(/[:.]/g, '-')}.out`);
  writeFileSync(file, `${run.stdout}\n--- stderr ---\n${run.stderr}`);
  return relative(root, file);
}

function contentText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((block) => (isRecord(block) && typeof block['text'] === 'string' ? block['text'] : '')).join('');
}

// grok's saved session (GROK_HOME/sessions/<encoded cwd>/<id>/chat_history.jsonl, one JSON row per line).
function sessionRows(sessions: string, id: string | undefined): unknown[] | undefined {
  if (id === undefined) return undefined;
  for (const folder of readdirSync(sessions)) {
    const file = join(sessions, folder, id, 'chat_history.jsonl');
    if (existsSync(file)) {
      return readFileSync(file, 'utf8')
        .split('\n')
        .filter((line) => line.trim() !== '')
        .map((line): unknown => JSON.parse(line));
    }
  }
  return undefined;
}

// What grok puts in place of a request it cut to an excerpt (#53).
const CUT_MARKERS = ['[Full request offloaded', '…[middle omitted'];

function promptCut(rows: unknown[]): boolean {
  return rows.some((row) => isRecord(row) && row['type'] === 'user' && CUT_MARKERS.some((marker) => contentText(row['content']).includes(marker)));
}

// read_file results number the first line of a page, and the last one when the page is long: `12→text`.
const NUMBERED = /^(\d+)→/;

// The lines of each file (by name relative to the folder) that read_file returned to the model.
function linesRead(rows: unknown[], work: string): Map<string, Set<number>> {
  const targets = new Map<string, string>();
  const read = new Map<string, Set<number>>();
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const calls: unknown = row['tool_calls'];
    for (const call of Array.isArray(calls) ? calls : []) {
      if (!isRecord(call) || call['name'] !== 'read_file' || typeof call['id'] !== 'string' || typeof call['arguments'] !== 'string') continue;
      // A call with malformed arguments fails inside grok and is retried; only the calls that ran count.
      let args: unknown;
      try {
        args = JSON.parse(call['arguments']);
      } catch {
        continue;
      }
      if (isRecord(args) && typeof args['target_file'] === 'string') targets.set(call['id'], relative(work, resolve(work, args['target_file'])));
    }
    const name = typeof row['tool_call_id'] === 'string' ? targets.get(row['tool_call_id']) : undefined;
    if (row['type'] !== 'tool_result' || name === undefined) continue;
    const lines = contentText(row['content']).replace(/\n$/, '').split('\n');
    const first = NUMBERED.exec(lines[0] ?? '')?.[1];
    if (first === undefined) continue;
    const start = Number(first);
    const last = lines.length > 1 ? NUMBERED.exec(lines[lines.length - 1] ?? '')?.[1] : undefined;
    const end = last === undefined ? start + lines.length - 1 : Number(last);
    const lineSet = read.get(name) ?? new Set<number>();
    for (let line = start; line <= end; line += 1) lineSet.add(line);
    read.set(name, lineSet);
  }
  return read;
}

function unreadRanges(total: number, read: Set<number> | undefined): string[] {
  const ranges: string[] = [];
  let start: number | undefined;
  for (let line = 1; line <= total + 1; line += 1) {
    const missing = line <= total && read?.has(line) !== true;
    if (missing && start === undefined) start = line;
    if (!missing && start !== undefined) {
      ranges.push(start === line - 1 ? `${start}` : `${start}-${line - 1}`);
      start = undefined;
    }
  }
  return ranges;
}

async function git(io: Io, args: string[], cwd: string): Promise<string> {
  const result = await io.run('git', args, { cwd, env: io.env });
  if (result.code !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr.trim()}`);
  return result.stdout.trim();
}

async function uncommitted(io: Io, dir: string): Promise<string[]> {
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
    const file = join(folder, '.specify/memory/constitution.md');
    if (existsSync(file)) return /\*\*Version\*\*: (\S+)/.exec(readFileSync(file, 'utf8'))?.[1];
    if (dirname(folder) === folder) return undefined;
  }
}

function today(io: Io): string {
  return io.now().toISOString().slice(0, 10);
}

function grokEnv(parent: NodeJS.ProcessEnv, home: string): NodeJS.ProcessEnv {
  if (parent['HOME'] === undefined) throw new Error('HOME is not set');
  const env: NodeJS.ProcessEnv = { HOME: home, GROK_HOME: join(parent['HOME'], '.grok') };
  for (const name of PASSED_VARIABLES) {
    if (parent[name] !== undefined) env[name] = parent[name];
  }
  return env;
}

// The real file behind `grok` on PATH, so the jail can mount that one file.
function grokBinary(env: NodeJS.ProcessEnv): string | undefined {
  for (const folder of (env['PATH'] ?? '').split(':')) {
    const file = join(folder, 'grok');
    if (folder !== '' && existsSync(file)) return realpathSync(file);
  }
  return undefined;
}

// The model reads the files with read_file, and neither --sandbox read-only nor grok's permission rules
// stop a read outside --cwd (spec 008 research R1, #53). So grok runs in a bubblewrap jail that holds only
// the system files it needs, its binary, GROK_HOME (sign-in) with earlier sessions and logs hidden, the
// empty HOME, and the folder of copies.
function jailArgs(paths: { binary: string; grokHome: string; home: string; work: string; sessions: string }): string[] {
  const { binary, grokHome, home, work, sessions } = paths;
  return [
    '--unshare-all',
    '--share-net',
    '--die-with-parent',
    '--new-session',
    '--ro-bind',
    '/usr',
    '/usr',
    ...['bin', 'lib', 'lib64', 'sbin'].flatMap((name) => ['--symlink', `usr/${name}`, `/${name}`]),
    '--dir',
    '/etc',
    ...['resolv.conf', 'hosts', 'nsswitch.conf', 'passwd', 'ssl'].flatMap((name) => ['--ro-bind-try', `/etc/${name}`, `/etc/${name}`]),
    '--proc',
    '/proc',
    '--dev',
    '/dev',
    '--tmpfs',
    '/tmp',
    '--bind',
    grokHome,
    grokHome,
    '--bind',
    sessions,
    join(grokHome, 'sessions'),
    '--tmpfs',
    join(grokHome, 'logs'),
    '--ro-bind',
    binary,
    binary,
    '--dir',
    home,
    '--bind',
    work,
    work,
    '--chdir',
    work,
  ];
}

function grokArgs(work: string): string[] {
  return [
    '--prompt-file',
    join(work, 'prompt.md'),
    '--json-schema',
    JSON.stringify(OUTPUT_SCHEMA),
    '--cwd',
    work,
    '--sandbox',
    'read-only',
    '--permission-mode',
    'dontAsk',
    '--disable-web-search',
    '--tools',
    'read_file,todo_write',
    '--disallowed-tools',
    'search_tool,use_tool',
  ];
}

export async function critiqueRun(dirArg: string, io: Io): Promise<number> {
  const dir = resolve(io.cwd, dirArg);
  const problems = await uncommitted(io, dir);
  if (problems.length > 0) {
    problems.forEach((line) => io.err(line));
    return 1;
  }

  const lock = join(dir, 'critique.md.lock');
  try {
    closeSync(openSync(lock, 'wx'));
  } catch {
    io.err(`a critique run is already in progress for ${dirArg}`);
    return 1;
  }

  const folders: string[] = [];
  try {
    const version = await io.run('grok', ['--version'], { cwd: dir, env: io.env });
    const binary = grokBinary(io.env);
    if (version.code !== 0 || binary === undefined) {
      io.err('grok not found: install and sign in (quickstart prerequisites)');
      return 1;
    }
    if ((await io.run('bwrap', ['--version'], { cwd: dir, env: io.env })).code !== 0) {
      io.err('bwrap not found: install bubblewrap (quickstart prerequisites)');
      return 1;
    }

    const root = await git(io, ['rev-parse', '--show-toplevel'], dir);
    const work = mkdtempSync(join(tmpdir(), 'review-critique-'));
    folders.push(work);
    const home = mkdtempSync(join(tmpdir(), 'review-home-'));
    folders.push(home);
    const sessions = mkdtempSync(join(tmpdir(), 'review-sessions-'));
    folders.push(sessions);

    const names = specArtifacts(dir);
    const files = [
      ...names.map((name) => ({ name, text: readFileSync(join(dir, name), 'utf8') })),
      { name: 'constitution.md', text: readFileSync(join(root, '.specify/memory/constitution.md'), 'utf8') },
    ];
    files.forEach((file) => {
      mkdirSync(dirname(join(work, file.name)), { recursive: true });
      writeFileSync(join(work, file.name), file.text);
    });
    const sent = workingHashes(work, names);
    const head = await git(io, ['rev-parse', 'HEAD'], dir);
    writeFileSync(join(work, 'prompt.md'), buildPrompt(files));

    const env = grokEnv(io.env, home);
    const grokHome = env['GROK_HOME'] ?? '';
    const jail = jailArgs({ binary, grokHome, home, work, sessions });
    const run = await io.run('bwrap', [...jail, binary, ...grokArgs(work)], { cwd: work, env });
    if (run.code !== 0) {
      // A jail that fails to start (no user namespaces, a failed mount) exits here too; its cause is on stderr.
      io.err(`the critique run failed: bwrap or grok exited ${run.code}; output in ${saveRawOutput(root, io, run)}; no round recorded`);
      return 1;
    }
    const output = parseOutput(run.stdout);
    if (!output.ok) {
      io.err(`the critique run failed: ${output.problem}; raw output in ${saveRawOutput(root, io, run)}; no round recorded`);
      return 1;
    }
    const [model] = output.models;
    if (output.models.length !== 1 || model === undefined || model.toLowerCase().startsWith('claude')) {
      const name = output.models.length === 0 ? '(none)' : output.models.join(', ');
      io.err(`the critique run failed: model ${name} is missing or not another family; no round recorded`);
      return 1;
    }

    // A round counts only when the model saw every line of every file (#53).
    const rows = sessionRows(sessions, output.sessionId);
    if (rows === undefined) {
      io.err(`the critique run failed: grok session ${output.sessionId ?? '(no id)'} not found; no round recorded`);
      return 1;
    }
    if (promptCut(rows)) {
      io.err('the critique run failed: grok shortened the prompt; no round recorded');
      return 1;
    }
    const read = linesRead(rows, work);
    const unread = files
      .map((file) => ({ name: file.name, ranges: unreadRanges(lineCount(file.text), read.get(file.name)) }))
      .filter((file) => file.ranges.length > 0);
    if (unread.length > 0) {
      unread.forEach((file) => io.err(`the critique run failed: grok did not read ${file.name} in full (lines ${file.ranges.join(', ')} unread); no round recorded`));
      return 1;
    }

    // A design document added or removed during the run changes the list, and counts as a change too.
    const now = workingHashes(dir);
    const changed = [
      ...((await git(io, ['rev-parse', 'HEAD'], dir)) === head ? [] : ['HEAD']),
      ...[...new Set([...Object.keys(sent), ...Object.keys(now)])].filter((name) => now[name] !== sent[name]),
    ];
    if (changed.length > 0) {
      changed.forEach((name) => io.err(`${name} changed during the run; no round recorded`));
      return 1;
    }

    const recordFile = join(dir, 'critique.md');
    const existing = existsSync(recordFile) ? parseRecord(readFileSync(recordFile, 'utf8')) : undefined;
    const constitution = files.find((file) => file.name === 'constitution.md')?.text ?? '';
    const constitutionVersion = /\*\*Version\*\*: (\S+)/.exec(constitution)?.[1] ?? 'unknown';
    const record = addRound(existing, specTitle(dir), {
      reviewer: `Grok Build (xAI), grok CLI ${version.stdout.trim().replace(/^grok /, '')}, via tools-review`,
      model,
      date: today(io),
      reviewedCommit: head,
      inputs: `${names.join(', ')} (full text), constitution ${constitutionVersion}`,
      hashes: sent,
      verdict: output.result.verdict,
      summary: output.result.summary,
      findings: output.result.findings.map((finding) => ({
        severity: finding.severity,
        title: finding.title,
        location: `${finding.file}:${finding.line_start}-${finding.line_end}`,
      })),
    });
    writeFileSync(recordFile, renderRecord(record));

    const round = record.rounds[0];
    io.out(`round ${round?.number}: ${output.result.findings.length} findings, verdict ${output.result.verdict}`);
    io.out('untrusted reviewer text follows');
    output.result.findings.forEach((finding, index) => {
      io.out(`${round?.findings[index]?.id} [${finding.severity}] ${finding.title}`);
      io.out(`  body: ${finding.body}`);
      io.out(`  recommendation: ${finding.recommendation}`);
    });
    return 0;
  } finally {
    folders.forEach((folder) => rmSync(folder, { recursive: true, force: true }));
    rmSync(lock, { force: true });
  }
}

function verifyRecord(dir: string, dirArg: string): { lines: string[]; pass: boolean; skipped: boolean } {
  const recordFile = join(dir, 'critique.md');
  const number = specNumber(dir);
  if (!existsSync(recordFile)) {
    if (number !== undefined && number < 8) return { lines: [`no critique required for ${dirArg}`], pass: true, skipped: false };
    return { lines: [`No critique for ${dirArg}; run /review-critique ${dirArg} first`], pass: false, skipped: false };
  }

  const record = parseRecord(readFileSync(recordFile, 'utf8'));
  const now = workingHashes(dir);
  const stale = [
    ...Object.keys(now).flatMap((name) => {
      const recorded = record.hashes[name];
      // Records from before ADR 0044 hold only the three required hashes, so their design documents are not covered.
      if (recorded === undefined && !ARTIFACTS.some((artifact) => artifact === name)) return [`${name} is not covered by the critique; run a new round`];
      return recorded === now[name] ? [] : [`${name} changed since the critique; run a new round`];
    }),
    ...Object.keys(record.hashes)
      .filter((name) => now[name] === undefined)
      .map((name) => `${name} was removed since the critique; run a new round`),
  ];
  if (stale.length > 0) return { lines: stale, pass: false, skipped: false };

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

  // A resolution counts only with its reason (data-model.md: Reason is required).
  const unresolved = record.rounds
    .flatMap((round) => round.findings)
    .filter((f) => (f.resolution !== 'changed' && f.resolution !== 'kept') || f.reason.trim() === '' || f.reason === '?');
  if (unresolved.length > 0) {
    return { lines: [`unresolved findings: ${unresolved.map((f) => f.id).join(', ')}`], pass: false, skipped: false };
  }

  if (latest?.findings.some((f) => f.resolution === 'changed') === true) {
    return { lines: [`Critique round ${latest.number} changed the artifacts; run the next round`], pass: false, skipped: false };
  }

  return { lines: [`critique complete for ${dirArg} (round ${latest?.number ?? '?'})`], pass: true, skipped: false };
}

export function critiqueVerify(dirArg: string, updateStatus: boolean, io: Io): number {
  const dir = resolve(io.cwd, dirArg);
  const { lines, pass, skipped } = verifyRecord(dir, dirArg);
  lines.forEach((line) => (pass ? io.out(line) : io.err(line)));

  const recordFile = join(dir, 'critique.md');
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
  const problems = await uncommitted(io, dir);
  if (problems.length > 0) {
    problems.forEach((line) => io.err(line));
    return 1;
  }
  const recordFile = join(dir, 'critique.md');
  const existing = existsSync(recordFile) ? parseRecord(readFileSync(recordFile, 'utf8')) : undefined;
  writeFileSync(recordFile, renderRecord(skipRecord(existing, specTitle(dir), { reason, date: today(io), hashes: workingHashes(dir) })));
  io.out(`critique skipped for ${dirArg}: ${reason}`);
  return 0;
}
