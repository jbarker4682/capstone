import { resolve, sep } from 'node:path';
import { GetParametersCommand, SSMClient, type GetParametersCommandInput, type GetParametersCommandOutput } from '@aws-sdk/client-ssm';
import { SsmSecretsError } from './errors.ts';
import { writeSecret } from './materialize-ssm-secrets.ts';

/** One `GetParameters` call. */
export type SendParameters = (input: GetParametersCommandInput) => Promise<GetParametersCommandOutput>;

export interface MaterializeSsmFilesOptions {
  /** Reads `SSM_SECRET_FILES`; `process.env` by default. */
  readonly env?: Readonly<Record<string, string | undefined>>;
  /** The only folder the files may be written in; `/tmp/secrets` by default (Lambda's only writable folder). */
  readonly secretsDir?: string;
  /** Fetches the parameters; an SSM client on the dual-stack endpoint by default. Tests pass a fake. */
  readonly send?: SendParameters;
}

export const SSM_SECRET_FILES = 'SSM_SECRET_FILES';
const DEFAULT_SECRETS_DIR = '/tmp/secrets';

// A JSON object from parameter name to file path. A flat record of strings, checked by hand: this library takes no
// schema library for one setting
function filesOf(raw: string, root: string): Map<string, string> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new SsmSecretsError(`${SSM_SECRET_FILES} must be a JSON object from parameter name to file path`);
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new SsmSecretsError(`${SSM_SECRET_FILES} must be a JSON object from parameter name to file path`);
  }
  const files = new Map<string, string>();
  for (const [name, path] of Object.entries(parsed)) {
    if (typeof path !== 'string' || path === '') throw new SsmSecretsError(`${SSM_SECRET_FILES}: parameter ${name} needs a file path`);
    const file = resolve(path);
    if (!file.startsWith(`${root}${sep}`)) throw new SsmSecretsError(`${SSM_SECRET_FILES}: parameter ${name} would be written outside ${root}`);
    files.set(name, file);
  }
  return files;
}

// Dual-stack, so a Lambda in an IPv6-only subnet reaches SSM (ssm.us-east-1.api.aws, spec 013 research R4)
function ssmParameters(): { send: SendParameters; close: () => void } {
  const client = new SSMClient({ useDualstackEndpoint: true });
  return { send: (input) => client.send(new GetParametersCommand(input)), close: () => client.destroy() };
}

/**
 * Writes the SSM parameters `SSM_SECRET_FILES` names to their files (ADR 0043: secrets reach the code as files), with
 * one `GetParameters` call, so a function needs a grant on exactly the parameters it reads and never on a path that
 * also holds others' passwords (Phase 7 plan P5 step 4). Each file is mode 0600 in folders of mode 0700. With the
 * setting unset it does nothing, so local runs keep their own files. An error names the parameter, never a value.
 */
export async function materializeSsmFiles(options: MaterializeSsmFilesOptions = {}): Promise<void> {
  const raw = (options.env ?? process.env)[SSM_SECRET_FILES];
  if (raw === undefined || raw === '') return;
  const files = filesOf(raw, resolve(options.secretsDir ?? DEFAULT_SECRETS_DIR));
  if (files.size === 0) return;

  const { send, close } = options.send === undefined ? ssmParameters() : { send: options.send, close: () => undefined };
  let reply: GetParametersCommandOutput;
  try {
    reply = await send({ Names: [...files.keys()], WithDecryption: true });
  } catch (error) {
    // The SDK error's name says why (e.g. AccessDeniedException); nothing it carries is attached
    throw new SsmSecretsError(`reading ${[...files.keys()].join(', ')} from SSM failed: ${error instanceof Error ? error.name : 'unknown error'}`);
  } finally {
    close();
  }
  const invalid = reply.InvalidParameters ?? [];
  if (invalid.length > 0) throw new SsmSecretsError(`SSM has no parameter ${invalid.join(', ')}`);
  const values = new Map((reply.Parameters ?? []).map((parameter) => [parameter.Name ?? '', parameter.Value]));
  for (const [name, file] of files) {
    const value = values.get(name);
    if (value === undefined) throw new SsmSecretsError(`parameter ${name} has no value`);
    await writeSecret(file, value);
  }
}
