import { execFile, type ExecFileException } from 'node:child_process';

/** How one `bws` call ended; `code` is null when it could not start or was stopped. */
export interface BwsResult {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

/** Runs `bws` with these arguments and exactly this environment, injected so tests never start the real one. */
export type BwsRun = (args: readonly string[], env: Readonly<Record<string, string>>) => Promise<BwsResult>;

/**
 * The `bws` release every call in this repo is written for (bitwarden/sdk-sm tag `bws-v2.1.0`; its config reads
 * `state_opt_out` only as a string). The login check fails when the installed one differs. A bump changes this and
 * the root README's install line in one commit.
 */
export const BWS_VERSION = '2.1.0';

// A project's secrets as JSON stay far below this
const MAX_BUFFER = 16 * 1024 * 1024;
const TIMEOUT_MS = 60_000;

/**
 * One finished call's result. A call with no exit code gets a fixed reason built from `killed`, `signal` or the start
 * error's code only: `error.message` and `error.cmd` name every argument, and `bws secret create` carries the new
 * value as one (PR #301 review).
 */
export function bwsResult(error: ExecFileException | null, stdout: string, stderr: string): BwsResult {
  if (error === null) return { code: 0, stdout, stderr };
  if (typeof error.code === 'number') return { code: error.code, stdout, stderr };
  if (error.killed === true) return { code: null, stdout, stderr: `bws was stopped after ${TIMEOUT_MS} ms` };
  if (error.signal !== undefined) return { code: null, stdout, stderr: `bws was stopped by ${error.signal}` };
  return { code: null, stdout, stderr: `bws could not start (${error.code ?? 'no error code'})` };
}

/** The real `bws`, found on PATH, without a shell; its output is returned, never printed. */
export const runBws: BwsRun = (args, env) =>
  new Promise((resolve) => {
    execFile('bws', [...args], { env, maxBuffer: MAX_BUFFER, timeout: TIMEOUT_MS }, (error, stdout, stderr) => {
      resolve(bwsResult(error, stdout, stderr));
    });
  });
