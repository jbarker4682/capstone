import type { Probe, RunResult } from '../../../account.ts';
import { nxCloud } from '../nx-cloud.ts';

function probe(stdout: string): Probe {
  const result: RunResult = { code: 0, stdout, stderr: '' };
  return {
    run: () => Promise.resolve(result),
    get: () => Promise.reject(new Error('not used')),
    readFile: () => Promise.reject(new Error('not used')),
    env: {},
  };
}

// The lines `pnpm nx login --status` printed on 2026-11-22, online and with its proxy at a closed port; both exit 0
const VERIFIED = '\n NX   Nx Cloud logins\n\n✔ https://cloud.example (this workspace)  someone, OAuth\n';
const NOT_VERIFIED =
  '\n NX   Nx Cloud logins\n\n✖ https://cloud.example (this workspace)  OAuth, not verified\n    Nx Cloud is unable to validate your login status\n    connect ECONNREFUSED 127.0.0.1:9\n';

describe('nxCloud', () => {
  it('passes on a verified login for this workspace', async () => {
    expect(await nxCloud.check(probe(VERIFIED))).toEqual({ ok: true, identity: 'https://cloud.example', expirySource: 'none' });
  });

  it('fails on a login it could not verify, though the command exits 0', async () => {
    expect(await nxCloud.check(probe(NOT_VERIFIED))).toMatchObject({
      ok: false,
      problem: '✖ https://cloud.example (this workspace)  OAuth, not verified Nx Cloud is unable to validate your login status connect ECONNREFUSED 127.0.0.1:9',
    });
  });

  it('fails when no login names this workspace', async () => {
    expect(await nxCloud.check(probe('\n NX   Nx Cloud logins\n\nNo logins\n'))).toMatchObject({ ok: false, problem: 'no login for this workspace' });
  });
});
