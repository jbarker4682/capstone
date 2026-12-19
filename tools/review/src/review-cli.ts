import { parseArgs } from 'node:util';
import { consultRun, MAX_ROUNDS } from './consult/run.ts';
import { CONSULT_SEATS } from './consult/seats.ts';
import { critiqueRun, critiqueSkip, critiqueVerify } from './critique/run.ts';
import { runBws, type BwsRun } from 'tools-secrets';
import { postRequest, runProcess, type Poster, type Runner } from './exec.ts';
import { prCheck, prFindings, prSkip } from './pr-review.ts';

export type Io = {
  cwd: string;
  // The parent environment, for git and gh, and for the Bitwarden tooling project's settings.
  env: NodeJS.ProcessEnv;
  run: Runner;
  // bws, which reads the reviewers' keys from the tooling project (tools-secrets, ADR 0089).
  bws: BwsRun;
  // The critique's requests to the reviewers' APIs.
  post: Poster;
  now: () => Date;
  // The wait before a retry, and its random jitter: injected so tests can record the waits without waiting (#134).
  sleep: (ms: number) => Promise<void>;
  random: () => number;
  out: (line: string) => void;
  err: (line: string) => void;
};

type Handler = (args: string[], io: Io) => Promise<number>;

class UsageError extends Error {}

function one(positionals: string[], name: string): string {
  const [value] = positionals;
  if (positionals.length !== 1 || value === undefined) {throw new UsageError(`expected one ${name}`);}
  return value;
}

function oneFolder(positionals: string[]): string {
  return one(positionals, '<spec-dir>');
}

function required(value: string | undefined, flag: string): string {
  if (value === undefined || value.trim() === '') {throw new UsageError(`${flag} is required`);}
  return value;
}

// critique-run's --effort goes to all three seats, so it must be a level each one documents; one a seat
// does not take would fail after the bundle was sent (#134, failure seam 32).
function effortLevel(value: string): string {
  const refused = CONSULT_SEATS.filter((seat) => !seat.efforts.includes(value));
  if (refused.length > 0) {throw new UsageError(`--effort ${value}: ${refused.map((seat) => `${seat.name} takes ${seat.efforts.join(', ')}`).join('; ')}`);}
  return value;
}

// consult-run's --seats: seat names, separated by commas, each at most once.
function seatNames(value: string): string[] {
  const known = CONSULT_SEATS.map((seat) => seat.name.toLowerCase());
  const names = value.split(',').map((name) => name.trim().toLowerCase());
  const valid = names.every((name) => known.includes(name)) && new Set(names).size === names.length;
  if (!valid) {throw new UsageError(`--seats takes seat names from ${known.join(', ')}, separated by commas, each at most once`);}
  return names;
}

// A Map, not an object literal, so names like `toString` never match a command.
const COMMANDS = new Map<string, Handler>([
  [
    'critique-run <spec-dir> [--grok-model <id>] [--gemini-model <id>] [--claude-model <id>] [--effort <level>]',
    (args, io) => {
      const { positionals, values } = parseArgs({
        args,
        allowPositionals: true,
        options: { 'grok-model': { type: 'string' }, 'gemini-model': { type: 'string' }, 'claude-model': { type: 'string' }, effort: { type: 'string' } },
      });
      if (values['grok-model'] !== undefined) {required(values['grok-model'], '--grok-model <id>');}
      if (values['gemini-model'] !== undefined) {required(values['gemini-model'], '--gemini-model <id>');}
      if (values['claude-model'] !== undefined) {required(values['claude-model'], '--claude-model <id>');}
      const effort = values.effort === undefined ? undefined : effortLevel(values.effort);
      return critiqueRun(oneFolder(positionals), io, {
        models: { Grok: values['grok-model'], Gemini: values['gemini-model'], Claude: values['claude-model'] },
        effort,
      });
    },
  ],
  [
    'critique-verify <spec-dir> [--update-status]',
    (args, io) => {
      const { positionals, values } = parseArgs({ args, allowPositionals: true, options: { 'update-status': { type: 'boolean' } } });
      return critiqueVerify(oneFolder(positionals), values['update-status'] ?? false, io);
    },
  ],
  [
    'critique-skip <spec-dir> --reason <text>',
    (args, io) => {
      const { positionals, values } = parseArgs({ args, allowPositionals: true, options: { reason: { type: 'string' } } });
      return critiqueSkip(oneFolder(positionals), required(values.reason, '--reason <text>'), io);
    },
  ],
  [
    'consult-run <consult-dir> [--max-rounds <2|3>] [--seats <grok,gemini,claude>]',
    (args, io) => {
      const { positionals, values } = parseArgs({ args, allowPositionals: true, options: { 'max-rounds': { type: 'string' }, seats: { type: 'string' } } });
      if (values.seats !== undefined && values['max-rounds'] !== undefined) {throw new UsageError('--seats runs round 1 only; it takes no --max-rounds');}
      const maxRounds = values['max-rounds'] === undefined ? 2 : Number(values['max-rounds']);
      if (!MAX_ROUNDS.includes(maxRounds)) {throw new UsageError(`--max-rounds must be one of ${MAX_ROUNDS.join(', ')}`);}
      const seats = values.seats === undefined ? undefined : seatNames(values.seats);
      return consultRun(one(positionals, '<consult-dir>'), io, { maxRounds, seats });
    },
  ],
  ['pr-check <pr>', (args, io) => prCheck(one(parseArgs({ args, allowPositionals: true, options: {} }).positionals, '<pr>'), io)],
  [
    'pr-findings <pr> --from <file>',
    (args, io) => {
      const { positionals, values } = parseArgs({ args, allowPositionals: true, options: { from: { type: 'string' } } });
      return prFindings(one(positionals, '<pr>'), required(values.from, '--from <file>'), io);
    },
  ],
  [
    'pr-skip <pr> --reason <text>',
    (args, io) => {
      const { positionals, values } = parseArgs({ args, allowPositionals: true, options: { reason: { type: 'string' } } });
      return prSkip(one(positionals, '<pr>'), required(values.reason, '--reason <text>'), io);
    },
  ],
]);

function usage(): string {
  return `usage: review <command> [args]\ncommands:\n${[...COMMANDS.keys()].map((key) => `  ${key}`).join('\n')}`;
}

export async function run(argv: string[], io: Io): Promise<number> {
  const [name, ...args] = argv;
  const handler = [...COMMANDS].find(([key]) => key.split(' ')[0] === name)?.[1];
  if (handler === undefined) {
    io.err(usage());
    return 2;
  }
  try {
    return await handler(args, io);
  } catch (error) {
    // parseArgs reports unknown flags and missing values as TypeErrors with an ERR_PARSE_ARGS_* code.
    const parseError = error instanceof TypeError && 'code' in error && String(error.code).startsWith('ERR_PARSE_ARGS');
    if (error instanceof UsageError || parseError) {
      io.err(`${name}: ${error.message}`);
      io.err(usage());
      return 2;
    }
    io.err(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

export async function main(): Promise<void> {
  process.exitCode = await run(process.argv.slice(2), {
    cwd: process.cwd(),
    env: process.env,
    run: runProcess,
    bws: runBws,
    post: postRequest,
    now: () => new Date(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    random: () => Math.random(),
    out: (line) => console.log(line),
    err: (line) => console.error(line),
  });
}
