import { BWS_VERSION, bwsProblem, listProjectSecrets, TOOLING_PROJECT, type BwsRun } from 'tools-secrets';
import type { Account, LoginStatus, Probe, RunResult } from '../../account.ts';

// bws keeps its settings here (https://bitwarden.com/help/secrets-manager-cli.md, "config"); state_opt_out stops it
// writing a session file under ~/.config/bws/state (ADR 0089). The file holds no secret
const CONFIG = '.config/bws/config';
// The page says only "setting `state_opt_out` to the values `true` or `1`", not the file's format, so a quoted or bare
// value on its own line counts
const OPTED_OUT = /^[ \t]*state_opt_out[ \t]*=[ \t]*["']?(true|1)["']?[ \t]*$/m;

const STATE_WARNING = `warning: state_opt_out is not set in ~/${CONFIG}, so bws may keep a session file (ADR 0089)`;
const INSTALL = `curl -fsSL https://bws.bitwarden.com/install | BWS_VERSION=${BWS_VERSION} sh`;

// The review seats' keys are in the developer's Bitwarden tooling project, read by tools-secrets with bws (ADR 0089).
// The check first holds the installed bws to the repo's version, then lists that project the same way, with the
// token only in bws's environment, and keeps no value
export const bitwardenTooling: Account = {
  title: 'Bitwarden tooling project (Grok and Gemini review keys)',
  fix: {
    say: `install bws ${BWS_VERSION} (${INSTALL}), and export ${TOOLING_PROJECT.tokenEnv} and ${TOOLING_PROJECT.projectIdEnv} from your keychain (docs/tooling/developer-credentials.md)`,
  },
  recheckAfterMinutes: 60,
  async check(probe): Promise<LoginStatus> {
    const run: BwsRun = (args, env) => probe.run('bws', args, { timeoutMs: 30_000, env });
    const versionProblem = installedVersionProblem(await probe.run('bws', ['--version'], { timeoutMs: 30_000, env: withoutToken(probe.env) }));
    if (versionProblem !== undefined) {return { ok: false, identity: '', expirySource: 'none', problem: versionProblem };}
    let count: number;
    try {
      count = (await listProjectSecrets(TOOLING_PROJECT, { env: probe.env, run })).size;
    } catch (error) {
      return { ok: false, identity: '', expirySource: 'none', problem: error instanceof Error ? error.message : String(error) };
    }
    const identity = `the project in ${TOOLING_PROJECT.projectIdEnv} (${count} secret${count === 1 ? '' : 's'})`;
    return { ok: true, identity: (await optedOut(probe)) ? identity : `${identity}; ${STATE_WARNING}`, expirySource: 'none' };
  },
};

// `bws --version` prints the program name and its version; the version is the last word
function installedVersionProblem(result: RunResult): string | undefined {
  if (result.code !== 0) {return bwsProblem('--version', result);}
  const found = result.stdout.trim().split(/\s+/).at(-1) ?? '';
  return found === BWS_VERSION ? undefined : `bws ${found === '' ? '(no version)' : found} is installed; this repo uses ${BWS_VERSION}`;
}

// The version call needs no token, so it never gets one
function withoutToken(env: Probe['env']): Probe['env'] {
  return Object.fromEntries(Object.entries(env).filter(([name]) => name !== TOOLING_PROJECT.tokenEnv && name !== 'BWS_ACCESS_TOKEN'));
}

async function optedOut(probe: Probe): Promise<boolean> {
  try {
    return OPTED_OUT.test(await probe.readFile(`${probe.env['HOME'] ?? '~'}/${CONFIG}`));
  } catch {
    return false;
  }
}
