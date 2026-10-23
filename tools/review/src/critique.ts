import { closeSync, existsSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import type { Io } from './cli.ts';
import { buildPrompt, OUTPUT_SCHEMA } from './prompt.ts';
import { addRound, artifactHash, ARTIFACTS, field, parseRecord, renderRecord, setStatus, skipRecord, type Hashes } from './record.ts';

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

function isFinding(value: unknown): value is GrokFinding {
  return (
    isRecord(value) &&
    typeof value['severity'] === 'string' &&
    SEVERITIES.includes(value['severity']) &&
    isText(value['title']) &&
    isText(value['body']) &&
    isText(value['file']) &&
    isLine(value['line_start']) &&
    isLine(value['line_end']) &&
    typeof value['confidence'] === 'number' &&
    value['confidence'] >= 0 &&
    value['confidence'] <= 1 &&
    typeof value['recommendation'] === 'string'
  );
}

function parseOutput(stdout: string): { result: GrokResult; models: string[] } | undefined {
  let output: unknown;
  try {
    output = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  if (!isRecord(output)) return undefined;
  const result = output['structuredOutput'];
  if (
    !isRecord(result) ||
    (result['verdict'] !== 'approve' && result['verdict'] !== 'needs-attention') ||
    !isText(result['summary']) ||
    !Array.isArray(result['findings']) ||
    !result['findings'].every(isFinding)
  ) {
    return undefined;
  }
  const usage = output['modelUsage'];
  return {
    result: { verdict: result['verdict'], summary: result['summary'], findings: result['findings'] },
    models: isRecord(usage) ? Object.keys(usage) : [],
  };
}

async function git(io: Io, args: string[], cwd: string): Promise<string> {
  const result = await io.run('git', args, { cwd, env: io.env });
  if (result.code !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr.trim()}`);
  return result.stdout.trim();
}

async function uncommitted(io: Io, dir: string): Promise<string[]> {
  const problems: string[] = [];
  for (const name of ARTIFACTS) {
    const missing = !existsSync(join(dir, name));
    if (missing || (await git(io, ['status', '--porcelain', '--', name], dir)) !== '') {
      problems.push(`commit the artifacts first: ${name}`);
    }
  }
  return problems;
}

function workingHashes(dir: string): Hashes {
  const [spec, plan, tasks] = ARTIFACTS.map((name) => artifactHash(name, readFileSync(join(dir, name), 'utf8')));
  return { 'spec.md': spec ?? '', 'plan.md': plan ?? '', 'tasks.md': tasks ?? '' };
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
    'plan',
    '--disable-web-search',
    // --sandbox read-only limits writes, not reads; with no file or command tools grok can read
    // nothing beyond its prompt (spec 008 research R1, T003).
    '--tools',
    'todo_write',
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
    if (version.code !== 0) {
      io.err('grok not found: install and sign in (quickstart prerequisites)');
      return 1;
    }

    const root = await git(io, ['rev-parse', '--show-toplevel'], dir);
    const work = mkdtempSync(join(tmpdir(), 'review-critique-'));
    folders.push(work);
    const home = mkdtempSync(join(tmpdir(), 'review-home-'));
    folders.push(home);

    const files = [
      ...ARTIFACTS.map((name) => ({ name, text: readFileSync(join(dir, name), 'utf8') })),
      { name: 'constitution.md', text: readFileSync(join(root, '.specify/memory/constitution.md'), 'utf8') },
    ];
    files.forEach((file) => writeFileSync(join(work, file.name), file.text));
    const sent = workingHashes(work);
    const head = await git(io, ['rev-parse', 'HEAD'], dir);
    writeFileSync(join(work, 'prompt.md'), buildPrompt(files));

    const run = await io.run('grok', grokArgs(work), { cwd: work, env: grokEnv(io.env, home) });
    if (run.code !== 0) {
      io.err(`the critique run failed: grok exited ${run.code}; no round recorded`);
      return 1;
    }
    const output = parseOutput(run.stdout);
    if (output === undefined) {
      io.err('the critique run failed: unexpected output; no round recorded');
      return 1;
    }
    const [model] = output.models;
    if (output.models.length !== 1 || model === undefined || model.toLowerCase().startsWith('claude')) {
      const name = output.models.length === 0 ? '(none)' : output.models.join(', ');
      io.err(`the critique run failed: model ${name} is missing or not another family; no round recorded`);
      return 1;
    }

    const now = workingHashes(dir);
    const changed = [
      ...((await git(io, ['rev-parse', 'HEAD'], dir)) === head ? [] : ['HEAD']),
      ...ARTIFACTS.filter((name) => now[name] !== sent[name]),
    ];
    if (changed.length > 0) {
      changed.forEach((name) => io.err(`${name} changed during the run; no round recorded`));
      return 1;
    }

    const recordFile = join(dir, 'critique.md');
    const existing = existsSync(recordFile) ? parseRecord(readFileSync(recordFile, 'utf8')) : undefined;
    const constitutionVersion = /\*\*Version\*\*: (\S+)/.exec(files[3]?.text ?? '')?.[1] ?? 'unknown';
    const record = addRound(existing, specTitle(dir), {
      reviewer: `Grok Build (xAI), grok CLI ${version.stdout.trim().replace(/^grok /, '')}, via tools-review`,
      model,
      date: today(io),
      reviewedCommit: head,
      inputs: `spec.md, plan.md, tasks.md (full text), constitution ${constitutionVersion}`,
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
  const changed = ARTIFACTS.filter((name) => record.hashes[name] !== now[name]);
  if (changed.length > 0) {
    return { lines: changed.map((name) => `${name} changed since the critique; run a new round`), pass: false, skipped: false };
  }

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
