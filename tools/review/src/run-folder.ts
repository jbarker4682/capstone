import { createHash } from 'node:crypto';
import { appendFileSync, closeSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { arch, platform, release } from 'node:os';
import { join, relative } from 'node:path';
import { performance } from 'node:perf_hooks';
import type { Io } from './review-cli.ts';
import { lineCount, type PromptFile } from './critique/prompt.ts';

// A run's own record (#134, specs/011-agent-chat-app/reviews/consult-seats-failure-seams.md): run.json says what
// ran, where and how it ended; run.log holds every printed line; each attempt keeps its request, every byte of its
// reply and its events in its own folder. Everything is written as it happens, so a killed run keeps its data.

// What a run needs from its process: its id, its signals, and a way to ask whether another process is running.
// Tests pass their own, so a test signal never reaches the test runner.
export type Host = {
  pid: number;
  on: (signal: NodeJS.Signals, listener: (signal: NodeJS.Signals) => void) => void;
  off: (signal: NodeJS.Signals, listener: (signal: NodeJS.Signals) => void) => void;
  kill: (pid: number, signal: NodeJS.Signals | 0) => void;
};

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

export type RunOptions = {
  root: string;
  // Where run.json, run.log and raw/ go.
  folder: string;
  // The lock file that keeps two runs apart.
  lock: string;
  // How messages name the run ("a consult run") and the folder it runs on.
  name: string;
  shown: string;
  // The command's own fields for run.json: command, mode, arguments, seats, commit, bundle.
  record: Record<string, unknown>;
};

export type RunFolder = { io: Io; folder: string };

export function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

// Milliseconds on a clock that never jumps and stops while the machine sleeps: a gap between it and the wall
// clock shows a sleep (failure seam 6).
function monotonic(): number {
  return Math.round(performance.now() * 10) / 10;
}

// The record's times are measurements, so they come from the real clock; `io.now` is the clock the run's logic
// (round times) reads, and recording never reads it.
function wall(): string {
  return new Date().toISOString();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Everything Node puts on an error that says where it failed: ECONNRESET, ENOTFOUND, the syscall, the address.
// What errorFields keeps of a thrown error: Node's network errors carry code, errno, syscall, address and port.
export type ErrorFields = { message: string; name?: string; code?: string; errno?: number; syscall?: string; address?: string; port?: number };

export function errorFields(error: unknown): ErrorFields {
  if (!(error instanceof Error)) {return { message: String(error) };}
  const text = (key: string): string | undefined => {
    const value: unknown = Reflect.get(error, key);
    return typeof value === 'string' ? value : undefined;
  };
  const count = (key: string): number | undefined => {
    const value: unknown = Reflect.get(error, key);
    return typeof value === 'number' ? value : undefined;
  };
  const code = text('code');
  const errno = count('errno');
  const syscall = text('syscall');
  const address = text('address');
  const port = count('port');
  return {
    name: error.name,
    message: error.message,
    ...(code === undefined ? {} : { code }),
    ...(errno === undefined ? {} : { errno }),
    ...(syscall === undefined ? {} : { syscall }),
    ...(address === undefined ? {} : { address }),
    ...(port === undefined ? {} : { port }),
  };
}

// Each bundle file's size and line endings, and the totals: whether a refusal was a context limit, and whether a
// quote failed on a CRLF line (failure seams 33-34).
export function bundleSizes(files: readonly PromptFile[]): { files: Record<string, unknown>[]; total: Record<string, number> } {
  const sizes = files.map((file) => ({ name: file.name, characters: file.text.length, bytes: Buffer.byteLength(file.text), lines: lineCount(file.text), crlf: file.text.includes('\r\n') }));
  const sum = (pick: (size: (typeof sizes)[number]) => number) => sizes.reduce((total, size) => total + pick(size), 0);
  return { files: sizes, total: { files: sizes.length, characters: sum((size) => size.characters), bytes: sum((size) => size.bytes), lines: sum((size) => size.lines) } };
}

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

// One attempt's folder: whole files (request.json, meta.json), files appended as data arrives (reply.sse,
// stdout.jsonl, stderr.txt), and events.jsonl, one line per event with the wall and monotonic time. Every write
// is synchronous, so each chunk is on disk before the next one is read.
export type AttemptFolder = {
  folder: string;
  write: (name: string, content: string) => void;
  append: (name: string, chunk: string | Buffer) => void;
  event: (type: string, fields?: Record<string, unknown>) => void;
};

export function openAttempt(seatFolder: string, number: number): AttemptFolder {
  const folder = join(seatFolder, `attempt-${number}`);
  mkdirSync(folder, { recursive: true });
  return {
    folder,
    write: (name, content) => writeFileSync(join(folder, name), content),
    append: (name, chunk) => appendFileSync(join(folder, name), chunk),
    event: (type, fields = {}) => appendFileSync(join(folder, 'events.jsonl'), `${JSON.stringify({ type, wall: wall(), monotonic_ms: monotonic(), ...fields })}\n`),
  };
}
