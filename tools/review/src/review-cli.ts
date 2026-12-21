import { parseArgs } from 'node:util';
import { consultRun } from './consult/functions/consult-run.ts';
import { MAX_ROUNDS, CONSULT_SEATS } from './consult/constants.ts';
import { critiqueRun } from './critique/functions/critique-run.ts';
import { critiqueSkip } from './critique/functions/critique-skip.ts';
import { critiqueVerify } from './critique/functions/critique-verify.ts';
import { runBws } from 'tools-secrets';
import { runProcess } from './functions/run-process.ts';
import { postRequest } from './functions/post-request.ts';
import { prCheck } from './pr-review/functions/pr-check.ts';
import { prSkip } from './pr-review/functions/pr-skip.ts';
import { prFindings } from './pr-review/functions/pr-findings.ts';
import type { Io } from './types.ts';
import { UsageError } from './errors/usage-error.ts';

type Handler = (args: string[], io: Io) => Promise<number>;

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

const STRING_OPTION: { readonly type: 'string' } = { type: 'string' };

// critique-run's --<seat>-model flags: one per consult seat, named after it (--grok-model), so a seat added to the
// registry gets its flag without a change here (AGENTS.md section 0.0).
const MODEL_FLAGS = CONSULT_SEATS.map((seat) => ({ seat: seat.name, flag: `${seat.name.toLowerCase()}-model` }));

// A Map, not an object literal, so names like `toString` never match a command.
const COMMANDS = new Map<string, Handler>([
  [
    `critique-run <spec-dir> ${MODEL_FLAGS.map(({ flag }) => `[--${flag} <id>]`).join(' ')} [--effort <level>]`,
    (args, io) => {
      const options: Readonly<Record<string, { readonly type: 'string' }>> = {
        ...Object.fromEntries(MODEL_FLAGS.map(({ flag }) => [flag, STRING_OPTION])),
        effort: STRING_OPTION,
      };
      const { positionals, values } = parseArgs({ args, allowPositionals: true, options });
      // A flag left out keeps the seat's default model; one given empty is refused.
      const models = Object.fromEntries(
        MODEL_FLAGS.map(({ seat, flag }): [string, string | undefined] => {
          const model = values[flag];
          return [seat, model === undefined ? undefined : required(model, `--${flag} <id>`)];
        }),
      );
      const effort = values.effort === undefined ? undefined : effortLevel(values.effort);
      return critiqueRun(oneFolder(positionals), io, { models, effort });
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
