import { execFile } from 'node:child_process';

export type RunResult = { code: number; stdout: string; stderr: string };

// `env` is required so no caller can pass the parent's environment on by default: grok must
// see only the variables the critique names (spec 008 research R1).
export type Runner = (
  command: 'git' | 'gh' | 'grok' | 'bwrap',
  args: readonly string[],
  options: { cwd: string; env: NodeJS.ProcessEnv },
) => Promise<RunResult>;

const MAX_BUFFER = 64 * 1024 * 1024;

export const runProcess: Runner = (command, args, { cwd, env }) =>
  new Promise((resolve) => {
    execFile(command, args, { cwd, env, maxBuffer: MAX_BUFFER }, (error, stdout, stderr) => {
      const code = error === null ? 0 : typeof error.code === 'number' ? error.code : 1;
      resolve({ code, stdout, stderr });
    });
  });
