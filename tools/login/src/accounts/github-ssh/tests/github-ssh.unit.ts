import type { Probe, RunResult } from '../../../account.ts';
import { githubSsh } from '../github-ssh.ts';

function probe(result: RunResult): Probe {
  return {
    run: () => Promise.resolve(result),
    get: () => Promise.reject(new Error('not used')),
    readFile: () => Promise.reject(new Error('not used')),
    env: {},
  };
}

describe('githubSsh', () => {
  it('passes on GitHub greeting, which comes with exit 1', async () => {
    const greeting = "Hi someone! You've successfully authenticated, but GitHub does not provide shell access.\n";
    expect(await githubSsh.check(probe({ code: 1, stdout: '', stderr: greeting }))).toEqual({ ok: true, identity: 'someone', expirySource: 'none' });
  });

  it('fails when the key is refused or the host cannot be reached', async () => {
    expect(await githubSsh.check(probe({ code: 255, stdout: '', stderr: 'git@github.com: Permission denied (publickey).\n' }))).toMatchObject({
      ok: false,
      problem: 'git@github.com: Permission denied (publickey).',
    });
    expect(await githubSsh.check(probe({ code: null, stdout: '', stderr: 'timed out after 15000 ms' }))).toMatchObject({ ok: false });
  });
});
