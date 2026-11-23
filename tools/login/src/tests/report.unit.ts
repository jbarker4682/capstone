import type { Account, LoginStatus } from '../account.ts';
import type { CheckedLogin } from '../check-logins.ts';
import { report } from '../report.ts';

const NOW = new Date(2030, 0, 1, 12, 0);
const ACCOUNT: Account = { title: 'Generated account', fix: { say: 'run the fix' }, recheckAfterMinutes: 30, check: () => Promise.reject(new Error('not used')) };

function checked(key: string, status: LoginStatus, extra: Partial<CheckedLogin> = {}): CheckedLogin {
  return { key, account: ACCOUNT, status, fromCache: false, ...extra };
}

describe('report', () => {
  it('lists each valid login with its identity and how long it counts', () => {
    const outcome = report(
      [
        checked('a', { ok: true, identity: 'someone', expirySource: 'none' }, { cachedUntil: new Date(2030, 0, 1, 12, 30) }),
        checked('bb', { ok: true, identity: 'other', expirySource: 'none' }, { fromCache: true, cachedUntil: new Date(2030, 0, 2, 9, 5) }),
        checked('c', { ok: true, identity: 'daemon', expirySource: 'none' }),
      ],
      { refusing: true, now: NOW },
    );
    expect(outcome).toEqual({
      ok: true,
      text: ['ok    a   someone  (checked now, until 12:30)', 'ok    bb  other  (cached, until 2030-01-02 09:05)', 'ok    c   daemon  (checked now)'].join('\n'),
    });
  });

  it('refuses with each problem and fix, and tells the owner to run the fix', () => {
    const outcome = report([checked('a', { ok: false, identity: '', expirySource: 'none', problem: 'expired' })], { refusing: true, now: NOW });
    expect(outcome.ok).toBe(false);
    expect(outcome.text.split('\n')).toEqual([
      'Login check refused this command (#288): 1 login is not valid.',
      'FAIL  a  Generated account: expired',
      '         fix: run the fix',
      'Run the fix in your terminal (in Claude Code: ! <fix>), then retry.',
    ]);
  });

  it('counts several failures and does not say refused for the owner own run', () => {
    const failed: LoginStatus = { ok: false, identity: '', expirySource: 'none' };
    const outcome = report([checked('a', failed), checked('b', failed)], { refusing: false, now: NOW });
    expect(outcome.text.split('\n')[0]).toBe('Login check: 2 logins are not valid.');
  });
});
