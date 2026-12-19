import type { BwsRun } from 'tools-secrets';
import type { Poster, Runner } from './exec.ts';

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
