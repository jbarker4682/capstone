import type { BwsRun } from 'tools-secrets';
import type { IncomingHttpHeaders } from 'node:http';

// The command's side effects, injected so the tests run every command without a real process, network or clock.
// Left mutable: tests swap one field (the environment, the clock) for a single case.
export type Io = {
  /**
   * The directory the command runs in.
   * @example '/home/dev/capstone'
   */
  cwd: string;
  /**
   * The parent environment, for git and gh, and for the Bitwarden tooling project's settings.
   * @example { CAPSTONE_TOOLING_BWS_PROJECT_ID: 'b1c2' }
   */
  env: NodeJS.ProcessEnv;
  /**
   * Runs a process and returns its exit code and output.
   * @example run('git', ['rev-parse', 'HEAD'], { cwd })
   */
  run: Runner;
  /**
   * bws, which reads the reviewers' keys from the tooling project (tools-secrets, ADR 0089).
   * @example bws(['secret', 'list', projectId], settings)
   */
  bws: BwsRun;
  /**
   * The critique's requests to the reviewers' APIs.
   * @example post(adapter.url, { headers, body, idleMs: IDLE_MS, sink })
   */
  post: Poster;
  /**
   * The current time.
   * @example now: () => new Date()
   */
  now: () => Date;
  /**
   * The wait before a retry: injected so tests can record the waits without waiting (#134).
   * @example sleep(2000)
   */
  sleep: (ms: number) => Promise<void>;
  /**
   * The random jitter added to each retry wait (#134).
   * @example random: Math.random
   */
  random: () => number;
  /**
   * Writes one line to standard output.
   * @example out('Grok attempt 1: 42 s, tokens 900 in / 300 out / 200 reasoning')
   */
  out: (line: string) => void;
  /**
   * Writes one line to standard error.
   * @example err('Gemini: API key not readable')
   */
  err: (line: string) => void;
};

// Why a process could not be started (ENOENT when the command is not on PATH), as Node reports it (#134, failure
// seam 19): the exit code alone reads as "exited 1".
export type SpawnError = { readonly code: string; readonly errno?: number; readonly syscall?: string; readonly path?: string; readonly message: string };

// `signal` is set when a signal ended the process.
export type RunResult = { readonly code: number; readonly stdout: string; readonly stderr: string; readonly signal?: string; readonly spawnError?: SpawnError };

// `env` is required so no caller can pass the parent's environment on by default: the consult's Claude seat sees
// only the variables claudeEnv passes. `input` goes to the process on stdin: a consult bundle is larger than Linux allows for one argument
// (128 KB). `onOutput` gets each piece of output as it arrives, so a caller can keep it on disk while the process
// runs (#134).
export type Runner = (
  command: 'git' | 'gh' | 'claude',
  args: readonly string[],
  options: { cwd: string; env: NodeJS.ProcessEnv; input?: string; onOutput?: (stream: 'stdout' | 'stderr', chunk: string) => void },
) => Promise<RunResult>;

// What a caller sees of a reply while it arrives: the status and every header once, then each chunk as received.
// The caller keeps them on disk as they come, so a dropped or killed stream keeps what arrived (#134).
export type Sink = { readonly response: (status: number, headers: IncomingHttpHeaders) => void; readonly data: (chunk: Buffer) => void };

// An HTTP POST whose reply goes to `sink`; it resolves when the reply ends, and rejects with Node's own error
// (its code, errno and syscall kept) on a failure, or when no data arrives for `idleMs`.
export type Poster = (url: string, request: { headers: Record<string, string>; body: string; idleMs: number; sink: Sink }) => Promise<void>;

// The prompt pieces the critique and the consult share: the files they send and the prompt itself.
export type PromptFile = {
  /**
   * The file's path as the prompt names it, which a finding cites.
   * @example 'plan.md'
   */
  readonly name: string;
  /**
   * The file's full text.
   * @example '# Plan\n\nStep one.\n'
   */
  readonly text: string;
};

export type Prompt = {
  /**
   * The instructions, sent as the system prompt.
   * @example 'You are reviewing a feature plan before any code is written.'
   */
  readonly system: string;
  /**
   * The numbered files and any earlier rounds, sent as the user message.
   * @example '=== plan.md (3 lines) ===\n1→# Plan'
   */
  readonly user: string;
};

// The bundle's files by path, each as its lines (the original text, without the `n→` prefixes the prompt adds).
export type Manifest = ReadonlyMap<string, readonly string[]>;

export type Parsed<T> = { ok: true; result: T } | { ok: false; problem: string };
