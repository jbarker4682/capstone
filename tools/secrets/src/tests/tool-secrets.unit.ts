import { randomBytes } from 'node:crypto';
import { bwsProblem, listProjectSecrets, readToolSecret, type BitwardenProject } from '../tool-secrets.ts';
import { fakeBws, generated } from './fake-bws.unit.ts';

// A generated project, so nothing depends on the real projects' variable names
const project: BitwardenProject = { projectIdEnv: generated('PROJECT_ID'), tokenEnv: generated('TOKEN') };
const projectId = randomBytes(16).toString('hex');
const token = randomBytes(24).toString('base64url');
// bws 2.1.0's error layout, as it printed one on 2026-11-24, around a given message
const bwsError = (message: string): string => `Error:\n   0: ${message}\n\nLocation:\n   crates/bws/src/config.rs:173\n\nBacktrace omitted.\n`;
const env = { [project.projectIdEnv]: projectId, [project.tokenEnv]: token, PATH: '/usr/bin', HOME: '/home/dev', OTHER_SECRET: 'not-for-bws' };

describe('readToolSecret', () => {
  const key = generated('KEY');
  const value = randomBytes(20).toString('hex');

  it("reads the key's value from the project's secret list", async () => {
    const bws = fakeBws([{ key, value }, { key: generated('KEY'), value: 'another' }]);
    await expect(readToolSecret(key, project, { env, run: bws.run })).resolves.toBe(value);
    expect(bws.calls.map(({ args }) => args)).toEqual([['secret', 'list', projectId, '--output', 'json']]);
  });

  it('hands bws the token only as BWS_ACCESS_TOKEN in its own environment, with PATH and HOME and nothing else', async () => {
    const bws = fakeBws([{ key, value }]);
    await readToolSecret(key, project, { env, run: bws.run });
    const [call] = bws.calls;
    expect(call?.env).toEqual({ BWS_ACCESS_TOKEN: token, PATH: '/usr/bin', HOME: '/home/dev' });
    expect(call?.args.join(' ')).not.toContain(token);
  });

  it('refuses a missing key, a key held twice and an empty value, by name', async () => {
    await expect(readToolSecret(key, project, { env, run: fakeBws([]).run })).rejects.toThrow(`has no secret ${key}`);
    const twice = fakeBws([{ key, value }, { key, value: 'other' }]);
    await expect(readToolSecret(key, project, { env, run: twice.run })).rejects.toThrow(`has 2 secrets named ${key}`);
    await expect(readToolSecret(key, project, { env, run: fakeBws([{ key, value: ' ' }]).run })).rejects.toThrow(`the secret ${key}`);
  });

  it.each([
    ['project id', project.projectIdEnv],
    ['token', project.tokenEnv],
  ])('refuses before running bws when the %s is not set, naming its variable', async (_what, name) => {
    const bws = fakeBws([{ key, value }]);
    await expect(readToolSecret(key, project, { env: { ...env, [name]: '' }, run: bws.run })).rejects.toThrow(`${name} is not set`);
    expect(bws.calls).toEqual([]);
  });

  it("reports a failed bws with its message, the token masked, and never its stdout", async () => {
    const run = () => Promise.resolve({ code: 1, stdout: value, stderr: bwsError(`access token ${token} is invalid`) });
    const failure = await readToolSecret(key, project, { env, run }).catch((error: unknown) => String(error));
    expect(failure).toContain('bws secret list exited 1: access token <token> is invalid');
    expect(failure).not.toContain(token);
    expect(failure).not.toContain(value);
  });

  it('refuses output that is not a JSON list', async () => {
    await expect(readToolSecret(key, project, { env, run: () => Promise.resolve({ code: 0, stdout: 'not json', stderr: '' }) })).rejects.toThrow('did not print JSON');
    await expect(readToolSecret(key, project, { env, run: () => Promise.resolve({ code: 0, stdout: '{}', stderr: '' }) })).rejects.toThrow('did not print a list');
  });
});

describe('listProjectSecrets', () => {
  it('keeps every value of a key, so a caller can tell a key held twice', async () => {
    const key = generated('KEY');
    const listed = await listProjectSecrets(project, { env, run: fakeBws([{ key, value: 'a' }, { key, value: 'b' }]).run });
    expect(listed.get(key)).toEqual(['a', 'b']);
  });
});

describe('bwsProblem', () => {
  it("names the message of bws 2.1.0's error layout, without its Error label, index or location", () => {
    const message = 'Profile has no `server_base` or `server_identity`';
    expect(bwsProblem('secret list', { code: 1, stdout: '', stderr: bwsError(message) })).toBe(`bws secret list exited 1: ${message}`);
  });

  it('masks the token before it shortens the message', () => {
    const result = { code: 1, stdout: '', stderr: bwsError(`${'x'.repeat(290)} ${token}`) };
    expect(bwsProblem('secret list', result, token)).not.toContain(token.slice(0, 9));
  });

  it('keeps a one-line error as it is', () => {
    expect(bwsProblem('secret list', { code: 2, stdout: '', stderr: 'Error: not found\n' })).toBe('bws secret list exited 2: Error: not found');
  });

  it('says a bws that did not finish, with no stderr', () => {
    expect(bwsProblem('secret list', { code: null, stdout: '', stderr: '' }, token)).toBe('bws secret list did not finish');
  });
});
