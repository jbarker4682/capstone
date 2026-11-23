import type { Account, LoginStatus } from '../../account.ts';
import { firstLine } from '../../first-line.ts';
import { jsonObject, stringField } from '../../json-object.ts';

// `claude auth status --json` reads local state (it answered the same with its proxy pointed at a closed port, probe
// 2026-11-22), so it sees an expired or signed-out login, not one revoked on the server. It reports
// `loginExpiresAt` for a claude.ai login; the 24-hour TTL covers logins without it (owner, 2026-11-22).
export const claudeSubscription: Account = {
  title: 'Claude subscription (Claude Code)',
  fix: { say: 'claude auth login', command: ['claude', 'auth', 'login'] },
  recheckAfterMinutes: 24 * 60,
  async check(probe): Promise<LoginStatus> {
    const result = await probe.run('claude', ['auth', 'status', '--json'], { timeoutMs: 15_000 });
    const status = jsonObject(result.stdout);
    if (result.code !== 0 || status?.['loggedIn'] !== true) {
      return { ok: false, identity: '', expirySource: 'none', problem: firstLine(result.stderr, 'not signed in') };
    }
    // The email is left out: the identity is a label, not personal data
    const identity = [stringField(status, 'authMethod'), stringField(status, 'subscriptionType')].filter((part) => part !== undefined).join(' ');
    const expiresAt = stringField(status, 'loginExpiresAt');
    return expiresAt === undefined
      ? { ok: true, identity, expirySource: 'none' }
      : { ok: true, identity, expiresAt, expirySource: 'reported' };
  },
};
