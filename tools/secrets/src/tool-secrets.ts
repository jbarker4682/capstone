import { runBws, type BwsResult, type BwsRun } from './bws.ts';

export type Env = Readonly<Record<string, string | undefined>>;

/** A developer's Bitwarden project: the variables that hold its id and the access token that may read it. */
export interface BitwardenProject {
  /** The project's id (not a secret), from the Bitwarden web app. */
  readonly projectIdEnv: string;
  /** The machine account's access token; it reaches `bws` only as `BWS_ACCESS_TOKEN` in its own environment. */
  readonly tokenEnv: string;
}

/** `capstone-tooling`: the review seats' xAI and Gemini keys; its token may be in agent sessions (ADR 0089). */
export const TOOLING_PROJECT: BitwardenProject = { projectIdEnv: 'CAPSTONE_TOOLING_BWS_PROJECT_ID', tokenEnv: 'CAPSTONE_TOOLING_BWS_TOKEN' };

/** `capstone-local`: the local database passwords, context key and Claude key; its token is never in agent sessions. */
export const LOCAL_PROJECT: BitwardenProject = { projectIdEnv: 'CAPSTONE_LOCAL_BWS_PROJECT_ID', tokenEnv: 'CAPSTONE_LOCAL_BWS_TOKEN' };

/** The process's environment and how `bws` is run; tests pass a fake runner. */
export interface BwsDeps {
  readonly env: Env;
  readonly run?: BwsRun;
}

/** A project's id and the environment its `bws` calls get. */
export interface BwsCall {
  readonly projectId: string;
  readonly childEnv: Readonly<Record<string, string>>;
  readonly token: string;
}

function setting(env: Env, name: string, what: string): string {
  const value = env[name];
  if (value === undefined || value.trim() === '') {throw new Error(`${name} is not set (${what}); see docs/tooling/developer-credentials.md`);}
  return value.trim();
}

/**
 * Checks the project's two settings and builds `bws`'s environment: PATH to find it, HOME for its config (where
 * `state_opt_out` is set), and the token as `BWS_ACCESS_TOKEN`, never on the command line and never in this process's
 * own environment.
 */
export function bwsCall(project: BitwardenProject, env: Env): BwsCall {
  const projectId = setting(env, project.projectIdEnv, 'the Bitwarden project id');
  const token = setting(env, project.tokenEnv, 'the machine account access token');
  const childEnv: Record<string, string> = { BWS_ACCESS_TOKEN: token };
  for (const name of ['PATH', 'HOME']) {
    const value = env[name];
    if (value !== undefined) {childEnv[name] = value;}
  }
  return { projectId, childEnv, token };
}

// bws 2.1.0 prints an error as a bare `Error:` line, then `   0: <message>`, then a Location block, so the message is
// the first other line, without its index
function bwsMessage(stderr: string): string {
  const line = stderr.split('\n').map((text) => text.trim()).find((text) => text !== '' && text !== 'Error:') ?? '';
  const index = /^\d+:\s*/.exec(line);
  return index === null ? line : line.slice(index[0].length);
}

/**
 * What `bws` said on stderr, as one line, with the token (when given) masked before it is shortened, in case bws echoes
 * it; never stdout, which holds values.
 */
export function bwsProblem(what: string, result: BwsResult, token?: string): string {
  const message = bwsMessage(result.stderr);
  const said = (token === undefined || token === '' ? message : message.replaceAll(token, '<token>')).slice(0, 300);
  const how = result.code === null ? 'did not finish' : `exited ${result.code}`;
  return `bws ${what} ${how}${said === '' ? '' : `: ${said}`}`;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

// `bws secret list <project id>` prints a JSON array of secrets, each with `key` and `value` among its fields
// (https://bitwarden.com/help/secrets-manager-cli.md, "list" and the secret object)
function secretsOf(stdout: string): Map<string, string[]> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new Error('bws secret list did not print JSON');
  }
  if (!Array.isArray(parsed)) {throw new Error('bws secret list did not print a list');}
  const byKey = new Map<string, string[]>();
  for (const item of parsed) {
    if (!isRecord(item) || typeof item['key'] !== 'string' || typeof item['value'] !== 'string') {continue;}
    byKey.set(item['key'], [...(byKey.get(item['key']) ?? []), item['value']]);
  }
  return byKey;
}

/** Every secret in the project, by key; each value stays in this process and is never printed. */
export async function listProjectSecrets(project: BitwardenProject, deps: BwsDeps): Promise<ReadonlyMap<string, readonly string[]>> {
  const call = bwsCall(project, deps.env);
  const result = await (deps.run ?? runBws)(['secret', 'list', call.projectId, '--output', 'json'], call.childEnv);
  if (result.code !== 0) {throw new Error(bwsProblem('secret list', result, call.token));}
  return secretsOf(result.stdout);
}

/**
 * One key's value from the project, read with `bws` inside this process (ADR 0089): never from this process's own
 * environment, so no tool is started under `bws run`. A key that is missing or held twice is refused by name.
 */
export async function readToolSecret(keyName: string, project: BitwardenProject, deps: BwsDeps): Promise<string> {
  const values = (await listProjectSecrets(project, deps)).get(keyName) ?? [];
  const [value] = values;
  if (value === undefined) {throw new Error(`the Bitwarden project in ${project.projectIdEnv} has no secret ${keyName}`);}
  if (values.length > 1) {throw new Error(`the Bitwarden project in ${project.projectIdEnv} has ${values.length} secrets named ${keyName}`);}
  if (value.trim() === '') {throw new Error(`the secret ${keyName} in the Bitwarden project in ${project.projectIdEnv} is empty`);}
  return value.trim();
}
