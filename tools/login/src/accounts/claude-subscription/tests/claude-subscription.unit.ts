import type { Probe, RunResult } from '../../../account.ts';
import { claudeSubscription } from '../claude-subscription.ts';

function probe(result: RunResult): Probe & { asked: string[][] } {
  const asked: string[][] = [];
  return {
    asked,
    run: (command, args) => {
      asked.push([command, ...args]);
      return Promise.resolve(result);
    },
    get: () => Promise.reject(new Error('not used')),
    readFile: () => Promise.reject(new Error('not used')),
    env: {},
  };
}

// The fields `claude auth status --json` printed on 2026-11-22, with generated values
const SIGNED_IN = { loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'max', email: 'person@example.com', loginExpiresAt: '2030-01-10T00:00:00.000Z' };

describe('claudeSubscription', () => {
  it('passes a signed-in login with its reported expiry, leaving the email out', async () => {
    const fake = probe({ code: 0, stdout: JSON.stringify(SIGNED_IN), stderr: '' });
    const status = await claudeSubscription.check(fake);
    expect(status).toEqual({ ok: true, identity: 'claude.ai max', expiresAt: SIGNED_IN.loginExpiresAt, expirySource: 'reported' });
    expect(fake.asked).toEqual([['claude', 'auth', 'status', '--json']]);
    expect(JSON.stringify(status)).not.toContain(SIGNED_IN.email);
  });

  it('passes without an expiry when none is reported', async () => {
    const { loginExpiresAt: _dropped, ...noExpiry } = SIGNED_IN;
    expect(await claudeSubscription.check(probe({ code: 0, stdout: JSON.stringify(noExpiry), stderr: '' }))).toMatchObject({ ok: true, expirySource: 'none' });
  });

  it('fails when signed out, on exit 1, or when the command is missing', async () => {
    expect(await claudeSubscription.check(probe({ code: 1, stdout: JSON.stringify({ loggedIn: false }), stderr: '' }))).toMatchObject({ ok: false, problem: 'not signed in' });
    expect(await claudeSubscription.check(probe({ code: null, stdout: '', stderr: 'spawn claude ENOENT' }))).toMatchObject({ ok: false, problem: 'spawn claude ENOENT' });
  });
});
