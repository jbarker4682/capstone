import type { Probe, RunResult } from '../../../account.ts';
import { docker } from '../docker.ts';

function probe(result: RunResult): Probe {
  return {
    run: () => Promise.resolve(result),
    get: () => Promise.reject(new Error('not used')),
    readFile: () => Promise.reject(new Error('not used')),
    env: {},
  };
}

describe('docker', () => {
  it('passes with the server version and is never cached', async () => {
    expect(await docker.check(probe({ code: 0, stdout: '1.2.3\n', stderr: '' }))).toEqual({ ok: true, identity: 'Docker 1.2.3', expirySource: 'none' });
    expect(docker.recheckAfterMinutes).toBe(0);
  });

  it('fails when the daemon does not answer', async () => {
    const down = { code: 1, stdout: '', stderr: 'Cannot connect to the Docker daemon at unix:///var/run/docker.sock.\n' };
    expect(await docker.check(probe(down))).toMatchObject({ ok: false, problem: 'Cannot connect to the Docker daemon at unix:///var/run/docker.sock.' });
  });
});
