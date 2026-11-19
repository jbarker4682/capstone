import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import {
  GetParametersByPathCommand,
  SSMClient,
  type GetParametersByPathCommandInput,
  type GetParametersByPathCommandOutput,
} from '@aws-sdk/client-ssm';
import { isTenantName } from './role-names.ts';
import { SsmSecretsError } from './errors.ts';

/** One `GetParametersByPath` page. */
export type SendPage = (input: GetParametersByPathCommandInput) => Promise<GetParametersByPathCommandOutput>;

export interface MaterializeSsmSecretsOptions {
  /** The SSM path holding the passwords, e.g. `/capstone/demo/secrets`; `SSM_PARAMETER_PREFIX` by default. */
  readonly prefix?: string;
  /** Where the password files go; `/tmp/secrets` by default (Lambda's only writable folder). */
  readonly secretsDir?: string;
  /** Reads `SSM_PARAMETER_PREFIX`; `process.env` by default. */
  readonly env?: Readonly<Record<string, string | undefined>>;
  /** Fetches one page; an SSM client on the dual-stack endpoint by default. Tests pass a fake. */
  readonly send?: SendPage;
}

const DEFAULT_SECRETS_DIR = '/tmp/secrets';
const ADMIN = 'admin';
const LOGIN = /^[a-z][a-z0-9_]*$/;

// Dual-stack, so a Lambda in an IPv6-only subnet reaches SSM (ssm.us-east-1.api.aws, spec 013 research R4)
function ssmPages(): { send: SendPage; close: () => void } {
  const client = new SSMClient({ useDualstackEndpoint: true });
  return { send: (page) => client.send(new GetParametersByPathCommand(page)), close: () => client.destroy() };
}

async function* pages(given: SendPage | undefined, input: GetParametersByPathCommandInput): AsyncGenerator<GetParametersByPathCommandOutput> {
  const { send, close } = given === undefined ? ssmPages() : { send: given, close: () => undefined };
  try {
    let token: string | undefined;
    do {
      const page = await send({ ...input, ...(token === undefined ? {} : { NextToken: token }) });
      yield page;
      token = page.NextToken;
    } while (token !== undefined && token !== '');
  } finally {
    close();
  }
}

// The file a parameter becomes: <dir>/admin or <dir>/<tenant>/<login>, the layout ADR 0057 gives SECRETS_DIR
function fileFor(dir: string, prefix: string, name: string): string {
  const parts = name.startsWith(`${prefix}/`) ? name.slice(prefix.length + 1).split('/') : [];
  const [first, second] = parts;
  const valid =
    (parts.length === 1 && first === ADMIN) ||
    (parts.length === 2 && first !== undefined && second !== undefined && isTenantName(first) && LOGIN.test(second));
  if (!valid) throw new SsmSecretsError(`parameter ${name} is not ${prefix}/${ADMIN} or ${prefix}/<tenant>/<login>`);
  const root = resolve(dir);
  const file = resolve(root, ...parts);
  // The names are checked above; this keeps any path inside the folder all the same
  if (!file.startsWith(`${root}${sep}`)) throw new SsmSecretsError(`parameter ${name} would leave the secrets folder`);
  return file;
}

/** Writes one secret file, mode 0600 in a folder of mode 0700; shared with `materializeSsmFiles`. */
export async function writeSecret(file: string, value: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  await chmod(dirname(file), 0o700);
  // Overwritten on a warm start, so a rotated password reaches the next connection
  await writeFile(file, `${value}\n`, { mode: 0o600 });
  await chmod(file, 0o600);
}

/**
 * Writes every password under the SSM prefix to a file (ADR 0043: passwords reach the code as files, never as
 * environment variables), mode 0600 in folders of mode 0700, and returns the folder to use as `SECRETS_DIR`. With no
 * prefix it does nothing and returns undefined, so local runs keep their own files (spec 013 G1, D4).
 */
export async function materializeSsmSecrets(options: MaterializeSsmSecretsOptions = {}): Promise<string | undefined> {
  const env = options.env ?? process.env;
  const prefix = (options.prefix ?? env['SSM_PARAMETER_PREFIX'] ?? '').replace(/\/+$/, '');
  if (prefix === '') return undefined;
  const dir = options.secretsDir ?? DEFAULT_SECRETS_DIR;
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700);
  const input = { Path: prefix, Recursive: true, WithDecryption: true };
  try {
    for await (const page of pages(options.send, input)) {
      for (const parameter of page.Parameters ?? []) {
        const name = parameter.Name ?? '';
        if (parameter.Value === undefined) throw new SsmSecretsError(`parameter ${name} has no value`);
        await writeSecret(fileFor(dir, prefix, name), parameter.Value);
      }
    }
  } catch (error) {
    if (error instanceof SsmSecretsError) throw error;
    // The SDK error's name says why (e.g. AccessDeniedException); nothing it carries is attached
    const reason = error instanceof Error ? error.name : 'unknown error';
    throw new SsmSecretsError(`reading ${prefix} from SSM failed: ${reason}`);
  }
  return dir;
}
