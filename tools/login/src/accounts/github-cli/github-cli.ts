import type { Account, LoginStatus } from '../../account.ts';
import { firstLine } from '../../first-line.ts';
import { jsonObject, objectField, objectsField, stringField } from '../../json-object.ts';

const HOST = 'github.com';

// `gh auth status` tests each account against the API (GetScopes, gh v2.102.0), so a revoked token fails. With
// --json it "will always exit with zero regardless of any authentication issues", so the entry's state decides:
// "success", "timeout" or "error" (status.go v2.102.0, lines 25-39). The token stays masked without --show-token.
export const githubCli: Account = {
  title: 'GitHub CLI (gh)',
  fix: { say: `gh auth login --hostname ${HOST}`, command: ['gh', 'auth', 'login'] },
  recheckAfterMinutes: 30,
  async check(probe): Promise<LoginStatus> {
    const result = await probe.run('gh', ['auth', 'status', '--active', '--hostname', HOST, '--json', 'hosts'], { timeoutMs: 20_000 });
    const hosts = objectField(jsonObject(result.stdout) ?? {}, 'hosts') ?? {};
    const entry = objectsField(hosts, HOST)[0];
    if (entry === undefined) {
      return { ok: false, identity: '', expirySource: 'none', problem: firstLine(result.stderr, `not signed in to ${HOST}`) };
    }
    const login = stringField(entry, 'login') ?? '';
    const state = stringField(entry, 'state');
    if (state !== 'success') {
      return { ok: false, identity: login, expirySource: 'none', problem: stringField(entry, 'error') ?? `state ${state ?? 'unknown'}` };
    }
    return { ok: true, identity: login, expirySource: 'none' };
  },
};
