// The login-check bin's process side: arguments, the real probe (processes, HTTP, files) and exit codes. The
// logic it wires together is tested on its own; this file is outside coverage like every cli.ts.
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { Probe, RunResult } from './account.ts';
import { ACCOUNTS, COMMAND_RULES, type AccountKey } from './accounts.ts';
import { checkLogins } from './check-logins.ts';
import { loginCache } from './login-cache.ts';
import { accountsFor, type Need } from './match-accounts.ts';
import { report } from './report.ts';
import { terminalKey } from './terminal-key.ts';

// tools/login/src/cli.ts -> the repo root
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const CACHE_PATH = join(REPO_ROOT, '.agents', 'state', 'logins.json');

function isAccountKey(name: string): name is AccountKey {
  return Object.hasOwn(ACCOUNTS, name);
}

const run: Probe['run'] = (command, args, options) => {
  const env = options.env ?? process.env;
  return new Promise<RunResult>((resolve) => {
    execFile(command, [...args], { cwd: REPO_ROOT, env, timeout: options.timeoutMs, encoding: 'utf8', maxBuffer: 1 << 20 }, (error, stdout, stderr) => {
      if (error === null) {
        resolve({ code: 0, stdout, stderr });
        return;
      }
      // A number is the command's exit code; a string (ENOENT) means it could not start
      const code = typeof error.code === 'number' ? error.code : null;
      const why = error.killed === true ? `timed out after ${options.timeoutMs} ms` : error.message;
      resolve({ code, stdout, stderr: code === null ? why : stderr });
    });
  });
};

const probe: Probe = {
  run,
  async get(url, options) {
    const reply = await fetch(url, { headers: options.headers, signal: AbortSignal.timeout(options.timeoutMs) });
    return { status: reply.status, body: await reply.text() };
  },
  readFile: (path) => readFile(path, 'utf8'),
  env: process.env,
};

function readSync(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return undefined;
  }
}

/** The accounts to check: those the --command line needs, the names given, or every account */
function selected(command: string | undefined, names: readonly string[]): Need<AccountKey>[] | string {
  if (command !== undefined) {return accountsFor(command, COMMAND_RULES, ACCOUNTS);}
  const unknown = names.filter((name) => !isAccountKey(name));
  if (unknown.length > 0) {return `login-check: unknown account ${unknown.join(', ')}; the accounts are: ${Object.keys(ACCOUNTS).join(', ')}`;}
  const keys = names.length === 0 ? Object.keys(ACCOUNTS).filter(isAccountKey) : names.filter(isAccountKey);
  return keys.map((key) => ({ key, env: {} }));
}

/** Exit 0: every login valid (or none needed); 1: a login is invalid; 2: a usage or internal error */
export async function main(args: readonly string[]): Promise<number> {
  try {
    const { values, positionals } = parseArgs({ args: [...args], options: { command: { type: 'string' } }, allowPositionals: true });
    const keys = selected(values.command, positionals);
    if (typeof keys === 'string') {
      console.error(keys);
      return 2;
    }
    if (keys.length === 0) {return 0;}
    const results = await checkLogins(keys, {
      accounts: ACCOUNTS,
      probe,
      cache: loginCache(CACHE_PATH),
      now: () => new Date(),
      terminalKey: terminalKey({ readFile: readSync, pid: process.pid, env: process.env }),
    });
    const outcome = report(results, { refusing: values.command !== undefined, now: new Date() });
    console.log(outcome.text);
    return outcome.ok ? 0 : 1;
  } catch (error) {
    console.error(`login-check: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
}
