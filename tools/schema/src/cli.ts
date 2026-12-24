import { parseArgs } from 'node:util';
import { addSql, runCandidateTest, type ApplyRunner } from './add-sql.ts';
import { runDrizzleKit } from './drizzle-kit.ts';
import { sync, type Io } from './sync.ts';

const USAGE = [
  'usage: schema <command>, run from a domain library root',
  '  sync                                 bring migrations/, migrations/tables.json, and erd.md up to date with src/schema/',
  '  add-sql --name <words> --file <path> write the checked SQL in <path> (seed rows, backfills) as the next migration',
].join('\n');

export async function run(argv: readonly string[], io: Io & { readonly apply: ApplyRunner }): Promise<number> {
  const [command, ...args] = argv;
  try {
    if (command === 'sync') {
      parseArgs({ args, options: {} });
      return await sync(io);
    }
    if (command === 'add-sql') {
      const { values } = parseArgs({ args, options: { name: { type: 'string' }, file: { type: 'string' } } });
      if (values.name === undefined || values.file === undefined) {
        io.err('schema add-sql: --name <words> and --file <path> are required');
        io.err(USAGE);
        return 2;
      }
      return await addSql(values.name, values.file, io);
    }
  } catch (error) {
    // parseArgs reports unknown flags and missing values as TypeErrors with an ERR_PARSE_ARGS_* code.
    const parseError = error instanceof TypeError && 'code' in error && String(error.code).startsWith('ERR_PARSE_ARGS');
    io.err(error instanceof Error ? error.message : String(error));
    if (parseError) {io.err(USAGE);}
    return parseError ? 2 : 1;
  }
  io.err(USAGE);
  return 2;
}

export async function main(): Promise<void> {
  process.exitCode = await run(process.argv.slice(2), {
    cwd: process.cwd(),
    kit: runDrizzleKit,
    apply: runCandidateTest,
    out: (line) => console.log(line),
    err: (line) => console.error(line),
  });
}
