import type { Probe, RunResult } from '../../../account.ts';
import { awsCapstoneDemo } from '../aws-capstone-demo.ts';

function probe(result: RunResult, env: Record<string, string> = {}): Probe & { asked: string[][] } {
  const asked: string[][] = [];
  return {
    asked,
    run: (command, args) => {
      asked.push([command, ...args]);
      return Promise.resolve(result);
    },
    get: () => Promise.reject(new Error('not used')),
    readFile: () => Promise.reject(new Error('not used')),
    env,
  };
}

// get-caller-identity's reply shape (STS API reference), generated values
const IDENTITY = { UserId: 'AIDAEXAMPLE', Account: '000000000000', Arn: 'arn:aws:iam::000000000000:user/someone' };

describe('awsCapstoneDemo', () => {
  it('passes with the caller ARN, on the profile AWS_PROFILE names', async () => {
    const fake = probe({ code: 0, stdout: JSON.stringify(IDENTITY), stderr: '' }, { AWS_PROFILE: 'profile-x' });
    expect(await awsCapstoneDemo.check(fake)).toEqual({ ok: true, identity: IDENTITY.Arn, expirySource: 'none' });
    expect(fake.asked[0]).toContain('profile-x');
  });

  it('uses the capstone-demo profile when AWS_PROFILE is unset or empty', async () => {
    for (const env of [{}, { AWS_PROFILE: '' }]) {
      const fake = probe({ code: 0, stdout: JSON.stringify(IDENTITY), stderr: '' }, env);
      await awsCapstoneDemo.check(fake);
      expect(fake.asked[0]).toContain('capstone-demo');
    }
  });

  it('fails on an expired session with the CLI first error line', async () => {
    const status = await awsCapstoneDemo.check(probe({ code: 255, stdout: '', stderr: '\nYour session has expired. Please reauthenticate.\n' }));
    expect(status).toMatchObject({ ok: false, problem: 'profile capstone-demo: Your session has expired. Please reauthenticate.' });
  });
});
