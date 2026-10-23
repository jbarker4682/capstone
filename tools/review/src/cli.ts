import { parseArgs } from 'node:util';
import { critiqueRun, critiqueSkip, critiqueVerify } from './critique.ts';
import { runProcess, type Runner } from './exec.ts';
import { prCheck, prFindings, prSkip } from './pr.ts';

export type Io = {
  cwd: string;
  // The parent environment, for git and gh only; grok gets its own (critique.ts).
  env: NodeJS.ProcessEnv;
  run: Runner;
  now: () => Date;
  out: (line: string) => void;
  err: (line: string) => void;
};

type Handler = (args: string[], io: Io) => Promise<number>;

class UsageError extends Error {}

function one(positionals: string[], name: string): string {
  const [value] = positionals;
  if (positionals.length !== 1 || value === undefined) throw new UsageError(`expected one ${name}`);
  return value;
}

function oneFolder(positionals: string[]): string {
  return one(positionals, '<spec-dir>');
}

function required(value: string | undefined, flag: string): string {
  if (value === undefined || value.trim() === '') throw new UsageError(`${flag} is required`);
  return value;
}

// A Map, not an object literal, so names like `toString` never match a command.
const COMMANDS = new Map<string, Handler>([
  [
    'critique-run <spec-dir>',
    (args, io) => critiqueRun(oneFolder(parseArgs({ args, allowPositionals: true, options: {} }).positionals), io),
  ],
  [
    'critique-verify <spec-dir> [--update-status]',
    async (args, io) => {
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
    now: () => new Date(),
    out: (line) => console.log(line),
    err: (line) => console.error(line),
  });
}
