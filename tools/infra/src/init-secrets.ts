import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';

/** What happened to one parameter: put now, or already there and left as it was. */
export type PutOutcome = 'created' | 'kept';

export interface InitSecretsDeps {
  /** Runs the built job's `secrets-init --tenant <tenant>` with SECRETS_DIR set to the given folder. */
  readonly runSecretsInit: (secretsDir: string, tenant: string) => Promise<void>;
  /**
   * Puts one SecureString with `Overwrite: false`; resolves `kept` on ParameterAlreadyExists and rejects on any
   * other error.
   */
  readonly putParameter: (name: string, value: string) => Promise<PutOutcome>;
}

export interface InitSecretsOptions {
  readonly tenant: string;
  /** The SSM folder, e.g. `/capstone/demo/secrets`. */
  readonly prefix: string;
}

// Every file below the folder, as a path relative to it with forward slashes (admin, demo/migrator, ...)
function filesUnder(dir: string, base = dir): string[] {
  return readdirSync(dir)
    .sort()
    .flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? filesUnder(path, base) : [relative(base, path).split(sep).join('/')];
    });
}

export interface InitSecretsResult {
  readonly ok: boolean;
  /** `<created|kept> <name>` per parameter put, then `failed <name>: <error name>` when one failed. */
  readonly lines: readonly string[];
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown error';
}

/**
 * Puts the demo passwords in SSM once (contract AWS 1.3, Phase 4 plan P8): the job's own `secrets-init` writes them
 * into a new temporary folder (mode 0700), each file becomes one parameter, and the folder is removed afterwards,
 * also after a failure. A failed put stops the run and is reported by the error's name only: AWS's message is
 * dropped, since nothing documents that it never repeats the value sent.
 */
export async function initSecrets(deps: InitSecretsDeps, { tenant, prefix }: InitSecretsOptions): Promise<InitSecretsResult> {
  // mkdtemp creates the folder with mode 0700
  const dir = mkdtempSync(join(tmpdir(), 'capstone-secrets-'));
  try {
    await deps.runSecretsInit(dir, tenant);
    const files = filesUnder(dir);
    if (files.length === 0) throw new Error(`secrets-init --tenant ${tenant} wrote no file`);
    const lines: string[] = [];
    for (const file of files) {
      const name = `${prefix}/${file}`;
      const value = readFileSync(join(dir, file), 'utf8').trimEnd();
      const outcome: PutOutcome | { failed: string } = await deps.putParameter(name, value).catch((error: unknown) => ({ failed: errorName(error) }));
      if (typeof outcome !== 'string') return { ok: false, lines: [...lines, `failed ${name}: ${outcome.failed}`] };
      lines.push(`${outcome} ${name}`);
    }
    return { ok: true, lines };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
