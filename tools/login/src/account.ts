// The contract every account option implements (#288, ADR 0086). Generic code depends only on these types; each
// option, in its own folder under accounts/, owns its command, parsing, settings, fix and expiry reading.

/** Where a login's expiry comes from: the login itself, its vendor's docs, or nowhere */
export type ExpirySource = 'reported' | 'documented' | 'none';

export interface LoginStatus {
  readonly ok: boolean;
  /** A non-secret label for who is signed in; never a token or key */
  readonly identity: string;
  /** ISO 8601, when the login says or its vendor documents when it ends */
  readonly expiresAt?: string;
  readonly expirySource: ExpirySource;
  /** One line saying what is wrong, when ok is false */
  readonly problem?: string;
}

export interface RunResult {
  /** The exit code; null when the command could not start or timed out */
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

export interface HttpReply {
  readonly status: number;
  readonly body: string;
}

/** The effects an option may use, injected so tests replace them */
export interface Probe {
  run(
    command: string,
    args: readonly string[],
    // env: the child's environment; the runner sets it to the command's, inline assignments included (#297)
    options: { readonly timeoutMs: number; readonly env?: Readonly<Record<string, string | undefined>> },
  ): Promise<RunResult>;
  get(url: string, options: { readonly headers: Readonly<Record<string, string>>; readonly timeoutMs: number }): Promise<HttpReply>;
  readFile(path: string): Promise<string>;
  readonly env: Readonly<Record<string, string | undefined>>;
}

interface Fix {
  /** What to do, shown to the owner */
  readonly say: string;
  /** The fixing command's leading words; a command that starts with them is never checked, so the fix always runs */
  readonly command?: readonly string[];
}

export interface Account {
  readonly title: string;
  readonly fix: Fix;
  /** How long a passing check counts; 0 means it is checked every time and never cached */
  readonly recheckAfterMinutes: number;
  check(probe: Probe): Promise<LoginStatus>;
}
