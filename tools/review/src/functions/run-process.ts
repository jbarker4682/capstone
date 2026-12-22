import { execFile } from 'node:child_process';
import type { SpawnError, Runner } from '../types.ts';

const MAX_BUFFER = 64 * 1024 * 1024;

// execFile's error carries the exit code as a number, or a spawn failure's code as a string.
type ExecError = { readonly code?: string | number | null | undefined; readonly errno?: number | undefined; readonly syscall?: string | undefined; readonly path?: string | undefined; readonly message: string };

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
