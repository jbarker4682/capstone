import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// tools/infra/tests/functional/ is two levels below the project folder
const BIN_DIR = fileURLToPath(new URL('../../bin/', import.meta.url));
// sh and the core utilities only: a cdk, aws or pnpm installed on the developer's machine or the runner stays off it
const SYSTEM_PATH = '/usr/bin:/bin';

/** A stub command in a throwaway folder, and what it was called with. */
export interface StubCommand {
  /** The folder that holds the stub, to put first on PATH. */
  readonly dir: string;
  /** The arguments of each call, in order. */
  readonly calls: () => string[][];
  readonly remove: () => void;
}

interface BinRun {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

/**
 * A shell script named `name` that records its arguments and exits with `exitCode` (the stub pattern of
 * src/tests/pre-commit.unit.ts), so a test sees what a bin would run without running the real command. One line per
 * call, its arguments joined by tabs: IFS sets what "$*" joins with.
 */
export function stubCommand(name: string, exitCode = 0): StubCommand {
  const dir = mkdtempSync(join(tmpdir(), `stub-${name}-`));
  const log = join(dir, 'calls.log');
  writeFileSync(log, '');
  writeFileSync(join(dir, name), `#!/bin/sh\nIFS='\t'\nprintf '%s\\n' "$*" >> '${log}'\nexit ${exitCode}\n`);
  chmodSync(join(dir, name), 0o755);
  return {
    dir,
    calls: () =>
      readFileSync(log, 'utf8')
        .split('\n')
        .slice(0, -1)
        .map((line) => (line === '' ? [] : line.split('\t'))),
    remove: () => rmSync(dir, { recursive: true, force: true }),
  };
}

/**
 * Runs `node bin/<name>.js` with the stub first on PATH and no variable but the given ones, so nothing of the caller's
 * environment (an AWS profile, credentials, the real coordinates) reaches the bin.
 */
export function runBin(name: string, stub: StubCommand, env: Readonly<Record<string, string>>): BinRun {
  const result = spawnSync(process.execPath, [join(BIN_DIR, `${name}.js`)], {
    encoding: 'utf8',
    env: { ...env, PATH: `${stub.dir}:${SYSTEM_PATH}` },
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}
