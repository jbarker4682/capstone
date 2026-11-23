import type { Probe, RunResult } from '../../../account.ts';
import { githubCli } from '../github-cli.ts';

function probe(result: RunResult): Probe {
  return {
    run: () => Promise.resolve(result),
    get: () => Promise.reject(new Error('not used')),
    readFile: () => Promise.reject(new Error('not used')),
    env: {},
  };
}

// The authEntry JSON tags of gh v2.102.0 (pkg/cmd/auth/status/status.go lines 31-39), generated values
function hosts(entry: Record<string, unknown>): RunResult {
  const full = { active: true, host: 'github.com', login: 'someone', tokenSource: 'keyring', gitProtocol: 'ssh', ...entry };
  return { code: 0, stdout: JSON.stringify({ hosts: { 'github.com': [full] } }), stderr: '' };
}

describe('githubCli', () => {
  it('passes when the active account state is success', async () => {
    expect(await githubCli.check(probe(hosts({ state: 'success' })))).toEqual({ ok: true, identity: 'someone', expirySource: 'none' });
  });

  it('fails on error or timeout, with the error gh gave, though --json exits 0', async () => {
    expect(await githubCli.check(probe(hosts({ state: 'error', error: 'token revoked' })))).toMatchObject({ ok: false, problem: 'token revoked' });
    expect(await githubCli.check(probe(hosts({ state: 'timeout' })))).toMatchObject({ ok: false, problem: 'state timeout' });
  });

  it('fails when there is no account for the host', async () => {
    const none = { code: 0, stdout: JSON.stringify({ hosts: {} }), stderr: '' };
    expect(await githubCli.check(probe(none))).toMatchObject({ ok: false, problem: 'not signed in to github.com' });
  });
});
