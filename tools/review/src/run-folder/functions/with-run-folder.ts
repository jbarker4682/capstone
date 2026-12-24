import { appendFileSync, closeSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { arch, platform, release } from 'node:os';
import { join, relative } from 'node:path';
import type { Io } from '../../types.ts';
import { isRecord } from '../../functions/is-record.ts';
import type { Host, RunOptions } from '../types.ts';
import { monotonic } from './monotonic.ts';
import { wall } from './wall.ts';
import { errorFields } from './error-fields.ts';

// A run's own record (#134, specs/011-agent-chat-app/reviews/consult-seats-failure-seams.md): run.json says what
// ran, where and how it ended; run.log holds every printed line; each attempt keeps its request, every byte of its
// reply and its events in its own folder. Everything is written as it happens, so a killed run keeps its data.

const PROCESS: Host = {
  pid: process.pid,
  on: (signal, listener) => {
    process.on(signal, listener);
  },
  off: (signal, listener) => {
    process.off(signal, listener);
  },
  kill: (pid, signal) => {
    process.kill(pid, signal);
  },
};

// Ctrl-C, a stopped background task, a closed terminal.
const SIGNALS: readonly NodeJS.Signals[] = ['SIGINT', 'SIGTERM', 'SIGHUP'];

type RunFolder = { readonly io: Io; readonly folder: string };

function running(host: Host, pid: number): boolean {
  try {
    host.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: the process runs, as another user.
    return errorFields(error)['code'] === 'EPERM';
  }
}

// Why the lock is taken, naming its owner: a run still going, or one that died without removing it.
function lockProblem(options: RunOptions, host: Host): string {
  const shownLock = relative(options.root, options.lock);
  let owner: unknown;
  try {
    owner = JSON.parse(readFileSync(options.lock, 'utf8'));
  } catch {
    owner = undefined;
  }
  const pid = isRecord(owner) ? owner['pid'] : undefined;
  const begun = isRecord(owner) ? owner['started'] : undefined;
  if (typeof pid !== 'number') {
    return `a ${options.name} run is already in progress for ${options.shown}, or an older run left ${shownLock}: delete it if no run is in progress`;
  }
  const started = typeof begun === 'string' ? begun : '?';
  if (running(host, pid)) {return `a ${options.name} run is already in progress for ${options.shown} (process ${pid}, started ${started})`;}
  return `${shownLock} was left by process ${pid} (started ${started}), which is no longer running: delete it and run again`;
}

// Runs `body` under the lock with its run folder open. run.json is written at the start and again at the end with
// the outcome: finished (with the exit code), failed (with the stack), or interrupted (with the signal, which is
// then raised again so the process ends as it would have). The lock is removed on every one of them.
export async function withRunFolder(io: Io, options: RunOptions, body: (run: RunFolder) => Promise<number>, host: Host = PROCESS): Promise<number> {
  const started = wall();
  try {
    const descriptor = openSync(options.lock, 'wx');
    writeSync(descriptor, JSON.stringify({ pid: host.pid, started }));
    closeSync(descriptor);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    io.err(errorFields(error)['code'] === 'EEXIST' ? lockProblem(options, host) : `cannot create ${relative(options.root, options.lock)}: ${reason}`);
    return 1;
  }

  const runFile = join(options.folder, 'run.json');
  const logFile = join(options.folder, 'run.log');
  const start = {
    ...options.record,
    pid: host.pid,
    started,
    started_monotonic_ms: monotonic(),
    node: process.version,
    platform: platform(),
    arch: arch(),
    os_release: release(),
    // Names only, never values: which proxy, sandbox and key-file settings were present (failure seams 5, 11).
    env_names: Object.keys(io.env).sort(),
  };
  const writeRun = (fields: Record<string, unknown>) => writeFileSync(runFile, `${JSON.stringify({ ...start, ...fields }, null, 2)}\n`);
  const log = (stream: string, text: string) => appendFileSync(logFile, `${wall()} ${stream} ${text}\n`);

  let finished = false;
  const finish = (fields: Record<string, unknown>): void => {
    if (finished) {return;}
    finished = true;
    try {
      writeRun({ ...fields, finished: wall(), finished_monotonic_ms: monotonic() });
    } finally {
      rmSync(options.lock, { force: true });
    }
  };
  const interrupted = (signal: NodeJS.Signals): void => {
    SIGNALS.forEach((one) => host.off(one, interrupted));
    log('err', `interrupted by ${signal}`);
    finish({ outcome: 'interrupted', signal });
    host.kill(host.pid, signal);
  };
  const done = (fields: Record<string, unknown>): void => {
    SIGNALS.forEach((signal) => host.off(signal, interrupted));
    finish(fields);
  };

  try {
    mkdirSync(options.folder, { recursive: true });
    writeRun({ outcome: 'running' });
  } catch (error) {
    rmSync(options.lock, { force: true });
    throw error;
  }
  SIGNALS.forEach((signal) => host.on(signal, interrupted));
  const runIo: Io = {
    ...io,
    out: (line) => {
      io.out(line);
      log('out', line);
    },
    err: (line) => {
      io.err(line);
      log('err', line);
    },
  };
  try {
    const code = await body({ io: runIo, folder: options.folder });
    done({ outcome: 'finished', exit_code: code });
    return code;
  } catch (error) {
    const stack = error instanceof Error ? (error.stack ?? error.message) : String(error);
    log('err', stack);
    done({ outcome: 'failed', error: { ...errorFields(error), stack } });
    throw error;
  }
}
