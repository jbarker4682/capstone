import type { Logger } from 'platform-shared-logging';
import type { JobConfig, UrlKey } from './config.ts';
import type { JobSecrets } from './login-secrets.ts';

/** What one command run reads, and where it writes its output. */
export interface CommandRun {
  readonly config: JobConfig;
  readonly secrets: JobSecrets;
  readonly traceId: string;
  readonly logger: Logger;
  /** The build output folder: package.json (the version) and migrations/<domain> sit beside main.js. */
  readonly folder: string;
  /** Writes one line of the command's output to stdout; log lines go to stderr through `logger`. */
  readonly print: (line: string) => void;
}

/** A command's work, its arguments already checked. */
export type RunCommand = (run: CommandRun) => Promise<void>;

/**
 * The work, or the fixed reason the arguments are refused. A reason never repeats a value given: an argument may be
 * a secret pasted in the wrong place.
 */
type Prepared = { readonly run: RunCommand } | { readonly refusal: string };

/**
 * One command of the migration job: an option of its command registry (`job-commands.ts`, ADR 0081, ADR 0095),
 * owning the URL it reads, the options it takes and its work.
 */
export interface JobCommand {
  /**
   * The connection URL it reads; the other is never read. It also decides which Lambda function runs the command: the
   * admin URL's commands only the break-glass admin function, the rest only the routine one (ADR 0098).
   */
  readonly uses: UrlKey;
  /** Its options as the usage line shows them; a command without them takes none. */
  readonly usage?: string;
  /** Checks the arguments after the command name. */
  prepare(rest: readonly string[]): Prepared;
}

/** `prepare` for a command that takes no options. */
export function noOptions(run: RunCommand): JobCommand['prepare'] {
  return (rest) => (rest.length === 0 ? { run } : { refusal: 'takes no options' });
}
