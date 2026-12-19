import { execFile } from 'node:child_process';
import { request as httpRequest, type IncomingHttpHeaders } from 'node:http';
import { request as httpsRequest } from 'node:https';

// Why a process could not be started (ENOENT when the command is not on PATH), as Node reports it (#134, failure
// seam 19): the exit code alone reads as "exited 1".
export type SpawnError = { code: string; errno?: number; syscall?: string; path?: string; message: string };

// `signal` is set when a signal ended the process.
export type RunResult = { code: number; stdout: string; stderr: string; signal?: string; spawnError?: SpawnError };

// `env` is required so no caller can pass the parent's environment on by default: the consult's Claude seat sees
// only the variables claudeEnv passes. `input` goes to the process on stdin: a consult bundle is larger than Linux allows for one argument
// (128 KB). `onOutput` gets each piece of output as it arrives, so a caller can keep it on disk while the process
// runs (#134).
export type Runner = (
  command: 'git' | 'gh' | 'claude',
  args: readonly string[],
  options: { cwd: string; env: NodeJS.ProcessEnv; input?: string; onOutput?: (stream: 'stdout' | 'stderr', chunk: string) => void },
) => Promise<RunResult>;

const MAX_BUFFER = 64 * 1024 * 1024;

// execFile's error carries the exit code as a number, or a spawn failure's code as a string.
type ExecError = { code?: string | number | null | undefined; errno?: number | undefined; syscall?: string | undefined; path?: string | undefined; message: string };

function spawnError(error: ExecError): SpawnError | undefined {
  if (typeof error.code !== 'string') {return undefined;}
  return {
    code: error.code,
    ...(error.errno === undefined ? {} : { errno: error.errno }),
    ...(error.syscall === undefined ? {} : { syscall: error.syscall }),
    ...(error.path === undefined ? {} : { path: error.path }),
    message: error.message,
  };
}

export const runProcess: Runner = (command, args, { cwd, env, input, onOutput }) =>
  new Promise((resolve) => {
    const child = execFile(command, args, { cwd, env, maxBuffer: MAX_BUFFER }, (error, stdout, stderr) => {
      const code = error === null ? 0 : typeof error.code === 'number' ? error.code : 1;
      const signal = error?.signal ?? undefined;
      const failed = error === null ? undefined : spawnError(error);
      resolve({ code, stdout, stderr, ...(signal === undefined ? {} : { signal }), ...(failed === undefined ? {} : { spawnError: failed }) });
    });
    if (onOutput !== undefined) {
      child.stdout?.on('data', (chunk: string | Buffer) => onOutput('stdout', String(chunk)));
      child.stderr?.on('data', (chunk: string | Buffer) => onOutput('stderr', String(chunk)));
    }
    if (input !== undefined) {
      // A process that exits before reading all of its input closes the pipe (EPIPE); its exit code and stderr
      // already report why, so the write error adds nothing.
      child.stdin?.on('error', () => undefined);
      child.stdin?.end(input);
    }
  });

// What a caller sees of a reply while it arrives: the status and every header once, then each chunk as received.
// The caller keeps them on disk as they come, so a dropped or killed stream keeps what arrived (#134).
export type Sink = { response: (status: number, headers: IncomingHttpHeaders) => void; data: (chunk: Buffer) => void };

// An HTTP POST whose reply goes to `sink`; it resolves when the reply ends, and rejects with Node's own error
// (its code, errno and syscall kept) on a failure, or when no data arrives for `idleMs`.
export type Poster = (url: string, request: { headers: Record<string, string>; body: string; idleMs: number; sink: Sink }) => Promise<void>;

// node:https, not fetch: fetch gives up after 300 seconds without response headers, and a reviewer that does
// not stream sends none until its whole answer is written (#116). The idle limit catches a connection that a
// network hop dropped without telling either end: the server finishes and bills, and nothing more arrives.
// TCP keep-alive probes keep a quiet connection from looking dead to WSL2's NAT and home routers.
function call(url: string, headers: Record<string, string>, body: string, idleMs: number, sink: Sink): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let idle: NodeJS.Timeout | undefined;
    // Every failure clears the idle timer, so a dropped connection never keeps the process waiting.
    const fail = (error: Error) => {
      clearTimeout(idle);
      reject(error);
    };
    const stop = (error: Error) => {
      clearTimeout(idle);
      outgoing.destroy(error);
    };
    const quiet = () => {
      clearTimeout(idle);
      idle = setTimeout(() => stop(new Error(`no data for ${idleMs / 1000} s`)), idleMs);
    };
    const send = new URL(url).protocol === 'http:' ? httpRequest : httpsRequest;
    const outgoing = send(url, { method: 'POST', headers: { ...headers, 'Content-Length': String(Buffer.byteLength(body)) } }, (response) => {
      quiet();
      sink.response(response.statusCode ?? 0, response.headers);
      response.on('data', (chunk: Buffer) => {
        quiet();
        sink.data(chunk);
      });
      response.on('error', fail);
      response.on('end', () => {
        clearTimeout(idle);
        resolve();
      });
    });
    outgoing.on('socket', (socket) => socket.setKeepAlive(true, KEEP_ALIVE_MS));
    quiet();
    outgoing.on('error', fail);
    outgoing.end(body);
  });
}

export const KEEP_ALIVE_MS = 30_000;

export const postRequest: Poster = (url, { headers, body, idleMs, sink }) => call(url, headers, body, idleMs, sink);
